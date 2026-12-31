-- One private, short-lived capability per batch. Only completed generations are visible.
create table private.cpe_peak_batches (
  ticket uuid primary key default gen_random_uuid(),
  generation timestamptz not null default now(),
  accounts uuid[] not null,
  scores jsonb
);
alter table private.cpe_peak_batches enable row level security;
revoke all on private.cpe_peak_batches from public,anon,authenticated;

create function private.refresh_cpe_peaks() returns void language plpgsql
security invoker set search_path='' as $$
declare job uuid;
begin
  if not pg_try_advisory_xact_lock(726832026) then return; end if;
  if exists(select 1 from private.cpe_peak_batches where generation>now()-interval '2 minutes') then return; end if;
  delete from private.cpe_peak_batches where generation is distinct from (
    select generation from private.cpe_peak_batches group by generation having bool_and(scores is not null)
    order by generation desc limit 1);
  for job in
    insert into private.cpe_peak_batches(accounts)
    select array_agg(account_id order by account_id) from (
      select account_id,(row_number() over(order by account_id)-1)/6 batch from private.cpe_2026_totals()
    ) q group by batch returning ticket
  loop
    perform net.http_post(url:='https://wvwdiywtlbffumshbboa.supabase.co/functions/v1/cpe-peak-2026',
      body:=jsonb_build_object('ticket',job),timeout_milliseconds:=45000);
  end loop;
end $$;
revoke all on function private.refresh_cpe_peaks() from public,anon,authenticated;

-- Service-only job payload; no account identifiers, tokens or profile data leave the database.
create function public.cpe_peak_batch_2026(p_ticket uuid,p_scores jsonb default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare ids uuid[]; rows_data jsonb; config jsonb;
begin
  select accounts into ids from private.cpe_peak_batches where ticket=p_ticket and scores is null
    and generation>now()-interval '2 minutes' for update;
  if ids is null then return null; end if;
  if p_scores is not null then
    if jsonb_array_length(p_scores)<>cardinality(ids) or exists(
      select 1 from jsonb_array_elements_text(p_scores) s where s is null or s!~'^[0-9]{1,10}$'
    ) then raise exception 'Invalid batch'; end if;
    update private.cpe_peak_batches set scores=p_scores where ticket=p_ticket;
    return 'true'::jsonb;
  end if;
  select jsonb_build_object('holidays',(select jsonb_agg(h) from public.app_cpe_payroll_holidays h where h.enabled),
    'rates',(select jsonb_agg(r) from public.app_cpe_payroll_rates r where r.enabled),
    'complements',(select jsonb_agg(c) from public.app_cpe_specialty_complements c where c.enabled)) into config;
  select jsonb_agg(jsonb_build_object(
    'saved',jsonb_build_object('jornales',s.payload->'jornales','primas',s.payload->'primas'),
    'pilot',case when n.payload->>'chapa'=u.chapa and n.payload->>'schemaVersion'='1' then
      jsonb_build_object('journals',n.payload->'journals','journalHistory',n.payload->'journalHistory') end,
    'upcoming',case when a.payload#>>'{upcomingAssignments,chapa}'=u.chapa then a.payload#>'{upcomingAssignments,rows}' end,
    'mobile',(select jsonb_agg(jsonb_build_object('date',v.work_date,'part',v.part,'shift',v.shift,'amount',v.amount,'status',v.status)
      order by v.work_date,v.part) from cpe_mobile_private.personal_salary_premiums v where v.chapa=u.chapa and v.year=2026),
    'manual',(select jsonb_agg((to_jsonb(j)-'user_id'-'notes') || jsonb_build_object('notes',
      case when j.notes like 'APP_CPE_MANUAL_V1:%' then 'APP_CPE_MANUAL_V1:'||((substr(j.notes,19)::jsonb)-'notes')::text else '' end)
      order by j.work_date desc,j.shift) from private.app_cpe_manual_jornales j where j.user_id=u.id and j.work_date between '2026-01-01' and '2026-12-31'),
    'premium',(select jsonb_object_agg(jornal_key,jsonb_build_object('amount',amount,'portalAmountAtEdit',portal_amount_at_edit)) from private.app_cpe_manual_premiums where user_id=u.id),
    'relay',(select jsonb_object_agg(jornal_key,true) from private.app_cpe_relay_hours where user_id=u.id),
    'remate',(select jsonb_object_agg(jornal_key,hours) from private.app_cpe_remate_hours where user_id=u.id),
    'choices',(select jsonb_object_agg(jornal_key,has_reception) from private.app_cpe_reception_choices where user_id=u.id)
  ) order by x.ord) into rows_data
  from unnest(ids) with ordinality x(id,ord) join public.app_cpe_users u on u.id=x.id
  left join public.app_cpe_portal_snapshots s on s.chapa=u.chapa
  left join private.app_cpe_personal_noray_snapshots n on n.chapa=u.chapa
  left join public.app_cpe_portal_preview_snapshots a on a.chapa=u.chapa and a.channel='upcoming-contracts-72683';
  return jsonb_build_object('config',config,'workers',rows_data,'shared',
    (select jsonb_object_agg(identity_key,amount) from private.app_cpe_shared_premium_values where identity_key like '2026-%'));
end $$;
revoke all on function public.cpe_peak_batch_2026(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.cpe_peak_batch_2026(uuid,jsonb) to service_role;

create or replace function private.cpe_2026_rank(p_token text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare viewer public.app_cpe_users; result jsonb; peak jsonb; last_complete timestamptz;
begin
  viewer := public.app_cpe_user_from_token(p_token);
  if viewer.id is null or exists(select 1 from public.app_cpe_sessions s where
     s.token_hash=encode(extensions.digest(p_token,'sha256'),'hex') and s.is_support)
     or (now()<timestamptz '2027-01-01 00:00 Europe/Madrid' and viewer.chapa is distinct from '72683')
  then raise exception 'Acceso no disponible'; end if;
  with ranked as (
    select account_id,total,rank() over(order by total desc) pos,
           max(total) over() high,count(*) over() participants
    from private.cpe_2026_totals() where total>0
  )
  select jsonb_build_object('count',total,'position',pos,'participants',participants,'maximum',high)
    into result from ranked where account_id=viewer.id;
  select generation into last_complete from private.cpe_peak_batches
    group by generation having bool_and(scores is not null) order by generation desc limit 1;
  if last_complete is null or last_complete < now()-interval '10 minutes' then
    begin
      perform private.refresh_cpe_peaks();
    exception when others then
      raise warning 'No se pudo actualizar el ranking de importes';
    end;
  end if;
  with values_by_user as (
    select u.id,(b.scores->>(i-1))::bigint cents
    from private.cpe_peak_batches b cross join lateral generate_subscripts(b.accounts,1) i
    join public.app_cpe_users u on u.id=b.accounts[i] where b.generation=last_complete
  ), ranked as (
    select id,cents,rank() over(order by cents desc) pos, max(cents) over() high,count(*) over() participants
    from values_by_user where cents>0
  )
  select jsonb_build_object('amount',cents/100.0,'position',pos,'maximum',high/100.0,
    'participants',participants,'updatedAt',last_complete) into peak from ranked where id=viewer.id;
  return coalesce(result,jsonb_build_object('count',0)) || jsonb_build_object('peak',peak);
end $$;

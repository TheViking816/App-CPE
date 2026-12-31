-- Same 2026 month and slot precedence as mergeNorayPilotSalary + buildManualSalaryMonths.
create function private.cpe_2026_totals() returns table(account_id uuid, total bigint)
language sql stable security invoker set search_path = '' as $$
with sources as materialized (
  select u.id, p.payload->'jornales' j, p.payload->'primas' pr,
    case when n.payload->>'chapa'=u.chapa and n.payload->>'schemaVersion'='1'
      and jsonb_typeof(n.payload->'journals')='object' then n.payload end n
  from public.app_cpe_users u
  left join public.app_cpe_portal_snapshots p using(chapa)
  left join private.app_cpe_personal_noray_snapshots n using(chapa)
), periods as (
  select s.id, s.n is not null pilot, m->'rows' entries, (m->>'month')::int mon, 1 priority, ord
  from sources s cross join lateral jsonb_array_elements(
    case when jsonb_array_length(s.j->'history')>0 or s.n is not null then s.j->'history'
         else s.pr->'history' end) with ordinality h(m,ord)
  where m->>'year'='2026'
  union all
  select s.id,true,m->'rows',(m->>'month')::int,3,ord
  from sources s cross join lateral jsonb_array_elements(coalesce(s.n->'journalHistory',
    jsonb_build_array(s.n->'journals'))) with ordinality h(m,ord)
  where m->>'year'='2026'
  union all
  select s.id,false,case when jsonb_array_length(j->'rows')>0 or j->>'recognized'='true'
      then j->'rows' else pr->'rows' end,
    coalesce(array_position(array['enero','febrero','marzo','abril','mayo','junio','julio','agosto',
      'septiembre','octubre','noviembre','diciembre'],split_part(label,' ',1)),
      substring(label from '^([0-9]{1,2}) */')::int), 2,1
  from sources s cross join lateral (select lower(trim(coalesce(nullif(j->>'monthLabel',''),pr->>'monthLabel'))) label) l
  where n is null and label like '%2026'
), chosen as (
  select distinct on (id,mon,priority=3) id,mon,entries,priority=3 imported
  from periods where mon between 1 and 12 and jsonb_typeof(entries)='array'
    and (priority<>2 or jsonb_array_length(entries)>0)
  order by id,mon,priority=3,priority desc,ord desc
), historic as materialized (
  select id, mon, imported, (r->>'dia')::int dy, regexp_replace(r->>'jornada','[^0-9]','','g') shift
  from chosen cross join lateral jsonb_array_elements(entries) r
), slots as (
  select id,mon,dy,shift, count(*) filter(where not imported) old_count, bool_or(imported) imported
  from historic group by id,mon,dy,shift
), imported_months as (
  select id, mon from chosen where imported
), all_work as (
  select s.id,s.mon,s.dy,s.shift,
    case when i.id is not null then 1 else s.old_count end amount
  from slots s left join imported_months i using(id,mon)
  union all
  select m.user_id,extract(month from work_date)::int,extract(day from work_date)::int,replace(m.shift,'-',''),1
  from private.app_cpe_manual_jornales m
  where work_date between date '2026-01-01' and date '2026-12-31'
  and not exists(select 1 from slots s join imported_months i using(id,mon)
    where s.id=m.user_id and s.mon=extract(month from work_date) and s.dy=extract(day from work_date)
    and s.shift=replace(m.shift,'-',''))
), upcoming as (
  select distinct u.id,substring(r->>'fecha',6,2)::int mon,substring(r->>'fecha',9,2)::int dy,
    regexp_replace(r->>'jornada','[^0-9]','','g') shift
  from public.app_cpe_users u join public.app_cpe_portal_preview_snapshots p using(chapa)
  cross join lateral jsonb_array_elements(p.payload#>'{upcomingAssignments,rows}') r
  where p.channel='upcoming-contracts-72683' and p.payload#>>'{upcomingAssignments,chapa}'=u.chapa
    and r->>'fecha' ~ '^2026-[0-9]{2}-[0-9]{2}' and r->>'parte' ~ '^[0-9]{1,12}$'
    and coalesce(r->>'especialidad','')<>'' and r->>'jornada' ~ '[0-9]'
), merged as (
  select id,mon,dy,shift,sum(amount) amount from all_work group by id,mon,dy,shift
  union all select id,mon,dy,shift,1 from upcoming
)
select id,sum(amount)::bigint from (
  select id,mon,dy,shift,max(amount) amount from merged group by id,mon,dy,shift
) dedup group by id
$$;
revoke all on function private.cpe_2026_totals() from public, anon, authenticated;

-- App-CPE authenticates with its own session token, not a caller-provided account id.
create function private.cpe_2026_rank(p_token text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare viewer public.app_cpe_users; result jsonb;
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
  return coalesce(result,jsonb_build_object('count',0));
end $$;
revoke all on function private.cpe_2026_rank(text) from public,anon,authenticated;
grant execute on function private.cpe_2026_rank(text) to anon,authenticated;

create function public.app_cpe_recap_rank_2026(p_token text) returns jsonb
language sql security invoker set search_path = ''
return private.cpe_2026_rank(p_token);
revoke all on function public.app_cpe_recap_rank_2026(text) from public,anon,authenticated;
grant execute on function public.app_cpe_recap_rank_2026(text) to anon,authenticated;

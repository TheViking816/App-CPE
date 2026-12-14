create table private.app_cpe_extra_pay (
  user_id uuid not null references public.app_cpe_users(id) on delete cascade,
  month_key text not null check (month_key ~ '^[0-9]{4}-(06|12)$'),
  gross_cents integer not null check (gross_cents >= 0),
  included boolean not null,
  primary key (user_id, month_key)
);
alter table private.app_cpe_extra_pay enable row level security;
revoke all on private.app_cpe_extra_pay from public, anon, authenticated;

create function public.app_cpe_get_extra_pay(p_token text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_user public.app_cpe_users;
begin
  v_user := public.app_cpe_user_from_token(p_token);
  if v_user.id is null then raise exception 'Sesión no válida'; end if;
  return coalesce((select jsonb_object_agg(month_key,
    jsonb_build_object('cents', gross_cents, 'included', included))
    from private.app_cpe_extra_pay where user_id = v_user.id), '{}'::jsonb);
end;
$$;

create function public.app_cpe_set_extra_pay(p_token text, p_month text, p_cents integer, p_included boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_user public.app_cpe_users;
begin
  v_user := public.app_cpe_user_from_token(p_token);
  if v_user.id is null then raise exception 'Sesión no válida'; end if;
  if p_month is null or p_month !~ '^[0-9]{4}-(06|12)$'
    or p_cents is null or p_cents < 0 or p_included is null then
    raise exception 'Datos de paga extra no válidos';
  end if;
  insert into private.app_cpe_extra_pay(user_id, month_key, gross_cents, included)
    values (v_user.id, p_month, p_cents, p_included)
    on conflict (user_id, month_key) do update
      set gross_cents = excluded.gross_cents, included = excluded.included;
  return jsonb_build_object('cents', p_cents, 'included', p_included);
end;
$$;

revoke all on function public.app_cpe_get_extra_pay(text) from public, anon, authenticated;
revoke all on function public.app_cpe_set_extra_pay(text,text,integer,boolean) from public, anon, authenticated;
grant execute on function public.app_cpe_get_extra_pay(text) to anon, authenticated;
grant execute on function public.app_cpe_set_extra_pay(text,text,integer,boolean) to anon, authenticated;

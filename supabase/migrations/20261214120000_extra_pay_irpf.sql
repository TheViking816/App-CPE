alter table private.app_cpe_extra_pay
  add column irpf numeric check (irpf between 0 and 100 and irpf = round(irpf, 2));

create or replace function public.app_cpe_get_extra_pay(p_token text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_user public.app_cpe_users;
begin
  v_user := public.app_cpe_user_from_token(p_token);
  if v_user.id is null then raise exception 'Sesión no válida'; end if;
  return coalesce((select jsonb_object_agg(month_key,
    jsonb_build_object('cents', gross_cents, 'included', included, 'irpf', irpf))
    from private.app_cpe_extra_pay where user_id = v_user.id), '{}'::jsonb);
end;
$$;

create function public.app_cpe_save_extra_pay(p_token text, p_month text, p_cents integer, p_included boolean, p_irpf numeric)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_user public.app_cpe_users;
begin
  v_user := public.app_cpe_user_from_token(p_token);
  if v_user.id is null then raise exception 'Sesión no válida'; end if;
  if p_month is null or p_month !~ '^[0-9]{4}-(06|12)$'
    or p_cents is null or p_cents < 0 or p_included is null
    or p_irpf not between 0 and 100 or p_irpf <> round(p_irpf, 2) then
    raise exception 'Datos de paga extra no válidos';
  end if;
  insert into private.app_cpe_extra_pay(user_id, month_key, gross_cents, included, irpf)
    values (v_user.id, p_month, p_cents, p_included, p_irpf)
    on conflict (user_id, month_key) do update
      set gross_cents = excluded.gross_cents, included = excluded.included, irpf = excluded.irpf;
  return jsonb_build_object('cents', p_cents, 'included', p_included, 'irpf', p_irpf);
end;
$$;

revoke all on function public.app_cpe_get_extra_pay(text) from public, anon, authenticated;
revoke all on function public.app_cpe_save_extra_pay(text,text,integer,boolean,numeric) from public, anon, authenticated;
grant execute on function public.app_cpe_get_extra_pay(text) to anon, authenticated;
grant execute on function public.app_cpe_save_extra_pay(text,text,integer,boolean,numeric) to anon, authenticated;

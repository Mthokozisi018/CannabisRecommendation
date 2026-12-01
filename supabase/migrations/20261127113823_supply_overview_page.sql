create index if not exists supply_deliveries_store_created_page_idx
  on public.supply_deliveries (store_id, created_at desc, id desc);
create index if not exists supply_delivery_items_store_category_delivery_idx
  on public.supply_delivery_items (store_id, category_snapshot, delivery_id);
create index if not exists supply_deliveries_store_recorder_idx
  on public.supply_deliveries (store_id, recorded_by) where recorded_by is not null;

create function public.manager_supply_overview_page(
  p_period text default 'all', p_supplier uuid default null,
  p_recorder uuid default null, p_category text default null, p_page integer default 1
) returns jsonb language plpgsql security definer set search_path = pg_catalog, public as $$
declare
  v_store uuid := public.current_staff_store_id();
  v_start timestamptz;
  v_end timestamptz;
  v_total bigint;
  v_page integer;
  v_rows jsonb;
  v_suppliers jsonb;
  v_recorders jsonb;
begin
  if auth.uid() is null or v_store is null or not public.is_greenchoice_manager() then
    raise exception 'Manager access denied';
  end if;
  if p_period not in ('week', 'month', 'all') or p_page < 1 or p_page > 10000
    or (p_category is not null and p_category not in
      ('Flower', 'Pre-Rolls', 'Edibles', 'Accessories', 'Concentrates', 'Vape')) then
    raise exception 'Invalid supply overview filter';
  end if;
  if p_period = 'week' then
    v_start := date_trunc('week', now() at time zone 'Africa/Johannesburg') at time zone 'Africa/Johannesburg';
    v_end := v_start + interval '7 days';
  elsif p_period = 'month' then
    v_start := date_trunc('month', now() at time zone 'Africa/Johannesburg') at time zone 'Africa/Johannesburg';
    v_end := (date_trunc('month', now() at time zone 'Africa/Johannesburg') + interval '1 month') at time zone 'Africa/Johannesburg';
  end if;

  select count(*) into v_total from public.supply_deliveries d
    where d.store_id = v_store
      and (v_start is null or d.created_at >= v_start)
      and (v_end is null or d.created_at < v_end)
      and (p_supplier is null or d.supplier_id = p_supplier)
      and (p_recorder is null or d.recorded_by = p_recorder)
      and (p_category is null or exists (
        select 1 from public.supply_delivery_items i
        where i.delivery_id = d.id and i.store_id = v_store
          and (i.category_snapshot = p_category or
            (p_category = 'Vape' and i.category_snapshot in ('Vape Cartridges', 'Disposable Vapes')))));
  v_page := least(p_page, greatest(1, ceil(v_total::numeric / 10)::integer));

  select coalesce(jsonb_agg(to_jsonb(d) || jsonb_build_object('items',
    coalesce((select jsonb_agg(to_jsonb(i) order by i.id)
      from public.supply_delivery_items i where i.delivery_id = d.id and i.store_id = v_store), '[]'::jsonb))
    order by d.created_at desc, d.id desc), '[]'::jsonb) into v_rows
  from (select d.id, d.supplier_id, d.supplier_name_snapshot, d.reference, d.created_at,
          d.received_at, d.recorded_by, d.total_cost
        from public.supply_deliveries d
        where d.store_id = v_store
          and (v_start is null or d.created_at >= v_start)
          and (v_end is null or d.created_at < v_end)
          and (p_supplier is null or d.supplier_id = p_supplier)
          and (p_recorder is null or d.recorded_by = p_recorder)
          and (p_category is null or exists (
            select 1 from public.supply_delivery_items i
            where i.delivery_id = d.id and i.store_id = v_store
              and (i.category_snapshot = p_category or
                (p_category = 'Vape' and i.category_snapshot in ('Vape Cartridges', 'Disposable Vapes')))))
        order by d.created_at desc, d.id desc
        limit 10 offset (v_page - 1) * 10) d;

  select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name) order by s.name), '[]'::jsonb)
    into v_suppliers from public.suppliers s where s.store_id = v_store;
  select coalesce(jsonb_agg(jsonb_build_object('id', r.recorded_by, 'name',
    coalesce(nullif(trim(sp.full_name), ''), nullif(trim(concat_ws(' ', sp.first_name, sp.surname)), ''),
      sp.email, 'Former manager (' || left(r.recorded_by::text, 8) || ')')) order by r.recorded_by), '[]'::jsonb)
    into v_recorders
    from (select distinct recorded_by from public.supply_deliveries
      where store_id = v_store and recorded_by is not null) r
    left join lateral (select full_name, first_name, surname, email from public.staff_profiles
      where store_id = v_store and (auth_user_id = r.recorded_by or user_id = r.recorded_by)
      limit 1) sp on true;
  return jsonb_build_object('rows', v_rows, 'total', v_total, 'page', v_page,
    'suppliers', v_suppliers, 'recorders', v_recorders);
end $$;
revoke all on function public.manager_supply_overview_page(text, uuid, uuid, text, integer) from public, anon, authenticated;
grant execute on function public.manager_supply_overview_page(text, uuid, uuid, text, integer) to authenticated;

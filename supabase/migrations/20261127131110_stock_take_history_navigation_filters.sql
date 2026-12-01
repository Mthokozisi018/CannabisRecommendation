-- Keep product facets with new physical-count history so discontinued products
-- remain filterable. Older rows use the product record when it still exists.
alter table public.stock_take_entries
  add column if not exists subcategory_snapshot text,
  add column if not exists cultivation_type_snapshot text;

-- Capture facets for existing entries while the product still exists. This is
-- a one-time metadata backfill; completed quantities, reasons and dates stay fixed.
alter table public.stock_take_entries disable trigger stock_take_entries_immutable;
update public.stock_take_entries e
set subcategory_snapshot = p.subcategory,
    cultivation_type_snapshot = p.cultivation_type
from public.products p
where p.id = e.product_id and p.store_id = e.store_id
  and (e.subcategory_snapshot is null or e.cultivation_type_snapshot is null);
alter table public.stock_take_entries enable trigger stock_take_entries_immutable;

create or replace function private.snapshot_stock_take_product_facets()
returns trigger language plpgsql set search_path = pg_catalog, public as $$
begin
  if new.product_id is not null then
    select p.subcategory, p.cultivation_type
      into new.subcategory_snapshot, new.cultivation_type_snapshot
      from public.products p
      where p.id = new.product_id and p.store_id = new.store_id;
  end if;
  return new;
end; $$;
create trigger stock_take_entry_product_facets
  before insert on public.stock_take_entries
  for each row execute function private.snapshot_stock_take_product_facets();

create or replace function public.search_manager_stock_take_history(p_filters jsonb default '{}'::jsonb)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare v_store uuid := public.current_staff_store_id(); v_result jsonb;
  v_page integer := greatest(1, least(100000, coalesce((p_filters->>'page')::integer, 1)));
  v_size integer := case when p_filters->>'pageSize' in ('25','50','100') then (p_filters->>'pageSize')::integer else 25 end;
  v_start timestamptz; v_end timestamptz;
begin
  if auth.uid() is null or v_store is null or not public.is_greenchoice_manager() then
    raise exception 'Manager access denied';
  end if;
  if p_filters->>'startDate' ~ '^\d{4}-\d{2}-\d{2}$' then
    v_start := (p_filters->>'startDate')::date::timestamp at time zone 'Africa/Johannesburg';
  end if;
  if p_filters->>'endDate' ~ '^\d{4}-\d{2}-\d{2}$' then
    v_end := ((p_filters->>'endDate')::date + 1)::timestamp at time zone 'Africa/Johannesburg';
  end if;
  with filtered as (
    select e.id, e.session_id, e.product_id, e.product_name_snapshot, e.product_image_snapshot,
      e.category_snapshot, e.package_size_grams_snapshot, e.unit_snapshot, e.location,
      e.previous_quantity, e.counted_quantity, e.difference, e.discrepancy_reason,
      e.notes, e.loss_value, e.completed_at, s.reference, s.actor_id, s.actor_name_snapshot,
      s.reason as session_reason, s.notes as session_notes
    from public.stock_take_entries e
    join public.stock_take_sessions s on s.id = e.session_id and s.store_id = v_store
    left join public.products p on p.id = e.product_id and p.store_id = v_store
    where e.store_id = v_store
      and (nullif(p_filters->>'search','') is null or e.product_name_snapshot ilike '%' || (p_filters->>'search') || '%')
      and (nullif(p_filters->>'productName','') is null or e.product_name_snapshot = p_filters->>'productName')
      and (v_start is null or e.completed_at >= v_start)
      and (v_end is null or e.completed_at < v_end)
      and (nullif(p_filters->>'category','') is null or e.category_snapshot = p_filters->>'category')
      and (nullif(p_filters->>'subcategory','') is null or coalesce(e.subcategory_snapshot,p.subcategory,'') = p_filters->>'subcategory')
      and (nullif(p_filters->>'cultivationType','') is null or coalesce(e.cultivation_type_snapshot,p.cultivation_type,'') = p_filters->>'cultivationType')
      and (nullif(p_filters->>'location','') is null or e.location = p_filters->>'location')
      and (nullif(p_filters->>'actorId','') is null or s.actor_id::text = p_filters->>'actorId')
      and (nullif(p_filters->>'reason','') is null or s.reason = p_filters->>'reason')
      and (nullif(p_filters->>'packaging','') is null
        or (p_filters->>'packaging' = 'loose' and e.category_snapshot = 'Flower' and e.package_size_grams_snapshot is null)
        or (p_filters->>'packaging' = 'none' and e.category_snapshot <> 'Flower' and e.package_size_grams_snapshot is null)
        or (case when p_filters->>'packaging' ~ '^[0-9]+(\.[0-9]+)?$'
          then e.package_size_grams_snapshot = (p_filters->>'packaging')::numeric else false end))
      and (nullif(p_filters->>'status','') is null
        or (p_filters->>'status' = 'loss' and e.difference < 0)
        or (p_filters->>'status' = 'gain' and e.difference > 0)
        or (p_filters->>'status' = 'accurate' and e.difference = 0))
  ), totals as (
    select count(*)::integer as products_counted,
      count(distinct session_id)::integer as total_stock_takes,
      count(*) filter (where difference < 0)::integer as stock_losses,
      count(*) filter (where difference > 0)::integer as stock_gains,
      count(*) filter (where difference = 0)::integer as accurate_counts,
      coalesce(sum(loss_value),0)::numeric(14,2) as inventory_loss_value,
      count(*) filter (where difference < 0 and loss_value is null)::integer as unknown_cost_losses,
      max(completed_at) as last_stock_take
    from filtered
  ), page_rows as (
    select * from filtered
    order by case when p_filters->>'sort' = 'oldest' then completed_at end asc,
      case when p_filters->>'sort' = 'oldest' then id end asc,
      completed_at desc, id desc
    limit v_size offset (v_page - 1) * v_size
  )
  select jsonb_build_object('summary',(select to_jsonb(t) from totals t),
    'rows',coalesce((select jsonb_agg(to_jsonb(r)) from page_rows r),'[]'::jsonb),
    'page',v_page,'pageSize',v_size) into v_result;
  return v_result;
end; $$;

create or replace function public.manager_stock_take_filter_options()
returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare v_store uuid := public.current_staff_store_id();
begin
  if auth.uid() is null or v_store is null or not public.is_greenchoice_manager() then
    raise exception 'Manager access denied';
  end if;
  return jsonb_build_object(
    'categories', (select coalesce(jsonb_agg(category_snapshot order by category_snapshot),'[]'::jsonb)
      from (select distinct category_snapshot from public.stock_take_entries where store_id = v_store) c),
    'packaging', (select coalesce(jsonb_agg(package_size_grams_snapshot order by package_size_grams_snapshot),'[]'::jsonb)
      from (select distinct package_size_grams_snapshot from public.stock_take_entries
        where store_id = v_store and package_size_grams_snapshot is not null) p),
    'actors', (select coalesce(jsonb_agg(jsonb_build_object('id',actor_id,'name',actor_name_snapshot)
      order by actor_name_snapshot),'[]'::jsonb) from
      (select distinct actor_id,actor_name_snapshot from public.stock_take_sessions where store_id = v_store) a),
    'reasons', (select coalesce(jsonb_agg(reason order by reason),'[]'::jsonb) from
      (select distinct reason from public.stock_take_sessions where store_id = v_store and reason is not null) r),
    'products', (select coalesce(jsonb_agg(jsonb_build_object('name',name,'category',category,
      'subcategory',subcategory,'cultivationType',cultivation_type,'count',entry_count)
      order by category,name),'[]'::jsonb) from (
        select e.product_name_snapshot as name, e.category_snapshot as category,
          coalesce(e.subcategory_snapshot,p.subcategory) as subcategory,
          coalesce(e.cultivation_type_snapshot,p.cultivation_type) as cultivation_type,
          count(*)::integer as entry_count
        from public.stock_take_entries e
        left join public.products p on p.id = e.product_id and p.store_id = v_store
        where e.store_id = v_store
        group by e.product_name_snapshot,e.category_snapshot,
          coalesce(e.subcategory_snapshot,p.subcategory), coalesce(e.cultivation_type_snapshot,p.cultivation_type)
      ) product_options)
  );
end; $$;

revoke all on function public.search_manager_stock_take_history(jsonb) from public,anon,authenticated;
grant execute on function public.search_manager_stock_take_history(jsonb) to authenticated;
revoke all on function public.manager_stock_take_filter_options() from public,anon,authenticated;
grant execute on function public.manager_stock_take_filter_options() to authenticated;

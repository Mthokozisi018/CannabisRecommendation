-- Customer attribution comes only from sold allocations attached to the sale
-- item and the originating supplier lot. Product identity is used solely for
-- deduplication and to flag unattributed historical sale lines.
create or replace function public.manager_supplier_customer_share(
  p_supplier_id uuid, p_search text default '', p_category text default '',
  p_start date default null, p_end date default null, p_page integer default 1
) returns jsonb language plpgsql stable security definer
set search_path = pg_catalog, public as $$
declare
  v_store uuid := public.current_staff_store_id();
  v_result jsonb;
  v_page integer := greatest(1, least(coalesce(p_page, 1), 100000));
begin
  if auth.uid() is null or v_store is null or not public.is_greenchoice_manager() then
    raise exception 'Manager access denied';
  end if;
  if not exists (select 1 from public.supplier_identities
      where id = p_supplier_id and store_id = v_store) then
    raise exception 'Supplier not found in this store';
  end if;
  if p_start is not null and p_end is not null and p_start > p_end then
    raise exception 'Start date must be on or before end date';
  end if;

  with attributed as (
    select s.customer_id, si.product_id, si.id as sale_item_id,
      coalesce(nullif(btrim(c.full_name), ''), nullif(btrim(s.customer_name_snapshot), '')) as customer_name,
      coalesce(nullif(btrim(si.category_snapshot), ''), 'Uncategorised') as category,
      si.product_name_snapshot as product_name, s.created_at as purchased_at
    from public.pos_sales s
    join public.pos_sale_items si on si.sale_id = s.id
    left join public.pos_customers c on c.id = s.customer_id and c.store_id = v_store
    where s.store_id = v_store and s.status = 'completed'
      and s.customer_id is not null and coalesce(s.refunded_amount, 0) = 0
      and exists (
        select 1 from public.stock_allocations a
        join public.stock_lots l on l.id = a.lot_id and l.store_id = v_store
        where a.sale_item_id = si.id and a.store_id = v_store and a.status = 'sold'
          and a.product_id = si.product_id and l.product_id = si.product_id
          and l.supplier_id = p_supplier_id
      )
  ), filtered as (
    select * from attributed
    where customer_name is not null
      and (nullif(btrim(p_search), '') is null or
        customer_name ilike '%' || btrim(p_search) || '%' or
        product_name ilike '%' || btrim(p_search) || '%' or
        category ilike '%' || btrim(p_search) || '%')
      and (nullif(btrim(p_category), '') is null or category = btrim(p_category))
      and (p_start is null or purchased_at >= (p_start::timestamp at time zone 'Africa/Johannesburg'))
      and (p_end is null or purchased_at < ((p_end + 1)::timestamp at time zone 'Africa/Johannesburg'))
  ), unique_purchases as (
    select distinct on (customer_id, product_id)
      customer_id, product_id, customer_name, category, product_name, purchased_at, sale_item_id
    from filtered
    order by customer_id, product_id, purchased_at desc, sale_item_id desc
  ), page_rows as (
    select customer_id, product_id, customer_name, category, product_name
    from unique_purchases
    order by customer_name, product_name, customer_id, product_id
    limit 25 offset (v_page - 1) * 25
  )
  select jsonb_build_object(
    'rows', coalesce((select jsonb_agg(to_jsonb(r)) from page_rows r), '[]'::jsonb),
    'total', (select count(*) from unique_purchases),
    'categories', coalesce((select jsonb_agg(category order by category)
      from (select distinct category from attributed where customer_name is not null) x), '[]'::jsonb),
    'unattributed_count', (
      select count(*) from public.pos_sale_items si
      join public.pos_sales s on s.id = si.sale_id and s.store_id = v_store
      where s.status = 'completed' and s.customer_id is not null
        and coalesce(s.refunded_amount, 0) = 0
        and exists (select 1 from public.stock_lots l where l.store_id = v_store
          and l.supplier_id = p_supplier_id and l.product_id = si.product_id)
        and not exists (select 1 from public.stock_allocations a
          where a.store_id = v_store and a.sale_item_id = si.id and a.status = 'sold')
    ),
    'excluded_partial_count', (
      select count(distinct s.id) from public.pos_sales s
      join public.pos_sale_items si on si.sale_id = s.id
      where s.store_id = v_store and s.status = 'completed' and s.customer_id is not null
        and s.refunded_amount > 0 and s.refunded_amount < s.total
        and exists (select 1 from public.stock_allocations a
          join public.stock_lots l on l.id = a.lot_id and l.store_id = v_store
          where a.store_id = v_store and a.sale_item_id = si.id and a.status = 'sold'
            and l.supplier_id = p_supplier_id)
    )
  ) into v_result;
  return v_result;
end; $$;

revoke all on function public.manager_supplier_customer_share(uuid,text,text,date,date,integer)
  from public, anon, authenticated;
grant execute on function public.manager_supplier_customer_share(uuid,text,text,date,date,integer)
  to authenticated;

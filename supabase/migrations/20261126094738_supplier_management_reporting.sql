create or replace function public.manager_supplier_directory(p_search text default '',p_supply_type text default '',
  p_sort text default 'asc',p_page integer default 1,p_page_size integer default 25)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare v_store uuid:=public.current_staff_store_id(); v_result jsonb;
begin
  if auth.uid() is null or v_store is null or not public.is_greenchoice_manager() then
    raise exception 'Manager access denied';
  end if;
  with suppliers_scoped as (
    select s.id,s.name,s.phone,s.email,s.status,
      exists(select 1 from public.supply_deliveries d
        join public.supply_delivery_items di on di.delivery_id=d.id and di.store_id=v_store
        where d.store_id=v_store and d.supplier_id=s.id and di.acquisition_type='purchase')
        or exists(select 1 from public.stock_lots l where l.store_id=v_store and l.supplier_id=s.id
          and l.acquisition_type='purchase') as has_purchase,
      exists(select 1 from public.supply_deliveries d
        join public.supply_delivery_items di on di.delivery_id=d.id and di.store_id=v_store
        where d.store_id=v_store and d.supplier_id=s.id and di.acquisition_type='consignment')
        or exists(select 1 from public.stock_lots l where l.store_id=v_store and l.supplier_id=s.id
          and l.acquisition_type='consignment') as has_consignment,
      (select count(distinct di.product_id) from public.supply_deliveries d
        join public.supply_delivery_items di on di.delivery_id=d.id and di.store_id=v_store
        where d.store_id=v_store and d.supplier_id=s.id)::integer as products_supplied
    from public.suppliers s where s.store_id=v_store
      and (nullif(btrim(p_search),'') is null or s.name ilike '%'||btrim(p_search)||'%')
  ), typed as (
    select *,case when has_purchase and has_consignment then 'Both'
      when has_consignment then 'Consignment' else 'Direct Purchase' end supply_type
    from suppliers_scoped
  ), filtered as (
    select * from typed where nullif(p_supply_type,'') is null or supply_type=p_supply_type
  ), page_rows as (
    select * from filtered
    order by case when p_sort='desc' then lower(name) end desc,
      case when p_sort<>'desc' then lower(name) end asc,id
    limit greatest(1,least(coalesce(p_page_size,25),100))
    offset (greatest(1,coalesce(p_page,1))-1)*greatest(1,least(coalesce(p_page_size,25),100))
  )
  select jsonb_build_object('total',(select count(*) from filtered),
    'rows',coalesce((select jsonb_agg(to_jsonb(page_rows)) from page_rows),'[]'::jsonb))
  into v_result;
  return v_result;
end $$;

create function public.manager_supplier_filter_options(p_supplier_id uuid)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare v_store uuid:=public.current_staff_store_id(); v_result jsonb;
begin
  if auth.uid() is null or v_store is null or not public.is_greenchoice_manager() then
    raise exception 'Manager access denied';
  end if;
  if not exists(select 1 from public.suppliers where id=p_supplier_id and store_id=v_store) then
    raise exception 'Supplier unavailable';
  end if;
  select jsonb_build_object(
    'categories',coalesce((select jsonb_agg(category order by category) from
      (select distinct p.category from public.stock_lots l join public.products p on p.id=l.product_id
       where l.store_id=v_store and l.supplier_id=p_supplier_id and p.category is not null) c),'[]'::jsonb),
    'packaging',coalesce((select jsonb_agg(package_size_grams order by package_size_grams) from
      (select distinct p.package_size_grams from public.stock_lots l join public.products p on p.id=l.product_id
       where l.store_id=v_store and l.supplier_id=p_supplier_id and p.package_size_grams is not null) w),'[]'::jsonb))
  into v_result;
  return v_result;
end $$;
revoke all on function public.manager_supplier_filter_options(uuid) from public,anon,authenticated;
grant execute on function public.manager_supplier_filter_options(uuid) to authenticated;

create function public.manager_supplier_statement_totals(p_supplier_id uuid,p_start date,p_end date)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare v_store uuid:=public.current_staff_store_id(); v_from timestamptz;
  v_until timestamptz; v_result jsonb;
begin
  if auth.uid() is null or v_store is null or not public.is_greenchoice_manager() then
    raise exception 'Manager access denied';
  end if;
  if p_start is null or p_end is null or p_end<p_start or p_end-p_start>366 then
    raise exception 'Invalid statement date range';
  end if;
  if not exists(select 1 from public.suppliers where id=p_supplier_id and store_id=v_store) then
    raise exception 'Supplier unavailable';
  end if;
  v_from:=p_start::timestamp at time zone 'Africa/Johannesburg';
  v_until:=(p_end+1)::timestamp at time zone 'Africa/Johannesburg';
  with sale_amounts as (
    select a.quantity*a.supplier_unit_cost amount,s.created_at
    from public.stock_allocations a join public.stock_lots l on l.id=a.lot_id
    join public.pos_sale_items si on si.id=a.sale_item_id
    join public.pos_sales s on s.id=si.sale_id
    where a.store_id=v_store and l.supplier_id=p_supplier_id
      and l.acquisition_type='consignment' and a.status='sold'
  ), events as (
    select amount,created_at from sale_amounts
    union all
    select j.amount,j.created_at from public.supplier_liability_adjustments j
      where j.store_id=v_store and j.supplier_id=p_supplier_id
    union all
    select case when p.entry_kind='payment' then -p.amount else p.amount end,
      (p.payment_date::timestamp at time zone 'Africa/Johannesburg')
    from public.supplier_consignment_payments p
      where p.store_id=v_store and p.supplier_id=p_supplier_id
  ), receipt_totals as (
    select coalesce(sum(di.line_total),0)::numeric(14,2) value
    from public.supply_delivery_items di join public.supply_deliveries d on d.id=di.delivery_id
    where di.store_id=v_store and d.store_id=v_store and d.supplier_id=p_supplier_id
      and d.received_at>=v_from and d.received_at<v_until
  ), payment_totals as (
    select coalesce(sum(case when p.entry_kind='payment' then p.amount else -p.amount end),0)::numeric(14,2) value
    from public.supplier_consignment_payments p
    where p.store_id=v_store and p.supplier_id=p_supplier_id
      and p.payment_date between p_start and p_end
  ), adjustment_totals as (
    select coalesce(sum(j.amount),0)::numeric(14,2) value
    from public.supplier_liability_adjustments j
    where j.store_id=v_store and j.supplier_id=p_supplier_id
      and j.created_at>=v_from and j.created_at<v_until
  )
  select jsonb_build_object(
    'openingBalance',coalesce((select sum(amount) from events where created_at<v_from),0),
    'closingBalance',coalesce((select sum(amount) from events where created_at<v_until),0),
    'consignmentSold',coalesce((select sum(amount) from sale_amounts
      where created_at>=v_from and created_at<v_until),0),
    'stockReceived',(select value from receipt_totals),
    'payments',(select value from payment_totals),
    'adjustments',(select value from adjustment_totals),
    'adjustmentRows',coalesce((select jsonb_agg(jsonb_build_object(
      'date',j.created_at,'saleId',j.sale_id,'amount',j.amount,'reason',j.reason)
      order by j.created_at,j.id) from public.supplier_liability_adjustments j
      where j.store_id=v_store and j.supplier_id=p_supplier_id
        and j.created_at>=v_from and j.created_at<v_until),'[]'::jsonb))
  into v_result;
  return v_result;
end $$;
revoke all on function public.manager_supplier_statement_totals(uuid,date,date) from public,anon,authenticated;
grant execute on function public.manager_supplier_statement_totals(uuid,date,date) to authenticated;

create index if not exists supply_deliveries_supplier_date_idx
  on public.supply_deliveries(store_id,supplier_id,received_at desc);
create index if not exists supply_delivery_items_delivery_type_idx
  on public.supply_delivery_items(delivery_id,acquisition_type,product_id);
create index if not exists stock_allocations_sale_status_idx
  on public.stock_allocations(sale_item_id,status,lot_id);
create index if not exists supplier_liability_adjustments_sale_idx
  on public.supplier_liability_adjustments(sale_id,created_at);

create index if not exists suppliers_store_name_trgm_idx
  on public.suppliers using gin (name gin_trgm_ops);
create index if not exists pos_sale_items_supplier_search_idx
  on public.pos_sale_items using gin (product_name_snapshot gin_trgm_ops);
create index if not exists supply_delivery_items_supplier_search_idx
  on public.supply_delivery_items using gin (product_name_snapshot gin_trgm_ops);

create or replace function public.manager_supplier_statement_totals(p_supplier_id uuid,p_start date,p_end date)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare v_store uuid:=public.current_staff_store_id(); v_from timestamptz;
  v_until timestamptz; v_result jsonb;
begin
  if auth.uid() is null or v_store is null or not public.is_greenchoice_manager() then
    raise exception 'Manager access denied';
  end if;
  if p_start is null or p_end is null or p_end<p_start then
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

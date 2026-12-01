create or replace function public.manager_supplier_filter_options(p_supplier_id uuid)
returns jsonb language plpgsql stable security invoker set search_path=pg_catalog,public as $$
declare v_store uuid:=public.current_staff_store_id(); v_result jsonb;
begin
  if auth.uid() is null or v_store is null or not public.is_greenchoice_manager() then
    raise exception 'Manager access denied';
  end if;
  if not exists(select 1 from public.suppliers where id=p_supplier_id and store_id=v_store) then
    raise exception 'Supplier unavailable';
  end if;
  with supplied_products as (
    select l.product_id from public.stock_lots l where l.store_id=v_store and l.supplier_id=p_supplier_id
    union
    select di.product_id from public.supply_deliveries d
      join public.supply_delivery_items di on di.delivery_id=d.id and di.store_id=v_store
      where d.store_id=v_store and d.supplier_id=p_supplier_id
  ), product_options as (
    select distinct p.category,p.package_size_grams from supplied_products sp
      join public.products p on p.id=sp.product_id and p.store_id=v_store
  )
  select jsonb_build_object(
    'categories',coalesce((select jsonb_agg(category order by category)
      from (select distinct category from product_options where category is not null) c),'[]'::jsonb),
    'packaging',coalesce((select jsonb_agg(package_size_grams order by package_size_grams)
      from (select distinct package_size_grams from product_options
        where package_size_grams is not null) w),'[]'::jsonb))
  into v_result;
  return v_result;
end $$;

create function private.snapshot_supplier_reversal_balance() returns trigger
language plpgsql security definer set search_path=pg_catalog,public,private as $$
declare v_due numeric(14,2); v_paid numeric(14,2);
begin
  if new.entry_kind<>'reversal' or new.remaining_balance is not null then return new; end if;
  select coalesce(sum(a.quantity*a.supplier_unit_cost
    +coalesce((select sum(j.amount) from public.supplier_liability_adjustments j
      where j.stock_allocation_id=a.id),0)),0)
    into v_due from public.stock_allocations a join public.stock_lots l on l.id=a.lot_id
    where a.store_id=new.store_id and l.supplier_id=new.supplier_id
      and l.acquisition_type='consignment' and a.status='sold';
  select coalesce(sum(case when entry_kind='payment' then amount else -amount end),0)
    into v_paid from public.supplier_consignment_payments
    where store_id=new.store_id and supplier_id=new.supplier_id;
  new.remaining_balance:=v_due-v_paid+new.amount;
  return new;
end $$;
create trigger snapshot_supplier_reversal_balance before insert on public.supplier_consignment_payments
  for each row execute function private.snapshot_supplier_reversal_balance();

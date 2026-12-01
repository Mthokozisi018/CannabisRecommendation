create function public.manager_supplier_supply_type(p_supplier_id uuid)
returns text language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare v_store uuid:=public.current_staff_store_id(); v_purchase boolean; v_consignment boolean;
begin
  if auth.uid() is null or v_store is null or not public.is_greenchoice_manager() then
    raise exception 'Manager access denied';
  end if;
  if not exists(select 1 from public.suppliers where id=p_supplier_id and store_id=v_store) then
    raise exception 'Supplier unavailable';
  end if;
  select exists(select 1 from public.supply_deliveries d
      join public.supply_delivery_items di on di.delivery_id=d.id and di.store_id=v_store
      where d.store_id=v_store and d.supplier_id=p_supplier_id and di.acquisition_type='purchase')
    or exists(select 1 from public.stock_lots l where l.store_id=v_store
      and l.supplier_id=p_supplier_id and l.acquisition_type='purchase'),
    exists(select 1 from public.supply_deliveries d
      join public.supply_delivery_items di on di.delivery_id=d.id and di.store_id=v_store
      where d.store_id=v_store and d.supplier_id=p_supplier_id and di.acquisition_type='consignment')
    or exists(select 1 from public.stock_lots l where l.store_id=v_store
      and l.supplier_id=p_supplier_id and l.acquisition_type='consignment')
    into v_purchase,v_consignment;
  return case when v_purchase and v_consignment then 'Both'
    when v_consignment then 'Consignment' else 'Direct Purchase' end;
end $$;
revoke all on function public.manager_supplier_supply_type(uuid) from public,anon,authenticated;
grant execute on function public.manager_supplier_supply_type(uuid) to authenticated;

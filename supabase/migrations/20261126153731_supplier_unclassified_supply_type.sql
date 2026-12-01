-- Supplier registrations without receipts have no known acquisition type.
create or replace function public.manager_supplier_directory(p_search text default '',p_supply_type text default '',
  p_sort text default 'asc',p_page integer default 1,p_page_size integer default 25)
returns jsonb language plpgsql stable security invoker set search_path=pg_catalog,public as $$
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
      when has_consignment then 'Consignment' when has_purchase then 'Direct Purchase' else 'Not recorded' end supply_type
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


create or replace function public.manager_supplier_supply_type(p_supplier_id uuid)
returns text language plpgsql stable security invoker set search_path=pg_catalog,public as $$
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
    when v_consignment then 'Consignment' when v_purchase then 'Direct Purchase' else 'Not recorded' end;
end $$;

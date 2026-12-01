create function public.manager_supplier_directory(p_search text default '',p_supply_type text default '',
  p_sort text default 'asc',p_page integer default 1,p_page_size integer default 25)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare v_store uuid:=public.current_staff_store_id(); v_result jsonb;
begin
  if auth.uid() is null or v_store is null or not public.is_greenchoice_manager() then
    raise exception 'Manager access denied';
  end if;
  with suppliers_scoped as (
    select s.id,s.name,s.phone,s.email,s.status,
      exists(select 1 from public.stock_lots l where l.store_id=v_store and l.supplier_id=s.id
        and l.acquisition_type='purchase') as has_purchase,
      exists(select 1 from public.stock_lots l where l.store_id=v_store and l.supplier_id=s.id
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
revoke all on function public.manager_supplier_directory(text,text,text,integer,integer) from public,anon,authenticated;
grant execute on function public.manager_supplier_directory(text,text,text,integer,integer) to authenticated;

create function public.manager_supplier_overview(p_supplier_id uuid)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare v_store uuid:=public.current_staff_store_id(); v_result jsonb;
begin
  if auth.uid() is null or v_store is null or not public.is_greenchoice_manager() then
    raise exception 'Manager access denied';
  end if;
  if not exists(select 1 from public.suppliers where id=p_supplier_id and store_id=v_store) then
    raise exception 'Supplier unavailable';
  end if;
  with lot_totals as (
    select
      coalesce(sum(di.quantity) filter(where l.acquisition_type='consignment' and p.category='Flower'
        and p.package_size_grams is null),0) received_grams,
      coalesce(sum(di.quantity) filter(where l.acquisition_type='consignment' and p.category='Flower'
        and p.package_size_grams is not null),0) received_packages,
      coalesce(sum(di.quantity) filter(where l.acquisition_type='consignment' and p.category<>'Flower'),0) received_units,
      coalesce(sum(l.bank_quantity+l.floor_quantity+l.reserved_quantity)
        filter(where l.acquisition_type='consignment' and p.category='Flower' and p.package_size_grams is null),0) remaining_grams,
      coalesce(sum(l.bank_quantity+l.floor_quantity+l.reserved_quantity)
        filter(where l.acquisition_type='consignment' and p.category='Flower' and p.package_size_grams is not null),0) remaining_packages,
      coalesce(sum(l.bank_quantity+l.floor_quantity+l.reserved_quantity)
        filter(where l.acquisition_type='consignment' and p.category<>'Flower'),0) remaining_units
    from public.stock_lots l join public.products p on p.id=l.product_id
    left join public.supply_delivery_items di on di.id=l.delivery_item_id
    where l.store_id=v_store and l.supplier_id=p_supplier_id
  ), sold_totals as (
    select coalesce(sum(a.quantity) filter(where p.category='Flower' and p.package_size_grams is null),0) sold_grams,
      coalesce(sum(a.quantity) filter(where p.category='Flower' and p.package_size_grams is not null),0) sold_packages,
      coalesce(sum(a.quantity) filter(where p.category<>'Flower'),0) sold_units,
      coalesce(sum(a.quantity*a.supplier_unit_cost
        +coalesce((select sum(j.amount) from public.supplier_liability_adjustments j
          where j.stock_allocation_id=a.id),0)),0)::numeric(14,2) liabilities
    from public.stock_allocations a join public.stock_lots l on l.id=a.lot_id
    join public.products p on p.id=a.product_id
    where a.store_id=v_store and l.supplier_id=p_supplier_id
      and l.acquisition_type='consignment' and a.status='sold'
  ), payments as (
    select coalesce(sum(case when entry_kind='payment' then amount else -amount end),0)::numeric(14,2) total
    from public.supplier_consignment_payments where store_id=v_store and supplier_id=p_supplier_id
  )
  select jsonb_build_object(
    'supplier',(select to_jsonb(s) from public.suppliers s where s.id=p_supplier_id and s.store_id=v_store),
    'received',jsonb_build_object('grams',lt.received_grams,'packages',lt.received_packages,'units',lt.received_units),
    'sold',jsonb_build_object('grams',st.sold_grams,'packages',st.sold_packages,'units',st.sold_units),
    'remaining',jsonb_build_object('grams',lt.remaining_grams,'packages',lt.remaining_packages,'units',lt.remaining_units),
    'liabilities',st.liabilities,'paid',pay.total,
    'outstanding',greatest(0,st.liabilities-pay.total),
    'credit',greatest(0,pay.total-st.liabilities))
  into v_result from lot_totals lt cross join sold_totals st cross join payments pay;
  return v_result;
end $$;
revoke all on function public.manager_supplier_overview(uuid) from public,anon,authenticated;
grant execute on function public.manager_supplier_overview(uuid) to authenticated;

create function public.manager_supplier_tab(p_supplier_id uuid,p_tab text,p_filters jsonb default '{}'::jsonb)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare v_store uuid:=public.current_staff_store_id(); v_result jsonb;
  v_page integer:=greatest(1,least(100000,coalesce((p_filters->>'page')::integer,1)));
  v_size integer:=greatest(1,least(100,coalesce((p_filters->>'pageSize')::integer,25)));
  v_start timestamptz; v_end timestamptz;
begin
  if auth.uid() is null or v_store is null or not public.is_greenchoice_manager() then
    raise exception 'Manager access denied';
  end if;
  if not exists(select 1 from public.suppliers where id=p_supplier_id and store_id=v_store) then
    raise exception 'Supplier unavailable';
  end if;
  if p_filters->>'startDate' ~ '^\d{4}-\d{2}-\d{2}$' then
    v_start:=(p_filters->>'startDate')::date::timestamp at time zone 'Africa/Johannesburg';
  end if;
  if p_filters->>'endDate' ~ '^\d{4}-\d{2}-\d{2}$' then
    v_end:=((p_filters->>'endDate')::date+1)::timestamp at time zone 'Africa/Johannesburg';
  end if;
  if p_tab='sold' then
    with base as (
      select a.id,a.sale_item_id,a.quantity,si.product_name_snapshot as product_name,
        coalesce(si.image_snapshot,p.image_url) as image_url,si.category_snapshot as category,
        p.package_size_grams,case when si.category_snapshot='Flower' and p.package_size_grams is null
          then 'grams' when si.category_snapshot='Flower' then 'packages' else 'units' end as unit,
        l.acquisition_type as supply_type,a.supplier_unit_cost,si.unit_price as selling_price,
        (a.quantity*a.supplier_unit_cost)::numeric(14,2) as supplier_amount,
        (a.quantity*a.supplier_unit_cost+coalesce((select sum(j.amount)
          from public.supplier_liability_adjustments j where j.stock_allocation_id=a.id),0))::numeric(14,2) as net_liability,
        coalesce((select sum(pa.amount) from public.supplier_payment_allocations pa
          where pa.stock_allocation_id=a.id),0)::numeric(14,2) as allocated_payment,
        s.id as sale_id,s.created_at as sold_at,s.customer_name_snapshot as customer_name,
        s.customer_phone_snapshot as customer_phone,s.refunded_amount,
        coalesce(nullif(btrim(sp.full_name),''),'Staff member') as receptionist
      from public.stock_allocations a join public.stock_lots l on l.id=a.lot_id
      join public.pos_sale_items si on si.id=a.sale_item_id
      join public.pos_sales s on s.id=si.sale_id and s.store_id=a.store_id
      join public.products p on p.id=a.product_id
      left join public.staff_profiles sp on (sp.auth_user_id=s.staff_user_id or sp.user_id=s.staff_user_id)
        and sp.store_id=v_store
      where a.store_id=v_store and l.supplier_id=p_supplier_id and a.status='sold'
        and l.acquisition_type in ('purchase','consignment')
    ), classified as (
      select *,case when supply_type<>'consignment' or net_liability<=0 then 'Not Applicable'
        when allocated_payment>=net_liability then 'Paid'
        when allocated_payment>0 then 'Partially Paid' else 'Unpaid' end payment_status
      from base
    ), filtered as (
      select * from classified where
        (nullif(p_filters->>'search','') is null or product_name ilike '%'||(p_filters->>'search')||'%')
        and (v_start is null or sold_at>=v_start) and (v_end is null or sold_at<v_end)
        and (nullif(p_filters->>'category','') is null or category=p_filters->>'category')
        and (nullif(p_filters->>'packaging','') is null
          or (p_filters->>'packaging'='loose' and unit='grams')
          or (p_filters->>'packaging'='none' and unit='units')
          or (case when p_filters->>'packaging' ~ '^[0-9]+(\.[0-9]+)?$'
            then package_size_grams=(p_filters->>'packaging')::numeric else false end))
        and (nullif(p_filters->>'supplyType','') is null or supply_type=p_filters->>'supplyType')
        and (nullif(p_filters->>'paymentStatus','') is null or payment_status=p_filters->>'paymentStatus')
    ), page_rows as (
      select * from filtered order by sold_at desc,id desc limit v_size offset (v_page-1)*v_size
    )
    select jsonb_build_object('total',(select count(*) from filtered),
      'rows',coalesce((select jsonb_agg(to_jsonb(q) order by q.sold_at desc,q.id desc)
        from page_rows q),'[]'::jsonb)) into v_result;
  elsif p_tab='received' then
    with base as (
      select di.id,di.product_id,di.product_name_snapshot as product_name,
        p.image_url,di.category_snapshot as category,p.package_size_grams,di.unit,
        di.quantity,di.acquisition_type as supply_type,di.unit_cost,
        di.line_total,d.received_at,d.reference as delivery_reference,
        coalesce(nullif(btrim(sp.full_name),''),'Manager') as received_by
      from public.supply_delivery_items di join public.supply_deliveries d on d.id=di.delivery_id
      join public.products p on p.id=di.product_id
      left join public.staff_profiles sp on (sp.auth_user_id=d.recorded_by or sp.user_id=d.recorded_by)
        and sp.store_id=v_store
      where d.store_id=v_store and di.store_id=v_store and d.supplier_id=p_supplier_id
    ), filtered as (
      select * from base where
        (nullif(p_filters->>'search','') is null or product_name ilike '%'||(p_filters->>'search')||'%')
        and (v_start is null or received_at>=v_start) and (v_end is null or received_at<v_end)
        and (nullif(p_filters->>'category','') is null or category=p_filters->>'category')
    ), page_rows as (
      select * from filtered order by received_at desc,id desc limit v_size offset (v_page-1)*v_size
    )
    select jsonb_build_object('total',(select count(*) from filtered),
      'rows',coalesce((select jsonb_agg(to_jsonb(q) order by q.received_at desc,q.id desc)
        from page_rows q),'[]'::jsonb)) into v_result;
  elsif p_tab='remaining' then
    with base as (
      select l.id,l.product_id,p.product_name as product_name,p.image_url,p.category,p.package_size_grams,
        case when p.category='Flower' and p.package_size_grams is null then 'grams'
          when p.category='Flower' then 'packages' else 'units' end as unit,
        l.acquisition_type as supply_type,coalesce(di.quantity,0) as original_quantity,
        coalesce((select sum(a.quantity) from public.stock_allocations a
          where a.lot_id=l.id and a.status='sold'),0) as sold_quantity,
        l.bank_quantity,l.floor_quantity,l.reserved_quantity,
        l.bank_quantity+l.floor_quantity+l.reserved_quantity as remaining_quantity,
        l.unit_cost,(l.bank_quantity+l.floor_quantity+l.reserved_quantity)*l.unit_cost as remaining_value,
        l.received_at
      from public.stock_lots l join public.products p on p.id=l.product_id
      left join public.supply_delivery_items di on di.id=l.delivery_item_id
      where l.store_id=v_store and l.supplier_id=p_supplier_id
        and l.acquisition_type in ('purchase','consignment')
        and l.bank_quantity+l.floor_quantity+l.reserved_quantity>0
    ), filtered as (
      select *,original_quantity-sold_quantity-remaining_quantity as other_adjustments
      from base where
        (nullif(p_filters->>'search','') is null or product_name ilike '%'||(p_filters->>'search')||'%')
        and (nullif(p_filters->>'category','') is null or category=p_filters->>'category')
        and (nullif(p_filters->>'packaging','') is null
          or (p_filters->>'packaging'='loose' and unit='grams')
          or (p_filters->>'packaging'='none' and unit='units')
          or (case when p_filters->>'packaging' ~ '^[0-9]+(\.[0-9]+)?$'
            then package_size_grams=(p_filters->>'packaging')::numeric else false end))
        and (nullif(p_filters->>'supplyType','') is null or supply_type=p_filters->>'supplyType')
    ), page_rows as (
      select * from filtered order by product_name,id limit v_size offset (v_page-1)*v_size
    )
    select jsonb_build_object('total',(select count(*) from filtered),
      'rows',coalesce((select jsonb_agg(to_jsonb(q) order by q.product_name,q.id)
        from page_rows q),'[]'::jsonb)) into v_result;
  elsif p_tab='payments' then
    with base as (
      select p.id,p.payment_date,p.created_at,p.amount,p.payment_method,
        p.external_reference as payment_reference,p.notes,p.remaining_balance,p.entry_kind,
        p.reverses_payment_id,coalesce(nullif(btrim(sp.full_name),''),'Manager') as recorded_by
      from public.supplier_consignment_payments p
      left join public.staff_profiles sp on (sp.auth_user_id=p.actor_id or sp.user_id=p.actor_id)
        and sp.store_id=v_store
      where p.store_id=v_store and p.supplier_id=p_supplier_id
    ), filtered as (
      select * from base where (v_start is null or payment_date>=v_start::date)
        and (v_end is null or payment_date<v_end::date)
    ), page_rows as (
      select * from filtered order by created_at desc,id desc limit v_size offset (v_page-1)*v_size
    )
    select jsonb_build_object('total',(select count(*) from filtered),
      'rows',coalesce((select jsonb_agg(to_jsonb(q) order by q.created_at desc,q.id desc)
        from page_rows q),'[]'::jsonb)) into v_result;
  else
    raise exception 'Invalid supplier tab';
  end if;
  return v_result;
end $$;
revoke all on function public.manager_supplier_tab(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.manager_supplier_tab(uuid,text,jsonb) to authenticated;

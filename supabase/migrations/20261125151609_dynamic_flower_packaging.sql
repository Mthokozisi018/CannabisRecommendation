-- Store Flower package weights as positive decimal grams while retaining existing rows.
alter table public.products drop constraint if exists products_flower_package_size_check;
alter table public.products alter column package_size_grams type numeric(12,3)
  using package_size_grams::numeric(12,3);
alter table public.products add constraint products_flower_package_size_check
  check (package_size_grams is null or (category = 'Flower' and package_size_grams > 0 and package_size_grams <= 1000000));

create or replace function public.receive_stock_batch_atomic(p_request_id uuid,p_supplier_id uuid,p_rows jsonb)
returns table(delivery_id uuid,delivery_reference text,products jsonb)
language plpgsql security definer set search_path=pg_catalog,public,private as $$
declare v_store uuid; v_user uuid:=auth.uid(); v_delivery uuid:=gen_random_uuid(); v_ref text; v_existing_delivery uuid;
  v_row jsonb; v_product uuid; v_product_row record; v_stock record; v_movement uuid;
  v_qty integer; v_price numeric; v_cost numeric; v_type text; v_name text; v_category text;
  v_subcategory text; v_cultivation text; v_package numeric; v_total numeric:=0; v_line numeric;
  v_products jsonb:='[]'::jsonb; v_index integer:=0;
begin
  v_store:=public.current_staff_store_id();
  if v_user is null or v_store is null or not public.is_greenchoice_manager() then
    raise exception using errcode='42501',message='Manager access denied';
  end if;
  if p_request_id is null or p_supplier_id is null or jsonb_typeof(p_rows)<>'array'
     or jsonb_array_length(p_rows) not between 1 and 100 then
    raise exception using errcode='22023',message='Invalid stock receipt';
  end if;
  perform 1 from public.suppliers where id=p_supplier_id and store_id=v_store and status='active';
  if not found then raise exception using errcode='23514',message='Supplier unavailable'; end if;
  select d.id,d.reference into v_existing_delivery,delivery_reference from public.supply_deliveries d
    where d.store_id=v_store and d.request_id=p_request_id;
  if v_existing_delivery is not null then
    select coalesce(jsonb_agg(jsonb_build_object('productId',i.product_id)), '[]'::jsonb) into products
      from public.supply_delivery_items i where i.delivery_id=v_existing_delivery;
    delivery_id:=v_existing_delivery;
    return next; return;
  end if;
  v_ref:='SUP-'||upper(substr(replace(v_delivery::text,'-',''),1,10));
  insert into public.supply_deliveries(id,store_id,supplier_id,reference,recorded_by,total_cost,request_id)
  values(v_delivery,v_store,p_supplier_id,v_ref,v_user,0,p_request_id);
  for v_row in select value from jsonb_array_elements(p_rows) loop
    begin
      v_qty:=(v_row->>'quantity')::integer;
      v_price:=(v_row->>'sellingPrice')::numeric;
      v_cost:=(v_row->>'unitCost')::numeric;
      v_package:=nullif(v_row->>'packageSizeGrams','')::numeric;
    exception when others then raise exception using errcode='22023',message='Invalid receipt row'; end;
    v_type:=v_row->>'acquisitionType';
    if v_qty is null or v_qty not between 1 and 1000000 or v_price is null or v_price<0 or v_price>1000000
       or v_price<>round(v_price,2) or v_package<=0 or v_package>1000000
       or v_package<>round(v_package,3) or v_cost is null or v_cost<0 or v_cost>1000000
       or v_cost<>round(v_cost,2) or v_type is null or v_type not in ('purchase','consignment') then
      raise exception using errcode='22023',message='Invalid receipt quantity or price';
    end if;
    v_product:=nullif(v_row->>'productId','')::uuid;
    if v_product is null then
      v_name:=btrim(v_row->>'productName');
      v_category:=v_row->>'category'; v_subcategory:=v_row->>'subcategory';
      v_cultivation:=nullif(v_row->>'cultivationType','');
      if v_package is not null and v_category<>'Flower' then
        raise exception using errcode='22023',message='Invalid Flower package';
      end if;
      if v_package is not null then v_name:=v_name||' — '||trim_scale(v_package)||'g'; end if;
      select p.product_id into v_product from public.create_product_with_inventory(
        v_store,v_name,v_category,v_subcategory,v_cultivation,v_price,'active',null,
        nullif(v_row->>'thcPerUnitMg','')::numeric,nullif(v_row->>'thcPerPacketMg','')::numeric,0,5
      ) p;
      update public.products set package_size_grams=v_package,
        size_label=case when v_package is not null then trim_scale(v_package)||'g' else size_label end
      where id=v_product and store_id=v_store;
    else
      select p.id,p.product_name,p.category,p.subcategory,p.cultivation_type,p.package_size_grams,p.deleted_at
        into v_product_row from public.products p where p.id=v_product and p.store_id=v_store for update;
      if v_product_row.id is null or v_product_row.deleted_at is not null
         or v_product_row.package_size_grams is distinct from v_package then
        raise exception using errcode='23514',message='Product or package unavailable';
      end if;
      update public.products set price=v_price,price_cents=round(v_price*100)::integer where id=v_product;
    end if;
    select p.product_name,p.category,p.subcategory,p.cultivation_type,p.package_size_grams
      into v_product_row from public.products p where p.id=v_product and p.store_id=v_store;
    select s.* into v_stock from public.inventory_stock s
      where s.store_id=v_store and s.product_id=v_product for update;
    if v_stock.id is null then raise exception 'Inventory row missing'; end if;
    update public.inventory_stock set current_quantity=current_quantity+v_qty,last_updated_by=v_user
      where id=v_stock.id;
    insert into public.inventory_movements(store_id,product_id,movement_type,quantity_changed,
      previous_quantity,new_quantity,reason,created_by)
    values(v_store,v_product,'stock_added',v_qty,v_stock.current_quantity,
      v_stock.current_quantity+v_qty,'supplier_delivery',v_user) returning id into v_movement;
    v_line:=round(v_qty*v_cost,2); v_total:=v_total+v_line;
    insert into public.supply_delivery_items(delivery_id,store_id,product_id,inventory_movement_id,
      product_name_snapshot,category_snapshot,subcategory_snapshot,cultivation_type_snapshot,
      quantity,unit,unit_cost,line_total,acquisition_type)
    values(v_delivery,v_store,v_product,v_movement,v_product_row.product_name,
      v_product_row.category,v_product_row.subcategory,v_product_row.cultivation_type,
      v_qty,case when v_product_row.category='Flower' and v_product_row.package_size_grams is null then 'grams' else 'units' end,
      v_cost,v_line,v_type);
    v_products:=v_products||jsonb_build_array(jsonb_build_object('index',v_index,'productId',v_product));
    v_index:=v_index+1;
  end loop;
  update public.supply_deliveries set total_cost=v_total where id=v_delivery;
  insert into public.audit_logs(user_id,action,table_name,record_id,store_id,result,details)
  values(v_user,'manager_received_supplier_batch','supply_deliveries',v_delivery,v_store,'completed',
    jsonb_build_object('supplierId',p_supplier_id,'rows',jsonb_array_length(p_rows),'totalCost',v_total));
  delivery_id:=v_delivery;delivery_reference:=v_ref;products:=v_products;return next;
end; $$;
revoke all on function public.receive_stock_batch_atomic(uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.receive_stock_batch_atomic(uuid,uuid,jsonb) to authenticated;

-- The supplier purchase history exposes the same package weight and must retain decimals.
drop function if exists public.manager_supplier_customer_purchases(uuid,integer);
create or replace function public.manager_supplier_customer_purchases(p_supplier_id uuid,p_offset integer default 0)
returns table(id uuid,customer_name text,product_name text,package_size_grams numeric,
  quantity integer,purchased_at timestamptz,transaction_reference text)
language sql security definer set search_path=pg_catalog,public as $$
  select a.id,coalesce(case when c.deleted_at is null then c.full_name end,'Walk-in / anonymous'),
    si.product_name_snapshot,p.package_size_grams,a.quantity,s.created_at,s.id::text
  from public.stock_allocations a
  join public.stock_lots l on l.id=a.lot_id
  join public.pos_sale_items si on si.id=a.sale_item_id
  join public.pos_sales s on s.id=si.sale_id and s.store_id=a.store_id and s.sale_source='pos'
  join public.products p on p.id=a.product_id
  left join public.pos_customers c on c.id=s.customer_id and c.store_id=s.store_id
  where l.supplier_id=p_supplier_id and a.status='sold'
    and a.store_id=public.current_staff_store_id() and public.is_greenchoice_manager()
    and p_offset between 0 and 100000
  order by s.created_at desc,a.id limit 100 offset p_offset;
$$;
revoke all on function public.manager_supplier_customer_purchases(uuid,integer) from public,anon,authenticated;
grant execute on function public.manager_supplier_customer_purchases(uuid,integer) to authenticated;

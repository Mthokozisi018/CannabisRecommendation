-- Run after the pending supplier receipt migration and lot migration in one
-- transaction, then ROLLBACK. This fixture never changes persistent data.
do $$
declare
  v_store uuid := '00000000-0000-4000-8000-000000000001';
  v_product uuid := gen_random_uuid();
  v_supplier_a uuid := gen_random_uuid();
  v_supplier_b uuid := gen_random_uuid();
  v_manager uuid := gen_random_uuid();
  v_lot_a uuid;
  v_lot_b uuid;
  v_sale uuid := gen_random_uuid();
  v_item uuid := gen_random_uuid();
  v_item_overflow uuid := gen_random_uuid();
  v_request uuid := gen_random_uuid();
  v_delivery uuid;
  v_rows jsonb;
  v_failed boolean := false;
begin
  insert into auth.users(id,instance_id,aud,role,email,encrypted_password)
  values(v_manager,'00000000-0000-0000-0000-000000000000','authenticated','authenticated',
    'lot-test-'||v_manager::text||'@example.invalid','test');
  insert into public.staff_profiles(auth_user_id,email,role,store_id,account_status)
  values(v_manager,'lot-test-'||v_manager::text||'@example.invalid','manager',v_store,'active');
  perform set_config('request.jwt.claim.sub',v_manager::text,true);
  insert into public.suppliers(id,store_id,name,status)
  values(v_supplier_a,v_store,'Migration test supplier A','active'),
        (v_supplier_b,v_store,'Migration test supplier B','active');
  insert into public.products(id,store_id,category_id,subcategory_slug,slug,name,
    price_cents,product_name,category,subcategory,price,product_status,package_size_grams)
  values(v_product,v_store,'20000000-0000-4000-8000-000000000101',
    'indica','migration-test-'||v_product::text,'Migration test 3g',12000,
    'Migration test 3g','Flower','Indica',120,'active',3);
  insert into public.inventory_stock(store_id,product_id,current_quantity)
  values(v_store,v_product,10);
  insert into public.stock_lots(store_id,product_id,supplier_id,acquisition_type,unit_cost,floor_quantity,received_at)
  values(v_store,v_product,v_supplier_a,'consignment',40,5,now()-interval '1 day') returning id into v_lot_a;
  insert into public.stock_lots(store_id,product_id,supplier_id,acquisition_type,unit_cost,floor_quantity)
  values(v_store,v_product,v_supplier_b,'consignment',60,5) returning id into v_lot_b;
  insert into public.pos_sales(id,store_id,checkout_id,subtotal,total)
  values(v_sale,v_store,gen_random_uuid(),840,840);
  insert into public.pos_sale_items(id,sale_id,product_id,product_name_snapshot,unit_price,quantity,line_total)
  values(v_item,v_sale,v_product,'Migration test 3g',120,7,840);
  update public.inventory_stock set current_quantity=3 where product_id=v_product;
  insert into public.inventory_movements(store_id,product_id,movement_type,quantity_changed,
    previous_quantity,new_quantity,sale_item_id)
  values(v_store,v_product,'stock_removed',-7,10,3,v_item);
  if (select floor_quantity from public.stock_lots where id=v_lot_a) <> 0
    or (select floor_quantity from public.stock_lots where id=v_lot_b) <> 3 then
    raise exception 'FIFO Floor deduction failed';
  end if;
  if (select sum(quantity) from public.stock_allocations where sale_item_id=v_item and lot_id=v_lot_a) <> 5
    or (select sum(quantity) from public.stock_allocations where sale_item_id=v_item and lot_id=v_lot_b) <> 2 then
    raise exception 'Supplier-specific sale allocation failed';
  end if;
  if (select sum(quantity*supplier_unit_cost) from public.stock_allocations where sale_item_id=v_item) <> 320 then
    raise exception 'Consignment cost calculation failed';
  end if;
  insert into public.pos_sale_items(id,sale_id,product_id,product_name_snapshot,unit_price,quantity,line_total)
  values(v_item_overflow,v_sale,v_product,'Migration test 3g',120,4,480);
  begin
    perform private.stock_lot_allocate(v_store,v_product,4,'sold',v_item_overflow,null,null);
  exception when check_violation then v_failed := true;
  end;
  if not v_failed or (select sum(floor_quantity) from public.stock_lots where product_id=v_product) <> 3 then
    raise exception 'Overselling should fail without changing lot quantities';
  end if;
  perform public.transfer_stock_location_atomic(v_product,'floor',2,'Move to Bank',gen_random_uuid());
  if (select bank_quantity from public.stock_lots where id=v_lot_b) <> 2
    or (select floor_quantity from public.stock_lots where id=v_lot_b) <> 1 then
    raise exception 'Floor to Bank transfer failed';
  end if;
  perform public.transfer_stock_location_atomic(v_product,'bank',1,'Move to Floor',gen_random_uuid());
  if (select bank_quantity from public.stock_lots where id=v_lot_b) <> 1
    or (select floor_quantity from public.stock_lots where id=v_lot_b) <> 2 then
    raise exception 'Bank to Floor transfer failed';
  end if;
  perform public.count_stock_location_atomic(v_product,'bank',2,1,'Found one package');
  if (select current_quantity from public.inventory_stock where product_id=v_product) <> 4 then
    raise exception 'Stock take gain did not update aggregate';
  end if;
  perform public.count_stock_location_atomic(v_product,'floor',1,2,'One damaged package');
  if (select current_quantity from public.inventory_stock where product_id=v_product) <> 3 then
    raise exception 'Stock take loss did not update aggregate';
  end if;
  v_rows := jsonb_build_array(
    jsonb_build_object('productId',v_product,'packageSizeGrams',3,'quantity',4,
      'sellingPrice',120,'unitCost',50,'acquisitionType','consignment'),
    jsonb_build_object('productId',null,'productName','Batch test flower',
      'category','Flower','subcategory','Indica','cultivationType','Indoor',
      'packageSizeGrams',5,'quantity',2,'sellingPrice',180,'unitCost',80,
      'acquisitionType','purchase'));
  select delivery_id into v_delivery from public.receive_stock_batch_atomic(v_request,v_supplier_b,v_rows);
  if (select count(*) from public.supply_delivery_items where delivery_id=v_delivery) <> 2
    or (select count(*) from public.stock_lots where supplier_id=v_supplier_b and delivery_item_id in
      (select id from public.supply_delivery_items where delivery_id=v_delivery) and bank_quantity>0) <> 2 then
    raise exception 'Atomic multi-product Bank receipt failed';
  end if;
  perform public.receive_stock_batch_atomic(v_request,v_supplier_b,v_rows);
  if (select count(*) from public.supply_delivery_items where delivery_id=v_delivery) <> 2 then
    raise exception 'Receipt retry duplicated inventory';
  end if;
  if (select count(*) from public.manager_supplier_customer_purchases(v_supplier_a,0)) <> 1
    or (select customer_name from public.manager_supplier_customer_purchases(v_supplier_a,0) limit 1) <> 'Walk-in / anonymous' then
    raise exception 'Attributed customer history or anonymous label failed';
  end if;
  perform public.record_consignment_payment_atomic(v_supplier_a,100,current_date,'lot-test-payment');
  if (select sum(amount) from public.supplier_consignment_payments where supplier_id=v_supplier_a) <> 100 then
    raise exception 'Consignment payment recording failed';
  end if;
  perform set_config('request.jwt.claim.sub',gen_random_uuid()::text,true);
  if (select count(*) from public.manager_supplier_customer_purchases(v_supplier_a,0)) <> 0 then
    raise exception 'Customer history leaked to a non-manager';
  end if;
end $$;

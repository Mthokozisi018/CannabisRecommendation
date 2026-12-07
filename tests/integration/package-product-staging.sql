-- Run against staging after the packaging configuration migration.
-- Every fixture write is rolled back, including any failed conversion attempt.
begin;
do $$
declare
  v_user uuid;
  v_store uuid;
  v_other_store uuid;
  v_source uuid;
  v_target uuid;
  v_custom_source uuid;
  v_custom_result jsonb;
  v_supplier uuid := gen_random_uuid();
  v_request uuid := gen_random_uuid();
  v_result jsonb;
  v_retry jsonb;
  v_failed boolean := false;
begin
  select sp.auth_user_id, sp.store_id into v_user, v_store
  from public.staff_profiles sp join public.stores s on s.id=sp.store_id
  where sp.role='manager' and sp.account_status='active'
    and s.store_access_status='active' and s.is_active is not false
  limit 1;
  if v_user is null then raise exception 'Staging manager fixture unavailable'; end if;
  select id into v_other_store from public.stores where id<>v_store limit 1;
  perform set_config('request.jwt.claim.sub',v_user::text,true);
  perform set_config('request.jwt.claim.role','authenticated',true);

  insert into public.suppliers(id,store_id,name,status)
  values(v_supplier,v_store,'Packaging staging supplier '||substr(v_supplier::text,1,8),'active');
  select product_id into v_source from public.create_product_with_inventory(
    v_store,'Packaging staging flower '||substr(gen_random_uuid()::text,1,8),
    'Flower','Indica','Indoor',20,'active',null,null,null,0,5
  );
  update public.products set brand='Staging supplier flower',
    description='Traceable indoor flower', image_url='https://example.invalid/packaging-test.png'
  where id=v_source;
  insert into public.stock_lots(store_id,product_id,supplier_id,acquisition_type,unit_cost,floor_quantity)
  values(v_store,v_source,v_supplier,'consignment',12,100);
  update public.inventory_stock set current_quantity=100 where store_id=v_store and product_id=v_source;
  insert into public.packaging_configurations(store_id,name,weight_grams,created_by)
  values(v_store,'Staging 5g bag '||substr(v_request::text,1,8),5,v_user)
  on conflict do nothing;
  insert into public.packaging_configurations(store_id,name,weight_grams,created_by)
  values(v_store,'Staging custom 9g bag '||substr(v_request::text,1,8),9,v_user)
  on conflict do nothing;
  if not exists (select 1 from public.packaging_configurations where store_id=v_store and weight_grams=9) then
    raise exception 'Custom package was not saved';
  end if;

  v_result:=public.convert_product_packaging_atomic(v_request,v_source,5,10,'floor',100);
  v_target:=(v_result->>'targetProductId')::uuid;
  if (v_result->>'sourceQuantity')::integer<>50 or (v_result->>'targetQuantity')::integer<>10 then
    raise exception 'Incorrect conversion amounts: %',v_result;
  end if;
  if (select current_quantity from public.inventory_stock where product_id=v_source)<>50
    or (select current_quantity from public.inventory_stock where product_id=v_target)<>10 then
    raise exception 'Stock conversion amounts do not reconcile';
  end if;
  if not exists (select 1 from public.products where id=v_target and package_size_grams=5
    and price=100 and product_status='active' and is_visible_on_pos
    and brand='Staging supplier flower' and description='Traceable indoor flower'
    and image_url='https://example.invalid/packaging-test.png'
    and subcategory='Indica' and cultivation_type='Indoor') then
    raise exception 'Packaged variant cannot be sold as a 5g bag';
  end if;
  if not exists (select 1 from public.stock_lots where product_id=v_target
    and supplier_id=v_supplier and unit_cost=60 and floor_quantity=10
    and package_source_lot_id is not null) then
    raise exception 'Supplier lot or cost provenance was lost';
  end if;
  if (select count(*) from public.inventory_movements where product_id in (v_source,v_target)
    and movement_type='package_conversion')<>2 then
    raise exception 'Expected both inventory movement records';
  end if;
  v_retry:=public.convert_product_packaging_atomic(v_request,v_source,5,10,'floor',100);
  if v_retry<>v_result or (select current_quantity from public.inventory_stock where product_id=v_source)<>50 then
    raise exception 'Retry was not idempotent';
  end if;
  perform public.convert_product_packaging_atomic(gen_random_uuid(),v_source,5,5,'floor',null);
  if (select current_quantity from public.inventory_stock where product_id=v_target)<>15 then
    raise exception 'Existing packaged variant was not increased';
  end if;

  begin
    perform public.convert_product_packaging_atomic(gen_random_uuid(),v_source,5,8,'floor',null);
  exception when others then
    v_failed:=position('Insufficient' in sqlerrm)>0;
  end;
  if not v_failed or (select current_quantity from public.inventory_stock where product_id=v_source)<>25 then
    raise exception 'Insufficient stock did not roll back safely';
  end if;

  select product_id into v_custom_source from public.create_product_with_inventory(
    v_store,'Packaging custom flower '||substr(gen_random_uuid()::text,1,8),
    'Flower','Indica','Indoor',21,'active',null,null,null,0,5
  );
  insert into public.stock_lots(store_id,product_id,supplier_id,acquisition_type,unit_cost,bank_quantity)
  values(v_store,v_custom_source,v_supplier,'consignment',11,90);
  update public.inventory_stock set current_quantity=90 where store_id=v_store and product_id=v_custom_source;
  v_custom_result:=public.convert_product_packaging_atomic(gen_random_uuid(),v_custom_source,9,10,'bank',189);
  if (v_custom_result->>'sourceQuantity')::integer<>90
    or (v_custom_result->>'targetQuantity')::integer<>10
    or (select current_quantity from public.inventory_stock where product_id=v_custom_source)<>0
    or (select current_quantity from public.inventory_stock
      where product_id=(v_custom_result->>'targetProductId')::uuid)<>10 then
    raise exception 'Custom 9g Bank conversion failed';
  end if;

  if v_other_store is not null then
    insert into public.packaging_configurations(store_id,name,weight_grams)
    values(v_other_store,'Other store 7g bag '||substr(v_request::text,1,8),7);
    v_failed:=false;
    begin
      perform public.convert_product_packaging_atomic(gen_random_uuid(),v_source,7,1,'floor',null);
    exception when others then
      v_failed:=position('Select a saved package size' in sqlerrm)>0;
    end;
    if not v_failed then raise exception 'Another store package size was accepted'; end if;
  end if;
end $$;
rollback;
select 'package conversion staging assertions passed; fixture rolled back' as result;

-- Run on staging only. The nested exception block rolls back every fixture and payment.
do $test$
declare
  v_store uuid := 'f7c8d6c9-64e9-4dca-a8f4-e5d0506fb5ba';
  v_product uuid := '0e847d2e-7dc6-4f7d-a843-f358ed5e5b25';
  v_item uuid := 'a097020a-b495-49d4-9428-8e06ea8256b8';
  v_supplier uuid;
  v_other_supplier uuid;
  v_lot uuid;
  v_a uuid;
  v_b uuid;
  v_p1 uuid;
  v_p2 uuid;
  v_p3 uuid;
  v_request uuid := gen_random_uuid();
  v_links jsonb;
  v_before integer;
begin
  begin
    insert into public.suppliers(store_id,name)
      values(v_store,'ROLLBACK ONLY payment test ' || gen_random_uuid()) returning id into v_supplier;
    insert into public.stock_lots(store_id,product_id,supplier_id,acquisition_type,unit_cost)
      values(v_store,v_product,v_supplier,'consignment',100) returning id into v_lot;
    insert into public.stock_allocations(store_id,lot_id,product_id,sale_item_id,quantity,status,supplier_unit_cost)
      values(v_store,v_lot,v_product,v_item,1,'sold',100) returning id into v_a;
    insert into public.stock_lots(store_id,product_id,supplier_id,acquisition_type,unit_cost)
      values(v_store,v_product,v_supplier,'consignment',50) returning id into v_lot;
    insert into public.stock_allocations(store_id,lot_id,product_id,sale_item_id,quantity,status,supplier_unit_cost)
      values(v_store,v_lot,v_product,v_item,1,'sold',50) returning id into v_b;
    select count(*) into v_before from public.inventory_movements where store_id=v_store;
    perform set_config('request.jwt.claim.sub','e00c0452-3c59-4519-86dd-07ca82b579ec',true);
    perform set_config('request.jwt.claim.role','authenticated',true);
    v_p1 := public.record_supplier_payment_for_sales(v_supplier,array[v_a],40,current_date,'EFT','synthetic','rollback',v_request);
    if public.record_supplier_payment_for_sales(v_supplier,array[v_a],40,current_date,'EFT','synthetic','rollback',v_request)<>v_p1
      then raise exception 'idempotent retry created another payment'; end if;
    if (select count(*) from public.supplier_consignment_payments where supplier_id=v_supplier)<>1
      then raise exception 'duplicate payment row'; end if;
    begin
      perform public.record_supplier_payment_for_sales(v_supplier,array[v_a],41,current_date,'EFT','synthetic','rollback',v_request);
      raise exception 'reused request was accepted';
    exception when others then
      if sqlerrm='reused request was accepted' then raise; end if;
    end;
    begin
      perform public.record_supplier_payment_for_sales(v_supplier,array[v_a],60.01,current_date,'EFT','synthetic','rollback',gen_random_uuid());
      raise exception 'overpayment was accepted';
    exception when others then
      if sqlerrm='overpayment was accepted' then raise; end if;
    end;
    v_p2 := public.record_supplier_payment_for_sales(v_supplier,array[v_a],20,current_date,'Cash',null,null,gen_random_uuid());
    if (select coalesce(sum(amount),0) from public.supplier_payment_allocations where stock_allocation_id=v_a)<>60
      then raise exception 'second partial payment failed'; end if;
    v_p3 := public.record_supplier_payment_for_sales(v_supplier,array[v_a,v_b],90,current_date,'Card',null,null,gen_random_uuid());
    if (select coalesce(sum(amount),0) from public.supplier_payment_allocations where payment_id=v_p3 and stock_allocation_id=v_a)<>40
      or (select coalesce(sum(amount),0) from public.supplier_payment_allocations where payment_id=v_p3 and stock_allocation_id=v_b)<>50
      then raise exception 'bulk allocation failed'; end if;
    if (select count(*) from public.supplier_consignment_payments where supplier_id=v_supplier)<>3
      or (select coalesce(sum(amount),0) from public.supplier_consignment_payments where supplier_id=v_supplier)<>150
      then raise exception 'payment ledger total failed'; end if;
    begin
      perform public.record_supplier_payment_for_sales(v_supplier,array[v_a],1,current_date,'EFT',null,null,gen_random_uuid());
      raise exception 'fully settled sale accepted payment';
    exception when others then
      if sqlerrm='fully settled sale accepted payment' then raise; end if;
    end;
    v_links := public.manager_supplier_payment_links(v_supplier,array[v_p1,v_p2,v_p3],null);
    if jsonb_array_length(v_links)<>3
      or (select count(*) from jsonb_array_elements(v_links) p where jsonb_array_length(p->'sales')=2)<>1
      then raise exception 'payment history associations failed: %',v_links; end if;
    if (select count(*) from public.inventory_movements where store_id=v_store)<>v_before
      then raise exception 'payments modified inventory movements'; end if;
    select id into v_other_supplier from public.suppliers where store_id<>v_store limit 1;
    if v_other_supplier is not null then
      begin
        perform public.record_supplier_payment_for_sales(v_other_supplier,array[v_a],1,current_date,'EFT',null,null,gen_random_uuid());
        raise exception 'cross-store supplier accepted payment';
      exception when others then
        if sqlerrm='cross-store supplier accepted payment' then raise; end if;
      end;
    end if;
    begin
      perform set_config('request.jwt.claim.sub',gen_random_uuid()::text,true);
      perform public.record_supplier_payment_for_sales(v_supplier,array[v_a],1,current_date,'EFT',null,null,gen_random_uuid());
      raise exception 'unauthorized user accepted payment';
    exception when others then
      if sqlerrm='unauthorized user accepted payment' then raise; end if;
    end;
    raise exception 'ROLLBACK_TEST_SUCCESS';
  exception when others then
    if sqlerrm<>'ROLLBACK_TEST_SUCCESS' then raise; end if;
  end;
end $test$;

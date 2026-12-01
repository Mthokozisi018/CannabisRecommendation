-- Internal packaging keeps the original supplier lot and cost provenance.
alter table public.stock_lots add column package_source_lot_id uuid references public.stock_lots(id) on delete restrict;
create index stock_lots_package_source_idx on public.stock_lots(package_source_lot_id)
  where package_source_lot_id is not null;

create table public.stock_packaging_conversions (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete restrict,
  request_id uuid not null,
  reference text not null,
  source_product_id uuid not null references public.products(id) on delete restrict,
  target_product_id uuid not null references public.products(id) on delete restrict,
  source_name_snapshot text not null,
  target_name_snapshot text not null,
  source_quantity integer not null check (source_quantity > 0),
  target_quantity integer not null check (target_quantity > 0),
  package_count integer not null check (package_count > 0),
  package_size numeric(12,3) not null check (package_size > 0),
  location text not null check (location in ('bank','floor')),
  actor_id uuid references auth.users(id) on delete set null,
  actor_name_snapshot text not null,
  created_at timestamptz not null default now(),
  unique (store_id, request_id),
  unique (store_id, reference)
);
create index stock_packaging_conversions_product_idx on public.stock_packaging_conversions(store_id,source_product_id,created_at desc);
create index stock_packaging_conversions_target_idx on public.stock_packaging_conversions(store_id,target_product_id,created_at desc);
alter table public.stock_packaging_conversions enable row level security;
revoke all on public.stock_packaging_conversions from public,anon,authenticated;
grant select on public.stock_packaging_conversions to authenticated;
grant all on public.stock_packaging_conversions to service_role;
create policy stock_packaging_conversions_manager_read on public.stock_packaging_conversions
  for select to authenticated using (public.is_greenchoice_manager() and store_id=public.current_staff_store_id());

alter table public.stock_location_events drop constraint stock_location_events_kind_check;
alter table public.stock_location_events add constraint stock_location_events_kind_check
  check (kind in ('transfer','count_gain','count_loss','package_conversion_out','package_conversion_in'));
alter table public.stock_location_events add column packaging_conversion_id uuid
  references public.stock_packaging_conversions(id) on delete restrict;
create index stock_location_events_packaging_idx on public.stock_location_events(packaging_conversion_id)
  where packaging_conversion_id is not null;

alter table public.inventory_movements drop constraint inventory_movements_movement_type_check;
alter table public.inventory_movements add constraint inventory_movements_movement_type_check check
  (movement_type in ('initial_stock','stock_added','stock_removed','manual_adjustment','correction',
    'order_reserved','order_completed','order_released','location_transfer','package_conversion'));

-- A conversion from a historical supplier lot is not a new supplier receipt.
create or replace function public.require_live_supplier_for_receipt()
returns trigger language plpgsql security definer set search_path=pg_catalog,public as $$
declare v_name text;
begin
  if new.supplier_id is null then return new; end if;
  if tg_table_name='stock_lots' and new.package_source_lot_id is not null then
    perform 1 from public.stock_lots parent
      where parent.id=new.package_source_lot_id and parent.store_id=new.store_id
        and parent.supplier_id=new.supplier_id and parent.acquisition_type=new.acquisition_type;
    if not found then raise exception 'Invalid packaging lot provenance'; end if;
    return new;
  end if;
  select name into v_name from public.suppliers
    where id=new.supplier_id and store_id=new.store_id for key share;
  if not found then raise exception 'Supplier is no longer available for stock receipt'; end if;
  if tg_table_name='supply_deliveries' then new.supplier_name_snapshot:=v_name; end if;
  return new;
end $$;

create or replace function public.convert_product_packaging_atomic(
  p_request_id uuid, p_source_product_id uuid, p_target_package_size numeric,
  p_package_count integer, p_location text, p_new_variant_price numeric default null
)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public,private as $$
declare
  v_store uuid:=public.current_staff_store_id(); v_user uuid:=auth.uid();
  v_source record; v_target record; v_source_stock record; v_target_stock record; v_lot record;
  v_group record; v_piece_lot record;
  v_existing record; v_conversion uuid:=gen_random_uuid(); v_reference text; v_target_id uuid;
  v_base_name text; v_target_name text; v_source_size numeric; v_target_size numeric;
  v_source_packaged boolean; v_target_packaged boolean; v_source_quantity integer;
  v_target_quantity integer; v_remaining integer; v_take integer; v_source_take integer;
  v_target_take integer; v_total_cents numeric; v_unit_cents numeric;
  v_low_count integer; v_high_count integer; v_actor text;
  v_group_packages integer; v_group_source integer; v_group_target integer;
  v_needed integer; v_piece integer; v_group_cost numeric; v_null_cost boolean;
begin
  if v_user is null or v_store is null or not public.is_greenchoice_manager() then
    raise exception using errcode='42501',message='Manager access denied';
  end if;
  if p_request_id is null or p_source_product_id is null or p_package_count is null
     or p_package_count not between 1 and 100000 or p_location not in ('bank','floor') then
    raise exception using errcode='22023',message='Invalid packaging request';
  end if;
  -- Lock before the idempotency lookup so concurrent retries return one result.
  perform 1 from public.stores where id=v_store for update;
  select c.* into v_existing from public.stock_packaging_conversions c
    where c.store_id=v_store and c.request_id=p_request_id;
  if found then
    return jsonb_build_object('reference',v_existing.reference,'sourceProductId',v_existing.source_product_id,
      'targetProductId',v_existing.target_product_id,'sourceQuantity',v_existing.source_quantity,
      'targetQuantity',v_existing.target_quantity);
  end if;
  select p.* into v_source from public.products p
    where p.id=p_source_product_id and p.store_id=v_store and p.deleted_at is null
      and p.category in ('Flower','Pre-Rolls') for update;
  if not found then raise exception 'Product unavailable for packaging'; end if;
  v_source_packaged:=case when v_source.category='Flower' then v_source.package_size_grams is not null
    else nullif(v_source.facet_values->>'packageCount','') is not null end;
  v_source_size:=case when v_source.category='Flower' then coalesce(v_source.package_size_grams,1)
    else coalesce((v_source.facet_values->>'packageCount')::numeric,1) end;
  if v_source_size<=0 or (v_source.category='Pre-Rolls' and v_source_size<>trunc(v_source_size)) then
    raise exception 'Invalid source packaging metadata';
  end if;
  v_target_packaged:=not v_source_packaged;
  if v_source_packaged then
    if p_target_package_size is not null then raise exception 'Select loose stock as the destination'; end if;
    v_target_size:=1;
    v_base_name:=case when v_source.category='Flower'
      then regexp_replace(v_source.product_name,'[[:space:]]+[–—-][[:space:]]+[0-9]+(\.[0-9]+)?g$','')
      else regexp_replace(v_source.product_name,'[[:space:]]+[–—-][[:space:]]+[0-9]+[[:space:]]+pack$','') end;
    if v_base_name=v_source.product_name then raise exception 'Original product name could not be identified'; end if;
  else
    if p_target_package_size is null or p_target_package_size<=0 or p_target_package_size>1000000
       or p_target_package_size<>round(p_target_package_size,3)
       or (v_source.category='Pre-Rolls' and (p_target_package_size<2 or p_target_package_size<>trunc(p_target_package_size))) then
      raise exception using errcode='22023',message='Invalid package size';
    end if;
    v_target_size:=p_target_package_size;
    v_base_name:=v_source.product_name;
    if v_source.category='Flower' and not exists (
      select 1 from public.products p where p.store_id=v_store and p.category='Flower'
        and p.deleted_at is null and p.package_size_grams=v_target_size
    ) then raise exception 'Select an existing Flower package size'; end if;
  end if;
  v_target_name:=case when v_target_packaged then v_base_name||' – '||trim_scale(v_target_size)||
    case when v_source.category='Flower' then 'g' else ' pack' end else v_base_name end;
  if char_length(v_target_name)>160 then raise exception 'Product name is too long for a package variant'; end if;
  select p.* into v_target from public.products p
    where p.store_id=v_store and p.deleted_at is null and p.category=v_source.category
      and p.subcategory=v_source.subcategory
      and p.cultivation_type is not distinct from v_source.cultivation_type
      and p.thc_per_unit_mg is not distinct from v_source.thc_per_unit_mg
      and p.thc_per_packet_mg is not distinct from v_source.thc_per_packet_mg
      and (coalesce(p.facet_values,'{}'::jsonb)-'packageCount') =
        (coalesce(v_source.facet_values,'{}'::jsonb)-'packageCount')
      and lower(case when v_target_packaged then
        case when p.category='Flower' then regexp_replace(p.product_name,'[[:space:]]+[–—-][[:space:]]+[0-9]+(\.[0-9]+)?g$','')
          else regexp_replace(p.product_name,'[[:space:]]+[–—-][[:space:]]+[0-9]+[[:space:]]+pack$','') end
        else p.product_name end)=lower(v_base_name)
      and (case when p.category='Flower' then p.package_size_grams
        else nullif(p.facet_values->>'packageCount','')::numeric end)
        is not distinct from (case when v_target_packaged then v_target_size else null end)
    for update;
  if not found then
    if p_new_variant_price is null or p_new_variant_price<0 or p_new_variant_price>1000000
       or p_new_variant_price<>round(p_new_variant_price,2) then
      raise exception 'Enter a selling price for the new package variant';
    end if;
    select created.product_id into v_target_id from public.create_product_with_inventory(
      v_store,v_target_name,v_source.category,v_source.subcategory,v_source.cultivation_type,
      p_new_variant_price,v_source.product_status,null,v_source.thc_per_unit_mg,v_source.thc_per_packet_mg,0,
      coalesce((select low_stock_threshold from public.inventory_stock where store_id=v_store and product_id=v_source.id),5)::integer
    ) created;
    update public.products p set brand=v_source.brand,description=v_source.description,
      image_bucket=v_source.image_bucket,image_path=v_source.image_path,image_url=v_source.image_url,
      package_size_grams=case when v_source.category='Flower' and v_target_packaged then v_target_size else null end,
      size_label=case when v_target_packaged then trim_scale(v_target_size)||
        case when v_source.category='Flower' then 'g' else ' pack' end else null end,
      facet_values=case when v_source.category='Pre-Rolls' and v_target_packaged
        then coalesce(v_source.facet_values,'{}'::jsonb)||jsonb_build_object('packageCount',v_target_size::integer)
        else coalesce(v_source.facet_values,'{}'::jsonb)-'packageCount' end
    where p.id=v_target_id and p.store_id=v_store;
    select p.* into v_target from public.products p where p.id=v_target_id;
  end if;
  if v_target.id=v_source.id then raise exception 'Source and destination cannot be the same product'; end if;
  if v_source_packaged then
    if p_package_count*v_source_size<>trunc(p_package_count*v_source_size) then
      raise exception 'Package size cannot be unpacked into whole stock units';
    end if;
    v_source_quantity:=p_package_count; v_target_quantity:=(p_package_count*v_source_size)::integer;
  else
    if p_package_count*v_target_size<>trunc(p_package_count*v_target_size) then
      raise exception 'Select a package quantity that uses whole stock units';
    end if;
    v_source_quantity:=(p_package_count*v_target_size)::integer; v_target_quantity:=p_package_count;
  end if;
  if v_source_quantity>1000000 or v_target_quantity>1000000 then raise exception 'Packaging quantity too large'; end if;
  select s.* into v_source_stock from public.inventory_stock s
    where s.store_id=v_store and s.product_id=v_source.id for update;
  select s.* into v_target_stock from public.inventory_stock s
    where s.store_id=v_store and s.product_id=v_target.id for update;
  if v_source_stock.id is null or v_target_stock.id is null then raise exception 'Inventory row missing'; end if;
  if v_source_stock.current_quantity<v_source_quantity or v_target_stock.current_quantity+v_target_quantity>1000000 then
    raise exception 'Insufficient available stock or destination capacity';
  end if;
  v_remaining:=p_package_count;
  for v_lot in select l.* from public.stock_lots l
    where l.store_id=v_store and l.product_id=v_source.id
      and (case when p_location='bank' then l.bank_quantity else l.floor_quantity end)>0
    order by l.received_at,l.id for update
  loop
    if v_source_packaged then
      v_take:=least(v_remaining,case when p_location='bank' then v_lot.bank_quantity else v_lot.floor_quantity end);
      while v_take>0 and v_take*v_source_size<>trunc(v_take*v_source_size) loop
        v_take:=v_take-1;
      end loop;
      if v_take=0 then continue; end if;
      v_source_take:=v_take; v_target_take:=(v_take*v_source_size)::integer;
    else
      v_take:=least(v_remaining,floor((case when p_location='bank' then v_lot.bank_quantity else v_lot.floor_quantity end)/v_target_size)::integer);
      while v_take>0 and v_take*v_target_size<>trunc(v_take*v_target_size) loop
        v_take:=v_take-1;
      end loop;
      if v_take=0 then continue; end if;
      v_source_take:=(v_take*v_target_size)::integer; v_target_take:=v_take;
    end if;
    update public.stock_lots set bank_quantity=bank_quantity-case when p_location='bank' then v_source_take else 0 end,
      floor_quantity=floor_quantity-case when p_location='floor' then v_source_take else 0 end where id=v_lot.id;
    if v_lot.unit_cost is null then
      insert into public.stock_lots(store_id,product_id,supplier_id,acquisition_type,unit_cost,
        bank_quantity,floor_quantity,received_at,package_source_lot_id)
      values(v_store,v_target.id,v_lot.supplier_id,v_lot.acquisition_type,null,
        case when p_location='bank' then v_target_take else 0 end,
        case when p_location='floor' then v_target_take else 0 end,now(),v_lot.id);
    else
      -- Allocate whole cents across lots so total supplier cost is unchanged.
      v_total_cents:=v_lot.unit_cost*100*v_source_take;
      v_unit_cents:=floor(v_total_cents/v_target_take);
      v_high_count:=mod(v_total_cents,v_target_take)::integer;
      v_low_count:=v_target_take-v_high_count;
      if v_low_count>0 then
        insert into public.stock_lots(store_id,product_id,supplier_id,acquisition_type,unit_cost,
          bank_quantity,floor_quantity,received_at,package_source_lot_id)
        values(v_store,v_target.id,v_lot.supplier_id,v_lot.acquisition_type,v_unit_cents/100,
          case when p_location='bank' then v_low_count else 0 end,
          case when p_location='floor' then v_low_count else 0 end,now(),v_lot.id);
      end if;
      if v_high_count>0 then
        insert into public.stock_lots(store_id,product_id,supplier_id,acquisition_type,unit_cost,
          bank_quantity,floor_quantity,received_at,package_source_lot_id)
        values(v_store,v_target.id,v_lot.supplier_id,v_lot.acquisition_type,(v_unit_cents+1)/100,
          case when p_location='bank' then v_high_count else 0 end,
          case when p_location='floor' then v_high_count else 0 end,now(),v_lot.id);
      end if;
    end if;
    v_remaining:=v_remaining-v_take;
    exit when v_remaining=0;
  end loop;
  -- Cents distributed on unpacking may create sibling lots too small to
  -- repackage separately. Combine only siblings from the same source lot.
  while v_remaining>0 loop
    v_group_packages:=1;
    while v_group_packages<1000 and
      v_group_packages*(case when v_source_packaged then v_source_size else v_target_size end)<>
      trunc(v_group_packages*(case when v_source_packaged then v_source_size else v_target_size end)) loop
      v_group_packages:=v_group_packages+1;
    end loop;
    if v_group_packages>v_remaining or v_group_packages>=1000 then exit; end if;
    v_group_source:=case when v_source_packaged then v_group_packages else (v_group_packages*v_target_size)::integer end;
    v_group_target:=case when v_source_packaged then (v_group_packages*v_source_size)::integer else v_group_packages end;
    select l.package_source_lot_id as root_id,l.supplier_id,l.acquisition_type into v_group
      from public.stock_lots l where l.store_id=v_store and l.product_id=v_source.id
        and l.package_source_lot_id is not null
      group by l.package_source_lot_id,l.supplier_id,l.acquisition_type
      having sum(case when p_location='bank' then l.bank_quantity else l.floor_quantity end)>=v_group_source
      order by l.package_source_lot_id limit 1;
    if not found then exit; end if;
    v_needed:=v_group_source; v_group_cost:=0; v_null_cost:=false;
    for v_piece_lot in select l.* from public.stock_lots l
      where l.store_id=v_store and l.product_id=v_source.id
        and l.package_source_lot_id=v_group.root_id
        and l.supplier_id is not distinct from v_group.supplier_id
        and l.acquisition_type=v_group.acquisition_type
        and (case when p_location='bank' then l.bank_quantity else l.floor_quantity end)>0
      order by l.received_at,l.id for update
    loop
      v_piece:=least(v_needed,case when p_location='bank' then v_piece_lot.bank_quantity else v_piece_lot.floor_quantity end);
      if v_piece_lot.unit_cost is null then v_null_cost:=true;
      else v_group_cost:=v_group_cost+v_piece_lot.unit_cost*100*v_piece; end if;
      update public.stock_lots set bank_quantity=bank_quantity-case when p_location='bank' then v_piece else 0 end,
        floor_quantity=floor_quantity-case when p_location='floor' then v_piece else 0 end where id=v_piece_lot.id;
      v_needed:=v_needed-v_piece;
      exit when v_needed=0;
    end loop;
    if v_needed<>0 or (v_null_cost and v_group_cost<>0) then raise exception 'Packaging lot provenance is incomplete'; end if;
    if v_null_cost then
      insert into public.stock_lots(store_id,product_id,supplier_id,acquisition_type,unit_cost,
        bank_quantity,floor_quantity,received_at,package_source_lot_id)
      values(v_store,v_target.id,v_group.supplier_id,v_group.acquisition_type,null,
        case when p_location='bank' then v_group_target else 0 end,
        case when p_location='floor' then v_group_target else 0 end,now(),v_group.root_id);
    else
      v_unit_cents:=floor(v_group_cost/v_group_target);
      v_high_count:=mod(v_group_cost,v_group_target)::integer;
      v_low_count:=v_group_target-v_high_count;
      if v_low_count>0 then
        insert into public.stock_lots(store_id,product_id,supplier_id,acquisition_type,unit_cost,
          bank_quantity,floor_quantity,received_at,package_source_lot_id)
        values(v_store,v_target.id,v_group.supplier_id,v_group.acquisition_type,v_unit_cents/100,
          case when p_location='bank' then v_low_count else 0 end,
          case when p_location='floor' then v_low_count else 0 end,now(),v_group.root_id);
      end if;
      if v_high_count>0 then
        insert into public.stock_lots(store_id,product_id,supplier_id,acquisition_type,unit_cost,
          bank_quantity,floor_quantity,received_at,package_source_lot_id)
        values(v_store,v_target.id,v_group.supplier_id,v_group.acquisition_type,(v_unit_cents+1)/100,
          case when p_location='bank' then v_high_count else 0 end,
          case when p_location='floor' then v_high_count else 0 end,now(),v_group.root_id);
      end if;
    end if;
    v_remaining:=v_remaining-v_group_packages;
  end loop;
  if v_remaining<>0 then raise exception 'Insufficient unreserved stock in a single supplier lot for each package'; end if;
  update public.inventory_stock set current_quantity=current_quantity-v_source_quantity,last_updated_by=v_user
    where id=v_source_stock.id;
  update public.inventory_stock set current_quantity=current_quantity+v_target_quantity,last_updated_by=v_user
    where id=v_target_stock.id;
  v_reference:='PKG-'||upper(substr(replace(v_conversion::text,'-',''),1,10));
  select coalesce(nullif(btrim(sp.full_name),''),'Manager') into v_actor from public.staff_profiles sp
    where sp.store_id=v_store and (sp.auth_user_id=v_user or sp.user_id=v_user) limit 1;
  insert into public.stock_packaging_conversions(id,store_id,request_id,reference,source_product_id,
    target_product_id,source_name_snapshot,target_name_snapshot,source_quantity,target_quantity,
    package_count,package_size,location,actor_id,actor_name_snapshot)
  values(v_conversion,v_store,p_request_id,v_reference,v_source.id,v_target.id,v_source.product_name,
    v_target.product_name,v_source_quantity,v_target_quantity,p_package_count,
    case when v_source_packaged then v_source_size else v_target_size end,p_location,v_user,coalesce(v_actor,'Manager'));
  insert into public.inventory_movements(store_id,product_id,movement_type,quantity_changed,
    previous_quantity,new_quantity,reason,created_by)
  values(v_store,v_source.id,'package_conversion',-v_source_quantity,v_source_stock.current_quantity,
    v_source_stock.current_quantity-v_source_quantity,v_reference||' to '||v_target.product_name,v_user),
    (v_store,v_target.id,'package_conversion',v_target_quantity,v_target_stock.current_quantity,
    v_target_stock.current_quantity+v_target_quantity,v_reference||' from '||v_source.product_name,v_user);
  insert into public.stock_location_events(store_id,product_id,kind,location,quantity_changed,
    previous_quantity,new_quantity,reason,actor_id,packaging_conversion_id)
  values(v_store,v_source.id,'package_conversion_out',p_location,-v_source_quantity,
    case when p_location='bank' then
      (select coalesce(sum(bank_quantity),0) from public.stock_lots where store_id=v_store and product_id=v_source.id)+v_source_quantity
    else (select coalesce(sum(floor_quantity),0) from public.stock_lots where store_id=v_store and product_id=v_source.id)+v_source_quantity end,
    case when p_location='bank' then (select coalesce(sum(bank_quantity),0) from public.stock_lots where store_id=v_store and product_id=v_source.id)
      else (select coalesce(sum(floor_quantity),0) from public.stock_lots where store_id=v_store and product_id=v_source.id) end,
    v_reference,v_user,v_conversion),
    (v_store,v_target.id,'package_conversion_in',p_location,v_target_quantity,
    case when p_location='bank' then (select coalesce(sum(bank_quantity),0) from public.stock_lots where store_id=v_store and product_id=v_target.id)-v_target_quantity
      else (select coalesce(sum(floor_quantity),0) from public.stock_lots where store_id=v_store and product_id=v_target.id)-v_target_quantity end,
    case when p_location='bank' then (select coalesce(sum(bank_quantity),0) from public.stock_lots where store_id=v_store and product_id=v_target.id)
      else (select coalesce(sum(floor_quantity),0) from public.stock_lots where store_id=v_store and product_id=v_target.id) end,
    v_reference,v_user,v_conversion);
  insert into public.audit_logs(user_id,action,table_name,record_id,store_id,result,details)
  values(v_user,'manager_packaged_product','stock_packaging_conversions',v_conversion,v_store,'completed',
    jsonb_build_object('reference',v_reference,'sourceProductId',v_source.id,'targetProductId',v_target.id,
      'sourceQuantity',v_source_quantity,'targetQuantity',v_target_quantity,'location',p_location));
  return jsonb_build_object('reference',v_reference,'sourceProductId',v_source.id,
    'targetProductId',v_target.id,'sourceQuantity',v_source_quantity,'targetQuantity',v_target_quantity);
end $$;
revoke all on function public.convert_product_packaging_atomic(uuid,uuid,numeric,integer,text,numeric)
  from public,anon,authenticated;
grant execute on function public.convert_product_packaging_atomic(uuid,uuid,numeric,integer,text,numeric)
  to authenticated;

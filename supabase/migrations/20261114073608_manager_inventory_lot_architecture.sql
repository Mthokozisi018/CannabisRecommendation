-- Additive inventory provenance. The existing inventory_stock row remains the
-- public aggregate used by the catalog and online cart.
alter table public.products add column if not exists package_size_grams integer;
alter table public.products add constraint products_flower_package_size_check
  check (package_size_grams is null or (category = 'Flower' and package_size_grams in (3,5,10)));

create table public.stock_lots (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete restrict,
  product_id uuid not null references public.products(id) on delete restrict,
  supplier_id uuid references public.suppliers(id) on delete restrict,
  delivery_item_id uuid unique references public.supply_delivery_items(id) on delete restrict,
  source_movement_id uuid unique references public.inventory_movements(id) on delete restrict,
  acquisition_type text not null check (acquisition_type in ('legacy','purchase','consignment','adjustment')),
  unit_cost numeric(14,2),
  bank_quantity integer not null default 0 check (bank_quantity >= 0),
  floor_quantity integer not null default 0 check (floor_quantity >= 0),
  reserved_quantity integer not null default 0 check (reserved_quantity >= 0),
  received_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  check ((acquisition_type in ('purchase','consignment') and supplier_id is not null and unit_cost is not null)
      or (acquisition_type in ('legacy','adjustment') and supplier_id is null))
);
create index stock_lots_fifo_idx on public.stock_lots(store_id,product_id,received_at,id);
create index stock_lots_supplier_idx on public.stock_lots(store_id,supplier_id,acquisition_type);

create table public.stock_allocations (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete restrict,
  lot_id uuid not null references public.stock_lots(id) on delete restrict,
  product_id uuid not null references public.products(id) on delete restrict,
  sale_item_id uuid references public.pos_sale_items(id) on delete restrict,
  order_item_id uuid references public.order_items(id) on delete restrict,
  movement_id uuid references public.inventory_movements(id) on delete restrict,
  quantity integer not null check (quantity > 0),
  status text not null check (status in ('reserved','sold','released')),
  supplier_unit_cost numeric(14,2),
  created_at timestamptz not null default now(),
  check (sale_item_id is not null or order_item_id is not null)
);
create unique index stock_allocations_sale_lot_idx on public.stock_allocations(sale_item_id,lot_id) where sale_item_id is not null;
create unique index stock_allocations_order_lot_idx on public.stock_allocations(order_item_id,lot_id) where order_item_id is not null;
create index stock_allocations_store_status_idx on public.stock_allocations(store_id,status,product_id);

create table public.stock_location_events (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete restrict,
  product_id uuid not null references public.products(id) on delete restrict,
  lot_id uuid references public.stock_lots(id) on delete restrict,
  kind text not null check (kind in ('transfer','count_gain','count_loss')),
  location text not null check (location in ('bank','floor')),
  quantity_changed integer not null,
  previous_quantity integer not null check (previous_quantity >= 0),
  new_quantity integer not null check (new_quantity >= 0),
  reason text,
  actor_id uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index stock_location_events_store_idx on public.stock_location_events(store_id,product_id,created_at desc);

create table public.supplier_consignment_payments (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete restrict,
  supplier_id uuid not null references public.suppliers(id) on delete restrict,
  amount numeric(14,2) not null check (amount > 0),
  payment_date date not null,
  reference text not null check (char_length(btrim(reference)) between 1 and 120),
  actor_id uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  unique(store_id,supplier_id,reference)
);

alter table public.supply_delivery_items add column if not exists acquisition_type text not null default 'purchase'
  check (acquisition_type in ('purchase','consignment'));
alter table public.supply_deliveries add column if not exists request_id uuid;
create unique index supply_deliveries_store_request_idx on public.supply_deliveries(store_id,request_id) where request_id is not null;
alter table public.inventory_movements add column if not exists sale_item_id uuid references public.pos_sale_items(id) on delete set null;
alter table public.inventory_movements drop constraint if exists inventory_movements_movement_type_check;
alter table public.inventory_movements add constraint inventory_movements_movement_type_check check
  (movement_type in ('initial_stock','stock_added','stock_removed','manual_adjustment','correction',
    'order_reserved','order_completed','order_released','location_transfer'));

alter table public.stock_lots enable row level security;
alter table public.stock_allocations enable row level security;
alter table public.stock_location_events enable row level security;
alter table public.supplier_consignment_payments enable row level security;
revoke all on public.stock_lots,public.stock_allocations,public.stock_location_events,public.supplier_consignment_payments from anon,authenticated;
grant select on public.stock_lots,public.stock_allocations,public.stock_location_events,public.supplier_consignment_payments to authenticated;
create policy stock_lots_manager_read on public.stock_lots for select to authenticated
  using (public.is_greenchoice_manager() and store_id = public.current_staff_store_id());
create policy stock_allocations_manager_read on public.stock_allocations for select to authenticated
  using (public.is_greenchoice_manager() and store_id = public.current_staff_store_id());
create policy stock_location_events_manager_read on public.stock_location_events for select to authenticated
  using (public.is_greenchoice_manager() and store_id = public.current_staff_store_id());
create policy supplier_consignment_payments_manager_read on public.supplier_consignment_payments for select to authenticated
  using (public.is_greenchoice_manager() and store_id = public.current_staff_store_id());
grant all on public.stock_lots,public.stock_allocations,public.stock_location_events,public.supplier_consignment_payments to service_role;

-- Preserve legacy totals without claiming a supplier for stock or past sales.
insert into public.stock_lots(store_id,product_id,acquisition_type,floor_quantity,reserved_quantity,received_at)
select s.store_id,s.product_id,'legacy',s.current_quantity::integer,s.reserved_quantity::integer,s.created_at
from public.inventory_stock s where s.current_quantity > 0 or s.reserved_quantity > 0;

-- Existing pending reservations have no supplier provenance. Attach only their
-- known quantities to the legacy lot; never infer past supplier allocations.
insert into public.stock_allocations(store_id,lot_id,product_id,order_item_id,quantity,status)
select o.store_id,l.id,oi.product_id,oi.id,oi.quantity,'reserved'
from public.order_items oi join public.orders o on o.id=oi.order_id
join public.stock_lots l on l.store_id=o.store_id and l.product_id=oi.product_id and l.acquisition_type='legacy'
where o.status in ('confirmed','pending','placed','preparing','ready_for_collection','out_for_delivery');

create or replace function private.stock_lot_allocate(
  p_store uuid,p_product uuid,p_quantity integer,p_kind text,p_sale_item uuid,p_order_item uuid,p_movement uuid
) returns void language plpgsql security definer set search_path=pg_catalog,public,private as $$
declare v_lot record; v_left integer:=p_quantity; v_take integer;
begin
  if p_quantity <= 0 then raise exception 'Invalid stock allocation'; end if;
  for v_lot in select * from public.stock_lots
    where store_id=p_store and product_id=p_product and floor_quantity>0
    order by received_at,id for update
  loop
    v_take:=least(v_left,v_lot.floor_quantity);
    update public.stock_lots set floor_quantity=floor_quantity-v_take,
      reserved_quantity=reserved_quantity+case when p_kind='reserved' then v_take else 0 end
    where id=v_lot.id;
    insert into public.stock_allocations(store_id,lot_id,product_id,sale_item_id,order_item_id,movement_id,quantity,status,supplier_unit_cost)
    values(p_store,v_lot.id,p_product,p_sale_item,p_order_item,p_movement,v_take,p_kind,v_lot.unit_cost);
    v_left:=v_left-v_take;
    exit when v_left=0;
  end loop;
  if v_left<>0 then raise exception using errcode='23514',message='Insufficient Floor stock'; end if;
end; $$;
revoke all on function private.stock_lot_allocate(uuid,uuid,integer,text,uuid,uuid,uuid) from public,anon,authenticated;

create or replace function private.sync_stock_lots_from_movement() returns trigger
language plpgsql security definer set search_path=pg_catalog,public,private as $$
declare v_order_item uuid; v_sale_item uuid; v_allocation record; v_qty integer; v_left integer; v_take integer;
begin
  if new.movement_type in ('stock_added','initial_stock') and new.quantity_changed>0 then
    insert into public.stock_lots(store_id,product_id,source_movement_id,acquisition_type,floor_quantity,received_at)
    values(new.store_id,new.product_id,new.id,'adjustment',new.quantity_changed::integer,new.created_at);
  elsif new.movement_type='stock_removed' then
    if new.sale_item_id is null then raise exception 'Sale movement requires sale item attribution'; end if;
    perform private.stock_lot_allocate(new.store_id,new.product_id,(-new.quantity_changed)::integer,'sold',new.sale_item_id,null,new.id);
  elsif new.movement_type='order_reserved' then
    select oi.id into v_order_item from public.order_items oi
      where oi.order_id=new.order_id and oi.product_id=new.product_id;
    if v_order_item is null then raise exception 'Order item missing for stock reservation'; end if;
    perform private.stock_lot_allocate(new.store_id,new.product_id,(-new.quantity_changed)::integer,'reserved',null,v_order_item,new.id);
  elsif new.movement_type='order_released' then
    for v_allocation in select a.id,a.lot_id,a.quantity from public.stock_allocations a
      join public.order_items oi on oi.id=a.order_item_id
      where oi.order_id=new.order_id and a.product_id=new.product_id and a.status='reserved' for update of a
    loop
      update public.stock_lots set reserved_quantity=reserved_quantity-v_allocation.quantity,
        floor_quantity=floor_quantity+v_allocation.quantity where id=v_allocation.lot_id;
      update public.stock_allocations set status='released' where id=v_allocation.id;
    end loop;
  elsif new.movement_type='order_completed' then
    select psi.id into v_sale_item from public.pos_sale_items psi join public.pos_sales ps on ps.id=psi.sale_id
      where ps.online_order_id=new.order_id and psi.product_id=new.product_id;
    for v_allocation in select a.id,a.lot_id,a.quantity from public.stock_allocations a
      join public.order_items oi on oi.id=a.order_item_id
      where oi.order_id=new.order_id and a.product_id=new.product_id and a.status='reserved' for update of a
    loop
      update public.stock_lots set reserved_quantity=reserved_quantity-v_allocation.quantity where id=v_allocation.lot_id;
      update public.stock_allocations set status='sold',sale_item_id=v_sale_item where id=v_allocation.id;
    end loop;
  elsif new.movement_type in ('manual_adjustment','correction') and coalesce(new.reason,'') not like 'stock_take:%' then
    if new.quantity_changed>0 then
      insert into public.stock_lots(store_id,product_id,source_movement_id,acquisition_type,floor_quantity)
      values(new.store_id,new.product_id,new.id,'adjustment',new.quantity_changed::integer);
    elsif new.quantity_changed<0 then
      v_left:=(-new.quantity_changed)::integer;
      for v_allocation in select id,floor_quantity from public.stock_lots
        where store_id=new.store_id and product_id=new.product_id and floor_quantity>0
        order by received_at,id for update
      loop
        v_take:=least(v_left,v_allocation.floor_quantity);
        update public.stock_lots set floor_quantity=floor_quantity-v_take where id=v_allocation.id;
        v_left:=v_left-v_take;
        exit when v_left=0;
      end loop;
      if v_left<>0 then raise exception 'Insufficient Floor stock for adjustment'; end if;
    end if;
  end if;
  return new;
end; $$;
create trigger sync_stock_lots_from_movement after insert on public.inventory_movements
for each row execute function private.sync_stock_lots_from_movement();

create or replace function private.attribute_received_stock() returns trigger
language plpgsql security definer set search_path=pg_catalog,public,private as $$
declare v_supplier uuid;
begin
  select d.supplier_id into v_supplier from public.supply_deliveries d
    where d.id=new.delivery_id and d.store_id=new.store_id;
  update public.stock_lots set supplier_id=v_supplier,delivery_item_id=new.id,
    acquisition_type=new.acquisition_type,unit_cost=new.unit_cost,
    bank_quantity=floor_quantity,floor_quantity=0
  where source_movement_id=new.inventory_movement_id and store_id=new.store_id and product_id=new.product_id;
  if not found then raise exception 'Receipt lot missing'; end if;
  return new;
end; $$;
create trigger attribute_received_stock after insert on public.supply_delivery_items
for each row execute function private.attribute_received_stock();

-- Check the existing reservations before enabling lot accounting. A mismatch
-- aborts this migration without changing any persistent data.
do $$ begin
  if exists(select 1 from public.inventory_stock s left join
    (select store_id,product_id,sum(quantity) q from public.stock_allocations where status='reserved' group by 1,2) a
    on a.store_id=s.store_id and a.product_id=s.product_id
    where coalesce(a.q,0)>s.reserved_quantity) then
    raise exception 'Existing order reservations exceed recorded reserved stock';
  end if;
end $$;

create or replace function public.receive_stock_batch_atomic(p_request_id uuid,p_supplier_id uuid,p_rows jsonb)
returns table(delivery_id uuid,delivery_reference text,products jsonb)
language plpgsql security definer set search_path=pg_catalog,public,private as $$
declare v_store uuid; v_user uuid:=auth.uid(); v_delivery uuid:=gen_random_uuid(); v_ref text; v_existing_delivery uuid;
  v_row jsonb; v_product uuid; v_product_row record; v_stock record; v_movement uuid;
  v_qty integer; v_price numeric; v_cost numeric; v_type text; v_name text; v_category text;
  v_subcategory text; v_cultivation text; v_package integer; v_total numeric:=0; v_line numeric;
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
      v_package:=nullif(v_row->>'packageSizeGrams','')::integer;
    exception when others then raise exception using errcode='22023',message='Invalid receipt row'; end;
    v_type:=v_row->>'acquisitionType';
    if v_qty is null or v_qty not between 1 and 1000000 or v_price is null or v_price<0 or v_price>1000000
       or v_price<>round(v_price,2) or v_cost is null or v_cost<0 or v_cost>1000000
       or v_cost<>round(v_cost,2) or v_type is null or v_type not in ('purchase','consignment') then
      raise exception using errcode='22023',message='Invalid receipt quantity or price';
    end if;
    v_product:=nullif(v_row->>'productId','')::uuid;
    if v_product is null then
      v_name:=btrim(v_row->>'productName');
      v_category:=v_row->>'category'; v_subcategory:=v_row->>'subcategory';
      v_cultivation:=nullif(v_row->>'cultivationType','');
      if v_package is not null and (v_category<>'Flower' or v_package not in (3,5,10)) then
        raise exception using errcode='22023',message='Invalid Flower package';
      end if;
      if v_package is not null then v_name:=v_name||' — '||v_package||'g'; end if;
      select p.product_id into v_product from public.create_product_with_inventory(
        v_store,v_name,v_category,v_subcategory,v_cultivation,v_price,'active',null,
        nullif(v_row->>'thcPerUnitMg','')::numeric,nullif(v_row->>'thcPerPacketMg','')::numeric,0,5
      ) p;
      update public.products set package_size_grams=v_package,
        size_label=case when v_package is not null then v_package||'g' else size_label end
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

create or replace function public.transfer_stock_location_atomic(p_product_id uuid,p_from text,p_quantity integer,p_reason text)
returns void language plpgsql security definer set search_path=pg_catalog,public,private as $$
declare v_store uuid:=public.current_staff_store_id();v_user uuid:=auth.uid();v_stock record;
  v_lot record;v_left integer:=p_quantity;v_take integer;v_from integer;v_to integer;
begin
  if v_user is null or v_store is null or not public.is_greenchoice_manager() then raise exception 'Manager access denied'; end if;
  if p_from not in ('bank','floor') or p_quantity not between 1 and 1000000 or length(btrim(coalesce(p_reason,'')))<5 then
    raise exception 'Invalid transfer'; end if;
  perform 1 from public.inventory_stock where store_id=v_store and product_id=p_product_id for update;
  if not found then raise exception 'Product unavailable'; end if;
  for v_lot in select * from public.stock_lots where store_id=v_store and product_id=p_product_id
    and case when p_from='bank' then bank_quantity else floor_quantity end>0
    order by received_at,id for update
  loop
    v_from:=case when p_from='bank' then v_lot.bank_quantity else v_lot.floor_quantity end;
    v_to:=case when p_from='bank' then v_lot.floor_quantity else v_lot.bank_quantity end;
    v_take:=least(v_left,v_from);
    update public.stock_lots set bank_quantity=bank_quantity+case when p_from='bank' then -v_take else v_take end,
      floor_quantity=floor_quantity+case when p_from='floor' then -v_take else v_take end where id=v_lot.id;
    insert into public.stock_location_events(store_id,product_id,lot_id,kind,location,quantity_changed,
      previous_quantity,new_quantity,reason,actor_id) values(v_store,p_product_id,v_lot.id,'transfer',p_from,
      -v_take,v_from,v_from-v_take,left(p_reason,500),v_user);
    v_left:=v_left-v_take;exit when v_left=0;
  end loop;
  if v_left<>0 then raise exception 'Insufficient source stock'; end if;
  select * into v_stock from public.inventory_stock where store_id=v_store and product_id=p_product_id;
  insert into public.inventory_movements(store_id,product_id,movement_type,quantity_changed,
    previous_quantity,new_quantity,reason,created_by) values(v_store,p_product_id,'location_transfer',0,
    v_stock.current_quantity,v_stock.current_quantity,left(p_from||' transfer: '||p_reason,240),v_user);
  insert into public.audit_logs(user_id,action,table_name,record_id,store_id,result,details)
  values(v_user,'manager_transferred_stock','products',p_product_id,v_store,'completed',
    jsonb_build_object('from',p_from,'quantity',p_quantity,'reason',p_reason));
end; $$;
revoke all on function public.transfer_stock_location_atomic(uuid,text,integer,text) from public,anon,authenticated;
grant execute on function public.transfer_stock_location_atomic(uuid,text,integer,text) to authenticated;

create or replace function public.count_stock_location_atomic(p_product_id uuid,p_location text,p_count integer,p_expected integer,p_reason text)
returns table(previous_quantity integer,new_quantity integer,difference integer)
language plpgsql security definer set search_path=pg_catalog,public,private as $$
declare v_store uuid:=public.current_staff_store_id();v_user uuid:=auth.uid();v_stock record;
  v_lot record;v_left integer;v_take integer;
begin
  if v_user is null or v_store is null or not public.is_greenchoice_manager() then raise exception 'Manager access denied'; end if;
  if p_location not in ('bank','floor') or p_count<0 or p_count>1000000 or p_expected<0
     or length(btrim(coalesce(p_reason,''))) not between 5 and 500 then raise exception 'Invalid physical count'; end if;
  select * into v_stock from public.inventory_stock where store_id=v_store and product_id=p_product_id for update;
  if v_stock.id is null then raise exception 'Product unavailable'; end if;
  select coalesce(sum(case when p_location='bank' then bank_quantity else floor_quantity+reserved_quantity end),0)::integer
    into previous_quantity from public.stock_lots where store_id=v_store and product_id=p_product_id;
  if previous_quantity<>p_expected then raise exception 'Stock changed; review the count again'; end if;
  new_quantity:=p_count;difference:=p_count-previous_quantity;
  if difference<0 then
    v_left:=-difference;
    for v_lot in select * from public.stock_lots where store_id=v_store and product_id=p_product_id
      and case when p_location='bank' then bank_quantity else floor_quantity end>0
      order by received_at,id for update
    loop
      v_take:=least(v_left,case when p_location='bank' then v_lot.bank_quantity else v_lot.floor_quantity end);
      update public.stock_lots set bank_quantity=bank_quantity-case when p_location='bank' then v_take else 0 end,
        floor_quantity=floor_quantity-case when p_location='floor' then v_take else 0 end where id=v_lot.id;
      insert into public.stock_location_events(store_id,product_id,lot_id,kind,location,quantity_changed,
        previous_quantity,new_quantity,reason,actor_id) values(v_store,p_product_id,v_lot.id,'count_loss',p_location,-v_take,
        case when p_location='bank' then v_lot.bank_quantity else v_lot.floor_quantity end,
        case when p_location='bank' then v_lot.bank_quantity else v_lot.floor_quantity end-v_take,p_reason,v_user);
      v_left:=v_left-v_take;exit when v_left=0;
    end loop;
    if v_left<>0 then raise exception 'Stock changed during count'; end if;
  elsif difference>0 then
    insert into public.stock_lots(store_id,product_id,acquisition_type,bank_quantity,floor_quantity)
    values(v_store,p_product_id,'adjustment',case when p_location='bank' then difference else 0 end,
      case when p_location='floor' then difference else 0 end) returning id into v_lot;
    insert into public.stock_location_events(store_id,product_id,lot_id,kind,location,quantity_changed,
      previous_quantity,new_quantity,reason,actor_id) values(v_store,p_product_id,v_lot.id,'count_gain',p_location,
      difference,previous_quantity,new_quantity,p_reason,v_user);
  end if;
  if difference<>0 then
    update public.inventory_stock set current_quantity=current_quantity+difference,last_updated_by=v_user where id=v_stock.id;
    insert into public.inventory_movements(store_id,product_id,movement_type,quantity_changed,
      previous_quantity,new_quantity,reason,created_by) values(v_store,p_product_id,'correction',difference,
      v_stock.current_quantity,v_stock.current_quantity+difference,'stock_take:'||left(p_reason,220),v_user);
  end if;
  insert into public.audit_logs(user_id,action,table_name,record_id,store_id,result,details)
  values(v_user,'manager_stock_take','products',p_product_id,v_store,'completed',
    jsonb_build_object('location',p_location,'previous',previous_quantity,'new',new_quantity,
      'difference',difference,'reason',p_reason));
  return next;
end; $$;
revoke all on function public.count_stock_location_atomic(uuid,text,integer,integer,text) from public,anon,authenticated;
grant execute on function public.count_stock_location_atomic(uuid,text,integer,integer,text) to authenticated;

-- Delivery orders do not use the collection confirmation RPC. Finalize their
-- reserved lots when delivery is recorded, without another available-stock debit.
create or replace function private.finalize_delivered_order_lots() returns trigger
language plpgsql security definer set search_path=pg_catalog,public,private as $$
declare v_item record;v_alloc record;v_stock record;
begin
  if new.status='delivered' and old.status is distinct from 'delivered' then
    for v_item in select * from public.order_items where order_id=new.id order by product_id loop
      select * into v_stock from public.inventory_stock where store_id=new.store_id and product_id=v_item.product_id for update;
      if v_stock.reserved_quantity<v_item.quantity then raise exception 'Order reservation unavailable'; end if;
      for v_alloc in select a.* from public.stock_allocations a where a.order_item_id=v_item.id and a.status='reserved' for update loop
        update public.stock_lots set reserved_quantity=reserved_quantity-v_alloc.quantity where id=v_alloc.lot_id;
        update public.stock_allocations set status='sold' where id=v_alloc.id;
      end loop;
      update public.inventory_stock set reserved_quantity=reserved_quantity-v_item.quantity where id=v_stock.id;
      insert into public.inventory_movements(store_id,product_id,order_id,movement_type,quantity_changed,
        previous_quantity,new_quantity,reservation_quantity_changed,previous_reserved_quantity,new_reserved_quantity,reason,created_by)
      values(new.store_id,v_item.product_id,new.id,'order_completed',0,v_stock.current_quantity,v_stock.current_quantity,
        -v_item.quantity,v_stock.reserved_quantity,v_stock.reserved_quantity-v_item.quantity,'Delivered order completed',new.completed_by_user_id);
    end loop;
  end if;
  return new;
end; $$;
-- The movement trigger must ignore rows already finalized by this trigger.
create trigger finalize_delivered_order_lots after update of status on public.orders
for each row execute function private.finalize_delivered_order_lots();

create or replace function public.record_consignment_payment_atomic(
  p_supplier_id uuid,p_amount numeric,p_payment_date date,p_reference text
) returns uuid language plpgsql security definer set search_path=pg_catalog,public,private as $$
declare v_store uuid:=public.current_staff_store_id();v_user uuid:=auth.uid();v_due numeric;v_paid numeric;v_id uuid;
begin
  if v_user is null or v_store is null or not public.is_greenchoice_manager() then raise exception 'Manager access denied'; end if;
  if p_amount is null or p_amount<=0 or p_amount<>round(p_amount,2) or p_payment_date is null
    or p_payment_date>current_date or length(btrim(coalesce(p_reference,''))) not between 1 and 120 then
    raise exception 'Invalid consignment payment'; end if;
  perform 1 from public.suppliers where id=p_supplier_id and store_id=v_store for update;
  if not found then raise exception 'Supplier unavailable'; end if;
  select coalesce(sum(a.quantity*a.supplier_unit_cost),0) into v_due
  from public.stock_allocations a join public.stock_lots l on l.id=a.lot_id
  left join public.pos_sale_items si on si.id=a.sale_item_id
  left join public.pos_sales s on s.id=si.sale_id
  where a.store_id=v_store and l.supplier_id=p_supplier_id and l.acquisition_type='consignment'
    and a.status='sold' and (s.id is null or s.refunded_amount<s.total);
  select coalesce(sum(amount),0) into v_paid from public.supplier_consignment_payments
    where store_id=v_store and supplier_id=p_supplier_id;
  if p_amount>v_due-v_paid then raise exception 'Payment exceeds outstanding consignment balance'; end if;
  insert into public.supplier_consignment_payments(store_id,supplier_id,amount,payment_date,reference,actor_id)
  values(v_store,p_supplier_id,p_amount,p_payment_date,btrim(p_reference),v_user) returning id into v_id;
  insert into public.audit_logs(user_id,action,table_name,record_id,store_id,result,details)
  values(v_user,'manager_recorded_consignment_payment','supplier_consignment_payments',v_id,v_store,'completed',
    jsonb_build_object('supplierId',p_supplier_id,'amount',p_amount,'reference',p_reference));
  return v_id;
end; $$;
revoke all on function public.record_consignment_payment_atomic(uuid,numeric,date,text) from public,anon,authenticated;
grant execute on function public.record_consignment_payment_atomic(uuid,numeric,date,text) to authenticated;

create or replace function public.manager_supplier_stock_snapshot(p_offset integer default 0)
returns table(supplier_id uuid,product_id uuid,acquisition_type text,stock_unit text,received_quantity bigint,sold_quantity bigint,
  remaining_quantity bigint,accrued_amount numeric)
language sql security definer set search_path=pg_catalog,public as $$
  with lot_sales as (
    select a.lot_id,
      coalesce(sum(a.quantity) filter(where a.status='sold'),0)::bigint sold,
      coalesce(sum(a.quantity*a.supplier_unit_cost) filter(
        where a.status='sold' and (ps.id is null or ps.refunded_amount<ps.total)),0) accrued
    from public.stock_allocations a
    left join public.pos_sale_items si on si.id=a.sale_item_id
    left join public.pos_sales ps on ps.id=si.sale_id
    group by a.lot_id
  )
  select l.supplier_id,l.product_id,l.acquisition_type,
    case when p.category='Flower' and p.package_size_grams is null then 'grams' else 'units' end,
    coalesce(sum(di.quantity),0)::bigint,
    coalesce(sum(ls.sold),0)::bigint,
    sum(l.bank_quantity+l.floor_quantity+l.reserved_quantity)::bigint,
    coalesce(sum(case when l.acquisition_type='consignment' then ls.accrued else 0 end),0)::numeric
  from public.stock_lots l
  join public.products p on p.id=l.product_id
  left join public.supply_delivery_items di on di.id=l.delivery_item_id
  left join lot_sales ls on ls.lot_id=l.id
  where l.store_id=public.current_staff_store_id() and public.is_greenchoice_manager()
    and l.supplier_id is not null
  group by l.supplier_id,l.product_id,l.acquisition_type,p.category,p.package_size_grams
  order by l.supplier_id,l.product_id,l.acquisition_type limit 1000 offset greatest(p_offset,0);
$$;
revoke all on function public.manager_supplier_stock_snapshot(integer) from public,anon,authenticated;
grant execute on function public.manager_supplier_stock_snapshot(integer) to authenticated;

create or replace function public.manager_supplier_customer_purchases(p_supplier_id uuid,p_offset integer default 0)
returns table(id uuid,customer_name text,product_name text,package_size_grams integer,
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

-- Keep the checkout contract while binding each stock movement to its sale item.
create or replace function public.complete_receptionist_sale_v2(
  p_checkout_id uuid,
  p_auth_user_id uuid,
  p_customer_id uuid,
  p_items jsonb
)
returns table(sale_id uuid, subtotal numeric, total numeric, already_completed boolean)
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  item jsonb;
  product_row record;
  stock_row record;
  sale_uuid uuid;
  staff_store_id uuid;
  existing_sale_store_id uuid;
  existing_sale_staff_id uuid;
  existing_sale_customer_id uuid;
  expected_price numeric(12,2);
  requested_quantity integer;
  line_total numeric(12,2);
  v_sale_item_id uuid;
  running_total numeric(12,2) := 0;
begin
  if p_checkout_id is null or p_auth_user_id is null or p_customer_id is null then
    raise exception using errcode = '22023', message = 'Checkout request is invalid.';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_checkout_id::text, 0));

  if jsonb_typeof(p_items) is distinct from 'array' or
     jsonb_array_length(p_items) = 0 or
     jsonb_array_length(p_items) > 100 then
    raise exception using errcode = '22023', message = 'Cart is invalid.';
  end if;

  select sp.store_id
  into staff_store_id
  from public.staff_profiles sp
  join public.stores s on s.id = sp.store_id
  where coalesce(sp.auth_user_id, sp.user_id) = p_auth_user_id
    and sp.role in ('manager', 'receptionist')
    and coalesce(sp.account_status, case when sp.is_active then 'active' else 'deactivated' end) = 'active'
    and coalesce(s.store_access_status, case when s.is_active then 'active' else 'restricted' end) = 'active'
  limit 1;

  if staff_store_id is null then
    raise exception using errcode = '42501', message = 'Checkout access denied.';
  end if;

  if not exists (
    select 1
    from public.pos_customers pc
    where pc.id = p_customer_id
      and pc.store_id = staff_store_id
      and pc.deleted_at is null
  ) then
    raise exception using errcode = '42501', message = 'Customer does not belong to this store.';
  end if;

  select ps.id, ps.store_id, ps.staff_user_id, ps.customer_id, ps.subtotal, ps.total
  into sale_id, existing_sale_store_id, existing_sale_staff_id, existing_sale_customer_id, subtotal, total
  from public.pos_sales ps
  where ps.checkout_id = p_checkout_id;

  if sale_id is not null then
    if existing_sale_store_id <> staff_store_id or
       existing_sale_staff_id <> p_auth_user_id or
       existing_sale_customer_id is distinct from p_customer_id then
      raise exception using errcode = '42501', message = 'Checkout access denied.';
    end if;
    already_completed := true;
    return next;
    return;
  end if;

  create temporary table if not exists gc_checkout_items (
    product_id uuid primary key,
    quantity integer not null,
    unit_price numeric(12,2) not null
  ) on commit drop;
  truncate table gc_checkout_items;

  for item in select * from jsonb_array_elements(p_items)
  loop
    begin
      requested_quantity := (item->>'quantity')::integer;
      expected_price := (item->>'unitPrice')::numeric(12,2);
    exception when others then
      raise exception using errcode = '22023', message = 'Cart is invalid.';
    end;

    if requested_quantity is null or requested_quantity <= 0 or
       expected_price is null or expected_price < 0 then
      raise exception using errcode = '22023', message = 'Cart is invalid.';
    end if;

    insert into gc_checkout_items(product_id, quantity, unit_price)
    values ((item->>'productId')::uuid, requested_quantity, expected_price)
    on conflict (product_id) do update
      set quantity = gc_checkout_items.quantity + excluded.quantity,
          unit_price = excluded.unit_price;
  end loop;

  insert into public.pos_sales(checkout_id, store_id, staff_user_id, customer_id, subtotal, total)
  values (p_checkout_id, staff_store_id, p_auth_user_id, p_customer_id, 0, 0)
  returning id into sale_uuid;

  for item in select to_jsonb(ci) from gc_checkout_items ci order by ci.product_id
  loop
    requested_quantity := (item->>'quantity')::integer;
    expected_price := (item->>'unit_price')::numeric(12,2);

    select p.id, p.product_name, p.category, p.subcategory, p.price,
           p.product_status, p.is_visible_on_pos, p.deleted_at
    into product_row
    from public.products p
    where p.id = (item->>'product_id')::uuid
      and p.store_id = staff_store_id
    for update;

    if product_row.id is null or product_row.deleted_at is not null or
       product_row.product_status <> 'active' or product_row.is_visible_on_pos is false then
      raise exception using errcode = '23514', message = 'Product is unavailable.';
    end if;

    if product_row.price is null or product_row.price::numeric(12,2) <> expected_price then
      raise exception using errcode = '23514', message = 'Product price changed.';
    end if;

    select s.id, s.current_quantity
    into stock_row
    from public.inventory_stock s
    where s.product_id = product_row.id
      and s.store_id = staff_store_id
    for update;

    if stock_row.id is null or stock_row.current_quantity < requested_quantity then
      raise exception using errcode = '23514', message = 'Insufficient stock.';
    end if;

    line_total := expected_price * requested_quantity;
    running_total := running_total + line_total;

    insert into public.pos_sale_items(
      sale_id, product_id, product_name_snapshot, category_snapshot,
      subcategory_snapshot, unit_price, quantity, line_total
    )
    values (
      sale_uuid, product_row.id, coalesce(product_row.product_name, 'Product'),
      product_row.category, product_row.subcategory, expected_price,
      requested_quantity, line_total
    ) returning id into v_sale_item_id;

    update public.inventory_stock
    set current_quantity = current_quantity - requested_quantity,
        last_updated_by = p_auth_user_id
    where id = stock_row.id
      and store_id = staff_store_id
      and current_quantity >= requested_quantity;

    if not found then
      raise exception using errcode = '40001', message = 'Stock changed.';
    end if;

    insert into public.inventory_movements(
      store_id, product_id, movement_type, quantity_changed,
      previous_quantity, new_quantity, reason, created_by, sale_item_id
    )
    values (
      staff_store_id, product_row.id, 'stock_removed', -requested_quantity,
      stock_row.current_quantity, stock_row.current_quantity - requested_quantity,
      'POS checkout sale', p_auth_user_id, v_sale_item_id
    );
  end loop;

  update public.pos_sales
  set subtotal = running_total, total = running_total
  where id = sale_uuid and store_id = staff_store_id;

  insert into public.audit_logs(user_id, action, table_name, record_id, store_id, result, details)
  values (
    p_auth_user_id,
    'receptionist_completed_pos_sale',
    'pos_sales',
    sale_uuid,
    staff_store_id,
    'completed',
    jsonb_build_object('checkoutId', p_checkout_id, 'customerId', p_customer_id, 'total', running_total)
  );

  sale_id := sale_uuid;
  subtotal := running_total;
  total := running_total;
  already_completed := false;
  return next;
end;
$$;

-- Preserve admin demo checkout with exact lot attribution.
create or replace function public.complete_admin_demo_sale(
  p_store_id uuid,
  p_checkout_id uuid,
  p_items jsonb
)
returns table(
  sale_id uuid,
  subtotal numeric,
  total numeric,
  already_completed boolean
)
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_actor_id uuid := auth.uid();
  v_item jsonb;
  v_product record;
  v_stock record;
  v_sale_id uuid;
  v_existing_store_id uuid;
  v_existing_actor_id uuid;
  v_expected_price numeric(12,2);
  v_requested_quantity integer;
  v_sale_item_id uuid;
  v_line_total numeric(12,2);
  v_running_total numeric(12,2) := 0;
begin
  if v_actor_id is null
    or not public.is_greenchoice_admin()
    or p_store_id is null
    or p_checkout_id is null
    or jsonb_typeof(p_items) is distinct from 'array'
    or jsonb_array_length(p_items) = 0
    or jsonb_array_length(p_items) > 100
  then
    raise exception using errcode = '42501', message = 'not_authorized';
  end if;

  if not exists (
    select 1
    from public.stores s
    where s.id = p_store_id
      and s.slug = 'greenchoice-admin-demo-store'
      and s.store_access_status = 'active'
      and s.is_active is not false
  ) then
    raise exception using errcode = '42501', message = 'not_authorized';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_checkout_id::text, 0));

  select ps.id, ps.store_id, ps.staff_user_id, ps.subtotal, ps.total
  into sale_id, v_existing_store_id, v_existing_actor_id, subtotal, total
  from public.pos_sales ps
  where ps.checkout_id = p_checkout_id;

  if sale_id is not null then
    if v_existing_store_id <> p_store_id or v_existing_actor_id <> v_actor_id then
      raise exception using errcode = '42501', message = 'not_authorized';
    end if;
    already_completed := true;
    return next;
    return;
  end if;

  create temporary table if not exists gc_admin_demo_checkout_items (
    product_id uuid primary key,
    quantity integer not null,
    unit_price numeric(12,2) not null
  ) on commit drop;
  truncate table gc_admin_demo_checkout_items;

  for v_item in select * from jsonb_array_elements(p_items)
  loop
    begin
      v_requested_quantity := (v_item->>'quantity')::integer;
      v_expected_price := (v_item->>'unitPrice')::numeric(12,2);
    exception when others then
      raise exception using errcode = '22023', message = 'invalid_cart';
    end;

    if v_requested_quantity is null
      or v_requested_quantity <= 0
      or v_requested_quantity > 100000
      or v_expected_price is null
      or v_expected_price < 0
      or v_expected_price > 1000000
    then
      raise exception using errcode = '22023', message = 'invalid_cart';
    end if;

    begin
      insert into gc_admin_demo_checkout_items(product_id, quantity, unit_price)
      values ((v_item->>'productId')::uuid, v_requested_quantity, v_expected_price)
      on conflict (product_id) do update
        set quantity = gc_admin_demo_checkout_items.quantity + excluded.quantity,
            unit_price = excluded.unit_price;
    exception when others then
      raise exception using errcode = '22023', message = 'invalid_cart';
    end;
  end loop;

  insert into public.pos_sales(checkout_id, store_id, staff_user_id, subtotal, total)
  values (p_checkout_id, p_store_id, v_actor_id, 0, 0)
  returning id into v_sale_id;

  for v_item in
    select to_jsonb(ci)
    from gc_admin_demo_checkout_items ci
    order by ci.product_id
  loop
    v_requested_quantity := (v_item->>'quantity')::integer;
    v_expected_price := (v_item->>'unit_price')::numeric(12,2);

    select
      p.id,
      p.product_name,
      p.category,
      p.subcategory,
      p.price,
      p.product_status,
      p.is_visible_on_pos,
      p.deleted_at
    into v_product
    from public.products p
    where p.id = (v_item->>'product_id')::uuid
      and p.store_id = p_store_id
    for update;

    if v_product.id is null
      or v_product.deleted_at is not null
      or v_product.product_status <> 'active'
      or v_product.is_visible_on_pos is false
      or v_product.price is null
      or v_product.price::numeric(12,2) <> v_expected_price
    then
      raise exception using errcode = '23514', message = 'product_unavailable';
    end if;

    select s.id, s.current_quantity
    into v_stock
    from public.inventory_stock s
    where s.product_id = v_product.id
      and s.store_id = p_store_id
    for update;

    if v_stock.id is null
      or v_stock.current_quantity is null
      or v_stock.current_quantity <> trunc(v_stock.current_quantity)
      or v_stock.current_quantity < v_requested_quantity
    then
      raise exception using errcode = '23514', message = 'insufficient_stock';
    end if;

    v_line_total := v_expected_price * v_requested_quantity;
    v_running_total := v_running_total + v_line_total;

    insert into public.pos_sale_items(
      sale_id,
      product_id,
      product_name_snapshot,
      category_snapshot,
      subcategory_snapshot,
      unit_price,
      quantity,
      line_total
    )
    values (
      v_sale_id,
      v_product.id,
      coalesce(v_product.product_name, 'Product'),
      v_product.category,
      v_product.subcategory,
      v_expected_price,
      v_requested_quantity,
      v_line_total
    ) returning id into v_sale_item_id;

    update public.inventory_stock
    set current_quantity = current_quantity - v_requested_quantity,
        last_updated_by = v_actor_id
    where id = v_stock.id
      and store_id = p_store_id
      and current_quantity >= v_requested_quantity;

    if not found then
      raise exception using errcode = '40001', message = 'stock_changed';
    end if;

    insert into public.inventory_movements(
      store_id,
      product_id,
      movement_type,
      quantity_changed,
      previous_quantity,
      new_quantity,
      reason,
      created_by,
      sale_item_id
    )
    values (
      p_store_id,
      v_product.id,
      'stock_removed',
      -v_requested_quantity,
      v_stock.current_quantity,
      v_stock.current_quantity - v_requested_quantity,
      'Admin demo POS checkout sale',
      v_actor_id,
      v_sale_item_id
    );
  end loop;

  update public.pos_sales
  set subtotal = v_running_total,
      total = v_running_total
  where id = v_sale_id
    and store_id = p_store_id;

  insert into public.audit_logs(
    user_id,
    action,
    table_name,
    record_id,
    store_id,
    result,
    details
  )
  values (
    v_actor_id,
    'admin_demo_completed_pos_sale',
    'pos_sales',
    v_sale_id,
    p_store_id,
    'completed',
    jsonb_build_object(
      'checkoutId', p_checkout_id,
      'total', v_running_total,
      'demoStore', true
    )
  );

  sale_id := v_sale_id;
  subtotal := v_running_total;
  total := v_running_total;
  already_completed := false;
  return next;
end;
$$;

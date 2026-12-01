-- One durable request and one movement per logical Bank/Floor transfer.
create table public.stock_transfer_requests (
  store_id uuid not null references public.stores(id) on delete restrict,
  request_id uuid not null,
  actor_id uuid references auth.users(id) on delete set null,
  product_id uuid not null references public.products(id) on delete restrict,
  from_location text not null check (from_location in ('bank', 'floor')),
  quantity integer not null check (quantity between 1 and 1000000),
  reason text not null check (length(reason) between 5 and 500),
  movement_id uuid not null unique references public.inventory_movements(id) on delete restrict,
  audit_id uuid not null unique references public.audit_logs(id) on delete restrict,
  completed_at timestamptz not null default now(),
  primary key (store_id, request_id)
);

alter table public.stock_transfer_requests enable row level security;
revoke all on public.stock_transfer_requests from public, anon, authenticated;
grant all on public.stock_transfer_requests to service_role;
create policy stock_transfer_requests_manager_read on public.stock_transfer_requests
  for select to authenticated
  using (public.is_greenchoice_manager() and store_id = public.current_staff_store_id());
grant select on public.stock_transfer_requests to authenticated;

-- The old four-argument RPC could bypass replay protection if left callable.
drop function public.transfer_stock_location_atomic(uuid, text, integer, text);

create function public.transfer_stock_location_atomic(
  p_product_id uuid, p_from text, p_quantity integer, p_reason text, p_request_id uuid
)
returns uuid language plpgsql security definer set search_path = pg_catalog, public, private as $$
declare
  v_store uuid := public.current_staff_store_id();
  v_user uuid := auth.uid();
  v_reason text := btrim(coalesce(p_reason, ''));
  v_existing public.stock_transfer_requests%rowtype;
  v_stock public.inventory_stock%rowtype;
  v_lot public.stock_lots%rowtype;
  v_left integer := p_quantity;
  v_take integer;
  v_from integer;
  v_movement uuid;
  v_audit uuid;
begin
  if v_user is null or v_store is null or not public.is_greenchoice_manager() then
    raise exception 'Manager access denied';
  end if;
  if p_product_id is null or p_request_id is null or p_from not in ('bank', 'floor')
    or p_quantity not between 1 and 1000000 or length(v_reason) not between 5 and 500 then
    raise exception 'Invalid transfer';
  end if;

  -- A retry waits for the original transaction, then reads its committed result.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(v_store::text || ':stock_transfer:' || p_request_id::text, 0));
  select * into v_existing from public.stock_transfer_requests
    where store_id = v_store and request_id = p_request_id;
  if found then
    if v_existing.actor_id is distinct from v_user
      or v_existing.product_id is distinct from p_product_id
      or v_existing.from_location is distinct from p_from
      or v_existing.quantity is distinct from p_quantity
      or v_existing.reason is distinct from v_reason then
      raise exception 'Transfer request identifier already used with different parameters';
    end if;
    return v_existing.movement_id;
  end if;

  -- Serialize every sale, count, and transfer that takes the inventory row lock.
  select * into v_stock from public.inventory_stock
    where store_id = v_store and product_id = p_product_id for update;
  if not found then raise exception 'Product unavailable'; end if;
  perform 1 from public.products
    where id = p_product_id and store_id = v_store and deleted_at is null;
  if not found then raise exception 'Product unavailable'; end if;

  for v_lot in select * from public.stock_lots
    where store_id = v_store and product_id = p_product_id
      and case when p_from = 'bank' then bank_quantity else floor_quantity end > 0
    order by received_at, id for update
  loop
    v_from := case when p_from = 'bank' then v_lot.bank_quantity else v_lot.floor_quantity end;
    v_take := least(v_left, v_from);
    update public.stock_lots
      set bank_quantity = bank_quantity + case when p_from = 'bank' then -v_take else v_take end,
          floor_quantity = floor_quantity + case when p_from = 'floor' then -v_take else v_take end
      where id = v_lot.id;
    insert into public.stock_location_events(
      store_id, product_id, lot_id, kind, location, quantity_changed,
      previous_quantity, new_quantity, reason, actor_id
    ) values (
      v_store, p_product_id, v_lot.id, 'transfer', p_from, -v_take,
      v_from, v_from - v_take, left(v_reason, 500), v_user
    );
    v_left := v_left - v_take;
    exit when v_left = 0;
  end loop;
  if v_left <> 0 then raise exception 'Insufficient source stock'; end if;

  insert into public.inventory_movements(
    store_id, product_id, movement_type, quantity_changed,
    previous_quantity, new_quantity, reason, created_by
  ) values (
    v_store, p_product_id, 'location_transfer', 0,
    v_stock.current_quantity, v_stock.current_quantity,
    left(p_from || ' transfer: ' || v_reason, 240), v_user
  ) returning id into v_movement;
  insert into public.audit_logs(user_id, action, table_name, record_id, store_id, result, details)
  values (v_user, 'manager_transferred_stock', 'products', p_product_id, v_store, 'completed',
    jsonb_build_object('from', p_from, 'quantity', p_quantity, 'reason', v_reason,
      'requestId', p_request_id, 'movementId', v_movement))
  returning id into v_audit;
  insert into public.stock_transfer_requests(
    store_id, request_id, actor_id, product_id, from_location, quantity, reason, movement_id, audit_id
  ) values (v_store, p_request_id, v_user, p_product_id, p_from, p_quantity,
    v_reason, v_movement, v_audit);
  return v_movement;
end; $$;

revoke all on function public.transfer_stock_location_atomic(uuid, text, integer, text, uuid)
  from public, anon, authenticated;
grant execute on function public.transfer_stock_location_atomic(uuid, text, integer, text, uuid)
  to authenticated;

-- A supplier profile is selectable; its identity is permanent provenance for stock,
-- deliveries, payments and adjustments after the selectable profile is deleted.
create table public.supplier_identities (
  id uuid primary key,
  store_id uuid not null,
  name text not null,
  status text not null check (status in ('active', 'inactive', 'deleted')),
  deleted_at timestamptz,
  unique (id, store_id)
);

insert into public.supplier_identities (id, store_id, name, status)
select id, store_id, name, status from public.suppliers;

-- Backfill the best available name for existing deliveries. Every new receipt
-- captures the name at recording time, independent of later profile edits.
alter table public.supply_deliveries add column supplier_name_snapshot text;
update public.supply_deliveries d set supplier_name_snapshot = s.name
  from public.suppliers s where s.id = d.supplier_id and s.store_id = d.store_id;
alter table public.supply_deliveries alter column supplier_name_snapshot set not null;

alter table public.supplier_identities enable row level security;
revoke all on public.supplier_identities from public, anon, authenticated;
grant select on public.supplier_identities to authenticated;
grant all on public.supplier_identities to service_role;
create policy supplier_identities_manager_read on public.supplier_identities
  for select to authenticated
  using ((select public.is_greenchoice_manager()) and store_id = (select public.current_staff_store_id()));

create function public.sync_supplier_identity()
returns trigger language plpgsql security definer set search_path = pg_catalog, public as $$
begin
  if tg_op = 'DELETE' then
    update public.supplier_identities set name = old.name, status = 'deleted', deleted_at = now()
    where id = old.id and store_id = old.store_id;
    return old;
  end if;
  if tg_op = 'UPDATE' and (new.id <> old.id or new.store_id <> old.store_id) then
    raise exception 'Supplier identity cannot be reassigned';
  end if;
  if tg_op = 'INSERT' and exists (
    select 1 from public.supplier_identities where id = new.id and deleted_at is not null
  ) then
    raise exception 'Deleted supplier identity cannot be reused';
  end if;
  insert into public.supplier_identities (id, store_id, name, status)
  values (new.id, new.store_id, new.name, new.status)
  on conflict (id) do update set name = excluded.name, status = excluded.status;
  return new;
end $$;
revoke all on function public.sync_supplier_identity() from public, anon, authenticated;
create trigger supplier_identity_insert_update after insert or update of name, status on public.suppliers
  for each row execute function public.sync_supplier_identity();
create trigger supplier_identity_delete before delete on public.suppliers
  for each row execute function public.sync_supplier_identity();

-- The category mapping is live directory metadata and may cascade. These six
-- provenance/financial references must instead point at the stable identity.
alter table public.supply_deliveries drop constraint supply_deliveries_supplier_id_store_id_fkey;
alter table public.supply_deliveries add constraint supply_deliveries_supplier_identity_fkey
  foreign key (supplier_id, store_id) references public.supplier_identities(id, store_id) on delete restrict;
alter table public.stock_lots drop constraint stock_lots_supplier_id_fkey;
alter table public.stock_lots add constraint stock_lots_supplier_identity_fkey
  foreign key (supplier_id, store_id) references public.supplier_identities(id, store_id) on delete restrict;
alter table public.supplier_consignment_payments drop constraint supplier_consignment_payments_supplier_id_fkey;
alter table public.supplier_consignment_payments add constraint supplier_consignment_payments_supplier_identity_fkey
  foreign key (supplier_id, store_id) references public.supplier_identities(id, store_id) on delete restrict;
alter table public.supplier_liability_adjustments drop constraint supplier_liability_adjustments_supplier_id_fkey;
alter table public.supplier_liability_adjustments add constraint supplier_liability_adjustments_supplier_identity_fkey
  foreign key (supplier_id, store_id) references public.supplier_identities(id, store_id) on delete restrict;
alter table public.supplier_payment_allocations drop constraint supplier_payment_allocations_supplier_id_fkey;
alter table public.supplier_payment_allocations add constraint supplier_payment_allocations_supplier_identity_fkey
  foreign key (supplier_id, store_id) references public.supplier_identities(id, store_id) on delete restrict;

-- New receipts must still use a selectable supplier, and this key-share lock
-- serializes receipts against a concurrent profile deletion.
create function public.require_live_supplier_for_receipt()
returns trigger language plpgsql security definer set search_path = pg_catalog, public as $$
declare v_name text;
begin
  if new.supplier_id is null then return new; end if;
  select name into v_name from public.suppliers
    where id = new.supplier_id and store_id = new.store_id for key share;
  if not found then raise exception 'Supplier is no longer available for stock receipt'; end if;
  if tg_table_name = 'supply_deliveries' then
    new.supplier_name_snapshot := v_name;
  end if;
  return new;
end $$;
revoke all on function public.require_live_supplier_for_receipt() from public, anon, authenticated;
create trigger supply_delivery_live_supplier before insert on public.supply_deliveries
  for each row execute function public.require_live_supplier_for_receipt();
create trigger stock_lot_live_supplier before insert on public.stock_lots
  for each row execute function public.require_live_supplier_for_receipt();

create function public.delete_supplier_atomic(p_supplier_id uuid)
returns text language plpgsql security definer set search_path = pg_catalog, public as $$
declare
  v_user uuid := auth.uid();
  v_store uuid := public.current_staff_store_id();
  v_name text;
  v_due numeric(14,2);
  v_paid numeric(14,2);
begin
  if v_user is null or v_store is null or not public.is_greenchoice_manager() then
    raise exception 'Manager access denied';
  end if;
  select name into v_name from public.suppliers
    where id = p_supplier_id and store_id = v_store for update;
  if not found then raise exception 'Supplier could not be found in your store'; end if;

  -- A retained consignment lot still represents an unresolved obligation.
  if exists (
    select 1 from public.stock_lots
    where store_id = v_store and supplier_id = p_supplier_id
      and acquisition_type = 'consignment'
      and bank_quantity + floor_quantity + reserved_quantity > 0
  ) then
    raise exception 'Settle or return remaining consignment stock before deleting this supplier';
  end if;

  select coalesce(sum(a.quantity * a.supplier_unit_cost
    + coalesce((select sum(j.amount) from public.supplier_liability_adjustments j
      where j.stock_allocation_id = a.id), 0)), 0)::numeric(14,2)
    into v_due
  from public.stock_allocations a join public.stock_lots l on l.id = a.lot_id
  where a.store_id = v_store and l.store_id = v_store
    and l.supplier_id = p_supplier_id and l.acquisition_type = 'consignment'
    and a.status = 'sold';
  select coalesce(sum(case when entry_kind = 'payment' then amount else -amount end), 0)::numeric(14,2)
    into v_paid
  from public.supplier_consignment_payments
  where store_id = v_store and supplier_id = p_supplier_id;
  if v_due <> v_paid then
    raise exception 'Settle outstanding consignment payments or credits before deleting this supplier';
  end if;

  delete from public.suppliers where id = p_supplier_id and store_id = v_store;
  insert into public.audit_logs (user_id, action, table_name, record_id, store_id, result, details)
  values (v_user, 'supplier_delete', 'suppliers', p_supplier_id, v_store, 'completed',
    jsonb_build_object('supplierId', p_supplier_id, 'supplierName', v_name,
      'historicalRecordsPreserved', true));
  return v_name;
end $$;
revoke all on function public.delete_supplier_atomic(uuid) from public, anon, authenticated;
grant execute on function public.delete_supplier_atomic(uuid) to authenticated;

-- Barcode state belongs to the sellable product variant. No stock or sales rows change.
alter table public.products add column if not exists barcode_active boolean not null default true;
alter table public.products add column if not exists barcode_source text;

alter table public.products add constraint products_barcode_source_valid
  check (barcode_source is null or barcode_source in ('manufacturer', 'internal'));

-- Inactive assignments retain their value but no longer reserve it for scanning.
drop index if exists public.products_store_barcode_active_key;
create unique index products_store_barcode_active_key
  on public.products (store_id, barcode)
  where barcode is not null and barcode_active and deleted_at is null;

-- Authenticated staff can only update barcode columns; RLS limits this to managers
-- of their assigned store. Receptionists retain read-only product access.
grant update (barcode, barcode_active, barcode_source) on public.products to authenticated;
create policy products_manager_barcode_update on public.products
  for update to authenticated
  using (store_id = public.current_staff_store_id() and public.is_greenchoice_manager())
  with check (store_id = public.current_staff_store_id() and public.is_greenchoice_manager());

-- Stock receipt and barcode assignment share the same transaction and permission path.
create or replace function public.receive_stock_batch_with_barcodes_atomic(
  p_request_id uuid, p_supplier_id uuid, p_rows jsonb
)
returns table(delivery_id uuid, delivery_reference text, products jsonb)
language plpgsql security invoker set search_path = pg_catalog, public as $$
declare
  v_store uuid := public.current_staff_store_id();
  v_existing boolean;
  v_receipt record;
  v_row record;
  v_barcode text;
  v_product_id uuid;
begin
  if auth.uid() is null or v_store is null or not public.is_greenchoice_manager() then
    raise exception using errcode = '42501', message = 'Manager access denied';
  end if;
  select exists (
    select 1 from public.supply_deliveries d
    where d.store_id = v_store and d.request_id = p_request_id
  ) into v_existing;
  select * into v_receipt
  from public.receive_stock_batch_atomic(p_request_id, p_supplier_id, p_rows);
  if not v_existing then
    for v_row in
      select value, ordinality - 1 as row_index
      from jsonb_array_elements(p_rows) with ordinality
    loop
      if not (v_row.value ? 'barcode') then continue; end if;
      v_barcode := nullif(btrim(v_row.value->>'barcode'), '');
      if v_barcode is not null and v_barcode !~ '^[ -~]{1,128}$' then
        raise exception using errcode = '22023', message = 'Invalid product barcode';
      end if;
      select (entry->>'productId')::uuid into v_product_id
      from jsonb_array_elements(v_receipt.products) entry
      where (entry->>'index')::integer = v_row.row_index;
      if v_product_id is null then
        raise exception using errcode = '23514', message = 'Receipt product mapping missing';
      end if;
      update public.products p
      set barcode = v_barcode,
          barcode_active = v_barcode is not null,
          barcode_source = case when v_barcode is null then null else 'manufacturer' end
      where p.id = v_product_id and p.store_id = v_store and p.deleted_at is null;
      if not found then
        raise exception using errcode = '23514', message = 'Receipt product unavailable';
      end if;
    end loop;
  end if;
  delivery_id := v_receipt.delivery_id;
  delivery_reference := v_receipt.delivery_reference;
  products := v_receipt.products;
  return next;
end; $$;

import { readFile } from "node:fs/promises";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";

const store = "00000000-0000-4000-8000-000000000001";
const otherStore = "00000000-0000-4000-8000-000000000002";
const manager = "00000000-0000-4000-8000-000000000003";
const supplier = "00000000-0000-4000-8000-000000000004";
const product = "00000000-0000-4000-8000-000000000005";
const otherProduct = "00000000-0000-4000-8000-000000000006";
const lot = "00000000-0000-4000-8000-000000000007";
let db: PGlite;

async function scalar<T>(sql: string): Promise<T> {
  const result = await db.query(sql);
  return Object.values(result.rows[0] ?? {})[0] as T;
}
async function transfer(requestId: string, quantity = 2, productId = product) {
  return scalar<string>(`select public.transfer_stock_location_atomic(
    '${productId}', 'bank', ${quantity}, 'Replenish floor', '${requestId}')`);
}

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema auth;
    create table auth.users(id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('test.user', true), '')::uuid $$;
    create function public.current_staff_store_id() returns uuid language sql stable as $$
      select nullif(current_setting('test.store', true), '')::uuid $$;
    create function public.is_greenchoice_manager() returns boolean language sql stable as $$
      select current_setting('test.manager', true) = 'true' $$;
    create table public.stores(id uuid primary key);
    create table public.products(id uuid primary key, store_id uuid not null references public.stores(id), deleted_at timestamptz);
    create table public.inventory_stock(id uuid primary key default gen_random_uuid(), store_id uuid not null,
      product_id uuid not null, current_quantity integer not null check(current_quantity >= 0));
    create table public.stock_lots(id uuid primary key, store_id uuid not null, product_id uuid not null,
      supplier_id uuid, acquisition_type text, unit_cost numeric, bank_quantity integer not null check(bank_quantity >= 0),
      floor_quantity integer not null check(floor_quantity >= 0), reserved_quantity integer not null default 0,
      received_at timestamptz not null default now());
    create table public.stock_location_events(id uuid primary key default gen_random_uuid(), store_id uuid,
      product_id uuid, lot_id uuid, kind text, location text, quantity_changed integer,
      previous_quantity integer, new_quantity integer, reason text, actor_id uuid);
    create table public.inventory_movements(id uuid primary key default gen_random_uuid(), store_id uuid,
      product_id uuid, movement_type text, quantity_changed integer, previous_quantity integer,
      new_quantity integer, reason text, created_by uuid);
    create table public.audit_logs(id uuid primary key default gen_random_uuid(), user_id uuid, action text,
      table_name text, record_id uuid, store_id uuid, result text, details jsonb);
    insert into auth.users values ('${manager}');
    insert into public.stores values ('${store}'), ('${otherStore}');
    insert into public.products(id,store_id) values ('${product}','${store}'),('${otherProduct}','${otherStore}');
    insert into public.inventory_stock(store_id,product_id,current_quantity) values ('${store}','${product}',10);
    insert into public.stock_lots(id,store_id,product_id,supplier_id,acquisition_type,unit_cost,bank_quantity,floor_quantity)
      values ('${lot}','${store}','${product}','${supplier}','consignment',40.25,10,0);
  `);
  const migration = await readFile(new URL("../../supabase/migrations/20261130123039_idempotent_stock_transfers.sql", import.meta.url), "utf8");
  // The fixture does not contain the predecessor RPC; omit only its DROP statement.
  await db.exec(migration.replace("drop function public.transfer_stock_location_atomic(uuid, text, integer, text);", ""));
  await db.exec(`select set_config('test.user','${manager}',false),
    set_config('test.store','${store}',false), set_config('test.manager','true',false);`);
});

afterAll(async () => { await db?.close(); });

describe("atomic stock transfer replay protection", () => {
  it("returns the original movement for an identical retry and preserves lot attribution", async () => {
    const requestId = "10000000-0000-4000-8000-000000000001";
    const first = await transfer(requestId);
    expect(await transfer(requestId)).toBe(first);
    expect(await scalar<number>(`select bank_quantity from public.stock_lots where id='${lot}'`)).toBe(8);
    expect(await scalar<number>(`select floor_quantity from public.stock_lots where id='${lot}'`)).toBe(2);
    expect(await scalar<number>(`select current_quantity from public.inventory_stock where product_id='${product}'`)).toBe(10);
    expect(await scalar<number>("select count(*) from public.inventory_movements")).toBe(1);
    expect(await scalar<number>("select count(*) from public.audit_logs")).toBe(1);
    expect(await scalar<number>("select count(*) from public.stock_transfer_requests")).toBe(1);
    expect(await scalar<string>(`select supplier_id::text from public.stock_lots where id='${lot}'`)).toBe(supplier);
    expect(await scalar<string>(`select unit_cost::text from public.stock_lots where id='${lot}'`)).toBe("40.25");
  });

  it("rejects changed parameters and another store without changing stock", async () => {
    const requestId = "10000000-0000-4000-8000-000000000001";
    await expect(transfer(requestId, 3)).rejects.toThrow("different parameters");
    await expect(transfer("10000000-0000-4000-8000-000000000002", 1, otherProduct)).rejects.toThrow("Product unavailable");
    expect(await scalar<number>(`select bank_quantity from public.stock_lots where id='${lot}'`)).toBe(8);
  });

  it("rejects insufficient stock and rolls back all lot changes", async () => {
    const requestId = "10000000-0000-4000-8000-000000000003";
    await expect(transfer(requestId, 9)).rejects.toThrow("Insufficient source stock");
    expect(await scalar<number>(`select bank_quantity from public.stock_lots where id='${lot}'`)).toBe(8);
    expect(await scalar<number>(`select count(*) from public.stock_transfer_requests where request_id='${requestId}'`)).toBe(0);
  });

  it("rejects unauthorised calls before reading a replayed result", async () => {
    await db.exec("select set_config('test.manager','false',false)");
    await expect(transfer("10000000-0000-4000-8000-000000000001")).rejects.toThrow("Manager access denied");
    await db.exec("select set_config('test.manager','true',false)");
  });

  it("deduplicates two submitted requests and prevents a second transfer from overdrawing a lot", async () => {
    const requestId = "10000000-0000-4000-8000-000000000005";
    const [first, retry] = await Promise.all([transfer(requestId, 5), transfer(requestId, 5)]);
    expect(retry).toBe(first);
    expect(await scalar<number>(`select bank_quantity from public.stock_lots where id='${lot}'`)).toBe(3);
    await expect(transfer("10000000-0000-4000-8000-000000000006", 4)).rejects.toThrow("Insufficient source stock");
    expect(await scalar<number>(`select bank_quantity from public.stock_lots where id='${lot}'`)).toBe(3);
    expect(await scalar<number>("select count(*) from public.inventory_movements")).toBe(2);
    expect(await scalar<number>("select count(*) from public.audit_logs")).toBe(2);
  });

  it("rolls back the transfer when audit insertion fails", async () => {
    await db.exec(`create function public.fail_transfer_audit() returns trigger language plpgsql as $$
      begin raise exception 'Audit unavailable'; end $$;
      create trigger fail_transfer_audit before insert on public.audit_logs
      for each row execute function public.fail_transfer_audit();`);
    const requestId = "10000000-0000-4000-8000-000000000004";
    await expect(transfer(requestId, 1)).rejects.toThrow("Audit unavailable");
    expect(await scalar<number>(`select bank_quantity from public.stock_lots where id='${lot}'`)).toBe(3);
    expect(await scalar<number>("select count(*) from public.inventory_movements")).toBe(2);
    expect(await scalar<number>(`select count(*) from public.stock_transfer_requests where request_id='${requestId}'`)).toBe(0);
    await db.exec("drop trigger fail_transfer_audit on public.audit_logs; drop function public.fail_transfer_audit()");
  });
});

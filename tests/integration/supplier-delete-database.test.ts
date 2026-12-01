import { readFile } from "node:fs/promises";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";

const storeA = "00000000-0000-0000-0000-000000000001";
const storeB = "00000000-0000-0000-0000-000000000002";
const userA = "00000000-0000-0000-0000-000000000003";
const supplierA = "00000000-0000-0000-0000-000000000004";
const supplierB = "00000000-0000-0000-0000-000000000005";
const supplierC = "00000000-0000-0000-0000-000000000006";
let db: PGlite;

async function scalar<T>(sql: string): Promise<T> {
  const result = await db.query(sql);
  return Object.values(result.rows[0] ?? {})[0] as T;
}

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role;
    create schema auth;
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('test.user', true), '')::uuid $$;
    create function public.current_staff_store_id() returns uuid language sql stable as $$
      select nullif(current_setting('test.store', true), '')::uuid $$;
    create function public.is_greenchoice_manager() returns boolean language sql stable as $$
      select current_setting('test.manager', true) = 'true' $$;
    create table public.suppliers (id uuid primary key, store_id uuid not null, name text not null,
      status text not null default 'active', unique(id,store_id));
    create table public.supplier_categories (id uuid primary key, supplier_id uuid not null, store_id uuid not null,
      constraint supplier_categories_supplier_id_store_id_fkey foreign key (supplier_id,store_id)
        references public.suppliers(id,store_id) on delete cascade);
    create table public.supply_deliveries (id uuid primary key, supplier_id uuid not null, store_id uuid not null,
      constraint supply_deliveries_supplier_id_store_id_fkey foreign key (supplier_id,store_id)
        references public.suppliers(id,store_id) on delete restrict);
    create table public.stock_lots (id uuid primary key, supplier_id uuid, store_id uuid not null,
      acquisition_type text not null, bank_quantity integer not null default 0,
      floor_quantity integer not null default 0, reserved_quantity integer not null default 0,
      constraint stock_lots_supplier_id_fkey foreign key (supplier_id)
        references public.suppliers(id) on delete restrict);
    create table public.stock_allocations (id uuid primary key, lot_id uuid not null references public.stock_lots(id),
      store_id uuid not null, quantity integer not null, supplier_unit_cost numeric not null, status text not null);
    create table public.supplier_consignment_payments (id uuid primary key, supplier_id uuid not null,
      store_id uuid not null, amount numeric not null, entry_kind text not null,
      constraint supplier_consignment_payments_supplier_id_fkey foreign key (supplier_id)
        references public.suppliers(id) on delete restrict);
    create table public.supplier_liability_adjustments (id uuid primary key, supplier_id uuid not null,
      store_id uuid not null, stock_allocation_id uuid, amount numeric not null,
      constraint supplier_liability_adjustments_supplier_id_fkey foreign key (supplier_id)
        references public.suppliers(id) on delete restrict);
    create table public.supplier_payment_allocations (id uuid primary key, supplier_id uuid not null,
      store_id uuid not null, amount numeric not null,
      constraint supplier_payment_allocations_supplier_id_fkey foreign key (supplier_id)
        references public.suppliers(id) on delete restrict);
    create table public.audit_logs (id uuid primary key default gen_random_uuid(), user_id uuid not null,
      action text not null, table_name text not null, record_id uuid, store_id uuid,
      result text, details jsonb not null);
    insert into public.suppliers(id,store_id,name) values
      ('${supplierA}','${storeA}','BudHouse'),
      ('${supplierB}','${storeB}','Other Store'),
      ('${supplierC}','${storeA}','Consignment Supplier');
    insert into public.supplier_categories values ('10000000-0000-0000-0000-000000000001','${supplierA}','${storeA}');
    insert into public.supply_deliveries values ('20000000-0000-0000-0000-000000000001','${supplierA}','${storeA}');
    insert into public.stock_lots values
      ('30000000-0000-0000-0000-000000000001','${supplierA}','${storeA}','purchase',5,0,0),
      ('30000000-0000-0000-0000-000000000002','${supplierC}','${storeA}','consignment',1,0,0),
      ('30000000-0000-0000-0000-000000000003','${supplierC}','${storeA}','consignment',0,0,0);
  `);
  const migration = await readFile(new URL("../../supabase/migrations/20261127104841_delete_supplier_preserve_history.sql", import.meta.url), "utf8");
  await db.exec(migration);
  await db.exec(`select set_config('test.user','${userA}',false),
    set_config('test.store','${storeA}',false), set_config('test.manager','true',false);`);
});

afterAll(async () => { await db?.close(); });

describe("atomic supplier deletion", () => {
  it("blocks another store and leaves its supplier untouched", async () => {
    await expect(db.query("select public.delete_supplier_atomic($1)", [supplierB])).rejects.toThrow("Supplier could not be found in your store");
    expect(await scalar<number>(`select count(*) from public.suppliers where id='${supplierB}'`)).toBe(1);
  });

  it("keeps the historical identity in sync when an existing supplier is edited", async () => {
    await db.exec(`update public.suppliers set name='Other Store Edited', status='inactive' where id='${supplierB}'`);
    const identity = await db.query<{ name: string; status: string }>(
      `select name,status from public.supplier_identities where id='${supplierB}'`);
    expect(identity.rows[0]).toMatchObject({ name: "Other Store Edited", status: "inactive" });
  });

  it("requires manager authorization and rolls back if auditing fails", async () => {
    await db.exec("select set_config('test.manager','false',false)");
    await expect(db.query("select public.delete_supplier_atomic($1)", [supplierA])).rejects.toThrow("Manager access denied");
    await db.exec("select set_config('test.manager','true',false)");
    await db.exec("alter table public.audit_logs add constraint reject_delete_audit check (action <> 'supplier_delete')");
    await expect(db.query("select public.delete_supplier_atomic($1)", [supplierA])).rejects.toThrow();
    expect(await scalar<number>(`select count(*) from public.suppliers where id='${supplierA}'`)).toBe(1);
    expect(await scalar<string>(`select status from public.supplier_identities where id='${supplierA}'`)).toBe("active");
    await db.exec("alter table public.audit_logs drop constraint reject_delete_audit");
  });

  it("blocks remaining consignment stock and unpaid sold allocations", async () => {
    await expect(db.query("select public.delete_supplier_atomic($1)", [supplierC])).rejects.toThrow("remaining consignment stock");
    await db.exec(`update public.stock_lots set bank_quantity=0 where supplier_id='${supplierC}';
      insert into public.stock_allocations values
      ('40000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000003','${storeA}',1,100,'sold');`);
    await expect(db.query("select public.delete_supplier_atomic($1)", [supplierC])).rejects.toThrow("outstanding consignment payments");
    expect(await scalar<number>(`select count(*) from public.suppliers where id='${supplierC}'`)).toBe(1);
  });

  it("deletes the live profile while preserving provenance, stock and audit history", async () => {
    await db.exec(`update public.suppliers set name='BudHouse Renamed' where id='${supplierA}'`);
    await db.query("select public.delete_supplier_atomic($1)", [supplierA]);
    expect(await scalar<number>(`select count(*) from public.suppliers where id='${supplierA}'`)).toBe(0);
    expect(await scalar<number>(`select count(*) from public.supplier_categories where supplier_id='${supplierA}'`)).toBe(0);
    expect(await scalar<string>(`select name from public.supplier_identities where id='${supplierA}'`)).toBe("BudHouse Renamed");
    expect(await scalar<string>(`select status from public.supplier_identities where id='${supplierA}'`)).toBe("deleted");
    expect(await scalar<number>(`select count(*) from public.supply_deliveries where supplier_id='${supplierA}'`)).toBe(1);
    expect(await scalar<string>(`select supplier_name_snapshot from public.supply_deliveries where supplier_id='${supplierA}'`)).toBe("BudHouse");
    expect(await scalar<number>(`select bank_quantity from public.stock_lots where supplier_id='${supplierA}'`)).toBe(5);
    expect(await scalar<string>(`select action from public.audit_logs where record_id='${supplierA}'`)).toBe("supplier_delete");
    await expect(db.exec(`insert into public.supply_deliveries values
      ('20000000-0000-0000-0000-000000000002','${supplierA}','${storeA}')`))
      .rejects.toThrow("no longer available for stock receipt");
  });

  it("preserves completed consignment payments and adjustments after settlement", async () => {
    await db.exec(`insert into public.supplier_liability_adjustments values
      ('50000000-0000-0000-0000-000000000001','${supplierC}','${storeA}',
       '40000000-0000-0000-0000-000000000001',5);
      insert into public.supplier_consignment_payments values
      ('60000000-0000-0000-0000-000000000001','${supplierC}','${storeA}',105,'payment');
      insert into public.supplier_payment_allocations values
      ('70000000-0000-0000-0000-000000000001','${supplierC}','${storeA}',105);`);
    await db.query("select public.delete_supplier_atomic($1)", [supplierC]);
    expect(await scalar<number>(`select count(*) from public.suppliers where id='${supplierC}'`)).toBe(0);
    expect(await scalar<number>(`select count(*) from public.stock_allocations where lot_id='30000000-0000-0000-0000-000000000003'`)).toBe(1);
    expect(await scalar<number>(`select count(*) from public.supplier_consignment_payments where supplier_id='${supplierC}'`)).toBe(1);
    expect(await scalar<number>(`select count(*) from public.supplier_liability_adjustments where supplier_id='${supplierC}'`)).toBe(1);
    expect(await scalar<number>(`select count(*) from public.supplier_payment_allocations where supplier_id='${supplierC}'`)).toBe(1);
  });
});

import { readFile } from "node:fs/promises";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";

const uuid = (value: number) => `00000000-0000-4000-8000-${String(value).padStart(12, "0")}`;
const store = uuid(1), otherStore = uuid(2), manager = uuid(3);
const supplierA = uuid(10), supplierB = uuid(11), product = uuid(20), secondProduct = uuid(21);
const john = uuid(30), sarah = uuid(31);
let db: PGlite;

async function share(supplierId: string, search = "", category = "", start: string | null = null, end: string | null = null, page = 1) {
  const response = await db.query<{ result: { rows: { customer_id: string; product_id: string; customer_name: string; category: string; product_name: string }[]; total: number; unattributed_count: number; excluded_partial_count: number } }>(
    "select public.manager_supplier_customer_share($1,$2,$3,$4,$5,$6) as result",
    [supplierId, search, category, start, end, page]
  );
  return response.rows[0].result;
}

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    create role anon; create role authenticated;
    create schema auth;
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.user',true),'')::uuid $$;
    create function public.current_staff_store_id() returns uuid language sql stable as $$ select nullif(current_setting('test.store',true),'')::uuid $$;
    create function public.is_greenchoice_manager() returns boolean language sql stable as $$ select current_setting('test.manager',true)='true' $$;
    create table public.supplier_identities (id uuid primary key, store_id uuid not null, name text, status text);
    create table public.pos_customers (id uuid primary key, store_id uuid not null, full_name text);
    create table public.pos_sales (id uuid primary key, store_id uuid not null, customer_id uuid, customer_name_snapshot text,
      status text not null, total numeric not null, refunded_amount numeric not null, created_at timestamptz not null);
    create table public.pos_sale_items (id uuid primary key, sale_id uuid not null, product_id uuid not null,
      product_name_snapshot text not null, category_snapshot text);
    create table public.stock_lots (id uuid primary key, store_id uuid not null, product_id uuid not null, supplier_id uuid, acquisition_type text);
    create table public.stock_allocations (id uuid primary key, store_id uuid not null, lot_id uuid not null,
      product_id uuid not null, sale_item_id uuid, status text not null);
    insert into public.supplier_identities values ('${supplierA}','${store}','Supplier A','inactive'),
      ('${supplierB}','${store}','Supplier B','active');
    insert into public.pos_customers values ('${john}','${store}','John Smith'),('${sarah}','${store}','Sarah Williams');
    insert into public.stock_lots values ('${uuid(40)}','${store}','${product}','${supplierA}','purchase'),
      ('${uuid(41)}','${store}','${product}','${supplierB}','consignment'),
      ('${uuid(42)}','${store}','${secondProduct}','${supplierA}','purchase');
    insert into public.pos_sales values
      ('${uuid(50)}','${store}','${john}','John Smith','completed',100,0,'2026-11-01T10:00:00Z'),
      ('${uuid(51)}','${store}','${sarah}','Sarah Williams','completed',100,0,'2026-11-02T10:00:00Z'),
      ('${uuid(52)}','${store}','${john}','John Smith','completed',100,0,'2026-11-03T10:00:00Z'),
      ('${uuid(53)}','${store}','${john}','John Smith','completed',100,0,'2026-11-04T10:00:00Z'),
      ('${uuid(54)}','${store}','${sarah}','Sarah Williams','completed',100,0,'2026-11-05T10:00:00Z'),
      ('${uuid(55)}','${store}',null,null,'completed',100,0,'2026-11-06T10:00:00Z'),
      ('${uuid(56)}','${store}','${john}','John Smith','voided',100,0,'2026-11-07T10:00:00Z'),
      ('${uuid(57)}','${store}','${john}','John Smith','completed',100,100,'2026-11-08T10:00:00Z'),
      ('${uuid(58)}','${store}','${sarah}','Sarah Williams','completed',100,25,'2026-11-09T10:00:00Z'),
      ('${uuid(59)}','${store}','${john}','John Smith','completed',100,0,'2026-11-10T10:00:00Z');
    insert into public.pos_sale_items values
      ('${uuid(60)}','${uuid(50)}','${product}','Golden Flower','Flower'),
      ('${uuid(61)}','${uuid(51)}','${product}','Golden Flower','Flower'),
      ('${uuid(62)}','${uuid(52)}','${product}','Golden Flower','Flower'),
      ('${uuid(63)}','${uuid(53)}','${secondProduct}','Wedding Cake','Pre-Rolls'),
      ('${uuid(64)}','${uuid(54)}','${product}','Golden Flower','Flower'),
      ('${uuid(65)}','${uuid(55)}','${product}','Golden Flower','Flower'),
      ('${uuid(66)}','${uuid(56)}','${product}','Golden Flower','Flower'),
      ('${uuid(67)}','${uuid(57)}','${product}','Golden Flower','Flower'),
      ('${uuid(68)}','${uuid(58)}','${product}','Golden Flower','Flower'),
      ('${uuid(69)}','${uuid(59)}','${product}','Golden Flower','Flower');
    insert into public.stock_allocations values
      ('${uuid(70)}','${store}','${uuid(40)}','${product}','${uuid(60)}','sold'),
      ('${uuid(71)}','${store}','${uuid(41)}','${product}','${uuid(61)}','sold'),
      ('${uuid(72)}','${store}','${uuid(40)}','${product}','${uuid(62)}','sold'),
      ('${uuid(73)}','${store}','${uuid(42)}','${secondProduct}','${uuid(63)}','sold'),
      ('${uuid(74)}','${store}','${uuid(40)}','${product}','${uuid(64)}','sold'),
      ('${uuid(75)}','${store}','${uuid(41)}','${product}','${uuid(64)}','sold'),
      ('${uuid(76)}','${store}','${uuid(40)}','${product}','${uuid(65)}','sold'),
      ('${uuid(77)}','${store}','${uuid(40)}','${product}','${uuid(66)}','sold'),
      ('${uuid(78)}','${store}','${uuid(40)}','${product}','${uuid(67)}','sold'),
      ('${uuid(79)}','${store}','${uuid(40)}','${product}','${uuid(68)}','sold');
  `);
  const migration = await readFile(new URL("../../supabase/migrations/20261130155336_supplier_customer_share.sql", import.meta.url), "utf8");
  await db.exec(migration);
  await db.exec(`select set_config('test.user','${manager}',false),set_config('test.store','${store}',false),set_config('test.manager','true',false);`);
});
afterAll(async () => { await db?.close(); });

describe("supplier Customer Share provenance", () => {
  it("keeps suppliers separate, deduplicates by customer and product, and includes split lots", async () => {
    const a = await share(supplierA), b = await share(supplierB);
    expect(a.rows.map(row => [row.customer_name, row.product_name])).toEqual([
      ["John Smith", "Golden Flower"], ["John Smith", "Wedding Cake"], ["Sarah Williams", "Golden Flower"]
    ]);
    expect(b.rows.map(row => row.customer_name)).toEqual(["Sarah Williams"]);
    expect(a.total).toBe(3);
    expect(a.unattributed_count).toBe(1);
    expect(a.excluded_partial_count).toBe(1);
  });
  it("filters within the supplier and excludes anonymous, voided, fully and partially refunded sales", async () => {
    expect((await share(supplierA, "Wedding")).rows.map(row => row.product_name)).toEqual(["Wedding Cake"]);
    expect((await share(supplierB, "John")).rows).toEqual([]);
    expect((await share(supplierA, "", "Pre-Rolls")).total).toBe(1);
    expect((await share(supplierA, "", "", "2026-11-05", "2026-11-05")).rows.map(row => row.customer_name)).toEqual(["Sarah Williams"]);
    expect((await share(supplierA, "", "", null, null, 2)).rows).toEqual([]);
  });
  it("enforces manager and store access", async () => {
    await db.exec("select set_config('test.manager','false',false)");
    await expect(share(supplierA)).rejects.toThrow("Manager access denied");
    await db.exec(`select set_config('test.manager','true',false),set_config('test.store','${otherStore}',false)`);
    await expect(share(supplierA)).rejects.toThrow("Supplier not found in this store");
    await db.exec(`select set_config('test.store','${store}',false)`);
  });
  it("keeps distinct customer IDs even when their names match", async () => {
    await db.exec("begin");
    try {
      await db.exec(`insert into public.pos_customers values ('${uuid(140)}','${store}','John Smith');
        insert into public.pos_sales values ('${uuid(141)}','${store}','${uuid(140)}','John Smith','completed',100,0,'2026-11-11T10:00:00Z');
        insert into public.pos_sale_items values ('${uuid(142)}','${uuid(141)}','${product}','Golden Flower','Flower');
        insert into public.stock_allocations values ('${uuid(143)}','${store}','${uuid(40)}','${product}','${uuid(142)}','sold');`);
      const rows = (await share(supplierA)).rows.filter(row => row.customer_name === "John Smith" && row.product_name === "Golden Flower");
      expect(rows).toHaveLength(2);
      expect(new Set(rows.map(row => row.customer_id)).size).toBe(2);
    } finally { await db.exec("rollback"); }
  });
  it("paginates unique customer-product records in groups of 25", async () => {
    const inserts = Array.from({ length: 26 }, (_, index) => {
      const customerId = uuid(1000 + index), saleId = uuid(1100 + index);
      const itemId = uuid(1200 + index), allocationId = uuid(1300 + index);
      return `insert into public.pos_customers values ('${customerId}','${store}','Customer ${String(index + 1).padStart(2, "0")}');
        insert into public.pos_sales values ('${saleId}','${store}','${customerId}',null,'completed',100,0,'2026-11-12T10:00:00Z');
        insert into public.pos_sale_items values ('${itemId}','${saleId}','${product}','Golden Flower','Flower');
        insert into public.stock_allocations values ('${allocationId}','${store}','${uuid(40)}','${product}','${itemId}','sold');`;
    }).join("\n");
    await db.exec(inserts);
    const first = await share(supplierA), second = await share(supplierA, "", "", null, null, 2);
    expect(first.total).toBe(29);
    expect(first.rows).toHaveLength(25);
    expect(second.rows).toHaveLength(4);
    expect((await share(supplierB)).total).toBe(1);
  });
});

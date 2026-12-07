import { readFile } from "node:fs/promises";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const storeA = id(1), storeB = id(2), manager = id(3);
const productA = id(10), productB = id(11), productOther = id(12);
let db: PGlite;

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    create role anon; create role authenticated;
    create schema auth;
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.user',true),'')::uuid $$;
    create function public.current_staff_store_id() returns uuid language sql stable as $$ select nullif(current_setting('test.store',true),'')::uuid $$;
    create function public.is_greenchoice_manager() returns boolean language sql stable as $$ select current_setting('test.manager',true)='true' $$;
    create table public.products (id uuid primary key, store_id uuid not null, product_name text, category text,
      package_size_grams numeric, deleted_at timestamptz);
    create table public.supply_deliveries (id uuid primary key, store_id uuid not null, request_id uuid not null);
    insert into public.products(id,store_id,product_name,category,package_size_grams) values
      ('${productA}','${storeA}','Golden Flower','Flower',null),
      ('${productB}','${storeA}','Golden Flower — 5g','Flower',5),
      ('${productOther}','${storeB}','Golden Flower','Flower',null);
    create function public.receive_stock_batch_atomic(p_request_id uuid,p_supplier_id uuid,p_rows jsonb)
    returns table(delivery_id uuid,delivery_reference text,products jsonb)
    language plpgsql security definer as $$
    declare v_store uuid:=public.current_staff_store_id(); v_row record; v_product uuid; v_list jsonb:='[]'::jsonb;
    begin
      for v_row in select value, ordinality-1 as row_index from jsonb_array_elements(p_rows) with ordinality loop
        v_product:=nullif(v_row.value->>'productId','')::uuid;
        if v_product is null then
          v_product:=gen_random_uuid();
          insert into public.products(id,store_id,product_name,category,package_size_grams)
          values(v_product,v_store,v_row.value->>'productName','Flower',(v_row.value->>'packageSizeGrams')::numeric);
        elsif not exists(select 1 from public.products where id=v_product and store_id=v_store and deleted_at is null) then
          raise exception 'Product unavailable';
        end if;
        v_list:=v_list||jsonb_build_array(jsonb_build_object('index',v_row.row_index,'productId',v_product));
      end loop;
      insert into public.supply_deliveries values(p_request_id,v_store,p_request_id);
      delivery_id:=p_request_id; delivery_reference:='TEST'; products:=v_list; return next;
    end $$;
    grant usage on schema auth to authenticated;
    grant execute on function auth.uid() to authenticated;
    grant execute on function public.current_staff_store_id() to authenticated;
    grant execute on function public.is_greenchoice_manager() to authenticated;
    grant execute on function public.receive_stock_batch_atomic(uuid,uuid,jsonb) to authenticated;
    grant select,update on public.products to authenticated;
    grant select on public.supply_deliveries to authenticated;
    alter table public.products enable row level security;
    create policy manager_barcode_read on public.products for select to authenticated
      using (store_id=public.current_staff_store_id() and public.is_greenchoice_manager());
    create policy manager_barcode_update on public.products for update to authenticated
      using (store_id=public.current_staff_store_id() and public.is_greenchoice_manager())
      with check (store_id=public.current_staff_store_id() and public.is_greenchoice_manager());
    select set_config('test.user','${manager}',false),set_config('test.store','${storeA}',false),set_config('test.manager','true',false);
  `);
  const migration = await readFile(new URL("../../supabase/migrations/20261203142516_physical_product_barcodes.sql", import.meta.url), "utf8");
  await db.exec(migration);
  await db.exec("revoke update on public.products from authenticated; drop policy manager_barcode_update on public.products;");
  const management = await readFile(new URL("../../supabase/migrations/20261203161000_manage_product_barcodes.sql", import.meta.url), "utf8");
  await db.exec(management);
});

afterAll(async () => { await db?.close(); });

describe("physical product barcode schema", () => {
  it("preserves unassigned products and resolves distinct packaging variants", async () => {
    const before = await db.query<{ count: number }>("select count(*)::int as count from public.products where barcode is null");
    expect(before.rows[0].count).toBe(3);
    await db.query("select * from public.receive_stock_batch_with_barcodes_atomic($1,$2,$3)",
      [id(100), id(200), JSON.stringify([{ productId: productA, barcode: "06001234567890" }, { productId: productB, barcode: "6001234567891" }])]);
    const rows = await db.query<{ id: string; barcode: string }>("select id,barcode from public.products where store_id=$1 and barcode is not null order by barcode", [storeA]);
    expect(rows.rows.map(row => [row.id, row.barcode])).toEqual([[productA, "06001234567890"], [productB, "6001234567891"]]);
  });

  it("rejects a conflicting assignment and rolls back the whole receipt", async () => {
    await expect(db.query("select * from public.receive_stock_batch_with_barcodes_atomic($1,$2,$3)",
      [id(101), id(200), JSON.stringify([{ productId: productB, barcode: "06001234567890" }])])).rejects.toThrow();
    const receipt = await db.query("select id from public.supply_deliveries where id=$1", [id(101)]);
    expect(receipt.rows).toHaveLength(0);
  });

  it("permits the same manufacturer barcode in another store and blocks cross-store updates", async () => {
    await db.exec(`select set_config('test.store','${storeB}',false);`);
    await db.query("select * from public.receive_stock_batch_with_barcodes_atomic($1,$2,$3)",
      [id(102), id(200), JSON.stringify([{ productId: productOther, barcode: "06001234567890" }])]);
    const storeBRows = await db.query("select id from public.products where store_id=$1 and barcode=$2", [storeB, "06001234567890"]);
    expect(storeBRows.rows).toHaveLength(1);
    await expect(db.query("select * from public.receive_stock_batch_with_barcodes_atomic($1,$2,$3)",
      [id(103), id(200), JSON.stringify([{ productId: productA, barcode: "OTHER-123" }])])).rejects.toThrow(/Product unavailable/);
    await db.exec(`select set_config('test.store','${storeA}',false);`);
  });

  it("keeps barcode lookup and updates inside the authenticated store under RLS", async () => {
    await db.exec("set role authenticated");
    try {
      const other = await db.query("select id from public.products where store_id=$1 and barcode=$2", [storeB, "06001234567890"]);
      const own = await db.query("select id from public.products where store_id=$1 and barcode=$2", [storeA, "06001234567890"]);
      expect(other.rows).toHaveLength(0);
      expect(own.rows).toHaveLength(1);
      const update = await db.query("update public.products set barcode='OTHER-123' where id=$1 returning id", [productOther]);
      expect(update.rows).toHaveLength(0);
    } finally {
      await db.exec("reset role");
    }
  });

  it("rejects anonymous managers", async () => {
    await db.exec("select set_config('test.manager','false',false)");
    await expect(db.query("select * from public.receive_stock_batch_with_barcodes_atomic($1,$2,$3)",
      [id(104), id(200), JSON.stringify([{ productId: productA, barcode: "OTHER-123" }])])).rejects.toThrow(/Manager access denied/);
  });

  it("retains inactive assignments and allows another variant to claim their barcode", async () => {
    await db.exec(`select set_config('test.manager','true',false);`);
    await db.query("update public.products set barcode_active=false where id=$1", [productA]);
    await db.query("update public.products set barcode=$1,barcode_source='manufacturer' where id=$2", ["06001234567890", productB]);
    const rows = await db.query<{ id: string; barcode: string; barcode_active: boolean }>("select id,barcode,barcode_active from public.products where store_id=$1 and barcode=$2 order by id", [storeA, "06001234567890"]);
    expect(rows.rows).toEqual([{ id: productA, barcode: "06001234567890", barcode_active: false }, { id: productB, barcode: "06001234567890", barcode_active: true }]);
    await expect(db.query("update public.products set barcode_active=true where id=$1", [productA])).rejects.toThrow();
  });

  it("grants managers barcode-only updates and blocks receptionist and cross-store writes", async () => {
    await db.exec("set role authenticated");
    try {
      await db.query("update public.products set barcode_source='internal' where id=$1", [productB]);
      await expect(db.query("update public.products set product_name='Changed' where id=$1", [productB])).rejects.toThrow(/permission denied/);
      await db.exec(`select set_config('test.manager','false',false)`);
      const receptionist = await db.query("update public.products set barcode_active=false where id=$1 returning id", [productB]);
      expect(receptionist.rows).toHaveLength(0);
      await db.exec(`select set_config('test.manager','true',false)`);
      const otherStore = await db.query("update public.products set barcode_active=false where id=$1 returning id", [productOther]);
      expect(otherStore.rows).toHaveLength(0);
    } finally {
      await db.exec("reset role");
    }
  });
});

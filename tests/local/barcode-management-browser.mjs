import assert from "node:assert/strict";
import { build } from "esbuild";
import { execFileSync } from "node:child_process";
import { createServer } from "node:http";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { chromium, expect } from "@playwright/test";

const root = process.cwd();
const out = resolve(root, "tmp/barcode-management-verification");
mkdirSync(out, { recursive: true });
const product = (id, name, size, barcode = null, active = true, category = "Flower", subcategory = "Sativa", cultivationType = "Indoor") => ({
  id, product_name: name, brand: null, category, subcategory, cultivation_type: cultivationType,
  package_size_grams: size, barcode, barcode_active: active, barcode_source: barcode ? "manufacturer" : null,
  description: "", thc_per_unit_mg: null, thc_per_packet_mg: null, facet_values: null, price: 100,
  product_status: "active", is_visible_on_pos: true, image_bucket: null, image_path: null, image_url: null,
  created_at: "2026-12-01T00:00:00Z", updated_at: "2026-12-01T00:00:00Z", inventory_stock: { current_quantity: 20, low_stock_threshold: 5, updated_at: "2026-12-01T00:00:00Z" }
});
const products = [
  product("10000000-0000-4000-8000-000000000001", "Gelato 33", 3, "6001234567890"),
  product("10000000-0000-4000-8000-000000000002", "Gelato 33 – 5g", 5),
  product("10000000-0000-4000-8000-000000000003", "Cookies", 10, "OLD-CODE", false),
  product("10000000-0000-4000-8000-000000000004", "Gelato 33 – 10g", 10, null, true, "Flower", "Sativa", "Outdoor"),
  product("10000000-0000-4000-8000-000000000005", "Purple Haze", 5, null, true, "Flower", "Indica", "Indoor"),
  product("10000000-0000-4000-8000-000000000006", "Cloud Nine", null, null, true, "Pre-Rolls", "Hybrid", "Greenhouse"),
  product("10000000-0000-4000-8000-000000000007", "Berry Gummies", null, null, true, "Edibles", "Gummies", null),
  product("10000000-0000-4000-8000-000000000008", "Sky Cartridge", null, null, true, "Vape Cartridges", "Vape Cartridge", null)
];
execFileSync(process.execPath, ["node_modules/tailwindcss/lib/cli.js", "-i", "app/globals.css", "-o", resolve(out, "style.css")], { stdio: "pipe" });
await build({
  stdin: { resolveDir: root, loader: "tsx", contents: `import React,{useState} from 'react';import {createRoot} from 'react-dom/client';import {BarcodeManagement} from './components/manager/BarcodeManagement';function App(){const [products,setProducts]=useState(window.__PRODUCTS__);return <main className="mx-auto max-w-[1450px] p-3"><BarcodeManagement products={products} onProductChanged={(id,update)=>setProducts(current=>current.map(p=>p.id===id?{...p,...update}:p))}/></main>}createRoot(document.getElementById('root')).render(<App/>);` },
  bundle: true, platform: "browser", jsx: "automatic", outfile: resolve(out, "browser.js"), alias: { "@": root },
  plugins: [{ name: "mock-barcode-actions", setup(builder) {
    builder.onResolve({ filter: /^@\/app\/dashboard\/manager\/(inventory\/manage\/actions|store\/barcode-actions)$/ }, args => ({ path: args.path, namespace: "mock" }));
    builder.onLoad({ filter: /.*/, namespace: "mock" }, args => ({ loader: "js", contents: args.path.includes("store/")
      ? "export async function lookupManagerBarcodeAction(barcode){const product=window.__PRODUCTS__.find(p=>p.barcode===barcode&&p.barcode_active);return product?{ok:true,barcode,productName:product.product_name,packageSizeGrams:product.package_size_grams,message:'Found'}:{ok:false,barcode,message:'Product not found in your store.'}}"
      : "export async function generateInternalBarcodeAction(){return {ok:true,barcode:'GC-0123456789ABCDEF0123'}};export async function saveProductBarcodeAction(id,barcode,source){if(window.__PRODUCTS__.some(p=>p.id!==id&&p.barcode===barcode&&p.barcode_active))return {ok:false,message:'This barcode is already assigned to another product in your store.'};const p=window.__PRODUCTS__.find(p=>p.id===id);p.barcode=barcode;p.barcode_active=true;p.barcode_source=source;return {ok:true,message:'Barcode saved.',barcode,barcodeSource:source}};export async function setProductBarcodeActiveAction(id,active){window.__PRODUCTS__.find(p=>p.id===id).barcode_active=active;return {ok:true,message:active?'Barcode reactivated.':'Barcode deactivated.'}}" }));
  } }]
});
const server = createServer((request, response) => {
  const pathname = new URL(request.url, "http://127.0.0.1").pathname;
  if (["/browser.js", "/style.css"].includes(pathname)) { response.setHeader("Content-Type", pathname.endsWith(".js") ? "text/javascript" : "text/css"); response.end(readFileSync(resolve(out, pathname.slice(1)))); return; }
  response.setHeader("Content-Type", "text/html; charset=utf-8");
  response.end(`<html><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/style.css"></head><body style="margin:0;background:#05150e;color:white"><div id="root"></div><script>window.__PRODUCTS__=${JSON.stringify(products)};window.__PRINTS__=0;window.print=()=>window.__PRINTS__++;</script><script src="/browser.js"></script></body></html>`);
});
await new Promise(done => server.listen(3052, "127.0.0.1", done));
const browser = await chromium.launch({ headless: true });
try {
  for (const width of [390, 768, 820, 1024, 1440]) {
    const page = await browser.newPage({ viewport: { width, height: 900 } });
    const errors = []; page.on("pageerror", error => errors.push(error.message));
    await page.goto("http://127.0.0.1:3052/");
    await expect(page.getByLabel("Barcode metrics").locator(":scope > div")).toHaveCount(3);
    const filters = page.getByLabel("Barcode filters").locator(":scope > label");
    await expect(filters).toHaveCount(6);
    if (width >= 768) {
      const boxes = await Promise.all((await filters.all()).map(item => item.boundingBox()));
      assert.ok(boxes.every(box => Math.abs(box.y - boxes[0].y) < 2), `Filters wrapped at ${width}px`);
    }
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, `Page overflow at ${width}px`);
    const categoryFilter = filters.nth(0).locator("select");
    const subcategoryFilter = filters.nth(1).locator("select");
    const productFilter = filters.nth(2).locator("select");
    const packagingFilter = filters.nth(3).locator("select");
    await categoryFilter.selectOption("Flower");
    await subcategoryFilter.selectOption("Sativa");
    await productFilter.selectOption({ label: "Gelato 33 (Indoor)" });
    await packagingFilter.selectOption("5g");
    await expect(page.getByRole("row", { name: /Gelato 33.*Flower 5g/ })).toBeVisible();
    await expect(page.getByRole("row", { name: /Purple Haze/ })).toHaveCount(0);
    await categoryFilter.selectOption("Edibles");
    await expect(subcategoryFilter).toHaveValue("");
    await expect(productFilter).toHaveValue("");
    await expect(packagingFilter).toHaveValue("");
    await categoryFilter.selectOption("");
    await filters.nth(4).locator("select").selectOption("missing");
    await expect(page.getByRole("row", { name: /Gelato 33 Flower 3g/ })).toHaveCount(0);
    await filters.nth(4).locator("select").selectOption("all");
    await filters.nth(5).locator("select").selectOption("category");
    await expect(page.getByRole("row").nth(1)).toContainText("Berry Gummies");
    await page.getByRole("button", { name: "Register Barcode" }).click();
    const dialog = page.getByRole("dialog", { name: "Register Barcode" });
    const category = dialog.getByLabel("Select Category");
    const subcategory = dialog.getByLabel("Select Subcategory");
    const productChoice = dialog.getByLabel("Select Product");
    const variant = dialog.getByLabel("Select Packaging Variant");
    await expect(subcategory).toBeDisabled();
    await category.selectOption("Flower");
    await subcategory.selectOption("Sativa");
    await productChoice.selectOption({ label: "Gelato 33 (Indoor)" });
    await variant.selectOption(products[1].id);
    await dialog.getByPlaceholder("Scan or enter barcode").fill("6001234567891");
    await dialog.getByRole("button", { name: "Assign Barcode to Product" }).click();
    await expect(page.getByRole("status").last()).toContainText("successfully assigned");
    await page.getByRole("button", { name: "Print Barcode" }).click();
    assert.equal(await page.evaluate(() => window.__PRINTS__), 1);
    await page.getByRole("button", { name: "Close barcode dialog" }).click();
    await page.getByRole("row", { name: /Gelato 33.*Flower 5g/ }).getByRole("button", { name: "Manage" }).click();
    await page.getByPlaceholder("Scan or enter barcode").fill("6001234567890");
    await page.getByRole("button", { name: "Save Barcode" }).click();
    await expect(page.getByRole("alert")).toContainText("already assigned");
    await page.getByRole("button", { name: "Close barcode dialog" }).click();
    await page.getByRole("button", { name: "Generate Barcode" }).click();
    const generate = page.getByRole("dialog", { name: "Generate Barcode" });
    await expect(generate.getByText("Search Products")).toHaveCount(0);
    await generate.getByLabel("Select Category").selectOption("Flower");
    await generate.getByLabel("Select Subcategory").selectOption("Sativa");
    await generate.getByLabel("Select Product").selectOption({ label: "Cookies (Indoor)" });
    await generate.getByLabel("Select Packaging Variant").selectOption(products[2].id);
    await generate.getByRole("button", { name: "Generate unique Code 128" }).click();
    await expect(generate.getByRole("img", { name: /Code 128 barcode GC-/ })).toBeVisible();
    await generate.getByLabel("Select Subcategory").selectOption("Indica");
    await expect(generate.getByRole("button", { name: "Confirm Assignment" })).toBeDisabled();
    await generate.getByLabel("Select Subcategory").selectOption("Sativa");
    await generate.getByLabel("Select Product").selectOption({ label: "Cookies (Indoor)" });
    await generate.getByLabel("Select Packaging Variant").selectOption(products[2].id);
    await generate.getByRole("button", { name: "Generate unique Code 128" }).click();
    await generate.getByRole("button", { name: "Confirm Assignment" }).click();
    await expect(generate.getByRole("status")).toContainText("Barcode saved");
    await generate.getByRole("button", { name: "Close barcode dialog" }).click();
    await page.getByRole("button", { name: "Test Scanner" }).click();
    await page.getByLabel("Scanner test field").fill("6001234567890");
    await page.getByLabel("Scanner test field").press("Enter");
    await expect(page.getByText("Scanner Input Received")).toBeVisible();
    await page.getByRole("button", { name: "Close barcode dialog" }).click();
    assert.deepEqual(errors, [], `Browser errors at ${width}px`);
    if ([768, 820, 1440].includes(width)) await page.screenshot({ path: resolve(out, `barcode-${width}.png`), fullPage: true });
    console.log(`PASS ${width}px: filters, register, generate, uniqueness, print, scanner`);
    await page.close();
  }
  writeFileSync(resolve(out, "results.json"), JSON.stringify({ synthetic: true, remoteWrites: 0, widths: [390, 768, 820, 1024, 1440] }, null, 2));
} finally { await browser.close(); await new Promise(done => server.close(done)); }

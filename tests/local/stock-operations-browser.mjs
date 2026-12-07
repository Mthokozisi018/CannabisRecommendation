// Synthetic browser verification and screenshots for the two manager stock screens.
import { build } from "esbuild";
import { execFileSync } from "node:child_process";
import { createServer } from "node:http";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import assert from "node:assert/strict";
import { chromium, expect } from "@playwright/test";

const root = process.cwd();
const out = resolve(root, "tmp/stock-operations-verification");
mkdirSync(out, { recursive: true });
const product = (id, name) => ({
  id, product_name: name, brand: null, category: "Flower", subcategory: "Sativa",
  cultivation_type: "Indoor", package_size_grams: 3, description: "Synthetic stock fixture",
  thc_per_unit_mg: null, thc_per_packet_mg: null, facet_values: null, price: 140,
  product_status: "active", is_visible_on_pos: true, image_bucket: null, image_path: null,
  image_url: null, created_at: "2026-10-01T08:00:00Z", updated_at: "2026-11-30T08:00:00Z",
  inventory_stock: { current_quantity: 37, low_stock_threshold: 5, updated_at: "2026-11-30T08:00:00Z" }
});
const products = [product("10000000-0000-4000-8000-000000000001", "Golden Flower"), product("10000000-0000-4000-8000-000000000002", "Empty Flower")];
products[1].inventory_stock.current_quantity = 3;
const locations = {
  [products[0].id]: { bank: 30, floor: 5, reserved: 2, total: 37 },
  [products[1].id]: { bank: 0, floor: 0, reserved: 3, total: 3 }
};
const latestCounts = { [products[0].id]: { product_id: products[0].id, completed_at: "2026-11-27T12:30:00Z", location: "bank", actor_name_snapshot: "Synthetic Manager" } };

execFileSync(process.execPath, ["node_modules/tailwindcss/lib/cli.js", "-i", "app/globals.css", "-o", resolve(out, "style.css")], { stdio: "pipe" });
await build({
  stdin: {
    resolveDir: root, loader: "tsx", contents: `import React from 'react';
import { createRoot } from 'react-dom/client';
import { DashboardBackdrop } from './components/DashboardBackdrop';
import { ManagerInventoryBrowser } from './components/manager/ManagerInventoryBrowser';
createRoot(document.getElementById('root')).render(<><DashboardBackdrop variant="manager"/><ManagerInventoryBrowser products={window.__PRODUCTS__} locations={window.__LOCATIONS__} latestCounts={window.__COUNTS__} backHref="#" storeName="Synthetic Store"/></>);`
  },
  bundle: true, platform: "browser", jsx: "automatic", outfile: resolve(out, "browser.js"),
  alias: { "@": root },
  plugins: [{ name: "synthetic-boundaries", setup(builder) {
    builder.onResolve({ filter: /^(next\/(navigation|image|link)|@\/app\/(dashboard\/manager\/actions|dashboard\/manager\/inventory\/(stock-actions|package-actions)|actions))$/ }, args => ({ path: args.path, namespace: "mock" }));
    builder.onLoad({ filter: /.*/, namespace: "mock" }, args => ({ loader: "js", resolveDir: root, contents:
      args.path === "next/navigation" ? "export function useRouter(){return {refresh(){}}}" :
      args.path === "next/image" ? "import React from 'react'; export default function Image(props){return React.createElement('img',props)}" :
      args.path === "next/link" ? "import React from 'react'; export default function Link(props){return React.createElement('a',props)}" :
      args.path.includes("stock-actions") ? "export async function countManagerStockAction(){throw Error('Unexpected stock write')};export async function transferManagerStockAction(){throw Error('Unexpected transfer write')};export async function loadManagerStockEventsAction(){return {ok:true,events:[]}}" :
      args.path.includes("package-actions") ? "export async function convertProductPackagingAction(){throw Error('Unexpected package write')}" :
      "export async function archiveProductAction(){throw Error('Unexpected write')};export async function updateProductCardAction(){throw Error('Unexpected write')};export async function updateProductPosVisibilityAction(){throw Error('Unexpected write')};export async function logoutGreenChoiceStaffAction(){throw Error('Unexpected logout')}"
    }));
  } }]
});

const server = createServer((request, response) => {
  const pathname = new URL(request.url, "http://127.0.0.1").pathname;
  if (["/browser.js", "/browser.css", "/style.css"].includes(pathname)) {
    const file = resolve(out, pathname.slice(1));
    if (!existsSync(file)) { response.statusCode = 404; response.end(); return; }
    response.setHeader("Content-Type", pathname.endsWith(".js") ? "text/javascript" : "text/css");
    response.end(readFileSync(file)); return;
  }
  if (pathname.startsWith("/images/") || pathname.startsWith("/branding/")) {
    const publicRoot = resolve(root, "public");
    const file = resolve(publicRoot, pathname.slice(1));
    if (!file.startsWith(publicRoot) || !existsSync(file)) { response.statusCode = 404; response.end(); return; }
    response.setHeader("Content-Type", pathname.endsWith(".png") ? "image/png" : "image/jpeg");
    response.end(readFileSync(file)); return;
  }
  response.setHeader("Content-Type", "text/html");
  response.end(`<html><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/style.css"><link rel="stylesheet" href="/browser.css"></head><body style="margin:0;background:#050909"><div id="root"></div><script>window.__PRODUCTS__=${JSON.stringify(products)};window.__LOCATIONS__=${JSON.stringify(locations)};window.__COUNTS__=${JSON.stringify(latestCounts)}</script><script src="/browser.js"></script></body></html>`);
});
await new Promise(resolveListen => server.listen(3037, "127.0.0.1", resolveListen));
const browser = await chromium.launch({ headless: true });
const results = [];
try {
  for (const width of [1440, 1180, 1024, 820, 768, 390]) {
    const page = await browser.newPage({ viewport: { width, height: 900 }, deviceScaleFactor: 1 });
    const errors = []; page.on("pageerror", error => errors.push(error.message));
    await page.goto("http://127.0.0.1:3037/");
    await page.getByRole("button", { name: "Stock Taking" }).click();
    await page.getByRole("row", { name: /Golden Flower/ }).getByRole("button", { name: "Count Bank" }).click();
    await page.getByLabel("Bank physical count for Golden Flower").fill("25");
    await expect(page.getByRole("cell", { name: "Difference for Golden Flower" })).toHaveText("-5");
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    if (width === 1440) await page.screenshot({ path: resolve(root, "docs/stock-taking-difference-1440.png"), fullPage: true });
    await page.getByRole("button", { name: "Bank & Floor" }).click();
    if (width >= 768) {
      const cards = await page.locator('[aria-label="Bank and Floor inventory"] > div.grid > div').all();
      assert.equal(cards.length, 4);
      const boxes = await Promise.all(cards.map(card => card.boundingBox()));
      assert.ok(boxes.every(box => Math.abs(box.y - boxes[0].y) < 2), `Bank and Floor KPIs wrapped at ${width}px`);
      assert.ok(boxes.every(box => Math.abs(box.width - boxes[0].width) < 2), `Bank and Floor KPI widths differ at ${width}px`);
    }
    const empty = page.getByRole("row", { name: /Empty Flower/ });
    await expect(empty.getByRole("button", { name: /Bank.*Floor/ })).toBeDisabled();
    await expect(empty.getByRole("button", { name: /Floor.*Bank/ })).toBeDisabled();
    const filled = page.getByRole("row", { name: /Golden Flower/ });
    const colors = await filled.evaluate(row => {
      const buttons = Array.from(row.querySelectorAll("button"));
      return buttons.map(button => getComputedStyle(button).backgroundColor);
    });
    assert.deepEqual(colors, ["rgb(5, 150, 105)", "rgb(13, 148, 136)", "rgb(153, 27, 27)"]);
    await expect(filled.getByRole("button", { name: "Movement History" })).toBeVisible();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    if (width === 1440) await page.screenshot({ path: resolve(root, "docs/bank-floor-buttons-1440.png"), fullPage: true });
    await filled.getByRole("button", { name: "Movement History" }).click();
    await expect(page.getByRole("dialog", { name: "Movement History for Golden Flower" })).toBeVisible();
    await page.getByRole("button", { name: "Close" }).last().click();
    assert.deepEqual(errors, []);
    results.push({ width, passed: true });
    await page.close();
  }
  writeFileSync(resolve(out, "results.json"), JSON.stringify({ synthetic: true, remoteWrites: 0, results }, null, 2));
  console.log(JSON.stringify(results));
} finally {
  await browser.close();
  await new Promise(resolveClose => server.close(resolveClose));
}

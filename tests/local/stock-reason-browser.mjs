// Synthetic, read-only browser preview of the stock history reason dialog.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createServer } from "node:http";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { build } from "esbuild";
import { chromium, expect } from "@playwright/test";

const root = process.cwd();
const out = resolve(root, "tmp/stock-reason-verification");
mkdirSync(out, { recursive: true });
const row = {
  id: "entry-1", session_id: "session-1", product_id: "product-1", product_name_snapshot: "Golden Flower",
  product_image_snapshot: null, category_snapshot: "Flower", subcategory_snapshot: "Sativa", cultivation_type_snapshot: "Indoor", package_size_grams_snapshot: null,
  unit_snapshot: "grams", location: "bank", previous_quantity: 48, counted_quantity: 30, difference: -18,
  discrepancy_reason: "Bad Count", notes: null, loss_value: 100, completed_at: "2026-11-25T15:19:00Z",
  reference: "ST-LEGACY-001", actor_id: "actor-1", actor_name_snapshot: "Manager One", session_reason: null, session_notes: null
};
const initialResult = { rows: [row], page: 1, pageSize: 25, summary: {
  total_stock_takes: 1, products_counted: 1, stock_losses: 1, stock_gains: 0,
  accurate_counts: 0, inventory_loss_value: 100, unknown_cost_losses: 0, last_stock_take: row.completed_at
} };
const options = { categories: ["Flower"], packaging: [5], actors: [{ id: "actor-1", name: "Manager One" }], reasons: ["Bad Count"],
  products: [{ name: "Golden Flower", category: "Flower", subcategory: "Sativa", cultivationType: "Indoor", count: 1 }] };

execFileSync(process.execPath, ["node_modules/tailwindcss/lib/cli.js", "-i", "app/globals.css", "-o", resolve(out, "style.css")], { stdio: "pipe" });
await build({
  stdin: { resolveDir: root, loader: "tsx", contents: `import React from 'react';
import { createRoot } from 'react-dom/client';
import { DashboardBackdrop } from './components/DashboardBackdrop';
import { StockTakeHistoryPage } from './components/manager/StockTakeHistoryPage';
createRoot(document.getElementById('root')).render(<><DashboardBackdrop variant="manager"/><StockTakeHistoryPage initialResult={window.__RESULT__} options={window.__OPTIONS__}/></>);` },
  bundle: true, platform: "browser", jsx: "automatic", outfile: resolve(out, "browser.js"), alias: { "@": root },
  plugins: [{ name: "mock-history-action", setup(builder) {
    builder.onResolve({ filter: /@\/app\/dashboard\/manager\/inventory\/history\/actions/ }, args => ({ path: args.path, namespace: "mock" }));
    builder.onLoad({ filter: /.*/, namespace: "mock" }, () => ({ loader: "js", contents: "export async function searchStockTakeHistoryAction(){throw Error('Unexpected history request')}" }));
  } }]
});
const server = createServer((request, response) => {
  const pathname = new URL(request.url, "http://127.0.0.1").pathname;
  if (["/browser.js", "/browser.css", "/style.css"].includes(pathname)) {
    const file = resolve(out, pathname.slice(1));
    response.setHeader("Content-Type", pathname.endsWith(".js") ? "text/javascript" : "text/css");
    response.end(readFileSync(file)); return;
  }
  if (pathname === "/") {
    const longReason = new URL(request.url, "http://127.0.0.1").searchParams.has("long");
    const fixture = longReason ? { ...initialResult, rows: [{ ...row, discrepancy_reason: `Count review: ${"extended-observation-".repeat(24)}` }] } : initialResult;
    response.setHeader("Content-Type", "text/html");
    response.end(`<html><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/style.css"><link rel="stylesheet" href="/browser.css"></head><body style="margin:0;background:#050909"><div id="root"></div><script>window.__RESULT__=${JSON.stringify(fixture)};window.__OPTIONS__=${JSON.stringify(options)}</script><script src="/browser.js"></script></body></html>`);
    return;
  }
  const publicRoot = resolve(root, "public");
  const file = resolve(publicRoot, pathname.slice(1));
  if (file.startsWith(publicRoot) && existsSync(file)) {
    response.setHeader("Content-Type", pathname.endsWith(".png") ? "image/png" : "image/jpeg");
    response.end(readFileSync(file)); return;
  }
  response.statusCode = 404; response.end();
});
await new Promise(done => server.listen(3038, "127.0.0.1", done));
const browser = await chromium.launch({ headless: true });
try {
  for (const width of [1440, 390]) {
    const page = await browser.newPage({ viewport: { width, height: 900 }, deviceScaleFactor: 1 });
    const errors = []; page.on("pageerror", error => errors.push(error.message));
    await page.goto(`http://127.0.0.1:3038/${width === 390 ? "?long" : ""}`);
    await page.getByRole("button", { name: "View Reason" }).click();
    const dialog = page.getByRole("dialog", { name: "Stock Taking Reason" });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByText(width === 390 ? /Count review:/ : "Bad Count")).toBeVisible();
    await expect(dialog.getByRole("region", { name: "Stock Count Summary" })).toContainText("48g");
    await expect(dialog.getByRole("region", { name: "Stock Count Summary" })).toContainText("30g");
    await expect(dialog.getByRole("region", { name: "Stock Count Summary" })).toContainText("−18g");
    await expect(dialog.getByRole("region", { name: "Reason for Loss" })).toBeVisible();
    await expect(dialog.getByRole("img", { name: "Golden Flower" })).toHaveAttribute("src", "/images/flower-placeholders/indoor.png");
    for (const badge of ["Category: Flower", "Strain type: Sativa", "Cultivation type: Indoor", "Packaging: Loose grams"]) {
      await expect(dialog.getByLabel(badge)).toBeVisible();
    }
    await expect.poll(() => dialog.getByRole("img", { name: "Golden Flower" }).evaluate(image => image.naturalWidth)).toBeGreaterThan(0);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    assert.deepEqual(errors, []);
    if (width === 1440) await page.screenshot({ path: resolve(root, "docs/stock-taking-reason-summary-1440.png"), fullPage: false });
    if (width === 390) await page.screenshot({ path: resolve(root, "docs/stock-taking-reason-summary-mobile.png"), fullPage: false });
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await page.close();
  }
  console.log("Stock reason preview verified at 1440px and 390px");
} finally {
  await browser.close();
  await new Promise(done => server.close(done));
}

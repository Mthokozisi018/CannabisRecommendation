// Synthetic browser check for the overview used on Manager > Suppliers. No database access.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createServer } from "node:http";
import { mkdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { chromium } from "@playwright/test";

const out = "tmp/supply-overview-tablet";
mkdirSync(out, { recursive: true });
await build({ stdin: { resolveDir: process.cwd(), loader: "ts", contents: "import { buildSupplyReport, parseSupplyFilters } from '@/lib/manager/supply-report-model'; import { supplySource } from '@/tests/fixtures/supply-report'; export const report = buildSupplyReport(supplySource, parseSupplyFilters({ month: 'all' }));" }, bundle: true, platform: "node", format: "esm", outfile: `${out}/model.mjs`, alias: { "@": process.cwd() } });
const { report } = await import(pathToFileURL(resolve(`${out}/model.mjs`)).href);
execFileSync(process.execPath, ["node_modules/tailwindcss/lib/cli.js", "-i", "app/globals.css", "-o", `${out}/style.css`], { stdio: "pipe" });
await build({
  stdin: { resolveDir: process.cwd(), loader: "tsx", contents: `import React from 'react';import {createRoot} from 'react-dom/client';import {SupplyManagementOverview} from '@/components/manager/SupplyManagementOverview';createRoot(document.getElementById('root')).render(<main className="mx-auto max-w-[1280px] p-4"><SupplyManagementOverview initialResult={window.__RESULT__} onViewSupplier={()=>{}}/></main>);` },
  bundle: true, platform: "browser", jsx: "automatic", outfile: `${out}/browser.js`, alias: { "@": process.cwd() },
  plugins: [{ name: "read-only-actions", setup(builder) {
    builder.onResolve({ filter: /^@\/app\/dashboard\/manager\/suppliers\/actions$/ }, () => ({ path: "actions", namespace: "fixture" }));
    builder.onLoad({ filter: /.*/, namespace: "fixture" }, () => ({ loader: "js", contents: "export async function refreshSupplyOverview(){throw Error('Unexpected request')}" }));
  } }]
});
const result = {
  filters: { period: "all", supplier: "all", recordedBy: "all", category: "all", page: 1 },
  transactions: report.transactions, total: report.transactions.length, totalPages: 1,
  suppliers: report.suppliers.map(({ id, name }) => ({ id, name })), recorders: report.recorders
};
const server = createServer((request, response) => {
  if (request.url === "/style.css" || request.url === "/browser.js" || request.url === "/browser.css") {
    response.setHeader("Content-Type", request.url.endsWith(".js") ? "text/javascript" : "text/css");
    response.end(readFileSync(`${out}${request.url}`)); return;
  }
  response.setHeader("Content-Type", "text/html");
  const pageResult = request.url === "/active" ? { ...result, filters: { ...result.filters, period: "week", supplier: result.suppliers[0].id, recordedBy: result.recorders[0].id, category: "Flower" } } : result;
  response.end(`<html><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/style.css"><link rel="stylesheet" href="/browser.css"></head><body style="margin:0;background:#061713;color:white"><div id="root"></div><script>window.__RESULT__=${JSON.stringify(pageResult)}</script><script src="/browser.js"></script></body></html>`);
});
await new Promise(resolve => server.listen(3045, "127.0.0.1", resolve));
const browser = await chromium.launch({ headless: true });
try {
  for (const width of [768, 820, 1024, 1180, 1440]) {
    const page = await browser.newPage({ viewport: { width, height: 900 } });
    const errors = []; page.on("pageerror", error => errors.push(error.message));
    await page.goto("http://127.0.0.1:3045");
    const rows = page.locator("[data-supply-transaction] > button");
    await rows.first().waitFor();
    const headerFilters = page.locator('button[aria-label^="Filter "]');
    assert.equal(await headerFilters.count(), 4);
    const headerLayout = await headerFilters.evaluateAll(buttons => buttons.map(button => {
      const label = button.children[0].getBoundingClientRect();
      const controls = button.children[1].getBoundingClientRect();
      const badge = button.querySelector('[title]');
      const box = button.getBoundingClientRect();
      return { labelLeft: label.left, labelRight: label.right, controlsLeft: controls.left, controlsRight: controls.right,
        buttonLeft: box.left, buttonRight: box.right, badgeClipped: badge.scrollWidth > badge.clientWidth + 1,
        verticallyCentred: Math.abs((label.top + label.bottom) / 2 - (controls.top + controls.bottom) / 2) < 2 };
    }));
    for (const header of headerLayout) {
      assert.ok(!header.badgeClipped, `Default filter badge is truncated at ${width}px: ${JSON.stringify(header)}`);
      assert.ok(header.verticallyCentred && header.labelLeft >= header.buttonLeft && header.controlsRight <= header.buttonRight + 1);
      assert.ok(header.controlsLeft >= header.labelRight + 3, `Header label overlaps its filter at ${width}px`);
    }
    assert.equal(await rows.count(), report.transactions.length);
    for (const [index, transaction] of report.transactions.entries()) {
      const text = await rows.nth(index).locator(":scope > span:first-child").innerText();
      assert.ok(text.includes(transaction.dateTime));
      assert.ok(!text.includes(transaction.reference), `Reference shown at ${width}px`);
    }
    if (width >= 768 && width < 1024) {
      const box = await page.locator('[data-supply-transaction="oct-2"] > button').boundingBox();
      assert.ok(box.height <= 120, `Tablet row is ${box.height}px at ${width}px`);
    }
    if (width >= 1024) {
      const compact = page.locator('[data-supply-transaction="oct-2"] > button');
      const box = await compact.boundingBox();
      assert.ok(box.height <= 52, `Single-category row is ${box.height}px at ${width}px`);
      const date = compact.locator(":scope > span:first-child > span:last-child");
      assert.equal(await date.evaluate(node => node.getClientRects().length), 1);
    }
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    assert.deepEqual(errors, []);
    await page.screenshot({ path: `${out}/overview-${width}.png`, fullPage: true });
    await page.close();
    console.log(`PASS ${width}px: no visible reference, no overflow${width >= 1024 ? ", compact row" : ""}`);
  }
  const activePage = await browser.newPage({ viewport: { width: 1024, height: 900 } });
  await activePage.goto("http://127.0.0.1:3045/active");
  const activeFilters = activePage.locator('button[aria-label^="Filter "] [title]');
  await activeFilters.first().waitFor();
  assert.equal(await activeFilters.count(), 4);
  assert.ok(await activeFilters.evaluateAll(badges => badges.every(badge => badge.className.includes("border-[#a6f57d]") && badge.scrollWidth <= badge.clientWidth + 1)));
  await activePage.screenshot({ path: `${out}/active-filters-1024.png`, fullPage: true });
  await activePage.close();
} finally { await browser.close(); await new Promise(resolve => server.close(resolve)); }

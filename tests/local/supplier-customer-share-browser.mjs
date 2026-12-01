// Synthetic visual check; the action is mocked and no database is accessed.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createServer } from "node:http";
import { mkdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { build } from "esbuild";
import { chromium, expect } from "@playwright/test";

const root = process.cwd();
const out = resolve(root, "tmp/customer-share-verification");
mkdirSync(out, { recursive: true });
execFileSync(process.execPath, ["node_modules/tailwindcss/lib/cli.js", "-i", "app/globals.css", "-o", resolve(out, "style.css")], { stdio: "pipe" });
await build({
  stdin: { resolveDir: root, loader: "tsx", contents: `import React from 'react';
import { createRoot } from 'react-dom/client';
import { DashboardBackdrop } from './components/DashboardBackdrop';
import { SupplierCustomerShareModal } from './components/manager/SupplierCustomerShareModal';
createRoot(document.getElementById('root')).render(<><DashboardBackdrop variant="manager"/><main className="mx-auto max-w-6xl p-8 text-white"><h1 className="text-3xl font-bold">BudHouse</h1><nav className="mt-8 flex gap-2"><span className="rounded-lg border px-4 py-2">Stock Sold</span><span className="rounded-lg border px-4 py-2">Payment History</span><span className="rounded-lg border px-4 py-2">Customer Share</span></nav></main><SupplierCustomerShareModal supplierId="supplier-1" supplierName="BudHouse" onClose={() => {}}/></>);` },
  bundle: true, platform: "browser", jsx: "automatic", outfile: resolve(out, "browser.js"), alias: { "@": root },
  plugins: [{ name: "mock-share", setup(builder) {
    builder.onResolve({ filter: /@\/app\/dashboard\/manager\/suppliers\/management-actions/ }, args => ({ path: args.path, namespace: "mock" }));
    builder.onLoad({ filter: /.*/, namespace: "mock" }, () => ({ loader: "js", contents: `export async function loadSupplierCustomerShareAction(){return {ok:true,result:{rows:[
      {customer_id:'c1',product_id:'p1',customer_name:'John Smith',category:'Flower',product_name:'Golden Flower'},
      {customer_id:'c2',product_id:'p2',customer_name:'Sarah Williams',category:'Pre-Rolls',product_name:'Wedding Cake – 5g'},
      {customer_id:'c3',product_id:'p3',customer_name:'Michael Brown',category:'Edibles',product_name:'Strawberry Gummies'}
    ],total:3,categories:['Flower','Pre-Rolls','Edibles'],unattributed_count:2,excluded_partial_count:1}}}` }));
  } }]
});
const server = createServer((request, response) => {
  const path = new URL(request.url, "http://127.0.0.1").pathname;
  if (["/browser.js", "/style.css"].includes(path)) {
    response.setHeader("Content-Type", path.endsWith(".js") ? "text/javascript" : "text/css");
    response.end(readFileSync(resolve(out, path.slice(1)))); return;
  }
  response.setHeader("Content-Type", "text/html");
  response.end('<html><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/style.css"></head><body style="margin:0;background:#050909"><div id="root"></div><script src="/browser.js"></script></body></html>');
});
await new Promise(done => server.listen(3039, "127.0.0.1", done));
const browser = await chromium.launch({ headless: true });
try {
  for (const width of [1440, 390]) {
    const page = await browser.newPage({ viewport: { width, height: 900 }, deviceScaleFactor: 1 });
    const errors = []; page.on("pageerror", error => errors.push(error.message));
    await page.goto("http://127.0.0.1:3039/");
    const dialog = page.getByRole("dialog", { name: "Customer Share" });
    await expect(dialog.getByRole("row", { name: /John Smith/ })).toBeVisible();
    assert.equal(await dialog.getByRole("columnheader").count(), 3);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    assert.deepEqual(errors, []);
    await page.screenshot({ path: resolve(root, `docs/customer-share-${width}.png`) });
    await page.close();
  }
  console.log("Customer Share modal verified at 1440px and 390px");
} finally {
  await browser.close();
  await new Promise(done => server.close(done));
}

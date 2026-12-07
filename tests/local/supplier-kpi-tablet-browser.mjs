// Render the real manager welcome and individual supplier KPI components with synthetic data.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createServer } from "node:http";
import { mkdirSync, readFileSync } from "node:fs";
import { build } from "esbuild";
import { chromium } from "@playwright/test";

const out = "tmp/supplier-kpi-tablet";
mkdirSync(out, { recursive: true });
execFileSync(process.execPath, ["node_modules/tailwindcss/lib/cli.js", "-i", "app/globals.css", "-o", `${out}/style.css`], { stdio: "pipe" });
await build({
  stdin: { resolveDir: process.cwd(), loader: "tsx", contents: `import React from 'react';import {createRoot} from 'react-dom/client';import {SupplierDashboard} from '@/components/manager/SupplierDashboard';import {ManagerWelcomePanel} from '@/components/manager/ManagerWelcomePanel';const overview={supplier:{id:'supplier-1',name:'BudHouse',phone:null,email:null,contact_person:null,status:'active'},received:{grams:0,packages:40,units:0},sold:{grams:0,packages:1,units:0},remaining:{grams:0,packages:39,units:0},liabilities:100,paid:100,outstanding:0,credit:0};createRoot(document.getElementById('root')).render(location.pathname==='/manager'?<main className="mx-auto max-w-[1180px] px-4 pt-8"><ManagerWelcomePanel greeting="Good afternoon," managerName="Test Manager" roleLabel="Store Manager" totalSalesToday={1250} loggedInToday={[]}/></main>:<SupplierDashboard supplierId="supplier-1" supplyType="Consignment" initialOverview={overview} options={{categories:['Flower'],packaging:[5]}} initialTab={{rows:[],total:0}}/>);` },
  bundle: true, platform: "browser", jsx: "automatic", outfile: `${out}/browser.js`, alias: { "@": process.cwd() },
  plugins: [{ name: "read-only-boundaries", setup(builder) {
    builder.onResolve({ filter: /^next\/(dynamic|navigation|image|link)$/ }, args => ({ path: args.path, namespace: "fixture" }));
    builder.onResolve({ filter: /^@\/app\/dashboard\/manager\/suppliers\/(actions|management-actions)$/ }, args => ({ path: args.path, namespace: "fixture" }));
    builder.onResolve({ filter: /^@\/components\/manager\/(SupplierPaymentModal|SupplierPaymentDetailsModal|SupplierCustomerShareModal)$/ }, args => ({ path: args.path, namespace: "fixture" }));
    builder.onResolve({ filter: /^@\/components\/manager\/SupplierManagement$/ }, args => ({ path: args.path, namespace: "fixture" }));
    builder.onLoad({ filter: /.*/, namespace: "fixture" }, ({ path }) => ({ loader: "jsx", resolveDir: process.cwd(), contents:
      path === "next/dynamic" ? "export default function dynamic(){return function Empty(){return null}}" :
      path === "next/navigation" ? "export function useRouter(){return {refresh(){},push(){}}}" :
      path === "next/link" ? "import React from 'react';export default function Link(props){return <a {...props}/>}" :
      path === "next/image" ? "import React from 'react';export default function Image(props){return <img {...props}/>}" :
      path.endsWith("/actions") ? "export async function loadManagerSupplierProfile(){throw Error('Unexpected request')}" :
      path.endsWith("/management-actions") ? "export async function loadSupplierTabAction(){throw Error('Unexpected request')} export async function loadSupplierOutstandingSalesAction(){throw Error('Unexpected request')} export async function loadSupplierSalePaymentsAction(){throw Error('Unexpected request')}" :
      path.includes("SupplierPaymentDetailsModal") ? "export function SupplierPaymentDetailsModal(){return null}" :
      path.includes("SupplierCustomerShareModal") ? "export function SupplierCustomerShareModal(){return null}" :
      path.includes("SupplierManagement") ? "export function SupplierEditor(){return null}" :
      "export function SupplierPaymentModal(){return null}"
    }));
  } }]
});
const server = createServer((request, response) => {
  if (["/style.css", "/browser.js", "/browser.css"].includes(request.url)) {
    response.setHeader("Content-Type", request.url.endsWith(".js") ? "text/javascript" : "text/css");
    response.end(readFileSync(`${out}${request.url}`)); return;
  }
  response.setHeader("Content-Type", "text/html");
  response.end('<html><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/style.css"><link rel="stylesheet" href="/browser.css"></head><body style="margin:0;background:#061713;color:white"><div id="root"></div><script src="/browser.js"></script></body></html>');
});
await new Promise(resolve => server.listen(3046, "127.0.0.1", resolve));
const browser = await chromium.launch({ headless: true });
try {
  for (const width of [768, 820, 1024, 1180, 1440]) {
    for (const route of ["supplier", "manager"]) {
      const page = await browser.newPage({ viewport: { width, height: 1000 } });
      const errors = []; page.on("pageerror", error => errors.push(error.message));
      await page.goto(`http://127.0.0.1:3046/${route}`);
      const cards = route === "supplier" ? page.locator('[aria-label="Supplier KPIs"] > article')
        : page.locator('[aria-labelledby="manager-welcome-heading"] > div.relative.grid > div:last-child > *');
      await cards.first().waitFor();
      assert.equal(await cards.count(), route === "supplier" ? 5 : 2);
      const boxes = await Promise.all((await cards.all()).map(card => card.boundingBox()));
      if (width < 1200) {
        assert.ok(boxes.every(box => Math.abs(box.y - boxes[0].y) < 2), `${route} KPI cards wrapped at ${width}px`);
        assert.ok(boxes.every(box => Math.abs(box.width - boxes[0].width) < 2), `${route} KPI cards unequal at ${width}px`);
      }
      const container = route === "supplier" ? page.locator('[aria-label="Supplier KPIs"]') : page.locator('[aria-labelledby="manager-welcome-heading"]');
      assert.ok(await container.evaluate(node => node.scrollWidth <= node.clientWidth), `${route} KPI overflow at ${width}px`);
      assert.deepEqual(errors, []);
      await page.screenshot({ path: `${out}/${route}-${width}.png`, fullPage: route === "manager" });
      await page.close();
      console.log(`PASS ${route} ${width}px: aligned KPI cards without overflow`);
    }
  }
} finally { await browser.close(); await new Promise(resolve => server.close(resolve)); }

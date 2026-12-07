import { build } from 'esbuild';
import { execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdirSync, readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { chromium } from '@playwright/test';
import assert from 'node:assert/strict';

const refundFixture = process.env.GREENCHOICE_REFUND_BROWSER_FIXTURE === 'true';
const tabletLayoutOnly = process.env.GREENCHOICE_TABLET_LAYOUT_ONLY === 'true';
const annualRevenueLabel = refundFixture ? '800,00' : '900,00';
const out = refundFixture ? 'tmp/manager-refund-badges' : 'tmp/manager-sales-year'; mkdirSync(out, { recursive: true });
execFileSync(process.execPath, ['node_modules/tailwindcss/lib/cli.js', '-i', 'app/globals.css', '-o', `${out}/style.css`], { stdio: 'pipe' });
const source = {
  sales: [
    { id: 'sale-a', checkout_id: 'RCPT-100', customer_id: 'customer-a', staff_user_id: 'staff-a', payment_method: 'card', total: 125, refunded_amount: refundFixture ? 125 : 25, created_at: '2026-10-01T08:00:00Z' },
    { id: 'sale-b', checkout_id: 'RCPT-101', customer_id: 'customer-a', staff_user_id: 'staff-a', payment_method: 'cash', total: 50, refunded_amount: 0, created_at: '2026-10-02T08:00:00Z' }
  ],
  items: [
    { sale_id: 'sale-a', product_name_snapshot: 'Blue Dream', category_snapshot: 'Flower', subcategory_snapshot: 'Hybrid', cultivation_snapshot: 'Indoor', unit_price: 125, quantity: 1, line_total: 125 },
    { sale_id: 'sale-b', product_name_snapshot: 'Gummies', category_snapshot: 'Edibles', subcategory_snapshot: 'Gummies', cultivation_snapshot: 'Outdoor', unit_price: 50, quantity: 1, line_total: 50 }
  ],
  customers: [{ id: 'customer-a', full_name: 'Synthetic Customer', phone_display: '082 000 0000' }],
  staff: [{ auth_user_id: 'staff-a', full_name: 'Synthetic Staff' }]
};
const calendar = { weekSales: source.sales.slice(0, 1), monthSales: source.sales, yearSales: [...source.sales, { id: 'year-only', total: 1000, refunded_amount: 250, created_at: '2026-01-01T08:00:00Z' }], currentWeekLabel: 'Current calendar week', currentMonthLabel: 'October 2026', currentYearLabel: '2026' };
const fixture = `import {buildManagerSalesReport,parseSalesReportFilters} from '@/lib/manager/sales-overview';const source=${JSON.stringify(source)},calendar=${JSON.stringify(calendar)};export function makeReport(input={month:'2026-10'}){const filters=parseSalesReportFilters(input);return buildManagerSalesReport({...source,sales:source.sales.filter(sale=>sale.created_at.startsWith(filters.month))},filters,true,calendar)}`;
function plugin() { return { name: 'isolated-manager-test', setup(b) {
  b.onResolve({ filter: /^(server-only|test-fixture|next\/(link|image)|@\/lib\/(supabase\/server|logger)|@\/app\/dashboard\/manager\/sales\/actions|@\/components\/(DashboardBackdrop|receptionist\/pos\/TransactionWorkspace))$/ }, args => ({ path: args.path, namespace: 'test' }));
  b.onLoad({ filter: /.*/, namespace: 'test' }, ({ path }) => ({ resolveDir: process.cwd(), loader: 'jsx', contents:
    path === 'test-fixture' ? fixture :
    path === 'next/link' ? `import React from 'react';export default function Link({children,...props}){return <a {...props}>{children}</a>}` :
    path === 'next/image' ? `import React from 'react';export default function Image(props){return <img {...props}/>} ` :
    path.includes('/sales/actions') ? `import {makeReport} from 'test-fixture';export async function refreshManagerSalesReport(filters){return {ok:true,report:makeReport(filters)}}export async function refreshManagerCustomerPurchaseOverview(){return {ok:true,overview:{customers:[]}}}` :
    path.includes('DashboardBackdrop') ? 'export function DashboardBackdrop(){return null}' :
    path.includes('TransactionWorkspace') ? `import React from 'react';export function TransactionDetailsButton({saleId,variant}){return <button data-sale-id={saleId} data-variant={variant}>View payment, refunds and audit history</button>}` :
    path.includes('supabase/server') ? 'export async function createSupabaseServerClient(){throw Error("Unexpected database access in browser fixture")}' :
    path.includes('logger') ? 'export async function logServerEvent(){}' : ''
  }));
} }; }
await build({ stdin: { contents: `export {makeReport} from 'test-fixture';export {buildManagerSalesReportPdf} from '@/lib/manager/sales-report-pdf';`, resolveDir: process.cwd(), loader: 'ts' }, bundle: true, platform: 'node', format: 'esm', outfile: `${out}/model.mjs`, plugins: [plugin()] });
const model = await import(pathToFileURL(resolve(`${out}/model.mjs`)).href);
await build({ stdin: { contents: `import React from 'react';import {createRoot} from 'react-dom/client';import {ManagerSalesOverviewUI} from '@/components/manager/ManagerSalesOverviewUI';import {makeReport} from 'test-fixture';createRoot(document.getElementById('root')).render(<ManagerSalesOverviewUI initialReport={makeReport()} storeName="Synthetic Store" managerName="Test Manager"/>);`, resolveDir: process.cwd(), loader: 'tsx' }, bundle: true, jsx: 'automatic', outfile: `${out}/browser.js`, plugins: [plugin()] });
let exportFilters;
const server = createServer(async (req, res) => {
  if (req.url === '/browser.js' || req.url === '/style.css') { res.setHeader('Content-Type', req.url.endsWith('.js') ? 'text/javascript' : 'text/css'); res.end(readFileSync(`${out}${req.url}`)); return; }
  if (req.url === '/images/manager/sales-overview-heading.png') { res.setHeader('Content-Type', 'image/png'); res.end(readFileSync('public/images/manager/sales-overview-heading.png')); return; }
  if (req.url === '/placeholder-images/Flower.png' || req.url === '/placeholder-images/gummies.png') { res.setHeader('Content-Type', 'image/png'); res.end(readFileSync(`public${req.url}`)); return; }
  if (req.url === '/images/flower-placeholders/indoor.png' || req.url === '/images/flower-placeholders/greenhouse.png' || req.url === '/images/flower-placeholders/outdoor.png') { res.setHeader('Content-Type', 'image/png'); res.end(readFileSync(`public${req.url}`)); return; }
  if (req.method === 'POST') {
    let raw = ''; for await (const chunk of req) raw += chunk;
    exportFilters = JSON.parse(raw);
    const pdf = await model.buildManagerSalesReportPdf({ report: model.makeReport(exportFilters), storeName: 'Synthetic Store', generatedAt: new Date() });
    res.setHeader('Content-Type', 'application/pdf'); res.end(pdf); return;
  }
  res.end('<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/style.css"></head><body><div id="root"></div><script src="/browser.js"></script></body></html>');
});
await new Promise(done => server.listen(3019, '127.0.0.1', done));
const browser = await chromium.launch();
try {
  for (const viewport of [{ width: 1440, height: 1000 }, { width: 1280, height: 800 }, { width: 1180, height: 820 }, { width: 1024, height: 768 }, { width: 820, height: 1180 }, { width: 768, height: 1024 }, { width: 390, height: 844 }]) {
    const page = await browser.newPage({ viewport }); const errors = []; page.on('pageerror', error => errors.push(error.message));
    await page.goto('http://127.0.0.1:3019');
    const kpis = page.getByRole('region', { name: 'Sales KPIs', exact: true });
    await kpis.waitFor();
    const cards = kpis.locator(':scope > section');
    assert.equal(await cards.count(), 5);
    assert.deepEqual(await cards.locator('div.font-extrabold').allTextContents(), ['Revenue This Week', 'Revenue This Month', 'Revenue This Year', 'Total Customers', 'Total Transactions']);
    assert.equal(await cards.locator('span.rounded-full').count(), 0);
    const heading = await page.getByRole('heading', { name: 'Sales Overview', exact: true }).boundingBox();
    assert.ok(heading);
    assert.equal(await page.getByText('Reporting', { exact: true }).count(), 0);
    const boxes = await Promise.all((await cards.all()).map(card => card.boundingBox()));
    assert.ok(boxes.every(box => Math.abs(box.height - boxes[0].height) < 2));
    if (viewport.width >= 768) {
      assert.ok(boxes.every(box => Math.abs(box.y - boxes[0].y) < 2), `Sales KPI cards wrapped at ${viewport.width}px`);
      assert.ok(boxes.every(box => Math.abs(box.width - boxes[0].width) < 2), `Sales KPI cards have unequal widths at ${viewport.width}px`);
    }
    const back = await page.getByRole('link', { name: 'Back to manager dashboard' }).boundingBox();
    const exportButton = await page.getByRole('button', { name: 'Export filtered PDF' }).boundingBox();
    assert.ok(boxes[0].y - Math.max(back.y + back.height, exportButton.y + exportButton.height, heading.y + heading.height) <= 24);
    if (viewport.width >= 1024) assert.ok(Math.abs(heading.y - back.y) < heading.height);
    assert.ok(await cards.nth(2).innerText().then(text => text.includes(annualRevenueLabel) && text.includes('2026')));
    const filters = page.getByRole('region', { name: 'Sales report controls' });
    assert.deepEqual(await filters.locator('label').evaluateAll(nodes => nodes.map(node => node.childNodes[0].textContent)), ['Month', 'Week', 'Receptionist', 'Category', 'Search']);
    assert.ok((await filters.boundingBox()).y >= Math.max(...boxes.map(box => box.y + box.height)));
    if (viewport.width >= 768 && viewport.width <= 1180) {
      const toolbar = await filters.boundingBox();
      const labels = await Promise.all((await filters.locator('label').all()).map(label => label.boundingBox()));
      const controls = await Promise.all((await filters.locator('input, select').all()).map(control => control.boundingBox()));
      assert.ok(toolbar.height < 110, `Filter toolbar is too tall at ${viewport.width}px: ${toolbar.height}px`);
      assert.ok(labels.every(label => Math.abs(label.y - labels[0].y) < 2), `Filters wrapped at ${viewport.width}px`);
      assert.ok(controls.every(control => Math.abs(control.y - controls[0].y) < 2 && Math.abs(control.height - controls[0].height) < 2), JSON.stringify(controls));
      assert.ok(controls.every((control, index) => control.x >= toolbar.x && control.x + control.width <= toolbar.x + toolbar.width && (index === 0 || control.x >= controls[index - 1].x + controls[index - 1].width)));
      const table = await page.locator('section[aria-busy]').boundingBox();
      assert.ok(table.y - (toolbar.y + toolbar.height) < 20);
    }
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    if (viewport.width === 768 && !tabletLayoutOnly) {
      await page.getByLabel('Report month').fill('2026-09');
      await page.getByRole('heading', { name: 'Nothing to show' }).waitFor();
      await page.getByLabel('Report month').fill('2026-10');
      await page.locator('article button[aria-expanded]').first().waitFor();
    }
    if (tabletLayoutOnly) {
      assert.deepEqual(errors, []);
      await page.screenshot({ path: `${out}/kpis-${viewport.width}.png`, fullPage: true });
      await page.close();
      console.log(`PASS ${viewport.width}px: Sales KPI layout has equal widths and no page overflow${viewport.width >= 768 ? ", with five cards on one row" : ""}`);
      continue;
    }
    const firstSale = page.locator('article button[aria-expanded]').first();
    const historyButton = page.getByRole('button', { name: 'View payment, refunds and audit history' });
    assert.equal(await historyButton.count(), 0);
    await firstSale.click();
    assert.equal(await historyButton.count(), 1);
    assert.equal(await historyButton.getAttribute('data-sale-id'), 'sale-a');
    assert.equal(await historyButton.getAttribute('data-variant'), 'danger');
    const thumbnail = page.locator('table img').first();
    assert.ok((await thumbnail.getAttribute('src')).endsWith('/images/flower-placeholders/indoor.png'));
    assert.ok(await thumbnail.evaluate(image => image.complete && image.naturalWidth > 0));
    const itemTable = page.locator('table').first();
    assert.equal(await itemTable.locator('thead th').count(), 6);
    assert.equal(await itemTable.locator('tbody td').count(), 6);
    assert.equal(await itemTable.locator('tbody td').nth(2).innerText().then(text => text.includes('Indoor')), true);
    if (viewport.width === 1440) await page.screenshot({ path: `${out}/items-with-placeholders.png`, fullPage: true });
    await firstSale.click();
    const secondSale = page.locator('article button[aria-expanded]').nth(1);
    await secondSale.click();
    assert.equal(await historyButton.count(), 0);
    assert.equal(await page.locator('table').first().getByText('Outdoor', { exact: true }).count(), 0);
    await secondSale.click();
    if (refundFixture) {
      const refunded = page.locator('article button[aria-expanded]').first();
      assert.equal(await refunded.getByText('Refunded', { exact: true }).isVisible(), true);
      assert.ok((await refunded.innerText()).includes('125,00'));
      assert.equal(await page.locator('article button[aria-expanded]').nth(1).getByText('Refunded', { exact: true }).count(), 0);
      await refunded.click();
      assert.equal(await refunded.getAttribute('aria-expanded'), 'true');
      await refunded.click();
      assert.equal(await refunded.getAttribute('aria-expanded'), 'false');
      assert.equal(await refunded.getByText('Refunded', { exact: true }).isVisible(), true);
    }
    await page.screenshot({ path: `${out}/kpis-${viewport.width}.png`, fullPage: true });
    await page.getByLabel('Category filter').selectOption('Flower');
    await page.locator('article button[aria-expanded]').nth(1).waitFor({ state: 'detached' });
    assert.equal(await cards.nth(2).innerText().then(text => text.includes(annualRevenueLabel)), true);
    await page.getByLabel('Search transactions').fill('no matching transaction');
    await page.getByRole('heading', { name: 'Nothing to show' }).waitFor();
    assert.equal(await cards.nth(2).innerText().then(text => text.includes(annualRevenueLabel)), true);
    await page.getByLabel('Search transactions').fill('Blue Dream');
    await page.locator('article button[aria-expanded]').first().waitFor();
    await page.getByLabel('Report week').selectOption('2026-10-01');
    await page.getByLabel('Receptionist filter').selectOption('Synthetic Staff');
    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Export filtered PDF' }).click();
    const download = await downloadPromise;
    assert.equal(download.suggestedFilename(), 'greenchoice-sales-2026-10.pdf');
    assert.equal(exportFilters.category, 'Flower'); assert.equal(exportFilters.search, 'Blue Dream'); assert.equal(exportFilters.receptionist, 'Synthetic Staff');
    assert.deepEqual(errors, []); await page.close();
    console.log(`PASS ${viewport.width}x${viewport.height}: five KPIs in order, equal heights, compact placement, responsive layout, filtering preserves annual KPI, PDF export, no overflow/JS errors`);
  }
} finally { await browser.close(); await new Promise(done => server.close(done)); }

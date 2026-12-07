import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdirSync, readFileSync } from 'node:fs';
import { build } from 'esbuild';
import { chromium } from '@playwright/test';

const out = 'tmp/manager-inventory-layout';
mkdirSync(out, { recursive: true });
execFileSync(process.execPath, ['node_modules/tailwindcss/lib/cli.js', '-i', 'app/globals.css', '-o', `${out}/style.css`]);

const stubs = {
  'server-only': '',
  'next/navigation': 'export const useRouter = () => ({ refresh() {} });',
  '@/app/dashboard/manager/actions': 'export const archiveProductAction = async () => ({}); export const updateProductCardAction = async () => ({}); export const updateProductPosVisibilityAction = async () => ({});',
  '@/components/GreenChoiceDashboard': 'export const Money = ({value}) => String(value);',
  '@/components/PackagingSticker': 'export const PackagingSticker = () => null;',
  '@/components/manager/forms/shared': 'export const Field = ({children}) => children; export const formatStockQuantity = String; export const initialState = {}; export const ManualNumberInput = () => null; export const Message = () => null; export const PendingNotice = () => null; export const PendingSpinner = () => null;',
  '@/components/receptionist/pos/FilterPanel': 'export const FilterPanel = () => null;',
  '@/components/receptionist/pos/ProductBadges': 'export const ProductBadges = () => null;',
  '@/components/manager/StockCountReviewDialog': 'export const StockCountReviewDialog = () => null;',
  '@/components/manager/StockTransferDialog': 'export const StockTransferDialog = () => null;',
  '@/components/manager/StockMovementHistoryDialog': 'export const StockMovementHistoryDialog = () => null;',
  '@/components/manager/InventoryProductActions': 'export const InventoryProductActions = () => null;',
  '@/components/manager/PackageProductDialog': 'export const PackageProductDialog = () => null;',
  '@/components/BarcodeScanInput': 'export const BarcodeScanInput = () => null;',
  '@/components/manager/BarcodeManagement': 'export const BarcodeManagement = () => null;'
};
const plugin = { name: 'inventory-layout-fixture', setup(b) {
  b.onResolve({ filter: /.*/ }, args => args.path in stubs ? { path: args.path, namespace: 'stub' } : undefined);
  b.onLoad({ filter: /.*/, namespace: 'stub' }, args => ({ contents: stubs[args.path], loader: 'jsx' }));
} };
const fixture = `
  import React from 'react';
  import { createRoot } from 'react-dom/client';
  import { ManagerInventoryBrowser } from '@/components/manager/ManagerInventoryBrowser';
  const product = { id:'layout-product', product_name:'Golden Flower', category:'Flower', subcategory:'Sativa', cultivation_type:'Indoor', product_status:'active', price:140, inventory_stock:{current_quantity:37,low_stock_threshold:8} };
  createRoot(document.getElementById('root')).render(<ManagerInventoryBrowser products={[product]} locations={{'layout-product':{bank:30,floor:5,reserved:2,total:37}}} stockFeaturesEnabled backHref='/dashboard/manager' storeName='Test' updateAction={async()=>({ok:true})} visibilityAction={async()=>({ok:true})} archiveAction={async()=>({ok:true})}/>);
`;
await build({ stdin: { contents: fixture, resolveDir: process.cwd(), loader: 'tsx' }, bundle: true, jsx: 'automatic', platform: 'browser', outfile: `${out}/browser.js`, plugins: [plugin] });

const server = createServer((req, res) => {
  if (req.url === '/browser.js' || req.url === '/style.css') {
    res.setHeader('Content-Type', req.url.endsWith('.js') ? 'text/javascript' : 'text/css');
    res.end(readFileSync(`${out}${req.url}`)); return;
  }
  res.end('<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/style.css"></head><body><div id="root"></div><script src="/browser.js"></script></body></html>');
});
await new Promise(done => server.listen(3021, '127.0.0.1', done));
const browser = await chromium.launch();
try {
  for (const width of [1440, 1024, 820, 768, 390]) {
    const page = await browser.newPage({ viewport: { width, height: 1000 } });
    const errors = []; page.on('pageerror', error => errors.push(error.message));
    await page.goto('http://127.0.0.1:3021');
    await page.getByRole('button', { name: 'Manage Inventory' }).waitFor();
    assert.equal(await page.getByRole('article').getByText(/reserved/i).count(), 0);
    await page.getByRole('button', { name: 'List View' }).click();
    const list = page.getByRole('table', { name: 'Manage inventory list' });
    await list.waitFor();
    assert.equal(await list.getByText(/reserved/i).count(), 0);
    assert.equal(await list.getByRole('row').nth(1).locator('td').nth(4).innerText(), '5');
    const bankBadge = list.getByRole('row').nth(1).locator('td').nth(3).locator('span');
    const floorBadge = list.getByRole('row').nth(1).locator('td').nth(4).locator('span');
    assert.ok((await bankBadge.getAttribute('class')).includes('bg-red-600'));
    assert.ok((await floorBadge.getAttribute('class')).includes('bg-emerald-600'));
    assert.equal(await bankBadge.evaluate(node => getComputedStyle(node).width), await floorBadge.evaluate(node => getComputedStyle(node).width));
    await list.getByRole('button', { name: 'Manage Product' }).click();
    const popup = page.getByRole('dialog', { name: /Manage Product:/ });
    assert.equal(await popup.getByText(/reserved/i).count(), 0);
    await page.getByRole('button', { name: 'Close Manage Product' }).click();
    await page.getByRole('button', { name: 'Stock Taking' }).click();
    const table = page.getByRole('table', { name: 'Stock taking inventory' });
    await table.waitFor();
    await page.getByRole('button', { name: 'Count Bank' }).click();
    const minus = page.getByRole('button', { name: 'Decrease bank count for Golden Flower' });
    assert.ok((await minus.getAttribute('class')).includes('bg-red-600'));
    const plus = page.getByRole('button', { name: 'Increase bank count for Golden Flower' });
    await plus.click();
    const controls = plus.locator('xpath=ancestor::td');
    const difference = table.getByRole('cell', { name: 'Difference for Golden Flower' });
    assert.equal((await difference.innerText()).trim().split('\n').at(-1), '-29');
    const controlBox = await controls.boundingBox(), differenceBox = await difference.boundingBox();
    assert.ok(controlBox && differenceBox && Math.abs(controlBox.y - differenceBox.y) < 8 && differenceBox.x >= controlBox.x + controlBox.width - 8);
    const tallyBox = await page.getByLabel('Bank tally for Golden Flower').boundingBox();
    assert.ok(tallyBox && differenceBox.x - (tallyBox.x + tallyBox.width) < 28);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    assert.deepEqual(errors, []);
    await page.screenshot({ path: `${out}/stock-taking-${width}.png`, fullPage: true });
    console.log(`PASS ${width}px: no reserved Manage Inventory UI; count and live difference adjacent; no page overflow`);
    await page.close();
  }
} finally { await browser.close(); await new Promise(done => server.close(done)); }

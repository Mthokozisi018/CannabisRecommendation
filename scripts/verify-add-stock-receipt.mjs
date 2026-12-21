import { chromium } from '@playwright/test';
const origin = process.env.DEMO_URL || 'http://127.0.0.1:3002';
const browser = await chromium.launch(); const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const requests = []; const errors = [];
page.on('request', request => { if (/\/api\/|supabase|paystack|\/dashboard\//i.test(request.url())) requests.push(request.url()); });
page.on('pageerror', error => errors.push(error.message));
try {
  await page.goto(`${origin}/demo`, { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.getByRole('navigation', { name: 'Manager dashboard actions' }).getByRole('link', { name: 'Add Stock' }).click();
  await page.getByRole('combobox', { name: 'Supplier', exact: true }).selectOption({ label: 'Botanical Brothers' });
  await page.getByRole('button', { name: 'Flower', exact: true }).click();
  await page.getByRole('combobox', { name: /Cultivation Type/ }).selectOption('Indoor');
  await page.getByRole('combobox', { name: /Strain Type/ }).selectOption('Sativa');
  await page.getByRole('combobox', { name: 'Product', exact: true }).selectOption({ label: 'Golden Flower' });
  await page.getByRole('textbox', { name: /Supplier Unit Cost/ }).fill('60');
  await page.getByRole('textbox', { name: /Quantity to Add/ }).fill('30');
  await page.getByRole('heading', { name: 'Product Preview' }).waitFor();
  if (!(await page.getByText('115g').count())) throw Error('85 + 30 preview missing');
  await page.locator('#manager-add-stock').getByRole('button', { name: 'Add Stock' }).click();
  await page.getByText('Stock Updated Successfully').waitFor();
  await page.getByRole('link', { name: 'Back to dashboard' }).click();
  await page.getByRole('navigation', { name: 'Manager dashboard actions' }).getByRole('link', { name: 'Manage Inventory' }).click();
  await page.getByRole('button', { name: 'Flower', exact: true }).click();
  await page.getByRole('button', { name: /Sativa/ }).first().click();
  await page.getByRole('button', { name: /Indoor/ }).first().click();
  await page.getByRole('button', { name: 'List View' }).click();
  const row = page.getByRole('table', { name: 'Manage inventory list' }).getByRole('row').filter({ hasText: 'Golden Flower' }).first();
  if (!(await row.getByText('115', { exact: true }).count())) throw Error('inventory total not updated');
  await page.getByRole('link', { name: 'Back to Dashboard' }).click();
  await page.getByRole('navigation', { name: 'Manager dashboard actions' }).getByRole('link', { name: 'Supplier Management' }).click();
  if (!(await page.getByText('21 transactions', { exact: false }).count())) { console.log((await page.locator('body').innerText()).slice(-2500)); throw Error('supplier receipt missing'); }
  if (requests.length || errors.length) throw Error(JSON.stringify({ requests, errors }));
  console.log('stock receipt, inventory and supplier sync passed');
} finally { await browser.close(); }

import { chromium } from '@playwright/test';
const origin = process.env.DEMO_URL || 'http://127.0.0.1:3002';
const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const requests = []; page.on('request', r => { if (/\/api\/|supabase|paystack|\/dashboard\//i.test(r.url())) requests.push(r.url()); });
  await page.goto(`${origin}/demo`, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.getByRole('navigation', { name: 'Manager dashboard actions' }).getByRole('link', { name: 'Sales Overview' }).click();
  const before = Number((await page.locator('[aria-label="Sales KPIs"] section').last().locator('p').first().innerText()).replace(/\D/g, ''));
  await page.getByRole('button', { name: 'Back to manager dashboard' }).click();
  await page.getByRole('navigation', { name: 'Manager dashboard actions' }).getByRole('link', { name: 'Serve Customers' }).click();
  await page.getByRole('button', { name: 'Add to cart', exact: true }).first().click();
  await page.getByRole('button', { name: /Checkout/ }).last().click();
  await page.getByRole('textbox', { name: 'Customer search' }).fill('Demo');
  await page.waitForTimeout(450);
  await page.getByRole('button', { name: 'Select Demo Customer' }).click();
  await page.getByText('Cash', { exact: true }).last().click();
  await page.getByRole('button', { name: 'Complete Sale' }).click();
  await page.getByRole('dialog').getByText('Sale Completed Successfully').waitFor();
  await page.getByRole('dialog').getByRole('button', { name: 'Close transaction details' }).click();
  await page.getByRole('button', { name: 'Back to Dashboard' }).click();
  await page.getByRole('navigation', { name: 'Manager dashboard actions' }).getByRole('link', { name: 'Sales Overview' }).click();
  const after = Number((await page.locator('[aria-label="Sales KPIs"] section').last().locator('p').first().innerText()).replace(/\D/g, ''));
  if (after !== before + 1) throw new Error(`Transaction count did not update: ${before} -> ${after}`);
  if (!(await page.getByText('Demo Customer').first().isVisible())) throw new Error('New POS transaction missing');
  if (requests.length) throw new Error(`Backend requests: ${requests.join(', ')}`);
  console.log('POS sale updated Sales Overview', before, after);
} finally { await browser.close(); }

import { chromium } from '@playwright/test';

const origin = process.env.DEMO_URL;
if (!origin) throw new Error('Set DEMO_URL to the isolated preview origin.');
const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const requests = [];
  const errors = [];
  page.on('request', request => { if (/\/api\/|supabase|paystack|\/dashboard\//i.test(request.url())) requests.push(request.url()); });
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(`${origin.replace(/\/$/, '')}/demo`, { waitUntil: 'networkidle' });
  await page.getByRole('navigation', { name: 'Manager dashboard actions' }).getByRole('link', { name: 'Serve Customers' }).click();
  await page.waitForTimeout(500);
  if (!(await page.getByRole('button', { name: 'Previous Transactions' }).isVisible())) throw new Error('Production transaction control missing');
  if (!(await page.getByRole('button', { name: 'Register Customer' }).first().isVisible())) throw new Error('Production customer registration control missing');
  await page.getByRole('button', { name: 'View Durban Poison information' }).last().click();
  const description = page.getByRole('dialog');
  await description.waitFor();
  if (await description.getByText('Selling price (R)').count()) throw new Error('POS More Info opened the inventory price editor');
  if (!(await description.getByText('Durban Poison').first().isVisible())) throw new Error('Production product description modal did not open');
  await description.locator('img').first().evaluate(image => image.complete ? Promise.resolve() : new Promise(resolve => { image.addEventListener('load', resolve, { once: true }); image.addEventListener('error', resolve, { once: true }); }));
  await description.screenshot({ path: 'artifacts/demo-production-product-description.png' });
  await description.getByRole('button', { name: /Close product information/ }).click();
  await page.screenshot({ path: 'artifacts/demo-production-pos-preview.png', fullPage: true });
  if (!(await page.getByRole('button', { name: 'Add to cart', exact: true }).count())) {
    await page.getByRole('button', { name: 'Flower', exact: true }).first().click();
    await page.getByRole('button', { name: /Sativa/ }).first().click();
    await page.getByRole('button', { name: /Indoor/ }).first().click();
  }
  await page.getByRole('button', { name: 'Add to cart', exact: true }).first().click();
  await page.getByRole('button', { name: /Checkout/ }).last().click();
  await page.getByRole('textbox', { name: 'Customer search' }).fill('Demo');
  await page.waitForTimeout(450);
  await page.getByRole('button', { name: 'Select Demo Customer' }).click();
  await page.getByText('Cash', { exact: true }).last().click();
  await page.getByRole('button', { name: 'Complete Sale' }).click();
  await page.getByRole('dialog').getByText('Sale Completed Successfully').waitFor();
  const receipt = (await page.getByRole('dialog').allTextContents()).join(' ');
  if (!receipt.includes('Demo Customer') || !receipt.includes('Durban Poison')) throw new Error('Simulated receipt lacks sale details');
  if (requests.length || errors.length) throw new Error(`Runtime requests or errors: ${JSON.stringify({ requests, errors })}`);
  await page.getByRole('dialog').getByRole('button', { name: 'Close transaction details' }).click();
  await page.getByRole('button', { name: 'Back to Dashboard' }).click();
  await page.getByRole('navigation', { name: 'Manager dashboard actions' }).getByRole('link', { name: 'Manage Inventory' }).click();
  await page.getByRole('textbox', { name: 'Search inventory' }).fill('Durban Poison');
  if (!(await page.getByRole('row', { name: /Durban Poison/ }).innerText()).includes('39 units')) throw new Error('Sale did not reduce shared demo inventory');
  await page.getByRole('button', { name: 'Reset Demo' }).click();
  await page.getByRole('navigation', { name: 'Manager dashboard actions' }).getByRole('link', { name: 'Manage Inventory' }).click();
  await page.getByRole('textbox', { name: 'Search inventory' }).fill('Durban Poison');
  if (!(await page.getByRole('row', { name: /Durban Poison/ }).innerText()).includes('40 units')) throw new Error('Reset did not restore inventory');
  for (const [name, width, height] of [['ipad', 820, 1180], ['mobile', 390, 844]]) {
    const responsive = await browser.newPage({ viewport: { width, height } });
    await responsive.goto(`${origin.replace(/\/$/, '')}/demo`, { waitUntil: 'networkidle' });
    await responsive.waitForTimeout(500);
    await responsive.getByRole('navigation', { name: 'Manager dashboard actions' }).getByRole('link', { name: 'Serve Customers' }).click();
    if (!(await responsive.locator('.gc-pos-logo').count())) {
      await responsive.waitForTimeout(300);
      await responsive.getByRole('navigation', { name: 'Manager dashboard actions' }).getByRole('link', { name: 'Serve Customers' }).click();
    }
    await responsive.locator('.gc-pos-logo').evaluate(image => image.complete ? Promise.resolve() : new Promise(resolve => image.addEventListener('load', resolve, { once: true })));
    if (await responsive.locator('.gc-pos-product-image img').count()) await responsive.locator('.gc-pos-product-image img').first().evaluate(image => image.complete ? Promise.resolve() : new Promise(resolve => image.addEventListener('load', resolve, { once: true })));
    await responsive.screenshot({ path: `artifacts/demo-production-pos-${name}.png`, fullPage: true });
    const overflow = await responsive.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    if (overflow > 1) throw new Error(`${name} layout overflows by ${overflow}px`);
    await responsive.close();
  }
  console.log('PASS: production More Info modal, POS controls, customer selection, cash checkout, receipt, no backend requests');
} finally { await browser.close(); }

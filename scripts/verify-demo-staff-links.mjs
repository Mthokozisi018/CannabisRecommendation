import { chromium } from '@playwright/test';
const origin = process.env.DEMO_URL || 'http://127.0.0.1:3002';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const requests = []; const errors = [];
page.on('request', request => { if (/\/api\/|supabase|paystack|\/dashboard\//i.test(request.url())) requests.push(request.url()); });
page.on('pageerror', error => errors.push(error.message));
try {
  await page.goto(`${origin}/demo`, { waitUntil: 'domcontentloaded', timeout: 90000 });
  for (const name of ['Thando Nkosi', 'Lerato Mokoena', 'Sipho Dlamini']) await page.getByText(name, { exact: true }).first().waitFor();
  await page.getByRole('navigation', { name: 'Manager dashboard actions' }).getByRole('link', { name: 'Sales Overview' }).click();
  const names = await page.getByRole('combobox', { name: 'Receptionist filter' }).locator('option').allTextContents();
  for (const name of ['Thando Nkosi', 'Lerato Mokoena', 'Sipho Dlamini']) if (!names.includes(name)) throw Error(`missing sales filter: ${name}`);
  await page.getByRole('button', { name: 'Back to manager dashboard' }).click();
  await page.getByRole('navigation', { name: 'Manager dashboard actions' }).getByRole('link', { name: 'Serve Customers' }).click();
  await page.getByText('Switch Role').first().click();
  await page.getByRole('combobox', { name: 'Demo Receptionist' }).selectOption('demo-staff-sipho');
  if (await page.getByRole('combobox', { name: 'Demo Receptionist' }).inputValue() !== 'demo-staff-sipho') throw Error('POS receptionist selection did not update');
  if (requests.length || errors.length) throw Error(JSON.stringify({ requests, errors }));
  console.log('dashboard, sales and POS staff links passed');
} finally { await browser.close(); }

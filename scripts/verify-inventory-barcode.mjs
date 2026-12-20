import { chromium } from '@playwright/test';
const origin = process.env.DEMO_URL || 'http://127.0.0.1:3002';
const browser = await chromium.launch(); const page = await browser.newPage(); const requests = []; const errors = [];
page.on('request', request => { if (/\/api\/|supabase|paystack|\/dashboard\//i.test(request.url())) requests.push(request.url()); });
page.on('pageerror', error => errors.push(error.message));
try {
  await page.goto(`${origin}/demo`, { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.getByRole('navigation', { name: 'Manager dashboard actions' }).getByRole('link', { name: 'Manage Inventory' }).click();
  await page.getByRole('button', { name: 'Barcode Management' }).click();
  await page.getByRole('button', { name: 'Test Scanner' }).click();
  const scanner = page.getByRole('dialog', { name: 'Test Your Barcode Scanner' });
  await scanner.getByRole('textbox', { name: 'Scanner test field' }).fill('2600000000001');
  await scanner.getByRole('button', { name: 'Find' }).click();
  await scanner.getByText('Scanner Input Received').waitFor();
  await scanner.getByRole('button', { name: 'Close barcode dialog' }).click();
  await page.getByRole('button', { name: 'Generate Barcode' }).click();
  const generate = page.getByRole('dialog', { name: 'Generate Barcode' });
  await generate.getByRole('combobox', { name: 'Select Category' }).selectOption('Flower');
  await generate.getByRole('combobox', { name: 'Select Subcategory' }).selectOption('Sativa');
  await generate.getByRole('combobox', { name: 'Select Product' }).selectOption({ index: 1 });
  await generate.getByRole('combobox', { name: /Select Packaging/ }).selectOption({ index: 1 });
  await generate.getByRole('button', { name: 'Generate unique Code 128' }).click();
  await generate.getByRole('button', { name: 'Confirm Assignment' }).click();
  if (errors.length || requests.length) throw Error(JSON.stringify({ errors, requests }));
  console.log('barcode scanner and generation passed');
} finally { await browser.close(); }

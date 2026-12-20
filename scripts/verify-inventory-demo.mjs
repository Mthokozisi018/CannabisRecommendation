import { chromium } from '@playwright/test';

const origin = process.env.DEMO_URL || 'http://127.0.0.1:3002';
const browser = await chromium.launch();
try {
  for (const [size, width, height] of [['desktop', 1920, 1080], ['ipad', 820, 1180], ['mobile', 390, 844]]) {
    const page = await browser.newPage({ viewport: { width, height } });
    const requests = []; const errors = [];
    page.on('request', request => { if (/\/api\/|supabase|paystack|\/dashboard\//i.test(request.url())) requests.push(request.url()); });
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(`${origin}/demo`, { waitUntil: 'domcontentloaded', timeout: 90000 });
    await page.getByRole('navigation', { name: 'Manager dashboard actions' }).getByRole('link', { name: 'Manage Inventory' }).click();
    await page.getByRole('button', { name: 'Block View' }).waitFor();
    if (await page.getByRole('group', { name: 'Inventory sections' }).getByRole('button').count() !== 5) throw Error(`${size}: expected five tabs`);
    await page.getByRole('button', { name: 'Flower', exact: true }).click();
    await page.getByRole('button', { name: /Sativa/ }).first().click();
    await page.getByRole('button', { name: /Indoor/ }).first().click();
    await page.waitForFunction(() => { const image = document.querySelector('article img'); return image instanceof HTMLImageElement && image.complete && image.naturalWidth > 0; });
    await page.waitForTimeout(1200);
    await page.screenshot({ path: `artifacts/demo-inventory-${size}.png`, fullPage: true });
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    if (overflow > 2 || errors.length || requests.length) throw Error(`${size}: ${JSON.stringify({ overflow, errors, requests })}`);
    console.log(size, 'inventory passed');
    await page.close();
  }
} finally { await browser.close(); }

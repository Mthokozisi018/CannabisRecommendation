import { chromium } from '@playwright/test';

const origin = process.env.DEMO_URL || 'http://127.0.0.1:3002';
const browser = await chromium.launch();
try {
  for (const [name, width, height] of [['desktop', 1920, 1080], ['ipad', 820, 1180], ['mobile', 390, 844]]) {
    const page = await browser.newPage({ viewport: { width, height } });
    const requests = []; const errors = [];
    page.on('request', request => { if (/\/api\/|supabase|paystack|\/dashboard\//i.test(request.url())) requests.push(request.url()); });
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(`${origin}/demo`, { waitUntil: 'domcontentloaded', timeout: 90000 });
    await page.getByRole('navigation', { name: 'Manager dashboard actions' }).getByRole('link', { name: 'Add Stock' }).click();
    await page.getByRole('heading', { name: 'Add Stock', exact: true }).waitFor();
    if (await page.getByRole('button', { name: /^(Flower|Pre-Rolls|Edibles|Accessories|Vape Cartridges|Concentrates)$/ }).count() !== 6) throw Error(`${name}: category buttons`);
    await page.screenshot({ path: `artifacts/demo-add-stock-${name}.png`, fullPage: true });
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    if (overflow > 2 || errors.length || requests.length) throw Error(`${name}: ${JSON.stringify({ overflow, errors, requests })}`);
    console.log(name, 'Add Stock layout passed');
    await page.close();
  }
} finally { await browser.close(); }

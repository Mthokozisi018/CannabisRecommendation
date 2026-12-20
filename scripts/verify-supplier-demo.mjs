import { chromium } from '@playwright/test';
const origin = process.env.DEMO_URL || 'http://127.0.0.1:3002';
const browser = await chromium.launch({ headless: true });
try {
  for (const [name, width, height] of [['desktop', 1920, 1080], ['ipad', 820, 1180], ['mobile', 390, 844]]) {
    const page = await browser.newPage({ viewport: { width, height } });
    const requests = []; const errors = [];
    page.on('request', r => { if (/\/api\/|supabase|paystack|\/dashboard\//i.test(r.url())) requests.push(r.url()); });
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(`${origin}/demo`, { waitUntil: 'networkidle', timeout: 90000 });
    await page.getByRole('navigation', { name: 'Manager dashboard actions' }).getByRole('link', { name: 'Supplier Management' }).click();
    await page.getByRole('heading', { name: 'Supplier Management' }).waitFor();
    await page.waitForTimeout(1800);
    if (await page.getByRole('button', { name: 'View Supply Management' }).count() !== 5) throw new Error(`${name}: directory count`);
    if (!(await page.getByRole('heading', { name: 'Supply Management Overview' }).isVisible())) throw new Error(`${name}: overview missing`);
    await page.screenshot({ path: `artifacts/demo-supplier-directory-${name}.png`, fullPage: true });
    await page.getByRole('button', { name: 'View Supply Management' }).first().click();
    await page.locator('[aria-label="Supplier KPIs"]').waitFor();
    await page.waitForTimeout(800);
    if (await page.locator('[aria-label="Supplier KPIs"] article').count() !== 5) throw new Error(`${name}: KPI count`);
    await page.screenshot({ path: `artifacts/demo-supplier-dashboard-${name}.png`, fullPage: true });
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    if (overflow > 2 || requests.length || errors.length) throw new Error(`${name}: ${JSON.stringify({ overflow, requests, errors })}`);
    console.log(name, 'supplier screens passed', overflow);
    await page.close();
  }
} finally { await browser.close(); }

import { chromium } from '@playwright/test';
const origin = process.env.DEMO_URL || 'http://127.0.0.1:3002';
const browser = await chromium.launch({ headless: true });
try {
  for (const [label, width, height] of [['desktop', 1920, 1080], ['ipad', 820, 1180], ['mobile', 390, 844]]) {
    const page = await browser.newPage({ viewport: { width, height }, acceptDownloads: true });
    const requests = []; const errors = [];
    page.on('request', r => { if (/\/api\/|supabase|paystack|\/dashboard\//i.test(r.url())) requests.push(r.url()); });
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(`${origin}/demo`, { waitUntil: 'networkidle' });
    await page.getByRole('navigation', { name: 'Manager dashboard actions' }).getByRole('link', { name: 'Sales Overview' }).click();
    await page.getByRole('main', { name: 'Manager Sales Overview' }).waitFor();
    await page.getByRole('heading', { name: 'Sales Overview' }).waitFor();
    if (await page.locator('[aria-label="Sales KPIs"] section').count() !== 5) throw new Error(`${label}: KPI count`);
    if (!(await page.getByRole('heading', { name: 'Grouped transactions' }).isVisible())) throw new Error(`${label}: table missing`);
    const before = await page.getByText(/results?/).first().textContent();
    await page.waitForTimeout(1500);
    await page.screenshot({ path: `artifacts/demo-sales-${label}.png`, fullPage: true });
    if (label === 'desktop') {
      await page.getByRole('button', { name: 'View Customers' }).click();
      await page.getByRole('dialog', { name: 'Customer Purchase Overview' }).waitFor();
      if (!(await page.getByRole('row', { name: /Zanele|Sipho|Aisha|Thandi/ }).count())) throw new Error('Fictional customer rows missing');
      await page.getByRole('button', { name: 'Close customer purchase overview' }).click();
      await page.getByRole('button', { name: /Zanele|Sipho|Aisha|Thandi/ }).first().click().catch(async () => { await page.locator('article button[aria-expanded]').first().click(); });
      if (!(await page.getByText('Item subtotal').count())) throw new Error('Transaction expansion failed');
      await page.getByRole('combobox', { name: 'Category filter' }).selectOption({ label: 'Flower' });
      if (!(await page.getByText(/results?/).first().textContent())) throw new Error('Category filter failed');
      await page.getByRole('textbox', { name: 'Search transactions' }).fill('nonexistent-product-xyz');
      await page.waitForTimeout(600);
      if (!(await page.getByText('Nothing to show').isVisible())) throw new Error('Search filter failed');
      await page.getByRole('textbox', { name: 'Search transactions' }).fill('');
      await page.waitForTimeout(600);
      const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export filtered PDF' }).click()]);
      const path = await download.path();
      if (!path || !download.suggestedFilename().endsWith('.pdf')) throw new Error('PDF export failed');
      console.log('PDF', download.suggestedFilename(), path);
    }
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    if (overflow > 2) throw new Error(`${label}: overflow ${overflow}`);
    if (requests.length || errors.length) throw new Error(`${label}: requests/errors ${JSON.stringify({ requests, errors })}`);
    console.log(label, 'ok', before, 'overflow', overflow);
    await page.close();
  }
} finally { await browser.close(); }


import { chromium } from '@playwright/test';

const origin = process.env.DEMO_URL;
if (!origin) throw new Error('Set DEMO_URL to the preview origin.');
const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
  const requests = [];
  page.on('request', request => { if (/\/api\/|supabase|paystack|\/dashboard\//i.test(request.url())) requests.push(request.url()); });
  await page.goto(`${origin.replace(/\/$/, '')}/demo`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(500);
  await page.getByRole('navigation', { name: 'Manager dashboard actions' }).getByRole('link', { name: 'Serve Customers' }).click();
  if (!(await page.getByRole('button', { name: 'Back to Dashboard' }).count())) {
    await page.waitForTimeout(300);
    await page.getByRole('navigation', { name: 'Manager dashboard actions' }).getByRole('link', { name: 'Serve Customers' }).click();
  }
  await page.getByRole('button', { name: 'Back to Dashboard' }).waitFor();
  if (!(await page.getByRole('button', { name: 'QR Code', exact: true }).isVisible())) throw new Error('Production QR Code control missing');
  await page.getByRole('button', { name: 'QR Code', exact: true }).click();
  const qrDialog = page.getByRole('dialog', { name: 'GreenChoice Demo QR' });
  await qrDialog.getByRole('button', { name: 'Copy Demo Link' }).waitFor();
  if (!(await qrDialog.getByRole('button', { name: 'Download QR Code' }).isVisible()) || !(await qrDialog.getByRole('button', { name: 'Print QR Code' }).isVisible())) throw new Error('Production QR actions missing');
  await qrDialog.getByRole('button', { name: 'Close' }).click();
  if ((await page.getByRole('link', { name: 'Send Enquiry' }).getAttribute('href')) !== 'https://greenchoice-website.vercel.app/contact') throw new Error('Enquiry destination incorrect');
  if (!(await page.getByText('Search products across all categories').isVisible())) throw new Error('Production search header missing');
  for (const category of ['Flower', 'Pre-Rolls', 'Edibles', 'Accessories', 'Vape Cartridges']) {
    await page.getByRole('button', { name: category, exact: true }).first().click();
    if (category === 'Flower' || category === 'Pre-Rolls') {
      for (const strain of ['Sativa', 'Indica', 'Hybrid']) {
        await page.getByRole('button', { name: new RegExp(`^${strain}\\d+`) }).first().click();
        for (const cultivation of ['Indoor', 'Greenhouse', 'Outdoor']) {
          await page.getByRole('button', { name: new RegExp(`^${cultivation}\\d+`) }).first().click();
          if (!(await page.getByRole('button', { name: 'Add to cart', exact: true }).count())) throw new Error(`Empty ${category} ${strain} ${cultivation}`);
        }
      }
    } else if (category === 'Edibles') {
      for (const kind of ['Gummies', 'Chocolates', 'Cookies', 'Brownies', 'Drinks']) {
        await page.getByRole('button', { name: new RegExp(`^${kind}\\d+`) }).first().click();
        if (!(await page.getByRole('button', { name: 'Add to cart', exact: true }).count())) throw new Error(`Empty Edibles ${kind}`);
      }
    } else if (category === 'Accessories') {
      await page.getByRole('button', { name: /^Lighters\d+/ }).first().click();
      if (!(await page.getByRole('button', { name: 'Add to cart', exact: true }).count())) throw new Error('Empty Accessories');
    } else {
      for (const kind of ['Vape Cartridge', 'Disposable Vape']) {
        await page.getByRole('button', { name: new RegExp(`^${kind}\\d+`) }).first().click();
        for (const strain of ['Sativa', 'Indica', 'Hybrid']) {
          await page.getByRole('button', { name: new RegExp(`^${strain}\\d+`) }).first().click();
          if (!(await page.getByRole('button', { name: 'Add to cart', exact: true }).count())) throw new Error(`Empty Vape ${kind} ${strain}`);
        }
      }
    }
    await page.locator('.gc-pos-product-card').first().click();
    const modal = page.getByRole('dialog');
    await modal.waitFor();
    if (await modal.getByText('Selling price (R)').count()) throw new Error(`${category} More Info opened an editor`);
    await modal.getByRole('button', { name: 'Close product information' }).click();
  }
  await page.getByRole('button', { name: 'Flower', exact: true }).first().click();
  await page.getByRole('button', { name: /^Hybrid\d+/ }).first().click();
  await page.getByRole('button', { name: /^Indoor\d+/ }).first().click();
  await page.locator('.gc-pos-product-image img').first().evaluate(image => image.complete ? Promise.resolve() : new Promise(resolve => image.addEventListener('load', resolve, { once: true })));
  const imageUrl = await page.locator('.gc-pos-product-image img').first().getAttribute('src');
  if (!imageUrl?.includes('/images/flower-placeholders/indoor.png')) throw new Error(`Wrong production product artwork: ${imageUrl}`);
  await page.screenshot({ path: 'artifacts/demo-production-pos-1920.png', fullPage: true });
  const scaledContext = await browser.newContext({ viewport: { width: 1536, height: 864 }, deviceScaleFactor: 1.25 });
  const scaled = await scaledContext.newPage();
  await scaled.goto(`${origin.replace(/\/$/, '')}/demo`, { waitUntil: 'networkidle' });
  await scaled.getByRole('navigation', { name: 'Manager dashboard actions' }).getByRole('link', { name: 'Serve Customers' }).click();
  await scaled.getByRole('button', { name: 'Flower', exact: true }).first().click();
  await scaled.getByRole('button', { name: /^Hybrid\d+/ }).first().click();
  await scaled.getByRole('button', { name: /^Indoor\d+/ }).first().click();
  await scaled.locator('.gc-pos-product-image img').first().evaluate(image => image.complete ? Promise.resolve() : new Promise(resolve => image.addEventListener('load', resolve, { once: true })));
  await scaled.screenshot({ path: 'artifacts/demo-production-pos-1920-scaled.png' });
  await scaledContext.close();
  if (requests.length) throw new Error(`Backend requests: ${requests.join(', ')}`);
  console.log('PASS: all requested POS categories and filters, production cultivation artwork, original header, no backend requests');
} finally { await browser.close(); }

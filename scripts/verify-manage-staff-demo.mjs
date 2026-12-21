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
    await page.getByRole('navigation', { name: 'Manager dashboard actions' }).getByRole('link', { name: 'Manage Staff' }).click();
    await page.getByRole('heading', { name: 'Manage Staff Accounts' }).waitFor();
    for (const person of ['Thando Nkosi', 'Lerato Mokoena', 'Sipho Dlamini']) await page.getByRole('row').filter({ hasText: person }).waitFor();
    await page.getByRole('link', { name: 'Create Receptionist Account 3 / 5' }).waitFor();
    await page.screenshot({ path: `artifacts/demo-manage-staff-${name}.png`, fullPage: true });
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    if (overflow > 2 || requests.length || errors.length) throw Error(`${name}: ${JSON.stringify({ overflow, requests, errors })}`);
    if (name === 'desktop') {
      const row = page.getByRole('row').filter({ hasText: 'Thando Nkosi' });
      await row.getByRole('button', { name: 'Restricted' }).click();
      await page.getByText('Demo confirmation only. No password or real account is required.').waitFor();
      await page.getByRole('button', { name: 'Confirm', exact: true }).click();
      await row.getByText('Restricted', { exact: true }).first().waitFor();
      await page.getByRole('button', { name: 'Close confirmation' }).click();
      await page.getByRole('button', { name: 'View Info' }).first().click();
      await page.getByRole('dialog', { name: 'Receptionist account information' }).getByText('Thando Nkosi').waitFor();
      await page.getByRole('button', { name: 'Close account information' }).click();
      const sipho = page.getByRole('row').filter({ hasText: 'Sipho Dlamini' });
      await sipho.getByRole('button', { name: 'Deactivate' }).click();
      await page.getByRole('textbox', { name: 'Type DEACTIVATE to confirm' }).fill('DEACTIVATE');
      await page.getByRole('button', { name: 'Confirm', exact: true }).click();
      await page.getByRole('button', { name: 'Close confirmation' }).click();
      await sipho.getByText('Deactivated').waitFor();
      await sipho.getByRole('button', { name: 'Access Granted' }).click();
      await page.getByRole('button', { name: 'Confirm', exact: true }).click();
      await page.getByRole('button', { name: 'Close confirmation' }).click();
      await sipho.getByText('Active').waitFor();
      await page.getByRole('link', { name: 'Create Receptionist Account 3 / 5' }).click();
      await page.getByRole('textbox', { name: 'First Name' }).fill('Nandi');
      await page.getByRole('textbox', { name: 'Surname' }).fill('Maseko');
      await page.getByRole('button', { name: 'Create Demo Account' }).click();
      await page.getByText('Nandi Maseko was added').waitFor();
      await page.getByRole('link', { name: 'Back to Manage Staff' }).click();
      await page.getByRole('link', { name: 'Create Receptionist Account 4 / 5' }).waitFor();
      await page.getByText('Nandi Maseko').waitFor();
      await page.getByRole('link', { name: 'Create Receptionist Account 4 / 5' }).click();
      await page.getByRole('textbox', { name: 'First Name' }).fill('Zola');
      await page.getByRole('textbox', { name: 'Surname' }).fill('Cele');
      await page.getByRole('button', { name: 'Create Demo Account' }).click();
      await page.getByRole('button', { name: 'Receptionist Limit Reached' }).waitFor();
      await page.getByRole('link', { name: 'Back to Manage Staff' }).click();
      await page.getByRole('link', { name: 'Receptionist slots 5 / 5' }).waitFor();
      await page.getByText('Live Demo').click();
      await page.getByRole('button', { name: 'Reset Demo' }).click();
      await page.getByRole('navigation', { name: 'Manager dashboard actions' }).getByRole('link', { name: 'Manage Staff' }).click();
      await page.getByRole('link', { name: 'Create Receptionist Account 3 / 5' }).waitFor();
      if (await page.getByText('Nandi Maseko').count()) throw Error('reset did not restore three accounts');
    }
    console.log(name, 'Manage Staff passed');
    await page.close();
  }
} finally { await browser.close(); }

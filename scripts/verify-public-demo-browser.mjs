import { chromium } from '@playwright/test';

const demoUrl = (process.env.DEMO_URL || 'https://greenchoice-live-demo.vercel.app').replace(/\/$/, '') + '/demo';
const browser = await chromium.launch({ headless: true });
try {
  const first = await browser.newContext();
  const second = await browser.newContext();
  const a = await first.newPage();
  const b = await second.newPage();
  a.on('console', (message) => { if (message.type() === 'error') throw new Error(`Browser console: ${message.text()}`); });
  a.on('pageerror', (error) => { throw error; });
  await Promise.all([a.goto(demoUrl), b.goto(demoUrl)]);
  await a.waitForTimeout(4000);
  const managerLinks = a.getByRole('navigation', { name: 'Manager dashboard actions' });
  if (await a.getByRole('navigation', { name: 'Demo pages' }).count()) throw new Error('Custom demo navigation is still on the Manager dashboard');
  if (await a.getByText('Units in stock', { exact: true }).count()) throw new Error('Custom KPI cards are still on the Manager dashboard');
  for (const label of ['Pending Orders', 'Add Stock', 'Manage Inventory', 'Supplier Management', 'Manage Staff', 'Sales Overview', 'Serve Customers']) {
    if (!(await managerLinks.getByRole('link', { name: label }).isVisible())) throw new Error(`Missing Manager card: ${label}`);
  }
  for (const label of ['Pending Orders', 'Add Stock', 'Supplier Management', 'Manage Staff', 'Sales Overview', 'Serve Customers']) {
    await managerLinks.getByRole('link', { name: label }).click();
    if (!(await a.getByRole('heading', { name: label }).isVisible())) throw new Error(`Manager card did not open ${label}`);
    await a.getByRole('button', { name: 'Back to Dashboard' }).click();
  }
  await managerLinks.getByRole('link', { name: 'Manage Inventory' }).click();
  await b.getByRole('navigation', { name: 'Manager dashboard actions' }).getByRole('link', { name: 'Manage Inventory' }).click();
  await a.getByRole('textbox', { name: 'Search inventory' }).fill('Blue Dream');
  await b.getByRole('textbox', { name: 'Search inventory' }).fill('Blue Dream');
  const rowA = a.getByRole('row', { name: /Blue Dream/ });
  const rowB = b.getByRole('row', { name: /Blue Dream/ });
  if (!(await rowA.innerText()).includes('30 units') || !(await rowB.innerText()).includes('30 units')) throw new Error('Baseline stock missing');
  await rowA.getByRole('button', { name: 'Add Stock' }).click();
  if (!(await rowA.innerText()).includes('31 units')) throw new Error('Stock edit did not update first visitor');
  if (!(await rowB.innerText()).includes('30 units')) throw new Error('Stock edit leaked to second visitor');
  await a.getByRole('button', { name: 'Reset Demo' }).click();
  await a.getByRole('navigation', { name: 'Manager dashboard actions' }).getByRole('link', { name: 'Manage Inventory' }).click();
  await a.getByRole('textbox', { name: 'Search inventory' }).fill('Blue Dream');
  if (!(await a.getByRole('row', { name: /Blue Dream/ }).innerText()).includes('30 units')) throw new Error('Reset failed');
  await a.getByLabel('Switch Role').selectOption('Receptionist');
  await a.getByRole('textbox', { name: 'Search POS products' }).fill('Blue Dream');
  if (!(await a.getByRole('heading', { name: 'Serve Customers' }).isVisible())) throw new Error('Role switch failed');
  await a.getByRole('button', { name: 'Add to cart' }).first().click();
  await a.getByRole('button', { name: /Checkout \(1\)/ }).click();
  await a.getByRole('button', { name: 'Complete Simulated Sale' }).click();
  if (!(await a.getByRole('status').innerText()).includes('Simulated sale completed')) throw new Error('Checkout failed');
  await a.getByLabel('Switch Role').selectOption('Manager');
  await a.getByRole('navigation', { name: 'Manager dashboard actions' }).getByRole('link', { name: 'Manage Inventory' }).click();
  await a.getByRole('textbox', { name: 'Search inventory' }).fill('Blue Dream');
  if (!(await a.getByRole('row', { name: /Blue Dream/ }).innerText()).includes('29 units')) throw new Error('Sale did not decrement inventory');
  if (!(await rowB.innerText()).includes('30 units')) throw new Error('Sale leaked to second visitor');
  const mobile = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const m = await mobile.newPage();
  await m.goto(demoUrl);
  await m.getByText('Live Demo', { exact: true }).click();
  await m.getByLabel('Switch Role').selectOption('Franchise Admin');
  await m.getByRole('button', { name: 'Demo Stores' }).click();
  if (!(await m.getByRole('heading', { name: 'GreenChoice Demo Store' }).isVisible())) throw new Error('Franchise store view failed');
  const width = await m.evaluate(() => ({ body: document.body.scrollWidth, viewport: window.innerWidth }));
  if (width.body > width.viewport) throw new Error(`Mobile overflow: ${width.body} > ${width.viewport}`);
  console.log('PASS: public UI, separate visitors, inventory edit, reset, role switching, simulated POS sale');
} finally {
  await browser.close();
}

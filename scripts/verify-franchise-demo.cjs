const { chromium } = require("playwright");

(async () => {
  const base = process.env.DEMO_BASE_URL || "http://127.0.0.1:3002";
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  const unsafe = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("request", request => {
    const url = request.url();
    if (/supabase\.co|\/api\/|\/dashboard\//i.test(url)) unsafe.push(url);
  });
  const step = async (label, action) => {
    await action();
    await page.waitForTimeout(450);
    console.log(`PASS ${label}: ${await page.locator("h1").first().textContent().catch(() => "no h1")}`);
  };
  try {
    await page.goto(`${base}/demo`, { waitUntil: "domcontentloaded", timeout: 120000 });
    await page.waitForTimeout(1800); await page.getByText("Live Demo").first().click();
    await page.getByLabel("Switch Role").first().selectOption("Franchise Admin");
    await page.getByRole("link", { name: /Sales and Performance/i }).waitFor({ timeout: 10000 });
    await page.screenshot({ path: "franchise-home-check.png", fullPage: true });
    await step("sales", () => page.getByRole("link", { name: /Sales and Performance/i }).click());
    await page.screenshot({ path: "franchise-sales-check.png", fullPage: true });
    await step("stores", async () => { await page.getByRole("link", { name: /Back to Dashboard/i }).click(); await page.getByRole("link", { name: /Manage Store/i }).click(); });
    await page.screenshot({ path: "franchise-stores-check.png", fullPage: true });
    await step("store detail", () => page.getByRole("link", { name: /Manage Store/i }).first().click());
    await page.screenshot({ path: "franchise-store-detail-check.png", fullPage: true });
    await step("supply", async () => { await page.getByRole("link", { name: /Back to Manage Stores/i }).click(); await page.getByRole("link", { name: /Back to Dashboard/i }).click(); await page.getByRole("link", { name: /Master Supply Management/i }).click(); });
    await page.screenshot({ path: "franchise-supply-check.png", fullPage: true });
    await step("inventory", () => page.getByRole("link", { name: /View Master Inventory/i }).click());
    await page.screenshot({ path: "franchise-inventory-check.png", fullPage: true });
    await step("supply back", () => page.getByRole("link", { name: /Back to Master Supply Management/i }).click());
    await step("distribution history", () => page.getByRole("link", { name: /Distribution History/i }).click());
    await page.screenshot({ path: "franchise-history-check.png", fullPage: true });
    await step("requests", async () => { await page.getByRole("link", { name: /Back to Master Supply Management/i }).click(); await page.getByRole("link", { name: /Supply Requests/i }).click(); });
    await page.screenshot({ path: "franchise-requests-check.png", fullPage: true });
    await step("distribute", async () => { await page.getByRole("link", { name: /Back to Master Supply Management/i }).click(); await page.getByRole("link", { name: /Distribute Supply/i }).click(); });
    await page.screenshot({ path: "franchise-distribute-check.png", fullPage: true });
    console.log("DISTRIBUTE CONTROLS", (await page.locator("button,select,input").allTextContents()).filter(Boolean).slice(-25));
    await page.setViewportSize({ width: 820, height: 1180 });
    await page.screenshot({ path: "franchise-distribute-ipad-check.png", fullPage: true });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.screenshot({ path: "franchise-distribute-mobile-check.png", fullPage: true });
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.getByLabel("Destination store").selectOption({ label: "GreenChoice Hatfield - Pretoria" });
    await page.getByLabel("Quantity for Afghan Kush").fill("6");
    await page.getByRole("button", { name: /Continue to Review/i }).click();
    await page.getByRole("button", { name: "Confirm Distribution" }).click();
    await page.getByText("Distribution created", { exact: true }).first().waitFor({ timeout: 10000 });
    console.log("PASS simulated distribution");
    await page.getByRole("link", { name: /View Distribution History/i }).click();

    const downloadPromise = page.waitForEvent("download");
    await page.getByRole("button", { name: /Export to PDF/i }).click();
    const download = await downloadPromise;
    if (!download.suggestedFilename().endsWith(".pdf")) throw new Error("PDF export did not download");
    console.log("PASS distribution history PDF");
    await page.getByRole("link", { name: /Back to Master Supply Management/i }).click();
    await page.getByRole("link", { name: /^Back$/i }).click();
    await page.getByRole("link", { name: /Add Store/i }).click();
    await page.getByLabel("Store name").fill("GreenChoice Demo Test");
    await page.getByLabel("Phone", { exact: true }).fill("0605550999");
    await page.getByLabel("Contact email (optional)").fill("demo-test@example.test");
    await page.getByLabel("Street address").fill("99 Fictional Road");
    await page.getByLabel("City").fill("Pretoria");
    await page.getByLabel("Province").selectOption("Gauteng");
    await page.getByLabel("Postal code").fill("0001");
    await page.getByRole("button", { name: "Register Store" }).click();
    await page.getByRole("link", { name: "Manage Store" }).waitFor({ timeout: 10000 });
    console.log("PASS add store");
    console.log(JSON.stringify({ errors, unsafe }, null, 2));
    if (errors.length || unsafe.length) process.exitCode = 1;
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });







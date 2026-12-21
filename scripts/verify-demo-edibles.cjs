/* eslint-disable @typescript-eslint/no-require-imports */
const { chromium } = require("playwright");
const catalog = require("../lib/demo/production-edibles.json");

(async () => {
  const base = process.env.DEMO_BASE_URL || "http://127.0.0.1:3002";
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  const unsafe = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("request", request => {
    if (/supabase\.co|\/api\/|\/dashboard\//i.test(request.url())) unsafe.push(request.url());
  });
  try {
    await page.goto(`${base}/demo`, { waitUntil: "domcontentloaded", timeout: 120000 });
    await page.getByRole("button", { name: "Switch Dashboard, currently Manager Dashboard" }).waitFor();
    await page.waitForTimeout(500);
    await page.getByRole("navigation", { name: "Manager dashboard actions" }).getByRole("link", { name: "Serve Customers" }).click();
    await page.getByRole("button", { name: "Edibles", exact: true }).click();
    const cards = page.locator(".gc-pos-product-card");
    for (const subcategory of ["Gummies", "Chocolates", "Cookies", "Brownies"]) {
      await page.getByRole("button", { name: new RegExp(`^${subcategory}\\s*\\d+$`) }).click();
      const expected = catalog.filter(product => product.subcategory === subcategory);
      await cards.first().waitFor();
      if (await cards.count() !== expected.length) throw new Error(`${subcategory}: expected ${expected.length} cards, got ${await cards.count()}`);
      const names = await cards.locator(".gc-pos-product-name").allTextContents();
      if (JSON.stringify([...names].sort()) !== JSON.stringify(expected.map(product => product.name).sort())) throw new Error(`${subcategory}: product names differ`);
      for (const product of expected) {
        const card = cards.filter({ has: page.getByText(product.name, { exact: true }) });
        if (await card.count() !== 1) throw new Error(`${product.name}: duplicate or missing card`);
        const image = card.locator(".gc-pos-product-image img").first();
        await image.evaluate(img => img.decode());
        if (await image.getAttribute("src") !== product.imageUrl || !(await image.evaluate(img => img.complete && img.naturalWidth > 0))) throw new Error(`${product.name}: image missing or mismatched`);
        const price = await card.locator(".gc-pos-product-price").textContent();
        const expectedPrice = `R ${product.sellingPrice.toLocaleString("en-ZA", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
        if (!price.replace(/\s/g, " ").includes(expectedPrice)) throw new Error(`${product.name}: price ${price} differs from ${expectedPrice}`);
      }
    }
    await page.getByRole("button", { name: /^Gummies\s*13$/ }).click();
    const search = page.getByPlaceholder("Search by product name");
    await search.fill("Lifted Love Bite Gummies");
    if (await cards.count() !== 1) throw new Error("Product search did not isolate the requested product");
    await cards.getByRole("button", { name: "View Lifted Love Bite Gummies information" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.waitFor();
    if (!(await dialog.textContent()).includes("Lifted Love Bite Gummies")) throw new Error("Product information dialog shows wrong product");
    await dialog.getByRole("button", { name: "Close product information" }).click();
    await cards.getByRole("button", { name: "Add to cart" }).click();
    const sale = page.getByLabel("Current Sale checkout section");
    await sale.getByText("Lifted Love Bite Gummies").waitFor();
    if (!(await sale.textContent()).replace(/\s/g, " ").includes("R 10,00")) throw new Error("Cart total does not match source price");
    await search.fill("");
    await page.setViewportSize({ width: 1024, height: 768 });
    await page.screenshot({ path: "edibles-ipad.png", fullPage: true });
    if (await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 2)) throw new Error("iPad has horizontal overflow");
    if (errors.length || unsafe.length) throw new Error(JSON.stringify({ errors, unsafe }));
    console.log("PASS 16 Edibles, exact names/prices/images, subcategory filtering, search, original modal, cart, iPad layout, network isolation");
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });

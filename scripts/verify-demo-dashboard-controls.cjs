/* eslint-disable @typescript-eslint/no-require-imports */
const { chromium } = require("playwright");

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
    const manager = page.getByRole("button", { name: "Switch Dashboard, currently Manager Dashboard" });
    await manager.waitFor();
    await page.waitForTimeout(500);
    const managerCards = page.getByRole("navigation", { name: "Manager dashboard actions" }).locator("a");
    if (await managerCards.count() !== 6 || await page.getByRole("link", { name: "Pending Orders" }).count()) throw new Error("Manager demo must show exactly six cards without Pending Orders");
    const desktopCards = await managerCards.all();
    const desktopPositions = await Promise.all(desktopCards.map(card => card.boundingBox()));
    if (new Set(desktopPositions.map(box => Math.round(box.y))).size !== 1) throw new Error("Desktop cards are not in one row");
    const cta = page.getByRole("link", { name: "Get GreenChoice" });
    if (await cta.getAttribute("target") !== "_blank") throw new Error("Enquiry must open in a new tab");
    if (!(await cta.getAttribute("href")).endsWith("/contact")) throw new Error("Wrong enquiry URL");
    const heights = [await manager.boundingBox(), await cta.boundingBox()];
    if (!heights.every(box => box && box.height >= 48 && box.height <= 52)) throw new Error("Dashboard buttons must be 48-52px high");
    await page.screenshot({ path: "premium-manager-desktop.png" });
    await manager.click();
    await page.getByRole("menuitemradio", { name: "Manager Dashboard" }).waitFor();
    await page.getByRole("menuitemradio", { name: "Franchise Admin Dashboard" }).click();
    await page.getByRole("button", { name: "Switch Dashboard, currently Franchise Admin Dashboard" }).waitFor();
    await page.screenshot({ path: "premium-franchise-desktop.png" });
    await page.getByRole("button", { name: "Switch Dashboard, currently Franchise Admin Dashboard" }).click();
    await page.getByRole("menuitem", { name: "Reset Demo" }).waitFor();
    await page.getByRole("menuitemradio", { name: "Manager Dashboard" }).click();
    await manager.waitFor();
    await page.setViewportSize({ width: 1024, height: 768 });
    await page.screenshot({ path: "premium-manager-ipad-landscape.png" });
    const landscapePositions = await Promise.all((await managerCards.all()).map(card => card.boundingBox()));
    if (new Set(landscapePositions.map(box => Math.round(box.y))).size !== 1) throw new Error("iPad landscape cards are not in one row");
    if (landscapePositions.some(box => box.x < 0 || box.x + box.width > 1024)) throw new Error("iPad landscape cards extend beyond the viewport");
    for (const [name, width, height] of [["ipad", 820, 1180], ["mobile", 390, 844]]) {
      await page.setViewportSize({ width, height });
      await page.screenshot({ path: `premium-manager-${name}.png` });
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 2);
      if (overflow) throw new Error(`${name} has horizontal overflow`);
    }
    await page.getByRole("button", { name: "Switch Dashboard, currently Manager Dashboard" }).click();
    await page.getByRole("menuitemradio", { name: "Franchise Admin Dashboard" }).click();
    await page.screenshot({ path: "premium-franchise-mobile.png" });
    if (await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 2)) throw new Error("Franchise mobile has horizontal overflow");
    if (errors.length || unsafe.length) throw new Error(JSON.stringify({ errors, unsafe }));
    console.log("PASS premium dashboard controls, role switching, enquiry link, desktop, iPad, mobile, network isolation");
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });

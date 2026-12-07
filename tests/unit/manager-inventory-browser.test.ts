import { readFileSync } from "node:fs";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

function source(path: string) {
  return readFileSync(resolve(process.cwd(), path), "utf8");
}

describe("ManagerInventoryBrowser", () => {
  it("keeps the manager inventory browser visually aligned without POS checkout behavior", () => {
    const browser = source("components/manager/ManagerInventoryBrowser.tsx");
    const actions = source("components/manager/InventoryProductActions.tsx");
    const managerData = source("lib/manager/data.ts");
    const demoData = source("lib/admin/demo-store.ts");

    expect(managerData).toContain("product_name, brand, category");
    expect(demoData).toContain("product_name, brand, category");
    expect(browser).toContain('type InventoryView = "manage" | "barcodes" | "low-stock" | "stock-taking" | "bank-floor"');
    expect(browser).toContain('label: "Manage Inventory"');
    expect(browser).toContain('label: "Barcode Management"');
    expect(browser).toContain('label: "Low Stock Alerts"');
    expect(browser).toContain('label: "Stock Taking"');
    expect(browser).toContain('label: "Bank & Floor"');
    expect(browser).toContain('<StockSection key={inventoryView} view={inventoryView}');
    expect(browser).toContain('onClick={() => setInventoryView(item.value)}');
    expect(browser).toContain("brandTitle(product)");
    expect(browser).toContain("needsLowStockAttention");
    expect(browser).toContain("lowStockThreshold");
    expect(browser).toContain("const lowStockProducts = useMemo(() => browserProducts.filter(needsLowStockAttention)");
    expect(browser).toContain('const filterCountProducts = inventoryView === "low-stock" ? lowStockProducts : browserProducts');
    expect(browser).toContain("visibleCategories={visibleFilterCategories}");
    expect(browser).toContain("visibleSubcategoryFilters");
    expect(browser).toContain("visibleCultivationFilters");
    expect(browser).toContain("item.count > 0");
    expect(browser).toContain('inventoryView === "manage" && !hasRequiredFilters');
    expect(browser).toContain("Stock Available");
    expect(browser).toContain("/gram");
    expect(browser).toContain("Estimated grams");
    expect(browser).toContain('src="/branding/greenchoice-logo.png"');
    expect(browser).toContain('alt={`${storeName} GreenChoice logo`}');
    expect(browser).toContain("h-20 w-[min(30cm,calc(100vw-2rem))] object-contain sm:h-24 sm:w-[min(30cm,58vw)] lg:h-28");
    expect(browser).toContain("sm:grid-cols-[1fr_auto_1fr]");
    expect(browser).toContain("ProductBadges");
    expect(browser).toContain("min-h-[372px]");
    expect(browser).toContain("aspect-[16/9]");
    expect(browser).toContain("sm:grid-cols-[repeat(2,minmax(240px,300px))]");
    expect(browser).toContain("lg:grid-cols-[repeat(3,minmax(240px,300px))]");
    expect(browser).toContain('visualStyle="receptionist"');
    expect(browser).not.toContain("border-2 border-white/45");
    expect(browser).not.toContain("border-2 border-emerald-300");
    expect(browser).toContain("<InventoryProductActions");
    expect(actions).toContain("Edit Product");
    expect(actions).toContain("Package Product");
    expect(actions).toContain("Remove from POS");
    expect(actions).toContain("Put Back on POS");
    expect(browser).not.toContain("Add to cart");
    expect(browser).not.toContain("Current Sale");
    expect(existsSync(resolve(process.cwd(), "public/branding/greenchoice-logo.png"))).toBe(true);
  });
});

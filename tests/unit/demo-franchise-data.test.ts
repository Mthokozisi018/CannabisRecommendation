import { describe, expect, it } from "vitest";
import { demoFranchiseDaily, initialDemoFranchiseSales, initialDemoFranchiseStaff, initialDemoFranchiseStores, initialDemoSupplySnapshot } from "@/lib/demo/franchise-data";
import { applySupplyDemoAction } from "@/lib/master-supply/demo-action";

describe("franchise demo data", () => {
  it("keeps the franchise, sales, and stock figures internally consistent", () => {
    const stores = initialDemoFranchiseStores();
    const staff = initialDemoFranchiseStaff(stores);
    const sales = initialDemoFranchiseSales(stores);
    const supply = initialDemoSupplySnapshot(stores);
    expect(stores).toHaveLength(5);
    expect(staff.filter(person => person.role === "manager")).toHaveLength(5);
    expect(staff.filter(person => person.role === "receptionist")).toHaveLength(15);
    expect(sales.length).toBeGreaterThanOrEqual(1000);
    expect(new Set(sales.map(item => item.receipt.customer?.phone_display)).size).toBeGreaterThanOrEqual(250);
    expect(supply.products.length).toBeGreaterThanOrEqual(60);
    expect(supply.products.reduce((sum, product) => sum + product.on_hand, 0)).toBeGreaterThan(30000);
    expect(supply.requests).toHaveLength(15);
    expect(supply.distributions.length).toBeGreaterThanOrEqual(50);
    expect(new Set(sales.map(item => item.receipt.created_at.slice(0, 7))).size).toBeGreaterThanOrEqual(12);
    expect(demoFranchiseDaily(sales).daily.reduce((sum, row) => sum + Number(row.revenue), 0)).toBe(
      sales.reduce((sum, item) => sum + item.receipt.total - item.receipt.refunded_amount, 0),
    );
    for (const sale of sales) expect(sale.receipt.items.reduce((sum, item) => sum + item.line_total, 0)).toBe(sale.receipt.total);
  });

  it("reserves central stock for a simulated distribution", () => {
    const snapshot = initialDemoSupplySnapshot(initialDemoFranchiseStores());
    const product = snapshot.products[0];
    const before = product.on_hand;
    const id = crypto.randomUUID();
    applySupplyDemoAction(snapshot, "distribute", {
      id, storeId: snapshot.stores[0].id, requestId: null, deliveryMethod: "standard", notes: "Demo delivery",
      items: [{ productId: product.id, quantity: 7 }],
    }, "demo-franchise-admin");
    expect(product.on_hand).toBe(before);
    expect(product.reserved).toBe(7);
    expect(snapshot.distributions.find(row => row.id === id)?.status).toBe("reserved");
  });
});

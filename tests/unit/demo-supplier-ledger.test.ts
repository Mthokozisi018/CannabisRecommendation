import { describe, expect, it } from "vitest";
import { baselineProducts, baselineReceipts } from "@/lib/demo/frontend-data";
import { allSoldRows, demoSupplierDirectory, demoSupplierOverview, demoSupplierTab, demoSupplyOverview, initialDemoSupplierLedger } from "@/lib/demo/supplier-data";
import type { POSReceipt } from "@/lib/pos-receipt";

describe("fictional supplier ledger", () => {
  it("keeps supply history, liabilities and payments consistent", () => {
    const ledger = initialDemoSupplierLedger(baselineProducts, baselineReceipts);
    expect(demoSupplierDirectory(ledger, { search: "", supplyType: "", sort: "asc", page: 1, pageSize: 25 }).total).toBe(5);
    expect(demoSupplyOverview(ledger, baselineProducts, baselineReceipts, { period: "all", supplier: "all", recordedBy: "all", category: "all", page: 1 }).total).toBe(20);
    for (const supplier of ledger.suppliers) {
      const overview = demoSupplierOverview(ledger, supplier.profile.id, baselineProducts, baselineReceipts);
      const sold = demoSupplierTab(ledger, supplier.profile.id, "sold", { search: "", category: "", packaging: "", supplyType: "", paymentStatus: "", page: 1, pageSize: 100 }, baselineProducts, baselineReceipts);
      expect(sold.total).toBeGreaterThan(0);
      expect(overview.outstanding).toBeCloseTo(Math.max(0, overview.liabilities - overview.paid), 2);
      expect(overview.received.units + overview.received.grams - overview.sold.units - overview.sold.grams).toBe(overview.remaining.units + overview.remaining.grams);
      if (supplier.supplyType === "Direct Purchase") {
        expect(overview.liabilities).toBe(0);
        expect(overview.received).toEqual({ grams: 0, packages: 0, units: 0 });
      }
    }
    const consignmentRows = allSoldRows(ledger, baselineProducts, baselineReceipts).filter((row) => row.supply_type === "consignment" && row.net_liability > 0);
    expect(consignmentRows.filter((row) => row.payment_status === "Paid").length / consignmentRows.length).toBeGreaterThan(0.65);
    expect(consignmentRows.some((row) => row.payment_status === "Unpaid")).toBe(true);
  });

  it("moves a POS sale into supplier stock sold and outstanding liability", () => {
    const ledger = initialDemoSupplierLedger(baselineProducts, baselineReceipts);
    const product = baselineProducts[0];
    const supplier = ledger.suppliers.find((item) => item.profile.products.some((entry) => entry.id === product.id))!;
    const before = demoSupplierOverview(ledger, supplier.profile.id, baselineProducts, baselineReceipts);
    const receipt: POSReceipt = { id: "DEMO-NEW-1", checkout_id: "new-1", created_at: new Date().toISOString(), subtotal: product.sellingPrice, total: product.sellingPrice, payment_method: "cash", cash_amount: product.sellingPrice, card_amount: 0, refunded_amount: 0, version: 1, payment_provider: null, customer: { full_name: "Fictional Buyer", phone_display: "081 555 0199" }, items: [{ id: "new-item-1", product_name_snapshot: product.name, category_snapshot: product.categoryName, strain_snapshot: product.subcategory, cultivation_snapshot: product.cultivationType, image_snapshot: null, quantity: 1, unit_price: product.sellingPrice, line_total: product.sellingPrice }], events: [] };
    const products = baselineProducts.map((item) => item.id === product.id ? { ...item, quantityAvailable: item.quantityAvailable - 1 } : item);
    const after = demoSupplierOverview(ledger, supplier.profile.id, products, [receipt, ...baselineReceipts]);
    expect(after.received).toEqual(before.received);
    expect(after.sold.grams + after.sold.units).toBe(before.sold.grams + before.sold.units + 1);
    expect(after.remaining.grams + after.remaining.units).toBe(before.remaining.grams + before.remaining.units - 1);
    expect(after.outstanding).toBeCloseTo(before.outstanding + product.sellingPrice * 0.6, 2);
  });

  it("uses the cost and consignment arrangement entered on a new stock receipt", () => {
    const ledger = initialDemoSupplierLedger(baselineProducts, baselineReceipts);
    const product = baselineProducts[0];
    const supplier = ledger.suppliers.find((item) => item.profile.products.some((entry) => entry.id === product.id))!;
    ledger.supplierAssignments[product.id] = supplier.profile.id;
    ledger.supplierUnitCosts[product.id] = 37;
    ledger.supplyArrangements[product.id] = "consignment";
    const receipt: POSReceipt = { id: "DEMO-NEW-2", checkout_id: "new-2", created_at: new Date().toISOString(), subtotal: product.sellingPrice * 2, total: product.sellingPrice * 2, payment_method: "cash", cash_amount: product.sellingPrice * 2, card_amount: 0, refunded_amount: 0, version: 1, payment_provider: null, customer: null, items: [{ id: "new-item-2", product_name_snapshot: product.name, category_snapshot: product.categoryName, strain_snapshot: product.subcategory, cultivation_snapshot: product.cultivationType, image_snapshot: null, quantity: 2, unit_price: product.sellingPrice, line_total: product.sellingPrice * 2 }], events: [] };
    const row = allSoldRows(ledger, baselineProducts, [receipt, ...baselineReceipts]).find(item => item.sale_id === receipt.id)!;
    expect(row.supplier_id).toBe(supplier.profile.id);
    expect(row.supply_type).toBe("consignment");
    expect(row.supplier_unit_cost).toBe(37);
    expect(row.net_liability).toBe(74);
    expect(row.payment_status).toBe("Unpaid");
  });
});

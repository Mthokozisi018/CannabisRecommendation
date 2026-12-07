import { afterEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { writeFile } from "node:fs/promises";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import type { SupplierOverview, SupplierPaymentRow, SupplierReceivedRow, SupplierSoldRow } from "@/lib/manager/supplier-dashboard";

const mocks = vi.hoisted(() => ({ overview: vi.fn(), totals: vi.fn(), tab: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/dashboard-session", () => ({ requireActiveManagerDashboardSession: vi.fn(async () => ({ storeName: "Demo Store" })) }));
vi.mock("@/lib/manager/supplier-dashboard", () => ({
  getSupplierOverview: mocks.overview,
  getSupplierStatementTotals: mocks.totals,
  getSupplierTab: mocks.tab
}));
import { GET } from "@/app/api/manager/suppliers/[supplierId]/statement/route";
import { buildSupplierStatementPdf } from "@/lib/manager/supplier-statement-pdf";

const overview: SupplierOverview = {
  supplier: { id: "supplier-1", name: "BudHouse", phone: null, email: null, contact_person: null, status: "active" },
  received: { grams: 0, packages: 1, units: 0 }, sold: { grams: 0, packages: 1, units: 0 },
  remaining: { grams: 0, packages: 0, units: 0 },
  liabilities: 100, paid: 60, outstanding: 40, credit: 0
};
const received = {
  received_at: "2026-11-10T10:00:00Z", product_name: '=HYPERLINK("bad")',
  category: "Flower", package_size_grams: 2.5, quantity: 1,
  supply_type: "consignment", unit_cost: 100, line_total: 100
} as SupplierReceivedRow;
const sold = {
  sold_at: "2026-11-14T10:00:00Z", product_name: "Wedding Cake",
  quantity: 1, supply_type: "consignment", supplier_unit_cost: 100,
  supplier_amount: 100, sale_id: "sale-1"
} as SupplierSoldRow;
const payment = {
  id: "payment-1", created_at: "2026-11-15T11:00:00Z", payment_date: "2026-11-15",
  amount: 60, payment_method: "EFT", payment_reference: "invoice-42", entry_kind: "payment",
  recorded_by: "Manager One", remaining_balance: 40,
  sales: [{ sale_id: "sale-1", product_name: "Wedding Cake" }]
} as SupplierPaymentRow;
function setup() {
  mocks.overview.mockResolvedValue(overview);
  mocks.totals.mockResolvedValue({
    openingBalance: 0, closingBalance: 40, stockReceived: 100,
    consignmentSold: 100, payments: 60, adjustments: 0, adjustmentRows: []
  });
  mocks.tab.mockImplementation((_id: string, tab: string) => Promise.resolve({
    rows: tab==="received" ? [received] : tab==="sold" ? [sold] : [payment], total: 1
  }));
}
const context = { params: Promise.resolve({ supplierId: "supplier-1" }) };
const url = (format: string) => new NextRequest(
  `http://localhost/api/manager/suppliers/supplier-1/statement?format=${format}&startDate=2026-11-01&endDate=2026-11-30`
);
afterEach(() => vi.clearAllMocks());

it("exports only the selected supplier and escapes spreadsheet formulas", async () => {
  setup();
  const response = await GET(url("csv"), context);
  expect(response.status).toBe(200);
  const csv = await response.text();
  expect(csv).toContain("BudHouse");
  expect(csv).toContain("40");
  expect(csv).toContain("'=HYPERLINK");
  expect(csv).toContain("2.5g");
  expect(csv).toContain("Associated Products");
  expect(csv).toContain("Wedding Cake");
  expect(csv).toContain("invoice-42");
  expect(csv).toContain("sale-1");
  expect(mocks.tab).toHaveBeenCalledWith("supplier-1","sold",expect.objectContaining({
    startDate: "2026-11-01", endDate: "2026-11-30", pageSize: 100
  }));
});
it.each(["xlsx","pdf"])("creates a %s statement", async format => {
  setup();
  const response = await GET(url(format), context);
  expect(response.status).toBe(200);
  const buffer = await response.arrayBuffer();
  if (format === "pdf" && process.env.GREENCHOICE_PDF_SAMPLE_DIR) {
    mkdirSync(process.env.GREENCHOICE_PDF_SAMPLE_DIR, { recursive: true });
    const sample = await buildSupplierStatementPdf({ supplier: overview.supplier, storeName: "Demo Store",
      startDate: "2026-11-01", endDate: "2026-11-30", generatedAt: new Date("2026-12-04T10:00:00Z"),
      summary: { openingBalance: 0, closingBalance: 40, stockReceived: 100,
        consignmentSold: 100, payments: 60, adjustments: 0, adjustmentRows: [] },
      received: [{ ...received, product_name: "GreenChoice Sunrise Flower 2.5g" }], sold: [sold], payments: [payment] });
    await writeFile(join(process.env.GREENCHOICE_PDF_SAMPLE_DIR, "supplier-statement.pdf"), sample);
  }
  if (format==="pdf" && process.env.SUPPLIER_STATEMENT_PREVIEW) {
    await writeFile(process.env.SUPPLIER_STATEMENT_PREVIEW, Buffer.from(buffer));
  }
  const signature = new TextDecoder().decode(buffer.slice(0,4));
  expect(signature).toBe(format==="pdf" ? "%PDF" : "PK\u0003\u0004");
});
it("rejects a supplier the manager cannot access", async () => {
  mocks.overview.mockRejectedValue(new Error("Supplier unavailable"));
  mocks.totals.mockRejectedValue(new Error("Supplier unavailable"));
  mocks.tab.mockRejectedValue(new Error("Supplier unavailable"));
  expect((await GET(url("csv"),context)).status).toBe(403);
});

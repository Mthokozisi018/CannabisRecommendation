import { describe, expect, it } from "vitest";
import { baselineReceipts } from "@/lib/demo/frontend-data";
import { buildDemoSalesReport, demoSalesFilters } from "@/lib/demo/sales-report";
import { initialDemoStaff } from "@/lib/demo/staff-data";

describe("demo receptionist attribution", () => {
  it("uses the same three fictional staff across historical sales and filters", () => {
    const report = buildDemoSalesReport(baselineReceipts, demoSalesFilters(), true);
    const names = initialDemoStaff.map(item => item.full_name!);
    expect(report.receptionistOptions).toEqual([...names].sort());
    expect(new Set(report.transactions.map(item => item.receptionistName))).toEqual(new Set(names));
  });

  it("attributes a new POS receipt to the selected demo receptionist", () => {
    const receipt = { ...baselineReceipts[0], id: "DEMO-NEW-STAFF", created_at: new Date().toISOString() };
    const report = buildDemoSalesReport([receipt, ...baselineReceipts], demoSalesFilters(), true, new Date(), { [receipt.id]: "Sipho Dlamini" });
    expect(report.transactions.find(item => item.saleId === receipt.id)?.receptionistName).toBe("Sipho Dlamini");
  });
});

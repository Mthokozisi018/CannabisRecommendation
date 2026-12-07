import { describe, expect, it, vi } from "vitest";
import { PDFDocument } from "pdf-lib";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

vi.mock("server-only", () => ({}));

import { addRelevantSaleHistory, buildManagerSalesReport, currentCalendarKpiBounds, getMonthWeeks, monthBounds, parseSalesReportFilters, type SalesReportSource } from "@/lib/manager/sales-overview";
import { buildManagerSalesReportPdf } from "@/lib/manager/sales-report-pdf";

const filters = parseSalesReportFilters({ month: "2026-09" }, new Date("2026-09-15T10:00:00Z"));
const source: SalesReportSource = {
  sales: [
    { id: "sale-a", checkout_id: "RCPT-100", customer_id: "customer-a", staff_user_id: "staff-a", total: 125, created_at: "2026-09-01T08:00:00Z" },
    { id: "sale-b", checkout_id: "RCPT-101", customer_id: "customer-a", staff_user_id: "staff-a", total: 50, created_at: "2026-09-01T08:00:00Z" },
    { id: "sale-c", checkout_id: null, customer_id: null, staff_user_id: "former-staff", total: 20, created_at: "2026-09-08T08:00:00Z" }
  ],
  items: [
    { sale_id: "sale-a", product_name_snapshot: "Blue Dream", category_snapshot: "Flower", subcategory_snapshot: "Sativa", unit_price: 50, quantity: 2, line_total: 100 },
    { sale_id: "sale-a", product_name_snapshot: "Gummies", category_snapshot: "Edibles", subcategory_snapshot: "Gummies", unit_price: 25, quantity: 1, line_total: 25 },
    { sale_id: "sale-b", product_name_snapshot: "Blue Dream", category_snapshot: "Flower", subcategory_snapshot: "Sativa", unit_price: 50, quantity: 1, line_total: 50 },
    { sale_id: "sale-c", product_name_snapshot: "Archive item", category_snapshot: null, subcategory_snapshot: null, unit_price: 10, quantity: 1, line_total: 10 }
  ],
  customers: [{ id: "customer-a", first_name: "Anele", surname: "Dube", full_name: "Anele Dube", phone_display: null, phone_normalized: null }],
  staff: [{ auth_user_id: "staff-a", user_id: null, full_name: "Lerato M", first_name: null, surname: null, email: null }]
};

describe("Manager Sales Overview reporting", () => {
  it("shows history only for refunds and subsequent payment modifications", () => {
    const report = buildManagerSalesReport({ ...source, sales: source.sales.map((sale, index) => ({ ...sale, refunded_amount: index === 0 ? 25 : 0, payment_method: "cash" })) }, filters);
    const withEvents = addRelevantSaleHistory(report, [
      { sale_id: "sale-b", kind: "checkout" },
      { sale_id: "sale-b", kind: "unrelated_audit" },
      { sale_id: "sale-c", kind: "payment_correction" },
      { sale_id: "other-store-sale", kind: "refund" }
    ]);
    expect(withEvents.transactions.map(({ saleId, hasRelevantHistory }) => [saleId, hasRelevantHistory])).toEqual([
      ["sale-a", true], ["sale-b", false], ["sale-c", true]
    ]);
    expect(addRelevantSaleHistory(report, [{ sale_id: "sale-b", kind: "refund" }]).transactions[1].hasRelevantHistory).toBe(true);
    expect(report.transactions[1].hasRelevantHistory).toBe(false);
  });
  it("deducts refunds exactly once from revenue while preserving original totals", () => {
    const sales = source.sales.map((sale, index) => ({ ...sale, refunded_amount: index === 0 ? 125 : 0 }));
    const report = buildManagerSalesReport({ ...source, sales }, filters, false, {
      weekSales: sales, monthSales: sales, yearSales: sales, currentYearLabel: "2026", currentWeekLabel: "Week", currentMonthLabel: "Month"
    });
    expect(report.summary.revenue).toBe(70);
    expect(report.kpis.revenueThisWeek).toBe(70);
    expect(report.kpis.revenueThisMonth).toBe(70);
    expect(report.kpis.revenueThisYear).toBe(70);
    expect(report.transactions[0]).toMatchObject({ recordedTotal: 125, refundedAmount: 125 });
    expect(report.transactions[0].needsReconciliation).toBe(false);
  });
  it("keeps products together and never merges distinct sales sharing customer and time", () => {
    const report = buildManagerSalesReport(source, filters);
    expect(report.transactions).toHaveLength(3);
    expect(report.transactions[0]).toMatchObject({ saleId: "sale-a", itemCount: 3, itemSubtotal: 125, recordedTotal: 125 });
    expect(report.transactions[0].items).toHaveLength(2);
    expect(report.summary).toEqual({ uniqueCustomers: 1, revenue: 195, transactionCount: 3 });
  });

  it("uses the cultivation recorded on each flower sale and leaves non-flowers unbadged", () => {
    const items = source.items.map((item) => {
      if (item.sale_id === "sale-a" && item.category_snapshot === "Flower") return { ...item, cultivation_snapshot: " indoor " };
      if (item.sale_id === "sale-b") return { ...item, cultivation_snapshot: "OUTDOOR" };
      if (item.category_snapshot === "Edibles") return { ...item, cultivation_snapshot: "Greenhouse" };
      return item;
    });
    items.push({ ...source.items[3], product_name_snapshot: "Greenhouse flower", category_snapshot: "Flower", cultivation_snapshot: "Greenhouse" });
    const report = buildManagerSalesReport({ ...source, items }, filters);
    expect(report.transactions.flatMap((sale) => sale.items).filter((item) => item.category === "Flower").map((item) => item.cultivationType)).toEqual(["Indoor", "Outdoor", "Greenhouse"]);
    expect(report.transactions[0].items.find((item) => item.category === "Edibles")?.cultivationType).toBeNull();
    expect(buildManagerSalesReport(source, filters).transactions[0].items[0].cultivationType).toBeNull();
  });

  it("supports Johannesburg bounds, partial calendar weeks, leap February, and six-week months", () => {
    expect(monthBounds("2026-09").start.toISOString()).toBe("2026-08-31T22:00:00.000Z");
    expect(monthBounds("2026-09").end.toISOString()).toBe("2026-09-30T22:00:00.000Z");
    expect(getMonthWeeks("2026-09")[0]).toMatchObject({ startDate: "2026-09-01", endDate: "2026-09-06" });
    expect(getMonthWeeks("2024-02").at(-1)).toMatchObject({ endDate: "2024-02-29" });
    expect(getMonthWeeks("2026-03")).toHaveLength(6);
  });

  it("uses full Johannesburg Monday-to-Sunday and calendar-month KPI boundaries", () => {
    const bounds = currentCalendarKpiBounds(new Date("2026-09-03T20:30:00Z"));
    expect(bounds.week.start.toISOString()).toBe("2026-08-30T22:00:00.000Z");
    expect(bounds.week.end.toISOString()).toBe("2026-09-06T22:00:00.000Z");
    expect(bounds.month.start.toISOString()).toBe("2026-08-31T22:00:00.000Z");
    expect(bounds.month.end.toISOString()).toBe("2026-09-30T22:00:00.000Z");
    expect(bounds.currentWeekLabel).toBe("31 Aug 2026 – 06 Sept 2026");
    expect(bounds.currentMonthLabel).toBe("September 2026");
    expect(bounds.year.start.toISOString()).toBe("2025-12-31T22:00:00.000Z");
    expect(bounds.year.end.toISOString()).toBe("2026-12-31T22:00:00.000Z");
    expect(bounds.currentYearLabel).toBe("2026");
  });

  it("rolls over the year at Johannesburg midnight and includes leap-year days", () => {
    const before = currentCalendarKpiBounds(new Date("2026-12-31T21:59:59Z"));
    const after = currentCalendarKpiBounds(new Date("2026-12-31T22:00:00Z"));
    expect(before.currentYearLabel).toBe("2026");
    expect(after.currentYearLabel).toBe("2027");
    expect(after.year.start.toISOString()).toBe("2026-12-31T22:00:00.000Z");
    expect(after.year.end.toISOString()).toBe("2027-12-31T22:00:00.000Z");
    const leap = currentCalendarKpiBounds(new Date("2024-02-29T10:00:00Z"));
    expect((leap.year.end.getTime() - leap.year.start.getTime()) / 86400000).toBe(366);
  });

  it("applies week, product search, receptionist, and category before KPIs", () => {
    const report = buildManagerSalesReport(source, { ...filters, week: "2026-09-01", search: "blue dream", receptionist: "Lerato M", category: "Flower", page: 1 });
    expect(report.transactions.map((transaction) => transaction.saleId)).toEqual(["sale-a", "sale-b"]);
    expect(report.summary).toEqual({ uniqueCustomers: 1, revenue: 175, transactionCount: 2 });
  });

  it("uses fallbacks and flags reconciliation without changing the recorded total", () => {
    const transaction = buildManagerSalesReport(source, { ...filters, search: "archive" }).transactions[0];
    expect(transaction).toMatchObject({ customerName: "Walk-in / historical sale", customerPhone: "No cellphone on record", receptionistName: "Former staff member", itemSubtotal: 10, recordedTotal: 20, needsReconciliation: true });
  });

  it("keeps current week and month revenue independent from selected report filters", () => {
    const report = buildManagerSalesReport(source, { ...filters, search: "archive" }, false, {
      weekSales: source.sales.slice(0, 2),
      monthSales: source.sales,
      yearSales: [...source.sales, { ...source.sales[0], id: "year-only", total: 1000, refunded_amount: 250, created_at: "2026-01-01T08:00:00Z" }],
      currentYearLabel: "2026",
      currentWeekLabel: "31 Aug 2026 – 06 Sept 2026",
      currentMonthLabel: "September 2026"
    });
    expect(report.summary).toEqual({ uniqueCustomers: 0, revenue: 20, transactionCount: 1 });
    expect(report.kpis).toEqual({ revenueThisWeek: 175, revenueThisMonth: 195, revenueThisYear: 945, currentYearLabel: "2026", currentWeekLabel: "31 Aug 2026 – 06 Sept 2026", currentMonthLabel: "September 2026" });
  });

  it("rejects extra client fields such as a store ID", () => {
    expect(() => parseSalesReportFilters({ month: "2026-09", storeId: "other-store" })).toThrow();
  });

  it("creates a landscape A4 PDF containing filtered summaries, transactions, and items", async () => {
    const report = buildManagerSalesReport(source, filters, true);
    const bytes = await buildManagerSalesReportPdf({ report, storeName: "Admin Demo Store", generatedAt: new Date("2026-09-15T10:00:00Z") });
    if (process.env.GREENCHOICE_PDF_SAMPLE_DIR) {
      mkdirSync(process.env.GREENCHOICE_PDF_SAMPLE_DIR, { recursive: true });
      writeFileSync(join(process.env.GREENCHOICE_PDF_SAMPLE_DIR, "sales-overview.pdf"), bytes);
    }
    expect(bytes.toString("latin1", 0, 4)).toBe("%PDF");
    const pdf = await PDFDocument.load(bytes);
    expect(pdf.getPageCount()).toBeGreaterThan(0);
    expect(pdf.getPage(0).getWidth()).toBeGreaterThan(pdf.getPage(0).getHeight());
  });
});

import { describe, expect, it } from "vitest";
import { baselineReceipts } from "@/lib/demo/frontend-data";
import { buildDemoCustomerOverview, buildDemoSalesReport, demoRevenueToday, demoSalesFilters } from "@/lib/demo/sales-report";

describe("browser-only demo sales report", () => {
  it("keeps filtered totals, KPI revenue, refunds and customers consistent", () => {
    const now = new Date();
    const filters = demoSalesFilters();
    const report = buildDemoSalesReport(baselineReceipts, filters, true, now);
    const month = baselineReceipts.filter((receipt) => receipt.created_at.slice(0, 7) === filters.month);
    expect(report.totalTransactions).toBe(month.length);
    expect(report.summary.revenue).toBe(month.reduce((sum, receipt) => sum + receipt.total - receipt.refunded_amount, 0));
    expect(report.kpis.revenueThisMonth).toBe(report.summary.revenue);
    expect(report.kpis.revenueThisWeek).toBeLessThanOrEqual(report.kpis.revenueThisMonth);
    expect(report.kpis.revenueThisYear).toBeGreaterThanOrEqual(report.kpis.revenueThisMonth);
    expect(report.summary.uniqueCustomers).toBeGreaterThan(1);
    expect(report.receptionistOptions.length).toBeGreaterThan(1);
    expect(report.categoryOptions.length).toBeGreaterThan(1);
    expect(report.transactions.some((sale) => sale.items.length > 1)).toBe(true);
    expect(demoRevenueToday(baselineReceipts, now)).toBeGreaterThan(0);
    const category = report.categoryOptions[0];
    const filtered = buildDemoSalesReport(baselineReceipts, { ...filters, category }, true, now);
    expect(filtered.transactions.every((sale) => sale.items.some((item) => item.category === category))).toBe(true);
    expect(filtered.summary.revenue).toBe(filtered.transactions.reduce((sum, sale) => sum + sale.recordedTotal - sale.refundedAmount, 0));
    const customers = buildDemoCustomerOverview(baselineReceipts, { filters, search: "", sort: "purchases_desc", page: 1 });
    expect(customers.totalCustomers).toBe(report.summary.uniqueCustomers);
  });
});

import "server-only";

import type { ManagerSalesReport } from "@/lib/manager/sales-overview";
import { netSaleCents } from "@/lib/sales-money";
import { renderGreenChoiceReport, reportMoney, type ReportSection } from "@/lib/pdf/report-template";

export async function buildManagerSalesReportPdf({ report, storeName, generatedAt }: { report: ManagerSalesReport; storeName: string; generatedAt: Date }) {
  const transactions: ReportSection = {
    title: "Transactions",
    columns: [
      { label: "Date & time", weight: 1.15 }, { label: "Receipt", weight: 1.05 },
      { label: "Customer / phone", weight: 1.5 }, { label: "Receptionist", weight: 1.12 },
      { label: "Payment", weight: 0.7 }, { label: "Items", weight: 0.48, align: "right" },
      { label: "Sale total", weight: 0.87, align: "right" }, { label: "Refunded", weight: 0.87, align: "right" },
      { label: "Net revenue", weight: 0.94, align: "right" }
    ],
    rows: report.transactions.map(sale => ({ cells: [
      `${sale.date} ${sale.time}`, sale.receiptReference, `${sale.customerName} / ${sale.customerPhone}`,
      sale.receptionistName, sale.paymentMethod ?? "Not recorded", sale.itemCount,
      reportMoney(sale.recordedTotal), reportMoney(sale.refundedAmount),
      reportMoney(netSaleCents({ total: sale.recordedTotal, refunded_amount: sale.refundedAmount }) / 100)
    ] })),
    emptyMessage: "No completed sales match the selected filters."
  };
  const items: ReportSection = {
    title: "Items sold",
    columns: [
      { label: "Receipt", weight: 1.05 }, { label: "Product", weight: 2.35 },
      { label: "Category / strain / cultivation", weight: 1.8 },
      { label: "Quantity", weight: 0.6, align: "right" },
      { label: "Unit price", weight: 1, align: "right" },
      { label: "Subtotal", weight: 1, align: "right" }
    ],
    rows: report.transactions.flatMap(sale => (sale.items.length ? sale.items : [{ product: "Historical sale item details unavailable", category: "Uncategorized", subcategory: "Unspecified", cultivationType: null, quantity: sale.itemCount, unitPrice: sale.recordedTotal, subtotal: sale.recordedTotal }]).map(item => ({ cells: [
      sale.receiptReference, item.product,
      [item.category, item.subcategory, item.cultivationType].filter(Boolean).join(" / "),
      item.quantity, reportMoney(item.unitPrice), reportMoney(item.subtotal)
    ] })))
  };
  const reconciliation = report.transactions.filter(sale => sale.needsReconciliation);
  const sections = [transactions, items];
  if (reconciliation.length) sections.push({ title: "Reconciliation notes",
    columns: [{ label: "Receipt", weight: 1 }, { label: "Note", weight: 5 }],
    rows: reconciliation.map(sale => ({ cells: [sale.receiptReference, "Recorded sale total differs from item subtotals; the recorded total remains authoritative."] })) });
  return renderGreenChoiceReport({
    title: "Sales Overview", storeName, period: report.periodLabel, generatedAt,
    filters: [
      `Month: ${report.filters.month}`, `Week: ${report.filters.week === "all" ? "All" : report.filters.week}`,
      `Receptionist: ${report.filters.receptionist === "all" ? "All" : report.filters.receptionist}`,
      `Category: ${report.filters.category === "all" ? "All" : report.filters.category}`,
      ...(report.filters.search ? [`Search: ${report.filters.search}`] : [])
    ],
    metrics: [
      { label: "Filtered revenue", value: reportMoney(report.summary.revenue) },
      { label: "Transactions", value: String(report.summary.transactionCount) },
      { label: "Unique customers", value: String(report.summary.uniqueCustomers) },
      { label: "Revenue this week", value: reportMoney(report.kpis.revenueThisWeek) },
      { label: "Revenue this month", value: reportMoney(report.kpis.revenueThisMonth) },
      { label: "Revenue this year", value: reportMoney(report.kpis.revenueThisYear) }
    ],
    sections
  });
}

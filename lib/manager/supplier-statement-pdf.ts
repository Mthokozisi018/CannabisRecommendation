import "server-only";

import type { SupplierOverview, SupplierPaymentRow, SupplierReceivedRow, SupplierSoldRow } from "@/lib/manager/supplier-dashboard";
import { renderGreenChoiceReport, reportMoney } from "@/lib/pdf/report-template";

type Summary = Awaited<ReturnType<typeof import("@/lib/manager/supplier-dashboard").getSupplierStatementTotals>>;
const packaging = (row: SupplierReceivedRow) => row.package_size_grams == null
  ? row.category === "Flower" ? "Loose grams" : "Individual unit" : `${Number(row.package_size_grams)}g`;
const dateTime = (value: string) => new Intl.DateTimeFormat("en-ZA", {
  dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Johannesburg"
}).format(new Date(value));

export function buildSupplierStatementPdf(input: {
  supplier: SupplierOverview["supplier"]; storeName: string; startDate: string; endDate: string;
  summary: Summary; received: SupplierReceivedRow[]; sold: SupplierSoldRow[]; payments: SupplierPaymentRow[];
  generatedAt: Date;
}) {
  const { supplier, storeName, startDate, endDate, summary, received, sold, payments, generatedAt } = input;
  return renderGreenChoiceReport({
    title: "Supplier Statement", storeName, period: `${startDate} to ${endDate}`, generatedAt,
    filters: [`Supplier: ${supplier.name}`, `Phone: ${supplier.phone || "Not provided"}`, `Email: ${supplier.email || "Not provided"}`],
    metrics: [
      { label: "Opening balance", value: reportMoney(summary.openingBalance) },
      { label: "Stock received", value: reportMoney(summary.stockReceived) },
      { label: "Consignment sold", value: reportMoney(summary.consignmentSold) },
      { label: "Adjustments / refunds", value: reportMoney(summary.adjustments) },
      { label: "Net payments", value: reportMoney(summary.payments) },
      { label: "Closing balance", value: reportMoney(summary.closingBalance) }
    ],
    sections: [
      { title: "Stock received", columns: [
        { label: "Date", weight: 1.1 }, { label: "Product", weight: 1.9 }, { label: "Category", weight: 0.9 },
        { label: "Packaging", weight: 0.9 }, { label: "Quantity", weight: 0.65, align: "right" },
        { label: "Supply type", weight: 0.95 }, { label: "Unit cost", weight: 1.05, align: "right" },
        { label: "Total cost", weight: 1.05, align: "right" }
      ], rows: received.map(row => ({ cells: [dateTime(row.received_at), row.product_name, row.category, packaging(row),
        row.quantity, row.supply_type, reportMoney(row.unit_cost), reportMoney(row.line_total)] })) },
      { title: "Consignment stock sold", columns: [
        { label: "Date", weight: 1.25 }, { label: "Product", weight: 2 },
        { label: "Quantity", weight: 0.7, align: "right" }, { label: "Supplier unit cost", weight: 1.25, align: "right" },
        { label: "Supplier liability", weight: 1.25, align: "right" }, { label: "Sale ID", weight: 1.15 }
      ], rows: sold.filter(row => row.supply_type === "consignment").map(row => ({ cells: [dateTime(row.sold_at),
        row.product_name, row.quantity, reportMoney(row.supplier_unit_cost), reportMoney(row.supplier_amount), row.sale_id] })) },
      { title: "Adjustments and reversals", columns: [
        { label: "Date", weight: 1 }, { label: "Sale ID", weight: 1 },
        { label: "Amount", weight: 1, align: "right" }, { label: "Reason", weight: 3 }
      ], rows: summary.adjustmentRows.map(row => ({ cells: [row.date, row.saleId, reportMoney(row.amount), row.reason] })) },
      { title: "Supplier payments", columns: [
        { label: "Recorded at", weight: 1 }, { label: "Payment date", weight: 0.8 },
        { label: "Associated products", weight: 1.55 }, { label: "Sale IDs", weight: 1 },
        { label: "Amount", weight: 0.85, align: "right" }, { label: "Method", weight: 0.7 },
        { label: "Reference", weight: 0.9 }, { label: "Type", weight: 0.7, status: true },
        { label: "Recorded by", weight: 0.9 }, { label: "Remaining balance", weight: 0.95, align: "right" }
      ], rows: payments.map(row => ({ cells: [dateTime(row.created_at), row.payment_date,
        [...new Set((row.sales ?? []).map(sale => sale.product_name))].join("; "),
        [...new Set((row.sales ?? []).map(sale => sale.sale_id))].join("; "),
        reportMoney(row.entry_kind === "reversal" ? -row.amount : row.amount), row.payment_method,
        row.payment_reference || "", row.entry_kind, row.recorded_by,
        row.remaining_balance == null ? "" : reportMoney(row.remaining_balance)] })) }
    ]
  });
}

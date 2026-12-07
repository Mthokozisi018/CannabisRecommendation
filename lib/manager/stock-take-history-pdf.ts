import "server-only";

import type { StockTakeHistoryFilters, StockTakeHistoryRow, StockTakeHistorySummary } from "@/lib/manager/stock-take-history";
import { renderGreenChoiceReport, reportMoney } from "@/lib/pdf/report-template";

const time = (value: string) => new Intl.DateTimeFormat("en-ZA", {
  timeZone: "Africa/Johannesburg", dateStyle: "medium", timeStyle: "short"
}).format(new Date(value));
const packageLabel = (row: StockTakeHistoryRow) => row.package_size_grams_snapshot != null
  ? `${Number(row.package_size_grams_snapshot)}g` : row.category_snapshot === "Flower" ? "Loose grams" : "";
const status = (row: StockTakeHistoryRow) => row.difference < 0 ? "Loss" : row.difference > 0 ? "Gain" : "No Change";
const reason = (value: string | null) => value || "Reason not recorded.";

export function buildStockTakeHistoryPdf(input: {
  rows: StockTakeHistoryRow[]; summary: StockTakeHistorySummary; filters: StockTakeHistoryFilters;
  storeName: string; generatedAt: Date;
}) {
  const { rows, summary, filters, storeName, generatedAt } = input;
  const period = filters.startDate || filters.endDate
    ? `${filters.startDate || "Start"} to ${filters.endDate || "Present"}` : "All history";
  return renderGreenChoiceReport({
    title: "Stock Taking History", storeName, period, generatedAt,
    filters: [
      ...(filters.search ? [`Search: ${filters.search}`] : []),
      ...(filters.category ? [`Category: ${filters.category}`] : []),
      ...(filters.subcategory ? [`Subcategory: ${filters.subcategory}`] : []),
      ...(filters.cultivationType ? [`Cultivation: ${filters.cultivationType}`] : []),
      ...(filters.productName ? [`Product: ${filters.productName}`] : []),
      ...(filters.packaging ? [`Packaging: ${filters.packaging}`] : []),
      ...(filters.location ? [`Location: ${filters.location}`] : []),
      ...(filters.actorId ? [`Actor ID: ${filters.actorId}`] : []),
      ...(filters.status ? [`Status: ${filters.status}`] : []),
      ...(filters.reason ? [`Reason: ${filters.reason}`] : []),
      `Sort: ${filters.sort}`
    ],
    metrics: [
      { label: "Stock takes", value: String(summary.total_stock_takes) },
      { label: "Products counted", value: String(summary.products_counted) },
      { label: "Stock losses", value: String(summary.stock_losses) },
      { label: "Stock gains", value: String(summary.stock_gains) },
      { label: "Accurate counts", value: String(summary.accurate_counts) },
      { label: "Inventory loss value", value: reportMoney(summary.inventory_loss_value) },
      { label: "Unknown cost losses", value: String(summary.unknown_cost_losses) }
    ],
    sections: [
      { title: "Count records", columns: [
        { label: "Date & time", weight: 1.1 }, { label: "Product", weight: 1.8 },
        { label: "Category", weight: 0.75 }, { label: "Packaging", weight: 0.8 },
        { label: "Location", weight: 0.65 }, { label: "Previous", weight: 0.8, align: "right" },
        { label: "Counted", weight: 0.8, align: "right" }, { label: "Difference", weight: 0.8, align: "right" },
        { label: "Status", weight: 0.7, status: true }, { label: "Counted by", weight: 1 },
        { label: "Loss value", weight: 0.85, align: "right" }
      ], rows: rows.map(row => ({ cells: [time(row.completed_at), row.product_name_snapshot,
        row.category_snapshot, packageLabel(row), row.location,
        `${row.previous_quantity} ${row.unit_snapshot}`, `${row.counted_quantity} ${row.unit_snapshot}`,
        `${row.difference > 0 ? "+" : ""}${row.difference} ${row.unit_snapshot}`,
        status(row), row.actor_name_snapshot, row.loss_value == null ? "" : reportMoney(row.loss_value)] })) },
      { title: "Reasons and notes", columns: [
        { label: "Date & time", weight: 1 }, { label: "Product", weight: 1.5 },
        { label: "Reference", weight: 1 }, { label: "Reason", weight: 1.4 },
        { label: "Discrepancy reason", weight: 1.4 }, { label: "Historical reason", weight: 1.4 },
        { label: "Notes", weight: 1.6 }
      ], rows: rows.map(row => ({ cells: [time(row.completed_at), row.product_name_snapshot,
        row.reference, reason(row.session_reason),
        row.reference.startsWith("ST-LEGACY-") ? "Reason not recorded." : reason(row.discrepancy_reason),
        row.reference.startsWith("ST-LEGACY-") ? reason(row.discrepancy_reason) : "",
        row.notes || row.session_notes || ""] })) }
    ]
  });
}

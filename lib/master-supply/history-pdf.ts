import "server-only";

import type { SupplySnapshot, SupplyDistribution } from "./data";
import { distributionTimestamp } from "./history-filters";
import { renderGreenChoiceReport } from "@/lib/pdf/report-template";

type ExportFilters = { search: string; storeId: string; status: string; from: string; to: string };
const dateTime = (value: string) => new Intl.DateTimeFormat("en-ZA", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Johannesburg" }).format(new Date(value));

export async function buildSupplyHistoryPdf(rows: SupplyDistribution[], snapshot: SupplySnapshot, filters?: ExportFilters, generatedAt = new Date()) {
  const stores = new Map(snapshot.stores.map(store => [store.id, store]));
  const products = new Map(snapshot.products.map(product => [product.id, product]));
  const requests = new Map(snapshot.requests.map(request => [request.id, request]));
  const period = filters?.from || filters?.to ? `${filters.from || "Start"} to ${filters.to || "Present"}` : "All history";
  return renderGreenChoiceReport({
    title: "Supply Distribution History",
    storeName: filters?.storeId ? stores.get(filters.storeId)?.name ?? "Selected store" : "All franchise stores",
    period, generatedAt,
    filters: [
      `Status: ${filters?.status || "All"}`,
      ...(filters?.search ? [`Search: ${filters.search}`] : []),
      ...(filters?.storeId ? [`Store: ${stores.get(filters.storeId)?.name ?? filters.storeId}`] : [])
    ],
    metrics: [
      { label: "Distributions", value: String(rows.length) },
      { label: "Stores", value: String(new Set(rows.map(row => row.store_id)).size) },
      { label: "Units sent", value: rows.flatMap(row => row.master_supply_distribution_items).reduce((sum, item) => sum + Number(item.quantity), 0).toLocaleString("en-ZA") },
      { label: "Units received", value: rows.flatMap(row => row.master_supply_distribution_items).reduce((sum, item) => sum + Number(item.received_quantity ?? 0), 0).toLocaleString("en-ZA") }
    ],
    sections: [
      { title: "Distributions", columns: [
        { label: "Date & time", weight: 1.15 }, { label: "Store / location", weight: 1.45 },
        { label: "Status", weight: 0.75, status: true }, { label: "Method", weight: 0.85 },
        { label: "Distributed by", weight: 1.15 }, { label: "Received by", weight: 1.15 },
        { label: "Request", weight: 1.05 }, { label: "Notes", weight: 1.5 }
      ], rows: rows.map(row => {
        const store = stores.get(row.store_id);
        return { cells: [dateTime(distributionTimestamp(row)), [store?.name ?? "Store", store?.city, store?.province].filter(Boolean).join(" / "),
          row.status, row.delivery_method, snapshot.names[row.distributed_by] ?? "Franchise Admin",
          row.received_by ? snapshot.names[row.received_by] ?? "Store Manager" : "-",
          row.request_id ? requests.get(row.request_id)?.id ?? row.request_id : "No request", row.notes || "-" ] };
      }), emptyMessage: "No distributions match the selected filters." },
      { title: "Distribution items", columns: [
        { label: "Date & time", weight: 1.1 }, { label: "Store", weight: 1.25 },
        { label: "Product", weight: 2.7 }, { label: "Sent", weight: 0.65, align: "right" },
        { label: "Received", weight: 0.75, align: "right" }
      ], rows: rows.flatMap(row => row.master_supply_distribution_items.map(item => ({ cells: [
        dateTime(distributionTimestamp(row)), stores.get(row.store_id)?.name ?? "Store",
        products.get(item.product_id)?.name ?? "Product", item.quantity, item.received_quantity ?? "-"
      ] }))) }
    ]
  });
}

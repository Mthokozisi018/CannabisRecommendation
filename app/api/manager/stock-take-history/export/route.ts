import type { NextRequest } from "next/server";
import { buildStockTakeHistoryPdf } from "@/lib/manager/stock-take-history-pdf";
import { requireActiveManagerDashboardSession } from "@/lib/dashboard-session";
import ExcelJS from "exceljs";
import { searchManagerStockTakeHistory, stockTakeHistoryFiltersSchema, type StockTakeHistoryRow } from "@/lib/manager/stock-take-history";

export const dynamic = "force-dynamic";

const headings = ["Date & Time", "Product", "Category", "Packaging", "Location", "Previous Stock",
  "Counted Stock", "Difference", "Status", "Counted By", "Reason", "Discrepancy Reason", "Historical Reason", "Notes", "Loss Value"];

function time(value: string) {
  return new Intl.DateTimeFormat("en-ZA", { timeZone: "Africa/Johannesburg", dateStyle: "medium", timeStyle: "short" }).format(new Date(value));
}
function values(row: StockTakeHistoryRow) {
  const unit = row.unit_snapshot;
  return [time(row.completed_at), row.product_name_snapshot, row.category_snapshot,
    row.package_size_grams_snapshot != null ? `${Number(row.package_size_grams_snapshot)}g` : row.category_snapshot === "Flower" ? "Loose grams" : "",
    row.location, `${row.previous_quantity} ${unit}`, `${row.counted_quantity} ${unit}`,
    `${row.difference > 0 ? "+" : ""}${row.difference} ${unit}`,
    row.difference < 0 ? "Loss" : row.difference > 0 ? "Gain" : "No Change",
    row.actor_name_snapshot, row.session_reason || "Reason not recorded.",
    row.reference.startsWith("ST-LEGACY-") ? "Reason not recorded." : row.discrepancy_reason || "Reason not recorded.",
    row.reference.startsWith("ST-LEGACY-") ? row.discrepancy_reason || "Reason not recorded." : "",
    row.notes || row.session_notes || "",
    row.loss_value == null ? "" : Number(row.loss_value).toFixed(2)];
}
function safeCell(value: string) {
  const safe = /^[\s]*[=+@\-\t\r]/.test(value) ? `'${value}` : value;
  return `"${safe.replaceAll('"', '""')}"`;
}

async function exportRows(input: unknown) {
  const filters = stockTakeHistoryFiltersSchema.parse(input);
  const result = await searchManagerStockTakeHistory({ ...filters, page: 1, pageSize: 100 });
  const rows = [...result.rows];
  const pages = Math.ceil(result.summary.products_counted / 100);
  for (let page = 2; page <= pages; page += 1) {
    const next = await searchManagerStockTakeHistory({ ...filters, page, pageSize: 100 });
    rows.push(...next.rows);
  }
  return { rows, summary: result.summary, filters };
}

export async function GET(request: NextRequest) {
  try {
    const format = request.nextUrl.searchParams.get("format");
    if (format !== "csv" && format !== "xlsx" && format !== "pdf") {
      return new Response("Unsupported export format.", { status: 400 });
    }
    const { rows, summary, filters } = await exportRows(Object.fromEntries(request.nextUrl.searchParams));
    let bytes: Uint8Array<ArrayBufferLike>;
    let type: string;
    if (format === "csv") {
      const content = [headings, ...rows.map(values)].map(row => row.map(safeCell).join(",")).join("\r\n");
      bytes = new TextEncoder().encode(`\ufeff${content}`);
      type = "text/csv; charset=utf-8";
    } else if (format === "xlsx") {
      const workbook = new ExcelJS.Workbook();
      const sheet = workbook.addWorksheet("Stock Taking History");
      sheet.addRow(headings);
      rows.forEach(row => sheet.addRow(values(row).map(value => /^[\s]*[=+@\-\t\r]/.test(value) ? `'${value}` : value)));
      sheet.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
      sheet.getRow(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0B5B35" } };
      sheet.columns.forEach(column => { column.width = 22; });
      bytes = new Uint8Array(await workbook.xlsx.writeBuffer());
      type = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
    } else {
      const session = await requireActiveManagerDashboardSession();
      bytes = await buildStockTakeHistoryPdf({ rows, summary, filters, storeName: session.storeName, generatedAt: new Date() });
      type = "application/pdf";
    }
    return new Response(Uint8Array.from(bytes).buffer, { headers: {
      "Content-Type": type, "Content-Disposition": `attachment; filename="stock-taking-history.${format}"`,
      "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff"
    } });
  } catch {
    return new Response("Stock-taking history export is unavailable.", { status: 403, headers: { "Cache-Control": "no-store" } });
  }
}

import type { NextRequest } from "next/server";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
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
  return rows;
}

async function pdfReport(rows: StockTakeHistoryRow[]) {
  const pdf = await PDFDocument.create();
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const width = 842; const height = 595; const margin = 38;
  let page = pdf.addPage([width, height]); let y = height - 45;
  const ascii = (value: string) => value.normalize("NFKD").replace(/[^\x20-\x7E]/g, "?");
  const draw = (value: string, size = 9, strong = false, color = rgb(0.12, 0.2, 0.14)) => {
    page.drawText(ascii(value).slice(0, 145), { x: margin, y, size, font: strong ? bold : regular, color });
    y -= size + 7;
  };
  const nextPage = () => { page = pdf.addPage([width, height]); y = height - 40; };
  draw("GreenChoice - Stock Taking History", 18, true);
  draw(`Exported ${time(new Date().toISOString())} | ${rows.length} records`, 10);
  y -= 10;
  for (const row of rows) {
    if (y < 100) nextPage();
    page.drawRectangle({ x: margin - 5, y: y - 29, width: width - margin * 2 + 10,
      height: 48, color: rgb(0.93, 0.97, 0.94) });
    draw(`${time(row.completed_at)} | ${row.product_name_snapshot} | ${row.category_snapshot} | ${values(row)[3]} | ${row.location}`, 9, true);
    draw(`Previous ${row.previous_quantity} ${row.unit_snapshot} | Counted ${row.counted_quantity} ${row.unit_snapshot} | Difference ${row.difference} ${row.unit_snapshot} | ${values(row)[8]} | ${row.actor_name_snapshot}`, 8);
    const details = values(row);
    draw(`Reason: ${details[10]} | ${row.reference.startsWith("ST-LEGACY-") ? "Historical reason" : "Discrepancy"}: ${row.reference.startsWith("ST-LEGACY-") ? details[12] : details[11]}`, 8);
    y -= 12;
  }
  return pdf.save();
}

export async function GET(request: NextRequest) {
  try {
    const format = request.nextUrl.searchParams.get("format");
    if (format !== "csv" && format !== "xlsx" && format !== "pdf") {
      return new Response("Unsupported export format.", { status: 400 });
    }
    const rows = await exportRows(Object.fromEntries(request.nextUrl.searchParams));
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
      bytes = await pdfReport(rows);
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

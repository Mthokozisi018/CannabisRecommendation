import type { StockTakeHistoryResult } from "@/lib/manager/stock-take-history";
import { renderGreenChoiceReportCore, reportMoney } from "@/lib/pdf/report-template-core";

function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a"); anchor.href = url; anchor.download = name; anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function exportDemoStockHistory(result: StockTakeHistoryResult, format: "csv" | "xlsx" | "pdf") {
  const rows = [["Date", "Product", "Category", "Location", "Previous", "Counted", "Difference", "Reason"],
    ...result.rows.map(row => [row.completed_at, row.product_name_snapshot, row.category_snapshot, row.location,
      row.previous_quantity, row.counted_quantity, row.difference, row.discrepancy_reason ?? ""] )];
  const name = `greenchoice-demo-stock-taking-history-${new Date().toISOString().slice(0, 10)}`;
  if (format === "csv") {
    download(new Blob(["\uFEFF", rows.map(row => row.map(value => `"${String(value).replaceAll('"', '""')}"`).join(",")).join("\r\n")], { type: "text/csv;charset=utf-8" }), `${name}.csv`);
    return;
  }
  if (format === "xlsx") {
    const ExcelJS = (await import("exceljs")).default;
    const workbook = new ExcelJS.Workbook(); const sheet = workbook.addWorksheet("Stock Taking History");
    rows.forEach(row => sheet.addRow(row)); sheet.getRow(1).font = { bold: true }; sheet.columns.forEach(column => { column.width = 22; });
    download(new Blob([await workbook.xlsx.writeBuffer() as BlobPart], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }), `${name}.xlsx`);
    return;
  }
  const logo = await fetch("/branding/greenchoice-logo.png");
  const pdf = await renderGreenChoiceReportCore({ title: "Stock Taking History", storeName: "GreenChoice Demo Store", period: "Selected demonstration records", generatedAt: new Date(),
    metrics: [{ label: "Stock counts", value: String(result.summary.total_stock_takes) }, { label: "Stock losses", value: String(result.summary.stock_losses) }, { label: "Stock gains", value: String(result.summary.stock_gains) }, { label: "Estimated loss value", value: reportMoney(result.summary.inventory_loss_value) }],
    sections: [{ title: "Physical counts", columns: rows[0].map(label => ({ label: String(label), weight: label === "Product" ? 1.7 : 1 })), rows: rows.slice(1).map(row => ({ cells: row })) }] }, new Uint8Array(await logo.arrayBuffer()));
  download(new Blob([new Uint8Array(pdf)], { type: "application/pdf" }), `${name}.pdf`);
}

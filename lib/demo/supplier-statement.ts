import type { POSReceipt } from "@/lib/pos-receipt";
import type { ReceptionistProduct } from "@/lib/receptionist/products";
import type { SupplierPaymentRow, SupplierSoldRow } from "@/lib/manager/supplier-dashboard";
import { buildSupplierStatementDefinition } from "@/lib/manager/supplier-statement-definition";
import { renderGreenChoiceReportCore } from "@/lib/pdf/report-template-core";
import { allSoldRows, demoSupplierOverview, demoSupplierReceived, type DemoSupplierLedger } from "@/lib/demo/supplier-data";

function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a"); anchor.href = url; anchor.download = name; anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export async function exportDemoSupplierStatement(ledger: DemoSupplierLedger, supplierId: string, products: ReceptionistProduct[], receipts: POSReceipt[], format: "pdf" | "xlsx" | "csv", startDate: string, endDate: string) {
  const overview = demoSupplierOverview(ledger, supplierId, products, receipts);
  const own = ledger.suppliers.find((item) => item.profile.id === supplierId)!;
  const ownProducts = new Set(own.profile.products.map((item) => item.id));
  const received = demoSupplierReceived(ledger, supplierId, products, receipts).filter((row) => row.received_at.slice(0, 10) >= startDate && row.received_at.slice(0, 10) <= endDate);
  const sold = allSoldRows(ledger, products, receipts).filter((row) => products.some((product) => ownProducts.has(product.id) && product.name === row.product_name && product.categoryName === row.category) && row.sold_at.slice(0, 10) >= startDate && row.sold_at.slice(0, 10) <= endDate);
  const soldIds = new Set(sold.map((row) => row.id));
  const payments: SupplierPaymentRow[] = ledger.payments.filter((payment) => payment.payment_date >= startDate && payment.payment_date <= endDate && payment.allocationIds.some((id) => soldIds.has(id))).map((payment) => ({ ...payment, sales: sold.filter((row) => payment.allocationIds.includes(row.id)).map((row) => ({ allocation_id: row.id, sale_id: row.sale_id, sold_at: row.sold_at, product_name: row.product_name, image_url: row.image_url, category: row.category, package_size_grams: row.package_size_grams, quantity: row.quantity, unit: row.unit, supplier_unit_cost: row.supplier_unit_cost, selling_price: row.selling_price, net_liability: row.net_liability, allocated_payment: row.allocated_payment, payment_amount: payment.amount, payment_status: row.payment_status })) }));
  const allOwnSold = allSoldRows(ledger, products, receipts).filter((row) => products.some((product) => ownProducts.has(product.id) && product.name === row.product_name && product.categoryName === row.category));
  const openingBalance = allOwnSold.filter((row) => row.sold_at.slice(0, 10) < startDate).reduce((sum, row) => sum + row.net_liability - row.allocated_payment, 0);
  const consignmentSold = sold.reduce((sum, row) => sum + row.net_liability, 0);
  const paid = payments.reduce((sum, row) => sum + row.amount, 0);
  const summary = { openingBalance, closingBalance: openingBalance + consignmentSold - paid, consignmentSold, stockReceived: received.reduce((sum, row) => sum + row.line_total, 0), payments: paid, adjustments: 0, adjustmentRows: [] };
  const baseName = `greenchoice-demo-supplier-${supplierId}-${startDate}-${endDate}`;
  if (format === "pdf") {
    const response = await fetch("/branding/greenchoice-logo.png");
    if (!response.ok) throw new Error("Supplier statement logo unavailable");
    const bytes = await renderGreenChoiceReportCore(buildSupplierStatementDefinition({ supplier: overview.supplier, storeName: "GreenChoice Demo Store", startDate, endDate, summary, received, sold, payments, generatedAt: new Date() }), new Uint8Array(await response.arrayBuffer()));
    download(new Blob([new Uint8Array(bytes)], { type: "application/pdf" }), `${baseName}.pdf`);
    return;
  }
  const rows = [
    ["Type", "Date", "Product or reference", "Quantity", "Amount (ZAR)"],
    ...received.map((row) => ["Stock received", row.received_at.slice(0, 10), row.product_name, row.quantity, row.line_total]),
    ...sold.map((row: SupplierSoldRow) => ["Stock sold", row.sold_at.slice(0, 10), row.product_name, row.quantity, row.net_liability]),
    ...payments.map((row) => ["Supplier payment", row.payment_date, row.payment_reference || row.id, "", -row.amount])
  ];
  if (format === "csv") {
    const csv = rows.map((row) => row.map((value) => `"${String(value).replaceAll('"', '""')}"`).join(",")).join("\r\n");
    download(new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }), `${baseName}.csv`);
    return;
  }
  const ExcelJS = (await import("exceljs")).default;
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("Supplier Statement");
  rows.forEach((row) => sheet.addRow(row));
  sheet.getRow(1).font = { bold: true };
  sheet.columns.forEach((column) => { column.width = 24; });
  const bytes = await workbook.xlsx.writeBuffer();
  download(new Blob([bytes as BlobPart], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }), `${baseName}.xlsx`);
}

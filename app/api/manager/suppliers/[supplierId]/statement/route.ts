import type { NextRequest } from "next/server";
import ExcelJS from "exceljs";
import { buildSupplierStatementPdf } from "@/lib/manager/supplier-statement-pdf";
import { z } from "zod";
import { requireActiveManagerDashboardSession } from "@/lib/dashboard-session";
import {
  getSupplierOverview, getSupplierStatementTotals, getSupplierTab,
  type SupplierOverview, type SupplierPaymentRow, type SupplierReceivedRow, type SupplierSoldRow, type SupplierTab
} from "@/lib/manager/supplier-dashboard";

export const dynamic = "force-dynamic";
const dateRange = z.object({
  startDate: z.iso.date(), endDate: z.iso.date()
}).refine(value => value.startDate<=value.endDate, "Invalid date range");
type Line = string[];
function safe(value: string) {
  return /^[\s]*[=+@\-\t\r]/.test(value) ? `'${value}` : value;
}
async function allRows(supplierId: string, tab: SupplierTab, startDate: string, endDate: string) {
  const first = await getSupplierTab(supplierId, tab, { startDate, endDate, page: 1, pageSize: 100 });
  const rows = [...first.rows];
  const pages = Math.ceil(first.total/100);
  for (let page=2; page<=pages; page+=5) {
    const batch = await Promise.all(Array.from({ length: Math.min(5,pages-page+1) }, (_, index) =>
      getSupplierTab(supplierId, tab, { startDate, endDate, page: page+index, pageSize: 100 })));
    batch.forEach(result => rows.push(...result.rows));
  }
  return rows;
}
function statementLines(supplier: SupplierOverview["supplier"], startDate: string, endDate: string,
  summary: Awaited<ReturnType<typeof getSupplierStatementTotals>>,
  sold: SupplierSoldRow[], received: SupplierReceivedRow[], payments: SupplierPaymentRow[]): Line[] {
  const lines: Line[] = [
    ["GreenChoice Supplier Statement"],
    ["Supplier",supplier.name], ["Phone",supplier.phone || "Not provided"],
    ["Email",supplier.email || "Not provided"],
    ["Period",`${startDate} to ${endDate}`],
    ["Opening outstanding balance (ZAR)",String(summary.openingBalance)],
    ["Stock received (ZAR)",String(summary.stockReceived)],
    ["Consignment stock sold at supplier cost (ZAR)",String(summary.consignmentSold)],
    ["Liability adjustments and refunds (ZAR)",String(summary.adjustments)],
    ["Net supplier payments (ZAR)",String(summary.payments)],
    ["Closing outstanding balance (ZAR)",String(summary.closingBalance)], [],
    ["Stock Received"],["Date","Product","Category","Packaging","Quantity","Supply Type","Unit Cost (ZAR)","Total Cost (ZAR)"]
  ];
  received.forEach(row => lines.push([row.received_at,row.product_name,row.category,
    row.package_size_grams==null ? row.category==="Flower" ? "Loose grams" : "Individual unit" : `${Number(row.package_size_grams)}g`,
    String(row.quantity),row.supply_type,String(row.unit_cost),String(row.line_total)]));
  lines.push([],["Consignment Stock Sold"],["Date","Product","Quantity","Supplier Unit Cost (ZAR)","Supplier Liability (ZAR)","Sale ID"]);
  sold.filter(row => row.supply_type==="consignment").forEach(row => lines.push([
    row.sold_at,row.product_name,String(row.quantity),String(row.supplier_unit_cost),
    String(row.supplier_amount),row.sale_id
  ]));
  lines.push([],["Adjustments and Reversals"],["Date","Sale ID","Amount (ZAR)","Reason"]);
  summary.adjustmentRows.forEach(row => lines.push([row.date,row.saleId,String(row.amount),row.reason]));
  lines.push([],["Supplier Payments"],["Recorded At","Payment Date","Associated Products","Sale IDs","Amount (ZAR)","Method","Reference","Type","Recorded By","Remaining Balance (ZAR)"]);
  payments.forEach(row => lines.push([row.created_at,row.payment_date,
    [...new Set((row.sales ?? []).map(sale=>sale.product_name))].join("; "),
    [...new Set((row.sales ?? []).map(sale=>sale.sale_id))].join("; "),
    String(row.entry_kind==="reversal" ? -row.amount : row.amount),
    row.payment_method,row.payment_reference||"",row.entry_kind,row.recorded_by,
    row.remaining_balance == null ? "" : String(row.remaining_balance)]));
  return lines;
}
export async function GET(request: NextRequest, context: { params: Promise<{ supplierId: string }> }) {
  try {
    const { supplierId } = await context.params;
    const format=request.nextUrl.searchParams.get("format");
    if (format!=="csv" && format!=="xlsx" && format!=="pdf") return new Response("Unsupported format.",{status:400});
    const { startDate,endDate }=dateRange.parse(Object.fromEntries(request.nextUrl.searchParams));
    const [overview,summary,received,sold,payments] = await Promise.all([
      getSupplierOverview(supplierId),getSupplierStatementTotals(supplierId,startDate,endDate),
      allRows(supplierId,"received",startDate,endDate),
      allRows(supplierId,"sold",startDate,endDate),
      allRows(supplierId,"payments",startDate,endDate)
    ]);
    const lines=statementLines(overview.supplier,startDate,endDate,summary,
      sold as SupplierSoldRow[],received as SupplierReceivedRow[],payments as SupplierPaymentRow[]);
    let bytes: Uint8Array<ArrayBufferLike>,type: string;
    if (format==="csv") {
      const csv=lines.map(row=>row.map(value=>`"${safe(value).replaceAll('"','""')}"`).join(",")).join("\r\n");
      bytes=new TextEncoder().encode(`\ufeff${csv}`); type="text/csv; charset=utf-8";
    } else if (format==="xlsx") {
      const workbook=new ExcelJS.Workbook(), sheet=workbook.addWorksheet("Supplier Statement");
      lines.forEach(row=>sheet.addRow(row.map(safe)));
      sheet.columns.forEach(column=>{column.width=23;});
      sheet.getRow(1).font={bold:true,color:{argb:"FFFFFFFF"}};
      sheet.getRow(1).fill={type:"pattern",pattern:"solid",fgColor:{argb:"FF0B5B35"}};
      bytes=new Uint8Array(await workbook.xlsx.writeBuffer());
      type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
    } else {
      const session = await requireActiveManagerDashboardSession();
      bytes=await buildSupplierStatementPdf({ supplier: overview.supplier, storeName: session.storeName,
        startDate, endDate, summary, received: received as SupplierReceivedRow[], sold: sold as SupplierSoldRow[],
        payments: payments as SupplierPaymentRow[], generatedAt: new Date() }); type="application/pdf";
    }
    return new Response(Uint8Array.from(bytes).buffer,{headers:{
      "Content-Type":type,"Content-Disposition":`attachment; filename="supplier-statement-${supplierId}.${format}"`,
      "Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"
    }});
  } catch {
    return new Response("Supplier statement unavailable.",{status:403,headers:{"Cache-Control":"no-store"}});
  }
}

import "server-only";
import type { ManagerSalesReport } from "@/lib/manager/sales-overview";
import { buildManagerSalesReportDefinition } from "@/lib/manager/sales-report-definition";
import { renderGreenChoiceReport } from "@/lib/pdf/report-template";
export async function buildManagerSalesReportPdf({ report, storeName, generatedAt }: { report: ManagerSalesReport; storeName: string; generatedAt: Date }) {
  return renderGreenChoiceReport(buildManagerSalesReportDefinition({ report, storeName, generatedAt }));
}

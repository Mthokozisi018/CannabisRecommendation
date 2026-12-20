import "server-only";
import { renderGreenChoiceReport } from "@/lib/pdf/report-template";
import { buildSupplierStatementDefinition } from "@/lib/manager/supplier-statement-definition";
export function buildSupplierStatementPdf(input: Parameters<typeof buildSupplierStatementDefinition>[0]) {
  return renderGreenChoiceReport(buildSupplierStatementDefinition(input));
}

import "server-only";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { renderGreenChoiceReportCore, type ReportDefinition } from "@/lib/pdf/report-template-core";
export { reportMoney } from "@/lib/pdf/report-template-core";
export type { ReportColumn, ReportRow, ReportSection, ReportMetric, ReportDefinition } from "@/lib/pdf/report-template-core";
export async function renderGreenChoiceReport(definition: ReportDefinition): Promise<Buffer> {
  const logo = readFileSync(join(process.cwd(), "public", "branding", "greenchoice-logo.png"));
  return Buffer.from(await renderGreenChoiceReportCore(definition, logo));
}

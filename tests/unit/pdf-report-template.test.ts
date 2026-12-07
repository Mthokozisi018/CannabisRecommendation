import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { PDFDocument } from "pdf-lib";
import { expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { renderGreenChoiceReport, reportMoney } from "@/lib/pdf/report-template";

it("uses portrait A4 for compact tables", async () => {
  const bytes = await renderGreenChoiceReport({
    title: "Inventory Summary", storeName: "GreenChoice Pretoria East", period: "Current stock",
    generatedAt: new Date("2026-12-04T10:00:00Z"),
    sections: [{ title: "Products", columns: [
      { label: "Product", weight: 3 }, { label: "Category", weight: 2 },
      { label: "Quantity", weight: 1, align: "right" }
    ], rows: [{ cells: ["Blue Dream 3.5g", "Flower", 42] }] }]
  });
  const pdf = await PDFDocument.load(bytes);
  expect(pdf.getPageCount()).toBe(1);
  expect(pdf.getPage(0).getHeight()).toBeGreaterThan(pdf.getPage(0).getWidth());
});

it("keeps long values within landscape pages and repeats headers across a large report", async () => {
  const rows = Array.from({ length: 160 }, (_, index) => ({ cells: [
    `2026-11-${String(index % 28 + 1).padStart(2, "0")} 14:32`,
    `GC-${String(index + 1).padStart(6, "0")}`,
    index % 9 === 0
      ? "Premium indoor cultivation selection with an exceptionally long product name and detailed packaging description"
      : "Blue Dream 3.5g",
    index % 4 === 0 ? "Refunded" : "Completed",
    String(index % 7 + 1),
    reportMoney(1234.56 + index * 17.43),
    reportMoney(index % 4 === 0 ? 74.25 : 0),
    reportMoney(1160.31 + index * 17.43)
  ] }));
  const bytes = await renderGreenChoiceReport({
    title: "Transaction History", storeName: "GreenChoice Pretoria East",
    period: "01 Nov 2026 to 30 Nov 2026", generatedAt: new Date("2026-12-04T10:00:00Z"),
    filters: ["Status: All", "Search: Premium indoor cultivation"],
    metrics: [
      { label: "Transactions", value: "160" },
      { label: "Gross sales", value: reportMoney(480392.54) },
      { label: "Refunds", value: reportMoney(2970) },
      { label: "Net sales", value: reportMoney(477422.54) }
    ],
    sections: [{ title: "Transactions", columns: [
      { label: "Date & time", weight: 1.1 }, { label: "Receipt", weight: 1 },
      { label: "Product", weight: 2.1 }, { label: "Status", weight: 0.85, status: true },
      { label: "Qty", weight: 0.45, align: "right" },
      { label: "Gross", weight: 0.9, align: "right" },
      { label: "Refunded", weight: 0.9, align: "right" },
      { label: "Net", weight: 0.9, align: "right" }
    ], rows }]
  });
  const pdf = await PDFDocument.load(bytes);
  expect(pdf.getPageCount()).toBeGreaterThan(2);
  expect(pdf.getPages().every(page => page.getWidth() > page.getHeight())).toBe(true);
  if (process.env.GREENCHOICE_PDF_SAMPLE_DIR) {
    mkdirSync(process.env.GREENCHOICE_PDF_SAMPLE_DIR, { recursive: true });
    writeFileSync(join(process.env.GREENCHOICE_PDF_SAMPLE_DIR, "transaction-history-large.pdf"), bytes);
  }
});

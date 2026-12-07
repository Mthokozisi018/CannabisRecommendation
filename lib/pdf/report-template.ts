import "server-only";

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";

type Align = "left" | "right" | "center";
export type ReportColumn = { label: string; weight: number; align?: Align; status?: boolean };
export type ReportRow = { cells: (string | number | null | undefined)[] };
export type ReportSection = { title: string; columns: ReportColumn[]; rows: ReportRow[]; emptyMessage?: string };
export type ReportMetric = { label: string; value: string };
export type ReportDefinition = {
  title: string;
  storeName: string;
  period: string;
  generatedAt: Date;
  filters?: string[];
  metrics?: ReportMetric[];
  sections: ReportSection[];
};

const A4 = { portrait: [595.28, 841.89] as const, landscape: [841.89, 595.28] as const };
const GREEN = rgb(0.035, 0.235, 0.125);
const DARK = rgb(0.055, 0.19, 0.12);
const INK = rgb(0.105, 0.17, 0.13);
const MUTED = rgb(0.35, 0.43, 0.38);
const LINE = rgb(0.84, 0.89, 0.85);
const PALE = rgb(0.955, 0.975, 0.96);
const MARGIN = 36;
const BOTTOM = 48;

export function reportMoney(value: number) {
  return `R ${Number(value || 0).toLocaleString("en-ZA", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).replace(/\u00a0/g, " ")}`;
}

function printable(value: unknown) {
  return String(value ?? "").replace(/[\u2010-\u2015]/g, "-").replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"').normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\x20-\x7e]/g, " ").replace(/\s+/g, " ").trim();
}

function wrapped(value: unknown, font: PDFFont, size: number, width: number): string[] {
  const source = printable(value);
  if (!source) return [""];
  const lines: string[] = [];
  let current = "";
  for (const word of source.split(" ")) {
    const candidate = current ? `${current} ${word}` : word;
    if (font.widthOfTextAtSize(candidate, size) <= width) { current = candidate; continue; }
    if (current) { lines.push(current); current = ""; }
    if (font.widthOfTextAtSize(word, size) <= width) { current = word; continue; }
    let part = "";
    for (const character of word) {
      if (part && font.widthOfTextAtSize(part + character, size) > width) { lines.push(part); part = ""; }
      part += character;
    }
    current = part;
  }
  if (current) lines.push(current);
  return lines.length ? lines : [""];
}

function drawText(page: PDFPage, value: unknown, x: number, y: number, font: PDFFont, size: number, color = INK, align: Align = "left", width = 0) {
  const text = printable(value);
  const measured = font.widthOfTextAtSize(text, size);
  page.drawText(text, { x: align === "right" ? x + width - measured : align === "center" ? x + (width - measured) / 2 : x,
    y, font, size, color });
}

function statusColor(value: string) {
  if (/refund|loss|reversal|cancel|failed/i.test(value)) return { fill: rgb(0.98, 0.92, 0.91), ink: rgb(0.61, 0.16, 0.14) };
  if (/gain|received|paid|completed|active/i.test(value)) return { fill: rgb(0.89, 0.96, 0.90), ink: rgb(0.10, 0.39, 0.19) };
  return { fill: rgb(0.94, 0.95, 0.91), ink: MUTED };
}

export async function renderGreenChoiceReport(definition: ReportDefinition): Promise<Buffer> {
  const pdf = await PDFDocument.create();
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const logo = await pdf.embedPng(readFileSync(join(process.cwd(), "public", "branding", "greenchoice-logo.png")));
  const landscape = definition.sections.some(section => section.columns.length >= 7);
  const [width, height] = landscape ? A4.landscape : A4.portrait;
  const contentWidth = width - MARGIN * 2;
  let page = pdf.addPage([width, height]);
  let y = 0;

  const generated = new Intl.DateTimeFormat("en-ZA", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Johannesburg" }).format(definition.generatedAt);
  const newPage = () => {
    page = pdf.addPage([width, height]);
    page.drawRectangle({ x: 0, y: 0, width, height, color: rgb(1, 1, 1) });
    page.drawRectangle({ x: MARGIN, y: height - 92, width: 144, height: 52, color: DARK });
    const logoWidth = 128;
    page.drawImage(logo, { x: MARGIN + 8, y: height - 76, width: logoWidth, height: logoWidth * logo.height / logo.width });
    const titleX = MARGIN + 162;
    let titleSize = 20;
    const title = printable(definition.title);
    while (titleSize > 13 && bold.widthOfTextAtSize(title, titleSize) > width - MARGIN - titleX) titleSize -= 0.5;
    drawText(page, title, titleX, height - 53, bold, titleSize, DARK);
    drawText(page, definition.storeName, titleX, height - 71, regular, 9, MUTED);
    drawText(page, `Period: ${definition.period}`, titleX, height - 86, regular, 8.5, MUTED);
    drawText(page, `Generated: ${generated}`, titleX, height - 101, regular, 8, MUTED);
    page.drawLine({ start: { x: MARGIN, y: height - 116 }, end: { x: width - MARGIN, y: height - 116 }, thickness: 2, color: GREEN });
    y = height - 134;
  };
  const ensure = (needed: number) => { if (y - needed < BOTTOM) newPage(); };
  pdf.removePage(0);
  newPage();

  if (definition.filters?.length) {
    const filterLines = wrapped(`Filters: ${definition.filters.join("  |  ")}`, regular, 8, contentWidth);
    ensure(filterLines.length * 11 + 8);
    for (const line of filterLines) { drawText(page, line, MARGIN, y, regular, 8, MUTED); y -= 11; }
    y -= 6;
  }
  if (definition.metrics?.length) {
    const perRow = landscape ? 4 : 3;
    const gap = 9;
    const cardWidth = (contentWidth - gap * (perRow - 1)) / perRow;
    for (let offset = 0; offset < definition.metrics.length; offset += perRow) {
      ensure(55);
      definition.metrics.slice(offset, offset + perRow).forEach((metric, index) => {
        const x = MARGIN + index * (cardWidth + gap);
        page.drawRectangle({ x, y: y - 45, width: cardWidth, height: 48, color: PALE, borderColor: LINE, borderWidth: 0.7 });
        const label = wrapped(metric.label.toUpperCase(), bold, 7.5, cardWidth - 16)[0];
        drawText(page, label, x + 8, y - 12, bold, 7.5, MUTED);
        let valueSize = 13;
        const value = printable(metric.value);
        while (valueSize > 9 && bold.widthOfTextAtSize(value, valueSize) > cardWidth - 16) valueSize -= 0.5;
        drawText(page, value, x + 8, y - 34, bold, valueSize, DARK);
      });
      y -= 57;
    }
    y -= 3;
  }

  for (const section of definition.sections) {
    const totalWeight = section.columns.reduce((sum, column) => sum + column.weight, 0);
    const widths = section.columns.map(column => contentWidth * column.weight / totalWeight);
    const starts = widths.map((_, index) => MARGIN + widths.slice(0, index).reduce((sum, cell) => sum + cell, 0));
    const headerLines = section.columns.map((column, index) => wrapped(column.label, bold, 7.6, widths[index] - 12));
    const headerHeight = Math.max(28, Math.max(...headerLines.map(lines => lines.length)) * 9 + 12);
    const tableHeader = (continued = false) => {
      ensure(26 + headerHeight + 28);
      drawText(page, continued ? `${section.title} (continued)` : section.title, MARGIN, y, bold, 11.5, DARK);
      y -= 12;
      page.drawLine({ start: { x: MARGIN, y }, end: { x: width - MARGIN, y }, thickness: 0.6, color: LINE });
      y -= 9;
      page.drawRectangle({ x: MARGIN, y: y - headerHeight, width: contentWidth, height: headerHeight, color: DARK });
      headerLines.forEach((lines, index) => lines.forEach((line, lineIndex) =>
        drawText(page, line, starts[index] + 6, y - 12 - lineIndex * 9, bold, 7.6, rgb(1, 1, 1))));
      y -= headerHeight;
    };
    tableHeader();
    if (!section.rows.length) {
      ensure(36);
      drawText(page, section.emptyMessage ?? "No records match the selected filters.", MARGIN + 8, y - 18, regular, 9, MUTED);
      y -= 36;
    }
    section.rows.forEach((row, rowIndex) => {
      const fontSize = 8;
      const lineHeight = 10.5;
      const lines = section.columns.map((_, index) => wrapped(row.cells[index], regular, fontSize, widths[index] - 12));
      let lineOffset = 0;
      const totalLines = Math.max(...lines.map(cell => cell.length));
      while (lineOffset < totalLines) {
        const availableLines = Math.max(1, Math.floor((y - BOTTOM - 14) / lineHeight));
        if (availableLines < 2) { newPage(); tableHeader(true); continue; }
        if (totalLines - lineOffset > availableLines && totalLines - lineOffset <= Math.floor((height - 134 - BOTTOM - 14 - 26 - headerHeight - 28) / lineHeight)) {
          newPage(); tableHeader(true); continue;
        }
        const count = Math.min(totalLines - lineOffset, availableLines);
        const rowHeight = Math.max(27, count * lineHeight + 12);
        if (y - rowHeight < BOTTOM) { newPage(); tableHeader(true); continue; }
        const rowBottom = y - rowHeight;
        if (rowIndex % 2 === 1) page.drawRectangle({ x: MARGIN, y: rowBottom, width: contentWidth, height: rowHeight, color: PALE });
        section.columns.forEach((column, index) => {
          const cellLines = lines[index].slice(lineOffset, lineOffset + count);
          cellLines.forEach((line, lineIndex) => {
            const cellY = y - 13 - lineIndex * lineHeight;
            if (column.status && lineIndex === 0 && lineOffset === 0 && line) {
              const palette = statusColor(line);
              const badgeWidth = Math.min(widths[index] - 12, regular.widthOfTextAtSize(line, 7.5) + 12);
              page.drawRectangle({ x: starts[index] + 5, y: cellY - 3, width: badgeWidth, height: 15, color: palette.fill });
              drawText(page, line, starts[index] + 11, cellY + 1, bold, 7.5, palette.ink);
            } else drawText(page, line, starts[index] + 6, cellY, regular, fontSize, INK, column.align ?? "left", widths[index] - 12);
          });
        });
        page.drawLine({ start: { x: MARGIN, y: rowBottom }, end: { x: width - MARGIN, y: rowBottom }, thickness: 0.45, color: LINE });
        y = rowBottom;
        lineOffset += count;
        if (lineOffset < totalLines) { newPage(); tableHeader(true); }
      }
    });
    y -= 20;
  }

  const pages = pdf.getPages();
  pages.forEach((entry, index) => {
    entry.drawLine({ start: { x: MARGIN, y: 36 }, end: { x: width - MARGIN, y: 36 }, thickness: 0.6, color: LINE });
    drawText(entry, "Generated by GreenChoice", MARGIN, 22, regular, 8, MUTED);
    drawText(entry, generated, MARGIN, 10, regular, 7.5, MUTED);
    drawText(entry, `Page ${index + 1} of ${pages.length}`, width - MARGIN - 90, 20, bold, 8, MUTED, "right", 90);
  });
  return Buffer.from(await pdf.save());
}

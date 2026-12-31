import { PDFDocument, rgb, StandardFonts } from "pdf-lib";
import statementTemplateUrl from "@/assets/statement-of-account-template.pdf?url";
import { formatMoney, formatLongDate } from "./calc";
import {
  MAX_SOA_INVOICES,
  populatedSoaInvoices,
  soaAmountInWords,
  totalOutstanding,
} from "./statement-of-account";
import type { StatementOfAccount } from "./statement-of-account";

const ART_WIDTH = 1355;
const ART_HEIGHT = 2278;
const A4_WIDTH = 595.28;
const A4_HEIGHT = 841.89;
const DEFAULT_ROW_HEIGHT = 56.4;
const MIN_TABLE_BODY_HEIGHT = 220;
let templatePromise: Promise<Uint8Array> | null = null;

export function statementTableRowHeight(rowCount: number): number {
  if (rowCount < 1) return DEFAULT_ROW_HEIGHT;
  return Math.max(DEFAULT_ROW_HEIGHT, MIN_TABLE_BODY_HEIGHT / rowCount);
}

export function statementTableRowHeights(rowCount: number): number[] {
  const count = Math.min(Math.max(0, Math.floor(rowCount)), MAX_SOA_INVOICES);
  const populatedHeight = statementTableRowHeight(count);
  const emptyRowCount = MAX_SOA_INVOICES - count;
  const emptyRowHeight = emptyRowCount
    ? (MAX_SOA_INVOICES * DEFAULT_ROW_HEIGHT - count * populatedHeight) / emptyRowCount
    : 0;

  return Array.from({ length: MAX_SOA_INVOICES }, (_, index) =>
    index < count ? populatedHeight : emptyRowHeight,
  );
}

function templateBytes(): Promise<Uint8Array> {
  if (!templatePromise) {
    templatePromise = fetch(statementTemplateUrl)
      .then((response) => {
        if (!response.ok) throw new Error("The Statement of Account template could not be loaded.");
        return response.arrayBuffer();
      })
      .then((buffer) => new Uint8Array(buffer))
      .catch((error: unknown) => {
        templatePromise = null;
        throw error;
      });
  }
  return templatePromise;
}

export async function buildStatementOfAccountPdf(soa: StatementOfAccount): Promise<Uint8Array> {
  const template = await PDFDocument.load(await templateBytes());
  const templatePage = template.getPages()[0];
  if (!templatePage) throw new Error("The Statement of Account template has no pages.");
  const pdf = await PDFDocument.create();
  const page = pdf.addPage([A4_WIDTH, A4_HEIGHT]);
  const [background] = await pdf.embedPages([templatePage]);
  if (!background) throw new Error("The Statement of Account template could not be embedded.");
  const { width, height } = page.getSize();
  page.drawPage(background, { x: 0, y: 0, width, height });
  const scaleX = width / ART_WIDTH;
  const scaleY = height / ART_HEIGHT;
  const pxX = (value: number) => value * scaleX;
  const pxY = (value: number) => height - value * scaleY;
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const italic = await pdf.embedFont(StandardFonts.HelveticaOblique);
  const black = rgb(0.08, 0.08, 0.08);
  const yellow = rgb(1, 0.79, 0.02);

  const cover = (
    x: number,
    top: number,
    boxWidth: number,
    boxHeight: number,
    color = rgb(1, 1, 1),
  ) => {
    page.drawRectangle({
      x: pxX(x),
      y: height - (top + boxHeight) * scaleY,
      width: pxX(boxWidth),
      height: boxHeight * scaleY,
      color,
    });
  };
  const fitted = (value: string, font: typeof regular, size: number, maxWidth: number) => {
    let result = value;
    while (result.length > 1 && font.widthOfTextAtSize(result, size) > maxWidth) {
      result = `${result.slice(0, -4)}...`;
    }
    return result;
  };
  const draw = (
    value: string,
    x: number,
    top: number,
    font: typeof regular,
    pxSize: number,
    maxWidth: number,
    align: "left" | "center" | "right" = "left",
  ) => {
    const size = pxSize * scaleY;
    const text = fitted(value, font, size, pxX(maxWidth));
    const textWidth = font.widthOfTextAtSize(text, size);
    const xPosition =
      align === "center"
        ? pxX(x) + (pxX(maxWidth) - textWidth) / 2
        : align === "right"
          ? pxX(x) + pxX(maxWidth) - textWidth
          : pxX(x);
    page.drawText(text, { x: xPosition, y: pxY(top) - size, size, font, color: black });
  };

  cover(1050, 301, 270, 42);
  cover(1060, 349, 260, 42);
  draw(formatLongDate(soa.date), 1075, 308, regular, 21, 240);
  draw(soa.currency.trim().toUpperCase(), 1075, 358, regular, 21, 240);

  cover(780, 445, 545, 126);
  draw(soa.customer_name.trim(), 787, 454, bold, 31, 530);
  const addressLines = soa.customer_address
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, 2);
  addressLines.forEach((line, index) => draw(line, 787, 500 + index * 32, regular, 24, 530));

  cover(34, 619, 1291, 46, yellow);
  draw(
    soa.subject.trim() || "Request for payment processing of the below invoices",
    50,
    628,
    bold,
    27,
    1250,
  );

  const columns = [34, 148, 579, 960, 1324];
  const tableTop = 691;
  const headerHeight = 63;
  const rows = populatedSoaInvoices(soa.invoices).slice(0, MAX_SOA_INVOICES);
  const rowHeights = statementTableRowHeights(rows.length);
  const totalHeight = 59;
  const tableBodyHeight = rowHeights.reduce((sum, rowHeight) => sum + rowHeight, 0);
  const totalTop = tableTop + headerHeight + tableBodyHeight;
  const tableBottom = totalTop + totalHeight;
  cover(33, tableTop, 1292, tableBottom - tableTop + 1);

  const line = (x1: number, y1: number, x2: number, y2: number, strokeWidth = 2) => {
    page.drawLine({
      start: { x: pxX(x1), y: pxY(y1) },
      end: { x: pxX(x2), y: pxY(y2) },
      thickness: strokeWidth * scaleY,
      color: black,
    });
  };
  const tableText = (
    value: string,
    col: number,
    top: number,
    rowWidth: number,
    font = bold,
    size = 25,
  ) => {
    draw(value, columns[col]! + 4, top, font, size, rowWidth - 8, "center");
  };

  cover(columns[0]!, tableTop, columns[4]! - columns[0]!, headerHeight, yellow);
  const headers = [
    "S.No.",
    "Invoice Number",
    "PO Number",
    `Invoice Amount (${soa.currency.trim().toUpperCase()})`,
  ];
  for (let index = 0; index < headers.length; index += 1) {
    tableText(
      headers[index]!,
      index,
      tableTop + 20,
      columns[index + 1]! - columns[index]!,
      bold,
      24,
    );
  }
  line(columns[0]!, tableTop, columns[4]!, tableTop);
  line(columns[0]!, tableTop + headerHeight, columns[4]!, tableTop + headerHeight);
  for (let col = 0; col < columns.length; col += 1) {
    const x = columns[col]!;
    line(x, tableTop, x, tableBottom);
  }

  let rowTop = tableTop + headerHeight;
  for (let index = 0; index < rowHeights.length; index += 1) {
    const rowHeight = rowHeights[index]!;
    if (index < rows.length) {
      const invoice = rows[index]!;
      const baseline = rowTop + (rowHeight - 23) / 2;
      tableText(String(index + 1), 0, baseline, columns[1]! - columns[0]!, regular, 24);
      tableText(invoice.invoice_number.trim(), 1, baseline, columns[2]! - columns[1]!, regular, 23);
      tableText(invoice.po_number.trim(), 2, baseline, columns[3]! - columns[2]!, regular, 23);
      draw(
        formatMoney(invoice.amount),
        columns[3]! + 5,
        baseline,
        regular,
        23,
        columns[4]! - columns[3]! - 20,
        "right",
      );
    }
    rowTop += rowHeight;
    line(columns[0]!, rowTop, columns[4]!, rowTop);
  }

  cover(columns[0]!, totalTop, columns[4]! - columns[0]!, totalHeight, yellow);
  line(columns[0]!, totalTop, columns[4]!, totalTop);
  line(columns[0]!, tableBottom, columns[4]!, tableBottom);
  draw(
    `Total Outstanding Amount (${soa.currency.trim().toUpperCase()})`,
    columns[1]!,
    totalTop + 16,
    bold,
    23,
    columns[3]! - columns[1]! - 12,
    "right",
  );
  draw(
    formatMoney(totalOutstanding(soa.invoices)),
    columns[3]! + 5,
    totalTop + 16,
    bold,
    24,
    columns[4]! - columns[3]! - 20,
    "right",
  );

  cover(34, 1686, 1291, 112);
  page.drawRectangle({
    x: pxX(34),
    y: height - 1798 * scaleY,
    width: pxX(1291),
    height: 112 * scaleY,
    borderColor: yellow,
    borderWidth: 3 * scaleY,
  });
  draw(soaAmountInWords(totalOutstanding(soa.invoices), soa.currency), 50, 1707, italic, 23, 1250);
  draw(soa.payment_note.trim(), 50, 1756, regular, 22, 1250);

  return pdf.save();
}

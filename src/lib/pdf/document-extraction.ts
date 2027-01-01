import type { CustomerInfo, DocType } from "@/lib/types";

export type PdfSourceType = DocType | "customer_po" | "unknown";
export type VatSelection = "" | "true" | "false";

export interface ExtractedPdfItem {
  description: string;
  details: string;
  quantity: string;
  unit: string;
  unit_price: string;
}

export interface ExtractedPdfFields {
  customer: CustomerInfo;
  number: string;
  date: string;
  po_number: string;
  reference: string;
  quotation_ref: string;
  delivery_address: string;
  project_info: string;
  discount: string;
  vat_enabled: VatSelection;
  vat_rate: string;
  payment_terms: string;
  terms: string;
  notes: string;
  validity: string;
}

export interface PdfDocumentExtraction {
  sourceType: PdfSourceType;
  targetType: DocType | null;
  fields: ExtractedPdfFields;
  items: ExtractedPdfItem[];
  uncertainties: string[];
}

const EMPTY_CUSTOMER: CustomerInfo = {
  company_name: "",
  contact_person: "",
  address: "",
  email: "",
  phone: "",
  trn: "",
};

const EMPTY_FIELDS: ExtractedPdfFields = {
  customer: EMPTY_CUSTOMER,
  number: "",
  date: "",
  po_number: "",
  reference: "",
  quotation_ref: "",
  delivery_address: "",
  project_info: "",
  discount: "",
  vat_enabled: "",
  vat_rate: "",
  payment_terms: "",
  terms: "",
  notes: "",
  validity: "",
};

const FOOTER_START =
  /^(?:sub\s*total|subtotal|discount|vat|tax|grand total|total amount|terms\b|payment terms\b|notes?\b|remarks?\b|bank details\b)/i;

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function getLabeledValue(lines: string[], aliases: string[]): string {
  const alternatives = [...aliases]
    .sort((a, b) => b.length - a.length)
    .map(escapeRegex)
    .join("|");
  const valuePattern = new RegExp(`^\\s*(?:${alternatives})(?:\\s*[:#-]\\s*|\\s+)(.*?)\\s*$`, "i");
  const emptyPattern = new RegExp(`^\\s*(?:${alternatives})\\s*[:#-]?\\s*$`, "i");

  for (let index = 0; index < lines.length; index++) {
    const line = lines[index]!;
    if (/^(?:customer\s+)?(?:purchase order|p\.?o\.?\s+confirmation)\b/i.test(line)) continue;
    const match = valuePattern.exec(line);
    if (match?.[1]?.trim()) {
      if (aliases.includes("no") && /^\s*no\s+/i.test(line) && !/^\s*no\s*[:#-]/i.test(line)) {
        continue;
      }
      return match[1].trim();
    }
    if (emptyPattern.test(line)) {
      if (aliases.includes("no") && /^\s*no\s*$/i.test(line)) continue;
      const next = lines[index + 1]?.trim();
      if (next && !/^[\w /.-]{1,32}\s*[:#]\s*/.test(next)) return next;
    }
  }
  return "";
}

function parseIsoDate(value: string): { date: string; ambiguous: boolean } {
  const input = value.trim();
  let year = 0;
  let month = 0;
  let day = 0;
  let ambiguous = false;
  let match = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(input);
  if (match) {
    year = Number(match[1]);
    month = Number(match[2]);
    day = Number(match[3]);
  } else if ((match = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/.exec(input))) {
    const first = Number(match[1]);
    const second = Number(match[2]);
    year = Number(match[3]);
    if (first <= 12 && second <= 12) {
      ambiguous = true;
      return { date: "", ambiguous };
    }
    day = first > 12 ? first : second;
    month = first > 12 ? second : first;
  } else {
    const monthMatch = /^(\d{1,2})\s+([a-z]+)[,\s-]+(\d{4})$/i.exec(input);
    if (!monthMatch) return { date: "", ambiguous: false };
    const monthNames = [
      "jan",
      "feb",
      "mar",
      "apr",
      "may",
      "jun",
      "jul",
      "aug",
      "sep",
      "oct",
      "nov",
      "dec",
    ];
    const nameIndex = monthNames.findIndex((name) => monthMatch[2]!.toLowerCase().startsWith(name));
    if (nameIndex < 0) return { date: "", ambiguous: false };
    day = Number(monthMatch[1]);
    month = nameIndex + 1;
    year = Number(monthMatch[3]);
  }

  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    !year ||
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return { date: "", ambiguous: false };
  }
  return {
    date: `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`,
    ambiguous,
  };
}

function detectSourceType(lines: string[]): PdfSourceType {
  const top = lines.slice(0, 14).join(" ").toLowerCase();
  const purchaseOrderTitle = lines
    .slice(0, 3)
    .some((line) =>
      /^(?:(?:customer\s+)?purchase\s+order|customer\s+p\.?o\.?|p\.?o\.?\s+confirmation|po\s+confirmation)\b/i.test(
        line,
      ),
    );
  if (purchaseOrderTitle) return "customer_po";
  if (/\b(?:tax\s+invoice|invoice)\b/.test(top)) return "tax_invoice";
  if (/\b(?:delivery\s+note|delivery\s+order)\b/.test(top)) return "delivery_note";
  if (/\b(?:quotation|quote)\b/.test(top)) return "quotation";
  if (
    /\b(?:purchase\s+order|customer\s+p\.?o\.?|p\.?o\.?\s+confirmation)\b/.test(top) ||
    /^\s*(?:p\.?o\.?|po)\s*(?:no|number|confirmation)\b/im.test(top)
  ) {
    return "customer_po";
  }
  return "unknown";
}

function getNumericMatches(line: string): { value: string; index: number; end: number }[] {
  const matches: { value: string; index: number; end: number }[] = [];
  const pattern = /(?:^|\s)(-?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?)(?=\s|$)/g;
  for (const match of line.matchAll(pattern)) {
    const value = match[1]!;
    const leadingSpace = match[0].length - value.length;
    const index = match.index! + leadingSpace;
    matches.push({ value, index, end: index + value.length });
  }
  return matches;
}

function normalizeTableHeader(cell: string): string {
  return cell.trim().toLowerCase().replace(/[.:]/g, "").replace(/\s+/g, " ");
}

function headerKind(
  cell: string,
): "description" | "details" | "quantity" | "unit" | "price" | null {
  const value = normalizeTableHeader(cell);
  if (/^(?:description|item description|product description|product|item)$/.test(value))
    return "description";
  if (/^(?:details|specification|specifications)$/.test(value)) return "details";
  if (/^(?:qty|quantity|q'ty)$/.test(value)) return "quantity";
  if (/^(?:unit|uom|u\/m)$/.test(value)) return "unit";
  if (/^(?:unit price|unit rate|rate|price)$/.test(value)) return "price";
  return null;
}

function parseTableRow(
  line: string,
  header: {
    index: number;
    cells: string[];
    delimiter: string | null;
    hasPrice: boolean;
    hasAmount: boolean;
  },
  uncertainties: string[],
): ExtractedPdfItem | null {
  const blankItem: ExtractedPdfItem = {
    description: "",
    details: "",
    quantity: "1",
    unit: "Nos.",
    unit_price: "",
  };
  const { cells: headerCells, delimiter } = header;

  if (delimiter) {
    const values = line.split(delimiter).map((cell) => cell.trim());
    const indexes = new Map<string, number>();
    headerCells.forEach((cell, index) => {
      const kind = headerKind(cell);
      if (!kind) return;
      const currentIndex = indexes.get(kind);
      const currentCell =
        currentIndex === undefined ? "" : normalizeTableHeader(headerCells[currentIndex]!);
      if (
        currentIndex === undefined ||
        (kind === "description" &&
          /^(?:item|product)$/.test(currentCell) &&
          /description/.test(normalizeTableHeader(cell)))
      ) {
        indexes.set(kind, index);
      }
    });
    const description = values[indexes.get("description") ?? -1] ?? "";
    if (!description || indexes.get("quantity") === undefined) return null;
    const item = { ...blankItem, description };
    const detailsIndex = indexes.get("details");
    const quantityIndex = indexes.get("quantity");
    const unitIndex = indexes.get("unit");
    const priceIndex = indexes.get("price");
    if (detailsIndex !== undefined) item.details = values[detailsIndex] ?? "";
    if (quantityIndex !== undefined && values[quantityIndex])
      item.quantity = values[quantityIndex]!;
    else
      uncertainties.push(
        "An item quantity was missing; the existing template default will be used.",
      );
    if (unitIndex !== undefined && values[unitIndex]) item.unit = values[unitIndex]!;
    else if (unitIndex !== undefined)
      uncertainties.push("An item unit was missing; the existing template default will be used.");
    if (priceIndex !== undefined) {
      item.unit_price = values[priceIndex] ?? "";
      if (!item.unit_price)
        uncertainties.push(
          "An item unit price was missing; the existing template default will be used.",
        );
    }
    return item;
  }

  const numbers = getNumericMatches(line);
  if (numbers.length === 0) return null;
  const quantityHeader =
    headerCells.some((cell) => headerKind(cell) === "quantity") ||
    /\b(?:qty|quantity)\b/i.test(headerCells.join(" "));
  if (!quantityHeader) return null;

  const item = { ...blankItem };
  if (header.hasPrice) {
    if (header.hasAmount && numbers.length >= 3) {
      const quantity = numbers[numbers.length - 3]!;
      const price = numbers[numbers.length - 2]!;
      item.description = line.slice(0, quantity.index).trim();
      item.quantity = quantity.value;
      item.unit = line.slice(quantity.end, price.index).trim() || "Nos.";
      if (!line.slice(quantity.end, price.index).trim()) {
        uncertainties.push("An item unit was missing; the existing template default will be used.");
      }
      item.unit_price = price.value;
    } else if (!header.hasAmount && numbers.length >= 2) {
      const quantity = numbers[numbers.length - 2]!;
      const price = numbers[numbers.length - 1]!;
      item.description = line.slice(0, quantity.index).trim();
      item.quantity = quantity.value;
      item.unit = line.slice(quantity.end, price.index).trim() || "Nos.";
      if (!line.slice(quantity.end, price.index).trim()) {
        uncertainties.push("An item unit was missing; the existing template default will be used.");
      }
      item.unit_price = price.value;
    } else if (header.hasAmount && numbers.length >= 2) {
      const quantity = numbers[numbers.length - 2]!;
      item.description = line.slice(0, quantity.index).trim();
      item.quantity = quantity.value;
      item.unit = line.slice(quantity.end, numbers[numbers.length - 1]!.index).trim() || "Nos.";
    }
  } else {
    const quantity = numbers[numbers.length - 1]!;
    item.description = line.slice(0, quantity.index).trim();
    item.quantity = quantity.value;
    item.unit = line.slice(quantity.end).trim() || "Nos.";
  }
  return item.description ? item : null;
}

function extractItems(lines: string[], uncertainties: string[]): ExtractedPdfItem[] {
  const headerIndex = lines.findIndex(
    (line) => /\b(?:description|item|product)\b/i.test(line) && /\b(?:qty|quantity)\b/i.test(line),
  );
  if (headerIndex < 0) {
    return [];
  }

  const headerLine = lines[headerIndex]!;
  const delimiter = headerLine.includes("|") ? "|" : headerLine.includes("\t") ? "\t" : null;
  const cells = delimiter ? headerLine.split(delimiter).map((cell) => cell.trim()) : [headerLine];
  const header = {
    index: headerIndex,
    cells,
    delimiter,
    hasPrice: /\b(?:unit\s+price|unit\s+rate|rate|price)\b/i.test(headerLine),
    hasAmount: /\b(?:amount|line\s+total|total)\b/i.test(headerLine),
  };
  const items: ExtractedPdfItem[] = [];

  for (const line of lines.slice(headerIndex + 1)) {
    if (FOOTER_START.test(line)) break;
    if (/^(?:---\s*page\s+\d+\s*---)$/i.test(line)) continue;
    const item = parseTableRow(line, header, uncertainties);
    if (item) items.push(item);
  }

  if (items.length === 0)
    uncertainties.push("The item table was recognized, but no item rows could be read reliably.");
  if (header.hasPrice && items.some((item) => !item.unit_price)) {
    uncertainties.push(
      "One or more unit prices were not clear; template defaults will be kept for those prices.",
    );
  }
  return items;
}

function getPurchaseOrderNumber(lines: string[]): string {
  for (const line of lines) {
    const match =
      /\b(?:purchase\s+order|p\.?\s*o\.?)\s*(?:no\.?|number)\s*[:#-]?\s*([A-Z0-9][A-Z0-9/-]*)\b/i.exec(
        line,
      );
    if (match?.[1]) return match[1];
  }
  return "";
}

function getPurchaseOrderBillTo(lines: string[]): Partial<CustomerInfo> | null {
  const billToHeader = lines.findIndex((line) =>
    /\bbill\s+to\s+(?:location|company|address)\b/i.test(line),
  );
  if (billToHeader < 0) return null;

  const trnIndex = lines.findIndex(
    (line, index) => index > billToHeader && /^\s*TRN\s*[:#-]/i.test(line),
  );
  if (trnIndex < 0) return null;

  const companySuffix =
    /^(.*?\b(?:L\.?L\.?C\.?|FZE|FZC|PJSC|LTD|LIMITED|INC)\b)(?:\s+(.+))?$/i;
  let companyEnd = -1;
  let companyMatch: RegExpExecArray | null = null;
  for (let index = trnIndex - 1; index > billToHeader; index--) {
    const match = companySuffix.exec(lines[index]!);
    if (match) {
      companyEnd = index;
      companyMatch = match;
      break;
    }
  }
  if (companyEnd < 0 || !companyMatch) return null;

  let companyStart = companyEnd;
  while (companyStart > billToHeader + 1) {
    const previous = lines[companyStart - 1]!;
    if (!/[A-Z]/.test(previous) || previous !== previous.toUpperCase()) break;
    companyStart--;
  }

  const trn = /\bTRN\s*[:#-]\s*([A-Z0-9-]+)/i.exec(lines[trnIndex]!)?.[1] ?? "";
  return {
    company_name: [...lines.slice(companyStart, companyEnd), companyMatch[1]!.trim()].join(" "),
    address: [companyMatch[2]?.trim(), ...lines.slice(companyEnd + 1, trnIndex)]
      .filter(Boolean)
      .join("\n"),
    trn,
  };
}

function cleanPurchaseOrderDescription(value: string): string {
  return value
    .replace(/\bLogistics\s*-\s*Stores\b/gi, " ")
    .replace(/\bLogistics\s*-\s*$/gi, " ")
    .replace(/\bCIVIL\s+PROJECT\s+WORKS\b/gi, " ")
    .replace(/^\s*Stores\s*$/gim, " ")
    .replace(/(\S)-[ \t]*\n[ \t]*(\S)/g, "$1-$2")
    .replace(/\s+/g, " ")
    .trim();
}

function extractPurchaseOrderItems(lines: string[], uncertainties: string[]): ExtractedPdfItem[] {
  const rowStarts: { index: number; serial: string; sku: string }[] = [];
  const rowStartPattern = /^\s*(\d{1,3})\s+([A-Z0-9][A-Z0-9-]{5,})\s+.*$/i;
  const repeatedPageHeaders = new Set<string>();
  lines.forEach((line, index) => {
    if (!/^page\s+\d+\s+of\s+\d+$/i.test(line)) return;
    for (let headerIndex = index + 1; headerIndex <= index + 4; headerIndex++) {
      const headerLine = lines[headerIndex];
      if (!headerLine || rowStartPattern.test(headerLine)) break;
      if (headerIndex === index + 1) {
        repeatedPageHeaders.add(headerLine);
        continue;
      }
      if (
        headerLine === headerLine.toUpperCase() &&
        /\b(?:ENGINEERING|CONTRACTING|TRADING|L\.?L\.?C\.?|LLC|FZE|FZC|PJSC|LTD|LIMITED)\b/i.test(
          headerLine,
        )
      ) {
        repeatedPageHeaders.add(headerLine);
      }
    }
  });
  lines.forEach((line, index) => {
    const match = rowStartPattern.exec(line);
    if (match) rowStarts.push({ index, serial: match[1]!, sku: match[2]! });
  });
  if (rowStarts.length === 0) return extractItems(lines, uncertainties);

  const amount = String.raw`(?:\d{1,3}(?:,\d{3})+|\d+)\.\d{2}`;
  const unitPrice = String.raw`(?:\d{1,3}(?:,\d{3})+|\d+)\.\d{3}`;
  const tailPattern = new RegExp(
    String.raw`(?:^|\s)(?<quantity>\d+(?:\.\d+)?)\s+(?<unit>[A-Za-z][A-Za-z0-9./-]*)\s+(?<unitPrice>${unitPrice})\s+${amount}(?:\s+${amount}){2,3}\s*$`,
  );

  return rowStarts.map(({ index, serial, sku }, rowIndex) => {
    const nextStart = rowStarts[rowIndex + 1]?.index ?? lines.length;
    const candidateLines = lines.slice(index, nextStart);
    const footerIndex = candidateLines.findIndex(
      (line) =>
        FOOTER_START.test(line) || /^\(?this is a computer generated purchase order\b/i.test(line),
    );
    const rowText = candidateLines
      .slice(0, footerIndex < 0 ? candidateLines.length : footerIndex)
      .filter(
        (line) =>
          !/^---\s*page\s+\d+\s*---$/i.test(line) &&
          !/^page\s+\d+\s+of\s+\d+$/i.test(line) &&
          !repeatedPageHeaders.has(line) &&
          !/^\(?this is a computer generated purchase order\b/i.test(line),
      )
      .join("\n")
      .replace(/(\d+\.\d)\s+(\d)(?=\s+[A-Za-z][A-Za-z0-9./-]*\s+\d[\d,]*\.\d{3}\b)/g, "$1$2");
    const withoutSerialAndSku = rowText.replace(
      new RegExp(`^\\s*${escapeRegex(serial)}\\s+${escapeRegex(sku)}\\s+`),
      "",
    );
    const tail = tailPattern.exec(withoutSerialAndSku);
    const description = cleanPurchaseOrderDescription(
      tail ? withoutSerialAndSku.slice(0, tail.index) : withoutSerialAndSku,
    );

    if (!tail?.groups || !description) {
      uncertainties.push(
        `PO item row ${serial} could not be read reliably; verify its description, quantity, unit and unit price.`,
      );
      return {
        description,
        details: "",
        quantity: "",
        unit: "",
        unit_price: "",
      };
    }

    return {
      description,
      details: "",
      quantity: tail.groups["quantity"]!,
      unit: tail.groups["unit"]!,
      unit_price: tail.groups["unitPrice"]!,
    };
  });
}

export function extractDocumentData(pages: string[]): PdfDocumentExtraction {
  const lines = pages
    .join("\n")
    .replace(/\r/g, "")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
  const sourceType = detectSourceType(lines);
  const uncertainties: string[] = [];
  if (sourceType === "customer_po") {
    const billTo = getPurchaseOrderBillTo(lines);
    const fallbackTrn = getLabeledValue(lines, [
      "bill to trn",
      "customer trn",
      "tax registration number",
      "vat registration number",
      "trn",
      "vat no",
    ]);
    return {
      sourceType,
      targetType: null,
      fields: {
        ...EMPTY_FIELDS,
        customer: {
          ...EMPTY_CUSTOMER,
          company_name:
            billTo?.company_name ||
            getLabeledValue(lines, [
              "bill to company name",
              "bill to company",
              "customer name",
              "company name",
              "buyer",
              "customer",
            ]),
          address:
            billTo?.address ||
            getLabeledValue(lines, [
              "bill to complete address",
              "bill to address",
              "billing address",
              "customer address",
              "address",
            ]),
          trn: billTo?.trn || fallbackTrn,
        },
        po_number:
          getPurchaseOrderNumber(lines) ||
          getLabeledValue(lines, [
            "purchase order number",
            "purchase order no",
            "customer po number",
            "customer po no",
            "p.o. number",
            "p.o. no",
            "po number",
            "po no",
            "lpo number",
            "lpo no",
          ]),
      },
      items: extractPurchaseOrderItems(lines, uncertainties),
      uncertainties: [...new Set(uncertainties)],
    };
  }

  const poNumber = getLabeledValue(lines, [
    "purchase order number",
    "purchase order no",
    "customer po number",
    "customer po no",
    "p.o. number",
    "p.o. no",
    "po number",
    "po no",
    "lpo number",
    "lpo no",
  ]);
  const rawDate = getLabeledValue(lines, [
    "document date",
    "invoice date",
    "quotation date",
    "delivery date",
    "po date",
    "order date",
    "date",
  ]);
  const parsedDate = rawDate ? parseIsoDate(rawDate) : { date: "", ambiguous: false };
  if (parsedDate.ambiguous)
    uncertainties.push(`The date "${rawDate}" is ambiguous; confirm it before generating JSON.`);
  else if (rawDate && !parsedDate.date)
    uncertainties.push(
      `The date "${rawDate}" could not be normalized; confirm it before generating JSON.`,
    );

  const documentNumber = getLabeledValue(lines, [
    "tax invoice number",
    "tax invoice no",
    "invoice number",
    "invoice no",
    "quotation number",
    "quotation no",
    "quote number",
    "quote no",
    "delivery note number",
    "delivery note no",
    "delivery order number",
    "delivery order no",
    "document number",
    "document no",
    "po confirmation number",
    "po confirmation no",
    "purchase order number",
    "purchase order no",
    "customer po number",
    "customer po no",
    "p.o. number",
    "p.o. no",
    "po number",
    "po no",
    "number",
    "no",
  ]);
  const reference = getLabeledValue(lines, [
    "reference number",
    "reference no",
    "our reference",
    "rq number",
    "rq no",
    "reference",
    "ref",
  ]);
  const vatRateMatch = /\bvat(?:\s+rate)?\s*(?:@|:)?\s*(\d+(?:\.\d+)?)\s*%/i.exec(lines.join("\n"));
  const vatStatusMatch =
    /\b(?:no\s+vat|vat\s+(?:exempt|not applicable|not charged)|vat\s*[:=]\s*0\s*%?)/i.test(
      lines.join("\n"),
    )
      ? "false"
      : vatRateMatch ||
          /\bvat\s+(?:applicable|included|exclusive|charged)\b/i.test(lines.join("\n"))
        ? "true"
        : "";

  if (sourceType === "unknown")
    uncertainties.push(
      "Source document type was not recognized confidently; verify the selected JSON target type.",
    );

  const fields: ExtractedPdfFields = {
    customer: {
      company_name: getLabeledValue(lines, [
        "customer name",
        "company name",
        "client name",
        "bill to",
        "billed to",
        "sold to",
        "buyer",
        "customer",
      ]),
      contact_person: getLabeledValue(lines, ["contact person", "attention", "attn", "contact"]),
      address: getLabeledValue(lines, [
        "customer address",
        "billing address",
        "bill to address",
        "address",
      ]),
      email: getLabeledValue(lines, ["email address", "e-mail", "email"]),
      phone: getLabeledValue(lines, ["telephone", "tel", "phone", "mobile"]),
      trn: getLabeledValue(lines, [
        "tax registration number",
        "vat registration number",
        "trn",
        "vat no",
      ]),
    },
    number: documentNumber,
    date: parsedDate.date,
    po_number: poNumber,
    reference,
    quotation_ref: getLabeledValue(lines, [
      "quotation reference",
      "quotation ref",
      "quote reference",
      "quote ref",
    ]),
    delivery_address: getLabeledValue(lines, ["delivery address", "ship to", "deliver to"]),
    project_info: getLabeledValue(lines, [
      "project information",
      "project id",
      "project no",
      "project code",
      "project",
    ]),
    discount: getLabeledValue(lines, ["discount amount", "discount"]),
    vat_enabled: vatStatusMatch,
    vat_rate: vatRateMatch?.[1] ?? "",
    payment_terms: getLabeledValue(lines, ["payment terms", "terms of payment"]),
    terms: getLabeledValue(lines, ["quotation terms", "terms and conditions", "terms"]),
    notes: getLabeledValue(lines, ["special instructions", "remarks", "notes", "note"]),
    validity: getLabeledValue(lines, ["validity", "valid until", "valid through"]),
  };

  if (!fields.reference) fields.reference = "";

  const items = extractItems(lines, uncertainties);
  if (sourceType !== "unknown") {
    const directTarget = sourceType as DocType;
    return {
      sourceType,
      targetType: directTarget,
      fields,
      items,
      uncertainties: [...new Set(uncertainties)],
    };
  }
  return {
    sourceType,
    targetType: null,
    fields,
    items,
    uncertainties: [...new Set(uncertainties)],
  };
}

export function getDocumentExtractionWarnings(extraction: PdfDocumentExtraction): string[] {
  const warnings = [...extraction.uncertainties];
  const targetType = extraction.targetType;
  if (!extraction.fields.customer.company_name)
    warnings.push("Customer/company name was not found.");
  if (extraction.sourceType !== "customer_po" && !extraction.fields.date) {
    warnings.push("A reliable document date was not found.");
  }
  if (
    extraction.sourceType === "customer_po"
      ? !extraction.fields.po_number
      : !extraction.fields.number
  ) {
    warnings.push("A reliable source document number was not found.");
  }
  if (extraction.items.length === 0) warnings.push("No item rows were extracted.");
  if (
    extraction.sourceType !== "customer_po" &&
    targetType !== "delivery_note" &&
    !extraction.fields.vat_enabled
  ) {
    warnings.push("VAT status was not clear; the template default will be used.");
  }
  if (!targetType) warnings.push("Select a JSON target document type.");
  if (
    targetType === "tax_invoice" &&
    extraction.fields.po_number &&
    extraction.fields.reference &&
    extraction.fields.po_number !== extraction.fields.reference
  ) {
    warnings.push(
      "The Tax Invoice template has one reference value; the PO number takes precedence over the separate reference.",
    );
  }
  if (targetType === "delivery_note" && extraction.fields.customer.trn) {
    warnings.push("TRN is not supported by the Delivery Note template and will be omitted.");
  }
  if (targetType && targetType !== "delivery_note" && !extraction.fields.customer.trn) {
    warnings.push("Customer TRN was not found.");
  }
  if (targetType === "delivery_note" && extraction.items.some((item) => item.unit_price)) {
    warnings.push(
      "Unit prices are not supported by the Delivery Note template and will be omitted.",
    );
  }
  if (targetType !== "tax_invoice" && extraction.fields.project_info) {
    warnings.push(
      "Project information is not supported by the selected template and will be omitted.",
    );
  }
  if (targetType !== "delivery_note" && extraction.fields.delivery_address) {
    warnings.push(
      "Delivery address is not supported by the selected template and will be omitted.",
    );
  }
  if (targetType !== "quotation" && extraction.fields.terms) {
    warnings.push(
      "Quotation terms are not supported by the selected template and will be omitted.",
    );
  }
  if (targetType === "delivery_note" && extraction.fields.payment_terms) {
    warnings.push(
      "Payment terms are not supported by the Delivery Note template and will be omitted.",
    );
  }
  if (targetType && extraction.fields.discount.includes("%")) {
    warnings.push(
      "A percentage discount cannot be represented as the template's fixed-amount discount and will be omitted.",
    );
  }
  if (targetType !== "quotation" && extraction.fields.validity) {
    warnings.push(
      "Quotation validity is not supported by the selected template and will be omitted.",
    );
  }
  if (
    targetType &&
    extraction.sourceType !== "unknown" &&
    targetType !== extraction.sourceType &&
    extraction.sourceType !== "customer_po" &&
    extraction.fields.number
  ) {
    warnings.push(
      "The source document number does not match the selected JSON type and will be left at the template default.",
    );
  }
  if (extraction.sourceType === "customer_po" && targetType && extraction.fields.number) {
    warnings.push("The PO document number will not be used as the new document number.");
  }
  if (extraction.sourceType === "customer_po" && targetType && extraction.fields.date) {
    warnings.push(
      targetType === "tax_invoice"
        ? "The PO date will not be used as the new invoice date."
        : `The PO date will not be used as the new ${targetType.replace("_", " ")} date.`,
    );
  }
  if (targetType === "tax_invoice" || targetType === "quotation") {
    if (extraction.items.some((item) => !item.unit_price)) {
      warnings.push(
        "One or more item prices are missing; the existing template default will be used.",
      );
    }
  }
  return [...new Set(warnings)];
}

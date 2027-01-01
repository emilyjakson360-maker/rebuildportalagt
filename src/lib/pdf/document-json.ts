import { blankDocument, DEFAULT_SETTINGS } from "@/lib/defaults";
import { jsonTemplate } from "@/lib/json-import";
import type { DocType, Settings } from "@/lib/types";
import type { PdfDocumentExtraction } from "./document-extraction";

function parseNonnegativeNumber(value: string): number | null {
  if (!value.trim() || value.includes("%")) return null;
  const cleaned = value
    .trim()
    .replace(/,/g, "")
    .replace(/[^\d.-]/g, "");
  if (!cleaned) return null;
  const number = Number(cleaned);
  return Number.isFinite(number) && number >= 0 ? number : null;
}

function setIfSupported(output: Record<string, unknown>, key: string, value: unknown): void {
  if (Object.prototype.hasOwnProperty.call(output, key)) output[key] = value;
}

export function buildDocumentJson(
  extraction: PdfDocumentExtraction,
  targetType: DocType | null = extraction.targetType,
  settings: Settings = DEFAULT_SETTINGS,
): Record<string, unknown> {
  if (!targetType) throw new Error("Choose a JSON target document type first.");

  const output = jsonTemplate(targetType, blankDocument(targetType, settings));
  const customerTemplate = output["customer"];
  if (
    customerTemplate &&
    typeof customerTemplate === "object" &&
    !Array.isArray(customerTemplate)
  ) {
    const customer = customerTemplate as Record<string, unknown>;
    for (const [key, value] of Object.entries(extraction.fields.customer)) {
      if (Object.prototype.hasOwnProperty.call(customer, key) && value) customer[key] = value;
    }
  }

  if (extraction.sourceType === targetType || extraction.sourceType === "unknown") {
    if (extraction.fields.number) setIfSupported(output, "number", extraction.fields.number);
    if (extraction.fields.date) setIfSupported(output, "date", extraction.fields.date);
  }

  const reference =
    extraction.fields.po_number &&
    (extraction.sourceType === "customer_po" || targetType === "tax_invoice")
      ? extraction.fields.po_number
      : extraction.fields.reference;
  if (reference) setIfSupported(output, "reference", reference);
  if (extraction.fields.quotation_ref) {
    setIfSupported(output, "quotation_ref", extraction.fields.quotation_ref);
  }
  if (extraction.fields.delivery_address) {
    setIfSupported(output, "delivery_address", extraction.fields.delivery_address);
  }
  if (extraction.fields.project_info)
    setIfSupported(output, "project_id", extraction.fields.project_info);
  if (extraction.fields.validity) setIfSupported(output, "validity", extraction.fields.validity);
  if (extraction.fields.payment_terms) {
    setIfSupported(output, "payment_terms", extraction.fields.payment_terms);
  }
  if (targetType === "quotation") {
    const quotationTerms = extraction.fields.terms || extraction.fields.payment_terms;
    if (quotationTerms) setIfSupported(output, "terms", quotationTerms);
  } else if (extraction.fields.terms) {
    setIfSupported(output, "terms", extraction.fields.terms);
  }
  if (extraction.fields.notes) setIfSupported(output, "notes", extraction.fields.notes);

  const discount = parseNonnegativeNumber(extraction.fields.discount);
  if (discount !== null) setIfSupported(output, "discount", discount);
  if (extraction.fields.vat_enabled) {
    setIfSupported(output, "vat_enabled", extraction.fields.vat_enabled === "true");
  }
  const vatRate = parseNonnegativeNumber(extraction.fields.vat_rate);
  if (vatRate !== null) setIfSupported(output, "vat_rate", vatRate);

  const templateItems = output["items"];
  if (extraction.items.length === 0) {
    output["items"] = [];
  } else if (Array.isArray(templateItems) && templateItems.length > 0) {
    const defaultItem = templateItems[0] as Record<string, unknown>;
    const allowedKeys = Object.keys(defaultItem);
    output["items"] = extraction.items.map((item) => {
      const generated: Record<string, unknown> = { ...defaultItem };
      setIfSupported(generated, "description", item.description);
      setIfSupported(generated, "details", item.details);
      setIfSupported(generated, "unit", item.unit || String(defaultItem["unit"] ?? "Nos."));
      const quantity = parseNonnegativeNumber(item.quantity);
      if (quantity !== null) setIfSupported(generated, "quantity", quantity);
      const unitPrice = parseNonnegativeNumber(item.unit_price);
      if (unitPrice !== null) setIfSupported(generated, "unit_price", unitPrice);
      return Object.fromEntries(
        Object.entries(generated).filter(([key]) => allowedKeys.includes(key)),
      );
    });
  }

  return output;
}

export function stringifyDocumentJson(
  extraction: PdfDocumentExtraction,
  targetType: DocType | null = extraction.targetType,
  settings: Settings = DEFAULT_SETTINGS,
): string {
  return JSON.stringify(buildDocumentJson(extraction, targetType, settings), null, 2);
}

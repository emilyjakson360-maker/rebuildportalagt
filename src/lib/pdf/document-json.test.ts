import { describe, expect, it } from "vitest";
import { blankDocument, DEFAULT_SETTINGS } from "@/lib/defaults";
import { importDocumentJson } from "@/lib/json-import";
import { DOC_TYPES, type DocType } from "@/lib/types";
import { extractDocumentData, getDocumentExtractionWarnings } from "./document-extraction";
import { buildDocumentJson } from "./document-json";

const sourceByType: Record<DocType, string> = {
  quotation: [
    "QUOTATION",
    "Quotation No: QT-120",
    "Date: 2026-02-26",
    "Customer Name: Example Trading",
    "Description Qty Unit Price",
    "Power cable 2 Roll 25.00",
  ].join("\n"),
  delivery_note: [
    "DELIVERY NOTE",
    "Delivery Note No: DN-120",
    "Date: 2026-02-26",
    "Customer Name: Example Trading",
    "Delivery Address: Unit 5, Sharjah",
    "Description Qty Unit",
    "Power cable 2 Roll",
  ].join("\n"),
  tax_invoice: [
    "TAX INVOICE",
    "Invoice No: INV-120",
    "Date: 2026-02-26",
    "Customer Name: Example Trading",
    "Description Qty Unit Price Amount",
    "Power cable 2 Roll 25.00 50.00",
  ].join("\n"),
};

describe("PDF extraction JSON mapping", () => {
  it.each(DOC_TYPES)("generates importer-compatible %s JSON with only template fields", (type) => {
    const extraction = extractDocumentData([sourceByType[type]]);
    const output = buildDocumentJson(extraction, type);
    const items = output["items"] as Record<string, unknown>[];

    expect(output["type"]).toBe(type);
    expect(output).not.toHaveProperty("id");
    expect(output).not.toHaveProperty("status");
    expect(output).not.toHaveProperty("totals");
    expect(output).not.toHaveProperty("customer_id");
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      description: "Power cable",
      quantity: 2,
      unit: "Roll",
    });
    expect(items[0]).not.toHaveProperty("id");
    expect(items[0]).not.toHaveProperty("amount");
    if (type === "delivery_note") expect(items[0]).not.toHaveProperty("unit_price");
    else expect(items[0]?.["unit_price"]).toBe(25);

    const imported = importDocumentJson(
      JSON.stringify(output),
      blankDocument(type, DEFAULT_SETTINGS),
    );
    expect(imported.ok).toBe(true);
  });

  it.each(DOC_TYPES)("maps a customer PO number to the %s reference field", (type) => {
    const extraction = extractDocumentData([
      [
        "CUSTOMER PURCHASE ORDER",
        "PO No: PO-500",
        "PO Date: 2026-02-26",
        "Customer Name: Example Trading",
        "Description Qty Unit Price",
        "Power cable 2 Roll 25.00",
      ].join("\n"),
    ]);
    const output = buildDocumentJson(extraction, type);

    expect(output["reference"]).toBe("PO-500");
    expect(output["number"]).toBe("");
    expect(output["date"]).toBe("");
    expect(
      getDocumentExtractionWarnings({ ...extraction, targetType: type }).some((warning) =>
        warning.includes("not a separate field"),
      ),
    ).toBe(false);
  });

  it("uses the current template settings when extracted values are missing", () => {
    const extraction = extractDocumentData([sourceByType.tax_invoice]);
    const settings = { ...DEFAULT_SETTINGS, vat_rate: 7 };
    const output = buildDocumentJson(extraction, "tax_invoice", settings);

    expect(output["vat_rate"]).toBe(7);
  });

  it("uses a manually selected target for unknown sources without a false mismatch warning", () => {
    const extraction = extractDocumentData([
      "Document summary\nDocument No: REF-40\nDate: 2026-02-26",
    ]);
    const selected = { ...extraction, targetType: "quotation" as const };
    const output = buildDocumentJson(selected);

    expect(output["number"]).toBe("REF-40");
    expect(output["date"]).toBe("2026-02-26");
    expect(
      getDocumentExtractionWarnings(selected).some((warning) =>
        warning.includes("does not match the selected JSON type"),
      ),
    ).toBe(false);
  });

  it("uses template defaults when extracted values are missing and requires a target", () => {
    const extraction = extractDocumentData(["Unrecognized layout"]);
    expect(() => buildDocumentJson(extraction)).toThrow("Choose a JSON target");

    const output = buildDocumentJson(extraction, "delivery_note");
    const items = output["items"] as Record<string, unknown>[];
    expect(items).toEqual([]);
    expect(output["number"]).toBe("");
    expect(output["date"]).toBe("");
  });
});

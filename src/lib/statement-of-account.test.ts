import { readFile } from "node:fs/promises";
import path from "node:path";
import { PDFDocument } from "pdf-lib";
import { describe, expect, it } from "vitest";
import {
  blankSoa,
  deleteSoaDraft,
  importStatementOfAccountJson,
  listSoaDrafts,
  populatedSoaInvoices,
  saveSoaDraft,
  soaAmountInWords,
  statementOfAccountJsonTemplate,
  totalOutstanding,
  validateStatementOfAccount,
} from "./statement-of-account";
import {
  buildStatementOfAccountPdf,
  statementTableRowHeight,
  statementTableRowHeights,
} from "./statement-of-account-pdf";

describe("statement of account", () => {
  it("adds invoice balances and spells the AED total with fils", () => {
    const soa = blankSoa();
    expect(populatedSoaInvoices(soa.invoices)).toEqual([]);
    soa.invoices = [
      { id: "one", invoice_number: "INV-001", po_number: "PO-01", amount: 12442.5 },
      { id: "two", invoice_number: "INV-002", po_number: "PO-02", amount: 10920 },
    ];

    expect(totalOutstanding(soa.invoices)).toBe(23362.5);
    expect(soaAmountInWords(141640.59, "AED")).toBe(
      "AED One Hundred Forty One Thousand Six Hundred Forty and Fifty Nine Fils Only.",
    );
  });

  it("keeps short SOA tables comfortably sized and limits row height for longer lists", () => {
    expect(statementTableRowHeight(1)).toBe(220);
    expect(statementTableRowHeight(2)).toBe(110);
    expect(statementTableRowHeight(3)).toBeCloseTo(220 / 3);
    expect(statementTableRowHeight(14)).toBe(56.4);
  });

  it("fills the reference table to its bottom rule while preserving readable populated rows", () => {
    const emptyRows = statementTableRowHeights(0);
    const oneInvoiceRows = statementTableRowHeights(1);
    const threeInvoiceRows = statementTableRowHeights(3);
    const tableHeight = 14 * 56.4;

    expect(emptyRows).toHaveLength(14);
    expect(emptyRows.reduce((sum, height) => sum + height, 0)).toBeCloseTo(tableHeight);
    expect(oneInvoiceRows[0]).toBe(220);
    expect(oneInvoiceRows.reduce((sum, height) => sum + height, 0)).toBeCloseTo(tableHeight);
    expect(threeInvoiceRows.slice(0, 3).every((height) => height === threeInvoiceRows[0])).toBe(
      true,
    );
    expect(threeInvoiceRows.reduce((sum, height) => sum + height, 0)).toBeCloseTo(tableHeight);
  });

  it("requires a customer and invoice number before a statement can be generated", () => {
    const soa = blankSoa();
    expect(validateStatementOfAccount(soa)).toBe("Enter the customer or department name.");

    soa.customer_name = "Finance Department";
    expect(validateStatementOfAccount(soa)).toBe(
      "Enter an invoice number for every statement row.",
    );
  });

  it("imports completed JSON into the current SOA form without importing totals", () => {
    const current = blankSoa();
    const invoiceId = current.invoices[0]!.id;
    const imported = importStatementOfAccountJson(
      JSON.stringify({
        date: "2026-12-31",
        currency: "AED",
        customer_name: " Finance Department ",
        invoices: [{ invoice_number: "INV-001", po_number: "PO-01", amount: 125.5 }],
        total: 999999,
      }),
      current,
    );

    if (!imported.ok) throw new Error(imported.error);
    expect(imported.statement.customer_name).toBe("Finance Department");
    expect(imported.statement.invoices[0]?.id).toBe(invoiceId);
    expect(totalOutstanding(imported.statement.invoices)).toBe(125.5);
    expect(imported.statement).not.toHaveProperty("total");
    expect(JSON.parse(statementOfAccountJsonTemplate())).not.toHaveProperty("id");
  });

  it("saves, lists, and deletes drafts in browser storage", () => {
    const values = new Map<string, string>();
    const storage = {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
    };
    const soa = blankSoa();
    const saved = saveSoaDraft(soa, storage);

    expect(saved.customer_name).toBe("");
    expect(saved.invoices[0]?.invoice_number).toBe("");
    expect(listSoaDrafts(storage).map((draft) => draft.id)).toContain(saved.id);
    deleteSoaDraft(saved.id, storage);
    expect(listSoaDrafts(storage)).toEqual([]);
  });

  it("generates a one-page PDF using the supplied SOA template", async () => {
    const source = await readFile(
      path.join(process.cwd(), "src", "assets", "statement-of-account-template.pdf"),
    );
    const originalFetch = globalThis.fetch;
    vi.stubGlobal("fetch", async () => ({
      ok: true,
      arrayBuffer: async () =>
        source.buffer.slice(source.byteOffset, source.byteOffset + source.byteLength),
    }));

    try {
      const soa = blankSoa();
      const output = await buildStatementOfAccountPdf(soa);
      const pdf = await PDFDocument.load(output);

      expect(pdf.getPages()).toHaveLength(1);
      expect(pdf.getPage(0).getWidth()).toBeCloseTo(595.28, 2);
      expect(pdf.getPage(0).getHeight()).toBeCloseTo(841.89, 2);
      expect(output.byteLength).toBeGreaterThan(source.byteLength);
    } finally {
      vi.stubGlobal("fetch", originalFetch);
    }
  });
});

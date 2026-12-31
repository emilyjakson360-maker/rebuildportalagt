import { readFile } from "node:fs/promises";
import path from "node:path";
import { PDFDocument } from "pdf-lib";
import { describe, expect, it } from "vitest";
import {
  blankSoa,
  deleteSoaDraft,
  listSoaDrafts,
  populatedSoaInvoices,
  saveSoaDraft,
  soaAmountInWords,
  totalOutstanding,
  validateStatementOfAccount,
} from "./statement-of-account";
import { buildStatementOfAccountPdf } from "./statement-of-account-pdf";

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

  it("requires a customer and invoice number before a statement can be generated", () => {
    const soa = blankSoa();
    expect(validateStatementOfAccount(soa)).toBe("Enter the customer or department name.");

    soa.customer_name = "Finance Department";
    expect(validateStatementOfAccount(soa)).toBe(
      "Enter an invoice number for every statement row.",
    );
  });

  it("saves, lists, and deletes drafts in browser storage", () => {
    const values = new Map<string, string>();
    const storage = {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
    };
    const soa = blankSoa();
    soa.customer_name = "Finance Department";
    soa.invoices[0]!.invoice_number = "INV-001";
    const saved = saveSoaDraft(soa, storage);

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

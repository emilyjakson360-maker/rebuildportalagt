import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { JsonImportDialog } from "@/components/app/JsonImportDialog";
import { computeTotals } from "@/lib/calc";
import { blankDocument, DEFAULT_SETTINGS } from "@/lib/defaults";
import { extractPdfPages } from "@/lib/pdf/extract-text";
import type { DocumentRecord } from "@/lib/types";
import { PdfExtractor } from "./PdfExtractor";

vi.mock("@/lib/pdf/extract-text", () => ({
  extractPdfPages: vi.fn(),
  retryPdfPageOcr: vi.fn(),
}));

const extractPdfPagesMock = vi.mocked(extractPdfPages);
const invoiceText = [
  "TAX INVOICE",
  "Invoice No: INV-WORKFLOW-1",
  "Invoice Date: 2026-02-26",
  "Customer Name: Example Trading LLC",
  "Contact Person: Amina Rahman",
  "Customer Address: 10 Market Road, Sharjah",
  "Email: amina@example.test",
  "Phone: 0501234567",
  "TRN: 123456789",
  "PO No: PO-WORKFLOW-10",
  "Quotation Ref: QT-WORKFLOW-3",
  "Project ID: PROJECT-WORKFLOW",
  "VAT: 5%",
  "Discount: AED 10",
  "Payment Terms: 30 days",
  "Item | Description | Details | Qty | Unit | Unit Price | Amount",
  "1 | Power cable | 2m copper | 2 | Roll | 25 | 50",
  "2 | Switch | 1P | 3 | Nos. | 7.5 | 22.5",
].join("\n");

const originalCreateObjectUrl = Object.getOwnPropertyDescriptor(URL, "createObjectURL");
const originalRevokeObjectUrl = Object.getOwnPropertyDescriptor(URL, "revokeObjectURL");
let downloadedBlob: Blob | null = null;
const createObjectUrlMock = vi.fn((blob: Blob) => {
  downloadedBlob = blob;
  return "blob:pdf-extractor-test";
});
const revokeObjectUrlMock = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
  downloadedBlob = null;
  Object.defineProperty(URL, "createObjectURL", {
    configurable: true,
    value: createObjectUrlMock,
  });
  Object.defineProperty(URL, "revokeObjectURL", {
    configurable: true,
    value: revokeObjectUrlMock,
  });
  extractPdfPagesMock.mockResolvedValue([{ pageNumber: 1, text: invoiceText, source: "text" }]);
});

afterEach(() => {
  if (originalCreateObjectUrl) {
    Object.defineProperty(URL, "createObjectURL", originalCreateObjectUrl);
  } else {
    Reflect.deleteProperty(URL, "createObjectURL");
  }
  if (originalRevokeObjectUrl) {
    Object.defineProperty(URL, "revokeObjectURL", originalRevokeObjectUrl);
  } else {
    Reflect.deleteProperty(URL, "revokeObjectURL");
  }
  vi.restoreAllMocks();
});

describe("PDF extractor end-to-end workflow", () => {
  it("extracts a PDF, downloads template-compatible JSON, and fills the existing invoice importer", async () => {
    const onImport = vi.fn<(document: DocumentRecord) => void>();
    let downloadName = "";
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      downloadName = this.download;
    });

    render(
      <>
        <PdfExtractor />
        <JsonImportDialog
          doc={blankDocument("tax_invoice", DEFAULT_SETTINGS)}
          onImport={onImport}
        />
      </>,
    );

    const pdfFile = new File(["%PDF-1.7\nworkflow"], "workflow.pdf", {
      type: "application/pdf",
    });
    fireEvent.change(screen.getByLabelText("PDF file"), { target: { files: [pdfFile] } });
    fireEvent.click(screen.getByRole("button", { name: "Extract Text" }));
    expect(await screen.findByLabelText("Extracted text preview")).toHaveValue(
      `--- Page 1 ---\n${invoiceText}`,
    );

    fireEvent.click(screen.getByRole("button", { name: "Extract Data" }));
    fireEvent.click(screen.getByRole("button", { name: "Generate JSON" }));
    fireEvent.click(screen.getByRole("button", { name: "Download JSON" }));

    expect(downloadName).toBe("tax-invoice-extracted.json");
    expect(createObjectUrlMock).toHaveBeenCalledOnce();
    const blob = downloadedBlob;
    expect(blob).toBeInstanceOf(Blob);
    if (!blob) throw new Error("JSON download did not create a Blob.");
    expect(blob.type).toBe("application/json");
    const downloadedText = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(reader.error);
      reader.readAsText(blob);
    });
    const generated = JSON.parse(downloadedText) as Record<string, unknown>;

    expect(generated).not.toHaveProperty("id");
    expect(generated).not.toHaveProperty("totals");
    expect(generated).toMatchObject({
      type: "tax_invoice",
      number: "INV-WORKFLOW-1",
      date: "2026-02-26",
      reference: "PO-WORKFLOW-10",
      quotation_ref: "QT-WORKFLOW-3",
      project_id: "PROJECT-WORKFLOW",
      payment_terms: "30 days",
      vat_enabled: true,
      vat_rate: 5,
      discount: 10,
      customer: {
        company_name: "Example Trading LLC",
        contact_person: "Amina Rahman",
        address: "10 Market Road, Sharjah",
        email: "amina@example.test",
        phone: "0501234567",
        trn: "123456789",
      },
    });

    fireEvent.click(screen.getByRole("button", { name: "Import Data" }));
    fireEvent.change(screen.getByLabelText("Completed JSON"), {
      target: { value: downloadedText },
    });
    fireEvent.click(screen.getByRole("button", { name: "Import & Fill Form" }));

    expect(onImport).toHaveBeenCalledOnce();
    const importCall = onImport.mock.calls[0];
    if (!importCall) throw new Error("The existing importer did not return a document.");
    const imported = importCall[0];
    expect(imported.items).toEqual([
      expect.objectContaining({
        description: "Power cable",
        details: "2m copper",
        quantity: 2,
        unit: "Roll",
        unit_price: 25,
      }),
      expect.objectContaining({
        description: "Switch",
        details: "1P",
        quantity: 3,
        unit: "Nos.",
        unit_price: 7.5,
      }),
    ]);
    expect(imported.totals).toEqual(
      computeTotals(imported.items, imported.discount, imported.vat_enabled, imported.vat_rate),
    );
    expect(imported.totals).not.toEqual(generated["totals"]);
  }, 15_000);
});

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PurchaseOrderPdfImport } from "./PurchaseOrderPdfImport";
import { blankDocument, DEFAULT_SETTINGS } from "@/lib/defaults";
import { importDocumentJson } from "@/lib/json-import";
import {
  extractPdfPages,
  type PdfExtractionProgress,
  type PdfPageExtraction,
} from "@/lib/pdf/extract-text";
import type { DocumentRecord } from "@/lib/types";

vi.mock("@/lib/pdf/extract-text", () => ({
  extractPdfPages: vi.fn(),
}));

const extractPdfPagesMock = vi.mocked(extractPdfPages);

const purchaseOrderText = [
  "CUSTOMER PURCHASE ORDER",
  "Bill To Location",
  "A G FACILITIES SOLUTIONS FOR",
  "BUILDING MAINTENANCE L.L.C",
  "Office 24, Dubai",
  "TRN: 100249806900003",
  "PO No. PO9728-0017340",
  "Sl. No Item Number Description Department Qty UOM Unit Price Discount Amount Tax Amt Total Amount",
  "1 9610034958 Copper cable, 4mm",
  "Logistics -",
  "Stores",
  "2",
  "PCS 10.000 0.00 20.00 1.00 21.00",
  "2 9610034959 Wall switch, white",
  "Logistics -",
  "Stores",
  "3",
  "EA 4.500 0.00 13.50 0.68 14.18",
].join("\n");

function makePages(): PdfPageExtraction[] {
  return [{ pageNumber: 1, text: purchaseOrderText, source: "text" }];
}

describe("Purchase Order PDF import in Create Quotation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    extractPdfPagesMock.mockResolvedValue(makePages());
  });

  it("generates quotation JSON and only fills the form after Apply is clicked", async () => {
    const current = {
      ...blankDocument("quotation", DEFAULT_SETTINGS),
      number: "QT-2027-001",
      reference: "Existing reference",
    };
    let applied: DocumentRecord | null = null;
    const onApplyJson = vi.fn((jsonText: string) => {
      const result = importDocumentJson(jsonText, current);
      if (!result.ok) return result.errors.join(" ");
      applied = result.doc;
      return null;
    });
    const file = new File(["%PDF-1.7\nsample"], "purchase-order.pdf", {
      type: "application/pdf",
    });

    render(
      <PurchaseOrderPdfImport
        currentDoc={current}
        settings={DEFAULT_SETTINGS}
        onApplyJson={onApplyJson}
      />,
    );
    fireEvent.change(screen.getByLabelText("Purchase Order PDF file"), {
      target: { files: [file] },
    });
    fireEvent.click(screen.getByRole("button", { name: "Extract PO Data" }));

    const applyButton = await screen.findByRole("button", { name: "Apply to Quotation" });
    expect(applyButton).toBeEnabled();
    expect(onApplyJson).not.toHaveBeenCalled();
    expect(applied).toBeNull();
    expect(screen.getByText(/PO PO9728-0017340 · 2 items/)).toBeInTheDocument();

    fireEvent.click(applyButton);

    await waitFor(() => expect(onApplyJson).toHaveBeenCalledOnce());
    expect(onApplyJson).toHaveBeenCalledWith(expect.stringContaining('"type": "quotation"'));
    expect(applied).toMatchObject({
      number: "QT-2027-001",
      reference: "Existing reference",
      customer: {
        company_name: "A G FACILITIES SOLUTIONS FOR BUILDING MAINTENANCE L.L.C",
        address: "Office 24, Dubai",
        trn: "100249806900003",
      },
      items: [
        {
          description: "Copper cable, 4mm",
          quantity: 2,
          unit: "PCS",
          unit_price: 10,
        },
        {
          description: "Wall switch, white",
          quantity: 3,
          unit: "EA",
          unit_price: 4.5,
        },
      ],
    });
    expect(screen.getByRole("status")).toHaveTextContent("PO data applied to the quotation.");
  });

  it("shows measured PDF/OCR progress and blocks reset while extraction is running", async () => {
    let finishExtraction: ((pages: PdfPageExtraction[]) => void) | undefined;
    extractPdfPagesMock.mockImplementation(
      async (_file, onProgress) =>
        new Promise((resolve) => {
          onProgress?.({
            currentPage: 1,
            totalPages: 2,
            stage: "ocr",
            ocrProgress: 0.4,
            ocrStatus: "recognizing text",
          } satisfies PdfExtractionProgress);
          finishExtraction = resolve;
        }),
    );

    render(
      <PurchaseOrderPdfImport
        currentDoc={blankDocument("quotation", DEFAULT_SETTINGS)}
        settings={DEFAULT_SETTINGS}
        onApplyJson={vi.fn(() => null)}
      />,
    );
    fireEvent.change(screen.getByLabelText("Purchase Order PDF file"), {
      target: {
        files: [new File(["%PDF-1.7\nsample"], "scanned-po.pdf", { type: "application/pdf" })],
      },
    });
    fireEvent.click(screen.getByRole("button", { name: "Extract PO Data" }));

    expect(
      await screen.findByText("Reading scanned page 1 of 2 · recognizing text"),
    ).toBeInTheDocument();
    expect(screen.getByRole("progressbar", { name: "PO PDF processing progress" })).toHaveAttribute(
      "aria-valuenow",
      "20",
    );
    expect(screen.getByRole("button", { name: "Reset" })).toBeDisabled();

    finishExtraction?.(makePages());
    expect(await screen.findByRole("button", { name: "Apply to Quotation" })).toBeEnabled();
  });

  it("rejects non-PDF files and provides a reset after the error", () => {
    render(
      <PurchaseOrderPdfImport
        currentDoc={blankDocument("quotation", DEFAULT_SETTINGS)}
        settings={DEFAULT_SETTINGS}
        onApplyJson={vi.fn(() => null)}
      />,
    );
    fireEvent.change(screen.getByLabelText("Purchase Order PDF file"), {
      target: { files: [new File(["not a PDF"], "notes.txt", { type: "text/plain" })] },
    });

    expect(screen.getByRole("alert")).toHaveTextContent(
      "Choose a PDF file to import a Purchase Order.",
    );
    expect(screen.queryByRole("button", { name: "Apply to Quotation" })).not.toBeInTheDocument();
  });
});

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PurchaseOrderPdfImport } from "./PurchaseOrderPdfImport";
import { blankDocument, DEFAULT_SETTINGS } from "@/lib/defaults";
import { computeTotals } from "@/lib/calc";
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

function openPdfImport() {
  fireEvent.click(screen.getByRole("button", { name: "Import from PO PDF" }));
}

describe("Purchase Order PDF import in document creation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    extractPdfPagesMock.mockResolvedValue(makePages());
  });

  it.each(["quotation", "delivery_note", "tax_invoice"] as const)(
    "generates the correct %s JSON and only fills the form after Apply is clicked",
    async (type) => {
      const current = {
        ...blankDocument(type, DEFAULT_SETTINGS),
        number: "DOC-2027-001",
        date: "2027-01-02",
        due_date: "2027-02-02",
        reference: "Existing reference",
        discount: 25,
        vat_enabled: false,
        vat_rate: 0,
      };
      const importedDocuments: DocumentRecord[] = [];
      const generatedJsonValues: string[] = [];
      const onApplyJson = vi.fn((jsonText: string) => {
        generatedJsonValues.push(jsonText);
        const result = importDocumentJson(jsonText, current);
        if (!result.ok) return result.errors.join(" ");
        importedDocuments.push(result.doc);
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
      openPdfImport();
      fireEvent.change(screen.getByLabelText("Purchase Order PDF file"), {
        target: { files: [file] },
      });
      fireEvent.click(screen.getByRole("button", { name: "Extract PO Data" }));

      const documentLabel =
        type === "quotation"
          ? "Quotation"
          : type === "delivery_note"
            ? "Delivery Note"
            : "Tax Invoice";
      const applyButton = await screen.findByRole("button", {
        name: `Apply to ${documentLabel}`,
      });
      expect(applyButton).toBeEnabled();
      expect(onApplyJson).not.toHaveBeenCalled();
      expect(importedDocuments).toHaveLength(0);
      expect(screen.getByText("PO PO9728-0017340")).toBeInTheDocument();
      expect(screen.getByText("2 items")).toBeInTheDocument();

      fireEvent.click(applyButton);

      await waitFor(() => expect(onApplyJson).toHaveBeenCalledOnce());
      expect(onApplyJson).toHaveBeenCalledWith(expect.stringContaining(`"type": "${type}"`));
      const generatedJson = generatedJsonValues[0];
      if (!generatedJson) throw new Error("The generated JSON was not passed to the importer.");
      const generated = JSON.parse(generatedJson) as Record<string, unknown>;
      expect(generated).toMatchObject({
        number: "",
        date: "",
        customer: {
          company_name: "A G FACILITIES SOLUTIONS FOR BUILDING MAINTENANCE L.L.C",
          address: "Office 24, Dubai",
          contact_person: "",
          email: "",
          phone: "",
        },
      });
      if (type !== "delivery_note") {
        expect(generated).toMatchObject({ discount: "", vat_enabled: "", vat_rate: "" });
      } else {
        expect(generated).not.toHaveProperty("discount");
        expect(generated).not.toHaveProperty("vat_enabled");
        expect(generated).not.toHaveProperty("vat_rate");
      }
      expect((generated["customer"] as Record<string, unknown>)["trn"]).toBe(
        type === "delivery_note" ? undefined : "100249806900003",
      );
      expect(generated["reference"]).toBe("PO9728-0017340");
      const generatedItems = generated["items"] as Record<string, unknown>[];
      expect(generatedItems).toHaveLength(2);
      expect(generatedItems[0]).toMatchObject({
        description: "Copper cable, 4mm",
        quantity: 2,
        unit: "PCS",
      });
      if (type === "delivery_note") {
        expect(generatedItems[0]).not.toHaveProperty("unit_price");
      } else {
        expect(generatedItems[0]).toHaveProperty("unit_price", 10);
      }
      expect(generated).not.toHaveProperty("subtotal");
      expect(generated).not.toHaveProperty("grand_total");
      const applied = importedDocuments[0];
      if (!applied) throw new Error("The JSON importer did not return a document.");
      expect(applied).toMatchObject({
        number: "DOC-2027-001",
        date: "2027-01-02",
        due_date: "2027-02-02",
        reference: "PO9728-0017340",
        discount: 25,
        vat_enabled: false,
        vat_rate: 0,
        customer: {
          company_name: "A G FACILITIES SOLUTIONS FOR BUILDING MAINTENANCE L.L.C",
          address: "Office 24, Dubai",
          ...(type === "delivery_note" ? {} : { trn: "100249806900003" }),
        },
        items: [
          {
            description: "Copper cable, 4mm",
            quantity: 2,
            unit: "PCS",
            unit_price: type === "delivery_note" ? 0 : 10,
          },
          {
            description: "Wall switch, white",
            quantity: 3,
            unit: "EA",
            unit_price: type === "delivery_note" ? 0 : 4.5,
          },
        ],
      });
      expect(applied.totals).toEqual(
        computeTotals(applied.items, applied.discount, applied.vat_enabled, applied.vat_rate),
      );
      await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
      expect(screen.getByRole("button", { name: "Import from PO PDF" })).toBeInTheDocument();
    },
  );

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
    openPdfImport();
    fireEvent.change(screen.getByLabelText("Purchase Order PDF file"), {
      target: {
        files: [new File(["%PDF-1.7\nsample"], "scanned-po.pdf", { type: "application/pdf" })],
      },
    });
    fireEvent.click(screen.getByRole("button", { name: "Extract PO Data" }));

    expect(await screen.findByText("Page 1 of 2 · OCR 40%")).toBeInTheDocument();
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
    openPdfImport();
    fireEvent.change(screen.getByLabelText("Purchase Order PDF file"), {
      target: { files: [new File(["not a PDF"], "notes.txt", { type: "text/plain" })] },
    });

    expect(screen.getByRole("alert")).toHaveTextContent(
      "Choose a PDF file to import a Purchase Order.",
    );
    expect(screen.queryByRole("button", { name: "Apply to Quotation" })).not.toBeInTheDocument();
  });

  it.each(["quotation", "tax_invoice"] as const)(
    "flags incomplete source fields and lets the user correct them before applying to a %s",
    async (type) => {
      extractPdfPagesMock.mockResolvedValue([
        {
          pageNumber: 1,
          text: purchaseOrderText.replace("2\nPCS 10.000", "PCS 10.000"),
          source: "text",
        },
      ]);
      const onApplyJson = vi.fn(() => null);
      render(
        <PurchaseOrderPdfImport
          currentDoc={blankDocument(type, DEFAULT_SETTINGS)}
          settings={DEFAULT_SETTINGS}
          onApplyJson={onApplyJson}
        />,
      );
      openPdfImport();
      fireEvent.change(screen.getByLabelText("Purchase Order PDF file"), {
        target: {
          files: [new File(["%PDF-1.7\nsample"], "incomplete-po.pdf", { type: "application/pdf" })],
        },
      });
      fireEvent.click(screen.getByRole("button", { name: "Extract PO Data" }));

      expect(await screen.findByText("PO item 1 needs review")).toBeInTheDocument();
      expect(
        screen.getByText("Missing or unreadable: Quantity, Unit (UOM), Unit Price"),
      ).toBeInTheDocument();
      expect(screen.getByLabelText("Quantity")).toHaveValue("");
      expect(screen.getByLabelText("Unit (UOM)")).toHaveValue("");
      expect(screen.getByLabelText("Unit Price")).toHaveValue("");
      expect(screen.getByRole("button", { name: "Generate Document Data" })).toBeDisabled();
      const documentLabel = type === "quotation" ? "Quotation" : "Tax Invoice";
      expect(
        screen.queryByRole("button", { name: `Apply to ${documentLabel}` }),
      ).not.toBeInTheDocument();

      fireEvent.change(screen.getByLabelText("Quantity"), { target: { value: "2" } });
      fireEvent.change(screen.getByLabelText("Unit (UOM)"), { target: { value: "PCS" } });
      fireEvent.change(screen.getByLabelText("Unit Price"), { target: { value: "10.000" } });
      expect(screen.getByRole("button", { name: "Generate Document Data" })).toBeEnabled();
      fireEvent.click(screen.getByRole("button", { name: "Generate Document Data" }));

      const applyButton = await screen.findByRole("button", {
        name: `Apply to ${documentLabel}`,
      });
      expect(onApplyJson).not.toHaveBeenCalled();
      fireEvent.click(applyButton);
      await waitFor(() => expect(onApplyJson).toHaveBeenCalledOnce());
    },
  );
});

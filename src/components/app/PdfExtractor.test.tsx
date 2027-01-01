import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PdfExtractor } from "./PdfExtractor";
import { extractPdfPages, retryPdfPageOcr, type PdfPageExtraction } from "@/lib/pdf/extract-text";

vi.mock("@/lib/pdf/extract-text", () => ({
  extractPdfPages: vi.fn(),
  retryPdfPageOcr: vi.fn(),
}));

const extractPdfPagesMock = vi.mocked(extractPdfPages);
const retryPdfPageOcrMock = vi.mocked(retryPdfPageOcr);

describe("PDF extractor page", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("uploads a PDF, extracts multiple pages, and displays a separated text preview", async () => {
    extractPdfPagesMock.mockImplementation(async (_file, onProgress) => {
      onProgress?.({ currentPage: 1, totalPages: 2, stage: "text", ocrProgress: 1 });
      onProgress?.({ currentPage: 2, totalPages: 2, stage: "text", ocrProgress: 1 });
      return [
        { pageNumber: 1, text: "First page text", source: "text" },
        { pageNumber: 2, text: "Second page text", source: "text" },
      ];
    });
    render(<PdfExtractor />);

    const file = new File(["%PDF-1.7\nsample"], "two-pages.pdf", { type: "application/pdf" });
    fireEvent.change(screen.getByLabelText("PDF file"), { target: { files: [file] } });

    expect(screen.getByText("two-pages.pdf")).toBeInTheDocument();
    expect(screen.getByText(`${file.size} B`)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Extract Text" }));

    const preview = await screen.findByLabelText("Extracted text preview");
    await waitFor(() =>
      expect(preview).toHaveValue(
        "--- Page 1 ---\nFirst page text\n\n--- Page 2 ---\nSecond page text",
      ),
    );
    expect(
      screen.getByText(
        "2 pages processed. Page boundaries are marked in the preview. Text-based pages skip OCR.",
      ),
    ).toBeInTheDocument();
  });

  it("accepts a PDF dropped into the upload area", () => {
    render(<PdfExtractor />);
    const file = new File(["%PDF-1.7\nsample"], "dropped.pdf", { type: "application/pdf" });

    fireEvent.drop(screen.getByRole("region", { name: "PDF upload drop zone" }), {
      dataTransfer: { files: [file] },
    });

    expect(screen.getByText("dropped.pdf")).toBeInTheDocument();
  });

  it("shows a clear error for an invalid PDF and lets the user reset", async () => {
    extractPdfPagesMock.mockRejectedValue(new Error("The selected file is not a valid PDF."));
    render(<PdfExtractor />);

    const file = new File(["invalid"], "invalid.pdf", { type: "application/pdf" });
    fireEvent.change(screen.getByLabelText("PDF file"), { target: { files: [file] } });
    fireEvent.click(screen.getByRole("button", { name: "Extract Text" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "The selected file is not a valid PDF.",
    );
    fireEvent.click(screen.getByRole("button", { name: "Clear" }));
    expect(screen.queryByText("invalid.pdf")).not.toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("shows page-level OCR confidence and retries a failed scanned page", async () => {
    const pageResults: PdfPageExtraction[] = [
      { pageNumber: 1, text: "Selectable invoice text", source: "text" },
      { pageNumber: 2, text: "Low quality OCR", source: "ocr", confidence: 43 },
      {
        pageNumber: 3,
        text: "",
        source: "error",
        error: "OCR failed on page 3: worker unavailable",
      },
    ];
    extractPdfPagesMock.mockResolvedValue(pageResults);
    retryPdfPageOcrMock.mockImplementation(async (_file, pageNumber, onProgress) => {
      onProgress?.({
        currentPage: pageNumber,
        totalPages: 3,
        stage: "ocr",
        ocrProgress: 0.6,
        ocrStatus: "recognizing text",
      });
      return { pageNumber, text: "Recovered page text", source: "ocr", confidence: 89 };
    });
    render(<PdfExtractor />);

    const file = new File(["%PDF-1.7\nsample"], "scanned.pdf", { type: "application/pdf" });
    fireEvent.change(screen.getByLabelText("PDF file"), { target: { files: [file] } });
    fireEvent.click(screen.getByRole("button", { name: "Extract Text" }));

    expect(await screen.findByText("OCR completed · confidence 43%")).toBeInTheDocument();
    expect(
      screen.getByText("Low OCR confidence. Verify this page before generating JSON."),
    ).toBeInTheDocument();
    expect(screen.getByText("OCR failed on page 3: worker unavailable")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Retry OCR" }));
    await waitFor(() => {
      expect(screen.getByLabelText("Extracted text preview")).toHaveValue(
        "--- Page 1 ---\nSelectable invoice text\n\n--- Page 2 ---\nLow quality OCR\n\n--- Page 3 ---\nRecovered page text",
      );
    });
    expect(retryPdfPageOcrMock).toHaveBeenCalledWith(file, 3, expect.any(Function));
    expect(screen.getByText("OCR completed · confidence 89%")).toBeInTheDocument();
  });

  it("reports ongoing OCR progress while extraction remains asynchronous", async () => {
    let finishExtraction: ((results: PdfPageExtraction[]) => void) | undefined;
    const extraction = new Promise<PdfPageExtraction[]>((resolve) => {
      finishExtraction = resolve;
    });
    extractPdfPagesMock.mockImplementation(async (_file, onProgress) => {
      onProgress?.({
        currentPage: 2,
        totalPages: 3,
        stage: "ocr",
        ocrProgress: 0.42,
        ocrStatus: "recognizing text",
      });
      return extraction;
    });
    render(<PdfExtractor />);

    const file = new File(["%PDF-1.7\nsample"], "mixed.pdf", { type: "application/pdf" });
    fireEvent.change(screen.getByLabelText("PDF file"), { target: { files: [file] } });
    fireEvent.click(screen.getByRole("button", { name: "Extract Text" }));

    expect(screen.getByText("OCR on page 2 of 3 · recognizing text · 42%")).toBeInTheDocument();
    expect(screen.getByRole("progressbar", { name: "PDF extraction progress" })).toHaveAttribute(
      "aria-valuetext",
      "OCR page 2 of 3, recognizing text",
    );

    finishExtraction?.([
      { pageNumber: 1, text: "Text page", source: "text" },
      { pageNumber: 2, text: "Scanned page", source: "ocr", confidence: 90 },
      { pageNumber: 3, text: "Last page", source: "text" },
    ]);
    expect(await screen.findByLabelText("Extracted text preview")).toHaveValue(
      "--- Page 1 ---\nText page\n\n--- Page 2 ---\nScanned page\n\n--- Page 3 ---\nLast page",
    );
  });

  it("ignores a dropped replacement file while extraction is in progress", async () => {
    let finishExtraction: ((results: PdfPageExtraction[]) => void) | undefined;
    extractPdfPagesMock.mockImplementation(
      () =>
        new Promise((resolve) => {
          finishExtraction = resolve;
        }),
    );
    render(<PdfExtractor />);

    const original = new File(["%PDF-1.7\noriginal"], "original.pdf", {
      type: "application/pdf",
    });
    const dropped = new File(["%PDF-1.7\ndropped"], "dropped.pdf", {
      type: "application/pdf",
    });
    fireEvent.change(screen.getByLabelText("PDF file"), { target: { files: [original] } });
    fireEvent.click(screen.getByRole("button", { name: "Extract Text" }));

    fireEvent.drop(screen.getByRole("region", { name: "PDF upload drop zone" }), {
      dataTransfer: { files: [dropped] },
    });

    expect(screen.getByText("original.pdf")).toBeInTheDocument();
    expect(screen.queryByText("dropped.pdf")).not.toBeInTheDocument();
    finishExtraction?.([{ pageNumber: 1, text: "Original file text", source: "text" }]);
    expect(await screen.findByLabelText("Extracted text preview")).toHaveValue(
      "--- Page 1 ---\nOriginal file text",
    );
  });
});

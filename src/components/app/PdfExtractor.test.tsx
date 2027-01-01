import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PdfExtractor } from "./PdfExtractor";
import { extractPdfText } from "@/lib/pdf/extract-text";

vi.mock("@/lib/pdf/extract-text", () => ({ extractPdfText: vi.fn() }));

const extractPdfTextMock = vi.mocked(extractPdfText);

describe("PDF extractor page", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("uploads a PDF, extracts multiple pages, and displays a separated text preview", async () => {
    extractPdfTextMock.mockImplementation(async (_file, onProgress) => {
      onProgress?.({ currentPage: 1, totalPages: 2 });
      onProgress?.({ currentPage: 2, totalPages: 2 });
      return ["First page text", "Second page text"];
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
      screen.getByText("2 pages processed. Page boundaries are marked in the preview."),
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
    extractPdfTextMock.mockRejectedValue(new Error("The selected file is not a valid PDF."));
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
});

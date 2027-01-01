import { beforeEach, describe, expect, it, vi } from "vitest";
import { loadPdfJs } from "./pdfjs";
import { extractPdfText } from "./extract-text";

vi.mock("./pdfjs", () => ({ loadPdfJs: vi.fn() }));

const loadPdfJsMock = vi.mocked(loadPdfJs);

function makePdfFile(contents = "%PDF-1.7\nsample") {
  const file = new File([contents], "sample.pdf", { type: "application/pdf" });
  Object.defineProperty(file, "arrayBuffer", {
    value: async () => new TextEncoder().encode(contents).buffer,
  });
  return file;
}

describe("extractPdfText", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("extracts each page separately and reports per-page progress", async () => {
    const pages = [
      {
        getTextContent: vi.fn().mockResolvedValue({ items: [{ str: "First page", hasEOL: true }] }),
      },
      {
        getTextContent: vi
          .fn()
          .mockResolvedValue({ items: [{ str: "Second page", hasEOL: true }] }),
      },
    ];
    const pdf = {
      numPages: 2,
      getPage: vi.fn(async (pageNumber: number) => pages[pageNumber - 1]),
    };
    const task = {
      promise: Promise.resolve(pdf),
      destroy: vi.fn().mockResolvedValue(undefined),
    };
    const getDocument = vi.fn(() => task);
    loadPdfJsMock.mockResolvedValue({
      getDocument,
    } as unknown as Awaited<ReturnType<typeof loadPdfJs>>);
    const onProgress = vi.fn();

    await expect(extractPdfText(makePdfFile(), onProgress)).resolves.toEqual([
      "First page",
      "Second page",
    ]);
    expect(getDocument).toHaveBeenCalledOnce();
    expect(pdf.getPage).toHaveBeenCalledTimes(2);
    expect(task.destroy).toHaveBeenCalledOnce();
    expect(onProgress).toHaveBeenNthCalledWith(1, { currentPage: 1, totalPages: 2 });
    expect(onProgress).toHaveBeenNthCalledWith(2, { currentPage: 2, totalPages: 2 });
  });

  it("rejects a non-PDF before loading PDF.js", async () => {
    const invalid = makePdfFile("not a PDF");

    await expect(extractPdfText(invalid)).rejects.toThrow("not a valid PDF");
    expect(loadPdfJsMock).not.toHaveBeenCalled();
  });
});

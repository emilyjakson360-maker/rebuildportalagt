import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { loadPdfJs } from "./pdfjs";
import { extractPdfPages, extractPdfText, retryPdfPageOcr } from "./extract-text";
import { recognizePdfCanvas } from "./ocr";

vi.mock("./pdfjs", () => ({ loadPdfJs: vi.fn() }));
vi.mock("./ocr", () => ({ recognizePdfCanvas: vi.fn() }));

const loadPdfJsMock = vi.mocked(loadPdfJs);
const recognizePdfCanvasMock = vi.mocked(recognizePdfCanvas);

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

  afterEach(() => {
    vi.restoreAllMocks();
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

  it("uses PDF.js text when meaningful and OCR only for scanned pages", async () => {
    const textPage = makePage("Selectable invoice text with enough meaningful content");
    const scanPage = makePage("");
    const { pdf, task } = loadPdfPages([textPage, scanPage]);
    allowCanvasRendering();
    recognizePdfCanvasMock.mockResolvedValue({
      text: "Scanned page recognized text",
      confidence: 91,
    });

    const progress = vi.fn();
    const onPageResult = vi.fn();
    const result = await extractPdfPages(makePdfFile(), progress, onPageResult);

    expect(result).toEqual([
      {
        pageNumber: 1,
        text: "Selectable invoice text with enough meaningful content",
        source: "text",
      },
      {
        pageNumber: 2,
        text: "Scanned page recognized text",
        source: "ocr",
        confidence: 91,
      },
    ]);
    expect(recognizePdfCanvasMock).toHaveBeenCalledOnce();
    expect(onPageResult).toHaveBeenCalledTimes(2);
    expect(progress).toHaveBeenCalledWith(
      expect.objectContaining({ currentPage: 2, totalPages: 2, stage: "ocr" }),
    );
    expect(scanPage.cleanup).toHaveBeenCalledOnce();
    expect(textPage.cleanup).toHaveBeenCalledOnce();
    expect(task.destroy).toHaveBeenCalledOnce();
    expect(pdf.getPage).toHaveBeenCalledTimes(2);
  });

  it("OCRs every page in a scanned multi-page PDF and releases canvas memory", async () => {
    const canvases: HTMLCanvasElement[] = [];
    allowCanvasRendering();
    const previousCreateElement = document.createElement.bind(document);
    vi.spyOn(document, "createElement").mockImplementation((tagName: string) => {
      const element = previousCreateElement(tagName);
      if (tagName === "canvas") canvases.push(element as HTMLCanvasElement);
      return element;
    });
    const pages = [makePage(""), makePage(""), makePage("")];
    loadPdfPages(pages);
    recognizePdfCanvasMock.mockImplementation(async (_canvas) => ({
      text: `Recognized page ${recognizePdfCanvasMock.mock.calls.length}`,
      confidence: 82,
    }));

    const result = await extractPdfPages(makePdfFile());

    expect(result.map((page) => page.text)).toEqual([
      "Recognized page 1",
      "Recognized page 2",
      "Recognized page 3",
    ]);
    expect(recognizePdfCanvasMock).toHaveBeenCalledTimes(3);
    expect(canvases).toHaveLength(3);
    expect(canvases.every((canvas) => canvas.width === 0 && canvas.height === 0)).toBe(true);
    expect(pages.every((page) => page.cleanup.mock.calls.length === 1)).toBe(true);
  });

  it("keeps an OCR failure page-local and allows that page to be retried", async () => {
    const page = makePage("");
    const { task } = loadPdfPages([page]);
    allowCanvasRendering();
    recognizePdfCanvasMock
      .mockRejectedValueOnce(new Error("worker unavailable"))
      .mockResolvedValueOnce({ text: "Recovered scanned text", confidence: 88 });

    const failed = await extractPdfPages(makePdfFile());
    expect(failed[0]).toMatchObject({
      pageNumber: 1,
      text: "",
      source: "error",
      error: "OCR failed on page 1: worker unavailable",
    });

    const retried = await retryPdfPageOcr(makePdfFile(), 1);
    expect(retried).toEqual({
      pageNumber: 1,
      text: "Recovered scanned text",
      source: "ocr",
      confidence: 88,
    });
    expect(task.destroy).toHaveBeenCalledTimes(2);
    expect(recognizePdfCanvasMock).toHaveBeenCalledTimes(2);
  });

  it("releases the canvas when rendering a scanned page fails", async () => {
    const canvases: HTMLCanvasElement[] = [];
    allowCanvasRendering();
    const previousCreateElement = document.createElement.bind(document);
    vi.spyOn(document, "createElement").mockImplementation((tagName: string) => {
      const element = previousCreateElement(tagName);
      if (tagName === "canvas") canvases.push(element as HTMLCanvasElement);
      return element;
    });
    const page = makePage("");
    page.render.mockReturnValue({ promise: Promise.reject(new Error("render failed")) });
    loadPdfPages([page]);

    const result = await extractPdfPages(makePdfFile());

    expect(result[0]).toMatchObject({
      pageNumber: 1,
      source: "error",
      error: "OCR failed on page 1: render failed",
    });
    expect(canvases).toHaveLength(1);
    expect(canvases[0]).toMatchObject({ width: 0, height: 0 });
    expect(recognizePdfCanvasMock).not.toHaveBeenCalled();
  });
});

function makePage(text: string) {
  return {
    getTextContent: vi.fn().mockResolvedValue({
      items: text ? [{ str: text, hasEOL: true }] : [],
    }),
    getViewport: vi.fn(() => ({ width: 240, height: 320 })),
    render: vi.fn(() => ({ promise: Promise.resolve() })),
    cleanup: vi.fn(),
  };
}

function loadPdfPages(pages: ReturnType<typeof makePage>[]) {
  const pdf = {
    numPages: pages.length,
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
  return { pdf, task };
}

function allowCanvasRendering() {
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(
    {} as CanvasRenderingContext2D,
  );
}

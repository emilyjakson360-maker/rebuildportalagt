import { loadPdfJs } from "./pdfjs";
import type { PDFPageProxy } from "pdfjs-dist";

export interface PdfExtractionProgress {
  currentPage: number;
  totalPages: number;
  stage?: "text" | "ocr";
  ocrProgress?: number;
  ocrStatus?: string;
}

export interface PdfPageExtraction {
  pageNumber: number;
  text: string;
  source: "text" | "ocr" | "error";
  confidence?: number;
  error?: string;
}

function validatePdfFile(file: File): void {
  if (file.size === 0) throw new Error("This PDF is empty.");
  if (file.type !== "application/pdf" && !file.name.toLowerCase().endsWith(".pdf")) {
    throw new Error("Please choose a PDF file.");
  }
}

async function getPdfData(file: File): Promise<Uint8Array> {
  validatePdfFile(file);
  const data = new Uint8Array(await file.arrayBuffer());
  const header = new TextDecoder().decode(data.subarray(0, 1024));
  if (!header.includes("%PDF-")) throw new Error("The selected file is not a valid PDF.");
  return data;
}

function getPageText(items: unknown[]): string {
  return items
    .map((item) => {
      if (!item || typeof item !== "object" || !("str" in item) || typeof item.str !== "string") {
        return "";
      }
      return `${item.str}${"hasEOL" in item && item.hasEOL ? "\n" : " "}`;
    })
    .join("")
    .replace(/[ \t]+\n/g, "\n")
    .trim();
}

function hasMeaningfulSelectableText(text: string): boolean {
  return text.replace(/[^\p{L}\p{N}]/gu, "").length >= 20;
}

function errorMessage(reason: unknown): string {
  return reason instanceof Error ? reason.message : String(reason);
}

async function renderPageToCanvas(page: PDFPageProxy): Promise<HTMLCanvasElement> {
  const viewport = page.getViewport({ scale: 1.75 });
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(viewport.width);
  canvas.height = Math.ceil(viewport.height);
  try {
    const context = canvas.getContext("2d");
    if (!context) throw new Error("The browser could not create a canvas for OCR.");
    await page.render({ canvas, canvasContext: context, viewport }).promise;
    return canvas;
  } catch (reason) {
    canvas.width = 0;
    canvas.height = 0;
    throw reason;
  }
}

export async function extractPdfText(
  file: File,
  onProgress?: (progress: PdfExtractionProgress) => void,
): Promise<string[]> {
  const data = await getPdfData(file);
  const pdfjs = await loadPdfJs();
  const task = pdfjs.getDocument({ data });
  try {
    const pdf = await task.promise;
    const pages: string[] = [];
    for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) {
      const page = await pdf.getPage(pageNumber);
      const content = await page.getTextContent();
      const text = getPageText(content.items);
      pages.push(text);
      onProgress?.({ currentPage: pageNumber, totalPages: pdf.numPages });
    }
    return pages;
  } finally {
    await task.destroy();
  }
}

export async function extractPdfPages(
  file: File,
  onProgress?: (progress: PdfExtractionProgress) => void,
  onPageResult?: (result: PdfPageExtraction) => void,
): Promise<PdfPageExtraction[]> {
  const data = await getPdfData(file);
  const pdfjs = await loadPdfJs();
  const task = pdfjs.getDocument({ data });
  try {
    const pdf = await task.promise;
    const results: PdfPageExtraction[] = [];
    for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) {
      onProgress?.({ currentPage: pageNumber, totalPages: pdf.numPages, stage: "text" });
      let result: PdfPageExtraction;
      let page: Awaited<ReturnType<typeof pdf.getPage>> | null = null;
      let textError = "";
      try {
        page = await pdf.getPage(pageNumber);
        let text = "";
        try {
          text = getPageText((await page.getTextContent()).items);
        } catch (reason) {
          textError = `Selectable text could not be read: ${errorMessage(reason)}`;
        }

        if (hasMeaningfulSelectableText(text)) {
          result = { pageNumber, text, source: "text" };
          page.cleanup();
        } else {
          onProgress?.({
            currentPage: pageNumber,
            totalPages: pdf.numPages,
            stage: "ocr",
            ocrProgress: 0,
            ocrStatus: "Preparing page image",
          });
          let canvas: HTMLCanvasElement | null = null;
          try {
            canvas = await renderPageToCanvas(page);
            const { recognizePdfCanvas } = await import("./ocr");
            const recognized = await recognizePdfCanvas(canvas, ({ progress, status }) => {
              onProgress?.({
                currentPage: pageNumber,
                totalPages: pdf.numPages,
                stage: "ocr",
                ocrProgress: progress,
                ocrStatus: status,
              });
            });
            result = recognized.text
              ? {
                  pageNumber,
                  text: recognized.text,
                  source: "ocr",
                  confidence: recognized.confidence,
                }
              : {
                  pageNumber,
                  text: "",
                  source: "error",
                  error: "OCR did not recognize readable text on this page.",
                };
          } catch (reason) {
            result = {
              pageNumber,
              text: "",
              source: "error",
              error: `OCR failed on page ${pageNumber}: ${errorMessage(reason)}${
                textError ? ` (${textError})` : ""
              }`,
            };
          } finally {
            if (canvas) {
              canvas.width = 0;
              canvas.height = 0;
            }
            page.cleanup();
          }
        }
      } catch (reason) {
        result = {
          pageNumber,
          text: "",
          source: "error",
          error: `Could not read page ${pageNumber}: ${errorMessage(reason)}`,
        };
        page?.cleanup();
      }
      results.push(result);
      onProgress?.({
        currentPage: pageNumber,
        totalPages: pdf.numPages,
        stage: result.source === "text" ? "text" : "ocr",
        ocrProgress: 1,
        ocrStatus: result.source === "error" ? "Page needs review" : "Page complete",
      });
      onPageResult?.(result);
    }
    return results;
  } finally {
    await task.destroy();
  }
}

export async function retryPdfPageOcr(
  file: File,
  pageNumber: number,
  onProgress?: (progress: PdfExtractionProgress) => void,
): Promise<PdfPageExtraction> {
  const data = await getPdfData(file);
  const pdfjs = await loadPdfJs();
  const task = pdfjs.getDocument({ data });
  try {
    const pdf = await task.promise;
    if (!Number.isInteger(pageNumber) || pageNumber < 1 || pageNumber > pdf.numPages) {
      throw new Error(`Page ${pageNumber} is outside this PDF.`);
    }
    onProgress?.({
      currentPage: pageNumber,
      totalPages: pdf.numPages,
      stage: "ocr",
      ocrProgress: 0,
      ocrStatus: "Preparing page image",
    });
    const page = await pdf.getPage(pageNumber);
    let canvas: HTMLCanvasElement | null = null;
    try {
      canvas = await renderPageToCanvas(page);
      const { recognizePdfCanvas } = await import("./ocr");
      const recognized = await recognizePdfCanvas(canvas, ({ progress, status }) => {
        onProgress?.({
          currentPage: pageNumber,
          totalPages: pdf.numPages,
          stage: "ocr",
          ocrProgress: progress,
          ocrStatus: status,
        });
      });
      if (!recognized.text) {
        throw new Error("OCR did not recognize readable text on this page.");
      }
      return {
        pageNumber,
        text: recognized.text,
        source: "ocr",
        confidence: recognized.confidence,
      };
    } finally {
      if (canvas) {
        canvas.width = 0;
        canvas.height = 0;
      }
      page.cleanup();
    }
  } finally {
    await task.destroy();
  }
}

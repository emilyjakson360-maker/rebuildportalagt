import { loadPdfJs } from "./pdfjs";

export interface PdfExtractionProgress {
  currentPage: number;
  totalPages: number;
}

export async function extractPdfText(
  file: File,
  onProgress?: (progress: PdfExtractionProgress) => void,
): Promise<string[]> {
  if (file.size === 0) throw new Error("This PDF is empty.");
  if (file.type !== "application/pdf" && !file.name.toLowerCase().endsWith(".pdf")) {
    throw new Error("Please choose a PDF file.");
  }

  const data = new Uint8Array(await file.arrayBuffer());
  const header = new TextDecoder().decode(data.subarray(0, 1024));
  if (!header.includes("%PDF-")) throw new Error("The selected file is not a valid PDF.");

  const pdfjs = await loadPdfJs();
  const task = pdfjs.getDocument({ data });
  try {
    const pdf = await task.promise;
    const pages: string[] = [];
    for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) {
      const page = await pdf.getPage(pageNumber);
      const content = await page.getTextContent();
      const text = content.items
        .map((item) => ("str" in item ? `${item.str}${item.hasEOL ? "\n" : " "}` : ""))
        .join("")
        .replace(/[ \t]+\n/g, "\n")
        .trim();
      pages.push(text);
      onProgress?.({ currentPage: pageNumber, totalPages: pdf.numPages });
    }
    return pages;
  } finally {
    await task.destroy();
  }
}

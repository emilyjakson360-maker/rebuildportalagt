import { useRef, useState, type DragEvent } from "react";
import { AlertCircle, FileText, Loader2, RotateCcw, Upload } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { PageHeader } from "@/components/app/PageHeader";
import { Section } from "@/components/app/fields";
import { PdfDataExtraction } from "@/components/app/PdfDataExtraction";
import { DEFAULT_SETTINGS } from "@/lib/defaults";
import {
  extractPdfPages,
  retryPdfPageOcr,
  type PdfExtractionProgress,
  type PdfPageExtraction,
} from "@/lib/pdf/extract-text";
import type { Settings } from "@/lib/types";
import { cn } from "@/lib/utils";

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KB", "MB", "GB"];
  let size = bytes / 1024;
  let unitIndex = 0;
  while (size >= 1024 && unitIndex < units.length - 1) {
    size /= 1024;
    unitIndex++;
  }
  return `${size.toFixed(1)} ${units[unitIndex]}`;
}

function formatPages(pages: string[]): string {
  return pages.map((text, index) => `--- Page ${index + 1} ---\n${text}`).join("\n\n");
}

export function PdfExtractor({ settings = DEFAULT_SETTINGS }: { settings?: Settings } = {}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [pages, setPages] = useState<string[] | null>(null);
  const [pageResults, setPageResults] = useState<PdfPageExtraction[] | null>(null);
  const [progress, setProgress] = useState<PdfExtractionProgress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [retryingPage, setRetryingPage] = useState<number | null>(null);
  const [dragging, setDragging] = useState(false);

  function chooseFile(next: File | undefined) {
    if (!next || busy) return;
    if (next.type !== "application/pdf" && !next.name.toLowerCase().endsWith(".pdf")) {
      setFile(null);
      setPages(null);
      setPageResults(null);
      setProgress(null);
      setError("Please choose a PDF file.");
      return;
    }
    setFile(next);
    setPages(null);
    setPageResults(null);
    setProgress(null);
    setError(null);
  }

  function clear() {
    setFile(null);
    setPages(null);
    setPageResults(null);
    setProgress(null);
    setError(null);
    if (inputRef.current) inputRef.current.value = "";
  }

  async function extract() {
    if (!file || busy) return;
    setBusy(true);
    setPages(null);
    setPageResults(null);
    setProgress(null);
    setError(null);
    try {
      const results = await extractPdfPages(file, setProgress, (result) => {
        setPageResults((current) => [...(current ?? []), result]);
      });
      setPageResults(results);
      setPages(results.map((result) => result.text));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not extract text from this PDF.");
    } finally {
      setBusy(false);
    }
  }

  async function retryPage(pageNumber: number) {
    if (!file || busy) return;
    setBusy(true);
    setRetryingPage(pageNumber);
    setProgress(null);
    setError(null);
    try {
      const result = await retryPdfPageOcr(file, pageNumber, setProgress);
      setPageResults(
        (current) =>
          current?.map((page) => (page.pageNumber === pageNumber ? result : page)) ?? [result],
      );
      setPages((current) => {
        if (!current) return current;
        const updated = [...current];
        updated[pageNumber - 1] = result.text;
        return updated;
      });
    } catch (reason) {
      const failed: PdfPageExtraction = {
        pageNumber,
        text: "",
        source: "error",
        error: `OCR retry failed on page ${pageNumber}: ${
          reason instanceof Error ? reason.message : String(reason)
        }`,
      };
      setPageResults(
        (current) =>
          current?.map((page) => (page.pageNumber === pageNumber ? failed : page)) ?? [failed],
      );
      setPages((current) => {
        if (!current) return current;
        const updated = [...current];
        updated[pageNumber - 1] = "";
        return updated;
      });
    } finally {
      setBusy(false);
      setRetryingPage(null);
    }
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragging(false);
    chooseFile(event.dataTransfer.files[0]);
  }

  const preview = pages ? formatPages(pages) : "";
  const progressValue = progress
    ? ((progress.currentPage - 1 + (progress.ocrProgress ?? 0.25)) / progress.totalPages) * 100
    : 0;
  const failedPages = pageResults?.filter((result) => result.source === "error") ?? [];
  const lowConfidencePages =
    pageResults?.filter(
      (result) =>
        result.source === "ocr" && result.confidence !== undefined && result.confidence < 60,
    ) ?? [];

  return (
    <div className="mx-auto max-w-5xl space-y-6 p-4 md:p-6">
      <PageHeader
        eyebrow="Tools"
        title="PDF to JSON Extractor"
        description="Read selectable text and OCR scanned pages locally in your browser. No file is uploaded."
      />

      <Section title="Choose a PDF">
        <div
          role="region"
          aria-label="PDF upload drop zone"
          onDragOver={(event) => {
            event.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={handleDrop}
          className={cn(
            "flex min-h-48 flex-col items-center justify-center rounded-lg border-2 border-dashed px-4 py-8 text-center transition-colors",
            dragging ? "border-primary bg-accent/60" : "border-border bg-surface/50",
          )}
        >
          <FileText className="mb-3 h-8 w-8 text-primary" aria-hidden />
          <p className="font-medium">Drag and drop a PDF here</p>
          <p className="mt-1 text-sm text-muted-foreground">or browse your device</p>
          <input
            ref={inputRef}
            type="file"
            accept=".pdf,application/pdf"
            aria-label="PDF file"
            className="sr-only"
            onChange={(event) => {
              chooseFile(event.currentTarget.files?.[0]);
              event.currentTarget.value = "";
            }}
          />
          <Button
            type="button"
            variant="outline"
            className="mt-4"
            disabled={busy}
            onClick={() => inputRef.current?.click()}
          >
            <Upload aria-hidden /> Browse PDF
          </Button>
        </div>

        {file && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-md border bg-background px-3 py-2.5">
            <div className="min-w-0">
              <p className="truncate text-sm font-medium">{file.name}</p>
              <p className="text-xs text-muted-foreground">{formatFileSize(file.size)}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button type="button" onClick={extract} disabled={busy}>
                {busy ? <Loader2 className="animate-spin" aria-hidden /> : <FileText aria-hidden />}
                {busy ? "Extracting…" : "Extract Text"}
              </Button>
              <Button type="button" variant="outline" onClick={clear} disabled={busy}>
                <RotateCcw aria-hidden /> Clear
              </Button>
            </div>
          </div>
        )}

        {busy && (
          <div className="mt-4 space-y-2" aria-live="polite">
            <p className="text-sm text-muted-foreground">
              {progress
                ? progress.stage === "ocr"
                  ? `OCR on page ${progress.currentPage} of ${progress.totalPages}${
                      progress.ocrStatus ? ` · ${progress.ocrStatus}` : ""
                    }${
                      progress.ocrProgress === undefined
                        ? "…"
                        : ` · ${Math.round(progress.ocrProgress * 100)}%`
                    }`
                  : `Checking text on page ${progress.currentPage} of ${progress.totalPages}…`
                : "Opening PDF…"}
            </p>
            <div
              role="progressbar"
              aria-label="PDF extraction progress"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={progressValue}
              aria-valuetext={
                progress
                  ? `${progress.stage === "ocr" ? "OCR" : "Text"} page ${progress.currentPage} of ${progress.totalPages}${progress.ocrStatus ? `, ${progress.ocrStatus}` : ""}`
                  : "Opening PDF"
              }
              className="h-2 w-full overflow-hidden rounded-full bg-primary/20"
            >
              <div
                className="h-full rounded-full bg-primary transition-[width]"
                style={{ width: `${progressValue}%` }}
              />
            </div>
          </div>
        )}

        {error && (
          <Alert variant="destructive" className="mt-4">
            <AlertCircle className="h-4 w-4" aria-hidden />
            <AlertTitle>Could not extract PDF text</AlertTitle>
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}
      </Section>

      {pages && (
        <>
          <Section title="Extracted Text">
            {pages.every((text) => !text.trim()) && (
              <p className="mb-3 text-sm text-muted-foreground">
                No readable text was extracted. Review failed pages below and retry OCR if needed.
              </p>
            )}
            <Textarea
              aria-label="Extracted text preview"
              readOnly
              value={preview}
              rows={18}
              className="bg-surface font-mono text-xs leading-relaxed"
            />
            <p className="mt-2 text-xs text-muted-foreground">
              {pages.length} {pages.length === 1 ? "page" : "pages"} processed. Page boundaries are
              marked in the preview. Text-based pages skip OCR.
            </p>
            {pageResults && (
              <div className="mt-4 space-y-2" aria-label="Per-page OCR results">
                {pageResults.map((result) => (
                  <div
                    key={result.pageNumber}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-md border px-3 py-2 text-sm"
                  >
                    <div>
                      <p className="font-medium">Page {result.pageNumber}</p>
                      <p className="text-muted-foreground">
                        {result.source === "text"
                          ? "Selectable text used"
                          : result.source === "ocr"
                            ? `OCR completed · confidence ${Math.round(result.confidence ?? 0)}%`
                            : result.error}
                      </p>
                      {result.source === "ocr" &&
                        result.confidence !== undefined &&
                        result.confidence < 60 && (
                          <p className="text-amber-700">
                            Low OCR confidence. Verify this page before generating JSON.
                          </p>
                        )}
                    </div>
                    {result.source === "error" && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={busy}
                        onClick={() => retryPage(result.pageNumber)}
                      >
                        {retryingPage === result.pageNumber ? (
                          <Loader2 className="animate-spin" aria-hidden />
                        ) : (
                          <RotateCcw aria-hidden />
                        )}
                        Retry OCR
                      </Button>
                    )}
                  </div>
                ))}
              </div>
            )}
            {(failedPages.length > 0 || lowConfidencePages.length > 0) && (
              <Alert variant={failedPages.length > 0 ? "destructive" : "default"} className="mt-4">
                <AlertCircle className="h-4 w-4" aria-hidden />
                <AlertTitle>Review OCR results</AlertTitle>
                <AlertDescription>
                  {failedPages.length > 0 &&
                    `OCR could not read page${failedPages.length === 1 ? "" : "s"} ${failedPages.map((page) => page.pageNumber).join(", ")}. Retry those pages or review them manually.`}
                  {failedPages.length > 0 && lowConfidencePages.length > 0 ? " " : ""}
                  {lowConfidencePages.length > 0 &&
                    `Low confidence on page${lowConfidencePages.length === 1 ? "" : "s"} ${lowConfidencePages.map((page) => page.pageNumber).join(", ")}; verify the text before generating JSON.`}
                </AlertDescription>
              </Alert>
            )}
          </Section>
          <PdfDataExtraction pages={pages} settings={settings} />
        </>
      )}
    </div>
  );
}

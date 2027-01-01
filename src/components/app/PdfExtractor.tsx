import { useRef, useState, type DragEvent } from "react";
import { AlertCircle, FileText, Loader2, RotateCcw, Upload } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { PageHeader } from "@/components/app/PageHeader";
import { Section } from "@/components/app/fields";
import { PdfDataExtraction } from "@/components/app/PdfDataExtraction";
import { DEFAULT_SETTINGS } from "@/lib/defaults";
import { extractPdfText, type PdfExtractionProgress } from "@/lib/pdf/extract-text";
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
  const [progress, setProgress] = useState<PdfExtractionProgress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);

  function chooseFile(next: File | undefined) {
    if (!next) return;
    if (next.type !== "application/pdf" && !next.name.toLowerCase().endsWith(".pdf")) {
      setFile(null);
      setPages(null);
      setError("Please choose a PDF file.");
      return;
    }
    setFile(next);
    setPages(null);
    setProgress(null);
    setError(null);
  }

  function clear() {
    setFile(null);
    setPages(null);
    setProgress(null);
    setError(null);
    if (inputRef.current) inputRef.current.value = "";
  }

  async function extract() {
    if (!file || busy) return;
    setBusy(true);
    setPages(null);
    setProgress(null);
    setError(null);
    try {
      setPages(await extractPdfText(file, setProgress));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not extract text from this PDF.");
    } finally {
      setBusy(false);
    }
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragging(false);
    chooseFile(event.dataTransfer.files[0]);
  }

  const preview = pages ? formatPages(pages) : "";
  const progressValue = progress ? (progress.currentPage / progress.totalPages) * 100 : 0;

  return (
    <div className="mx-auto max-w-5xl space-y-6 p-4 md:p-6">
      <PageHeader
        eyebrow="Tools"
        title="PDF to JSON Extractor"
        description="Extract selectable text from a PDF locally in your browser. No file is uploaded."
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
                ? `Extracting page ${progress.currentPage} of ${progress.totalPages}…`
                : "Opening PDF…"}
            </p>
            <div
              role="progressbar"
              aria-label="PDF extraction progress"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={progressValue}
              aria-valuetext={
                progress ? `Page ${progress.currentPage} of ${progress.totalPages}` : "Opening PDF"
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
                No selectable text was found. Scanned PDFs require OCR, which is not part of this
                step.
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
              marked in the preview.
            </p>
          </Section>
          <PdfDataExtraction pages={pages} settings={settings} />
        </>
      )}
    </div>
  );
}

import { useRef, useState, type DragEvent } from "react";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  FileText,
  Loader2,
  RotateCcw,
  Upload,
} from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Section } from "@/components/app/fields";
import { extractDocumentData, getDocumentExtractionWarnings } from "@/lib/pdf/document-extraction";
import { stringifyDocumentJson } from "@/lib/pdf/document-json";
import { extractPdfPages, type PdfExtractionProgress } from "@/lib/pdf/extract-text";
import { importDocumentJson } from "@/lib/json-import";
import type { DocumentRecord, Settings } from "@/lib/types";
import { cn } from "@/lib/utils";

const STEPS = [
  { id: "reading", label: "Reading PDF" },
  { id: "extracting", label: "Extracting PO Details" },
  { id: "generating", label: "Generating JSON" },
  { id: "preparing", label: "Preparing Quotation Data" },
] as const;

type Step = (typeof STEPS)[number]["id"];

interface Props {
  currentDoc: DocumentRecord;
  settings: Settings;
  onApplyJson: (jsonText: string) => string | null;
}

function yieldToBrowser(): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, 0));
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export function PurchaseOrderPdfImport({ currentDoc, settings, onApplyJson }: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState<Step | null>(null);
  const [pdfProgress, setPdfProgress] = useState<PdfExtractionProgress | null>(null);
  const [status, setStatus] = useState("");
  const [jsonText, setJsonText] = useState("");
  const [warnings, setWarnings] = useState<string[]>([]);
  const [summary, setSummary] = useState<{
    poNumber: string;
    companyName: string;
    itemCount: number;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [applied, setApplied] = useState(false);

  function chooseFile(nextFile: File | undefined) {
    if (!nextFile || busy) return;
    if (nextFile.type !== "application/pdf" && !nextFile.name.toLowerCase().endsWith(".pdf")) {
      reset();
      setError("Choose a PDF file to import a Purchase Order.");
      return;
    }
    setFile(nextFile);
    setStep(null);
    setPdfProgress(null);
    setStatus("");
    setJsonText("");
    setWarnings([]);
    setSummary(null);
    setError(null);
    setApplied(false);
  }

  function reset() {
    if (busy) return;
    setFile(null);
    setStep(null);
    setPdfProgress(null);
    setStatus("");
    setJsonText("");
    setWarnings([]);
    setSummary(null);
    setError(null);
    setApplied(false);
    if (inputRef.current) inputRef.current.value = "";
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragging(false);
    chooseFile(event.dataTransfer.files[0]);
  }

  async function processPdf() {
    if (!file || busy) return;
    setBusy(true);
    setStep("reading");
    setPdfProgress(null);
    setStatus("Opening the PDF locally in your browser…");
    setJsonText("");
    setWarnings([]);
    setSummary(null);
    setError(null);
    setApplied(false);

    try {
      await yieldToBrowser();
      const pageResults = await extractPdfPages(file, (progress) => {
        setPdfProgress(progress);
        if (progress.stage === "ocr") {
          setStatus(
            `Reading scanned page ${progress.currentPage} of ${progress.totalPages}${
              progress.ocrStatus ? ` · ${progress.ocrStatus}` : ""
            }`,
          );
        } else {
          setStatus(`Reading page ${progress.currentPage} of ${progress.totalPages}…`);
        }
      });

      const failedPages = pageResults.filter((page) => page.source === "error");
      if (failedPages.length > 0) {
        throw new Error(
          `Could not read page${failedPages.length === 1 ? "" : "s"} ${failedPages
            .map((page) => page.pageNumber)
            .join(
              ", ",
            )}. Choose another PDF or try the standalone extractor to review failed pages.`,
        );
      }

      setStep("extracting");
      setPdfProgress(null);
      setStatus("Finding the PO number, Bill To details, and line items…");
      await yieldToBrowser();
      const extraction = extractDocumentData(pageResults.map((page) => page.text));
      if (extraction.sourceType !== "customer_po") {
        throw new Error("This PDF was not detected as a Customer PO / Purchase Order.");
      }
      if (extraction.items.length === 0) {
        throw new Error("No Purchase Order line items were detected in this PDF.");
      }

      const quotationExtraction = { ...extraction, targetType: "quotation" as const };
      setWarnings([
        ...new Set([
          ...getDocumentExtractionWarnings(quotationExtraction),
          ...extraction.uncertainties,
        ]),
      ]);

      setStep("generating");
      setStatus("Creating quotation JSON with the existing document template…");
      await yieldToBrowser();
      const generatedJson = stringifyDocumentJson(quotationExtraction, "quotation", settings);

      setStep("preparing");
      setStatus("Checking the generated data with the existing quotation importer…");
      await yieldToBrowser();
      const imported = importDocumentJson(generatedJson, currentDoc);
      if (!imported.ok) {
        throw new Error(`Quotation data could not be prepared: ${imported.errors.join(" ")}`);
      }

      setJsonText(generatedJson);
      setSummary({
        poNumber: extraction.fields.po_number,
        companyName: extraction.fields.customer.company_name,
        itemCount: extraction.items.length,
      });
      setStep(null);
      setStatus("");
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : "The Purchase Order PDF could not be processed.",
      );
    } finally {
      setBusy(false);
    }
  }

  function applyToQuotation() {
    if (!jsonText || busy || applied) return;
    const applyError = onApplyJson(jsonText);
    if (applyError) {
      setError(applyError);
      return;
    }
    setApplied(true);
    setError(null);
  }

  const pdfProgressValue = pdfProgress
    ? Math.min(
        100,
        ((pdfProgress.currentPage - 1 + Math.max(0, Math.min(1, pdfProgress.ocrProgress ?? 0))) /
          pdfProgress.totalPages) *
          100,
      )
    : null;
  const progressText =
    step === "reading" && pdfProgress
      ? pdfProgress.stage === "ocr"
        ? `Page ${pdfProgress.currentPage} of ${pdfProgress.totalPages} · OCR ${
            pdfProgress.ocrProgress === undefined
              ? "in progress"
              : `${Math.round(pdfProgress.ocrProgress * 100)}%`
          }`
        : `Page ${pdfProgress.currentPage} of ${pdfProgress.totalPages}`
      : status;
  const activeStepIndex = step ? STEPS.findIndex((item) => item.id === step) : -1;

  return (
    <Section title="Import from PO PDF">
      <div className="space-y-4">
        <p className="text-sm text-muted-foreground">
          Extract a Purchase Order locally and review the prepared quotation data before applying
          it. The PDF stays in this browser.
        </p>

        <div
          role="region"
          aria-label="Purchase Order PDF drop zone"
          onDragOver={(event) => {
            event.preventDefault();
            if (!busy) setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={handleDrop}
          className={cn(
            "flex min-h-36 flex-col items-center justify-center rounded-lg border-2 border-dashed px-4 py-6 text-center transition-colors",
            dragging ? "border-primary bg-accent/60" : "border-border bg-surface/50",
            busy && "pointer-events-none opacity-70",
          )}
        >
          <FileText className="mb-2 h-7 w-7 text-primary" aria-hidden />
          <p className="font-medium">Drop a Purchase Order PDF here</p>
          <p className="mt-1 text-sm text-muted-foreground">or choose a file from your device</p>
          <input
            ref={inputRef}
            type="file"
            accept=".pdf,application/pdf"
            aria-label="Purchase Order PDF file"
            className="sr-only"
            disabled={busy}
            onChange={(event) => {
              chooseFile(event.currentTarget.files?.[0]);
              event.currentTarget.value = "";
            }}
          />
          <Button
            type="button"
            variant="outline"
            className="mt-3"
            disabled={busy}
            onClick={() => inputRef.current?.click()}
          >
            <Upload aria-hidden /> Browse PDF
          </Button>
        </div>

        {file && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border bg-background px-3 py-2.5">
            <div className="min-w-0">
              <p className="truncate text-sm font-medium">{file.name}</p>
              <p className="text-xs text-muted-foreground">{formatFileSize(file.size)}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button type="button" onClick={processPdf} disabled={busy || Boolean(jsonText)}>
                {busy ? <Loader2 className="animate-spin" aria-hidden /> : <FileText aria-hidden />}
                {busy ? "Processing…" : jsonText ? "PO data ready" : "Extract PO Data"}
              </Button>
              <Button type="button" variant="outline" onClick={reset} disabled={busy}>
                <RotateCcw aria-hidden /> Reset
              </Button>
            </div>
          </div>
        )}

        {busy && step && (
          <div className="space-y-4 rounded-lg border bg-surface/50 p-4" aria-live="polite">
            <div>
              <p className="font-medium text-primary">{STEPS[activeStepIndex]?.label}</p>
              <p className="mt-1 text-sm text-muted-foreground">{progressText}</p>
            </div>
            <div
              role="progressbar"
              aria-label="PO PDF processing progress"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={step === "reading" ? (pdfProgressValue ?? undefined) : undefined}
              aria-valuetext={progressText}
              className="relative h-2 w-full overflow-hidden rounded-full bg-primary/15"
            >
              {step === "reading" && pdfProgressValue !== null ? (
                <>
                  <div
                    className="h-full rounded-full bg-primary transition-[width] duration-300"
                    style={{ width: `${pdfProgressValue}%` }}
                  />
                  {pdfProgress?.stage === "text" && pdfProgress.ocrProgress === undefined && (
                    <div
                      className="absolute inset-y-0 overflow-hidden"
                      style={{
                        left: `${pdfProgressValue}%`,
                        width: `${100 / pdfProgress.totalPages}%`,
                      }}
                    >
                      <div className="po-pdf-progress-indeterminate h-full w-1/2 rounded-full bg-primary/60" />
                    </div>
                  )}
                </>
              ) : (
                <div className="po-pdf-progress-indeterminate h-full w-1/3 rounded-full bg-primary" />
              )}
            </div>
            <ol className="grid gap-2 sm:grid-cols-2" aria-label="Processing stages">
              {STEPS.map((item, index) => {
                const complete = step === null || index < activeStepIndex;
                const active = item.id === step;
                return (
                  <li
                    key={item.id}
                    className={cn(
                      "flex items-center gap-2 rounded-md border px-3 py-2 text-sm",
                      active && "border-primary/50 bg-primary/5 font-medium text-primary",
                      complete && "text-muted-foreground",
                    )}
                  >
                    {complete ? (
                      <Check className="h-4 w-4 shrink-0" aria-hidden />
                    ) : active ? (
                      <Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden />
                    ) : (
                      <span className="h-4 w-4 shrink-0 rounded-full border" aria-hidden />
                    )}
                    {item.label}
                  </li>
                );
              })}
            </ol>
            <p className="text-xs text-muted-foreground">
              Processing runs locally. Reset is available when processing finishes.
            </p>
          </div>
        )}

        {error && (
          <Alert variant="destructive">
            <AlertCircle className="h-4 w-4" aria-hidden />
            <AlertTitle>Could not prepare quotation data</AlertTitle>
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        {jsonText && summary && (
          <div className="space-y-4 rounded-lg border border-emerald-600/30 bg-emerald-600/5 p-4">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700" aria-hidden />
              <div>
                <p className="font-semibold text-emerald-800">Quotation data is ready</p>
                <p className="mt-1 text-sm text-muted-foreground">
                  {summary.companyName || "Customer not identified"}
                  {summary.poNumber ? ` · PO ${summary.poNumber}` : ""}
                  {` · ${summary.itemCount} ${summary.itemCount === 1 ? "item" : "items"}`}
                </p>
              </div>
            </div>
            {warnings.length > 0 && (
              <Alert>
                <AlertCircle className="h-4 w-4" aria-hidden />
                <AlertTitle>Review extracted information</AlertTitle>
                <AlertDescription>
                  <ul className="list-disc space-y-1 pl-4">
                    {warnings.map((warning) => (
                      <li key={warning}>{warning}</li>
                    ))}
                  </ul>
                </AlertDescription>
              </Alert>
            )}
            {applied && (
              <p role="status" className="text-sm font-medium text-emerald-800">
                PO data applied to the quotation. Review the form and totals before saving.
              </p>
            )}
            <Button type="button" onClick={applyToQuotation} disabled={applied}>
              <Check aria-hidden />
              {applied ? "Applied to Quotation" : "Apply to Quotation"}
            </Button>
          </div>
        )}
      </div>
    </Section>
  );
}

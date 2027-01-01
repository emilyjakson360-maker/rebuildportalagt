import { useRef, useState, type DragEvent } from "react";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  FileText,
  Loader2,
  RotateCcw,
  ShieldCheck,
  Upload,
} from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Field } from "@/components/app/fields";
import { Input } from "@/components/ui/input";
import { DOC_LABEL, type DocType } from "@/lib/types";
import {
  extractDocumentData,
  getDocumentExtractionWarnings,
  type ExtractedPdfItem,
  type PdfDocumentExtraction,
} from "@/lib/pdf/document-extraction";
import { stringifyDocumentJson } from "@/lib/pdf/document-json";
import { extractPdfPages, type PdfExtractionProgress } from "@/lib/pdf/extract-text";
import { importDocumentJson } from "@/lib/json-import";
import type { DocumentRecord, Settings } from "@/lib/types";
import { cn } from "@/lib/utils";

const STEPS = [
  { id: "reading", label: "Reading PDF" },
  { id: "extracting", label: "Extracting PO Details" },
  { id: "generating", label: "Generating Document Data" },
  { id: "validating", label: "Validating Extracted Data" },
  { id: "preparing", label: "Preparing Document" },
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

function parsePoNumber(value: string): number | null {
  const cleaned = value.trim();
  if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?$/.test(cleaned)) return null;
  const parsed = Number(cleaned.replace(/,/g, ""));
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

function findIncompleteItems(items: ExtractedPdfItem[]): { index: number; fields: string[] }[] {
  return items.flatMap((item, index) => {
    const fields: string[] = [];
    if (!item.description.trim()) fields.push("Description");
    if (parsePoNumber(item.quantity) === null) fields.push("Quantity");
    if (!item.unit.trim()) fields.push("Unit (UOM)");
    if (parsePoNumber(item.unit_price) === null) fields.push("Unit Price");
    return fields.length > 0 ? [{ index, fields }] : [];
  });
}

function validateGeneratedItems(
  jsonText: string,
  extraction: PdfDocumentExtraction,
  type: DocType,
): string | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    return "Generated document data was not valid JSON.";
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return "Generated document data must be a JSON object.";
  }
  const rawItems = (parsed as Record<string, unknown>)["items"];
  if (!Array.isArray(rawItems) || rawItems.length !== extraction.items.length) {
    return "The generated item list does not match the extracted PO rows.";
  }

  for (const [index, extracted] of extraction.items.entries()) {
    const rawItem = rawItems[index];
    if (!rawItem || typeof rawItem !== "object" || Array.isArray(rawItem)) {
      return `Generated PO item ${index + 1} is not a valid item object.`;
    }
    const item = rawItem as Record<string, unknown>;
    if (
      item["description"] !== extracted.description ||
      item["quantity"] !== parsePoNumber(extracted.quantity) ||
      item["unit"] !== extracted.unit.trim()
    ) {
      return `Generated PO item ${index + 1} does not match its extracted description, quantity, or unit.`;
    }
    if (type === "delivery_note") {
      if (Object.prototype.hasOwnProperty.call(item, "unit_price")) {
        return `Generated Delivery Note item ${index + 1} must not contain a unit price.`;
      }
    } else if (item["unit_price"] !== parsePoNumber(extracted.unit_price)) {
      return `Generated PO item ${index + 1} does not contain its extracted unit price.`;
    }
  }
  return null;
}

function preserveUnmappedValues(jsonText: string, type: DocType): string {
  const output = JSON.parse(jsonText) as Record<string, unknown>;
  const documentFields: Record<DocType, string[]> = {
    quotation: [
      "number",
      "date",
      "validity",
      "show_contact",
      "discount",
      "vat_enabled",
      "vat_rate",
      "terms",
      "notes",
    ],
    delivery_note: [
      "number",
      "date",
      "quotation_ref",
      "delivery_address",
      "show_contact",
      "received_by",
      "delivered_by",
      "notes",
    ],
    tax_invoice: [
      "number",
      "date",
      "quotation_ref",
      "po_label",
      "project_label",
      "project_id",
      "due_date",
      "show_contact",
      "discount",
      "vat_enabled",
      "vat_rate",
      "payment_terms",
      "notes",
    ],
  };
  for (const key of documentFields[type]) output[key] = "";

  const customer = output["customer"];
  if (customer && typeof customer === "object" && !Array.isArray(customer)) {
    const mappedCustomer = customer as Record<string, unknown>;
    for (const key of Object.keys(mappedCustomer)) {
      if (key !== "company_name" && key !== "address" && key !== "trn") {
        mappedCustomer[key] = "";
      }
    }
  }
  return JSON.stringify(output, null, 2);
}

export function PurchaseOrderPdfImport({ currentDoc, settings, onApplyJson }: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState<Step | null>(null);
  const [pdfProgress, setPdfProgress] = useState<PdfExtractionProgress | null>(null);
  const [status, setStatus] = useState("");
  const [jsonText, setJsonText] = useState("");
  const [extraction, setExtraction] = useState<PdfDocumentExtraction | null>(null);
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
    setExtraction(null);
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
    setExtraction(null);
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

  async function prepareDocumentData(extracted: PdfDocumentExtraction) {
    const targetType = currentDoc.type;
    const documentExtraction = { ...extracted, targetType };
    setWarnings([
      ...new Set([
        ...getDocumentExtractionWarnings(documentExtraction),
        ...extracted.uncertainties,
      ]),
    ]);

    setStep("generating");
    setStatus(`Creating ${DOC_LABEL[targetType]} data with its existing template…`);
    await yieldToBrowser();
    const generatedJson = preserveUnmappedValues(
      stringifyDocumentJson(documentExtraction, targetType, settings),
      targetType,
    );

    setStep("validating");
    setStatus(`Validating every PO item and the existing ${DOC_LABEL[targetType]} structure…`);
    await yieldToBrowser();
    const incompleteItems = findIncompleteItems(extracted.items);
    if (incompleteItems.length > 0) {
      setStep(null);
      setStatus("");
      return;
    }
    const itemError = validateGeneratedItems(generatedJson, extracted, targetType);
    if (itemError) throw new Error(itemError);

    const imported = importDocumentJson(generatedJson, currentDoc);
    if (!imported.ok) {
      throw new Error(
        `${DOC_LABEL[targetType]} data could not be validated: ${imported.errors.join(" ")}`,
      );
    }

    setStep("preparing");
    setStatus(`Preparing data for the ${DOC_LABEL[targetType]} form…`);
    await yieldToBrowser();
    setJsonText(generatedJson);
    setSummary({
      poNumber: extracted.fields.po_number,
      companyName: extracted.fields.customer.company_name,
      itemCount: extracted.items.length,
    });
    setStep(null);
    setStatus("");
  }

  async function continuePreparation() {
    if (!extraction || busy) return;
    setBusy(true);
    setError(null);
    try {
      await prepareDocumentData(extraction);
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : "The Purchase Order data could not be prepared.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function processPdf() {
    if (!file || busy) return;
    setBusy(true);
    setStep("reading");
    setPdfProgress(null);
    setStatus("Opening the PDF locally in your browser…");
    setJsonText("");
    setExtraction(null);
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

      setExtraction(extraction);
      if (findIncompleteItems(extraction.items).length > 0) {
        setStep(null);
        setStatus("");
        return;
      }
      await prepareDocumentData(extraction);
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : "The Purchase Order PDF could not be processed.",
      );
    } finally {
      setBusy(false);
    }
  }

  function applyToDocument() {
    if (!jsonText || busy || applied) return;
    const applyError = onApplyJson(jsonText);
    if (applyError) {
      setError(applyError);
      return;
    }
    setApplied(true);
    setError(null);
    setOpen(false);
  }

  function updateItemField(
    index: number,
    key: "description" | "quantity" | "unit" | "unit_price",
    value: string,
  ) {
    setExtraction((current) =>
      current
        ? {
            ...current,
            items: current.items.map((item, itemIndex) =>
              itemIndex === index ? { ...item, [key]: value } : item,
            ),
          }
        : current,
    );
    setError(null);
    setJsonText("");
    setSummary(null);
    setApplied(false);
  }

  const incompleteItems = extraction ? findIncompleteItems(extraction.items) : [];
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
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (nextOpen && applied) reset();
        setOpen(nextOpen);
      }}
    >
      <DialogTrigger asChild>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="border-primary/20 text-primary shadow-sm transition hover:-translate-y-0.5 hover:border-primary/40 hover:bg-primary/5 hover:shadow-md"
        >
          <FileText className="h-4 w-4" aria-hidden />
          Import from PO PDF
        </Button>
      </DialogTrigger>
      <DialogContent className="grid max-h-[88vh] w-[calc(100vw-2rem)] max-w-xl grid-rows-[auto_minmax(0,1fr)] gap-0 overflow-hidden rounded-2xl border-primary/15 bg-background p-0 shadow-2xl shadow-slate-950/20 sm:rounded-2xl [&>button]:right-3 [&>button]:top-3 [&>button]:h-8 [&>button]:w-8 [&>button]:rounded-full [&>button]:bg-white/10 [&>button]:p-2 [&>button]:text-white/80 [&>button]:hover:bg-white/20 [&>button]:hover:text-white [&>button]:focus:ring-white/50">
        <div className="relative overflow-hidden border-b border-white/10 bg-gradient-to-r from-slate-950 via-blue-950 to-blue-800 px-5 py-4 pr-14 text-white">
          <div
            aria-hidden
            className="pointer-events-none absolute -right-8 -top-16 h-36 w-36 rounded-full border border-white/10"
          />
          <div
            aria-hidden
            className="pointer-events-none absolute inset-x-0 top-0 h-0.5 bg-brand-gradient"
          />
          <DialogHeader className="relative flex-row items-center gap-3 space-y-0 text-left">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/15 bg-white/10 text-white shadow-inner">
              <FileText className="h-5 w-5" aria-hidden />
            </span>
            <div className="min-w-0 flex-1">
              <DialogTitle className="text-base font-semibold tracking-tight text-white">
                Import from PO PDF
              </DialogTitle>
              <DialogDescription className="mt-1 max-w-md text-xs leading-relaxed text-white/75">
                Extract and review PO details. Your document stays in this browser.
              </DialogDescription>
            </div>
            <span className="hidden shrink-0 items-center gap-1 rounded-full border border-white/15 bg-white/10 px-2 py-1 text-[10px] font-semibold uppercase tracking-wide text-white/85 sm:inline-flex">
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden />
              Local
              </span>
          </DialogHeader>
        </div>
        <div className="min-h-0 space-y-3 overflow-y-auto bg-slate-50/70 p-4 sm:p-5">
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
              "flex min-h-40 flex-col items-center justify-center rounded-xl border border-dashed px-4 py-5 text-center transition-all duration-200",
              dragging
                ? "border-blue-700 bg-blue-50 shadow-inner"
                : "border-blue-200 bg-gradient-to-br from-white via-white to-blue-50/80 hover:border-blue-400 hover:shadow-sm",
              busy && "pointer-events-none opacity-70",
            )}
          >
            <span className="mb-2.5 flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-blue-950 to-blue-700 text-white shadow-md shadow-blue-950/15">
              <FileText className="h-5 w-5" aria-hidden />
            </span>
            <p className="text-sm font-semibold tracking-tight text-slate-900">
              Drop your Purchase Order PDF
            </p>
            <p className="mt-1 text-xs text-slate-500">PDF only · processed securely on this device</p>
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
              className="mt-3 h-9 rounded-lg bg-gradient-to-r from-blue-950 to-blue-800 px-4 text-xs font-semibold shadow-md shadow-blue-950/15 transition hover:-translate-y-0.5 hover:from-blue-900 hover:to-blue-700 hover:shadow-lg"
              disabled={busy}
              onClick={() => inputRef.current?.click()}
            >
              <Upload aria-hidden /> Browse PDF
            </Button>
          </div>

          {file && (
            <div className="flex flex-col gap-3 rounded-xl border border-blue-100 bg-white p-3 shadow-sm sm:flex-row sm:items-center sm:px-3.5">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-900 ring-1 ring-blue-100">
                <FileText className="h-4 w-4" aria-hidden />
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-semibold text-slate-900">{file.name}</p>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  PDF · {formatFileSize(file.size)}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  onClick={processPdf}
                  disabled={busy || Boolean(jsonText)}
                  className={cn(
                    "h-9 min-w-32 rounded-lg bg-gradient-to-r from-blue-950 to-blue-800 px-3 text-xs font-semibold shadow-sm shadow-blue-950/15 transition hover:-translate-y-0.5 hover:from-blue-900 hover:to-blue-700",
                    jsonText &&
                      "border border-blue-200 bg-blue-50 text-blue-900 opacity-100 shadow-none hover:bg-blue-50",
                  )}
                >
                  {busy ? (
                    <Loader2 className="animate-spin" aria-hidden />
                  ) : jsonText ? (
                    <CheckCircle2 aria-hidden />
                  ) : (
                    <FileText aria-hidden />
                  )}
                  {busy ? "Processing…" : jsonText ? "PO data ready" : "Extract PO Data"}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-9 rounded-lg border-slate-200 bg-white px-3 text-xs text-slate-600 hover:bg-slate-50"
                  onClick={reset}
                  disabled={busy}
                >
                  <RotateCcw aria-hidden /> Reset
                </Button>
              </div>
            </div>
          )}

          {busy && step && (
            <div
              className="space-y-4 rounded-xl border border-primary/15 bg-gradient-to-br from-primary/[0.06] via-card to-accent/[0.08] p-4 shadow-sm sm:p-5"
              aria-live="polite"
            >
              <div className="flex items-start gap-3">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-sm">
                  <Loader2 className="h-5 w-5 animate-spin" aria-hidden />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-semibold text-primary">{STEPS[activeStepIndex]?.label}</p>
                    <span className="rounded-full border border-primary/15 bg-background/80 px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wide text-primary">
                      Step {activeStepIndex + 1} of {STEPS.length}
                    </span>
                  </div>
                  <p className="mt-1 text-sm text-muted-foreground">{progressText}</p>
                </div>
              </div>
              <div
                role="progressbar"
                aria-label="PO PDF processing progress"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={step === "reading" ? (pdfProgressValue ?? undefined) : undefined}
                aria-valuetext={progressText}
                className="relative h-2.5 w-full overflow-hidden rounded-full bg-primary/10"
              >
                {step === "reading" && pdfProgressValue !== null ? (
                  <>
                    <div
                      className="h-full rounded-full bg-brand-gradient transition-[width] duration-300"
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
              <ol
                className="grid grid-cols-2 gap-2 sm:grid-cols-3"
                aria-label="Processing stages"
              >
                {STEPS.map((item, index) => {
                  const complete = step === null || index < activeStepIndex;
                  const active = item.id === step;
                  return (
                    <li
                      key={item.id}
                      className={cn(
                        "flex min-h-14 items-center gap-2 rounded-lg border bg-background/70 px-2.5 py-2 text-xs transition-colors",
                        active &&
                          "border-primary/40 bg-primary/5 font-semibold text-primary shadow-sm",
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
                Your PDF is processed locally in this browser. You can close this window at any
                time.
              </p>
            </div>
          )}

          {error && (
            <Alert variant="destructive">
              <AlertCircle className="h-4 w-4" aria-hidden />
              <AlertTitle>
                Could not prepare {DOC_LABEL[currentDoc.type].toLowerCase()} data
              </AlertTitle>
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}

          {extraction && !jsonText && !busy && (
            <div className="space-y-4 rounded-lg border bg-background p-4">
              {incompleteItems.length > 0 && (
                <>
                  <Alert>
                    <AlertCircle className="h-4 w-4" aria-hidden />
                    <AlertTitle>Some PO items need review</AlertTitle>
                    <AlertDescription>
                      Apply is unavailable until every item has a readable description, quantity,
                      unit, and unit price. Correct the flagged values below; no defaults will be
                      inserted.
                    </AlertDescription>
                  </Alert>
                  <div className="space-y-3">
                    {incompleteItems.map(({ index, fields }) => {
                      const item = extraction.items[index]!;
                      return (
                        <div key={index} className="rounded-lg border border-amber-500/40 p-3">
                          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                            <p className="font-medium">PO item {index + 1} needs review</p>
                            <p className="text-sm text-amber-800">
                              Missing or unreadable: {fields.join(", ")}
                            </p>
                          </div>
                          <div className="grid gap-3 sm:grid-cols-2">
                            <Field label="Description" htmlFor={`po-item-${index + 1}-description`}>
                              <Input
                                id={`po-item-${index + 1}-description`}
                                value={item.description}
                                onChange={(event) =>
                                  updateItemField(index, "description", event.currentTarget.value)
                                }
                              />
                            </Field>
                            <Field label="Quantity" htmlFor={`po-item-${index + 1}-quantity`}>
                              <Input
                                id={`po-item-${index + 1}-quantity`}
                                inputMode="decimal"
                                value={item.quantity}
                                onChange={(event) =>
                                  updateItemField(index, "quantity", event.currentTarget.value)
                                }
                              />
                            </Field>
                            <Field label="Unit (UOM)" htmlFor={`po-item-${index + 1}-unit`}>
                              <Input
                                id={`po-item-${index + 1}-unit`}
                                value={item.unit}
                                onChange={(event) =>
                                  updateItemField(index, "unit", event.currentTarget.value)
                                }
                              />
                            </Field>
                            <Field label="Unit Price" htmlFor={`po-item-${index + 1}-unit-price`}>
                              <Input
                                id={`po-item-${index + 1}-unit-price`}
                                inputMode="decimal"
                                value={item.unit_price}
                                onChange={(event) =>
                                  updateItemField(index, "unit_price", event.currentTarget.value)
                                }
                              />
                            </Field>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </>
              )}
              <Button
                type="button"
                onClick={continuePreparation}
                disabled={busy || incompleteItems.length > 0}
              >
                {busy ? <Loader2 className="animate-spin" aria-hidden /> : <Check aria-hidden />}
                Generate Document Data
              </Button>
            </div>
          )}

          {jsonText && summary && (
            <div className="relative overflow-hidden rounded-xl border border-blue-100 bg-gradient-to-br from-white via-white to-blue-50/80 p-3.5 shadow-sm">
              <div
                aria-hidden
                className="pointer-events-none absolute -right-8 -top-10 h-24 w-24 rounded-full border border-blue-100"
              />
              <div className="relative space-y-3">
                <div className="flex items-start gap-3">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-blue-950 to-blue-700 text-white shadow-sm">
                    <CheckCircle2 className="h-4 w-4" aria-hidden />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-semibold text-blue-950">
                        {DOC_LABEL[currentDoc.type]} data is ready
                      </p>
                      <span className="rounded-full border border-blue-100 bg-blue-50 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-blue-800">
                        Ready to apply
                      </span>
                    </div>
                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px]">
                      <span className="max-w-full truncate rounded-md border border-slate-200 bg-white/80 px-2 py-1 font-medium text-slate-700">
                        {summary.companyName || "Customer not identified"}
                      </span>
                      {summary.poNumber && (
                        <span className="rounded-md border border-blue-100 bg-blue-50 px-2 py-1 font-medium text-blue-900">
                          PO {summary.poNumber}
                        </span>
                      )}
                      <span className="rounded-md border border-slate-200 bg-white/80 px-2 py-1 font-medium text-slate-600">
                        {summary.itemCount} {summary.itemCount === 1 ? "item" : "items"}
                      </span>
                    </div>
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
                  <p
                    role="status"
                    className="rounded-lg border border-blue-100 bg-white/80 px-3 py-2 text-xs font-medium text-blue-900"
                  >
                    PO data applied to the {DOC_LABEL[currentDoc.type].toLowerCase()}. Review the
                    form and totals before saving.
                  </p>
                )}
                <Button
                  type="button"
                  onClick={applyToDocument}
                  disabled={applied}
                  className="h-9 w-full rounded-lg bg-gradient-to-r from-blue-950 to-blue-800 text-xs font-semibold shadow-md shadow-blue-950/15 transition hover:-translate-y-0.5 hover:from-blue-900 hover:to-blue-700 hover:shadow-lg"
                >
                  <Check aria-hidden />
                  {applied
                    ? `Applied to ${DOC_LABEL[currentDoc.type]}`
                    : `Apply to ${DOC_LABEL[currentDoc.type]}`}
                </Button>
              </div>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

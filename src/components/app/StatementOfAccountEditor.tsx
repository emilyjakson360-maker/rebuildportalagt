import { useEffect, useMemo, useRef, useState, type ChangeEvent } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { Download, FileCheck2, Plus, Save, Trash2, Upload } from "lucide-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Field, NumberInput, Section } from "@/components/app/fields";
import { PageHeader } from "@/components/app/PageHeader";
import { PdfPreview } from "@/components/app/PdfPreview";
import { formatDate, formatMoney } from "@/lib/calc";
import { downloadBytes } from "@/lib/pdf";
import {
  blankSoa,
  deleteSoaDraft,
  listSoaDrafts,
  MAX_SOA_INVOICES,
  newSoaId,
  saveSoaDraft,
  importStatementOfAccountJson,
  statementOfAccountJsonTemplate,
  totalOutstanding,
  validateStatementOfAccount,
  type SoaInvoice,
  type StatementOfAccount,
} from "@/lib/statement-of-account";
import { buildStatementOfAccountPdf } from "@/lib/statement-of-account-pdf";
import { cn } from "@/lib/utils";

type Props = { draftId: string | undefined };

export function StatementOfAccountEditor({ draftId }: Props) {
  const navigate = useNavigate();
  const importInput = useRef<HTMLInputElement>(null);
  const [soa, setSoa] = useState(blankSoa);
  const [drafts, setDrafts] = useState<StatementOfAccount[]>([]);
  const [tab, setTab] = useState<"form" | "preview">("form");
  const [bytes, setBytes] = useState<Uint8Array | null>(null);
  const [busy, setBusy] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [storageError, setStorageError] = useState<string | null>(null);
  const total = useMemo(() => totalOutstanding(soa.invoices), [soa.invoices]);
  const validation = validateStatementOfAccount(soa);

  useEffect(() => {
    try {
      const saved = listSoaDrafts();
      setDrafts(saved);
      setStorageError(null);
      if (draftId) {
        const found = saved.find((draft) => draft.id === draftId);
        if (found) setSoa(found);
        else setStorageError("This browser does not have the requested SOA draft.");
      } else {
        setSoa(blankSoa());
      }
    } catch (error) {
      setStorageError(
        error instanceof Error ? error.message : "Saved SOA drafts could not be loaded.",
      );
    }
  }, [draftId]);

  useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(async () => {
      setBusy(true);
      try {
        const pdf = await buildStatementOfAccountPdf(soa);
        if (!cancelled) {
          setBytes(pdf);
          setPreviewError(null);
        }
      } catch (error) {
        if (!cancelled) {
          setBytes(null);
          setPreviewError(error instanceof Error ? error.message : String(error));
        }
      } finally {
        if (!cancelled) setBusy(false);
      }
    }, 350);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [soa]);

  const update = <K extends keyof StatementOfAccount>(key: K, value: StatementOfAccount[K]) =>
    setSoa((current) => ({ ...current, [key]: value }));
  const updateInvoice = (id: string, patch: Partial<SoaInvoice>) =>
    setSoa((current) => ({
      ...current,
      invoices: current.invoices.map((invoice) =>
        invoice.id === id ? { ...invoice, ...patch } : invoice,
      ),
    }));

  function navigateToDraft(id?: string) {
    void navigate({
      to: "/create/$type",
      params: { type: "statement-of-account" },
      search: { from: id },
    });
  }

  function onSaveDraft(): StatementOfAccount | null {
    try {
      const saved = saveSoaDraft(soa);
      setSoa(saved);
      setDrafts(listSoaDrafts());
      setStorageError(null);
      navigateToDraft(saved.id);
      toast.success("SOA draft saved in this browser.");
      return saved;
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save this SOA draft.");
      return null;
    }
  }

  async function onDownload(saveFirst: boolean) {
    if (validation) {
      toast.error(validation);
      return;
    }
    const saved = saveFirst ? onSaveDraft() : null;
    if (saveFirst && !saved) return;
    try {
      const pdf = await buildStatementOfAccountPdf(soa);
      const filename =
        `Statement of Account - ${soa.customer_name.trim() || "Customer"} - ${formatDate(soa.date)}.pdf`
          .replace(/[\\/:*?"<>|]+/g, "-")
          .slice(0, 120);
      downloadBytes(pdf, filename);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not generate the SOA PDF.");
    }
  }

  function onDeleteDraft(id: string) {
    try {
      deleteSoaDraft(id);
      setDrafts(listSoaDrafts());
      if (soa.id === id) navigateToDraft();
      toast.success("SOA draft deleted from this browser.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not delete the SOA draft.");
    }
  }

  function downloadJsonTemplate() {
    const blob = new Blob([statementOfAccountJsonTemplate()], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "statement-of-account-template.json";
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30_000);
  }

  async function onImportJson(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const file = input.files?.[0];
    if (!file) return;
    try {
      if (file.size > 1_000_000) throw new Error("SOA JSON files must be smaller than 1 MB.");
      const imported = importStatementOfAccountJson(await file.text(), soa);
      if (!imported.ok) throw new Error(imported.error);
      setSoa(imported.statement);
      toast.success("SOA form filled from JSON. Review it before saving or downloading.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not import the SOA JSON file.");
    } finally {
      input.value = "";
    }
  }

  const form = (
    <div className="space-y-4">
      <Section
        title="Statement details"
        action={
          <div className="flex flex-wrap gap-2">
            <Button type="button" size="sm" variant="outline" onClick={downloadJsonTemplate}>
              <Download className="h-4 w-4" /> JSON Template
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => importInput.current?.click()}
            >
              <Upload className="h-4 w-4" /> Import JSON
            </Button>
          </div>
        }
      >
        <input
          ref={importInput}
          type="file"
          accept=".json,application/json"
          aria-label="Import SOA JSON file"
          className="sr-only"
          onChange={onImportJson}
        />
        <p className="mb-3 text-xs text-muted-foreground">
          Download the JSON template, fill in the customer and invoice details, then import it here.
          The outstanding total is calculated automatically.
        </p>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Statement date *" htmlFor="soa-date">
            <Input
              id="soa-date"
              type="date"
              value={soa.date}
              onChange={(event) => update("date", event.target.value)}
            />
          </Field>
          <Field label="Currency *" htmlFor="soa-currency">
            <Input
              id="soa-currency"
              value={soa.currency}
              onChange={(event) => update("currency", event.target.value)}
              maxLength={8}
            />
          </Field>
          <Field
            label="To / Customer / Department *"
            htmlFor="soa-customer"
            className="sm:col-span-2"
          >
            <Input
              id="soa-customer"
              value={soa.customer_name}
              onChange={(event) => update("customer_name", event.target.value)}
              placeholder="e.g. Finance Department"
            />
          </Field>
          <Field label="Customer address" htmlFor="soa-address" className="sm:col-span-2">
            <Textarea
              id="soa-address"
              value={soa.customer_address}
              onChange={(event) => update("customer_address", event.target.value)}
              rows={2}
              placeholder="Up to two printed lines"
            />
          </Field>
          <Field label="Subject" htmlFor="soa-subject" className="sm:col-span-2">
            <Input
              id="soa-subject"
              value={soa.subject}
              onChange={(event) => update("subject", event.target.value)}
            />
          </Field>
          <Field label="Payment note" htmlFor="soa-note" className="sm:col-span-2">
            <Textarea
              id="soa-note"
              value={soa.payment_note}
              onChange={(event) => update("payment_note", event.target.value)}
              rows={2}
            />
          </Field>
        </div>
      </Section>

      <Section
        title="Outstanding invoices"
        action={
          <Button
            type="button"
            size="sm"
            variant="secondary"
            disabled={soa.invoices.length >= MAX_SOA_INVOICES}
            onClick={() =>
              update("invoices", [
                ...soa.invoices,
                { id: newSoaId(), invoice_number: "", po_number: "", amount: 0 },
              ])
            }
          >
            <Plus className="h-4 w-4" /> Add invoice
          </Button>
        }
      >
        <div className="space-y-3">
          {soa.invoices.map((invoice, index) => (
            <div key={invoice.id} className="rounded-md border bg-surface p-3">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-xs font-semibold text-muted-foreground">
                  S.No. {index + 1}
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={`Remove invoice row ${index + 1}`}
                  onClick={() => {
                    if (soa.invoices.length === 1) {
                      updateInvoice(invoice.id, { invoice_number: "", po_number: "", amount: 0 });
                    } else {
                      update(
                        "invoices",
                        soa.invoices.filter((row) => row.id !== invoice.id),
                      );
                    }
                  }}
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
              <div className="grid gap-3 sm:grid-cols-3">
                <Field label="Invoice number *" htmlFor={`soa-invoice-${invoice.id}`}>
                  <Input
                    id={`soa-invoice-${invoice.id}`}
                    value={invoice.invoice_number}
                    onChange={(event) =>
                      updateInvoice(invoice.id, { invoice_number: event.target.value })
                    }
                  />
                </Field>
                <Field label="PO number" htmlFor={`soa-po-${invoice.id}`}>
                  <Input
                    id={`soa-po-${invoice.id}`}
                    value={invoice.po_number}
                    onChange={(event) =>
                      updateInvoice(invoice.id, { po_number: event.target.value })
                    }
                  />
                </Field>
                <Field
                  label={`Invoice amount (${soa.currency.trim().toUpperCase() || "AED"}) *`}
                  htmlFor={`soa-amount-${invoice.id}`}
                >
                  <NumberInput
                    id={`soa-amount-${invoice.id}`}
                    min={0}
                    step="0.01"
                    value={invoice.amount}
                    onChange={(amount) => updateInvoice(invoice.id, { amount })}
                  />
                </Field>
              </div>
            </div>
          ))}
          <p className="text-xs text-muted-foreground">
            The reference template has space for up to {MAX_SOA_INVOICES} invoices on one page.
          </p>
        </div>
        <div className="mt-4 flex justify-between rounded-md bg-surface px-3 py-2 text-sm font-semibold">
          <span>Total outstanding</span>
          <span className="tabular">
            {soa.currency.trim().toUpperCase()} {formatMoney(total)}
          </span>
        </div>
      </Section>

      <Section title="Saved SOA drafts">
        <p className="mb-3 text-xs text-muted-foreground">
          Drafts are stored only in this browser and are not included in shared document history.
        </p>
        {storageError && (
          <p role="alert" className="mb-3 text-sm text-destructive">
            {storageError}
          </p>
        )}
        {drafts.length ? (
          <div className="space-y-2">
            {drafts.map((draft) => (
              <div key={draft.id} className="flex items-center gap-2 rounded-md border p-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{draft.customer_name}</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {formatDate(draft.date)} · {draft.currency.toUpperCase()}{" "}
                    {formatMoney(totalOutstanding(draft.invoices))}
                  </p>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => navigateToDraft(draft.id)}
                >
                  Open
                </Button>
                <AlertDialog>
                  <AlertDialogTrigger asChild>
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      aria-label={`Delete SOA draft for ${draft.customer_name}`}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </AlertDialogTrigger>
                  <AlertDialogContent>
                    <AlertDialogHeader>
                      <AlertDialogTitle>Delete this SOA draft?</AlertDialogTitle>
                      <AlertDialogDescription>
                        This removes the draft from this browser only.
                      </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                      <AlertDialogCancel>Cancel</AlertDialogCancel>
                      <AlertDialogAction onClick={() => onDeleteDraft(draft.id)}>
                        Delete
                      </AlertDialogAction>
                    </AlertDialogFooter>
                  </AlertDialogContent>
                </AlertDialog>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">No saved SOA drafts in this browser.</p>
        )}
      </Section>
    </div>
  );

  return (
    <div className="mx-auto max-w-[1600px] px-3 py-4 sm:px-6">
      <PageHeader
        eyebrow="Create"
        title="Statement of Account"
        description="Prepare an outstanding-invoice statement using the supplied AIN template."
        actions={
          <>
            <Button asChild variant="ghost" size="sm">
              <Link to="/">Back to dashboard</Link>
            </Button>
            <Button variant="outline" size="sm" onClick={onSaveDraft}>
              <Save className="h-4 w-4" /> Save Draft
            </Button>
            <Button variant="outline" size="sm" onClick={() => void onDownload(false)}>
              <Download className="h-4 w-4" /> Download PDF
            </Button>
            <Button variant="brand" size="sm" onClick={() => void onDownload(true)}>
              <FileCheck2 className="h-4 w-4" /> Save & Generate
            </Button>
          </>
        }
      />
      {validation && (
        <p role="status" className="mt-3 text-sm text-muted-foreground">
          {validation}
        </p>
      )}
      <div className="my-4 lg:hidden">
        <Tabs value={tab} onValueChange={(value) => setTab(value as "form" | "preview")}>
          <TabsList className="grid w-full grid-cols-2">
            <TabsTrigger value="form">Statement form</TabsTrigger>
            <TabsTrigger value="preview">PDF preview</TabsTrigger>
          </TabsList>
        </Tabs>
      </div>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] xl:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
        <div className={cn(tab === "form" ? "block" : "hidden", "lg:block")}>{form}</div>
        <div className={cn(tab === "preview" ? "block" : "hidden", "lg:block")}>
          <div className="lg:sticky lg:top-16 lg:max-h-[calc(100vh-5rem)] lg:overflow-auto lg:rounded-lg">
            <div className="rounded-xl border bg-muted/60 p-3 shadow-card sm:p-5">
              <PdfPreview bytes={bytes} busy={busy} error={previewError} />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

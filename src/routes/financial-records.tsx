import { createFileRoute, useNavigate } from "@tanstack/react-router";
import {
  BadgeCheck,
  CalendarDays,
  Eye,
  FileText,
  ListChecks,
  Pencil,
  Plus,
  Search,
  Trash2,
} from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { PageHeader } from "@/components/app/PageHeader";
import { ProfitLossChart } from "@/components/app/ProfitLossChart";
import { ProfitLossRecordDialog } from "@/components/app/ProfitLossRecordDialog";
import { Section } from "@/components/app/fields";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useDeleteProfitLossRecord, useProfitLossRecords } from "@/lib/profit-loss-queries";
import {
  calculateRecord,
  currentMonthKey,
  filterProfitLossByPeriod,
  formatMoney,
  formatMonth,
  formatPercent,
  searchProfitLossRecords,
  summarizeProfitLoss,
  type ProfitLossRecord,
} from "@/lib/profit-loss";

type FinancialRecordsSearch = { month?: string; q?: string };

export const Route = createFileRoute("/financial-records")({
  ssr: false,
  validateSearch: (search): FinancialRecordsSearch => {
    const result: FinancialRecordsSearch = {};
    if (
      typeof search["month"] === "string" &&
      (search["month"] === "all" || /^\d{4}-(0[1-9]|1[0-2])$/.test(search["month"]))
    ) {
      result.month = search["month"];
    }
    if (typeof search["q"] === "string") result.q = search["q"];
    return result;
  },
  head: () => ({
    meta: [
      { title: "Financial Records — AIN General Trading LLC" },
      {
        name: "description",
        content: "Review invoice records, purchase orders, cost breakdowns and financial outcomes.",
      },
    ],
  }),
  component: FinancialRecordsPage,
});

function FinancialRecordsPage() {
  const search = Route.useSearch();
  const navigate = useNavigate({ from: "/financial-records" });
  const selectedPeriod = search.month ?? "all";
  const periodLabel = selectedPeriod === "all" ? "All time" : formatMonth(selectedPeriod);
  const query = search.q ?? "";
  const { data: records = [], isLoading, isError, error } = useProfitLossRecords();
  const [detailRecord, setDetailRecord] = useState<ProfitLossRecord | null>(null);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editing, setEditing] = useState<ProfitLossRecord | null>(null);
  const [deleting, setDeleting] = useState<ProfitLossRecord | null>(null);
  const deleteRecord = useDeleteProfitLossRecord();

  const periodRecords = useMemo(
    () => filterProfitLossByPeriod(records, selectedPeriod),
    [records, selectedPeriod],
  );
  const visibleRecords = useMemo(
    () =>
      searchProfitLossRecords(periodRecords, query).sort(
        (left, right) =>
          right.invoice_date.localeCompare(left.invoice_date) ||
          right.created_at.localeCompare(left.created_at),
      ),
    [periodRecords, query],
  );
  const summary = useMemo(() => summarizeProfitLoss(periodRecords), [periodRecords]);
  const overview = useMemo(
    () => [
      {
        label: "Records in view",
        value: String(visibleRecords.length),
        detail: periodLabel,
        icon: FileText,
        tone: "bg-accent text-primary",
      },
      {
        label: "PO-linked records",
        value: String(visibleRecords.filter((record) => record.po_number.trim()).length),
        detail: "With a purchase order reference",
        icon: BadgeCheck,
        tone: "bg-secondary text-secondary-foreground",
      },
      {
        label: "Cost line items",
        value: String(visibleRecords.reduce((count, record) => count + record.costs.length, 0)),
        detail: "Across the displayed records",
        icon: ListChecks,
        tone: "bg-brand/25 text-brand-foreground",
      },
    ],
    [periodLabel, visibleRecords],
  );

  const openNew = () => {
    setEditing(null);
    setEditorOpen(true);
  };
  const openEdit = (record: ProfitLossRecord) => {
    setEditing(record);
    setEditorOpen(true);
  };
  const confirmDelete = async () => {
    if (!deleting) return;
    try {
      await deleteRecord.mutateAsync(deleting.id);
      toast.success(`${deleting.invoice_number} removed from Financial Records.`);
      setDeleting(null);
      setDetailRecord(null);
    } catch (caught) {
      toast.error(caught instanceof Error ? caught.message : "The record could not be deleted.");
    }
  };

  return (
    <div className="mx-auto max-w-[1600px] space-y-6 px-3 py-6 sm:px-6">
      <PageHeader
        eyebrow="Finance workspace"
        title="Financial Records"
        description="A detailed register of customer invoices, purchase orders, cost entries and calculated outcomes."
        actions={
          <Button variant="brand" onClick={openNew}>
            <Plus className="h-4 w-4" /> Add financial record
          </Button>
        }
      />

      <section
        aria-label="Financial record filters"
        className="flex flex-col gap-3 rounded-xl border bg-card p-4 shadow-card lg:flex-row lg:items-end lg:justify-between"
      >
        <div className="flex flex-wrap items-end gap-2">
          <div>
            <label
              htmlFor="financial-records-period"
              className="mb-1.5 block text-xs font-medium text-muted-foreground"
            >
              Record period
            </label>
            <select
              id="financial-records-period"
              className="h-9 rounded-md border border-input bg-background px-3 text-sm shadow-sm"
              value={selectedPeriod === "all" ? "all" : "month"}
              onChange={(event) => {
                const month = event.target.value === "all" ? "all" : currentMonthKey();
                void navigate({ search: (previous) => ({ ...previous, month }) });
              }}
            >
              <option value="all">All records</option>
              <option value="month">Choose a month</option>
            </select>
          </div>
          {selectedPeriod !== "all" && (
            <div className="relative">
              <label
                htmlFor="financial-records-month"
                className="mb-1.5 block text-xs font-medium text-muted-foreground"
              >
                Month and year
              </label>
              <CalendarDays className="pointer-events-none absolute bottom-2.5 left-3 h-4 w-4 text-primary" />
              <Input
                id="financial-records-month"
                type="month"
                value={selectedPeriod}
                onChange={(event) => {
                  if (event.target.value) {
                    void navigate({
                      search: (previous) => ({ ...previous, month: event.target.value }),
                    });
                  }
                }}
                className="w-44 pl-10 pr-3 [&::-webkit-calendar-picker-indicator]:cursor-pointer [&::-webkit-calendar-picker-indicator]:opacity-80 dark:[&::-webkit-calendar-picker-indicator]:invert"
              />
            </div>
          )}
          {selectedPeriod !== currentMonthKey() && (
            <Button
              variant="outline"
              onClick={() =>
                void navigate({ search: (previous) => ({ ...previous, month: currentMonthKey() }) })
              }
            >
              Current month
            </Button>
          )}
        </div>
        <div className="relative w-full lg:max-w-sm">
          <label
            htmlFor="financial-records-search"
            className="mb-1.5 block text-xs font-medium text-muted-foreground"
          >
            Search financial records
          </label>
          <Search className="pointer-events-none absolute bottom-2.5 left-3 h-4 w-4 text-muted-foreground" />
          <Input
            id="financial-records-search"
            value={query}
            onChange={(event) =>
              void navigate({ search: (previous) => ({ ...previous, q: event.target.value }) })
            }
            placeholder="Customer, invoice or PO number"
            className="pl-9"
          />
        </div>
      </section>

      {isError ? (
        <div
          role="alert"
          className="rounded-xl border border-destructive/30 bg-destructive/10 p-4 text-sm text-destructive"
        >
          {error instanceof Error ? error.message : "Financial records could not be loaded."}
        </div>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            {overview.map((item) => (
              <section key={item.label} className="rounded-xl border bg-card p-4 shadow-card">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-xs font-medium text-muted-foreground">{item.label}</p>
                    <p className="mt-1 tabular text-2xl font-semibold tracking-tight text-foreground">
                      {isLoading ? "—" : item.value}
                    </p>
                  </div>
                  <span
                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${item.tone}`}
                  >
                    <item.icon className="h-4 w-4" />
                  </span>
                </div>
                <p className="mt-2 text-xs text-muted-foreground">{item.detail}</p>
              </section>
            ))}
          </div>

          <Section
            title={`Financial movement · ${periodLabel}`}
            action={
              <span className="text-xs text-muted-foreground">
                Based on {periodRecords.length} record{periodRecords.length === 1 ? "" : "s"}
              </span>
            }
          >
            {isLoading ? (
              <div className="flex min-h-64 items-center justify-center text-sm text-muted-foreground">
                Loading financial trends…
              </div>
            ) : (
              <ProfitLossChart summary={summary} records={periodRecords} period={selectedPeriod} />
            )}
          </Section>

          <Section
            title="Invoice register"
            action={
              <span className="text-xs text-muted-foreground">
                {visibleRecords.length} record{visibleRecords.length === 1 ? "" : "s"}
              </span>
            }
          >
            {isLoading ? (
              <div className="p-8 text-center text-sm text-muted-foreground">
                Loading financial records…
              </div>
            ) : visibleRecords.length === 0 ? (
              <div className="rounded-lg border border-dashed px-4 py-12 text-center">
                <FileText className="mx-auto h-8 w-8 text-muted-foreground/60" />
                <p className="mt-3 text-sm font-semibold text-foreground">
                  {records.length === 0 ? "No financial records yet" : "No matching records"}
                </p>
                <p className="mx-auto mt-1 max-w-md text-sm text-muted-foreground">
                  {records.length === 0
                    ? "Add a record to track its invoice, purchase order, individual costs and calculated result."
                    : "Change the period or search terms to find the financial record you need."}
                </p>
                {records.length === 0 && (
                  <Button className="mt-4" variant="outline" onClick={openNew}>
                    <Plus className="h-4 w-4" /> Add financial record
                  </Button>
                )}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[980px] border-collapse text-sm">
                  <thead>
                    <tr className="border-b bg-surface/70 text-left text-[11px] uppercase tracking-wider text-muted-foreground">
                      <th className="px-4 py-3 font-medium">Invoice / customer</th>
                      <th className="px-3 py-3 font-medium">PO reference</th>
                      <th className="px-3 py-3 font-medium">Invoice date</th>
                      <th className="px-3 py-3 text-right font-medium">Invoice amount</th>
                      <th className="px-3 py-3 font-medium">Cost details</th>
                      <th className="px-3 py-3 text-right font-medium">Net result</th>
                      <th className="px-4 py-3 text-right font-medium">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {visibleRecords.map((record) => {
                      const result = calculateRecord(record);
                      return (
                        <tr
                          key={record.id}
                          className="bg-card transition-colors hover:bg-accent/30"
                        >
                          <td className="max-w-64 px-4 py-3">
                            <p className="truncate font-semibold text-primary">
                              {record.invoice_number}
                            </p>
                            <p className="mt-0.5 truncate text-xs text-muted-foreground">
                              {record.customer_name}
                            </p>
                          </td>
                          <td className="px-3 py-3 text-muted-foreground">
                            {record.po_number || "—"}
                          </td>
                          <td className="px-3 py-3 tabular text-muted-foreground">
                            {record.invoice_date}
                          </td>
                          <td className="px-3 py-3 text-right tabular font-medium">
                            {formatMoney(record.invoice_amount)}
                          </td>
                          <td className="px-3 py-3">
                            <p className="font-medium tabular">{formatMoney(result.totalCost)}</p>
                            <p className="mt-0.5 text-xs text-muted-foreground">
                              {record.costs.length} item{record.costs.length === 1 ? "" : "s"} ·{" "}
                              {formatMoney(result.subtotal)} + VAT
                            </p>
                          </td>
                          <td className="px-3 py-3 text-right">
                            <p
                              className={`tabular font-semibold ${
                                result.profit < 0 ? "text-destructive" : "text-success"
                              }`}
                            >
                              {formatMoney(result.profit)}
                            </p>
                            <p className="mt-0.5 text-xs tabular text-muted-foreground">
                              {formatPercent(result.margin)} margin
                            </p>
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex justify-end gap-1">
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                aria-label={`View details for ${record.invoice_number}`}
                                onClick={() => setDetailRecord(record)}
                              >
                                <Eye className="h-4 w-4" />
                              </Button>
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                aria-label={`Edit ${record.invoice_number}`}
                                onClick={() => openEdit(record)}
                              >
                                <Pencil className="h-4 w-4" />
                              </Button>
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                aria-label={`Delete ${record.invoice_number}`}
                                onClick={() => setDeleting(record)}
                              >
                                <Trash2 className="h-4 w-4 text-destructive" />
                              </Button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Section>
        </>
      )}

      <Dialog open={detailRecord !== null} onOpenChange={(open) => !open && setDetailRecord(null)}>
        <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
          {detailRecord && (
            <FinancialRecordDetails
              record={detailRecord}
              onEdit={() => {
                openEdit(detailRecord);
                setDetailRecord(null);
              }}
            />
          )}
        </DialogContent>
      </Dialog>

      <ProfitLossRecordDialog
        open={editorOpen}
        onOpenChange={setEditorOpen}
        record={editing}
        recordLabel="Financial Record"
      />

      <AlertDialog
        open={deleting !== null}
        onOpenChange={(open) => !open && !deleteRecord.isPending && setDeleting(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this financial record?</AlertDialogTitle>
            <AlertDialogDescription>
              {deleting?.invoice_number} for {deleting?.customer_name} will be removed from shared
              Financial Records. This does not delete any existing tax invoice document.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleteRecord.isPending}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={deleteRecord.isPending}
              onClick={(event) => {
                event.preventDefault();
                void confirmDelete();
              }}
            >
              {deleteRecord.isPending ? "Deleting…" : "Delete Record"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function FinancialRecordDetails({
  record,
  onEdit,
}: {
  record: ProfitLossRecord;
  onEdit: () => void;
}) {
  const result = calculateRecord(record);

  return (
    <>
      <DialogHeader>
        <DialogTitle>Invoice record details</DialogTitle>
        <DialogDescription>
          {record.invoice_number} · {record.customer_name} · {record.invoice_date}
        </DialogDescription>
      </DialogHeader>
      <div className="space-y-5">
        <div className="grid gap-3 sm:grid-cols-3">
          <DetailItem label="Customer" value={record.customer_name} />
          <DetailItem label="Invoice number" value={record.invoice_number} />
          <DetailItem label="Purchase order" value={record.po_number || "—"} />
          <DetailItem label="Invoice date" value={record.invoice_date} />
          <DetailItem label="Invoice amount" value={formatMoney(record.invoice_amount)} />
          <DetailItem label="Cost entries" value={String(record.costs.length)} />
        </div>

        <div className="overflow-hidden rounded-lg border">
          <div className="border-b bg-surface/70 px-4 py-3">
            <h3 className="text-sm font-semibold text-primary">Cost breakdown</h3>
            <p className="mt-0.5 text-xs text-muted-foreground">
              The saved costs with VAT and total cost calculated at the approved 5% rate.
            </p>
          </div>
          <div className="divide-y">
            {record.costs.map((cost, index) => (
              <div
                key={`${record.id}-cost-${index}`}
                className="flex items-center justify-between gap-4 px-4 py-2.5 text-sm"
              >
                <span className="text-muted-foreground">Cost item {index + 1}</span>
                <span className="tabular font-medium">{formatMoney(cost)}</span>
              </div>
            ))}
          </div>
          <div className="space-y-2 border-t bg-surface/40 px-4 py-3">
            <DetailTotal label="Cost subtotal" value={formatMoney(result.subtotal)} />
            <DetailTotal label="VAT (5%)" value={formatMoney(result.vat)} />
            <DetailTotal
              label="Total cost including VAT"
              value={formatMoney(result.totalCost)}
              bold
            />
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <DetailItem label="Invoice amount" value={formatMoney(record.invoice_amount)} />
          <DetailItem
            label="Profit / loss"
            value={formatMoney(result.profit)}
            valueClassName={result.profit < 0 ? "text-destructive" : "text-success"}
          />
          <DetailItem label="Profit margin" value={formatPercent(result.margin)} />
        </div>

        <div className="flex justify-end">
          <Button variant="outline" onClick={onEdit}>
            <Pencil className="h-4 w-4" /> Edit record
          </Button>
        </div>
      </div>
    </>
  );
}

function DetailItem({
  label,
  value,
  valueClassName,
}: {
  label: string;
  value: string;
  valueClassName?: string;
}) {
  return (
    <div className="rounded-lg border bg-card p-3">
      <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
        {label}
      </p>
      <p
        className={`mt-1 break-words text-sm font-semibold ${valueClassName ?? "text-foreground"}`}
      >
        {value}
      </p>
    </div>
  );
}

function DetailTotal({
  label,
  value,
  bold = false,
}: {
  label: string;
  value: string;
  bold?: boolean;
}) {
  return (
    <div
      className={`flex justify-between gap-4 text-sm ${bold ? "border-t pt-2 font-semibold" : ""}`}
    >
      <span className={bold ? "" : "text-muted-foreground"}>{label}</span>
      <span className="tabular">{value}</span>
    </div>
  );
}

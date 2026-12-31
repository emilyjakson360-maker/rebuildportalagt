import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import {
  ArrowRight,
  ArrowUpRight,
  CalendarDays,
  CalendarClock,
  CircleDollarSign,
  FileText,
  Receipt,
  Truck,
  TrendingDown,
  TrendingUp,
  WalletCards,
  Percent,
} from "lucide-react";
import { useMemo, useRef } from "react";
import { PageHeader } from "@/components/app/PageHeader";
import { ProfitLossChart } from "@/components/app/ProfitLossChart";
import { Section } from "@/components/app/fields";
import { StatusBadge } from "@/components/app/StatusBadge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useCustomers, useDocuments } from "@/lib/queries";
import { formatDate, formatMoney, todayISO } from "@/lib/calc";
import { DOC_LABEL, DOC_SLUG, type DocType } from "@/lib/types";
import { useProfitLossRecords } from "@/lib/profit-loss-queries";
import {
  currentMonthKey,
  filterProfitLossByPeriod,
  formatMonth,
  formatPercent,
  summarizeProfitLoss,
} from "@/lib/profit-loss";

type DashboardSearch = { month?: string };

const quickCreate: { type: DocType; icon: typeof FileText; detail: string }[] = [
  { type: "quotation", icon: FileText, detail: "Prepare a proposal for a customer" },
  { type: "tax_invoice", icon: Receipt, detail: "Create a tax-ready invoice" },
  { type: "delivery_note", icon: Truck, detail: "Record an outgoing delivery" },
];

function formatActivityDate(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Recently updated";
  return new Intl.DateTimeFormat("en", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
}

export const Route = createFileRoute("/")({
  ssr: false,
  validateSearch: (search): DashboardSearch => {
    const month = search["month"];
    return typeof month === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(month) ? { month } : {};
  },
  head: () => ({
    meta: [
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { title: "Dashboard — AIN General Trading LLC" },
      {
        name: "description",
        content:
          "Business overview, recent documents and monthly financial performance for AIN General Trading LLC.",
      },
      { property: "og:title", content: "Dashboard — AIN General Trading LLC" },
      {
        property: "og:description",
        content: "Business overview, recent documents and monthly financial performance.",
      },
    ],
  }),
  component: Dashboard,
});

function Dashboard() {
  const search = Route.useSearch();
  const navigate = useNavigate({ from: "/" });
  const monthInputRef = useRef<HTMLInputElement>(null);
  const selectedMonth = search.month ?? currentMonthKey();
  const {
    data: records = [],
    isLoading: isLoadingFinancials,
    isError: hasFinancialError,
    error: financialError,
  } = useProfitLossRecords();
  const {
    data: documents = [],
    isLoading: isLoadingDocuments,
    isError: hasDocumentsError,
    error: documentsError,
  } = useDocuments();
  const {
    data: customers = [],
    isLoading: isLoadingCustomers,
    isError: hasCustomersError,
    error: customersError,
  } = useCustomers();
  const monthRecords = useMemo(
    () => filterProfitLossByPeriod(records, selectedMonth),
    [records, selectedMonth],
  );
  const summary = useMemo(() => summarizeProfitLoss(monthRecords), [monthRecords]);
  const monthDocuments = useMemo(
    () => documents.filter((document) => document.date.startsWith(selectedMonth)),
    [documents, selectedMonth],
  );
  const monthInvoices = monthDocuments.filter((document) => document.type === "tax_invoice");
  const issuedMonthInvoices = monthInvoices.filter((document) => document.status === "issued");
  const issuedMonthInvoiceValue = issuedMonthInvoices.reduce(
    (total, document) => total + (document.totals?.total ?? 0),
    0,
  );
  const today = todayISO();
  const upcomingInvoices = documents
    .filter(
      (document) =>
        document.type === "tax_invoice" &&
        document.status === "issued" &&
        /^\d{4}-\d{2}-\d{2}$/.test(document.due_date) &&
        document.due_date >= today,
    )
    .sort((a, b) => a.due_date.localeCompare(b.due_date))
    .slice(0, 5);
  const recentDocuments = documents.slice(0, 5);
  const openMonthPicker = () => {
    const input = monthInputRef.current;
    if (!input) return;
    if (typeof input.showPicker === "function") {
      input.showPicker();
    } else {
      input.focus();
      input.click();
    }
  };

  const metrics = [
    {
      label: "P&L invoice amount",
      value: hasFinancialError
        ? "Unavailable"
        : isLoadingFinancials
          ? "…"
          : formatMoney(summary.invoiceAmount),
      unit: "AED",
      note: hasFinancialError
        ? "P&L data could not be loaded"
        : `${monthRecords.length} ${monthRecords.length === 1 ? "record" : "records"} · ${formatMonth(selectedMonth)}`,
      icon: CircleDollarSign,
      cardStyle: "border-chart-1/20 bg-chart-1/[0.05]",
      accentStyle: "bg-chart-1",
      iconStyle: "bg-chart-1/15 text-chart-1",
      valueStyle: "text-chart-1",
    },
    {
      label: "P&L costs + VAT",
      value: hasFinancialError
        ? "Unavailable"
        : isLoadingFinancials
          ? "…"
          : formatMoney(summary.totalCost),
      unit: "AED",
      note: `${monthRecords.length} cost ${monthRecords.length === 1 ? "record" : "records"}`,
      icon: WalletCards,
      cardStyle: "border-brand/30 bg-brand/[0.12]",
      accentStyle: "bg-brand",
      iconStyle: "bg-brand/35 text-brand-foreground",
      valueStyle: "text-brand-foreground",
    },
    {
      label: "Net profit / loss",
      value: hasFinancialError
        ? "Unavailable"
        : isLoadingFinancials
          ? "…"
          : formatMoney(summary.profit),
      unit: "AED",
      note: `From P&L records · ${formatMonth(selectedMonth)}`,
      icon: summary.profit < 0 ? TrendingDown : TrendingUp,
      cardStyle:
        summary.profit < 0
          ? "border-destructive/20 bg-destructive/[0.05]"
          : "border-success/20 bg-success/[0.05]",
      accentStyle: summary.profit < 0 ? "bg-destructive" : "bg-success",
      iconStyle:
        summary.profit < 0 ? "bg-destructive/10 text-destructive" : "bg-success/10 text-success",
      valueStyle: summary.profit < 0 ? "text-destructive" : "text-success",
    },
    {
      label: "Profit margin",
      value: hasFinancialError
        ? "Unavailable"
        : isLoadingFinancials
          ? "…"
          : formatPercent(summary.margin),
      unit: "overall",
      note: "Calculated from P&L invoice and cost totals",
      icon: Percent,
      cardStyle:
        summary.margin < 0
          ? "border-destructive/20 bg-destructive/[0.05]"
          : "border-chart-4/20 bg-chart-4/[0.06]",
      accentStyle: summary.margin < 0 ? "bg-destructive" : "bg-chart-4",
      iconStyle:
        summary.margin < 0
          ? "bg-destructive/10 text-destructive"
          : "bg-chart-4/15 text-chart-4",
      valueStyle: summary.margin < 0 ? "text-destructive" : "text-chart-4",
    },
  ];

  return (
    <div className="mx-auto max-w-7xl space-y-6 px-3 py-6 sm:px-6">
      <PageHeader
        eyebrow="Your workspace"
        title="Dashboard"
        description="A clear view of your documents, customers and financial performance."
        actions={
          <>
            <div className="relative">
              <button
                type="button"
                aria-label="Open month picker"
                onClick={openMonthPicker}
                className="absolute left-2.5 top-1/2 z-10 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded text-muted-foreground transition-colors hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <CalendarDays className="h-4 w-4" />
              </button>
              <Input
                ref={monthInputRef}
                type="month"
                aria-label="Dashboard month and year"
                value={selectedMonth}
                onChange={(event) => {
                  if (event.target.value) void navigate({ search: { month: event.target.value } });
                }}
                className="w-44 pl-9"
              />
            </div>
            <Button asChild variant="brand">
              <Link
                to="/create/$type"
                params={{ type: DOC_SLUG.quotation }}
                search={{ from: undefined }}
              >
                <FileText className="h-4 w-4" /> New quotation
              </Link>
            </Button>
          </>
        }
      />

      {hasDocumentsError && (
        <div
          role="alert"
          className="rounded-xl border border-destructive/30 bg-destructive/10 p-4 text-sm text-destructive"
        >
          {documentsError instanceof Error
            ? documentsError.message
            : "Documents could not be loaded."}
        </div>
      )}
      {hasCustomersError && (
        <div
          role="alert"
          className="rounded-xl border border-destructive/30 bg-destructive/10 p-4 text-sm text-destructive"
        >
          {customersError instanceof Error
            ? customersError.message
            : "Customers could not be loaded."}
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {metrics.map((metric) => (
          <section
            key={metric.label}
            className={`group relative overflow-hidden rounded-xl border p-4 shadow-card transition-all hover:-translate-y-0.5 hover:shadow-lift sm:p-5 ${metric.cardStyle}`}
          >
            <span
              className={`absolute inset-x-0 top-0 h-1 opacity-50 ${metric.accentStyle}`}
              aria-hidden
            />
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-medium text-muted-foreground">{metric.label}</p>
                <div className="mt-3 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                  <p
                    className={`tabular text-2xl font-semibold tracking-tight ${metric.valueStyle ?? "text-foreground"}`}
                  >
                    {metric.value}
                  </p>
                  <span className="text-[11px] text-muted-foreground">{metric.unit}</span>
                </div>
              </div>
              <span
                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${metric.iconStyle}`}
              >
                <metric.icon className="h-[18px] w-[18px]" />
              </span>
            </div>
            <p className="mt-3 border-t pt-3 text-xs text-muted-foreground">{metric.note}</p>
          </section>
        ))}
      </div>

      {hasFinancialError ? (
        <div
          role="alert"
          className="rounded-xl border border-destructive/30 bg-destructive/10 p-4 text-sm text-destructive"
        >
          {financialError instanceof Error
            ? financialError.message
            : "Profit & Loss records could not be loaded."}
        </div>
      ) : (
        <Section
          title={`Financial performance · ${formatMonth(selectedMonth)}`}
          action={
            <Button asChild variant="ghost" size="sm">
              <Link to="/profitloss" search={{ month: selectedMonth }}>
                Full report <ArrowRight className="h-4 w-4" />
              </Link>
            </Button>
          }
        >
          {isLoadingFinancials ? (
            <div className="flex min-h-72 items-center justify-center text-sm text-muted-foreground">
              Loading financial overview…
            </div>
          ) : (
            <ProfitLossChart summary={summary} records={monthRecords} period={selectedMonth} />
          )}
        </Section>
      )}

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.45fr)_minmax(300px,0.8fr)]">
        <Section
          title={`Cash flow snapshot · ${formatMonth(selectedMonth)}`}
          action={
            <Button asChild variant="ghost" size="sm">
              <Link to="/profitloss" search={{ month: selectedMonth }}>
                P&L details <ArrowRight className="h-4 w-4" />
              </Link>
            </Button>
          }
        >
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-chart-1/20 bg-chart-1/[0.05] p-4">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-medium text-muted-foreground">Issued tax invoices</p>
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-chart-1/15 text-chart-1">
                  <CircleDollarSign className="h-4 w-4" />
                </span>
              </div>
              <p className="mt-3 break-words text-lg font-semibold tabular text-chart-1">
                {hasDocumentsError
                  ? "Unavailable"
                  : isLoadingDocuments
                    ? "…"
                    : `AED ${formatMoney(issuedMonthInvoiceValue)}`}
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">
                {hasDocumentsError
                  ? "Invoice data could not be loaded"
                  : isLoadingDocuments
                    ? "Loading invoices…"
                    : `${issuedMonthInvoices.length} issued this month`}
              </p>
            </div>
            <div className="rounded-xl border border-brand/25 bg-brand/[0.08] p-4">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-medium text-muted-foreground">P&amp;L costs + VAT</p>
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand/25 text-brand-foreground">
                  <WalletCards className="h-4 w-4" />
                </span>
              </div>
              <p className="mt-3 break-words text-lg font-semibold tabular text-brand-foreground">
                {hasFinancialError
                  ? "Unavailable"
                  : isLoadingFinancials
                    ? "…"
                    : `AED ${formatMoney(summary.totalCost)}`}
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">
                {hasFinancialError
                  ? "P&L data could not be loaded"
                  : isLoadingFinancials
                    ? "Loading records…"
                    : `${monthRecords.length} cost ${monthRecords.length === 1 ? "record" : "records"}`}
              </p>
            </div>
            <div
              className={`rounded-xl border p-4 ${summary.profit < 0 ? "border-destructive/20 bg-destructive/[0.05]" : "border-success/20 bg-success/[0.05]"}`}
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-medium text-muted-foreground">P&amp;L net result</p>
                <span
                  className={`flex h-8 w-8 items-center justify-center rounded-lg ${summary.profit < 0 ? "bg-destructive/10 text-destructive" : "bg-success/10 text-success"}`}
                >
                  {summary.profit < 0 ? (
                    <TrendingDown className="h-4 w-4" />
                  ) : (
                    <TrendingUp className="h-4 w-4" />
                  )}
                </span>
              </div>
              <p
                className={`mt-3 break-words text-lg font-semibold tabular ${summary.profit < 0 ? "text-destructive" : "text-success"}`}
              >
                {hasFinancialError
                  ? "Unavailable"
                  : isLoadingFinancials
                    ? "…"
                    : `AED ${formatMoney(summary.profit)}`}
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">
                {hasFinancialError
                  ? "P&L data could not be loaded"
                  : isLoadingFinancials
                    ? "Loading records…"
                    : `${summary.margin.toFixed(2)}% margin in P&L`}
              </p>
            </div>
          </div>
          <p className="mt-4 rounded-lg bg-surface px-3.5 py-3 text-xs leading-5 text-muted-foreground">
            Record-based snapshot only: issued invoice values and Profit &amp; Loss entries are
            separate registers. Payments received and expenses paid are not tracked here.
          </p>
        </Section>

        <Section
          title="Upcoming invoice due dates"
          action={
            <Button asChild variant="ghost" size="sm">
              <Link to="/documents">
                Invoices <ArrowRight className="h-4 w-4" />
              </Link>
            </Button>
          }
        >
          {isLoadingDocuments ? (
            <div className="space-y-3 py-2" aria-label="Loading invoice due dates">
              {[1, 2, 3].map((item) => (
                <div key={item} className="h-12 animate-pulse rounded-lg bg-muted" />
              ))}
            </div>
          ) : hasDocumentsError ? (
            <p className="py-6 text-center text-sm text-muted-foreground">
              Invoice due dates are unavailable.
            </p>
          ) : upcomingInvoices.length ? (
            <div className="divide-y">
              {upcomingInvoices.map((invoice) => (
                <Link
                  key={invoice.id}
                  to="/documents/$id"
                  params={{ id: invoice.id }}
                  className="group flex items-center gap-3 py-3 first:pt-1 last:pb-1"
                >
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-brand/20 text-brand-foreground">
                    <CalendarClock className="h-4 w-4" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium group-hover:text-primary">
                      {invoice.customer.company_name || invoice.number}
                    </span>
                    <span className="mt-1 block truncate text-xs text-muted-foreground">
                      {invoice.number} · Due {formatDate(invoice.due_date)}
                    </span>
                  </span>
                  <span className="shrink-0 text-right">
                    <span className="block text-xs font-semibold tabular">
                      AED {formatMoney(invoice.totals?.total ?? 0)}
                    </span>
                    <span className="mt-1 block text-[10px] text-muted-foreground">Issued</span>
                  </span>
                </Link>
              ))}
            </div>
          ) : (
            <div className="py-7 text-center">
              <span className="mx-auto flex h-10 w-10 items-center justify-center rounded-xl bg-surface text-muted-foreground">
                <CalendarClock className="h-5 w-5" />
              </span>
              <p className="mt-3 text-sm font-medium">No upcoming due dates</p>
              <p className="mx-auto mt-1 max-w-xs text-xs leading-5 text-muted-foreground">
                Issued tax invoices with a future due date will appear here.
              </p>
            </div>
          )}
          <p className="mt-2 border-t pt-3 text-[11px] leading-5 text-muted-foreground">
            Due dates only; this list does not reflect whether an invoice has been paid.
          </p>
        </Section>
      </div>

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.55fr)_minmax(280px,0.8fr)]">
        <Section
          title="Recent activity"
          action={
            <Button asChild variant="ghost" size="sm">
              <Link to="/documents">
                All documents <ArrowRight className="h-4 w-4" />
              </Link>
            </Button>
          }
        >
          {isLoadingDocuments ? (
            <div className="space-y-3 py-2" aria-label="Loading recent documents">
              {[1, 2, 3].map((item) => (
                <div key={item} className="h-12 animate-pulse rounded-lg bg-muted" />
              ))}
            </div>
          ) : hasDocumentsError ? (
            <p className="py-8 text-center text-sm text-muted-foreground">
              Recent documents are unavailable until the connection is restored.
            </p>
          ) : recentDocuments.length ? (
            <div className="divide-y">
              {recentDocuments.map((document) => (
                <Link
                  key={document.id}
                  to="/documents/$id"
                  params={{ id: document.id }}
                  className="group flex items-center gap-3 py-3 first:pt-1 last:pb-1"
                >
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-accent text-primary">
                    {document.type === "quotation" ? (
                      <FileText className="h-4 w-4" />
                    ) : document.type === "delivery_note" ? (
                      <Truck className="h-4 w-4" />
                    ) : (
                      <Receipt className="h-4 w-4" />
                    )}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="truncate text-sm font-medium text-foreground group-hover:text-primary">
                        {document.number}
                      </span>
                      <StatusBadge status={document.status} />
                    </span>
                    <span className="mt-1 block truncate text-xs text-muted-foreground">
                      {document.customer.company_name || "No customer"} · {DOC_LABEL[document.type]}
                    </span>
                  </span>
                  <span className="shrink-0 text-right">
                    <span className="block text-xs text-muted-foreground">
                      Updated {formatActivityDate(document.updated_at)}
                    </span>
                    {document.type !== "delivery_note" && (
                      <span className="mt-1 block text-xs font-medium tabular text-foreground">
                        AED {formatMoney(document.totals?.total ?? 0)}
                      </span>
                    )}
                  </span>
                  <ArrowUpRight className="ml-1 h-4 w-4 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100" />
                </Link>
              ))}
            </div>
          ) : (
            <div className="py-8 text-center">
              <p className="text-sm font-medium">No documents yet</p>
              <p className="mt-1 text-xs text-muted-foreground">
                Create your first quotation to get started.
              </p>
            </div>
          )}
        </Section>

        <Section title="Create a document">
          <div className="space-y-2">
            {quickCreate.map(({ type, icon: Icon, detail }) => (
              <Link
                key={type}
                to="/create/$type"
                params={{ type: DOC_SLUG[type] }}
                search={{ from: undefined }}
                className="group flex items-center gap-3 rounded-lg border p-3 transition-colors hover:border-primary/30 hover:bg-accent/60"
              >
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-surface text-primary transition-colors group-hover:bg-primary group-hover:text-primary-foreground">
                  <Icon className="h-4 w-4" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium">{DOC_LABEL[type]}</span>
                  <span className="mt-0.5 block truncate text-xs text-muted-foreground">
                    {detail}
                  </span>
                </span>
                <ArrowRight className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary" />
              </Link>
            ))}
          </div>
          <div className="mt-4 rounded-lg bg-surface p-3.5">
            <p className="text-xs font-semibold text-foreground">Need a closer look?</p>
            <p className="mt-1 text-xs leading-5 text-muted-foreground">
              Review income, cost and margin trends in your complete financial register.
            </p>
            <Button asChild variant="link" className="mt-1 h-auto p-0 text-xs">
              <Link to="/profitloss" search={{ month: selectedMonth }}>
                Open Profit & Loss <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </Button>
          </div>
        </Section>
      </div>

      {!isLoadingCustomers && !hasCustomersError && customers.length === 0 && (
        <div className="flex flex-col gap-3 rounded-xl border border-brand/30 bg-brand/10 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-sm font-semibold">Start building your customer list</p>
            <p className="mt-1 text-xs text-muted-foreground">
              Add customer details once, then use them in your business documents.
            </p>
          </div>
          <Button asChild variant="outline" size="sm">
            <Link to="/customers">
              Open customers <ArrowRight className="h-4 w-4" />
            </Link>
          </Button>
        </div>
      )}

      <div className="flex flex-col gap-2 border-t pt-4 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
        <span>
          Financial records and document totals are shown separately, from their respective
          registers.
        </span>
        <Link
          to="/documents"
          className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
        >
          Manage workspace <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </div>
    </div>
  );
}

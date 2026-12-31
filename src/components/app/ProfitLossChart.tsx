import { useMemo } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Award, BarChart3, CircleDollarSign, Sparkles } from "lucide-react";
import {
  calculateRecord,
  formatMoney,
  formatPercent,
  type ProfitLossRecord,
  type ProfitLossSummary,
} from "@/lib/profit-loss";

const compactAmount = (value: number) =>
  new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 }).format(value);
const tooltipStyle = {
  background: "var(--popover)",
  border: "1px solid var(--border)",
  borderRadius: 8,
  color: "var(--popover-foreground)",
};

export function ProfitLossChart({
  summary,
  records = [],
  period = "all",
}: {
  summary: ProfitLossSummary;
  records?: readonly ProfitLossRecord[];
  period?: string;
}) {
  const isLoss = summary.profit < 0;
  const hasValues = summary.invoiceAmount > 0 || summary.totalCost > 0;
  const trend = useMemo(() => {
    const buckets = new Map<
      string,
      { key: string; invoice: number; cost: number; profit: number }
    >();
    for (const record of records) {
      const key = period === "all" ? record.invoice_date.slice(0, 7) : record.invoice_date;
      const point = buckets.get(key) ?? { key, invoice: 0, cost: 0, profit: 0 };
      const calculation = calculateRecord(record);
      point.invoice += record.invoice_amount;
      point.cost += calculation.totalCost;
      point.profit += calculation.profit;
      buckets.set(key, point);
    }
    return [...buckets.values()]
      .sort((a, b) => a.key.localeCompare(b.key))
      .map((point) => ({
        ...point,
        label: new Intl.DateTimeFormat(
          "en",
          period === "all"
            ? { month: "short", year: "2-digit", timeZone: "UTC" }
            : { day: "numeric", month: "short", timeZone: "UTC" },
        ).format(new Date(`${point.key.length === 7 ? `${point.key}-01` : point.key}T00:00:00Z`)),
      }));
  }, [records, period]);
  const distribution = !hasValues
    ? [{ name: "No data", value: 1, color: "var(--muted)" }]
    : isLoss
      ? [{ name: "Cost including VAT", value: summary.totalCost, color: "var(--destructive)" }]
      : [
          { name: "Cost including VAT", value: summary.totalCost, color: "var(--chart-1)" },
          { name: "Net profit", value: summary.profit, color: "var(--success)" },
        ].filter((item) => item.value > 0);
  const topResult = records.reduce<{ record: ProfitLossRecord; profit: number } | null>(
    (best, record) => {
      const profit = calculateRecord(record).profit;
      return !best || profit > best.profit ? { record, profit } : best;
    },
    null,
  );
  const topResultCalculation = topResult ? calculateRecord(topResult.record) : null;

  return (
    <div className="grid min-w-0 gap-6 xl:grid-cols-[minmax(0,1.55fr)_minmax(250px,0.8fr)_minmax(250px,0.8fr)]">
      <div className="min-w-0">
        <div className="mb-6 flex items-start justify-between gap-3">
          <div>
            <h3 className="flex items-center gap-2 text-sm font-semibold text-foreground">
              <BarChart3 className="h-4 w-4 text-primary" /> Financial performance
            </h3>
            <p className="mt-1 text-xs text-muted-foreground">
              {period === "all" ? "Monthly totals" : "Daily totals"} · AED
            </p>
          </div>
          <div className="text-right">
            <p className="text-xs text-muted-foreground">Net {isLoss ? "loss" : "profit"}</p>
            <p
              className={`tabular mt-1 break-words text-base font-semibold ${isLoss ? "text-destructive" : "text-success"}`}
            >
              {formatMoney(summary.profit)}
            </p>
          </div>
        </div>
        <div
          className="relative h-72 min-w-0"
          role="img"
          aria-label="Invoice amount, cost including VAT, and net profit or loss by reporting date"
        >
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={trend} margin={{ top: 8, right: 4, bottom: 8, left: 0 }} barGap={3}>
              <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="3 5" />
              <XAxis
                dataKey="label"
                axisLine={false}
                tickLine={false}
                tick={{ fill: "var(--muted-foreground)", fontSize: 11 }}
                minTickGap={24}
                dy={8}
              />
              <YAxis
                axisLine={false}
                tickLine={false}
                tick={{ fill: "var(--muted-foreground)", fontSize: 11 }}
                tickFormatter={compactAmount}
                width={48}
              />
              <Tooltip
                contentStyle={tooltipStyle}
                cursor={{ fill: "var(--muted)", fillOpacity: 0.5 }}
                formatter={(value: number) => formatMoney(value)}
              />
              <ReferenceLine y={0} stroke="var(--border)" />
              <Bar
                dataKey="invoice"
                name="Invoice amount"
                fill="var(--chart-1)"
                radius={[3, 3, 0, 0]}
                maxBarSize={32}
                isAnimationActive={false}
              />
              <Bar
                dataKey="cost"
                name="Cost including VAT"
                fill="var(--chart-2)"
                radius={[3, 3, 0, 0]}
                maxBarSize={32}
                isAnimationActive={false}
              />
              <Bar
                dataKey="profit"
                name="Net profit / loss"
                radius={[3, 3, 0, 0]}
                maxBarSize={32}
                isAnimationActive={false}
              >
                {trend.map((point) => (
                  <Cell
                    key={point.key}
                    fill={point.profit < 0 ? "var(--destructive)" : "var(--success)"}
                  />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
          {!hasValues && (
            <div className="absolute inset-0 flex items-center justify-center">
              <span className="bg-card px-4 py-2 text-sm text-muted-foreground">
                No financial data for this period
              </span>
            </div>
          )}
        </div>
        <div className="mt-5 flex flex-wrap justify-center gap-x-5 gap-y-2 text-xs text-muted-foreground">
          <span className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 rounded-sm bg-chart-1" />
            Invoice amount
          </span>
          <span className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 rounded-sm bg-chart-2" />
            Cost + VAT
          </span>
          <span className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 rounded-sm bg-success" />
            Profit
          </span>
          <span className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 rounded-sm bg-destructive" />
            Loss
          </span>
        </div>
      </div>
      <div className="relative min-w-0 overflow-hidden rounded-xl border border-brand/40 bg-brand p-5 text-brand-foreground shadow-card">
        <div className="pointer-events-none absolute -right-10 -top-12 h-36 w-36 rounded-full border border-brand-foreground/10" />
        <div className="pointer-events-none absolute -right-3 -top-5 h-24 w-24 rounded-full border border-brand-foreground/10" />
        <div className="relative">
          <h3 className="flex items-center gap-2 text-sm font-semibold">
            <CircleDollarSign className="h-4 w-4" /> Cost & profit balance
          </h3>
          <p className="mt-1 text-[11px] text-brand-foreground/65">
            Cost and profit distribution
          </p>
        </div>
        <div
          className="relative mx-auto h-60 w-full max-w-80"
          role="img"
          aria-label={`Cost ${formatMoney(summary.totalCost)}; ${isLoss ? "loss" : "profit"} ${formatMoney(summary.profit)}; margin ${formatPercent(summary.margin)}`}
        >
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                data={distribution}
                dataKey="value"
                nameKey="name"
                cx="50%"
                cy="50%"
                innerRadius={80}
                outerRadius={102}
                paddingAngle={distribution.length > 1 ? 3 : 0}
                startAngle={90}
                endAngle={-270}
                isAnimationActive={false}
                stroke="var(--brand)"
                strokeWidth={3}
                cornerRadius={4}
              >
                {distribution.map((item) => (
                  <Cell key={item.name} fill={item.color} />
                ))}
              </Pie>
              {hasValues && (
                <Tooltip
                  contentStyle={tooltipStyle}
                  formatter={(value: number) => formatMoney(value)}
                />
              )}
            </PieChart>
          </ResponsiveContainer>
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
            <span className="text-xs text-brand-foreground/70">Net margin</span>
            <span
              className={`tabular mt-1 text-2xl font-semibold ${isLoss ? "text-destructive" : "text-success"}`}
            >
              {formatPercent(summary.margin)}
            </span>
            <span className="mt-1 text-xs text-brand-foreground/70">
              {!hasValues ? "No records" : isLoss ? "Net loss" : "Net profit"}
            </span>
          </div>
        </div>
        <dl className="space-y-3 text-sm">
          <div className="flex flex-wrap justify-between gap-2 border-b border-brand-foreground/15 pb-3">
            <dt className="text-brand-foreground/70">Invoice amount</dt>
            <dd className="tabular font-semibold">{formatMoney(summary.invoiceAmount)}</dd>
          </div>
          <div className="flex flex-wrap justify-between gap-2">
            <dt className="flex items-center gap-2 text-brand-foreground/70">
              <span
                className={`h-2 w-2 rounded-full ${isLoss ? "bg-destructive" : "bg-chart-1"}`}
              />
              Cost including VAT
            </dt>
            <dd className="tabular font-medium">{formatMoney(summary.totalCost)}</dd>
          </div>
          <div className="flex flex-wrap justify-between gap-2">
            <dt className="flex items-center gap-2 text-brand-foreground/70">
              <span
                className={`h-2 w-2 rounded-full ${isLoss ? "bg-destructive" : "bg-success"}`}
              />
              Net {isLoss ? "loss" : "profit"}
            </dt>
            <dd className={`tabular font-semibold ${isLoss ? "text-destructive" : "text-success"}`}>
              {formatMoney(summary.profit)}
            </dd>
          </div>
        </dl>
        {isLoss && (
          <p className="mt-4 text-xs text-destructive">
            Costs exceed invoice revenue by {formatMoney(Math.abs(summary.profit))}.
          </p>
        )}
      </div>
      <aside className="relative flex min-w-0 flex-col overflow-hidden rounded-xl bg-hero p-5 text-white shadow-card">
        <div className="pointer-events-none absolute -right-10 -top-12 h-36 w-36 rounded-full border border-white/10" />
        <div className="pointer-events-none absolute -right-3 -top-5 h-24 w-24 rounded-full border border-white/10" />
        <div className="relative flex h-full flex-col">
          <p className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.16em] text-brand">
            <Sparkles className="h-3.5 w-3.5" /> Period insights
          </p>
          <h3 className="mt-2 text-sm font-semibold">Your P&amp;L highlights</h3>
          <p className="mt-1 text-xs leading-5 text-white/70">
            {records.length} {records.length === 1 ? "record" : "records"} ·{" "}
            {period === "all" ? "All time" : "Selected period"}
          </p>

          {topResult && topResultCalculation ? (
            <>
              <div className="mt-5 rounded-lg border border-white/10 bg-white/[0.07] p-3.5">
                <p className="flex items-center gap-1.5 text-[10px] font-medium uppercase tracking-wide text-white/65">
                  <Award className="h-3.5 w-3.5 text-brand" /> Highest net result
                </p>
                <p className="mt-2 truncate text-sm font-semibold">
                  {topResult.record.customer_name}
                </p>
                <p className="mt-0.5 truncate text-xs text-white/65">
                  {topResult.record.invoice_number}
                </p>
                <p
                  className={`mt-3 text-lg font-semibold tabular ${topResult.profit < 0 ? "text-red-200" : "text-emerald-200"}`}
                >
                  {formatMoney(topResult.profit)}
                </p>
                <p className="mt-1 text-[11px] text-white/65">
                  {formatPercent(topResultCalculation.margin)} margin
                </p>
              </div>
              <div className="mt-auto grid grid-cols-2 gap-3 pt-5">
                <div className="rounded-lg border border-white/10 bg-white/[0.05] p-3">
                  <p className="text-[10px] text-white/65">Avg. invoice</p>
                  <p className="mt-1 break-words text-xs font-semibold tabular">
                    {formatMoney(summary.invoiceAmount / records.length)}
                  </p>
                </div>
                <div className="rounded-lg border border-white/10 bg-white/[0.05] p-3">
                  <p className="text-[10px] text-white/65">Avg. cost + VAT</p>
                  <p className="mt-1 break-words text-xs font-semibold tabular">
                    {formatMoney(summary.totalCost / records.length)}
                  </p>
                </div>
              </div>
            </>
          ) : (
            <div className="mt-5 rounded-lg border border-white/10 bg-white/[0.07] p-4">
              <p className="text-sm font-medium">No P&amp;L records yet</p>
              <p className="mt-1 text-xs leading-5 text-white/70">
                Add an invoice-cost record to see the highest result and period averages here.
              </p>
            </div>
          )}
        </div>
      </aside>
    </div>
  );
}

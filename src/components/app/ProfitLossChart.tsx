import { useMemo } from "react";
import {
  Bar,
  ComposedChart,
  CartesianGrid,
  Cell,
  Line,
  Pie,
  PieChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Award, BarChart3, CircleDollarSign, FileText, Sparkles, TrendingUp } from "lucide-react";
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
  borderRadius: 12,
  color: "var(--popover-foreground)",
  boxShadow: "var(--shadow-lift)",
  padding: "12px 14px",
};

interface TrendPoint {
  key: string;
  label: string;
  invoice: number;
  cost: number;
  profit: number;
  margin: number;
  records: number;
}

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
      { key: string; invoice: number; cost: number; profit: number; records: number }
    >();
    for (const record of records) {
      const key = period === "all" ? record.invoice_date.slice(0, 7) : record.invoice_date;
      const point = buckets.get(key) ?? { key, invoice: 0, cost: 0, profit: 0, records: 0 };
      const calculation = calculateRecord(record);
      point.invoice += record.invoice_amount;
      point.cost += calculation.totalCost;
      point.profit += calculation.profit;
      point.records += 1;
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
        margin: point.invoice === 0 ? 0 : (point.profit / point.invoice) * 100,
      }));
  }, [records, period]);
  const bestPeriod = trend.reduce<TrendPoint | null>(
    (best, point) => (!best || point.profit > best.profit ? point : best),
    null,
  );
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
      <div className="min-w-0 rounded-2xl border bg-card p-4 shadow-card">
        <div className="mb-3 flex items-start justify-between gap-3">
          <div>
            <h3 className="flex items-center gap-2 text-sm font-semibold text-foreground">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary/10">
                <BarChart3 className="h-4 w-4 text-primary" />
              </span>
              <span>Financial performance</span>
            </h3>
            <p className="mt-2 text-xs text-muted-foreground">
              {period === "all" ? "Monthly" : "Daily"} revenue, cost &amp; net result · AED
            </p>
          </div>
          <div className="shrink-0 rounded-xl bg-muted/60 px-3 py-2 text-right">
            <p className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
              Net {isLoss ? "loss" : "profit"}
            </p>
            <p
              className={`tabular mt-0.5 break-words text-sm font-bold sm:text-base ${isLoss ? "text-destructive" : "text-success"}`}
            >
              {formatMoney(summary.profit)}
            </p>
          </div>
        </div>
        <div className="mb-3 grid grid-cols-3 gap-2 sm:gap-3">
          <div className="min-w-0 rounded-xl border bg-background/70 p-2.5 sm:p-3">
            <p className="flex items-center gap-1.5 text-[10px] font-medium text-muted-foreground sm:text-xs">
              <span className="h-2 w-2 shrink-0 rounded-full bg-chart-1" />
              Revenue
            </p>
            <p className="tabular mt-1 truncate text-xs font-semibold text-foreground sm:text-sm">
              {formatMoney(summary.invoiceAmount)}
            </p>
          </div>
          <div className="min-w-0 rounded-xl border bg-background/70 p-2.5 sm:p-3">
            <p className="flex items-center gap-1.5 text-[10px] font-medium text-muted-foreground sm:text-xs">
              <span className="h-2 w-2 shrink-0 rounded-full bg-chart-2" />
              Costs + VAT
            </p>
            <p className="tabular mt-1 truncate text-xs font-semibold text-foreground sm:text-sm">
              {formatMoney(summary.totalCost)}
            </p>
          </div>
          <div className="min-w-0 rounded-xl border bg-background/70 p-2.5 sm:p-3">
            <p className="flex items-center gap-1.5 text-[10px] font-medium text-muted-foreground sm:text-xs">
              <FileText className="h-3 w-3 shrink-0" />
              Records
            </p>
            <p className="tabular mt-1 truncate text-xs font-semibold text-foreground sm:text-sm">
              {records.length}
              <span className="ml-1 font-normal text-muted-foreground">
                · {trend.length} {period === "all" ? "months" : "days"}
              </span>
            </p>
          </div>
        </div>
        <div
          className="relative h-48 min-w-0 sm:h-52"
          role="img"
          aria-label="Invoice amount, cost including VAT, and net profit or loss by reporting date"
        >
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart
              data={trend}
              margin={{ top: 12, right: 4, bottom: 8, left: 0 }}
              barGap={4}
              barCategoryGap="22%"
            >
              <CartesianGrid
                vertical={false}
                stroke="var(--border)"
                strokeDasharray="3 5"
                strokeOpacity={0.8}
              />
              <XAxis
                dataKey="label"
                axisLine={false}
                tickLine={false}
                tick={{ fill: "var(--muted-foreground)", fontSize: 11, fontWeight: 500 }}
                minTickGap={24}
                dy={8}
              />
              <YAxis
                yAxisId="amount"
                axisLine={false}
                tickLine={false}
                tick={{ fill: "var(--muted-foreground)", fontSize: 10 }}
                tickFormatter={compactAmount}
                width={50}
              />
              <YAxis
                yAxisId="margin"
                orientation="right"
                axisLine={false}
                tickLine={false}
                tick={{ fill: "var(--primary)", fontSize: 10 }}
                tickFormatter={formatPercent}
                width={42}
              />
              <Tooltip
                contentStyle={tooltipStyle}
                cursor={{ fill: "var(--primary)", fillOpacity: 0.05 }}
                labelStyle={{
                  color: "var(--popover-foreground)",
                  fontWeight: 700,
                  marginBottom: 8,
                }}
                content={({ active, payload, label }) => {
                  const point = payload?.[0]?.payload;
                  if (!active || !point) return null;
                  return (
                    <div className="min-w-48 rounded-xl border bg-popover p-3 text-popover-foreground shadow-lift">
                      <p className="mb-2 border-b pb-2 text-xs font-semibold">{label}</p>
                      <dl className="space-y-1.5 text-xs">
                        <div className="flex justify-between gap-4">
                          <dt className="text-muted-foreground">Revenue</dt>
                          <dd className="tabular font-medium">{formatMoney(point.invoice)}</dd>
                        </div>
                        <div className="flex justify-between gap-4">
                          <dt className="text-muted-foreground">Costs + VAT</dt>
                          <dd className="tabular font-medium">{formatMoney(point.cost)}</dd>
                        </div>
                        <div className="flex justify-between gap-4 border-t pt-1.5">
                          <dt className="text-muted-foreground">Net result</dt>
                          <dd
                            className={`tabular font-semibold ${point.profit < 0 ? "text-destructive" : "text-success"}`}
                          >
                            {formatMoney(point.profit)}
                          </dd>
                        </div>
                        <div className="flex justify-between gap-4">
                          <dt className="text-muted-foreground">Net margin</dt>
                          <dd className="tabular font-medium">{formatPercent(point.margin)}</dd>
                        </div>
                        <div className="flex justify-between gap-4">
                          <dt className="text-muted-foreground">Records</dt>
                          <dd className="tabular font-medium">{point.records}</dd>
                        </div>
                      </dl>
                    </div>
                  );
                }}
              />
              <ReferenceLine yAxisId="amount" y={0} stroke="var(--border)" />
              <Bar
                yAxisId="amount"
                dataKey="invoice"
                name="Invoice amount"
                fill="var(--chart-1)"
                radius={[5, 5, 0, 0]}
                maxBarSize={36}
                isAnimationActive={false}
              />
              <Bar
                yAxisId="amount"
                dataKey="cost"
                name="Cost including VAT"
                fill="var(--chart-2)"
                radius={[5, 5, 0, 0]}
                maxBarSize={36}
                isAnimationActive={false}
              />
              <Bar
                yAxisId="amount"
                dataKey="profit"
                name="Net profit / loss"
                radius={[5, 5, 0, 0]}
                maxBarSize={36}
                isAnimationActive={false}
              >
                {trend.map((point) => (
                  <Cell
                    key={point.key}
                    fill={point.profit < 0 ? "var(--destructive)" : "var(--success)"}
                  />
                ))}
              </Bar>
              <Line
                yAxisId="margin"
                dataKey="margin"
                name="Net margin"
                type="monotone"
                stroke="var(--primary)"
                strokeWidth={2.5}
                dot={{
                  r: 3,
                  fill: "var(--card)",
                  stroke: "var(--primary)",
                  strokeWidth: 2,
                }}
                activeDot={{ r: 5, fill: "var(--primary)", stroke: "var(--card)", strokeWidth: 2 }}
                isAnimationActive={false}
              />
            </ComposedChart>
          </ResponsiveContainer>
          {!hasValues && (
            <div className="absolute inset-0 flex items-center justify-center">
              <span className="bg-card px-4 py-2 text-sm text-muted-foreground">
                No financial data for this period
              </span>
            </div>
          )}
        </div>
        <div className="mt-2 flex flex-wrap justify-center gap-x-5 gap-y-2 border-t pt-3 text-xs text-muted-foreground">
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
          <span className="flex items-center gap-2">
            <span className="h-0.5 w-3 rounded-full bg-primary" />
            Net margin
          </span>
        </div>
        {bestPeriod && (
          <p className="mt-2 flex items-center justify-center gap-1.5 text-center text-[11px] text-muted-foreground">
            <TrendingUp className="h-3.5 w-3.5 text-success" />
            Strongest {period === "all" ? "month" : "day"}:{" "}
            <span className="font-semibold text-foreground">{bestPeriod.label}</span>
            <span>({formatMoney(bestPeriod.profit)} net)</span>
          </p>
        )}
      </div>
      <div className="relative min-w-0 overflow-hidden rounded-xl border border-brand/30 bg-gradient-to-br from-brand/25 via-brand/10 to-card p-3 text-foreground shadow-card dark:from-brand/15 dark:via-brand/5 dark:to-card">
        <div className="absolute inset-x-0 top-0 h-1 bg-brand-gradient" />
        <div className="pointer-events-none absolute -right-10 -top-12 h-36 w-36 rounded-full border border-brand/20" />
        <div className="pointer-events-none absolute -right-3 -top-5 h-24 w-24 rounded-full border border-brand/20" />
        <div className="relative">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-primary">
            <CircleDollarSign className="h-4 w-4 text-brand-foreground" />
            Cost & profit balance
          </h3>
        </div>
        <div
          className="relative mx-auto h-52 w-full max-w-80"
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
                stroke="var(--card)"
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
            <span className="text-xs text-muted-foreground">Net margin</span>
            <span
              className={`tabular mt-1 text-2xl font-semibold ${isLoss ? "text-destructive" : "text-success"}`}
            >
              {formatPercent(summary.margin)}
            </span>
            <span className="mt-1 text-xs text-muted-foreground">
              {!hasValues ? "No records" : isLoss ? "Net loss" : "Net profit"}
            </span>
          </div>
        </div>
        <dl className="space-y-2 text-sm">
          <div className="flex flex-wrap justify-between gap-2 border-b pb-3">
            <dt className="text-muted-foreground">Invoice amount</dt>
            <dd className="tabular font-semibold">{formatMoney(summary.invoiceAmount)}</dd>
          </div>
          <div className="flex flex-wrap justify-between gap-2">
            <dt className="flex items-center gap-2 text-muted-foreground">
              <span
                className={`h-2 w-2 rounded-full ${isLoss ? "bg-destructive" : "bg-chart-1"}`}
              />
              Cost including VAT
            </dt>
            <dd className="tabular font-medium">{formatMoney(summary.totalCost)}</dd>
          </div>
          <div className="flex flex-wrap justify-between gap-2">
            <dt className="flex items-center gap-2 text-muted-foreground">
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
      <aside className="relative flex min-w-0 flex-col overflow-hidden rounded-xl bg-hero p-4 text-white shadow-card">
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
              <div className="mt-4 rounded-lg border border-white/10 bg-white/[0.07] p-3">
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
              <div className="mt-auto grid grid-cols-2 gap-3 pt-3">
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

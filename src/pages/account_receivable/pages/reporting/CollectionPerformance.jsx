import { useMemo, useState } from "react";
import { ResponsiveContainer, BarChart, Bar, Cell, XAxis, YAxis, CartesianGrid, Tooltip, LabelList } from "recharts";
import { RefreshCw, Banknote, ArrowRightLeft, Percent, Timer, Clock, Hourglass, CalendarCheck, BarChart3, Table2, CalendarRange } from "lucide-react";

import Button from "../../../../components/Button/Button";
import ARClearFiltersButton from "../../components/common/ARClearFiltersButton";
import { ConsoleHeader, StatTile, SectionCard, Segmented } from "../../components/receivables/ConsoleUI";
import { FilterSelect } from "../../components/receivables/ReceivablesWidgets";
import { ErrorBanner } from "../../components/inbox/InboxUI";
import useInboxRoles from "../../components/inbox/useInboxRoles";
import { useReportQuery, useUrlFilters, useReportingLookups } from "../../components/reporting/useReporting";
import { ReportingNav, DateFilter, Money, moneyText, ReadOnlyNote, allOption, currencyOptions } from "../../components/reporting/ReportingUI";
import { NA, NULL_REASONS, daysText, percentText } from "../../components/reporting/collectionMetrics";
import {
  formatLongDate,
  getCollectionPerformance,
  todayIso,
  validatePerformanceRange,
} from "../../services/receivablesReportingService";

/** Empty from/to = the backend's month-to-date default. */
const DEFAULTS = { from: "", to: "", customerId: "", currency: "" };

/** Validated categorical pair (cash collected / cash applied). */
const COLLECTED = "#2563eb";
const APPLIED = "#d97706";
const SINGLE = "#2563eb";

const tooltipStyle = { borderRadius: 8, border: "1px solid #e2e8f0", fontSize: 12 };

/**
 * Collection Performance — GET /api/v1/receivables/collections/performance.
 * Every figure is the backend's, per currency; currencies are never combined.
 */
export default function CollectionPerformance() {
  const { isExecutive } = useInboxRoles();
  const [filters, setFilters, resetFilters] = useUrlFilters(DEFAULTS);
  const { currencies, customers } = useReportingLookups({ isExecutive });
  const [pickedCurrency, setPickedCurrency] = useState("");

  const rangeError = validatePerformanceRange(filters.from, filters.to);
  const key = JSON.stringify(filters);
  const query = useReportQuery((opts) => getCollectionPerformance(filters, opts), key, { enabled: !rangeError });

  const rows = useMemo(() => query.data?.currencies || [], [query.data]);
  const codes = rows.map((r) => r.currency);
  const currency = codes.includes(pickedCurrency) ? pickedCurrency : codes[0] || "";
  const current = rows.find((r) => r.currency === currency) || null;
  const defaultPeriod = !filters.from && !filters.to;

  const customerOptions = [
    allOption("All customers"),
    ...customers.options.map((c) => ({ value: String(c.customerId), label: c.customerName })),
    ...(filters.customerId && !customers.options.some((c) => String(c.customerId) === filters.customerId)
      ? [{ value: filters.customerId, label: filters.customerId }]
      : []),
  ];

  return (
    <div className="space-y-5">
      <ConsoleHeader
        eyebrow="Accounts Receivable"
        tagline="Receivables reporting"
        title="Collection Performance"
        subtitle="Cash collected and applied, collection rate, DSO and days to pay for the selected period — per currency."
        actions={
          <Button variant="outline" size="small" onClick={query.reload} disabled={query.loading} className="flex items-center gap-1.5">
            <RefreshCw className={`h-4 w-4 ${query.loading ? "animate-spin" : ""}`} /> Refresh
          </Button>
        }
      />
      <ReportingNav active="performance" />

      <div className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:grid-cols-2 lg:grid-cols-5">
        <DateFilter label="From date" value={filters.from} max={filters.to || todayIso()} onChange={(v) => setFilters({ from: v })} />
        <DateFilter label="To date" value={filters.to} min={filters.from} max={todayIso()} onChange={(v) => setFilters({ to: v })} />
        <FilterSelect label="Customer" value={filters.customerId} onChange={(v) => setFilters({ customerId: v })} options={customerOptions} />
        <FilterSelect label="Currency" value={filters.currency} onChange={(v) => setFilters({ currency: v })} options={currencyOptions(currencies, filters.currency)} />
        <div className="flex items-end">
          <ARClearFiltersButton onClick={resetFilters} />
        </div>
      </div>

      {customers.error && <p className="text-xs text-amber-700">{customers.error} The customer filter is unavailable.</p>}
      {rangeError && <p role="alert" className="text-sm text-rose-600">{rangeError}</p>}

      {query.data && (
        <p className="flex flex-wrap items-center gap-1.5 text-xs text-slate-600" data-testid="reporting-period">
          <CalendarRange className="h-3.5 w-3.5" /> Reporting period:{" "}
          <strong className="text-slate-800">
            {formatLongDate(query.data.fromDate)} – {formatLongDate(query.data.toDate)}
          </strong>
          {query.data.daysInPeriod != null && <span>({query.data.daysInPeriod} {query.data.daysInPeriod === 1 ? "day" : "days"})</span>}
          {defaultPeriod && <span className="text-slate-400">· month to date (default)</span>}
        </p>
      )}

      <ErrorBanner message={query.error} onRetry={query.reload} />

      {rangeError || query.error ? null : query.loading ? (
        <PerformanceSkeleton />
      ) : rows.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          No receivables or payments match these filters in the selected period.
        </div>
      ) : (
        <>
          {rows.length > 1 && (
            <div className="flex flex-wrap items-center gap-3">
              <Segmented label="Currency shown" value={currency} onChange={setPickedCurrency} options={codes.map((c) => ({ value: c, label: c }))} />
              <span className="text-xs text-slate-500">Figures are reported per currency and never added together. Showing {currency}.</span>
            </div>
          )}

          <PerformanceKpis row={current} />

          <div className="grid gap-4 lg:grid-cols-3">
            <SectionCard icon={BarChart3} title={`Cash collected vs applied (${currency})`} subtitle="Posted payments dated in the period vs net allocations made in it.">
              <CollectedVsApplied row={current} />
            </SectionCard>
            <SectionCard icon={Percent} title="Collection rate by currency" subtitle="Applied ÷ (opening + invoiced). Percentages only — no amounts are combined.">
              <RateByCurrency rows={rows} />
            </SectionCard>
            <SectionCard icon={Timer} title={`Days to pay (${currency})`} subtitle="Average and median days to pay, and period-end DSO.">
              <DaysToPay row={current} />
            </SectionCard>
          </div>

          <SectionCard icon={Table2} title="Currency-wise breakdown" subtitle="One row per currency, exactly as the backend reports it.">
            <BreakdownTable rows={rows} />
          </SectionCard>
        </>
      )}

      <ReadOnlyNote>
        Read-only report. Cash collected counts posted payments dated in the period (including cash not yet applied); cash applied is the net of
        allocations made and undone in the period. Collection rate = applied ÷ (opening + invoiced); DSO = closing ÷ invoiced × days in the
        period; days to pay covers invoices fully settled in the period. N/A means the backend had nothing to measure — it is never shown as zero.
      </ReadOnlyNote>
    </div>
  );
}

function PerformanceSkeleton() {
  return (
    <div className="space-y-4" aria-hidden="true" data-testid="performance-skeleton">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 7 }).map((_, i) => (
          <div key={i} className="h-24 animate-pulse rounded-xl border border-slate-200 bg-slate-50" />
        ))}
      </div>
      <div className="h-56 animate-pulse rounded-xl border border-slate-200 bg-slate-50" />
    </div>
  );
}

function PerformanceKpis({ row }) {
  if (!row) return null;
  const c = row.currency;
  const na = (field) => (row[field] == null ? NULL_REASONS[field] : null);
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4" data-testid="performance-kpis">
      <StatTile
        label={`Cash Collected (${c})`}
        value={moneyText(row.cashCollected, c)}
        icon={Banknote}
        iconClass="bg-blue-50 text-blue-700"
        hint={row.paymentsCollected != null ? `${row.paymentsCollected} posted payment${row.paymentsCollected === 1 ? "" : "s"}` : null}
      />
      <StatTile label={`Cash Applied (${c})`} value={moneyText(row.cashApplied, c)} icon={ArrowRightLeft} iconClass="bg-amber-50 text-amber-700" hint="Net allocations in the period" />
      <StatTile label="Collection Rate" value={percentText(row.collectionRatePercent)} icon={Percent} iconClass="bg-emerald-50 text-emerald-700" hint={na("collectionRatePercent")} />
      <StatTile label="DSO" value={daysText(row.dsoDays)} icon={Hourglass} iconClass="bg-slate-100 text-slate-700" hint={na("dsoDays") || "Period-end"} />
      <StatTile
        label="Average Days to Pay"
        value={daysText(row.averageDaysToPay)}
        icon={Timer}
        iconClass="bg-slate-100 text-slate-700"
        hint={na("averageDaysToPay") || (row.invoicesSettled != null ? `${row.invoicesSettled} invoice${row.invoicesSettled === 1 ? "" : "s"} settled` : null)}
      />
      <StatTile label="Median Days to Pay" value={daysText(row.medianDaysToPay)} icon={Clock} iconClass="bg-slate-100 text-slate-700" hint={na("medianDaysToPay")} />
      <StatTile
        label="Paid by Due Date"
        value={percentText(row.paidByDueDatePercent)}
        icon={CalendarCheck}
        iconClass="bg-emerald-50 text-emerald-700"
        hint={
          na("paidByDueDatePercent") ||
          (row.invoicesDue != null ? `${row.invoicesPaidByDueDate ?? 0} of ${row.invoicesDue} invoice${row.invoicesDue === 1 ? "" : "s"} due` : null)
        }
      />
    </div>
  );
}

/** Two bars, one currency: same unit on one axis. */
function CollectedVsApplied({ row }) {
  if (!row) return null;
  const data = [
    { key: "collected", label: "Cash collected", value: row.cashCollected, color: COLLECTED },
    { key: "applied", label: "Cash applied", value: row.cashApplied, color: APPLIED },
  ];
  if (data.every((d) => d.value == null)) return <NoChartData />;
  return (
    <div>
      <div className="h-48 w-full" aria-hidden="true">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 20, right: 8, left: 8, bottom: 4 }}>
            <CartesianGrid vertical={false} stroke="#f1f5f9" />
            <XAxis dataKey="label" tickLine={false} axisLine={{ stroke: "#e2e8f0" }} tick={{ fontSize: 11, fill: "#475569" }} />
            <YAxis hide />
            <Tooltip cursor={{ fill: "rgba(148,163,184,0.12)" }} formatter={(v) => [moneyText(v, row.currency), row.currency]} contentStyle={tooltipStyle} />
            <Bar dataKey="value" radius={[4, 4, 0, 0]} maxBarSize={56}>
              {data.map((d) => (
                <Cell key={d.key} fill={d.color} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
      <ul className="mt-2 space-y-1 text-xs" aria-label={`Cash collected and applied, ${row.currency}`}>
        {data.map((d) => (
          <li key={d.key} className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 text-slate-600">
              <span className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: d.color }} aria-hidden="true" />
              {d.label}
            </span>
            <span className="font-semibold tabular-nums text-slate-900">{moneyText(d.value, row.currency)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** One series (percent) across currencies; a currency with no rate is listed as N/A, not plotted as 0. */
function RateByCurrency({ rows }) {
  const plotted = rows.filter((r) => r.collectionRatePercent != null).map((r) => ({ currency: r.currency, value: r.collectionRatePercent }));
  const missing = rows.filter((r) => r.collectionRatePercent == null);
  return (
    <div>
      {plotted.length === 0 ? (
        <NoChartData message="No collection rate for any currency in this period." />
      ) : (
        <div className="h-48 w-full" aria-hidden="true">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={plotted} margin={{ top: 20, right: 8, left: 8, bottom: 4 }}>
              <CartesianGrid vertical={false} stroke="#f1f5f9" />
              <XAxis dataKey="currency" tickLine={false} axisLine={{ stroke: "#e2e8f0" }} tick={{ fontSize: 11, fill: "#475569" }} />
              <YAxis hide domain={[0, (max) => Math.max(100, max)]} />
              <Tooltip cursor={{ fill: "rgba(148,163,184,0.12)" }} formatter={(v) => [percentText(v), "Collection rate"]} contentStyle={tooltipStyle} />
              <Bar dataKey="value" fill={SINGLE} radius={[4, 4, 0, 0]} maxBarSize={48}>
                <LabelList dataKey="value" position="top" formatter={percentText} style={{ fontSize: 11, fill: "#334155" }} />
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
      <ul className="mt-2 space-y-1 text-xs" aria-label="Collection rate by currency">
        {plotted.map((r) => (
          <li key={r.currency} className="flex justify-between gap-2">
            <span className="font-medium text-slate-700">{r.currency}</span>
            <span className="font-semibold tabular-nums text-slate-900">{percentText(r.value)}</span>
          </li>
        ))}
        {missing.map((r) => (
          <li key={r.currency} className="flex justify-between gap-2" title={NULL_REASONS.collectionRatePercent}>
            <span className="font-medium text-slate-700">{r.currency}</span>
            <span className="text-slate-400">{NA}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** One series (days) for one currency; N/A metrics are listed with their reason, not drawn. */
function DaysToPay({ row }) {
  if (!row) return null;
  const metrics = [
    { key: "averageDaysToPay", label: "Average", value: row.averageDaysToPay },
    { key: "medianDaysToPay", label: "Median", value: row.medianDaysToPay },
    { key: "dsoDays", label: "DSO", value: row.dsoDays },
  ];
  const plotted = metrics.filter((m) => m.value != null);
  return (
    <div>
      {plotted.length === 0 ? (
        <NoChartData message="No days-to-pay figures for this period." />
      ) : (
        <div className="h-48 w-full" aria-hidden="true">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={plotted} margin={{ top: 20, right: 8, left: 8, bottom: 4 }}>
              <CartesianGrid vertical={false} stroke="#f1f5f9" />
              <XAxis dataKey="label" tickLine={false} axisLine={{ stroke: "#e2e8f0" }} tick={{ fontSize: 11, fill: "#475569" }} />
              <YAxis hide />
              <Tooltip cursor={{ fill: "rgba(148,163,184,0.12)" }} formatter={(v) => [daysText(v), "Days"]} contentStyle={tooltipStyle} />
              <Bar dataKey="value" fill={SINGLE} radius={[4, 4, 0, 0]} maxBarSize={48}>
                <LabelList dataKey="value" position="top" formatter={daysText} style={{ fontSize: 11, fill: "#334155" }} />
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
      <ul className="mt-2 space-y-1 text-xs" aria-label={`Days to pay, ${row.currency}`}>
        {metrics.map((m) => (
          <li key={m.key} className="flex justify-between gap-2" title={m.value == null ? NULL_REASONS[m.key] : undefined}>
            <span className="font-medium text-slate-700">{m.label}</span>
            <span className={m.value == null ? "text-slate-400" : "font-semibold tabular-nums text-slate-900"}>{daysText(m.value)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function NoChartData({ message = "No data to chart for this period." }) {
  return <p className="flex h-48 items-center justify-center rounded-lg bg-slate-50 text-center text-xs text-slate-500">{message}</p>;
}

/** Amount columns, then performance columns; the first column of each group carries the divider. */
const AMOUNT_COLUMNS = [
  { key: "openingReceivables", label: "Opening" },
  { key: "invoiced", label: "Invoiced" },
  { key: "cashCollected", label: "Cash Collected", strong: true },
  { key: "cashApplied", label: "Cash Applied" },
  { key: "closingReceivables", label: "Closing" },
];
const METRIC_COLUMNS = [
  { key: "collectionRatePercent", label: "Collection Rate", format: percentText },
  { key: "dsoDays", label: "DSO", format: daysText },
  { key: "averageDaysToPay", label: "Avg Days to Pay", format: daysText },
  { key: "medianDaysToPay", label: "Median Days to Pay", format: daysText },
  { key: "paidByDueDatePercent", label: "Paid by Due Date", format: percentText },
];

function BreakdownTable({ rows }) {
  const cell = "whitespace-nowrap px-3 py-2 text-right";
  const divider = "border-l border-slate-200";
  const metricBg = "bg-slate-50/60";
  return (
    <div className="overflow-x-auto rounded-lg border border-slate-200">
      <table className="w-full min-w-[900px] table-fixed text-[12px]" aria-label="Collection performance by currency">
        <colgroup>
          <col className="w-[80px]" />
          {AMOUNT_COLUMNS.map((c) => (
            <col key={c.key} />
          ))}
          {METRIC_COLUMNS.map((c) => (
            <col key={c.key} className="w-[92px]" />
          ))}
        </colgroup>
        <thead className="text-[10px] uppercase tracking-wide text-slate-500">
          <tr className="border-b border-slate-200 bg-slate-100/70">
            <th scope="col" rowSpan={2} className="px-3 py-1.5 text-left align-bottom">Currency</th>
            <th scope="colgroup" colSpan={AMOUNT_COLUMNS.length} className={`${divider} px-3 py-1.5 text-center font-semibold text-slate-600`}>
              Receivables &amp; cash
            </th>
            <th scope="colgroup" colSpan={METRIC_COLUMNS.length} className={`${divider} px-3 py-1.5 text-center font-semibold text-slate-600`}>
              Performance
            </th>
          </tr>
          <tr className="border-b border-slate-200 bg-slate-50">
            {AMOUNT_COLUMNS.map((c, i) => (
              <th key={c.key} scope="col" className={`${cell} py-1.5 ${i === 0 ? divider : ""}`}>{c.label}</th>
            ))}
            {METRIC_COLUMNS.map((c, i) => (
              <th key={c.key} scope="col" className={`whitespace-normal px-3 py-1.5 text-right leading-tight ${i === 0 ? divider : ""}`}>{c.label}</th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {rows.map((r) => (
            <tr key={r.currency} className="hover:bg-slate-50/80">
              <td className="px-3 py-2">
                <span className="inline-flex rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-800">{r.currency}</span>
              </td>
              {AMOUNT_COLUMNS.map((c, i) => (
                <td key={c.key} className={`${cell} tabular-nums ${i === 0 ? divider : ""}`}>
                  <Money amount={r[c.key]} currency={r.currency} className={c.strong ? "font-semibold" : ""} />
                </td>
              ))}
              {METRIC_COLUMNS.map((c, i) => (
                <td
                  key={c.key}
                  className={`${cell} ${metricBg} tabular-nums ${i === 0 ? divider : ""} ${r[c.key] == null ? "text-slate-400" : "text-slate-800"}`}
                  title={r[c.key] == null ? NULL_REASONS[c.key] : undefined}
                >
                  {c.format(r[c.key])}
                  {c.key === "paidByDueDatePercent" && r.invoicesDue != null && r.invoicesDue > 0 && (
                    <span className="block text-[10px] text-slate-400">{r.invoicesPaidByDueDate ?? 0} of {r.invoicesDue}</span>
                  )}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

import { useId, useMemo, useState } from "react";
import { Bar, BarChart, CartesianGrid, Cell, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { BarChart3 } from "lucide-react";

import DashboardCard from "./DashboardCard";
import SegmentedControl from "./SegmentedControl";
import { usePrefersReducedMotion } from "../hooks/usePrefersReducedMotion";
import { amountIn, currenciesIn, formatMoney, formatMoneyCompact, pluralize } from "../utils/dashboardFormatters";
import { CHART_COLORS } from "../utils/chartTheme";

const monthLabel = (yyyyMm) => {
  const [y, m] = yyyyMm.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleString("en-US", { month: "short", timeZone: "UTC" });
};

function TrendTooltip({ active, payload, currency }) {
  if (!active || !payload?.length) return null;
  const row = payload[0].payload;
  return (
    <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 shadow-lg">
      <p className="text-[11px] font-medium text-slate-500">{row.fullMonth}</p>
      <p className="mt-0.5 text-sm font-bold tabular-nums text-slate-900">{formatMoney(row.invoiced, currency)}</p>
      <p className="text-[11px] text-slate-500">{pluralize(row.invoiceCount, "invoice")}</p>
    </div>
  );
}

function Stat({ label, value, hint }) {
  return (
    <div className="min-w-0">
      <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500">{label}</p>
      <p className="truncate text-base font-bold tabular-nums text-slate-900" title={value}>{value}</p>
      {hint ? <p className="truncate text-[11px] text-slate-500">{hint}</p> : null}
    </div>
  );
}

/**
 * Monthly invoiced amount (rejected invoices excluded). One currency is
 * charted at a time; a switch appears when invoices span several currencies.
 */
export default function InvoicingTrendChart({ points, className = "" }) {
  const reducedMotion = usePrefersReducedMotion();
  const currencies = useMemo(() => currenciesIn(points.map((p) => p.invoiced)), [points]);
  const [picked, setPicked] = useState(null);
  const currency = currencies.includes(picked) ? picked : currencies[0];

  const gradientId = `ar-trend-${useId().replace(/:/g, "")}`;

  const data = points.map((p) => {
    const [y, m] = p.month.split("-").map(Number);
    return {
      month: monthLabel(p.month),
      fullMonth: new Date(Date.UTC(y, m - 1, 1)).toLocaleString("en-US", { month: "long", year: "numeric", timeZone: "UTC" }),
      invoiced: currency ? amountIn(p.invoiced, currency) : 0,
      invoiceCount: p.invoiceCount,
    };
  });
  const totalInvoices = points.reduce((sum, p) => sum + p.invoiceCount, 0);
  const totalAmount = data.reduce((sum, d) => sum + d.invoiced, 0);
  const best = data.reduce((top, d) => (d.invoiced > (top?.invoiced ?? 0) ? d : top), null);
  const lastIndex = data.length - 1;

  return (
    <DashboardCard
      title="Invoicing Trend"
      description={`Amount invoiced per month over the last ${points.length} months.`}
      icon={BarChart3}
      className={className}
      actions={
        currencies.length > 1 ? (
          <SegmentedControl
            label="Chart currency"
            size="sm"
            value={currency}
            onChange={setPicked}
            options={currencies.map((c) => ({ value: c, label: c }))}
          />
        ) : null
      }
    >
      {totalInvoices === 0 ? (
        <div className="flex h-72 flex-col items-center justify-center gap-1 text-center">
          <p className="text-sm font-medium text-slate-700">No invoices in the last {points.length} months</p>
          <p className="text-xs text-slate-500">Generated invoices will be charted here.</p>
        </div>
      ) : (
        <>
          <div className="mb-4 grid grid-cols-3 gap-4 rounded-lg border border-slate-100 bg-slate-50/70 px-4 py-3">
            <Stat label={`Total (${points.length} mo)`} value={formatMoney(totalAmount, currency)} hint={pluralize(totalInvoices, "invoice")} />
            <Stat label="Monthly average" value={formatMoney(totalAmount / (points.length || 1), currency)} />
            <Stat
              label="Best month"
              value={best ? formatMoney(best.invoiced, currency) : "—"}
              hint={best?.fullMonth}
            />
          </div>

          <div className="h-64 w-full" aria-hidden="true">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data} margin={{ top: 22, right: 8, left: 0, bottom: 0 }} barCategoryGap="28%" accessibilityLayer={false}>
                <defs>
                  <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#6366f1" />
                    <stop offset="100%" stopColor="#4338ca" />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="4 4" vertical={false} stroke={CHART_COLORS.grid} />
                <XAxis
                  dataKey="month"
                  tickLine={false}
                  axisLine={false}
                  tickMargin={8}
                  tick={{ fontSize: 12, fill: "#64748b", fontWeight: 500 }}
                />
                <YAxis
                  width={56}
                  tickCount={4}
                  tickLine={false}
                  axisLine={false}
                  tickFormatter={(v) => formatMoneyCompact(v, currency)}
                  tick={{ fontSize: 11, fill: "#94a3b8" }}
                />
                <Tooltip cursor={{ fill: "rgba(99,102,241,0.06)", radius: 6 }} content={<TrendTooltip currency={currency} />} />
                <Bar
                  dataKey="invoiced"
                  radius={[6, 6, 0, 0]}
                  maxBarSize={44}
                  background={{ fill: "#f1f5f9", radius: 6 }}
                  activeBar={{ fill: "#3730a3" }}
                  isAnimationActive={!reducedMotion}
                >
                  {data.map((d, i) => (
                    // Current month is lighter: it is still in progress.
                    <Cell key={d.month} fill={i === lastIndex ? "#a5b4fc" : `url(#${gradientId})`} />
                  ))}
                  <LabelList
                    dataKey="invoiced"
                    position="top"
                    offset={6}
                    formatter={(v) => (v ? formatMoneyCompact(v, currency) : "")}
                    style={{ fontSize: 11, fontWeight: 600, fill: "#334155" }}
                  />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
          <p className="mt-2 flex items-center gap-3 text-[11px] text-slate-500">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-indigo-600" aria-hidden="true" /> Completed month
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-indigo-300" aria-hidden="true" /> Current month (to date)
            </span>
          </p>

          {/* Screen-reader equivalent of the chart. */}
          <table className="sr-only">
            <caption>Amount invoiced per month in {currency}</caption>
            <thead>
              <tr>
                <th scope="col">Month</th>
                <th scope="col">Invoiced</th>
                <th scope="col">Invoices</th>
              </tr>
            </thead>
            <tbody>
              {data.map((row, i) => (
                <tr key={points[i].month}>
                  <th scope="row">{points[i].month}</th>
                  <td>{formatMoney(row.invoiced, currency)}</td>
                  <td>{row.invoiceCount}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </DashboardCard>
  );
}

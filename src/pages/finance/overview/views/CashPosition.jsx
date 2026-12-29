import { useState } from "react";
import {
  ResponsiveContainer,
  ComposedChart,
  Bar,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Cell,
  ReferenceLine,
} from "recharts";
import SegmentedControl from "../../../../components/ui/SegmentedControl";
import { ChartLegend, TooltipRow, TooltipShell } from "../components/charts";
import { ChangeBadge } from "../components/primitives";
import { formatInrCompact } from "../utils/currency";
import { CASH_FORECAST } from "../data/healthMockData";

const AXIS_TICK = { fontSize: 11, fill: "#64748b" };
const GRID = "#eef2f7";
const IN = "#10b981";
const OUT = "#cbd5e1";
const NET = "#0A0082";
const DOWN = "#dc2626";
const DIM = 0.35;

// ---------------------------------------------------------------------------
// Actual: money in and out by month, with the net as a line (one shared axis).
// ---------------------------------------------------------------------------
function ActualTooltip({ active, payload }) {
  if (!active || !payload?.length) return null;
  const row = payload[0].payload;
  return (
    <TooltipShell
      title={`${row.label.replace("*", "")}${row.partial ? " · month to date" : ""}`}
      footer={
        <p className="flex items-center justify-between gap-4 font-semibold">
          <span className="text-slate-900">Net (in − out)</span>
          <span className={`tabular-nums ${row.net >= 0 ? "text-emerald-700" : "text-red-600"}`}>{formatInrCompact(row.net, { signed: true })}</span>
        </p>
      }
    >
      <TooltipRow color={IN} label="Money in (collections)" value={formatInrCompact(row.inflow)} />
      <TooltipRow color={OUT} label="Money out" value={formatInrCompact(row.outflow)} />
      <p className="pl-3.5 text-[11px] text-slate-400">
        Vendors {formatInrCompact(row.vendorPayments)} · Reimbursements {formatInrCompact(row.reimbursements)}
      </p>
      {!row.selected && <p className="mt-1 text-[11px] text-slate-400">Outside the selected period</p>}
    </TooltipShell>
  );
}

function ActualChart({ data }) {
  const [hovered, setHovered] = useState(null);
  const onMove = (s) => {
    const i = s?.isTooltipActive ? Number(s.activeTooltipIndex) : NaN;
    setHovered(Number.isInteger(i) ? i : null);
  };
  const strong = (row, i) => row.selected || i === hovered;
  return (
    <div className="h-[260px]" role="img" aria-label="Money in, money out and net cash flow by month">
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={data} margin={{ top: 8, right: 4, left: 0, bottom: 0 }} barGap={2} barCategoryGap="30%" onMouseMove={onMove} onMouseLeave={() => setHovered(null)}>
          <CartesianGrid vertical={false} stroke={GRID} />
          <XAxis dataKey="label" tick={AXIS_TICK} tickLine={false} axisLine={false} dy={6} interval="preserveStartEnd" minTickGap={8} />
          <YAxis tick={AXIS_TICK} tickLine={false} axisLine={false} width={56} tickFormatter={(v) => formatInrCompact(v)} />
          <ReferenceLine y={0} stroke="#cbd5e1" />
          <Tooltip cursor={{ fill: "rgba(10,0,130,0.04)" }} content={<ActualTooltip />} />
          <Bar dataKey="inflow" name="Money in" fill={IN} radius={[4, 4, 0, 0]} maxBarSize={16} isAnimationActive={false}>
            {data.map((r, i) => <Cell key={r.key} fillOpacity={strong(r, i) ? 1 : DIM} />)}
          </Bar>
          <Bar dataKey="outflow" name="Money out" fill={OUT} radius={[4, 4, 0, 0]} maxBarSize={16} isAnimationActive={false}>
            {data.map((r, i) => <Cell key={r.key} fillOpacity={strong(r, i) ? 1 : DIM} />)}
          </Bar>
          <Line dataKey="net" name="Net" type="monotone" stroke={NET} strokeWidth={2} dot={{ r: 3, fill: "#fff", stroke: NET, strokeWidth: 2 }} activeDot={{ r: 5, stroke: "#fff", strokeWidth: 2, fill: NET }} isAnimationActive={false} />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Forecast: expected money in and out as a plain breakdown that reads like a sum: money in, money out, then the net.
// Every bar uses the same scale (the larger of in and out), so in and out compare at a glance.
// ---------------------------------------------------------------------------
function forecastGroups(f) {
  const moneyIn = f.collections;
  const moneyOut = f.vendorBills + f.reimbursements;
  return {
    moneyIn,
    moneyOut,
    net: moneyIn - moneyOut,
    groups: [
      { title: "Money in", total: moneyIn, color: IN, sign: "+", rows: [{ label: "Customer payments", note: "Invoices customers should pay us", amount: f.collections }] },
      {
        title: "Money out",
        total: moneyOut,
        color: DOWN,
        sign: "−",
        rows: [
          { label: "Vendor bills", note: "Bills we need to pay vendors", amount: f.vendorBills },
          { label: "Reimbursements", note: "Approved expense claims to pay employees", amount: f.reimbursements },
        ],
      },
    ],
  };
}

function ForecastBreakdown({ forecast }) {
  const { groups, net, moneyIn, moneyOut } = forecastGroups(forecast);
  const scale = Math.max(moneyIn, moneyOut, 1);
  return (
    <div className="mt-5 space-y-4" aria-label={`Cash forecast for ${forecast.period}`}>
      {groups.map((g) => (
        <div key={g.title}>
          <p className="mb-2 flex items-center justify-between text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            <span className="flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-[2px]" style={{ backgroundColor: g.color }} aria-hidden="true" />
              {g.title}
            </span>
            <span className="tabular-nums text-slate-700">{g.sign}{formatInrCompact(g.total)}</span>
          </p>
          <ul className="space-y-2.5">
            {g.rows.map((r) => (
              <li key={r.label} className="grid grid-cols-[minmax(0,11rem)_minmax(0,1fr)_5.5rem] items-center gap-3">
                <span className="min-w-0">
                  <span className="block truncate text-[13px] font-medium text-slate-800">{r.label}</span>
                  <span className="block truncate text-[11px] text-slate-400">{r.note}</span>
                </span>
                <span className="h-2.5 overflow-hidden rounded-full bg-slate-100" aria-hidden="true">
                  <span className="block h-full rounded-full" style={{ width: `${Math.max(2, (r.amount / scale) * 100)}%`, backgroundColor: g.color }} />
                </span>
                <span className="text-right text-sm font-semibold tabular-nums text-slate-900">{g.sign}{formatInrCompact(r.amount)}</span>
              </li>
            ))}
          </ul>
        </div>
      ))}
      <div className="flex items-center justify-between gap-3 rounded-xl bg-slate-100 px-4 py-3 ring-1 ring-inset ring-slate-200/80">
        <span className="min-w-0">
          <span className="block text-[13px] font-semibold text-slate-900">Net expected</span>
          <span className="block text-[11px] text-slate-500">
            Money in − money out · {net >= 0 ? "more money coming in than going out" : "more money going out than coming in"}
          </span>
        </span>
        <span className={`shrink-0 text-base font-bold tabular-nums ${net >= 0 ? "text-emerald-700" : "text-red-600"}`}>{formatInrCompact(net, { signed: true })}</span>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// The card
// ---------------------------------------------------------------------------
function Figure({ label, value, sub, color }) {
  return (
    <div className="min-w-0">
      <p className="flex items-center gap-1.5 text-xs text-slate-500">
        {color && <span className="h-2 w-2 rounded-[2px]" style={{ backgroundColor: color }} aria-hidden="true" />}
        {label}
      </p>
      <p className="mt-0.5 text-base font-semibold tabular-nums text-slate-900">{value}</p>
      {sub && <p className="truncate text-[11px] text-slate-400">{sub}</p>}
    </div>
  );
}

/**
 * Cash position: the period's net cash flow with money in and out, and a chart
 * that switches between actual months and the forecast ahead.
 *   overall / overallPrev — model.overall / model.overallPrev
 *   hasComparison         — whether the previous period has data
 */
export default function CashPosition({ monthly, overall: o, overallPrev: p, hasComparison }) {
  const [view, setView] = useState("actual");
  const [horizon, setHorizon] = useState(CASH_FORECAST[0].key);
  const forecast = CASH_FORECAST.find((f) => f.key === horizon) ?? CASH_FORECAST[0];
  const fc = forecastGroups(forecast);
  const pct = hasComparison && p.netCashFlow ? ((o.netCashFlow - p.netCashFlow) / Math.abs(p.netCashFlow)) * 100 : null;

  return (
    <section aria-label="Cash position" className="flex min-w-0 flex-col bg-white p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-base font-semibold text-slate-900">Cash position</h2>
          <p className="text-xs text-slate-500">{view === "actual" ? "Money received vs paid out, by month" : `Expected money in and out in ${forecast.period}`}</p>
        </div>
        <SegmentedControl
          label="Actual or forecast"
          value={view}
          onChange={setView}
          options={[
            { key: "actual", label: "Actual" },
            { key: "forecast", label: "Forecast" },
          ]}
        />
      </div>

      {view === "actual" ? (
        <>
          <div className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-4">
            <div className="col-span-2 min-w-0 sm:col-span-1">
              <p className="text-xs text-slate-500">Net cash flow</p>
              <p className={`mt-0.5 text-xl font-bold tabular-nums ${o.netCashFlow >= 0 ? "text-slate-900" : "text-red-600"}`}>
                {formatInrCompact(o.netCashFlow, { signed: true })}
              </p>
              <p className="mt-1 flex items-center gap-1.5 text-[11px] text-slate-400">
                <ChangeBadge pct={pct} tone={o.netCashFlow >= 0 ? "good" : "bad"} />
                {hasComparison ? `vs ${formatInrCompact(p.netCashFlow, { signed: true })}` : "No comparison data"}
              </p>
            </div>
            <Figure label="Money in" value={formatInrCompact(o.collections)} sub="Customer collections" color={IN} />
            <Figure label="Money out" value={formatInrCompact(o.paymentsMade)} sub={`Vendors ${formatInrCompact(o.vendorPayments)} · Reimbursements ${formatInrCompact(o.reimbursementsPaid)}`} color={OUT} />
            <Figure label="Overdue to collect" value={formatInrCompact(o.overdueReceivables)} sub={`Overdue to pay ${formatInrCompact(o.overduePayables)}`} />
          </div>
          <div className="mb-2 mt-5">
            <ChartLegend items={[{ label: "Money in", color: IN }, { label: "Money out", color: OUT }, { label: "Net cash flow", color: NET, type: "line" }]} />
          </div>
          <ActualChart data={monthly} />
        </>
      ) : (
        <>
          <div className="mt-4 flex justify-end">
            <SegmentedControl label="Forecast horizon" value={horizon} onChange={setHorizon} options={CASH_FORECAST.map((f) => ({ key: f.key, label: f.label }))} />
          </div>
          <div className="mt-3 grid grid-cols-2 gap-4 sm:grid-cols-3">
            <div className="col-span-2 min-w-0 sm:col-span-1">
              <p className="text-xs text-slate-500">Net expected flow</p>
              <p className={`mt-0.5 text-xl font-bold tabular-nums ${fc.net >= 0 ? "text-slate-900" : "text-red-600"}`}>
                {formatInrCompact(fc.net, { signed: true })}
              </p>
            </div>
            <Figure label="Money in" value={formatInrCompact(fc.moneyIn)} sub="Customer payments" color={IN} />
            <Figure label="Money out" value={formatInrCompact(fc.moneyOut)} sub="Vendor bills and reimbursements" color={DOWN} />
          </div>
          <ForecastBreakdown forecast={forecast} />
        </>
      )}
    </section>
  );
}

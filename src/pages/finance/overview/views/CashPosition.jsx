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
import { ChartLegend, TooltipRow, TooltipShell } from "../components/charts";
import { ChangeBadge, Unavailable } from "../components/primitives";
import { formatInrCompact } from "../utils/currency";

const AXIS_TICK = { fontSize: 11, fill: "#64748b" };
const GRID = "#eef2f7";
const IN = "#10b981";
const OUT = "#cbd5e1";
const NET = "#0A0082";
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
 * Cash position: the period's net cash flow, with money in and out by month.
 *
 * Collections come from Accounts Receivable, payments from Accounts Payable
 * and reimbursements from Expense Management, each for the same period, so the
 * net is a real figure rather than a blend of sources.
 *
 * The net is only a net when all three answered: collections without payments
 * would read as a surplus that does not exist. When one is missing the net and
 * the chart give way to a note naming it, and each figure beside them is shown
 * only if its own module is in.
 *
 *   overall / overallPrev — model.overall / model.overallPrev
 *   hasComparison         — whether the previous period has data
 *   has(...modules)       — model.has
 *   missing(...modules)   — model.missing
 */
export default function CashPosition({ monthly, overall: o, overallPrev: p, hasComparison, has = () => true, missing = () => [] }) {
  const pct = hasComparison && p.netCashFlow ? ((o.netCashFlow - p.netCashFlow) / Math.abs(p.netCashFlow)) * 100 : null;
  const canNet = has("ar", "ap", "exp");
  const DASH = <span className="text-slate-400">—</span>;

  return (
    <section aria-label="Cash position" className="flex min-w-0 flex-col bg-white p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-base font-semibold text-slate-900">Cash position</h2>
          <p className="text-xs text-slate-500">Money received vs paid out, by month</p>
        </div>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-4">
        <div className="col-span-2 min-w-0 sm:col-span-1">
          <p className="text-xs text-slate-500">Net cash flow</p>
          {canNet ? (
            <>
              <p className={`mt-0.5 text-xl font-bold tabular-nums ${o.netCashFlow >= 0 ? "text-slate-900" : "text-red-600"}`}>
                {formatInrCompact(o.netCashFlow, { signed: true })}
              </p>
              <p className="mt-1 flex items-center gap-1.5 text-[11px] text-slate-400">
                <ChangeBadge pct={pct} tone={o.netCashFlow >= 0 ? "good" : "bad"} />
                {hasComparison ? `vs ${formatInrCompact(p.netCashFlow, { signed: true })}` : "No comparison data"}
              </p>
            </>
          ) : (
            <>
              <p className="mt-0.5 text-xl font-bold tabular-nums text-slate-400">—</p>
              <p className="mt-1 text-[11px] text-amber-800">Needs {missing("ar", "ap", "exp").join(" and ")}</p>
            </>
          )}
        </div>
        <Figure
          label="Money in"
          value={has("ar") ? formatInrCompact(o.collections) : DASH}
          sub={has("ar") ? "Customer collections" : "Accounts Receivable did not answer"}
          color={IN}
        />
        <Figure
          label="Money out"
          value={has("ap", "exp") ? formatInrCompact(o.paymentsMade) : DASH}
          sub={
            has("ap", "exp")
              ? `Vendors ${formatInrCompact(o.vendorPayments)} \u00b7 Reimbursements ${formatInrCompact(o.reimbursementsPaid)}`
              : `Needs ${missing("ap", "exp").join(" and ")}`
          }
          color={OUT}
        />
        <Figure
          label="Overdue to collect"
          value={has("ar") ? formatInrCompact(o.overdueReceivables) : DASH}
          sub={has("ap") ? `Overdue to pay ${formatInrCompact(o.overduePayables)}` : "Overdue to pay unavailable"}
        />
      </div>

      {canNet ? (
        <>
          <div className="mb-2 mt-5">
            <ChartLegend items={[{ label: "Money in", color: IN }, { label: "Money out", color: OUT }, { label: "Net cash flow", color: NET, type: "line" }]} />
          </div>
          <ActualChart data={monthly} />
        </>
      ) : (
        <Unavailable className="mt-5" modules={missing("ar", "ap", "exp")} />
      )}
    </section>
  );
}

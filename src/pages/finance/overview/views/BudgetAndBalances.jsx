import { Building2, Users } from "lucide-react";
import FinanceSectionCard from "../components/SectionCard";
import { formatInrCompact } from "../utils/currency";
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Cell, LabelList } from "recharts";
import { TooltipRow, TooltipShell } from "../components/charts";
import { Unavailable } from "../components/primitives";

const C = { navy: "#0A0082", amber: "#f59e0b", rose: "#f43f5e", green: "#10b981", track: "#e2e8f0" };

/**
 * A ring of `parts` ([{ value, color }]) around a circle, drawn clockwise from the
 * top with a small gap between parts. `children` sit in the middle.
 */
function Ring({ size, stroke, parts, total, children, label }) {
  const r = (size - stroke) / 2;
  const len = 2 * Math.PI * r;
  const sum = total ?? parts.reduce((s, p) => s + p.value, 0);
  const gap = parts.filter((p) => p.value > 0).length > 1 ? 3 : 0;
  let offset = 0;
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }} role="img" aria-label={label}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={C.track} strokeWidth={stroke} />
        {sum > 0 &&
          parts.map((p, i) => {
            const arc = Math.max((Math.min(p.value, sum) / sum) * len - gap, 0);
            const el = (
              <circle
                key={i}
                cx={size / 2}
                cy={size / 2}
                r={r}
                fill="none"
                stroke={p.color}
                strokeWidth={stroke}
                strokeLinecap="round"
                strokeDasharray={`${arc} ${len - arc}`}
                strokeDashoffset={-offset}
              />
            );
            offset += (Math.min(p.value, sum) / sum) * len;
            return el;
          })}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">{children}</div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Department budgets: budget vs spent columns
// ---------------------------------------------------------------------------
const statusOf = (pct) =>
  pct > 100 ? { color: C.rose, label: "Over budget" } : pct >= 90 ? { color: C.amber, label: "Near limit" } : { color: C.navy, label: "Within budget" };

/** Budget column: a solid sky blue, clearly apart from the navy / amber / rose spent colours. */
const BUDGET_FILL = "#7dd3fc";

/** Department name under its column, on two lines when it has two words (no overlap). */
function NameTick({ x, y, payload }) {
  const words = String(payload.value).split(" ");
  const lines = words.length > 1 ? [words[0], words.slice(1).join(" ")] : words;
  return (
    <text x={x} y={y + 12} textAnchor="middle" fontSize={11} fill="#64748b">
      {lines.map((l, i) => (
        <tspan key={i} x={x} dy={i ? 13 : 0}>
          {l.length > 12 ? `${l.slice(0, 11)}…` : l}
        </tspan>
      ))}
    </text>
  );
}

function BudgetTooltip({ active, payload }) {
  if (!active || !payload?.length) return null;
  const d = payload[0].payload;
  const st = statusOf(d.usedPct);
  const left = d.budget - d.actual;
  return (
    <TooltipShell title={d.department} footer={<p className="font-medium" style={{ color: st.color }}>{st.label} · {Math.round(d.usedPct)}% used</p>}>
      <TooltipRow color={st.color} label="Spent" value={formatInrCompact(d.actual)} />
      <TooltipRow color={BUDGET_FILL} label="Budget" value={formatInrCompact(d.budget)} />
      <TooltipRow label={left >= 0 ? "Remaining" : "Over by"} value={formatInrCompact(Math.abs(left))} />
      <TooltipRow label="Claims" value={String(d.claims)} />
    </TooltipShell>
  );
}

function PctLabel({ x, y, width, value }) {
  if (value == null) return null;
  const st = statusOf(value);
  return (
    <text x={x + width / 2} y={y - 6} textAnchor="middle" fontSize={11} fontWeight={600} fill={value > 100 ? "#be123c" : value >= 90 ? "#b45309" : "#475569"}>
      {Math.round(value)}%
    </text>
  );
}

/**
 * Department budgets as columns: the light column is the budget, the one in front
 * is what was spent (red when over, amber from 90%). Every department is always
 * shown; clicking one filters the dashboard by it (click again to clear).
 */
export function DepartmentBudgets({ departments, selected, onSelect, action, missing = [] }) {
  const rows = [...departments].sort((a, b) => b.usedPct - a.usedPct).map((d) => ({ ...d, label: d.department }));
  const over = rows.filter((r) => r.usedPct > 100).length;
  const hasSelection = selected && selected !== "all";
  const dim = (d) => (hasSelection && d.department !== selected ? 0.35 : 1);
  return (
    <FinanceSectionCard
      title="Department budgets"
      subtitle={
        missing.length
          ? `${missing.join(" and ")} did not answer`
          : `${over} of ${rows.length} over budget · expense claims vs budget, excl. rejected · click a column to filter`
      }
      icon={Building2}
    >
      {missing.length ? (
        <Unavailable modules={missing} />
      ) : (
      <div className="h-[270px]" role="img" aria-label={`Department budgets: ${rows.map((r) => `${r.department} ${Math.round(r.usedPct)}% used`).join(", ")}`}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={rows} margin={{ top: 20, right: 4, left: 0, bottom: 0 }} barCategoryGap="22%">
            <CartesianGrid vertical={false} stroke="#eef2f7" />
            {/* Two x axes on the same names, so the spent column sits centred in front of the budget column. */}
            <XAxis xAxisId="budget" dataKey="label" tick={<NameTick />} tickLine={false} axisLine={false} interval={0} height={36} />
            <XAxis xAxisId="spent" dataKey="label" hide />
            <YAxis tick={{ fontSize: 11, fill: "#64748b" }} tickLine={false} axisLine={false} width={52} tickFormatter={(v) => formatInrCompact(v)} />
            <Tooltip cursor={{ fill: "rgba(10,0,130,0.04)" }} content={<BudgetTooltip />} />
            <Bar xAxisId="budget" dataKey="budget" fill={BUDGET_FILL} radius={[6, 6, 0, 0]} maxBarSize={44} isAnimationActive={false} cursor="pointer" onClick={(d) => onSelect(d.department)}>
              {rows.map((d) => <Cell key={d.department} fillOpacity={dim(d)} />)}
            </Bar>
            <Bar xAxisId="spent" dataKey="actual" radius={[4, 4, 0, 0]} maxBarSize={22} isAnimationActive={false} cursor="pointer" onClick={(d) => onSelect(d.department)}>
              {rows.map((d) => <Cell key={d.department} fill={statusOf(d.usedPct).color} fillOpacity={dim(d)} />)}
              <LabelList dataKey="usedPct" content={PctLabel} />
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
      )}
      {/* Keyboard / screen-reader way to pick a department (the columns are mouse targets). */}
      <ul className="sr-only">
        {rows.map((d) => (
          <li key={d.department}>
            <button type="button" aria-pressed={selected === d.department} onClick={() => onSelect(d.department)}>
              {d.department}: {Math.round(d.usedPct)}% of budget used. Filter the dashboard by this department
            </button>
          </li>
        ))}
      </ul>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-500">
          <span className="flex items-center gap-1.5">
            <span className="h-3 w-3 rounded-sm" style={{ backgroundColor: BUDGET_FILL }} aria-hidden="true" />
            Budget
          </span>
          {[statusOf(0), statusOf(95), statusOf(101)].map((st) => (
            <span key={st.label} className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: st.color }} aria-hidden="true" />
              Spent · {st.label.toLowerCase()}
            </span>
          ))}
        </p>
        {action}
      </div>
    </FinanceSectionCard>
  );
}

// ---------------------------------------------------------------------------
// Who owes us / whom we owe: donut of the total + the top 5
// ---------------------------------------------------------------------------
const RISK_DOT = { Good: C.green, Watch: C.amber, "At risk": C.rose };

export function TopBalances({ customers, onCustomer, max = 5, missing = [] }) {
  const all = customers.filter((r) => r.outstanding > 0).sort((a, b) => b.outstanding - a.outstanding);
  const total = all.reduce((s, r) => s + r.outstanding, 0);
  const overdue = all.reduce((s, r) => s + r.overdue, 0);
  const current = total - overdue;
  const pct = (v) => (total ? Math.round((v / total) * 100) : 0);
  const top = all.slice(0, max);
  const dotOf = (r) => RISK_DOT[r.risk] ?? C.green;

  return (
    <FinanceSectionCard
      title="Who owes us the most"
      subtitle="Customer balances at period end · click a name to filter"
      icon={Users}
    >
      {missing.length ? (
        <Unavailable modules={missing} />
      ) : total > 0 ? (
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
          {/* The total, split into not yet due and overdue */}
          <div className="flex shrink-0 flex-col items-center gap-3">
            <Ring
              size={148}
              stroke={14}
              parts={[
                { value: current, color: C.navy },
                { value: overdue, color: C.rose },
              ]}
              label={`${formatInrCompact(total)} owed by customers: ${formatInrCompact(current)} not yet due, ${formatInrCompact(overdue)} overdue`}
            >
              <span className="text-xl font-bold tabular-nums text-slate-900">{formatInrCompact(total)}</span>
              <span className="text-[11px] text-slate-500">owed by customers</span>
            </Ring>
            <ul className="space-y-1 text-xs">
              <li className="flex items-center gap-2 text-slate-600">
                <span className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: C.navy }} aria-hidden="true" />
                Not yet due <span className="ml-auto pl-3 font-semibold tabular-nums text-slate-900">{pct(current)}%</span>
              </li>
              <li className="flex items-center gap-2 text-slate-600">
                <span className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: C.rose }} aria-hidden="true" />
                Overdue <span className="ml-auto pl-3 font-semibold tabular-nums text-rose-600">{pct(overdue)}%</span>
              </li>
            </ul>
          </div>

          {/* The top names */}
          <div className="min-w-0 flex-1">
            <ol className="-mx-2">
              {top.map((r, i) => (
                <li key={r.id}>
                  <button
                    type="button"
                    onClick={() => onCustomer(r.id)}
                    aria-label={`${r.name}: ${formatInrCompact(r.outstanding)} outstanding${r.overdue > 0 ? `, ${formatInrCompact(r.overdue)} overdue` : ""}. Filter the dashboard`}
                    className="group flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left transition hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0A0082]/40"
                  >
                    <span className="w-4 shrink-0 text-xs font-semibold tabular-nums text-slate-400">{i + 1}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13px] font-medium text-slate-800 group-hover:text-[#0A0082]">{r.name}</span>
                      <span className="block truncate text-[11px] text-slate-400">
                        {r.overdue > 0 ? <span className="text-rose-600">{formatInrCompact(r.overdue)} overdue</span> : "Nothing overdue"}
                      </span>
                    </span>
                    <span className="shrink-0 text-[13px] font-semibold tabular-nums text-slate-900">{formatInrCompact(r.outstanding)}</span>
                    <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: dotOf(r) }} title={r.risk} aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ol>
            <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-slate-100 pt-2 text-[11px] text-slate-500">
              {[["At risk", C.rose], ["Watch", C.amber], ["Good", C.green]].map(([label, color]) => (
                <span key={label} className="flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full" style={{ backgroundColor: color }} aria-hidden="true" />
                  {label}
                </span>
              ))}
              {all.length > max && <span className="ml-auto text-slate-400">+{all.length - max} more</span>}
            </p>
          </div>
        </div>
      ) : (
        <p className="py-6 text-center text-sm text-slate-500">Nothing outstanding at period end.</p>
      )}
    </FinanceSectionCard>
  );
}

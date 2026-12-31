import { useState } from "react";
import { ResponsiveContainer, PieChart, Pie, Cell } from "recharts";
import { PieChart as PieIcon } from "lucide-react";
import FinanceSectionCard from "./FinanceSectionCard";
import { formatInrCompact, formatInrFull } from "../utils/financeFormatters";

// Brand-led 4-slot palette (fixed order). Amber is below 3:1 on white, which is
// why every slice is also labelled with name, amount and % beside it.
const CATEGORY_COLORS = ["#0A0082", "#B83280", "#6366f1", "#f59e0b"];

export default function ExpenseOverview({ categories, onExplore, className = "" }) {
  // Index of the category being hovered (donut slice or legend row); null = none.
  // Both views share it, so hovering one highlights the other and the donut centre
  // shows the hovered category — no floating tooltip that covers the chart.
  const [active, setActive] = useState(null);

  const total = categories.reduce((s, c) => s + c.amount, 0);
  const rows = categories.map((c, i) => ({
    ...c,
    color: CATEGORY_COLORS[i % CATEGORY_COLORS.length],
    pct: total ? Math.round((c.amount / total) * 100) : 0,
  }));
  const current = active !== null ? rows[active] : null;

  return (
    <FinanceSectionCard title="Expense Overview" subtitle="Spend by category" icon={PieIcon} linkLabel={onExplore ? "Explore" : undefined} onLinkClick={onExplore} className={`!p-3 [&>div:first-child]:!mb-2 ${className}`}>
      <div className="my-auto flex flex-col items-center gap-4 sm:flex-row">
        <div className="relative h-28 w-28 shrink-0" role="img" aria-label="Donut chart of expenses by category">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                data={rows}
                dataKey="amount"
                nameKey="label"
                innerRadius="72%"
                outerRadius="100%"
                paddingAngle={2}
                cornerRadius={4}
                stroke="none"
                onMouseEnter={(_, i) => setActive(i)}
                onMouseLeave={() => setActive(null)}
              >
                {rows.map((r, i) => (
                  <Cell key={r.id} fill={r.color} fillOpacity={active === null || active === i ? 1 : 0.3} style={{ transition: "fill-opacity 150ms", outline: "none" }} />
                ))}
              </Pie>
            </PieChart>
          </ResponsiveContainer>
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-5 text-center">
            <span className="w-full truncate text-[9px] font-semibold uppercase tracking-wide text-slate-500">{current ? current.label : "Total"}</span>
            <span className="font-heading text-base font-semibold leading-tight text-slate-900">{formatInrCompact(current ? current.amount : total)}</span>
            {current && <span className="text-[10px] font-semibold text-slate-500">{current.pct}%</span>}
          </div>
        </div>

        <ul className="w-full min-w-0 space-y-1" onMouseLeave={() => setActive(null)}>
          {rows.map((r, i) => (
            <li
              key={r.id}
              onMouseEnter={() => setActive(i)}
              className={`rounded-lg px-2 py-1 transition-colors ${active === i ? "bg-slate-100 ring-1 ring-slate-200" : ""} ${active !== null && active !== i ? "opacity-50" : ""}`}
            >
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="flex min-w-0 items-center gap-2">
                  <span className="h-2.5 w-2.5 shrink-0 rounded-[3px]" style={{ backgroundColor: r.color }} aria-hidden="true" />
                  <span className="truncate font-semibold text-slate-800" title={`${r.label} · ${formatInrFull(r.amount)}`}>
                    {r.label}
                  </span>
                </span>
                <span className="shrink-0 font-semibold tabular-nums text-slate-900">{r.pct}%</span>
              </div>
              <div className="mt-1 flex items-center gap-2">
                <div className="h-1 flex-1 overflow-hidden rounded-full bg-slate-200/70">
                  <div className="h-full rounded-full" style={{ width: `${r.pct}%`, backgroundColor: r.color }} />
                </div>
                <span className="w-11 shrink-0 text-right text-[11px] font-medium tabular-nums text-slate-500">{formatInrCompact(r.amount)}</span>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </FinanceSectionCard>
  );
}

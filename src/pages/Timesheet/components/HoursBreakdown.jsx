import React from "react";
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";
import { fmtNum, num } from "./ReportParts";

/**
 * Where the month's hours went: a donut (total in the middle) beside one row per
 * category with its hours, share of the total, a share bar and what it means.
 * items: [{ key, label, hours, color, hint }]
 */
export default function HoursBreakdown({ items, totalLabel = "Total logged" }) {
  const rows = items.map((it) => ({ ...it, hours: num(it.hours) }));
  const total = rows.reduce((s, r) => s + r.hours, 0);
  const pct = (h) => (total > 0 ? (h / total) * 100 : 0);
  const pie = rows.filter((r) => r.hours > 0);

  return (
    <div className="grid grid-cols-1 items-center gap-4 px-4 py-4 md:grid-cols-[180px_1fr]">
      <div className="relative mx-auto h-[168px] w-[168px]" role="img" aria-label={`${fmtNum(total)} hours: ${rows.map((r) => `${r.label} ${fmtNum(r.hours)} h`).join(", ")}`}>
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={pie.length ? pie : [{ key: "none", hours: 1, color: "#e2e8f0" }]}
              dataKey="hours"
              nameKey="label"
              innerRadius={56}
              outerRadius={80}
              paddingAngle={pie.length > 1 ? 1.5 : 0}
              stroke="#fff"
              strokeWidth={2}
              isAnimationActive={false}
            >
              {(pie.length ? pie : [{ key: "none", color: "#e2e8f0" }]).map((r) => (
                <Cell key={r.key} fill={r.color} />
              ))}
            </Pie>
            {pie.length > 0 && (
              <Tooltip
                formatter={(v, name) => [`${fmtNum(v)} h · ${pct(v).toFixed(1)}%`, name]}
                contentStyle={{ borderRadius: 8, fontSize: 12, border: "1px solid #e2e8f0" }}
              />
            )}
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <span className="font-heading text-lg font-semibold tabular-nums text-[#0a174e]">{fmtNum(total)} h</span>
          <span className="text-[10.5px] uppercase tracking-wider text-slate-500">{totalLabel}</span>
        </div>
      </div>

      <ul className="divide-y divide-slate-100">
        {rows.map((r) => (
          <li key={r.key} className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1 py-2.5 first:pt-0 last:pb-0">
            <div className="min-w-0">
              <p className="flex items-center gap-2 text-xs font-semibold text-[#0a174e]">
                <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: r.color }} aria-hidden="true" />
                {r.label}
              </p>
              {r.hint && <p className="mt-0.5 pl-[18px] text-[11px] text-slate-500">{r.hint}</p>}
            </div>
            <p className="text-right font-heading text-[15px] font-semibold tabular-nums text-[#0a174e]">
              {fmtNum(r.hours)}
              <span className="ml-0.5 font-sans text-[11px] font-normal text-slate-400">h</span>
              <span className="ml-2 inline-block w-12 font-sans text-xs font-medium text-slate-500">{pct(r.hours).toFixed(pct(r.hours) % 1 ? 1 : 0)}%</span>
            </p>
            <div className="col-span-2 ml-[18px] h-1.5 overflow-hidden rounded-full bg-slate-100" aria-hidden="true">
              <div className="h-full rounded-full" style={{ width: `${pct(r.hours)}%`, background: r.color }} />
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

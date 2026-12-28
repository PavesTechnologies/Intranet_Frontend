import React, { useMemo } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, PieChart, XCircle } from "lucide-react";
import SectionCard from "@/components/ui/SectionCard";
import { budgetAllocationApi, PART_COLORS, STATUS_META, totalsByPart } from "@/pages/expense-management/api/budgetAllocationApi";
import { formatMoney } from "./dashboardTheme";

const STATUS_ICON = { OK: CheckCircle2, WARN: AlertTriangle, OVER: XCircle };

export function StatusPill({ status }) {
  const meta = STATUS_META[status] || STATUS_META.OK;
  const Icon = STATUS_ICON[status] || CheckCircle2;
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${meta.className}`}>
      <Icon size={11} aria-hidden="true" /> {meta.label}
    </span>
  );
}

/** One horizontal bar split by part (cards / liquid cash / reserve), each segment labelled with its %. */
export function SplitBar({ buckets = [] }) {
  return (
    <div className="flex h-2 w-full overflow-hidden rounded-full bg-gray-100" role="img"
      aria-label={buckets.map((b) => `${b.label} ${Number(b.percent)}%`).join(", ")}>
      {buckets.filter((b) => Number(b.percent) > 0).map((b) => (
        <div key={b.key} style={{ width: `${Number(b.percent)}%`, background: PART_COLORS[b.key] }} title={`${b.label} ${Number(b.percent)}%`} />
      ))}
    </div>
  );
}

/** Used vs allocated for one part, as a thin bar plus figures. */
export function PartUsage({ bucket, currency }) {
  const pct = Math.min(Number(bucket.usedPercent) || 0, 100);
  const bar = bucket.status === "OVER" ? "#d03b3b" : bucket.status === "WARN" ? "#fab219" : PART_COLORS[bucket.key];
  return (
    <div className="min-w-0">
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="flex items-center gap-1.5 font-medium text-gray-700">
          <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: PART_COLORS[bucket.key] }} aria-hidden="true" />
          {bucket.label} · {Number(bucket.percent)}%
        </span>
        {bucket.key !== "RESERVE" && <StatusPill status={bucket.status} />}
      </div>
      <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-gray-100">
        <div className="h-full rounded-full" style={{ width: `${pct}%`, background: bar }} />
      </div>
      <p className="mt-1 text-[11px] tabular-nums text-gray-500">
        {bucket.key === "RESERVE"
          ? `${formatMoney(bucket.allocated, currency)} kept aside`
          : `${formatMoney(bucket.used, currency)} used of ${formatMoney(bucket.allocated, currency)}`}
        {bucket.committed != null && ` · ${formatMoney(bucket.committed, currency)} given as card limits`}
      </p>
    </div>
  );
}

const RANK = { OK: 0, WARN: 1, OVER: 2 };

/** One part of a budget in a table cell: a thin used bar, then "used of allocated" and any card limits given. */
function PartCell({ bucket, currency }) {
  if (!bucket) return <span className="text-slate-300">-</span>;
  if (bucket.key === "RESERVE") {
    return (
      <span className="block text-right">
        <span className="block font-semibold tabular-nums text-slate-800">{formatMoney(bucket.allocated, currency)}</span>
        <span className="block text-[11px] text-slate-400">kept aside · {Number(bucket.percent)}%</span>
      </span>
    );
  }
  const pct = Math.min(Number(bucket.usedPercent) || 0, 100);
  const bar = bucket.status === "OVER" ? "#d03b3b" : bucket.status === "WARN" ? "#f59e0b" : PART_COLORS[bucket.key];
  return (
    <span className="block min-w-[11rem]">
      <span className="flex items-baseline justify-between gap-2 tabular-nums">
        <span className="font-semibold text-slate-800">{formatMoney(bucket.used, currency)}</span>
        <span className="text-[11px] text-slate-400">of {formatMoney(bucket.allocated, currency)}</span>
      </span>
      <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-slate-100" aria-hidden="true">
        <span className="block h-full rounded-full" style={{ width: `${pct}%`, background: bar }} />
      </span>
      {bucket.committed != null && (
        <span className="mt-0.5 block text-[11px] text-slate-400">{formatMoney(bucket.committed, currency)} given as card limits</span>
      )}
    </span>
  );
}

/** The row's status: the worst of its parts, named, so "Over share" says which share. */
function RowStatus({ buckets }) {
  const parts = (buckets || []).filter((b) => b.key !== "RESERVE");
  const worst = parts.reduce((w, b) => (RANK[b.status] > RANK[w?.status ?? "OK"] ? b : w), null);
  if (!worst) return <StatusPill status="OK" />;
  return (
    <span className="inline-flex flex-col items-start gap-0.5">
      <StatusPill status={worst.status} />
      <span className="text-[11px] text-slate-400">{worst.label}</span>
    </span>
  );
}

/**
 * Finance / Admin dashboard: how each cost center budget is divided between company cards, liquid cash and reserve,
 * and how much of each share is used. One summary strip for the whole company, then one table row per cost center.
 */
export default function BudgetAllocationCard({ currency = "INR" }) {
  const { data, isLoading, isError } = useQuery({
    queryKey: ["xmsBudgetAllocations"],
    queryFn: () => budgetAllocationApi.list(),
    staleTime: 60_000,
    retry: false,
  });
  const rows = Array.isArray(data) ? data : [];
  const totals = useMemo(() => totalsByPart(rows), [rows]);
  const pool = rows.reduce((s, r) => s + (Number(r.pool) || 0), 0);
  const part = (r, key) => (r.buckets || []).find((b) => b.key === key);

  return (
    <SectionCard
      title="Budget allocation"
      subtitle="How each cost center budget is divided between company cards, liquid cash and reserve"
      icon={PieChart}
      tone="navy"
      action={<Link to="/expense-management/masters/budget-allocation" className="text-xs font-semibold text-[#0A0082] hover:underline">Manage</Link>}
      data-budget-allocation
    >
      {isLoading ? (
        <p className="text-sm text-gray-500">Loading budget allocation…</p>
      ) : isError ? (
        <p className="text-sm text-gray-500">Budget allocation couldn't be loaded.</p>
      ) : rows.length === 0 ? (
        <p className="text-sm text-gray-500">No cost center budgets yet.</p>
      ) : (
        <div className="space-y-4">
          {/* Company-wide summary: one strip split by hairlines, with the overall split as a bar under it. */}
          <div className="rounded-xl bg-slate-100 p-4 ring-1 ring-inset ring-slate-200/80">
            <div className="grid grid-cols-2 gap-4 md:grid-cols-4 md:divide-x md:divide-slate-300 [&>*]:md:pl-4 [&>*:first-child]:md:pl-0">
              <div className="min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Total budget</p>
                <p className="mt-0.5 text-lg font-bold tabular-nums text-slate-900">{formatMoney(pool, currency)}</p>
                <p className="text-[11px] text-slate-500">{rows.length} cost center{rows.length === 1 ? "" : "s"}</p>
              </div>
              {totals.map((t) => (
                <div key={t.key} className="min-w-0">
                  <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    <span className="h-2 w-2 rounded-full" style={{ background: PART_COLORS[t.key] }} aria-hidden="true" />
                    {t.label} · {pool > 0 ? Math.round((t.allocated / pool) * 100) : 0}%
                  </p>
                  <p className="mt-0.5 text-lg font-bold tabular-nums text-slate-900">{formatMoney(t.allocated, currency)}</p>
                  <p className="text-[11px] tabular-nums text-slate-500">
                    {t.key === "RESERVE" ? "kept aside" : `${formatMoney(t.used, currency)} used`}
                  </p>
                </div>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto rounded-xl border border-slate-200 shadow-sm">
            <table className="w-full min-w-[56rem] text-sm">
              <caption className="sr-only">Budget allocation by cost center</caption>
              <thead className="bg-gradient-to-r from-blue-900 to-indigo-900 text-xs font-semibold text-white">
                <tr>
                  <th scope="col" className="px-4 py-3 text-left">Cost center</th>
                  <th scope="col" className="px-4 py-3 text-right">Budget</th>
                  <th scope="col" className="px-4 py-3 text-left">
                    <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full" style={{ background: PART_COLORS.CARDS }} aria-hidden="true" />Company cards</span>
                  </th>
                  <th scope="col" className="px-4 py-3 text-left">
                    <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full" style={{ background: PART_COLORS.LIQUID_CASH }} aria-hidden="true" />Liquid cash</span>
                  </th>
                  <th scope="col" className="px-4 py-3 text-right">
                    <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full" style={{ background: PART_COLORS.RESERVE }} aria-hidden="true" />Reserve</span>
                  </th>
                  <th scope="col" className="px-4 py-3 text-left">Status</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r, i) => (
                  <tr key={r.budgetId} className={`align-top ${i % 2 ? "bg-gray-50" : "bg-white"}`} data-budget-row={r.costCenterCode}>
                    <td className="px-4 py-3">
                      <span className="block font-semibold text-slate-900">{r.costCenterName || r.costCenterCode}</span>
                      <span className="block text-[11px] text-slate-400">
                        {r.costCenterCode} · {r.fiscalYear}{r.defaultSplit ? " · default split" : ""}
                      </span>
                      <span className="mt-1.5 block w-40"><SplitBar buckets={r.buckets} /></span>
                    </td>
                    <td className="px-4 py-3 text-right font-semibold tabular-nums text-slate-900">{formatMoney(r.pool, currency)}</td>
                    <td className="px-4 py-3"><PartCell bucket={part(r, "CARDS")} currency={currency} /></td>
                    <td className="px-4 py-3"><PartCell bucket={part(r, "LIQUID_CASH")} currency={currency} /></td>
                    <td className="px-4 py-3"><PartCell bucket={part(r, "RESERVE")} currency={currency} /></td>
                    <td className="px-4 py-3"><RowStatus buckets={r.buckets} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </SectionCard>
  );
}

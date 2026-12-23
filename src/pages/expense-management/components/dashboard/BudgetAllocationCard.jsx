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
    <div className="flex h-3 w-full overflow-hidden rounded-full bg-gray-100" role="img"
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

/**
 * Finance / Admin dashboard: how each cost center budget is divided between company cards, liquid cash and reserve,
 * and how much of each share is used.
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
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
            <div className="rounded-lg bg-gray-50 px-3 py-2">
              <p className="text-[11px] font-medium uppercase tracking-wide text-gray-500">Total budget</p>
              <p className="text-lg font-semibold tabular-nums text-gray-900">{formatMoney(pool, currency)}</p>
            </div>
            {totals.map((t) => (
              <div key={t.key} className="rounded-lg bg-gray-50 px-3 py-2">
                <p className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wide text-gray-500">
                  <span className="h-2 w-2 rounded-full" style={{ background: PART_COLORS[t.key] }} aria-hidden="true" />
                  {t.label} · {pool > 0 ? Math.round((t.allocated / pool) * 100) : 0}%
                </p>
                <p className="text-lg font-semibold tabular-nums text-gray-900">{formatMoney(t.allocated, currency)}</p>
                <p className="text-[11px] tabular-nums text-gray-500">
                  {t.key === "RESERVE" ? "kept aside" : `${formatMoney(t.used, currency)} used`}
                </p>
              </div>
            ))}
          </div>

          <ul className="divide-y divide-gray-100">
            {rows.map((r) => (
              <li key={r.budgetId} className="py-3">
                <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
                  <p className="text-sm font-semibold text-gray-800">
                    {r.costCenterCode}{r.costCenterName ? ` · ${r.costCenterName}` : ""}{" "}
                    <span className="font-normal text-gray-500">{r.fiscalYear}</span>
                    {r.defaultSplit && <span className="ml-2 text-[11px] font-normal italic text-gray-400">default split</span>}
                  </p>
                  <p className="text-sm tabular-nums text-gray-700">{formatMoney(r.pool, currency)}</p>
                </div>
                <SplitBar buckets={r.buckets} />
                <div className="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-3">
                  {r.buckets.map((b) => <PartUsage key={b.key} bucket={b} currency={currency} />)}
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </SectionCard>
  );
}

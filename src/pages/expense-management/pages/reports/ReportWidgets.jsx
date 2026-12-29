import React, { useId, useState } from "react";
import { Inbox } from "lucide-react";
import { ACCENT, CHROME, formatMoney } from "@/pages/expense-management/components/dashboard/dashboardTheme";

const fmtCount = (v) => (Number(v) || 0).toLocaleString("en-IN");
const fmtShare = (share) => (share > 0 && share < 1 ? "<1%" : `${Math.round(share)}%`);

/**
 * Ranked rows as a compact table: rank, name with a bar under it (length relative to the
 * largest row), amount, share of `total` and count. `shareBy` picks whether the share and the
 * bar use amount or count.
 */
export function RankedList({ rows, currency, total, shareBy = "amount", countNoun = "items", limit = 8, empty = "Nothing in this period." }) {
  const [expanded, setExpanded] = useState(false);
  if (!rows?.length) {
    return (
      <div className="flex min-h-[120px] flex-col items-center justify-center gap-1.5 text-center">
        <Inbox className="h-6 w-6 text-slate-300" />
        <p className="text-xs text-slate-500">{empty}</p>
      </div>
    );
  }

  const value = (r) => Number(shareBy === "count" ? r.count : r.amount) || 0;
  const denominator = Number(total) > 0 ? Number(total) : rows.reduce((s, r) => s + value(r), 0);
  const max = Math.max(...rows.map(value), 1);
  const shown = expanded ? rows : rows.slice(0, limit);
  const cols = "grid grid-cols-[1.5rem_minmax(0,1fr)_auto_3rem] items-center gap-x-3 sm:grid-cols-[1.5rem_minmax(0,1fr)_auto_3rem_6rem]";
  const countHeading = countNoun.charAt(0).toUpperCase() + countNoun.slice(1);

  return (
    <div>
      <div className={`${cols} border-b border-slate-200 pb-2 text-[11px] font-semibold uppercase tracking-wide text-slate-500`}>
        <span>#</span>
        <span>Name</span>
        <span className="text-right">Amount</span>
        <span className="text-right">Share</span>
        <span className="hidden text-right sm:block">{countHeading}</span>
      </div>
      <ul className="divide-y divide-slate-100">
        {shown.map((r, i) => {
          const share = denominator > 0 ? (value(r) / denominator) * 100 : 0;
          return (
            <li key={r.key} data-ranked-row={r.label} className={`${cols} py-2.5`}>
              <span className="text-xs tabular-nums text-slate-400">{i + 1}</span>
              <div className="min-w-0">
                <p className="truncate text-sm text-slate-800" title={r.label}>
                  {r.label}
                </p>
                <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-slate-100">
                  <div
                    className="h-full rounded-full"
                    style={{ width: `${Math.max((value(r) / max) * 100, 2)}%`, background: r.key === "unassigned" ? CHROME.axis : ACCENT }}
                  />
                </div>
              </div>
              <span className="text-right text-sm font-semibold tabular-nums text-slate-900">{formatMoney(r.amount, currency)}</span>
              <span className="text-right text-xs tabular-nums text-slate-600">{fmtShare(share)}</span>
              <span className="hidden text-right text-xs tabular-nums text-slate-500 sm:block">{fmtCount(r.count)}</span>
            </li>
          );
        })}
      </ul>
      {rows.length > limit && (
        <button type="button" onClick={() => setExpanded((v) => !v)} className="mt-2 text-xs font-medium text-[#0A0082] hover:underline">
          {expanded ? `Show top ${limit}` : `Show all ${rows.length}`}
        </button>
      )}
    </div>
  );
}

/**
 * One card for several breakdowns of the same spend: a tab per dimension (with its row count)
 * and the ranked table for the active one. Replaces a grid of half-empty cards.
 */
export function BreakdownTabs({ title, subtitle, tabs, currency, total }) {
  const [active, setActive] = useState(tabs[0]?.key);
  const baseId = useId();
  const current = tabs.find((t) => t.key === active) || tabs[0];

  return (
    <section className="rounded-xl border border-slate-200 bg-white shadow-sm">
      <div className="flex flex-col gap-3 border-b border-slate-200 px-4 pt-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="min-w-0 pb-0 lg:pb-3">
          <h3 className="text-base font-semibold text-slate-900">{title}</h3>
          {subtitle && <p className="mt-0.5 text-xs text-slate-500">{subtitle}</p>}
        </div>
        <div role="tablist" aria-label={title} className="-mb-px flex gap-1 overflow-x-auto">
          {tabs.map((t) => {
            const selected = t.key === current.key;
            return (
              <button
                key={t.key}
                id={`${baseId}-tab-${t.key}`}
                type="button"
                role="tab"
                aria-selected={selected}
                aria-controls={`${baseId}-panel`}
                onClick={() => setActive(t.key)}
                className={`flex shrink-0 items-center gap-1.5 border-b-2 px-3 pb-2.5 pt-1 text-sm font-medium transition focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0A0082]/30 ${
                  selected ? "border-[#0A0082] text-[#0A0082]" : "border-transparent text-slate-500 hover:text-slate-800"
                }`}
              >
                {t.label}
                <span className={`rounded-full px-1.5 text-[11px] tabular-nums ${selected ? "bg-[#0A0082]/10" : "bg-slate-100 text-slate-500"}`}>{t.rows.length}</span>
              </button>
            );
          })}
        </div>
      </div>
      <div id={`${baseId}-panel`} role="tabpanel" aria-labelledby={`${baseId}-tab-${current.key}`} className="p-4">
        {current.note && <p className="mb-2 text-xs text-slate-500">{current.note}</p>}
        <RankedList key={current.key} rows={current.rows} currency={currency} total={total} countNoun={current.countNoun || "line items"} />
      </div>
    </section>
  );
}

// Status colours by meaning, always shown next to the status name (never colour alone).
const STATUS_TONES = [
  { test: /reject|cancel|fail|declin/i, color: "#dc2626" },
  { test: /pending|submitted|requested|review|await|settlement/i, color: "#d97706" },
  { test: /approved|disbursed|issued|process/i, color: "#2563eb" },
  { test: /paid|reimbursed|settled|complete/i, color: "#059669" },
  { test: /return|correction|query|draft/i, color: "#7c3aed" },
];
const statusColor = (label) => STATUS_TONES.find((t) => t.test.test(label || ""))?.color ?? "#94a3b8";

/**
 * Status mix: one split bar (each status's share of the count) and a row per status with its
 * dot, name, count, amount and share. Statuses have no rank, so they are not numbered.
 */
export function StatusBreakdown({ rows, currency, countNoun = "items", empty = "Nothing in this period." }) {
  if (!rows?.length) {
    return (
      <div className="flex min-h-[120px] flex-col items-center justify-center gap-1.5 text-center">
        <Inbox className="h-6 w-6 text-slate-300" />
        <p className="text-xs text-slate-500">{empty}</p>
      </div>
    );
  }
  const sorted = [...rows].sort((a, b) => (Number(b.count) || 0) - (Number(a.count) || 0));
  const totalCount = sorted.reduce((s, r) => s + (Number(r.count) || 0), 0);
  const totalAmount = sorted.reduce((s, r) => s + (Number(r.amount) || 0), 0);
  const share = (r) => (totalCount > 0 ? ((Number(r.count) || 0) / totalCount) * 100 : 0);

  return (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-sm text-slate-600">
          <span className="text-xl font-bold tabular-nums text-slate-900">{fmtCount(totalCount)}</span> {countNoun}
        </p>
        <p className="text-sm font-semibold tabular-nums text-slate-700">{formatMoney(totalAmount, currency)}</p>
      </div>

      <div className="mt-3 flex h-2.5 gap-0.5 overflow-hidden rounded-full bg-slate-100" role="img" aria-label={sorted.map((r) => `${r.label} ${fmtShare(share(r))}`).join(", ")}>
        {sorted.map((r) => (
          <span key={r.key} className="h-full first:rounded-l-full last:rounded-r-full" style={{ width: `${share(r)}%`, minWidth: share(r) > 0 ? 4 : 0, backgroundColor: statusColor(r.label) }} title={`${r.label}: ${fmtShare(share(r))}`} />
        ))}
      </div>

      <ul className="mt-3 divide-y divide-slate-100">
        {sorted.map((r) => (
          <li key={r.key} data-status-row={r.label} className="grid grid-cols-[minmax(0,1fr)_auto_auto_3rem] items-center gap-x-4 py-2.5 text-sm">
            <span className="flex min-w-0 items-center gap-2">
              <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: statusColor(r.label) }} aria-hidden="true" />
              <span className="truncate text-slate-800" title={r.label}>{r.label}</span>
            </span>
            <span className="text-right text-xs tabular-nums text-slate-500">
              {fmtCount(r.count)} {Number(r.count) === 1 ? countNoun.replace(/s$/, "") : countNoun}
            </span>
            <span className="text-right font-semibold tabular-nums text-slate-900">{formatMoney(r.amount, currency)}</span>
            <span className="text-right text-xs tabular-nums text-slate-600">{fmtShare(share(r))}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Bone({ className = "" }) {
  return <div className={`animate-pulse rounded-md bg-slate-200/70 ${className}`} />;
}

export function ReportSkeleton() {
  return (
    <div className="space-y-4" aria-busy="true" aria-label="Loading report">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 8 }).map((_, i) => (
          <div key={i} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <Bone className="h-3 w-24" />
            <Bone className="mt-3 h-7 w-32" />
            <Bone className="mt-2 h-3 w-20" />
          </div>
        ))}
      </div>
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <Bone className="h-4 w-40" />
        <Bone className="mt-4 h-[240px] w-full" />
      </div>
      <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <Bone className="h-4 w-48" />
        {Array.from({ length: 5 }).map((_, j) => (
          <Bone key={j} className="h-8 w-full" />
        ))}
      </div>
    </div>
  );
}

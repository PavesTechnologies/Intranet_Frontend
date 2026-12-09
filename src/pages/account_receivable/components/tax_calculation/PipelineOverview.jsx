import { useMemo } from "react";
import { AlertTriangle, ArrowRight, CalendarClock, Calculator, CheckCircle2, FileText, Layers } from "lucide-react";

import { formatCurrency } from "../../utils/format";
import { PIPELINE_STAGES, PIPELINE_STAGE_ORDER } from "../../utils/taxPipeline";

const ALL = "ALL";

const STAGE_META = {
  [PIPELINE_STAGES.UPCOMING]: {
    label: "Upcoming",
    hint: "Scheduled, not yet billable",
    icon: CalendarClock,
    iconClass: "bg-slate-100 text-slate-600",
    bar: "bg-slate-400",
    ring: "ring-slate-400",
  },
  [PIPELINE_STAGES.TAXABLE]: {
    label: "Taxable",
    hint: "Ready for tax calculation",
    icon: Calculator,
    iconClass: "bg-amber-100 text-amber-700",
    bar: "bg-amber-400",
    ring: "ring-amber-400",
  },
  [PIPELINE_STAGES.TAX_CALCULATED]: {
    label: "Tax Calculated",
    hint: "Awaiting invoice generation",
    icon: CheckCircle2,
    iconClass: "bg-indigo-100 text-indigo-700",
    bar: "bg-indigo-500",
    ring: "ring-indigo-500",
  },
  [PIPELINE_STAGES.INVOICED]: {
    label: "Invoiced",
    hint: "Invoice generated",
    icon: FileText,
    iconClass: "bg-emerald-100 text-emerald-700",
    bar: "bg-emerald-500",
    ring: "ring-emerald-500",
  },
};

// Sum a numeric field per currency, largest total first.
function sumByCurrency(records, field) {
  const totals = new Map();
  records.forEach((r) => {
    const v = r[field];
    if (v === null || v === undefined || Number.isNaN(Number(v))) return;
    const cur = r.currency || "USD";
    totals.set(cur, (totals.get(cur) || 0) + Number(v));
  });
  return Array.from(totals, ([currency, total]) => ({ currency, total })).sort((a, b) => b.total - a.total);
}

// Primary currency amount, plus a "+N" hint when records span currencies.
function MultiCurrency({ totals, className = "", moreClass = "text-slate-400" }) {
  if (!totals.length) return <span className={className}>—</span>;
  const [first, ...rest] = totals;
  return (
    <span
      className={className}
      title={totals.map((t) => formatCurrency(t.total, t.currency)).join("\n")}
    >
      {formatCurrency(first.total, first.currency)}
      {rest.length > 0 && <span className={`ml-1 text-[11px] font-medium ${moreClass}`}>+{rest.length} more</span>}
    </span>
  );
}

const Skeleton = ({ className }) => <span className={`inline-block animate-pulse rounded align-middle opacity-20 ${className}`} />;

/**
 * Pipeline overview for the Tax Calculation console: a summary panel and one
 * card per stage (count + value), each doubling as the stage filter.
 */
export default function PipelineOverview({ records = [], counts = {}, loading = false, stage = ALL, onStageChange }) {
  const byStage = useMemo(() => {
    const map = {};
    PIPELINE_STAGE_ORDER.forEach((s) => {
      map[s] = records.filter((r) => r.stage === s);
    });
    return map;
  }, [records]);

  const totalValue = useMemo(() => sumByCurrency(records, "amount"), [records]);
  const totalTax = useMemo(() => sumByCurrency(records, "taxAmount"), [records]);
  const total = counts[ALL] || 0;
  const taxableCount = counts[PIPELINE_STAGES.TAXABLE] || 0;
  const invoicedPct = total ? Math.round(((counts[PIPELINE_STAGES.INVOICED] || 0) / total) * 100) : 0;

  const select = (key) => onStageChange?.(stage === key ? ALL : key);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        {/* Summary panel */}
        <button
          type="button"
          onClick={() => onStageChange?.(ALL)}
          className={`relative overflow-hidden rounded-xl bg-gradient-to-br from-[#0A0082] via-[#14109a] to-[#2a1fb8] p-5 text-left text-white shadow-md transition focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0A0082] focus-visible:ring-offset-2 xl:col-span-4 ${
            stage === ALL ? "ring-2 ring-[#0A0082]/30 ring-offset-2" : ""
          }`}
        >
          <span className="pointer-events-none absolute -right-10 -top-10 h-36 w-36 rounded-full bg-white/5" />
          <span className="pointer-events-none absolute -bottom-12 right-10 h-28 w-28 rounded-full bg-[#E5195E]/20" />

          <div className="relative flex items-start justify-between gap-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-white/70">Billing in pipeline</p>
              <p className="mt-1 text-3xl font-bold tabular-nums">{loading ? <Skeleton className="h-8 w-14 bg-white" /> : total}</p>
              <p className="text-xs text-white/70">records across all billing types</p>
            </div>
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-white/15">
              <Layers className="h-5 w-5" />
            </span>
          </div>

          <div className="relative mt-4 grid grid-cols-2 gap-3 border-t border-white/15 pt-4">
            <div className="min-w-0">
              <p className="text-[11px] font-medium text-white/60">Taxable value</p>
              <p className="truncate text-sm font-semibold tabular-nums">
                {loading ? <Skeleton className="h-4 w-20 bg-white" /> : <MultiCurrency totals={totalValue} moreClass="text-white/60" />}
              </p>
            </div>
            <div className="min-w-0">
              <p className="text-[11px] font-medium text-white/60">Tax calculated</p>
              <p className="truncate text-sm font-semibold tabular-nums">
                {loading ? <Skeleton className="h-4 w-20 bg-white" /> : <MultiCurrency totals={totalTax} moreClass="text-white/60" />}
              </p>
            </div>
          </div>

          {/* Stage distribution */}
          <div className="relative mt-4">
            <div className="flex items-center justify-between text-[11px] text-white/70">
              <span>Stage distribution</span>
              <span>{invoicedPct}% invoiced</span>
            </div>
            <div className="mt-1.5 flex h-2 w-full overflow-hidden rounded-full bg-white/15">
              {!loading &&
                total > 0 &&
                PIPELINE_STAGE_ORDER.map((s) =>
                  counts[s] ? (
                    <span
                      key={s}
                      className={`${STAGE_META[s].bar} h-full`}
                      style={{ width: `${(counts[s] / total) * 100}%` }}
                      title={`${STAGE_META[s].label}: ${counts[s]}`}
                    />
                  ) : null
                )}
            </div>
            <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1">
              {PIPELINE_STAGE_ORDER.map((s) => (
                <span key={s} className="flex items-center gap-1 text-[11px] text-white/80">
                  <span className={`h-2 w-2 rounded-full ${STAGE_META[s].bar}`} />
                  {STAGE_META[s].label}
                </span>
              ))}
            </div>
          </div>
        </button>

        {/* Stage cards */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:col-span-8">
          {PIPELINE_STAGE_ORDER.map((s, idx) => {
            const meta = STAGE_META[s];
            const Icon = meta.icon;
            const active = stage === s;
            const value = sumByCurrency(byStage[s] || [], "amount");
            return (
              <button
                key={s}
                type="button"
                onClick={() => select(s)}
                aria-pressed={active}
                className={`group relative flex flex-col justify-between rounded-xl border bg-white p-4 text-left shadow-sm transition-all hover:-translate-y-0.5 hover:shadow-md focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0A0082]/40 ${
                  active ? `border-transparent ring-2 ${meta.ring}` : "border-slate-200"
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${meta.iconClass}`}>
                      <Icon className="h-5 w-5" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Stage {idx + 1}</p>
                      <p className="truncate text-sm font-semibold text-slate-800">{meta.label}</p>
                    </div>
                  </div>
                  <p className="text-2xl font-bold tabular-nums text-slate-900">
                    {loading ? <Skeleton className="h-7 w-8 bg-slate-900" /> : counts[s] || 0}
                  </p>
                </div>
                <div className="mt-3 flex items-end justify-between gap-2 border-t border-slate-100 pt-3">
                  <div className="min-w-0">
                    <p className="text-[11px] text-slate-500">{meta.hint}</p>
                    <p className="truncate text-sm font-semibold tabular-nums text-slate-700">
                      {loading ? <Skeleton className="h-4 w-20 bg-slate-900" /> : <MultiCurrency totals={value} />}
                    </p>
                  </div>
                  <span
                    className={`flex shrink-0 items-center gap-1 text-[11px] font-semibold transition-colors ${
                      active ? "text-[#0A0082]" : "text-slate-400 group-hover:text-[#0A0082]"
                    }`}
                  >
                    {active ? "Showing" : "View"} <ArrowRight className="h-3 w-3" />
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Attention banner */}
      {!loading && taxableCount > 0 && stage !== PIPELINE_STAGES.TAXABLE && (
        <div className="flex flex-col gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-amber-100">
              <AlertTriangle className="h-4 w-4 text-amber-600" />
            </span>
            <div>
              <p className="text-sm font-semibold text-amber-900">
                {taxableCount} billing record{taxableCount === 1 ? " is" : "s are"} ready for tax calculation
              </p>
              <p className="text-xs text-amber-800/80">
                Calculate tax to move {taxableCount === 1 ? "it" : "them"} forward to invoicing.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onStageChange?.(PIPELINE_STAGES.TAXABLE)}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-amber-500 px-3 py-2 text-xs font-semibold text-white shadow-sm hover:bg-amber-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
          >
            <Calculator className="h-3.5 w-3.5" /> Review taxable records
          </button>
        </div>
      )}
    </div>
  );
}

import { useMemo } from "react";
import { ArrowRight, CalendarClock, Calculator, CheckCircle2, FileText, Layers } from "lucide-react";

import { formatCurrency } from "../../utils/format";
import { PIPELINE_STAGES, PIPELINE_STAGE_ORDER } from "../../utils/taxPipeline";

const ALL = "ALL";

const STAGE_META = {
  [PIPELINE_STAGES.UPCOMING]: {
    label: "Upcoming",
    hint: "Scheduled, not yet billable",
    icon: CalendarClock,
    iconClass: "bg-slate-100 text-slate-600",
    bar: "bg-slate-300",
    ring: "ring-[#0A0082]/40",
  },
  [PIPELINE_STAGES.TAXABLE]: {
    label: "Taxable",
    hint: "Ready for tax calculation",
    icon: Calculator,
    iconClass: "bg-slate-100 text-slate-600",
    bar: "bg-[#0A0082]/35",
    ring: "ring-[#0A0082]/40",
  },
  [PIPELINE_STAGES.TAX_CALCULATED]: {
    label: "Tax Calculated",
    hint: "Awaiting invoice generation",
    icon: CheckCircle2,
    iconClass: "bg-slate-100 text-slate-600",
    bar: "bg-[#0A0082]/65",
    ring: "ring-[#0A0082]/40",
  },
  [PIPELINE_STAGES.INVOICED]: {
    label: "Invoiced",
    hint: "Invoice generated",
    icon: FileText,
    iconClass: "bg-slate-100 text-slate-600",
    bar: "bg-[#0A0082]",
    ring: "ring-[#0A0082]/40",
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
          className={`relative overflow-hidden rounded-xl border border-slate-200 bg-white p-5 text-left text-slate-900 shadow-sm transition focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0A0082] focus-visible:ring-offset-2 xl:col-span-4 ${
            stage === ALL ? "border-transparent ring-2 ring-[#0A0082]/40" : "hover:shadow-md"
          }`}
        >
          <div className="relative flex items-start justify-between gap-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Billing in pipeline</p>
              <p className="mt-1 text-3xl font-bold tabular-nums">{loading ? <Skeleton className="h-8 w-14 bg-slate-900" /> : total}</p>
              <p className="text-xs text-slate-500">records across all billing types</p>
            </div>
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-[#0A0082]/10 text-[#0A0082]">
              <Layers className="h-5 w-5" />
            </span>
          </div>

          <div className="relative mt-4 grid grid-cols-2 gap-3 border-t border-slate-100 pt-4">
            <div className="min-w-0">
              <p className="text-[11px] font-medium text-slate-500">Taxable value</p>
              <p className="truncate text-sm font-semibold tabular-nums">
                {loading ? <Skeleton className="h-4 w-20 bg-slate-900" /> : <MultiCurrency totals={totalValue} moreClass="text-slate-400" />}
              </p>
            </div>
            <div className="min-w-0">
              <p className="text-[11px] font-medium text-slate-500">Tax calculated</p>
              <p className="truncate text-sm font-semibold tabular-nums">
                {loading ? <Skeleton className="h-4 w-20 bg-slate-900" /> : <MultiCurrency totals={totalTax} moreClass="text-slate-400" />}
              </p>
            </div>
          </div>

          {/* Stage distribution */}
          <div className="relative mt-4">
            <div className="flex items-center justify-between text-[11px] text-slate-500">
              <span>Stage distribution</span>
              <span>{invoicedPct}% invoiced</span>
            </div>
            <div className="mt-1.5 flex h-2 w-full overflow-hidden rounded-full bg-slate-100">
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
                <span key={s} className="flex items-center gap-1 text-[11px] text-slate-600">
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
        <div className="flex flex-col gap-3 rounded-xl border border-slate-200 border-l-4 border-l-[#0A0082] bg-white px-4 py-3 shadow-sm sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#0A0082]/10">
              <Calculator className="h-4 w-4 text-[#0A0082]" />
            </span>
            <div>
              <p className="text-sm font-semibold text-slate-900">
                {taxableCount} billing record{taxableCount === 1 ? " is" : "s are"} ready for tax calculation
              </p>
              <p className="text-xs text-slate-500">
                Calculate tax to move {taxableCount === 1 ? "it" : "them"} forward to invoicing.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onStageChange?.(PIPELINE_STAGES.TAXABLE)}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#0A0082] px-3 py-2 text-xs font-semibold text-white shadow-sm hover:bg-[#0A0082]/90 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0A0082]/40"
          >
            <Calculator className="h-3.5 w-3.5" /> Review taxable records
          </button>
        </div>
      )}
    </div>
  );
}

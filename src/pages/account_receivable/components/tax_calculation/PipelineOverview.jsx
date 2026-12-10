import { useMemo } from "react";
import {
  ArrowRight,
  CalendarClock,
  Calculator,
  CheckCircle2,
  FileText,
  Layers,
} from "lucide-react";

import { formatCurrency } from "../../utils/format";
import { PIPELINE_STAGES, PIPELINE_STAGE_ORDER } from "../../utils/taxPipeline";

const ALL = "ALL";

// Slate for not-yet-billable, then a deepening indigo ramp towards invoicing.
const STAGE_META = {
  [PIPELINE_STAGES.UPCOMING]: { label: "Upcoming", hint: "Scheduled, not yet billable", icon: CalendarClock, color: "#cbd5e1" },
  [PIPELINE_STAGES.TAXABLE]: { label: "Taxable", hint: "Ready for tax calculation", icon: Calculator, color: "#a5b4fc" },
  [PIPELINE_STAGES.TAX_CALCULATED]: { label: "Tax Calculated", hint: "Awaiting invoice generation", icon: CheckCircle2, color: "#6366f1" },
  [PIPELINE_STAGES.INVOICED]: { label: "Invoiced", hint: "Invoice generated", icon: FileText, color: "#3730a3" },
};

const hasNumber = (v) => v !== null && v !== undefined && !Number.isNaN(Number(v));
const pct = (n) => `${Math.round(n)}%`;

// Sum a numeric field per currency, largest total first.
function sumByCurrency(records, field) {
  const totals = new Map();
  records.forEach((r) => {
    if (!hasNumber(r[field])) return;
    const cur = r.currency || "USD";
    totals.set(cur, (totals.get(cur) || 0) + Number(r[field]));
  });
  return Array.from(totals, ([currency, total]) => ({ currency, total })).sort((a, b) => b.total - a.total);
}

// Primary currency amount, plus a "+N" hint when records span currencies.
function MultiCurrency({ totals }) {
  if (!totals.length) return <span className="text-slate-300">—</span>;
  const [first, ...rest] = totals;
  return (
    <span title={totals.map((t) => formatCurrency(t.total, t.currency)).join("\n")}>
      {formatCurrency(first.total, first.currency)}
      {rest.length > 0 && <span className="ml-1 text-[11px] font-medium text-slate-400">+{rest.length}</span>}
    </span>
  );
}

// The currency most records are billed in; breakdowns sum only that currency.
function primaryCurrency(records) {
  const counts = {};
  records.forEach((r) => {
    const c = r.currency || "USD";
    counts[c] = (counts[c] || 0) + 1;
  });
  return Object.keys(counts).sort((a, b) => counts[b] - counts[a])[0] || "USD";
}

/**
 * Tax Calculation overview. Each fact appears once:
 * totals on the left, the four stages (count, value, share) on the right —
 * the stages also filter the table below.
 */
export default function PipelineOverview({
  records = [],
  counts = {},
  loading = false,
  stage = ALL,
  onStageChange,
}) {
  const currency = useMemo(() => primaryCurrency(records), [records]);

  const summary = useMemo(() => {
    const byStage = {};
    PIPELINE_STAGE_ORDER.forEach((s) => {
      byStage[s] = sumByCurrency(
        records.filter((r) => r.stage === s),
        "amount"
      );
    });
    let base = 0;
    let tax = 0;
    records.forEach((r) => {
      if (!hasNumber(r.taxAmount) || !r.amount || (r.currency || "USD") !== currency) return;
      base += Number(r.amount);
      tax += Number(r.taxAmount);
    });
    return {
      byStage,
      totalValue: sumByCurrency(records, "amount"),
      totalTax: sumByCurrency(records, "taxAmount"),
      grandTotal: sumByCurrency(records, "grandTotal"),
      effectiveRate: base > 0 ? (tax / base) * 100 : null,
    };
  }, [records, currency]);

  const breakdown = useMemo(
    () => ({
      types: new Set(records.map((r) => r.billingType || "Other")).size,
      regions: new Set(records.map((r) => r.taxRegion).filter(Boolean)).size,
    }),
    [records]
  );

  const total = counts[ALL] || 0;
  const show = (v) => (loading ? "…" : v);
  const select = (key) => onStageChange?.(stage === key ? ALL : key);

  return (
    <div>
      {/* Pipeline card: totals + stages */}
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="grid grid-cols-1 lg:grid-cols-12">
          {/* Totals */}
          <button
            type="button"
            onClick={() => onStageChange?.(ALL)}
            aria-pressed={stage === ALL}
            className={`flex flex-col justify-between gap-5 border-b border-slate-200 p-5 text-left transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-indigo-500 lg:col-span-4 lg:border-b-0 lg:border-r ${
              stage === ALL ? "bg-indigo-50/40" : "hover:bg-slate-50/60"
            }`}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-medium text-slate-600">Billing in pipeline</p>
                <p className="mt-1 text-3xl font-bold leading-none tabular-nums text-slate-900">{show(total)}</p>
                <p className="mt-1.5 text-xs text-slate-500">
                  {loading
                    ? "…"
                    : `${breakdown.types} billing type${breakdown.types === 1 ? "" : "s"} · ${breakdown.regions} tax region${breakdown.regions === 1 ? "" : "s"}`}
                </p>
              </div>
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-indigo-50 text-indigo-700" aria-hidden="true">
                <Layers className="h-4 w-4" />
              </span>
            </div>

            <dl className="grid grid-cols-3 divide-x divide-slate-200 rounded-lg border border-slate-200 bg-slate-50/60 py-2.5">
              {[
                { label: "Taxable value", value: <MultiCurrency totals={summary.totalValue} /> },
                { label: "Tax calculated", value: <MultiCurrency totals={summary.totalTax} /> },
                {
                  label: "Effective rate",
                  value: summary.effectiveRate === null ? <span className="text-slate-300">—</span> : `${summary.effectiveRate.toFixed(2)}%`,
                },
              ].map((m) => (
                <div key={m.label} className="min-w-0 px-3">
                  <dt className="truncate text-[10px] font-semibold uppercase tracking-wide text-slate-500">{m.label}</dt>
                  <dd className="mt-1 truncate text-sm font-bold tabular-nums text-slate-900">{show(m.value)}</dd>
                </div>
              ))}
            </dl>
            <p className="-mt-2 flex items-center justify-between text-[11px] text-slate-500">
              <span>Grand total incl. tax</span>
              <span className="font-semibold tabular-nums text-slate-800">{show(<MultiCurrency totals={summary.grandTotal} />)}</span>
            </p>
          </button>

          {/* Stages — the table's stage filter */}
          <ol className="grid grid-cols-1 divide-y divide-slate-200 sm:grid-cols-2 sm:divide-y-0 lg:col-span-8 xl:grid-cols-4 xl:divide-x">
            {PIPELINE_STAGE_ORDER.map((s, index) => {
              const meta = STAGE_META[s];
              const Icon = meta.icon;
              const active = stage === s;
              const count = counts[s] || 0;
              const share = total ? (count / total) * 100 : 0;
              const needsAction = s === PIPELINE_STAGES.TAXABLE && count > 0 && !loading;
              return (
                <li key={s} className="min-w-0 sm:border-slate-200 sm:[&:nth-child(-n+2)]:border-b sm:[&:nth-child(odd)]:border-r xl:[&:nth-child(-n+2)]:border-b-0 xl:[&:nth-child(odd)]:border-r-0">
                  <button
                    type="button"
                    onClick={() => select(s)}
                    aria-pressed={active}
                    className={`group relative flex h-full w-full flex-col px-4 py-3.5 text-left transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-indigo-500 ${
                      active ? "bg-indigo-50/40" : "hover:bg-slate-50/60"
                    }`}
                  >
                    <span
                      className={`absolute inset-x-0 bottom-0 h-0.5 transition-colors ${active ? "bg-indigo-600" : "bg-transparent"}`}
                      aria-hidden="true"
                    />
                    <div className="flex items-center gap-2">
                      <span
                        className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-bold tabular-nums ring-1 ${
                          active
                            ? "bg-indigo-600 text-white ring-indigo-600"
                            : "bg-white text-slate-600 ring-slate-200 group-hover:text-indigo-700 group-hover:ring-indigo-300"
                        }`}
                        aria-hidden="true"
                      >
                        {index + 1}
                      </span>
                      <span className={`min-w-0 flex-1 truncate text-xs font-semibold ${active ? "text-indigo-700" : "text-slate-800 group-hover:text-indigo-700"}`}>
                        <span className="sr-only">Stage {index + 1}: </span>
                        {meta.label}
                      </span>
                      <Icon className={`h-4 w-4 shrink-0 ${active ? "text-indigo-600" : "text-slate-400 group-hover:text-indigo-600"}`} aria-hidden="true" />
                    </div>
                    <p className="mt-0.5 truncate text-[11px] text-slate-500">{meta.hint}</p>

                    <div className="mt-3 flex items-baseline justify-between gap-2">
                      <span className="text-2xl font-bold leading-none tabular-nums text-slate-900">{show(count)}</span>
                      <span className="text-[11px] tabular-nums text-slate-500">{loading ? "" : `${pct(share)} of records`}</span>
                    </div>
                    <span className="mt-2 block h-1.5 w-full overflow-hidden rounded-full bg-slate-100" aria-hidden="true">
                      <span className="block h-full rounded-full" style={{ width: `${loading ? 0 : share}%`, backgroundColor: meta.color }} />
                    </span>

                    <div className="mt-3 flex items-center justify-between gap-2">
                      <span className="min-w-0 truncate text-sm font-semibold tabular-nums text-slate-700">
                        {show(<MultiCurrency totals={summary.byStage[s]} />)}
                      </span>
                      {needsAction ? (
                        <span className="inline-flex shrink-0 items-center gap-1 rounded-md bg-[#0A0082] px-2 py-1 text-[10px] font-semibold text-white">
                          {active ? "Showing" : "Calculate"} <ArrowRight className="h-3 w-3" aria-hidden="true" />
                        </span>
                      ) : (
                        <span
                          className={`inline-flex shrink-0 items-center gap-0.5 text-[11px] font-semibold ${
                            active ? "text-indigo-700" : "text-slate-400 group-hover:text-indigo-600"
                          }`}
                        >
                          {active ? "Showing" : "View"} <ArrowRight className="h-3 w-3" aria-hidden="true" />
                        </span>
                      )}
                    </div>
                  </button>
                </li>
              );
            })}
          </ol>
        </div>
      </section>

    </div>
  );
}

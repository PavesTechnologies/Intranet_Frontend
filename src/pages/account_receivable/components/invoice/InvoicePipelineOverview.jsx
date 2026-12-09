import React from "react";
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  FilePlus2,
  FileText,
  Send,
  Wallet,
  XCircle,
  Layers,
  Hourglass,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { formatCurrency } from "../../utils/format";

/**
 * Visual meta for every workspace stage. The main flow is the happy path;
 * Rejected is a side branch shown separately.
 */
export const STAGE_META = {
  READY_FOR_INVOICE: {
    label: "Ready for Invoice",
    hint: "Billing approved, invoice not created",
    icon: FilePlus2,
    dot: "bg-[#0A0082]/25",
    iconBox: "bg-slate-100 text-slate-600",
    ring: "ring-[#0A0082]",
  },
  GENERATED: {
    label: "Generated",
    hint: "Draft created, not yet submitted",
    icon: FileText,
    dot: "bg-[#0A0082]/40",
    iconBox: "bg-slate-100 text-slate-600",
    ring: "ring-[#0A0082]",
  },
  PENDING_APPROVAL: {
    label: "Pending Approval",
    hint: "Waiting on approver decision",
    icon: Clock,
    dot: "bg-[#0A0082]/55",
    iconBox: "bg-slate-100 text-slate-600",
    ring: "ring-[#0A0082]",
  },
  APPROVED: {
    label: "Approved",
    hint: "Ready to send to client",
    icon: CheckCircle2,
    dot: "bg-[#0A0082]/75",
    iconBox: "bg-slate-100 text-slate-600",
    ring: "ring-[#0A0082]",
  },
  INVOICED: {
    label: "Invoiced",
    hint: "Delivered to the client",
    icon: Send,
    dot: "bg-[#0A0082]",
    iconBox: "bg-slate-100 text-slate-600",
    ring: "ring-[#0A0082]",
  },
  REJECTED: {
    label: "Rejected",
    hint: "Needs correction and resubmission",
    icon: XCircle,
    dot: "bg-rose-400",
    iconBox: "bg-slate-100 text-slate-600",
    ring: "ring-[#0A0082]",
  },
};

export const FLOW_STAGES = ["READY_FOR_INVOICE", "GENERATED", "PENDING_APPROVAL", "APPROVED", "INVOICED"];

const money = (amount, currency) => formatCurrency(amount || 0, currency);

function SummaryTile({ icon: Icon, label, value, caption, accent }) {
  return (
    <div className="flex min-w-0 items-start gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <span className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-lg", accent)}>
        <Icon className="h-5 w-5" aria-hidden="true" />
      </span>
      <div className="min-w-0">
        <p className="text-xs font-medium text-slate-500">{label}</p>
        <p className="truncate text-xl font-bold tabular-nums tracking-tight text-slate-900" title={String(value)}>
          {value}
        </p>
        {caption && <p className="mt-0.5 truncate text-[11px] text-slate-400">{caption}</p>}
      </div>
    </div>
  );
}

/**
 * Overview above the invoice table: value summary, the stage-by-stage flow
 * (count + value per stage, clickable to filter) and the actions waiting on finance.
 *
 * stats: { [stageKey]: { count, amount } }, plus total / currency / mixedCurrency.
 */
export default function InvoicePipelineOverview({ stats, activeFilter, onSelectStage, loading }) {
  const { currency, total, mixedCurrency } = stats;
  const s = (key) => stats[key] || { count: 0, amount: 0 };
  const show = (v) => (loading ? "…" : v);

  const inProgressValue =
    s("GENERATED").amount + s("PENDING_APPROVAL").amount + s("APPROVED").amount + s("REJECTED").amount;
  const completion = total > 0 ? Math.round((s("INVOICED").count / total) * 100) : 0;

  const actions = [
    { key: "READY_FOR_INVOICE", verb: "to generate", tone: "text-[#0A0082]" },
    { key: "GENERATED", verb: "to submit for approval", tone: "text-[#0A0082]" },
    { key: "PENDING_APPROVAL", verb: "awaiting approval", tone: "text-[#0A0082]" },
    { key: "APPROVED", verb: "to send to client", tone: "text-[#0A0082]" },
    { key: "REJECTED", verb: "to correct & resubmit", tone: "text-[#0A0082]" },
  ].filter((a) => s(a.key).count > 0);

  return (
    <div className="space-y-4">
      {/* Value summary */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <div className="relative overflow-hidden rounded-xl border border-slate-200 border-l-4 border-l-[#0A0082] bg-white p-4 shadow-sm sm:col-span-2 xl:col-span-1">
          <div className="relative flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs font-medium text-slate-500">Total Invoiced Value</p>
              <p className="truncate text-2xl font-bold tabular-nums tracking-tight text-[#0A0082]">
                {show(money(stats.invoicedValue, currency))}
              </p>
              <p className="mt-0.5 text-[11px] text-slate-400">
                {show(s("INVOICED").count)} of {show(total)} records delivered
              </p>
            </div>
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#0A0082]/10 text-[#0A0082]">
              <Wallet className="h-5 w-5" aria-hidden="true" />
            </span>
          </div>
          <div className="relative mt-3">
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
              <div className="h-full rounded-full bg-[#0A0082] transition-all" style={{ width: `${completion}%` }} />
            </div>
            <p className="mt-1 text-[11px] text-slate-500">{completion}% of the workspace invoiced</p>
          </div>
        </div>

        <SummaryTile
          icon={FilePlus2}
          label="Ready to Invoice"
          value={show(money(s("READY_FOR_INVOICE").amount, currency))}
          caption={`${show(s("READY_FOR_INVOICE").count)} billing candidate(s) not yet invoiced`}
          accent="bg-slate-100 text-slate-600"
        />
        <SummaryTile
          icon={Hourglass}
          label="In Progress"
          value={show(money(inProgressValue, currency))}
          caption="Generated, in approval, approved or rejected"
          accent="bg-slate-100 text-slate-600"
        />
        <SummaryTile
          icon={Layers}
          label="Total Records"
          value={show(total)}
          caption={mixedCurrency ? `Values shown in ${currency} only (mixed currencies)` : `All values in ${currency}`}
          accent="bg-slate-100 text-slate-600"
        />
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        {/* Stage flow — connected stepper */}
        <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5 xl:col-span-2">
          <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Invoice Lifecycle</h2>
              <p className="text-xs text-slate-500">Select a stage to filter the invoice list below.</p>
            </div>
            <button
              type="button"
              onClick={() => onSelectStage(activeFilter === "REJECTED" ? "ALL" : "REJECTED")}
              aria-pressed={activeFilter === "REJECTED"}
              className={cn(
                "inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors",
                "focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0A0082]",
                activeFilter === "REJECTED"
                  ? "border-rose-300 bg-rose-50 text-rose-700"
                  : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
              )}
            >
              <XCircle className={cn("h-3.5 w-3.5", s("REJECTED").count > 0 ? "text-rose-500" : "text-slate-400")} aria-hidden="true" />
              Rejected
              <span
                className={cn(
                  "rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums",
                  s("REJECTED").count > 0 ? "bg-rose-100 text-rose-700" : "bg-slate-100 text-slate-500"
                )}
              >
                {show(s("REJECTED").count)}
              </span>
            </button>
          </div>

          <ol className="grid grid-cols-2 gap-x-3 gap-y-5 sm:grid-cols-3 lg:grid-cols-5 lg:gap-x-0">
            {FLOW_STAGES.map((key, idx) => {
              const meta = STAGE_META[key];
              const Icon = meta.icon;
              const active = activeFilter === key;
              const count = s(key).count;
              const share = total > 0 ? Math.round((count / total) * 100) : 0;
              return (
                <li key={key} className="relative min-w-0">
                  {/* connector to the next step (desktop only) */}
                  {idx < FLOW_STAGES.length - 1 && (
                    <span
                      className="absolute left-[calc(50%+22px)] right-[calc(-50%+22px)] top-5 hidden h-px bg-slate-200 lg:block"
                      aria-hidden="true"
                    />
                  )}
                  <button
                    type="button"
                    onClick={() => onSelectStage(active ? "ALL" : key)}
                    aria-pressed={active}
                    title={meta.hint}
                    className={cn(
                      "group flex w-full flex-col items-center rounded-lg px-2 pb-2 text-center transition-colors",
                      "focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0A0082]",
                      active ? "bg-[#0A0082]/[0.04]" : "hover:bg-slate-50"
                    )}
                  >
                    <span
                      className={cn(
                        "relative z-10 flex h-10 w-10 items-center justify-center rounded-full border-2 transition-colors",
                        active
                          ? "border-[#0A0082] bg-[#0A0082] text-white"
                          : count > 0
                          ? "border-[#0A0082]/40 bg-white text-[#0A0082]"
                          : "border-slate-200 bg-white text-slate-400 group-hover:border-slate-300"
                      )}
                    >
                      <Icon className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <span className="mt-2 text-[10px] font-semibold uppercase tracking-wider text-slate-400">Step {idx + 1}</span>
                    <span className={cn("truncate text-xs font-semibold", active ? "text-[#0A0082]" : "text-slate-700")}>
                      {meta.label}
                    </span>
                    <span className="mt-1 text-2xl font-bold tabular-nums leading-none text-slate-900">{show(count)}</span>
                    <span className="mt-1 truncate text-[11px] tabular-nums text-slate-500">
                      {show(money(s(key).amount, currency))}
                    </span>
                    <span className="mt-0.5 text-[10px] tabular-nums text-slate-400">{loading ? "" : `${share}% of records`}</span>
                  </button>
                </li>
              );
            })}
          </ol>
        </section>

        {/* Action items */}
        <section className="flex flex-col rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
          <h2 className="text-sm font-semibold text-slate-900">Needs Your Attention</h2>
          <p className="mb-3 text-xs text-slate-500">Open items waiting on a finance action.</p>

          {loading ? (
            <p className="text-xs text-slate-400">Loading…</p>
          ) : actions.length === 0 ? (
            <div className="flex flex-1 flex-col items-center justify-center gap-2 rounded-lg bg-slate-50 p-6 text-center">
              <CheckCircle2 className="h-8 w-8 text-emerald-500" aria-hidden="true" />
              <p className="text-sm font-semibold text-slate-700">All caught up</p>
              <p className="text-xs text-slate-500">Nothing is waiting on you right now.</p>
            </div>
          ) : (
            <ul className="space-y-2">
              {actions.map((a) => {
                const meta = STAGE_META[a.key];
                const Icon = meta.icon;
                return (
                  <li key={a.key}>
                    <button
                      type="button"
                      onClick={() => onSelectStage(a.key)}
                      className="group flex w-full items-center gap-3 rounded-lg border border-slate-100 p-2.5 text-left transition-colors hover:border-slate-200 hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0A0082]"
                    >
                      <span className={cn("flex h-8 w-8 shrink-0 items-center justify-center rounded-md", meta.iconBox)}>
                        <Icon className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-xs font-semibold text-slate-800">
                          <span className={cn("tabular-nums", a.tone)}>{s(a.key).count}</span> {a.verb}
                        </span>
                        <span className="block truncate text-[11px] tabular-nums text-slate-500">
                          {money(s(a.key).amount, currency)}
                        </span>
                      </span>
                      <ArrowRight
                        className="h-4 w-4 shrink-0 text-slate-300 transition-transform group-hover:translate-x-0.5 group-hover:text-[#0A0082]"
                        aria-hidden="true"
                      />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}

import React from "react";
import {
  ArrowRight,
  CheckCircle2,
  ChevronRight,
  Clock,
  FilePlus2,
  FileText,
  Send,
  Wallet,
  XCircle,
  Layers,
  TrendingUp,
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
    dot: "bg-[#B83280]",
    iconBox: "bg-[#B83280]/10 text-[#B83280]",
    ring: "ring-[#B83280]",
  },
  GENERATED: {
    label: "Generated",
    hint: "Draft created, not yet submitted",
    icon: FileText,
    dot: "bg-indigo-500",
    iconBox: "bg-indigo-50 text-indigo-600",
    ring: "ring-indigo-500",
  },
  PENDING_APPROVAL: {
    label: "Pending Approval",
    hint: "Waiting on approver decision",
    icon: Clock,
    dot: "bg-amber-500",
    iconBox: "bg-amber-50 text-amber-600",
    ring: "ring-amber-500",
  },
  APPROVED: {
    label: "Approved",
    hint: "Ready to send to client",
    icon: CheckCircle2,
    dot: "bg-emerald-500",
    iconBox: "bg-emerald-50 text-emerald-600",
    ring: "ring-emerald-500",
  },
  INVOICED: {
    label: "Invoiced",
    hint: "Delivered to the client",
    icon: Send,
    dot: "bg-[#0A0082]",
    iconBox: "bg-[#0A0082]/10 text-[#0A0082]",
    ring: "ring-[#0A0082]",
  },
  REJECTED: {
    label: "Rejected",
    hint: "Needs correction and resubmission",
    icon: XCircle,
    dot: "bg-rose-500",
    iconBox: "bg-rose-50 text-rose-600",
    ring: "ring-rose-500",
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

  const flowCount = FLOW_STAGES.reduce((sum, k) => sum + s(k).count, 0) + s("REJECTED").count;
  const inProgressValue =
    s("GENERATED").amount + s("PENDING_APPROVAL").amount + s("APPROVED").amount + s("REJECTED").amount;
  const completion = total > 0 ? Math.round((s("INVOICED").count / total) * 100) : 0;

  const actions = [
    { key: "READY_FOR_INVOICE", verb: "to generate", tone: "text-[#B83280]" },
    { key: "GENERATED", verb: "to submit for approval", tone: "text-indigo-600" },
    { key: "PENDING_APPROVAL", verb: "awaiting approval", tone: "text-amber-600" },
    { key: "APPROVED", verb: "to send to client", tone: "text-emerald-600" },
    { key: "REJECTED", verb: "to correct & resubmit", tone: "text-rose-600" },
  ].filter((a) => s(a.key).count > 0);

  return (
    <div className="space-y-4">
      {/* Value summary */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <div className="relative overflow-hidden rounded-xl bg-gradient-to-br from-[#0A0082] via-[#1a0f9c] to-[#B83280] p-4 text-white shadow-md sm:col-span-2 xl:col-span-1">
          <div className="pointer-events-none absolute -right-6 -top-6 h-24 w-24 rounded-full bg-white/10" />
          <div className="pointer-events-none absolute -bottom-8 right-10 h-20 w-20 rounded-full bg-white/5" />
          <div className="relative flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs font-medium text-white/75">Total Invoiced Value</p>
              <p className="truncate text-2xl font-bold tabular-nums tracking-tight">
                {show(money(stats.invoicedValue, currency))}
              </p>
              <p className="mt-0.5 text-[11px] text-white/70">
                {show(s("INVOICED").count)} of {show(total)} records delivered
              </p>
            </div>
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-white/15">
              <Wallet className="h-5 w-5" aria-hidden="true" />
            </span>
          </div>
          <div className="relative mt-3">
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/20">
              <div className="h-full rounded-full bg-white transition-all" style={{ width: `${completion}%` }} />
            </div>
            <p className="mt-1 text-[11px] text-white/80">{completion}% of the workspace invoiced</p>
          </div>
        </div>

        <SummaryTile
          icon={FilePlus2}
          label="Ready to Invoice"
          value={show(money(s("READY_FOR_INVOICE").amount, currency))}
          caption={`${show(s("READY_FOR_INVOICE").count)} billing candidate(s) not yet invoiced`}
          accent="bg-[#B83280]/10 text-[#B83280]"
        />
        <SummaryTile
          icon={Hourglass}
          label="In Progress"
          value={show(money(inProgressValue, currency))}
          caption="Generated, in approval, approved or rejected"
          accent="bg-amber-50 text-amber-600"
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
        {/* Stage flow */}
        <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5 xl:col-span-2">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Invoice Lifecycle</h2>
              <p className="text-xs text-slate-500">Select a stage to filter the invoice list below.</p>
            </div>
            <span className="inline-flex items-center gap-1 rounded-full bg-[#0A0082]/5 px-2.5 py-1 text-[11px] font-semibold text-[#0A0082]">
              <TrendingUp className="h-3.5 w-3.5" aria-hidden="true" />
              {show(flowCount)} in workflow
            </span>
          </div>

          {/* Distribution bar */}
          <div className="mb-4 flex h-2 w-full overflow-hidden rounded-full bg-slate-100" aria-hidden="true">
            {total > 0 &&
              [...FLOW_STAGES, "REJECTED"].map((k) =>
                s(k).count > 0 ? (
                  <div
                    key={k}
                    className={cn("h-full", STAGE_META[k].dot)}
                    style={{ width: `${(s(k).count / total) * 100}%` }}
                    title={`${STAGE_META[k].label}: ${s(k).count}`}
                  />
                ) : null
              )}
          </div>

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
            {FLOW_STAGES.map((key, idx) => {
              const meta = STAGE_META[key];
              const Icon = meta.icon;
              const active = activeFilter === key;
              return (
                <div key={key} className="relative flex min-w-0">
                  <button
                    type="button"
                    onClick={() => onSelectStage(active ? "ALL" : key)}
                    aria-pressed={active}
                    title={meta.hint}
                    className={cn(
                      "group flex w-full flex-col gap-2 rounded-lg border p-3 text-left transition-all",
                      "focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0A0082] focus-visible:ring-offset-1",
                      active
                        ? cn("border-transparent bg-slate-50 ring-2", meta.ring)
                        : "border-slate-200 hover:-translate-y-0.5 hover:border-slate-300 hover:shadow-sm"
                    )}
                  >
                    <div className="flex items-center justify-between">
                      <span className={cn("flex h-8 w-8 items-center justify-center rounded-md", meta.iconBox)}>
                        <Icon className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <span className="text-[10px] font-semibold text-slate-400">STEP {idx + 1}</span>
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold text-slate-600">{meta.label}</p>
                      <p className="text-2xl font-bold tabular-nums text-slate-900">{show(s(key).count)}</p>
                      <p className="truncate text-[11px] font-medium tabular-nums text-slate-500">
                        {show(money(s(key).amount, currency))}
                      </p>
                    </div>
                  </button>
                  {idx < FLOW_STAGES.length - 1 && (
                    <ChevronRight
                      className="absolute -right-2.5 top-1/2 z-10 hidden h-4 w-4 -translate-y-1/2 rounded-full bg-white text-slate-300 lg:block"
                      aria-hidden="true"
                    />
                  )}
                </div>
              );
            })}
          </div>

          {/* Rejected branch */}
          <button
            type="button"
            onClick={() => onSelectStage(activeFilter === "REJECTED" ? "ALL" : "REJECTED")}
            aria-pressed={activeFilter === "REJECTED"}
            className={cn(
              "mt-3 flex w-full flex-wrap items-center justify-between gap-2 rounded-lg border border-dashed px-3 py-2 text-left text-xs transition-colors",
              "focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-500",
              activeFilter === "REJECTED"
                ? "border-rose-400 bg-rose-50"
                : "border-rose-200 bg-rose-50/40 hover:bg-rose-50"
            )}
          >
            <span className="flex items-center gap-2 font-semibold text-rose-700">
              <XCircle className="h-4 w-4" aria-hidden="true" />
              Rejected by approver
              <span className="rounded-full bg-rose-100 px-1.5 py-0.5 text-[10px] tabular-nums">
                {show(s("REJECTED").count)}
              </span>
            </span>
            <span className="tabular-nums text-rose-600">{show(money(s("REJECTED").amount, currency))}</span>
          </button>
        </section>

        {/* Action items */}
        <section className="flex flex-col rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
          <h2 className="text-sm font-semibold text-slate-900">Needs Your Attention</h2>
          <p className="mb-3 text-xs text-slate-500">Open items waiting on a finance action.</p>

          {loading ? (
            <p className="text-xs text-slate-400">Loading…</p>
          ) : actions.length === 0 ? (
            <div className="flex flex-1 flex-col items-center justify-center gap-2 rounded-lg bg-emerald-50/60 p-6 text-center">
              <CheckCircle2 className="h-8 w-8 text-emerald-500" aria-hidden="true" />
              <p className="text-sm font-semibold text-emerald-700">All caught up</p>
              <p className="text-xs text-emerald-600/80">Nothing is waiting on you right now.</p>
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

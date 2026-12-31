import React from "react";
import { BadgeCheck, CheckCircle2, CircleSlash, FilePen, Landmark, ShieldCheck, Undo2, UserCheck } from "lucide-react";
import { formatMoney } from "@/pages/expense-management/approval-engine/constants/approvalLabels";

// Where the employee's expense reports are right now. Every report the employee can follow is in exactly one step, so
// the steps add up to their reports. An approved report ends in Paid (money received) or Settled (fully covered by a
// cash advance, nothing to pay). Counts come from the backend's `pipeline`; amounts are left to the ledgers.
// Reports sent back for correction sit outside the line, so they are shown as their own callout.

const STEPS = {
  draft: { kpi: "draft", icon: FilePen, caption: "Not submitted yet" },
  approval: { kpi: "approvals", icon: UserCheck, title: "Manager approval", caption: "Pending manager approval" },
  finance: { kpi: "finance", icon: ShieldCheck, title: "Finance verification", caption: "Under Finance review" },
  ap: { kpi: "payment", icon: Landmark, title: "Payment processing", caption: "Pending payment by AP" },
  paid: { kpi: "paid", icon: BadgeCheck, title: "Reimbursed", caption: "Credited to your bank", done: true },
  settled: { kpi: "settled", icon: CheckCircle2, title: "Settled", caption: "Adjusted against advance", done: true },
  // Approved with nothing payable and no advance involved (e.g. only non-reimbursable lines). Shown only when it has reports.
  noPayment: { icon: CircleSlash, title: "No amount payable", caption: "Nothing to reimburse", done: true, onlyWhenUsed: true },
};

export default function ReportJourney({ pipeline = [], byKey, currency }) {
  const stages = pipeline.filter((s) => STEPS[s.key] && !(STEPS[s.key].onlyWhenUsed && !(Number(s.count) > 0)));
  if (!stages.length) return null;

  const inFlight = stages.filter((s) => ["approval", "finance", "ap"].includes(s.key)).reduce((a, s) => a + Number(s.count || 0), 0);
  const returnedCount = Number(pipeline.find((s) => s.key === "action")?.count || 0);
  const returnedValue = byKey.action ? Number(byKey.action.value) || 0 : 0;

  return (
    <div data-journey className="flex h-full flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-[#0A0082]/5 px-3 py-1 text-slate-600">
          <span className="h-1.5 w-1.5 rounded-full bg-[#0A0082]" aria-hidden="true" />
          <span className="font-semibold tabular-nums text-[#0a174e]">{inFlight}</span> report{inFlight === 1 ? "" : "s"} moving through approval
        </span>
        {(returnedCount > 0 || returnedValue > 0) && (
          <span data-testid="journey-sent-back" className="inline-flex items-center gap-1.5 rounded-full bg-rose-50 px-3 py-1 text-rose-700">
            <Undo2 size={12} aria-hidden="true" />
            Returned to you for correction:{" "}
            <span className="font-semibold tabular-nums">
              {returnedCount > 0 ? `${returnedCount} report${returnedCount === 1 ? "" : "s"}` : formatMoney(returnedValue, currency)}
            </span>
            {returnedCount > 0 && returnedValue > 0 && <span className="tabular-nums">({formatMoney(returnedValue, currency)})</span>}
          </span>
        )}
      </div>

      <ol className={`grid grid-cols-2 gap-3 sm:grid-cols-3 lg:gap-0 ${stages.length > 6 ? "lg:grid-cols-7" : stages.length > 5 ? "lg:grid-cols-6" : "lg:grid-cols-5"}`}>
        {stages.map((s, i) => {
          const step = STEPS[s.key];
          const Icon = step.icon;
          const count = Number(s.count || 0);
          const active = count > 0;
          const done = !!step.done;
          return (
            <li key={s.key} data-stage={s.key} className="relative flex flex-col items-center text-center lg:px-2">
              {/* connector to the next step (wide screens only) */}
              {i < stages.length - 1 && (
                <span aria-hidden="true" className="absolute left-1/2 top-5 hidden h-0.5 w-full bg-gradient-to-r from-[#0A0082]/25 to-[#0A0082]/10 lg:block" />
              )}
              <span
                className={`relative z-10 flex h-10 w-10 items-center justify-center rounded-2xl ring-4 ring-white transition ${
                  active
                    ? done
                      ? "bg-emerald-500 text-white shadow-[0_8px_20px_-8px_rgba(16,185,129,0.8)]"
                      : "bg-[#0A0082] text-white shadow-[0_8px_20px_-8px_rgba(10,0,130,0.8)]"
                    : "bg-slate-100 text-slate-400"
                }`}
              >
                <Icon size={18} aria-hidden="true" />
                {active && (
                  <span className="absolute -right-2 -top-2 flex h-5 min-w-5 items-center justify-center rounded-full bg-[#ff3d72] px-1 text-[10px] font-bold text-white ring-2 ring-white">
                    {count}
                  </span>
                )}
              </span>
              <p className={`mt-2 text-sm font-semibold ${active ? "text-[#0a174e]" : "text-slate-500"}`}>{STEPS[s.key].title || s.label}</p>
              <p className="text-[11px] text-slate-400">{step.caption}</p>
              <p className={`mt-1 text-xs tabular-nums ${active ? "font-semibold text-slate-700" : "text-slate-400"}`}>
                {count} report{count === 1 ? "" : "s"}
              </p>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

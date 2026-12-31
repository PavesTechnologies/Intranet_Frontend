import React from "react";
import { CheckCircle2, Clock, CreditCard, FileCheck2, FileText, Send, ShieldCheck, Undo2, UserCheck, XCircle } from "lucide-react";

const STAGES = [
  { id: 1, title: "Requested", subtitle: "Employee asks for a card", icon: Send },
  { id: 2, title: "Manager approval", subtitle: "Reporting manager decides", icon: UserCheck },
  { id: 3, title: "Finance assignment", subtitle: "Finance picks a card & limit", icon: ShieldCheck },
  { id: 4, title: "Card in use", subtitle: "Spend on the trip", icon: CreditCard },
  { id: 5, title: "Expenses submitted", subtitle: "Card lines on a report", icon: FileText },
  { id: 6, title: "Line-item verification", subtitle: "Manager & Finance check lines", icon: FileCheck2 },
  { id: 7, title: "Return & settle", subtitle: "Card back, all lines verified", icon: Undo2 },
];

/** The 7-stage lifecycle of a company card request, in the same style as the cash advance stepper. */
export default function CardRequestWorkflowStepper({ stage }) {
  const { index, rejected, closed } = stage;

  return (
    <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
      <div className="mb-4 flex items-center justify-between border-b border-gray-100 pb-3">
        <div>
          <h4 className="text-xs font-bold uppercase tracking-wider text-[#0a174e]">
            Corporate Card Workflow Lifecycle (Stages 1–7)
          </h4>
          <p className="mt-0.5 text-[11px] text-gray-500">
            Track the card from the request through manager approval, Finance assignment, line-item verification and return.
          </p>
        </div>
        {rejected ? (
          <span className="flex items-center gap-1 rounded-full border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs font-semibold text-rose-700">
            <XCircle size={13} /> {rejected}
          </span>
        ) : (
          <span className="flex items-center gap-1 rounded-full border border-blue-200 bg-blue-50 px-2.5 py-1 text-xs font-semibold text-blue-700">
            <Clock size={13} /> {closed ? "Closed" : `Stage ${index} of 7`}
          </span>
        )}
      </div>

      <div className="overflow-x-auto pb-2">
        <ol className="flex min-w-[880px] items-start">
          {STAGES.map((s, i) => {
            const Icon = s.icon;
            const isPassed = index > s.id || (closed && s.id === 7) || (!!rejected && s.id < index);
            const isCurrent = !closed && index === s.id;
            const isFailed = !!rejected && isCurrent;
            const isLast = i === STAGES.length - 1;

            let circle = "bg-gray-100 text-gray-400 border-gray-300";
            let connector = "bg-gray-200";
            let titleCls = "text-gray-400";
            let badge = { text: "Pending", cls: "bg-gray-100 text-gray-500 border-gray-200" };
            if (isFailed) {
              circle = "bg-rose-600 text-white border-rose-600";
              titleCls = "text-rose-800";
              badge = { text: "Stopped", cls: "bg-rose-100 text-rose-700 border-rose-300" };
            } else if (isPassed) {
              circle = "bg-emerald-600 text-white border-emerald-600";
              connector = "bg-emerald-500";
              titleCls = "text-gray-900";
              badge = { text: "Completed", cls: "bg-emerald-100 text-emerald-800 border-emerald-300" };
            } else if (isCurrent) {
              circle = "bg-blue-600 text-white border-blue-600 ring-4 ring-blue-500/20";
              titleCls = "text-blue-900";
              badge = { text: "Active", cls: "bg-blue-600 text-white border-blue-600 animate-pulse" };
            }

            return (
              <li key={s.id} className="relative flex flex-1 flex-col items-center px-2 text-center">
                {!isLast && <span aria-hidden="true" className={`absolute left-1/2 top-5 h-0.5 w-full ${connector}`} />}
                <div className={`relative z-10 flex h-10 w-10 items-center justify-center rounded-full border-2 ${circle}`}>
                  {isFailed ? <XCircle size={18} /> : isPassed ? <CheckCircle2 size={18} /> : <Icon size={18} />}
                </div>
                <p className={`mt-2 text-xs font-bold leading-tight ${titleCls}`}>{s.title}</p>
                <p className="mt-1 text-[10px] leading-tight text-gray-500">{s.subtitle}</p>
                <span className={`mt-2 rounded border px-1.5 py-0.5 text-[10px] font-bold ${badge.cls}`}>{badge.text}</span>
              </li>
            );
          })}
        </ol>
      </div>
    </div>
  );
}

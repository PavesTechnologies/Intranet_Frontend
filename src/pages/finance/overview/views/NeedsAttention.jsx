import { AlarmClock, CalendarClock, ChevronRight, ClipboardCheck, HandCoins, PiggyBank, Wallet } from "lucide-react";
import { formatInrCompact } from "../utils/currency";

const TONE = {
  bad: { icon: "text-red-600 bg-red-50", count: "text-red-700" },
  warn: { icon: "text-amber-700 bg-amber-50", count: "text-amber-800" },
  info: { icon: "text-[#0A0082] bg-[#0A0082]/[0.06]", count: "text-slate-900" },
};

const sumOf = (rows) => rows.reduce((s, r) => s + r.amount, 0);

/**
 * What needs doing now, across AR, AP and Expenses (live as of today). Each line
 * opens the matching work queue, or the budget chart for departments over budget.
 *   queues      — model.queues
 *   departments — model.departments
 *   onQueue(tab)      — opens a work-queue tab
 *   onBudget()        — shows the department budget chart
 *   missing           — names of modules that did not answer; their work is not
 *                       in these counts, and the card says so rather than
 *                       letting a short list read as a short to-do list.
 */
export default function NeedsAttention({ queues, departments, onModule = () => undefined, onBudget, missing = [] }) {
  const arOverdue = queues.overdue.filter((r) => r.module === "ar");
  const apOverdue = queues.overdue.filter((r) => r.module === "ap");
  const overBudget = departments.filter((d) => d.usedPct > 100);

  const items = [
    { key: "ar-overdue", icon: HandCoins, tone: "bad", count: arOverdue.length, label: "overdue customer invoices", sub: "To collect", amount: sumOf(arOverdue), onClick: onModule("ar") },
    { key: "ap-overdue", icon: AlarmClock, tone: "bad", count: apOverdue.length, label: "overdue vendor bills", sub: "Past their due date", amount: sumOf(apOverdue), onClick: onModule("ap") },
    { key: "approvals", icon: ClipboardCheck, tone: "warn", count: queues.approvals.length, label: "items waiting for approval", sub: "Invoices, bills and expense claims", amount: sumOf(queues.approvals) },
    { key: "upcoming", icon: CalendarClock, tone: "info", count: queues.upcoming.length, label: "vendor payments due in 30 days", sub: "Plan the next payment run", amount: sumOf(queues.upcoming), onClick: onModule("ap") },
    { key: "reimburse", icon: Wallet, tone: "info", count: queues.reimbursements.length, label: "reimbursements to pay", sub: "Approved expense claims", amount: sumOf(queues.reimbursements), onClick: onModule("exp") },
    { key: "budget", icon: PiggyBank, tone: "bad", count: overBudget.length, label: overBudget.length === 1 ? "department over budget" : "departments over budget", sub: overBudget.map((d) => d.department).slice(0, 3).join(", "), amount: null, onClick: onBudget },
  ].filter((i) => i.count > 0);

  return (
    <section aria-label="Needs attention" className="flex min-w-0 flex-col bg-white p-5">
      <h2 className="text-base font-semibold text-slate-900">Needs attention</h2>
      <p className="text-xs text-slate-500">
        {missing.length
          ? `Live as of today · ${missing.join(" and ")} not included`
          : "Live as of today, across all three modules"}
      </p>

      {items.length ? (
        <ul className="-mx-2 mt-3 divide-y divide-slate-100">
          {items.map((i) => (
            <li key={i.key}>
              <Row
                onClick={i.onClick}
                className={`group flex w-full items-center gap-3 rounded-lg px-2 py-2.5 text-left ${
                  i.onClick ? "transition hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0A0082]/40" : ""
                }`}
              >
                <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${TONE[i.tone].icon}`}>
                  <i.icon className="h-4 w-4" aria-hidden="true" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13px] text-slate-700">
                    <span className={`font-semibold tabular-nums ${TONE[i.tone].count}`}>{i.count}</span> {i.label}
                  </span>
                  {i.sub && <span className="block truncate text-[11px] text-slate-400">{i.sub}</span>}
                </span>
                {i.amount != null && <span className="shrink-0 text-[13px] font-semibold tabular-nums text-slate-900">{formatInrCompact(i.amount)}</span>}
                {i.onClick ? (
                  <ChevronRight className="h-4 w-4 shrink-0 text-slate-300 transition group-hover:translate-x-0.5 group-hover:text-[#0A0082]" aria-hidden="true" />
                ) : (
                  <span className="w-4 shrink-0" aria-hidden="true" />
                )}
              </Row>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-6 text-center text-sm text-emerald-700">All clear: nothing needs attention right now.</p>
      )}
    </section>
  );
}

/** A clickable row when there is somewhere to go, a plain row otherwise. */
function Row({ onClick, className, children }) {
  return onClick ? (
    <button type="button" onClick={onClick} className={className}>
      {children}
    </button>
  ) : (
    <div className={className}>{children}</div>
  );
}

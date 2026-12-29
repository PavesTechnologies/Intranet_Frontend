import React, { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowUpRight, CreditCard, Landmark, Receipt, Wallet } from "lucide-react";
import { moneyFlowsApi } from "@/pages/expense-management/pages/reports/reportsApi";
import { PERIODS, periodRange } from "./EmployeeMoneyView";
import { formatMoney } from "./dashboardTheme";

const n = (v) => Number(v) || 0;

/** Step tones: what a stage means for the money, never colour alone (each row has its label). */
const TONE = {
  start: "bg-slate-500",
  wait: "bg-amber-400",
  stop: "bg-rose-400",
  done: "bg-emerald-500",
  advance: "bg-violet-500",
  owed: "bg-orange-500",
  card: "bg-[#2a78d6]",
};

/**
 * One flow as a ladder of stages, each with its amount and a bar against the flow's first figure, so it reads in the
 * order the money moves. Indented rows are the parts of the row above them.
 */
function Stages({ rows, cur }) {
  const base = Math.max(...rows.map((r) => n(r.value)), 1);
  return (
    <ul className="space-y-1.5">
      {rows.map((r) => (
        <li key={r.label} className={`${r.indent ? "pl-4" : ""} ${n(r.value) === 0 ? "opacity-55" : ""}`} data-stage={r.label}>
          <div className="flex items-baseline justify-between gap-3 text-sm">
            <span className={`min-w-0 truncate ${r.indent ? "text-slate-600" : "font-medium text-slate-800"}`} title={r.note}>
              {r.label}
              {r.count != null && <span className="ml-1 text-xs font-normal text-slate-400">({r.count})</span>}
            </span>
            <span className={`shrink-0 tabular-nums ${r.indent ? "text-slate-700" : "font-semibold text-slate-900"}`}>
              {r.text ?? formatMoney(r.value, cur)}
            </span>
          </div>
          {r.text == null && (
            <div className="mt-0.5 h-1 overflow-hidden rounded-full bg-slate-100" aria-hidden="true">
              <div className={`h-full rounded-full ${TONE[r.tone] || TONE.start}`} style={{ width: `${Math.min((n(r.value) / base) * 100, 100)}%` }} />
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}

function FlowCard({ icon: Icon, title, subtitle, accent, link, children, ...rest }) {
  return (
    <section className="flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm" {...rest}>
      <span className={`h-1 ${accent}`} aria-hidden="true" />
      <div className="flex items-start justify-between gap-2 px-4 pt-3">
        <div className="min-w-0">
          <h3 className="flex items-center gap-1.5 text-sm font-semibold text-slate-900">
            <Icon size={15} className="text-slate-500" aria-hidden="true" /> {title}
          </h3>
          {subtitle && <p className="text-xs text-slate-500">{subtitle}</p>}
        </div>
        {link && (
          <Link to={link.to} className="inline-flex shrink-0 items-center gap-0.5 text-xs font-semibold text-[#0A0082] hover:underline">
            {link.label} <ArrowUpRight size={12} aria-hidden="true" />
          </Link>
        )}
      </div>
      <div className="flex-1 space-y-4 px-4 pb-4 pt-3">{children}</div>
    </section>
  );
}

const Check = ({ children }) => <p className="border-t border-slate-100 pt-2 text-[11px] leading-snug text-slate-500">{children}</p>;
const SubHead = ({ children }) => <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">{children}</p>;

/**
 * Finance dashboard: the company's money in three separate flows for the chosen period.
 *  - Direct expenses (employee-paid reports) with supplementary claims as their own component;
 *  - Cash advances; both spend the cost center budget, shown above them;
 *  - Corporate cards: an entirely separate flow from the card budget to requests, limits, spend and recovery.
 */
export default function MoneyFlows({ currency = "INR" }) {
  const [period, setPeriod] = useState("MONTH");
  const range = periodRange(period);
  const { data, isLoading, isError } = useQuery({
    queryKey: ["xmsMoneyFlows", range.from, range.to],
    queryFn: () => moneyFlowsApi.get(range),
    staleTime: 60_000,
    retry: false,
  });
  const cur = data?.baseCurrencyCode || currency;

  return (
    <section data-money-flows aria-label="Money flows" className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/60 p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900">Money flows</h2>
          <p className="text-xs text-slate-500">
            Direct expenses and cash advances spend the cost center budget; corporate cards run on their own card budget.
          </p>
        </div>
        <div role="group" aria-label="Period" className="flex flex-wrap gap-1">
          {PERIODS.map((p) => (
            <button key={p.key} type="button" aria-pressed={period === p.key} onClick={() => setPeriod(p.key)}
              className={`rounded-full px-2.5 py-1 text-xs font-medium transition ${
                period === p.key ? "bg-[#0A0082] text-white" : "bg-white text-slate-600 ring-1 ring-inset ring-slate-200 hover:bg-slate-100"}`}>
              {p.label}
            </button>
          ))}
        </div>
      </div>

      {isLoading ? (
        <p className="py-6 text-center text-sm text-slate-500">Loading money flows…</p>
      ) : isError || !data ? (
        <p className="py-6 text-center text-sm text-slate-500">Money flows couldn't be loaded.</p>
      ) : (
        <>
          <CostCenterBudget budget={data.costCenterBudget} fiscalYear={data.fiscalYear} cur={cur} />
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
            <DirectExpenses e={data.directExpenses} s={data.supplementary} cur={cur} />
            <CashAdvances a={data.advances} cur={cur} />
            <CorporateCards c={data.cards} fiscalYear={data.fiscalYear} cur={cur} />
          </div>
        </>
      )}
    </section>
  );
}

function CostCenterBudget({ budget, fiscalYear, cur }) {
  if (!budget) {
    return <p className="rounded-lg bg-white px-3 py-2 text-xs text-slate-500 ring-1 ring-inset ring-slate-200">No cost center budget is set for {fiscalYear}.</p>;
  }
  const total = n(budget.budget);
  const used = n(budget.used);
  const reserved = n(budget.reserved);
  const pctOf = (v) => (total > 0 ? Math.min((v / total) * 100, 100) : 0);
  return (
    <div className="rounded-xl bg-white p-3 ring-1 ring-inset ring-slate-200" data-cost-center-budget>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="flex items-center gap-1.5 text-sm font-semibold text-slate-900">
          <Landmark size={15} className="text-slate-500" aria-hidden="true" /> Cost center budget · {fiscalYear}
          <span className="text-xs font-normal text-slate-500">cash advances + direct expenses only</span>
        </p>
        <Link to="/expense-management/masters/budget-allocation" className="text-xs font-semibold text-[#0A0082] hover:underline">Budget allocation</Link>
      </div>
      <div className="mt-2 flex h-2 overflow-hidden rounded-full bg-slate-100" role="img"
        aria-label={`Used ${formatMoney(used, cur)}, reserved ${formatMoney(reserved, cur)} of ${formatMoney(total, cur)}`}>
        <span className="h-full bg-[#eb6834]" style={{ width: `${pctOf(used)}%` }} />
        <span className="h-full bg-amber-300" style={{ width: `${Math.max(pctOf(used + reserved) - pctOf(used), 0)}%` }} />
      </div>
      <dl className="mt-2 grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
        {[
          ["Budget", total, `${budget.costCenterCount} cost center${budget.costCenterCount === 1 ? "" : "s"}`],
          ["Used", used, "spent by advances and expenses"],
          ["Reserved", reserved, "approved, not yet spent"],
          ["Available", budget.available, "after reservations"],
        ].map(([label, value, hint]) => (
          <div key={label}>
            <dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">{label}</dt>
            <dd className={`font-semibold tabular-nums ${label === "Available" && n(value) < 0 ? "text-rose-600" : "text-slate-900"}`}>{formatMoney(value, cur)}</dd>
            <dd className="text-[11px] text-slate-500">{hint}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

function DirectExpenses({ e, s, cur }) {
  if (!e) return null;
  return (
    <FlowCard icon={Receipt} title="Direct expenses" subtitle="Expense reports paid by the employee" accent="bg-[#eb6834]"
      link={{ to: "/expense-management/finance", label: "Finance" }} data-flow="direct-expenses">
      <Stages cur={cur} rows={[
        { label: "Claimed", value: e.claimed, count: e.reportCount, tone: "start" },
        { label: "In approval", value: e.inApproval, tone: "wait", indent: true },
        { label: "Sent back", value: e.sentBack, tone: "wait", indent: true },
        { label: "Rejected", value: e.rejected, tone: "stop", indent: true },
        { label: "Approved", value: e.approved, tone: "done" },
        { label: "Set against cash advance", value: e.coveredByAdvance, tone: "advance", indent: true },
        { label: "Paid to employee", value: e.paid, tone: "done", indent: true },
        { label: "Due to employee", value: e.due, tone: "owed", indent: true },
        { label: "No payment due", value: e.noPaymentDue, tone: "start", indent: true },
      ]} />
      {n(e.companyCard) > 0 && (
        <Check>
          {formatMoney(e.companyCard, cur)} of approved lines were paid with a company card: they belong to the corporate card flow,
          not to reimbursement or advances.
        </Check>
      )}

      <div className="rounded-lg bg-slate-50 p-3 ring-1 ring-inset ring-slate-200" data-flow="supplementary">
        <div className="mb-2 flex items-baseline justify-between gap-2">
          <SubHead>Supplementary claims</SubHead>
          <Link to="/expense-management/finance/supplementary-claims" className="text-[11px] font-semibold text-[#0A0082] hover:underline">Open</Link>
        </div>
        {!s || n(s.count) === 0 ? (
          <p className="text-xs text-slate-500">No supplementary claims in this period.</p>
        ) : (
          <>
            <Stages cur={cur} rows={[
              { label: "Claimed", value: s.claimed, count: s.count, tone: "start" },
              { label: "In approval", value: s.inApproval, tone: "wait", indent: true },
              { label: "Rejected", value: s.rejected, tone: "stop", indent: true },
              { label: "Approved", value: s.approved, tone: "done" },
              { label: "Set against cash advance", value: s.setOffAgainstAdvance, tone: "advance", indent: true },
              { label: "Paid to employee", value: s.paid, tone: "done", indent: true },
              { label: "Due to employee", value: s.due, tone: "owed", indent: true },
            ]} />
            <Check>Late extra expenses on an earlier report, tracked on their own and added to direct expenses.</Check>
          </>
        )}
      </div>
    </FlowCard>
  );
}

function CashAdvances({ a, cur }) {
  if (!a) return null;
  return (
    <FlowCard icon={Wallet} title="Cash advances" subtitle="Cash given before the trip, then settled" accent="bg-violet-500"
      link={{ to: "/expense-management/finance?tab=ADVANCES", label: "Advances" }} data-flow="cash-advances">
      <Stages cur={cur} rows={[
        { label: "Requested", value: a.requested, count: a.count, tone: "start" },
        { label: "Waiting for approval", value: a.pendingApproval, tone: "wait", indent: true },
        { label: "Approved", value: a.approved, tone: "done" },
        { label: "Approved, not paid yet", value: a.approvedNotPaid, tone: "wait", indent: true },
        { label: "Paid out", value: a.paidOut, tone: "advance" },
        { label: "Carried in from earlier advance", value: a.carriedIn, tone: "advance", indent: true },
        { label: "Used on expenses", value: a.used, tone: "done", indent: true },
        { label: "Deducted from salary", value: a.salaryDeducted, tone: "done", indent: true },
        { label: "Refunded by employee", value: a.refunded, tone: "done", indent: true },
        { label: "Carried forward", value: a.carriedOut, tone: "advance", indent: true },
        { label: "Still with employees", value: a.outstanding, tone: "owed", indent: true },
      ]} />
      <Check>Held = paid out + carried in = used + salary deduction + refunded + carried forward + still with employees.</Check>
    </FlowCard>
  );
}

function CorporateCards({ c, fiscalYear, cur }) {
  if (!c) return null;
  const budgetLeft = n(c.budget) - n(c.spent) - n(c.limitsOpen);
  return (
    <FlowCard icon={CreditCard} title="Corporate cards" subtitle="Separate flow, on its own card budget" accent="bg-[#2a78d6]"
      link={{ to: "/expense-management/corporate-cards/settlement", label: "Card settlement" }} data-flow="corporate-cards">
      <Stages cur={cur} rows={[
        { label: `Card budget · ${fiscalYear}`, value: c.budget, tone: "card",
          note: `${c.budgetedCostCenters} cost center(s) with a card budget` },
        { label: "Requested by employees", value: c.requested, count: c.requests, tone: "start" },
        { label: "Limits approved", value: c.approvedLimit, tone: "done" },
        { label: "Spent on cards", value: c.spent, tone: "card" },
        { label: "Overspend (above limit)", value: c.overspend, tone: "stop", indent: true },
        { label: "Recovered", value: c.recovered, tone: "done", indent: true,
          note: "Salary deduction, repayment by the employee, or overspend approved by Finance" },
        { label: "Overspend still open", value: c.overspendOpen, tone: "owed", indent: true },
      ]} />
      <div className="grid grid-cols-2 gap-2 rounded-lg bg-blue-50/60 p-2.5 text-xs ring-1 ring-inset ring-blue-100" data-card-now>
        <p><span className="block text-[10px] font-semibold uppercase tracking-wide text-slate-500">Requests waiting</span>
          <span className="font-semibold tabular-nums text-slate-900">{n(c.waiting)}</span></p>
        <p><span className="block text-[10px] font-semibold uppercase tracking-wide text-slate-500">Cards out now</span>
          <span className="font-semibold tabular-nums text-slate-900">{n(c.cardsOut)} · {formatMoney(c.limitsOpen, cur)} limits</span></p>
        <p><span className="block text-[10px] font-semibold uppercase tracking-wide text-slate-500">Settlement pending</span>
          <span className="font-semibold tabular-nums text-slate-900">{n(c.settlementPending)}</span></p>
        <p><span className="block text-[10px] font-semibold uppercase tracking-wide text-slate-500">Card budget left</span>
          <span className={`font-semibold tabular-nums ${budgetLeft < 0 ? "text-rose-600" : "text-slate-900"}`}>
            {n(c.budget) > 0 ? formatMoney(budgetLeft, cur) : "No card budget"}
          </span></p>
      </div>
      <Check>Never charged to the cost center budget, never reimbursed and never set against a cash advance.</Check>
    </FlowCard>
  );
}

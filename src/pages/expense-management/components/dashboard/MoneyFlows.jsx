import React, { useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowUpRight, ChevronRight, CreditCard, FilePlus2, Landmark, Receipt, Wallet } from "lucide-react";
import { moneyFlowsApi } from "@/pages/expense-management/pages/reports/reportsApi";
import { PERIODS, periodRange } from "./EmployeeMoneyView";
import { formatMoney } from "./dashboardTheme";

const n = (v) => Number(v) || 0;
const pctOf = (part, whole) => (n(whole) > 0 ? `${Math.round((n(part) / n(whole)) * 100)}%` : null);

/** One colour per kind of outcome, the same in every flow; always shown with its label in the legend. */
const C = {
  advance: "#7c5cff", // set against / used from a cash advance
  paid: "#1baf7a", // paid out to the employee, or recovered
  due: "#f08c2e", // still owed to / by the employee
  card: "#2a78d6", // company card
  muted: "#94a3b8", // nothing to pay, carried forward
  open: "#8cc4ff", // card limits still open
  salary: "#0ea5a4", // deducted from salary
};

/**
 * Finance dashboard: the company's money in separate flows for the chosen period, one tab per flow.
 *   Direct expenses (employee-paid reports) and their supplementary claims; Cash advances.
 *   These spend the cost center budget shown on top.
 *   Corporate cards: an entirely separate flow on its own card budget.
 * The open tab shows the steps the money passes through, then a bar of where it went.
 */
export default function MoneyFlows({ currency = "INR" }) {
  const [period, setPeriod] = useState("MONTH");
  const [tab, setTab] = useState("direct-expenses");
  const tabRefs = useRef({});
  const range = periodRange(period);
  const { data, isLoading, isError } = useQuery({
    queryKey: ["xmsMoneyFlows", range.from, range.to],
    queryFn: () => moneyFlowsApi.get(range),
    staleTime: 60_000,
    retry: false,
  });
  const cur = data?.baseCurrencyCode || currency;
  const flows = data ? buildFlows(data, cur) : [];
  const active = flows.find((f) => f.key === tab) || flows[0];

  const onTabKey = (e, i) => {
    const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const next = flows[(i + step + flows.length) % flows.length];
    setTab(next.key);
    tabRefs.current[next.key]?.focus();
  };

  return (
    <section data-money-flows aria-label="Money flows" className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <header className="flex flex-wrap items-center justify-between gap-3 px-5 pt-4 pb-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900">Money flows</h2>
          <p className="text-xs text-slate-500">Follow each flow from request to settlement. Corporate cards run on their own budget.</p>
        </div>
        <div role="group" aria-label="Period" className="inline-flex flex-wrap rounded-lg bg-slate-100 p-0.5">
          {PERIODS.map((p) => (
            <button key={p.key} type="button" aria-pressed={period === p.key} onClick={() => setPeriod(p.key)}
              className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${
                period === p.key ? "bg-white text-[#0A0082] shadow-sm" : "text-slate-600 hover:text-slate-900"}`}>
              {p.label}
            </button>
          ))}
        </div>
      </header>

      {isLoading ? (
        <p className="px-5 py-10 text-center text-sm text-slate-500">Loading money flows…</p>
      ) : isError || !data ? (
        <p className="px-5 py-10 text-center text-sm text-slate-500">Money flows couldn't be loaded.</p>
      ) : (
        <>
          <CostCenterBudget budget={data.costCenterBudget} fiscalYear={data.fiscalYear} cur={cur} />

          <div role="tablist" aria-label="Flows" className="grid grid-cols-2 gap-2 px-5 pt-4 lg:grid-cols-4">
            {flows.map((f, i) => {
              const on = f.key === active.key;
              const Icon = f.icon;
              return (
                <button key={f.key} type="button" role="tab" id={`mf-tab-${f.key}`} aria-controls={`mf-panel-${f.key}`}
                  aria-selected={on} tabIndex={on ? 0 : -1} data-tab={f.key}
                  ref={(el) => { tabRefs.current[f.key] = el; }}
                  onClick={() => setTab(f.key)} onKeyDown={(e) => onTabKey(e, i)}
                  className={`group relative flex min-w-0 items-start gap-2.5 rounded-xl border px-3 py-2.5 text-left transition focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0A0082]/40 ${
                    on ? "border-transparent bg-white shadow-md ring-2" : "border-slate-200 bg-slate-50 hover:bg-white"}`}
                  style={on ? { "--tw-ring-color": f.accent } : undefined}>
                  <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-white" style={{ background: f.accent }}>
                    <Icon size={14} aria-hidden="true" />
                  </span>
                  <span className="min-w-0">
                    <span className="flex items-center gap-1 truncate text-xs font-semibold text-slate-900">
                      {f.title}
                      {f.badge && <span className="rounded-full bg-blue-50 px-1.5 text-[9px] font-semibold text-blue-700 ring-1 ring-inset ring-blue-200">{f.badge}</span>}
                    </span>
                    <span className="block truncate text-[10px] text-slate-500">{f.tabFigure.label}</span>
                    <span className={`block text-sm font-bold tabular-nums ${f.tabFigure.warn ? "text-orange-600" : "text-slate-900"}`}>{f.tabFigure.value}</span>
                  </span>
                </button>
              );
            })}
          </div>

          <FlowPanel flow={active} cur={cur} />
        </>
      )}
    </section>
  );
}

// ---------------------------------------------------------------- the panel

function FlowPanel({ flow, cur }) {
  return (
    <div role="tabpanel" id={`mf-panel-${flow.key}`} aria-labelledby={`mf-tab-${flow.key}`} data-flow={flow.key}
      className={`mx-5 mt-3 mb-5 space-y-5 rounded-xl border border-slate-100 px-5 py-4 ${flow.tint || "bg-white"}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-slate-500">{flow.subtitle}</p>
        {flow.link && (
          <Link to={flow.link.to} className="inline-flex items-center gap-0.5 text-xs font-semibold text-[#0A0082] hover:underline">
            {flow.link.label} <ArrowUpRight size={12} aria-hidden="true" />
          </Link>
        )}
      </div>

      {flow.empty ? (
        <p className="py-6 text-center text-sm text-slate-500">{flow.empty}</p>
      ) : (
        <>
          <Pipeline steps={flow.steps} cur={cur} accent={flow.accent} />
          <OpenItems items={flow.open || []} cur={cur} />
          {flow.outcomes.map((o) => <Outcome key={o.title} {...o} cur={cur} />)}
          {flow.note}
        </>
      )}
    </div>
  );
}

/** The steps money passes through, left to right, each with its amount and a short caption. */
function Pipeline({ steps, cur, accent }) {
  return (
    <ol className="grid gap-y-3" style={{ gridTemplateColumns: `repeat(${steps.length}, minmax(0, 1fr))` }} aria-label="Steps">
      {steps.map((s, i) => (
        <li key={s.label} data-stage={s.label} className="relative min-w-0 pr-4">
          <div className="mb-2 flex items-center gap-1">
            <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: s.warn ? C.due : accent }} aria-hidden="true" />
            <span className="h-px flex-1" style={{ background: i < steps.length - 1 ? "#cbd5e1" : "transparent" }} aria-hidden="true" />
            {i < steps.length - 1 && <ChevronRight size={14} className="-ml-1.5 shrink-0 text-slate-300" aria-hidden="true" />}
          </div>
          <p className="truncate text-[11px] font-semibold uppercase tracking-wide text-slate-500">{s.label}</p>
          <p className={`truncate text-lg font-bold tabular-nums sm:text-xl ${s.warn ? "text-orange-600" : "text-slate-900"}`}>
            {s.text ?? formatMoney(s.value, cur)}
          </p>
          {s.caption && <p className="truncate text-xs text-slate-500">{s.caption}</p>}
        </li>
      ))}
    </ol>
  );
}

/** Items still open on the way (in approval, sent back...), as small chips; nothing shown when none. */
function OpenItems({ items, cur }) {
  const shown = items.filter((i) => n(i.value) > 0);
  if (!shown.length) return null;
  const tone = { wait: "bg-amber-50 text-amber-800 ring-amber-200", stop: "bg-rose-50 text-rose-700 ring-rose-200", info: "bg-sky-50 text-sky-800 ring-sky-200" };
  return (
    <ul className="flex flex-wrap gap-1.5" aria-label="Still open">
      {shown.map((i) => (
        <li key={i.label} data-open={i.label} className={`rounded-full px-2.5 py-0.5 text-xs ring-1 ring-inset ${tone[i.tone || "wait"]}`}>
          {i.label} <b className="font-semibold tabular-nums">{i.text ?? formatMoney(i.value, cur)}</b>
        </li>
      ))}
    </ul>
  );
}

/** Where an amount went: one bar split into its parts (2px gaps), with an inline legend of amount and share. */
function Outcome({ title, total, parts, cur, empty }) {
  const shown = parts.filter((p) => n(p.value) > 0);
  const whole = n(total) || shown.reduce((s, p) => s + n(p.value), 0);
  if (!shown.length || whole <= 0) {
    return empty ? <p className="text-xs text-slate-500">{empty}</p> : null;
  }
  const label = shown.map((p) => `${p.label} ${formatMoney(p.value, cur)}`).join(", ");
  return (
    <div data-outcome={title}>
      <p className="mb-2 text-xs font-semibold text-slate-700">{title}</p>
      <div className="flex h-3 gap-0.5 overflow-hidden rounded-full bg-slate-100" role="img" aria-label={`${title}: ${label}`}>
        {shown.map((p) => (
          <span key={p.label} title={`${p.label}: ${formatMoney(p.value, cur)}`} className="h-full first:rounded-l-full last:rounded-r-full"
            style={{ width: `${(n(p.value) / whole) * 100}%`, background: p.color }} />
        ))}
      </div>
      <ul className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-xs">
        {shown.map((p) => (
          <li key={p.label} className="flex items-center gap-1.5" data-part={p.label} title={p.note}>
            <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: p.color }} aria-hidden="true" />
            <span className="text-slate-600">{p.label}</span>
            <span className="font-semibold tabular-nums text-slate-900">{formatMoney(p.value, cur)}</span>
            <span className="text-slate-400">{Math.round((n(p.value) / whole) * 100)}%</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function CostCenterBudget({ budget, fiscalYear, cur }) {
  if (!budget) {
    return <p className="border-y border-slate-100 bg-slate-50 px-5 py-2.5 text-xs text-slate-500">No cost center budget is set for {fiscalYear}.</p>;
  }
  const total = n(budget.budget);
  const used = n(budget.used);
  const reserved = n(budget.reserved);
  const pct = (v) => (total > 0 ? Math.min((v / total) * 100, 100) : 0);
  return (
    <div className="flex flex-wrap items-center gap-x-6 gap-y-2 border-y border-slate-100 bg-slate-50 px-5 py-3" data-cost-center-budget>
      <p className="flex items-center gap-2 text-sm font-semibold text-slate-900">
        <Landmark size={15} className="text-slate-500" aria-hidden="true" /> Cost center budget · {fiscalYear}
        <span className="text-xs font-normal text-slate-500">cash advances + direct expenses only</span>
      </p>
      <div className="flex min-w-[10rem] flex-1 items-center gap-3">
        <div className="flex h-2 flex-1 gap-0.5 overflow-hidden rounded-full bg-slate-200" role="img"
          aria-label={`Used ${formatMoney(used, cur)}, reserved ${formatMoney(reserved, cur)} of ${formatMoney(total, cur)}`}>
          <span className="h-full rounded-l-full bg-[#eb6834]" style={{ width: `${pct(used)}%` }} />
          <span className="h-full bg-amber-300" style={{ width: `${pct(reserved)}%` }} />
        </div>
      </div>
      <dl className="flex flex-wrap gap-x-5 gap-y-1 text-xs">
        {[["Budget", total], ["Used", used], ["Reserved", reserved], ["Available", budget.available]].map(([label, value]) => (
          <div key={label} className="flex items-baseline gap-1.5">
            <dt className="text-slate-500">{label}</dt>
            <dd className={`font-semibold tabular-nums ${label === "Available" && n(value) < 0 ? "text-rose-600" : "text-slate-900"}`}>{formatMoney(value, cur)}</dd>
          </div>
        ))}
      </dl>
      <Link to="/expense-management/masters/budget-allocation" className="text-xs font-semibold text-[#0A0082] hover:underline">Budget allocation</Link>
    </div>
  );
}

// ---------------------------------------------------------------- the flows

function buildFlows(data, cur) {
  return [directFlow(data.directExpenses || {}, cur), supplementaryFlow(data.supplementary, cur),
    advanceFlow(data.advances || {}, cur), cardFlow(data.cards || {}, data.fiscalYear, cur)];
}

function directFlow(e, cur) {
  // Company-card lines are not part of direct expenses: they are card spend, in the Corporate cards tab.
  const settled = n(e.coveredByAdvance) + n(e.paid) + n(e.noPaymentDue);
  return {
    key: "direct-expenses", title: "Direct expenses", icon: Receipt, accent: "#eb6834",
    subtitle: "Expense lines paid by the employee, then reimbursed. Supplementary claims and company-card lines are in their own tabs.",
    link: { to: "/expense-management/finance", label: "Finance" },
    tabFigure: { label: "Due to employees", value: formatMoney(e.due, cur), warn: n(e.due) > 0 },
    steps: [
      { label: "Claimed", value: e.claimed, caption: `${n(e.reportCount)} report${n(e.reportCount) === 1 ? "" : "s"}` },
      { label: "Approved", value: e.approved, caption: pctOf(e.approved, e.claimed) && `${pctOf(e.approved, e.claimed)} of claimed` },
      { label: "Settled", value: settled, caption: pctOf(settled, e.approved) && `${pctOf(settled, e.approved)} of approved` },
      { label: "Still due", value: e.due, caption: "to employees", warn: n(e.due) > 0 },
    ],
    open: [
      { label: "In approval", value: e.inApproval },
      { label: "Sent back", value: e.sentBack },
      { label: "Rejected", value: e.rejected, tone: "stop" },
    ],
    outcomes: [{
      title: "Where the approved amount went", total: e.approved, empty: "Nothing approved in this period.", parts: [
        { label: "Set against cash advance", value: e.coveredByAdvance, color: C.advance },
        { label: "Paid to employee", value: e.paid, color: C.paid },
        { label: "Due to employee", value: e.due, color: C.due },
        { label: "No payment due", value: e.noPaymentDue, color: C.muted },
      ],
    }],
  };
}

function supplementaryFlow(s, cur) {
  const none = !s || n(s.count) === 0;
  const settled = none ? 0 : n(s.setOffAgainstAdvance) + n(s.paid);
  return {
    key: "supplementary", title: "Supplementary", icon: FilePlus2, accent: "#f4a261",
    subtitle: "Late extra expenses added to an earlier report. Part of direct expenses, tracked on their own.",
    link: { to: "/expense-management/finance/supplementary-claims", label: "Open claims" },
    tabFigure: none ? { label: "No claims", value: formatMoney(0, cur) } : { label: "Due to employees", value: formatMoney(s.due, cur), warn: n(s.due) > 0 },
    empty: none ? "No supplementary claims in this period." : null,
    steps: none ? [] : [
      { label: "Claimed", value: s.claimed, caption: `${n(s.count)} claim${n(s.count) === 1 ? "" : "s"}` },
      { label: "Approved", value: s.approved, caption: pctOf(s.approved, s.claimed) && `${pctOf(s.approved, s.claimed)} of claimed` },
      { label: "Settled", value: settled, caption: pctOf(settled, s.approved) && `${pctOf(settled, s.approved)} of approved` },
      { label: "Still due", value: s.due, caption: "to employees", warn: n(s.due) > 0 },
    ],
    open: none ? [] : [
      { label: "In approval", value: s.inApproval },
      { label: "Rejected", value: s.rejected, tone: "stop" },
    ],
    outcomes: none ? [] : [{
      title: "Where the approved amount went", total: s.approved, parts: [
        { label: "Set against cash advance", value: s.setOffAgainstAdvance, color: C.advance },
        { label: "Paid to employee", value: s.paid, color: C.paid },
        { label: "Due to employee", value: s.due, color: C.due },
      ],
    }],
  };
}

function advanceFlow(a, cur) {
  const held = n(a.paidOut) + n(a.carriedIn);
  return {
    key: "cash-advances", title: "Cash advances", icon: Wallet, accent: "#7c5cff",
    subtitle: "Cash given to the employee before the trip, then settled against expenses, salary or a refund.",
    link: { to: "/expense-management/cash-advance/settlement", label: "Settlement" },
    tabFigure: { label: "Still with employees", value: formatMoney(a.outstanding, cur), warn: n(a.outstanding) > 0 },
    steps: [
      { label: "Requested", value: a.requested, caption: `${n(a.count)} advance${n(a.count) === 1 ? "" : "s"}` },
      { label: "Approved", value: a.approved, caption: pctOf(a.approved, a.requested) && `${pctOf(a.approved, a.requested)} of requested` },
      { label: "Paid out", value: a.paidOut, caption: n(a.carriedIn) > 0 ? `+ ${formatMoney(a.carriedIn, cur)} carried in` : "to employees" },
      { label: "Still with employees", value: a.outstanding, caption: "not settled yet", warn: n(a.outstanding) > 0 },
    ],
    open: [
      { label: "Waiting for approval", value: a.pendingApproval },
      { label: "Approved, not paid yet", value: a.approvedNotPaid },
    ],
    outcomes: [{
      title: "How the advance money was settled", total: held, empty: "No advance money paid out in this period.", parts: [
        { label: "Used on expenses", value: a.used, color: C.advance },
        { label: "Deducted from salary", value: a.salaryDeducted, color: C.salary },
        { label: "Refunded by employee", value: a.refunded, color: C.paid },
        { label: "Carried forward", value: a.carriedOut, color: C.muted },
        { label: "Still with employees", value: a.outstanding, color: C.due },
      ],
    }],
  };
}

function cardFlow(c, fiscalYear, cur) {
  const budget = n(c.budget);
  const left = budget - n(c.spent) - n(c.limitsOpen);
  const outcomes = [];
  if (budget > 0) {
    outcomes.push({
      title: `Card budget use · ${fiscalYear}`, total: Math.max(budget, n(c.spent) + n(c.limitsOpen)), parts: [
        { label: "Spent", value: c.spent, color: C.card },
        { label: "Limits still open", value: c.limitsOpen, color: C.open, note: "Unspent limits on cards that are out" },
        { label: left >= 0 ? "Left" : "Over the card budget", value: Math.abs(left), color: left >= 0 ? "#e2e8f0" : "#e5484d" },
      ],
    });
  }
  if (n(c.overspend) > 0) {
    outcomes.push({
      title: "Overspend above the approved limits", total: c.overspend, parts: [
        { label: "Recovered", value: c.recovered, color: C.paid, note: "Salary deduction, repayment, or approved by Finance" },
        { label: "Still open", value: c.overspendOpen, color: C.due },
      ],
    });
  }
  return {
    key: "corporate-cards", title: "Corporate cards", badge: "Own budget", icon: CreditCard, accent: C.card, tint: "bg-blue-50/40",
    subtitle: "Separate flow: never charged to the cost center budget, never reimbursed, never set against an advance.",
    link: { to: "/expense-management/corporate-cards/settlement", label: "Card settlement" },
    tabFigure: { label: "Spent on cards", value: formatMoney(c.spent, cur) },
    steps: [
      { label: "Card budget", value: c.budget, text: budget > 0 ? undefined : "Not set", caption: budget > 0 ? fiscalYear : "no card budget yet", warn: budget <= 0 },
      { label: "Requested", value: c.requested, caption: `${n(c.requests)} request${n(c.requests) === 1 ? "" : "s"}` },
      { label: "Limits approved", value: c.approvedLimit, caption: `${n(c.cardsOut)} card${n(c.cardsOut) === 1 ? "" : "s"} out` },
      { label: "Spent", value: c.spent, caption: pctOf(c.spent, c.approvedLimit) && `${pctOf(c.spent, c.approvedLimit)} of limits` },
      { label: "Overspend open", value: c.overspendOpen, caption: "to recover", warn: n(c.overspendOpen) > 0 },
    ],
    open: [
      { label: "Requests waiting", value: c.waiting, text: String(n(c.waiting)) },
      { label: "Limits still open", value: c.limitsOpen, tone: "info" },
      { label: "Settlement pending", value: c.settlementPending, text: String(n(c.settlementPending)) },
    ],
    outcomes,
    note: budget > 0 ? null : (
      <p className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
        <span className="rounded-full bg-rose-50 px-2 py-0.5 font-semibold text-rose-700 ring-1 ring-inset ring-rose-200">No card budget set</span>
        Card spend isn't checked against a budget yet.
        <Link to="/expense-management/masters/budget-allocation" className="font-semibold text-[#0A0082] hover:underline">Set card budgets</Link>
      </p>
    ),
  };
}

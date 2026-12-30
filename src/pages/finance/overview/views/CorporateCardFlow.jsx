import { useEffect, useState } from "react";
import { AlertTriangle, BadgeCheck, ClipboardCheck, CreditCard, Landmark, RotateCcw, ShoppingCart } from "lucide-react";
import ModuleFlow from "../components/ModuleFlow";
import { Panel } from "../components/SectionCard";
import { formatInrCompact } from "../utils/currency";
import { moneyFlowsApi } from "@/pages/expense-management/pages/reports/reportsApi";

const n = (v) => Number(v) || 0;
const plural = (count, word) => `${n(count).toLocaleString("en-IN")} ${word}${n(count) === 1 ? "" : "s"}`;

/**
 * Corporate cards on the Financial Dashboard: an entirely separate flow from expenses and cash advances, from the
 * card budget to the cards requested, the limits approved, the spend on the cards, overspend and its recovery.
 * Live figures from the expense system (GET /xms/finance/money-flows) for the dashboard's selected period.
 */
export default function CorporateCardFlow({ range, onOpen }) {
  const from = range?.start;
  const to = range?.end;
  const [state, setState] = useState({ loading: true, data: null, error: false });

  useEffect(() => {
    let live = true;
    setState((s) => ({ ...s, loading: true }));
    moneyFlowsApi
      .get({ from, to })
      .then((data) => live && setState({ loading: false, data, error: false }))
      .catch(() => live && setState({ loading: false, data: null, error: true }));
    return () => {
      live = false;
    };
  }, [from, to]);

  const c = state.data?.cards;
  return (
    <section id="corporate-cards" aria-label="Corporate cards" className="scroll-mt-4">
      <div className="mb-3">
        <h2 className="text-base font-semibold text-slate-900">Corporate cards</h2>
        <p className="text-xs text-slate-500">
          A separate flow on its own card budget: never charged to the cost center budget, never reimbursed and never set
          against a cash advance
        </p>
      </div>
      {state.loading && !c ? (
        <p className="rounded-2xl bg-white p-5 text-sm text-slate-500 ring-1 ring-slate-200/70">Loading corporate cards…</p>
      ) : state.error || !c ? (
        <p className="rounded-2xl bg-white p-5 text-sm text-slate-500 ring-1 ring-slate-200/70" data-card-flow-error>
          Corporate card figures couldn't be loaded from Expense Management.
        </p>
      ) : (
        <Panel cols="lg:grid-cols-3">
          <ModuleFlow
            module="cards"
            title="Corporate card flow"
            icon={CreditCard}
            onOpen={onOpen}
            headline={{
              label: `Card budget · ${state.data.fiscalYear}`,
              amount: c.budget,
              info: "The separate budget Admin sets for company cards, per cost center and fiscal year.",
              side: { label: "Cost centers", value: n(c.budgetedCostCenters).toLocaleString("en-IN"), tone: "plain" },
            }}
            steps={[
              { label: "Requested", amount: c.requested, sub: plural(c.requests, "card request"), icon: ClipboardCheck, tone: "waiting" },
              { label: "Limits approved", amount: c.approvedLimit, sub: "Spending limits on the cards given", icon: BadgeCheck, tone: "progress" },
              { label: "Spent on cards", amount: c.spent, sub: "Charged on company cards", icon: ShoppingCart, tone: "progress" },
              { label: "Overspend", amount: c.overspend, sub: "Above the approved limit", icon: AlertTriangle, tone: n(c.overspend) > 0 ? "late" : "closed" },
              { label: "Recovered", amount: c.recovered, sub: "Salary deduction, repayment or approved", icon: RotateCcw, tone: "done" },
            ]}
          />
          <CardsNow c={c} />
          <CardBudgetUse c={c} />
        </Panel>
      )}
    </section>
  );
}

function Figure({ label, value, sub, tone = "plain" }) {
  return (
    <div className="rounded-xl bg-slate-50 px-4 py-3 ring-1 ring-inset ring-slate-200/80">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{label}</p>
      <p className={`mt-0.5 text-lg font-bold tabular-nums ${tone === "late" ? "text-rose-600" : "text-slate-900"}`}>{value}</p>
      {sub && <p className="text-[11px] text-slate-500">{sub}</p>}
    </div>
  );
}

/** Where the card flow stands today: requests waiting, cards out, overspend to recover. */
function CardsNow({ c }) {
  return (
    <section aria-label="Corporate cards now" className="flex min-w-0 flex-col gap-3 bg-white p-5" data-cards-now>
      <h3 className="text-sm font-semibold text-slate-900">Right now</h3>
      <div className="grid grid-cols-2 gap-3">
        <Figure label="Requests waiting" value={n(c.waiting).toLocaleString("en-IN")} sub="With the manager or Finance" />
        <Figure label="Cards out" value={n(c.cardsOut).toLocaleString("en-IN")} sub={`${formatInrCompact(c.limitsOpen)} in limits`} />
        <Figure label="Overspend open" value={formatInrCompact(c.overspendOpen)} sub="Still to recover" tone={n(c.overspendOpen) > 0 ? "late" : "plain"} />
        <Figure label="Settlement pending" value={n(c.settlementPending).toLocaleString("en-IN")} sub="Cards back, overspend open" />
      </div>
    </section>
  );
}

/** How much of the card budget is used: spent plus the limits still open on cards that are out. */
function CardBudgetUse({ c }) {
  const budget = n(c.budget);
  const spent = n(c.spent);
  const open = n(c.limitsOpen);
  const left = budget - spent - open;
  const pct = (v) => (budget > 0 ? Math.min((v / budget) * 100, 100) : 0);
  return (
    <section aria-label="Card budget use" className="flex min-w-0 flex-col gap-3 bg-white p-5" data-card-budget-use>
      <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
        <Landmark className="h-4 w-4 text-slate-500" aria-hidden="true" /> Card budget use
      </h3>
      {budget <= 0 ? (
        <p className="text-sm text-slate-500">No card budget is set for this year. Admin sets it under Expense Management → Budget Allocation → Corporate cards.</p>
      ) : (
        <>
          <div className="flex h-2.5 overflow-hidden rounded-full bg-slate-100" role="img"
            aria-label={`Spent ${formatInrCompact(spent)} and ${formatInrCompact(open)} in open limits of ${formatInrCompact(budget)}`}>
            <span className="h-full bg-[#2a78d6]" style={{ width: `${pct(spent)}%` }} />
            <span className="h-full bg-sky-300" style={{ width: `${Math.max(pct(spent + open) - pct(spent), 0)}%` }} />
          </div>
          <dl className="space-y-1.5 text-sm">
            {[
              ["Spent", spent, "bg-[#2a78d6]"],
              ["Limits still open", open, "bg-sky-300"],
              ["Left", left, "bg-slate-200"],
            ].map(([label, value, dot]) => (
              <div key={label} className="flex items-center justify-between gap-3">
                <dt className="flex items-center gap-2 text-slate-600"><span className={`h-2 w-2 rounded-full ${dot}`} aria-hidden="true" />{label}</dt>
                <dd className={`font-semibold tabular-nums ${label === "Left" && value < 0 ? "text-rose-600" : "text-slate-900"}`}>{formatInrCompact(value)}</dd>
              </div>
            ))}
          </dl>
          {left < 0 && <p className="text-xs text-rose-600">Card spend and open limits are over the card budget.</p>}
        </>
      )}
    </section>
  );
}

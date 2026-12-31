import { useState } from "react";
import {
  AlertTriangle,
  BadgeCheck,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  IndianRupee,
  FileText,
  HandCoins,
  ReceiptIndianRupee as Receipt,
  Wallet,
  XCircle,
} from "lucide-react";
import FinanceSectionCard, { Panel } from "../components/SectionCard";
import KpiCard, { KpiGrid } from "../components/KpiCard";
import ModuleFlow from "../components/ModuleFlow";
import { ChartLegend, MonthlyBarChart } from "../components/charts";
import { MODULE_COLORS, TextButton, Unavailable } from "../components/primitives";
import { formatInrCompact } from "../utils/currency";
import CashPosition from "./CashPosition";
import NeedsAttention from "./NeedsAttention";
import { DepartmentBudgets, TopBalances } from "./BudgetAndBalances";
import SpendingByCategory from "../components/SpendingByCategory";
import { compare, count, percent } from "./shared";
import { MODULE_LABELS } from "../data/overviewSelectors";
import CorporateCardFlow from "./CorporateCardFlow";

const NET_COLOR = "#0f172a";

/** Panel ids; the chevron on any module card controls all three. */
const MODULE_FLOW_PANELS = ["module-flow-ar", "module-flow-ap", "module-flow-exp"];

const plural = (n, one, many = `${one}s`) => `${count(n)} ${n === 1 ? one : many}`;

export default function AllModulesView({ model, ctx }) {
  const { overall: o, overallPrev: p, ar, ap, exp, queues } = model;

  /**
   * A figure that needs a module which did not answer is replaced by a dash and
   * the module's name. Showing it anyway would not be "incomplete" but wrong:
   * a failed module reads as zero through the roll-ups, so net cash flow would
   * look healthier and total payables emptier than they are.
   */
  const kpi = (deps, card) => {
    if (model.has(...deps)) return card;
    const names = model.missing(...deps);
    return {
      ...card,
      value: "—",
      change: null,
      onClick: undefined,
      actionLabel: undefined,
      footnote: `Not available · ${names.join(" and ")} did not answer`,
    };
  };

  // What to put in a module's card when its own service failed.
  const failureOf = (key) => {
    const error = ctx.failures?.[key];
    if (!error) return undefined;
    return { reason: ctx.describeFailure?.(error), onRetry: ctx.retry?.[key] };
  };
  const labelsOf = (...keys) => keys.filter((k) => !model.has(k)).map((k) => MODULE_LABELS[k]);

  // Monthly activity plots a module's bars only when that module answered; a
  // missing one leaves its months null, which recharts skips, so the remaining
  // series keep their real heights instead of standing next to a false zero.
  const monthlySeries = [
    { key: "invoiced", name: "Invoiced (AR)", color: MODULE_COLORS.ar, module: "ar" },
    { key: "billed", name: "Billed (AP)", color: MODULE_COLORS.ap, module: "ap" },
    { key: "expenses", name: "Expenses", color: MODULE_COLORS.exp, module: "exp" },
  ].filter((x) => model.has(x.module));

  // One control for all three module cards: the stage breakdowns are long, so
  // they open and close together rather than card by card.
  const [flowOpen, setFlowOpen] = useState(false);
  const toggleFlow = () => setFlowOpen((v) => !v);

  const moduleOpener = (key) =>
    ctx.canOpenModule(key) ? () => ctx.openModule(key) : undefined;

  const kpis = [
    kpi(["ar"], {
      title: "Total Receivables",
      // What customers actually paid in the selected period, the mirror of the
      // payables card beside it. The closing balance is not shown here: it
      // folds in everything not yet due, which says what may arrive rather
      // than what did, and reads as a result the period never earned.
      value: formatInrCompact(o.collections),
      icon: HandCoins,
      accent: MODULE_COLORS.ar,
      // More collected is better, so an increase shows green.
      change: compare(model, o.collections, p.collections),
      footnote: "Collected in this period",
      onClick: moduleOpener("ar"),
      actionLabel: "Open Accounts Receivable dashboard",
    }),
    kpi(["ap"], {
      title: "Total Payables",
      // What actually left the business for vendors in the selected period,
      // not the closing balance: the balance is a single moment and reads as
      // zero whenever payables happen to be settled, which tells nobody what
      // the period cost. The balance is still on the card, in the footnote.
      value: formatInrCompact(o.vendorPayments),
      icon: FileText,
      accent: MODULE_COLORS.ap,
      // Like for like against the same figure one period back - last month on
      // Monthly, last financial year on Yearly - because overallPrev is built
      // from the comparison period each service was asked for.
      change: compare(model, o.vendorPayments, p.vendorPayments, { goodWhenUp: false }),
      footnote: `${formatInrCompact(o.totalPayables)} still outstanding`,
      onClick: moduleOpener("ap"),
      actionLabel: "Open Accounts Payable dashboard",
    }),
    kpi(["exp"], {
      title: "Total Expenses",
      value: formatInrCompact(o.totalExpenses),
      icon: Receipt,
      accent: MODULE_COLORS.exp,
      change: compare(model, o.totalExpenses, p.totalExpenses, { goodWhenUp: false }),
      onClick: moduleOpener("exp"),
      actionLabel: "Open Expense Management dashboard",
    }),
    // Pending Approvals KPI - hidden for now; the same counts are in each
    // module's "Awaiting approval" / "In review" stage below.
    // {
    //   title: "Pending Approvals",
    //   value: count(o.pendingApprovals),
    //   icon: ClipboardCheck,
    //   accent: "#b45309",
    //   change: compare(model, o.pendingApprovals, p.pendingApprovals, { goodWhenUp: false, format: count }),
    // },
    kpi(["ar", "ap", "exp"], {
      title: "Net Cash Flow",
      value: formatInrCompact(o.netCashFlow, { signed: true }),
      icon: IndianRupee,
      accent: NET_COLOR,
      change: {
        ...compare(model, o.netCashFlow, p.netCashFlow, {
          format: (v) => formatInrCompact(v, { signed: true }),
        }),
        // Green while more money comes in than goes out; red once it turns negative.
        tone: o.netCashFlow >= 0 ? "good" : "bad",
      },
      onClick: () => ctx.scrollTo("health"),
      actionLabel: "Show the cash position",
    }),
  ];

  return (
    <div className="space-y-5">
      <section aria-label="Overall financial summary">
        <KpiGrid count={kpis.length}>
          {kpis.map((k) => (
            <KpiCard key={k.title} {...k} loading={ctx.loading} />
          ))}
        </KpiGrid>
      </section>



      <section id="modules" aria-label="Module overview" className="scroll-mt-4">
        <div className="mb-3">
          <h2 className="text-base font-semibold text-slate-900">Module flow</h2>
          <p className="text-xs text-slate-500">
            {flowOpen
              ? "Where the money is at each step this period · click a stage with an arrow to see those items"
              : "Outstanding and overdue across the three modules · open a module's arrow to see every stage and amount"}
          </p>
        </div>
        <Panel cols="lg:grid-cols-3">
          <ModuleFlow
            module="ar"
            failure={failureOf("ar")}
            title="Accounts Receivable"
            open={flowOpen}
            onToggle={toggleFlow}
            stepsId={MODULE_FLOW_PANELS[0]}
            icon={HandCoins}
            onOpen={moduleOpener("ar")}
            headline={{
              label: "Outstanding",
              amount: ar.outstanding,
              info: "Money customers still have to pay us. This includes the overdue amount.",
              side: {
                label: "Overdue",
                value: formatInrCompact(ar.overdue),
                tone: ar.overdue > 0 ? "late" : "plain",
                info: "Money customers should have paid by now, but have not. Follow up with them.",
              },
            }}
            steps={[
              { label: "Awaiting approval", amount: ar.pendingAmount, sub: plural(ar.pendingCount, "invoice"), icon: ClipboardCheck, tone: "waiting", onClick: ar.pendingCount ? moduleOpener("ar") : undefined, actionLabel: "Review" },
              { label: "Invoiced", amount: ar.invoiced, sub: plural(ar.invoiceCount, "invoice"), icon: FileText, tone: "progress" },
              { label: "Not yet due", amount: ar.outstanding - ar.overdue, sub: "Within terms", icon: Clock, tone: "progress" },
              { label: "Overdue", amount: ar.overdue, sub: plural(ar.overdueCount, "invoice"), icon: AlertTriangle, tone: ar.overdue > 0 ? "late" : "closed", onClick: ar.overdueCount ? moduleOpener("ar") : undefined, actionLabel: "Follow up" },
              { label: "Collected", amount: ar.collected, sub: `${percent(ar.collectionRate)} collection rate`, icon: CheckCircle2, tone: "done" },
            ]}
          />
          <ModuleFlow
            module="ap"
            failure={failureOf("ap")}
            title="Accounts Payable"
            open={flowOpen}
            onToggle={toggleFlow}
            stepsId={MODULE_FLOW_PANELS[1]}
            icon={FileText}
            onOpen={moduleOpener("ap")}
            headline={{
              label: "Outstanding",
              amount: ap.outstanding,
              info: "Money we still have to pay our vendors. This includes the overdue amount.",
              side: {
                label: "Overdue",
                value: formatInrCompact(ap.overdue),
                tone: ap.overdue > 0 ? "late" : "plain",
                info: "Bills we should have paid by now, but have not. Pay these first.",
              },
            }}
            steps={[
              { label: "In review", amount: ap.pendingAmount, sub: plural(ap.pendingCount, "bill"), icon: ClipboardCheck, tone: "waiting", onClick: ap.pendingCount ? moduleOpener("ap") : undefined, actionLabel: "Review" },
              { label: "Billed", amount: ap.billed, sub: plural(ap.billedCount, "bill"), icon: FileText, tone: "progress" },
              { label: "Ready to pay", amount: ap.readyAmount, sub: plural(ap.readyCount, "bill"), icon: CalendarClock, tone: "progress", onClick: queues.upcoming.length ? moduleOpener("ap") : undefined, actionLabel: "Plan payments" },
              { label: "Overdue", amount: ap.overdue, sub: plural(ap.overdueCount, "bill"), icon: AlertTriangle, tone: ap.overdue > 0 ? "late" : "closed", onClick: ap.overdueCount ? moduleOpener("ap") : undefined, actionLabel: "Pay now" },
              { label: "Paid", amount: ap.paid, sub: "This period", icon: CheckCircle2, tone: "done" },
            ]}
          />
          <ModuleFlow
            module="exp"
            failure={failureOf("exp")}
            title="Expense Management"
            open={flowOpen}
            onToggle={toggleFlow}
            stepsId={MODULE_FLOW_PANELS[2]}
            icon={Receipt}
            onOpen={moduleOpener("exp")}
            headline={{ label: "Claimed", amount: exp.total, side: { label: "Claims", value: exp.claimCount.toLocaleString("en-IN"), tone: "plain" } }}
            steps={[
              { label: "Pending approval", amount: exp.pending, sub: plural(exp.pendingClaimCount, "claim"), icon: ClipboardCheck, tone: "waiting", onClick: exp.pendingClaimCount ? moduleOpener("exp") : undefined, actionLabel: "Review" },
              { label: "Approved", amount: exp.approved, sub: plural(exp.approvedCount, "claim"), icon: BadgeCheck, tone: "progress" },
              { label: "To reimburse", amount: exp.awaitingReimbursement, sub: plural(exp.awaitingCount, "claim"), icon: Wallet, tone: exp.awaitingCount ? "waiting" : "closed", onClick: exp.awaitingCount ? moduleOpener("exp") : undefined, actionLabel: "Pay out" },
              { label: "Reimbursed", amount: exp.reimbursed, sub: plural(exp.reimbursedCount, "claim"), icon: CheckCircle2, tone: "done" },
              { label: "Rejected", amount: exp.rejected, sub: `${plural(exp.rejectedCount, "claim")} · not paid`, icon: XCircle, tone: "closed" },
            ]}
          />
        </Panel>
      </section>

      <CorporateCardFlow range={ctx.filters.range} onOpen={ctx.canOpenModule("exp") ? () => ctx.openModule("exp") : undefined} />

      <section id="health" aria-label="Financial health" className="scroll-mt-4">
        <Panel cols="xl:grid-cols-3">
          <div className="min-w-0 bg-white xl:col-span-2">
            <CashPosition
              monthly={model.monthly}
              overall={o}
              overallPrev={p}
              hasComparison={model.hasComparison}
              has={(...m) => model.has(...m)}
              missing={(...m) => model.missing(...m)}
            />
          </div>
          <NeedsAttention
            queues={queues}
            departments={model.departments}
            onModule={moduleOpener}
            onBudget={() => ctx.scrollTo("insights")}
            missing={labelsOf("ar", "ap", "exp")}
          />
        </Panel>
      </section>

      <section
        id="performance"
        aria-label="Financial performance"
        className="scroll-mt-4"
      >
        <Panel cols="xl:grid-cols-3">
          <FinanceSectionCard
            className="xl:col-span-2"
            title="Monthly activity"
            subtitle={
              monthlySeries.length === 3
                ? "Invoiced to customers, billed by vendors and claimed as expenses"
                : `Only the modules that answered are plotted · ${labelsOf("ar", "ap", "exp").join(" and ")} not included`
            }
            action={
              <ChartLegend items={monthlySeries.map((x) => ({ label: x.name, color: x.color }))} />
            }
          >
            {monthlySeries.length ? (
              <MonthlyBarChart
                data={model.monthly}
                ariaLabel="Monthly amounts invoiced to customers, billed by vendors and claimed as expenses"
                series={monthlySeries}
              />
            ) : (
              <Unavailable modules={labelsOf("ar", "ap", "exp")} />
            )}
          </FinanceSectionCard>

          <SpendingByCategory spending={model.spending} missing={labelsOf("ap", "exp")} />
        </Panel>
      </section>

      <section id="insights" aria-label="Spending & top balances" className="scroll-mt-4">
        <Panel cols="lg:grid-cols-2">
          <DepartmentBudgets
            departments={ctx.allDepartments ?? model.departments}
            selected={ctx.filters.department}
            onSelect={(d) => ctx.filters.setDepartment(d === ctx.filters.department ? "all" : d)}
            action={ctx.canOpenModule("exp") ? <TextButton onClick={() => ctx.openModule("exp")}>Open Expenses →</TextButton> : null}
            missing={labelsOf("exp")}
          />
          <TopBalances customers={model.customers} onCustomer={ctx.filters.setCustomer} missing={labelsOf("ar")} />
        </Panel>
      </section>
    </div>
  );
}

import { useState } from "react";
import {
  ArrowRight,
  BarChart3,
  ClipboardCheck,
  FileText,
  HandCoins,
  DollarSign,
  Receipt,
} from "lucide-react";
import SegmentedControl from "../../../../components/ui/SegmentedControl";
import FinanceSectionCard from "../components/SectionCard";
import KpiCard, { KpiGrid } from "../components/KpiCard";
import {
  BRAND,
  BUDGET_MARK,
  BUDGET_STATUS,
  BUDGET_TRACK,
  BudgetBulletChart,
  CashFlowChart,
  ChartLegend,
  DonutChart,
  MonthlyBarChart,
  RankedBarChart,
} from "../components/charts";
import { MODULE_COLORS, NEUTRAL, TextButton } from "../components/primitives";
import { formatUsdCompact } from "../utils/currency";
import PendingActions from "./PendingActions";
import FinancialHealth from "./FinancialHealth";
import { compare, count, percent } from "./shared";

const NET_COLOR = "#0f172a";

/** Shared slice colours: the module's own colour for the headline figure, then paid / open / overdue. */
const SLICE = {
  paid: "#10b981",
  open: "#f59e0b",
  overdue: "#dc2626",
  neutral: NEUTRAL,
};

/**
 * total — the module's headline figure, the same amount as its KPI card.
 * ring  — the figures drawn as slices, in the same colours as the list beside it.
 */
function ModuleSummary({ module, title, total, ring, metrics, onOpen }) {
  // Legend %: each slice's share of the ring (the slices overlap, so they don't sum to `total`).
  const ringSum = ring.reduce((sum, m) => sum + m.amount, 0);
  const share = (v) => (ringSum ? Math.round((v / ringSum) * 100) : 0);
  return (
    <section
      className="flex min-w-0 flex-col py-3 first:pt-0 last:pb-0 lg:px-4 lg:py-0 lg:first:pl-0 lg:last:pr-0"
      aria-label={`${title} summary`}
    >
      <div className="mb-2 flex items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 font-heading text-sm font-semibold text-slate-900">
          <span
            className="h-4 w-1 rounded-full"
            style={{ backgroundColor: MODULE_COLORS[module] }}
            aria-hidden="true"
          />
          {title}
        </h3>
        {onOpen && (
          <TextButton onClick={onOpen}>
            Open module{" "}
            <ArrowRight className="ml-0.5 inline h-3 w-3" aria-hidden="true" />
          </TextButton>
        )}
      </div>
      <div className="flex items-center gap-3">
        <DonutChart
          size={104}
          centerValue={formatUsdCompact(total)}
          segments={ring.map((m) => ({
            label: m.label,
            value: m.amount,
            color: m.color,
          }))}
          ariaLabel={`${title}: total ${formatUsdCompact(total)} — ${ring.map((m) => `${m.label} ${formatUsdCompact(m.amount)}`).join(", ")}`}
        />
        <dl className="grid min-w-0 flex-1 grid-cols-2 gap-x-3 gap-y-1.5">
          {metrics.map((m) => (
            <div key={m.label} className="min-w-0">
              <dt className="flex items-center gap-1.5 truncate text-[11px] font-medium text-slate-500">
                <span
                  className="h-2 w-2 shrink-0 rounded-[2px]"
                  style={{ backgroundColor: m.color }}
                  aria-hidden="true"
                />
                {m.label}
              </dt>
              <dd
                className={`font-heading text-sm font-semibold tabular-nums ${m.alert ? "text-red-600" : "text-slate-900"}`}
              >
                {formatUsdCompact(m.amount)}
              </dd>
            </div>
          ))}
        </dl>
      </div>
      <div className="mt-auto border-t border-slate-100 pt-1.5">
        <ChartLegend
          items={ring.map((m) => ({
            label: `${m.label} ${share(m.amount)}%`,
            color: m.color,
          }))}
        />
      </div>
    </section>
  );
}

export default function AllModulesView({ model, ctx }) {
  const { overall: o, overallPrev: p, ar, ap, exp } = model;
  const [partyView, setPartyView] = useState("customers");

  const moduleOpener = (key) =>
    ctx.canOpenModule(key) ? () => ctx.openModule(key) : undefined;

  const kpis = [
    {
      title: "Total Receivables",
      value: formatUsdCompact(o.totalReceivables),
      icon: HandCoins,
      accent: MODULE_COLORS.ar,
      // More owed to us reads as growth: an increase shows green.
      change: compare(model, o.totalReceivables, p.totalReceivables),
      onClick: moduleOpener("ar"),
      actionLabel: "Open Accounts Receivable dashboard",
    },
    {
      title: "Total Payables",
      value: formatUsdCompact(o.totalPayables),
      icon: FileText,
      accent: MODULE_COLORS.ap,
      change: compare(model, o.totalPayables, p.totalPayables, {
        goodWhenUp: false,
      }),
      onClick: moduleOpener("ap"),
      actionLabel: "Open Accounts Payable dashboard",
    },
    {
      title: "Total Expenses",
      value: formatUsdCompact(o.totalExpenses),
      icon: Receipt,
      accent: MODULE_COLORS.exp,
      change: compare(model, o.totalExpenses, p.totalExpenses, {
        goodWhenUp: false,
      }),
      onClick: moduleOpener("exp"),
      actionLabel: "Open Expense Management dashboard",
    },
    {
      title: "Pending Approvals",
      value: count(o.pendingApprovals),
      icon: ClipboardCheck,
      change: compare(model, o.pendingApprovals, p.pendingApprovals, {
        goodWhenUp: false,
        format: count,
      }),
      onClick: moduleOpener("ap"),
      actionLabel: "Open Accounts Payable dashboard",
    },
    {
      title: "Net Cash Flow",
      value: formatUsdCompact(o.netCashFlow, { signed: true }),
      icon: DollarSign,
      change: {
        ...compare(model, o.netCashFlow, p.netCashFlow, {
          format: (v) => formatUsdCompact(v, { signed: true }),
        }),
        // Green while more money comes in than goes out; red once it turns negative.
        tone: o.netCashFlow >= 0 ? "good" : "bad",
      },
      onClick: moduleOpener("ar"),
      actionLabel: "Open Accounts Receivable dashboard",
    },
  ];

  // Shortcut tiles; a tile is hidden when the user's roles can't open its page.
  const quickActions = [
    {
      id: "ap",
      label: "Open Accounts Payable",
      Icon: FileText,
      onClick: moduleOpener("ap"),
      primary: true,
    },
    {
      id: "ar",
      label: "Review Receivables",
      Icon: HandCoins,
      onClick: moduleOpener("ar"),
    },
    {
      id: "exp",
      label: "Review Expenses",
      Icon: Receipt,
      onClick: moduleOpener("exp"),
    },
    {
      id: "reports",
      label: "Financial Reports",
      Icon: BarChart3,
      onClick: ctx.openReports,
    },
  ];

  const partyRows =
    partyView === "customers"
      ? [...model.customers]
          .sort((a, b) => b.outstanding - a.outstanding)
          .map((c) => ({ ...c, label: c.name }))
      : [...model.vendors]
          .sort((a, b) => b.outstanding - a.outstanding)
          .map((v) => ({ ...v, label: v.name }));
  const partyColor = BRAND;
  const OVERDUE_SOFT = "#f87171";

  return (
    <div className="space-y-6">
      <section aria-label="Overall financial summary">
        <KpiGrid count={kpis.length}>
          {kpis.map((k, i) => (
            <KpiCard key={k.title} {...k} bar={i % 2 ? "red" : "navy"} loading={ctx.loading} />
          ))}
        </KpiGrid>
      </section>

      <section
        id="modules"
        aria-label="Module overview"
        className="scroll-mt-4"
      >
        <FinanceSectionCard
          title="Module overview"
          subtitle="Select a module to open its dashboard"
        >
          <div className="grid grid-cols-1 divide-y divide-slate-200 lg:grid-cols-3 lg:divide-x lg:divide-y-0">
            <ModuleSummary
              module="ar"
              title="Accounts Receivable"
              onOpen={moduleOpener("ar")}
              total={ar.outstanding}
              ring={[
                { label: "Invoiced", amount: ar.invoiced, color: MODULE_COLORS.ar },
                { label: "Collected", amount: ar.collected, color: SLICE.paid },
                { label: "Not yet due", amount: ar.outstanding - ar.overdue, color: SLICE.open },
                { label: "Overdue", amount: ar.overdue, color: SLICE.overdue },
              ]}
              metrics={[
                {
                  label: "Invoiced",
                  amount: ar.invoiced,
                  color: MODULE_COLORS.ar,
                },
                { label: "Collected", amount: ar.collected, color: SLICE.paid },
                {
                  label: "Not yet due",
                  amount: ar.outstanding - ar.overdue,
                  color: SLICE.open,
                },
                {
                  label: "Overdue",
                  amount: ar.overdue,
                  color: SLICE.overdue,
                  alert: ar.overdue > 0,
                },
              ]}
            />
            <ModuleSummary
              module="ap"
              title="Accounts Payable"
              onOpen={moduleOpener("ap")}
              total={ap.outstanding}
              ring={[
                { label: "Billed", amount: ap.billed, color: MODULE_COLORS.ap },
                { label: "Paid", amount: ap.paid, color: SLICE.paid },
                { label: "Not yet due", amount: ap.outstanding - ap.overdue, color: SLICE.open },
                { label: "Overdue", amount: ap.overdue, color: SLICE.overdue },
              ]}
              metrics={[
                { label: "Billed", amount: ap.billed, color: MODULE_COLORS.ap },
                { label: "Paid", amount: ap.paid, color: SLICE.paid },
                {
                  label: "Not yet due",
                  amount: ap.outstanding - ap.overdue,
                  color: SLICE.open,
                },
                {
                  label: "Overdue",
                  amount: ap.overdue,
                  color: SLICE.overdue,
                  alert: ap.overdue > 0,
                },
              ]}
            />
            <ModuleSummary
              module="exp"
              title="Expense Management"
              onOpen={moduleOpener("exp")}
              total={exp.total}
              ring={[
                { label: "Approved", amount: exp.approved, color: SLICE.paid },
                { label: "Pending", amount: exp.pending, color: SLICE.open },
                { label: "Awaiting reimbursement", amount: exp.awaitingReimbursement, color: SLICE.neutral },
              ]}
              metrics={[
                {
                  label: "Total expenses",
                  amount: exp.total,
                  color: MODULE_COLORS.exp,
                },
                { label: "Approved", amount: exp.approved, color: SLICE.paid },
                { label: "Pending", amount: exp.pending, color: SLICE.open },
                {
                  label: "Awaiting reimbursement",
                  amount: exp.awaitingReimbursement,
                  color: SLICE.neutral,
                },
              ]}
            />
          </div>
        </FinanceSectionCard>
      </section>

      <section
        id="performance"
        aria-label="Financial performance"
        className="scroll-mt-4"
      >
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          <FinanceSectionCard
            title="Receivables vs Payables vs Expenses"
            subtitle="Amounts invoiced to customers, billed by vendors and claimed as expenses, by month"
            action={
              <ChartLegend
                items={[
                  { label: "Invoiced (AR)", color: MODULE_COLORS.ar },
                  { label: "Billed (AP)", color: MODULE_COLORS.ap },
                  { label: "Expenses", color: MODULE_COLORS.exp },
                ]}
              />
            }
          >
            <MonthlyBarChart
              data={model.monthly}
              ariaLabel="Monthly amounts invoiced to customers, billed by vendors and claimed as expenses"
              series={[
                {
                  key: "invoiced",
                  name: "Invoiced (AR)",
                  color: MODULE_COLORS.ar,
                },
                { key: "billed", name: "Billed (AP)", color: MODULE_COLORS.ap },
                { key: "expenses", name: "Expenses", color: MODULE_COLORS.exp },
              ]}
            />
          </FinanceSectionCard>

          <FinanceSectionCard
            title="Cash flow overview"
            subtitle="Money received from customers vs paid to vendors and employees, by month"
            action={
              <ChartLegend
                items={[
                  {
                    label: "Collections",
                    color: MODULE_COLORS.ar,
                    type: "line",
                  },
                  { label: "Payments", color: MODULE_COLORS.ap, type: "line" },
                  { label: "Net cash flow", color: NET_COLOR, type: "line" },
                ]}
              />
            }
          >
            <CashFlowChart
              data={model.monthly}
              colors={{
                inflow: MODULE_COLORS.ar,
                outflow: MODULE_COLORS.ap,
                net: NET_COLOR,
              }}
            />
          </FinanceSectionCard>
        </div>
      </section>

      <section
        id="insights"
        aria-label="Spending & top balances"
        className="scroll-mt-4"
      >
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <FinanceSectionCard
            title="Department spending vs budget"
            subtitle="Bar = spent · grey track = budget · excl. rejected claims · click to filter"
            action={
              ctx.canOpenModule("exp") ? (
                <TextButton onClick={() => ctx.openModule("exp")}>
                  Open Expense Management →
                </TextButton>
              ) : null
            }
          >
            <div className="mb-2">
              <ChartLegend
                items={[
                  {
                    label: BUDGET_STATUS.ok.label,
                    color: BUDGET_STATUS.ok.color,
                  },
                  {
                    label: BUDGET_STATUS.near.label,
                    color: BUDGET_STATUS.near.color,
                  },
                  {
                    label: BUDGET_STATUS.over.label,
                    color: BUDGET_STATUS.over.color,
                  },
                  { label: "Budget", color: BUDGET_TRACK },
                  { label: "Budget line", color: BUDGET_MARK, type: "line" },
                ]}
              />
            </div>
            <BudgetBulletChart
              rows={model.departments}
              onRowClick={(r) => ctx.filters.setDepartment(r.department)}
            />
          </FinanceSectionCard>
          <FinanceSectionCard
            title={
              partyView === "customers"
                ? "Top customers by outstanding"
                : "Top vendors by outstanding"
            }
            subtitle="Click a name to filter the dashboard"
            action={
              <SegmentedControl
                label="Customer or vendor"
                value={partyView}
                onChange={setPartyView}
                options={[
                  { key: "customers", label: "Customers" },
                  { key: "vendors", label: "Vendors" },
                ]}
              />
            }
          >
            <div className="mb-2">
              <ChartLegend
                items={[
                  { label: "Not yet due", color: partyColor },
                  { label: "Overdue", color: OVERDUE_SOFT },
                ]}
              />
            </div>
            <RankedBarChart
              rows={partyRows}
              ariaLabel={
                partyView === "customers"
                  ? "Customers ranked by outstanding amount"
                  : "Vendors ranked by outstanding amount"
              }
              valueOf={(r) => r.outstanding}
              segments={[
                { key: "current", label: "Not yet due", color: partyColor },
                { key: "overdue", label: "Overdue", color: OVERDUE_SOFT },
              ]}
              rowActionLabel="Filter dashboard"
              onRowClick={(r) =>
                partyView === "customers"
                  ? ctx.filters.setCustomer(r.id)
                  : ctx.filters.setVendor(r.id)
              }
            />
          </FinanceSectionCard>
        </div>
      </section>

      <section
        id="health"
        aria-label="Financial health"
        className="scroll-mt-4"
      >
        <FinancialHealth quickActions={quickActions} spending={model.spending} />
      </section>

      <section
        id="pending-actions"
        aria-label="Pending actions & activity"
        className="scroll-mt-4"
      >
        <PendingActions
          queues={model.queues}
          tab={ctx.queueTab}
          onTabChange={ctx.setQueueTab}
          onOpen={ctx.openRow}
        />
      </section>
    </div>
  );
}

/**
 * Composes the Financial Overview dashboard's model for one filter state.
 *
 * Definitions, whichever module a figure comes from:
 *
 *   Flow metrics (invoiced, collected, billed, paid, expenses) sum the records
 *   dated inside the selected range.
 *   Balance metrics (outstanding, overdue, ageing, pending approvals) are a
 *   snapshot at the END of the selected range.
 *   Action queues (approvals, overdue, upcoming, reimbursements) are live: as of
 *   today, independent of the selected range.
 *
 * Where each module's numbers come from:
 *
 *   Expenses           the Expense Management Service, adapted by
 *                      ./expenseAdapter.js and passed in as `expense`.
 *   Accounts Payable   GET /dashboard/finance-overview/ap, adapted by
 *                      ./apAdapter.js and passed in as `ap`.
 *   Accounts Receivable  GET /api/v1/finance-overview/ar, adapted by
 *                      ./arAdapter.js and passed in as `ar`.
 *
 * Every module is live, so this file only merges and reconciles; it does not
 * recompute. The arithmetic left here is the cross-module lines no single
 * service can own: cash flow, spending by category and the merged action
 * queues.
 */
import { trendMonths } from "./periods";

const sum = (list, pick) => list.reduce((s, x) => s + pick(x), 0);

export function pctChange(current, previous) {
  if (!previous) return null;
  return ((current - previous) / Math.abs(previous)) * 100;
}

// ---------------------------------------------------------------------------
// Filtering
// ---------------------------------------------------------------------------
/**
 * "No filter" for the customer, vendor and department selects. Each module's
 * service applies its own filter, so nothing is filtered in this file.
 */
export const ALL = "all";

// ---------------------------------------------------------------------------
// Ageing buckets
// ---------------------------------------------------------------------------
/**
 * The shared ageing bands. Both AR and AP compute their own split server-side;
 * this list fixes the order and wording the chart and legend use, so the two
 * modules' breakdowns line up on screen.
 */
export const AGEING_BUCKETS = [
  { key: "current", label: "Not due", title: "Not yet due" },
  { key: "d30", label: "1-30", title: "1-30 days past due" },
  { key: "d60", label: "31-60", title: "31-60 days past due" },
  { key: "d90", label: "61-90", title: "61-90 days past due" },
  { key: "d90p", label: "90+", title: "More than 90 days past due" },
];

// ---------------------------------------------------------------------------
// Cross-module roll-ups
// ---------------------------------------------------------------------------
function overallMetrics(ar, ap, exp) {
  const paymentsMade = ap.paid + exp.reimbursedCash;
  return {
    totalReceivables: ar.outstanding,
    totalPayables: ap.outstanding,
    totalExpenses: exp.total,
    collections: ar.collected,
    paymentsMade,
    vendorPayments: ap.paid,
    reimbursementsPaid: exp.reimbursedCash,
    pendingApprovals: ar.pendingCount + ap.pendingCount + exp.pendingCount,
    pendingApprovalsAmount: ar.pendingAmount + ap.pendingAmount + exp.pendingAmount,
    overdueReceivables: ar.overdue,
    overduePayables: ap.overdue,
    netCashFlow: ar.collected - paymentsMade,
  };
}

// ---------------------------------------------------------------------------
// Series & breakdowns
// ---------------------------------------------------------------------------
/**
 * Month by month cash in and out. AP's and Expenses' series come from their
 * services, looked up by the month's first day - the same key trendMonths()
 * builds. A month a service did not return (each only goes back as far as it
 * was asked to) counts as zero, so the three stacked series stay aligned.
 */
function monthlySeries(range, ar, ap, expense) {
  return trendMonths(range).map((m) => {
    const arMonth = ar.monthlyByMonth[m.key] ?? { invoiced: 0, collected: 0 };
    const apMonth = ap.monthlyByMonth[m.key] ?? { billed: 0, paid: 0 };
    const exp = expense.monthly.get(m.key) ?? { approved: 0, pending: 0, reimbursedCash: 0 };
    const outflow = apMonth.paid + exp.reimbursedCash;
    return {
      key: m.key,
      label: m.partial ? `${m.label}*` : m.label,
      selected: m.selected,
      partial: m.partial,
      invoiced: arMonth.invoiced,
      collected: arMonth.collected,
      billed: apMonth.billed,
      paid: apMonth.paid,
      expenses: exp.approved + exp.pending,
      expApproved: exp.approved,
      expPending: exp.pending,
      inflow: arMonth.collected,
      outflow,
      vendorPayments: apMonth.paid,
      reimbursements: exp.reimbursedCash,
      net: arMonth.collected - outflow,
    };
  });
}

/**
 * Where the money goes: vendor bills by purchase category (from AP) plus
 * employee claims by expense category (from XMS), for the selected period.
 * Returns the top `top` categories and an "Other" row for the rest. A category
 * both modules spend on (Travel, say) becomes one row carrying both sources,
 * which is why this roll-up lives here and not in either service.
 */
function spendingByCategory(ap, expense, top = 5) {
  const totals = new Map();
  const add = (name, source, amount) => {
    const row = totals.get(name) ?? { name, amount: 0, sources: new Set() };
    row.amount += amount;
    row.sources.add(source);
    totals.set(name, row);
  };
  for (const c of ap.spendByCategory) add(c.name, "Vendor bills", c.amount);
  for (const c of expense.categories) add(c.name, "Employee expenses", c.amount);
  const rows = [...totals.values()]
    .map((r) => ({ name: r.name, amount: r.amount, sources: [...r.sources] }))
    .sort((a, b) => b.amount - a.amount);
  const total = sum(rows, (r) => r.amount);
  const shown = rows.slice(0, top);
  const rest = rows.slice(top);
  if (rest.length) shown.push({ name: "Other", amount: sum(rest, (r) => r.amount), sources: [], other: true, count: rest.length });
  return { total, categories: shown };
}

// ---------------------------------------------------------------------------
// Table rows & live action queues
// ---------------------------------------------------------------------------
/**
 * One to-do list across all three modules. Every queue arrives ready made from
 * its own service, live as of server time; this only merges them, which is
 * what "Needs attention" counts.
 */
function actionQueues(ar, ap, expense) {
  const approvals = [
    ...ar.queues.approvals,
    ...ap.queues.approvals,
    ...expense.queues.approvals,
  ];
  const overdue = [
    ...ar.queues.overdue,
    ...ap.queues.overdue,
  ];
  return {
    approvals,
    overdue,
    // Only AP has payments scheduled ahead; XMS reimbursements are their own queue.
    upcoming: ap.queues.upcoming,
    reimbursements: expense.queues.reimbursements,
  };
}

// ---------------------------------------------------------------------------
// Public entry point
// ---------------------------------------------------------------------------
/**
 * Everything the dashboard renders for one filter state.
 *
 * Each module's figures arrive already computed for this period and filter
 * state, so nothing here re-derives them; the three are merged, and only the
 * cross-module lines are worked out.
 *
 * @param range     { start, end } selected range
 * @param prevRange { start, end } comparison range
 * @param ar        the adapted AR payload (./arAdapter.js)
 * @param ap        the adapted AP payload (./apAdapter.js)
 * @param expense   the adapted XMS payload (./expenseAdapter.js)
 */
export function buildOverviewModel({ range, prevRange, ar, ap, expense }) {
  const arMetrics = ar.metrics;
  const exp = expense.metrics;
  const prev = {
    ar: ar.prevMetrics ?? ar.metrics,
    ap: ap.prevMetrics ?? ap.metrics,
    exp: expense.prevMetrics ?? expense.metrics,
  };
  const overall = overallMetrics(arMetrics, ap.metrics, exp);
  const overallPrev = overallMetrics(prev.ar, prev.ap, prev.exp);

  return {
    range,
    prevRange,
    // Every module returns its comparison period, so a comparison is always
    // available; it is the services that decide whether they have the history.
    hasComparison: !!(ar.prevMetrics || ap.prevMetrics || expense.prevMetrics),
    overall,
    overallPrev,
    ar: arMetrics,
    ap: ap.metrics,
    exp,
    prev,
    currency: ar.currency ?? ap.currency,
    currencyNote: ap.currencyNote,
    // AR reports in one currency only and says what that leaves out.
    arNotes: ar.notes ?? [],
    monthly: monthlySeries(range, ar, ap, expense),
    customers: ar.customers,
    vendors: ap.vendors,
    departments: expense.departments,
    spending: spendingByCategory(ap, expense),
    queues: actionQueues(ar, ap, expense),
  };
}

/**
 * Every department's spend vs budget. XMS returns these unfiltered by
 * department, so the budget card keeps listing all of them while one is
 * selected.
 */
export function departmentsForBudgetCard(expense) {
  return expense.departments;
}

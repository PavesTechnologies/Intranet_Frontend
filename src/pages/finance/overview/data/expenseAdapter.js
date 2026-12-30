/**
 * Turns the Expense Management Service's Financial Overview payloads into the shapes
 * ./overviewSelectors.js already composes the page from.
 *
 * XMS does the aggregating now: the page no longer derives expense figures from raw claims, so
 * these are field renames and a couple of joins, never new arithmetic. Everything is already in
 * base currency (INR) for the selected period and department.
 */
import { diffDays } from "./periods";

const num = (v) => (typeof v === "number" ? v : Number(v ?? 0) || 0);

/** One period's metrics, keyed exactly as the page's own expenseMetrics() was. */
export function adaptMetrics(m) {
  if (!m) return emptyMetrics();
  return {
    total: num(m.total),
    claimCount: num(m.claimCount),
    approved: num(m.approved),
    approvedCount: num(m.approvedCount),
    pending: num(m.pending),
    pendingClaimCount: num(m.pendingClaimCount),
    rejected: num(m.rejected),
    rejectedCount: num(m.rejectedCount),
    reimbursed: num(m.reimbursed),
    reimbursedCount: num(m.reimbursedCount),
    awaitingReimbursement: num(m.awaitingReimbursement),
    awaitingCount: num(m.awaitingCount),
    reimbursedCash: num(m.reimbursedCash),
    pendingCount: num(m.pendingCount),
    pendingAmount: num(m.pendingAmount),
    violations: num(m.violations),
  };
}

export function emptyMetrics() {
  return {
    total: 0, claimCount: 0, approved: 0, approvedCount: 0, pending: 0, pendingClaimCount: 0,
    rejected: 0, rejectedCount: 0, reimbursed: 0, reimbursedCount: 0, awaitingReimbursement: 0,
    awaitingCount: 0, reimbursedCash: 0, pendingCount: 0, pendingAmount: 0, violations: 0,
  };
}

/** Monthly trend keyed by the first day of the month, which is how trendMonths() keys its points. */
export function adaptMonthly(monthly = []) {
  const byMonth = new Map();
  for (const m of monthly) {
    if (!m?.period) continue;
    byMonth.set(`${m.period}-01`, {
      approved: num(m.approved),
      pending: num(m.pending),
      reimbursedCash: num(m.reimbursedCash),
    });
  }
  return byMonth;
}

/** Spend by expense category, for the "where the money goes" bar. */
export function adaptCategories(categories = []) {
  return categories.map((c) => ({ name: c.categoryName ?? "Uncategorized", amount: num(c.amount) }));
}

/**
 * Department budget rows: the budget comes from the cost-center budgets, what was actually spent
 * from the same period's claims (the departments endpoint), so the card's two bars are comparable.
 * A department appears when it has a budget, claims in the period, or both.
 */
export function adaptDepartmentBudgets(budgets = [], departments = []) {
  const rows = new Map();
  const rowFor = (name) => {
    if (!rows.has(name)) rows.set(name, { department: name, actual: 0, claims: 0, budget: 0, usedPct: 0 });
    return rows.get(name);
  };
  for (const b of budgets) {
    const row = rowFor(b.departmentName ?? "Unassigned");
    row.budget += num(b.budgetAmount);
  }
  for (const d of departments) {
    const row = rowFor(d.departmentName ?? "Unassigned");
    row.actual += num(d.totalAmount);
    row.claims += num(d.claimCount);
  }
  return [...rows.values()]
    .map((r) => ({ ...r, usedPct: r.budget ? (r.actual / r.budget) * 100 : 0 }))
    .filter((r) => r.budget || r.actual)
    .sort((a, b) => b.actual - a.actual);
}

/**
 * The attention list, split into the two queues the page keeps: claims waiting for a decision and
 * approved claims waiting to be paid. XMS marks which is which with `kind`.
 */
export function adaptQueues(attention = [], asOf) {
  const row = (a) => ({
    id: a.reportId,
    module: "exp",
    ref: a.reportNumber,
    party: a.employeeId,
    category: null,
    date: a.waitingSince ? a.waitingSince.slice(0, 10) : null,
    amount: num(a.amount),
    balance: a.kind === "Reimbursement" ? num(a.amount) : 0,
    status: a.status,
    currency: "INR",
    kind: a.kind,
    waitingSince: a.waitingSince ? a.waitingSince.slice(0, 10) : null,
    // XMS counts the age server-side; fall back to the page's own clock if it is missing.
    ageDays: a.ageDays ?? (a.waitingSince ? diffDays(asOf, a.waitingSince.slice(0, 10)) : 0),
    raw: a,
  });
  const rows = attention.map(row);
  return {
    approvals: rows.filter((r) => r.kind !== "Reimbursement"),
    reimbursements: rows.filter((r) => r.kind === "Reimbursement"),
  };
}

/**
 * The expense slice with nothing in it, for when XMS has not answered (yet, or
 * at all). The model is built from this so the other two modules can still
 * render; `available.exp` is what tells the page not to count these zeros.
 */
export function emptyExpenseOverview() {
  return {
    metrics: emptyMetrics(),
    prevMetrics: null,
    monthly: new Map(),
    categories: [],
    departments: [],
    queues: { approvals: [], reimbursements: [] },
  };
}

/** Everything buildOverviewModel() needs to render the expense slice from live XMS data. */
export function adaptExpenseOverview(payload, { departments = [], asOf } = {}) {
  if (!payload) return null;
  return {
    metrics: adaptMetrics(payload.current),
    prevMetrics: adaptMetrics(payload.previous),
    monthly: adaptMonthly(payload.monthly),
    categories: adaptCategories(payload.categories),
    departments: adaptDepartmentBudgets(payload.budgets, departments),
    queues: adaptQueues(payload.attention, asOf),
  };
}

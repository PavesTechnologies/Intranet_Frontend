import { describe, it, expect } from "vitest";
import { buildOverviewModel } from "./overviewSelectors";
import { adaptExpenseOverview } from "./expenseAdapter";
import { adaptApOverview } from "./apAdapter";
import { adaptArOverview } from "./arAdapter";
import { findPeriod, monthsBetween, previousRange } from "./periods";

const sum = (list, pick) => list.reduce((s, x) => s + pick(x), 0);

/**
 * A stand-in for the Expense Management Service's /xms/finance/overview/expenses payload, run
 * through the real adapter so the test covers the same path the page uses. The figures hold the
 * invariants XMS guarantees — the monthly points add up to the period totals, approved splits into
 * reimbursed + awaiting, and the attention rows match the pending/awaiting counts — which is what
 * the reconciliation assertions below check the selectors preserve.
 */
function fakeExpense(range) {
  const months = monthsBetween(range.start, range.end);
  const n = months.length;
  const monthly = months.map((m) => ({
    period: m.slice(0, 7),
    label: m.slice(5, 7),
    approved: 100000,
    pending: 50000,
    reimbursedCash: 60000,
  }));
  const attention = [
    { reportId: "r1", reportNumber: "EXP-1", employeeId: "E-1", status: "PENDING_APPROVAL", kind: "Manager approval", amount: 30000, waitingSince: "2026-11-02T09:00:00", ageDays: 5 },
    { reportId: "r2", reportNumber: "EXP-2", employeeId: "E-2", status: "PENDING_FINANCE_VERIFICATION", kind: "Finance verification", amount: 20000, waitingSince: "2026-11-04T09:00:00", ageDays: 3 },
    { reportId: "r3", reportNumber: "EXP-3", employeeId: "E-3", status: "APPROVED", kind: "Reimbursement", amount: 25000, waitingSince: "2026-11-05T09:00:00", ageDays: 2 },
  ];
  return adaptExpenseOverview(
    {
      current: {
        total: 150000 * n, claimCount: 9 * n,
        approved: 100000 * n, approvedCount: 6 * n,
        pending: 50000 * n, pendingClaimCount: 3 * n,
        rejected: 5000 * n, rejectedCount: n,
        reimbursed: 60000 * n, reimbursedCount: 4 * n,
        awaitingReimbursement: 40000 * n, awaitingCount: 1,
        reimbursedCash: 60000 * n,
        pendingAmount: 50000, pendingCount: 2,
        violations: 2,
      },
      previous: { total: 120000 * n, claimCount: 7 * n, approved: 80000 * n, pending: 40000 * n },
      monthly,
      categories: [
        { categoryName: "Travel", lineCount: 4, amount: 90000 * n },
        { categoryName: "Office Supplies", lineCount: 2, amount: 60000 * n },
      ],
      budgets: [
        { departmentUuid: "d-1", departmentName: "Engineering", fiscalYear: "2026-27", budgetAmount: 500000 },
        { departmentUuid: "d-2", departmentName: "Sales", fiscalYear: "2026-27", budgetAmount: 300000 },
      ],
      attention,
    },
    {
      departments: [
        { departmentUuid: "d-1", departmentName: "Engineering", claimCount: 5, totalAmount: 90000 * n },
        { departmentUuid: "d-2", departmentName: "Sales", claimCount: 4, totalAmount: 60000 * n },
      ],
      asOf: "2026-12-11",
    }
  );
}

/**
 * A stand-in for GET /dashboard/finance-overview/ap, run through the real adapter for the same
 * reason. It holds the invariants finance_overview_service.py guarantees and the page relies on:
 * the monthly points add up to the period totals, the ageing buckets add up to outstanding, the
 * vendor rows add up to outstanding, and (for a period ending today) the overdue queue matches
 * the overdue count.
 */
function fakeAp(range) {
  const months = monthsBetween(range.start, range.end);
  const n = months.length;
  const billedPerMonth = 400000;
  const paidPerMonth = 300000;
  const monthly = months.map((m) => ({
    month: m,
    billed: billedPerMonth.toFixed(2),
    paid: paidPerMonth.toFixed(2),
    selected: true,
    partial: false,
  }));

  const queueItem = (id, kind, amount, dueDate, status) => ({
    invoice_id: id,
    number: `AP-0000${id}`,
    vendor_id: 1,
    vendor: "CloudNest Hosting Pvt Ltd",
    department: "Engineering",
    category: "Cloud & Hosting",
    amount: amount.toFixed(2),
    balance: amount.toFixed(2),
    currency: "INR",
    invoice_date: "2026-11-01",
    received_date: "2026-11-02",
    due_date: dueDate,
    status,
    status_label: status,
    kind,
    waiting_since: dueDate,
    age_days: 10,
    exception: null,
  });

  return adaptApOverview({
    generated_at: "2026-12-11T00:00:00Z",
    as_of: "2026-12-11",
    period: { from_date: range.start, to_date: range.end },
    prev_period: null,
    filters: { vendor_id: null, department_id: null },
    currency: "INR",
    currency_note: null,
    metrics: {
      billed: (billedPerMonth * n).toFixed(2),
      billed_count: 2 * n,
      paid: (paidPerMonth * n).toFixed(2),
      outstanding: "700000.00",
      overdue: "200000.00",
      overdue_count: 1,
      pending_count: 1,
      pending_amount: "150000.00",
      ready_count: 1,
      ready_amount: "500000.00",
    },
    prev_metrics: {
      billed: (billedPerMonth * n * 0.8).toFixed(2),
      billed_count: 2 * n,
      paid: (paidPerMonth * n * 0.8).toFixed(2),
      outstanding: "600000.00",
      overdue: "100000.00",
      overdue_count: 1,
      pending_count: 1,
      pending_amount: "120000.00",
      ready_count: 1,
      ready_amount: "400000.00",
    },
    // Adds up to outstanding (700000).
    ageing: [
      { key: "current", label: "Not due", amount: "500000.00", count: 1 },
      { key: "d30", label: "1-30", amount: "200000.00", count: 1 },
      { key: "d60", label: "31-60", amount: "0.00", count: 0 },
      { key: "d90", label: "61-90", amount: "0.00", count: 0 },
      { key: "d90p", label: "90+", amount: "0.00", count: 0 },
    ],
    monthly,
    // Adds up to outstanding, overdue and their difference.
    vendors: [{
      vendor_id: 1,
      name: "CloudNest Hosting Pvt Ltd",
      category: "Cloud & Hosting",
      department: "Engineering",
      terms: "Net 30",
      billed: (billedPerMonth * n).toFixed(2),
      paid: (paidPerMonth * n).toFixed(2),
      outstanding: "700000.00",
      overdue: "200000.00",
      current: "500000.00",
      open_count: 2,
      paid_invoices: 3,
      on_time_pct: 67,
    }],
    spend_by_category: [
      { category: "Cloud & Hosting", amount: (billedPerMonth * n * 0.75).toFixed(2), count: n },
      { category: "Travel", amount: (billedPerMonth * n * 0.25).toFixed(2), count: n },
    ],
    queues: {
      approvals: [queueItem(1, "Invoice approval", 150000, "2027-01-10", "PENDING_APPROVAL")],
      overdue: [queueItem(2, "Payable overdue", 200000, "2026-12-01", "APPROVED")],
      upcoming: [queueItem(3, "Vendor payment", 500000, "2026-12-20", "READY_FOR_PAYMENT")],
    },
  });
}

/**
 * A stand-in for Accounts Receivable's /api/v1/finance-overview/ar payload, run through the real
 * adapter so the test covers the same path the page uses. The figures hold the invariants AR
 * guarantees - the monthly points add up to the period totals, the ageing buckets add up to
 * outstanding, and the customer rows add up to both - which is what the reconciliation assertions
 * below check the selectors preserve.
 */
function fakeAr(range, { customerId = null } = {}) {
  const months = monthsBetween(range.start, range.end);
  const n = months.length;
  const invoicedPerMonth = 400000;
  const collectedPerMonth = 300000;
  // One customer when the filter is on, two when it is not, so the filter is visible in the totals.
  const share = customerId ? 1 : 0.5;
  const outstanding = 900000 * (customerId ? 0.5 : 1);
  const overdue = 300000 * (customerId ? 0.5 : 1);

  const customers = (customerId ? [customerId] : ["C-1001", "C-1002"]).map((id) => ({
    id,
    name: `Customer ${id}`,
    invoiced: (invoicedPerMonth * n * share).toFixed(2),
    collected: (collectedPerMonth * n * share).toFixed(2),
    outstanding: (outstanding * (customerId ? 1 : 0.5)).toFixed(2),
    overdue: (overdue * (customerId ? 1 : 0.5)).toFixed(2),
    current: ((outstanding - overdue) * (customerId ? 1 : 0.5)).toFixed(2),
    openCount: 2,
    oldestOverdueDays: 40,
    avgDaysToPay: 38,
    risk: "WATCH",
  }));

  return adaptArOverview({
    from: range.start,
    to: range.end,
    compareFrom: null,
    compareTo: null,
    asOf: "2026-12-11",
    generatedAt: "2026-12-11T00:00:00",
    currency: "INR",
    invoiced: {
      current: (invoicedPerMonth * n).toFixed(2),
      prior: (invoicedPerMonth * n * 0.8).toFixed(2),
      changePct: "25.00",
      count: 2 * n,
      priorCount: 2 * n,
    },
    collected: {
      current: (collectedPerMonth * n).toFixed(2),
      prior: (collectedPerMonth * n * 0.8).toFixed(2),
      changePct: "25.00",
      count: n,
      priorCount: n,
    },
    outstanding: { current: outstanding.toFixed(2), prior: "800000.00", changePct: null, count: 4, priorCount: 4 },
    overdue: { current: overdue.toFixed(2), prior: "250000.00", changePct: null, count: 2, priorCount: 2 },
    openingOutstanding: "800000.00",
    // Adds up to outstanding.
    aging: [
      { key: "current", label: "Not due", amount: (outstanding - overdue).toFixed(2), count: 2 },
      { key: "d30", label: "1-30", amount: overdue.toFixed(2), count: 2 },
      { key: "d60", label: "31-60", amount: "0.00", count: 0 },
      { key: "d90", label: "61-90", amount: "0.00", count: 0 },
      { key: "d90p", label: "90+", amount: "0.00", count: 0 },
    ],
    collectionRate: "72.50",
    avgDaysToPay: 38,
    pendingApproval: { current: "175000.00", count: 2 },
    needsAttention: [
      { kind: "OVERDUE_RECEIVABLE", invoiceId: "i1", receivableId: "r1", invoiceNumber: "INV-1", clientId: "C-1001", clientName: "Customer C-1001", projectName: "Atlas", dueDate: "2026-11-01", amount: overdue.toFixed(2), ageDays: 40 },
      { kind: "OVERDUE_RECEIVABLE", invoiceId: "i2", receivableId: "r2", invoiceNumber: "INV-2", clientId: "C-1002", clientName: "Customer C-1002", projectName: "Atlas", dueDate: "2026-11-05", amount: "0.00", ageDays: 36 },
      { kind: "PENDING_APPROVAL", invoiceId: "i3", invoiceNumber: "INV-3", clientId: "C-1001", clientName: "Customer C-1001", projectName: "Atlas", dueDate: "2027-01-05", amount: "175000.00", ageDays: 4 },
    ],
    trend: months.map((m) => ({
      month: m.slice(0, 7),
      invoiced: invoicedPerMonth.toFixed(2),
      collected: collectedPerMonth.toFixed(2),
      invoiceCount: 2,
      partial: false,
      selected: true,
    })),
    customers,
    notes: ["Amounts are shown in INR. Documents billed in another currency are converted at the approved rate for the document's own date."],
  });
}

// FY 2025-26 is no longer offered in the period picker (only 2026 is), but the selectors still handle it.
const UNLISTED = { "y-2025": { start: "2025-04-01", end: "2026-03-31" } };

function modelFor(granularity, periodId, filters = {}) {
  const p = UNLISTED[periodId] ?? findPeriod(granularity, periodId);
  const range = { start: p.start, end: p.end };
  const customer = filters.customer && filters.customer !== "all" ? filters.customer : null;
  return buildOverviewModel({
    range,
    prevRange: previousRange(range, granularity),
    // Each module is asked for the filter state it owns, exactly as the page asks it.
    ar: fakeAr(range, { customerId: customer }),
    ap: fakeAp(range),
    expense: fakeExpense(range),
  });
}

const CASES = [
  ["year", "y-2026", {}],
  ["quarter", "q-2026-3", {}],
  ["month", "m-2026-11", {}],
  ["year", "y-2025", { customer: "C-1004" }],
  ["quarter", "q-2026-2", {}],
];

describe("Financial Overview model (live AR, AP and expenses)", () => {
  it("merges the three services without re-deriving any of their figures", () => {
    const m = modelFor("year", "y-2026");
    const ar = fakeAr({ start: "2026-04-01", end: m.range.end });
    // Whatever AR reported for this period is what the model shows.
    expect(m.ar.outstanding).toBe(ar.metrics.outstanding);
    expect(m.ar.overdue).toBe(ar.metrics.overdue);
    expect(m.ar.collectionRate).toBe(ar.metrics.collectionRate);
  });

  it.each(CASES)("KPIs, charts and breakdowns reconcile (%s %s %j)", (g, id, filters) => {
    const m = modelFor(g, id, filters);
    const selected = m.monthly.filter((x) => x.selected);
    const close = (a, b) => expect(Math.round(a)).toBe(Math.round(b));

    close(sum(selected, (x) => x.invoiced), m.ar.invoiced);
    close(sum(selected, (x) => x.collected), m.ar.collected);
    close(sum(selected, (x) => x.paid), m.ap.paid);
    close(sum(selected, (x) => x.billed), m.ap.billed);
    close(sum(selected, (x) => x.expenses), m.exp.total);
    close(sum(selected, (x) => x.net), m.overall.netCashFlow);
    close(sum(m.ar.snapshot.ageing, (b) => b.amount), m.ar.outstanding);
    close(sum(m.ap.snapshot.ageing, (b) => b.amount), m.ap.outstanding);
    close(sum(m.customers, (c) => c.outstanding), m.ar.outstanding);
    close(sum(m.vendors, (v) => v.outstanding), m.ap.outstanding);
    close(sum(m.departments, (d) => d.actual), m.exp.total);
    close(m.exp.approved, m.exp.reimbursed + m.exp.awaitingReimbursement);
    close(m.overall.netCashFlow, m.overall.collections - m.overall.paymentsMade);
  });

  it("the reimbursements queue matches the expense awaiting count", () => {
    const m = modelFor("year", "y-2026");
    expect(m.queues.reimbursements.length).toBe(m.exp.awaitingCount);
  });

  it("overdue queue matches today's overdue KPIs per module", () => {
    const m = modelFor("year", "y-2026");
    expect(m.queues.overdue.filter((r) => r.module === "ar").length).toBe(m.ar.overdueCount);
    expect(m.queues.overdue.filter((r) => r.module === "ap").length).toBe(m.ap.overdueCount);
  });

  it("only AP fills the upcoming payments queue", () => {
    const m = modelFor("year", "y-2026");
    expect(m.queues.upcoming.length).toBeGreaterThan(0);
    expect(m.queues.upcoming.every((r) => r.module === "ap")).toBe(true);
  });

  it("spending by category merges both modules and keeps each row's sources", () => {
    const m = modelFor("year", "y-2026");
    // Travel is the one category both AP and Expenses spend on.
    const travel = m.spending.categories.find((c) => c.name === "Travel");
    expect([...travel.sources].sort()).toEqual(["Employee expenses", "Vendor bills"]);
    expect(m.spending.categories.find((c) => c.name === "Cloud & Hosting").sources).toEqual(["Vendor bills"]);
  });

  it("the customer filter narrows AR alone", () => {
    const all = modelFor("year", "y-2026");
    const m = modelFor("year", "y-2026", { customer: "C-1001" });
    expect(m.customers.every((c) => c.id === "C-1001")).toBe(true);
    expect(m.ar.outstanding).toBeLessThan(all.ar.outstanding);
    // AP and Expenses are filtered by their own services, not here.
    expect(m.ap).toEqual(all.ap);
    expect(m.exp).toEqual(all.exp);
  });

  it("carries AR's currency caveat through to the page", () => {
    expect(modelFor("year", "y-2026").arNotes).toContain(
      "Amounts are shown in INR. Documents billed in another currency are converted at the approved rate for the document's own date."
    );
  });

  it("offers a comparison whenever a service returned one", () => {
    expect(modelFor("year", "y-2026").hasComparison).toBe(true);
  });
});

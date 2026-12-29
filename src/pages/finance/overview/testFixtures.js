/**
 * Service payloads the Financial Overview tests stand in for the network with.
 *
 * These are raw payloads, exactly as Accounts Payable and the Expense
 * Management Service return them, so the tests that use them exercise the real
 * adapters, selectors and hooks and replace only the HTTP call. Figures are
 * illustrative but internally consistent: the monthly points add up to the
 * period totals, the AP ageing buckets add up to outstanding, and the vendor
 * rows add up to outstanding - the same invariants the services guarantee and
 * the page's reconciliation assertions check.
 */

/** GET /dashboard/finance-overview/ap */
export function apFixture() {
  const queueItem = (id, kind, amount, dueDate, status) => ({
    invoice_id: id,
    number: `AP-2627-0000${id}`,
    vendor_id: 2001,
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

  return {
    generated_at: "2026-12-11T00:00:00Z",
    as_of: "2026-12-11",
    period: { from_date: "2026-12-01", to_date: "2026-12-31" },
    prev_period: { from_date: "2026-11-01", to_date: "2026-11-30" },
    filters: { vendor_id: null, department_id: null },
    currency: "INR",
    currency_note: null,
    metrics: {
      billed: "4800000.00",
      billed_count: 24,
      paid: "3600000.00",
      outstanding: "7000000.00",
      overdue: "2000000.00",
      overdue_count: 1,
      pending_count: 1,
      pending_amount: "1500000.00",
      ready_count: 1,
      ready_amount: "5000000.00",
    },
    prev_metrics: {
      billed: "3840000.00",
      billed_count: 20,
      paid: "2880000.00",
      outstanding: "6000000.00",
      overdue: "1000000.00",
      overdue_count: 1,
      pending_count: 1,
      pending_amount: "1200000.00",
      ready_count: 1,
      ready_amount: "4000000.00",
    },
    ageing: [
      { key: "current", label: "Not due", amount: "5000000.00", count: 1 },
      { key: "d30", label: "1-30", amount: "2000000.00", count: 1 },
      { key: "d60", label: "31-60", amount: "0.00", count: 0 },
      { key: "d90", label: "61-90", amount: "0.00", count: 0 },
      { key: "d90p", label: "90+", amount: "0.00", count: 0 },
    ],
    monthly: [
      { month: "2026-07-01", billed: "400000.00", paid: "300000.00", selected: false, partial: false },
      { month: "2026-08-01", billed: "400000.00", paid: "300000.00", selected: false, partial: false },
      { month: "2026-09-01", billed: "400000.00", paid: "300000.00", selected: false, partial: false },
      { month: "2026-10-01", billed: "400000.00", paid: "300000.00", selected: false, partial: false },
      { month: "2026-11-01", billed: "400000.00", paid: "300000.00", selected: false, partial: false },
      { month: "2026-12-01", billed: "4800000.00", paid: "3600000.00", selected: true, partial: true },
    ],
    vendors: [{
      vendor_id: 2001,
      name: "CloudNest Hosting Pvt Ltd",
      category: "Cloud & Hosting",
      department: "Engineering",
      terms: "Net 30",
      billed: "4800000.00",
      paid: "3600000.00",
      outstanding: "7000000.00",
      overdue: "2000000.00",
      current: "5000000.00",
      open_count: 2,
      paid_invoices: 3,
      on_time_pct: 67,
    }],
    spend_by_category: [
      { category: "Cloud & Hosting", amount: "3600000.00", count: 18 },
      { category: "Travel", amount: "1200000.00", count: 6 },
    ],
    queues: {
      approvals: [queueItem(1, "Invoice approval", 1500000, "2027-01-10", "PENDING_APPROVAL")],
      overdue: [queueItem(2, "Payable overdue", 2000000, "2026-12-01", "APPROVED")],
      upcoming: [queueItem(3, "Vendor payment", 5000000, "2026-12-20", "READY_FOR_PAYMENT")],
    },
  };
}

/** The departments GET /xms/finance/overview/departments returns. */
export const xmsDepartments = [
  { departmentUuid: "d-1", departmentName: "Engineering", claimCount: 5, totalAmount: 900000 },
  { departmentUuid: "d-2", departmentName: "Sales", claimCount: 4, totalAmount: 600000 },
];

/** GET /xms/finance/overview/expenses */
export function expenseFixture() {
  return {
    current: {
      total: 1500000, claimCount: 9,
      approved: 1000000, approvedCount: 6,
      pending: 500000, pendingClaimCount: 3,
      rejected: 50000, rejectedCount: 1,
      reimbursed: 600000, reimbursedCount: 4,
      awaitingReimbursement: 400000, awaitingCount: 1,
      reimbursedCash: 600000,
      pendingAmount: 500000, pendingCount: 2,
      violations: 2,
    },
    previous: { total: 1200000, claimCount: 7, approved: 800000, pending: 400000 },
    monthly: [
      { period: "2026-07", label: "07", approved: 100000, pending: 50000, reimbursedCash: 60000 },
      { period: "2026-08", label: "08", approved: 100000, pending: 50000, reimbursedCash: 60000 },
      { period: "2026-09", label: "09", approved: 100000, pending: 50000, reimbursedCash: 60000 },
      { period: "2026-10", label: "10", approved: 100000, pending: 50000, reimbursedCash: 60000 },
      { period: "2026-11", label: "11", approved: 100000, pending: 50000, reimbursedCash: 60000 },
      { period: "2026-12", label: "12", approved: 1000000, pending: 500000, reimbursedCash: 600000 },
    ],
    categories: [
      { categoryName: "Travel", lineCount: 4, amount: 900000 },
      { categoryName: "Office Supplies", lineCount: 2, amount: 600000 },
    ],
    budgets: [
      { departmentUuid: "d-1", departmentName: "Engineering", fiscalYear: "2026-27", budgetAmount: 500000 },
      { departmentUuid: "d-2", departmentName: "Sales", fiscalYear: "2026-27", budgetAmount: 300000 },
    ],
    attention: [
      { reportId: "r1", reportNumber: "EXP-1", employeeId: "E-1", status: "PENDING_APPROVAL", kind: "Manager approval", amount: 30000, waitingSince: "2026-11-02T09:00:00", ageDays: 5 },
      { reportId: "r2", reportNumber: "EXP-2", employeeId: "E-2", status: "PENDING_FINANCE_VERIFICATION", kind: "Finance verification", amount: 20000, waitingSince: "2026-11-04T09:00:00", ageDays: 3 },
      { reportId: "r3", reportNumber: "EXP-3", employeeId: "E-3", status: "APPROVED", kind: "Reimbursement", amount: 25000, waitingSince: "2026-11-05T09:00:00", ageDays: 2 },
    ],
  };
}

/** AR customers the filter offers; the dropdown assertions count on these. */
export const arCustomers = [
  { id: "C-1001", name: "Northwind Traders" },
  { id: "C-1002", name: "Contoso Manufacturing" },
  { id: "C-1003", name: "Fabrikam Retail" },
];

/**
 * Accounts Receivable's /api/v1/finance-overview/ar payload.
 *
 * Internally consistent the way the real endpoint is: the ageing buckets and
 * the customer rows each add up to outstanding, and the trend months add up to
 * the period's invoiced and collected totals.
 */
export function arFixture({ from = "2026-12-01", customerId = null } = {}) {
  // A different period, or one customer rather than all, gives different
  // figures - as the real endpoint does - so the page's filters are visible.
  const periodScale = from === "2026-12-01" ? 1 : 1.4;
  const customerScale = customerId ? 0.55 : 1;
  const scale = periodScale * customerScale;
  const amt = (value) => (value * scale).toFixed(2);
  const trend = ["2026-07", "2026-08", "2026-09", "2026-10", "2026-11", "2026-12"].map((month) => ({
    month,
    invoiced: amt(500000),
    collected: amt(400000),
    invoiceCount: 3,
    partial: month === "2026-12",
    selected: month === "2026-12",
  }));

  return {
    from: "2026-12-01",
    to: "2026-12-31",
    compareFrom: "2026-11-01",
    compareTo: "2026-11-30",
    asOf: "2026-12-11",
    generatedAt: "2026-12-11T00:00:00",
    currency: "INR",
    invoiced: { current: amt(500000), prior: amt(450000), changePct: "11.11", count: 3, priorCount: 3 },
    collected: { current: amt(400000), prior: amt(380000), changePct: "5.26", count: 2, priorCount: 2 },
    outstanding: { current: amt(1200000), prior: amt(1100000), changePct: "9.09", count: 5, priorCount: 5 },
    overdue: { current: amt(450000), prior: amt(400000), changePct: "12.50", count: 2, priorCount: 2 },
    openingOutstanding: amt(1100000),
    aging: [
      { key: "current", label: "Not due", minDays: 0, maxDays: 0, amount: amt(750000), count: 3 },
      { key: "d30", label: "1-30", minDays: 1, maxDays: 30, amount: amt(250000), count: 1 },
      { key: "d60", label: "31-60", minDays: 31, maxDays: 60, amount: amt(200000), count: 1 },
      { key: "d90", label: "61-90", minDays: 61, maxDays: 90, amount: "0.00", count: 0 },
      { key: "d90p", label: "90+", minDays: 91, maxDays: null, amount: "0.00", count: 0 },
    ],
    collectionRate: "68.50",
    avgDaysToPay: 41,
    pendingApproval: { current: "320000.00", count: 2 },
    needsAttention: [
      {
        kind: "OVERDUE_RECEIVABLE", invoiceId: "ar-1", receivableId: "rc-1", invoiceNumber: "INV-2627-00001",
        clientId: "C-1001", clientName: "Northwind Traders", projectName: "Atlas Migration",
        dueDate: "2026-11-10", amount: "250000.00", ageDays: 31,
      },
      {
        kind: "OVERDUE_RECEIVABLE", invoiceId: "ar-2", receivableId: "rc-2", invoiceNumber: "INV-2627-00002",
        clientId: "C-1002", clientName: "Contoso Manufacturing", projectName: "Orion Rollout",
        dueDate: "2026-10-20", amount: "200000.00", ageDays: 52,
      },
      {
        kind: "PENDING_APPROVAL", invoiceId: "ar-3", invoiceNumber: "INV-2627-00003",
        clientId: "C-1003", clientName: "Fabrikam Retail", projectName: "Helix Support",
        dueDate: "2027-01-15", amount: "320000.00", ageDays: 6,
      },
    ],
    trend,
    customers: [
      {
        id: "C-1001", name: "Northwind Traders", invoiced: "300000.00", collected: "250000.00",
        outstanding: "700000.00", overdue: "250000.00", current: "450000.00",
        openCount: 3, oldestOverdueDays: 31, avgDaysToPay: 38, risk: "WATCH",
      },
      {
        id: "C-1002", name: "Contoso Manufacturing", invoiced: "200000.00", collected: "150000.00",
        outstanding: "500000.00", overdue: "200000.00", current: "300000.00",
        openCount: 2, oldestOverdueDays: 52, avgDaysToPay: 44, risk: "AT_RISK",
      },
    ],
    notes: [
      "Amounts are shown in INR. Documents billed in another currency are converted at the approved rate for the document's own date.",
    ],
  };
}

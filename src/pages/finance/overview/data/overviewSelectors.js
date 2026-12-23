/**
 * Pure calculations for the Financial Overview dashboard.
 *
 * Every number the page shows — KPI cards, chart series, table rows — is
 * computed here from the same filtered records, so a KPI and the chart or table
 * behind it always agree. Definitions:
 *
 *   Flow metrics (invoiced, collected, billed, paid, expenses) sum the records
 *   dated inside the selected range.
 *   Balance metrics (outstanding, overdue, ageing, pending approvals) are a
 *   snapshot at the END of the selected range.
 *   Action queues (approvals, overdue, upcoming, reimbursements) are live: as of
 *   today, independent of the selected range.
 */
import { AS_OF, DATA_START, addDays, diffDays, inRange, monthsBetween, monthEnd, minIso, trendMonths } from "./periods";

const sum = (list, pick) => list.reduce((s, x) => s + pick(x), 0);
const paidBy = (inv, date) => sum(inv.payments.filter((p) => p.date <= date), (p) => p.amount);

export function pctChange(current, previous) {
  if (!previous) return null;
  return ((current - previous) / Math.abs(previous)) * 100;
}

// ---------------------------------------------------------------------------
// Filtering
// ---------------------------------------------------------------------------
export const ALL = "all";

/** Applies the customer / vendor / department filters to the raw data set. */
export function filterData(data, { customer = ALL, vendor = ALL, department = ALL }) {
  const byCustomer = (id) => customer === ALL || id === customer;
  const byVendor = (id) => vendor === ALL || id === vendor;
  const byDept = (d) => department === ALL || d === department;
  return {
    arInvoices: data.arInvoices.filter((i) => byCustomer(i.customerId)),
    arReceipts: data.arReceipts.filter((r) => byCustomer(r.partyId)),
    apInvoices: data.apInvoices.filter((i) => byVendor(i.vendorId) && byDept(i.department)),
    apPayments: data.apPayments.filter((p) => byVendor(p.partyId) && byDept(p.department)),
    claims: data.expenseClaims.filter((c) => byDept(c.department)),
    budgets: data.budgets.filter((b) => byDept(b.department)),
  };
}

// ---------------------------------------------------------------------------
// Ageing snapshot (shared by AR and AP)
// ---------------------------------------------------------------------------
export const AGEING_BUCKETS = [
  { key: "current", label: "Not due", title: "Not yet due" },
  { key: "d30", label: "1–30", title: "1–30 days past due" },
  { key: "d60", label: "31–60", title: "31–60 days past due" },
  { key: "d90", label: "61–90", title: "61–90 days past due" },
  { key: "d90p", label: "90+", title: "More than 90 days past due" },
];

function bucketFor(daysPastDue) {
  if (daysPastDue <= 0) return "current";
  if (daysPastDue <= 30) return "d30";
  if (daysPastDue <= 60) return "d60";
  if (daysPastDue <= 90) return "d90";
  return "d90p";
}

/**
 * Open balances on `date`. `onBooks(inv, date)` decides whether an invoice is a
 * receivable/payable yet; `partyKey`/`partyName` group by customer or vendor.
 */
function balanceSnapshot(invoices, date, onBooks, partyKey, partyName) {
  const buckets = Object.fromEntries(AGEING_BUCKETS.map((b) => [b.key, { amount: 0, count: 0 }]));
  const parties = {};
  let total = 0;
  let overdue = 0;
  let overdueCount = 0;
  for (const inv of invoices) {
    if (!onBooks(inv, date)) continue;
    const balance = inv.amount - paidBy(inv, date);
    if (balance <= 0) continue;
    const bucket = bucketFor(diffDays(date, inv.dueDate));
    buckets[bucket].amount += balance;
    buckets[bucket].count += 1;
    total += balance;
    const party = (parties[inv[partyKey]] ??= { id: inv[partyKey], name: inv[partyName], outstanding: 0, overdue: 0, open: 0, oldestDue: null });
    party.outstanding += balance;
    party.open += 1;
    if (bucket !== "current") {
      overdue += balance;
      overdueCount += 1;
      party.overdue += balance;
      if (!party.oldestDue || inv.dueDate < party.oldestDue) party.oldestDue = inv.dueDate;
    }
  }
  return {
    total,
    overdue,
    overdueCount,
    ageing: AGEING_BUCKETS.map((b) => ({ ...b, ...buckets[b.key] })),
    parties,
  };
}

const arOnBooks = (inv, date) => !!inv.approvedDate && inv.approvedDate <= date && inv.invoiceDate <= date;
const apOnBooks = (inv, date) => inv.recognised && inv.invoiceDate <= date;

// "Pending approval on date D": raised on/before D and not yet decided by D.
const arPendingOn = (inv, date) => inv.invoiceDate <= date && (!inv.approvedDate || inv.approvedDate > date);
const apPendingOn = (inv, date) => inv.receivedDate <= date && (!inv.decisionDate || inv.decisionDate > date);
const expPendingOn = (c, date) => {
  const decided = c.approvedDate ?? c.rejectedDate;
  return c.claimDate <= date && (!decided || decided > date);
};

// ---------------------------------------------------------------------------
// Module metrics for one range
// ---------------------------------------------------------------------------
function arMetrics(f, range) {
  const issued = f.arInvoices.filter((i) => i.approvedDate && inRange(i.invoiceDate, range));
  const invoiced = sum(issued, (i) => i.amount);
  const collected = sum(f.arReceipts.filter((r) => inRange(r.date, range)), (r) => r.amount);
  const snap = balanceSnapshot(f.arInvoices, range.end, arOnBooks, "customerId", "customer");
  const opening = balanceSnapshot(f.arInvoices, addDays(range.start, -1), arOnBooks, "customerId", "customer").total;
  const pending = f.arInvoices.filter((i) => arPendingOn(i, range.end));
  // Collection Effectiveness Index: collected ÷ everything that was collectible
  // (opening balance + new invoices − what is still not yet due at the end).
  const notYetDue = snap.ageing.find((b) => b.key === "current").amount;
  const collectible = opening + invoiced - notYetDue;
  return {
    invoiced,
    invoiceCount: issued.length,
    collected,
    outstanding: snap.total,
    overdue: snap.overdue,
    overdueCount: snap.overdueCount,
    opening,
    collectionRate: collectible > 0 ? Math.min((collected / collectible) * 100, 100) : 0,
    pendingCount: pending.length,
    pendingAmount: sum(pending, (i) => i.amount),
    snapshot: snap,
  };
}

function apMetrics(f, range) {
  const received = f.apInvoices.filter((i) => inRange(i.invoiceDate, range) && i.status !== "Rejected");
  const paid = sum(f.apPayments.filter((p) => inRange(p.date, range)), (p) => p.amount);
  const snap = balanceSnapshot(f.apInvoices, range.end, apOnBooks, "vendorId", "vendor");
  const pending = f.apInvoices.filter((i) => apPendingOn(i, range.end));
  // "Ready for payment" is a live payment-run status, so it is counted from today's queue.
  const ready = f.apInvoices.filter((i) => i.status === "Ready for Payment" && i.invoiceDate <= range.end);
  return {
    billed: sum(received, (i) => i.amount),
    billedCount: received.length,
    paid,
    outstanding: snap.total,
    overdue: snap.overdue,
    overdueCount: snap.overdueCount,
    pendingCount: pending.length,
    pendingAmount: sum(pending, (i) => i.amount),
    readyCount: ready.length,
    readyAmount: sum(ready, (i) => i.balance),
    snapshot: snap,
  };
}

function expenseMetrics(f, range) {
  const claims = f.claims.filter((c) => inRange(c.claimDate, range));
  const by = (...statuses) => claims.filter((c) => statuses.includes(c.status));
  const approved = by("Approved", "Reimbursed");
  const pending = by("Pending Approval", "Pending Finance");
  const rejected = by("Rejected");
  const reimbursed = by("Reimbursed");
  const awaiting = by("Approved");
  const pendingOnEnd = f.claims.filter((c) => expPendingOn(c, range.end));
  return {
    total: sum(approved, (c) => c.amount) + sum(pending, (c) => c.amount),
    claimCount: approved.length + pending.length,
    approved: sum(approved, (c) => c.amount),
    approvedCount: approved.length,
    pending: sum(pending, (c) => c.amount),
    pendingClaimCount: pending.length,
    rejected: sum(rejected, (c) => c.amount),
    rejectedCount: rejected.length,
    reimbursed: sum(reimbursed, (c) => c.amount),
    reimbursedCount: reimbursed.length,
    awaitingReimbursement: sum(awaiting, (c) => c.amount),
    awaitingCount: awaiting.length,
    // Cash actually paid out to employees inside the range (by reimbursement date).
    reimbursedCash: sum(f.claims.filter((c) => inRange(c.reimbursedDate, range)), (c) => c.amount),
    pendingCount: pendingOnEnd.length,
    pendingAmount: sum(pendingOnEnd, (c) => c.amount),
    violations: claims.filter((c) => c.violation).length,
  };
}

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
function monthlySeries(f, range) {
  return trendMonths(range).map((m) => {
    const ar = {
      invoiced: sum(f.arInvoices.filter((i) => i.approvedDate && inRange(i.invoiceDate, m.range)), (i) => i.amount),
      collected: sum(f.arReceipts.filter((r) => inRange(r.date, m.range)), (r) => r.amount),
    };
    const ap = {
      billed: sum(f.apInvoices.filter((i) => inRange(i.invoiceDate, m.range) && i.status !== "Rejected"), (i) => i.amount),
      paid: sum(f.apPayments.filter((p) => inRange(p.date, m.range)), (p) => p.amount),
    };
    const claims = f.claims.filter((c) => inRange(c.claimDate, m.range));
    const exp = {
      approved: sum(claims.filter((c) => c.status === "Approved" || c.status === "Reimbursed"), (c) => c.amount),
      pending: sum(claims.filter((c) => c.status === "Pending Approval" || c.status === "Pending Finance"), (c) => c.amount),
      reimbursedCash: sum(f.claims.filter((c) => inRange(c.reimbursedDate, m.range)), (c) => c.amount),
    };
    const outflow = ap.paid + exp.reimbursedCash;
    return {
      key: m.key,
      label: m.partial ? `${m.label}*` : m.label,
      selected: m.selected,
      partial: m.partial,
      invoiced: ar.invoiced,
      collected: ar.collected,
      billed: ap.billed,
      paid: ap.paid,
      expenses: exp.approved + exp.pending,
      expApproved: exp.approved,
      expPending: exp.pending,
      inflow: ar.collected,
      outflow,
      vendorPayments: ap.paid,
      reimbursements: exp.reimbursedCash,
      net: ar.collected - outflow,
    };
  });
}

function customerBreakdown(f, range, snapshot) {
  const rows = {};
  for (const inv of f.arInvoices) {
    rows[inv.customerId] ??= { id: inv.customerId, name: inv.customer, city: inv.city, currency: inv.currency, invoiced: 0, collected: 0, daysToPay: [] };
    const row = rows[inv.customerId];
    if (inv.approvedDate && inRange(inv.invoiceDate, range)) row.invoiced += inv.amount;
    if (inv.status === "Paid" && inv.lastPaymentDate <= range.end && diffDays(range.end, inv.lastPaymentDate) <= 365) {
      row.daysToPay.push(diffDays(inv.lastPaymentDate, inv.invoiceDate));
    }
  }
  for (const r of f.arReceipts) if (inRange(r.date, range) && rows[r.partyId]) rows[r.partyId].collected += r.amount;
  return Object.values(rows)
    .map((row) => {
      const snap = snapshot.parties[row.id] ?? { outstanding: 0, overdue: 0, open: 0, oldestDue: null };
      const overdueShare = snap.outstanding ? snap.overdue / snap.outstanding : 0;
      const oldestDays = snap.oldestDue ? diffDays(range.end, snap.oldestDue) : 0;
      const risk = oldestDays > 90 || overdueShare > 0.5 ? "At risk" : overdueShare > 0.15 ? "Watch" : "Good";
      const avgDaysToPay = row.daysToPay.length ? Math.round(sum(row.daysToPay, (d) => d) / row.daysToPay.length) : null;
      return { ...row, daysToPay: undefined, avgDaysToPay, outstanding: snap.outstanding, overdue: snap.overdue, current: snap.outstanding - snap.overdue, open: snap.open, oldestDays, risk };
    })
    .filter((r) => r.invoiced || r.collected || r.outstanding);
}

function vendorBreakdown(f, range, snapshot, vendors) {
  const rows = {};
  for (const inv of f.apInvoices) {
    rows[inv.vendorId] ??= { id: inv.vendorId, name: inv.vendor, category: inv.category, terms: inv.terms, billed: 0, paid: 0, paidInvoices: 0, onTime: 0 };
    const row = rows[inv.vendorId];
    if (inRange(inv.invoiceDate, range) && inv.status !== "Rejected") row.billed += inv.amount;
    if (inv.status === "Paid" && inRange(inv.lastPaymentDate, range)) {
      row.paidInvoices += 1;
      if (inv.lastPaymentDate <= inv.dueDate) row.onTime += 1;
    }
  }
  for (const p of f.apPayments) if (inRange(p.date, range) && rows[p.partyId]) rows[p.partyId].paid += p.amount;
  return Object.values(rows)
    .map((row) => {
      const snap = snapshot.parties[row.id] ?? { outstanding: 0, overdue: 0, open: 0 };
      return {
        ...row,
        department: vendors.find((v) => v.id === row.id)?.department,
        outstanding: snap.outstanding,
        overdue: snap.overdue,
        current: snap.outstanding - snap.overdue,
        open: snap.open,
        onTimePct: row.paidInvoices ? Math.round((row.onTime / row.paidInvoices) * 100) : null,
      };
    })
    .filter((r) => r.billed || r.paid || r.outstanding);
}

/** Budget for a range: monthly budget × months, prorating partial months by days. */
function monthsInRange(range) {
  return monthsBetween(range.start, range.end).reduce((acc, m) => {
    const mEnd = monthEnd(m);
    const from = m < range.start ? range.start : m;
    const to = minIso(mEnd, range.end);
    return acc + (diffDays(to, from) + 1) / (diffDays(mEnd, m) + 1);
  }, 0);
}

function departmentBreakdown(f, range) {
  const factor = monthsInRange(range);
  const claims = f.claims.filter((c) => inRange(c.claimDate, range) && c.status !== "Rejected");
  return f.budgets
    .map(({ department, monthly }) => {
      const mine = claims.filter((c) => c.department === department);
      const actual = sum(mine, (c) => c.amount);
      const budget = Math.round(monthly * factor);
      return {
        department,
        actual,
        approved: sum(mine.filter((c) => c.status === "Approved" || c.status === "Reimbursed"), (c) => c.amount),
        pending: sum(mine.filter((c) => c.status === "Pending Approval" || c.status === "Pending Finance"), (c) => c.amount),
        claims: mine.length,
        budget,
        usedPct: budget ? (actual / budget) * 100 : 0,
      };
    })
    .sort((a, b) => b.actual - a.actual);
}

/**
 * Where the money goes: vendor bills (by vendor category) plus employee expense
 * claims (by claim category) received in the range, excluding rejected items.
 * Returns the top `top` categories and an "Other" row for the rest.
 */
function spendingByCategory(f, range, top = 5) {
  const totals = new Map();
  const add = (name, source, amount) => {
    const row = totals.get(name) ?? { name, amount: 0, sources: new Set() };
    row.amount += amount;
    row.sources.add(source);
    totals.set(name, row);
  };
  for (const i of f.apInvoices) if (inRange(i.invoiceDate, range) && i.status !== "Rejected") add(i.category, "Vendor bills", i.amount);
  for (const c of f.claims) if (inRange(c.claimDate, range) && c.status !== "Rejected") add(c.category, "Employee expenses", c.amount);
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
const age = (iso) => diffDays(AS_OF, iso);

function arRow(inv) {
  return {
    id: inv.id, module: "ar", ref: inv.number, project: inv.project, party: inv.customer, date: inv.invoiceDate, dueDate: inv.dueDate,
    amount: inv.amount, balance: inv.status === "Paid" ? 0 : inv.balance, status: inv.status, currency: inv.currency,
    daysOverdue: inv.status === "Overdue" ? age(inv.dueDate) : 0, raw: inv,
  };
}

function apRow(inv) {
  const unpaid = inv.recognised && inv.balance > 0;
  return {
    id: inv.id, module: "ap", ref: inv.number, secondaryRef: inv.vendorRef, project: inv.project, party: inv.vendor, date: inv.invoiceDate, dueDate: inv.dueDate,
    amount: inv.amount, balance: inv.status === "Rejected" ? 0 : inv.balance, status: inv.status, currency: inv.currency,
    overdue: unpaid && inv.dueDate < AS_OF, daysOverdue: unpaid && inv.dueDate < AS_OF ? age(inv.dueDate) : 0, raw: inv,
  };
}

function expenseRow(c) {
  return {
    id: c.id, module: "exp", ref: c.ref, project: c.project, party: c.employee, department: c.department, category: c.category, date: c.claimDate,
    amount: c.amount, balance: c.status === "Approved" ? c.amount : 0, status: c.status, currency: c.currency, violation: c.violation, raw: c,
  };
}

function actionQueues(f, range) {
  const approvals = [
    ...f.arInvoices.filter((i) => i.status === "Pending Approval").map((i) => ({ ...arRow(i), kind: "Invoice approval", waitingSince: i.invoiceDate, ageDays: age(i.invoiceDate) })),
    ...f.apInvoices
      .filter((i) => ["Pending Approval", "OCR Review Pending", "Returned for Review", "OCR Failed"].includes(i.status))
      .map((i) => ({ ...apRow(i), kind: i.status === "Pending Approval" ? "Invoice approval" : "Invoice review", waitingSince: i.receivedDate, ageDays: age(i.receivedDate) })),
    ...f.claims
      .filter((c) => c.status === "Pending Approval" || c.status === "Pending Finance")
      .map((c) => ({ ...expenseRow(c), kind: c.status === "Pending Approval" ? "Manager approval" : "Finance verification", waitingSince: c.claimDate, ageDays: age(c.claimDate) })),
  ];
  const overdue = [
    ...f.arInvoices.filter((i) => i.status === "Overdue").map((i) => ({ ...arRow(i), kind: "Receivable overdue", ageDays: age(i.dueDate), amount: i.balance })),
    ...f.apInvoices
      .filter((i) => i.recognised && i.balance > 0 && i.dueDate < AS_OF)
      .map((i) => ({ ...apRow(i), kind: "Payable overdue", ageDays: age(i.dueDate), amount: i.balance })),
  ];
  const upcoming = f.apInvoices
    .filter((i) => i.recognised && i.balance > 0 && i.dueDate >= AS_OF && i.dueDate <= addDays(AS_OF, 30))
    .map((i) => ({ ...apRow(i), kind: "Vendor payment", ageDays: diffDays(i.dueDate, AS_OF), amount: i.balance }));
  const reimbursements = f.claims
    .filter((c) => c.status === "Approved")
    .map((c) => ({ ...expenseRow(c), kind: "Reimbursement", ageDays: age(c.approvedDate) }));
  return { approvals, overdue, upcoming, reimbursements };
}

// ---------------------------------------------------------------------------
// Public entry point
// ---------------------------------------------------------------------------
/**
 * Everything the dashboard renders for one filter state.
 * @param data      OVERVIEW_DATA
 * @param range     { start, end } selected range
 * @param prevRange { start, end } comparison range
 * @param filters   { customer, vendor, department }
 * @param vendors   vendor master (for department lookup)
 */
export function buildOverviewModel(data, { range, prevRange, filters, vendors }) {
  const f = filterData(data, filters);
  const ar = arMetrics(f, range);
  const ap = apMetrics(f, range);
  const exp = expenseMetrics(f, range);
  const prev = { ar: arMetrics(f, prevRange), ap: apMetrics(f, prevRange), exp: expenseMetrics(f, prevRange) };
  const overall = overallMetrics(ar, ap, exp);
  const overallPrev = overallMetrics(prev.ar, prev.ap, prev.exp);

  return {
    range,
    prevRange,
    // Comparisons are shown only when the previous period is fully covered by data.
    hasComparison: prevRange.start >= DATA_START,
    overall,
    overallPrev,
    ar,
    ap,
    exp,
    prev,
    monthly: monthlySeries(f, range),
    customers: customerBreakdown(f, range, ar.snapshot),
    vendors: vendorBreakdown(f, range, ap.snapshot, vendors),
    departments: departmentBreakdown(f, range),
    spending: spendingByCategory(f, range),
    queues: actionQueues(f, range),
  };
}

/**
 * Customers ranked by amount outstanding at the range end (highest first), for the
 * customer filter's "Top customers" list. Ignores the customer filter itself so the
 * ranking doesn't change when a customer is picked.
 */
export function rankCustomersByOutstanding(data, { range, filters }) {
  const f = filterData(data, { ...filters, customer: ALL });
  return Object.values(arMetrics(f, range).snapshot.parties)
    .sort((a, b) => b.outstanding - a.outstanding)
    .map((p) => ({ id: p.id, outstanding: p.outstanding }));
}

/** Vendors ranked by amount we owe them at the range end (ignores the vendor filter). */
export function rankVendorsByOutstanding(data, { range, filters }) {
  const f = filterData(data, { ...filters, vendor: ALL });
  return Object.values(apMetrics(f, range).snapshot.parties)
    .sort((a, b) => b.outstanding - a.outstanding)
    .map((p) => ({ id: p.id, outstanding: p.outstanding }));
}

/** Departments ranked by expense claims in the range, excl. rejected (ignores the department filter). */
export function rankDepartmentsBySpend(data, { range, filters }) {
  const f = filterData(data, { ...filters, department: ALL });
  return departmentBreakdown(f, range).map((d) => ({ id: d.department, spent: d.actual }));
}

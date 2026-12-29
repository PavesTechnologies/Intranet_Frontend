/**
 * Turns the backend's AP payload (GET /dashboard/finance-overview/ap) into the
 * shapes ./overviewSelectors.js already works with, so the rest of the
 * dashboard — KPI cards, charts, tables, queues — did not have to change when
 * AP moved from sample data to the real API.
 *
 * The backend owns every AP figure. This file only converts: decimal strings to
 * numbers for the charts, ISO dates to the month keys the trend uses, and the
 * backend's snake_case to the camelCase the views read. Nothing is summed,
 * filtered or re-derived here — if a number looks wrong, it is wrong in
 * finance_overview_service.py, not in this file.
 */
import { AGEING_BUCKETS } from "./overviewSelectors";

/** Decimal string ("1234.50") to a number. Amounts are formatted for display
 * elsewhere; charts and totals need numbers. */
const num = (value) => (value == null ? 0 : Number(value));

const EMPTY_METRICS = {
  billed: 0, billedCount: 0, paid: 0, outstanding: 0, overdue: 0, overdueCount: 0,
  pendingCount: 0, pendingAmount: 0, readyCount: 0, readyAmount: 0,
};

/** The AP shape the rest of the dashboard expects when the module has no data
 * to show — an unfiltered zero state, never a half-built model. */
export const EMPTY_AP = {
  currency: "INR",
  currencyNote: null,
  metrics: { ...EMPTY_METRICS, snapshot: { total: 0, overdue: 0, overdueCount: 0, ageing: AGEING_BUCKETS.map((b) => ({ ...b, amount: 0, count: 0 })), parties: {} } },
  prevMetrics: null,
  monthlyByMonth: {},
  vendors: [],
  spendByCategory: [],
  queues: { approvals: [], overdue: [], upcoming: [] },
};

function toMetrics(metrics, ageing) {
  if (!metrics) return null;
  return {
    billed: num(metrics.billed),
    billedCount: metrics.billed_count ?? 0,
    paid: num(metrics.paid),
    outstanding: num(metrics.outstanding),
    overdue: num(metrics.overdue),
    overdueCount: metrics.overdue_count ?? 0,
    pendingCount: metrics.pending_count ?? 0,
    pendingAmount: num(metrics.pending_amount),
    readyCount: metrics.ready_count ?? 0,
    readyAmount: num(metrics.ready_amount),
    // The ageing breakdown belongs to the selected period's snapshot only; the
    // comparison period gets the same totals without a bucket split, which is
    // all the deltas need.
    snapshot: {
      total: num(metrics.outstanding),
      overdue: num(metrics.overdue),
      overdueCount: metrics.overdue_count ?? 0,
      ageing: (ageing ?? []).map((b) => ({ key: b.key, label: b.label, amount: num(b.amount), count: b.count })),
      parties: {},
    },
  };
}

/** A queue row in the same shape as the AR and expense rows it sits beside in
 * model.queues, so NeedsAttention and the work lists treat all three alike. */
function toQueueRow(item) {
  return {
    id: item.invoice_id,
    module: "ap",
    ref: item.number,
    party: item.vendor,
    partyId: item.vendor_id,
    department: item.department,
    category: item.category,
    date: item.invoice_date,
    dueDate: item.due_date,
    // Queue rows show what is still owed, not the face value of the bill.
    amount: num(item.balance),
    invoiceAmount: num(item.amount),
    balance: num(item.balance),
    currency: item.currency,
    status: item.status_label || item.status,
    statusCode: item.status,
    kind: item.kind,
    waitingSince: item.waiting_since,
    ageDays: item.age_days ?? 0,
    daysOverdue: item.kind === "Payable overdue" ? item.age_days ?? 0 : 0,
    exception: item.exception,
  };
}

/**
 * @param {Object|null} payload FinanceOverviewApDTO, or null before it loads.
 * @returns the AP block buildOverviewModel takes as its `ap` argument.
 */
export function adaptApOverview(payload) {
  if (!payload) return EMPTY_AP;

  const queues = payload.queues ?? {};
  return {
    currency: payload.currency ?? "INR",
    currencyNote: payload.currency_note ?? null,
    metrics: toMetrics(payload.metrics, payload.ageing) ?? EMPTY_AP.metrics,
    prevMetrics: toMetrics(payload.prev_metrics, null),
    // Keyed by the month's first day ("2026-12-01"), which is exactly the key
    // trendMonths() builds, so the chart can look each month up directly and
    // show a gap where AP has nothing rather than an invented zero.
    monthlyByMonth: Object.fromEntries(
      (payload.monthly ?? []).map((m) => [m.month, { billed: num(m.billed), paid: num(m.paid) }])
    ),
    vendors: (payload.vendors ?? []).map((v) => ({
      id: v.vendor_id,
      name: v.name,
      category: v.category,
      department: v.department,
      terms: v.terms,
      billed: num(v.billed),
      paid: num(v.paid),
      outstanding: num(v.outstanding),
      overdue: num(v.overdue),
      current: num(v.current),
      open: v.open_count ?? 0,
      paidInvoices: v.paid_invoices ?? 0,
      onTimePct: v.on_time_pct ?? null,
    })),
    spendByCategory: (payload.spend_by_category ?? []).map((c) => ({
      name: c.category,
      amount: num(c.amount),
      count: c.count ?? 0,
    })),
    queues: {
      approvals: (queues.approvals ?? []).map(toQueueRow),
      overdue: (queues.overdue ?? []).map(toQueueRow),
      upcoming: (queues.upcoming ?? []).map(toQueueRow),
    },
  };
}

export default adaptApOverview;

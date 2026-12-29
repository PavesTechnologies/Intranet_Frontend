/**
 * Turns the backend's AR payload (GET /api/v1/finance-overview/ar) into the
 * shapes ./overviewSelectors.js works with, so the rest of the dashboard — KPI
 * cards, charts, tables, queues — did not have to change when AR moved from
 * sample data to the real API.
 *
 * The backend owns every AR figure. This file only converts: decimal strings
 * to numbers for the charts, the trend's "2026-12" month keys to the
 * "2026-12-01" keys trendMonths() builds, and the backend's risk codes to the
 * labels the table prints. Nothing is summed, filtered or re-derived here — if
 * a number looks wrong, it is wrong in FinanceOverviewServiceImpl.java, not in
 * this file.
 */
import { AGEING_BUCKETS } from "./overviewSelectors";

/** Decimal string ("1234.50") to a number. Amounts are formatted for display
 * elsewhere; charts and totals need numbers. */
const num = (value) => (value == null ? 0 : Number(value));

/** The backend's risk codes, in the words the customer table prints. */
const RISK_LABEL = { AT_RISK: "At risk", WATCH: "Watch", GOOD: "Good" };

const EMPTY_SNAPSHOT = {
  total: 0,
  overdue: 0,
  overdueCount: 0,
  ageing: AGEING_BUCKETS.map((b) => ({ ...b, amount: 0, count: 0 })),
  parties: {},
};

const EMPTY_METRICS = {
  invoiced: 0, invoiceCount: 0, collected: 0, outstanding: 0, overdue: 0,
  overdueCount: 0, opening: 0, collectionRate: 0, pendingCount: 0, pendingAmount: 0,
  snapshot: EMPTY_SNAPSHOT,
};

/** The AR shape the rest of the dashboard expects when the module has no data
 * to show — an unfiltered zero state, never a half-built model. */
export const EMPTY_AR = {
  currency: "INR",
  notes: [],
  metrics: EMPTY_METRICS,
  prevMetrics: null,
  monthlyByMonth: {},
  customers: [],
  queues: { approvals: [], overdue: [] },
};

/** The ageing split, in the bucket order the chart and legend expect. */
function toAgeing(aging) {
  const byKey = Object.fromEntries((aging ?? []).map((b) => [b.key, b]));
  return AGEING_BUCKETS.map((b) => ({
    ...b,
    amount: num(byKey[b.key]?.amount),
    count: byKey[b.key]?.count ?? 0,
  }));
}

/**
 * The selected period's figures. `aging` and `customers` belong to the
 * selected period's snapshot only; the comparison period gets the same totals
 * without a bucket or party split, which is all the deltas need.
 */
function toMetrics(payload, { prior = false } = {}) {
  if (!payload) return null;
  const pick = (metric) => (prior ? num(metric?.prior) : num(metric?.current));
  const pickCount = (metric) => (prior ? metric?.priorCount ?? 0 : metric?.count ?? 0);

  return {
    invoiced: pick(payload.invoiced),
    invoiceCount: pickCount(payload.invoiced),
    collected: pick(payload.collected),
    outstanding: pick(payload.outstanding),
    overdue: pick(payload.overdue),
    overdueCount: pickCount(payload.overdue),
    opening: prior ? 0 : num(payload.openingOutstanding),
    collectionRate: prior ? 0 : num(payload.collectionRate),
    // Invoices waiting for approval are a live queue, not a period figure, so
    // the comparison period carries the same count: its delta is nil by
    // definition rather than by accident.
    pendingCount: payload.pendingApproval?.count ?? 0,
    pendingAmount: num(payload.pendingApproval?.current),
    snapshot: {
      total: pick(payload.outstanding),
      overdue: pick(payload.overdue),
      overdueCount: pickCount(payload.overdue),
      ageing: prior ? EMPTY_SNAPSHOT.ageing : toAgeing(payload.aging),
      parties: {},
    },
  };
}

/** A queue row in the same shape as the AP and expense rows it sits beside in
 * model.queues, so NeedsAttention and the work lists treat all three alike. */
function toQueueRow(item) {
  const overdue = item.kind === "OVERDUE_RECEIVABLE";
  return {
    id: item.invoiceId,
    module: "ar",
    ref: item.invoiceNumber,
    project: item.projectName,
    party: item.clientName,
    partyId: item.clientId,
    date: null,
    dueDate: item.dueDate,
    amount: num(item.amount),
    balance: num(item.amount),
    status: overdue ? "Overdue" : "Pending Approval",
    kind: overdue ? "Receivable overdue" : "Invoice approval",
    waitingSince: overdue ? item.dueDate : null,
    ageDays: item.ageDays ?? 0,
    daysOverdue: overdue ? item.ageDays ?? 0 : 0,
  };
}

/**
 * @param {Object|null} payload ArFinanceOverviewDto, or null before it loads.
 * @returns the AR block buildOverviewModel takes as its `ar` argument.
 */
export function adaptArOverview(payload) {
  if (!payload) return EMPTY_AR;

  const attention = payload.needsAttention ?? [];
  return {
    currency: payload.currency ?? "INR",
    notes: payload.notes ?? [],
    metrics: toMetrics(payload) ?? EMPTY_AR.metrics,
    prevMetrics: toMetrics(payload, { prior: true }),
    // Keyed by the month's first day ("2026-12-01"), which is exactly the key
    // trendMonths() builds, so the chart can look each month up directly and
    // show a gap where AR has nothing rather than an invented zero.
    monthlyByMonth: Object.fromEntries(
      (payload.trend ?? []).map((m) => [
        `${m.month}-01`,
        { invoiced: num(m.invoiced), collected: num(m.collected) },
      ])
    ),
    customers: (payload.customers ?? []).map((c) => ({
      id: c.id,
      name: c.name,
      invoiced: num(c.invoiced),
      collected: num(c.collected),
      outstanding: num(c.outstanding),
      overdue: num(c.overdue),
      current: num(c.current),
      open: c.openCount ?? 0,
      oldestDays: c.oldestOverdueDays ?? 0,
      avgDaysToPay: c.avgDaysToPay ?? null,
      risk: RISK_LABEL[c.risk] ?? "Good",
    })),
    queues: {
      approvals: attention.filter((i) => i.kind === "PENDING_APPROVAL").map(toQueueRow),
      overdue: attention.filter((i) => i.kind === "OVERDUE_RECEIVABLE").map(toQueueRow),
    },
  };
}

export default adaptArOverview;

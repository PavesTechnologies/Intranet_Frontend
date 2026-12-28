import { describe, it, expect } from "vitest";
import { OVERVIEW_DATA, VENDORS } from "./overviewMockData";
import { buildOverviewModel } from "./overviewSelectors";
import { findPeriod, previousRange } from "./periods";

const sum = (list, pick) => list.reduce((s, x) => s + pick(x), 0);

// FY 2025-26 is no longer offered in the period picker (only 2026 is), but the selectors still handle it.
const UNLISTED = { "y-2025": { start: "2025-04-01", end: "2026-03-31" } };

function modelFor(granularity, periodId, filters = {}) {
  const p = UNLISTED[periodId] ?? findPeriod(granularity, periodId);
  const range = { start: p.start, end: p.end };
  return buildOverviewModel(OVERVIEW_DATA, {
    range,
    prevRange: previousRange(range, granularity),
    filters: { customer: "all", vendor: "all", department: "all", ...filters },
    vendors: VENDORS,
  });
}

const CASES = [
  ["year", "y-2026", {}],
  ["quarter", "q-2026-3", {}],
  ["month", "m-2026-11", {}],
  ["year", "y-2025", { customer: "C-1004", department: "Sales" }],
  ["quarter", "q-2026-2", { vendor: "V-2006", department: "Operations" }],
];

describe("Financial Overview sample data", () => {
  it("is deterministic (same figures on every load)", () => {
    expect(OVERVIEW_DATA.arInvoices.length).toBeGreaterThan(300);
    expect(OVERVIEW_DATA.arInvoices[0].number).toBe("INV-2425-0001");
    const a = modelFor("year", "y-2026");
    const b = modelFor("year", "y-2026");
    expect(a.overall).toEqual(b.overall);
  });

  it.each(CASES)("KPIs, charts and breakdowns reconcile (%s %s %j)", (g, id, filters) => {
    const m = modelFor(g, id, filters);
    const selected = m.monthly.filter((x) => x.selected);
    const close = (a, b) => expect(Math.round(a)).toBe(Math.round(b));

    close(sum(selected, (x) => x.invoiced), m.ar.invoiced);
    close(sum(selected, (x) => x.collected), m.ar.collected);
    close(sum(selected, (x) => x.paid), m.ap.paid);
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

  it("pending-approval KPI matches the live approvals queue for a period ending today", () => {
    const m = modelFor("year", "y-2026");
    expect(m.overall.pendingApprovals).toBe(m.queues.approvals.length);
    expect(Math.round(m.overall.pendingApprovalsAmount)).toBe(Math.round(sum(m.queues.approvals, (r) => r.amount)));
    expect(m.queues.reimbursements.length).toBe(m.exp.awaitingCount);
  });

  it("overdue queue matches today's overdue KPIs per module", () => {
    const m = modelFor("year", "y-2026");
    expect(m.queues.overdue.filter((r) => r.module === "ar").length).toBe(m.ar.overdueCount);
    expect(m.queues.overdue.filter((r) => r.module === "ap").length).toBe(m.ap.overdueCount);
  });

  it("applies party filters to the matching module only", () => {
    const all = modelFor("year", "y-2026");
    const m = modelFor("year", "y-2026", { customer: "C-1001" });
    expect(m.customers.every((c) => c.id === "C-1001")).toBe(true);
    expect(m.ar.outstanding).toBeLessThan(all.ar.outstanding);
    expect(m.ap).toEqual(all.ap);
  });

  it("hides comparisons when the previous period predates the sample history", () => {
    expect(modelFor("year", "y-2025").hasComparison).toBe(false);
    expect(modelFor("year", "y-2026").hasComparison).toBe(true);
  });
});

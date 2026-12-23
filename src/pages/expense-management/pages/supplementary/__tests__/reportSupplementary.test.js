import { describe, expect, it } from "vitest";
import { draftClaim, gstFromNotes, supplementaryRows, supplementaryTotal } from "../reportSupplementary";

const claim = (status, total, items = []) => ({ claimId: status, claimNumber: `SUP-${status}`, status, totalAmount: total, currencyCode: "INR", costCenterName: "Engineering", items });
const item = (id, amount, notes) => ({ claimItemId: id, amount, categoryId: "c1", merchantName: `M-${id}`, expenseDate: "2026-11-14", notes, receipts: [] });

describe("supplementary expenses on the original report", () => {
  it("counts each claim still claiming money once, and never a cancelled or rejected one", () => {
    const claims = [
      claim("DRAFT", 3450), claim("SETTLED", 483), claim("CANCELLED", 999),
      claim("MANAGER_REJECTED", 100), claim("FINANCE_REJECTED", 200), claim("PENDING_FINANCE", 50.25),
    ];
    expect(supplementaryTotal(claims)).toBe(3983.25);
    expect(supplementaryTotal([])).toBe(0);
  });

  it("adds new late bills to the open draft, never to a submitted claim", () => {
    expect(draftClaim([claim("PENDING_MANAGER", 1), claim("DRAFT", 2)]).status).toBe("DRAFT");
    expect(draftClaim([claim("PENDING_MANAGER", 1), claim("CLARIFICATION_REQUIRED", 2)])).toBeNull();
  });

  it("lists every expense of every claim except cancelled ones, typed Supplementary, with the GST read off the bill", () => {
    const rows = supplementaryRows(
      [claim("DRAFT", 3450, [item("a", 3450, "GST on receipt: 150.00 · Invoice: X")]), claim("CANCELLED", 10, [item("b", 10)])],
      [{ categoryId: "c1", categoryName: "Accommodation" }],
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ type: "SUPPLEMENTARY", amount: 3450, taxAmount: 150, categoryName: "Accommodation", costCenterName: "Engineering", currencyCode: "INR" });
    expect(gstFromNotes("no tax")).toBeNull();
  });
});

describe("supplementaryBreakdown", () => {
  const claim = (status, items) => ({ claimId: status, status, items });
  it("counts expenses, amount before GST, GST and total over claims still claiming money", async () => {
    const { supplementaryBreakdown } = await import("../reportSupplementary");
    const claims = [
      claim("PENDING_MANAGER", [{ amount: 118, taxAmount: 18 }, { amount: 50, notes: "GST on receipt: 2.38" }]),
      claim("FINANCE_REJECTED", [{ amount: 999, taxAmount: 99 }]),
      claim("CANCELLED", [{ amount: 500 }]),
    ];
    expect(supplementaryBreakdown(claims)).toEqual({ count: 2, beforeGst: 147.62, gst: 20.38, total: 168 });
  });
  it("is all zero without claims", async () => {
    const { supplementaryBreakdown } = await import("../reportSupplementary");
    expect(supplementaryBreakdown([])).toEqual({ count: 0, beforeGst: 0, gst: 0, total: 0 });
  });
});

describe("supplementaryMilestone", () => {
  const c = (status, extra = {}) => ({ claimId: `${status}-${Math.random()}`, status, items: [], ...extra });
  it("is absent without claims, or with only cancelled ones", async () => {
    const { supplementaryMilestone } = await import("../reportSupplementary");
    expect(supplementaryMilestone([])).toBeNull();
    expect(supplementaryMilestone([c("CANCELLED")])).toBeNull();
  });
  it("is in progress with the least advanced open claim's status and the date it was sent", async () => {
    const { supplementaryMilestone } = await import("../reportSupplementary");
    expect(supplementaryMilestone([c("PENDING_MANAGER", { submittedAt: "2026-12-23T10:00:00" })]))
      .toMatchObject({ state: "current", caption: "Waiting for manager", date: "2026-12-23T10:00:00" });
    expect(supplementaryMilestone([c("SETTLED"), c("PENDING_FINANCE")]).caption).toBe("Waiting for Finance · 2 claims");
  });
  it("is done when every open claim is paid, dated with the last payment; rejected ones aside", async () => {
    const { supplementaryMilestone } = await import("../reportSupplementary");
    expect(supplementaryMilestone([c("SETTLED", { settledAt: "2026-12-20" }), c("SETTLED", { settledAt: "2026-12-24" }), c("FINANCE_REJECTED")]))
      .toMatchObject({ state: "done", caption: "2 claims paid", date: "2026-12-24" });
  });
  it("is stopped when every claim was rejected", async () => {
    const { supplementaryMilestone } = await import("../reportSupplementary");
    expect(supplementaryMilestone([c("MANAGER_REJECTED")])).toMatchObject({ state: "stopped", caption: "Rejected by manager" });
  });
});

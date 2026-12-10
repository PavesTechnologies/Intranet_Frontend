import { describe, it, expect } from "vitest";
import { advanceMovementHint } from "../MyAdvancesPage";

const fig = (o = {}) => ({
  paidOut: true, requested: 3000, approved: 3000, approvedKnown: true, disbursed: 3000,
  carriedIn: 0, consumed: 0, approvedConsumed: 0, salaryDeducted: 0, otherRepaid: 0,
  carriedForward: 0, owedToEmployee: 0, held: 3000, outstanding: 3000, ...o,
});

describe("advanceMovementHint", () => {
  it("is empty until the advance is disbursed", () => {
    expect(advanceMovementHint(fig({ paidOut: false }))).toBeNull();
  });

  it("lists requested to utilised, with Remaining as the line under the divider", () => {
    const h = advanceMovementHint(fig({ consumed: 1200, approvedConsumed: 1200 }), 1800);
    expect(h.parts.map((p) => p.label)).toEqual(["Requested", "Approved", "Disbursed", "Utilised against claims"]);
    expect(h.parts.find((p) => p.key === "used").amount).toBe(1200);
    expect(h).toMatchObject({ total: 1800, totalLabel: "Remaining", note: "Settle with bills, refund or carry forward" });
  });

  it("uses the server balance as Remaining, so it matches the Outstanding column", () => {
    expect(advanceMovementHint(fig({ outstanding: 999 }), 2500).total).toBe(2500);
  });

  it("shows only the movements that happened", () => {
    const h = advanceMovementHint(fig({ consumed: 2000, approvedConsumed: 2000, carriedForward: 1000 }), 0);
    expect(h.parts.map((p) => p.key)).toEqual(["requested", "approved", "paid", "used", "carriedOut"]);
    expect(h.note).toBe("Fully settled");
  });

  it("says when the employee is owed money, and when the balance is overdue", () => {
    expect(advanceMovementHint(fig({ owedToEmployee: 400 }), 0)).toMatchObject({ totalLabel: "Payable to you", total: 400 });
    expect(advanceMovementHint(fig(), 3000, true).note).toBe("Overdue, settle it now");
  });
});

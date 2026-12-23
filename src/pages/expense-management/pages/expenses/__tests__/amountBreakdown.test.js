import { describe, expect, it } from "vitest";
import { amountBreakdown } from "../MyExpensesPage";

describe("amountBreakdown (info icon on every Total Amount)", () => {
  it("explains a fully paid report too, not only split ones", () => {
    const parts = amountBreakdown({ reportStatus: "REIMBURSED", totalAmount: 4007.82, reimbursableAmount: 4007.82, paidAmount: 4007.82 });
    expect(parts).toEqual([expect.objectContaining({ label: "Credited to bank account", amount: 4007.82 })]);
  });

  it("lists every part of a split settlement, adding up to the total", () => {
    const parts = amountBreakdown({ reportStatus: "APPROVED", cashAdvanceId: "a1", totalAmount: 2059.55, reimbursableAmount: 59.55, paidAmount: 59.55 });
    expect(parts.map((p) => p.label)).toEqual(["Adjusted against advance", "Credited to bank account"]);
    expect(parts.reduce((n, p) => n + p.amount, 0)).toBeCloseTo(2059.55);
  });

  it("names the stage for reports not yet approved", () => {
    expect(amountBreakdown({ reportStatus: "DRAFT", totalAmount: 0 })[0].label).toBe("Draft · not yet submitted");
    expect(amountBreakdown({ reportStatus: "AWAITING_CORRECTION", totalAmount: 500 })[0].label).toBe("Returned for correction");
    expect(amountBreakdown({ reportStatus: "PENDING_MANAGER_APPROVAL", totalAmount: 500 })[0]).toMatchObject({ label: "Under approval · not yet payable", amount: 500 });
  });
});

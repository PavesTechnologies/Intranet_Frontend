import { describe, expect, it, vi } from "vitest";

vi.mock("@/pages/expense-management/api/cashAdvanceApi", () => ({ cashAdvanceApi: {} }));
vi.mock("@/pages/expense-management/api/recoveryApi", () => ({ recoveryApi: {} }));

import { reportMoney, settlementColumns } from "../ReportMoneyCells";

describe("Requested, Approved and Total for expense and settlement rows", () => {
  it("expense pending: requested is the total, not approved yet", () => {
    expect(reportMoney({ reportStatus: "PENDING_APPROVAL", totalAmount: 844.4, reimbursableAmount: 844.4 }))
      .toMatchObject({ state: "pending", requested: 844.4, approved: null, total: 844.4, fromAdvance: 0 });
  });

  it("settlement pending: Requested is the claim; the advance's live balance comes off what is to pay", () => {
    const pending = { reportStatus: "PENDING_FINANCE_VERIFICATION", totalAmount: 4586.4, reimbursableAmount: 4586.4, cashAdvanceId: "a" };
    expect(reportMoney(pending, 2000)).toMatchObject({ requested: 4586.4, toPay: 2586.4, fromAdvance: 2000, total: 4586.4 });
    // Balance not loaded yet: the whole total is requested until it is.
    expect(reportMoney(pending, null)).toMatchObject({ requested: 4586.4, toPay: 4586.4, fromAdvance: 0 });
  });

  it("settlement approved and paid: approved is the claim, the payment is the part above the advance", () => {
    expect(reportMoney({
      reportStatus: "APPROVED", totalAmount: 2059.55, reimbursableAmount: 59.55, cashAdvanceId: "a",
      paymentConfirmation: { amountPaid: 59.55 },
    })).toMatchObject({ requested: 2059.55, approved: 2059.55, toPay: 59.55, total: 2059.55, fromAdvance: 2000, paid: 59.55 });
  });

  it("settlement fully covered by the advance: nothing to pay", () => {
    expect(reportMoney({ reportStatus: "APPROVED", totalAmount: 645.75, reimbursableAmount: 0, cashAdvanceId: "a" }))
      .toMatchObject({ requested: 645.75, approved: 645.75, toPay: 0, total: 645.75, fromAdvance: 645.75 });
  });

  it("rejected", () => {
    expect(reportMoney({ reportStatus: "REJECTED", totalAmount: 100 })).toMatchObject({ state: "rejected", approved: null });
  });

  describe("settlement rows follow the advance (as on the employee's advance panel)", () => {
    // Client visit 4: 2,000 disbursed, 645.75 of bills, 1,354.25 recovered from salary, nothing left.
    const visit4Flow = {
      advance: { outstandingBalance: 0 },
      figures: { paidOut: true, disbursed: 2000, carriedIn: 0 },
      lines: [
        { key: "paid", value: 2000 },
        { key: "used", value: 645.75 },
        { key: "salary", value: 1354.25 },
        { key: "remaining", value: 0 },
      ],
    };

    it("bills below the advance: Requested is the advance, Total is split as the advance moved", () => {
      const m = reportMoney({ reportStatus: "APPROVED", totalAmount: 645.75, reimbursableAmount: 0, cashAdvanceId: "a" });
      const cols = settlementColumns(m, visit4Flow);
      expect(cols.requested).toBe(2000);
      expect(m.approved).toBe(645.75);
      expect(cols.total).toBe(2000);
      expect(cols.parts.map((p) => [p.label, p.amount])).toEqual([
        ["Utilised against claims", 645.75], ["Salary deduction", 1354.25], ["Remaining", 0],
      ]);
    });

    it("bills above the advance: Total is the bills, split into the advance's part and what AP paid", () => {
      const m = reportMoney({
        reportStatus: "APPROVED", totalAmount: 2059.55, reimbursableAmount: 59.55, cashAdvanceId: "a",
        paymentConfirmation: { amountPaid: 59.55 },
      });
      const cols = settlementColumns(m, { ...visit4Flow, lines: [] });
      expect(cols.requested).toBe(2000);
      expect(cols.total).toBe(2059.55);
      expect(cols.parts.map((p) => [p.label, p.amount])).toEqual([["Covered by cash advance", 2000], ["Paid by AP", 59.55]]);
    });

    it("while the advance loads, Requested waits rather than guessing", () => {
      const m = reportMoney({ reportStatus: "APPROVED", totalAmount: 645.75, reimbursableAmount: 0, cashAdvanceId: "a" });
      expect(settlementColumns(m, null)).toMatchObject({ requested: null, total: 645.75 });
    });
  });
});

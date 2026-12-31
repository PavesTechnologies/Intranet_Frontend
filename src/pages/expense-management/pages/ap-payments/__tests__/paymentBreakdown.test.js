import { describe, expect, it } from "vitest";
import { breakdownSummary, paidByLabel, paymentBreakdown } from "../paymentBreakdown";

const money = (v) => `₹${Number(v).toLocaleString("en-IN")}`;

describe("AP payment breakdown", () => {
  it("takes the company-card lines out, so the parts add up to what AP pays", () => {
    const item = { grossAmount: 10750, reimbursableAmount: 2750, companyCardAmount: 8000, companyCardLineCount: 1, advanceOffsetAmount: 0, writtenOffAmount: 0, otherDeductionAmount: 0 };
    const b = paymentBreakdown(item);
    expect(b.deductions.map((d) => [d.key, d.amount])).toEqual([["companyCard", 8000]]);
    expect(b.deductions[0].hint).toMatch(/1 line the company paid directly/);
    expect(b.claimed - b.deductions.reduce((s, d) => s + d.amount, 0)).toBe(b.toPay);
    expect(breakdownSummary(item, money)).toBe("₹10,750 claimed − ₹8,000 company card");
  });

  it("names the cash advance and a company card together", () => {
    const b = paymentBreakdown({ grossAmount: 12000, reimbursableAmount: 1000, companyCardAmount: 6000, companyCardLineCount: 2, advanceOffsetAmount: 5000 });
    expect(b.deductions.map((d) => d.label)).toEqual(["Paid by company card", "Covered by cash advance"]);
  });

  it("works with an older backend: company card from the lines, the rest as other adjustments", () => {
    const lines = [
      { baseAmount: 8000, employeePaymentMethod: "COMPANY_CARD" },
      { baseAmount: 2750, employeePaymentMethod: "CASH" },
    ];
    const b = paymentBreakdown({ totalAmount: 10750, reimbursableAmount: 2000 }, lines);
    expect(b.deductions.map((d) => [d.key, d.amount])).toEqual([["companyCard", 8000], ["other", 750]]);
  });

  it("shows nothing taken off when the full claim is owed", () => {
    const item = { grossAmount: 500, reimbursableAmount: 500 };
    expect(paymentBreakdown(item).deductions).toEqual([]);
    expect(breakdownSummary(item, money)).toBeNull();
  });

  it("names how each line was paid", () => {
    expect(paidByLabel({ employeePaymentMethod: "COMPANY_CARD" })).toBe("Company card");
    expect(paidByLabel({ employeePaymentMethod: "UPI" })).toBe("UPI");
    expect(paidByLabel({})).toBe("Not given");
  });
});

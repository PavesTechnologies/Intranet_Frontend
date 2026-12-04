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

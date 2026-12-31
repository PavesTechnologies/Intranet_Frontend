import React, { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

const EXEMPT = { taxCodeId: "exempt", taxCode: "EXEMPT", taxName: "Exempt / Nil rated", taxType: "EXEMPT", ratePercent: 0 };
const GST5 = { taxCodeId: "gst5", taxCode: "GST5", taxName: "GST 5%", taxType: "CGST_SGST", ratePercent: 5 };

vi.mock("@/pages/expense-management/api/expenseReportsApi", () => ({
  taxService: {
    applicable: vi.fn(() => Promise.resolve({ data: { data: { options: [EXEMPT, GST5], defaultTaxCodeId: "gst5" } } })),
    calculate: vi.fn(() => Promise.resolve({ data: { data: {} } })),
  },
}));

import TaxBreakdownPanel, { emptyTaxValue, scannedTaxOption, taxRequestFieldsForConfirm, taxValueFromOcr, zeroRatedOption } from "../TaxBreakdownPanel";
import PolicyStatusBadge, { policyReasonSummary } from "../PolicyStatusBadge";

function Harness({ initial, onValue }) {
  const [value, setValue] = useState(initial);
  onValue(value);
  return (
    <TaxBreakdownPanel amount="350" currencyId="inr" expenseDate="2026-12-13" categoryId="meals" value={value} onChange={setValue} />
  );
}

describe("scanned bill tax: read from the bill, never assumed", () => {
  const GST12 = { taxCodeId: "gst12", taxCode: "GST12", taxName: "GST 12%", taxType: "CGST_SGST", ratePercent: 12 };

  it("marks every scanned value, keeping the bill's tax", () => {
    expect(taxValueFromOcr(null)).toMatchObject({ fromScan: true, override: false, enteredTax: "" });
    expect(taxValueFromOcr("17.00")).toMatchObject({ fromScan: true, override: true, enteredTax: "17.00" });
  });

  it("picks 0% when the bill has no tax, and the matching rate when it has", () => {
    expect(zeroRatedOption([GST5, EXEMPT])).toBe(EXEMPT);
    expect(scannedTaxOption([EXEMPT, GST5, GST12], "gst12", 1250, 0)).toBe(EXEMPT);
    expect(scannedTaxOption([EXEMPT, GST5, GST12], "gst12", 357, 17)).toBe(GST5); // 5%, not the category's 12%
    expect(scannedTaxOption([EXEMPT, GST5, GST12], "gst12", 100, 40)).toBeNull(); // fits no rate: nothing forced
  });

  it("selects Exempt for a scanned bill with no tax, not the category default", async () => {
    let latest;
    render(<Harness initial={taxValueFromOcr(null)} onValue={(v) => (latest = v)} />);
    await waitFor(() => expect(latest.taxCodeId).toBe("exempt"));
    expect(screen.getByText(/scanned bill shows no tax/i)).toBeInTheDocument();
    // nothing to choose: no code list, the tax is 0
    expect(screen.queryByLabelText("Tax code")).toBeNull();
    expect(screen.getByText("No tax · 0.00")).toBeInTheDocument();
    expect(screen.queryByText("Receipt shows different tax")).toBeNull();
  });

  it("never sends the category's assumed tax for a scanned bill saved before its code settled", () => {
    const categoryPreview = { taxCodeId: "gst12", taxAmount: 133.92 };
    // saved before the codes loaded: no figure, the server takes the bill's own tax
    expect(taxRequestFieldsForConfirm(taxValueFromOcr(null), categoryPreview)).toMatchObject({ taxCodeId: null, taxAmount: null });
    // Exempt picked, preview still the category's
    expect(taxRequestFieldsForConfirm({ ...taxValueFromOcr(null), taxCodeId: "exempt" }, categoryPreview)).toMatchObject({ taxCodeId: "exempt", taxAmount: null });
    // settled: the chosen code's own calculation
    expect(taxRequestFieldsForConfirm({ ...taxValueFromOcr(null), taxCodeId: "exempt" }, { taxCodeId: "exempt", taxAmount: 0 })).toMatchObject({ taxAmount: 0 });
    // the bill's tax is always sent as read
    expect(taxRequestFieldsForConfirm(taxValueFromOcr("17.00"), categoryPreview)).toMatchObject({ taxAmount: 17 });
    // a manual entry still sends the calculation
    expect(taxRequestFieldsForConfirm({ ...emptyTaxValue }, categoryPreview)).toMatchObject({ taxAmount: 133.92 });
  });

  it("keeps the category default for a manual entry", async () => {
    let latest;
    render(<Harness initial={{ ...emptyTaxValue }} onValue={(v) => (latest = v)} />);
    await screen.findByRole("option", { name: /GST5/ });
    expect(latest.taxCodeId).toBeNull();
  });
});

describe("policy badge reason", () => {
  const missingReceipt = { violationId: "v1", ruleType: "RECEIPT_REQUIRED", enforcementType: "BLOCK", message: "Category Meals requires a receipt, but none is attached" };

  it("summarises the unexplained violations", () => {
    expect(policyReasonSummary([missingReceipt])).toBe("Receipt missing");
    expect(policyReasonSummary([missingReceipt, { ruleType: "AMOUNT_LIMIT", enforcementType: "WARN" }])).toBe("Receipt missing +1 more");
    expect(policyReasonSummary([{ ...missingReceipt, justification: "explained" }])).toBe("");
  });

  it("shows why a line is blocked under the badge", () => {
    render(<PolicyStatusBadge lineStatus="BLOCKED" policyWarnings={[missingReceipt]} />);
    expect(screen.getByText("Blocked")).toBeInTheDocument();
    expect(screen.getByText("Receipt missing")).toBeInTheDocument();
  });

  it("shows no reason on an active line", () => {
    render(<PolicyStatusBadge lineStatus="ACTIVE" policyWarnings={[]} />);
    expect(screen.queryByText("Receipt missing")).toBeNull();
  });
});

import { describe, expect, it } from "vitest";
import { render, screen, within } from "@testing-library/react";
import SummaryPanel from "../SummaryPanel";

const line = { baseAmount: 250, netAmount: 238.1, taxAmount: 11.9, exchangeRate: 1, baseCurrencyCode: "INR" };
const report = { status: "PENDING_APPROVAL", baseCurrencyCode: "INR" };

describe("SummaryPanel breakdown", () => {
  it("keeps the simple rows when there is no supplementary claim", () => {
    const { container } = render(<SummaryPanel report={report} lineItems={[line]} />);
    expect(container.querySelector("[data-summary-breakdown]")).toBeNull();
    expect(screen.getByText("Amount before GST")).toBeInTheDocument();
    expect(screen.getByText("Total incl. GST")).toBeInTheDocument();
  });

  it("shows expenses, supplementary and their total, each adding up", () => {
    const claims = [{ claimId: "c1", status: "PENDING_MANAGER", items: [{ claimItemId: "i1", amount: 118, taxAmount: 18 }] }];
    const { container } = render(<SummaryPanel report={report} lineItems={[line]} supplementaryClaims={claims} />);
    const table = container.querySelector("[data-summary-breakdown] table");
    const cells = (label) => within(table).getByText(label).closest("tr").querySelectorAll("td");
    const values = (label) => [...cells(label)].slice(1).map((td) => td.textContent);
    expect(values("No. of expenses")).toEqual(["1", "1", "2"]);
    expect(values("Before GST")).toEqual(["238.10", "100.00", "338.10"]);
    expect(values("GST")).toEqual(["11.90", "18.00", "29.90"]);
    expect(values("Total incl. GST")).toEqual(["250.00", "118.00", "368.00"]);
    expect(screen.getByText(/1 expense \+ 1 supplementary/)).toBeInTheDocument();
  });
});

import React from "react";
import { render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/pages/expense-management/api/cashAdvanceApi", () => ({
  cashAdvanceApi: { approvalBalance: vi.fn() },
}));
vi.mock("@/pages/expense-management/approval-engine/components/EmployeeLabel", () => ({
  default: ({ employeeId }) => <span>{employeeId === "5100023" ? "Rama Durgam" : employeeId}</span>,
}));

import { cashAdvanceApi } from "@/pages/expense-management/api/cashAdvanceApi";
import ManagerDecisionSummary, { payoutOf } from "../ManagerDecisionSummary";

const SOURCE = "aaaaaaaa-1111-2222-3333-444444444444";
const NEW = "bbbbbbbb-1111-2222-3333-444444444444";

const balanceWith = (overrides = {}) => ({
  advanceId: NEW,
  currencyCode: "INR",
  requestedAmount: 2000,
  pendingBalanceTotal: 0,
  committedAmount: 2000,
  potentialExposure: 4000,
  exposureLimit: null,
  excessOverLimit: 0,
  exceedsLimit: false,
  otherOpenAdvances: [{ advanceId: SOURCE, title: "Hyderabad client workshop", status: "SETTLEMENT_PENDING", amount: 2000, outstandingBalance: 0 }],
  managerDecision: null,
  ...overrides,
});

const setOff = (extra = {}) => ({
  treatment: "SET_OFF", justification: "use the earlier balance", decidedBy: "5100023", decidedAt: "2026-12-03T09:00:00",
  setOffSourceAdvanceId: SOURCE, setOffAmount: 500, setOffNow: 500, ...extra,
});

const advance = { advanceId: NEW, currencyCode: "INR", amount: 2000, requestedAmount: 2000 };

describe("manager decision summary for Finance", () => {
  beforeEach(() => vi.clearAllMocks());

  it("set-off: Finance sees only the cash after the manager's set-off, with nothing to propose or change", async () => {
    cashAdvanceApi.approvalBalance.mockResolvedValue(balanceWith({ managerDecision: setOff() }));
    const onPayout = vi.fn();
    render(<ManagerDecisionSummary advance={advance} onPayout={onPayout} />);

    expect(await screen.findByTestId("cash-on-approval")).toHaveTextContent("INR 1,500.00");
    expect(screen.getByText("Set off from Hyderabad client workshop")).toBeInTheDocument();
    await waitFor(() => expect(onPayout).toHaveBeenLastCalledWith(1500));
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.getByText(/Set off INR 500.00 from Hyderabad client workshop/)).toBeInTheDocument();
    expect(screen.getByText("Rama Durgam")).toBeInTheDocument();
  });

  it("set-off larger than what is still owed: carries what is left and says so", async () => {
    cashAdvanceApi.approvalBalance.mockResolvedValue(balanceWith({ managerDecision: setOff({ setOffNow: 300 }) }));
    render(<ManagerDecisionSummary advance={advance} />);

    expect(await screen.findByTestId("cash-on-approval")).toHaveTextContent("INR 1,700.00");
    expect(screen.getByText(/Only INR 300.00 of the manager's INR 500.00 set-off is still owed/)).toBeInTheDocument();
  });

  it("a blocked set-off says approval can't go through yet", async () => {
    cashAdvanceApi.approvalBalance.mockResolvedValue(balanceWith({
      managerDecision: setOff({ setOffBlockedReason: "An overdue advance cannot be carried forward." }),
    }));
    render(<ManagerDecisionSummary advance={advance} />);
    expect(await screen.findByText(/Can't approve yet: An overdue advance/)).toBeInTheDocument();
  });

  it("no decision recorded: the requested amount is the cash", async () => {
    cashAdvanceApi.approvalBalance.mockResolvedValue(balanceWith());
    render(<ManagerDecisionSummary advance={advance} />);
    expect(await screen.findByText("None recorded.")).toBeInTheDocument();
    expect(screen.getByTestId("cash-on-approval")).toHaveTextContent("INR 2,000.00");

  });

  it("above the limit: shows the manager's reason and that approving authorises it", async () => {
    cashAdvanceApi.approvalBalance.mockResolvedValue(balanceWith({
      exceedsLimit: true, excessOverLimit: 1000,
      managerDecision: { treatment: "FULL_ADVANCE", exposureExceptionJustification: "Client site visit" },
    }));
    render(<ManagerDecisionSummary advance={advance} />);
    expect(await screen.findByText(/Above the exposure limit by INR 1,000.00/)).toHaveTextContent(/Client site visit/);
  });

  it("says so when the balance cannot be loaded", async () => {
    cashAdvanceApi.approvalBalance.mockRejectedValue(new Error("down"));
    render(<ManagerDecisionSummary advance={advance} />);
    expect(await screen.findByText(/Could not load/)).toBeInTheDocument();
  });

  it("payoutOf: reduced and already-carried amounts are each counted once", () => {
    expect(payoutOf({ amount: 1000, requestedAmount: 1500 }, null)).toMatchObject({ reduction: 500, cash: 1000 });
    expect(payoutOf({ amount: 8000, carriedInAmount: 3000 }, null).cash).toBe(5000);
    // A set-off already moved in is not taken off a second time.
    expect(payoutOf({ amount: 2000, carriedInAmount: 500 }, { managerDecision: setOff() }).cash).toBe(1500);
  });
});

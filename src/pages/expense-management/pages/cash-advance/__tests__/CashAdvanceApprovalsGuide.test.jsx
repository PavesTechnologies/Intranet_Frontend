import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";

// The requests list has its own tests; here only whether it is shown matters.
vi.mock("@/pages/expense-management/approval-engine/components/CashAdvanceApprovalsList", () => ({
  default: () => <div data-testid="cash-advance-approvals-list" />,
}));

import CashAdvanceApprovalsPage from "../CashAdvanceApprovalsPage";

const renderPage = (entry = "/expense-management/cash-advance/approvals") =>
  render(
    <MemoryRouter initialEntries={[entry]}>
      <CashAdvanceApprovalsPage />
    </MemoryRouter>,
  );

describe("Cash Advance Approvals: How it works", () => {
  it("opens on the guide, and Review requests shows the list", () => {
    renderPage();
    expect(screen.getByRole("heading", { name: "Approve Cash Advances" })).toBeInTheDocument();
    expect(screen.queryByTestId("cash-advance-approvals-list")).toBeNull();

    fireEvent.click(screen.getAllByRole("button", { name: /Review requests/ })[0]);
    expect(screen.getByTestId("cash-advance-approvals-list")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Approve Cash Advances" })).toBeNull();
  });

  it("opens the list directly from a ?view=data link", () => {
    renderPage("/expense-management/cash-advance/approvals?view=data");
    expect(screen.getByTestId("cash-advance-approvals-list")).toBeInTheDocument();
  });

  it("explains each decision and what it requires", () => {
    renderPage();
    for (const heading of ["Your decisions", "How It Works", "See what's more"]) {
      expect(screen.getByRole("heading", { name: heading })).toBeInTheDocument();
    }
    fireEvent.click(screen.getByRole("tab", { name: /Set off a balance/ }));
    expect(screen.getByText(/can't be more than what is still owed on the earlier advance/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: /Defer or reject/ }));
    expect(screen.getByText("Both need a reason, which the employee sees.")).toBeInTheDocument();
  });
});

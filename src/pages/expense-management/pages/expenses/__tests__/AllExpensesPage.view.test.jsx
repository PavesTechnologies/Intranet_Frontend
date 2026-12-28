import React from "react";
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

const navigate = vi.fn();
vi.mock("react-router-dom", async (orig) => ({ ...(await orig()), useNavigate: () => navigate }));

vi.mock("@/pages/expense-management/api/useTeamExpenses", () => ({
  useTeamMembers: () => ({ data: [{ employeeId: "5100020", name: "Sindhu" }], isLoading: false }),
  useTeamExpenseReports: () => ({
    data: {
      content: [{ reportId: "r-1", reportNumber: "EXP-001", title: "Client visit", employeeId: "5100020", reportStatus: "PENDING_APPROVAL", totalAmount: 120 }],
      totalElements: 1,
      totalPages: 1,
    },
    isLoading: false,
    isError: false,
    isFetching: false,
    refetch: vi.fn(),
  }),
}));

// Stand-in for the read-only viewer: shows what it was opened with.
vi.mock("@/pages/expense-management/approval-engine/components/ExpenseReviewPanel", () => ({
  default: ({ isOpen, reportId, mode }) => (isOpen ? <div role="dialog" aria-label="Report viewer">{`${reportId} ${mode}`}</div> : null),
}));

import AllExpensesPage from "../AllExpensesPage";

describe("All Expenses - View", () => {
  it("opens a team member's report in the read-only viewer instead of the owner's edit page", () => {
    render(<MemoryRouter><AllExpensesPage /></MemoryRouter>);

    expect(screen.queryByRole("dialog", { name: "Report viewer" })).toBeNull();
    fireEvent.click(screen.getByTitle("View Report"));

    expect(screen.getByRole("dialog", { name: "Report viewer" })).toHaveTextContent("r-1 history");
    expect(navigate).not.toHaveBeenCalled();
  });
});

import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";

vi.mock("@/pages/expense-management/approval-engine/hooks/useApprovalWorkflow", () => ({
  useMyHistory: () => ({
    data: {
      content: [
        { reportId: "rep-1", reportNumber: "ER-0001", title: "Khammam client visit", employeeId: "E1", reportStatus: "APPROVED", totalAmount: 2000, createdAt: "2026-12-08T10:00:00" },
      ],
      totalPages: 1,
    },
    isPending: false,
    isError: false,
    refetch: vi.fn(),
  }),
}));
vi.mock("@/pages/expense-management/approval-engine/hooks/useApprovalLiveSync", () => ({ useApprovalLiveSync: () => {} }));
vi.mock("@/pages/expense-management/approval-engine/components/EmployeeLabel", () => ({
  default: ({ employeeId }) => <span>{employeeId}</span>,
}));
vi.mock("@/pages/expense-management/approval-engine/components/ReportMoneyCells", () => ({
  default: () => <><td /><td /><td /></>,
}));
vi.mock("@/pages/expense-management/approval-engine/components/ExpenseReviewPanel", () => ({
  default: ({ isOpen, reportId }) => (isOpen ? <div role="dialog" aria-label="Report review">{reportId}</div> : null),
}));

import ApprovalHistoryPage from "@/pages/expense-management/approval-engine/pages/ApprovalHistoryPage";

describe("ApprovalHistoryPage embedded in the approvals table", () => {
  it("opens the report review when View is clicked", () => {
    render(
      <MemoryRouter>
        <table>
          <ApprovalHistoryPage outcome="APPROVED" embedded />
        </table>
      </MemoryRouter>,
    );

    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.click(screen.getByLabelText("View ER-0001"));
    expect(screen.getByRole("dialog", { name: "Report review" })).toHaveTextContent("rep-1");
  });
});

import React from "react";
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

// The lists and their data are not under test here; only the switch between the guide and the data.
vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ hasRole: (roles) => roles.includes("Manager"), user: { employee_id: "E1" } }),
}));
vi.mock("../PendingApprovalsPage", () => ({ default: () => null }));
vi.mock("../ApprovalHistoryPage", () => ({ default: () => null }));
vi.mock("../../components/CashAdvanceApprovalsList", () => ({
  default: () => null,
  CASH_ADVANCE_APPROVALS_KEY: ["cash"],
  cashAdvanceApprovalsQuery: (status = "PENDING") => ({ queryKey: ["cash", status], queryFn: async () => ({ total: 0 }) }),
}));
vi.mock("../../components/SupplementaryApprovalsList", () => ({
  default: () => null,
  SUPP_APPROVALS_KEY: ["supp"],
  supplementaryApprovalsQuery: (tab) => ({ queryKey: ["supp", tab], queryFn: async () => [] }),
}));
vi.mock("../../components/FinanceVerificationApprovalsList", () => ({ default: () => null, FINANCE_APPROVALS_PAGE_SIZE: 10 }));
vi.mock("../../components/MyDelegateCard", () => ({ default: () => <p>My Delegate card</p> }));
vi.mock("../../components/CardRequestApprovals", () => ({ default: () => null }));
vi.mock("@/pages/expense-management/pages/finance/hooks/useFinanceVerification", () => ({
  useFinanceQueue: () => ({ data: undefined, isLoading: false }),
}));
vi.mock("../../hooks/useApprovalWorkflow", () => ({
  useMyQueue: () => ({ data: { content: [], totalElements: 0 }, isLoading: false }),
  useMyHistory: () => ({ data: { content: [], totalElements: 0 }, isLoading: false }),
}));

import ApprovalsPage from "../ApprovalsPage";

const renderAt = (entry) =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={[entry]}>
        <ApprovalsPage />
      </MemoryRouter>
    </QueryClientProvider>
  );

describe("My Approvals: How it works / My approvals", () => {
  it("opens on the guide and switches to the approval list", () => {
    renderAt("/expense-management/approvals");
    expect(screen.getByRole("heading", { name: "My Approvals" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Get started with Approvals" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "How It Works" })).toBeTruthy();
    expect(screen.queryByRole("table")).toBeNull();

    fireEvent.click(screen.getByRole("tab", { name: /My approvals/ }));
    expect(screen.getByRole("table")).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Get started with Approvals" })).toBeNull();
  });

  it("opens the list straight from a card-request notification link", () => {
    renderAt("/expense-management/approvals?cardRequests=1");
    expect(screen.getByRole("table")).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Get started with Approvals" })).toBeNull();
  });

  it("shows the manager-only tabs to a manager", () => {
    renderAt("/expense-management/approvals");
    expect(screen.getByRole("tab", { name: /Cash advances/ })).toBeTruthy();
    expect(screen.getByRole("tab", { name: /Company card requests/ })).toBeTruthy();
    expect(screen.queryByRole("tab", { name: /Finance verification/ })).toBeNull();
  });
});

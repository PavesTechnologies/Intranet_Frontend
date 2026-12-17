import React from "react";
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import FinancePage from "../FinancePage";

const emptyPage = { data: { content: [], totalElements: 0 }, isLoading: false, isError: false, refetch: vi.fn() };
vi.mock("../hooks/useFinanceVerification", () => ({
  useFinanceQueue: () => emptyPage,
  useFinanceHistory: () => emptyPage,
  useFinancePaymentSummary: () => ({ data: { awaitingPaymentCount: 0, paidCount: 0 } }),
}));
vi.mock("../../../approval-engine/hooks/useEmployeeDirectory", () => ({ useEmployeeDirectory: () => ({ data: new Map() }) }));
vi.mock("@/pages/expense-management/api/cashAdvanceApi", () => ({
  cashAdvanceApi: { getMyApprovals: vi.fn().mockResolvedValue({ data: { data: [] } }) },
}));
vi.mock("../../../approval-engine/components/SupplementaryApprovalsList", () => ({
  supplementaryApprovalsQuery: (status) => ({ queryKey: ["supp", status], queryFn: async () => ({ rows: [] }) }),
}));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ hasRole: () => true }) }));
vi.mock("@/pages/expense-management/api/corporateCardApi", async (importOriginal) => ({
  ...(await importOriginal()),
  corporateCardApi: { pendingRequests: () => Promise.resolve([]) },
}));

function renderPage(entry = "/expense-management/finance") {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[entry]}>
        <FinancePage />
      </MemoryRouter>
    </QueryClientProvider>
  );
}

describe("Finance page views", () => {
  it("opens on How it works, and switches to the review queue", async () => {
    renderPage();
    expect(screen.getByRole("heading", { name: "Get started with Finance" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "How It Works" })).toBeInTheDocument();
    expect(screen.queryByText("Nothing to show yet.")).toBeNull();

    fireEvent.click(screen.getByRole("tab", { name: /Review queue/ }));
    expect(await screen.findByText("Nothing to show yet.")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Get started with Finance" })).toBeNull();
  });

  it("opens the review queue straight from a dashboard link to a stage", async () => {
    renderPage("/expense-management/finance?tab=QUERIED");
    expect(await screen.findByText("No open queries.")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Get started with Finance" })).toBeNull();
  });
});

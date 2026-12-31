import React from "react";
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

vi.mock("../hooks/useFinanceVerification", () => ({
  useFinanceQueue: () => ({ data: { content: [], totalElements: 0, totalPages: 0 }, isLoading: false }),
  useFinanceHistory: () => ({ data: { content: [], totalElements: 0, totalPages: 0 }, isLoading: false }),
  useFinancePaymentSummary: () => ({ data: {} }),
}));
vi.mock("../../../approval-engine/hooks/useEmployeeDirectory", () => ({ useEmployeeDirectory: () => ({ data: new Map() }) }));
vi.mock("@/pages/expense-management/api/cashAdvanceApi", () => ({
  cashAdvanceApi: { getMyApprovals: () => Promise.resolve({ data: [] }) },
}));
vi.mock("../../../approval-engine/components/SupplementaryApprovalsList", () => ({
  supplementaryApprovalsQuery: (tab) => ({ queryKey: ["supp", tab], queryFn: () => Promise.resolve({ rows: [] }) }),
}));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ hasRole: () => true }) }));
vi.mock("@/pages/expense-management/api/corporateCardApi", async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    corporateCardApi: {
      financeRequestHistory: () => Promise.resolve([
        {
          kind: "CASH_ADVANCE", requestId: "adv-1", tripId: "adv-1", employeeId: "5100014", employeeName: "Sindhu Yanala",
          title: "ADV-2026-2027-BC0C533C (visit to kk)", startDate: "2026-12-19", endDate: "2026-12-20",
          requestedAt: "2026-12-15T09:00:00", amountNeeded: 8000, stage: "PENDING_FINANCE",
        },
        {
          kind: "UPCOMING_TRIP", requestId: "r-2", employeeId: "5100014", employeeName: "Sindhu Yanala",
          title: "pune visit", startDate: "2026-12-10", endDate: "2026-12-11",
          requestedAt: "2026-12-05T09:00:00", stage: "CARD_ASSIGNED", assignedCard: "ttk •••• 4321",
        },
      ]),
      declineRequest: vi.fn(),
    },
  };
});

import FinancePage, { cardRequestAssignLink } from "../FinancePage";

describe("Finance page: company card requests", () => {
  it("links Assign to the request's assign dialog on Corporate Cards", () => {
    expect(cardRequestAssignLink({ kind: "UPCOMING_TRIP", requestId: "r-9" }))
      .toBe("/expense-management/corporate-cards?cardRequestId=r-9");
    // A company card request opens with tripType=CARD_REQUEST and the request's id.
    expect(cardRequestAssignLink({ kind: "CARD_REQUEST", requestId: "ccr-1", employeeId: "5100014" }))
      .toBe("/expense-management/corporate-cards?cardRequestFor=5100014&tripType=CARD_REQUEST&tripId=ccr-1");
    expect(cardRequestAssignLink({ kind: "CARD_REQUEST", requestId: "ccr-1", tripId: "ccr-1", employeeId: "5100014" }))
      .toBe("/expense-management/corporate-cards?cardRequestFor=5100014&tripType=CARD_REQUEST&tripId=ccr-1");
  });

  it("lists waiting card requests under To verify, with Assign and Decline", async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={["/expense-management/finance?tab=PENDING"]}>
          <FinancePage />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    const row = (await screen.findByText("visit to kk")).closest("tr");
    expect(within(row).getByText("Card request")).toBeTruthy();
    expect(within(row).getByRole("button", { name: /Assign a card to Sindhu Yanala/ })).toBeTruthy();
    // A request already given a card stays listed as Card assigned (the card is on its View page) and can no longer
    // be assigned or declined.
    // To verify lists only those waiting for a card; one already given a card is under its own status chip.
    expect(screen.queryByText("pune visit")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Card assigned/ }));
    const done = (await screen.findByText("pune visit")).closest("tr");
    expect(within(done).getByText("Card assigned")).toBeTruthy();
    expect(within(done).queryByText("ttk •••• 4321")).toBeNull();
    expect(within(done).getByRole("button", { name: /Assign a card to/ }).disabled).toBe(true);

    fireEvent.click(screen.getByRole("button", { name: /To verify/ }));
    const waiting = (await screen.findByText("visit to kk")).closest("tr");
    fireEvent.click(within(waiting).getByRole("button", { name: /Decline card request/ }));
    expect(await screen.findByRole("dialog")).toBeTruthy();
  });

  it("has no Card requests tile: waiting card requests are counted and listed under To verify", async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={["/expense-management/finance?tab=PENDING"]}>
          <FinancePage />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    const row = (await screen.findByText("visit to kk")).closest("tr");
    expect(within(row).getByRole("button", { name: /Assign a card to Sindhu Yanala/ })).toBeTruthy();
    expect(screen.queryByText("pune visit")).toBeNull();
    expect(screen.queryByRole("button", { name: /Card requests/ })).toBeNull();
    expect(within(screen.getByRole("button", { name: /To verify/ })).getByText("1")).toBeTruthy();
  });
});

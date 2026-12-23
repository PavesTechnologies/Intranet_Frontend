import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";

// A plain employee: only "My cards" is shown.
vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ user: { name: "Sindhu", employeeId: "5100014" }, hasRole: () => false }),
}));
vi.mock("@/pages/expense-management/approval-engine/websocket/ApprovalWebSocketProvider", () => ({
  useApprovalWebSocket: () => ({ subscribe: () => () => {} }),
}));
vi.mock("@/pages/expense-management/approval-engine/hooks/useEmployeeDirectory", () => ({
  useEmployeeList: () => ({ data: [], isLoading: false }),
}));
vi.mock("@/components/toastfy/toast", () => ({ showStatusToast: vi.fn() }));
vi.mock("@/pages/expense-management/api/corporateCardApi", async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    corporateCardApi: {
      list: vi.fn(),
      myCards: vi.fn(),
      teamCards: vi.fn(),
      pendingRequests: vi.fn(),
      awaitingManagerRequests: vi.fn(() => Promise.resolve([])), declineRequest: vi.fn(),
      myUpcomingTripRequests: vi.fn(),
    },
  };
});

import CorporateCardsPage from "../CorporateCardsPage";
import { corporateCardApi } from "@/pages/expense-management/api/corporateCardApi";

const card = (over) => ({
  cardId: "c1", assignmentId: "a1", nickname: "ttk", issuingBank: "hdfc bank", network: "VISA", maskedNumber: "•••• 4321",
  cardStatus: "ACTIVE", assignedFrom: "2026-12-10", ...over,
});
const requests = [
  { requestId: "r1", purpose: "ADV-1 (visit to kk)", startDate: "2026-12-19", endDate: "2026-12-20", requestedAt: "2026-12-15T09:00:00", stage: "PENDING_MANAGER" },
  { requestId: "r2", purpose: "ADV-2 (visit to jj)", startDate: "2026-12-17", endDate: "2026-12-18", requestedAt: "2026-12-15T09:00:00", stage: "PENDING_FINANCE" },
  { requestId: "r3", purpose: "ADV-3 (pune visit)", startDate: "2026-12-04", endDate: "2026-12-04", requestedAt: "2026-12-01T09:00:00", assignedCard: "ttk •••• 4321" },
];

function renderPage() {
  return render(
    <MemoryRouter initialEntries={["/expense-management/corporate-cards"]}>
      <CorporateCardsPage />
    </MemoryRouter>,
  );
}

beforeEach(() => {
  corporateCardApi.list.mockResolvedValue([]);
  corporateCardApi.teamCards.mockResolvedValue([]);
  corporateCardApi.pendingRequests.mockResolvedValue([]);
  corporateCardApi.myUpcomingTripRequests.mockResolvedValue(requests);
  corporateCardApi.myCards.mockResolvedValue([
    card({ current: true, expectedReturnDate: "2099-01-01" }),
    card({ assignmentId: "a2", current: false, assignedFrom: "2026-12-01", assignedTo: "2026-12-05" }),
    card({ assignmentId: "a3", current: false, assignedFrom: "2026-11-01", assignedTo: "2026-11-03" }),
  ]);
});

afterEach(() => vi.clearAllMocks());

describe("Corporate Cards: My cards tabs", () => {
  it("shows Requests, Actively used and Returned tabs with counts, each as a table", async () => {
    const user = userEvent.setup();
    renderPage();
    const tablist = await screen.findByRole("tablist", { name: "My cards" });
    await waitFor(() => expect(within(tablist).getByRole("tab", { name: /Requests/ }).textContent).toMatch(/3/));
    expect(within(tablist).getByRole("tab", { name: /Actively used/ }).textContent).toMatch(/1/);
    expect(within(tablist).getByRole("tab", { name: /Returned/ }).textContent).toMatch(/2/);

    // Opens on the card held right now.
    let panel = screen.getByRole("tabpanel");
    expect(within(panel).getByRole("columnheader", { name: "Return by" })).toBeTruthy();
    expect(within(panel).getByText("With you")).toBeTruthy();
    expect(within(panel).getByRole("button", { name: /I've returned the card/ })).toBeTruthy();

    // Requests lists every request with its stage; one already given a card stays, with the card.
    await user.click(within(tablist).getByRole("tab", { name: /Requests/ }));
    panel = screen.getByRole("tabpanel");
    expect(within(panel).getAllByRole("row")).toHaveLength(4); // header + 3
    expect(within(panel).getByText("Waiting for manager approval")).toBeTruthy();
    expect(within(panel).getByText("Approved · waiting for Finance")).toBeTruthy();
    expect(within(panel).getByText(/pune visit/)).toBeTruthy();
    expect(within(panel).getByText("Card assigned · ttk •••• 4321")).toBeTruthy();

    await user.click(within(tablist).getByRole("tab", { name: /Returned/ }));
    panel = screen.getByRole("tabpanel");
    expect(within(panel).getByRole("columnheader", { name: "Returned on" })).toBeTruthy();
    expect(within(panel).getAllByRole("row")).toHaveLength(3);
  });
});

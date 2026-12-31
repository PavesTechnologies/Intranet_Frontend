import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within, fireEvent } from "@testing-library/react";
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
    cardRequestApi: { mine: vi.fn(), cancel: vi.fn(() => Promise.resolve({})) },
  };
});
const { mockNavigate } = vi.hoisted(() => ({ mockNavigate: vi.fn() }));
vi.mock("react-router-dom", async (importOriginal) => ({ ...(await importOriginal()), useNavigate: () => mockNavigate }));

import CorporateCardsPage from "../CorporateCardsPage";
import { cardRequestApi, corporateCardApi } from "@/pages/expense-management/api/corporateCardApi";

const card = (over) => ({
  cardId: "c1", assignmentId: "a1", nickname: "ttk", issuingBank: "hdfc bank", network: "VISA", maskedNumber: "•••• 4321",
  cardStatus: "ACTIVE", assignedFrom: "2026-12-10", ...over,
});
const requests = [
  { requestId: "r1", purpose: "ADV-1 (visit to kk)", startDate: "2026-12-19", endDate: "2026-12-20", requestedAt: "2026-12-15T09:00:00", stage: "PENDING_MANAGER" },
  { requestId: "r2", purpose: "ADV-2 (visit to jj)", startDate: "2026-12-17", endDate: "2026-12-18", requestedAt: "2026-12-15T09:00:00", stage: "PENDING_FINANCE" },
  { requestId: "r3", purpose: "ADV-3 (pune visit)", startDate: "2026-12-04", endDate: "2026-12-04", requestedAt: "2026-12-01T09:00:00", assignedCard: "ttk •••• 4321" },
];

// The caller's company card requests (GET /xms/employee/card-requests).
const cardRequests = [
  { requestId: "ccr-1", requestNumber: "CCR-2026-0001", purpose: "Visit to Pune", tripStartDate: "2027-01-10", tripEndDate: "2027-01-12",
    status: "REQUESTED", stage: "PENDING_MANAGER", amountRequested: 8000, approvedLimit: null, spent: 0, overspend: 0, recovered: 0, outstanding: 0, cards: [], recoveries: [] },
  { requestId: "ccr-2", requestNumber: "CCR-2026-0002", purpose: "Chennai audit", tripStartDate: "2026-12-01", tripEndDate: "2026-12-03",
    status: "SETTLEMENT_PENDING", approvedLimit: 10000, spent: 11500, overspend: 1500, recovered: 0, outstanding: 1500, cards: [], recoveries: [] },
  { requestId: "ccr-3", requestNumber: "CCR-2026-0003", purpose: "Delhi expo", tripStartDate: "2026-11-01", tripEndDate: "2026-11-02",
    status: "CLOSED", approvedLimit: 5000, spent: 4000, overspend: 0, recovered: 0, outstanding: 0, cards: [], recoveries: [] },
];

function renderPage() {
  return render(
    <MemoryRouter initialEntries={["/expense-management/corporate-cards?view=data"]}>
      <CorporateCardsPage />
    </MemoryRouter>,
  );
}

beforeEach(() => {
  corporateCardApi.list.mockResolvedValue([]);
  corporateCardApi.teamCards.mockResolvedValue([]);
  corporateCardApi.pendingRequests.mockResolvedValue([]);
  corporateCardApi.myUpcomingTripRequests.mockResolvedValue(requests);
  cardRequestApi.mine.mockResolvedValue(cardRequests);
  corporateCardApi.myCards.mockResolvedValue([
    card({ current: true, expectedReturnDate: "2099-01-01" }),
    card({ assignmentId: "a2", current: false, assignedFrom: "2026-12-01", assignedTo: "2026-12-05" }),
    card({ assignmentId: "a3", current: false, assignedFrom: "2026-11-01", assignedTo: "2026-11-03" }),
  ]);
});

afterEach(() => vi.clearAllMocks());

describe("Corporate Cards: My cards tabs", () => {
  it("lists my card requests (CCR numbers, status, limit, overspend) and lets me withdraw one still waiting", async () => {
    const user = userEvent.setup();
    renderPage();
    const tablist = await screen.findByRole("tablist", { name: "My cards" });
    const tab = within(tablist).getByRole("tab", { name: /My card requests/ });
    await waitFor(() => expect(tab.textContent).toMatch(/3/));
    await user.click(tab);
    const panel = screen.getByRole("tabpanel");
    expect(within(panel).getByText("CCR-2026-0001")).toBeTruthy();
    expect(within(panel).getByText("Waiting for manager")).toBeTruthy();
    expect(within(panel).getByText("Settlement pending")).toBeTruthy();
    expect(within(panel).getByText("Closed")).toBeTruthy();
    // Overspend and what is still to recover on the returned card.
    expect(within(panel).getAllByText("₹1,500.00").length).toBeGreaterThan(0);
    // Only the request still waiting can be withdrawn.
    const withdraw = within(panel).getAllByRole("button", { name: "Withdraw" });
    expect(withdraw).toHaveLength(1);
    await user.click(withdraw[0]);
    await user.click(screen.getByRole("button", { name: "Withdraw request" }));
    await waitFor(() => expect(cardRequestApi.cancel).toHaveBeenCalledWith("ccr-1", ""));
  });

  it("asks for a card on the standalone card request form, never the cash advance form", async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByRole("tablist", { name: "My cards" });
    await user.click(screen.getAllByRole("button", { name: /Request a card/ })[0]);
    expect(mockNavigate).toHaveBeenCalledWith("/expense-management/corporate-cards/request");
    expect(mockNavigate).not.toHaveBeenCalledWith("/expense-management/cash-advance/request", expect.anything());
  });

  it("has a Pending tab, beside Actively used, listing only my requests waiting for manager approval", async () => {
    const user = userEvent.setup();
    corporateCardApi.myUpcomingTripRequests.mockResolvedValue([
      { requestId: "p1", purpose: "ADV-1 (visit to hyderabad)", startDate: "2026-12-13", endDate: "2026-12-14", requestedAt: "2026-12-12T09:00:00", stage: "PENDING_MANAGER" },
      { requestId: "p2", purpose: "ADV-2 (Mid-December short trip)", startDate: "2026-12-10", endDate: "2026-12-15", requestedAt: "2026-12-11T09:00:00", stage: "PENDING_MANAGER" },
      { requestId: "p3", purpose: "ADV-3 (sent to finance)", startDate: "2026-12-17", endDate: "2026-12-18", requestedAt: "2026-12-11T09:00:00", stage: "PENDING_FINANCE" },
      { requestId: "p4", purpose: "ADV-4 (rejected trip)", startDate: "2026-12-17", endDate: "2026-12-18", requestedAt: "2026-12-11T09:00:00", stage: "MANAGER_REJECTED" },
      { requestId: "p5", purpose: "ADV-5 (card given)", startDate: "2026-12-04", endDate: "2026-12-04", requestedAt: "2026-12-01T09:00:00", assignedCard: "ttk •••• 4321" },
    ]);
    renderPage();
    const tablist = await screen.findByRole("tablist", { name: "My cards" });
    const tab = within(tablist).getByRole("tab", { name: /Pending/ });
    await waitFor(() => expect(tab.textContent).toMatch(/2/));
    expect(within(tablist).queryByRole("tab", { name: /Waiting approvals/ })).toBeNull();
    // Requests still counts all five; Pending sits right after Actively used.
    expect(within(tablist).getByRole("tab", { name: /Requests/ }).textContent).toMatch(/5/);
    const names = within(tablist).getAllByRole("tab").map((t) => t.textContent);
    expect(names.findIndex((n) => /Pending/.test(n))).toBe(names.findIndex((n) => /Actively used/.test(n)) + 1);

    await user.click(tab);
    const panel = screen.getByRole("tabpanel");
    expect(within(panel).getAllByText("Waiting for manager approval")).toHaveLength(2);
    expect(within(panel).getByText(/visit to hyderabad/)).toBeTruthy();
    expect(within(panel).getByText(/Mid-December short trip/)).toBeTruthy();
    expect(within(panel).queryByText(/sent to finance/)).toBeNull();
    expect(within(panel).queryByText(/rejected trip/)).toBeNull();
    expect(within(panel).queryByText(/card given/)).toBeNull();
  });

  it("shows 0 and an empty message on Pending when nothing waits for the manager", async () => {
    const user = userEvent.setup();
    corporateCardApi.myUpcomingTripRequests.mockResolvedValue([]);
    renderPage();
    const tablist = await screen.findByRole("tablist", { name: "My cards" });
    const tab = within(tablist).getByRole("tab", { name: /Pending/ });
    expect(tab.textContent).toMatch(/0/);
    await user.click(tab);
    expect(within(screen.getByRole("tabpanel")).getByText(/No card requests are waiting for manager approval/)).toBeTruthy();
  });

  it("shows the simplified usage line under the title, with no (i) button and no old subtitle", async () => {
    renderPage();
    await screen.findByRole("tablist", { name: "My cards" });
    expect(screen.getByText(/Use company cards for work expenses only/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "How to use a company card" })).toBeNull();
    expect(screen.queryByText(/The company cards issued to you/)).toBeNull();
  });
  it("searches and filters My cards by column, with Filters opening the type / bank / date fields", async () => {
    const user = userEvent.setup();
    corporateCardApi.myCards.mockResolvedValue([
      card({ assignmentId: "a1", nickname: "alpha", issuingBank: "HDFC Bank", cardType: "INDIVIDUAL", maskedNumber: "•••• 1111", current: true, assignedFrom: "2026-12-05" }),
      card({ assignmentId: "a2", nickname: "beta", issuingBank: "ICICI Bank", cardType: "SHARED_POOL", maskedNumber: "•••• 2222", current: true, assignedFrom: "2026-12-15" }),
    ]);
    renderPage();
    await screen.findByRole("tablist", { name: "My cards" });
    await waitFor(() => expect(screen.getAllByRole("row")).toHaveLength(3));
    expect(screen.queryByLabelText("Issued date from")).toBeNull(); // filters stay hidden until Filters is clicked
    await user.type(screen.getByRole("searchbox"), "icici");
    await waitFor(() => expect(screen.getAllByRole("row")).toHaveLength(2));
    await user.clear(screen.getByRole("searchbox"));
    await user.click(screen.getByRole("button", { name: /Filters/ }));
    fireEvent.change(screen.getByLabelText("Issued date from"), { target: { value: "2026-12-10" } });
    await waitFor(() => expect(screen.getAllByRole("row")).toHaveLength(2));
    expect(screen.getByText("•••• 2222")).toBeTruthy();
    expect(screen.queryByText("•••• 1111")).toBeNull();
  });
});

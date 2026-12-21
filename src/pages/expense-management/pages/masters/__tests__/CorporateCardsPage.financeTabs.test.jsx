import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";

vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ user: { name: "Jagadish", employeeId: "FIN1" }, hasRole: (roles) => roles.includes("Finance") }),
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
      list: vi.fn(), myCards: vi.fn(), teamCards: vi.fn(), pendingRequests: vi.fn(),
      awaitingManagerRequests: vi.fn(() => Promise.resolve([])), declineRequest: vi.fn(),
      myUpcomingTripRequests: vi.fn(), history: vi.fn(), transactions: vi.fn(),
    },
  };
});

import CorporateCardsPage from "../CorporateCardsPage";
import { corporateCardApi } from "@/pages/expense-management/api/corporateCardApi";

const held = {
  cardId: "c1", nickname: "ttk", issuingBank: "hdfc bank", network: "VISA", maskedNumber: "•••• 4321", status: "ACTIVE",
  currentHolder: {
    assignmentId: "as-1", employeeId: "5100014", employeeName: "Sindhu Yanala", assignedFrom: "2026-12-10",
    expectedReturnDate: "2099-01-01", trip: { type: "CASH_ADVANCE", reference: "ADV-2026-2027-14FEEDF3", title: "visit to hyderabad" },
  },
};
const request = {
  kind: "CASH_ADVANCE", requestId: "r1", employeeId: "5100020", employeeName: "Ajay", title: "ADV-2026-2027-BC0C533C (visit to kk)",
  startDate: "2026-12-19", endDate: "2026-12-20", requestedAt: "2026-12-15T09:00:00",
};

const renderPage = () => render(<MemoryRouter initialEntries={["/expense-management/corporate-cards?view=data"]}><CorporateCardsPage /></MemoryRouter>);

beforeEach(() => {
  corporateCardApi.list.mockResolvedValue([held]);
  corporateCardApi.myCards.mockResolvedValue([]);
  corporateCardApi.teamCards.mockResolvedValue([]);
  corporateCardApi.pendingRequests.mockResolvedValue([request]);
  corporateCardApi.myUpcomingTripRequests.mockResolvedValue([]);
  corporateCardApi.history.mockResolvedValue([
    { assignmentId: "as-0", employeeId: "5100014", employeeName: "Sindhu Yanala", assignedFrom: "2026-12-01", assignedTo: "2026-12-05", current: false },
    held.currentHolder && { assignmentId: "as-1", current: true, assignedFrom: "2026-12-10" },
  ]);
  corporateCardApi.transactions.mockResolvedValue({
    assignmentId: "as-1", employeeId: "5100014", employeeName: "Sindhu Yanala", assignedFrom: "2026-12-10", assignedTo: null,
    trip: held.currentHolder.trip, requestedLabel: "Cash advance requested", requestedAmount: 8000, usedAmount: 4850.5, currencyCode: "INR",
    lines: [
      { lineItemId: "l1", expenseDate: "2026-12-11", merchantName: "Taj", categoryName: "Hotel", amount: 4200, currencyCode: "INR", reportTitle: "visit to hyderabad", reportStatus: "SUBMITTED" },
      { lineItemId: "l2", expenseDate: "2026-12-12", merchantName: "Uber", categoryName: "Taxi", amount: 650.5, currencyCode: "INR", reportTitle: "visit to hyderabad" },
    ],
  });
});

afterEach(() => vi.clearAllMocks());

const openFilters = async (user) => {
  const b = screen.getByRole("button", { name: /Filters/ });
  if (b.getAttribute("aria-expanded") !== "true") await user.click(b);
};

describe("Corporate Cards: Finance card requests tab", () => {
  it("lists pending requests by trip title, cards in use, and returned cards, with a transactions view", async () => {
    const user = userEvent.setup();
    renderPage();
    const tablist = await screen.findByRole("tablist", { name: "Corporate cards" });
    expect(within(tablist).getByRole("tab", { name: /Card requests/ })).toBeTruthy();
    expect(within(tablist).getByRole("tab", { name: /All cards/ })).toBeTruthy();
    let panel = await screen.findByRole("region", { name: "Waiting for a card" });
    await waitFor(() => expect(within(panel).getByText("visit to kk")).toBeTruthy());
    expect(within(panel).queryByText(/ADV-2026-2027-BC0C533C/)).toBeNull();
    expect(within(panel).getByRole("button", { name: /Issue card/ })).toBeTruthy();

    await openFilters(user);
    await user.selectOptions(screen.getByRole("combobox", { name: "Status" }), "active");
    panel = screen.getByRole("region", { name: "Card in use" });
    expect(within(panel).getByText("visit to hyderabad")).toBeTruthy();
    expect(within(panel).getByRole("button", { name: /Record return/ })).toBeTruthy();

    await user.click(within(panel).getByRole("button", { name: "View transactions" }));
    const modal = await screen.findByText("Card transactions");
    expect(modal).toBeTruthy();
    const details = document.querySelector("[data-card-transactions]");
    await waitFor(() => expect(details.textContent).toMatch(/Taj/));
    expect(corporateCardApi.transactions).toHaveBeenCalledWith("as-1");
    expect(details.textContent).toMatch(/Cash advance requested/);
    expect(details.textContent).toMatch(/INR 8,000\.00/);
    expect(details.textContent).toMatch(/INR 4,850\.50/);
    expect(details.textContent).toMatch(/INR 3,149\.50/); // not used
    expect(details.textContent).toMatch(/Uber/);
  });

  it("declines a pending request with a reason, and shows requests still with the manager read only", async () => {
    const user = userEvent.setup();
    corporateCardApi.declineRequest.mockResolvedValue(request);
    corporateCardApi.awaitingManagerRequests.mockImplementation(() => Promise.resolve([
      { ...request, requestId: "r2", employeeName: "Kiran", title: "Client visit Pune", amountNeeded: 5000 },
    ]));
    renderPage();
    const panel = await screen.findByRole("region", { name: "Waiting for a card" });
    await user.click(await within(panel).findByRole("button", { name: /Decline request/ }));

    const dialog = await screen.findByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: /Decline request/ }));
    expect(await within(dialog).findByText(/Give a reason/)).toBeTruthy();
    expect(corporateCardApi.declineRequest).not.toHaveBeenCalled();
    await user.type(within(dialog).getByRole("textbox"), "No pooled card free");
    await user.click(within(dialog).getByRole("button", { name: /Decline request/ }));
    await waitFor(() => expect(corporateCardApi.declineRequest).toHaveBeenCalledWith("r1", "No pooled card free"));

    await openFilters(user);
    await user.selectOptions(screen.getByRole("combobox", { name: "Status" }), "manager");
    const managerPanel = screen.getByRole("region", { name: "With manager" });
    expect(within(managerPanel).getByText("Kiran")).toBeTruthy();
    expect(within(managerPanel).getByText("Waiting for manager")).toBeTruthy();
    expect(within(managerPanel).queryByRole("button")).toBeNull();
  });

  it("loads returned cards from each card's history when the tab opens", async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByRole("region", { name: "Waiting for a card" });
    await openFilters(user);
    await user.selectOptions(screen.getByRole("combobox", { name: "Status" }), "returned");
    const panel = screen.getByRole("region", { name: "Returned" });
    await waitFor(() => expect(within(panel).getAllByRole("row")).toHaveLength(2)); // header + the one returned issue
    expect(within(panel).getByRole("button", { name: "View transactions" })).toBeTruthy();
  });
});

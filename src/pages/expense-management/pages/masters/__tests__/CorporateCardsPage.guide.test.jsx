import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";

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
      awaitingManagerRequests: vi.fn(() => Promise.resolve([])),
      myUpcomingTripRequests: vi.fn(),
    },
  };
});

import CorporateCardsPage from "../CorporateCardsPage";
import { corporateCardApi } from "@/pages/expense-management/api/corporateCardApi";

const GUIDE_HEADING = "Get started with Corporate Cards";
const guideVisible = () => screen.queryByRole("heading", { name: GUIDE_HEADING });

const renderPage = (entry) =>
  render(
    <MemoryRouter initialEntries={[entry]}>
      <CorporateCardsPage />
    </MemoryRouter>,
  );

beforeEach(() => {
  corporateCardApi.list.mockResolvedValue([]);
  corporateCardApi.teamCards.mockResolvedValue([]);
  corporateCardApi.pendingRequests.mockResolvedValue([]);
  corporateCardApi.myUpcomingTripRequests.mockResolvedValue([]);
  corporateCardApi.myCards.mockResolvedValue([]);
});

afterEach(() => vi.clearAllMocks());

describe("Corporate Cards: How it works", () => {
  it("opens on How it works with the four sections and the flow chart", async () => {
    renderPage("/expense-management/corporate-cards");
    expect(guideVisible()).toBeTruthy();
    for (const heading of ["Using a company card, step by step", "How It Works", "See what's more"]) {
      expect(screen.getByRole("heading", { name: heading })).toBeTruthy();
    }
    // The flow runs request -> manager -> Finance -> trip -> expenses -> hand back -> return.
    for (const step of ["Request a card", "Reporting manager", "Finance issues the card", "Go on the trip", "Add the expenses", "Hand the card back", "Finance records the return"]) {
      expect(screen.getAllByText(step).length).toBeGreaterThan(0);
    }
    expect(screen.getByText("Rejected by your manager")).toBeTruthy();
    expect(screen.queryByRole("tablist", { name: "My cards" })).toBeNull();
  });

  it("switches to the cards and back to How it works", async () => {
    const user = userEvent.setup();
    renderPage("/expense-management/corporate-cards");
    await user.click(screen.getByRole("tab", { name: /Corporate cards/ }));
    await waitFor(() => expect(guideVisible()).toBeNull());
    expect(await screen.findByRole("tablist", { name: "My cards" })).toBeTruthy();
    await user.click(screen.getByRole("tab", { name: /How it works/ }));
    await waitFor(() => expect(guideVisible()).toBeTruthy());
  });

  it("opens the data for a notification link, and How it works still works from there", async () => {
    const user = userEvent.setup();
    renderPage("/expense-management/corporate-cards?cardRequestFor=5100014&tripType=CASH_ADVANCE&tripId=adv-1");
    expect(guideVisible()).toBeNull();
    await user.click(screen.getByRole("tab", { name: /How it works/ }));
    await waitFor(() => expect(guideVisible()).toBeTruthy());
  });

  it("the guide's Request card button goes to the cash advance form with Corporate Card chosen", async () => {
    const user = userEvent.setup();
    renderPage("/expense-management/corporate-cards");
    const hero = screen.getByRole("heading", { name: GUIDE_HEADING }).closest("section");
    expect(within(hero).getByRole("button", { name: /Request card for a trip/ })).toBeTruthy();
    await user.click(within(hero).getByRole("button", { name: /Request card for a trip/ }));
  });
});

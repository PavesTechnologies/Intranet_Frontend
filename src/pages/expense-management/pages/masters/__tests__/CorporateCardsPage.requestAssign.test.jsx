import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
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
      list: vi.fn(),
      myCards: vi.fn(),
      teamCards: vi.fn(),
      pendingRequests: vi.fn(),
      awaitingManagerRequests: vi.fn(() => Promise.resolve([])), declineRequest: vi.fn(),
      myUpcomingTripRequests: vi.fn(),
      assign: vi.fn(),
      unassign: vi.fn(),
    },
  };
});

import CorporateCardsPage from "../CorporateCardsPage";
import { corporateCardApi } from "@/pages/expense-management/api/corporateCardApi";
import { showStatusToast } from "@/components/toastfy/toast";

const SINDHU = "5100014";
const request = {
  kind: "CASH_ADVANCE",
  requestId: "adv-1",
  tripId: "adv-1",
  employeeId: SINDHU,
  employeeName: "Sindhu Yanala",
  title: "ADV-2026-2027-6E3D3F46 (visit the visit)",
  startDate: "2026-12-09",
  endDate: "2026-12-09",
  note: null,
  requestedAt: "2026-12-07T10:00:00",
};
const ttk = {
  cardId: "card-ttk", nickname: "ttk", issuingBank: "hdfc bank", network: "VISA", maskedNumber: "•••• 4321",
  cardType: "SHARED_POOL", status: "ACTIVE", currentHolder: null,
};

function renderPage(path = "/expense-management/corporate-cards?view=data") {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <CorporateCardsPage />
    </MemoryRouter>,
  );
}

/** The return-by date is never prefilled: Finance chooses it (here, the trip end). */
function chooseReturnBy(dialog, date = "2026-12-09") {
  fireEvent.change(dialog.querySelector('input[name="expectedReturnDate"]'), { target: { value: date } });
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-07T12:00:00"));
  corporateCardApi.list.mockResolvedValue([ttk]);
  corporateCardApi.myCards.mockResolvedValue([]);
  corporateCardApi.teamCards.mockResolvedValue([]);
  corporateCardApi.pendingRequests.mockResolvedValue([request]);
  corporateCardApi.myUpcomingTripRequests.mockResolvedValue([]);
  corporateCardApi.assign.mockResolvedValue({});
  corporateCardApi.unassign.mockResolvedValue({});
});

afterEach(() => {
  vi.useRealTimers();
  vi.clearAllMocks();
});

describe("Corporate Cards: assigning from a card request", () => {
  it("assigns the preselected available card to the requester for the request's trip in one dialog", async () => {
    const user = userEvent.setup();
    renderPage();

    await user.click(await screen.findByRole("button", { name: /Card requests/ }));
    await user.click(await screen.findByRole("button", { name: /issue card/i }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("Issue a card to Sindhu Yanala")).toBeInTheDocument();
    expect(within(dialog).getByText(request.title)).toBeInTheDocument();
    expect(within(dialog).getByRole("radio")).toBeChecked();
    expect(dialog.querySelector('input[name="expectedReturnDate"]')).toHaveValue("");

    chooseReturnBy(dialog);
    await user.click(within(dialog).getByRole("button", { name: "Issue card" }));

    await waitFor(() => expect(corporateCardApi.assign).toHaveBeenCalledWith("card-ttk", expect.objectContaining({
      employeeId: SINDHU, tripCashAdvanceId: "adv-1", tripReportId: null,
      assignedFrom: "2026-12-09", expectedReturnDate: "2026-12-09",
    })));
    expect(corporateCardApi.unassign).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("takes back a card the requester still holds from an earlier trip, then assigns it", async () => {
    corporateCardApi.list.mockResolvedValue([{
      ...ttk,
      currentHolder: { employeeId: SINDHU, employeeName: "Sindhu Yanala", assignedFrom: "2026-12-04", expectedReturnDate: "2026-12-04", overdue: true, trip: { type: "CASH_ADVANCE", id: "adv-old" } },
    }]);
    const user = userEvent.setup();
    renderPage();

    // The requester already holds this pooled card: the row offers "Move" or "Issue a different card".
    await user.click(await screen.findByRole("button", { name: /Card requests/ }));
    await user.click(await screen.findByRole("button", { name: /issue a different card/i }));
    const dialog = await screen.findByRole("dialog");
    const radio = within(dialog).getByRole("radio");
    expect(radio).not.toBeChecked(); // taking a card back is never preselected

    await user.click(radio);
    // Their own card: it stays with them, its current holding is closed today and it is issued again for this trip.
    expect(within(dialog).getByText(/stays with/i)).toBeInTheDocument();
    chooseReturnBy(dialog);
    await user.click(within(dialog).getByRole("button", { name: "Move to this trip" }));

    await waitFor(() => expect(corporateCardApi.assign).toHaveBeenCalled());
    expect(corporateCardApi.unassign).toHaveBeenCalledWith("card-ttk", expect.objectContaining({ returnDate: "2026-12-07" }));
    expect(corporateCardApi.unassign.mock.invocationCallOrder[0]).toBeLessThan(corporateCardApi.assign.mock.invocationCallOrder[0]);
  });

  it("keeps the dialog open and says the card is with Finance when the assign fails after a take-back", async () => {
    corporateCardApi.list.mockResolvedValue([{
      ...ttk,
      currentHolder: { employeeId: SINDHU, employeeName: "Sindhu Yanala", assignedFrom: "2026-12-04", expectedReturnDate: "2026-12-04", overdue: true, trip: { type: "CASH_ADVANCE", id: "adv-old" } },
    }]);
    corporateCardApi.assign.mockRejectedValue({ response: { data: { message: "Employee is not active" } } });
    const user = userEvent.setup();
    renderPage();

    // The requester already holds this pooled card: the row offers "Move" or "Issue a different card".
    await user.click(await screen.findByRole("button", { name: /Card requests/ }));
    await user.click(await screen.findByRole("button", { name: /issue a different card/i }));
    const dialog = await screen.findByRole("dialog");
    await user.click(within(dialog).getByRole("radio"));
    chooseReturnBy(dialog);
    await user.click(within(dialog).getByRole("button", { name: "Move to this trip" }));

    const alert = await within(dialog).findByRole("alert");
    expect(alert).toHaveTextContent(/Employee is not active/);
    expect(alert).toHaveTextContent(/in Finance custody \(unissued\)/);
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("explains when no card is free instead of offering one", async () => {
    corporateCardApi.list.mockResolvedValue([{
      ...ttk,
      currentHolder: { employeeId: "E9", employeeName: "Ravi", assignedFrom: "2026-12-05", expectedReturnDate: "2026-12-20", overdue: false },
    }]);
    const user = userEvent.setup();
    renderPage();

    await user.click(await screen.findByRole("button", { name: /Card requests/ }));
    await user.click(await screen.findByRole("button", { name: /issue card/i }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("No card is free for this trip")).toBeInTheDocument();
    expect(within(dialog).getByRole("radio")).toBeDisabled();
    expect(within(dialog).queryByRole("button", { name: "Issue card" })).not.toBeInTheDocument();
  });

  it("opens the dialog straight from a notification link", async () => {
    renderPage(`/expense-management/corporate-cards?cardRequestFor=${SINDHU}&tripType=CASH_ADVANCE&tripId=adv-1`);
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("Issue a card to Sindhu Yanala")).toBeInTheDocument();
  });

  it("tells Finance when a linked request is no longer waiting", async () => {
    renderPage(`/expense-management/corporate-cards?cardRequestFor=${SINDHU}&tripType=CASH_ADVANCE&tripId=other`);
    await waitFor(() => expect(showStatusToast).toHaveBeenCalledWith(expect.stringMatching(/no longer waiting/), "info", expect.anything()));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("lists the free card under Active cards, and no request banner", async () => {
    const user = userEvent.setup();
    renderPage();
<<<<<<< HEAD
    await user.click(await screen.findByRole("tab", { name: /All cards/ }));
    await user.click(await screen.findByRole("button", { name: /Filters/ }));
    expect(await screen.findByRole("option", { name: "Available (1)" })).toBeInTheDocument();
=======
    await user.click(await screen.findByRole("tab", { name: /Active cards/ }));
    const report = await screen.findByRole("table", { name: "Cards report" });
    expect(within(report).getByText("ttk")).toBeInTheDocument();
>>>>>>> e6145213246b7eed10279e3763d104300909d501
    expect(screen.queryByText(/Available to assign/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/requested a company card/i)).not.toBeInTheDocument();
  });
});

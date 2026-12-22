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

<<<<<<< HEAD
const openFilters = async (user) => {
  const b = screen.getByRole("button", { name: /Filters/ });
  if (b.getAttribute("aria-expanded") !== "true") await user.click(b);
};

describe("Corporate Cards: Finance card requests tab", () => {
  it("lists pending requests by trip title, cards in use, and returned cards, with a transactions view", async () => {
=======
describe("Corporate Cards: Finance tabs", () => {
  it("has two views, card requests in a dialog, and cards in use with a transactions view", async () => {
>>>>>>> e6145213246b7eed10279e3763d104300909d501
    const user = userEvent.setup();
    renderPage();
    const tablist = await screen.findByRole("tablist", { name: "Corporate cards" });
    expect(within(tablist).getAllByRole("tab")).toHaveLength(2);
    expect(within(tablist).getByRole("tab", { name: /Active cards/ }).getAttribute("aria-selected")).toBe("true");
    expect(within(tablist).getByRole("tab", { name: /Assigned & returned/ })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Deactivated/ })).toBeNull(); // none deactivated

    await user.click(await screen.findByRole("button", { name: /Card requests/ }));
    const panel = await screen.findByRole("region", { name: "Waiting for a card" });
    await waitFor(() => expect(within(panel).getByText("visit to kk")).toBeTruthy());
    expect(within(panel).queryByText(/ADV-2026-2027-BC0C533C/)).toBeNull();
    expect(within(panel).getByRole("button", { name: /Issue card/ })).toBeTruthy();
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("region", { name: "Waiting for a card" })).toBeNull());

<<<<<<< HEAD
    await openFilters(user);
    await user.selectOptions(screen.getByRole("combobox", { name: "Status" }), "active");
    panel = screen.getByRole("region", { name: "Card in use" });
    expect(within(panel).getByText("visit to hyderabad")).toBeTruthy();
    expect(within(panel).getByRole("button", { name: /Record return/ })).toBeTruthy();
=======
    await user.click(within(tablist).getByRole("tab", { name: /Assigned & returned/ }));
    const body = await screen.findByLabelText("Assigned and returned cards");
    await waitFor(() => expect(within(body).getAllByRole("row")).toHaveLength(2)); // held now + the returned issue
    const now = within(body).getAllByRole("row")[0];
    expect(now.textContent).toMatch(/Sindhu Yanala.*visit to hyderabad.*Assigned/);
    expect(within(now).getByRole("button", { name: /Record return/ })).toBeTruthy();
>>>>>>> e6145213246b7eed10279e3763d104300909d501

    await user.click(within(now).getByRole("button", { name: "View transactions" }));
    expect(await screen.findByText("Card transactions")).toBeTruthy();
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
    await user.click(await screen.findByRole("button", { name: /Card requests/ }));
    const panel = await screen.findByRole("region", { name: "Waiting for a card" });
    await user.click(await within(panel).findByRole("button", { name: /Decline request/ }));

    const dialog = await screen.findByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: /Decline request/ }));
    expect(await within(dialog).findByText(/Give a reason/)).toBeTruthy();
    expect(corporateCardApi.declineRequest).not.toHaveBeenCalled();
    await user.type(within(dialog).getByRole("textbox"), "No pooled card free");
    await user.click(within(dialog).getByRole("button", { name: /Decline request/ }));
    await waitFor(() => expect(corporateCardApi.declineRequest).toHaveBeenCalledWith("r1", "No pooled card free"));

<<<<<<< HEAD
    await openFilters(user);
    await user.selectOptions(screen.getByRole("combobox", { name: "Status" }), "manager");
=======
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await user.click(screen.getByRole("button", { name: /Card requests/ }));
    const requestsDialog = await screen.findByRole("dialog");
    await user.click(within(requestsDialog).getByRole("button", { name: "Filters" }));
    await user.click(within(requestsDialog).getByRole("button", { name: /Waiting for a card \(/ }));
    await user.click(await screen.findByRole("option", { name: "With manager (1)" }));
>>>>>>> e6145213246b7eed10279e3763d104300909d501
    const managerPanel = screen.getByRole("region", { name: "With manager" });
    expect(within(managerPanel).getByText("Kiran")).toBeTruthy();
    expect(within(managerPanel).getByText("Waiting for manager")).toBeTruthy();
    expect(within(managerPanel).queryByRole("button")).toBeNull();
  });

  it("filters a list by several values at once", async () => {
    const user = userEvent.setup();
    const other = { ...held, cardId: "c4", nickname: "spare", lastFour: "9999", maskedNumber: "•••• 9999",
      currentHolder: { ...held.currentHolder, assignmentId: "as-9", employeeId: "5100020", employeeName: "Ajay" } };
    const third = { ...held, cardId: "c5", nickname: "third", lastFour: "5555", maskedNumber: "•••• 5555",
      currentHolder: { ...held.currentHolder, assignmentId: "as-8", employeeId: "5100030", employeeName: "Kiran" } };
    corporateCardApi.list.mockResolvedValue([held, other, third]);
    corporateCardApi.history.mockResolvedValue([]);
    renderPage();
<<<<<<< HEAD
    await screen.findByRole("region", { name: "Waiting for a card" });
    await openFilters(user);
    await user.selectOptions(screen.getByRole("combobox", { name: "Status" }), "returned");
    const panel = screen.getByRole("region", { name: "Returned" });
    await waitFor(() => expect(within(panel).getAllByRole("row")).toHaveLength(2)); // header + the one returned issue
    expect(within(panel).getByRole("button", { name: "View transactions" })).toBeTruthy();
=======
    await user.click(await screen.findByRole("tab", { name: /Assigned & returned/ }));
    const body = await screen.findByLabelText("Assigned and returned cards");
    await waitFor(() => expect(within(body).getAllByRole("row")).toHaveLength(3));

    await user.click(screen.getByRole("button", { name: "Filters" }));
    await user.click(screen.getByRole("button", { name: /^Cardholder:/ }));
    const list = screen.getByRole("group", { name: "Cardholder" });
    await user.click(within(list).getByRole("checkbox", { name: /Ajay/ }));
    await user.click(within(list).getByRole("checkbox", { name: /Kiran/ }));
    expect(within(body).getAllByRole("row")).toHaveLength(2);
    expect(within(body).queryByText("Sindhu Yanala")).toBeNull();
    expect(screen.getByText(/Showing/).textContent).toMatch(/2 of 3/);
    expect(document.querySelector("[data-filter-chips]").textContent).toMatch(/Cardholder: Ajay.*Cardholder: Kiran/);

    await user.click(screen.getByRole("button", { name: /Clear all/ }));
    expect(within(body).getAllByRole("row")).toHaveLength(3);
  });
});

describe("Corporate Cards: card lists", () => {
  const blocked = { cardId: "c2", nickname: "lost one", issuingBank: "icici", network: "VISA", maskedNumber: "•••• 1111", status: "BLOCKED", statusReason: "Stolen" };
  const free = { cardId: "c3", nickname: "pool", issuingBank: "sbi", network: "RUPAY", maskedNumber: "•••• 2222", status: "ACTIVE", creditLimit: 50000, currencyCode: "INR" };

  it("lists hotlisted and cancelled cards under Deactivated, with Reactivate", async () => {
    const user = userEvent.setup();
    corporateCardApi.list.mockResolvedValue([held, blocked, free]);
    renderPage();
    await user.click(await screen.findByRole("button", { name: /Deactivated/ }));
    const region = screen.getByRole("region", { name: "Deactivated cards" });
    expect(within(region).getByText("lost one")).toBeTruthy();
    expect(within(region).queryByText("pool")).toBeNull();
    expect(within(region).getByRole("button", { name: /Reactivate/ })).toBeTruthy();
  });

  it("lists cards held now and returned ones in one table", async () => {
    const user = userEvent.setup();
    corporateCardApi.list.mockResolvedValue([{ ...held, currentHolder: { ...held.currentHolder, overdue: true } }, free]);
    corporateCardApi.history.mockImplementation((id) => Promise.resolve(id === "c1" ? [
      { assignmentId: "as-0", employeeId: "5100020", employeeName: "Ajay", assignedFrom: "2026-12-01", assignedTo: "2026-12-05",
        expectedReturnDate: "2026-12-04", usage: [{ reportId: "x", amount: 1200, lineCount: 2, currencyCode: "INR" }] },
      { assignmentId: "as-1", employeeId: "5100014", employeeName: "Sindhu Yanala", assignedFrom: "2026-12-10", current: true,
        usage: [{ reportId: "y", amount: 4850.5, lineCount: 2, currencyCode: "INR" }] },
    ] : []));
    renderPage();
    await user.click(await screen.findByRole("tab", { name: /Assigned & returned/ }));
    const body = await screen.findByLabelText("Assigned and returned cards");
    await waitFor(() => expect(within(body).getAllByRole("row")).toHaveLength(2));
    const [now, past] = within(body).getAllByRole("row");
    expect(now.textContent).toMatch(/Sindhu Yanala.*Overdue/);
    expect(within(now).getByRole("button", { name: /Record return/ })).toBeTruthy();
    expect(past.textContent).toMatch(/Ajay.*05 Dec 2026.*INR 1,200\.00.*Returned late/);
    expect(within(past).queryByRole("button", { name: /return/i })).toBeNull();
    expect(document.querySelector("[data-issue-totals]").textContent).toMatch(/INR 6,050\.50/);

    // Status filter: only the returned issue.
    await user.click(screen.getByRole("button", { name: "Filters" }));
    await user.click(screen.getByRole("button", { name: /^Status:/ }));
    await user.click(within(screen.getByRole("group", { name: "Status" })).getByRole("checkbox", { name: /Returned late/ }));
    expect(within(body).getAllByRole("row")).toHaveLength(1);
    expect(within(body).getByText("Ajay")).toBeTruthy();
  });

  it("shows every active card, each with its details, budget split by cardholder and history", async () => {
    const user = userEvent.setup();
    const pool = { ...free, cardId: "c3", creditLimit: 20000 };
    corporateCardApi.list.mockResolvedValue([held, pool, blocked]);
    corporateCardApi.history.mockImplementation((id) => Promise.resolve(id === "c3" ? [
      { assignmentId: "p2", employeeId: "5100020", employeeName: "Ajay", assignedFrom: "2026-12-10", assignedTo: "2026-12-12",
        usage: [{ reportId: "x", reportNumber: "EXP-1", title: "Pune visit", amount: 1500, lineCount: 2, currencyCode: "INR" }] },
      { assignmentId: "p1", employeeId: "5100014", employeeName: "Sindhu Yanala", assignedFrom: "2026-12-01", assignedTo: "2026-12-05", spendLimit: 3000,
        usage: [{ reportId: "y", reportNumber: "EXP-2", title: "Chennai", amount: 3500, lineCount: 3, currencyCode: "INR" }] },
    ] : []));
    renderPage();
    await user.click(await screen.findByRole("tab", { name: /Active cards/ }));
    const report = await screen.findByRole("table", { name: "Cards report" });
    await waitFor(() => expect(report.textContent).toMatch(/INR 5,000\.00/)); // used: 1,500 + 3,500
    // Held cards are here too (assigned to Sindhu); hotlisted cards are not.
    expect(report.querySelector("[data-report-card='c1']").textContent).toMatch(/Sindhu Yanala/);
    expect(within(report).queryByText("lost one")).toBeNull();
    const row = report.querySelector("[data-report-card='c3']");
    expect(row.textContent).toMatch(/INR 20,000\.00/);
    expect(row.textContent).toMatch(/INR 15,000\.00/); // left
    expect(row.textContent).toMatch(/Free.*Last: Ajay, returned 12 Dec 2026/);

    await user.click(within(row).getByRole("button", { name: "Open pool" }));
    const details = document.querySelector("[data-card-details]");
    expect(details.textContent).toMatch(/pool.*•••• 2222.*Bank.*sbi.*Card limit.*INR 20,000\.00.*Finance \(free\)/);
    const budget = screen.getByRole("region", { name: "pool budget by cardholder" });
    const users = within(budget).getAllByRole("row");
    expect(users[1].textContent).toMatch(/Sindhu Yanala.*INR 3,500\.00.*18%/); // biggest user first, share of 20,000
    expect(users[2].textContent).toMatch(/Ajay.*INR 1,500\.00.*8%/);
    expect(users[3].textContent).toMatch(/Total used.*INR 5,000\.00.*INR 15,000\.00 left/);
    const issues = screen.getByRole("region", { name: "pool issues" });
    expect(within(issues).getAllByRole("row")).toHaveLength(4); // header + 2 issues + total
    expect(within(issues).getByText(/over limit/)).toBeTruthy(); // Sindhu: 3,500 of 3,000
>>>>>>> e6145213246b7eed10279e3763d104300909d501
  });
});

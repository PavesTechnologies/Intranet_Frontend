import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";

vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ hasRole: (roles) => roles.includes("Admin") }) }));
vi.mock("@/components/toastfy/toast", () => ({ showStatusToast: vi.fn() }));
vi.mock("@/pages/expense-management/api/budgetAllocationApi", async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    budgetAllocationApi: { list: vi.fn(), update: vi.fn(), defaults: vi.fn() },
    cardBudgetApi: { list: vi.fn(), create: vi.fn(), update: vi.fn(), remove: vi.fn() },
  };
});
vi.mock("@/pages/expense-management/api/expenseReportsApi", () => ({
  lookupService: { getActiveCostCenters: vi.fn(() => Promise.resolve([{ costCenterId: "cc-hr", costCenterCode: "HR", costCenterName: "People" }])) },
}));

import BudgetAllocationPage from "../BudgetAllocationPage";
import { budgetAllocationApi, cardBudgetApi, fiscalYearOf } from "@/pages/expense-management/api/budgetAllocationApi";

const bucket = (key, label, percent, allocated, used, extra = {}) => ({
  key, label, percent, allocated, used, committed: null, usedPercent: allocated ? (used / allocated) * 100 : null, status: "OK", parts: [], ...extra,
});
const eng = {
  budgetId: "b1", costCenterCode: "Eng", costCenterName: "Engineering", fiscalYear: "2026-2027", pool: 1000000, defaultSplit: true,
  buckets: [bucket("LIQUID_CASH", "Liquid cash", 90, 900000, 62500), bucket("RESERVE", "Reserve", 10, 100000, 0)],
  cards: [],
};
const engCards = {
  budgetId: "cb1", costCenterId: "cc-eng", costCenterCode: "ENG", costCenterName: "Engineering", fiscalYear: "2026-2027",
  amount: 100000, warningPercent: 90, committed: 50000, committedUnspent: 20000, spent: 35000, available: 45000,
  usedPercent: 55, status: "OK", activeCards: 2, notes: null,
};
const mktNoBudget = {
  budgetId: null, costCenterId: "cc-mkt", costCenterCode: "MKT", costCenterName: "Marketing", fiscalYear: "2026-2027",
  amount: null, warningPercent: null, committed: 2000, committedUnspent: 500, spent: 1500, available: null,
  usedPercent: null, status: "NO_BUDGET", activeCards: 1,
};

const renderPage = () => render(<MemoryRouter><BudgetAllocationPage /></MemoryRouter>);
const openCards = async (user) => user.click(await screen.findByRole("tab", { name: /Corporate cards/ }));

beforeEach(() => {
  vi.clearAllMocks();
  budgetAllocationApi.list.mockResolvedValue([eng]);
  budgetAllocationApi.update.mockImplementation(() => Promise.resolve({ ...eng, defaultSplit: false }));
  cardBudgetApi.list.mockResolvedValue([engCards, mktNoBudget]);
  cardBudgetApi.create.mockResolvedValue(engCards);
  cardBudgetApi.update.mockResolvedValue(engCards);
  cardBudgetApi.remove.mockResolvedValue(null);
});

describe("Budget Allocation", () => {
  it("the cost center budget covers only cash advances and direct expenses", async () => {
    renderPage();
    expect(await screen.findByRole("heading", { name: "Eng · Engineering" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /Cash advances & expenses/ })).toHaveAttribute("aria-selected", "true");
    expect(screen.queryByText(/Company cards/)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Allocate to cards/ })).not.toBeInTheDocument();
    expect(cardBudgetApi.list).not.toHaveBeenCalled();
  });

  it("saves a liquid cash / reserve split only when it adds up to 100%, with no cards share", async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole("button", { name: /Edit split/ }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).queryByLabelText("Company cards %")).not.toBeInTheDocument();
    const cash = within(dialog).getByLabelText("Liquid cash %");
    await user.clear(cash);
    await user.type(cash, "80");
    expect(within(dialog).getByText(/must add up to 100%/)).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Save split" })).toBeDisabled();
    const reserve = within(dialog).getByLabelText("Reserve %");
    await user.clear(reserve);
    await user.type(reserve, "20");
    await user.click(within(dialog).getByRole("button", { name: "Save split" }));
    await waitFor(() => expect(budgetAllocationApi.update).toHaveBeenCalledWith("b1", { liquidCashPercent: 80, reservePercent: 20 }));
  });

  it("shows the separate card budget per cost center, including cost centers without one", async () => {
    const user = userEvent.setup();
    renderPage();
    await openCards(user);
    await waitFor(() => expect(cardBudgetApi.list).toHaveBeenCalledWith(fiscalYearOf()));
    const eng = (await screen.findByText("ENG")).closest("tr");
    expect(within(eng).getByText("₹1,00,000")).toBeInTheDocument();
    expect(within(eng).getByText("₹35,000")).toBeInTheDocument();
    expect(within(eng).getByText("₹45,000")).toBeInTheDocument();
    expect(within(eng).getByText("On track")).toBeInTheDocument();
    const mkt = screen.getByText("MKT").closest("tr");
    expect(within(mkt).getByText("No card budget")).toBeInTheDocument();
    expect(within(mkt).getByRole("button", { name: "Set budget" })).toBeInTheDocument();
  });

  it("admin sets a card budget for a cost center that has none", async () => {
    const user = userEvent.setup();
    renderPage();
    await openCards(user);
    const mkt = (await screen.findByText("MKT")).closest("tr");
    await user.click(within(mkt).getByRole("button", { name: "Set budget" }));
    const dialog = await screen.findByRole("dialog");
    await user.type(within(dialog).getByLabelText("Card budget (INR)"), "50000");
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(cardBudgetApi.create).toHaveBeenCalledWith({
      costCenterId: "cc-mkt", fiscalYear: "2026-2027", amount: 50000, warningPercent: 90, notes: null,
    }));
  });

  it("admin adds a card budget by choosing a cost center, and can delete one", async () => {
    const user = userEvent.setup();
    renderPage();
    await openCards(user);
    await user.click(await screen.findByRole("button", { name: /Add card budget/ }));
    let dialog = await screen.findByRole("dialog");
    await user.selectOptions(await within(dialog).findByRole("combobox"), "cc-hr");
    await user.type(within(dialog).getByLabelText("Card budget (INR)"), "25000");
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(cardBudgetApi.create).toHaveBeenCalledWith(expect.objectContaining({ costCenterId: "cc-hr", amount: 25000 })));

    await user.click(await screen.findByRole("button", { name: "Delete card budget of ENG" }));
    dialog = await screen.findByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(cardBudgetApi.remove).toHaveBeenCalledWith("cb1"));
  });
});

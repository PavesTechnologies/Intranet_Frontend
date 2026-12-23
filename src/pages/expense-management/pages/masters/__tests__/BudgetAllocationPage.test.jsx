import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";

vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ hasRole: (roles) => roles.includes("Admin") }) }));
vi.mock("@/components/toastfy/toast", () => ({ showStatusToast: vi.fn() }));
vi.mock("@/pages/expense-management/api/budgetAllocationApi", async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, budgetAllocationApi: { list: vi.fn(), update: vi.fn(), allocateCardLimits: vi.fn(), defaults: vi.fn() } };
});
vi.mock("@/pages/expense-management/api/corporateCardApi", () => ({
  useCardNetworks: () => [],
  networkLabel: (code) => ({ VISA: "Visa", RUPAY: "RuPay" }[code] || code),
}));

import BudgetAllocationPage from "../BudgetAllocationPage";
import { budgetAllocationApi } from "@/pages/expense-management/api/budgetAllocationApi";

const bucket = (key, label, percent, allocated, used, extra = {}) => ({
  key, label, percent, allocated, used, committed: null, usedPercent: allocated ? (used / allocated) * 100 : null, status: "OK", parts: [], ...extra,
});
const eng = {
  budgetId: "b1", costCenterCode: "Eng", costCenterName: "Engineering", fiscalYear: "FY2026", pool: 1000000, defaultSplit: true,
  buckets: [
    bucket("CARDS", "Company cards", 60, 600000, 30000, { committed: 300000, usedPercent: 50 }),
    bucket("LIQUID_CASH", "Liquid cash", 40, 400000, 62500),
    bucket("RESERVE", "Reserve", 0, 0, 0),
  ],
  cards: [
    { cardId: "c1", label: "HDFC Bank VISA •••• 1234 (Pool card W)", nickname: "Pool card W", issuingBank: "HDFC Bank", network: "VISA",
      lastFour: "1234", cardType: "SHARED_POOL", creditLimit: 200000, spent: 30000, remaining: 170000, usedPercent: 15, status: "OK" },
    { cardId: "c2", label: "SBI Card RUPAY •••• 5678 (Ravi's card)", nickname: "Ravi's card", issuingBank: "SBI Card", network: "RUPAY",
      lastFour: "5678", cardType: "INDIVIDUAL", holderEmployeeId: "5100014", holderName: "Ravi Kumar", creditLimit: 100000, spent: 90000,
      remaining: 10000, usedPercent: 90, status: "WARN" },
  ],
};

const renderPage = () => render(<MemoryRouter><BudgetAllocationPage /></MemoryRouter>);

beforeEach(() => {
  vi.clearAllMocks();
  budgetAllocationApi.list.mockResolvedValue([eng]);
  budgetAllocationApi.update.mockImplementation((id, p) => Promise.resolve({ ...eng, defaultSplit: false }));
  budgetAllocationApi.allocateCardLimits.mockResolvedValue(eng);
});

describe("Budget Allocation", () => {
  it("shows each part's share and usage, and the cost center's active cards", async () => {
    renderPage();
    const section = await screen.findByRole("heading", { name: "Eng · Engineering" });
    expect(section).toBeInTheDocument();
    expect(screen.getByText(/₹30,000 used of ₹6,00,000/)).toBeInTheDocument();
    expect(screen.getByText(/₹3,00,000 given as card limits/)).toBeInTheDocument();
    const table = screen.getByRole("table");
    const pool = within(table).getByText("Pool card W").closest("tr");
    expect(within(pool).getByText("HDFC Bank · Visa · •••• 1234 · Pooled")).toBeInTheDocument();
    expect(within(pool).getByText("With Finance")).toBeInTheDocument();
    expect(within(pool).getByText("₹1,70,000")).toBeInTheDocument();
    const named = within(table).getByText("Ravi's card").closest("tr");
    expect(within(named).getByText("Ravi Kumar (5100014)")).toBeInTheDocument();
    expect(within(named).getByText("80%+ used")).toBeInTheDocument();
    expect(screen.getByText(/₹3,00,000 of the ₹6,00,000 cards share given as limits/)).toBeInTheDocument();
    expect(screen.getByText("₹3,00,000 not yet given")).toBeInTheDocument();
  });

  it("saves a split only when it adds up to 100%", async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole("button", { name: /Edit split/ }));
    const dialog = await screen.findByRole("dialog");
    const cards = within(dialog).getByLabelText("Company cards %");
    await user.clear(cards);
    await user.type(cards, "50");
    expect(within(dialog).getByText(/must add up to 100%/)).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Save split" })).toBeDisabled();
    const reserve = within(dialog).getByLabelText("Reserve %");
    await user.clear(reserve);
    await user.type(reserve, "10");
    await user.click(within(dialog).getByRole("button", { name: "Save split" }));
    await waitFor(() => expect(budgetAllocationApi.update).toHaveBeenCalledWith("b1",
      { cardsPercent: 50, liquidCashPercent: 40, reservePercent: 10 }));
  });

  it("hands the cards share out as card limits and won't go over it", async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole("button", { name: /Allocate to cards/ }));
    const dialog = await screen.findByRole("dialog");
    const visa = within(dialog).getByLabelText("Limit for Pool card W");
    await user.clear(visa);
    await user.type(visa, "550000");
    expect(within(dialog).getByText(/over the cards share/)).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Save limits" })).toBeDisabled();
    await user.clear(visa);
    await user.type(visa, "400000");
    await user.click(within(dialog).getByRole("button", { name: "Save limits" }));
    await waitFor(() => expect(budgetAllocationApi.allocateCardLimits).toHaveBeenCalledWith("b1", [
      { cardId: "c1", creditLimit: 400000 }, { cardId: "c2", creditLimit: 100000 },
    ]));
  });
});

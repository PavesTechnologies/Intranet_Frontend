import React from "react";
import { describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

vi.mock("@/pages/expense-management/pages/reports/reportsApi", () => ({
  moneyFlowsApi: {
    get: vi.fn(() => Promise.resolve({
      baseCurrencyCode: "INR", fiscalYear: "2026-2027", from: "2026-12-01", to: "2026-12-29",
      costCenterBudget: { costCenterCount: 2, budget: 1000000, used: 250000, reserved: 50000, available: 700000 },
      advances: { count: 2, requested: 50000, pendingApproval: 0, approved: 50000, approvedNotPaid: 0, paidOut: 50000, carriedIn: 0,
        used: 30000, salaryDeducted: 5000, refunded: 0, carriedOut: 0, outstanding: 15000 },
      directExpenses: { reportCount: 4, claimed: 80000, inApproval: 10000, sentBack: 0, rejected: 5000, approved: 65000,
        coveredByAdvance: 30000, noPaymentDue: 0, paid: 20000, due: 12000, companyCard: 3000 },
      supplementary: { count: 2, claimed: 4000, inApproval: 1000, rejected: 0, approved: 3000, setOffAgainstAdvance: 500, paid: 2000, due: 500 },
      cards: { budget: 200000, budgetedCostCenters: 1, requests: 3, requested: 90000, approvedLimit: 75000, waiting: 1, cardsOut: 2,
        limitsOpen: 40000, spent: 61000, overspend: 1200, recovered: 700, overspendOpen: 500, settlementPending: 1 },
    })),
  },
}));

import MoneyFlows from "../MoneyFlows";

const renderIt = () =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter><MoneyFlows /></MemoryRouter>
    </QueryClientProvider>
  );

const stage = (flow, label) => within(flow).getAllByText(label)[0].closest("[data-stage]");

describe("Money flows", () => {
  it("shows direct expenses with supplementary claims as their own part, cash advances, and the separate card flow", async () => {
    renderIt();
    const direct = await screen.findByText("Direct expenses").then((el) => el.closest("[data-flow]"));
    expect(stage(direct, "Approved")).toHaveTextContent("65,000");
    expect(within(direct).getByText(/paid with a company card/)).toHaveTextContent("3,000");

    const supp = direct.querySelector('[data-flow="supplementary"]');
    expect(within(supp).getByText("Supplementary claims")).toBeInTheDocument();
    expect(stage(supp, "Claimed")).toHaveTextContent("4,000");
    expect(stage(supp, "Set against cash advance")).toHaveTextContent("500");
    expect(stage(supp, "Due to employee")).toHaveTextContent("500");

    const advances = document.querySelector('[data-flow="cash-advances"]');
    expect(stage(advances, "Still with employees")).toHaveTextContent("15,000");

    const cards = document.querySelector('[data-flow="corporate-cards"]');
    expect(stage(cards, "Card budget · 2026-2027")).toHaveTextContent("2,00,000");
    expect(stage(cards, "Requested by employees")).toHaveTextContent("90,000");
    expect(stage(cards, "Limits approved")).toHaveTextContent("75,000");
    expect(stage(cards, "Spent on cards")).toHaveTextContent("61,000");
    expect(stage(cards, "Overspend still open")).toHaveTextContent("500");
    expect(within(cards).getByText(/Never charged to the cost center budget/)).toBeInTheDocument();
    // budget 2,00,000 - spent 61,000 - limits still open 40,000
    expect(cards.querySelector("[data-card-now]")).toHaveTextContent("99,000");

    expect(document.querySelector("[data-cost-center-budget]")).toHaveTextContent("cash advances + direct expenses only");
  });
});

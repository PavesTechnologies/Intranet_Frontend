import React from "react";
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

vi.mock("@/pages/expense-management/pages/reports/reportsApi", () => ({
  moneyFlowsApi: {
    get: vi.fn(() => Promise.resolve({
      baseCurrencyCode: "INR", fiscalYear: "2026-2027", from: "2026-12-01", to: "2026-12-29",
      costCenterBudget: { costCenterCount: 2, budget: 1000000, used: 250000, reserved: 50000, available: 700000 },
      advances: { count: 2, requested: 50000, pendingApproval: 0, approved: 50000, approvedNotPaid: 0, paidOut: 50000, carriedIn: 0,
        used: 30000, salaryDeducted: 5000, refunded: 0, carriedOut: 0, outstanding: 15000 },
      directExpenses: { reportCount: 4, claimed: 80000, inApproval: 10000, sentBack: 0, rejected: 5000, approved: 62000,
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

const panel = () => screen.getByRole("tabpanel");
const stage = (label) => panel().querySelector(`[data-stage="${label}"]`);
const part = (label) => panel().querySelector(`[data-part="${label}"]`);
const open = (key) => fireEvent.click(document.querySelector(`[data-tab="${key}"]`));

describe("Money flows", () => {
  it("shows one flow at a time, with its steps and where the money went", async () => {
    renderIt();
    await screen.findByRole("tablist");
    expect(screen.getAllByRole("tab")).toHaveLength(4);
    expect(document.querySelector('[data-tab="direct-expenses"]')).toHaveTextContent("12,000"); // due, on the tab
    expect(document.querySelector('[data-tab="corporate-cards"]')).toHaveTextContent("61,000"); // spent

    // Direct expenses (default tab)
    expect(panel()).toHaveAttribute("data-flow", "direct-expenses");
    expect(stage("Claimed")).toHaveTextContent("4 reports");
    expect(stage("Approved")).toHaveTextContent("62,000");
    expect(stage("Settled")).toHaveTextContent("50,000"); // 30,000 advance + 20,000 paid; card lines are card spend
    expect(stage("Still due")).toHaveTextContent("12,000");
    expect(panel().querySelector('[data-open="In approval"]')).toHaveTextContent("10,000");
    expect(panel().querySelector('[data-open="Sent back"]')).toBeNull();
    expect(part("Company card (card flow)")).toBeNull(); // counted once, under Corporate cards
    expect(part("No payment due")).toBeNull();

    open("supplementary");
    expect(panel()).toHaveAttribute("data-flow", "supplementary");
    expect(stage("Claimed")).toHaveTextContent("4,000");
    expect(stage("Settled")).toHaveTextContent("2,500");
    expect(part("Set against cash advance")).toHaveTextContent("500");

    open("cash-advances");
    expect(stage("Paid out")).toHaveTextContent("50,000");
    expect(part("Still with employees")).toHaveTextContent("15,000");
    expect(part("Deducted from salary")).toHaveTextContent("5,000");

    open("corporate-cards");
    expect(within(panel()).getByText(/never charged to the cost center budget/)).toBeInTheDocument();
    expect(stage("Card budget")).toHaveTextContent("2,00,000");
    expect(stage("Requested")).toHaveTextContent("90,000");
    expect(stage("Limits approved")).toHaveTextContent("75,000");
    expect(stage("Spent")).toHaveTextContent("61,000");
    expect(part("Left")).toHaveTextContent("99,000"); // 2,00,000 - 61,000 spent - 40,000 open limits
    expect(part("Recovered")).toHaveTextContent("700");
    expect(part("Still open")).toHaveTextContent("500");

    expect(document.querySelector("[data-cost-center-budget]")).toHaveTextContent("cash advances + direct expenses only");
  });

  it("moves between tabs with the arrow keys", async () => {
    renderIt();
    const first = await screen.findByRole("tab", { selected: true });
    fireEvent.keyDown(first, { key: "ArrowRight" });
    expect(panel()).toHaveAttribute("data-flow", "supplementary");
    fireEvent.keyDown(screen.getByRole("tab", { selected: true }), { key: "ArrowLeft" });
    fireEvent.keyDown(screen.getByRole("tab", { selected: true }), { key: "ArrowLeft" });
    expect(panel()).toHaveAttribute("data-flow", "corporate-cards");
  });
});

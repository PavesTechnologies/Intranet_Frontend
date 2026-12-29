import React from "react";
import { describe, it, expect, vi, beforeAll } from "vitest";
import { render, screen, fireEvent, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

beforeAll(() => {
  global.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
});

const report = {
  scope: "ORGANIZATION",
  from: "2026-01-01",
  to: "2026-12-28",
  baseCurrencyCode: "INR",
  totals: { spend: 30000, lineItemCount: 6, reportCount: 3, employeeCount: 2, averagePerReport: 10000 },
  reimbursements: { paidAmount: 5000, paidCount: 1, awaitingPaymentAmount: 2000, awaitingPaymentCount: 1 },
  cashAdvances: { requestedAmount: 1000, count: 1, outstandingAmount: 500, byStatus: [{ key: "APPROVED", amount: 1000, count: 1 }] },
  byMonth: [
    { key: "2026-11", label: "Nov 2026", amount: 10000, count: 2 },
    { key: "2026-12", label: "Dec 2026", amount: 20000, count: 4 },
  ],
  byCategory: [
    { key: "travel", label: "Travel", amount: 20000, count: 4 },
    { key: "meals", label: "Meals", amount: 10000, count: 2 },
  ],
  byCostCenter: [{ key: "cc1", label: "Engineering CC", amount: 30000, count: 6 }],
  byDepartment: [{ key: "unassigned", amount: 30000, count: 6 }],
  byEmployee: [{ key: "e1", label: "Asha", amount: 30000, count: 6 }],
  byStatus: [{ key: "PAID", amount: 30000, count: 3 }],
};

vi.mock("../useExpenseSummaryReport", () => ({
  useExpenseSummaryReport: () => ({ data: report, isLoading: false, isError: false, refetch: vi.fn(), isPlaceholderData: false }),
  useDepartmentNames: () => ({ data: {} }),
}));

import ReportsPage from "../ReportsPage";

const renderPage = () =>
  render(
    <MemoryRouter>
      <ReportsPage />
    </MemoryRouter>,
  );

describe("ReportsPage", () => {
  it("groups the KPI cards into Spend and Payments & advances", () => {
    renderPage();
    const spend = screen.getByRole("region", { name: "Spend" });
    expect(within(spend).getByText("Total spend")).toBeInTheDocument();
    const money = screen.getByRole("region", { name: "Payments & advances" });
    expect(within(money).getByText("Advances outstanding")).toBeInTheDocument();
  });

  it("names the highest month above the monthly chart", () => {
    renderPage();
    expect(screen.getByText("Highest month")).toBeInTheDocument();
    expect(screen.getByText(/^Dec ·/)).toBeInTheDocument();
    expect(screen.getByText("2 of 2")).toBeInTheDocument();
  });

  it("shows one breakdown at a time and switches with the tabs", () => {
    renderPage();
    const tabs = screen.getByRole("tablist", { name: "Spend breakdown" });
    const panel = screen.getByRole("tabpanel");
    expect(within(panel).getByText("Travel")).toBeInTheDocument();
    expect(within(panel).queryByText("Engineering CC")).not.toBeInTheDocument();

    fireEvent.click(within(tabs).getByRole("tab", { name: /Cost center/ }));
    expect(within(screen.getByRole("tabpanel")).getByText("Engineering CC")).toBeInTheDocument();
    expect(within(screen.getByRole("tabpanel")).getByText(/Split allocations/)).toBeInTheDocument();

    fireEvent.click(within(tabs).getByRole("tab", { name: /Department/ }));
    expect(within(screen.getByRole("tabpanel")).getByText("Unassigned")).toBeInTheDocument();
  });

  it("uses the compact date bar with labelled From/To inputs", () => {
    renderPage();
    expect(screen.getByLabelText("From")).toHaveAttribute("type", "date");
    expect(screen.getByRole("button", { name: "Last 12 months" })).toHaveAttribute("aria-pressed", "true");
  });

  it("shows status cards as a split bar with one unnumbered row per status", () => {
    renderPage();
    const card = screen.getByRole("heading", { name: "Cash advances by status" }).closest("section");
    expect(within(card).getByRole("img", { name: /Approved 100%/ })).toBeInTheDocument();
    const row = card.querySelector('[data-status-row="Approved"]');
    expect(row).toHaveTextContent("1 advance");
    expect(row).toHaveTextContent("100%");
    expect(within(card).queryByText("#")).toBeNull();
  });
});

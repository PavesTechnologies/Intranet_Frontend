import React from "react";
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import ApPaymentQueuePage from "../ApPaymentQueuePage";

const { daysAgo } = vi.hoisted(() => ({ daysAgo: (n) => new Date(Date.now() - n * 86_400_000).toISOString() }));

vi.mock("../hooks/useApPayments", () => ({
  useApPaymentQueue: () => ({
    data: { content: [
      { reportId: "r1", reportNumber: "EXP-OLD", employeeId: "E1", title: "Old trip", reimbursableAmount: 500, currencyCode: "INR", costCenterName: "Engineering", approvedAt: daysAgo(10) },
      { reportId: "r2", reportNumber: "EXP-NEW", employeeId: "E2", title: "New trip", reimbursableAmount: 300, currencyCode: "INR", costCenterName: "Sales", approvedAt: daysAgo(1) },
    ] },
    isLoading: false, refetch: vi.fn(),
  }),
  useApPaymentHistory: () => ({ data: { content: [] }, isLoading: false, refetch: vi.fn() }),
}));
vi.mock("@/pages/expense-management/api/supplementaryClaimApi", async (importOriginal) => ({
  ...(await importOriginal()),
  supplementaryPaymentService: {
    queue: vi.fn().mockResolvedValue({ data: { data: [
      { paymentId: "p1", claimNumber: "SUP-1", reportNumber: "EXP-OLD", employeeId: "E1", employeeName: "Sindhu Yanala", amount: 1700, currencyCode: "INR", requestedAt: daysAgo(2), claimTotal: 4200, advanceOffsetAmount: 2500 },
    ] } }),
    history: vi.fn().mockResolvedValue({ data: { data: [] } }),
  },
}));
vi.mock("../../../approval-engine/hooks/useEmployeeDirectory", () => ({
  useEmployeeDirectory: () => ({ data: new Map([["E1", { name: "Sindhu Yanala" }], ["E2", { name: "Ravi Kumar" }]]) }),
}));
vi.mock("../components/ApPaymentReviewPanel", () => ({ default: () => null }));

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter><ApPaymentQueuePage /></MemoryRouter>
    </QueryClientProvider>
  );
}

const rowNumbers = () =>
  screen.getAllByRole("row").slice(1).map((r) => within(r).getAllByRole("cell")[1].querySelector(".font-mono").textContent);

describe("ApPaymentQueuePage", () => {
  it("lists reports and supplementary claims together, longest waiting first, with the amount owed and overdue count", async () => {
    renderPage();
    expect(await screen.findByText("SUP-1")).toBeInTheDocument();
    expect(rowNumbers()).toEqual(["EXP-OLD", "SUP-1", "EXP-NEW"]);
    expect(screen.getByText("3 payments waiting for you")).toBeInTheDocument();
    expect(screen.getByText("INR 2,500.00")).toBeInTheDocument();
    // Split of what is owed: reports INR 800 (2), supplementary INR 1,700 (1).
    expect(screen.getByText("INR 800.00")).toBeInTheDocument();
    expect(screen.getByText("1 payment late · oldest 10 days")).toBeInTheDocument();
    expect(screen.getByText("Pay these first")).toBeInTheDocument();
    // Waiting bands: 2 within 0-3 days, 1 in 8-14 days.
    expect(screen.getByLabelText("0–3 days: 2, 4–7 days: 0, 8–14 days: 1, 15+ days: 0")).toBeInTheDocument();
  });

  it("the Overdue card filters the list to payments waiting over 7 days", async () => {
    renderPage();
    await screen.findByText("SUP-1");
    fireEvent.click(screen.getByText(/Overdue \(over 7 days\)/));
    expect(rowNumbers()).toEqual(["EXP-OLD"]);
    expect(screen.getByText(/Waiting 10 days/)).toBeInTheDocument();
  });
});

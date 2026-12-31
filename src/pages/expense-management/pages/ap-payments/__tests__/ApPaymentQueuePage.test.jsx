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
      { paymentId: "p1", claimNumber: "SUP-1", reportNumber: "EXP-OLD", reportTitle: "Delhi visit", employeeId: "E1", employeeName: "Sindhu Yanala", amount: 1700, currencyCode: "INR", requestedAt: daysAgo(2), claimTotal: 4200, advanceOffsetAmount: 2500 },
    ] } }),
    history: vi.fn().mockResolvedValue({ data: { data: [] } }),
  },
}));
vi.mock("../../../approval-engine/hooks/useEmployeeDirectory", () => ({
  useEmployeeDirectory: () => ({ data: new Map([["E1", { name: "Sindhu Yanala" }], ["E2", { name: "Ravi Kumar" }]]) }),
}));
vi.mock("../components/ApPaymentReviewPanel", () => ({ default: () => null }));

// The page opens on "How it works"; these tests are about the payments list, so they open the data view.
function renderPage(entry = "/expense-management/ap-payments/queue?view=data") {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[entry]}><ApPaymentQueuePage /></MemoryRouter>
    </QueryClientProvider>
  );
}

// Rows are named by title; reference numbers are not shown.
const rowNumbers = () =>
  screen.getAllByRole("row").slice(1).map((r) => within(r).getAllByRole("cell")[1].querySelector("span").textContent);

describe("ApPaymentQueuePage", () => {
  it("opens on How it works, and switches to the payments", async () => {
    renderPage("/expense-management/ap-payments/queue");
    expect(screen.getByRole("heading", { name: "Get started with AP Payments" })).toBeInTheDocument();
    expect(screen.queryByText("Delhi visit")).toBeNull();
    fireEvent.click(screen.getByRole("tab", { name: /Payments/ }));
    expect(await screen.findByText("Delhi visit")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Get started with AP Payments" })).toBeNull();
  });

  it("opens the payments straight from a link to a tab", async () => {
    renderPage("/expense-management/ap-payments/queue?tab=PAID");
    expect(screen.queryByRole("heading", { name: "Get started with AP Payments" })).toBeNull();
    expect(screen.getByRole("tab", { name: /^Paid/ })).toHaveAttribute("aria-selected", "true");
  });

  it("lists reports and supplementary claims together, longest waiting first, with the amount owed and overdue count", async () => {
    renderPage();
    expect(await screen.findByText("Delhi visit")).toBeInTheDocument();
    expect(rowNumbers()).toEqual(["Old trip", "Delhi visit", "New trip"]);
    expect(screen.queryByText("SUP-1")).toBeNull();
    expect(screen.queryByText("EXP-OLD")).toBeNull();
    expect(screen.getByRole("columnheader", { name: "Title" })).toBeInTheDocument();
    expect(screen.getByLabelText("Pay Delhi visit")).toBeEnabled();
    // Total = Pending + Handoff failed + Paid; nothing failed or paid here, so Total equals Pending.
    const counts = [...document.querySelectorAll("[data-ap-kpis] button")].map((b) => b.querySelector(".text-xl").textContent);
    expect(counts).toEqual(["3", "3", "0", "0"]);
    expect(screen.getByText("INR 2,500.00")).toBeInTheDocument();
    expect(screen.getByText("INR 2,500.00 · 1 overdue (>7 days)")).toBeInTheDocument();
  });

  it("opens on the All tab, with a status on every row", async () => {
    renderPage();
    await screen.findByText("Delhi visit");
    expect(screen.getByRole("tab", { name: /All/ })).toHaveAttribute("aria-selected", "true");
    expect(screen.getAllByText("Pending", { selector: "td span" })).toHaveLength(3);
  });

  it("shows one filter line; the other filters open from the Filters button", async () => {
    renderPage();
    await screen.findByText("Delhi visit");
    expect(screen.queryByText("Cost center")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Filters/ }));
    expect(screen.getByText("Cost center")).toBeInTheDocument();
  });

  it("the Pending figure opens the Pending tab, longest waiting first", async () => {
    renderPage();
    await screen.findByText("Delhi visit");
    fireEvent.click(screen.getByText("INR 2,500.00 · 1 overdue (>7 days)"));
    expect(screen.getByRole("tab", { name: /Pending/ })).toHaveAttribute("aria-selected", "true");
    expect(rowNumbers()).toEqual(["Old trip", "Delhi visit", "New trip"]);
    expect(screen.getByText(/Waiting 10 days/)).toBeInTheDocument();
  });
});

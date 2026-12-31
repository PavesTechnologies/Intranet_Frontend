import React from "react";
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import ClientBillingPage from "../ClientBillingPage";

const emptyList = { data: { content: [], totalElements: 0 }, isLoading: false, isError: false, refetch: vi.fn() };
vi.mock("../hooks/useInvoiceHandoff", () => ({
  useEligibleExpenses: () => emptyList,
  useHandedOff: () => emptyList,
  useHandoffSummary: () => ({ data: { readyCount: 0, readyBaseAmount: 0, baseCurrencyCode: "INR", readyClientCount: 0, handedOffCount: 0 } }),
  useMarkHandedOff: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));

const renderPage = (entry = "/expense-management/client-billing") =>
  render(
    <MemoryRouter initialEntries={[entry]}>
      <ClientBillingPage />
    </MemoryRouter>
  );

describe("Client Billing page views", () => {
  it("opens on How it works, and switches to the billable expenses", () => {
    renderPage();
    expect(screen.getByRole("heading", { name: "Get started with Client Billing" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "How It Works" })).toBeInTheDocument();
    expect(screen.queryByText("Nothing to show yet.")).toBeNull();

    fireEvent.click(screen.getByRole("tab", { name: /Billable expenses/ }));
    expect(screen.getByText("Nothing to show yet.")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Get started with Client Billing" })).toBeNull();
  });

  it("opens the billable expenses from a ?view=data link", () => {
    renderPage("/expense-management/client-billing?view=data");
    expect(screen.getByText("Nothing to show yet.")).toBeInTheDocument();
  });
});

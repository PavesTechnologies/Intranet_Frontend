import React from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import RequestAdvancePage from "../RequestAdvancePage";
import RequestAdvanceGuide from "../RequestAdvanceGuide";
import { cashAdvanceApi } from "../../../api/cashAdvanceApi";
import { lookupService } from "../../../api/expenseReportsApi";

vi.mock("../../../api/cashAdvanceApi");
vi.mock("../../../api/expenseReportsApi");
vi.mock("@/components/toastfy/toast");

function renderPage(entry, state) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[state ? { pathname: entry, state } : entry]}>
        <RequestAdvancePage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("Request Cash Advance: How it works", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    lookupService.getActiveCostCenters.mockResolvedValue([]);
    lookupService.getActiveCurrencies.mockResolvedValue([{ currencyId: "cur-1", currencyCode: "INR", currencyName: "Rupee" }]);
    cashAdvanceApi.getMyAdvances.mockResolvedValue({ data: { data: [] } });
    cashAdvanceApi.myProfile.mockResolvedValue({ employeeId: "EMP001", fullName: "Ravi Menon" });
  });

  it("opens on the guide, and Start the request shows the form", async () => {
    renderPage("/expense-management/cash-advance/request");
    expect(screen.getByRole("heading", { name: "Request a Cash Advance" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Submit Request/ })).toBeNull();

    fireEvent.click(screen.getAllByRole("button", { name: /Start the request/ })[0]);
    expect(await screen.findByRole("button", { name: /Submit Request/ })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Request a Cash Advance" })).toBeNull();
  });

  it("opens the form straight away when it arrives with details to fill in", async () => {
    renderPage("/expense-management/cash-advance/request", { prefill: { title: "Pune trip" } });
    expect(await screen.findByRole("button", { name: /Submit Request/ })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Request a Cash Advance" })).toBeNull();
  });
});

describe("Request Cash Advance guide", () => {
  const renderGuide = () =>
    render(
      <MemoryRouter>
        <RequestAdvanceGuide onStart={() => {}} />
      </MemoryRouter>,
    );

  it("shows the four sections", () => {
    renderGuide();
    for (const heading of ["Request a Cash Advance", "Filling in the form", "How It Works", "See what's more"]) {
      expect(screen.getByRole("heading", { name: heading })).toBeInTheDocument();
    }
    expect(screen.getByText("Submitted for approval")).toBeInTheDocument();
    expect(screen.getByText("Saved as a draft")).toBeInTheDocument();
  });

  it("shows the carry-forward example with figures that add up", () => {
    renderGuide();
    fireEvent.click(screen.getByRole("button", { name: "Next example" }));
    expect(screen.getByText("₹3,000.00")).toBeInTheDocument();
    expect(screen.getByText("₹1,200.00")).toBeInTheDocument();
    expect(screen.getByText("₹1,800.00")).toBeInTheDocument();
  });
});

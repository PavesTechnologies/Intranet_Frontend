import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import RequestAdvancePage from "../RequestAdvancePage";
import { cashAdvanceApi } from "../../../api/cashAdvanceApi";
import { lookupService } from "../../../api/expenseReportsApi";
import { corporateCardApi } from "../../../api/corporateCardApi";

const { mockNavigate } = vi.hoisted(() => ({ mockNavigate: vi.fn() }));
vi.mock("react-router-dom", async () => ({
  ...(await vi.importActual("react-router-dom")),
  useNavigate: () => mockNavigate,
}));
vi.mock("../../../api/cashAdvanceApi");
vi.mock("../../../api/expenseReportsApi");
vi.mock("@/components/toastfy/toast");
vi.mock("../../../api/corporateCardApi", async (importOriginal) => ({
  ...(await importOriginal()),
  corporateCardApi: { requestUpcomingTrip: vi.fn(), requestCard: vi.fn() },
}));

const daysFromToday = (days) => {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

const renderPage = () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={["/expense-management/cash-advance/request?view=data"]}>
        <RequestAdvancePage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
};

describe("Request page: Corporate Card sends one card request, no cash advance", { timeout: 20000 }, () => {
  beforeEach(() => {
    vi.clearAllMocks();
    lookupService.getActiveCostCenters.mockResolvedValue([]);
    lookupService.getActiveCurrencies.mockResolvedValue([{ currencyId: "cur-1", currencyCode: "INR", currencyName: "Rupee" }]);
    cashAdvanceApi.getMyAdvances.mockResolvedValue({ data: { data: [] } });
    corporateCardApi.requestUpcomingTrip.mockResolvedValue({ stage: "PENDING_MANAGER" });
  });

  it("shows only the card fields and sends the card request", async () => {
    renderPage();
    fireEvent.click(document.querySelector('[data-advance-type="CORPORATE_CARD"] input'));

    // A card needs the date it must reach the employee and the date the trip's expenses are due.
    expect(screen.getByLabelText(/needed by date/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/settlement expected date/i)).toBeInTheDocument();
    // Cash-only actions are gone.
    expect(screen.queryByRole("button", { name: /save draft/i })).toBeNull();
    expect(screen.queryByRole("button", { name: /preview calculation/i })).toBeNull();

    // Trip dates are required for a card. (Submit is enabled once the page has loaded.)
    await waitFor(() => expect(screen.getByRole("button", { name: /send card request/i })).not.toBeDisabled());
    fireEvent.click(screen.getByRole("button", { name: /send card request/i }));
    expect(await screen.findByText(/trip start date is required/i)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/title/i), { target: { value: "Client visit Pune" } });
    fireEvent.change(screen.getByLabelText(/amount needed on card/i), { target: { value: "8000" } });
    fireEvent.change(screen.getByLabelText(/purpose/i), { target: { value: "Hotel and travel" } });
    fireEvent.change(screen.getByLabelText(/trip start date/i), { target: { value: daysFromToday(5) } });
    fireEvent.change(screen.getByLabelText(/trip end date/i), { target: { value: daysFromToday(8) } });

    // The card must arrive before the trip: needed-by can be picked up to the trip start only.
    expect(screen.getByLabelText(/needed by date/i)).toHaveAttribute("max", daysFromToday(5));
    fireEvent.change(screen.getByLabelText(/needed by date/i), { target: { value: daysFromToday(3) } });
    fireEvent.change(screen.getByLabelText(/settlement expected date/i), { target: { value: daysFromToday(15) } });
    fireEvent.click(screen.getByRole("button", { name: /send card request/i }));

    expect(await screen.findByText(/No cash advance is created/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /^send request$/i }));

    await waitFor(() =>
      expect(corporateCardApi.requestUpcomingTrip).toHaveBeenCalledWith({
        startDate: daysFromToday(5),
        endDate: daysFromToday(8),
        purpose: "Client visit Pune",
        note: "Hotel and travel",
        amountNeeded: 8000,
        neededByDate: daysFromToday(3),
        settlementDueDate: daysFromToday(15),
      }),
    );
    expect(cashAdvanceApi.create).not.toHaveBeenCalled();
    expect(cashAdvanceApi.submit).not.toHaveBeenCalled();
    expect(corporateCardApi.requestCard).not.toHaveBeenCalled();
    expect(mockNavigate).toHaveBeenCalledWith("/expense-management/corporate-cards");
  });
});

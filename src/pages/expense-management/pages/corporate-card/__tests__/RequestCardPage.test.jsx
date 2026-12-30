import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import RequestCardPage from "../RequestCardPage";
import { corporateCardApi } from "@/pages/expense-management/api/corporateCardApi";
import { cardSettlementRange, validateCardRequest } from "../cardRequestForm";

const { mockNavigate } = vi.hoisted(() => ({ mockNavigate: vi.fn() }));
vi.mock("react-router-dom", async () => ({
  ...(await vi.importActual("react-router-dom")),
  useNavigate: () => mockNavigate,
}));
vi.mock("@/components/toastfy/toast");
vi.mock("@/pages/expense-management/api/corporateCardApi", async (importOriginal) => ({
  ...(await importOriginal()),
  corporateCardApi: { requestUpcomingTrip: vi.fn() },
}));

const daysFromToday = (days) => {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

const renderPage = () =>
  render(
    <MemoryRouter initialEntries={["/expense-management/corporate-cards/request"]}>
      <RequestCardPage />
    </MemoryRouter>,
  );

describe("Request a company card (standalone card request, not a cash advance)", { timeout: 20000 }, () => {
  beforeEach(() => {
    vi.clearAllMocks();
    corporateCardApi.requestUpcomingTrip.mockResolvedValue({ requestId: "ccr-1", kind: "CARD_REQUEST", stage: "PENDING_MANAGER" });
  });

  it("shows only the card fields: no cash advance type, currency, cost center or carry forward", () => {
    renderPage();
    expect(screen.getByRole("heading", { name: /Request a company card/i })).toBeInTheDocument();
    expect(screen.getByLabelText(/amount needed on card/i)).toBeInTheDocument();
    expect(screen.queryByText(/Type of Advance/i)).toBeNull();
    expect(screen.queryByText(/Carry Forward/i)).toBeNull();
    expect(screen.queryByLabelText(/currency/i)).toBeNull();
    expect(screen.queryByRole("button", { name: /save draft/i })).toBeNull();
  });

  it("checks the fields, then sends the card request and opens My card requests", async () => {
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: /send card request/i }));
    expect(await screen.findByText(/trip start date is required/i)).toBeInTheDocument();
    expect(screen.getByText(/purpose of the trip is required/i)).toBeInTheDocument();
    expect(screen.getByText(/enter the amount you need on the card/i)).toBeInTheDocument();
    expect(corporateCardApi.requestUpcomingTrip).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText(/trip start date/i), { target: { value: daysFromToday(5) } });
    fireEvent.change(screen.getByLabelText(/trip end date/i), { target: { value: daysFromToday(8) } });
    fireEvent.change(screen.getByLabelText(/^purpose/i), { target: { value: "Client visit Pune" } });
    fireEvent.change(screen.getByLabelText(/amount needed on card/i), { target: { value: "8000" } });
    // The card must reach the employee by the trip start.
    expect(screen.getByLabelText(/needed by date/i)).toHaveAttribute("max", daysFromToday(5));
    fireEvent.change(screen.getByLabelText(/needed by date/i), { target: { value: daysFromToday(3) } });
    // Settlement: after the trip ends, within 30 days.
    expect(screen.getByLabelText(/settlement expected date/i)).toHaveAttribute("min", daysFromToday(9));
    expect(screen.getByLabelText(/settlement expected date/i)).toHaveAttribute("max", daysFromToday(38));
    fireEvent.change(screen.getByLabelText(/settlement expected date/i), { target: { value: daysFromToday(15) } });
    fireEvent.change(screen.getByLabelText(/note/i), { target: { value: "Hotel and travel" } });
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
    expect(mockNavigate).toHaveBeenCalledWith("/expense-management/corporate-cards?myTab=requests");
  });
});

describe("validateCardRequest", () => {
  const today = "2026-12-28";
  const ok = {
    startDate: "2027-01-05",
    endDate: "2027-01-08",
    purpose: "Audit",
    amountNeeded: "12000.50",
    neededByDate: "2027-01-04",
    settlementDueDate: "2027-01-20",
    note: "",
  };

  it("accepts a complete request", () => {
    expect(validateCardRequest(ok, today)).toEqual({});
  });

  it("refuses a needed-by date after the trip start or in the past", () => {
    expect(validateCardRequest({ ...ok, neededByDate: "2027-01-06" }, today).neededByDate).toMatch(/trip start/);
    expect(validateCardRequest({ ...ok, neededByDate: "2026-12-27" }, today).neededByDate).toMatch(/past/);
  });

  it("needs the settlement after the trip end and within 30 days", () => {
    expect(validateCardRequest({ ...ok, settlementDueDate: "2027-01-08" }, today).settlementDueDate).toMatch(/after the trip ends/);
    expect(validateCardRequest({ ...ok, settlementDueDate: "2027-02-08" }, today).settlementDueDate).toMatch(/within 30 days/);
    expect(cardSettlementRange("2027-01-08")).toEqual({ min: "2027-01-09", max: "2027-02-07" });
  });

  it("refuses an end before the start, a past trip and a bad amount", () => {
    expect(validateCardRequest({ ...ok, endDate: "2027-01-04" }, today).endDate).toMatch(/before the start/);
    expect(validateCardRequest({ ...ok, startDate: "2026-12-01", endDate: "2026-12-02" }, today).endDate).toMatch(/already ended/);
    expect(validateCardRequest({ ...ok, amountNeeded: "0" }, today).amountNeeded).toBeTruthy();
    expect(validateCardRequest({ ...ok, amountNeeded: "10.555" }, today).amountNeeded).toBeTruthy();
  });
});

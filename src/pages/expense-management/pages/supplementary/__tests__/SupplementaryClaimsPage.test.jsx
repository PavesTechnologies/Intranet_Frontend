import React from "react";
import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import SupplementaryClaimsPage from "@/pages/expense-management/pages/supplementary/SupplementaryClaimsPage";
import { supplementaryClaimService } from "@/pages/expense-management/api/supplementaryClaimApi";
import { expenseReportService } from "@/pages/expense-management/api/expenseReportsApi";

vi.mock("@/pages/expense-management/api/supplementaryClaimApi", async (importOriginal) => ({
  ...(await importOriginal()),
  supplementaryClaimService: { listMine: vi.fn(), cancel: vi.fn(), eligibility: vi.fn(), create: vi.fn() },
}));
vi.mock("@/pages/expense-management/api/expenseReportsApi", () => ({
  expenseReportService: { getAll: vi.fn() },
}));
vi.mock("@/components/toastfy/toast", () => ({ showStatusToast: vi.fn() }));

const claim = (id, status, extra = {}) => ({
  claimId: id,
  claimNumber: `SUP-${id}`,
  reportNumber: `EXP-${id}`,
  reportTitle: `Trip ${id}`,
  status,
  totalAmount: 588,
  currencyCode: "INR",
  createdAt: "2026-11-18T10:00:00",
  items: [{ claimItemId: `${id}-1`, amount: 588 }],
  paymentStatus: "NONE",
  ...extra,
});

const ALL_CLAIMS = [
  claim("DRAFT0", "DRAFT", { items: [] }),
  claim("DRAFT1", "DRAFT"),
  claim("PEND", "PENDING_FINANCE"),
  claim("CLAR", "CLARIFICATION_REQUIRED"),
  claim("SET", "SETTLED", { paymentStatus: "PAID", paymentReference: "UTR-123" }),
];

// The page opens on "How it works"; these tests are about the claims list, so they open the data view.
function renderPage(entry = "/expense-management/expenses/supplementary?view=data") {
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <SupplementaryClaimsPage />
    </MemoryRouter>,
  );
}

const listResponse = (rows) => ({ data: { data: rows } });

describe("My Supplementary Claims page", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    expenseReportService.getAll.mockResolvedValue({ data: { data: [] } });
  });

  it("opens on How it works, and switches to the claims list", async () => {
    supplementaryClaimService.listMine.mockResolvedValue(listResponse(ALL_CLAIMS));
    renderPage("/expense-management/expenses/supplementary");

    expect(screen.getByRole("heading", { name: "Get started with Supplementary Claims" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "How It Works" })).toBeInTheDocument();
    expect(screen.queryByRole("table")).toBeNull();

    fireEvent.click(screen.getByRole("tab", { name: /My claims/ }));
    expect(await screen.findByRole("table")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Get started with Supplementary Claims" })).toBeNull();
  });

  it("opens the claims list, not the guide, from a link that names the report to claim against", async () => {
    supplementaryClaimService.listMine.mockResolvedValue(listResponse(ALL_CLAIMS));
    renderPage("/expense-management/expenses/supplementary?reportId=r-1");

    expect(await screen.findByRole("table")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Get started with Supplementary Claims" })).toBeNull();
  });

  it("shows the title and one card per stage, and the stages add up to the total", async () => {
    supplementaryClaimService.listMine.mockResolvedValue(listResponse(ALL_CLAIMS));
    renderPage();

    expect(screen.getByRole("heading", { name: "My Supplementary Claims" })).toBeInTheDocument();
    expect(await screen.findByTestId("summary-ACTION")).toHaveTextContent("3");
    expect(screen.getByTestId("summary-APPROVAL")).toHaveTextContent("1");
    expect(screen.getByTestId("summary-PAYING")).toHaveTextContent("0");
    expect(screen.getByTestId("summary-PAID")).toHaveTextContent("1");
    expect(screen.getByTestId("summary-CLOSED")).toHaveTextContent("0");
    expect(screen.getByTestId("summary-ALL")).toHaveTextContent("5");
  });

  it("filters the table to a stage when its chip is clicked, and back with All", async () => {
    supplementaryClaimService.listMine.mockResolvedValue(listResponse(ALL_CLAIMS));
    renderPage();
    await screen.findByRole("table");

    fireEvent.click(screen.getByRole("button", { name: /Action required/ }));
    expect(screen.getByText("Showing 3 of 5 claims")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Total claims/ }));
    expect(screen.getByText("Showing 5 of 5 claims")).toBeInTheDocument();
  });

  it("names each claim by what it is for, not by reference numbers, and keeps a Draft with zero expenses visible", async () => {
    supplementaryClaimService.listMine.mockResolvedValue(listResponse(ALL_CLAIMS));
    renderPage();

    const table = await screen.findByRole("table");
    for (const header of ["Claim for", "Raised on", "Trip dates", "Missing expenses", "Amount", "Status", "Actions"]) {
      expect(within(table).getByRole("columnheader", { name: header })).toBeInTheDocument();
    }
    expect(within(table).queryByText(/^SUP-/)).toBeNull();
    expect(within(table).queryByText(/^EXP-/)).toBeNull();
    const zeroRow = within(table).getByText("Trip DRAFT0").closest("tr");
    expect(within(zeroRow).getByText("Draft")).toBeInTheDocument();
    expect(within(zeroRow).queryByText("Add the missing expenses")).toBeNull();
  });

  it("falls back to the report title from the report list when the claim does not carry it", async () => {
    supplementaryClaimService.listMine.mockResolvedValue(listResponse([claim("OLD", "PENDING_MANAGER", { reportTitle: undefined, reportId: "r-9" })]));
    expenseReportService.getAll.mockResolvedValue({ data: { data: [{ reportId: "r-9", title: "Mumbai client visit", reportStatus: "REIMBURSED" }] } });
    supplementaryClaimService.eligibility.mockResolvedValue({ data: { data: { eligible: true } } });
    renderPage();

    expect(await screen.findByText("Mumbai client visit")).toBeInTheDocument();
    expect(screen.getByText("With your manager")).toBeInTheDocument();
  });

  it("opens each claim's detail page from View, including a Draft with zero expenses", async () => {
    supplementaryClaimService.listMine.mockResolvedValue(listResponse([claim("DRAFT0", "DRAFT", { items: [] })]));
    renderPage();

    const view = await screen.findByRole("link", { name: "View SUP-DRAFT0" });
    expect(view).toHaveAttribute("href", "/expense-management/expenses/supplementary/DRAFT0");
  });

  it("offers Edit and Cancel only where the claim rules allow them", async () => {
    supplementaryClaimService.listMine.mockResolvedValue(listResponse(ALL_CLAIMS));
    renderPage();
    await screen.findByRole("table");

    expect(screen.getByRole("link", { name: "Edit SUP-DRAFT1" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Edit SUP-CLAR" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Edit SUP-PEND" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Edit SUP-SET" })).toBeDisabled();

    expect(screen.getByRole("button", { name: "Cancel SUP-DRAFT1" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Cancel SUP-PEND" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Cancel SUP-SET" })).toBeDisabled();
  });

  it("shows a paid claim as Paid, without the bank reference on the list", async () => {
    supplementaryClaimService.listMine.mockResolvedValue(listResponse(ALL_CLAIMS));
    renderPage();

    await screen.findByRole("table");
    expect(screen.queryByText("UTR-123")).toBeNull();
    const paidRow = screen.getByText("Trip SET").closest("tr");
    expect(within(paidRow).getByText("Paid")).toBeInTheDocument();
  });

  it("cancels a claim only after confirmation, then reloads the list", async () => {
    supplementaryClaimService.listMine.mockResolvedValue(listResponse(ALL_CLAIMS));
    supplementaryClaimService.cancel.mockResolvedValue({ data: { data: {} } });
    renderPage();

    fireEvent.click(await screen.findByRole("button", { name: "Cancel SUP-DRAFT1" }));
    expect(supplementaryClaimService.cancel).not.toHaveBeenCalled();
    fireEvent.click(await screen.findByRole("button", { name: "Cancel Claim" }));

    await waitFor(() => expect(supplementaryClaimService.cancel).toHaveBeenCalledWith("DRAFT1"));
    await waitFor(() => expect(supplementaryClaimService.listMine).toHaveBeenCalledTimes(2));
  });

  it("searches by report title or merchant and filters by stage", async () => {
    supplementaryClaimService.listMine.mockResolvedValue(listResponse([
      ...ALL_CLAIMS,
      claim("TAXI", "PENDING_MANAGER", { items: [{ claimItemId: "t1", amount: 300, merchantName: "Uber" }] }),
    ]));
    renderPage();
    await screen.findByRole("table");

    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "trip pend" } });
    expect(screen.getByText("Showing 1 of 6 claims")).toBeInTheDocument();
    expect(screen.queryByText("Trip DRAFT1")).not.toBeInTheDocument();

    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "uber" } });
    expect(screen.getByText("Showing 1 of 6 claims")).toBeInTheDocument();

    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: /In approval/ }));
    expect(screen.getByText("Showing 2 of 6 claims")).toBeInTheDocument();
  });

  it("says when nothing matches and clears the filters", async () => {
    supplementaryClaimService.listMine.mockResolvedValue(listResponse(ALL_CLAIMS));
    renderPage();
    await screen.findByRole("table");

    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "no-such-claim" } });
    expect(screen.getByText("No claims match your search or filter.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Clear filters" }));
    expect(screen.getByText("Showing 5 of 5 claims")).toBeInTheDocument();
  });

  it("sorts by claim amount", async () => {
    supplementaryClaimService.listMine.mockResolvedValue(listResponse([
      claim("LOW", "DRAFT", { totalAmount: 10 }),
      claim("HIGH", "DRAFT", { totalAmount: 900 }),
    ]));
    renderPage();
    await screen.findByRole("table");

    fireEvent.change(screen.getByLabelText("Sort claims"), { target: { value: "amount-desc" } });
    const titles = screen.getAllByText(/^Trip [A-Z]+$/).map((el) => el.textContent);
    expect(titles).toEqual(["Trip HIGH", "Trip LOW"]);
  });

  it("shows the empty state when the employee has no claims, with a way to raise one", async () => {
    supplementaryClaimService.listMine.mockResolvedValue(listResponse([]));
    renderPage();

    expect(await screen.findByText("No supplementary claims yet")).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });

  it("shows a loading state while the claims load", () => {
    supplementaryClaimService.listMine.mockReturnValue(new Promise(() => {}));
    renderPage();

    expect(screen.getByRole("status", { name: "Loading claims" })).toBeInTheDocument();
  });

  it("shows an error with a retry when the claims cannot load", async () => {
    supplementaryClaimService.listMine
      .mockRejectedValueOnce({ response: { data: { message: "Service unavailable" } } })
      .mockResolvedValueOnce(listResponse(ALL_CLAIMS));
    renderPage();

    expect(await screen.findByRole("alert")).toHaveTextContent("Service unavailable");
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("table")).toBeInTheDocument();
  });

  it("opens the raise-a-claim dialog from the Raise a claim button, not on the page", async () => {
    supplementaryClaimService.listMine.mockResolvedValue(listResponse([]));
    renderPage();

    expect(screen.queryByText("Raise a new claim")).not.toBeInTheDocument();
    fireEvent.click((await screen.findAllByRole("button", { name: "Raise a claim" }))[0]);
    expect(await screen.findByText("Raise a new claim")).toBeInTheDocument();
    expect(screen.getByText(/None of your reports is paid or settled yet/)).toBeInTheDocument();
  });

  it("lists only paid or settled reports, and says why the other approved ones are not ready", async () => {
    supplementaryClaimService.listMine.mockResolvedValue(listResponse([]));
    expenseReportService.getAll.mockResolvedValue({ data: { data: [
      { reportId: "r-paid", reportNumber: "EXP-1", title: "Delhi visit", reportStatus: "REIMBURSED" },
      { reportId: "r-wait", reportNumber: "EXP-2", title: "Pune visit", reportStatus: "APPROVED" },
    ] } });
    supplementaryClaimService.eligibility.mockImplementation((id) => Promise.resolve({ data: { data:
      id === "r-paid"
        ? { eligible: true, hasCashAdvance: false }
        : { eligible: false, reason: "The report's payment through AP is not complete yet." } } }));
    renderPage();

    fireEvent.click((await screen.findAllByRole("button", { name: "Raise a claim" }))[0]);
    const notReady = await waitFor(() => {
      const el = document.querySelector("[data-not-ready-reports]");
      expect(el).not.toBeNull();
      return el;
    });
    expect(notReady.textContent).toMatch(/1 approved report is not paid or settled yet/);
    expect(notReady.textContent).toMatch(/Pune visit: The report's payment through AP is not complete yet\./);
    fireEvent.click(screen.getByRole("button", { name: "Select a report" }));
    expect(await screen.findByRole("option", { name: /Delhi visit — paid by AP/ })).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: /Pune visit/ })).toBeNull();
  });

  it("after a carry-forward, says the claim is set against the next advance and how much it holds", async () => {
    supplementaryClaimService.listMine.mockResolvedValue(listResponse([]));
    expenseReportService.getAll.mockResolvedValue({ data: { data: [
      { reportId: "r-carry", reportNumber: "EXP-3", title: "Chennai visit", reportStatus: "APPROVED" },
    ] } });
    supplementaryClaimService.eligibility.mockResolvedValue({ data: { data: {
      eligible: true, hasCashAdvance: true, settleAgainstAdvanceId: "a2", settleAgainstAdvanceTitle: "Advance 2", settleAgainstRemaining: 1500,
    } } });
    renderPage();

    fireEvent.click((await screen.findAllByRole("button", { name: "Raise a claim" }))[0]);
    fireEvent.click(await screen.findByRole("button", { name: "Select a report" }));
    fireEvent.click(await screen.findByRole("option", { name: /Chennai visit — balance carried to Advance 2/ }));
    const note = await waitFor(() => {
      const el = document.querySelector("[data-settle-against]");
      expect(el).not.toBeNull();
      return el;
    });
    expect(note.textContent).toMatch(/carried forward to Advance 2/);
    expect(note.textContent).toMatch(/1,500\.00/);
    expect(note.textContent).toMatch(/balance carried\s+forward from this report.s advance/);
    expect(note.textContent).toMatch(/Anything\s+above it is paid to you by AP/);
  });
});

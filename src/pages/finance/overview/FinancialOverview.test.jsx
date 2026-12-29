import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, within, cleanup } from "@testing-library/react";
import { MemoryRouter, Routes, Route, useLocation } from "react-router-dom";

import FinancialOverview from "./FinancialOverview";
import { useAuth } from "../../../contexts/AuthContext";

vi.mock("../../../contexts/AuthContext", () => ({ useAuth: vi.fn() }));
vi.mock("../../../utils/applicationRoutes", () => ({
  isFinanceEnabled: () => true,
  APPLICATIONS: { INTRANET: "intranet", FINANCE: "finance" },
  getApplicationFromPath: () => "finance",
}));
vi.mock("react-toastify", () => ({ toast: { success: vi.fn() } }));
vi.mock("@/pages/expense-management/pages/reports/reportsApi", () => ({
  moneyFlowsApi: {
    get: vi.fn(() => Promise.resolve({
      fiscalYear: "2026-2027",
      cards: { budget: 200000, budgetedCostCenters: 2, requests: 3, requested: 90000, approvedLimit: 75000, waiting: 1, cardsOut: 2,
        limitsOpen: 40000, spent: 61000, overspend: 1200, recovered: 700, overspendOpen: 500, settlementPending: 1 },
    })),
  },
}));
import { moneyFlowsApi } from "@/pages/expense-management/pages/reports/reportsApi";

function LocationProbe() {
  const loc = useLocation();
  return <div data-testid="location">{loc.pathname + loc.search}</div>;
}

const renderAt = (url = "/finance/overview") =>
  render(
    <MemoryRouter initialEntries={[url]}>
      <Routes>
        <Route
          path="/finance/overview"
          element={
            <>
              <FinancialOverview />
              <LocationProbe />
            </>
          }
        />
        <Route path="/account-receivable/dashboard" element={<div>AR DASHBOARD PAGE</div>} />
      </Routes>
    </MemoryRouter>
  );

const kpi = (title) => screen.getByRole("button", { name: new RegExp(`^${title}:`) });
const location = () => screen.getByTestId("location").textContent;
/** The filter bar sits on the page, closed to one row; every change applies at once. */
const filterBar = () => screen.getByRole("region", { name: "Filters" });
const openFilters = () => fireEvent.click(within(filterBar()).getByRole("button", { name: /^Filters/ }));

beforeEach(() => {
  useAuth.mockReturnValue({ hasRole: () => true });
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(cleanup);

describe("FinancialOverview", () => {
  it("renders the unified view with the five overall KPIs and every section", () => {
    renderAt();
    for (const t of ["Total Receivables", "Total Payables", "Total Expenses", "Net Cash Flow"]) {
      expect(kpi(t)).toBeInTheDocument();
    }
    expect(screen.getByText("Pending Approvals")).toBeInTheDocument();
    for (const t of ["Total Collections", "Total Payments Made", "Overdue Amount"]) {
      expect(screen.queryByRole("button", { name: new RegExp(`^${t}:`) })).not.toBeInTheDocument();
    }
    for (const t of ["Receivables ageing", "Payables ageing", "Business insights"]) {
      expect(screen.queryByText(t)).not.toBeInTheDocument();
    }
    expect(screen.queryByRole("button", { name: /^Recent transactions · / })).not.toBeInTheDocument();
    for (const s of ["Financial performance", "Module overview", "Spending & top balances", "Financial health"]) {
      expect(screen.getByRole("region", { name: s })).toBeInTheDocument();
    }
  });

  it("no longer shows per-module dashboard tabs", () => {
    renderAt("/finance/overview?module=ar");
    expect(screen.queryByRole("tab", { name: "Accounts Receivable" })).not.toBeInTheDocument();
    expect(kpi("Total Payables")).toBeInTheDocument();
  });

  it("changing the period updates the KPI values at once", () => {
    renderAt();
    const before = kpi("Net Cash Flow").textContent;
    openFilters();
    fireEvent.click(within(filterBar()).getByRole("button", { name: "Quarterly" }));
    expect(location()).toContain("view=quarter");
    expect(kpi("Net Cash Flow").textContent).not.toBe(before);
  });

  it("customer filter narrows receivables and Reset clears it", () => {
    renderAt();
    const before = kpi("Total Receivables").textContent;
    // Dropdown opens with "All" + every customer; searching finds any customer.
    openFilters();
    fireEvent.click(within(filterBar()).getByRole("combobox", { name: "Customer" }));
    const list = screen.getByRole("listbox", { name: "Customer" });
    expect(within(list).getAllByRole("option")).toHaveLength(13);
    fireEvent.change(screen.getByRole("combobox", { name: "Customer" }), { target: { value: "northwind" } });
    fireEvent.click(within(list).getByRole("option", { name: /Northwind Retail/ }));
    expect(location()).toContain("customer=C-1001");
    expect(kpi("Total Receivables").textContent).not.toBe(before);
    fireEvent.click(within(filterBar()).getByRole("button", { name: "Reset" }));
    expect(location()).not.toContain("customer=");
  });

  it("vendor and department dropdowns list every option and search them", () => {
    renderAt();
    openFilters();
    fireEvent.click(screen.getByRole("combobox", { name: "Vendor" }));
    const vendors = screen.getByRole("listbox", { name: "Vendor" });
    // "All vendors" plus every vendor; no "top" heading, amounts or footer.
    expect(within(vendors).getAllByRole("option").length).toBeGreaterThan(6);
    expect(within(vendors).queryByText(/^Top /)).toBeNull();
    expect(screen.queryByText(/type to search all/)).toBeNull();
    expect(within(vendors).queryByText(/₹/)).toBeNull();
    fireEvent.change(screen.getByRole("combobox", { name: "Vendor" }), { target: { value: "legaledge" } });
    fireEvent.click(within(vendors).getByRole("option", { name: /LegalEdge Associates/ }));
    expect(location()).toContain("vendor=V-2011");

    fireEvent.click(screen.getByRole("combobox", { name: "Department" }));
    const depts = screen.getByRole("listbox", { name: "Department" });
    expect(within(depts).getAllByRole("option")[0]).toHaveTextContent("All departments");
    fireEvent.change(screen.getByRole("combobox", { name: "Department" }), { target: { value: "zzz" } });
    expect(within(depts).queryAllByRole("option")).toHaveLength(0);
    expect(within(depts).getByText(/No departments match/)).toBeInTheDocument();
  });

  it("opens on Monthly with only 2026 months to pick", () => {
    renderAt();
    openFilters();
    expect(within(filterBar()).getByRole("button", { name: "Monthly" })).toHaveAttribute("aria-pressed", "true");
    expect(within(filterBar()).getByRole("button", { name: /^Filters/ })).not.toHaveTextContent(/\d/);
  });

  it("Reset clears every filter and is off when nothing is filtered", () => {
    renderAt("/finance/overview?view=quarter&customer=C-1001");
    fireEvent.click(within(filterBar()).getByRole("button", { name: "Reset" }));
    expect(location()).toBe("/finance/overview");
    expect(within(filterBar()).getByRole("button", { name: "Reset" })).toBeDisabled();
    expect(within(filterBar()).getByText(/Showing/)).toBeInTheDocument();
  });

  it("keeps the filters closed to one row until Filters is clicked, and counts the ones that are on", () => {
    renderAt("/finance/overview?customer=C-1001");
    const toggle = within(filterBar()).getByRole("button", { name: /^Filters/ });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(toggle).toHaveTextContent("1");
    expect(within(filterBar()).queryByRole("combobox", { name: "Customer" })).toBeNull();
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(within(filterBar()).getByRole("combobox", { name: "Customer" })).toBeInTheDocument();
  });

  it("KPI cards open their module dashboard", () => {
    renderAt();
    fireEvent.click(kpi("Total Receivables"));
    expect(screen.getByText("AR DASHBOARD PAGE")).toBeInTheDocument();
  });

  it("KPI cards are not clickable when the user can't open the module", () => {
    useAuth.mockReturnValue({ hasRole: () => false });
    renderAt();
    expect(screen.queryByRole("button", { name: /^Total Receivables:/ })).not.toBeInTheDocument();
  });

  it("shows a column per module, and Needs attention opens the matching module", () => {
    renderAt();
    for (const m of ["Accounts Receivable", "Accounts Payable", "Expense Management"]) {
      expect(screen.getByRole("region", { name: `${m} summary` })).toBeInTheDocument();
    }
    expect(within(screen.getByRole("region", { name: "Accounts Receivable summary" })).getByText("Outstanding")).toBeInTheDocument();
    // Outstanding and Overdue each explain themselves in a tooltip tied to their (i) button.
    const ar = within(screen.getByRole("region", { name: "Accounts Receivable summary" }));
    expect(ar.getByRole("button", { name: "What does Outstanding mean?" })).toHaveAccessibleDescription(/Money customers still have to pay us/);
    expect(ar.getByRole("button", { name: "What does Overdue mean?" })).toHaveAccessibleDescription(/should have paid by now/);
    const attention = screen.getByRole("region", { name: "Needs attention" });
    // Approvals span all three modules, so that row is information only.
    expect(within(attention).queryByRole("button", { name: /items waiting for approval/ })).not.toBeInTheDocument();
    fireEvent.click(within(attention).getByRole("button", { name: /overdue customer invoices/ }));
    expect(screen.getByText("AR DASHBOARD PAGE")).toBeInTheDocument();
  });

  it("has no work queue table, and the Pending Approvals KPI is not a link", () => {
    renderAt();
    expect(screen.queryByRole("heading", { name: "Pending approvals" })).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Search reference, party…")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Pending Approvals:/ })).not.toBeInTheDocument();
  });

  it("the cash position switches between actual months and the forecast", () => {
    renderAt();
    const cash = screen.getByRole("region", { name: "Cash position" });
    expect(within(cash).getByText("Overdue to collect")).toBeInTheDocument();
    fireEvent.click(within(cash).getByRole("button", { name: "Forecast" }));
    expect(within(cash).getByText("Net expected flow")).toBeInTheDocument();
    expect(within(cash).getByRole("group", { name: "Forecast horizon" })).toBeInTheDocument();
  });

  it("shows the corporate card flow as its own section, live from Expense Management for the selected period", async () => {
    renderAt();
    const section = await screen.findByRole("region", { name: "Corporate cards" });
    const flow = await within(section).findByRole("list", { name: "Corporate card flow flow" });
    for (const label of ["Requested", "Limits approved", "Spent on cards", "Overspend", "Recovered"]) {
      expect(within(flow).getByText(label)).toBeInTheDocument();
    }
    expect(within(section).getByText("Card budget · 2026-2027")).toBeInTheDocument();
    expect(within(section).getByText("Requests waiting")).toBeInTheDocument();
    expect(within(section).getByText(/never set\s+against a cash advance/)).toBeInTheDocument();
    expect(moneyFlowsApi.get).toHaveBeenCalledWith(expect.objectContaining({ from: expect.any(String), to: expect.any(String) }));
  });
});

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
const openFilters = () => {
  fireEvent.click(screen.getByRole("button", { name: /^Filters/ }));
  return screen.getByRole("dialog", { name: "Filters" });
};
const applyFilters = (panel) => fireEvent.click(within(panel).getByRole("button", { name: "Apply filters" }));

beforeEach(() => {
  useAuth.mockReturnValue({ hasRole: () => true });
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(cleanup);

describe("FinancialOverview", () => {
  it("renders the unified view with the five overall KPIs and every section", () => {
    renderAt();
    for (const t of ["Total Receivables", "Total Payables", "Total Expenses", "Pending Approvals", "Net Cash Flow"]) {
      expect(kpi(t)).toBeInTheDocument();
    }
    for (const t of ["Total Collections", "Total Payments Made", "Overdue Amount"]) {
      expect(screen.queryByRole("button", { name: new RegExp(`^${t}:`) })).not.toBeInTheDocument();
    }
    for (const t of ["Receivables ageing", "Payables ageing", "Business insights"]) {
      expect(screen.queryByText(t)).not.toBeInTheDocument();
    }
    expect(screen.queryByRole("button", { name: /^Recent transactions · / })).not.toBeInTheDocument();
    for (const s of ["Financial performance", "Module overview", "Spending & top balances", "Financial health", "Pending actions & activity"]) {
      expect(screen.getByRole("region", { name: s })).toBeInTheDocument();
    }
  });

  it("no longer shows per-module dashboard tabs", () => {
    renderAt("/finance/overview?module=ar");
    expect(screen.queryByRole("tab", { name: "Accounts Receivable" })).not.toBeInTheDocument();
    expect(kpi("Total Payables")).toBeInTheDocument();
  });

  it("changing the period updates the KPI values", () => {
    renderAt();
    const before = kpi("Net Cash Flow").textContent;
    const panel = openFilters();
    fireEvent.click(within(panel).getByRole("button", { name: "Monthly" }));
    // Nothing changes until Apply.
    expect(location()).not.toContain("view=month");
    applyFilters(panel);
    expect(location()).toContain("view=month");
    expect(screen.queryByRole("dialog", { name: "Filters" })).not.toBeInTheDocument();
    expect(kpi("Net Cash Flow").textContent).not.toBe(before);
  });

  it("customer filter narrows receivables and can be cleared", () => {
    renderAt();
    const before = kpi("Total Receivables").textContent;
    // Dropdown opens with "All" + the top 5; searching finds any customer.
    const panel = openFilters();
    fireEvent.click(within(panel).getByRole("combobox", { name: "Customer" }));
    const list = screen.getByRole("listbox", { name: "Customer" });
    expect(within(list).getAllByRole("option")).toHaveLength(6);
    fireEvent.change(screen.getByRole("combobox", { name: "Customer" }), { target: { value: "northwind" } });
    fireEvent.click(within(list).getByRole("option", { name: /Northwind Retail/ }));
    applyFilters(panel);
    expect(location()).toContain("customer=C-1001");
    expect(kpi("Total Receivables").textContent).not.toBe(before);
    fireEvent.click(screen.getByRole("button", { name: /Remove filter Customer/ }));
    expect(location()).not.toContain("customer=");
  });

  it("vendor and department dropdowns list the top 5 and search the rest", () => {
    renderAt();
    openFilters();
    fireEvent.click(screen.getByRole("combobox", { name: "Vendor" }));
    const vendors = screen.getByRole("listbox", { name: "Vendor" });
    expect(within(vendors).getAllByRole("option")).toHaveLength(6);
    fireEvent.change(screen.getByRole("combobox", { name: "Vendor" }), { target: { value: "legaledge" } });
    fireEvent.click(within(vendors).getByRole("option", { name: /LegalEdge Associates/ }));

    fireEvent.click(screen.getByRole("combobox", { name: "Department" }));
    const depts = screen.getByRole("listbox", { name: "Department" });
    expect(within(depts).getAllByRole("option")).toHaveLength(6);
    fireEvent.change(screen.getByRole("combobox", { name: "Department" }), { target: { value: "zzz" } });
    expect(within(depts).queryAllByRole("option")).toHaveLength(0);
    expect(within(depts).getByText(/No departments match/)).toBeInTheDocument();
    applyFilters(screen.getByRole("dialog", { name: "Filters" }));
    expect(location()).toContain("vendor=V-2011");
  });

  it("Reset clears every filter and ✕ closes without applying", () => {
    renderAt("/finance/overview?view=month&customer=C-1001");
    let panel = openFilters();
    fireEvent.click(within(panel).getByRole("button", { name: "Yearly" }));
    fireEvent.click(within(panel).getByRole("button", { name: "Close filters" }));
    expect(screen.queryByRole("dialog", { name: "Filters" })).not.toBeInTheDocument();
    expect(location()).toContain("view=month");
    panel = openFilters();
    fireEvent.click(within(panel).getByRole("button", { name: "Reset" }));
    expect(location()).toBe("/finance/overview");
    expect(screen.queryByRole("dialog", { name: "Filters" })).not.toBeInTheDocument();
  });

  const openArOverdueRow = () => {
    fireEvent.click(screen.getByRole("button", { name: /^Overdue invoices · / }));
    fireEvent.change(screen.getByLabelText("Search reference, party…"), { target: { value: "INV-" } });
    fireEvent.click(within(screen.getByRole("table", { name: "Overdue invoices" })).getAllByRole("row")[1]);
    return screen.getByRole("dialog");
  };

  it("work queue rows open a details panel that links to the module", () => {
    renderAt();
    const dialog = openArOverdueRow();
    expect(within(dialog).getByText("Customer")).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("button", { name: /Open Accounts Receivable/ }));
    expect(screen.getByText("AR DASHBOARD PAGE")).toBeInTheDocument();
  });

  it("KPI cards open their module dashboard, not the work queue", () => {
    renderAt();
    fireEvent.click(kpi("Total Receivables"));
    expect(screen.getByText("AR DASHBOARD PAGE")).toBeInTheDocument();
  });

  it("KPI cards are not clickable when the user can't open the module", () => {
    useAuth.mockReturnValue({ hasRole: () => false });
    renderAt();
    expect(screen.queryByRole("button", { name: /^Total Receivables:/ })).not.toBeInTheDocument();
  });

  it("work queues support search", () => {
    renderAt();
    fireEvent.change(screen.getByLabelText("Search reference, party…"), { target: { value: "zzz-no-match" } });
    expect(screen.getByText(/No results for/)).toBeInTheDocument();
  });

  it("hides a module link in the details panel when the user lacks access", () => {
    useAuth.mockReturnValue({ hasRole: () => false });
    renderAt();
    expect(within(openArOverdueRow()).queryByRole("button", { name: /Open Accounts Receivable/ })).not.toBeInTheDocument();
  });
});

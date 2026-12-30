import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, within, cleanup, waitFor } from "@testing-library/react";
import { MemoryRouter, Routes, Route, useLocation } from "react-router-dom";

import FinancialOverview from "./FinancialOverview";
import { useAuth } from "../../../contexts/AuthContext";
import { apFixture, arFixture, arCustomers, expenseFixture, xmsDepartments } from "./testFixtures";
import { apOverviewService } from "./api/apOverviewApi";
import { arOverviewService } from "./api/arOverviewApi";
import { financeOverviewService } from "./api/financeOverviewApi";

vi.mock("../../../contexts/AuthContext", () => ({ useAuth: vi.fn() }));
vi.mock("../../../utils/applicationRoutes", () => ({
  isFinanceEnabled: () => true,
  APPLICATIONS: { INTRANET: "intranet", FINANCE: "finance" },
  getApplicationFromPath: () => "finance",
}));
vi.mock("react-toastify", () => ({ toast: { success: vi.fn() } }));

// Three services feed this page; all are stubbed so the test exercises the real
// hooks, adapters and selectors, and only the network is replaced.
vi.mock("./api/arOverviewApi", () => ({
  arOverviewService: {
    // The real endpoint answers differently for a different period or customer;
    // the stub does too, so the assertions that a filter changed the page are
    // testing the page rather than a constant.
    getArOverview: vi.fn(({ from, customerId }) =>
      Promise.resolve({ data: { data: arFixture({ from, customerId }) } })
    ),
    getOptions: vi.fn(() => Promise.resolve({ data: { data: arCustomers } })),
  },
}));
vi.mock("./api/apOverviewApi", () => ({
  apOverviewService: {
    getApOverview: vi.fn(() => Promise.resolve({ data: apFixture() })),
    getOptions: vi.fn(() => Promise.resolve({ data: apOptions })),
  },
}));
vi.mock("./api/financeOverviewApi", () => ({
  financeOverviewService: {
    getExpenses: vi.fn(() => Promise.resolve({ data: { data: expenseFixture() } })),
    getDepartments: vi.fn(() => Promise.resolve({ data: { data: { departments: xmsDepartments } } })),
  },
}));

/** Vendors the AP filter offers; the dropdown assertions below count on these. */
const apOptions = {
  vendors: [
    { vendor_id: 2001, name: "CloudNest Hosting Pvt Ltd" },
    { vendor_id: 2002, name: "TechServe IT Solutions" },
    { vendor_id: 2003, name: "Urban Workspace Realty" },
    { vendor_id: 2005, name: "DataBridge Analytics" },
    { vendor_id: 2007, name: "Metro Corporate Travels" },
    { vendor_id: 2008, name: "BrightPath Consulting LLP" },
    { vendor_id: 2010, name: "Spark Digital Marketing" },
    { vendor_id: 2011, name: "LegalEdge Associates" },
  ],
  departments: [{ department_id: 1, name: "Engineering" }],
};

function LocationProbe() {
  const loc = useLocation();
  return <div data-testid="location">{loc.pathname + loc.search}</div>;
}

/**
 * Renders the page and waits for all three services to answer. Every figure on
 * the page needs them, so there is nothing worth asserting before that.
 */
const renderAt = async (url = "/finance/overview") => {
  const result = render(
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
  await waitFor(() => expect(screen.queryByText(/Loading the financial dashboard/)).toBeNull());
  return result;
};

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
  it("renders the unified view with the four overall KPIs and every section", async () => {
    await renderAt();
    for (const t of ["Total Receivables", "Total Payables", "Total Expenses", "Net Cash Flow"]) {
      expect(kpi(t)).toBeInTheDocument();
    }
    // The Pending Approvals KPI is commented out: the counts live in the module stages.
    expect(screen.queryByText("Pending Approvals")).not.toBeInTheDocument();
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

  it("Total Payables shows what was paid in the period, with the balance beneath it", async () => {
    await renderAt();
    const card = kpi("Total Payables");
    // The closing balance alone reads as zero whenever payables are settled,
    // which says nothing about what the period cost - so the headline is the
    // money that actually went out (paid 36,00,000), and the balance
    // (7,000,000 outstanding) keeps its place in the footnote.
    expect(card).toHaveTextContent("\u20b936L");
    expect(card).toHaveTextContent("\u20b970L still outstanding");
    // Compared like for like against the same figure one period back - last
    // month on Monthly, last financial year on Yearly - never against the
    // balance: 36,00,000 paid vs 28,80,000 is +25%.
    expect(card).toHaveTextContent("25.0%increase");
    expect(card).toHaveTextContent("vs \u20b928.8L");
  });

  it("no longer shows per-module dashboard tabs", async () => {
    await renderAt("/finance/overview?module=ar");
    expect(screen.queryByRole("tab", { name: "Accounts Receivable" })).not.toBeInTheDocument();
    expect(kpi("Total Payables")).toBeInTheDocument();
  });

  it("changing the period updates the KPI values at once", async () => {
    await renderAt();
    const before = kpi("Net Cash Flow").textContent;
    openFilters();
    fireEvent.click(within(filterBar()).getByRole("button", { name: "Quarterly" }));
    expect(location()).toContain("view=quarter");
    // Each module refetches for the new period, so the figures land on the answer.
    await waitFor(() => expect(kpi("Net Cash Flow").textContent).not.toBe(before));
  });

  it("customer filter narrows receivables and Reset clears it", async () => {
    await renderAt();
    const before = kpi("Total Receivables").textContent;
    // Dropdown opens with "All" plus the customers AR returned; searching finds any of them.
    openFilters();
    fireEvent.click(within(filterBar()).getByRole("combobox", { name: "Customer" }));
    const list = screen.getByRole("listbox", { name: "Customer" });
    expect(within(list).getAllByRole("option")).toHaveLength(arCustomers.length + 1);
    fireEvent.change(screen.getByRole("combobox", { name: "Customer" }), { target: { value: "northwind" } });
    fireEvent.click(within(list).getByRole("option", { name: /Northwind Traders/ }));
    expect(location()).toContain("customer=C-1001");
    await waitFor(() => expect(kpi("Total Receivables").textContent).not.toBe(before));
    fireEvent.click(within(filterBar()).getByRole("button", { name: "Reset" }));
    expect(location()).not.toContain("customer=");
  });

  it("vendor and department dropdowns list every option and search them", async () => {
    await renderAt();
    openFilters();
    fireEvent.click(screen.getByRole("combobox", { name: "Vendor" }));
    const vendors = screen.getByRole("listbox", { name: "Vendor" });
    // "All vendors" plus every vendor AP knows; no "top" heading, amounts or footer.
    expect(within(vendors).getAllByRole("option").length).toBeGreaterThan(6);
    expect(within(vendors).queryByText(/^Top /)).toBeNull();
    expect(screen.queryByText(/type to search all/)).toBeNull();
    expect(within(vendors).queryByText(/₹/)).toBeNull();
    fireEvent.change(screen.getByRole("combobox", { name: "Vendor" }), { target: { value: "legaledge" } });
    fireEvent.click(within(vendors).getByRole("option", { name: /LegalEdge Associates/ }));
    // Vendors are filtered by their AP id, which is what the options endpoint returns.
    expect(location()).toContain("vendor=2011");

    fireEvent.click(screen.getByRole("combobox", { name: "Department" }));
    const depts = screen.getByRole("listbox", { name: "Department" });
    expect(within(depts).getAllByRole("option")[0]).toHaveTextContent("All departments");
    fireEvent.change(screen.getByRole("combobox", { name: "Department" }), { target: { value: "zzz" } });
    expect(within(depts).queryAllByRole("option")).toHaveLength(0);
    expect(within(depts).getByText(/No departments match/)).toBeInTheDocument();
  });

  it("opens on Monthly with only 2026 months to pick", async () => {
    await renderAt();
    openFilters();
    expect(within(filterBar()).getByRole("button", { name: "Monthly" })).toHaveAttribute("aria-pressed", "true");
    expect(within(filterBar()).getByRole("button", { name: /^Filters/ })).not.toHaveTextContent(/\d/);
  });

  it("Reset clears every filter and is off when nothing is filtered", async () => {
    await renderAt("/finance/overview?view=quarter&customer=C-1001");
    fireEvent.click(within(filterBar()).getByRole("button", { name: "Reset" }));
    expect(location()).toBe("/finance/overview");
    expect(within(filterBar()).getByRole("button", { name: "Reset" })).toBeDisabled();
    expect(within(filterBar()).getByText(/Showing/)).toBeInTheDocument();
  });

  it("keeps the filters closed to one row until Filters is clicked, and counts the ones that are on", async () => {
    await renderAt("/finance/overview?customer=C-1001");
    const toggle = within(filterBar()).getByRole("button", { name: /^Filters/ });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(toggle).toHaveTextContent("1");
    expect(within(filterBar()).queryByRole("combobox", { name: "Customer" })).toBeNull();
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(within(filterBar()).getByRole("combobox", { name: "Customer" })).toBeInTheDocument();
  });

  it("KPI cards open their module dashboard", async () => {
    await renderAt();
    fireEvent.click(kpi("Total Receivables"));
    expect(screen.getByText("AR DASHBOARD PAGE")).toBeInTheDocument();
  });

  it("KPI cards are not clickable when the user can't open the module", async () => {
    useAuth.mockReturnValue({ hasRole: () => false });
    await renderAt();
    expect(screen.queryByRole("button", { name: /^Total Receivables:/ })).not.toBeInTheDocument();
  });

  it("shows a column per module, and Needs attention opens the matching module", async () => {
    await renderAt();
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

  it("has no work queue table, and the Pending Approvals KPI is not a link", async () => {
    await renderAt();
    expect(screen.queryByRole("heading", { name: "Pending approvals" })).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Search reference, party…")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Pending Approvals:/ })).not.toBeInTheDocument();
  });

  // -------------------------------------------------------------------------
  // One service down: the other two still report, and nothing it feeds is
  // counted as zero.
  // -------------------------------------------------------------------------
  describe("when Accounts Payable fails", () => {
    const failAp = (error) =>
      apOverviewService.getApOverview.mockImplementationOnce(() => Promise.reject(error));

    it("keeps the modules that answered and says what AP returned", async () => {
      failAp({ response: { status: 503, data: { detail: "Payables service is restarting" } } });
      await renderAt();

      // The two healthy modules still report real figures.
      expect(kpi("Total Receivables")).toBeInTheDocument();
      expect(kpi("Total Expenses")).toBeInTheDocument();

      // AP says what happened, in the backend's own words, and offers a retry
      // for itself rather than for all three.
      const apCard = screen.getByRole("region", { name: "Accounts Payable summary" });
      expect(within(apCard).getByText("Figures not received")).toBeInTheDocument();
      expect(within(apCard).getByText("Payables service is restarting")).toBeInTheDocument();
      expect(within(apCard).getByRole("button", { name: "Retry Accounts Payable" })).toBeInTheDocument();

      expect(screen.getAllByText(/Accounts Payable did not answer/).length).toBeGreaterThan(0);
    });

    it("withholds every figure that needs AP instead of showing it as zero", async () => {
      failAp({ response: { status: 500 } });
      await renderAt();

      // Total Payables and Net Cash Flow both read through AP: a zero here
      // would say "nothing is owed" and "we are in surplus", neither true.
      expect(screen.queryByRole("button", { name: /^Total Payables:/ })).toBeNull();
      expect(screen.queryByRole("button", { name: /^Net Cash Flow:/ })).toBeNull();
      expect(screen.getAllByText(/Not available · Accounts Payable did not answer/).length).toBeGreaterThan(0);

      const cash = screen.getByRole("region", { name: "Cash position" });
      expect(within(cash).getAllByText(/Needs Accounts Payable/).length).toBeGreaterThan(0);
    });

    it("retrying just Accounts Payable brings its figures back", async () => {
      failAp({ response: { status: 503 } });
      await renderAt();
      const apCard = screen.getByRole("region", { name: "Accounts Payable summary" });

      fireEvent.click(within(apCard).getByRole("button", { name: "Retry Accounts Payable" }));

      await waitFor(() =>
        expect(screen.getByRole("button", { name: /^Total Payables:/ })).toBeInTheDocument()
      );
      expect(screen.queryByText("Figures not received")).toBeNull();
    });
  });

  it("shows the whole-page error only when all three services fail", async () => {
    arOverviewService.getArOverview.mockImplementationOnce(() => Promise.reject(new Error("down")));
    apOverviewService.getApOverview.mockImplementationOnce(() => Promise.reject(new Error("down")));
    financeOverviewService.getExpenses.mockImplementationOnce(() => Promise.reject(new Error("down")));

    render(
      <MemoryRouter initialEntries={["/finance/overview"]}>
        <Routes>
          <Route path="/finance/overview" element={<FinancialOverview />} />
        </Routes>
      </MemoryRouter>
    );

    expect(await screen.findByText("The figures could not be loaded")).toBeInTheDocument();
  });

  it("the cash position shows actual months only, with no forecast", async () => {
    await renderAt();
    const cash = screen.getByRole("region", { name: "Cash position" });
    expect(within(cash).getByText("Overdue to collect")).toBeInTheDocument();
    expect(within(cash).getAllByText("Net cash flow").length).toBeGreaterThan(0);
    // The forecast was hardcoded preview figures with no endpoint behind it.
    expect(within(cash).queryByRole("button", { name: "Forecast" })).toBeNull();
  });

  it("does not show the coverage notes banner", async () => {
    await renderAt();
    expect(
      screen.queryByText(/Amounts are shown in INR/i)
    ).toBeNull();
  });

});

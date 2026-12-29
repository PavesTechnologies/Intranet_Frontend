import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import React from "react";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Navigate, Route, Routes, useLocation } from "react-router-dom";

vi.mock("../../../api/axiosInstance", () => ({
  default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}));
vi.mock("../../../components/toastfy/toast", () => ({ showStatusToast: vi.fn() }));
// recharts needs ResizeObserver/layout, which jsdom lacks; the bucket list carries the same values.
vi.mock("recharts", () => {
  const Box = ({ children }) => <div>{children}</div>;
  const Nothing = () => null;
  return {
    ResponsiveContainer: Box, BarChart: Box, Bar: Box, Cell: Nothing, PieChart: Box, Pie: Box,
    LineChart: Box, Line: Nothing, XAxis: Nothing, YAxis: Nothing, CartesianGrid: Nothing, Tooltip: Nothing,
  };
});

const auth = { user: null, roles: [] };
vi.mock("../../../contexts/AuthContext", () => ({
  useAuth: () => ({
    user: auth.user,
    hasRole: (allowed) => allowed.some((r) => auth.roles.map((x) => x.toUpperCase()).includes(r.toUpperCase())),
  }),
}));

import api from "../../../api/axiosInstance";
import {
  buildParams,
  validateAsOfDate,
  validateDateRange,
  getAgingSummary,
  getCustomerAging,
  getOverdueInvoices,
  getCustomerLedger,
} from "../services/receivablesReportingService";
import AgingDashboard from "../pages/reporting/AgingDashboard";
import CustomerAging from "../pages/reporting/CustomerAging";
import InvoiceAging from "../pages/reporting/InvoiceAging";
import OverdueInvoices from "../pages/reporting/OverdueInvoices";
import CustomerLedgerDetail from "../pages/reporting/CustomerLedgerDetail";
import CustomerLedgerPicker from "../pages/reporting/CustomerLedgerPicker";
import Receivables from "../pages/Receivables";
import appSource from "../../../App.jsx?raw";
import { getArSubmenu } from "../../../config/navigationMenus";

/* ------------------------------------------------------------------ */
/* Fixtures (shapes of ReceivableReportingDtos)                         */
/* ------------------------------------------------------------------ */

const ok = (data) => Promise.resolve({ data: { success: true, message: "ok", data } });
const fail = (status, message) => Promise.reject({ response: { status, data: { success: false, message, data: null } } });

const usd = {
  currency: "USD", totalOutstanding: 20631.9, notDue: 0, days1To30: 0, days31To60: 20631.9, days61To90: 0,
  daysAbove90: 0, totalOverdue: 20631.9, invoiceCount: 1, overdueInvoiceCount: 1,
};
const inr = {
  currency: "INR", totalOutstanding: 118000, notDue: 18000, days1To30: 100000, days31To60: 0, days61To90: 0,
  daysAbove90: 0, totalOverdue: 100000, invoiceCount: 3, overdueInvoiceCount: 2,
};
const page = (content, extra = {}) => ({
  content, page: 0, size: 20, totalElements: content.length, totalPages: content.length ? 1 : 0, first: true, last: true, ...extra,
});
const CUSTOMER_ID = "11111111-2222-3333-4444-555555555555";
/** The worked example: due 15 Dec 2026, USD 20,631.90, USD 10,000.00 allocated, reported on 15 Jan 2027. */
const exampleInvoice = {
  invoiceId: "inv-1", invoiceNumber: "INV-2026-0042", customerId: CUSTOMER_ID, customerName: "Acme Corp",
  invoiceDate: "2026-11-15", dueDate: "2026-12-15", dueDateMissing: false, invoiceAmount: 20631.9,
  allocatedAmount: 10000, outstandingAmount: 10631.9, daysOverdue: 31, agingBucket: "DAYS_31_TO_60",
  currency: "USD", invoiceStatus: "SENT", paymentStatus: "PARTIALLY_PAID",
};
const customerRow = {
  customerId: CUSTOMER_ID, customerName: "Acme Corp", currency: "USD", totalOutstanding: 10631.9, notDue: 0,
  days1To30: 0, days31To60: 10631.9, days61To90: 0, daysAbove90: 0, totalOverdue: 10631.9, invoiceCount: 1,
  overdueInvoiceCount: 1, oldestOverdueDueDate: "2026-12-15", maxDaysOverdue: 31,
};

/** Default router for api.get; individual tests override `routes`. */
let routes;
const calls = (fragment) => api.get.mock.calls.filter(([url]) => url.includes(fragment));
const lastParams = (fragment) => {
  const list = calls(fragment);
  return list[list.length - 1]?.[1]?.params;
};

function LocationProbe() {
  const loc = useLocation();
  return <div data-testid="location">{loc.pathname + loc.search}</div>;
}

const renderAt = (url) =>
  render(
    <MemoryRouter initialEntries={[url]}>
      <Routes>
        <Route path="/account-receivable/outstanding-receivables" element={<AgingDashboard />} />
        <Route path="/account-receivable/outstanding-receivables/customers" element={<CustomerAging />} />
        <Route path="/account-receivable/outstanding-receivables/invoices" element={<InvoiceAging />} />
        <Route path="/account-receivable/outstanding-receivables/overdue" element={<OverdueInvoices />} />
        <Route path="/account-receivable/outstanding-receivables/ledger" element={<CustomerLedgerPicker />} />
        <Route path="/account-receivable/customer-ledger/:customerId" element={<CustomerLedgerDetail />} />
        {/* Same element App.jsx uses for the legacy path (asserted against App.jsx below). */}
        <Route path="/account-receivable/customer-ledger" element={<Navigate to="/account-receivable/outstanding-receivables/ledger" replace />} />
        <Route path="/account-receivable/receivables" element={<Receivables />} />
        <Route path="*" element={<div>other page</div>} />
      </Routes>
      <LocationProbe />
    </MemoryRouter>
  );

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2027-01-20T10:00:00"));
  auth.user = { email: "fe@example.invalid", name: "FE User" };
  auth.roles = ["FINANCE_EXECUTIVE"];
  routes = {
    "/aging/summary": () => ok({ asOfDate: "2027-01-20", totalsByCurrency: [inr, usd] }),
    "/aging/customers/": (_u, cfg) => ok({ asOfDate: cfg?.params?.asOfDate || "2027-01-20", page: page([exampleInvoice]), totalsByCurrency: [usd] }),
    "/aging/customers": () => ok({ asOfDate: "2027-01-20", page: page([customerRow]), totalsByCurrency: [usd] }),
    // The backend echoes the requested reporting date (default today).
    "/aging/invoices": (_u, cfg) => ok({ asOfDate: cfg?.params?.asOfDate || "2027-01-20", page: page([exampleInvoice]), totalsByCurrency: [usd] }),
    "/receivables/overdue": () => ok({ asOfDate: "2027-01-20", page: page([exampleInvoice]), totalsByCurrency: [usd] }),
    "/summary": () => ok({ customerId: CUSTOMER_ID, customerName: "Acme Corp", customerGstin: "29ABCDE1234F1Z5", customerEmail: "ap@acme.invalid", asOfDate: "2027-01-20", currencies: [] }),
    "/customer-ledger/": () => ok({ customerId: CUSTOMER_ID, customerName: "Acme Corp", openingBalanceByCurrency: {}, transactions: page([]) }),
    "/api/currency/active": () => Promise.resolve({ data: [{ currencyCode: "INR" }, { currencyCode: "USD" }] }),
    "/billing-configurations/clients": () => ok([{ clientId: CUSTOMER_ID, clientName: "Acme Corp" }]),
  };
  api.get.mockImplementation((url, config) => {
    // Most specific fragment first.
    const key = Object.keys(routes).sort((a, b) => b.length - a.length).find((k) => url.includes(k));
    if (key === "/aging/customers/" && !/\/aging\/customers\/[^/?]+/.test(url)) return routes["/aging/customers"]();
    if (key === "/customer-ledger/" && url.endsWith("/summary")) return routes["/summary"]();
    return key ? routes[key](url, config) : ok(null);
  });
});

afterEach(() => {
  vi.useRealTimers();
});

/* ------------------------------------------------------------------ */
/* Service                                                              */
/* ------------------------------------------------------------------ */

describe("receivablesReportingService", () => {
  it("omits empty optional parameters but keeps 0 and false", () => {
    expect(buildParams({ a: "", b: null, c: undefined, d: 0, e: false, f: "  x  ", g: "   " })).toEqual({ d: 0, e: false, f: "x" });
  });

  it("calls the summary endpoint with the filters and keeps the per-currency totals", async () => {
    const res = await getAgingSummary({ asOfDate: "2027-01-15", currency: "USD", agingBucket: "", search: "acme" });
    expect(api.get.mock.calls[0][0]).toMatch(/\/api\/v1\/receivables\/aging\/summary$/);
    expect(api.get.mock.calls[0][1].params).toEqual({ asOfDate: "2027-01-15", currency: "USD", search: "acme" });
    expect(res.totalsByCurrency.map((t) => t.currency)).toEqual(["INR", "USD"]);
    expect(res.totalsByCurrency[1].days31To60).toBe(20631.9);
  });

  it("keeps page size within the backend's 1-200 limit and sends paging/sorting", async () => {
    await getCustomerAging({ page: 2, size: 999, sortBy: "totalOverdue", sortDirection: "DESC" });
    expect(lastParams("/aging/customers")).toMatchObject({ page: 2, size: 200, sortBy: "totalOverdue", sortDirection: "DESC" });
  });

  it("sends the overdue endpoint only the filters it supports", async () => {
    await getOverdueInvoices({ invoiceStatus: "SENT", paymentStatus: "OPEN", fromDate: "2026-01-01", currency: "USD", page: 0, size: 20 });
    const params = lastParams("/receivables/overdue");
    expect(params).toEqual({ currency: "USD", page: 0, size: 20 });
  });

  it("returns the ledger's opening balances per currency and preserves backend error messages", async () => {
    routes["/customer-ledger/"] = () =>
      ok({ customerId: CUSTOMER_ID, customerName: "Acme", openingBalanceByCurrency: { USD: 5000, INR: 0 }, transactions: page([]) });
    const res = await getCustomerLedger(CUSTOMER_ID, { fromDate: "2026-12-01", sortDirection: "DESC" });
    expect(res.openingBalanceByCurrency).toEqual([{ currency: "INR", amount: 0 }, { currency: "USD", amount: 5000 }]);
    expect(lastParams("/customer-ledger/")).toMatchObject({ fromDate: "2026-12-01", sortDirection: "DESC" });

    routes["/customer-ledger/"] = () => fail(400, "fromDate must be on or before toDate.");
    await expect(getCustomerLedger(CUSTOMER_ID, {})).rejects.toMatchObject({ response: { status: 400 } });
  });

  it("validates reporting dates and ranges", () => {
    expect(validateAsOfDate("2027-01-15")).toBeNull();
    expect(validateAsOfDate("2027-02-01")).toMatch(/future/);
    expect(validateAsOfDate("2027-02-30")).toMatch(/valid/);
    expect(validateDateRange("2027-01-10", "2027-01-01")).toMatch(/on or before/);
    expect(validateDateRange("2027-01-01", "2027-01-10")).toBeNull();
  });
});

/* ------------------------------------------------------------------ */
/* Aging dashboard                                                       */
/* ------------------------------------------------------------------ */

describe("Aging Dashboard", () => {
  it("shows backend totals per currency without adding currencies together", async () => {
    renderAt("/account-receivable/outstanding-receivables");
    const kpis = await screen.findByTestId("aging-kpis");
    // First currency returned (INR) is shown; its own totals only.
    expect(within(kpis).getByText("Total Outstanding (INR)")).toBeInTheDocument();
    expect(within(kpis).getByText("₹1,18,000.00")).toBeInTheDocument();
    // Never a combined figure (118000 + 20631.90).
    expect(screen.queryByText(/1,38,631/)).not.toBeInTheDocument();
    expect(screen.queryByText(/138,631/)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("radio", { name: "USD" }));
    expect(within(kpis).getByText("Total Outstanding (USD)")).toBeInTheDocument();
    expect(within(kpis).getAllByText("$20,631.90").length).toBeGreaterThan(0);

    // Both currencies listed separately.
    const table = screen.getByRole("table", { name: "Totals by currency" });
    expect(within(table).getByText("INR")).toBeInTheDocument();
    expect(within(table).getByText("USD")).toBeInTheDocument();
  });

  it("reloads every widget with the selected reporting date and shows it", async () => {
    renderAt("/account-receivable/outstanding-receivables");
    await screen.findByTestId("aging-kpis");
    routes["/aging/summary"] = () => ok({ asOfDate: "2027-01-15", totalsByCurrency: [usd] });

    fireEvent.change(screen.getByLabelText("Reporting date"), { target: { value: "2027-01-15" } });

    await waitFor(() => expect(lastParams("/aging/summary")).toMatchObject({ asOfDate: "2027-01-15" }));
    expect(lastParams("/aging/customers")).toMatchObject({ asOfDate: "2027-01-15", page: 0 });
    expect(await screen.findByText("15 January 2027")).toBeInTheDocument();
    expect(screen.getByTestId("location").textContent).toContain("asOfDate=2027-01-15");
  });

  it("refuses a future reporting date without calling the API", async () => {
    renderAt("/account-receivable/outstanding-receivables");
    await screen.findByTestId("aging-kpis");
    const before = calls("/aging/summary").length;
    fireEvent.change(screen.getByLabelText("Reporting date"), { target: { value: "2027-03-01" } });
    expect(screen.getByRole("alert")).toHaveTextContent(/future/);
    expect(calls("/aging/summary").length).toBe(before);
  });

  it("shows the backend error with Retry, never zero balances, and keeps the other widget", async () => {
    routes["/aging/summary"] = () => fail(500, "An unexpected error occurred. Please try again or contact support.");
    renderAt("/account-receivable/outstanding-receivables");
    expect(await screen.findByText("An unexpected error occurred. Please try again or contact support.")).toBeInTheDocument();
    expect(screen.queryByTestId("aging-kpis")).not.toBeInTheDocument();
    expect(screen.queryByText("₹0.00")).not.toBeInTheDocument();
    // The independent customer widget still renders.
    expect(await screen.findByText("Acme Corp")).toBeInTheDocument();

    routes["/aging/summary"] = () => ok({ asOfDate: "2027-01-20", totalsByCurrency: [usd] });
    fireEvent.click(screen.getAllByRole("button", { name: /try again/i })[0]);
    expect(await screen.findByTestId("aging-kpis")).toBeInTheDocument();
  });

  it("shows an empty state (not an error) when nothing is outstanding", async () => {
    routes["/aging/summary"] = () => ok({ asOfDate: "2027-01-20", totalsByCurrency: [] });
    renderAt("/account-receivable/outstanding-receivables");
    expect(await screen.findByText(/No outstanding receivables match/)).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("opens the overdue list filtered by the clicked bucket and currency; Refresh reloads", async () => {
    renderAt("/account-receivable/outstanding-receivables?asOfDate=2027-01-15");
    await screen.findByTestId("aging-kpis");
    const n = calls("/aging/summary").length;
    fireEvent.click(screen.getByRole("button", { name: /^Refresh$/ }));
    await waitFor(() => expect(calls("/aging/summary").length).toBe(n + 1));

    fireEvent.click(await screen.findByRole("button", { name: /31-60 Days: .* view invoices/ }));
    await waitFor(() => expect(screen.getByTestId("location").textContent).toMatch(/\/outstanding-receivables\/overdue\?/));
    const loc = screen.getByTestId("location").textContent;
    expect(loc).toContain("agingBucket=DAYS_31_TO_60");
    expect(loc).toContain("currency=INR");
    expect(loc).toContain("asOfDate=2027-01-15");
  });
});

/* ------------------------------------------------------------------ */
/* Customer aging                                                        */
/* ------------------------------------------------------------------ */

describe("Customer Aging", () => {
  it("lists customers with backend values, sorts and pages on the server, and opens the ledger", async () => {
    routes["/aging/customers"] = () =>
      ok({ asOfDate: "2027-01-20", page: page([customerRow], { totalElements: 45, totalPages: 3, last: false }), totalsByCurrency: [usd] });
    renderAt("/account-receivable/outstanding-receivables/customers");

    expect(await screen.findByText("Acme Corp")).toBeInTheDocument();
    expect(lastParams("/aging/customers")).toMatchObject({ sortBy: "customerName", page: 0, size: 20 });

    fireEvent.click(screen.getByRole("button", { name: "Next page" }));
    await waitFor(() => expect(lastParams("/aging/customers")).toMatchObject({ page: 1 }));

    // Changing the sort resets to page 0.
    fireEvent.change(screen.getByLabelText("Sort by"), { target: { value: "totalOverdue" } });
    await waitFor(() => expect(lastParams("/aging/customers")).toMatchObject({ sortBy: "totalOverdue", page: 0 }));
    fireEvent.click(screen.getByRole("button", { name: /switch to descending/ }));
    await waitFor(() => expect(lastParams("/aging/customers")).toMatchObject({ sortDirection: "DESC" }));

    fireEvent.change(screen.getByLabelText("Currency"), { target: { value: "USD" } });
    await waitFor(() => expect(lastParams("/aging/customers")).toMatchObject({ currency: "USD", page: 0 }));

    fireEvent.change(screen.getByLabelText("Search customer"), { target: { value: "acme" } });
    fireEvent.keyDown(screen.getByLabelText("Search customer"), { key: "Enter" });
    await waitFor(() => expect(lastParams("/aging/customers")).toMatchObject({ search: "acme" }));

    fireEvent.click(await screen.findByText("Acme Corp"));
    await waitFor(() => expect(screen.getByTestId("location").textContent).toBe(`/account-receivable/customer-ledger/${CUSTOMER_ID}`));
  });
});

/* ------------------------------------------------------------------ */
/* Invoice aging + overdue                                               */
/* ------------------------------------------------------------------ */

describe("Invoice Aging", () => {
  it("shows the worked example exactly as the backend returns it (historical reporting date)", async () => {
    renderAt("/account-receivable/outstanding-receivables/invoices?asOfDate=2027-01-15");
    const link = await screen.findByRole("link", { name: "INV-2026-0042" });
    const row = link.closest("tr");
    expect(lastParams("/aging/invoices")).toMatchObject({ asOfDate: "2027-01-15", sortBy: "dueDate", page: 0 });
    expect(within(row).getAllByText("$20,631.90").length).toBe(1);
    expect(within(row).getByText("$10,000.00")).toBeInTheDocument();
    expect(within(row).getByText("$10,631.90")).toBeInTheDocument();
    expect(within(row).getByText("31")).toBeInTheDocument();
    expect(within(row).getByText("31-60 Days")).toBeInTheDocument();
    expect(within(row).getByText("Partially Paid")).toBeInTheDocument();
    expect(link).toHaveAttribute("href", "/account-receivable/invoices/inv-1");

    // Row click: read-only detail with the as-of values.
    fireEvent.click(within(row).getByText("15 Dec 2026"));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("15 January 2027")).toBeInTheDocument();
    expect(within(dialog).getByText("$10,631.90")).toBeInTheDocument();
    expect(within(dialog).queryByRole("button", { name: /record|allocate|remind|edit/i })).not.toBeInTheDocument();
  });

  it("sends filters to the backend and blocks an inverted invoice-date range", async () => {
    renderAt("/account-receivable/outstanding-receivables/invoices");
    await screen.findByRole("link", { name: "INV-2026-0042" });

    fireEvent.change(screen.getByLabelText("Payment status"), { target: { value: "PARTIALLY_PAID" } });
    await waitFor(() => expect(lastParams("/aging/invoices")).toMatchObject({ paymentStatus: "PARTIALLY_PAID", page: 0 }));
    fireEvent.change(screen.getByLabelText("Aging bucket"), { target: { value: "DAYS_31_TO_60" } });
    await waitFor(() => expect(lastParams("/aging/invoices")).toMatchObject({ agingBucket: "DAYS_31_TO_60" }));

    const before = calls("/aging/invoices").length;
    fireEvent.change(screen.getByLabelText("Invoice date from"), { target: { value: "2026-12-31" } });
    await waitFor(() => expect(calls("/aging/invoices").length).toBe(before + 1));
    fireEvent.change(screen.getByLabelText("Invoice date to"), { target: { value: "2026-12-01" } });
    expect(await screen.findByText(/must be on or before/)).toBeInTheDocument();
    expect(calls("/aging/invoices").length).toBe(before + 1);
  });

  it("ignores a slow, older response that arrives after a newer one", async () => {
    let resolveOld;
    let first = true;
    routes["/aging/invoices"] = () => {
      if (first) {
        first = false;
        return new Promise((r) => {
          resolveOld = () => r({ data: { success: true, data: { asOfDate: "2027-01-20", page: page([{ ...exampleInvoice, invoiceNumber: "OLD-1" }]), totalsByCurrency: [] } } });
        });
      }
      return ok({ asOfDate: "2027-01-15", page: page([{ ...exampleInvoice, invoiceNumber: "NEW-1" }]), totalsByCurrency: [] });
    };
    renderAt("/account-receivable/outstanding-receivables/invoices");
    await waitFor(() => expect(calls("/aging/invoices").length).toBe(1));
    fireEvent.change(screen.getByLabelText("Reporting date"), { target: { value: "2027-01-15" } });
    expect(await screen.findByText("NEW-1")).toBeInTheDocument();
    resolveOld();
    await new Promise((r) => setTimeout(r, 0));
    expect(screen.queryByText("OLD-1")).not.toBeInTheDocument();
    expect(screen.getByText("NEW-1")).toBeInTheDocument();
  });
});

describe("Overdue Invoices", () => {
  it("requests most-overdue-first and offers only the filters the endpoint supports", async () => {
    renderAt("/account-receivable/outstanding-receivables/overdue");
    expect(await screen.findByRole("link", { name: "INV-2026-0042" })).toBeInTheDocument();
    expect(lastParams("/receivables/overdue")).toMatchObject({ sortBy: "daysOverdue", sortDirection: "DESC", page: 0 });
    expect(screen.queryByLabelText("Payment status")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Invoice status")).not.toBeInTheDocument();
    // Overdue buckets only.
    const bucket = screen.getByLabelText("Aging bucket");
    expect(within(bucket).queryByRole("option", { name: "Not Yet Due" })).not.toBeInTheDocument();
    // The customer link opens their ledger on the same reporting date.
    expect(screen.getByRole("link", { name: "Acme Corp" })).toHaveAttribute("href", `/account-receivable/customer-ledger/${CUSTOMER_ID}?asOfDate=2027-01-20`);

    fireEvent.change(screen.getByLabelText("Customer"), { target: { value: CUSTOMER_ID } });
    await waitFor(() => expect(lastParams("/receivables/overdue")).toMatchObject({ customerId: CUSTOMER_ID }));
  });
});

/* ------------------------------------------------------------------ */
/* Customer ledger                                                       */
/* ------------------------------------------------------------------ */

describe("Customer Ledger", () => {
  const entries = [
    {
      transactionId: "INV-r1", transactionDate: "2026-11-16T09:00:00", transactionType: "INVOICE_GENERATED",
      invoiceId: "inv-1", invoiceNumber: "INV-2026-0042", paymentId: null, paymentReference: null,
      description: "Invoice INV-2026-0042 issued", debit: 20631.9, credit: 0, currency: "USD", runningBalance: 20631.9, transactionStatus: "SENT",
    },
    {
      transactionId: "ALLOC-a1", transactionDate: "2026-12-20T11:30:00", transactionType: "PAYMENT_ALLOCATED",
      invoiceId: "inv-1", invoiceNumber: "INV-2026-0042", paymentId: "pay-1", paymentReference: "UTR123",
      description: "Payment applied to invoice INV-2026-0042", debit: 0, credit: 10000, currency: "USD", runningBalance: 10631.9, transactionStatus: "ACTIVE",
      createdBy: "fe@example.invalid",
    },
  ];

  beforeEach(() => {
    routes["/summary"] = () =>
      ok({
        customerId: CUSTOMER_ID, customerName: "Acme Corp", customerGstin: "29ABCDE1234F1Z5", customerEmail: "ap@acme.invalid", asOfDate: "2027-01-20",
        currencies: [
          { currency: "INR", totalInvoiced: 50000, totalPostedAllocated: 50000, totalOutstanding: 0, totalUnappliedCash: 2500, openInvoices: 0, partiallyPaidInvoices: 0, fullyPaidInvoices: 1, overdueInvoices: 0 },
          { currency: "USD", totalInvoiced: 20631.9, totalPostedAllocated: 10000, totalOutstanding: 10631.9, totalUnappliedCash: 0, openInvoices: 0, partiallyPaidInvoices: 1, fullyPaidInvoices: 0, overdueInvoices: 1 },
        ],
      });
    routes["/customer-ledger/"] = () =>
      ok({ customerId: CUSTOMER_ID, customerName: "Acme Corp", openingBalanceByCurrency: {}, transactions: page(entries) });
  });

  it("shows the customer header and per-currency summary from the backend", async () => {
    renderAt(`/account-receivable/customer-ledger/${CUSTOMER_ID}`);
    expect(await screen.findByRole("heading", { name: "Acme Corp" })).toBeInTheDocument();
    expect(screen.getByText("29ABCDE1234F1Z5")).toBeInTheDocument();
    expect(screen.getByText(/ap@acme\.invalid/)).toBeInTheDocument();
    const usdCard = await screen.findByLabelText("Summary USD");
    expect(within(usdCard).getByText("$20,631.90")).toBeInTheDocument();
    expect(within(usdCard).getByText("$10,631.90")).toBeInTheDocument();
    const inrCard = screen.getByLabelText("Summary INR");
    expect(within(inrCard).getByText("₹2,500.00")).toBeInTheDocument();
  });

  it("shows debits and credits as returned, the backend running balance and links to invoice and payment", async () => {
    renderAt(`/account-receivable/customer-ledger/${CUSTOMER_ID}`);
    const issued = (await screen.findByText("Invoice INV-2026-0042 issued")).closest("tr");
    const cells = within(issued).getAllByRole("cell");
    // Debit (col 6) holds the invoice amount, credit (col 7) is empty.
    expect(cells[5]).toHaveTextContent("$20,631.90");
    expect(cells[6]).toHaveTextContent("—");
    expect(cells[7]).toHaveTextContent("$20,631.90");
    expect(within(issued).getByText("Invoice Issued")).toBeInTheDocument();

    const allocated = screen.getByText("Payment applied to invoice INV-2026-0042").closest("tr");
    const c2 = within(allocated).getAllByRole("cell");
    expect(c2[5]).toHaveTextContent("—");
    expect(c2[6]).toHaveTextContent("$10,000.00");
    expect(c2[7]).toHaveTextContent("$10,631.90");
    expect(within(allocated).getByRole("link", { name: "UTR123" })).toHaveAttribute("href", "/account-receivable/payment-tracking/pay-1");
    expect(within(allocated).getByRole("link", { name: "INV-2026-0042" })).toHaveAttribute("href", "/account-receivable/invoices/inv-1");

    // Customer-specific aging (API 3) on the same page.
    await waitFor(() => expect(calls(`/aging/customers/${CUSTOMER_ID}`).length).toBeGreaterThan(0));
  });

  it("shows the opening balance for a from date and pages / orders on the server", async () => {
    routes["/customer-ledger/"] = () =>
      ok({ customerId: CUSTOMER_ID, customerName: "Acme Corp", openingBalanceByCurrency: { USD: 20631.9 }, transactions: page([entries[1]], { totalElements: 30, totalPages: 2, last: false }) });
    renderAt(`/account-receivable/customer-ledger/${CUSTOMER_ID}?fromDate=2026-12-01`);
    const opening = await screen.findByTestId("opening-balances");
    expect(opening).toHaveTextContent("$20,631.90");
    expect(lastParams("/customer-ledger/")).toMatchObject({ fromDate: "2026-12-01", page: 0 });

    fireEvent.change(screen.getByLabelText("Order"), { target: { value: "DESC" } });
    await waitFor(() => expect(lastParams("/customer-ledger/")).toMatchObject({ sortDirection: "DESC" }));
    const nexts = await screen.findAllByRole("button", { name: "Next page" });
    fireEvent.click(nexts[nexts.length - 1]);
    await waitFor(() => expect(lastParams("/customer-ledger/")).toMatchObject({ page: 1 }));
  });

  it("shows the empty state and the backend error with retry", async () => {
    routes["/customer-ledger/"] = () => fail(404, "Customer not found.");
    renderAt(`/account-receivable/customer-ledger/${CUSTOMER_ID}`);
    expect(await screen.findByText("Customer not found.")).toBeInTheDocument();
    routes["/customer-ledger/"] = () => ok({ customerId: CUSTOMER_ID, customerName: "Acme Corp", openingBalanceByCurrency: {}, transactions: page([]) });
    const retry = screen.getAllByRole("button", { name: /try again/i });
    fireEvent.click(retry[retry.length - 1]);
    expect(await screen.findByText("No transactions match these filters.")).toBeInTheDocument();
  });
});

/* ------------------------------------------------------------------ */
/* Navigation / permissions                                              */
/* ------------------------------------------------------------------ */

describe("Navigation", () => {
  const labelsFor = (roles) => {
    const has = (allowed) => allowed.some((r) => roles.includes(r));
    return getArSubmenu(has).flatMap((i) => [i.label, ...(i.children || []).map((c) => c.label)]);
  };

  it("offers the reporting section to Finance Executive and Finance Manager only, once", () => {
    for (const roles of [["Finance_Executive"], ["Finance_Manager"]]) {
      const labels = labelsFor(roles);
      expect(labels.filter((l) => l === "Aging & Customer Ledger")).toHaveLength(1);
      expect(labels).not.toContain("Customer Ledger & Aging");
      expect(labels).toContain("Payment Tracking");
    }
    expect(labelsFor(["Super_Admin"])).not.toContain("Aging & Customer Ledger");
  });
});

/* ------------------------------------------------------------------ */
/* Final corrections: legacy route, ledger links, period labels          */
/* ------------------------------------------------------------------ */

describe("Customer ledger routing", () => {
  it("App.jsx redirects only the bare legacy path and keeps the customer-specific page", () => {
    const src = appSource.replace(/\s+/g, " ");
    expect(src).toMatch(/path="customer-ledger" element=\{<Navigate to="\/account-receivable\/outstanding-receivables\/ledger" replace \/>\}/);
    expect(src).toMatch(/path="customer-ledger\/:customerId" element=\{<ProtectedRoute allowedRoles=\{AR_FINANCE_ROLES\}><CustomerLedgerDetail \/>/);
    // The old page (and its unsupported endpoint) is gone.
    expect(src).not.toMatch(/pages\/CustomerLedger\.jsx/);
  });

  it("the legacy path lands on the ledger picker (no loop)", async () => {
    renderAt("/account-receivable/customer-ledger");
    expect(await screen.findByRole("heading", { name: "Customer Ledger" })).toBeInTheDocument();
    expect(screen.getByTestId("location").textContent).toBe("/account-receivable/outstanding-receivables/ledger");
  });

  it("the customer-specific page uses only the customer-ledger APIs, never /api/v1/customers/{id}/ledger", async () => {
    renderAt(`/account-receivable/customer-ledger/${CUSTOMER_ID}`);
    await screen.findByRole("heading", { name: "Acme Corp" });
    await waitFor(() => expect(calls(`/api/v1/customer-ledger/${CUSTOMER_ID}`).length).toBeGreaterThan(0));
    expect(api.get.mock.calls.some(([url]) => url.endsWith(`/api/v1/customer-ledger/${CUSTOMER_ID}/summary`))).toBe(true);
    expect(api.get.mock.calls.some(([url]) => url.endsWith(`/api/v1/customer-ledger/${CUSTOMER_ID}`))).toBe(true);
    expect(api.get.mock.calls.some(([url]) => /\/api\/v1\/customers\//.test(url))).toBe(false);
  });

  it("View Customer Ledger on Outstanding Receivables opens that customer's ledger by id", async () => {
    routes["/receivables/outstanding"] = () =>
      ok([{ receivableId: "rec-1", invoiceId: "inv-1", invoiceNumber: "INV-2026-0042", clientId: CUSTOMER_ID, clientName: "Acme Corp", currencyCode: "USD", invoiceDate: "2026-11-15", dueDate: "2026-12-15", invoiceAmount: 20631.9, outstandingBalance: 10631.9, status: "PARTIALLY_PAID" }]);
    renderAt("/account-receivable/receivables");
    fireEvent.click((await screen.findAllByText("INV-2026-0042"))[0]);
    fireEvent.click(await screen.findByRole("button", { name: /^More/ }));
    fireEvent.click(await screen.findByRole("menuitem", { name: "View Customer Ledger" }));
    await waitFor(() => expect(screen.getByTestId("location").textContent).toBe(`/account-receivable/customer-ledger/${CUSTOMER_ID}`));
    expect(api.get.mock.calls.some(([url]) => /\/api\/v1\/customers\//.test(url))).toBe(false);
  });
});

describe("Current versus historical labels", () => {
  it("marks the ledger summary as today's position and the aging as of the reporting date", async () => {
    renderAt(`/account-receivable/customer-ledger/${CUSTOMER_ID}`);
    expect(await screen.findByRole("heading", { name: "Current financial position" })).toBeInTheDocument();
    // Summary: today's date. Aging on today's date: also current, never "historical".
    const badges = screen.getAllByTestId("period-current").map((b) => b.textContent);
    expect(badges).toEqual(["Current · 20 January 2027", "Current · today"]);
    expect(screen.queryByTestId("period-historical")).not.toBeInTheDocument();
    expect(await screen.findByRole("heading", { name: /Invoice aging as of 20 January 2027/ })).toBeInTheDocument();
    expect(screen.queryByTestId("summary-current-notice")).not.toBeInTheDocument();
  });

  it("with a past reporting date, aging is labelled historical and the summary says it is today's", async () => {
    renderAt(`/account-receivable/customer-ledger/${CUSTOMER_ID}?asOfDate=2027-01-15`);
    expect(await screen.findByRole("heading", { name: /Invoice aging as of 15 January 2027/ })).toBeInTheDocument();
    expect(lastParams(`/aging/customers/${CUSTOMER_ID}`)).toMatchObject({ asOfDate: "2027-01-15" });
    expect(screen.getByTestId("period-historical")).toHaveTextContent("Historical · 15 January 2027");
    expect(await screen.findByTestId("summary-current-notice")).toHaveTextContent(/today's position, not the position on that date/);
    // The summary API takes no reporting date.
    const summaryCall = api.get.mock.calls.find(([url]) => url.endsWith("/summary"));
    expect(summaryCall[1]?.params || {}).toEqual({});
  });
});

describe("Dashboard customer metric", () => {
  it("labels customer aging rows as customer-currency records, not unique customers", async () => {
    renderAt("/account-receivable/outstanding-receivables");
    const summary = await screen.findByTestId("dashboard-summary");
    expect(within(summary).getByText("Customer-Currency Records")).toBeInTheDocument();
    expect(within(summary).getByText(/not a count of unique customers/)).toBeInTheDocument();
    expect(screen.queryByText(/^Customer balances$/)).not.toBeInTheDocument();
    expect(screen.queryByText(/^Customers$/)).not.toBeInTheDocument();
  });
});

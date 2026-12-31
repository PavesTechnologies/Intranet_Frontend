import { describe, it, expect, vi, beforeEach } from "vitest";
import React from "react";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";

vi.mock("../../../api/axiosInstance", () => ({
  default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}));
vi.mock("../../../components/toastfy/toast", () => ({ showStatusToast: vi.fn() }));
// recharts needs layout that jsdom lacks; every chart value is also listed as text next to the chart.
vi.mock("recharts", () => {
  const Box = ({ children }) => <div>{children}</div>;
  const Nothing = () => null;
  return {
    ResponsiveContainer: Box, BarChart: Box, Bar: Box, Cell: Nothing, LabelList: Nothing, PieChart: Box, Pie: Box,
    LineChart: Box, Line: Nothing, XAxis: Nothing, YAxis: Nothing, CartesianGrid: Nothing, Tooltip: Nothing,
  };
});

const auth = { user: null, roles: ["FINANCE_EXECUTIVE"] };
vi.mock("../../../contexts/AuthContext", () => ({
  useAuth: () => ({
    user: auth.user,
    hasRole: (allowed) => allowed.some((r) => auth.roles.map((x) => x.toUpperCase()).includes(String(r).toUpperCase())),
  }),
}));

import api from "../../../api/axiosInstance";
import { getCollectionPerformance, getInvoiceAging } from "../services/receivablesReportingService";
import { getUnappliedPayments, getUnappliedPaymentsPage, listPayments } from "../services/paymentTrackingService";
import { PAYMENT_CHECKS, findingRecordLink } from "../services/operationsReportService";
import CollectionPerformance from "../pages/reporting/CollectionPerformance";
import Reconciliation from "../pages/operations/Reconciliation";
import PaymentTracking from "../pages/PaymentTracking";
import InvoiceAging from "../pages/reporting/InvoiceAging";
import appSource from "../../../App.jsx?raw";
import { getArSubmenu } from "../../../config/navigationMenus";

const ok = (data) => Promise.resolve({ data: { success: true, message: "ok", data } });
const fail = (status, message) => Promise.reject({ response: { status, data: { success: false, message, data: null } } });
const page = (content, extra = {}) => ({
  content, page: 0, size: 20, totalElements: content.length, totalPages: content.length ? 1 : 0, first: true, last: true, ...extra,
});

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

const renderAt = (url, path, element) =>
  render(
    <MemoryRouter initialEntries={[url]}>
      <Routes>
        <Route path={path} element={<>{element}<LocationProbe /></>} />
        <Route path="*" element={<LocationProbe />} />
      </Routes>
    </MemoryRouter>
  );

beforeEach(() => {
  vi.clearAllMocks();
  auth.roles = ["FINANCE_EXECUTIVE"];
  routes = {};
  api.get.mockImplementation((url, config) => {
    for (const [fragment, handler] of Object.entries(routes)) {
      if (url.includes(fragment)) return typeof handler === "function" ? handler(config?.params || {}, url) : ok(handler);
    }
    if (url.includes("/api/currency/active")) return ok(["INR", "USD"]);
    if (url.includes("/aging/customers")) return ok({ asOfDate: [2026, 12, 7], page: page([]), totalsByCurrency: [] });
    return ok([]);
  });
});

/* ------------------------------------------------------------------ */
/* Collection performance                                               */
/* ------------------------------------------------------------------ */

const perfUsd = {
  currency: "USD", openingReceivables: 5000, invoiced: 2000, cashCollected: 3000, paymentsCollected: 2, cashApplied: 2500,
  closingReceivables: 4500, collectionRatePercent: 35.71, dsoDays: 15.75, invoicesSettled: 2, averageDaysToPay: 21.5,
  medianDaysToPay: 21.5, invoicesDue: 4, invoicesPaidByDueDate: 1, paidByDueDatePercent: 25,
};
const perfInr = {
  currency: "INR", openingReceivables: 100000, invoiced: 0, cashCollected: 0, paymentsCollected: 0, cashApplied: 0,
  closingReceivables: 100000, collectionRatePercent: 0, dsoDays: null, invoicesSettled: 0, averageDaysToPay: null,
  medianDaysToPay: null, invoicesDue: 0, invoicesPaidByDueDate: 0, paidByDueDatePercent: null,
};
const performance = (currencies, over = {}) => ({
  fromDate: [2026, 12, 1], toDate: [2026, 12, 7], daysInPeriod: 7, customerId: null, currency: null, currencies, ...over,
});

describe("Collection Performance", () => {
  it("uses the backend's month-to-date default and shows the period it reported", async () => {
    routes["/collections/performance"] = performance([perfUsd]);
    renderAt("/cp", "/cp", <CollectionPerformance />);
    expect(await screen.findByTestId("reporting-period")).toHaveTextContent("1 December 2026 – 7 December 2026");
    expect(screen.getByTestId("reporting-period")).toHaveTextContent("month to date (default)");
    // No from/to sent: the backend chooses the period.
    expect(lastParams("/collections/performance")).toEqual({});
    const kpis = screen.getByTestId("performance-kpis");
    expect(within(kpis).getByText("Cash Collected (USD)")).toBeInTheDocument();
    expect(within(kpis).getByText("35.71%")).toBeInTheDocument();
    expect(within(kpis).getByText("15.8 days")).toBeInTheDocument();
    expect(within(kpis).getAllByText("21.5 days")).toHaveLength(2);
    expect(within(kpis).getByText("25.00%")).toBeInTheDocument();
    expect(within(kpis).getByText("1 of 4 invoices due")).toBeInTheDocument();
  });

  it("sends a custom date range, customer and currency, and blocks a future to date", async () => {
    routes["/collections/performance"] = performance([perfUsd]);
    renderAt("/cp?from=2026-11-01&to=2026-11-30&customerId=c-1&currency=USD", "/cp", <CollectionPerformance />);
    await screen.findByTestId("performance-kpis");
    expect(lastParams("/collections/performance")).toEqual({ from: "2026-11-01", to: "2026-11-30", customerId: "c-1", currency: "USD" });

    const before = calls("/collections/performance").length;
    fireEvent.change(screen.getByLabelText("To date"), { target: { value: "2999-01-01" } });
    expect(await screen.findByRole("alert")).toHaveTextContent("The to date cannot be in the future.");
    expect(calls("/collections/performance").length).toBe(before);
  });

  it("reports each currency separately and never combines them", async () => {
    routes["/collections/performance"] = performance([perfUsd, perfInr]);
    renderAt("/cp", "/cp", <CollectionPerformance />);
    const table = await screen.findByRole("table", { name: "Collection performance by currency" });
    // Two header rows (group band + column labels) and one row per currency.
    expect(within(table).getAllByRole("row")).toHaveLength(4);
    expect(within(table).getByRole("columnheader", { name: "Receivables & cash" })).toBeInTheDocument();
    expect(within(table).getByRole("columnheader", { name: "Performance" })).toBeInTheDocument();
    expect(within(table).getByText("USD")).toBeInTheDocument();
    expect(within(table).getByText("INR")).toBeInTheDocument();
    // KPIs show one currency at a time; switching shows INR.
    expect(within(screen.getByTestId("performance-kpis")).getByText("Cash Collected (USD)")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("radio", { name: "INR" }));
    expect(within(screen.getByTestId("performance-kpis")).getByText("Cash Collected (INR)")).toBeInTheDocument();
    // No "total" across currencies anywhere.
    expect(screen.queryByText(/all currencies combined|grand total/i)).not.toBeInTheDocument();
  });

  it("shows null metrics as N/A with the reason, never as zero", async () => {
    routes["/collections/performance"] = performance([perfInr]);
    renderAt("/cp", "/cp", <CollectionPerformance />);
    const kpis = await screen.findByTestId("performance-kpis");
    const dso = within(kpis).getByText("DSO").closest("div.relative");
    expect(within(dso).getByText("N/A")).toBeInTheDocument();
    expect(within(dso).getByText("Nothing was invoiced in the period.")).toBeInTheDocument();
    const paid = within(kpis).getByText("Paid by Due Date").closest("div.relative");
    expect(within(paid).getByText("N/A")).toBeInTheDocument();
    expect(within(paid).queryByText("0.00%")).not.toBeInTheDocument();
    // A real 0% collection rate stays 0%.
    expect(within(kpis).getByText("0.00%")).toBeInTheDocument();
    expect(screen.getByText("No days-to-pay figures for this period.")).toBeInTheDocument();
  });

  it("shows an empty state for an empty response and the backend error with retry", async () => {
    routes["/collections/performance"] = performance([]);
    const { unmount } = renderAt("/cp", "/cp", <CollectionPerformance />);
    expect(await screen.findByText("No receivables or payments match these filters in the selected period.")).toBeInTheDocument();
    unmount();

    routes["/collections/performance"] = () => fail(400, "toDate cannot be in the future.");
    renderAt("/cp", "/cp", <CollectionPerformance />);
    expect(await screen.findByText("toDate cannot be in the future.")).toBeInTheDocument();
    expect(screen.queryByTestId("performance-kpis")).not.toBeInTheDocument();
    routes["/collections/performance"] = performance([perfUsd]);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByTestId("performance-kpis")).toBeInTheDocument();
  });

  it("normalizes the DTO, keeping nulls", async () => {
    routes["/collections/performance"] = performance([perfInr]);
    const r = await getCollectionPerformance({});
    expect(r.fromDate).toBe("2026-12-01");
    expect(r.currencies[0].dsoDays).toBeNull();
    expect(r.currencies[0].collectionRatePercent).toBe(0);
  });
});

/* ------------------------------------------------------------------ */
/* Reconciliation                                                       */
/* ------------------------------------------------------------------ */

const OWNERS = {
  RECEIVABLE_BALANCE_VS_ALLOCATIONS: ["CRITICAL", "RECEIVABLE", "AR_ENGINEERING"],
  RECEIVABLE_STATUS_INCONSISTENT: ["MEDIUM", "RECEIVABLE", "AR_ENGINEERING"],
  PAYMENT_OVER_ALLOCATED: ["CRITICAL", "PAYMENT", "FINANCE"],
  ALLOCATION_ON_UNPOSTED_PAYMENT: ["CRITICAL", "PAYMENT", "AR_ENGINEERING"],
  ALLOCATION_CURRENCY_MISMATCH: ["HIGH", "PAYMENT", "FINANCE"],
  UNAPPLIED_CASH_AGED: ["MEDIUM", "PAYMENT", "FINANCE"],
  REVERSAL_PENDING_TOO_LONG: ["MEDIUM", "PAYMENT", "FINANCE"],
  RECEIVABLE_BALANCE_UNEXPECTED: ["HIGH", "RECEIVABLE", "FINANCE"],
};
const paymentCheck = (check, findings = []) => {
  const [severity, recordType, owner] = OWNERS[check];
  return {
    check, severity, owner, businessImpact: `${check} impact`, correctiveAction: `${check} action`,
    findingCount: findings.length, highOrCriticalCount: findings.filter((f) => ["HIGH", "CRITICAL"].includes(f.severity || severity)).length,
    truncated: false,
    findings: findings.map((f) => ({ recordType, recordId: "rec-1", reference: "REF", relatedId: null, expected: "x", actual: "y", severity, detail: null, ...f })),
  };
};
const RECON = {
  generatedAt: [2026, 12, 7, 10, 30, 0],
  checksExecuted: 9,
  totalFindings: 4,
  highOrCriticalFindings: 3,
  checks: [
    {
      check: "INVOICE_TOTAL_MISMATCH", severity: "CRITICAL", owner: "AR_ENGINEERING",
      businessImpact: "Grand total is not subtotal + tax.", correctiveAction: "Stop sending this invoice.",
      findingCount: 1, highOrCriticalCount: 1, truncated: false,
      findings: [{ recordType: "INVOICE", recordId: "inv-9", reference: "INV-9", relatedId: null, expected: "100", actual: "90", severity: "CRITICAL", detail: null }],
    },
    ...PAYMENT_CHECKS.map((c) =>
      c === "PAYMENT_OVER_ALLOCATED"
        ? paymentCheck(c, [{ recordId: "pay-1", reference: "UTR-1" }])
        : c === "UNAPPLIED_CASH_AGED"
          ? paymentCheck(c, [{ recordId: "pay-2", reference: "UTR-2" }])
          : c === "RECEIVABLE_BALANCE_VS_ALLOCATIONS"
            ? paymentCheck(c, [{ recordId: "rcv-1", reference: "INV-1", relatedId: "inv-1" }])
            : paymentCheck(c)
    ),
  ],
};

describe("Reconciliation", () => {
  beforeEach(() => {
    auth.roles = ["FINANCE_MANAGER"];
  });

  it("lists all eight payment checks next to the billing checks, with severity and owner", async () => {
    routes["/operations/reconciliation"] = RECON;
    renderAt("/rc", "/rc", <Reconciliation />);
    const checks = await screen.findByRole("table", { name: "Reconciliation checks" });
    for (const c of PAYMENT_CHECKS) expect(checks.querySelector(`[data-check="${c}"]`)).not.toBeNull();
    expect(checks.querySelector('[data-check="INVOICE_TOTAL_MISMATCH"]')).not.toBeNull();
    const over = checks.querySelector('[data-check="PAYMENT_OVER_ALLOCATED"]');
    expect(within(over).getByText("Critical").closest("[data-severity]")).toHaveAttribute("data-severity", "CRITICAL");
    expect(within(over).getByText("Finance")).toBeInTheDocument();
    const aged = checks.querySelector('[data-check="UNAPPLIED_CASH_AGED"]');
    expect(within(aged).getByText("Medium").closest("[data-severity]")).toHaveAttribute("data-severity", "MEDIUM");
    // Billing finding still listed among the findings.
    expect(screen.getByText("INV-9")).toBeInTheDocument();
    expect(screen.getByText("UNAPPLIED_CASH_AGED action")).toBeInTheDocument();
    expect(screen.getAllByText("Open").length).toBe(4);
  });

  it("filters by check group, severity and record type, and opens a finding with its record link", async () => {
    routes["/operations/reconciliation"] = RECON;
    renderAt("/rc", "/rc", <Reconciliation />);
    await screen.findByText("INV-9");
    fireEvent.change(screen.getByLabelText("Check group"), { target: { value: "PAYMENT" } });
    expect(screen.queryByText("INV-9")).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Severity"), { target: { value: "MEDIUM" } });
    expect(screen.getByText("UTR-2")).toBeInTheDocument();
    expect(screen.queryByText("UTR-1")).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Severity"), { target: { value: "" } });
    fireEvent.change(screen.getByLabelText("Record type"), { target: { value: "RECEIVABLE" } });
    fireEvent.click(screen.getByText("INV-1").closest("tr"));
    const link = await screen.findByRole("link", { name: /open invoice/i });
    expect(link).toHaveAttribute("href", "/account-receivable/invoices/inv-1");
    expect(screen.getAllByText("RECEIVABLE_BALANCE_VS_ALLOCATIONS action").length).toBeGreaterThan(0);
  });

  it("is read-only: no resolve or dismiss actions and nothing is ever posted", async () => {
    routes["/operations/reconciliation"] = RECON;
    renderAt("/rc", "/rc", <Reconciliation />);
    await screen.findByText("INV-9");
    expect(screen.queryByRole("button", { name: /resolve|dismiss|fix|correct/i })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /refresh/i }));
    await waitFor(() => expect(calls("/operations/reconciliation").length).toBe(2));
    expect(api.post).not.toHaveBeenCalled();
    expect(api.put).not.toHaveBeenCalled();
    expect(api.patch).not.toHaveBeenCalled();
  });

  it("shows access denied, not a retry, when the backend refuses (403)", async () => {
    auth.roles = ["FINANCE_EXECUTIVE"];
    routes["/operations/reconciliation"] = () => fail(403, "Access is denied");
    renderAt("/rc", "/rc", <Reconciliation />);
    expect(await screen.findByText("You do not have access to the operations reports.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Try again" })).not.toBeInTheDocument();
  });

  it("maps affected records only where a page exists", () => {
    expect(findingRecordLink({ recordType: "PAYMENT", recordId: "p" }).to).toBe("/account-receivable/payment-tracking/p");
    expect(findingRecordLink({ recordType: "INVOICE", recordId: "i" }).to).toBe("/account-receivable/invoices/i");
    expect(findingRecordLink({ recordType: "RECEIVABLE", recordId: "r", relatedId: "i" }).to).toBe("/account-receivable/invoices/i");
    expect(findingRecordLink({ recordType: "BILLING_SNAPSHOT", recordId: "s" })).toBeNull();
  });
});

/* ------------------------------------------------------------------ */
/* Unapplied payments                                                    */
/* ------------------------------------------------------------------ */

const payment = (over = {}) => ({
  paymentId: "pay-1", clientId: "c-1", clientName: "Acme Ltd", paymentDate: [2026, 11, 20], amount: 30000, currencyCode: "INR",
  paymentMethod: "BANK_TRANSFER", transactionReference: "UTR-9", status: "POSTED", allocatedAmount: 10000, unappliedAmount: 20000,
  applicationState: "PARTIALLY_APPLIED", paymentConfirmationId: null, createdAt: "2026-11-20T10:00:00", ...over,
});
const unappliedPage = (content, totals, extra = {}) => ({ payments: page(content, extra), totalsByCurrency: totals });

describe("Unapplied payments", () => {
  it("keeps the customer-specific plain-list response unchanged", async () => {
    routes["/payments/unapplied"] = [payment()];
    const rows = await getUnappliedPayments("c-1");
    expect(lastParams("/payments/unapplied")).toEqual({ clientId: "c-1" });
    expect(rows[0].unappliedAmount).toBe(20000);
  });

  it("requests the paged all-customer shape and keeps the backend's currency totals", async () => {
    routes["/payments/unapplied"] = unappliedPage([payment()], [{ currency: "inr", paymentCount: 3, unappliedAmount: 45000 }]);
    const r = await getUnappliedPaymentsPage({ page: 2, size: 500 });
    expect(lastParams("/payments/unapplied")).toEqual({ page: 2, size: 200 });
    expect(r.totalsByCurrency).toEqual([{ currency: "INR", paymentCount: 3, unappliedAmount: 45000 }]);
    expect(r.payments.content[0].clientName).toBe("Acme Ltd");
  });

  it("lists every customer's unapplied cash with totals and server pagination", async () => {
    routes["/payments/unapplied"] = (params) =>
      params.size === 1
        ? ok(unappliedPage([], [{ currency: "INR", paymentCount: 25, unappliedAmount: 500000 }]))
        : ok(unappliedPage(
            [payment(), payment({ paymentId: "pay-2", clientName: "Globex", transactionReference: "UTR-77", currencyCode: "USD", unappliedAmount: 99.5, applicationState: "UNAPPLIED" })],
            [
              { currency: "INR", paymentCount: 24, unappliedAmount: 499900.5 },
              { currency: "USD", paymentCount: 1, unappliedAmount: 99.5 },
            ],
            { page: params.page, totalElements: 25, totalPages: 2, last: params.page === 1 }
          ));
    renderAt("/pt?view=unapplied", "/pt", <PaymentTracking />);
    const totals = await screen.findByRole("table", { name: "Unapplied totals by currency" });
    expect(within(totals).getAllByRole("row")).toHaveLength(3);
    expect(within(totals).getByText("USD")).toBeInTheDocument();
    expect(screen.getByText("Globex")).toBeInTheDocument();
    expect(screen.getByText("UTR-9")).toBeInTheDocument();
    // Payment date arrives as a LocalDate array and is shown as a date.
    expect(within(screen.getByText("UTR-9").closest("tr")).getByText("20 Nov 2026", { exact: false })).toBeInTheDocument();
    const listCall = calls("/payments/unapplied").find(([, c]) => c.params.size === 20);
    expect(listCall[1].params).toEqual({ page: 0, size: 20 });

    fireEvent.click(screen.getByRole("button", { name: "2" }));
    await waitFor(() => expect(lastParams("/payments/unapplied")).toEqual({ page: 1, size: 20 }));
  });

  it("filters the unapplied list by customer and shows empty and error states", async () => {
    routes["/billing-configurations/clients"] = [{ clientId: "c-1", clientName: "Acme Ltd" }];
    routes["/payments/unapplied"] = (params) => (params.clientId ? ok(unappliedPage([], [])) : ok(unappliedPage([payment()], [])));
    renderAt("/pt?view=unapplied", "/pt", <PaymentTracking />);
    await screen.findByText("UTR-9");
    const select = screen.getAllByLabelText("Customer")[0];
    await waitFor(() => expect(within(select).getByRole("option", { name: "Acme Ltd" })).toBeInTheDocument());
    fireEvent.change(select, { target: { value: "c-1" } });
    expect(await screen.findByText("This customer has no unapplied cash.")).toBeInTheDocument();
    expect(lastParams("/payments/unapplied")).toEqual({ clientId: "c-1", page: 0, size: 20 });

    routes["/payments/unapplied"] = (params) => (params.size === 1 ? ok(unappliedPage([], [])) : fail(500, "Unapplied payments could not be loaded."));
    fireEvent.change(select, { target: { value: "" } });
    expect(await screen.findByText("Unapplied payments could not be loaded.")).toBeInTheDocument();
  });

  it("filters payments by application state and disables it for non-posted statuses", async () => {
    routes["/payments/unapplied"] = unappliedPage([], []);
    renderAt("/pt", "/pt", <PaymentTracking />);
    const state = await screen.findByLabelText("Application state");
    fireEvent.change(state, { target: { value: "PARTIALLY_APPLIED" } });
    await waitFor(() => expect(calls("/api/v1/payments").some(([u, c]) => u.endsWith("/api/v1/payments") && c.params.applicationState === "PARTIALLY_APPLIED")).toBe(true));
    expect(screen.getByTestId("location")).toHaveTextContent("applicationState=PARTIALLY_APPLIED");

    fireEvent.click(screen.getByRole("tab", { name: /draft/i }));
    await waitFor(() => expect(screen.getByLabelText("Application state")).toBeDisabled());
    expect(screen.getByTestId("location")).not.toHaveTextContent("applicationState");
  });

  it("sends applicationState through the payments list API", async () => {
    await listPayments({ applicationState: "FULLY_APPLIED" });
    expect(lastParams("/api/v1/payments")).toEqual({ applicationState: "FULLY_APPLIED", limit: 200 });
  });
});

/* ------------------------------------------------------------------ */
/* Aging and partial payments                                           */
/* ------------------------------------------------------------------ */

const agingRow = (over = {}) => ({
  invoiceId: "inv-1", invoiceNumber: "INV-2026-0042", customerId: "c-1", customerName: "Acme Corp", invoiceDate: [2026, 11, 15],
  dueDate: [2026, 12, 15], dueDateMissing: false, invoiceAmount: 20631.9, allocatedAmount: 10000, outstandingAmount: 10631.9,
  daysOverdue: 0, agingBucket: "NOT_DUE", currency: "USD", invoiceStatus: "SENT", paymentStatus: "PARTIALLY_PAID",
  lastPaymentDate: [2026, 12, 1], ...over,
});

describe("Aging with partial payments", () => {
  it("filters PARTIALLY_PAID and shows invoice, paid and outstanding amounts with the last payment date", async () => {
    routes["/aging/invoices"] = {
      asOfDate: [2026, 12, 7],
      page: page([agingRow(), agingRow({ invoiceId: "inv-2", invoiceNumber: "INV-2026-0043", allocatedAmount: 0, outstandingAmount: 500, invoiceAmount: 500, paymentStatus: "OPEN", lastPaymentDate: null })]),
      totalsByCurrency: [],
    };
    renderAt("/ia?paymentStatus=PARTIALLY_PAID&currency=USD", "/ia", <InvoiceAging />);
    await screen.findByText("INV-2026-0042");
    expect(lastParams("/aging/invoices")).toMatchObject({ paymentStatus: "PARTIALLY_PAID", currency: "USD" });
    const row = screen.getByText("INV-2026-0042").closest("tr");
    expect(within(row).getByText("01 Dec 2026", { exact: false })).toBeInTheDocument();
    expect(within(row).getByText(/20,631\.90/)).toBeInTheDocument();
    expect(within(row).getByText(/10,000\.00/)).toBeInTheDocument();
    expect(within(row).getByText(/10,631\.90/)).toBeInTheDocument();
    expect(within(row).getByText("Partially Paid")).toBeInTheDocument();
    const unpaid = screen.getByText("INV-2026-0043").closest("tr");
    expect(within(unpaid).getByText("No payment applied")).toBeInTheDocument();
  });

  it("maps lastPaymentDate (array or missing) in the service", async () => {
    routes["/aging/invoices"] = { asOfDate: "2026-12-07", page: page([agingRow(), agingRow({ lastPaymentDate: undefined })]), totalsByCurrency: [] };
    const r = await getInvoiceAging({});
    expect(r.page.content[0].lastPaymentDate).toBe("2026-12-01");
    expect(r.page.content[1].lastPaymentDate).toBeNull();
  });
});

/* ------------------------------------------------------------------ */
/* Navigation and access                                                */
/* ------------------------------------------------------------------ */

describe("Phase 7 navigation and access", () => {
  const items = (roles) =>
    getArSubmenu((allowed) => allowed.some((r) => roles.includes(String(r).toUpperCase()))).flatMap((i) => (i.children ? i.children : [i]));

  it("offers Reconciliation to the Finance Manager only, once", () => {
    expect(items(["FINANCE_MANAGER"]).filter((i) => i.label === "Reconciliation")).toHaveLength(1);
    expect(items(["FINANCE_EXECUTIVE"]).some((i) => i.label === "Reconciliation")).toBe(false);
    expect(items(["SUPER_ADMIN"]).some((i) => i.label === "Reconciliation")).toBe(false);
  });

  it("adds Collection Performance as a reporting tab, not a duplicate menu entry", () => {
    expect(items(["FINANCE_MANAGER", "FINANCE_EXECUTIVE"]).some((i) => /collection performance/i.test(i.label))).toBe(false);
    expect(appSource).toMatch(/path="outstanding-receivables\/collection-performance"\s*\n\s*element=\{<ProtectedRoute allowedRoles=\{AR_FINANCE_ROLES\}><CollectionPerformance/);
    expect(appSource).toMatch(/path="operations\/reconciliation"\s*\n\s*element=\{<ProtectedRoute allowedRoles=\{AR_CHECKER_ROLES\}><ArReconciliation/);
  });

  it("opens Collection Performance from the reporting tabs", async () => {
    routes["/collections/performance"] = performance([perfUsd]);
    renderAt("/account-receivable/outstanding-receivables/collection-performance", "/account-receivable/outstanding-receivables/collection-performance", <CollectionPerformance />);
    const tab = await screen.findByRole("tab", { name: /collection performance/i });
    expect(tab).toHaveAttribute("aria-selected", "true");
  });
});

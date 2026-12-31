import { describe, it, expect, vi, beforeEach } from "vitest";
import React from "react";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";

vi.mock("../../../api/axiosInstance", () => ({
  default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}));
vi.mock("../../../components/toastfy/toast", () => ({ showStatusToast: vi.fn() }));

const auth = { user: { email: "fe@paves.test" }, roles: ["Finance_Executive"] };
vi.mock("../../../contexts/AuthContext", () => ({
  useAuth: () => ({
    user: auth.user,
    hasRole: (allowed) => allowed.some((r) => auth.roles.map((x) => x.toUpperCase()).includes(String(r).toUpperCase())),
  }),
}));

import api from "../../../api/axiosInstance";
import { showStatusToast } from "../../../components/toastfy/toast";
import { InvoiceSettlementPanel, tdsLineFromExpected } from "../components/tax/InvoiceTaxPanels";
import AllocationDialog from "../components/payments/AllocationDialog";
import TdsReceivable from "../pages/tax/TdsReceivable";
import TdsReconciliation from "../pages/tax/TdsReconciliation";
import { tdsLinePayload, tdsInrAmount, isForeignCurrencyTds, normalizeTdsDeduction, getInvoiceSettlement } from "../services/taxComplianceService";
import { formatCurrencyPrecise, formatExchangeRate } from "../utils/format";

const ok = (data) => Promise.resolve({ data: { success: true, message: "ok", data } });
const fail = (status, message) => Promise.reject({ response: { status, data: { success: false, message, data: null } } });
const posts = (fragment) => api.post.mock.calls.filter(([url]) => url.includes(fragment));

let routes;
beforeEach(() => {
  vi.clearAllMocks();
  auth.roles = ["Finance_Executive"];
  auth.user = { email: "fe@paves.test" };
  routes = {};
  api.get.mockImplementation((url, config) => {
    const keys = Object.keys(routes).sort((a, b) => b.length - a.length);
    for (const k of keys) if (url.endsWith(k)) return typeof routes[k] === "function" ? routes[k](config?.params || {}) : ok(routes[k]);
    return ok([]);
  });
});

const renderAt = (el, url = "/p") =>
  render(
    <MemoryRouter initialEntries={[url]}>
      <Routes>
        <Route path="*" element={el} />
      </Routes>
    </MemoryRouter>
  );

const INV = "22222222-2222-4222-8222-222222222222";

/** ExpectedTdsView of a USD invoice with a frozen rate (backend values: 10% of ₹83,250.00 at 83.25). */
const usdExpected = {
  tdsApplicable: true, sectionCode: "194J", calculationBasis: "TAXABLE_VALUE_EXCLUDING_GST", baseAmount: 1000, appliedRate: 10, expectedAmount: 100,
  rateSource: "SECTION_RATE", explanation: null, netReceivableIfDeducted: 1080, currencyCode: "USD", reportingCurrency: "INR", baseAmountInr: 83250,
  expectedAmountInr: 8325, exchangeRate: 83.25, exchangeRateId: "fx-1", exchangeRateRevision: 2, exchangeRateEffectiveDate: [2026, 12, 1],
  expectedNetBankPayment: 1080,
};
const usdDeduction = (over = {}) => ({
  tdsDeductionId: "u-1", invoiceId: INV, invoiceNumber: "INV-USD", clientId: "c-1", clientName: "Globex Inc", paymentId: "p-9", currencyCode: "USD",
  sectionCode: "194J", tdsRate: 10, expectedRate: 10, baseAmount: 1000, deductedAmount: 100, rateVarianceAmount: 0, deductionDate: [2026, 12, 10],
  customerTan: "BLRA12345B", financialYear: "2026-27", quarter: "Q3", certificateId: null, certificateNumber: null, supportingDocumentId: null,
  supportingDocumentReference: "RA-77", status: "PENDING_ACCEPTANCE", reconciliationStatus: "DEDUCTED_BY_CUSTOMER", evidencePending: true,
  recordedBy: "fe@paves.test", recordedAt: [2026, 12, 10, 9, 0], verificationStage: "CUSTOMER_CONFIRMED", settlesInvoice: false,
  reportingCurrency: "INR", deductedAmountInr: 8325, baseAmountInr: 83250, rateVarianceAmountInr: 0, exchangeRate: 83.25, exchangeRateId: "fx-1",
  exchangeRateRevision: 2, exchangeRateEffectiveDate: [2026, 12, 1], ...over,
});
const usdSettlement = (over = {}) => ({
  invoiceId: INV, invoiceNumber: "INV-USD", clientId: "c-1", currencyCode: "USD", invoiceTotal: 1180, bankReceived: 0, tdsSettled: 0, otherAdjustments: 0,
  totalSettled: 0, outstanding: 1180, settlementStatus: "UNSETTLED", expectedTds: usdExpected, tdsDeductions: [], tdsPendingAcceptance: 0,
  tdsPendingVerification: 0, tdsReconciled: 0, expectedNetBankPayment: 1080, ...over,
});

/* ------------------------------------------------------------------ */

describe("Request payload (TdsLine)", () => {
  it("INR invoice keeps sending tdsAmount only; a foreign-currency line sends tdsAmountInr only", () => {
    const inr = tdsLinePayload({ tdsAmount: "10000", deductionDate: "2026-12-10" });
    expect(inr.tdsAmount).toBe(10000);
    expect(inr).not.toHaveProperty("tdsAmountInr");
    const usd = tdsLinePayload({ tdsAmount: "8325", deductionDate: "2026-12-10", supportingDocumentReference: "RA-77", foreignCurrency: true });
    expect(usd.tdsAmountInr).toBe(8325);
    expect(usd).not.toHaveProperty("tdsAmount");
    expect(usd).not.toHaveProperty("foreignCurrency");
    expect(usd.supportingDocumentReference).toBe("RA-77");
  });

  it("pre-fills a foreign-currency line from expectedAmountInr, never expectedAmount", () => {
    expect(tdsLineFromExpected(usdExpected, {}).tdsAmount).toBe("8325");
    expect(tdsLineFromExpected({ ...usdExpected, currencyCode: undefined, reportingCurrency: undefined }, {}, "USD").tdsAmount).toBe("8325");
    expect(tdsLineFromExpected({ ...usdExpected, expectedAmountInr: null }, {}).tdsAmount).toBe("");
    expect(tdsLineFromExpected({ tdsApplicable: true, expectedAmount: 10000, baseAmount: 100000 }, {}, "INR").tdsAmount).toBe("10000");
  });
});

describe("Response mapping", () => {
  it("keeps INR and invoice-currency amounts apart; legacy rows fall back only on an INR invoice", () => {
    const d = normalizeTdsDeduction(usdDeduction({ deductedAmountInr: "8325.00" }));
    expect(d.deductedAmount).toBe(100);
    expect(d.deductedAmountInr).toBe(8325);
    expect(d.exchangeRateEffectiveDate).toBe("2026-12-01");
    expect(tdsInrAmount(d)).toBe(8325);
    // A row recorded before the INR column: INR invoice -> its amount is INR; foreign invoice -> unknown, never the USD amount.
    expect(tdsInrAmount(normalizeTdsDeduction(usdDeduction({ currencyCode: "INR", deductedAmount: 5000, deductedAmountInr: null, reportingCurrency: null })))).toBe(5000);
    expect(tdsInrAmount(normalizeTdsDeduction(usdDeduction({ deductedAmountInr: null })))).toBeNull();
    expect(isForeignCurrencyTds("USD", "INR")).toBe(true);
    expect(isForeignCurrencyTds("INR", undefined)).toBe(false);
  });

  it("normalizes the expected TDS's INR fields and keeps the rate exactly as sent", async () => {
    routes[`/tds/invoices/${INV}/settlement`] = usdSettlement({ expectedTds: { ...usdExpected, exchangeRate: 83.123456, expectedAmountInr: "8325.00" } });
    const s = await getInvoiceSettlement(INV);
    expect(s.expectedTds.expectedAmountInr).toBe(8325);
    expect(s.expectedTds.expectedAmount).toBe(100);
    expect(s.expectedTds.exchangeRate).toBe(83.123456);
    expect(s.expectedTds.exchangeRateEffectiveDate).toBe("2026-12-01");
  });
});

describe("Currency precision", () => {
  it("formats each currency in its own precision without rounding the backend value", () => {
    expect(formatCurrencyPrecise(8325, "INR")).toBe("₹8,325.00");
    expect(formatCurrencyPrecise(100, "USD")).toBe("$100.00");
    expect(formatCurrencyPrecise(100, "JPY")).toBe("¥100");
    expect(formatCurrencyPrecise(10.5, "KWD")).toMatch(/KWD\s?10\.500/);
    expect(formatCurrencyPrecise(100.5, "JPY")).toBe("¥100.5");
    expect(formatCurrencyPrecise(null, "USD")).toBe("—");
    expect(formatExchangeRate(83.123456)).toBe("83.123456");
  });
});

describe("Invoice tax panel — expected TDS of a foreign-currency invoice", () => {
  it("shows INR and invoice-currency values, the frozen rate and its date, all from ExpectedTdsView", async () => {
    routes[`/tds/invoices/${INV}/settlement`] = usdSettlement();
    renderAt(<InvoiceSettlementPanel invoiceId={INV} />);
    const box = await screen.findByTestId("expected-tds-foreign");
    const value = (label) => within(box).getByText(label).closest("div").querySelector("dd").textContent;
    expect(value("Invoice currency")).toBe("USD");
    expect(value("TDS base (USD)")).toBe("$1,000.00");
    expect(value("TDS base (INR)")).toBe("₹83,250.00");
    expect(value("Expected TDS (INR)")).toBe("₹8,325.00");
    expect(value("Expected TDS (USD)")).toBe("$100.00");
    expect(value("Expected net bank payment")).toBe("$1,080.00");
    expect(value("Frozen exchange rate")).toBe("1 USD = 83.25 INR (rev 2)");
    expect(value("Rate effective date")).toMatch(/01 Dec 2026/);
    // Informational: the invoice total is not reduced.
    expect(screen.getByTestId("expected-tds")).toHaveTextContent("The invoice total stays $1,180.00");
  });

  it("Record TDS sends the INR deduction as tdsAmountInr and shows the backend's refusal (missing frozen rate)", async () => {
    routes[`/tds/invoices/${INV}/settlement`] = usdSettlement();
    api.post.mockImplementation(() => fail(400, "Invoice INV-USD is in USD and has no USD/INR exchange rate frozen at its approval."));
    renderAt(<InvoiceSettlementPanel invoiceId={INV} />);
    fireEvent.click(await screen.findByRole("button", { name: /record tds/i }));
    const amount = await screen.findByLabelText("Actual TDS deducted (INR) *");
    expect(amount).toHaveValue("8325");
    const buttons = screen.getAllByRole("button", { name: "Record TDS" });
    fireEvent.click(buttons[buttons.length - 1]); // the dialog's submit button
    expect(await screen.findByText(/has no USD\/INR exchange rate frozen/)).toBeInTheDocument();
    const [, body] = posts("/tds/deductions")[0];
    expect(body.tds.tdsAmountInr).toBe(8325);
    expect(body.tds).not.toHaveProperty("tdsAmount");
  });

  it("shows a recorded foreign-currency deduction as INR over its invoice-currency equivalent", async () => {
    routes[`/tds/invoices/${INV}/settlement`] = usdSettlement({ tdsDeductions: [usdDeduction()], tdsPendingAcceptance: 100 });
    renderAt(<InvoiceSettlementPanel invoiceId={INV} />);
    const cell = await screen.findByTestId("tds-dual-amount");
    expect(cell).toHaveTextContent("₹8,325.00");
    expect(cell).toHaveTextContent("= $100.00 @ 83.25");
  });
});

describe("Payment allocation — bank receipt plus INR TDS on a USD invoice", () => {
  const payment = {
    paymentId: "p-9", clientId: "c-1", clientName: "Globex Inc", amount: 1080, currencyCode: "USD", status: "POSTED", unappliedAmount: 1080,
    paymentDate: "2026-12-10", transactionReference: "UTR-555",
  };
  const eligible = [{ invoiceId: INV, invoiceNumber: "INV-USD", invoiceDate: "2026-12-01", dueDate: "2026-12-31", currencyCode: "USD", invoiceAmount: 1180, outstandingBalance: 1180, paymentStatus: "OPEN" }];

  const open = async (response) => {
    routes["/payments/eligible-invoices"] = eligible;
    routes[`/tds/invoices/${INV}/settlement`] = usdSettlement();
    api.post.mockImplementation(response);
    const onDone = vi.fn();
    render(<AllocationDialog open mode="allocate" payment={payment} onClose={() => {}} onDone={onDone} />);
    fireEvent.click(await screen.findByLabelText("Select invoice INV-USD"));
    fireEvent.click(screen.getByLabelText("Customer deducted TDS on INV-USD"));
    await waitFor(() => expect(screen.getByLabelText("Actual TDS deducted (INR) *")).toHaveValue("8325"));
    return onDone;
  };

  it("pre-fills INR, shows the backend equivalent read-only, and submits tdsAmountInr with the bank amount", async () => {
    const onDone = await open(() => ok({ payment: { ...payment, unappliedAmount: 0 }, allocations: [], tdsDeductions: [usdDeduction()] }));
    expect(screen.getByText("UTR-555")).toBeInTheDocument();
    expect(screen.getByTestId("foreign-tds-note")).toHaveTextContent("INV-USD is in USD");
    expect(screen.getByTestId("expected-tds-inr")).toHaveTextContent("₹8,325.00");
    expect(screen.getByTestId("tds-equivalent")).toHaveTextContent("$100.00");
    expect(screen.getByTestId("frozen-rate")).toHaveTextContent("1 USD = 83.25 INR (rev 2)");
    // The equivalent is not an input: it cannot be edited.
    expect(screen.queryByLabelText(/TDS equivalent/)).toBeNull();
    // A different INR amount is not converted in the browser.
    fireEvent.change(screen.getByLabelText("Actual TDS deducted (INR) *"), { target: { value: "8000" } });
    expect(screen.getByTestId("tds-equivalent")).toHaveTextContent("Converted by AR at the frozen rate when saved");
    expect(screen.getByTestId("expected-tds-hint")).toHaveTextContent("-₹325.00");
    fireEvent.change(screen.getByLabelText("Actual TDS deducted (INR) *"), { target: { value: "8325" } });
    fireEvent.change(screen.getByLabelText("Allocation amount for INV-USD"), { target: { value: "1080" } });
    fireEvent.click(screen.getByRole("button", { name: /review allocation/i }));
    expect(screen.getByText("converted by AR at the frozen rate")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /confirm allocation/i }));
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    const [, body] = posts("/p-9")[0];
    const line = body.allocations[0];
    expect(Number(line.amount)).toBe(1080);
    expect(line.tds.tdsAmountInr).toBe(8325);
    expect(line.tds).not.toHaveProperty("tdsAmount");
    expect(line.tds.supportingDocumentReference ?? null).toBeNull();
    // The backend's conversion is reported back to the user.
    expect(onDone.mock.calls[0][1]).toMatch(/TDS on INV-USD: ₹8,325\.00 \(\$100\.00\)/);
    expect(onDone.mock.calls[0][1]).toMatch(/awaits Finance acceptance/);
  });

  it("shows the backend's refusal (e.g. duplicate deduction) and keeps the dialog open", async () => {
    await open(() => fail(409, "INV-USD: TDS is already recorded on this payment."));
    fireEvent.click(screen.getByRole("button", { name: /review allocation/i }));
    fireEvent.click(screen.getByRole("button", { name: /confirm allocation/i }));
    expect(await screen.findByText("INV-USD: TDS is already recorded on this payment.")).toBeInTheDocument();
  });
});

describe("TDS Receivable, review and reconciliation — dual currency", () => {
  it("TDS Receivable lists invoice-currency TDS, INR TDS, rate, revision and effective date", async () => {
    routes["/tds/deductions"] = [usdDeduction({ status: "ACTIVE", verificationStage: "PENDING_VERIFICATION" })];
    renderAt(<TdsReceivable />);
    const row = (await screen.findByText("INV-USD")).closest("tr");
    expect(within(row).getByText("$100.00")).toBeInTheDocument();
    expect(within(row).getByText("₹8,325.00")).toBeInTheDocument();
    expect(within(row).getByText("83.25")).toBeInTheDocument();
    expect(within(row).getByText("2")).toBeInTheDocument();
    expect(within(row).getByText(/01 Dec 2026/)).toBeInTheDocument();
  });

  it("Acceptance review shows INR and invoice-currency amounts; a Finance Manager still decides through the backend", async () => {
    auth.roles = ["Finance_Manager"];
    auth.user = { email: "fm@paves.test" };
    routes["/tds/deductions"] = [usdDeduction()];
    routes["/tds/follow-ups"] = [];
    api.post.mockImplementation(() => ok(usdDeduction({ status: "ACTIVE" })));
    renderAt(<TdsReceivable />, "/p?view=review");
    const row = (await screen.findByText("INV-USD")).closest("tr");
    expect(within(row).getByText("₹8,325.00")).toBeInTheDocument();
    expect(within(row).getByText("$100.00")).toBeInTheDocument();
    expect(within(row).getByText("83.25")).toBeInTheDocument();
    fireEvent.click(within(row).getByRole("button", { name: "Accept TDS claim INV-USD" }));
    expect(await screen.findByText(/₹8,325\.00 \(\$100\.00\) on INV-USD/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Accept claim" }));
    await waitFor(() => expect(posts("/deductions/u-1/acceptance")).toHaveLength(1));
    expect(showStatusToast).toHaveBeenCalledWith("TDS claim accepted.", "success");
  });

  it("Reconciliation reports the statutory INR amount, not the invoice-currency amount as INR", async () => {
    routes["/tds/deductions"] = [usdDeduction({ status: "ACTIVE", certificateNumber: "C131-9", reconciliationStatus: "CERTIFICATE_RECEIVED", verificationStage: "CREDIT_PENDING" })];
    renderAt(<TdsReconciliation />);
    const row = (await screen.findByText("INV-USD")).closest("tr");
    expect(within(row).getByText("₹8,325.00")).toBeInTheDocument();
    expect(within(row).getByText("$100.00")).toBeInTheDocument();
    expect(within(row).queryByText("₹100.00")).toBeNull();
    // A received certificate is not a tax-credit match.
    expect(within(row).getByText("Certificate Received")).toBeInTheDocument();
    expect(within(row).getByText("Tax Credit Pending (Form 168)")).toBeInTheDocument();
  });
});

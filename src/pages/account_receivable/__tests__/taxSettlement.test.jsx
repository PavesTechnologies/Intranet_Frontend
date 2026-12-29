import { describe, it, expect, vi, beforeEach } from "vitest";
import React from "react";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";

vi.mock("../../../api/axiosInstance", () => ({
  default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}));
vi.mock("../../../components/toastfy/toast", () => ({ showStatusToast: vi.fn() }));
vi.mock("recharts", () => {
  const Box = ({ children }) => <div>{children}</div>;
  const Nothing = () => null;
  return { ResponsiveContainer: Box, BarChart: Box, Bar: Box, Cell: Nothing, XAxis: Nothing, YAxis: Nothing, CartesianGrid: Nothing, Tooltip: Nothing, LabelList: Nothing };
});

const auth = { user: { email: "fe@paves.test" }, roles: ["FINANCE_EXECUTIVE"] };
vi.mock("../../../contexts/AuthContext", () => ({
  useAuth: () => ({
    user: auth.user,
    hasRole: (allowed) => allowed.some((r) => auth.roles.map((x) => x.toUpperCase()).includes(String(r).toUpperCase())),
  }),
}));

import api from "../../../api/axiosInstance";
import { buildBillingConfigurationRequestPayload } from "../services/billingConfigurationService";
import ProjectSacPanel from "../components/billing-setup/ProjectSacPanel";
import { InvoiceTaxReviewPanel, InvoiceSettlementPanel } from "../components/tax/InvoiceTaxPanels";
import InvoicePreviewDocument from "../components/invoice/InvoicePreviewDocument";
import AllocationDialog from "../components/payments/AllocationDialog";
import { AgingInvoiceTable } from "../components/reporting/AgingInvoiceTable";
import { normalizeAgingInvoice, ledgerTypeLabel } from "../services/receivablesReportingService";
import TdsReceivable from "../pages/tax/TdsReceivable";
import TdsReconciliation from "../pages/tax/TdsReconciliation";
import GstReturns from "../pages/tax/GstReturns";
import TaxReports from "../pages/tax/TaxReports";
import AdjustmentNotes from "../pages/AdjustmentNotes";
import TaxDashboard from "../pages/tax/TaxDashboard";
import { getArSubmenu } from "../../../config/navigationMenus";
import appSource from "../../../App.jsx?raw";

const ok = (data) => Promise.resolve({ data: { success: true, message: "ok", data } });
const fail = (status, message) => Promise.reject({ response: { status, data: { success: false, message, data: null } } });

let routes;
const posts = (fragment) => api.post.mock.calls.filter(([url]) => url.includes(fragment));
const gets = (fragment) => api.get.mock.calls.filter(([url]) => url.includes(fragment));

beforeEach(() => {
  vi.clearAllMocks();
  auth.roles = ["FINANCE_EXECUTIVE"];
  auth.user = { email: "fe@paves.test" };
  routes = {};
  api.get.mockImplementation((url, config) => {
    const keys = Object.keys(routes).sort((a, b) => b.length - a.length);
    for (const k of keys) if (url.endsWith(k)) return typeof routes[k] === "function" ? routes[k](config?.params || {}) : ok(routes[k]);
    return ok([]);
  });
});

const renderIn = (el, url = "/p") =>
  render(
    <MemoryRouter initialEntries={[url]}>
      <Routes>
        <Route path="/p" element={el} />
        <Route path="*" element={el} />
      </Routes>
    </MemoryRouter>
  );

/* The acceptance scenario: taxable ₹1,00,000 + GST ₹18,000 = ₹1,18,000; customer pays ₹1,08,000 and deducts ₹10,000 TDS. */
const INV = "11111111-1111-4111-8111-111111111111";
const gst = {
  treatment: "INTRA_STATE", supplyCategory: "B2B", supplierGstin: "29ABCDE1234F1Z5", supplierStateCode: "29", customerGstin: "29AAACA1234A1Z5",
  customerStateCode: "29", placeOfSupplyStateCode: "29", placeOfSupply: "Karnataka (29)", sacCode: "998314", gstRateId: "r-1", gstRate: 18,
  cgstRate: 9, sgstRate: 9, igstRate: 0, cessRate: 0, taxableAmount: 100000, cgstAmount: 9000, sgstAmount: 9000, igstAmount: 0, cessAmount: 0,
  totalGst: 18000, grandTotal: 118000, lutId: null, lutReferenceNumber: null, notes: [],
};
const expectedTds = {
  tdsApplicable: true, sectionCode: "194J", calculationBasis: "TAXABLE_VALUE_EXCLUDING_GST", baseAmount: 100000, appliedRate: 10,
  expectedAmount: 10000, rateSource: "SECTION_RATE", explanation: "194J at 10% on the taxable value.", netReceivableIfDeducted: 108000,
};
const review = (over = {}) => ({
  invoiceId: INV, invoiceNumber: "INV-001", documentType: "INVOICE", documentDate: [2026, 12, 1], currencyCode: "INR", gst, expectedTds,
  consistent: true, validationMessages: [], frozen: false, frozenAt: null, frozenBy: null, taxCalculationId: null, taxConfigurationId: null, ...over,
});
const deduction = (over = {}) => ({
  tdsDeductionId: "t-1", invoiceId: INV, invoiceNumber: "INV-001", clientId: "c-1", clientName: "Acme Ltd", paymentId: "p-1",
  paymentAllocationId: "a-1", currencyCode: "INR", sectionCode: "194J", tdsRate: 10, expectedRate: 10, baseAmount: 100000, deductedAmount: 10000,
  rateVarianceAmount: 0, deductionDate: [2026, 12, 10], customerTan: "BLRA12345B", financialYear: "2026-27", quarter: "Q3", certificateId: null,
  certificateNumber: null, supportingDocumentId: null, supportingDocumentReference: null, status: "ACTIVE", reconciliationStatus: "DEDUCTED_BY_CUSTOMER",
  evidencePending: true, reconciliationNote: null, remarks: null, recordedBy: "fe@paves.test", recordedAt: [2026, 12, 10, 9, 0], reversedBy: null,
  reversedAt: null, reversalReason: null, ...over,
});
const settlement = (over = {}) => ({
  invoiceId: INV, invoiceNumber: "INV-001", clientId: "c-1", currencyCode: "INR", invoiceTotal: 118000, bankReceived: 108000, tdsSettled: 10000,
  otherAdjustments: 0, totalSettled: 118000, outstanding: 0, settlementStatus: "FULLY_SETTLED", expectedTds, tdsDeductions: [deduction()], ...over,
});

/* ------------------------------------------------------------------ */
/* Phase 2 — billing SAC, GST review, expected TDS, preview              */
/* ------------------------------------------------------------------ */

describe("Project billing setup with SAC", () => {
  it("sends the project SAC on the billing configuration and null when the default applies", () => {
    expect(buildBillingConfigurationRequestPayload({ controls: { sacCode: " 998314 " } }).sacCode).toBe("998314");
    expect(buildBillingConfigurationRequestPayload({ controls: {} }).sacCode).toBeNull();
  });

  it("offers approved SAC codes only (the GST treatment is shown by the automatic tax panel, not here)", async () => {
    routes["/tax/sac-codes"] = [
      { sacCodeId: "s1", sacCode: "998314", description: "IT consulting", approval: { approvalStatus: "APPROVED", active: true } },
      { sacCodeId: "s2", sacCode: "998315", description: "Hosting", approval: { approvalStatus: "PENDING_APPROVAL", active: true } },
    ];
    const onChange = vi.fn();
    render(<ProjectSacPanel sacCode="" onChange={onChange} />);
    const select = await screen.findByLabelText("Project SAC code");
    await waitFor(() => expect(within(select).getByRole("option", { name: /998314/ })).toBeInTheDocument());
    expect(within(select).queryByRole("option", { name: /998315/ })).not.toBeInTheDocument();
    fireEvent.change(select, { target: { value: "998314" } });
    expect(onChange).toHaveBeenCalledWith("998314");
    expect(screen.queryByRole("button", { name: /check gst determination/i })).not.toBeInTheDocument();
    expect(posts("/gst/preview")).toHaveLength(0);
  });
});

describe("Invoice GST review and expected TDS", () => {
  it("shows the GST breakdown and expected TDS without reducing the invoice total", async () => {
    routes[`/gst/invoices/${INV}/review`] = review();
    renderIn(<InvoiceTaxReviewPanel invoiceId={INV} />);
    const breakdown = await screen.findByTestId("gst-breakdown");
    expect(within(breakdown).getByText("₹1,00,000.00")).toBeInTheDocument();
    expect(within(breakdown).getAllByText("₹9,000.00")).toHaveLength(2);
    expect(within(breakdown).getByText("₹18,000.00")).toBeInTheDocument();
    expect(within(breakdown).getByText("₹1,18,000.00")).toBeInTheDocument();
    const tds = screen.getByTestId("expected-tds");
    expect(within(tds).getByText(/informational/i)).toBeInTheDocument();
    expect(within(tds).getByText("₹10,000.00")).toBeInTheDocument();
    expect(within(tds).getByText(/invoice total stays ₹1,18,000.00/i)).toBeInTheDocument();
  });

  it("re-runs the review and warns when the invoice's tax contradicts the determination", async () => {
    routes[`/gst/invoices/${INV}/review`] = review({ gst: null, expectedTds: null });
    api.post.mockImplementation(() =>
      ok(review({ consistent: false, validationMessages: ["CGST + SGST on an inter-state supply."], taxMatchesDetermination: false, taxIssues: ["CGST + SGST on an inter-state supply."], prerequisiteIssues: [] }))
    );
    renderIn(<InvoiceTaxReviewPanel invoiceId={INV} />);
    fireEvent.click(await screen.findByRole("button", { name: /run gst review/i }));
    const mismatch = await screen.findByTestId("tax-mismatch");
    expect(mismatch).toHaveTextContent("CGST + SGST on an inter-state supply.");
    expect(mismatch).toHaveTextContent(/approval will be refused until the tax is recalculated/i);
    expect(screen.queryByTestId("prerequisite-issues")).not.toBeInTheDocument();
    expect(posts(`/gst/invoices/${INV}/review`)).toHaveLength(1);
  });

  it("review stored before the backend split the reasons: shows its messages without claiming a tax mismatch", async () => {
    routes[`/gst/invoices/${INV}/review`] = review({ consistent: false, validationMessages: ["CGST + SGST on an inter-state supply."], taxMatchesDetermination: null, taxIssues: [], prerequisiteIssues: [] });
    renderIn(<InvoiceTaxReviewPanel invoiceId={INV} />);
    const issues = await screen.findByTestId("review-issues");
    expect(issues).toHaveTextContent("CGST + SGST on an inter-state supply.");
    expect(issues).toHaveTextContent(/re-run the gst review/i);
    expect(screen.queryByTestId("tax-mismatch")).not.toBeInTheDocument();
  });

  it("does not offer a re-run once the snapshot is frozen at approval", async () => {
    routes[`/gst/invoices/${INV}/review`] = review({ frozen: true, frozenAt: [2026, 12, 2, 10, 0] });
    renderIn(<InvoiceTaxReviewPanel invoiceId={INV} />);
    expect(await screen.findByText(/Frozen/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /gst review/i })).not.toBeInTheDocument();
  });

  it("invoice preview shows the backend's treatment and the LUT declaration for zero-rated export", () => {
    const lutGst = { ...gst, treatment: "EXPORT_UNDER_LUT", lutReferenceNumber: "AD290426000123", cgstAmount: 0, sgstAmount: 0, totalGst: 0 };
    render(<InvoicePreviewDocument invoice={{ invoiceNumber: "INV-EXP", currency: "USD" }} gstReview={{ gst: lutGst }} />);
    expect(screen.getByText(/Export of Services under LUT \(Zero Rated\)/)).toBeInTheDocument();
    expect(screen.getByText(/under Letter of Undertaking AD290426000123 without payment of integrated tax/)).toBeInTheDocument();
  });
});

/* ------------------------------------------------------------------ */
/* Phase 3 — payment with TDS, settlement, aging, ledger                 */
/* ------------------------------------------------------------------ */

const payment = {
  paymentId: "p-1", clientId: "c-1", clientName: "Acme Ltd", amount: 108000, currencyCode: "INR", status: "POSTED", unappliedAmount: 108000, paymentDate: "2026-12-10",
};
const eligible = [{ invoiceId: INV, invoiceNumber: "INV-001", invoiceDate: "2026-12-01", dueDate: "2026-12-31", currencyCode: "INR", invoiceAmount: 118000, outstandingBalance: 118000, paymentStatus: "OPEN" }];

describe("Record payment with customer TDS", () => {
  const openDialog = async () => {
    routes["/payments/eligible-invoices"] = eligible;
    const onDone = vi.fn();
    render(<AllocationDialog open mode="allocate" payment={payment} onClose={() => {}} onDone={onDone} />);
    fireEvent.click(await screen.findByLabelText("Select invoice INV-001"));
    return onDone;
  };

  it("acceptance: ₹1,08,000 bank + ₹10,000 TDS settles ₹1,18,000 in one allocation request", async () => {
    api.post.mockImplementation(() => ok({ payment: { ...payment, unappliedAmount: 0 }, allocations: [], tdsDeductions: [deduction()] }));
    const onDone = await openDialog();
    expect(screen.getByLabelText("Allocation amount for INV-001")).toHaveValue("108000.00");
    fireEvent.click(screen.getByLabelText("Customer deducted TDS on INV-001"));
    fireEvent.change(screen.getByLabelText(/TDS deducted/), { target: { value: "10000" } });
    fireEvent.change(screen.getByLabelText(/Deduction date/), { target: { value: "2026-12-10" } });
    fireEvent.click(screen.getByRole("button", { name: /review allocation/i }));
    const confirm = screen.getByRole("table", { name: "Allocations to confirm" });
    // Payment Tracking's own money format (code + en-US grouping), as elsewhere on that page.
    expect(within(confirm).getByText("INR 108,000.00")).toBeInTheDocument();
    expect(within(confirm).getByText("INR 10,000.00")).toBeInTheDocument();
    expect(within(confirm).getAllByText("INR 118,000.00").length).toBeGreaterThan(0);
    expect(screen.getByText(/stays pending\s+until the tax credit/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /confirm allocation/i }));
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    const body = posts("/payments/p-1/allocations")[0][1];
    expect(body.allocations).toEqual([
      { invoiceId: INV, amount: 108000, tds: expect.objectContaining({ tdsAmount: 10000, deductionDate: "2026-12-10", sectionCode: null, customerTan: null, baseAmount: null }) },
    ]);
    expect(body.idempotencyKey).toBeTruthy();
    // The path is /allocations, never /allocate.
    expect(api.post.mock.calls.some(([u]) => u.endsWith("/allocate"))).toBe(false);
  });

  it("allows a TDS-only line (cash 0) and blocks cash + TDS above the outstanding balance", async () => {
    await openDialog();
    fireEvent.change(screen.getByLabelText("Allocation amount for INV-001"), { target: { value: "" } });
    fireEvent.click(screen.getByLabelText("Customer deducted TDS on INV-001"));
    fireEvent.change(screen.getByLabelText(/TDS deducted/), { target: { value: "10000" } });
    expect(screen.getByRole("button", { name: /review allocation/i })).not.toBeDisabled();

    fireEvent.change(screen.getByLabelText("Allocation amount for INV-001"), { target: { value: "110000" } });
    expect(await screen.findByText("Cash + TDS is more than the invoice's outstanding balance.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /review allocation/i })).toBeDisabled();
  });

  it("shows the backend's refusal (e.g. duplicate TDS) without closing", async () => {
    api.post.mockImplementation(() => fail(400, "TDS was already recorded for this invoice (duplicate TDS)."));
    const onDone = await openDialog();
    fireEvent.click(screen.getByLabelText("Customer deducted TDS on INV-001"));
    fireEvent.change(screen.getByLabelText(/TDS deducted/), { target: { value: "10000" } });
    fireEvent.click(screen.getByRole("button", { name: /review allocation/i }));
    fireEvent.click(screen.getByRole("button", { name: /confirm allocation/i }));
    expect(await screen.findByText("TDS was already recorded for this invoice (duplicate TDS).")).toBeInTheDocument();
    expect(onDone).not.toHaveBeenCalled();
  });
});

describe("Invoice settlement (backend values)", () => {
  it("acceptance: total ₹1,18,000, bank ₹1,08,000, TDS ₹10,000, settled ₹1,18,000, outstanding ₹0, Fully Settled, pending evidence", async () => {
    routes[`/tds/invoices/${INV}/settlement`] = settlement();
    renderIn(<InvoiceSettlementPanel invoiceId={INV} />);
    const s = await screen.findByTestId("settlement-summary");
    const value = (label) => within(s).getByText(label).closest("div").querySelector("dd").textContent;
    expect(value("Invoice total")).toBe("₹1,18,000.00");
    expect(value("Bank / cash received")).toBe("₹1,08,000.00");
    expect(value("Accepted TDS (settles the invoice)")).toBe("₹10,000.00");
    expect(value("Total settled")).toBe("₹1,18,000.00");
    expect(value("Outstanding")).toBe("₹0.00");
    expect(screen.getByText("Fully Settled")).toBeInTheDocument();
    expect(screen.getByText("Deducted by Customer")).toBeInTheDocument();
    expect(screen.getByText("Tax credit not verified")).toBeInTheDocument();
    // Fully settled: no TDS-only recording offered.
    expect(screen.queryByRole("button", { name: /record tds/i })).not.toBeInTheDocument();
  });

  it("records TDS-only with an idempotency key, and reverses with a reason", async () => {
    routes[`/tds/invoices/${INV}/settlement`] = settlement({ bankReceived: 0, tdsSettled: 0, totalSettled: 0, outstanding: 118000, settlementStatus: "OPEN", tdsDeductions: [] });
    api.post.mockImplementation(() => ok(deduction({ paymentId: null })));
    renderIn(<InvoiceSettlementPanel invoiceId={INV} />);
    fireEvent.click(await screen.findByRole("button", { name: /record tds/i }));
    const dlg = screen.getByRole("dialog");
    fireEvent.change(within(dlg).getByLabelText(/TDS deducted/), { target: { value: "10000" } });
    fireEvent.change(within(dlg).getByLabelText(/Customer TAN/), { target: { value: "blra12345b" } });
    fireEvent.click(within(dlg).getByRole("button", { name: "Record TDS" }));
    await waitFor(() => expect(posts("/tds/deductions")).toHaveLength(1));
    const body = posts("/tds/deductions")[0][1];
    expect(body).toMatchObject({ invoiceId: INV, paymentId: null, tds: { tdsAmount: 10000, customerTan: "BLRA12345B" } });
    expect(body.idempotencyKey).toBeTruthy();
  });

  it("reverses an active deduction", async () => {
    routes[`/tds/invoices/${INV}/settlement`] = settlement();
    api.post.mockImplementation(() => ok(deduction({ status: "REVERSED" })));
    renderIn(<InvoiceSettlementPanel invoiceId={INV} />);
    fireEvent.click(await screen.findByRole("button", { name: "Reverse TDS 194J" }));
    const dlg = screen.getByRole("dialog", { name: "Reverse TDS deduction" });
    fireEvent.change(within(dlg).getByRole("textbox"), { target: { value: "Customer revised its return" } });
    fireEvent.click(within(dlg).getByRole("button", { name: "Reverse TDS" }));
    await waitFor(() => expect(posts("/tds/deductions/t-1/reversal")[0][1]).toEqual({ reason: "Customer revised its return" }));
  });
});

describe("Aging and ledger show TDS separately", () => {
  it("aging rows carry bank, TDS and adjustments from the backend", () => {
    const row = normalizeAgingInvoice({ invoiceId: INV, invoiceNumber: "INV-002", invoiceAmount: 118000, allocatedAmount: 50000, tdsSettledAmount: 10000, adjustmentAmount: 0, outstandingAmount: 58000, currency: "INR" });
    render(
      <MemoryRouter>
        <AgingInvoiceTable rows={[row]} columns={["invoice", "invoiceAmount", "allocated", "tds", "adjustments", "outstanding"]} />
      </MemoryRouter>
    );
    const tr = screen.getByText("INV-002").closest("tr");
    expect(within(tr).getByText("₹50,000.00")).toBeInTheDocument();
    expect(within(tr).getByText("₹10,000.00")).toBeInTheDocument();
    expect(within(tr).getByText("₹58,000.00")).toBeInTheDocument();
    expect(screen.getByText("TDS Settled")).toBeInTheDocument();
  });

  it("labels the new ledger transaction types", () => {
    expect(ledgerTypeLabel("TDS_DEDUCTED")).toBe("TDS Deducted");
    expect(ledgerTypeLabel("TDS_REVERSED")).toBe("TDS Reversed");
    expect(ledgerTypeLabel("CREDIT_NOTE")).toBe("Credit Note");
    expect(ledgerTypeLabel("WRITE_OFF")).toBe("Write-off");
  });
});

/* ------------------------------------------------------------------ */
/* Phase 4 — TDS receivable and reconciliation                           */
/* ------------------------------------------------------------------ */

describe("TDS receivable", () => {
  it("lists deductions with certificate and 26AS columns, filters on the backend, and records manual reconciliation", async () => {
    routes["/tds/deductions"] = [deduction(), deduction({ tdsDeductionId: "t-2", invoiceNumber: "INV-002", reconciliationStatus: "RECONCILED", evidencePending: false, certificateNumber: "F16A-1" })];
    routes["/tds/receivable-summary"] = [{ financialYear: "2026-27", quarter: "Q3", sectionCode: "194J", customerTan: "BLRA12345B", clientId: "c-1", clientName: "Acme Ltd", deductions: 2, deductedAmount: 20000, byReconciliationStatus: { DEDUCTED_BY_CUSTOMER: 10000, RECONCILED: 10000 } }];
    routes["/tds/deductions/t-1/history"] = [];
    api.post.mockImplementation(() => ok(deduction({ reconciliationStatus: "REFLECTED_IN_26AS", evidencePending: false })));
    renderIn(<TdsReceivable />);
    const row = (await screen.findByText("INV-001")).closest("tr");
    expect(within(row).getByText("Not received")).toBeInTheDocument();
    expect(within(row).getByText("Tax credit not verified")).toBeInTheDocument();
    expect(within(screen.getByText("INV-002").closest("tr")).getByText("Received (F16A-1)")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Reconciliation"), { target: { value: "MISMATCHED" } });
    await waitFor(() => expect(gets("/tds/deductions").at(-1)[1].params).toEqual({ reconciliationStatus: "MISMATCHED" }));

    fireEvent.change(screen.getByLabelText("Reconciliation"), { target: { value: "" } });
    fireEvent.click(await screen.findByText("INV-001"));
    fireEvent.click(await screen.findByRole("button", { name: /manual reconciliation/i }));
    const dlg = screen.getByRole("dialog", { name: "Manual reconciliation" });
    fireEvent.change(within(dlg).getByRole("combobox"), { target: { value: "REFLECTED_IN_26AS" } });
    fireEvent.change(within(dlg).getByRole("textbox"), { target: { value: "Checked on TRACES" } });
    fireEvent.click(within(dlg).getByRole("button", { name: "Record status" }));
    await waitFor(() => expect(posts("/tds/deductions/t-1/reconciliation")[0][1]).toEqual({ reconciliationStatus: "REFLECTED_IN_26AS", note: "Checked on TRACES" }));
  });
});

describe("TDS reconciliation", () => {
  it("imports a 26AS CSV as a preview with backend statuses, then confirms matching", async () => {
    const imp = (status, entries) => ({ importId: "imp-1", sourceType: "FORM_26AS", financialYear: "2026-27", fileName: "26as.csv", status, totalLines: 2, invalidLines: 1, matchedLines: status === "CONFIRMED" ? 1 : null, importedBy: "fe", createdAt: [2026, 12, 14, 9, 0], confirmedBy: null, confirmedAt: null, entries });
    const entries = [
      { entryId: "e1", lineNumber: 2, deductorName: "Acme", deductorTan: "BLRA12345B", sectionCode: "194J", transactionDate: [2026, 12, 10], financialYear: "2026-27", quarter: "Q3", amountPaid: 100000, tdsAmount: 10000, bookingStatus: "F", status: "MATCHED", clientId: "c-1", arTdsAmount: 10000, differenceAmount: 0, message: null },
      { entryId: "e2", lineNumber: 3, deductorName: "X", deductorTan: "BAD", sectionCode: "194C", transactionDate: null, financialYear: null, quarter: null, amountPaid: null, tdsAmount: null, bookingStatus: null, status: "INVALID", clientId: null, arTdsAmount: null, differenceAmount: null, message: "Malformed TAN" },
    ];
    api.post.mockImplementation((url) => ok(url.endsWith("/confirm") ? imp("CONFIRMED", entries) : imp("PREVIEWED", entries)));
    renderIn(<TdsReconciliation />, "/p?tab=imports");
    const input = await screen.findByLabelText("26AS / AIS CSV file");
    fireEvent.change(input, { target: { files: [new File(["x"], "26as.csv", { type: "text/csv" })] } });
    expect(await screen.findByText("Malformed TAN")).toBeInTheDocument();
    const call = posts("/tds/form26as/imports")[0];
    expect(call[1]).toBeInstanceOf(FormData);
    expect(call[2].params).toMatchObject({ sourceType: "FORM_26AS" });
    expect(call[2].params.financialYear).toMatch(/^\d{4}-\d{2}$/);
    expect(screen.getByText(/Preview only — nothing is matched yet/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /confirm and match/i }));
    await waitFor(() => expect(posts("/form26as/imports/imp-1/confirm")).toHaveLength(1));
    expect(await screen.findByText(/1 verified/)).toBeInTheDocument();
  });

  it("no longer offers certificate registration as a workflow step; an old certificates link opens the deduction status", async () => {
    renderIn(<TdsReconciliation />, "/p?tab=certificates");
    expect(await screen.findByText("Reconciliation status by deduction")).toBeInTheDocument();
    expect(screen.queryByRole("tab", { name: /TDS Certificates/i })).toBeNull();
    expect(screen.queryByText(/TDS Certificates \(Form 131/)).toBeNull();
    expect(api.get.mock.calls.some(([url]) => url.includes("/tds/certificates"))).toBe(false);
  });
});

/* ------------------------------------------------------------------ */
/* Phase 5 — GST returns, reports, adjustments                           */
/* ------------------------------------------------------------------ */

const ret = (over = {}) => ({
  gstReturnPeriodId: "gr-1", gstRegistrationId: "g-1", gstin: "29ABCDE1234F1Z5", returnType: "GSTR-1", periodCode: "122026", periodStart: [2026, 12, 1],
  periodEnd: [2026, 12, 31], dueDate: [2027, 1, 11], status: "PREPARED", documentCount: 1, taxableValue: 100000, totalTax: 18000, validationMessages: [],
  preparedBy: "fe", preparedAt: null, validatedBy: null, validatedAt: null, arn: null, filedOn: null, filedBy: null,
  data: { gstin: "29ABCDE1234F1Z5", periodCode: "122026", sections: { B2B: [{ invoiceId: INV, invoiceNumber: "INV-001", documentType: "INVOICE", category: "B2B", taxableAmountInr: 100000, totalGstInr: 18000 }] }, sectionTotals: [{ key: "B2B", label: "B2B", documents: 1, taxableAmount: 100000, cgstAmount: 9000, sgstAmount: 9000, igstAmount: 0, cessAmount: 0, totalGst: 18000 }], sacSummary: [], warnings: [] },
  history: [], ...over,
});

describe("GST returns", () => {
  it("labels prepared data as internal (not GSTN-ready) and offers validation", async () => {
    routes["/gst/returns"] = [ret()];
    api.post.mockImplementation(() => ok(ret({ status: "VALIDATED" })));
    renderIn(<GstReturns />);
    fireEvent.click(await screen.findByText("29ABCDE1234F1Z5"));
    expect(await screen.findByText(/is not/)).toBeInTheDocument();
    expect(screen.getByText(/a GSTN upload file/)).toBeInTheDocument();
    expect(screen.queryByText(/GSTN-ready/i)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /download preparation data \(internal json\)/i })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /^validate$/i }));
    await waitFor(() => expect(posts("/gst/returns/gr-1/validate")).toHaveLength(1));
    // A Finance Executive cannot record filing.
    expect(await screen.findByText("A Finance Manager records the filing.")).toBeInTheDocument();
  });

  it("lets a Finance Manager record the portal filing with ARN and date, never claiming AR filed it", async () => {
    auth.roles = ["FINANCE_MANAGER"];
    routes["/gst/returns"] = [ret({ status: "VALIDATED" })];
    api.post.mockImplementation(() => ok(ret({ status: "FILED", arn: "AA2912260000123", filedOn: [2027, 1, 10] })));
    renderIn(<GstReturns />);
    fireEvent.click(await screen.findByText("29ABCDE1234F1Z5"));
    fireEvent.click(await screen.findByRole("button", { name: /record filing/i }));
    const dlg = screen.getByRole("dialog", { name: /record filing/i });
    expect(within(dlg).getByText(/already filed on the GST portal/)).toBeInTheDocument();
    fireEvent.change(within(dlg).getByLabelText(/ARN/), { target: { value: "AA2912260000123" } });
    fireEvent.click(within(dlg).getByRole("button", { name: "Record filing" }));
    await waitFor(() => expect(posts("/gst/returns/gr-1/filing")[0][1]).toMatchObject({ arn: "AA2912260000123" }));
  });
});

describe("Tax reports", () => {
  it("shows the register with the backend's INR total and filters credit notes", async () => {
    routes["/gst/output-register"] = {
      fromDate: [2026, 12, 1], toDate: [2026, 12, 15], supplierGstin: null, warnings: ["1 invoice without GST snapshot."],
      lines: [
        { invoiceId: "i1", invoiceNumber: "INV-001", documentType: "INVOICE", category: "B2B", currencyCode: "INR", taxableAmount: 100000, totalGst: 18000, grandTotal: 118000, taxableAmountInr: 100000, totalGstInr: 18000 },
        { invoiceId: "i2", invoiceNumber: "CN-INV-001-1", documentType: "CREDIT_NOTE", category: "B2B", currencyCode: "INR", taxableAmount: 10000, totalGst: 1800, grandTotal: 11800, taxableAmountInr: 10000, totalGstInr: 1800 },
      ],
      totalsInr: [{ key: "INR", label: "INR", documents: 2, taxableAmount: 90000, cgstAmount: 8100, sgstAmount: 8100, igstAmount: 0, cessAmount: 0, totalGst: 16200 }],
    };
    renderIn(<TaxReports />);
    expect(await screen.findByText("1 invoice without GST snapshot.")).toBeInTheDocument();
    expect(screen.getByText("₹16,200.00")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Report view"), { target: { value: "CREDIT_NOTE" } });
    expect(screen.queryByText("INV-001")).not.toBeInTheDocument();
    expect(screen.getByText("CN-INV-001-1")).toBeInTheDocument();
    expect(gets("/gst/output-register")[0][1].params).toMatchObject({ fromDate: expect.stringMatching(/-01$/) });
  });

  it("switches from the register to the customer, SAC and export tabs without reusing the register's data", async () => {
    routes["/gst/output-register"] = {
      fromDate: [2026, 12, 1], toDate: [2026, 12, 15], supplierGstin: null, warnings: [],
      lines: [], totalsInr: [{ key: "INR", label: "INR", documents: 0, taxableAmount: 0, cgstAmount: 0, sgstAmount: 0, igstAmount: 0, cessAmount: 0, totalGst: 0 }],
    };
    routes["/gst/summary/customers"] = [{ key: "c-1", label: "Acme Ltd", documents: 1, taxableAmount: 100000, cgstAmount: 9000, sgstAmount: 9000, igstAmount: 0, cessAmount: 0, totalGst: 18000 }];
    routes["/gst/summary/sac"] = [{ key: "998314", label: "998314", documents: 1, taxableAmount: 50000, cgstAmount: 0, sgstAmount: 0, igstAmount: 9000, cessAmount: 0, totalGst: 9000 }];
    routes["/gst/export-checks"] = [{ invoiceId: "i9", invoiceNumber: "INV-EXP-1", documentDate: [2026, 12, 5], treatment: "EXPORT_WITHOUT_IGST", lutReferenceNumber: "LUT-1", valid: true, problems: [] }];
    renderIn(<TaxReports />);
    expect(await screen.findByText("Period total (credit notes subtracted)")).toBeInTheDocument();
    fireEvent.click(screen.getByText("Customer-wise GST"));
    expect(await screen.findByText("Acme Ltd")).toBeInTheDocument();
    fireEvent.click(screen.getByText("SAC-wise GST"));
    expect(await screen.findByText("998314")).toBeInTheDocument();
    fireEvent.click(screen.getByText("Export / SEZ Checks"));
    expect(await screen.findByText("INV-EXP-1")).toBeInTheDocument();
  });
});

const adjustment = (over = {}) => ({
  adjustmentId: "adj-1", adjustmentNumber: "CN-INV-001-1", adjustmentType: "CREDIT_NOTE", invoiceId: INV, invoiceNumber: "INV-001", clientId: "c-1",
  clientName: "Acme Ltd", currencyCode: "INR", documentDate: [2026, 12, 14], reason: "SLA credit", taxableAmount: 10000, cgstAmount: 900, sgstAmount: 900,
  igstAmount: 0, cessAmount: 0, totalGst: 1800, totalAmount: 11800, gstBasis: "INVOICE_TAX_SNAPSHOT", status: "PENDING_APPROVAL", createdBy: "fe@paves.test",
  createdAt: [2026, 12, 14, 9, 0], approvedBy: null, approvedAt: null, approvalComment: null, rejectedBy: null, rejectedAt: null, rejectionReason: null,
  cancelledBy: null, cancelledAt: null, cancellationReason: null, invoiceOutstandingAfter: 106200, ...over,
});

describe("Credit notes, debit notes and write-offs", () => {
  it("raises a credit note on an outstanding invoice with the taxable value only (GST from the backend)", async () => {
    routes["/receivable-adjustments"] = [];
    routes["/receivables/outstanding"] = [{ receivableId: "r1", invoiceId: INV, invoiceNumber: "INV-001", clientName: "Acme Ltd", currencyCode: "INR", invoiceAmount: 118000, outstandingBalance: 118000 }];
    api.post.mockImplementation(() => ok(adjustment()));
    renderIn(<AdjustmentNotes />);
    fireEvent.click(await screen.findByRole("button", { name: /new credit note/i }));
    const dlg = screen.getByRole("dialog");
    await waitFor(() => expect(within(within(dlg).getByLabelText(/^invoice/i)).getByRole("option", { name: /INV-001/ })).toBeInTheDocument());
    fireEvent.change(within(dlg).getByLabelText(/^invoice/i), { target: { value: INV } });
    fireEvent.change(within(dlg).getByLabelText(/taxable value/i), { target: { value: "10000" } });
    fireEvent.change(within(dlg).getByLabelText(/reason/i), { target: { value: "SLA credit" } });
    fireEvent.click(within(dlg).getByRole("button", { name: /submit for approval/i }));
    await waitFor(() => expect(posts("/receivable-adjustments")).toHaveLength(1));
    expect(posts("/receivable-adjustments")[0][1]).toMatchObject({ adjustmentType: "CREDIT_NOTE", invoiceId: INV, amount: 10000, reason: "SLA credit" });
    // The backend's note (GST added at the invoice's rates) is shown as returned.
    const row = (await screen.findByText("CN-INV-001-1")).closest("tr");
    expect(within(row).getByText("₹11,800.00")).toBeInTheDocument();
  });

  it("maker cannot approve; another Finance Manager approves; only approved adjustments can be cancelled", async () => {
    auth.roles = ["FINANCE_MANAGER"];
    auth.user = { email: "fe@paves.test" };
    routes["/receivable-adjustments"] = [adjustment(), adjustment({ adjustmentId: "adj-2", adjustmentNumber: "WO-INV-001-1", adjustmentType: "WRITE_OFF", status: "APPROVED", createdBy: "x@paves.test", gstBasis: null })];
    const { unmount } = renderIn(<AdjustmentNotes />);
    fireEvent.click(await screen.findByText("CN-INV-001-1"));
    expect(await screen.findByRole("button", { name: /^approve$/i })).toBeDisabled();
    expect(screen.queryByRole("button", { name: /cancel adjustment/i })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Close details" }));
    fireEvent.click(screen.getByText("WO-INV-001-1"));
    expect(await screen.findByRole("button", { name: /cancel adjustment/i })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^approve$/i })).not.toBeInTheDocument();
    unmount();

    auth.user = { email: "checker@paves.test" };
    api.post.mockImplementation(() => ok(adjustment({ status: "APPROVED", approvedBy: "checker@paves.test" })));
    renderIn(<AdjustmentNotes />);
    fireEvent.click(await screen.findByText("CN-INV-001-1"));
    fireEvent.click(await screen.findByRole("button", { name: /^approve$/i }));
    const dlg = screen.getByRole("dialog", { name: "Approve adjustment" });
    fireEvent.click(within(dlg).getByRole("button", { name: "Approve" }));
    await waitFor(() => expect(posts("/receivable-adjustments/adj-1/approve")).toHaveLength(1));
  });

  it("still approves the right note when the side panel closes while the Approve dialog is open", async () => {
    auth.roles = ["FINANCE_MANAGER"];
    auth.user = { email: "checker@paves.test" };
    routes["/receivable-adjustments"] = [adjustment()];
    api.post.mockImplementation(() => ok(adjustment({ status: "APPROVED", approvedBy: "checker@paves.test" })));
    renderIn(<AdjustmentNotes />);
    fireEvent.click(await screen.findByText("CN-INV-001-1"));
    fireEvent.click(await screen.findByRole("button", { name: /^approve$/i }));
    // The panel goes away (e.g. its backdrop or close button) — the selection is cleared.
    fireEvent.click(screen.getByRole("button", { name: "Close details" }));
    const dlg = screen.getByRole("dialog", { name: "Approve adjustment" });
    fireEvent.change(within(dlg).getByRole("textbox"), { target: { value: "ok" } });
    fireEvent.click(within(dlg).getByRole("button", { name: "Approve" }));
    await waitFor(() => expect(posts("/receivable-adjustments/adj-1/approve")).toHaveLength(1));
    expect(posts("/receivable-adjustments/adj-1/approve")[0][1]).toEqual({ comment: "ok" });
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Approve adjustment" })).not.toBeInTheDocument());
  });
});

describe("Tax dashboard and navigation", () => {
  it("counts pending approvals per record type and shows a failed source as —", async () => {
    routes["/tax/tds-sections"] = [{ tdsSectionId: "s", approval: { approvalStatus: "PENDING_APPROVAL" } }];
    routes["/tax/luts"] = () => fail(500, "down");
    routes["/receivable-adjustments"] = [adjustment()];
    renderIn(<TaxDashboard />);
    const row = (await screen.findByText("TDS sections")).closest("li");
    await waitFor(() => expect(within(row).getByText("1")).toBeInTheDocument());
    expect(within(screen.getByText("LUTs").closest("li")).getByText("—")).toBeInTheDocument();
    expect(within(screen.getByText("Credit / debit notes & write-offs").closest("li")).getByText("1")).toBeInTheDocument();
    expect(screen.getByText(/e-invoicing \(IRN and signed QR code\) is not implemented/)).toBeInTheDocument();
  });

  it("lists the nine Tax Management pages for Finance roles, each routed with Finance roles", () => {
    const menu = getArSubmenu((allowed) => allowed.some((r) => ["FINANCE_MANAGER"].includes(String(r).toUpperCase())));
    const tax = menu.find((c) => c.label === "Tax Management");
    expect(tax.children.map((c) => c.label)).toEqual([
      "How It Works", "Tax Dashboard", "GST Configuration", "TDS Configuration", "LUT Management", "Customer Tax Profile", "TDS Receivable", "TDS Reconciliation", "GST Returns", "Tax Reports", "Exchange Rate Management",
    ]);
    for (const c of tax.children) {
      const path = c.to.replace("/account-receivable/", "");
      expect(appSource).toContain(`path="${path}" element={<ProtectedRoute allowedRoles={AR_FINANCE_ROLES}>`);
    }
  });
});

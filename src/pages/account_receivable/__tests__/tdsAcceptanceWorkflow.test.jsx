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
import { InvoiceSettlementPanel } from "../components/tax/InvoiceTaxPanels";
import { TdsReviewTasks, reviewStatus } from "../components/tax/TdsAcceptanceReview";
import AllocationDialog from "../components/payments/AllocationDialog";
import TdsReceivable from "../pages/tax/TdsReceivable";
import TdsReconciliation from "../pages/tax/TdsReconciliation";
import ReminderInvoices from "../pages/reminders/ReminderInvoices";
import CustomerFollowUpDetail from "../pages/CustomerFollowUpDetail";
import { normalizeEligibleInvoice } from "../services/paymentReminderService";
import { normalizeAgingInvoice } from "../services/receivablesReportingService";
import { tdsForms, tdsClaimActions } from "../services/taxComplianceService";

const ok = (data) => Promise.resolve({ data: { success: true, message: "ok", data } });
const fail = (status, message) => Promise.reject({ response: { status, data: { success: false, message, data: null } } });

let routes;
const posts = (fragment) => api.post.mock.calls.filter(([url]) => url.includes(fragment));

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

const asManager = (email = "fm@paves.test") => {
  auth.roles = ["Finance_Manager"];
  auth.user = { email };
};

const renderAt = (el, url = "/p", path = "/p") =>
  render(
    <MemoryRouter initialEntries={[url]}>
      <Routes>
        <Route path={path} element={el} />
        <Route path="*" element={el} />
      </Routes>
    </MemoryRouter>
  );

const INV = "11111111-1111-4111-8111-111111111111";
const expectedTds = {
  tdsApplicable: true, sectionCode: "194J", calculationBasis: "TAXABLE_VALUE_EXCLUDING_GST", baseAmount: 100000, appliedRate: 10,
  expectedAmount: 10000, rateSource: "SECTION_RATE", explanation: null, netReceivableIfDeducted: 108000,
};
const deduction = (over = {}) => ({
  tdsDeductionId: "t-1", invoiceId: INV, invoiceNumber: "INV-001", clientId: "c-1", clientName: "Acme Ltd", paymentId: "p-1",
  currencyCode: "INR", sectionCode: "194J", tdsRate: 10, expectedRate: 10, baseAmount: 100000, deductedAmount: 10000, rateVarianceAmount: 0,
  deductionDate: [2026, 12, 10], customerTan: "BLRA12345B", financialYear: "2026-27", quarter: "Q3", certificateId: null, certificateNumber: null,
  supportingDocumentId: "doc-1", supportingDocumentReference: "remittance.pdf", status: "PENDING_ACCEPTANCE", reconciliationStatus: "DEDUCTED_BY_CUSTOMER",
  evidencePending: true, remarks: null, recordedBy: "fe@paves.test", recordedAt: [2026, 12, 10, 9, 0], verificationStage: "CUSTOMER_CONFIRMED",
  settlesInvoice: false, acceptedBy: null, acceptedAt: null, rejectedBy: null, rejectedAt: null, rejectionReason: null, ...over,
});
const reviewTask = (over = {}) => ({
  followUpId: "fu-1", category: "TDS_ACCEPTANCE_REVIEW", tdsDeductionId: "t-1", clientId: "c-1", clientName: "Acme Ltd", invoiceId: INV,
  invoiceNumber: "INV-001", scheduledDate: [2026, 12, 14], subject: "Review customer TDS claim", notes: null, status: "PENDING", outcome: null,
  createdAt: [2026, 12, 10, 9, 0], completedAt: null, assignedToUserId: 7, assignedToName: "Priya (FM)", escalatedAt: null, ...over,
});
const settlement = (over = {}) => ({
  invoiceId: INV, invoiceNumber: "INV-001", clientId: "c-1", currencyCode: "INR", invoiceTotal: 118000, bankReceived: 108000, tdsSettled: 0,
  otherAdjustments: 0, totalSettled: 108000, outstanding: 10000, settlementStatus: "PARTIALLY_SETTLED", expectedTds, tdsDeductions: [deduction()],
  tdsPendingAcceptance: 10000, tdsPendingVerification: 0, tdsReconciled: 0, expectedNetBankPayment: 108000, ...over,
});

/* ------------------------------------------------------------------ */

describe("Payment entry with TDS", () => {
  const payment = { paymentId: "p-1", clientId: "c-1", clientName: "Acme Ltd", amount: 108000, currencyCode: "INR", status: "POSTED", unappliedAmount: 108000, paymentDate: "2026-12-10" };
  const eligible = [{ invoiceId: INV, invoiceNumber: "INV-001", invoiceDate: "2026-12-01", dueDate: "2026-12-31", currencyCode: "INR", invoiceAmount: 118000, outstandingBalance: 118000, paymentStatus: "OPEN" }];

  it("pre-fills TDS from the backend's expected TDS, shows the difference, and records bank + TDS in one request (INR behaviour kept)", async () => {
    routes["/payments/eligible-invoices"] = eligible;
    routes[`/tds/invoices/${INV}/settlement`] = settlement({ tdsDeductions: [], tdsPendingAcceptance: 0 });
    api.post.mockImplementation(() => ok({ payment: { ...payment, unappliedAmount: 0 }, allocations: [], tdsDeductions: [deduction()] }));
    const onDone = vi.fn();
    render(<AllocationDialog open mode="allocate" payment={payment} onClose={() => {}} onDone={onDone} />);
    fireEvent.click(await screen.findByLabelText("Select invoice INV-001"));
    fireEvent.click(screen.getByLabelText("Customer deducted TDS on INV-001"));
    await waitFor(() => expect(screen.getByLabelText(/TDS deducted/)).toHaveValue("10000"));
    expect(screen.getByTestId("expected-tds-hint")).toHaveTextContent("difference ₹0.00");
    fireEvent.change(screen.getByLabelText(/TDS deducted/), { target: { value: "10500" } });
    expect(screen.getByTestId("expected-tds-hint")).toHaveTextContent("difference +₹500.00");
    fireEvent.change(screen.getByLabelText(/TDS deducted/), { target: { value: "10000" } });
    fireEvent.click(screen.getByRole("button", { name: /review allocation/i }));
    fireEvent.click(screen.getByRole("button", { name: /confirm allocation/i }));
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    const [, body] = posts("/allocations")[0] || posts("/p-1")[0];
    const line = body.allocations[0];
    expect(Number(line.amount)).toBe(108000);
    expect(line.tds).toMatchObject({ tdsAmount: 10000, baseAmount: 100000, sectionCode: "194J" });
    // The backend answered PENDING_ACCEPTANCE: the user is told the claim awaits Finance acceptance.
    expect(onDone.mock.calls[0][1]).toMatch(/awaits Finance acceptance/);
  });

  it("foreign-currency invoice: shows the backend's reason that TDS is not computed / recordable instead of converting in the browser", async () => {
    const usd = settlement({
      currencyCode: "USD", invoiceTotal: 363.87, bankReceived: 0, outstanding: 363.87, totalSettled: 0, tdsDeductions: [], tdsPendingAcceptance: 0,
      expectedTds: { tdsApplicable: false, rateSource: "FOREIGN_CURRENCY_NOT_CONVERTED", explanation: "The invoice is in USD. TDS is computed on the INR value; expected TDS is not computed for this invoice." },
    });
    routes[`/tds/invoices/${INV}/settlement`] = usd;
    renderAt(<InvoiceSettlementPanel invoiceId={INV} />);
    const box = await screen.findByTestId("expected-tds");
    expect(box).toHaveTextContent("expected TDS is not computed");
    fireEvent.click(screen.getByRole("button", { name: /record tds/i }));
    expect(await screen.findByTestId("tds-not-recordable")).toHaveTextContent("The invoice is in USD");
    expect(screen.getByLabelText(/TDS deducted/)).toHaveValue("");
  });
});

describe("Invoice settlement with a TDS claim", () => {
  it("keeps a claim awaiting acceptance inside outstanding and shows its verification stage", async () => {
    routes[`/tds/invoices/${INV}/settlement`] = settlement();
    renderAt(<InvoiceSettlementPanel invoiceId={INV} />);
    const s = await screen.findByTestId("settlement-summary");
    const value = (label) => within(s).getByText(label).closest("div").querySelector("dd").textContent;
    expect(value("Accepted TDS (settles the invoice)")).toBe("₹0.00");
    expect(value("TDS claimed, awaiting Finance acceptance (still owed)")).toBe("₹10,000.00");
    expect(value("Outstanding")).toBe("₹10,000.00");
    expect(screen.getByText("Customer-confirmed claim")).toBeInTheDocument();
    // Finance Executive: no accept / reject
    expect(screen.queryByRole("button", { name: /accept tds claim/i })).not.toBeInTheDocument();
  });

  it("Finance Manager accepts another user's claim; the panel reloads from the backend", async () => {
    asManager();
    let accepted = false;
    routes[`/tds/invoices/${INV}/settlement`] = () =>
      ok(accepted ? settlement({ tdsSettled: 10000, tdsPendingAcceptance: 0, outstanding: 0, totalSettled: 118000, settlementStatus: "FULLY_SETTLED", tdsDeductions: [deduction({ status: "ACTIVE", verificationStage: "PENDING_VERIFICATION" })] }) : settlement());
    api.post.mockImplementation((url) => {
      if (url.endsWith("/deductions/t-1/acceptance")) {
        accepted = true;
        return ok(deduction({ status: "ACTIVE" }));
      }
      return ok(null);
    });
    renderAt(<InvoiceSettlementPanel invoiceId={INV} />);
    fireEvent.click(await screen.findByRole("button", { name: "Accept TDS claim INV-001" }));
    fireEvent.click(await screen.findByRole("button", { name: "Accept claim" }));
    await waitFor(() => expect(posts("/deductions/t-1/acceptance")).toHaveLength(1));
    expect(posts("/deductions/t-1/acceptance")[0][1]).toEqual({ note: null });
    await waitFor(() => expect(screen.getByText("Accepted — tax credit pending")).toBeInTheDocument());
    expect(showStatusToast).toHaveBeenCalledWith("TDS claim accepted.", "success");
  });

  it("a Finance Manager who recorded the claim cannot decide it (maker-checker)", async () => {
    asManager("fe@paves.test");
    routes[`/tds/invoices/${INV}/settlement`] = settlement();
    renderAt(<InvoiceSettlementPanel invoiceId={INV} />);
    expect(await screen.findByText(/Recorded by you — another Finance Manager decides/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /accept tds claim/i })).not.toBeInTheDocument();
  });
});

describe("TDS Acceptance Review", () => {
  const setup = () => {
    routes["/tds/deductions"] = (params) => ok(params.status === "PENDING_ACCEPTANCE" ? [deduction()] : [deduction()]);
    routes["/tds/follow-ups"] = [reviewTask()];
    routes[`/tds/invoices/${INV}/settlement`] = settlement();
  };

  it("lists claims with evidence, due date, reviewer and status; a Finance Executive sees no accept / reject", async () => {
    setup();
    renderAt(<TdsReceivable />, "/p?view=review");
    const row = (await screen.findAllByText("INV-001")).map((n) => n.closest("tr")).find(Boolean);
    expect(within(row).getByText("₹10,000.00")).toBeInTheDocument();
    expect(within(row).getByText("Document")).toBeInTheDocument();
    expect(within(row).getByText("Priya (FM)")).toBeInTheDocument();
    expect(within(row).getByText("fe@paves.test")).toBeInTheDocument();
    expect(within(row).queryByRole("button", { name: /accept tds claim/i })).not.toBeInTheDocument();
    expect(within(row).queryByRole("button", { name: /reject tds claim/i })).not.toBeInTheDocument();
  });

  it("Finance Manager rejects with a mandatory reason; the backend's refusal is shown and nothing is simulated", async () => {
    asManager();
    setup();
    let calls = 0;
    api.post.mockImplementation((url) => {
      if (url.endsWith("/deductions/t-1/rejection")) {
        calls += 1;
        return calls === 1 ? fail(409, "Only a TDS claim awaiting acceptance can be rejected.") : ok(deduction({ status: "REJECTED" }));
      }
      return ok(null);
    });
    renderAt(<TdsReceivable />, "/p?view=review");
    fireEvent.click(await screen.findByRole("button", { name: "Reject TDS claim INV-001" }));
    fireEvent.click(await screen.findByRole("button", { name: "Reject claim" }));
    expect(await screen.findByText("Reason is required.")).toBeInTheDocument();
    expect(posts("/rejection")).toHaveLength(0);
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "Not in Form 168" } });
    fireEvent.click(screen.getByRole("button", { name: "Reject claim" }));
    expect(await screen.findByText("Only a TDS claim awaiting acceptance can be rejected.")).toBeInTheDocument();
    expect(posts("/deductions/t-1/rejection")[0][1]).toEqual({ reason: "Not in Form 168" });
  });

  it("review status: pending, overdue, escalated, accepted, rejected / withdrawn — from backend values", () => {
    const today = "2026-12-15";
    expect(reviewStatus(reviewTask({ scheduledDate: "2026-12-16" }), deduction(), today).label).toBe("Pending Review");
    expect(reviewStatus(reviewTask({ scheduledDate: "2026-12-14" }), deduction(), today).label).toBe("Overdue");
    expect(reviewStatus(reviewTask({ escalatedAt: "2026-12-15T09:00:00" }), deduction(), today).label).toBe("Escalated");
    expect(reviewStatus(reviewTask({ status: "COMPLETED" }), deduction({ status: "ACTIVE" }), today).label).toBe("Accepted");
    expect(reviewStatus(reviewTask({ status: "COMPLETED" }), deduction({ status: "REJECTED" }), today).label).toBe("Rejected / withdrawn");
    expect(reviewStatus(null, deduction({ supportingDocumentId: null, supportingDocumentReference: null }), today).label).toBe("Awaiting evidence");
  });

  it("claim actions follow role, status and maker-checker", () => {
    const fe = { isFinance: true, isExecutive: true, isManager: false, isCurrentActor: (e) => e === "fe@paves.test" };
    const fm = { isFinance: true, isExecutive: false, isManager: true, isCurrentActor: (e) => e === "fm@paves.test" };
    expect(tdsClaimActions(deduction(), fe).canDecide).toBe(false);
    expect(tdsClaimActions(deduction(), fm).canDecide).toBe(true);
    expect(tdsClaimActions(deduction({ recordedBy: "fm@paves.test" }), fm)).toMatchObject({ canDecide: false, ownClaim: true });
    expect(tdsClaimActions(deduction({ status: "ACTIVE" }), fm).canDecide).toBe(false);
  });
});

describe("Finance review tasks and escalation", () => {
  it("shows due date, reviewer and escalation, with the escalation event in the history and no email action", async () => {
    routes["/tds/follow-ups"] = [reviewTask({ escalatedAt: [2026, 12, 15, 9, 0], assignedToName: "Escalation FM" }), { ...reviewTask({ followUpId: "fu-2", category: "TDS_CERTIFICATE" }) }];
    routes["/tds/deductions"] = [deduction()];
    routes["/customer-follow-ups/fu-1"] = {
      followUp: { followUpId: "fu-1", customerId: "c-1", status: "PENDING" },
      history: [
        { eventType: "CREATED", actorName: "SYSTEM", occurredAt: "2026-12-10T09:00:00", note: null },
        { eventType: "ESCALATED", actorName: "SYSTEM", occurredAt: "2026-12-15T09:00:00", note: "Review overdue" },
      ],
    };
    renderAt(<TdsReviewTasks />);
    const row = (await screen.findByText("INV-001")).closest("tr");
    expect(within(row).getByText("Escalation FM")).toBeInTheDocument();
    expect(within(row).getByText("Escalated")).toBeInTheDocument();
    expect(within(row).getByText(/^Escalated \d/)).toBeInTheDocument();
    // only the review category is listed here
    expect(screen.getAllByRole("row")).toHaveLength(2);
    fireEvent.click(row);
    expect(await screen.findByText("Review overdue")).toBeInTheDocument();
    expect(screen.getByTestId("internal-task-note")).toHaveTextContent("no customer email");
    expect(screen.queryByRole("button", { name: /send email/i })).not.toBeInTheDocument();
  });

  it("follow-up detail of a TDS review task hides Send Email", async () => {
    routes["/customer-follow-ups/fu-1"] = { followUp: { followUpId: "fu-1", customerId: "c-1", customerName: "Acme Ltd", status: "PENDING", subject: "Review customer TDS claim" }, history: [] };
    routes["/tds/follow-ups"] = [reviewTask()];
    renderAt(<CustomerFollowUpDetail />, "/f/fu-1", "/f/:followUpId");
    expect(await screen.findByTestId("tds-follow-up-note")).toHaveTextContent("internal Finance task");
    expect(screen.queryByRole("button", { name: "Send Email" })).not.toBeInTheDocument();
  });

  it("an ordinary payment follow-up still offers Send Email", async () => {
    routes["/customer-follow-ups/fu-9"] = { followUp: { followUpId: "fu-9", customerId: "c-1", customerName: "Acme Ltd", status: "PENDING", subject: "Call" }, history: [] };
    routes["/tds/follow-ups"] = [reviewTask()];
    renderAt(<CustomerFollowUpDetail />, "/f/fu-9", "/f/:followUpId");
    expect(await screen.findByRole("button", { name: "Send Email" })).toBeInTheDocument();
    expect(screen.queryByTestId("tds-follow-up-note")).not.toBeInTheDocument();
  });
});

describe("Payment reminders and TDS claims", () => {
  const row = (over) => ({
    invoiceId: INV, invoiceNumber: "INV-001", customerId: "c-1", customerName: "Acme Ltd", recipient: "ap@acme.test", currency: "INR", invoiceAmount: 18000,
    outstandingAmount: 18000, paymentStatus: "OPEN", invoiceDate: [2026, 11, 1], dueDate: [2026, 11, 30], daysOverdue: 15, stage: "OVERDUE",
    eligible: true, ineligibleReason: null, remindersSent: 0, tdsClaimUnderReview: 0, remindableAmount: 18000, ...over,
  });

  it("shows accounting outstanding, TDS under review and remindable amount separately, with the hold reason", async () => {
    routes["/eligible-invoices"] = {
      content: [
        row({ invoiceId: "i-1", invoiceNumber: "INV-NOCLAIM", outstandingAmount: 10000, remindableAmount: 10000 }),
        row({ invoiceId: "i-2", invoiceNumber: "INV-HELD", outstandingAmount: 10000, tdsClaimUnderReview: 10000, remindableAmount: 0, eligible: false, ineligibleReason: "TDS_CLAIM_UNDER_REVIEW" }),
        row({ invoiceId: "i-3", invoiceNumber: "INV-PART", outstandingAmount: 18000, tdsClaimUnderReview: 10000, remindableAmount: 8000 }),
      ],
      page: 0, size: 20, totalElements: 3, totalPages: 1,
    };
    renderAt(<ReminderInvoices />);
    const tr = async (n) => (await screen.findByText(n)).closest("tr");
    const noClaim = await tr("INV-NOCLAIM");
    expect(within(noClaim).getAllByText("₹10,000.00")).toHaveLength(2);
    const held = await tr("INV-HELD");
    expect(within(held).getByText("₹0.00")).toBeInTheDocument();
    expect(within(held).getByText("Held for Finance Review")).toBeInTheDocument();
    expect(within(held).getAllByText("₹10,000.00")).toHaveLength(2); // outstanding kept + TDS under review
    const part = await tr("INV-PART");
    expect(within(part).getByText("₹8,000.00")).toBeInTheDocument();
    expect(within(part).getAllByText("₹18,000.00")).toHaveLength(2); // invoice amount and accounting outstanding

    // Manual sending is refused for the held invoice (not overridable).
    fireEvent.click(within(held).getByRole("button", { name: "Send Reminder" }));
    expect(await screen.findByText(/A reminder cannot be sent for this invoice: Held for Finance review/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /confirm and send/i })).toBeDisabled();
  });

  it("a rejected or withdrawn claim no longer reduces the reminder: the backend sends remindable = outstanding", () => {
    const r = normalizeEligibleInvoice(row({ outstandingAmount: 18000, tdsClaimUnderReview: 0, remindableAmount: 18000 }));
    expect(r).toMatchObject({ outstandingAmount: 18000, tdsClaimUnderReview: 0, remindableAmount: 18000 });
    // Older backend without the split: nothing is invented.
    expect(normalizeEligibleInvoice({ outstandingAmount: 5 })).toMatchObject({ tdsClaimUnderReview: null, remindableAmount: null });
  });
});

describe("Reconciliation and form names", () => {
  it("certificate and tax-credit statuses are separate; form names follow the tax year", async () => {
    routes["/tds/deductions"] = [
      deduction({ tdsDeductionId: "a", invoiceNumber: "INV-NEW", status: "ACTIVE", certificateNumber: "C131-1", reconciliationStatus: "CERTIFICATE_RECEIVED", verificationStage: "CREDIT_PENDING" }),
      deduction({ tdsDeductionId: "b", invoiceNumber: "INV-OLD", status: "ACTIVE", deductionDate: [2026, 2, 10], financialYear: "2025-26", reconciliationStatus: "RECONCILED", verificationStage: "RECONCILED", certificateNumber: "F16A-1" }),
      deduction({ tdsDeductionId: "c", invoiceNumber: "INV-CLAIM" }),
    ];
    renderAt(<TdsReconciliation />);
    const fresh = (await screen.findByText("INV-NEW")).closest("tr");
    expect(within(fresh).getByText("Form 131 C131-1")).toBeInTheDocument();
    // customer evidence (here the deduction's document and Form 131 number) is separate from tax-credit verification
    expect(within(fresh).getByText("Document Received")).toBeInTheDocument();
    expect(within(fresh).getByText("Tax Credit Pending (Form 168)")).toBeInTheDocument();
    const old = screen.getByText("INV-OLD").closest("tr");
    expect(within(old).getByText("Form 16A F16A-1")).toBeInTheDocument();
    expect(within(old).getByText("Credit Verified (Form 26AS)")).toBeInTheDocument();
    // claims not yet accepted are not reconciliation items
    expect(screen.queryByText("INV-CLAIM")).not.toBeInTheDocument();
  });

  it("tdsForms mirrors the backend's 1 April 2026 rule", () => {
    expect(tdsForms({ deductionDate: "2026-03-31" }).certificate).toBe("Form 16A");
    expect(tdsForms({ deductionDate: [2026, 4, 1] }).certificate).toBe("Form 131");
    expect(tdsForms({ financialYear: "2025-26" }).taxCredit).toBe("Form 26AS");
    expect(tdsForms({ financialYear: "2026-27" }).statement).toBe("Form 140");
    expect(tdsForms({}).certificate).toBe("Form 131");
  });
});

describe("Aging keeps the backend's outstanding", () => {
  it("adds the accepted-TDS split without changing outstanding", () => {
    const r = normalizeAgingInvoice({ invoiceAmount: 118000, allocatedAmount: 108000, outstandingAmount: 0, tdsSettledAmount: 10000, tdsPendingVerificationAmount: 10000, tdsReconciledAmount: 0 });
    expect(r).toMatchObject({ outstandingAmount: 0, tdsSettledAmount: 10000, tdsPendingVerificationAmount: 10000, tdsReconciledAmount: 0 });
  });
});

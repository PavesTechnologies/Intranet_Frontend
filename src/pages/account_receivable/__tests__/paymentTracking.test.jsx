import { describe, it, expect, vi, beforeEach } from "vitest";
import React from "react";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";

vi.mock("../../../api/axiosInstance", () => ({
  default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn() },
}));
vi.mock("../../../components/toastfy/toast", () => ({ showStatusToast: vi.fn() }));

const auth = { user: null, roles: [] };
vi.mock("../../../contexts/AuthContext", () => ({
  useAuth: () => ({
    user: auth.user,
    hasRole: (allowed) => allowed.some((r) => auth.roles.map((x) => x.toUpperCase()).includes(r.toUpperCase())),
  }),
}));

import api from "../../../api/axiosInstance";
import {
  verifyPaymentConfirmation,
  postPayment,
  allocatePayment,
  unallocatePayment,
  requestPaymentReversal,
  uploadPaymentDocument,
  listPayments,
  getConfiguredCurrencyCodes,
  validateAllocations,
  validatePaymentForm,
  paymentActions,
  formatMoney,
} from "../services/paymentTrackingService";
import { getErrorMessage } from "../services/incomingEmailService";
import PaymentConfirmations from "../pages/PaymentConfirmations";
import PaymentDetail from "../pages/PaymentDetail";
import PaymentRecord from "../pages/PaymentRecord";
import PaymentTracking from "../pages/PaymentTracking";
import InvoicePaymentBalance from "../components/payments/InvoicePaymentBalance";

const ok = (data, message = "OK") => ({ data: { success: true, message, data } });

const PAY_ID = "55555555-5555-4555-8555-555555555555";
const CLIENT_ID = "66666666-6666-4666-8666-666666666666";
const INV1 = "77777777-7777-4777-8777-777777777771";
const INV2 = "77777777-7777-4777-8777-777777777772";
const CONF_ID = "44444444-4444-4444-8444-444444444444";
const EMAIL_ID = "11111111-1111-4111-8111-111111111111";

const summary = (over = {}) => ({
  paymentId: PAY_ID,
  clientId: CLIENT_ID,
  clientName: "Acme Ltd",
  paymentDate: "2026-11-20",
  amount: 30000,
  currencyCode: "INR",
  paymentMethod: "BANK_TRANSFER",
  transactionReference: "UTR-9",
  status: "DRAFT",
  allocatedAmount: 0,
  unappliedAmount: 0,
  applicationState: null,
  paymentConfirmationId: null,
  createdAt: "2026-11-20T10:00:00",
  ...over,
});

const detail = (over = {}, payOver = {}) => ({
  payment: summary(payOver),
  valueDate: "2026-11-20",
  bankAccountReference: "HDFC-001",
  payerName: null,
  payerDetails: null,
  remarks: null,
  createdBy: "fe@paves.test",
  verifiedBy: "fe@paves.test",
  verifiedAt: "2026-11-20T10:00:00",
  verificationRemarks: null,
  approvedBy: null,
  approvedAt: null,
  approvalComment: null,
  rejectedBy: null,
  rejectedAt: null,
  rejectionReason: null,
  postedBy: null,
  postedAt: null,
  reversedAt: null,
  approvalRequired: false,
  reversalApprovalRequired: false,
  incomingEmailId: null,
  clientReceipts: [],
  documents: [],
  allocations: [],
  reversals: [],
  history: [{ eventType: "CREATED", fromStatus: null, toStatus: "DRAFT", amount: 30000, invoiceId: null, note: "Recorded manually", actorName: "fe@paves.test", occurredAt: "2026-11-20T10:00:00" }],
  ...over,
});

const eligible = [
  { invoiceId: INV1, invoiceNumber: "INV-1", invoiceDate: "2026-10-01", dueDate: "2026-10-31", currencyCode: "INR", invoiceAmount: 18000, outstandingBalance: 18000, paymentStatus: "OPEN" },
  { invoiceId: INV2, invoiceNumber: "INV-2", invoiceDate: "2026-10-05", dueDate: "2026-11-04", currencyCode: "INR", invoiceAmount: 11800, outstandingBalance: 4800, paymentStatus: "PARTIALLY_PAID" },
];

const roles = (over = {}) => ({ isFinance: true, isExecutive: true, isManager: false, isCurrentActor: () => false, ...over });

function LocationProbe() {
  const loc = useLocation();
  return <div data-testid="location">{loc.pathname}</div>;
}

const renderAt = (path, routePath, element) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path={routePath} element={element} />
        <Route path="*" element={<LocationProbe />} />
      </Routes>
    </MemoryRouter>
  );

beforeEach(() => {
  vi.clearAllMocks();
  auth.user = { user_id: "7", email: "fe@paves.test", name: "Finance Exec" };
  auth.roles = ["Finance_Executive"];
});

/* ------------------------------------------------------------------ */
describe("payment tracking service", () => {
  it("sends the VerifyConfirmationRequest fields only, with trimmed text and blanks as null", async () => {
    api.post.mockResolvedValue(ok(detail()));
    await verifyPaymentConfirmation(CONF_ID, {
      amount: "11800.50",
      currencyCode: "inr",
      paymentDate: "2026-11-20",
      valueDate: "",
      paymentMethod: "BANK_TRANSFER",
      bankAccountReference: " HDFC-001 ",
      transactionReference: "UTR-1",
      payerName: "",
      payerDetails: "",
      remarks: " matched statement ",
      clientId: "ignored",
    });
    expect(api.post.mock.calls[0][0]).toMatch(new RegExp(`/api/v1/payment-confirmations/${CONF_ID}/verify$`));
    expect(api.post.mock.calls[0][1]).toEqual({
      amount: 11800.5,
      currencyCode: "INR",
      paymentDate: "2026-11-20",
      valueDate: null,
      paymentMethod: "BANK_TRANSFER",
      bankAccountReference: "HDFC-001",
      transactionReference: "UTR-1",
      payerName: null,
      payerDetails: null,
      remarks: "matched statement",
    });
  });

  it("posts with allocations and an idempotency key, allocates, unallocates and reverses with the exact bodies", async () => {
    api.post.mockResolvedValue(ok(detail({}, { status: "POSTED" }), "Reversal submitted for approval."));
    await postPayment(PAY_ID, { allocations: [{ invoiceId: INV1, amountText: "18000" }], idempotencyKey: "k1" });
    expect(api.post.mock.calls[0][1]).toEqual({ allocations: [{ invoiceId: INV1, amount: 18000 }], idempotencyKey: "k1" });
    await postPayment(PAY_ID, { idempotencyKey: "k2" });
    expect(api.post.mock.calls[1][1]).toEqual({ allocations: null, idempotencyKey: "k2" });
    await allocatePayment(PAY_ID, { allocations: [{ invoiceId: INV2, amountText: "4800.00" }], idempotencyKey: "k3" });
    expect(api.post.mock.calls[2][0]).toMatch(/\/payments\/.+\/allocations$/);
    await unallocatePayment(PAY_ID, "alloc-1", "  wrong invoice ");
    expect(api.post.mock.calls[3][0]).toMatch(/\/allocations\/alloc-1\/unallocate$/);
    expect(api.post.mock.calls[3][1]).toEqual({ reason: "wrong invoice" });
    const result = await requestPaymentReversal(PAY_ID, "Cheque bounced");
    expect(api.post.mock.calls[4][0]).toMatch(/\/reversal$/);
    expect(result.message).toBe("Reversal submitted for approval.");
  });

  it("uploads documents as multipart with progress", async () => {
    api.post.mockImplementation((url, body, config) => {
      config.onUploadProgress({ loaded: 50, total: 100 });
      return Promise.resolve(ok(detail()));
    });
    const progress = vi.fn();
    await uploadPaymentDocument(PAY_ID, new File(["x"], "stmt.pdf", { type: "application/pdf" }), progress);
    const [url, body, config] = api.post.mock.calls[0];
    expect(url).toMatch(/\/documents$/);
    expect(body).toBeInstanceOf(FormData);
    expect(body.get("file").name).toBe("stmt.pdf");
    expect(config.headers["Content-Type"]).toBe("multipart/form-data");
    expect(progress).toHaveBeenCalledWith(50);
  });

  it("lists with status/clientId and reads configured currencies from the plain list endpoint", async () => {
    api.get.mockResolvedValueOnce(ok([summary()]));
    await listPayments({ status: "POSTED", clientId: CLIENT_ID });
    expect(api.get.mock.calls[0][1]).toEqual({ params: { status: "POSTED", clientId: CLIENT_ID, limit: 200 } });
    api.get.mockResolvedValueOnce({ data: [{ currencyCode: "usd", isActive: true }, { currencyCode: "INR", isActive: true }, { currencyCode: "EUR", isActive: false }] });
    expect(await getConfiguredCurrencyCodes()).toEqual(["INR", "USD"]);
  });

  it("validates allocations against outstanding balances and the available amount", () => {
    const lines = [
      { invoiceId: INV1, amountText: "18000", outstandingBalance: 18000 },
      { invoiceId: INV2, amountText: "5000", outstandingBalance: 4800 },
    ];
    const r = validateAllocations(lines, 30000);
    expect(r.lineErrors[INV2]).toMatch(/outstanding/);
    expect(r.error).toBeNull();
    const over = validateAllocations([{ invoiceId: INV1, amountText: "18000", outstandingBalance: 18000 }], 10000);
    expect(over.error).toMatch(/exceed/);
    expect(validateAllocations([{ invoiceId: INV1, amountText: "1.234", outstandingBalance: 18000 }], 10000).lineErrors[INV1]).toMatch(/2 decimals/);
    const partial = validateAllocations([{ invoiceId: INV1, amountText: "7000", outstandingBalance: 11800 }], 7000);
    expect(partial.remainingMinor).toBe(0);
  });

  it("validates the payment form like the backend (future dates, positive amount)", () => {
    const errors = validatePaymentForm({ clientId: "", amount: "0", currencyCode: "", paymentDate: "2999-01-01", paymentMethod: "" });
    expect(Object.keys(errors).sort()).toEqual(["amount", "clientId", "currencyCode", "paymentDate", "paymentMethod"]);
    expect(errors.paymentDate).toMatch(/future/);
  });

  it("derives actions from status, approval configuration and maker-checker", () => {
    const draft = detail();
    expect(paymentActions(draft, roles())).toMatchObject({ canPost: true, canSubmit: false, canEdit: true });
    const draftApproval = detail({ approvalRequired: true });
    expect(paymentActions(draftApproval, roles())).toMatchObject({ canPost: false, canSubmit: true });
    const pending = detail({ approvalRequired: true }, { status: "PENDING_APPROVAL" });
    expect(paymentActions(pending, roles({ isManager: true, isCurrentActor: (v) => v === "fe@paves.test" })).approveBlockedReason).toMatch(/another Finance Manager/);
    expect(paymentActions(pending, roles({ isManager: true })).approveBlockedReason).toBeNull();
    expect(paymentActions(pending, roles()).showApprove).toBe(false);
    const posted = detail({ reversals: [{ reversalId: "r1", status: "PENDING_APPROVAL", requestedBy: "fm@paves.test" }] }, { status: "POSTED", unappliedAmount: 100 });
    const a = paymentActions(posted, roles({ isManager: true, isCurrentActor: (v) => v === "fm@paves.test" }));
    expect(a).toMatchObject({ canReverse: false, canAllocate: true, showReversalDecision: true });
    expect(a.reversalBlockedReason).toMatch(/requested this reversal/);
  });

  it("formats money with the currency code and never turns a missing amount into zero", () => {
    expect(formatMoney(11800, "inr")).toBe("INR 11,800.00");
    expect(formatMoney(null, "INR")).toBe("—");
  });

  it("keeps backend 409 duplicate-reference messages", () => {
    const msg = getErrorMessage({ response: { status: 409, data: { message: "A payment with transaction reference UTR-1 is already recorded for this client." } } });
    expect(msg).toMatch(/already recorded/);
  });
});

/* ------------------------------------------------------------------ */
describe("Payment confirmation verification", () => {
  const confirmation = {
    paymentConfirmationId: CONF_ID,
    invoiceId: INV1,
    invoiceNumber: "INV-1",
    clientId: CLIENT_ID,
    reportedAmount: 18000,
    reportedCurrency: "INR",
    reportedPaymentDate: "2026-11-19",
    transactionReference: "UTR-CLIENT",
    receiptCount: 1,
    evidenceMissing: false,
    status: "PENDING_VERIFICATION",
    createdAt: "2026-11-20T09:00:00",
  };
  const confDetail = (over = {}) => ({
    confirmation,
    paymentMethod: "BANK_TRANSFER",
    bankReference: null,
    clientRemarks: null,
    invoice: { invoiceId: INV1, invoiceNumber: "INV-1", clientName: "Acme Ltd", currencyCode: "INR", grandTotal: 18000 },
    email: { incomingEmailId: EMAIL_ID },
    receipts: [],
    missingInformation: ["No transaction reference / UTR."],
    paymentId: null,
    ...over,
  });

  beforeEach(() => {
    api.get.mockImplementation((url) => {
      if (url.endsWith("/api/currency/active")) return Promise.resolve({ data: [{ currencyCode: "INR", isActive: true }] });
      if (url.endsWith("/api/v1/payment-confirmations")) return Promise.resolve(ok([confirmation]));
      if (url.includes("/api/v1/payment-confirmations/")) return Promise.resolve(ok(confDetail()));
      if (url.includes("/incoming-emails/")) return Promise.resolve(ok({ incomingEmailId: EMAIL_ID, bodyText: "Paid.", attachments: [] }));
      return Promise.resolve(ok([]));
    });
  });

  const open = () => renderAt(`/ar/pc?id=${CONF_ID}`, "/ar/pc", <PaymentConfirmations />);

  it("requires the bank check, previews reported vs verified, verifies once and opens the draft payment", async () => {
    let resolve;
    api.post.mockImplementation(() => new Promise((r) => (resolve = r)));
    open();
    expect(await screen.findByText("No transaction reference / UTR.")).toBeInTheDocument();
    const verifyBtn = await screen.findByRole("button", { name: /Verify Payment/ });
    await waitFor(() => expect(screen.getByRole("option", { name: "INR" })).toBeInTheDocument());

    fireEvent.click(verifyBtn);
    expect(await screen.findByText(/checked these values against the bank statement/)).toBeInTheDocument();
    expect(api.post).not.toHaveBeenCalled();

    // The client's figures are only a starting point: Finance enters what the bank shows.
    const amount = screen.getByDisplayValue("18000.00");
    fireEvent.change(amount, { target: { value: "17500" } });
    expect(screen.getByText(/differs from what the client reported/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("checkbox", { name: /checked these values/ }));
    fireEvent.click(verifyBtn);

    const dialog = await screen.findByRole("dialog", { name: "Verify payment" });
    expect(within(dialog).getByText("INR 18,000.00")).toBeInTheDocument();
    expect(within(dialog).getByText("INR 17,500.00")).toBeInTheDocument();
    const confirm = within(dialog).getByRole("button", { name: /Verify and Record Draft/ });
    fireEvent.click(confirm);
    fireEvent.click(confirm);
    expect(api.post).toHaveBeenCalledTimes(1);
    expect(api.post.mock.calls[0][1].amount).toBe(17500);
    resolve(ok(detail()));
    await waitFor(() => expect(screen.getByTestId("location")).toHaveTextContent(`/account-receivable/payment-tracking/${PAY_ID}`));
  });

  it("requires a reason to reject a confirmation", async () => {
    api.post.mockResolvedValue(ok(confDetail({ confirmation: { ...confirmation, status: "REJECTED" }, rejectionReason: "No credit found", rejectedBy: "fe@paves.test", rejectedAt: "2026-11-21T10:00:00" })));
    open();
    fireEvent.click(await screen.findByRole("button", { name: /Reject Confirmation/ }));
    const dialog = await screen.findByRole("dialog", { name: "Reject payment confirmation" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Reject Confirmation" }));
    expect(await within(dialog).findByText("Rejection reason is required.")).toBeInTheDocument();
    expect(api.post).not.toHaveBeenCalled();
    fireEvent.change(within(dialog).getByRole("textbox"), { target: { value: "No credit found" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Reject Confirmation" }));
    await waitFor(() => expect(api.post).toHaveBeenCalledTimes(1));
    expect(api.post.mock.calls[0][1]).toEqual({ reason: "No credit found" });
    expect(await screen.findByText("No credit found")).toBeInTheDocument();
  });
});

/* ------------------------------------------------------------------ */
describe("Payment detail", () => {
  const mockGet = (paymentDetail) => {
    api.get.mockImplementation((url) => {
      if (url.includes("/eligible-invoices")) return Promise.resolve(ok(eligible));
      if (url.includes("/balance")) return Promise.resolve(ok({ invoiceId: INV1, invoiceNumber: "INV-1", currencyCode: "INR", invoiceAmount: 18000, postedAllocatedAmount: 18000, outstandingBalance: 0, paymentStatus: "PAID", allocations: [] }));
      if (url.match(/\/api\/v1\/payments\/[^/]+$/)) return Promise.resolve(ok(paymentDetail));
      return Promise.resolve(ok([]));
    });
  };
  const open = () => renderAt(`/pt/${PAY_ID}`, "/pt/:paymentId", <PaymentDetail />);

  it("posts a draft directly when approval is not configured, splitting one payment across invoices with validation", async () => {
    mockGet(detail());
    let resolve;
    api.post.mockImplementation(() => new Promise((r) => (resolve = r)));
    open();
    expect(await screen.findByText(/Payment approval is not configured/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Submit for Approval/ })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Post Payment/ }));

    const dialog = await screen.findByRole("dialog", { name: "Post Payment" });
    fireEvent.click(await within(dialog).findByRole("checkbox", { name: "Select invoice INV-1" }));
    expect(within(dialog).getByLabelText("Allocation amount for INV-1")).toHaveValue("18000.00");
    fireEvent.click(within(dialog).getByRole("checkbox", { name: "Select invoice INV-2" }));
    // Filled with the smaller of its outstanding balance and what is left.
    const inv2 = within(dialog).getByLabelText("Allocation amount for INV-2");
    expect(inv2).toHaveValue("4800.00");

    fireEvent.change(inv2, { target: { value: "5000" } });
    expect(within(dialog).getByText("More than the invoice's outstanding balance.")).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: /Review and Post/ })).toBeDisabled();
    fireEvent.change(inv2, { target: { value: "4800" } });
    expect(within(dialog).getByText("INR 7,200.00")).toBeInTheDocument(); // remains unapplied

    fireEvent.click(within(dialog).getByRole("button", { name: /Review and Post/ }));
    const confirm = within(dialog).getByRole("button", { name: /Confirm and Post/ });
    fireEvent.click(confirm);
    fireEvent.click(confirm);
    expect(api.post).toHaveBeenCalledTimes(1);
    const [url, body] = api.post.mock.calls[0];
    expect(url).toMatch(/\/post$/);
    expect(body.allocations).toEqual([
      { invoiceId: INV1, amount: 18000 },
      { invoiceId: INV2, amount: 4800 },
    ]);
    expect(body.idempotencyKey).toBeTruthy();
    resolve(ok(detail({}, { status: "POSTED", allocatedAmount: 22800, unappliedAmount: 7200, applicationState: "PARTIALLY_APPLIED" })));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Post Payment" })).not.toBeInTheDocument());
    expect(screen.getAllByText("Partially Applied").length).toBeGreaterThan(0);
  });

  it("shows the backend's refusal (e.g. currency mismatch) inside the dialog", async () => {
    mockGet(detail());
    api.post.mockRejectedValue({ response: { status: 400, data: { success: false, message: "Invoice INV-1 is in USD; the payment is in INR." } } });
    open();
    fireEvent.click(await screen.findByRole("button", { name: /Post Payment/ }));
    const dialog = await screen.findByRole("dialog", { name: "Post Payment" });
    fireEvent.click(await within(dialog).findByRole("checkbox", { name: "Select invoice INV-1" }));
    fireEvent.click(within(dialog).getByRole("button", { name: /Review and Post/ }));
    fireEvent.click(within(dialog).getByRole("button", { name: /Confirm and Post/ }));
    expect(await within(dialog).findByText("Invoice INV-1 is in USD; the payment is in INR.")).toBeInTheDocument();
  });

  it("disables approval for the Finance Manager who recorded the payment, and lets another approve", async () => {
    auth.roles = ["Finance_Manager"];
    auth.user = { user_id: "9", email: "fe@paves.test", name: "Same Person" };
    mockGet(detail({ approvalRequired: true }, { status: "PENDING_APPROVAL" }));
    const { unmount } = open();
    const btn = await screen.findByRole("button", { name: /Approve Payment/ });
    expect(btn).toBeDisabled();
    expect(screen.getByText(/another Finance Manager must approve/)).toBeInTheDocument();
    unmount();

    auth.user = { user_id: "10", email: "fm@paves.test", name: "Other Manager" };
    api.post.mockResolvedValue(ok(detail({ approvalRequired: true, approvedBy: "fm@paves.test", approvedAt: "2026-11-21T10:00:00" }, { status: "APPROVED" })));
    open();
    fireEvent.click(await screen.findByRole("button", { name: /Approve Payment/ }));
    const dialog = await screen.findByRole("dialog", { name: "Approve payment" });
    fireEvent.change(within(dialog).getByRole("textbox"), { target: { value: "Checked" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Approve" }));
    await waitFor(() => expect(api.post).toHaveBeenCalledTimes(1));
    expect(api.post.mock.calls[0][0]).toMatch(/\/approve$/);
    expect(api.post.mock.calls[0][1]).toEqual({ comment: "Checked" });
  });

  it("unallocates with a mandatory reason and reverses a posted payment, refreshing invoice balances", async () => {
    const allocation = { allocationId: "al1", paymentId: PAY_ID, invoiceId: INV1, invoiceNumber: "INV-1", amount: 18000, status: "ACTIVE", allocatedBy: "fe@paves.test", allocatedAt: "2026-11-21T10:00:00" };
    mockGet(detail({}, { status: "POSTED", allocatedAmount: 18000, unappliedAmount: 12000, applicationState: "PARTIALLY_APPLIED" }));
    api.get.mockImplementation(((orig) => (url) => (url.match(/\/payments\/[^/]+$/) ? Promise.resolve(ok(detail({ allocations: [allocation] }, { status: "POSTED", allocatedAmount: 18000, unappliedAmount: 12000 }))) : orig(url)))(api.get.getMockImplementation()));
    api.post.mockResolvedValue(ok(detail({ allocations: [{ ...allocation, status: "UNALLOCATED", unallocationReason: "Wrong invoice" }] }, { status: "POSTED", allocatedAmount: 0, unappliedAmount: 30000 })));
    open();
    expect(await screen.findByText("INR 12,000.00 is unapplied (on account). Allocate it to outstanding invoices of this customer, or keep it as excess payment.", { exact: false })).toBeInTheDocument();
    const balanceCalls = () => api.get.mock.calls.filter(([u]) => u.includes("/balance")).length;
    await waitFor(() => expect(balanceCalls()).toBe(1));

    fireEvent.click(screen.getByRole("button", { name: "Unallocate" }));
    const dialog = await screen.findByRole("dialog", { name: "Unallocate" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Unallocate" }));
    expect(await within(dialog).findByText("Reason is required.")).toBeInTheDocument();
    fireEvent.change(within(dialog).getByRole("textbox"), { target: { value: "Wrong invoice" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Unallocate" }));
    await waitFor(() => expect(api.post).toHaveBeenCalledTimes(1));
    expect(api.post.mock.calls[0][1]).toEqual({ reason: "Wrong invoice" });
    await waitFor(() => expect(balanceCalls()).toBe(2));
    expect(await screen.findByText("Unallocated")).toBeInTheDocument();
  });

  it("explains a configured reversal approval and blocks the requester from deciding it", async () => {
    auth.roles = ["Finance_Manager"];
    auth.user = { user_id: "9", email: "fm@paves.test", name: "FM" };
    mockGet(
      detail(
        { reversalApprovalRequired: true, reversals: [{ reversalId: "r1", status: "PENDING_APPROVAL", reason: "Bounced", requestedBy: "fm@paves.test", requestedAt: "2026-11-22T10:00:00" }] },
        { status: "POSTED", unappliedAmount: 30000 }
      )
    );
    open();
    expect(await screen.findByText(/Reversals need Finance Manager approval/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Reverse Payment/ })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Approve Reversal/ })).toBeDisabled();
    expect(screen.getAllByText(/You requested this reversal/).length).toBeGreaterThan(0);
  });
});

/* ------------------------------------------------------------------ */
describe("Manual payment recording", () => {
  beforeEach(() => {
    api.get.mockImplementation((url) => {
      if (url.endsWith("/api/currency/active")) return Promise.resolve({ data: [{ currencyCode: "INR", isActive: true }] });
      if (url.endsWith("/api/billing-configurations/clients")) return Promise.resolve(ok([{ clientId: CLIENT_ID, clientName: "Acme Ltd" }]));
      return Promise.resolve(ok([]));
    });
  });

  it("validates, sends PaymentRequest with an idempotency key, and shows a duplicate-reference refusal", async () => {
    api.post.mockRejectedValueOnce({ response: { status: 409, data: { success: false, message: "A payment with transaction reference UTR-9 is already recorded for this client." } } });
    renderAt("/pt/new", "/pt/new", <PaymentRecord />);
    const customer = await screen.findByRole("combobox", { name: "Customer" });
    await waitFor(() => expect(within(customer).getByRole("option", { name: "Acme Ltd" })).toBeInTheDocument());
    fireEvent.click(screen.getByRole("button", { name: /Record Draft Payment/ }));
    expect(await screen.findByText("Select the customer.")).toBeInTheDocument();
    expect(api.post).not.toHaveBeenCalled();

    fireEvent.change(customer, { target: { value: CLIENT_ID } });
    fireEvent.change(screen.getByPlaceholderText("0.00"), { target: { value: "10000" } });
    const selects = screen.getAllByRole("combobox");
    fireEvent.change(selects.find((s) => within(s).queryByRole("option", { name: "INR" })), { target: { value: "INR" } });
    fireEvent.change(selects.find((s) => within(s).queryByRole("option", { name: "Bank Transfer" })), { target: { value: "BANK_TRANSFER" } });
    const dateInputs = document.querySelectorAll('input[type="date"]');
    fireEvent.change(dateInputs[0], { target: { value: "2026-11-20" } });
    fireEvent.change(screen.getByLabelText(/Transaction reference/), { target: { value: "UTR-9" } });
    fireEvent.click(screen.getByRole("button", { name: /Record Draft Payment/ }));

    expect(await screen.findByText(/already recorded for this client/)).toBeInTheDocument();
    const body = api.post.mock.calls[0][1];
    expect(body).toMatchObject({ clientId: CLIENT_ID, amount: 10000, currencyCode: "INR", paymentDate: "2026-11-20", paymentMethod: "BANK_TRANSFER", transactionReference: "UTR-9" });
    expect(body.idempotencyKey).toBeTruthy();
  });
});

/* ------------------------------------------------------------------ */
describe("Payment Tracking dashboard", () => {
  it("shows backend counts and unapplied cash per currency without combining currencies", async () => {
    api.get.mockImplementation((url, config) => {
      const status = config?.params?.status;
      if (url.endsWith("/api/v1/payment-confirmations")) return Promise.resolve(ok([{ paymentConfirmationId: CONF_ID }]));
      // Phase 7: the tile shows the backend's totals per currency over every customer, not a client-side sum.
      if (url.endsWith("/api/v1/payments/unapplied")) {
        return Promise.resolve(
          ok({
            payments: { content: [], page: 0, size: 1, totalElements: 2, totalPages: 2, first: true, last: false },
            totalsByCurrency: [
              { currency: "INR", paymentCount: 1, unappliedAmount: 1000 },
              { currency: "USD", paymentCount: 1, unappliedAmount: 250.5 },
            ],
          })
        );
      }
      if (url.endsWith("/api/v1/payments") && status === "POSTED") {
        return Promise.resolve(
          ok([
            summary({ status: "POSTED", unappliedAmount: 1000, currencyCode: "INR" }),
            summary({ paymentId: "p2", status: "POSTED", unappliedAmount: 250.5, currencyCode: "USD" }),
            summary({ paymentId: "p3", status: "POSTED", unappliedAmount: 0, currencyCode: "INR" }),
          ])
        );
      }
      if (url.endsWith("/api/v1/payments") && status === "DRAFT") return Promise.resolve(ok([summary(), summary({ paymentId: "p4" })]));
      if (url.endsWith("/api/v1/payments")) return Promise.resolve(ok([]));
      if (url.endsWith("/api/billing-configurations/clients")) return Promise.resolve(ok([]));
      return Promise.resolve(ok([]));
    });
    renderAt("/pt", "/pt", <PaymentTracking />);
    expect(await screen.findByText("INR 1,000.00")).toBeInTheDocument();
    expect(screen.getByText("USD 250.50")).toBeInTheDocument();
    expect(screen.getByText("2 posted payments · all customers")).toBeInTheDocument();
    expect(api.get).toHaveBeenCalledWith(expect.stringMatching(/\/payments\/unapplied$/), expect.objectContaining({ params: { page: 0, size: 1 } }));
    const draftTile = screen.getByText("Draft Payments").closest("div.relative");
    expect(within(draftTile).getByText("2")).toBeInTheDocument();
  });
});

/* ------------------------------------------------------------------ */
describe("Invoice payment balance", () => {
  it("shows the backend balance and status, and the backend's message for an unsent invoice", async () => {
    api.get.mockResolvedValueOnce(
      ok({
        invoiceId: INV1,
        invoiceNumber: "INV-1",
        clientName: "Acme Ltd",
        currencyCode: "INR",
        invoiceAmount: 11800,
        postedAllocatedAmount: 7000,
        outstandingBalance: 4800,
        paymentStatus: "PARTIALLY_PAID",
        allocations: [{ allocationId: "a1", paymentId: PAY_ID, invoiceId: INV1, amount: 7000, status: "ACTIVE", allocatedBy: "fe@paves.test", allocatedAt: "2026-11-21T10:00:00" }],
      })
    );
    const { unmount } = render(
      <MemoryRouter>
        <InvoicePaymentBalance invoiceId={INV1} />
      </MemoryRouter>
    );
    expect(await screen.findByText("INR 4,800.00")).toBeInTheDocument();
    expect(screen.getByText("Partially Paid")).toBeInTheDocument();
    unmount();

    api.get.mockRejectedValueOnce({ response: { status: 400, data: { success: false, message: "Invoice INV-1 has not been sent to the client, so it has no balance yet." } } });
    render(
      <MemoryRouter>
        <InvoicePaymentBalance invoiceId={INV1} />
      </MemoryRouter>
    );
    expect(await screen.findByText(/has not been sent to the client/)).toBeInTheDocument();
  });

  it("is hidden for non-finance roles", () => {
    auth.roles = ["Super_Admin"];
    const { container } = render(
      <MemoryRouter>
        <InvoicePaymentBalance invoiceId={INV1} />
      </MemoryRouter>
    );
    expect(container).toBeEmptyDOMElement();
    expect(api.get).not.toHaveBeenCalled();
  });
});

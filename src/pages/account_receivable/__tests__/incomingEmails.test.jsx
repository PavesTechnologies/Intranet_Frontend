import { describe, it, expect, vi, beforeEach } from "vitest";
import React from "react";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";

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
import { showStatusToast } from "../../../components/toastfy/toast";
import {
  listIncomingEmails,
  reviewIncomingEmail,
  sendCustomerIssueResponse,
  uploadCustomerIssueDocument,
  assignCustomerIssue,
  closeCustomerIssue,
  fetchEmailAttachment,
  getErrorMessage,
  countBy,
  LIST_LIMIT,
} from "../services/incomingEmailService";
import { MailboxStatusPanel } from "../components/inbox/InboxUI";
import IncomingEmails from "../pages/IncomingEmails";
import PaymentConfirmations from "../pages/PaymentConfirmations";
import CustomerIssueDetail from "../pages/CustomerIssueDetail";
import { getArSubmenu } from "../../../config/navigationMenus";

const ok = (data, message = "OK") => ({ data: { success: true, message, data } });

const EMAIL_ID = "11111111-1111-4111-8111-111111111111";
const INVOICE_ID = "22222222-2222-4222-8222-222222222222";
const ISSUE_ID = "33333333-3333-4333-8333-333333333333";

const emailSummary = (over = {}) => ({
  incomingEmailId: EMAIL_ID,
  fromAddress: "ap@acme.test",
  fromName: "Acme AP",
  subject: "Re: Invoice INV-001",
  receivedAt: "2026-11-27T10:00:00",
  processingStatus: "MANUAL_REVIEW",
  classification: "UNCLASSIFIED",
  matchOutcome: "AMBIGUOUS_MATCH",
  matchedInvoiceId: null,
  matchedInvoiceNumber: null,
  acceptedAttachmentCount: 1,
  ...over,
});

const emailDetail = (over = {}) => ({
  ...emailSummary(),
  toAddresses: "ar@paves.test",
  ccAddresses: null,
  bodyText: "<script>alert('x')</script> We have a question about the invoice.",
  hasHtmlBody: true,
  bodyTruncated: false,
  ignoreReason: null,
  matchDetail: "Two invoices match the subject.",
  classificationReason: "No rule matched.",
  classifiedBy: null,
  processingAttempts: 1,
  processingError: null,
  processedAt: "2026-11-27T10:01:00",
  invoice: null,
  attachments: [{ attachmentId: "a1", fileName: "receipt.pdf", contentType: "application/pdf", sizeBytes: 2048, accepted: true, rejectionReason: null, inline: false }],
  paymentConfirmationId: null,
  customerIssueId: null,
  ...over,
});

const mailboxStatus = {
  enabled: true,
  configured: true,
  folder: "INBOX",
  lastSyncStartedAt: "2026-11-27T10:00:00",
  lastSuccessfulSyncAt: "2026-11-27T10:00:05",
  lastErrorAt: null,
  lastError: null,
  countsByStatus: { RECEIVED: 0, PROCESSING: 0, PROCESSED: 5, MANUAL_REVIEW: 2, FAILED: 1, IGNORED: 4 },
};

beforeEach(() => {
  vi.clearAllMocks();
  auth.user = { user_id: "7", email: "fe@paves.test", name: "Finance Exec" };
  auth.roles = ["Finance_Executive"];
});

/* ------------------------------------------------------------------ */
describe("incoming email service", () => {
  it("lists with the backend filter params and the 200-row limit", async () => {
    api.get.mockResolvedValueOnce(ok([emailSummary()]));
    await listIncomingEmails({ status: "MANUAL_REVIEW" });
    expect(api.get.mock.calls[0][0]).toMatch(/\/api\/v1\/incoming-emails$/);
    expect(api.get.mock.calls[0][1]).toEqual({ params: { status: "MANUAL_REVIEW", includeIgnored: false, limit: LIST_LIMIT } });
  });

  it("sends the exact ReviewRequest, and clears invoice/classification when dismissing", async () => {
    api.put.mockResolvedValue(ok(emailDetail()));
    await reviewIncomingEmail(EMAIL_ID, { classification: "PAYMENT_COMPLETED", invoiceId: INVOICE_ID, note: "  ok  " });
    expect(api.put.mock.calls[0][1]).toEqual({ classification: "PAYMENT_COMPLETED", invoiceId: INVOICE_ID, dismiss: false, note: "ok" });
    await reviewIncomingEmail(EMAIL_ID, { classification: "PAYMENT_COMPLETED", invoiceId: INVOICE_ID, dismiss: true });
    expect(api.put.mock.calls[1][1]).toEqual({ classification: null, invoiceId: null, dismiss: true, note: null });
  });

  it("reports a failed resolution send (HTTP 200, success:false) without throwing", async () => {
    api.post.mockResolvedValueOnce({
      data: {
        success: false,
        message: "The resolution could not be sent; it can be sent again.",
        data: { issue: { customerIssueId: ISSUE_ID, resolutionStatus: "DELIVERY_FAILED", status: "RESOLVED" }, history: [] },
      },
    });
    const result = await sendCustomerIssueResponse(ISSUE_ID);
    expect(result.sent).toBe(false);
    expect(result.detail.issue.resolutionStatus).toBe("DELIVERY_FAILED");
  });

  it("uploads multipart with includeInResponse as a request parameter", async () => {
    api.post.mockResolvedValueOnce(ok({ issue: { customerIssueId: ISSUE_ID } }));
    const file = new File(["x"], "gst.pdf", { type: "application/pdf" });
    await uploadCustomerIssueDocument(ISSUE_ID, file, true);
    const [url, body, config] = api.post.mock.calls[0];
    expect(url).toContain(`/customer-issues/${ISSUE_ID}/documents`);
    expect(body).toBeInstanceOf(FormData);
    expect(body.get("file").name).toBe("gst.pdf");
    expect(config.params).toEqual({ includeInResponse: true });
  });

  it("sends AssignRequest and CloseRequest bodies", async () => {
    api.put.mockResolvedValueOnce(ok({ issue: {} }));
    await assignCustomerIssue(ISSUE_ID, { assigneeUserId: "7", assigneeName: " Finance Exec ", note: "" });
    expect(api.put.mock.calls[0][1]).toEqual({ assigneeUserId: 7, assigneeName: "Finance Exec", note: null });
    api.post.mockResolvedValueOnce(ok({ issue: {} }));
    await closeCustomerIssue(ISSUE_ID, "Resolved and sent.");
    expect(api.post.mock.calls[0][1]).toEqual({ note: "Resolved and sent." });
  });

  it("downloads attachments through the authenticated client as a blob", async () => {
    api.get.mockResolvedValueOnce({
      data: new Blob(["%PDF"], { type: "application/pdf" }),
      headers: { "content-type": "application/pdf", "content-disposition": 'attachment; filename="receipt.pdf"' },
    });
    const file = await fetchEmailAttachment(EMAIL_ID, { attachmentId: "a1", fileName: "x" });
    expect(api.get.mock.calls[0]).toEqual([expect.stringContaining(`/incoming-emails/${EMAIL_ID}/attachments/a1`), { responseType: "blob" }]);
    expect(file).toMatchObject({ fileName: "receipt.pdf", contentType: "application/pdf" });
  });

  it("keeps the maker-checker refusal message and hides other 403 details", () => {
    const makerChecker = { response: { status: 403, data: { message: "You submitted this resolution for approval, so it must be approved by another authorized user." } } };
    expect(getErrorMessage(makerChecker)).toMatch(/approved by another/);
    expect(getErrorMessage({ response: { status: 403, data: { message: "Access Denied" } } })).toMatch(/do not have permission/);
  });

  it("counts only from a complete list", () => {
    expect(countBy([{ s: "A" }, { s: "A" }, { s: "B" }], (r) => r.s)).toEqual({ complete: true, counts: { A: 2, B: 1 }, total: 3 });
    expect(countBy(Array.from({ length: LIST_LIMIT }, () => ({ s: "A" })), (r) => r.s).complete).toBe(false);
  });
});

/* ------------------------------------------------------------------ */
describe("MailboxStatusPanel", () => {
  it("shows the connection test result and syncs once per click burst, then refreshes", async () => {
    let resolveSync;
    api.post.mockImplementation((url) => {
      if (url.endsWith("/mailbox/test-connection")) return Promise.resolve(ok({ connected: false, messageCount: null, error: "Authentication failed" }));
      return new Promise((r) => (resolveSync = r));
    });
    const onSynced = vi.fn();
    render(<MailboxStatusPanel status={mailboxStatus} loading={false} error={null} onReload={vi.fn()} onSynced={onSynced} />);

    expect(screen.getByText("Connected")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /test mailbox connection/i }));
    expect(await screen.findByText(/Could not connect to the mailbox: Authentication failed/)).toBeInTheDocument();

    const sync = screen.getByRole("button", { name: /sync inbox/i });
    fireEvent.click(sync);
    fireEvent.click(sync);
    await waitFor(() => expect(api.post.mock.calls.filter(([u]) => u.endsWith("/mailbox/sync"))).toHaveLength(1));
    resolveSync(ok({ ran: true, message: "Mailbox synchronized.", stored: 2, processed: 2, failed: 0 }));
    expect(await screen.findByText(/Mailbox synchronized\. \(2 stored · 2 processed · 0 failed\)/)).toBeInTheDocument();
    expect(onSynced).toHaveBeenCalledTimes(1);
  });
});

/* ------------------------------------------------------------------ */
describe("Incoming Client Emails screen", () => {
  const setup = (initial = "/ar/incoming") => {
    api.get.mockImplementation((url, config) => {
      if (url.endsWith("/mailbox/status")) return Promise.resolve(ok(mailboxStatus));
      if (url.endsWith("/api/v1/incoming-emails")) {
        if (config?.params?.status === "MANUAL_REVIEW") return Promise.resolve(ok([emailSummary()]));
        return Promise.resolve(
          ok([
            emailSummary(),
            emailSummary({ incomingEmailId: "e2", fromName: "Globex", fromAddress: "pay@globex.test", subject: "Paid INV-002", classification: "PAYMENT_COMPLETED", processingStatus: "PROCESSED", matchOutcome: "EXACT_MATCH", matchedInvoiceNumber: "INV-002" }),
          ])
        );
      }
      if (url.endsWith(`/incoming-emails/${EMAIL_ID}`)) return Promise.resolve(ok(emailDetail()));
      if (url.endsWith("/api/v1/invoices")) {
        return Promise.resolve(ok([{ invoiceId: INVOICE_ID, invoiceNumber: "INV-001", clientName: "Acme", status: "SENT", grandTotal: 1000, currencyCode: "USD" }]));
      }
      return Promise.resolve(ok([]));
    });
    return render(
      <MemoryRouter initialEntries={[initial]}>
        <Routes>
          <Route path="/ar/incoming" element={<IncomingEmails />} />
        </Routes>
      </MemoryRouter>
    );
  };

  it("lists replies with backend counts, filters on the server and searches locally", async () => {
    setup();
    expect(await screen.findByText("Globex")).toBeInTheDocument();
    // Total = all statuses except IGNORED (0+0+5+2+1).
    expect(await screen.findByText("8")).toBeInTheDocument();

    fireEvent.change(screen.getByPlaceholderText(/search sender, invoice or subject/i), { target: { value: "INV-002" } });
    await waitFor(() => expect(screen.queryByText("Acme AP")).not.toBeInTheDocument());
    expect(screen.getByText("Globex")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("tab", { name: /manual review/i }));
    await waitFor(() =>
      expect(api.get.mock.calls.some(([u, c]) => u.endsWith("/api/v1/incoming-emails") && c?.params?.status === "MANUAL_REVIEW")).toBe(true)
    );
  });

  it("opens an email, renders its body as text, and links it to an invoice only after confirmation", async () => {
    api.put.mockResolvedValueOnce(ok(emailDetail({ processingStatus: "PROCESSED", classification: "PAYMENT_NOT_COMPLETED", customerIssueId: ISSUE_ID })));
    setup(`/ar/incoming?id=${EMAIL_ID}`);

    const panel = await screen.findByRole("dialog", { name: /Re: Invoice INV-001/ });
    // Untrusted content stays text.
    expect(within(panel).getByText(/<script>alert\('x'\)<\/script> We have a question/)).toBeInTheDocument();
    expect(document.querySelector("script[src], script:not([type])")).toBeNull();
    expect(within(panel).getByText(/HTML version is not displayed/)).toBeInTheDocument();

    // Must choose the classification and an invoice from the backend list.
    fireEvent.click(within(panel).getByRole("button", { name: /confirm invoice & classification/i }));
    expect(within(panel).getByRole("alert")).toHaveTextContent(/payment as completed or not completed/i);
    fireEvent.click(within(panel).getByLabelText("Payment Not Completed"));
    fireEvent.click(within(panel).getByRole("button", { name: /confirm invoice & classification/i }));
    expect(within(panel).getByRole("alert")).toHaveTextContent(/select the invoice/i);

    fireEvent.click(await within(panel).findByRole("option", { name: /INV-001/ }));
    fireEvent.click(within(panel).getByRole("button", { name: /confirm invoice & classification/i }));
    expect(api.put).not.toHaveBeenCalled();
    fireEvent.click(await screen.findByRole("button", { name: /link and create record/i }));

    await waitFor(() => expect(api.put).toHaveBeenCalledTimes(1));
    expect(api.put.mock.calls[0][1]).toEqual({ classification: "PAYMENT_NOT_COMPLETED", invoiceId: INVOICE_ID, dismiss: false, note: null });
    expect(showStatusToast).toHaveBeenCalledWith("Email linked; customer issue created.", "success");
  });
});

/* ------------------------------------------------------------------ */
describe("Payment Confirmations screen", () => {
  it("offers bank verification (never mark-as-paid) and flags a missing receipt", async () => {
    const confirmation = {
      paymentConfirmationId: "44444444-4444-4444-8444-444444444444",
      invoiceId: INVOICE_ID,
      invoiceNumber: "INV-001",
      clientId: "c1",
      reportedAmount: 1000,
      reportedCurrency: "USD",
      reportedPaymentDate: "2026-11-25",
      transactionReference: "UTR123",
      receiptCount: 0,
      evidenceMissing: true,
      status: "PENDING_VERIFICATION",
      createdAt: "2026-11-27T10:00:00",
    };
    api.get.mockImplementation((url) => {
      if (url.endsWith("/api/v1/payment-confirmations")) return Promise.resolve(ok([confirmation]));
      if (url.includes("/api/v1/payment-confirmations/")) {
        return Promise.resolve(
          ok({ confirmation, paymentMethod: "NEFT", bankReference: null, clientRemarks: null, invoice: { invoiceId: INVOICE_ID, invoiceNumber: "INV-001", clientName: "Acme", currencyCode: "USD", grandTotal: 1000 }, email: emailSummary(), receipts: [] })
        );
      }
      if (url.endsWith(`/incoming-emails/${EMAIL_ID}`)) return Promise.resolve(ok(emailDetail()));
      return Promise.resolve(ok([]));
    });
    render(
      <MemoryRouter initialEntries={[`/ar/pc?id=${confirmation.paymentConfirmationId}`]}>
        <Routes>
          <Route path="/ar/pc" element={<PaymentConfirmations />} />
        </Routes>
      </MemoryRouter>
    );
    expect(await screen.findByText("UTR123", { selector: "span" })).toBeInTheDocument();
    expect(await screen.findByText(/No payment receipt was attached/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /approve|mark as paid|post/i })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Verify Payment/ })).toBeInTheDocument();
  });
});

/* ------------------------------------------------------------------ */
describe("Customer issue workflow", () => {
  const issueDetail = (over = {}, issueOver = {}) => ({
    issue: {
      customerIssueId: ISSUE_ID,
      invoiceId: INVOICE_ID,
      invoiceNumber: "INV-001",
      clientId: "c1",
      category: "TAX_DETAILS",
      priority: "MEDIUM",
      status: "RESOLVED",
      resolutionStatus: "RESOLUTION_DRAFT",
      assignedToUserId: 7,
      assignedToName: "Finance Exec",
      createdAt: "2026-11-27T10:00:00",
      updatedAt: "2026-11-27T11:00:00",
      ...issueOver,
    },
    reportedReason: "GST number missing.",
    resolutionText: "GST details clarified.",
    resolutionRecordedBy: "fe@paves.test",
    resolutionRecordedAt: "2026-11-27T11:00:00",
    approvalRequired: true,
    invoice: { invoiceId: INVOICE_ID, invoiceNumber: "INV-001", clientName: "Acme", currencyCode: "USD", grandTotal: 1000 },
    email: emailSummary({ processingStatus: "PROCESSED", classification: "PAYMENT_NOT_COMPLETED" }),
    clientAttachments: [],
    documents: [{ documentId: "d1", fileName: "gst.pdf", contentType: "application/pdf", sizeBytes: 100, includeInResponse: true, uploadedBy: "fe@paves.test", createdAt: "2026-11-27T10:30:00" }],
    history: [{ eventType: "NOTE_ADDED", note: "Checked the GST master.", actorName: "fe@paves.test", occurredAt: "2026-11-27T10:20:00" }],
    responseAttempts: 0,
    ...over,
  });

  const renderIssue = (detail) => {
    api.get.mockImplementation((url) => {
      if (url.endsWith(`/customer-issues/${ISSUE_ID}`)) return Promise.resolve(ok(detail));
      if (url.endsWith(`/incoming-emails/${EMAIL_ID}`)) return Promise.resolve(ok(emailDetail()));
      return Promise.resolve(ok([]));
    });
    return render(
      <MemoryRouter initialEntries={[`/ar/issues/${ISSUE_ID}`]}>
        <Routes>
          <Route path="/ar/issues/:issueId" element={<CustomerIssueDetail />} />
        </Routes>
      </MemoryRouter>
    );
  };

  it("shows approval only to a Finance Manager, and not for their own resolution", async () => {
    renderIssue(issueDetail());
    expect(await screen.findByText(/Awaiting Finance Manager approval/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /approve resolution/i })).not.toBeInTheDocument();
    // Internal notes have their own section, apart from the client-facing resolution.
    const notes = screen.getByText(/Visible to Finance only/).closest("section");
    expect(within(notes).getByText("Checked the GST master.")).toBeInTheDocument();
  });

  it("lets a different Finance Manager approve", async () => {
    auth.user = { user_id: "9", email: "fm@paves.test", name: "Finance Manager" };
    auth.roles = ["Finance_Manager"];
    api.post.mockResolvedValueOnce(ok(issueDetail({ resolutionApprovedBy: "fm@paves.test", resolutionApprovedAt: "2026-11-27T12:00:00" }, { resolutionStatus: "RESOLUTION_APPROVED" })));
    renderIssue(issueDetail());
    fireEvent.click(await screen.findByRole("button", { name: /approve resolution/i }));
    fireEvent.click(await screen.findByRole("button", { name: /^approve$/i }));
    await waitFor(() => expect(api.post).toHaveBeenCalledWith(expect.stringContaining(`/customer-issues/${ISSUE_ID}/resolution/approve`)));
    expect(await screen.findByText(/Approved .* by fm@paves.test/)).toBeInTheDocument();
  });

  it("previews and sends the resolution once, then shows the delivery failure", async () => {
    let resolveSend;
    api.post.mockImplementation(() => new Promise((r) => (resolveSend = r)));
    renderIssue(issueDetail({ resolutionApprovedBy: "fm@paves.test", resolutionApprovedAt: "2026-11-27T12:00:00" }, { resolutionStatus: "RESOLUTION_APPROVED" }));

    fireEvent.click(await screen.findByRole("button", { name: /^send resolution email$/i }));
    const preview = screen.getByText(/existing SMTP service/).closest("div");
    expect(within(preview.parentElement).getByText("ap@acme.test")).toBeInTheDocument();
    expect(within(preview.parentElement).getByText("gst.pdf")).toBeInTheDocument();

    const send = screen.getByRole("button", { name: /^send email$/i });
    fireEvent.click(send);
    fireEvent.click(send);
    await waitFor(() => expect(api.post).toHaveBeenCalledTimes(1));
    resolveSend({
      data: {
        success: false,
        message: "The resolution could not be sent; it can be sent again.",
        data: issueDetail({ responseFailureReason: "The mail provider did not accept the email; it can be sent again.", responseAttempts: 1 }, { resolutionStatus: "DELIVERY_FAILED" }),
      },
    });
    expect(await screen.findByRole("button", { name: /send resolution email again/i })).toBeInTheDocument();
    expect(screen.getAllByText(/mail provider did not accept/).length).toBeGreaterThan(0);
    expect(showStatusToast).toHaveBeenCalledWith("The resolution could not be sent; it can be sent again.", "error");
  });

  it("requires a reason to close an issue whose resolution was not sent", async () => {
    renderIssue(issueDetail({}, { status: "UNDER_REVIEW", resolutionStatus: "NONE" }));
    fireEvent.click(await screen.findByRole("button", { name: /close issue/i }));
    fireEvent.click(screen.getAllByRole("button", { name: /close issue/i }).at(-1));
    expect(api.post).not.toHaveBeenCalled();
    expect(showStatusToast).toHaveBeenCalledWith(expect.stringMatching(/give a reason/i), "error");
  });
});

/* ------------------------------------------------------------------ */
describe("AR navigation", () => {
  const childLabels = (roles) => {
    const hasRole = (allowed) => allowed.some((r) => roles.includes(r));
    return getArSubmenu(hasRole).flatMap((i) => (i.children || []).map((c) => c.label));
  };

  it("shows the received-email screens to Finance roles only", () => {
    expect(childLabels(["Finance_Executive"])).toEqual(
      expect.arrayContaining(["Incoming Client Emails", "Payment Confirmations", "Payment Tracking", "Customer Issues"])
    );
    expect(childLabels(["Finance_Manager"])).toContain("Payment Tracking");
    expect(childLabels(["Super_Admin"])).not.toContain("Payment Tracking");
    expect(childLabels(["Finance_Manager"])).toContain("Customer Issues");
    expect(childLabels(["Super_Admin"])).not.toContain("Incoming Client Emails");
    // GET /api/v1/receivables/outstanding is @AnyFinanceRole: Super Admin would only get a 403.
    expect(childLabels(["Super_Admin"])).not.toContain("Outstanding Receivables");
    expect(childLabels(["Finance_Executive"])).toContain("Outstanding Receivables");
    expect(childLabels(["Finance_Manager"])).toContain("Outstanding Receivables");
  });
});

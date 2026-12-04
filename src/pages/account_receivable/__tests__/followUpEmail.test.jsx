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
import { showStatusToast } from "../../../components/toastfy/toast";
import { sendFollowUpEmail, validateFollowUpEmail, listFollowUpCommunications } from "../services/customerFollowUpService";
import { normalizeEmailSummary, normalizeEmailDetail } from "../services/incomingEmailService";
import CustomerFollowUpDetail from "../pages/CustomerFollowUpDetail";
import IncomingEmails from "../pages/IncomingEmails";

/* ------------------------------------------------------------------ */
/* Fixtures (CollectionsDtos / IncomingEmailDtos shapes)                 */
/* ------------------------------------------------------------------ */

const ok = (data, message = "OK") => Promise.resolve({ data: { success: true, message, data } });
const httpError = (status, message) =>
  Promise.reject(Object.assign(new Error("Request failed"), { response: { status, data: { success: false, message } } }));

const FU_ID = "f4444444-4444-4444-8444-444444444444";
const CUSTOMER_ID = "c1111111-1111-4111-8111-111111111111";
const INVOICE_ID = "i2222222-2222-4222-8222-222222222222";
const PROMISE_ID = "p3333333-3333-4333-8333-333333333333";
const EMAIL_ID = "e5555555-5555-4555-8555-555555555555";

const followUp = (over = {}) => ({
  followUp: {
    followUpId: FU_ID, customerId: CUSTOMER_ID, customerName: "Acme Corp", invoiceId: INVOICE_ID, invoiceNumber: "INV-001",
    paymentPromiseId: PROMISE_ID, assignedToUserId: 7, assignedToName: "fe@paves.test", scheduledDate: "2026-12-03",
    communicationChannel: "EMAIL", subject: "Chase INV-001", notes: null, outcome: null, status: "IN_PROGRESS", due: "DUE_TODAY",
    createdBy: "fe@paves.test", createdAt: "2026-12-01T09:00:00", ...over,
  },
  history: [{ eventType: "CREATED", note: null, actorName: "fe@paves.test", occurredAt: "2026-12-01T09:00:00" }],
});

const context = (over = {}) => ({
  followUpId: FU_ID, followUpStatus: "IN_PROGRESS", canSend: true, cannotSendReason: null, customerId: CUSTOMER_ID,
  customerName: "Acme Corp", customerEmail: "ap@acme.test", invoiceId: INVOICE_ID, invoiceNumber: "INV-001", currency: "INR",
  invoiceAmount: 11800, outstandingAmount: 5800, dueDate: "2026-11-30", paymentPromiseId: PROMISE_ID, promiseStatus: "PENDING",
  promiseInstallments: [], followUpSubject: "Chase INV-001", followUpNotes: null,
  allowedCcAddresses: ["ap@acme.test", "finance@acme.test"],
  suggestedSubject: "Payment follow-up: INV-001",
  suggestedBody: "Dear Acme Corp,\n\nINV-001 has an outstanding balance of INR 5,800.00.\n\nRegards",
  ...over,
});

const communication = (over = {}) => ({
  communicationId: "m1", followUpId: FU_ID, customerId: CUSTOMER_ID, customerName: "Acme Corp", invoiceId: INVOICE_ID,
  invoiceNumber: "INV-001", paymentPromiseId: PROMISE_ID, conversationId: "<abc@paves>", messageId: "<abc@paves>",
  recipient: "ap@acme.test", cc: [], subject: "Payment follow-up: INV-001", messageBody: "Dear Acme Corp,", sendingStatus: "SENT",
  deliveryStatus: "UNKNOWN", failureReason: null, attempts: 1, requestedBy: "fe@paves.test", createdAt: "2026-12-03T10:00:00",
  lastAttemptAt: "2026-12-03T10:00:01", sentAt: "2026-12-03T10:00:02", relatedIncomingEmailIds: [], replies: [], ...over,
});

let comms;
let ctx;
let fu;
const mockApi = () => {
  api.get.mockImplementation((url) => {
    if (url.endsWith(`/customer-follow-ups/${FU_ID}/email-context`)) return ctx();
    if (url.endsWith(`/customer-follow-ups/${FU_ID}/communications`)) return comms();
    if (url.endsWith(`/customer-follow-ups/${FU_ID}`)) return fu();
    return ok(null);
  });
};

function LocationProbe() {
  const loc = useLocation();
  return <div data-testid="location">{loc.pathname + loc.search}</div>;
}

const renderDetail = () =>
  render(
    <MemoryRouter initialEntries={[`/account-receivable/customer-follow-ups/${FU_ID}`]}>
      <Routes>
        <Route path="/account-receivable/customer-follow-ups/:followUpId" element={<CustomerFollowUpDetail />} />
        <Route path="/account-receivable/incoming-emails" element={<div>incoming emails page</div>} />
      </Routes>
      <LocationProbe />
    </MemoryRouter>
  );

const openComposer = async () => {
  fireEvent.click(await screen.findByRole("button", { name: /send email/i }));
  const dialog = await screen.findByRole("dialog", { name: "Send email to customer" });
  await within(dialog).findByDisplayValue("Payment follow-up: INV-001");
  return dialog;
};
const sendButton = (dialog) => within(dialog).getByRole("button", { name: /send (email|again)/i });
const sendCalls = () => api.post.mock.calls.filter(([u]) => u.endsWith("/send-email"));

beforeEach(() => {
  vi.clearAllMocks();
  auth.user = { user_id: "7", email: "fe@paves.test", name: "Finance Exec" };
  auth.roles = ["Finance_Executive"];
  fu = () => ok(followUp());
  ctx = () => ok(context());
  comms = () => ok([]);
  mockApi();
});

/* ------------------------------------------------------------------ */
/* Service                                                              */
/* ------------------------------------------------------------------ */

describe("follow-up email service", () => {
  it("posts the exact SendEmailRequest to /send-email", async () => {
    api.post.mockReturnValueOnce(ok(communication()));
    const res = await sendFollowUpEmail(FU_ID, { subject: "  Hello  ", body: "Body\n", cc: ["finance@acme.test"], idempotencyKey: "k-1" });
    const [url, body] = api.post.mock.calls[0];
    expect(url).toMatch(new RegExp(`/api/v1/receivables/customer-follow-ups/${FU_ID}/send-email$`));
    expect(body).toEqual({ subject: "Hello", body: "Body\n", cc: ["finance@acme.test"], attachmentIds: [], idempotencyKey: "k-1" });
    expect(res.sendingStatus).toBe("SENT");
  });

  it("reads the communication history with replies", async () => {
    comms = () => ok([communication({ replies: [{ incomingEmailId: EMAIL_ID, fromAddress: "ap@acme.test", subject: "Re: Payment", receivedAt: "2026-12-03T12:00:00", processingStatus: "MANUAL_REVIEW", classification: "UNCLASSIFIED" }] })]);
    const list = await listFollowUpCommunications(FU_ID);
    expect(api.get.mock.calls[0][0]).toMatch(new RegExp(`/customer-follow-ups/${FU_ID}/communications$`));
    expect(list[0].replies[0].incomingEmailId).toBe(EMAIL_ID);
  });

  it("validates subject, body and CC like the backend", () => {
    const allowed = ["ap@acme.test", "finance@acme.test"];
    expect(validateFollowUpEmail({ subject: "", body: "x" }, allowed).subject).toMatch(/required/);
    expect(validateFollowUpEmail({ subject: "a\nb", body: "x" }, allowed).subject).toMatch(/single line/);
    expect(validateFollowUpEmail({ subject: "x".repeat(256), body: "x" }, allowed).subject).toMatch(/255/);
    expect(validateFollowUpEmail({ subject: "ok", body: "  " }, allowed).body).toMatch(/required/);
    expect(validateFollowUpEmail({ subject: "ok", body: "bad\u0007" }, allowed).body).toMatch(/control/);
    expect(validateFollowUpEmail({ subject: "ok", body: "x", cc: ["other@evil.test"] }, allowed).cc).toMatch(/not registered/);
    expect(validateFollowUpEmail({ subject: "ok", body: "line1\nline2\ttab", cc: ["finance@acme.test"] }, allowed)).toEqual({});
  });

  it("maps the incoming email follow-up link (null when not a reply)", () => {
    const link = { communicationId: "m1", relatedFollowUpId: FU_ID, relatedCustomerName: "Acme Corp", relatedInvoiceNumber: "INV-001" };
    expect(normalizeEmailSummary({ incomingEmailId: EMAIL_ID, followUp: link }).followUp.relatedFollowUpId).toBe(FU_ID);
    expect(normalizeEmailDetail({ incomingEmailId: EMAIL_ID, followUp: link }).followUp.relatedInvoiceNumber).toBe("INV-001");
    expect(normalizeEmailSummary({ incomingEmailId: EMAIL_ID }).followUp).toBeNull();
  });
});

/* ------------------------------------------------------------------ */
/* Composer                                                             */
/* ------------------------------------------------------------------ */

describe("Send Email from a follow-up", () => {
  it("shows the backend composer data and sends once with an idempotency key; the follow-up is not completed", async () => {
    let sent = false;
    comms = () => ok(sent ? [communication()] : []);
    api.post.mockImplementation(() => {
      sent = true;
      return ok(communication({ cc: ["finance@acme.test"] }), "Email sent to the mail provider.");
    });
    renderDetail();
    const dialog = await openComposer();

    expect(within(dialog).getByText("ap@acme.test")).toBeInTheDocument();
    expect(within(dialog).getByText("₹5,800.00")).toBeInTheDocument();
    expect(within(dialog).getByLabelText("Message").value).toContain("outstanding balance of INR 5,800.00");
    // The recipient itself is not offered as CC.
    expect(within(dialog).queryByRole("checkbox", { name: "ap@acme.test" })).not.toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("checkbox", { name: "finance@acme.test" }));

    const btn = sendButton(dialog);
    fireEvent.click(btn);
    fireEvent.click(btn);
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    expect(sendCalls()).toHaveLength(1);
    const body = sendCalls()[0][1];
    expect(body).toMatchObject({ subject: "Payment follow-up: INV-001", cc: ["finance@acme.test"], attachmentIds: [] });
    expect(body.idempotencyKey).toEqual(expect.any(String));
    expect(showStatusToast).toHaveBeenCalledWith(expect.stringMatching(/accepted by the mail provider/), "success");
    // History refreshed; follow-up neither completed nor updated.
    expect(await screen.findByText("Payment follow-up: INV-001")).toBeInTheDocument();
    expect(api.post.mock.calls.some(([u]) => u.endsWith("/complete"))).toBe(false);
    expect(api.put).not.toHaveBeenCalled();
  });

  it("uses a fresh idempotency key for each new composition", async () => {
    api.post.mockImplementation(() => ok(communication()));
    renderDetail();
    fireEvent.click(sendButton(await openComposer()));
    await waitFor(() => expect(sendCalls()).toHaveLength(1));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    const second = await openComposer();
    fireEvent.change(within(second).getByLabelText("Message"), { target: { value: "A different reminder." } });
    fireEvent.click(sendButton(second));
    await waitFor(() => expect(sendCalls()).toHaveLength(2));
    expect(sendCalls()[0][1].idempotencyKey).not.toBe(sendCalls()[1][1].idempotencyKey);
  });

  it("keeps the dialog open on FAILED, retries the same text with the same key, and a changed text with a new key", async () => {
    api.post.mockImplementation(() => ok(communication({ sendingStatus: "FAILED", failureReason: "SMTP 550 mailbox unavailable", sentAt: null })));
    renderDetail();
    const dialog = await openComposer();
    fireEvent.click(sendButton(dialog));
    expect(await within(dialog).findByText(/could not be sent: SMTP 550 mailbox unavailable/)).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: /send again/i })).toBeInTheDocument();
    expect(showStatusToast).not.toHaveBeenCalledWith(expect.anything(), "success");

    fireEvent.click(sendButton(dialog));
    await waitFor(() => expect(sendCalls()).toHaveLength(2));
    expect(sendCalls()[1][1].idempotencyKey).toBe(sendCalls()[0][1].idempotencyKey);

    fireEvent.change(within(dialog).getByLabelText("Subject"), { target: { value: "Payment follow-up (corrected)" } });
    await waitFor(() => expect(sendButton(dialog)).not.toBeDisabled());
    fireEvent.click(sendButton(dialog));
    await waitFor(() => expect(sendCalls()).toHaveLength(3));
    expect(sendCalls()[2][1].idempotencyKey).not.toBe(sendCalls()[1][1].idempotencyKey);
  });

  it("reports SIMULATED as not sent", async () => {
    api.post.mockImplementation(() => ok(communication({ sendingStatus: "SIMULATED", sentAt: null })));
    renderDetail();
    fireEvent.click(sendButton(await openComposer()));
    await waitFor(() => expect(showStatusToast).toHaveBeenCalledWith(expect.stringMatching(/simulated.*nothing was sent/i), "info"));
  });

  it("blocks sending after an unknown (SENDING) outcome", async () => {
    api.post.mockImplementation(() => ok(communication({ sendingStatus: "SENDING", sentAt: null })));
    renderDetail();
    const dialog = await openComposer();
    fireEvent.click(sendButton(dialog));
    expect(await within(dialog).findByText(/outcome of this email is unknown/)).toBeInTheDocument();
    expect(sendButton(dialog)).toBeDisabled();
  });

  it("respects canSend=false: shows the backend reason and never posts", async () => {
    ctx = () => ok(context({ canSend: false, cannotSendReason: "The customer has no valid registered email address.", customerEmail: null }));
    renderDetail();
    fireEvent.click(await screen.findByRole("button", { name: /send email/i }));
    const dialog = await screen.findByRole("dialog");
    expect(await within(dialog).findByText(/no valid registered email address/)).toBeInTheDocument();
    expect(sendButton(dialog)).toBeDisabled();
    fireEvent.click(sendButton(dialog));
    expect(sendCalls()).toHaveLength(0);
  });

  it("shows backend refusals (duplicate within the window) and client validation", async () => {
    api.post.mockImplementation(() => httpError(400, "The same email was sent from this follow-up less than 10 minutes ago."));
    renderDetail();
    const dialog = await openComposer();

    fireEvent.change(within(dialog).getByLabelText("Subject"), { target: { value: "" } });
    fireEvent.click(sendButton(dialog));
    expect(await within(dialog).findByText("The subject is required.")).toBeInTheDocument();
    expect(sendCalls()).toHaveLength(0);

    fireEvent.change(within(dialog).getByLabelText("Subject"), { target: { value: "Payment follow-up: INV-001" } });
    fireEvent.click(sendButton(dialog));
    expect(await within(dialog).findByText(/less than 10 minutes ago/)).toBeInTheDocument();
  });

  it("shows an error when the composer data cannot be loaded", async () => {
    ctx = () => httpError(404, "Follow-up not found.");
    renderDetail();
    fireEvent.click(await screen.findByRole("button", { name: /send email/i }));
    const dialog = await screen.findByRole("dialog");
    expect(await within(dialog).findByText("Follow-up not found.")).toBeInTheDocument();
    expect(sendButton(dialog)).toBeDisabled();
  });
});

/* ------------------------------------------------------------------ */
/* Permissions                                                          */
/* ------------------------------------------------------------------ */

describe("Send Email permissions", () => {
  it("is not offered to non-Finance users", async () => {
    auth.roles = ["Super_Admin"];
    renderDetail();
    expect(await screen.findByRole("heading", { name: "Chase INV-001" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /send email/i })).not.toBeInTheDocument();
  });

  it("is not offered on a completed follow-up (history still shown)", async () => {
    fu = () => ok(followUp({ status: "COMPLETED", due: null, outcome: "Paid", completedBy: "fe@paves.test" }));
    comms = () => ok([communication()]);
    renderDetail();
    expect(await screen.findByText("Payment follow-up: INV-001")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /send email/i })).not.toBeInTheDocument();
  });

  it("is offered to a Finance Manager", async () => {
    auth.roles = ["Finance_Manager"];
    renderDetail();
    expect(await screen.findByRole("button", { name: /send email/i })).toBeInTheDocument();
  });
});

/* ------------------------------------------------------------------ */
/* Communication history                                                */
/* ------------------------------------------------------------------ */

describe("Email communication history", () => {
  it("lists sent and failed emails with timestamps and linked customer replies", async () => {
    comms = () =>
      ok([
        communication({
          communicationId: "m2",
          subject: "Second reminder",
          replies: [{ incomingEmailId: EMAIL_ID, fromAddress: "ap@acme.test", subject: "Re: Second reminder", receivedAt: "2026-12-03T12:00:00", processingStatus: "MANUAL_REVIEW", classification: "UNCLASSIFIED" }],
        }),
        communication({ communicationId: "m1", subject: "First reminder", sendingStatus: "FAILED", failureReason: "SMTP 550", sentAt: null, attempts: 2 }),
      ]);
    renderDetail();
    const items = await screen.findAllByTestId("communication");
    expect(items).toHaveLength(2);
    expect(within(items[0]).getByText("Second reminder")).toBeInTheDocument();
    expect(within(items[0]).getByText("Sent")).toBeInTheDocument();
    expect(within(items[0]).getByText("Inbox delivery not tracked")).toBeInTheDocument();
    const reply = within(items[0]).getByRole("link", { name: "Re: Second reminder" });
    expect(reply).toHaveAttribute("href", `/account-receivable/incoming-emails?id=${EMAIL_ID}`);
    expect(within(items[1]).getByText("Failed")).toBeInTheDocument();
    expect(within(items[1]).getByText("Not sent: SMTP 550")).toBeInTheDocument();
    expect(within(items[1]).getByText("No reply linked yet.")).toBeInTheDocument();
  });

  it("shows an empty state when nothing was sent", async () => {
    renderDetail();
    expect(await screen.findByText("No emails have been sent from this follow-up.")).toBeInTheDocument();
  });

  it("retries a failed history load", async () => {
    comms = () => httpError(500, "An unexpected error occurred. Please try again or contact support.");
    renderDetail();
    expect(await screen.findByText(/unexpected error occurred/)).toBeInTheDocument();
    comms = () => ok([communication()]);
    fireEvent.click(screen.getByRole("button", { name: /try again/i }));
    expect(await screen.findByText("Payment follow-up: INV-001")).toBeInTheDocument();
  });
});

/* ------------------------------------------------------------------ */
/* Incoming email ↔ follow-up                                           */
/* ------------------------------------------------------------------ */

describe("Incoming reply linkage", () => {
  const link = {
    communicationId: "m1", matchedOutgoingMessageId: "<abc@paves>", conversationId: "<abc@paves>", relatedFollowUpId: FU_ID,
    relatedCustomerId: CUSTOMER_ID, relatedCustomerName: "Acme Corp", relatedInvoiceId: INVOICE_ID, relatedInvoiceNumber: "INV-001",
    relatedPaymentPromiseId: PROMISE_ID, outgoingSubject: "Payment follow-up: INV-001", outgoingSentAt: "2026-12-03T10:00:02",
  };
  const summary = (over = {}) => ({
    incomingEmailId: EMAIL_ID, fromAddress: "ap@acme.test", fromName: "Acme AP", subject: "Re: Payment follow-up: INV-001",
    receivedAt: "2026-12-03T12:00:00", processingStatus: "MANUAL_REVIEW", classification: "UNCLASSIFIED", matchOutcome: "EXACT_MATCH",
    matchedInvoiceId: INVOICE_ID, matchedInvoiceNumber: "INV-001", acceptedAttachmentCount: 0, followUp: link, ...over,
  });

  const renderInbox = (path = "/account-receivable/incoming-emails") => {
    api.get.mockImplementation((url) => {
      if (url.endsWith("/mailbox/status")) return ok({ enabled: true, configured: true, countsByStatus: {} });
      if (url.endsWith("/api/v1/incoming-emails")) return ok([summary(), summary({ incomingEmailId: "e2", fromName: "Globex", subject: "Paid", followUp: null })]);
      if (url.endsWith(`/incoming-emails/${EMAIL_ID}`))
        return ok({ ...summary(), toAddresses: "ar@paves.test", bodyText: "We will pay Friday.", attachments: [], invoice: null });
      return ok([]);
    });
    return render(
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/account-receivable/incoming-emails" element={<IncomingEmails />} />
          <Route path="/account-receivable/customer-follow-ups/:followUpId" element={<div>follow-up page</div>} />
        </Routes>
        <LocationProbe />
      </MemoryRouter>
    );
  };

  it("badges only linked rows and the badge opens the follow-up", async () => {
    renderInbox();
    expect(await screen.findByText("Globex")).toBeInTheDocument();
    const badges = screen.getAllByRole("link", { name: /follow-up reply/i });
    expect(badges).toHaveLength(1);
    expect(badges[0]).toHaveAttribute("href", `/account-receivable/customer-follow-ups/${FU_ID}`);
    fireEvent.click(badges[0]);
    await waitFor(() => expect(screen.getByTestId("location").textContent).toBe(`/account-receivable/customer-follow-ups/${FU_ID}`));
  });

  it("shows customer, invoice and follow-up details of a linked reply", async () => {
    renderInbox(`/account-receivable/incoming-emails?id=${EMAIL_ID}`);
    const heading = await screen.findByRole("heading", { name: /follow-up reply/i });
    const section = heading.closest("section");
    expect(within(section).getByRole("link", { name: /open follow-up/i })).toHaveAttribute("href", `/account-receivable/customer-follow-ups/${FU_ID}`);
    expect(within(section).getByRole("link", { name: "Acme Corp" })).toHaveAttribute("href", `/account-receivable/customer-ledger/${CUSTOMER_ID}`);
    expect(within(section).getByRole("link", { name: "INV-001" })).toHaveAttribute("href", `/account-receivable/invoices/${INVOICE_ID}`);
    expect(within(section).getByText("Payment follow-up: INV-001")).toBeInTheDocument();
    expect(within(section).getByText(/does not complete the follow-up/)).toBeInTheDocument();
    // Linking is read-only: nothing is posted to the follow-up.
    expect(api.post).not.toHaveBeenCalled();
  });
});

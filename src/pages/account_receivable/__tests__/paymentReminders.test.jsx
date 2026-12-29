import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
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
  buildPolicyRequest,
  policyToForm,
  normalizePolicy,
  sendExistingReminder,
  sendReminderNow,
  scheduleReminder,
  validatePolicyForm,
} from "../services/paymentReminderService";
import ReminderDashboard from "../pages/reminders/ReminderDashboard";
import ReminderInvoices from "../pages/reminders/ReminderInvoices";
import InvoiceReminders from "../pages/reminders/InvoiceReminders";
import ReminderEscalations from "../pages/reminders/ReminderEscalations";
import ReminderPolicy from "../pages/reminders/ReminderPolicy";
import { getArSubmenu } from "../../../config/navigationMenus";

/* ------------------------------------------------------------------ */
/* Fixtures (ReminderDtos shapes)                                       */
/* ------------------------------------------------------------------ */

const ok = (data, message = "OK") => Promise.resolve({ data: { success: true, message, data } });
const fail = (status, message) => Promise.reject(Object.assign(new Error("Request failed"), { response: { status, data: { success: false, message } } }));
const page = (content, extra = {}) => ({ content, page: 0, size: 20, totalElements: content.length, totalPages: content.length ? 1 : 0, ...extra });

const INV = "i1111111-1111-4111-8111-111111111111";
const CUST = "c2222222-2222-4222-8222-222222222222";
const REM = "r3333333-3333-4333-8333-333333333333";
const ESC = "e4444444-4444-4444-8444-444444444444";

const invoice = (over = {}) => ({
  invoiceId: INV, invoiceNumber: "INV-001", customerId: CUST, customerName: "Acme Corp", recipient: "ap@acme.test", currency: "INR",
  invoiceAmount: 11800, outstandingAmount: 5800, paymentStatus: "PARTIALLY_PAID", invoiceDate: "2026-10-01", dueDate: "2026-11-01",
  daysOverdue: 32, stage: "OVERDUE", currentRuleOffsetDays: 30, eligible: true, ineligibleReason: null, remindersSent: 2,
  lastReminderAt: "2026-11-20T10:00:00", nextReminderDate: "2026-12-10", commitmentStatus: null, commitmentNextDate: null,
  escalationStatus: null, ...over,
});
const reminder = (over = {}) => ({
  reminderId: REM, invoiceId: INV, invoiceNumber: "INV-001", customerId: CUST, customerName: "Acme Corp", trigger: "MANUAL",
  stage: "OVERDUE", offsetDays: 30, status: "PENDING", scheduledDate: "2026-12-10", dueDate: "2026-11-01", recipient: "ap@acme.test",
  subject: "Payment overdue: INV-001", body: "Dear Acme Corp, INV-001 is overdue.", currency: "INR", outstandingAtSend: null,
  messageId: null, attempts: 0, lastAttemptAt: null, sentAt: null, deliveryStatus: "UNKNOWN", failureReason: null, skipReason: null,
  overrideReason: null, createdBy: "fe@paves.test", createdAt: "2026-12-01T09:00:00", ...over,
});
const escalation = (over = {}) => ({
  escalationId: ESC, invoiceId: INV, invoiceNumber: "INV-001", customerId: CUST, customerName: "Acme Corp", status: "OPEN",
  automatic: true, reason: "Overdue by 60 days", daysOverdue: 60, outstandingAmount: 5800, currency: "INR", remindersSent: 4,
  assignedToUserId: null, assignedToName: null, escalatedAt: "2026-12-01T06:00:00", escalatedBy: null, ...over,
});
const template = (s) => ({ subject: `${s} {{invoiceNumber}}`, body: `Dear {{customerName}}, {{outstandingAmount}} {{currency}}.` });
const policy = (over = {}) => ({
  saved: true, automaticEnabled: true, reminderOffsetsDays: [-7, 0, 3, 7], minIntervalDays: 3, maxRemindersPerInvoice: 5,
  maxSendAttempts: 3, pauseWhileCommitmentActive: true, escalationEnabled: true, escalationDaysOverdue: 45,
  escalationAssigneeUserId: 9, escalationAssigneeName: "fm@paves.test", upcoming: template("Upcoming"), dueToday: template("Due"),
  overdue: template("Overdue"),
  placeholders: ["customerName", "invoiceNumber", "invoiceDate", "dueDate", "currency", "invoiceAmount", "paidAmount", "outstandingAmount", "daysOverdue", "daysUntilDue"],
  updatedBy: "fm@paves.test", updatedAt: "2026-12-01T09:00:00", ...over,
});
const summary = {
  asOfDate: "2026-12-03", automaticEnabled: true, outstandingInvoices: 12, eligibleNow: 5, suppressedByCommitment: 2, pendingDue: 1,
  pendingUpcoming: 3, sentLast30Days: 9, failed: 2, cancelled: 1, skipped: 4, escalationsOpen: 1, escalationsAcknowledged: 2, eligibleByStage: {},
};

let routes;
const mockGets = () =>
  api.get.mockImplementation((url, config) => {
    // The reminder list is the bare collection path; everything else is a sub-path.
    if (url.endsWith("/receivables/payment-reminders")) return routes.list(url, config);
    const keys = Object.keys(routes).sort((a, b) => b.length - a.length);
    const key = keys.find((k) => url.includes(k));
    return key ? routes[key](url, config) : ok(null);
  });
const getCalls = (frag) => api.get.mock.calls.filter(([u]) => (frag === "LIST" ? u.endsWith("/receivables/payment-reminders") : u.includes(frag)));
const posts = (frag) => api.post.mock.calls.filter(([u]) => u.endsWith(frag));

function LocationProbe() {
  const loc = useLocation();
  return <div data-testid="location">{loc.pathname + loc.search}</div>;
}
const renderAt = (path) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/account-receivable/payment-reminders" element={<ReminderDashboard />} />
        <Route path="/account-receivable/payment-reminders/invoices" element={<ReminderInvoices />} />
        <Route path="/account-receivable/payment-reminders/invoices/:invoiceId" element={<InvoiceReminders />} />
        <Route path="/account-receivable/payment-reminders/escalations" element={<ReminderEscalations />} />
        <Route path="/account-receivable/payment-reminders/policy" element={<ReminderPolicy />} />
      </Routes>
      <LocationProbe />
    </MemoryRouter>
  );

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-03T10:00:00"));
  auth.user = { user_id: "7", email: "fe@paves.test", name: "Finance Exec" };
  auth.roles = ["Finance_Executive"];
  routes = {
    "/payment-reminders/summary": () => ok(summary),
    "/payment-reminders/eligible-invoices": () => ok(page([invoice()])),
    "/payment-reminders/escalations": () => ok(page([escalation()])),
    "/payment-reminders/policy": () => ok(policy()),
    [`/payment-reminders/invoices/${INV}`]: () =>
      ok({
        current: invoice(),
        reminders: [reminder(), reminder({ reminderId: "r2", status: "SENT", sentAt: "2026-11-20T10:00:00", outstandingAtSend: 5800, attempts: 1 })],
        escalations: [],
        history: [{ eventType: "SCHEDULED", note: "Manual reminder scheduled for 2026-12-10", actorName: "fe@paves.test", occurredAt: "2026-12-01T09:00:00" }],
      }),
    list: (_u, cfg) => ok(page([reminder({ status: cfg?.params?.status || "PENDING" })])),
    "/billing-configurations/clients": () => ok([{ clientId: CUST, clientName: "Acme Corp" }]),
  };
  mockGets();
});
afterEach(() => vi.useRealTimers());

/* ------------------------------------------------------------------ */
describe("payment reminder service", () => {
  it("sends SendRequest / ScheduleRequest with idempotency keys and only a real override reason", async () => {
    api.post.mockReturnValue(ok(reminder({ status: "SENT" })));
    await sendReminderNow({ invoiceId: INV, overrideReason: "   ", idempotencyKey: "k1" });
    expect(api.post.mock.calls[0][0]).toMatch(/\/api\/v1\/receivables\/payment-reminders\/send$/);
    expect(api.post.mock.calls[0][1]).toEqual({ invoiceId: INV, subject: null, body: null, overrideReason: null, idempotencyKey: "k1" });
    await scheduleReminder({ invoiceId: INV, scheduledDate: "2026-12-10", idempotencyKey: "k2" });
    expect(api.post.mock.calls[1][1]).toEqual({ invoiceId: INV, scheduledDate: "2026-12-10", subject: null, body: null, idempotencyKey: "k2" });
    await sendExistingReminder(REM, "Customer asked for a copy");
    expect(api.post.mock.calls[2]).toEqual([expect.stringMatching(new RegExp(`/payment-reminders/${REM}/send$`)), null, { params: { overrideReason: "Customer asked for a copy" } }]);
  });

  it("builds the whole PolicyRequest and validates it like the backend", () => {
    const form = policyToForm(normalizePolicy(policy()));
    expect(buildPolicyRequest(form)).toMatchObject({
      automaticEnabled: true, reminderOffsetsDays: [-7, 0, 3, 7], minIntervalDays: 3, maxRemindersPerInvoice: 5, maxSendAttempts: 3,
      pauseWhileCommitmentActive: true, escalationEnabled: true, escalationDaysOverdue: 45, escalationAssigneeUserId: 9,
    });
    const ph = policy().placeholders;
    expect(validatePolicyForm(form, ph)).toEqual({});
    expect(validatePolicyForm({ ...form, offsetsText: "3, 3" }, ph).offsetsText).toMatch(/only once/);
    expect(validatePolicyForm({ ...form, offsetsText: "-100" }, ph).offsetsText).toMatch(/between -90 and 365/);
    expect(validatePolicyForm({ ...form, maxSendAttempts: "11" }, ph).maxSendAttempts).toMatch(/1 to 10/);
    expect(validatePolicyForm({ ...form, overdue: { subject: "x", body: "{{amountDue}}" } }, ph)["overdue.body"]).toMatch(/amountDue/);
  });
});

/* ------------------------------------------------------------------ */
describe("Reminder dashboard", () => {
  it("shows backend summary counts and the four lists, and refreshes", async () => {
    renderAt("/account-receivable/payment-reminders");
    expect(await screen.findByText("1 due · 3 upcoming")).toBeInTheDocument();
    expect(screen.getByText("9")).toBeInTheDocument();
    expect(screen.getByText("1 open · 2 acknowledged")).toBeInTheDocument();
    await waitFor(() => expect(getCalls("LIST").some(([, c]) => c?.params?.status === "FAILED")).toBe(true));
    expect(getCalls("/eligible-invoices")[0][1].params).toMatchObject({ stage: "OVERDUE" });
    expect(getCalls("/escalations")[0][1].params).toMatchObject({ status: "OPEN" });
    const before = getCalls("/summary").length;
    fireEvent.click(screen.getByRole("button", { name: /refresh/i }));
    await waitFor(() => expect(getCalls("/summary").length).toBe(before + 1));
    // Finance Executive: no manual run.
    expect(screen.queryByRole("button", { name: /run reminder job/i })).not.toBeInTheDocument();
  });

  it("lets a Finance Manager run the reminder job and shows the result", async () => {
    auth.roles = ["Finance_Manager"];
    api.post.mockReturnValue(ok({ scheduled: 2, sent: 3, failed: 1, skipped: 0, escalated: 1, escalationsResolved: 0, notClaimed: 0 }));
    renderAt("/account-receivable/payment-reminders");
    fireEvent.click(await screen.findByRole("button", { name: /run reminder job/i }));
    const list = await screen.findByRole("list", { name: "Run result" });
    expect(within(list).getByText("Sent").nextSibling).toHaveTextContent("3");
    expect(posts("/payment-reminders/run")).toHaveLength(1);
  });

  it("keeps other lists when the summary fails", async () => {
    routes["/payment-reminders/summary"] = () => fail(500, "An unexpected error occurred. Please try again or contact support.");
    renderAt("/account-receivable/payment-reminders");
    expect(await screen.findByText(/unexpected error occurred/)).toBeInTheDocument();
    // The independent lists still load (the escalation row shows its assignee state).
    expect(await screen.findByText("Unassigned")).toBeInTheDocument();
    expect((await screen.findAllByText("INV-001")).length).toBeGreaterThan(0);
  });
});

/* ------------------------------------------------------------------ */
describe("Reminder invoices", () => {
  it("shows eligibility, filters and pages on the server", async () => {
    routes["/payment-reminders/eligible-invoices"] = () => ok(page([invoice()], { totalElements: 45, totalPages: 3 }));
    renderAt("/account-receivable/payment-reminders/invoices?stage=OVERDUE");
    expect(await screen.findByText("Yes")).toBeInTheDocument();
    expect(screen.queryByText("Eligible for a reminder now")).not.toBeInTheDocument();
    expect(getCalls("/eligible-invoices").at(-1)[1].params).toMatchObject({ stage: "OVERDUE", page: 0, size: 20 });
    fireEvent.click(screen.getByLabelText(/eligible only/i));
    await waitFor(() => expect(getCalls("/eligible-invoices").at(-1)[1].params).toMatchObject({ eligibleOnly: true, page: 0 }));
    fireEvent.click(screen.getByRole("button", { name: /next/i }));
    await waitFor(() => expect(getCalls("/eligible-invoices").at(-1)[1].params).toMatchObject({ page: 1 }));
  });

  it("confirms before sending, sends once, and says SENT is SMTP acceptance only", async () => {
    let resolve;
    api.post.mockImplementation(() => new Promise((r) => (resolve = () => r({ data: { success: true, data: reminder({ status: "SENT", sentAt: "2026-12-03T10:00:00" }) } }))));
    renderAt("/account-receivable/payment-reminders/invoices");
    fireEvent.click(await screen.findByRole("button", { name: "Send Reminder" }));
    const dialog = await screen.findByRole("dialog", { name: "Send payment reminder" });
    expect(within(dialog).getByText("ap@acme.test")).toBeInTheDocument();
    expect(within(dialog).getByText("₹5,800.00")).toBeInTheDocument();
    const confirm = within(dialog).getByRole("button", { name: /confirm and send/i });
    fireEvent.click(confirm);
    fireEvent.click(confirm);
    resolve();
    expect(await within(dialog).findByText(/accepted by the mail provider.*not confirmed/)).toBeInTheDocument();
    expect(posts("/payment-reminders/send")).toHaveLength(1);
    expect(posts("/payment-reminders/send")[0][1].idempotencyKey).toEqual(expect.any(String));
  });

  it("shows FAILED and SKIPPED outcomes with the backend reason", async () => {
    api.post.mockReturnValueOnce(ok(reminder({ status: "FAILED", failureReason: "SMTP 550 mailbox unavailable" })));
    renderAt("/account-receivable/payment-reminders/invoices");
    fireEvent.click(await screen.findByRole("button", { name: "Send Reminder" }));
    let dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: /confirm and send/i }));
    expect(await within(dialog).findByText(/could not be sent: SMTP 550 mailbox unavailable/)).toBeInTheDocument();
    fireEvent.click(within(dialog).getAllByRole("button", { name: "Close" }).at(-1));

    api.post.mockReturnValueOnce(ok(reminder({ status: "SKIPPED", skipReason: "FULLY_PAID" })));
    fireEvent.click(await screen.findByRole("button", { name: "Send Reminder" }));
    dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: /confirm and send/i }));
    expect(await within(dialog).findByText(/not sent: The invoice is fully paid/)).toBeInTheDocument();
  });

  it("requires an override reason while a payment commitment is active", async () => {
    routes["/payment-reminders/eligible-invoices"] = () =>
      ok(page([invoice({ eligible: false, ineligibleReason: "COMMITMENT_ACTIVE", commitmentStatus: "PARTIALLY_FULFILLED", commitmentNextDate: "2026-12-15" })]));
    api.post.mockReturnValue(ok(reminder({ status: "SENT", overrideReason: "Customer asked" })));
    renderAt("/account-receivable/payment-reminders/invoices");
    // The table says only "No"; the reason is shown where it is acted on.
    expect(await screen.findByText("No")).toBeInTheDocument();
    expect(screen.queryByText(/Paused: the customer has an active payment commitment/)).not.toBeInTheDocument();
    expect(screen.getAllByText("Partially Fulfilled").length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole("button", { name: "Send Reminder" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText(/Paused: the customer has an active payment commitment/)).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("button", { name: /override and send/i }));
    expect(await within(dialog).findByText(/override reason is required/)).toBeInTheDocument();
    expect(api.post).not.toHaveBeenCalled();
    fireEvent.change(within(dialog).getByLabelText("Override reason"), { target: { value: "Customer asked" } });
    fireEvent.click(within(dialog).getByRole("button", { name: /override and send/i }));
    await waitFor(() => expect(posts("/payment-reminders/send")[0][1].overrideReason).toBe("Customer asked"));
  });

  it.each([["FULLY_PAID", /fully paid/], ["MAX_REMINDERS_REACHED", /maximum number of reminders/]])(
    "never offers an override for %s",
    async (reason, text) => {
      routes["/payment-reminders/eligible-invoices"] = () => ok(page([invoice({ eligible: false, ineligibleReason: reason })]));
      renderAt("/account-receivable/payment-reminders/invoices");
      fireEvent.click(await screen.findByRole("button", { name: "Send Reminder" }));
      const dialog = await screen.findByRole("dialog");
      expect(within(dialog).getByRole("alert")).toHaveTextContent(text);
      expect(within(dialog).queryByLabelText("Override reason")).not.toBeInTheDocument();
      expect(within(dialog).getByRole("button", { name: /confirm and send/i })).toBeDisabled();
    }
  );

  it("opens the invoice's details, with the ineligibility reason, when its row is clicked", async () => {
    const paid = invoice({ eligible: false, ineligibleReason: "FULLY_PAID" });
    routes["/payment-reminders/eligible-invoices"] = () => ok(page([paid]));
    routes[`/payment-reminders/invoices/${INV}`] = () => ok({ current: paid, reminders: [], escalations: [], history: [] });
    renderAt("/account-receivable/payment-reminders/invoices");
    expect(await screen.findByText("No")).toBeInTheDocument();
    expect(screen.queryByText("The invoice is fully paid.")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /view details/i })).not.toBeInTheDocument();
    fireEvent.click(screen.getByText("No").closest("tr"));
    await waitFor(() => expect(screen.getByTestId("location")).toHaveTextContent(`/account-receivable/payment-reminders/invoices/${INV}`));
    expect(await screen.findByText("The invoice is fully paid.")).toBeInTheDocument();
  });

  it("does not open the details when an action icon in the row is clicked", async () => {
    renderAt("/account-receivable/payment-reminders/invoices");
    fireEvent.click(await screen.findByRole("button", { name: "Schedule" }));
    expect(await screen.findByRole("dialog", { name: "Schedule payment reminder" })).toBeInTheDocument();
    expect(screen.getByTestId("location")).toHaveTextContent(/\/payment-reminders\/invoices$/);
  });

  it("lets users who cannot remind open the details, without reminder actions", async () => {
    auth.roles = ["Super_Admin"];
    renderAt("/account-receivable/payment-reminders/invoices");
    const row = (await screen.findByText("Yes")).closest("tr");
    expect(screen.queryByRole("button", { name: "Send Reminder" })).not.toBeInTheDocument();
    fireEvent.click(row);
    await waitFor(() => expect(screen.getByTestId("location")).toHaveTextContent(`/account-receivable/payment-reminders/invoices/${INV}`));
  });

  it("schedules for today or later only", async () => {
    api.post.mockReturnValue(ok(reminder()));
    renderAt("/account-receivable/payment-reminders/invoices");
    fireEvent.click(await screen.findByRole("button", { name: "Schedule" }));
    const dialog = await screen.findByRole("dialog", { name: "Schedule payment reminder" });
    fireEvent.change(within(dialog).getByLabelText("Send on"), { target: { value: "2026-12-01" } });
    fireEvent.click(within(dialog).getByRole("button", { name: /^schedule$/i }));
    expect(await within(dialog).findByText(/cannot be in the past/)).toBeInTheDocument();
    fireEvent.change(within(dialog).getByLabelText("Send on"), { target: { value: "2026-12-10" } });
    fireEvent.click(within(dialog).getByRole("button", { name: /^schedule$/i }));
    await waitFor(() => expect(posts("/payment-reminders/schedule")[0][1]).toMatchObject({ invoiceId: INV, scheduledDate: "2026-12-10" }));
  });
});

/* ------------------------------------------------------------------ */
describe("Invoice reminder history", () => {
  it("shows the position, reminders with email text and audit history", async () => {
    renderAt(`/account-receivable/payment-reminders/invoices/${INV}`);
    const panel = await screen.findByTestId("invoice-reminder-panel");
    expect(within(panel).getAllByText("10 Dec 2026").length).toBeGreaterThan(0);
    expect(within(panel).getAllByText("Scheduled").length).toBeGreaterThan(0);
    expect(within(panel).getByText("Reminder scheduled")).toBeInTheDocument();
    fireEvent.click(within(panel).getAllByRole("button", { name: /Payment overdue: INV-001/ })[0]);
    expect(within(panel).getByText("Dear Acme Corp, INV-001 is overdue.")).toBeInTheDocument();
  });

  it("reschedules and cancels a scheduled reminder with a reason, and retries a failed one", async () => {
    api.put.mockReturnValue(ok(reminder({ scheduledDate: "2026-12-12" })));
    api.post.mockReturnValue(ok(reminder({ status: "CANCELLED" })));
    renderAt(`/account-receivable/payment-reminders/invoices/${INV}`);
    await screen.findByTestId("invoice-reminder-panel");

    fireEvent.click(screen.getByRole("button", { name: "Reschedule" }));
    let dialog = await screen.findByRole("dialog", { name: "Reschedule reminder" });
    fireEvent.change(within(dialog).getByLabelText("New date"), { target: { value: "2026-12-12" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Reschedule" }));
    expect(await within(dialog).findByText("A reason is required.")).toBeInTheDocument();
    fireEvent.change(within(dialog).getByLabelText("Reason"), { target: { value: "Customer travelling" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Reschedule" }));
    await waitFor(() => expect(api.put.mock.calls[0]).toEqual([expect.stringMatching(new RegExp(`/${REM}/reschedule$`)), { scheduledDate: "2026-12-12", reason: "Customer travelling" }]));

    fireEvent.click(await screen.findByRole("button", { name: "Cancel" }));
    dialog = await screen.findByRole("dialog", { name: "Cancel reminder" });
    fireEvent.change(within(dialog).getByLabelText("Reason"), { target: { value: "Paid by cheque" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel Reminder" }));
    await waitFor(() => expect(posts(`/${REM}/cancel`)[0][1]).toEqual({ reason: "Paid by cheque" }));
  });

  it("offers retry on a FAILED reminder and no actions on SENT", async () => {
    routes[`/payment-reminders/invoices/${INV}`] = () =>
      ok({ current: invoice(), reminders: [reminder({ status: "FAILED", failureReason: "SMTP timeout", attempts: 2 }), reminder({ reminderId: "r2", status: "SENT" })], escalations: [], history: [] });
    api.post.mockReturnValue(ok(reminder({ status: "SENT" })));
    renderAt(`/account-receivable/payment-reminders/invoices/${INV}`);
    fireEvent.click(await screen.findByRole("button", { name: "Retry" }));
    const dialog = await screen.findByRole("dialog", { name: "Retry reminder" });
    fireEvent.click(within(dialog).getByRole("button", { name: /confirm and send/i }));
    await waitFor(() => expect(posts(`/${REM}/send`)).toHaveLength(1));
    expect(screen.getAllByRole("button", { name: /retry|send now/i })).toHaveLength(1);
  });

  it("shows nothing to non-Finance users", async () => {
    auth.roles = ["Super_Admin"];
    renderAt(`/account-receivable/payment-reminders/invoices/${INV}`);
    await screen.findByText("Invoice Reminders");
    expect(screen.queryByTestId("invoice-reminder-panel")).not.toBeInTheDocument();
    expect(getCalls(`/invoices/${INV}`)).toHaveLength(0);
  });
});

/* ------------------------------------------------------------------ */
describe("Escalations", () => {
  it("Finance Manager assigns, acknowledges and resolves", async () => {
    auth.roles = ["Finance_Manager"];
    api.post.mockImplementation(() => ok(escalation({ status: "ACKNOWLEDGED" })));
    renderAt("/account-receivable/payment-reminders/escalations");
    expect(await screen.findByText("Unassigned")).toBeInTheDocument();
    expect(getCalls("/escalations")[0][1].params).toMatchObject({ status: "OPEN" });

    fireEvent.click(screen.getByRole("button", { name: "Assign" }));
    let dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: /assign to me/i }));
    fireEvent.click(within(dialog).getByRole("button", { name: /^assign$/i }));
    await waitFor(() => expect(posts(`/escalations/${ESC}/assign`)[0][1]).toEqual({ assigneeUserId: 7, assigneeName: "Finance Exec", note: null }));

    fireEvent.click(await screen.findByRole("button", { name: "Acknowledge" }));
    dialog = await screen.findByRole("dialog", { name: "Acknowledge escalation" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Acknowledge" }));
    await waitFor(() => expect(posts(`/escalations/${ESC}/acknowledge`)).toHaveLength(1));

    fireEvent.click(await screen.findByRole("button", { name: "Resolve" }));
    dialog = await screen.findByRole("dialog", { name: "Resolve escalation" });
    fireEvent.change(within(dialog).getByRole("textbox"), { target: { value: "Customer paid in full" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Resolve" }));
    await waitFor(() => expect(posts(`/escalations/${ESC}/resolve`)[0][1]).toEqual({ resolutionNote: "Customer paid in full" }));
  });

  it("Finance Executive sees the queue without manager actions", async () => {
    renderAt("/account-receivable/payment-reminders/escalations");
    expect(await screen.findByText("Unassigned")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /assign|acknowledge|resolve/i })).not.toBeInTheDocument();
  });

  it("shows a backend refusal", async () => {
    auth.roles = ["Finance_Manager"];
    api.post.mockImplementation(() => fail(400, "The escalation is already RESOLVED."));
    renderAt("/account-receivable/payment-reminders/escalations");
    fireEvent.click(await screen.findByRole("button", { name: "Acknowledge" }));
    const dialog = await screen.findByRole("dialog", { name: "Acknowledge escalation" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Acknowledge" }));
    expect(await within(dialog).findByText("The escalation is already RESOLVED.")).toBeInTheDocument();
  });
});

/* ------------------------------------------------------------------ */
describe("Reminder policy", () => {
  it("Finance Manager edits and saves the whole policy", async () => {
    auth.roles = ["Finance_Manager"];
    api.put.mockImplementation((_u, body) => ok(policy({ minIntervalDays: body.minIntervalDays })));
    renderAt("/account-receivable/payment-reminders/policy");
    fireEvent.change(await screen.findByLabelText("Minimum days between reminders"), { target: { value: "5" } });
    fireEvent.click(screen.getByRole("button", { name: /save policy/i }));
    await waitFor(() => expect(api.put).toHaveBeenCalledTimes(1));
    expect(api.put.mock.calls[0][1]).toMatchObject({ minIntervalDays: 5, reminderOffsetsDays: [-7, 0, 3, 7], upcoming: { subject: "Upcoming {{invoiceNumber}}" } });
  });

  it("blocks invalid input and shows backend validation errors", async () => {
    auth.roles = ["Finance_Manager"];
    api.put.mockImplementation(() => fail(400, "The overdue template uses unknown placeholder(s) [x]."));
    renderAt("/account-receivable/payment-reminders/policy");
    fireEvent.change(await screen.findByLabelText("Reminder points"), { target: { value: "3, abc" } });
    fireEvent.click(screen.getByRole("button", { name: /save policy/i }));
    expect(await screen.findByText(/whole number of days/)).toBeInTheDocument();
    expect(api.put).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText("Reminder points"), { target: { value: "3, 7" } });
    fireEvent.click(screen.getByRole("button", { name: /save policy/i }));
    expect(await screen.findByText(/unknown placeholder\(s\) \[x\]/)).toBeInTheDocument();
  });

  it("is read-only for a Finance Executive", async () => {
    renderAt("/account-receivable/payment-reminders/policy");
    expect(await screen.findByLabelText("Minimum days between reminders")).toBeDisabled();
    expect(screen.queryByRole("button", { name: /save policy/i })).not.toBeInTheDocument();
  });
});

/* ------------------------------------------------------------------ */
describe("Navigation", () => {
  const labels = (roles) => {
    const has = (allowed) => allowed.some((r) => roles.includes(r));
    return getArSubmenu(has).flatMap((i) => [i.label, ...(i.children || []).map((c) => c.label)]);
  };
  it("shows Payment Reminders to Finance roles only", () => {
    expect(labels(["Finance_Executive"])).toContain("Payment Reminders");
    expect(labels(["Finance_Manager"])).toContain("Payment Reminders");
    expect(labels(["Super_Admin"])).not.toContain("Payment Reminders");
  });

  // Collections & Reminders lists only Payment Reminders and its guide; Reminders & Collections stays out of the menu.
  it("does not list Reminders & Collections in the sidebar for any role", () => {
    for (const roles of [["Finance_Executive"], ["Finance_Manager"], ["Super_Admin"]]) {
      expect(labels(roles)).not.toContain("Reminders & Collections");
    }
  });
});

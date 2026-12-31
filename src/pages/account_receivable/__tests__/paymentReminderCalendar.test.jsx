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
import { getReminderCalendar, normalizeCalendarItem, toLocalDate, CALENDAR_MAX_PAGES } from "../services/paymentReminderService";
import { addMonths, effectiveRange, periodLabel, visibleRange } from "../components/reminders/calendarDates";
import ReminderCalendar from "../pages/reminders/ReminderCalendar";
import ReminderDashboard from "../pages/reminders/ReminderDashboard";

/* ------------------------------------------------------------------ */
/* Fixtures (ReminderDtos.CalendarItem / CalendarSummary shapes)        */
/* ------------------------------------------------------------------ */

const ok = (data, message = "OK") => Promise.resolve({ data: { success: true, message, data } });
const fail = (status, message) => Promise.reject(Object.assign(new Error("Request failed"), { response: { status, data: { success: false, message } } }));
const paged = (content, extra = {}) => ({
  content, page: 0, size: 200, totalElements: content.length, totalPages: content.length ? 1 : 0, first: true, last: true, ...extra,
});

const CUST = "c2222222-2222-4222-8222-222222222222";
const CUST2 = "c5555555-5555-4555-8555-555555555555";
const INV = "i1111111-1111-4111-8111-111111111111";
const INV2 = "i6666666-6666-4666-8666-666666666666";
const REM = "r3333333-3333-4333-8333-333333333333";

let seq = 0;
const item = (over = {}) => ({
  reminderId: over.reminderId || `r-${++seq}`, invoiceId: INV, invoiceNumber: "INV-001", customerId: CUST, customerName: "Acme Corp",
  recipient: null, outstandingAmount: 5800, outstandingAtSend: null, currency: "INR", scheduledDate: "2026-12-10", dueDate: "2026-11-01",
  sentAt: null, lastAttemptAt: null, status: "PENDING", deliveryStatus: "UNKNOWN", stage: "OVERDUE", trigger: "AUTOMATIC", offsetDays: 30,
  attempts: 0, maxAttempts: 3, failureReason: null, skipReason: null, cancelledAt: null, cancelReason: null, escalationId: null,
  escalationStatus: null, promiseToPayStatus: null, promiseNextDate: null, paused: false, pauseReason: null, canReschedule: true,
  canCancel: true, canSend: true, sendRequiresOverride: false, ...over,
});
const sentItem = (over = {}) =>
  item({ status: "SENT", sentAt: "2026-12-02T09:30:00", attempts: 1, recipient: "ap@acme.test", outstandingAtSend: 5800, canReschedule: false, canCancel: false, canSend: false, ...over });
const calSummary = (over = {}) => ({
  startDate: "2026-11-30", endDate: "2027-01-03", customerId: null, total: 9, scheduled: 4, sending: 0, sent: 3, simulated: 1, failed: 2,
  skipped: 1, cancelled: 1, paused: 1, escalated: 5, ...over,
});
const history = (over = {}) => ({
  current: { invoiceId: INV, invoiceNumber: "INV-001", customerName: "Acme Corp", recipient: "ap@acme.test", eligible: true, stage: "OVERDUE" },
  reminders: [],
  escalations: [],
  history: [{ eventType: "SCHEDULED", reminderId: REM, note: "Scheduled by the policy", actorName: "system", occurredAt: "2026-12-01T06:00:00" }],
  ...over,
});

let routes;
const mockGets = () =>
  api.get.mockImplementation((url, config) => {
    const keys = Object.keys(routes).sort((a, b) => b.length - a.length);
    const key = keys.find((k) => url.includes(k));
    return key ? routes[key](url, config) : ok(null);
  });
const calls = (frag) => api.get.mock.calls.filter(([u]) => u.endsWith(frag));
const lastParams = (frag) => calls(frag).at(-1)?.[1]?.params;

function LocationProbe() {
  const loc = useLocation();
  return <div data-testid="location">{loc.pathname + loc.search}</div>;
}
const CAL = "/account-receivable/payment-reminders/calendar";
const renderAt = (path = CAL) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/account-receivable/payment-reminders" element={<ReminderDashboard />} />
        <Route path={CAL} element={<ReminderCalendar />} />
      </Routes>
      <LocationProbe />
    </MemoryRouter>
  );
const event = (name) => screen.findByRole("button", { name: new RegExp(`^${name},`) });

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-04T10:00:00"));
  seq = 0;
  auth.user = { user_id: "7", email: "fe@paves.test", name: "Finance Exec" };
  auth.roles = ["Finance_Executive"];
  routes = {
    "/payment-reminders/calendar/summary": () => ok(calSummary()),
    "/payment-reminders/calendar": () => ok(paged([item({ reminderId: REM })])),
    [`/payment-reminders/invoices/${INV}`]: () => ok(history()),
    "/payment-reminders/eligible-invoices": () =>
      ok(paged([{ invoiceId: INV, invoiceNumber: "INV-001", customerName: "Acme Corp" }, { invoiceId: INV2, invoiceNumber: "INV-002", customerName: "Globex" }])),
    "/payment-reminders/summary": () => ok({}),
    "/payment-reminders/escalations": () => ok(paged([])),
    "/billing-configurations/clients": () => ok([{ clientId: CUST, clientName: "Acme Corp" }, { clientId: CUST2, clientName: "Globex" }]),
  };
  mockGets();
});
afterEach(() => vi.useRealTimers());

/* ------------------------------------------------------------------ */
describe("calendar dates", () => {
  it("covers whole weeks with spillover days and steps by month safely", () => {
    const m = visibleRange("month", "2026-12-04");
    expect([m.start, m.end, m.days.length]).toEqual(["2026-11-30", "2027-01-03", 35]);
    expect(visibleRange("week", "2026-12-04")).toMatchObject({ start: "2026-11-30", end: "2026-12-06" });
    expect(visibleRange("day", "2026-12-04")).toMatchObject({ start: "2026-12-04", end: "2026-12-04" });
    expect(addMonths("2027-01-31", 1)).toBe("2027-02-28");
    expect(periodLabel("month", "2026-12-04")).toBe("December 2026");
    expect(effectiveRange({ start: "2026-11-30", end: "2027-01-03" }, "2026-12-05", "")).toEqual({ start: "2026-12-05", end: "2027-01-03" });
    expect(effectiveRange({ start: "2026-11-30", end: "2027-01-03" }, "2027-02-01", "")).toBeNull();
  });
});

describe("calendar service", () => {
  it("maps the real CalendarItem fields and reads every page of the PagedResponse", async () => {
    const n = normalizeCalendarItem(item({ outstandingAmount: "5800.50", paused: true, pauseReason: "COMMITMENT_ACTIVE", sendRequiresOverride: true }));
    expect(n).toMatchObject({ outstandingAmount: 5800.5, scheduledDate: "2026-12-10", status: "PENDING", trigger: "AUTOMATIC", attempts: 0, maxAttempts: 3, paused: true, sendRequiresOverride: true });
    expect(n).not.toHaveProperty("scheduledAt");

    routes["/payment-reminders/calendar"] = (_u, cfg) =>
      cfg.params.page === 0
        ? ok(paged([item({ reminderId: "a" })], { totalElements: 2, totalPages: 2, last: false }))
        : ok(paged([item({ reminderId: "b" })], { page: 1, totalElements: 2, totalPages: 2, first: false }));
    const r = await getReminderCalendar({ startDate: "2026-11-30", endDate: "2027-01-03" });
    expect(r.items.map((i) => i.reminderId)).toEqual(["a", "b"]);
    expect(r).toMatchObject({ totalElements: 2, truncated: false });
    expect(calls("/calendar").map(([, c]) => c.params.page)).toEqual([0, 1]);
  });

  it("stops after the page cap and reports a partial result", async () => {
    routes["/payment-reminders/calendar"] = (_u, cfg) => ok(paged([item({ reminderId: `p${cfg.params.page}` })], { page: cfg.params.page, totalElements: 50, totalPages: 50 }));
    const r = await getReminderCalendar({ startDate: "2026-11-30", endDate: "2027-01-03" });
    expect(calls("/calendar")).toHaveLength(CALENDAR_MAX_PAGES);
    expect(r.truncated).toBe(true);
  });
});

/* ------------------------------------------------------------------ */
describe("Month view", () => {
  it("requests the full visible grid, shows spillover days, summary counts and events", async () => {
    renderAt();
    expect(await event("INV-001")).toBeInTheDocument();
    expect(lastParams("/calendar")).toEqual({ startDate: "2026-11-30", endDate: "2027-01-03", page: 0, size: 200, sort: "scheduledDate,asc" });
    expect(lastParams("/calendar/summary")).toEqual({ startDate: "2026-11-30", endDate: "2027-01-03" });
    expect(screen.getByTestId("period-label")).toHaveTextContent("December 2026");
    expect(document.querySelector('[data-date="2026-11-30"]')).toBeInTheDocument();
    expect(document.querySelector('[data-date="2027-01-03"]')).toBeInTheDocument();
    // Summary tiles come from /calendar/summary.
    expect(await screen.findByText("1 paused by a payment commitment")).toBeInTheDocument();
    expect(screen.getByText("Escalations raised in this period")).toBeInTheDocument();
    const escalatedTile = screen.getByText("Escalations raised in this period").parentElement;
    expect(within(escalatedTile).getByText("5")).toBeInTheDocument();
    // Legend lists the backend statuses.
    const legend = screen.getByLabelText("Calendar legend");
    for (const l of ["Scheduled", "Sending", "Sent", "Simulated", "Failed", "Cancelled", "Skipped"]) expect(within(legend).getByText(l)).toBeInTheDocument();
  });

  it("shows a count and '+N more' when a date has many reminders", async () => {
    routes["/payment-reminders/calendar"] = () =>
      ok(paged([1, 2, 3, 4, 5].map((n) => item({ reminderId: `m${n}`, invoiceNumber: `INV-00${n}`, scheduledDate: "2026-12-15" }))));
    renderAt();
    const cell = await waitFor(() => {
      const c = document.querySelector('[data-date="2026-12-15"]');
      expect(within(c).getAllByTestId("calendar-event")).toHaveLength(3);
      return c;
    });
    expect(within(cell).getByTestId("day-count")).toHaveTextContent("5");
    fireEvent.click(within(cell).getByRole("button", { name: "+2 more" }));
    await waitFor(() => expect(screen.getByTestId("location")).toHaveTextContent("view=day&date=2026-12-15"));
    expect(await screen.findAllByTestId("day-reminder")).toHaveLength(5);
    expect(lastParams("/calendar")).toMatchObject({ startDate: "2026-12-15", endDate: "2026-12-15" });
  });

  it("navigates months, keeps filters, and returns to today", async () => {
    renderAt(`${CAL}?status=FAILED`);
    await event("INV-001");
    fireEvent.click(screen.getByRole("button", { name: "Next month" }));
    await waitFor(() => expect(lastParams("/calendar")).toMatchObject({ startDate: "2026-12-28", endDate: "2027-01-31", status: "FAILED" }));
    expect(screen.getByTestId("period-label")).toHaveTextContent("January 2027");
    fireEvent.click(screen.getByRole("button", { name: "Previous month" }));
    fireEvent.click(screen.getByRole("button", { name: "Previous month" }));
    await waitFor(() => expect(lastParams("/calendar")).toMatchObject({ startDate: "2026-10-26", endDate: "2026-12-06" }));
    fireEvent.click(screen.getByRole("button", { name: "Today" }));
    await waitFor(() => expect(lastParams("/calendar")).toMatchObject({ startDate: "2026-11-30", endDate: "2027-01-03", status: "FAILED" }));
    // Month / year selectors.
    fireEvent.change(screen.getByLabelText("Year"), { target: { value: "2027" } });
    await waitFor(() => expect(screen.getByTestId("period-label")).toHaveTextContent("December 2027"));
  });
});

describe("Week and day views", () => {
  it("fetches only the selected week, then only the selected day", async () => {
    routes["/payment-reminders/calendar"] = () =>
      ok(paged([item({ reminderId: "w1", scheduledDate: "2026-12-04" }), item({ reminderId: "w2", invoiceNumber: "INV-002", customerName: "Globex", scheduledDate: "2026-12-04" })]));
    renderAt();
    await event("INV-001");
    fireEvent.click(screen.getByRole("radio", { name: "Week" }));
    await waitFor(() => expect(lastParams("/calendar")).toMatchObject({ startDate: "2026-11-30", endDate: "2026-12-06" }));
    const day = document.querySelector('[data-date="2026-12-04"]');
    expect(within(day).getAllByTestId("calendar-event")).toHaveLength(2);
    expect(within(day).getByTestId("day-count")).toHaveTextContent("2 reminders");

    fireEvent.click(screen.getByRole("radio", { name: "Day" }));
    await waitFor(() => expect(lastParams("/calendar")).toMatchObject({ startDate: "2026-12-04", endDate: "2026-12-04" }));
    const rows = await screen.findAllByTestId("day-reminder");
    expect(rows).toHaveLength(2);
    expect(within(rows[1]).getByText("Globex")).toBeInTheDocument();
    expect(within(rows[0]).getByText("₹5,800.00")).toBeInTheDocument();
    expect(within(rows[0]).getByRole("button", { name: /send now/i })).toBeInTheDocument();
  });
});

/* ------------------------------------------------------------------ */
describe("Filters", () => {
  it("sends customer, invoice and status filters, and clears them", async () => {
    renderAt();
    await event("INV-001");
    await waitFor(() => expect(screen.getByRole("option", { name: "Globex" })).toBeInTheDocument());

    fireEvent.change(screen.getByLabelText("Customer"), { target: { value: CUST2 } });
    await waitFor(() => expect(lastParams("/calendar")).toMatchObject({ customerId: CUST2 }));
    expect(lastParams("/calendar/summary")).toMatchObject({ customerId: CUST2 });

    fireEvent.change(screen.getByLabelText("Reminder status"), { target: { value: "FAILED" } });
    await waitFor(() => expect(lastParams("/calendar")).toMatchObject({ customerId: CUST2, status: "FAILED" }));
    expect(screen.getByTestId("summary-scope")).toHaveTextContent(/status filters apply to the calendar only/);

    const invoiceInput = screen.getByLabelText("Invoice number");
    fireEvent.focus(invoiceInput);
    await waitFor(() => expect(calls("/eligible-invoices")).toHaveLength(1));
    expect(calls("/eligible-invoices")[0][1].params).toMatchObject({ customerId: CUST2, size: 200 });
    const before = calls("/calendar").length;
    fireEvent.change(invoiceInput, { target: { value: "INV-00" } }); // partial: no request
    expect(calls("/calendar")).toHaveLength(before);
    fireEvent.change(invoiceInput, { target: { value: "INV-002" } });
    await waitFor(() => expect(lastParams("/calendar")).toMatchObject({ invoiceId: INV2, status: "FAILED", customerId: CUST2 }));

    fireEvent.click(screen.getByRole("button", { name: /clear filters/i }));
    await waitFor(() => expect(lastParams("/calendar")).toEqual({ startDate: "2026-11-30", endDate: "2027-01-03", page: 0, size: 200, sort: "scheduledDate,asc" }));
    expect(screen.getByLabelText("Invoice number")).toHaveValue("");
  });

  it("limits requests to the date range and explains a period outside it", async () => {
    renderAt(`${CAL}?from=2026-12-10&to=2026-12-20`);
    await waitFor(() => expect(lastParams("/calendar")).toMatchObject({ startDate: "2026-12-10", endDate: "2026-12-20" }));
    expect(lastParams("/calendar/summary")).toMatchObject({ startDate: "2026-12-10", endDate: "2026-12-20" });
    const count = calls("/calendar").length;
    fireEvent.click(screen.getByRole("button", { name: "Next month" }));
    expect(await screen.findByText(/outside the selected date range/)).toBeInTheDocument();
    expect(calls("/calendar")).toHaveLength(count);
  });
});

/* ------------------------------------------------------------------ */
describe("Empty and error states", () => {
  it("handles an empty response", async () => {
    routes["/payment-reminders/calendar"] = () => ok(paged([]));
    renderAt();
    expect(await screen.findByText("No reminders are scheduled in this period.")).toBeInTheDocument();
  });

  it("shows the backend's error and retries", async () => {
    routes["/payment-reminders/calendar"] = () => fail(400, "The calendar range cannot exceed 366 days.");
    renderAt();
    expect(await screen.findByText("The calendar range cannot exceed 366 days.")).toBeInTheDocument();
    routes["/payment-reminders/calendar"] = () => ok(paged([item()]));
    fireEvent.click(screen.getAllByRole("button", { name: "Try again" })[0]);
    expect(await event("INV-001")).toBeInTheDocument();
  });

  it("shows nothing to users without a Finance role", async () => {
    auth.roles = ["Employee"];
    renderAt();
    expect(await screen.findByText(/available to Finance roles/)).toBeInTheDocument();
    expect(calls("/calendar")).toHaveLength(0);
  });
});

/* ------------------------------------------------------------------ */
describe("Reminder details", () => {
  it("opens the clicked reminder with indicators and backend-flagged actions", async () => {
    routes["/payment-reminders/calendar"] = () =>
      ok(
        paged([
          item({
            reminderId: REM, escalationId: "esc-1", escalationStatus: "OPEN", promiseToPayStatus: "PENDING", promiseNextDate: "2026-12-20",
            paused: true, pauseReason: "COMMITMENT_ACTIVE", sendRequiresOverride: true,
          }),
          sentItem({ reminderId: "sent-1", invoiceNumber: "INV-009", scheduledDate: "2026-12-02" }),
        ])
      );
    renderAt();
    const chip = await event("INV-001");
    expect(chip.querySelector('[data-indicator="escalation"]')).toBeInTheDocument();
    expect(chip.querySelector('[data-indicator="promise"]')).toBeInTheDocument();
    expect(chip.querySelector('[data-indicator="paused"]')).toBeInTheDocument();
    fireEvent.click(chip);

    const panel = await screen.findByRole("dialog", { name: "Reminder · INV-001" });
    expect(within(panel).getByText(REM)).toBeInTheDocument();
    expect(within(panel).getByText("10 Dec 2026")).toBeInTheDocument();
    expect(within(panel).getByText("Yes — an override reason is required")).toBeInTheDocument();
    expect(within(panel).getByText("Paused: the customer has an active payment commitment.")).toBeInTheDocument();
    expect(within(panel).getByRole("link", { name: "Open escalations" })).toHaveAttribute("href", "/account-receivable/payment-reminders/escalations?status=OPEN");
    expect(within(panel).getByRole("link", { name: /reminder history/i })).toHaveAttribute("href", `/account-receivable/payment-reminders/invoices/${INV}`);
    expect(within(panel).getByRole("link", { name: /view invoice/i })).toHaveAttribute("href", `/account-receivable/invoices/${INV}`);
    expect(await within(panel).findByText(/ap@acme.test \(customer's registered email/)).toBeInTheDocument();
    expect(within(panel).getByText("Reminder scheduled")).toBeInTheDocument();
    expect(within(panel).getByRole("button", { name: /send now \(override\)/i })).toBeInTheDocument();

    // A SENT reminder: no actions, delivery not confirmed.
    fireEvent.click(within(panel).getByRole("button", { name: "Close details" }));
    fireEvent.click(await event("INV-009"));
    const sent = await screen.findByRole("dialog", { name: "Reminder · INV-009" });
    expect(within(sent).getByText("Not confirmed (provider acceptance only)")).toBeInTheDocument();
    for (const name of [/send now/i, /retry/i, /reschedule/i, /^cancel$/i]) expect(within(sent).queryByRole("button", { name })).not.toBeInTheDocument();
  });
});

/* ------------------------------------------------------------------ */
describe("Actions", () => {
  it("reschedules through PUT /{id}/reschedule and moves the reminder after the refetch", async () => {
    let moved = false;
    routes["/payment-reminders/calendar"] = () => ok(paged([item({ reminderId: REM, scheduledDate: moved ? "2026-12-18" : "2026-12-10" })]));
    api.put.mockImplementation(() => {
      moved = true;
      return ok({ reminderId: REM, status: "PENDING", scheduledDate: "2026-12-18" });
    });
    renderAt();
    fireEvent.click(await event("INV-001"));
    const panel = await screen.findByRole("dialog", { name: "Reminder · INV-001" });
    fireEvent.click(within(panel).getByRole("button", { name: /reschedule/i }));
    const dlg = await screen.findByRole("dialog", { name: "Reschedule reminder" });
    fireEvent.change(within(dlg).getByLabelText("New date"), { target: { value: "2026-12-18" } });
    fireEvent.change(within(dlg).getByLabelText("Reason"), { target: { value: "Customer asked for next week" } });
    const before = calls("/calendar").length;
    fireEvent.click(within(dlg).getByRole("button", { name: "Reschedule" }));
    await waitFor(() => expect(api.put).toHaveBeenCalledWith(expect.stringMatching(new RegExp(`/payment-reminders/${REM}/reschedule$`)), { scheduledDate: "2026-12-18", reason: "Customer asked for next week" }));
    await waitFor(() => expect(calls("/calendar").length).toBeGreaterThan(before));
    expect(calls("/calendar/summary").length).toBeGreaterThan(1);
    await waitFor(() => expect(within(document.querySelector('[data-date="2026-12-18"]')).getByTestId("calendar-event")).toBeInTheDocument());
    expect(within(document.querySelector('[data-date="2026-12-10"]')).queryByTestId("calendar-event")).not.toBeInTheDocument();
  });

  it("cancels with a reason and shows CANCELLED after the refetch", async () => {
    let cancelled = false;
    routes["/payment-reminders/calendar"] = () =>
      ok(paged([cancelled ? item({ reminderId: REM, status: "CANCELLED", canSend: false, canCancel: false, canReschedule: false }) : item({ reminderId: REM })]));
    api.post.mockImplementation(() => {
      cancelled = true;
      return ok({ reminderId: REM, status: "CANCELLED", scheduledDate: "2026-12-10" });
    });
    renderAt();
    fireEvent.click(await event("INV-001"));
    const panel = await screen.findByRole("dialog", { name: "Reminder · INV-001" });
    fireEvent.click(within(panel).getByRole("button", { name: /^cancel$/i }));
    const dlg = await screen.findByRole("dialog", { name: "Cancel reminder" });
    fireEvent.click(within(dlg).getByRole("button", { name: "Cancel Reminder" }));
    expect(await within(dlg).findByText("A reason is required.")).toBeInTheDocument();
    expect(api.post).not.toHaveBeenCalled();
    fireEvent.change(within(dlg).getByLabelText("Reason"), { target: { value: "Paid by cheque" } });
    fireEvent.click(within(dlg).getByRole("button", { name: "Cancel Reminder" }));
    await waitFor(() => expect(api.post).toHaveBeenCalledWith(expect.stringMatching(new RegExp(`/payment-reminders/${REM}/cancel$`)), { reason: "Paid by cheque" }));
    expect(await event("INV-001").then((b) => b.getAttribute("aria-label"))).toMatch(/Cancelled$/);
    const refreshed = await screen.findByRole("dialog", { name: "Reminder · INV-001" });
    await waitFor(() => expect(within(refreshed).queryByRole("button", { name: /reschedule/i })).not.toBeInTheDocument());
  });

  it("sends now via POST /{id}/send, showing the recipient and never claiming inbox delivery", async () => {
    api.post.mockReturnValue(ok({ reminderId: REM, status: "SENT", scheduledDate: "2026-12-10", sentAt: "2026-12-04T10:00:00" }));
    renderAt(`${CAL}?view=day&date=2026-12-10`);
    const row = (await screen.findAllByTestId("day-reminder"))[0];
    fireEvent.click(within(row).getByRole("button", { name: /send now/i }));
    const dlg = await screen.findByRole("dialog", { name: "Send reminder now" });
    expect(within(dlg).getByText("ap@acme.test")).toBeInTheDocument();
    expect(within(dlg).queryByLabelText("Override reason")).not.toBeInTheDocument();
    fireEvent.click(within(dlg).getByRole("button", { name: "Confirm and Send" }));
    await waitFor(() => expect(api.post).toHaveBeenCalledWith(expect.stringMatching(new RegExp(`/payment-reminders/${REM}/send$`)), null, { params: {} }));
    expect(await within(dlg).findByText(/Delivery to the customer's inbox is not confirmed/)).toBeInTheDocument();
    await waitFor(() => expect(calls("/calendar").length).toBeGreaterThan(1));
  });

  it("requires an override reason when the backend says so", async () => {
    routes["/payment-reminders/calendar"] = () => ok(paged([item({ reminderId: REM, paused: true, pauseReason: "COMMITMENT_ACTIVE", sendRequiresOverride: true })]));
    api.post.mockReturnValue(ok({ reminderId: REM, status: "SENT", scheduledDate: "2026-12-10" }));
    renderAt(`${CAL}?view=day&date=2026-12-10`);
    const row = (await screen.findAllByTestId("day-reminder"))[0];
    expect(within(row).getByText(/Paused: the customer has an active payment commitment/)).toBeInTheDocument();
    fireEvent.click(within(row).getByRole("button", { name: /send now \(override\)/i }));
    const dlg = await screen.findByRole("dialog", { name: "Send reminder now" });
    fireEvent.click(within(dlg).getByRole("button", { name: "Confirm and Send" }));
    expect(await within(dlg).findByText(/override reason is required/)).toBeInTheDocument();
    expect(api.post).not.toHaveBeenCalled();
    fireEvent.change(within(dlg).getByLabelText("Override reason"), { target: { value: "Customer asked for a copy" } });
    fireEvent.click(within(dlg).getByRole("button", { name: "Confirm and Send" }));
    await waitFor(() => expect(api.post).toHaveBeenCalledWith(expect.stringMatching(/\/send$/), null, { params: { overrideReason: "Customer asked for a copy" } }));
  });

  it("shows a backend refusal and keeps actions hidden for terminal reminders", async () => {
    routes["/payment-reminders/calendar"] = () =>
      ok(
        paged([
          item({ reminderId: REM }),
          item({ reminderId: "sk", invoiceNumber: "INV-PAID", status: "SKIPPED", skipReason: "FULLY_PAID", outstandingAmount: 0, canSend: false, canCancel: false, canReschedule: false }),
        ])
      );
    api.post.mockImplementation(() => fail(409, "The reminder is no longer pending."));
    renderAt(`${CAL}?view=day&date=2026-12-10`);
    const rows = await screen.findAllByTestId("day-reminder");
    expect(within(rows[1]).queryByRole("button", { name: /send|reschedule|cancel/i })).not.toBeInTheDocument();
    fireEvent.click(within(rows[0]).getByRole("button", { name: /send now/i }));
    const dlg = await screen.findByRole("dialog", { name: "Send reminder now" });
    fireEvent.click(within(dlg).getByRole("button", { name: "Confirm and Send" }));
    expect(await within(dlg).findByText("The reminder is no longer pending.")).toBeInTheDocument();
  });
});

describe("Navigation", () => {
  it("adds a Calendar tab next to the existing reminder pages", async () => {
    renderAt("/account-receivable/payment-reminders");
    const nav = screen.getByRole("navigation", { name: "Payment reminders" });
    for (const t of ["Dashboard", "Invoices", "Calendar", "Escalations", "Policy"]) expect(within(nav).getByRole("link", { name: t })).toBeInTheDocument();
    fireEvent.click(within(nav).getByRole("link", { name: "Calendar" }));
    await waitFor(() => expect(screen.getByTestId("location")).toHaveTextContent(CAL));
    expect(await screen.findByRole("heading", { name: "Payment Reminder Calendar" })).toBeInTheDocument();
  });
});

/* ------------------------------------------------------------------ */
/* Regression: the AR backend's @Primary ObjectMapper writes LocalDate as [y, m, d]. */

/** A CalendarItem exactly as the backend serializes it: LocalDate / LocalDateTime as arrays, optional fields null. */
const wire = (over = {}) =>
  item({
    scheduledDate: [2026, 12, 10], dueDate: [2026, 11, 1], promiseNextDate: null, recipient: null, outstandingAmount: null, currency: null,
    customerName: null, escalationId: null, escalationStatus: null, promiseToPayStatus: null, pauseReason: null, maxAttempts: null, ...over,
  });

describe("LocalDate arrays from the backend", () => {
  it("parses arrays and ISO strings to date-only values, rejecting invalid dates", () => {
    expect(toLocalDate([2026, 12, 10])).toBe("2026-12-10");
    expect(toLocalDate([2027, 1, 3])).toBe("2027-01-03");
    expect(toLocalDate("2026-12-10")).toBe("2026-12-10");
    expect(toLocalDate("2026-12-10T23:30:00")).toBe("2026-12-10");
    expect(toLocalDate("2026,12,10")).toBe("2026-12-10");
    for (const bad of [null, undefined, "", [2026, 2, 30], "2026-13-01", [2026, 12], "garbage", 20261210]) expect(toLocalDate(bad)).toBeNull();
    expect(normalizeCalendarItem(wire()).scheduledDate).toBe("2026-12-10");
    expect(normalizeCalendarItem(wire({ scheduledDate: null })).scheduledDate).toBeNull();
  });

  it("renders all four scheduled reminders on their exact days, across month boundaries", async () => {
    routes["/payment-reminders/calendar"] = () =>
      ok(
        paged([
          wire({ reminderId: "a1", invoiceNumber: "INV-101", scheduledDate: [2026, 11, 30] }),
          wire({ reminderId: "a2", invoiceNumber: "INV-102", scheduledDate: [2026, 12, 10] }),
          wire({ reminderId: "a3", invoiceNumber: "INV-103", scheduledDate: [2026, 12, 10] }),
          wire({ reminderId: "a4", invoiceNumber: "INV-104", scheduledDate: [2027, 1, 2] }),
          wire({ reminderId: "a5", invoiceNumber: "INV-105", status: "SENT", sentAt: [2026, 12, 2, 9, 30], scheduledDate: [2026, 12, 2], canSend: false, canCancel: false, canReschedule: false }),
        ])
      );
    renderAt();
    await event("INV-101");
    const cell = (d) => document.querySelector(`[data-date="${d}"]`);
    const names = (d) => within(cell(d)).queryAllByTestId("calendar-event").map((b) => b.getAttribute("aria-label").split(",")[0]);
    expect(names("2026-11-30")).toEqual(["INV-101"]);
    expect(names("2026-12-10")).toEqual(["INV-102", "INV-103"]);
    expect(names("2027-01-02")).toEqual(["INV-104"]);
    expect(names("2026-12-02")).toEqual(["INV-105"]);
    expect(screen.getAllByTestId("calendar-event")).toHaveLength(5);
    expect(within(cell("2026-12-02")).getByTestId("calendar-event").getAttribute("aria-label")).toMatch(/Sent$/);
    expect(screen.getAllByTestId("calendar-event").filter((b) => /Scheduled$/.test(b.getAttribute("aria-label")))).toHaveLength(4);
    expect(screen.queryByTestId("undated-warning")).not.toBeInTheDocument();
    expect(screen.queryByText(/No reminders/)).not.toBeInTheDocument();

    // Null optional fields render safely in the details.
    fireEvent.click(within(cell("2026-12-10")).getAllByTestId("calendar-event")[0]);
    const panel = await screen.findByRole("dialog", { name: "Reminder · INV-102" });
    expect(within(panel).getByText("10 Dec 2026")).toBeInTheDocument();
    expect(within(panel).getByText("01 Nov 2026")).toBeInTheDocument();
  });

  it("shows array-dated reminders in the week and day views", async () => {
    routes["/payment-reminders/calendar"] = () => ok(paged([wire({ reminderId: "w1", scheduledDate: [2026, 12, 4] }), wire({ reminderId: "w2", invoiceNumber: "INV-002", scheduledDate: [2026, 12, 6] })]));
    renderAt(`${CAL}?view=week`);
    await event("INV-001");
    expect(within(document.querySelector('[data-date="2026-12-04"]')).getAllByTestId("calendar-event")).toHaveLength(1);
    expect(within(document.querySelector('[data-date="2026-12-06"]')).getAllByTestId("calendar-event")).toHaveLength(1);
    fireEvent.click(screen.getByRole("radio", { name: "Day" }));
    expect(await screen.findAllByTestId("day-reminder")).toHaveLength(1);
  });

  it("moves the event when the reschedule response and refetch carry array dates", async () => {
    let moved = false;
    routes["/payment-reminders/calendar"] = () => ok(paged([wire({ reminderId: REM, scheduledDate: moved ? [2027, 1, 15] : [2026, 12, 10] })]));
    api.put.mockImplementation(() => {
      moved = true;
      return ok({ reminderId: REM, status: "PENDING", scheduledDate: [2027, 1, 15] });
    });
    renderAt();
    fireEvent.click(await event("INV-001"));
    fireEvent.click(within(await screen.findByRole("dialog", { name: "Reminder · INV-001" })).getByRole("button", { name: /reschedule/i }));
    const dlg = await screen.findByRole("dialog", { name: "Reschedule reminder" });
    expect(within(dlg).getByLabelText("New date")).toHaveValue("2026-12-10");
    fireEvent.change(within(dlg).getByLabelText("New date"), { target: { value: "2027-01-15" } });
    fireEvent.change(within(dlg).getByLabelText("Reason"), { target: { value: "Customer request" } });
    fireEvent.click(within(dlg).getByRole("button", { name: "Reschedule" }));
    // Outside the visible grid: the calendar follows the reminder to January.
    await waitFor(() => expect(screen.getByTestId("period-label")).toHaveTextContent("January 2027"));
    await waitFor(() => expect(within(document.querySelector('[data-date="2027-01-15"]')).getByTestId("calendar-event")).toBeInTheDocument());
  });

  it("reports reminders whose date cannot be placed instead of dropping them silently", async () => {
    routes["/payment-reminders/calendar"] = () => ok(paged([wire({ reminderId: "ok1" }), wire({ reminderId: "bad1", invoiceNumber: "INV-BAD", scheduledDate: null })]));
    renderAt();
    await event("INV-001");
    expect(screen.getByTestId("undated-warning")).toHaveTextContent("1 reminder returned for this period could not be placed");
    expect(screen.getByTestId("undated-warning")).toHaveTextContent("INV-BAD");
    expect(screen.getAllByTestId("calendar-event")).toHaveLength(1);
  });
});

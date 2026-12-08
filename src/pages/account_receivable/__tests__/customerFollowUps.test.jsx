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
import { followUpLabel, followUpTone } from "../services/customerFollowUpService";
import CustomerFollowUps from "../pages/CustomerFollowUps";
import CustomerFollowUpForm from "../pages/CustomerFollowUpForm";
import CustomerFollowUpDetail from "../pages/CustomerFollowUpDetail";

const ok = (data, message = "OK") => ({ data: { success: true, message, data } });
const page = (content) => ({ content, page: 0, size: 20, totalElements: content.length, totalPages: content.length ? 1 : 0, first: true, last: true });
const httpError = (status, message) => Object.assign(new Error("Request failed"), { response: { status, data: { success: false, message } } });

const CUSTOMER_ID = "c1111111-1111-4111-8111-111111111111";
const INVOICE_ID = "i2222222-2222-4222-8222-222222222222";
const PROMISE_ID = "p3333333-3333-4333-8333-333333333333";
const FU_ID = "f4444444-4444-4444-8444-444444444444";

const view = (over = {}) => ({
  followUpId: FU_ID,
  customerId: CUSTOMER_ID,
  customerName: "Acme Corp",
  invoiceId: INVOICE_ID,
  invoiceNumber: "INV-001",
  paymentPromiseId: PROMISE_ID,
  assignedToUserId: 7,
  assignedToName: "fe@paves.test",
  scheduledDate: "2026-12-01",
  communicationChannel: "PHONE",
  subject: "Call about promised payment",
  notes: "Ask for remittance advice",
  outcome: null,
  status: "PENDING",
  due: "DUE_TODAY",
  completedAt: null,
  completedBy: null,
  cancelledAt: null,
  cancelledBy: null,
  cancelReason: null,
  createdBy: "fe@paves.test",
  createdAt: "2026-11-30T09:00:00",
  ...over,
});

const detail = (over = {}, history) => ({
  followUp: view(over),
  history: history || [
    { eventType: "CREATED", note: "PHONE on 2026-11-28, assigned to fe@paves.test", actorName: "fe@paves.test", occurredAt: "2026-11-27T09:00:00" },
    { eventType: "RESCHEDULED", note: "2026-11-28 -> 2026-12-01", actorName: "fe@paves.test", occurredAt: "2026-11-28T09:00:00" },
  ],
});

const summary = { asOfDate: "2026-12-01", open: 5, dueToday: 1, overdue: 2, upcoming: 2, completed: 3, cancelled: 1 };

const mockGets = (extra = {}) => {
  api.get.mockImplementation((url, config = {}) => {
    for (const [pattern, handler] of Object.entries(extra)) {
      if (url.includes(pattern)) return typeof handler === "function" ? handler(url, config) : Promise.resolve(handler);
    }
    if (url.includes("/customer-follow-ups/summary")) return Promise.resolve(ok(summary));
    if (/\/customer-follow-ups\/[^/]+$/.test(url)) return Promise.resolve(ok(detail()));
    if (url.endsWith("/customer-follow-ups"))
      return Promise.resolve(
        ok(
          page([
            view(),
            view({ followUpId: "f2", subject: "Overdue chase", due: "OVERDUE", status: "IN_PROGRESS" }),
            view({ followUpId: "f3", subject: "Next week", due: "UPCOMING" }),
            view({ followUpId: "f4", subject: "Done call", due: null, status: "COMPLETED", outcome: "Paid" }),
          ])
        )
      );
    if (url.endsWith("/payment-promises"))
      return Promise.resolve(ok(page([{ promiseId: PROMISE_ID, customerId: CUSTOMER_ID, invoiceId: INVOICE_ID, invoiceNumber: "INV-001", currency: "INR", promisedAmount: 1000, status: "PENDING", state: "OPEN" }])));
    if (url.includes("/billing-configurations/clients")) return Promise.resolve(ok([{ clientId: CUSTOMER_ID, clientName: "Acme Corp" }]));
    if (url.includes("/payments/eligible-invoices"))
      return Promise.resolve(ok([{ invoiceId: INVOICE_ID, invoiceNumber: "INV-001", dueDate: "2026-11-01", currencyCode: "INR", invoiceAmount: 2000, outstandingBalance: 1000 }]));
    return Promise.resolve(ok(null));
  });
};

function LocationProbe() {
  const loc = useLocation();
  return <div data-testid="location">{loc.pathname + loc.search}</div>;
}

const renderAt = (path) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/account-receivable/customer-follow-ups" element={<CustomerFollowUps />} />
        <Route path="/account-receivable/customer-follow-ups/new" element={<CustomerFollowUpForm />} />
        <Route path="/account-receivable/customer-follow-ups/:followUpId" element={<CustomerFollowUpDetail />} />
        <Route path="/account-receivable/customer-follow-ups/:followUpId/edit" element={<CustomerFollowUpForm />} />
      </Routes>
      <LocationProbe />
    </MemoryRouter>
  );

beforeEach(() => {
  vi.clearAllMocks();
  auth.user = { user_id: "7", email: "fe@paves.test", name: "Finance Exec" };
  auth.roles = ["FINANCE_MANAGER"];
  mockGets();
});

describe("follow-up labels", () => {
  it("labels lifecycle statuses and due classifications distinctly", () => {
    expect(["PENDING", "IN_PROGRESS", "COMPLETED", "CANCELLED", "OVERDUE", "DUE_TODAY", "UPCOMING"].map(followUpLabel)).toEqual([
      "Pending",
      "In Progress",
      "Completed",
      "Cancelled",
      "Overdue",
      "Due Today",
      "Upcoming",
    ]);
    expect(followUpTone("OVERDUE")).toBe("danger");
    expect(followUpTone("UNKNOWN_FUTURE")).toBe("neutral");
  });
});

describe("Customer follow-up dashboard and list", () => {
  it("loads summary and list, showing server-provided due classification separately from status", async () => {
    const { container } = renderAt("/account-receivable/customer-follow-ups");
    expect(await screen.findByText("Overdue chase")).toBeInTheDocument();
    const table = container.querySelector("table");
    for (const v of ["PENDING", "IN_PROGRESS", "COMPLETED", "OVERDUE", "DUE_TODAY", "UPCOMING"]) {
      expect(table.querySelector(`[data-status="${v}"]`)).not.toBeNull();
    }
    expect(screen.getByText("Open Follow-ups")).toBeInTheDocument();
  });

  it("filters by due classification from the Overdue card", async () => {
    renderAt("/account-receivable/customer-follow-ups");
    await screen.findByText("Overdue chase");
    fireEvent.click(screen.getAllByText("Overdue").map((el) => el.closest("button[aria-pressed]")).find(Boolean));
    await waitFor(() => expect(screen.getByTestId("location").textContent).toContain("due=OVERDUE"));
    await waitFor(() => {
      const last = api.get.mock.calls.filter(([u]) => u.endsWith("/customer-follow-ups")).pop();
      expect(last[1].params).toMatchObject({ due: "OVERDUE", page: 0, size: 20 });
    });
  });

  it("starts a pending follow-up from the list with start=true and refreshes the summary", async () => {
    api.put.mockResolvedValue({ data: { success: true, data: detail({ status: "IN_PROGRESS" }) } });
    renderAt("/account-receivable/customer-follow-ups");
    await screen.findByText("Overdue chase");
    const summaryCalls = () => api.get.mock.calls.filter(([u]) => u.includes("/summary")).length;
    const before = summaryCalls();
    fireEvent.click(screen.getByLabelText(`Start follow-up ${FU_ID.slice(0, 8).toUpperCase()}`));
    await waitFor(() => expect(api.put).toHaveBeenCalledWith(expect.stringMatching(new RegExp(`/customer-follow-ups/${FU_ID}$`)), { start: true }));
    await waitFor(() => expect(summaryCalls()).toBeGreaterThan(before));
  });

  it("offers no lifecycle actions on completed follow-ups", async () => {
    renderAt("/account-receivable/customer-follow-ups");
    await screen.findByText("Done call");
    expect(screen.queryByLabelText("Complete follow-up F4")).toBeNull();
    expect(screen.queryByLabelText("Cancel follow-up F4")).toBeNull();
  });
});

describe("Create follow-up", () => {
  const fill = () => {
    fireEvent.change(screen.getByLabelText(/Follow-up date/), { target: { value: "2026-12-05" } });
    fireEvent.change(screen.getByLabelText(/Communication channel/), { target: { value: "EMAIL" } });
    fireEvent.change(screen.getByLabelText(/Subject/), { target: { value: "Confirm payment date" } });
  };

  it("creates an invoice- and promise-linked follow-up assigned to the current user", async () => {
    api.post.mockResolvedValue({ data: { success: true, data: detail() } });
    renderAt(`/account-receivable/customer-follow-ups/new?customerId=${CUSTOMER_ID}&invoiceId=${INVOICE_ID}&paymentPromiseId=${PROMISE_ID}`);
    await waitFor(() => expect(screen.getByLabelText(/Related payment commitment/)).not.toBeDisabled());
    expect(screen.getByLabelText(/Related invoice/)).toHaveValue(INVOICE_ID);
    expect(screen.getByLabelText(/Related payment commitment/)).toHaveValue(PROMISE_ID);
    fill();
    fireEvent.click(screen.getByRole("button", { name: "Create Follow-up" }));
    await waitFor(() => expect(api.post).toHaveBeenCalledTimes(1));
    const [url, body] = api.post.mock.calls[0];
    expect(url).toMatch(/\/api\/v1\/receivables\/customer-follow-ups$/);
    expect(body).toMatchObject({
      customerId: CUSTOMER_ID,
      invoiceId: INVOICE_ID,
      paymentPromiseId: PROMISE_ID,
      scheduledDate: "2026-12-05",
      communicationChannel: "EMAIL",
      subject: "Confirm payment date",
      assigneeUserId: null,
      assigneeName: null,
    });
    expect(body.idempotencyKey).toBeTruthy();
    await waitFor(() => expect(screen.getByTestId("location").textContent).toBe(`/account-receivable/customer-follow-ups/${FU_ID}`));
  });

  it("creates a customer-only follow-up assigned to another user", async () => {
    api.post.mockResolvedValue({ data: { success: true, data: detail() } });
    renderAt(`/account-receivable/customer-follow-ups/new?customerId=${CUSTOMER_ID}`);
    await waitFor(() => expect(screen.getByLabelText(/Related invoice/)).not.toBeDisabled());
    fill();
    fireEvent.click(screen.getByLabelText("Another user"));
    fireEvent.change(screen.getByLabelText(/User ID/), { target: { value: "99" } });
    fireEvent.change(screen.getByLabelText(/Assignee name/), { target: { value: "Priya" } });
    fireEvent.click(screen.getByRole("button", { name: "Create Follow-up" }));
    await waitFor(() => expect(api.post).toHaveBeenCalledTimes(1));
    expect(api.post.mock.calls[0][1]).toMatchObject({ invoiceId: null, paymentPromiseId: null, assigneeUserId: 99, assigneeName: "Priya" });
  });

  it("requires customer, date, channel and subject", async () => {
    renderAt("/account-receivable/customer-follow-ups/new");
    fireEvent.click(await screen.findByRole("button", { name: "Create Follow-up" }));
    expect(await screen.findByText("Select a customer.")).toBeInTheDocument();
    expect(screen.getByText("The follow-up date is required.")).toBeInTheDocument();
    expect(screen.getByText("Select a communication channel.")).toBeInTheDocument();
    expect(screen.getByText("The subject is required.")).toBeInTheDocument();
    expect(api.post).not.toHaveBeenCalled();
  });

  it("shows backend validation errors (e.g. invoice of another customer)", async () => {
    api.post.mockRejectedValue(httpError(400, "The invoice belongs to another customer."));
    renderAt(`/account-receivable/customer-follow-ups/new?customerId=${CUSTOMER_ID}&invoiceId=${INVOICE_ID}`);
    await waitFor(() => expect(screen.getByLabelText(/Related invoice/)).not.toBeDisabled());
    fill();
    fireEvent.click(screen.getByRole("button", { name: "Create Follow-up" }));
    expect(await screen.findByText("The invoice belongs to another customer.")).toBeInTheDocument();
  });
});

describe("Follow-up detail and lifecycle", () => {
  it("shows linked records, due classification and the audit history including reschedules", async () => {
    renderAt(`/account-receivable/customer-follow-ups/${FU_ID}`);
    expect(await screen.findByText("Linked payment commitment")).toBeInTheDocument();
    expect(screen.getAllByText("Due Today").length).toBeGreaterThan(0);
    expect(screen.getByText("Rescheduled")).toBeInTheDocument();
    expect(screen.getByText("2026-11-28 -> 2026-12-01")).toBeInTheDocument();
  });

  it("starts a pending follow-up", async () => {
    api.put.mockResolvedValue({ data: { success: true, data: detail({ status: "IN_PROGRESS" }) } });
    renderAt(`/account-receivable/customer-follow-ups/${FU_ID}`);
    fireEvent.click(await screen.findByRole("button", { name: /Start/ }));
    await waitFor(() => expect(api.put).toHaveBeenCalledWith(expect.stringMatching(new RegExp(`/customer-follow-ups/${FU_ID}$`)), { start: true }));
    await waitFor(() => expect(screen.queryByRole("button", { name: /Start/ })).toBeNull());
    expect(screen.getAllByText("In Progress").length).toBeGreaterThan(0);
  });

  it("completes only with an outcome, and cannot be completed again", async () => {
    api.post.mockResolvedValue({ data: { success: true, data: detail({ status: "COMPLETED", due: null, outcome: "Customer confirmed payment on 5th", completedBy: "fe@paves.test", completedAt: "2026-12-01T11:00:00" }) } });
    renderAt(`/account-receivable/customer-follow-ups/${FU_ID}`);
    fireEvent.click(await screen.findByRole("button", { name: /Complete/ }));
    const dialog = screen.getByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Complete" }));
    expect(await within(dialog).findByText("Outcome is required.")).toBeInTheDocument();
    expect(api.post).not.toHaveBeenCalled();
    fireEvent.change(within(dialog).getByRole("textbox"), { target: { value: "Customer confirmed payment on 5th" } });
    const confirm = within(dialog).getByRole("button", { name: "Complete" });
    fireEvent.click(confirm);
    fireEvent.click(confirm); // double click is ignored while the first request runs
    await waitFor(() => expect(api.post).toHaveBeenCalledTimes(1));
    expect(api.post).toHaveBeenCalledWith(expect.stringMatching(new RegExp(`/customer-follow-ups/${FU_ID}/complete$`)), { outcome: "Customer confirmed payment on 5th" });
    expect(await screen.findByText("Customer confirmed payment on 5th")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Complete/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /Edit \/ Reschedule/ })).toBeNull();
  });

  it("cancels only with a reason", async () => {
    api.post.mockResolvedValue({ data: { success: true, data: detail({ status: "CANCELLED", due: null, cancelReason: "Duplicate", cancelledBy: "fe@paves.test" }) } });
    renderAt(`/account-receivable/customer-follow-ups/${FU_ID}`);
    fireEvent.click(await screen.findByRole("button", { name: /^Cancel$/ }));
    const dialog = screen.getByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel Follow-up" }));
    expect(await within(dialog).findByText("Cancellation reason is required.")).toBeInTheDocument();
    fireEvent.change(within(dialog).getByRole("textbox"), { target: { value: "Duplicate" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel Follow-up" }));
    await waitFor(() => expect(api.post).toHaveBeenCalledWith(expect.stringMatching(/\/cancel$/), { reason: "Duplicate" }));
    expect(await screen.findByText("Duplicate")).toBeInTheDocument();
  });

  it("reschedules through the edit form", async () => {
    api.put.mockResolvedValue({ data: { success: true, data: detail({ scheduledDate: "2026-12-09" }) } });
    renderAt(`/account-receivable/customer-follow-ups/${FU_ID}/edit`);
    const date = await screen.findByLabelText(/Follow-up date/);
    fireEvent.change(date, { target: { value: "2026-12-09" } });
    expect(screen.getByText(/previous date is kept in the history/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Save Changes" }));
    await waitFor(() => expect(api.put).toHaveBeenCalledTimes(1));
    expect(api.put.mock.calls[0][1]).toMatchObject({ scheduledDate: "2026-12-09", communicationChannel: "PHONE", assigneeUserId: null });
  });

  it("blocks editing a completed follow-up", async () => {
    mockGets({ [`/customer-follow-ups/${FU_ID}`]: ok(detail({ status: "COMPLETED", due: null })) });
    renderAt(`/account-receivable/customer-follow-ups/${FU_ID}/edit`);
    expect(await screen.findByText(/is Completed and can no longer be changed/)).toBeInTheDocument();
  });
});

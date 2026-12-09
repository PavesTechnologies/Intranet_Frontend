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
import {
  validateInstallmentRows,
  validateAssignee,
  buildAssignee,
  promiseLabel,
  promiseTone,
  normalizePromiseDetail,
} from "../services/paymentPromiseService";
import PaymentPromises from "../pages/PaymentPromises";
import PaymentPromiseForm from "../pages/PaymentPromiseForm";
import PaymentPromiseDetail from "../pages/PaymentPromiseDetail";
import { getArSubmenu } from "../../../config/navigationMenus";

const ok = (data, message = "OK") => ({ data: { success: true, message, data } });
const page = (content) => ({ content, page: 0, size: 20, totalElements: content.length, totalPages: content.length ? 1 : 0, first: true, last: true });
const httpError = (status, message) => Object.assign(new Error("Request failed"), { response: { status, data: { success: false, message } } });

const CUSTOMER_ID = "c1111111-1111-4111-8111-111111111111";
const INVOICE_ID = "i2222222-2222-4222-8222-222222222222";
const PROMISE_ID = "p3333333-3333-4333-8333-333333333333";
const FUTURE_1 = "2099-12-10";
const FUTURE_2 = "2099-12-20";
const PAST = "2020-01-10";

const row = (over = {}) => ({
  promiseId: PROMISE_ID,
  customerId: CUSTOMER_ID,
  customerName: "Acme Corp",
  invoiceId: INVOICE_ID,
  invoiceNumber: "INV-001",
  currency: "INR",
  promisedAmount: 200000,
  fulfilledAmount: 0,
  remainingAmount: 200000,
  status: "PENDING",
  state: "OPEN",
  nextPromisedDate: FUTURE_1,
  assignedToUserId: 7,
  assignedToName: "fe@paves.test",
  createdAt: "2026-11-30T10:00:00",
  missedInstallments: 0,
  statusSince: "2026-11-30",
  ...over,
});

const detail = (over = {}, rowOver = {}) => ({
  promise: row(rowOver),
  capturedOutstanding: 200000,
  baselineAllocated: 50000,
  currentInvoiceOutstanding: 150000,
  commitmentSource: "PHONE",
  incomingEmailId: null,
  communicationReference: "Call with AP",
  notes: "Customer will pay in two parts",
  createdBy: "fe@paves.test",
  closedAt: null,
  closedBy: null,
  closeReason: null,
  statusAtClose: null,
  installments: [
    { sequence: 1, promisedDate: FUTURE_1, promisedAmount: 100000, fulfilledAmount: 0, remainingAmount: 100000, status: "PENDING", fulfilledOn: null, missed: false },
    { sequence: 2, promisedDate: FUTURE_2, promisedAmount: 100000, fulfilledAmount: 0, remainingAmount: 100000, status: "PENDING", fulfilledOn: null, missed: false },
  ],
  history: [
    { eventType: "CREATED", note: "Schedule [100000.00 on 2099-12-10, 100000.00 on 2099-12-20] (PHONE)", actorName: "fe@paves.test", occurredAt: "2026-11-30T10:00:00" },
    { eventType: "STATUS_CHANGED", note: "PENDING -> BROKEN_PROMISE since 2026-12-01", actorName: "system", occurredAt: "2026-12-01T00:05:00" },
  ],
  ...over,
});

const summary = (over = {}) => ({
  asOfDate: "2026-12-01",
  activeSchedules: 3,
  pending: 2,
  partiallyFulfilled: 1,
  fulfilled: 4,
  fulfilledLate: 1,
  brokenPromises: 2,
  cancelled: 1,
  activeTotalsByCurrency: [
    { currency: "INR", promised: 300000, fulfilled: 50000, remaining: 250000 },
    { currency: "USD", promised: 1000, fulfilled: 0, remaining: 1000 },
  ],
  ...over,
});

const eligibleInvoice = { invoiceId: INVOICE_ID, invoiceNumber: "INV-001", invoiceDate: "2026-10-01", dueDate: "2026-11-01", currencyCode: "INR", invoiceAmount: 250000, outstandingBalance: 200000, paymentStatus: "PARTIALLY_PAID" };

/** Routes GET requests by URL. `extra` overrides individual handlers. */
const mockGets = (extra = {}) => {
  api.get.mockImplementation((url, config = {}) => {
    for (const [pattern, handler] of Object.entries(extra)) {
      if (url.includes(pattern)) return typeof handler === "function" ? handler(url, config) : Promise.resolve(handler);
    }
    if (url.includes("/payment-promises/summary")) return Promise.resolve(ok(summary()));
    if (/\/payment-promises\/[^/]+$/.test(url)) return Promise.resolve(ok(detail()));
    if (url.endsWith("/payment-promises")) return Promise.resolve(ok(page([row()])));
    if (url.includes("/customer-follow-ups")) return Promise.resolve(ok(page([])));
    if (url.includes("/billing-configurations/clients")) return Promise.resolve(ok([{ clientId: CUSTOMER_ID, clientName: "Acme Corp" }]));
    if (url.includes("/payments/eligible-invoices")) return Promise.resolve(ok([eligibleInvoice, { ...eligibleInvoice, invoiceId: "zero", invoiceNumber: "INV-ZERO", outstandingBalance: 0 }]));
    if (url.includes("/incoming-emails")) return Promise.resolve(ok([]));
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
        <Route path="/account-receivable/promise-to-pay" element={<PaymentPromises />} />
        <Route path="/account-receivable/promise-to-pay/new" element={<PaymentPromiseForm />} />
        <Route path="/account-receivable/promise-to-pay/:promiseId" element={<PaymentPromiseDetail />} />
        <Route path="/account-receivable/promise-to-pay/:promiseId/edit" element={<PaymentPromiseForm />} />
      </Routes>
      <LocationProbe />
    </MemoryRouter>
  );

beforeEach(() => {
  vi.clearAllMocks();
  auth.user = { user_id: "7", email: "fe@paves.test", name: "Finance Exec" };
  auth.roles = ["FINANCE_EXECUTIVE"];
  mockGets();
});

/* ------------------------------------------------------------------ */
/* Service helpers                                                     */
/* ------------------------------------------------------------------ */

describe("installment validation", () => {
  const today = "2026-12-01";
  it("accepts a valid two-installment schedule equal to the outstanding", () => {
    const r = validateInstallmentRows(
      [
        { promisedDate: "2026-12-10", amountText: "100000" },
        { promisedDate: "2026-12-20", amountText: "100000.00" },
      ],
      { ceiling: 200000, today }
    );
    expect(r.error).toBeNull();
    expect(r.rowErrors).toEqual({});
    expect(r.totalMinor).toBe(20000000);
    expect(r.unscheduledMinor).toBe(0);
  });

  it("rejects zero, negative-looking and 3-decimal amounts", () => {
    const r = validateInstallmentRows(
      [
        { promisedDate: "2026-12-10", amountText: "0" },
        { promisedDate: "2026-12-10", amountText: "-5" },
        { promisedDate: "2026-12-10", amountText: "1.234" },
      ],
      { ceiling: 1000, today }
    );
    expect(r.rowErrors[0].amount).toMatch(/greater than zero/);
    expect(r.rowErrors[1].amount).toMatch(/at most 2 decimals/);
    expect(r.rowErrors[2].amount).toMatch(/at most 2 decimals/);
  });

  it("rejects dates before today except on locked (past, carried-over) rows", () => {
    const r = validateInstallmentRows(
      [
        { promisedDate: "2026-11-30", amountText: "10" },
        { promisedDate: "2026-11-30", amountText: "10", locked: true },
        { promisedDate: "", amountText: "10" },
      ],
      { ceiling: 1000, today }
    );
    expect(r.rowErrors[0].date).toMatch(/today or later/);
    expect(r.rowErrors[1]).toBeUndefined();
    expect(r.rowErrors[2].date).toMatch(/required/);
  });

  it("rejects a total above the outstanding balance and an empty list", () => {
    expect(validateInstallmentRows([{ promisedDate: "2026-12-10", amountText: "200000.01" }], { ceiling: 200000, today }).error).toMatch(/more than the invoice's outstanding/);
    expect(validateInstallmentRows([], { ceiling: 200000, today }).error).toMatch(/at least one/);
  });
});

describe("assignment rules", () => {
  it("self-assignment sends nothing (the backend uses the current user)", () => {
    expect(buildAssignee({ mode: "self" })).toEqual({ assigneeUserId: null, assigneeName: null });
    expect(validateAssignee({ mode: "self" })).toEqual({});
  });
  it("another user needs a positive id and a name", () => {
    expect(validateAssignee({ mode: "other", userIdText: "0", name: "" })).toEqual({ userId: expect.any(String), name: expect.any(String) });
    expect(validateAssignee({ mode: "other", userIdText: "42", name: "Ravi" })).toEqual({});
    expect(buildAssignee({ mode: "other", userIdText: " 42 ", name: " Ravi " })).toEqual({ assigneeUserId: 42, assigneeName: "Ravi" });
  });
});

describe("status labels", () => {
  it("maps all six statuses, keeps FULFILLED_LATE distinct and tolerates unknown values", () => {
    expect(["PENDING", "PARTIALLY_FULFILLED", "FULFILLED", "FULFILLED_LATE", "BROKEN_PROMISE", "CANCELLED"].map(promiseLabel)).toEqual([
      "Pending",
      "Partially Fulfilled",
      "Fulfilled",
      "Fulfilled Late",
      "Broken Promise",
      "Cancelled",
    ]);
    expect(promiseTone("FULFILLED_LATE")).not.toBe(promiseTone("FULFILLED"));
    expect(promiseTone("FULFILLED_LATE")).not.toBe(promiseTone("BROKEN_PROMISE"));
    expect(promiseLabel("SOME_NEW_STATE")).toBe("SOME NEW STATE");
    expect(promiseTone("SOME_NEW_STATE")).toBe("neutral");
  });
  it("normalizes the detail DTO without inventing values", () => {
    const d = normalizePromiseDetail({ promise: { promiseId: "x" } });
    expect(d.installments).toEqual([]);
    expect(d.history).toEqual([]);
    expect(d.currentInvoiceOutstanding).toBeNull();
  });
});

/* ------------------------------------------------------------------ */
/* Dashboard + list                                                    */
/* ------------------------------------------------------------------ */

describe("Promise-to-Pay dashboard and list", () => {
  it("loads the summary with per-currency totals and the list", async () => {
    renderAt("/account-receivable/promise-to-pay");
    expect(await screen.findByText("INV-001")).toBeInTheDocument();
    expect(screen.getByText("Total Active Commitments")).toBeInTheDocument();
    // Currencies stay separate.
    expect(await screen.findByText("INR 300,000.00")).toBeInTheDocument();
    expect(screen.getAllByText("USD 1,000.00")).toHaveLength(2); // promised and remaining, USD row only
    const listCall = api.get.mock.calls.find(([u]) => u.endsWith("/payment-promises"));
    expect(listCall[1].params).toMatchObject({ page: 0, size: 20 });
    // Invoice outstanding comes from the detail of rows on screen.
    expect(await screen.findByText("INR 150,000.00")).toBeInTheDocument();
  });

  it("renders every status with its own badge", async () => {
    const statuses = ["PENDING", "PARTIALLY_FULFILLED", "FULFILLED", "FULFILLED_LATE", "BROKEN_PROMISE", "CANCELLED"];
    mockGets({
      "/payment-promises/summary": ok(summary()),
      "payment-promises?": ok(page([])),
    });
    api.get.mockImplementation((url) => {
      if (url.includes("/summary")) return Promise.resolve(ok(summary()));
      if (url.endsWith("/payment-promises"))
        return Promise.resolve(ok(page(statuses.map((s, i) => row({ promiseId: `p${i}`, invoiceNumber: `INV-${i}`, status: s, state: s === "CANCELLED" ? "CANCELLED" : "OPEN", missedInstallments: s === "BROKEN_PROMISE" ? 1 : 0 })))));
      if (url.includes("/payment-promises/")) return Promise.resolve(ok(detail()));
      return Promise.resolve(ok([]));
    });
    const { container } = renderAt("/account-receivable/promise-to-pay");
    await screen.findByText("INV-5");
    for (const s of statuses) expect(container.querySelector(`table [data-status="${s}"]`)).not.toBeNull();
    const late = container.querySelector('table [data-status="FULFILLED_LATE"]');
    const done = container.querySelector('table [data-status="FULFILLED"]');
    expect(late.textContent).toBe("Fulfilled Late");
    expect(late.className).not.toBe(done.className);
    expect(screen.getByText("1 missed")).toBeInTheDocument();
  });

  it("opens the list filtered by status when a status card is clicked", async () => {
    renderAt("/account-receivable/promise-to-pay");
    await screen.findByText("INV-001");
    fireEvent.click(screen.getByText("Broken Promises").closest("button"));
    await waitFor(() => expect(screen.getByTestId("location").textContent).toContain("status=BROKEN_PROMISE"));
    await waitFor(() => {
      const last = api.get.mock.calls.filter(([u]) => u.endsWith("/payment-promises")).pop();
      expect(last[1].params.status).toBe("BROKEN_PROMISE");
    });
  });

  it("shows API errors instead of demo data", async () => {
    mockGets({ "/payment-promises/summary": () => Promise.reject(httpError(500, "boom")) });
    api.get.mockImplementation((url) => {
      if (url.includes("/payment-promises")) return Promise.reject(httpError(403, "Access denied"));
      return Promise.resolve(ok([]));
    });
    renderAt("/account-receivable/promise-to-pay");
    expect((await screen.findAllByText("You do not have permission to perform this action.")).length).toBeGreaterThan(0);
  });

  it("hides create/edit/cancel actions without a finance role", async () => {
    auth.roles = ["SUPER_ADMIN"];
    renderAt("/account-receivable/promise-to-pay");
    await screen.findByText("INV-001");
    expect(screen.queryByText("Record Commitment")).toBeNull();
    expect(screen.queryByLabelText(/Edit commitment/)).toBeNull();
    expect(screen.queryByLabelText(/Cancel commitment/)).toBeNull();
  });
});

/* ------------------------------------------------------------------ */
/* Create                                                              */
/* ------------------------------------------------------------------ */

const fillCreate = async () => {
  renderAt(`/account-receivable/promise-to-pay/new?customerId=${CUSTOMER_ID}&invoiceId=${INVOICE_ID}`);
  // Invoice details appear once the customer's outstanding invoices load; zero-balance invoices are excluded.
  await screen.findByText("Due date");
  expect(screen.queryByText(/INV-ZERO/)).toBeNull();
  fireEvent.change(screen.getByLabelText(/Commitment source/), { target: { value: "PHONE" } });
};

describe("Create payment commitment", () => {
  it("records a single-installment commitment", async () => {
    api.post.mockResolvedValue({ data: { success: true, message: "Payment commitment recorded.", data: detail() } });
    await fillCreate();
    fireEvent.change(screen.getByLabelText(/Promised payment date/), { target: { value: FUTURE_1 } });
    fireEvent.change(screen.getByLabelText(/Promised amount/), { target: { value: "200000" } });
    fireEvent.click(screen.getByRole("button", { name: "Record Commitment" }));
    await waitFor(() => expect(api.post).toHaveBeenCalledTimes(1));
    const [url, body] = api.post.mock.calls[0];
    expect(url).toMatch(/\/api\/v1\/receivables\/payment-promises$/);
    expect(body).toMatchObject({
      customerId: CUSTOMER_ID,
      invoiceId: INVOICE_ID,
      currency: "INR",
      commitmentSource: "PHONE",
      installments: [{ promisedDate: FUTURE_1, promisedAmount: "200000" }],
      assigneeUserId: null,
      assigneeName: null,
    });
    expect(body.idempotencyKey).toBeTruthy();
    await waitFor(() => expect(screen.getByTestId("location").textContent).toBe(`/account-receivable/promise-to-pay/${PROMISE_ID}`));
    expect(showStatusToast).toHaveBeenCalledWith("Payment commitment recorded.", "success");
  });

  it("records a multiple-installment commitment and shows totals", async () => {
    api.post.mockResolvedValue({ data: { success: true, data: detail() } });
    await fillCreate();
    fireEvent.click(screen.getByRole("button", { name: /Add Installment/ }));
    const dates = screen.getAllByLabelText(/Promised payment date/);
    const amounts = screen.getAllByLabelText(/Promised amount/);
    fireEvent.change(dates[0], { target: { value: FUTURE_1 } });
    fireEvent.change(amounts[0], { target: { value: "100000" } });
    fireEvent.change(dates[1], { target: { value: FUTURE_2 } });
    fireEvent.change(amounts[1], { target: { value: "50000.50" } });
    expect(screen.getByText("INR 150,000.50")).toBeInTheDocument(); // total scheduled
    expect(screen.getByText("INR 49,999.50")).toBeInTheDocument(); // unscheduled
    fireEvent.click(screen.getByRole("button", { name: "Record Commitment" }));
    await waitFor(() => expect(api.post).toHaveBeenCalledTimes(1));
    expect(api.post.mock.calls[0][1].installments).toEqual([
      { promisedDate: FUTURE_1, promisedAmount: "100000" },
      { promisedDate: FUTURE_2, promisedAmount: "50000.50" },
    ]);
  });

  it("does not submit a schedule exceeding the outstanding balance or with invalid rows", async () => {
    await fillCreate();
    fireEvent.change(screen.getByLabelText(/Promised payment date/), { target: { value: PAST } });
    fireEvent.change(screen.getByLabelText(/Promised amount/), { target: { value: "200000.01" } });
    expect(screen.getByRole("alert")).toHaveTextContent(/more than the invoice's outstanding/);
    fireEvent.click(screen.getByRole("button", { name: "Record Commitment" }));
    expect(await screen.findByText("The promised date must be today or later.")).toBeInTheDocument();
    expect(api.post).not.toHaveBeenCalled();
  });

  it("requires id and name when assigning to another user", async () => {
    api.post.mockResolvedValue({ data: { success: true, data: detail() } });
    await fillCreate();
    fireEvent.change(screen.getByLabelText(/Promised payment date/), { target: { value: FUTURE_1 } });
    fireEvent.change(screen.getByLabelText(/Promised amount/), { target: { value: "1000" } });
    fireEvent.click(screen.getByLabelText("Another user"));
    fireEvent.click(screen.getByRole("button", { name: "Record Commitment" }));
    expect(await screen.findByText("Enter a positive user ID.")).toBeInTheDocument();
    expect(api.post).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText(/User ID/), { target: { value: "42" } });
    fireEvent.change(screen.getByLabelText(/Assignee name/), { target: { value: "Ravi" } });
    fireEvent.click(screen.getByRole("button", { name: "Record Commitment" }));
    await waitFor(() => expect(api.post).toHaveBeenCalledTimes(1));
    expect(api.post.mock.calls[0][1]).toMatchObject({ assigneeUserId: 42, assigneeName: "Ravi" });
  });

  it("shows the backend's duplicate (409) message", async () => {
    api.post.mockRejectedValue(httpError(409, "Invoice INV-001 already has an active commitment schedule (PENDING); update or cancel it instead."));
    await fillCreate();
    fireEvent.change(screen.getByLabelText(/Promised payment date/), { target: { value: FUTURE_1 } });
    fireEvent.change(screen.getByLabelText(/Promised amount/), { target: { value: "1000" } });
    fireEvent.click(screen.getByRole("button", { name: "Record Commitment" }));
    expect(await screen.findByText(/already has an active commitment schedule/)).toBeInTheDocument();
    expect(screen.getByTestId("location").textContent).toContain("/new");
  });
});

/* ------------------------------------------------------------------ */
/* Detail, edit, cancel                                                */
/* ------------------------------------------------------------------ */

describe("Payment commitment detail", () => {
  const broken = detail(
    {
      installments: [
        { sequence: 1, promisedDate: PAST, promisedAmount: 100000, fulfilledAmount: 100000, remainingAmount: 0, status: "FULFILLED_LATE", fulfilledOn: "2020-02-01", missed: true },
        { sequence: 2, promisedDate: FUTURE_2, promisedAmount: 100000, fulfilledAmount: 0, remainingAmount: 100000, status: "PENDING", fulfilledOn: null, missed: false },
      ],
    },
    { status: "PARTIALLY_FULFILLED", missedInstallments: 1, fulfilledAmount: 100000, remainingAmount: 100000 }
  );

  it("shows captured vs current outstanding, installments with fulfilledOn/missed, and audit history", async () => {
    mockGets({ [`/payment-promises/${PROMISE_ID}`]: ok(broken) });
    renderAt(`/account-receivable/promise-to-pay/${PROMISE_ID}`);
    expect(await screen.findByText("Captured outstanding")).toBeInTheDocument();
    expect(screen.getByText("Current invoice outstanding")).toBeInTheDocument();
    expect(screen.getByText("INR 150,000.00")).toBeInTheDocument();
    expect(screen.getByText("1 missed installment")).toBeInTheDocument();
    const table = screen.getByText("Fulfilled On").closest("table");
    expect(within(table).getByText("Yes")).toBeInTheDocument();
    expect(within(table).getByText("Fulfilled Late")).toBeInTheDocument();
    expect(within(table).getAllByText(/2020/).length).toBeGreaterThan(0);
    // History is rendered in the order the backend returns it.
    const titles = screen.getAllByText(/Commitment recorded|Status changed/).map((n) => n.textContent);
    expect(titles).toEqual(["Commitment recorded", "Status changed"]);
    expect(screen.getByText(/PENDING -> BROKEN_PROMISE/)).toBeInTheDocument();
  });

  it("cancels only with a reason and keeps the record", async () => {
    const cancelled = detail({ statusAtClose: "CANCELLED", closedAt: "2026-12-01T10:00:00", closedBy: "fe@paves.test", closeReason: "Customer disputed" }, { status: "CANCELLED", state: "CANCELLED" });
    api.post.mockResolvedValue({ data: { success: true, data: cancelled } });
    renderAt(`/account-receivable/promise-to-pay/${PROMISE_ID}`);
    fireEvent.click(await screen.findByRole("button", { name: /Cancel Commitment/ }));
    const dialog = screen.getByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel Commitment" }));
    expect(await within(dialog).findByText("Cancellation reason is required.")).toBeInTheDocument();
    expect(api.post).not.toHaveBeenCalled();
    fireEvent.change(within(dialog).getByRole("textbox"), { target: { value: "Customer disputed" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel Commitment" }));
    await waitFor(() => expect(api.post).toHaveBeenCalledWith(expect.stringMatching(new RegExp(`/payment-promises/${PROMISE_ID}/cancel$`)), { reason: "Customer disputed" }));
    expect((await screen.findAllByText(/Schedule Cancelled/)).length).toBeGreaterThan(0);
    expect(screen.queryByRole("button", { name: /Cancel Commitment/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /^Edit$/ })).toBeNull();
  });

  it("edits future installments while past installments stay locked and are resent unchanged", async () => {
    mockGets({ [`/payment-promises/${PROMISE_ID}`]: ok(broken) });
    api.put.mockResolvedValue({ data: { success: true, data: broken } });
    renderAt(`/account-receivable/promise-to-pay/${PROMISE_ID}/edit`);
    const dates = await screen.findAllByLabelText(/Promised payment date/);
    const amounts = screen.getAllByLabelText(/Promised amount/);
    expect(dates[0]).toBeDisabled();
    expect(amounts[0]).toBeDisabled();
    expect(screen.queryByLabelText("Remove installment 1")).toBeNull();
    expect(dates[1]).not.toBeDisabled();
    fireEvent.change(dates[1], { target: { value: "2099-12-31" } });
    fireEvent.change(amounts[1], { target: { value: "90000" } });
    fireEvent.click(screen.getByRole("button", { name: "Save Changes" }));
    await waitFor(() => expect(api.put).toHaveBeenCalledTimes(1));
    const [url, body] = api.put.mock.calls[0];
    expect(url).toMatch(new RegExp(`/payment-promises/${PROMISE_ID}$`));
    expect(body.installments).toEqual([
      { promisedDate: PAST, promisedAmount: "100000.00" },
      { promisedDate: "2099-12-31", promisedAmount: "90000" },
    ]);
    expect(body).toMatchObject({ assigneeUserId: null, assigneeName: null, notes: "Customer will pay in two parts" });
  });

  it("does not allow editing a fulfilled schedule", async () => {
    mockGets({ [`/payment-promises/${PROMISE_ID}`]: ok(detail({}, { status: "FULFILLED" })) });
    renderAt(`/account-receivable/promise-to-pay/${PROMISE_ID}/edit`);
    expect(await screen.findByText(/is Fulfilled and can no longer be edited/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Save Changes" })).toBeNull();
  });

  it("shows not found for a 404", async () => {
    mockGets({ [`/payment-promises/${PROMISE_ID}`]: () => Promise.reject(httpError(404, "Payment commitment not found.")) });
    renderAt(`/account-receivable/promise-to-pay/${PROMISE_ID}`);
    expect(await screen.findByText("This payment commitment was not found.")).toBeInTheDocument();
  });
});

describe("navigation", () => {
  const labels = (roles) => {
    const has = (allowed) => allowed.some((r) => roles.includes(r));
    const receivables = getArSubmenu(has).find((i) => i.label === "Receivables");
    return (receivables?.children || []).map((c) => c.label);
  };
  it("shows Promise-to-Pay and Customer Follow-ups to both finance roles only", () => {
    expect(labels(["Finance_Executive"])).toEqual(expect.arrayContaining(["Promise-to-Pay", "Customer Follow-ups"]));
    expect(labels(["Finance_Manager"])).toEqual(expect.arrayContaining(["Promise-to-Pay", "Customer Follow-ups"]));
    expect(labels(["Super_Admin"])).not.toContain("Promise-to-Pay");
    expect(labels(["Super_Admin"])).not.toContain("Customer Follow-ups");
  });
});

import api from "../../../api/axiosInstance";
import { AR_BASE_URL, arr, clean, toNumberOrNull, unwrap } from "./incomingEmailService";
import { AMOUNT_PATTERN, amountToMinor, toMinorUnits } from "./paymentTrackingService";

/**
 * Promise-to-Pay (AR backend).
 *
 * Contracts: controller/collections/PaymentPromiseController.java and
 * dto/collections/CollectionsDtos.java (PromiseRequest, PromiseUpdateRequest,
 * ReasonRequest, PromiseRow, PromiseDetail, InstallmentView, EventView,
 * PromiseSummary, CurrencyTotals). Every endpoint answers with
 * { success, message, data }; lists carry a PagedResponse
 * { content, page, size, totalElements, totalPages, first, last }.
 *
 * A payment commitment is not a payment: nothing here changes a balance.
 * Fulfilled / remaining amounts and every status are the backend's values
 * (computed from posted payment allocations) — never recomputed here.
 */

const PROMISES_URL = `${AR_BASE_URL}/api/v1/receivables/payment-promises`;

/** PagedResponse size limit (PaymentPromiseService.MAX_PAGE_SIZE). */
export const PROMISE_MAX_PAGE_SIZE = 200;
/** PromiseRequest/PromiseUpdateRequest: @Size(max = 24) installments. */
export const MAX_INSTALLMENTS = 24;
export const NOTES_MAX = 2000;
export const REFERENCE_MAX = 255;
export const ASSIGNEE_NAME_MAX = 100;
export const REASON_MAX = 1000;

/* ------------------------------------------------------------------ */
/* Enums (entity_enums/collections)                                    */
/* ------------------------------------------------------------------ */

/** PromiseStatus — derived fulfilment status of a schedule or installment. */
export const PROMISE_STATUS = Object.freeze({
  PENDING: "PENDING",
  PARTIALLY_FULFILLED: "PARTIALLY_FULFILLED",
  FULFILLED: "FULFILLED",
  FULFILLED_LATE: "FULFILLED_LATE",
  BROKEN_PROMISE: "BROKEN_PROMISE",
  CANCELLED: "CANCELLED",
});

/** PromiseState — stored lifecycle; only OPEN schedules are tracked live. */
export const PROMISE_STATE = Object.freeze({ OPEN: "OPEN", CLOSED: "CLOSED", CANCELLED: "CANCELLED" });

/** CommunicationChannel — commitment source / follow-up channel. */
export const COMMUNICATION_CHANNELS = ["EMAIL", "PHONE", "MEETING", "OTHER"];

/** Statuses in which PaymentPromiseService.update accepts changes. */
export const EDITABLE_PROMISE_STATUSES = [PROMISE_STATUS.PENDING, PROMISE_STATUS.PARTIALLY_FULFILLED];

/** sortBy values the list endpoint accepts. */
export const PROMISE_SORTS = [
  { value: "createdAt", label: "Created" },
  { value: "nextPromisedDate", label: "Next promised date" },
  { value: "remainingAmount", label: "Remaining committed" },
  { value: "customerName", label: "Customer name" },
];

const PROMISE_LABELS = {
  PENDING: "Pending",
  PARTIALLY_FULFILLED: "Partially Fulfilled",
  FULFILLED: "Fulfilled",
  FULFILLED_LATE: "Fulfilled Late",
  BROKEN_PROMISE: "Broken Promise",
  CANCELLED: "Cancelled",
  OPEN: "Open",
  CLOSED: "Closed",
  EMAIL: "Email",
  PHONE: "Phone",
  MEETING: "Meeting",
  OTHER: "Other",
};

/** Unknown (future) enum values fall back to a readable form of the raw value. */
export const promiseLabel = (value) => (value ? PROMISE_LABELS[value] || String(value).replace(/_/g, " ") : "—");

const PROMISE_TONE = {
  PENDING: "info",
  PARTIALLY_FULFILLED: "warning",
  FULFILLED: "success",
  // FULFILLED_LATE is paid, but the missed date stays visible: its own tone, never plain "success".
  FULFILLED_LATE: "late",
  BROKEN_PROMISE: "danger",
  CANCELLED: "neutral",
};
export const promiseTone = (value) => PROMISE_TONE[value] || "neutral";

const PROMISE_EVENT_LABELS = {
  CREATED: "Commitment recorded",
  UPDATED: "Schedule updated",
  ASSIGNED: "Reassigned",
  CANCELLED: "Cancelled",
  CLOSED: "Closed",
  STATUS_CHANGED: "Status changed",
};
export const promiseEventLabel = (type) => PROMISE_EVENT_LABELS[type] || promiseLabel(type);

/* ------------------------------------------------------------------ */
/* Normalizers (DTO record component names)                             */
/* ------------------------------------------------------------------ */

export const normalizePromiseRow = (r = {}) => ({
  promiseId: r.promiseId ?? null,
  customerId: r.customerId ?? null,
  customerName: r.customerName || null,
  invoiceId: r.invoiceId ?? null,
  invoiceNumber: r.invoiceNumber || null,
  currency: r.currency || null,
  promisedAmount: toNumberOrNull(r.promisedAmount),
  fulfilledAmount: toNumberOrNull(r.fulfilledAmount),
  remainingAmount: toNumberOrNull(r.remainingAmount),
  status: r.status || null,
  state: r.state || null,
  nextPromisedDate: r.nextPromisedDate || null,
  assignedToUserId: r.assignedToUserId ?? null,
  assignedToName: r.assignedToName || null,
  createdAt: r.createdAt || null,
  missedInstallments: toNumberOrNull(r.missedInstallments) ?? 0,
  statusSince: r.statusSince || null,
});

export const normalizeInstallment = (i = {}) => ({
  sequence: toNumberOrNull(i.sequence),
  promisedDate: i.promisedDate || null,
  promisedAmount: toNumberOrNull(i.promisedAmount),
  fulfilledAmount: toNumberOrNull(i.fulfilledAmount),
  remainingAmount: toNumberOrNull(i.remainingAmount),
  status: i.status || null,
  fulfilledOn: i.fulfilledOn || null,
  missed: Boolean(i.missed),
});

export const normalizeEvent = (e = {}) => ({
  eventType: e.eventType || null,
  note: e.note || null,
  actorName: e.actorName || null,
  occurredAt: e.occurredAt || null,
});

export const normalizePromiseDetail = (d = {}) => ({
  promise: normalizePromiseRow(d.promise || {}),
  capturedOutstanding: toNumberOrNull(d.capturedOutstanding),
  baselineAllocated: toNumberOrNull(d.baselineAllocated),
  currentInvoiceOutstanding: toNumberOrNull(d.currentInvoiceOutstanding),
  commitmentSource: d.commitmentSource || null,
  incomingEmailId: d.incomingEmailId ?? null,
  communicationReference: d.communicationReference || null,
  notes: d.notes || null,
  createdBy: d.createdBy || null,
  closedAt: d.closedAt || null,
  closedBy: d.closedBy || null,
  closeReason: d.closeReason || null,
  statusAtClose: d.statusAtClose || null,
  installments: arr(d.installments).map(normalizeInstallment),
  // The backend returns events oldest first (findBy...OrderByOccurredAtAsc); kept in that order.
  history: arr(d.history).map(normalizeEvent),
});

export const normalizeCurrencyTotals = (t = {}) => ({
  currency: t.currency || null,
  promised: toNumberOrNull(t.promised),
  fulfilled: toNumberOrNull(t.fulfilled),
  remaining: toNumberOrNull(t.remaining),
});

export const normalizePromiseSummary = (s = {}) => ({
  asOfDate: s.asOfDate || null,
  activeSchedules: toNumberOrNull(s.activeSchedules) ?? 0,
  pending: toNumberOrNull(s.pending) ?? 0,
  partiallyFulfilled: toNumberOrNull(s.partiallyFulfilled) ?? 0,
  fulfilled: toNumberOrNull(s.fulfilled) ?? 0,
  fulfilledLate: toNumberOrNull(s.fulfilledLate) ?? 0,
  brokenPromises: toNumberOrNull(s.brokenPromises) ?? 0,
  cancelled: toNumberOrNull(s.cancelled) ?? 0,
  activeTotalsByCurrency: arr(s.activeTotalsByCurrency).map(normalizeCurrencyTotals),
});

/** PagedResponse → { content, page, size, totalElements, totalPages }. */
export const normalizePaged = (p, mapRow) => ({
  content: arr(p?.content).map(mapRow),
  page: toNumberOrNull(p?.page) ?? 0,
  size: toNumberOrNull(p?.size) ?? 0,
  totalElements: toNumberOrNull(p?.totalElements) ?? 0,
  totalPages: toNumberOrNull(p?.totalPages) ?? 0,
});

/* ------------------------------------------------------------------ */
/* Form helpers (pre-submission checks only — the backend decides)      */
/* ------------------------------------------------------------------ */

/**
 * Checks installment rows [{ promisedDate, amountText, locked }] against the
 * rules PaymentPromiseService.validateInstallments applies:
 *  - at least one installment, at most 24
 *  - a date on every row; new (unlocked) rows dated today or later
 *  - amount > 0 with at most 2 decimals
 *  - total ≤ ceiling (outstanding balance shown by the backend)
 * Locked rows (past installments carried over on edit) are not re-validated.
 * Returns { rowErrors: {index: {date?, amount?}}, error, totalMinor, unscheduledMinor }.
 */
export const validateInstallmentRows = (rows, { ceiling, today }) => {
  const rowErrors = {};
  let totalMinor = 0;
  let error = null;
  if (!rows.length) error = "Add at least one installment.";
  else if (rows.length > MAX_INSTALLMENTS) error = `A schedule can have at most ${MAX_INSTALLMENTS} installments.`;

  rows.forEach((row, index) => {
    const errs = {};
    if (!row.locked) {
      if (!row.promisedDate) errs.date = "Promised date is required.";
      else if (today && row.promisedDate < today) errs.date = "The promised date must be today or later.";
    }
    const text = String(row.amountText ?? "").trim();
    const minor = toMinorUnits(text);
    if (!text) errs.amount = "Amount is required.";
    else if (!AMOUNT_PATTERN.test(text)) errs.amount = "Enter a positive amount with at most 2 decimals.";
    else if (minor <= 0) errs.amount = "The amount must be greater than zero.";
    if (minor !== null) totalMinor += minor;
    if (Object.keys(errs).length) rowErrors[index] = errs;
  });

  const ceilingMinor = amountToMinor(ceiling);
  const unscheduledMinor = ceilingMinor === null ? null : ceilingMinor - totalMinor;
  if (!error && unscheduledMinor !== null && unscheduledMinor < 0) {
    error = "The installments total more than the invoice's outstanding balance.";
  }
  return { rowErrors, error, totalMinor, unscheduledMinor };
};

/** Installment rows → InstallmentRequest[] ({ promisedDate, promisedAmount }). */
export const toInstallmentRequests = (rows) =>
  rows.map((r) => ({ promisedDate: r.promisedDate, promisedAmount: String(r.amountText).trim() }));

/**
 * Assignment fields → { assigneeUserId, assigneeName } following Assignees.java:
 * self (or nothing) → both null (the backend assigns the current user);
 * another user → a positive id and a name, both required.
 */
export const buildAssignee = ({ mode, userIdText, name }) => {
  if (mode !== "other") return { assigneeUserId: null, assigneeName: null };
  return { assigneeUserId: Number(String(userIdText).trim()), assigneeName: String(name || "").trim() };
};

export const validateAssignee = ({ mode, userIdText, name }) => {
  if (mode !== "other") return {};
  const errors = {};
  const text = String(userIdText ?? "").trim();
  if (!/^\d+$/.test(text) || Number(text) <= 0) errors.userId = "Enter a positive user ID.";
  if (!String(name || "").trim()) errors.name = "Assignee name is required with a user ID.";
  else if (String(name).trim().length > ASSIGNEE_NAME_MAX) errors.name = `At most ${ASSIGNEE_NAME_MAX} characters.`;
  return errors;
};

/* ------------------------------------------------------------------ */
/* API                                                                 */
/* ------------------------------------------------------------------ */

export const listPaymentPromises = async (filters = {}, { signal } = {}) =>
  normalizePaged(
    unwrap(
      await api.get(PROMISES_URL, {
        params: clean({
          customerId: filters.customerId,
          invoiceId: filters.invoiceId,
          assignedTo: filters.assignedTo,
          status: filters.status,
          promisedFrom: filters.promisedFrom,
          promisedTo: filters.promisedTo,
          page: filters.page ?? 0,
          size: filters.size ?? 20,
          sortBy: filters.sortBy,
          sortDirection: filters.sortDirection,
        }),
        signal,
      })
    ),
    normalizePromiseRow
  );

export const getPaymentPromiseSummary = async ({ customerId, assignedTo } = {}, { signal } = {}) =>
  normalizePromiseSummary(unwrap(await api.get(`${PROMISES_URL}/summary`, { params: clean({ customerId, assignedTo }), signal })) || {});

export const getPaymentPromise = async (promiseId) =>
  normalizePromiseDetail(unwrap(await api.get(`${PROMISES_URL}/${promiseId}`)) || {});

/** Commitment history of one invoice (newest first). */
export const listInvoicePromises = async (invoiceId, { page = 0, size = 20 } = {}) =>
  normalizePaged(unwrap(await api.get(`${PROMISES_URL}/invoices/${invoiceId}`, { params: { page, size } })), normalizePromiseRow);

/** Commitment history of one customer (newest first). */
export const listCustomerPromises = async (customerId, { page = 0, size = 20 } = {}) =>
  normalizePaged(unwrap(await api.get(`${PROMISES_URL}/customers/${customerId}`, { params: { page, size } })), normalizePromiseRow);

/** POST — PromiseRequest. Returns the created PromiseDetail. */
export const createPaymentPromise = async (request) =>
  normalizePromiseDetail(unwrap(await api.post(PROMISES_URL, request)) || {});

/** PUT — PromiseUpdateRequest (replaces the installments; past ones must be carried over unchanged). */
export const updatePaymentPromise = async (promiseId, request) =>
  normalizePromiseDetail(unwrap(await api.put(`${PROMISES_URL}/${promiseId}`, request)) || {});

/** POST /cancel — ReasonRequest. The schedule is kept as history, never deleted. */
export const cancelPaymentPromise = async (promiseId, reason) =>
  normalizePromiseDetail(unwrap(await api.post(`${PROMISES_URL}/${promiseId}/cancel`, { reason })) || {});

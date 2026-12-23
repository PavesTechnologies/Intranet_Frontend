import api from "../../../api/axiosInstance";
import {
  AR_BASE_URL,
  arr,
  clean,
  fetchFile,
  normalizeAttachment,
  normalizeConfirmationDetail,
  toNumberOrNull,
  unwrap,
  LIST_LIMIT,
} from "./incomingEmailService";
import { hasTds, tdsLinePayload, normalizeTdsDeduction } from "./taxComplianceService";

/**
 * Payment Tracking (AR backend).
 *
 * Contracts: controller/payment/PaymentController.java,
 * controller/incoming_email/PaymentConfirmationController.java (verify/reject)
 * and dto/payment/PaymentDtos.java. Every JSON endpoint answers with
 * { success, message, data }. Field names are the DTO record components.
 *
 * Balances, allocated and unapplied amounts and invoice payment statuses are
 * always the backend's values; nothing here recomputes them.
 */

const PAYMENTS_URL = `${AR_BASE_URL}/api/v1/payments`;
const CONFIRMATIONS_URL = `${AR_BASE_URL}/api/v1/payment-confirmations`;

/* ------------------------------------------------------------------ */
/* Enums (entity_enums/payment, PaymentDtos)                           */
/* ------------------------------------------------------------------ */

export const PAYMENT_STATUS = Object.freeze({
  DRAFT: "DRAFT",
  PENDING_APPROVAL: "PENDING_APPROVAL",
  APPROVED: "APPROVED",
  POSTED: "POSTED",
  REJECTED: "REJECTED",
  REVERSED: "REVERSED",
});

export const PAYMENT_METHODS = ["BANK_TRANSFER", "CHEQUE", "CASH", "PAYMENT_GATEWAY", "OTHER"];

export const ALLOCATION_STATUS = Object.freeze({ ACTIVE: "ACTIVE", UNALLOCATED: "UNALLOCATED", REVERSED: "REVERSED" });

export const REVERSAL_STATUS = Object.freeze({
  PENDING_APPROVAL: "PENDING_APPROVAL",
  COMPLETED: "COMPLETED",
  REJECTED: "REJECTED",
});

/** Request limits from the DTO annotations. */
export const LIMITS = Object.freeze({
  currencyCode: 10,
  bankAccountReference: 100,
  transactionReference: 100,
  payerName: 255,
  payerDetails: 500,
  remarks: 2000,
  reason: 1000,
  comment: 1000,
});

const PAYMENT_LABELS = {
  DRAFT: "Draft",
  PENDING_APPROVAL: "Pending Approval",
  APPROVED: "Approved",
  POSTED: "Posted",
  REJECTED: "Rejected",
  REVERSED: "Reversed",
  BANK_TRANSFER: "Bank Transfer",
  CHEQUE: "Cheque",
  CASH: "Cash",
  PAYMENT_GATEWAY: "Payment Gateway",
  OTHER: "Other",
  ACTIVE: "Active",
  UNALLOCATED: "Unallocated",
  COMPLETED: "Completed",
  UNAPPLIED: "Unapplied",
  PARTIALLY_APPLIED: "Partially Applied",
  FULLY_APPLIED: "Fully Applied",
  OPEN: "Open",
  PARTIALLY_PAID: "Partially Paid",
  PAID: "Paid",
  PENDING_VERIFICATION: "Pending Verification",
  VERIFIED: "Verified",
};

export const paymentLabel = (value) => (value ? PAYMENT_LABELS[value] || String(value).replace(/_/g, " ") : "—");

const PAYMENT_TONE = {
  APPROVED: "success",
  POSTED: "success",
  PAID: "success",
  FULLY_APPLIED: "success",
  ACTIVE: "success",
  COMPLETED: "success",
  VERIFIED: "success",
  DRAFT: "warning",
  PENDING_APPROVAL: "warning",
  PENDING_VERIFICATION: "warning",
  PARTIALLY_PAID: "warning",
  PARTIALLY_APPLIED: "warning",
  UNAPPLIED: "warning",
  REJECTED: "danger",
  REVERSED: "danger",
  OPEN: "info",
  UNALLOCATED: "neutral",
};

export const paymentTone = (value) => PAYMENT_TONE[value] || "neutral";

/** PaymentEventType — labels for the history timeline. */
const EVENT_LABELS = {
  CREATED: "Payment recorded",
  UPDATED: "Draft corrected",
  SUBMITTED: "Submitted for approval",
  APPROVED: "Approved",
  REJECTED: "Rejected",
  POSTED: "Posted",
  ALLOCATED: "Allocated",
  UNALLOCATED: "Allocation undone",
  REVERSAL_REQUESTED: "Reversal requested",
  REVERSAL_REJECTED: "Reversal rejected",
  REVERSED: "Reversed",
  DOCUMENT_ADDED: "Document added",
};

export const paymentEventLabel = (type) => EVENT_LABELS[type] || paymentLabel(type);

/* ------------------------------------------------------------------ */
/* Money (display and input validation only)                           */
/* ------------------------------------------------------------------ */

/** "INR 11,800.00" — always with the ISO code; "—" for a missing value (never 0). */
export const formatMoney = (amount, currencyCode) => {
  if (amount === null || amount === undefined || amount === "") return "—";
  const n = Number(amount);
  if (!Number.isFinite(n)) return "—";
  const code = String(currencyCode || "").trim().toUpperCase();
  const digits = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n);
  return code ? `${code} ${digits}` : digits;
};

/** A positive amount with at most two decimals (the backend's money() rule). */
export const AMOUNT_PATTERN = /^\d+(\.\d{1,2})?$/;

/** Amount text → integer minor units, or null when not a valid amount. */
export const toMinorUnits = (value) => {
  const text = String(value ?? "").trim();
  if (!AMOUNT_PATTERN.test(text)) return null;
  const [whole, fraction = ""] = text.split(".");
  return Number(whole) * 100 + Number((fraction + "00").slice(0, 2));
};

/** A backend decimal → integer minor units (null when missing). */
export const amountToMinor = (amount) => {
  const n = toNumberOrNull(amount);
  return n === null ? null : Math.round(n * 100);
};

export const minorToAmount = (minor) => (minor === null || minor === undefined ? null : minor / 100);

/** Minor units → text for an input ("4800.00"). */
export const minorToInput = (minor) => (minor === null || minor === undefined ? "" : (minor / 100).toFixed(2));

/**
 * Pre-submission check of allocation lines against the values the backend
 * returned (available unapplied amount, each invoice's outstanding balance).
 * The backend re-checks everything under locks; this only stops obvious
 * mistakes before a request is sent.
 *
 * lines: [{ invoiceId, invoiceNumber, amountText, outstandingBalance }]
 * Returns { lineErrors: {invoiceId: message}, error, totalMinor, remainingMinor }.
 */
export const validateAllocations = (lines, availableAmount) => {
  const lineErrors = {};
  let totalMinor = 0;
  for (const line of lines) {
    const minor = toMinorUnits(line.amountText);
    if (minor === null || minor <= 0) {
      lineErrors[line.invoiceId] = "Enter an amount greater than zero, with at most 2 decimals.";
      continue;
    }
    const outstanding = amountToMinor(line.outstandingBalance);
    if (outstanding !== null && minor > outstanding) {
      lineErrors[line.invoiceId] = "More than the invoice's outstanding balance.";
    }
    totalMinor += minor;
  }
  const availableMinor = amountToMinor(availableAmount) ?? 0;
  const remainingMinor = availableMinor - totalMinor;
  const error = remainingMinor < 0 ? "The allocations exceed the amount available on this payment." : null;
  return { lineErrors, error, totalMinor, remainingMinor };
};

/** Random key so a repeated click or retry of the same request is applied once (backend idempotency). */
export const newIdempotencyKey = () => {
  try {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
  } catch {
    /* fall through */
  }
  return `pt-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
};

/* ------------------------------------------------------------------ */
/* Normalizers                                                         */
/* ------------------------------------------------------------------ */

export const normalizePaymentSummary = (p = {}) => ({
  paymentId: p.paymentId ?? null,
  clientId: p.clientId ?? null,
  clientName: p.clientName || null,
  paymentDate: p.paymentDate || null,
  amount: toNumberOrNull(p.amount),
  currencyCode: p.currencyCode || null,
  paymentMethod: p.paymentMethod || null,
  transactionReference: p.transactionReference || null,
  status: p.status || null,
  allocatedAmount: toNumberOrNull(p.allocatedAmount),
  unappliedAmount: toNumberOrNull(p.unappliedAmount),
  applicationState: p.applicationState || null,
  paymentConfirmationId: p.paymentConfirmationId ?? null,
  createdAt: p.createdAt || null,
});

export const normalizeAllocation = (a = {}) => ({
  allocationId: a.allocationId ?? null,
  paymentId: a.paymentId ?? null,
  invoiceId: a.invoiceId ?? null,
  invoiceNumber: a.invoiceNumber || null,
  amount: toNumberOrNull(a.amount),
  status: a.status || null,
  allocatedBy: a.allocatedBy || null,
  allocatedAt: a.allocatedAt || null,
  unallocatedBy: a.unallocatedBy || null,
  unallocatedAt: a.unallocatedAt || null,
  unallocationReason: a.unallocationReason || null,
  paymentReversalId: a.paymentReversalId ?? null,
});

export const normalizeReversal = (r = {}) => ({
  reversalId: r.reversalId ?? null,
  status: r.status || null,
  reason: r.reason || null,
  requestedBy: r.requestedBy || null,
  requestedAt: r.requestedAt || null,
  decidedBy: r.decidedBy || null,
  decidedAt: r.decidedAt || null,
  decisionComment: r.decisionComment || null,
  reversedAllocationAmount: toNumberOrNull(r.reversedAllocationAmount),
  completedAt: r.completedAt || null,
});

export const normalizePaymentEvent = (e = {}) => ({
  eventType: e.eventType || null,
  fromStatus: e.fromStatus || null,
  toStatus: e.toStatus || null,
  amount: toNumberOrNull(e.amount),
  invoiceId: e.invoiceId ?? null,
  note: e.note || null,
  actorName: e.actorName || null,
  occurredAt: e.occurredAt || null,
});

export const normalizePaymentDocument = (d = {}) => ({
  documentId: d.documentId ?? null,
  fileName: d.fileName || "document",
  contentType: d.contentType || null,
  sizeBytes: toNumberOrNull(d.sizeBytes),
  uploadedBy: d.uploadedBy || null,
  createdAt: d.createdAt || null,
  // Stored documents passed the backend's file inspection.
  accepted: true,
});

export const normalizePaymentDetail = (d = {}) => ({
  payment: normalizePaymentSummary(d.payment || {}),
  valueDate: d.valueDate || null,
  bankAccountReference: d.bankAccountReference || null,
  payerName: d.payerName || null,
  payerDetails: d.payerDetails || null,
  remarks: d.remarks || null,
  createdBy: d.createdBy || null,
  verifiedBy: d.verifiedBy || null,
  verifiedAt: d.verifiedAt || null,
  verificationRemarks: d.verificationRemarks || null,
  approvedBy: d.approvedBy || null,
  approvedAt: d.approvedAt || null,
  approvalComment: d.approvalComment || null,
  rejectedBy: d.rejectedBy || null,
  rejectedAt: d.rejectedAt || null,
  rejectionReason: d.rejectionReason || null,
  postedBy: d.postedBy || null,
  postedAt: d.postedAt || null,
  reversedAt: d.reversedAt || null,
  approvalRequired: d.approvalRequired === true,
  reversalApprovalRequired: d.reversalApprovalRequired === true,
  incomingEmailId: d.incomingEmailId ?? null,
  clientReceipts: arr(d.clientReceipts).map(normalizeAttachment),
  documents: arr(d.documents).map(normalizePaymentDocument),
  allocations: arr(d.allocations).map(normalizeAllocation),
  reversals: arr(d.reversals).map(normalizeReversal),
  history: arr(d.history).map(normalizePaymentEvent),
  // Customer TDS recorded with this payment's allocations (additive field).
  tdsDeductions: arr(d.tdsDeductions).map(normalizeTdsDeduction),
});

export const normalizeEligibleInvoice = (i = {}) => ({
  invoiceId: i.invoiceId ?? null,
  invoiceNumber: i.invoiceNumber || null,
  invoiceDate: i.invoiceDate || null,
  dueDate: i.dueDate || null,
  currencyCode: i.currencyCode || null,
  invoiceAmount: toNumberOrNull(i.invoiceAmount),
  outstandingBalance: toNumberOrNull(i.outstandingBalance),
  paymentStatus: i.paymentStatus || null,
});

export const normalizeInvoiceBalance = (b = {}) => ({
  invoiceId: b.invoiceId ?? null,
  invoiceNumber: b.invoiceNumber || null,
  clientId: b.clientId ?? null,
  clientName: b.clientName || null,
  currencyCode: b.currencyCode || null,
  invoiceAmount: toNumberOrNull(b.invoiceAmount),
  postedAllocatedAmount: toNumberOrNull(b.postedAllocatedAmount),
  outstandingBalance: toNumberOrNull(b.outstandingBalance),
  paymentStatus: b.paymentStatus || null,
  allocations: arr(b.allocations).map(normalizeAllocation),
});

/* ------------------------------------------------------------------ */
/* Request bodies                                                      */
/* ------------------------------------------------------------------ */

const text = (value, max) => {
  const t = String(value ?? "").trim();
  return t ? t.slice(0, max) : null;
};

const amountValue = (value) => {
  const minor = toMinorUnits(value);
  return minor === null ? null : minor / 100;
};

/**
 * Fields shared by PaymentRequest and VerifyConfirmationRequest: amount,
 * currencyCode, paymentDate, valueDate, paymentMethod, bankAccountReference,
 * transactionReference, payerName, payerDetails, remarks.
 */
const paymentFields = (form) => ({
  amount: amountValue(form.amount),
  currencyCode: text(form.currencyCode, LIMITS.currencyCode)?.toUpperCase() || null,
  paymentDate: form.paymentDate || null,
  valueDate: form.valueDate || null,
  paymentMethod: form.paymentMethod || null,
  bankAccountReference: text(form.bankAccountReference, LIMITS.bankAccountReference),
  transactionReference: text(form.transactionReference, LIMITS.transactionReference),
  payerName: text(form.payerName, LIMITS.payerName),
  payerDetails: text(form.payerDetails, LIMITS.payerDetails),
  remarks: text(form.remarks, LIMITS.remarks),
});

/** PaymentRequest: paymentFields + clientId + idempotencyKey. */
export const buildPaymentRequest = (form, idempotencyKey = null) => ({
  clientId: form.clientId || null,
  ...paymentFields(form),
  idempotencyKey: idempotencyKey || null,
});

/** VerifyConfirmationRequest: paymentFields only. */
export const buildVerifyRequest = (form) => paymentFields(form);

const todayIso = () => {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

export const today = todayIso;

/**
 * Mirrors the request annotations and PaymentService.buildPayment checks so
 * the user sees problems before submitting: required amount (>0, 2 decimals),
 * currency, payment date, method; no future dates. { field: message }.
 */
export const validatePaymentForm = (form, { requireClient = true } = {}) => {
  const errors = {};
  if (requireClient && !form.clientId) errors.clientId = "Select the customer.";
  const minor = toMinorUnits(form.amount);
  if (minor === null || minor <= 0) errors.amount = "Enter the amount received (greater than zero, at most 2 decimals).";
  if (!String(form.currencyCode || "").trim()) errors.currencyCode = "Select the currency.";
  if (!form.paymentDate) errors.paymentDate = "Enter the payment date.";
  const now = todayIso();
  if (form.paymentDate && form.paymentDate > now) errors.paymentDate = "The payment date cannot be in the future.";
  if (form.valueDate && form.valueDate > now) errors.valueDate = "The bank credit date cannot be in the future.";
  if (!form.paymentMethod) errors.paymentMethod = "Select the payment method.";
  return errors;
};

/* ------------------------------------------------------------------ */
/* Confirmation review                                                 */
/* ------------------------------------------------------------------ */

/** POST /payment-confirmations/{id}/verify → PaymentDetail (the new DRAFT payment). */
export const verifyPaymentConfirmation = async (confirmationId, form) =>
  normalizePaymentDetail(unwrap(await api.post(`${CONFIRMATIONS_URL}/${confirmationId}/verify`, buildVerifyRequest(form))) || {});

/** POST /payment-confirmations/{id}/reject { reason } → PaymentConfirmationDetail. */
export const rejectPaymentConfirmation = async (confirmationId, reason) =>
  normalizeConfirmationDetail(
    unwrap(await api.post(`${CONFIRMATIONS_URL}/${confirmationId}/reject`, { reason: text(reason, LIMITS.reason) })) || {}
  );

/* ------------------------------------------------------------------ */
/* Payments                                                            */
/* ------------------------------------------------------------------ */

const detailOf = (response) => normalizePaymentDetail(unwrap(response) || {});

/**
 * GET /api/v1/payments. applicationState (UNAPPLIED, PARTIALLY_APPLIED,
 * FULLY_APPLIED) exists only for POSTED payments: the backend refuses it with
 * any other status.
 */
export const listPayments = async ({ status, clientId, applicationState, limit = LIST_LIMIT } = {}) =>
  arr(unwrap(await api.get(PAYMENTS_URL, { params: clean({ status, clientId, applicationState, limit }) }))).map(
    normalizePaymentSummary
  );

export const getPayment = async (paymentId) => detailOf(await api.get(`${PAYMENTS_URL}/${paymentId}`));

export const createPayment = async (form, idempotencyKey) =>
  detailOf(await api.post(PAYMENTS_URL, buildPaymentRequest(form, idempotencyKey)));

export const updateDraftPayment = async (paymentId, form) =>
  detailOf(await api.put(`${PAYMENTS_URL}/${paymentId}`, buildPaymentRequest(form)));

export const submitPayment = async (paymentId) => detailOf(await api.post(`${PAYMENTS_URL}/${paymentId}/submit`));

export const approvePayment = async (paymentId, comment) =>
  detailOf(await api.post(`${PAYMENTS_URL}/${paymentId}/approve`, { comment: text(comment, LIMITS.comment) }));

export const rejectPayment = async (paymentId, reason) =>
  detailOf(await api.post(`${PAYMENTS_URL}/${paymentId}/reject`, { reason: text(reason, LIMITS.reason) }));

/**
 * AllocationLine { invoiceId, amount, tds? }. `tds` (TdsLine) is the customer's TDS on the same invoice, recorded by
 * the backend in the same transaction; it does not consume cash, so `amount` may be 0 on a TDS-only line.
 */
const allocationLines = (lines = []) =>
  lines.map((l) => {
    const line = { invoiceId: l.invoiceId, amount: amountValue(l.amountText ?? l.amount) ?? 0 };
    if (l.tds && hasTds(l.tds)) line.tds = tdsLinePayload(l.tds);
    return line;
  });

/** PostRequest { allocations (optional), idempotencyKey }. */
export const postPayment = async (paymentId, { allocations = [], idempotencyKey = null } = {}) =>
  detailOf(
    await api.post(`${PAYMENTS_URL}/${paymentId}/post`, {
      allocations: allocations.length ? allocationLines(allocations) : null,
      idempotencyKey: idempotencyKey || null,
    })
  );

/** AllocateRequest { allocations (≥1), idempotencyKey } — POSTED payments only. */
export const allocatePayment = async (paymentId, { allocations, idempotencyKey = null }) =>
  detailOf(
    await api.post(`${PAYMENTS_URL}/${paymentId}/allocations`, {
      allocations: allocationLines(allocations),
      idempotencyKey: idempotencyKey || null,
    })
  );

export const unallocatePayment = async (paymentId, allocationId, reason) =>
  detailOf(
    await api.post(`${PAYMENTS_URL}/${paymentId}/allocations/${allocationId}/unallocate`, { reason: text(reason, LIMITS.reason) })
  );

/** Returns { detail, message } — the message says whether it reversed now or awaits approval. */
export const requestPaymentReversal = async (paymentId, reason) => {
  const response = await api.post(`${PAYMENTS_URL}/${paymentId}/reversal`, { reason: text(reason, LIMITS.reason) });
  return { detail: detailOf(response), message: response?.data?.message || null };
};

export const approvePaymentReversal = async (paymentId, comment) =>
  detailOf(await api.post(`${PAYMENTS_URL}/${paymentId}/reversal/approve`, { comment: text(comment, LIMITS.comment) }));

export const rejectPaymentReversal = async (paymentId, reason) =>
  detailOf(await api.post(`${PAYMENTS_URL}/${paymentId}/reversal/reject`, { reason: text(reason, LIMITS.reason) }));

/** Multipart part "file"; onProgress(0–100) while uploading. */
export const uploadPaymentDocument = async (paymentId, file, onProgress) => {
  const form = new FormData();
  form.append("file", file);
  return detailOf(
    await api.post(`${PAYMENTS_URL}/${paymentId}/documents`, form, {
      headers: { "Content-Type": "multipart/form-data" },
      onUploadProgress: (e) => {
        if (onProgress && e?.total) onProgress(Math.round((e.loaded / e.total) * 100));
      },
    })
  );
};

export const fetchPaymentDocument = (paymentId, document) =>
  fetchFile(`${PAYMENTS_URL}/${paymentId}/documents/${document.documentId}`, document.fileName, document.contentType);

export const getEligibleInvoices = async (clientId, currencyCode) =>
  arr(unwrap(await api.get(`${PAYMENTS_URL}/eligible-invoices`, { params: clean({ clientId, currencyCode }) }))).map(
    normalizeEligibleInvoice
  );

export const getUnappliedPayments = async (clientId) =>
  arr(unwrap(await api.get(`${PAYMENTS_URL}/unapplied`, { params: { clientId } }))).map(normalizePaymentSummary);

/** PaymentDtos.ApplicationState, in workflow order. */
export const APPLICATION_STATES = ["UNAPPLIED", "PARTIALLY_APPLIED", "FULLY_APPLIED"];

/** Backend page-size limit of GET /payments/unapplied when paged. */
export const UNAPPLIED_MAX_PAGE_SIZE = 200;

/**
 * GET /api/v1/payments/unapplied?page&size[&clientId] — posted payments with
 * unapplied cash, of every customer (or one), oldest payment first, plus
 * totals per currency over ALL matching payments (never added across
 * currencies). Sending page/size always selects this paged shape; the
 * customer-only call above keeps the original plain-list response.
 */
export const getUnappliedPaymentsPage = async ({ clientId, page = 0, size = 20 } = {}, { signal } = {}) => {
  const p = Number.isInteger(Number(page)) && Number(page) >= 0 ? Number(page) : 0;
  const n = Math.min(UNAPPLIED_MAX_PAGE_SIZE, Math.max(1, Number(size) || 20));
  const data = unwrap(
    await api.get(`${PAYMENTS_URL}/unapplied`, { params: clean({ clientId, page: p, size: n }), ...(signal ? { signal } : {}) })
  );
  const pg = data?.payments || {};
  return {
    payments: {
      content: arr(pg.content).map(normalizePaymentSummary),
      page: Number(pg.page) || 0,
      size: Number(pg.size) || n,
      totalElements: Number(pg.totalElements) || 0,
      totalPages: Number(pg.totalPages) || 0,
    },
    totalsByCurrency: arr(data?.totalsByCurrency).map((t) => ({
      currency: t?.currency ? String(t.currency).toUpperCase() : null,
      paymentCount: t?.paymentCount == null ? null : Number(t.paymentCount),
      unappliedAmount: toNumberOrNull(t?.unappliedAmount),
    })),
  };
};

export const getInvoiceBalance = async (invoiceId) =>
  normalizeInvoiceBalance(unwrap(await api.get(`${PAYMENTS_URL}/invoices/${invoiceId}/balance`)) || {});

/* ------------------------------------------------------------------ */
/* Lookups                                                             */
/* ------------------------------------------------------------------ */

/**
 * Configured currencies: GET /api/currency/active (authenticated, returns a
 * plain list). No fallback list — the backend rejects any currency that is
 * not configured, so only configured codes are offered.
 */
export const getConfiguredCurrencyCodes = async () => {
  const response = await api.get(`${AR_BASE_URL}/api/currency/active`);
  const payload = response?.data;
  const list = Array.isArray(payload) ? payload : arr(payload?.data);
  return Array.from(
    new Set(
      list
        .filter((c) => c && c.isActive !== false && c.currencyCode)
        .map((c) => String(c.currencyCode).trim().toUpperCase())
    )
  ).sort();
};

/**
 * Customers a payment can be recorded for. GET /api/billing-configurations/clients
 * (every client) is Finance Executive only; GET /api/v1/receivables/outstanding
 * is open to both finance roles but lists only customers with a balance owed.
 * Each role reads what it is allowed to; results are merged by clientId.
 * Returns { options: [{clientId, clientName}], partial }.
 */
export const loadClientOptions = async ({ isExecutive, isManager }) => {
  const byId = new Map();
  let failures = 0;
  let attempts = 0;
  if (isExecutive) {
    attempts += 1;
    try {
      const res = await api.get(`${AR_BASE_URL}/api/billing-configurations/clients`);
      for (const c of arr(unwrap(res))) {
        const id = c?.clientId ?? c?.id;
        if (id) byId.set(String(id), { clientId: id, clientName: c.clientName || c.name || String(id) });
      }
    } catch {
      failures += 1;
    }
  }
  if (isManager) {
    attempts += 1;
    try {
      const res = await api.get(`${AR_BASE_URL}/api/v1/receivables/outstanding`);
      const payload = unwrap(res);
      const rows = Array.isArray(payload) ? payload : arr(payload?.receivables || payload?.content || payload?.items);
      for (const r of rows) {
        const id = r?.clientId;
        if (id && !byId.has(String(id))) byId.set(String(id), { clientId: id, clientName: r.clientName || String(id) });
      }
    } catch {
      failures += 1;
    }
  }
  if (attempts > 0 && failures === attempts) throw new Error("The customer list could not be loaded.");
  return {
    options: Array.from(byId.values()).sort((a, b) => a.clientName.localeCompare(b.clientName)),
    partial: !isExecutive,
  };
};

/* ------------------------------------------------------------------ */
/* Workflow helpers (UI visibility only — the backend decides)          */
/* ------------------------------------------------------------------ */

/**
 * Which actions to offer for a payment, from PaymentService's rules:
 * - edit: DRAFT
 * - submit: DRAFT and approval configured
 * - post: approval configured → APPROVED; otherwise DRAFT or APPROVED
 * - approve: PENDING_APPROVAL, Finance Manager, not its recorder/verifier
 * - reject: DRAFT (recording role) or PENDING_APPROVAL/APPROVED (Finance Manager)
 * - allocate: POSTED with unapplied cash
 * - reverse: POSTED and no reversal awaiting approval
 * - decide reversal: a reversal PENDING_APPROVAL, Finance Manager, not its requester
 */
export const paymentActions = (detail, { isFinance, isManager, isCurrentActor }) => {
  const p = detail?.payment || {};
  const status = p.status;
  const pendingReversal = (detail?.reversals || []).find((r) => r.status === REVERSAL_STATUS.PENDING_APPROVAL) || null;
  const madeByMe = isCurrentActor(detail?.createdBy) || isCurrentActor(detail?.verifiedBy);
  const approvalRequired = Boolean(detail?.approvalRequired);
  const postable = approvalRequired
    ? status === PAYMENT_STATUS.APPROVED
    : status === PAYMENT_STATUS.DRAFT || status === PAYMENT_STATUS.APPROVED;
  return {
    canEdit: isFinance && status === PAYMENT_STATUS.DRAFT,
    canSubmit: isFinance && approvalRequired && status === PAYMENT_STATUS.DRAFT,
    canPost: isFinance && postable,
    showApprove: isManager && status === PAYMENT_STATUS.PENDING_APPROVAL,
    approveBlockedReason:
      isManager && status === PAYMENT_STATUS.PENDING_APPROVAL && madeByMe
        ? "You recorded or verified this payment, so another Finance Manager must approve it."
        : null,
    canReject:
      (isFinance && status === PAYMENT_STATUS.DRAFT) ||
      (isManager && (status === PAYMENT_STATUS.PENDING_APPROVAL || status === PAYMENT_STATUS.APPROVED)),
    canAllocate: isFinance && status === PAYMENT_STATUS.POSTED && (amountToMinor(p.unappliedAmount) || 0) > 0,
    canUnallocate: isFinance && status === PAYMENT_STATUS.POSTED,
    canReverse: isFinance && status === PAYMENT_STATUS.POSTED && !pendingReversal,
    pendingReversal,
    showReversalDecision: isManager && Boolean(pendingReversal),
    reversalBlockedReason:
      isManager && pendingReversal && isCurrentActor(pendingReversal.requestedBy)
        ? "You requested this reversal, so another Finance Manager must decide it."
        : null,
    canUpload: isFinance,
  };
};

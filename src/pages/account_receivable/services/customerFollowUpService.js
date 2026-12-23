import api from "../../../api/axiosInstance";
import { AR_BASE_URL, clean, toNumberOrNull, unwrap, arr } from "./incomingEmailService";
import { normalizeEvent, normalizePaged, promiseLabel } from "./paymentPromiseService";
import { newIdempotencyKey } from "./paymentTrackingService";

/**
 * Customer follow-ups (AR backend).
 *
 * Contracts: controller/collections/CustomerFollowUpController.java and
 * dto/collections/CollectionsDtos.java (FollowUpRequest, FollowUpUpdateRequest,
 * CompleteRequest, ReasonRequest, FollowUpView, FollowUpDetail, FollowUpSummary).
 *
 * A follow-up is a communication activity, never a payment. The due
 * classification (OVERDUE / DUE_TODAY / UPCOMING) is computed by the backend
 * on its business date — it is displayed as given, never recalculated here.
 */

const FOLLOW_UPS_URL = `${AR_BASE_URL}/api/v1/receivables/customer-follow-ups`;

export const SUBJECT_MAX = 255;
export const FOLLOW_UP_NOTES_MAX = 4000;
export const OUTCOME_MAX = 4000;
export const FOLLOW_UP_REASON_MAX = 1000;

/** FollowUpStatus. COMPLETED and CANCELLED are final. */
export const FOLLOW_UP_STATUS = Object.freeze({
  PENDING: "PENDING",
  IN_PROGRESS: "IN_PROGRESS",
  COMPLETED: "COMPLETED",
  CANCELLED: "CANCELLED",
});
export const OPEN_FOLLOW_UP_STATUSES = [FOLLOW_UP_STATUS.PENDING, FOLLOW_UP_STATUS.IN_PROGRESS];

/** FollowUpDue — only open follow-ups have one. */
export const FOLLOW_UP_DUE = Object.freeze({ OVERDUE: "OVERDUE", DUE_TODAY: "DUE_TODAY", UPCOMING: "UPCOMING" });

export const FOLLOW_UP_SORTS = [
  { value: "scheduledDate", label: "Scheduled date" },
  { value: "createdAt", label: "Created" },
  { value: "customerName", label: "Customer name" },
];

const LABELS = {
  PENDING: "Pending",
  IN_PROGRESS: "In Progress",
  COMPLETED: "Completed",
  CANCELLED: "Cancelled",
  OVERDUE: "Overdue",
  DUE_TODAY: "Due Today",
  UPCOMING: "Upcoming",
};
export const followUpLabel = (value) => (value ? LABELS[value] || promiseLabel(value) : "—");

const TONE = {
  PENDING: "info",
  IN_PROGRESS: "warning",
  COMPLETED: "success",
  CANCELLED: "neutral",
  OVERDUE: "danger",
  DUE_TODAY: "warning",
  UPCOMING: "info",
};
export const followUpTone = (value) => TONE[value] || "neutral";

const EVENT_LABELS = {
  CREATED: "Follow-up created",
  UPDATED: "Updated",
  RESCHEDULED: "Rescheduled",
  ASSIGNED: "Reassigned",
  STARTED: "Started",
  COMPLETED: "Completed",
  CANCELLED: "Cancelled",
  // Email communication (FollowUpEventType)
  EMAIL_SEND_REQUESTED: "Email send requested",
  EMAIL_SENT: "Email sent",
  EMAIL_SEND_FAILED: "Email not sent",
  REPLY_RECEIVED: "Customer reply received",
  // An overdue internal task (TDS acceptance review) escalated by the backend
  ESCALATED: "Escalated",
};
export const followUpEventLabel = (type) => EVENT_LABELS[type] || followUpLabel(type);

export const isOpenFollowUp = (status) => OPEN_FOLLOW_UP_STATUSES.includes(status);

/* ------------------------------------------------------------------ */
/* Normalizers                                                         */
/* ------------------------------------------------------------------ */

export const normalizeFollowUp = (f = {}) => ({
  followUpId: f.followUpId ?? null,
  customerId: f.customerId ?? null,
  customerName: f.customerName || null,
  invoiceId: f.invoiceId ?? null,
  invoiceNumber: f.invoiceNumber || null,
  paymentPromiseId: f.paymentPromiseId ?? null,
  assignedToUserId: f.assignedToUserId ?? null,
  assignedToName: f.assignedToName || null,
  scheduledDate: f.scheduledDate || null,
  communicationChannel: f.communicationChannel || null,
  subject: f.subject || null,
  notes: f.notes || null,
  outcome: f.outcome || null,
  status: f.status || null,
  due: f.due || null,
  completedAt: f.completedAt || null,
  completedBy: f.completedBy || null,
  cancelledAt: f.cancelledAt || null,
  cancelledBy: f.cancelledBy || null,
  cancelReason: f.cancelReason || null,
  createdBy: f.createdBy || null,
  createdAt: f.createdAt || null,
});

export const normalizeFollowUpDetail = (d = {}) => ({
  followUp: normalizeFollowUp(d.followUp || {}),
  history: arr(d.history).map(normalizeEvent),
});

export const normalizeFollowUpSummary = (s = {}) => ({
  asOfDate: s.asOfDate || null,
  open: toNumberOrNull(s.open) ?? 0,
  dueToday: toNumberOrNull(s.dueToday) ?? 0,
  overdue: toNumberOrNull(s.overdue) ?? 0,
  upcoming: toNumberOrNull(s.upcoming) ?? 0,
  completed: toNumberOrNull(s.completed) ?? 0,
  cancelled: toNumberOrNull(s.cancelled) ?? 0,
});

/* ------------------------------------------------------------------ */
/* API                                                                 */
/* ------------------------------------------------------------------ */

export const listCustomerFollowUps = async (filters = {}, { signal } = {}) =>
  normalizePaged(
    unwrap(
      await api.get(FOLLOW_UPS_URL, {
        params: clean({
          customerId: filters.customerId,
          invoiceId: filters.invoiceId,
          paymentPromiseId: filters.paymentPromiseId,
          assignedTo: filters.assignedTo,
          status: filters.status,
          due: filters.due,
          scheduledFrom: filters.scheduledFrom,
          scheduledTo: filters.scheduledTo,
          page: filters.page ?? 0,
          size: filters.size ?? 20,
          sortBy: filters.sortBy,
          sortDirection: filters.sortDirection,
        }),
        signal,
      })
    ),
    normalizeFollowUp
  );

export const getCustomerFollowUpSummary = async ({ customerId, assignedTo } = {}, { signal } = {}) =>
  normalizeFollowUpSummary(unwrap(await api.get(`${FOLLOW_UPS_URL}/summary`, { params: clean({ customerId, assignedTo }), signal })) || {});

export const getCustomerFollowUp = async (followUpId) =>
  normalizeFollowUpDetail(unwrap(await api.get(`${FOLLOW_UPS_URL}/${followUpId}`)) || {});

export const listCustomerFollowUpHistory = async (customerId, { page = 0, size = 20 } = {}) =>
  normalizePaged(unwrap(await api.get(`${FOLLOW_UPS_URL}/customers/${customerId}`, { params: { page, size } })), normalizeFollowUp);

/** POST — FollowUpRequest. */
export const createCustomerFollowUp = async (request) =>
  normalizeFollowUpDetail(unwrap(await api.post(FOLLOW_UPS_URL, request)) || {});

/** PUT — FollowUpUpdateRequest; every field optional, a new scheduledDate is a reschedule. */
export const updateCustomerFollowUp = async (followUpId, request) =>
  normalizeFollowUpDetail(unwrap(await api.put(`${FOLLOW_UPS_URL}/${followUpId}`, request)) || {});

/** PUT with start=true — PENDING → IN_PROGRESS. */
export const startCustomerFollowUp = async (followUpId) => updateCustomerFollowUp(followUpId, { start: true });

/** POST /complete — CompleteRequest { outcome }. */
export const completeCustomerFollowUp = async (followUpId, outcome) =>
  normalizeFollowUpDetail(unwrap(await api.post(`${FOLLOW_UPS_URL}/${followUpId}/complete`, { outcome })) || {});

/** POST /cancel — ReasonRequest { reason }. */
export const cancelCustomerFollowUp = async (followUpId, reason) =>
  normalizeFollowUpDetail(unwrap(await api.post(`${FOLLOW_UPS_URL}/${followUpId}/cancel`, { reason })) || {});

/* ------------------------------------------------------------------ */
/* Follow-up emails (CustomerFollowUpEmailController)                   */
/* ------------------------------------------------------------------ */
/*
 * Contracts: CollectionsDtos.EmailContext, SendEmailRequest, CommunicationView,
 * ReplyView. Sending is always an explicit Finance action (FE/FM,
 * CUSTOMER_COMMUNICATION). Sending or receiving an email never completes the
 * follow-up and never changes a payment, balance or commitment.
 */

export const EMAIL_SUBJECT_MAX = 255;
export const EMAIL_BODY_MAX = 20000;
export const EMAIL_CC_MAX = 10;

/** FollowUpEmailStatus. SENT = accepted by the mail provider (inbox delivery is not tracked). */
export const EMAIL_SENDING_STATUS = Object.freeze({
  SENDING: "SENDING",
  SENT: "SENT",
  SIMULATED: "SIMULATED",
  FAILED: "FAILED",
});

const EMAIL_STATUS_LABELS = {
  SENDING: "Sending (outcome unknown)",
  SENT: "Sent",
  SIMULATED: "Simulated — not sent",
  FAILED: "Failed",
};
const EMAIL_STATUS_TONE = { SENDING: "warning", SENT: "success", SIMULATED: "neutral", FAILED: "danger" };
export const emailStatusLabel = (s) => EMAIL_STATUS_LABELS[s] || (s ? String(s).replace(/_/g, " ") : "—");
export const emailStatusTone = (s) => EMAIL_STATUS_TONE[s] || "neutral";

/** What to tell the user about a send result — never a false "sent". */
export const sendOutcomeMessage = (status, failureReason) => {
  switch (status) {
    case EMAIL_SENDING_STATUS.SENT:
      return { tone: "success", text: "Email sent — accepted by the mail provider. Delivery to the customer's inbox is not tracked." };
    case EMAIL_SENDING_STATUS.SIMULATED:
      return { tone: "info", text: "Email delivery simulated (local demo) — nothing was sent to the customer." };
    case EMAIL_SENDING_STATUS.FAILED:
      return { tone: "error", text: `The email could not be sent${failureReason ? `: ${failureReason}` : "."} It can be sent again.` };
    case EMAIL_SENDING_STATUS.SENDING:
      return {
        tone: "warning",
        text: "The outcome of this email is unknown — it may have been sent. It is not re-sent automatically; check the communication history before sending again.",
      };
    default:
      return { tone: "warning", text: "The email's sending status is not known." };
  }
};

export const normalizeEmailContext = (c = {}) => ({
  followUpId: c.followUpId ?? null,
  followUpStatus: c.followUpStatus || null,
  canSend: c.canSend === true,
  cannotSendReason: c.cannotSendReason || null,
  customerId: c.customerId ?? null,
  customerName: c.customerName || null,
  customerEmail: c.customerEmail || null,
  invoiceId: c.invoiceId ?? null,
  invoiceNumber: c.invoiceNumber || null,
  currency: c.currency || null,
  invoiceAmount: toNumberOrNull(c.invoiceAmount),
  outstandingAmount: toNumberOrNull(c.outstandingAmount),
  dueDate: c.dueDate || null,
  paymentPromiseId: c.paymentPromiseId ?? null,
  promiseStatus: c.promiseStatus || null,
  promiseInstallments: arr(c.promiseInstallments).map((i) => ({
    sequence: i?.sequence ?? null,
    promisedDate: i?.promisedDate || null,
    promisedAmount: toNumberOrNull(i?.promisedAmount),
    status: i?.status || null,
  })),
  followUpSubject: c.followUpSubject || null,
  followUpNotes: c.followUpNotes || null,
  allowedCcAddresses: arr(c.allowedCcAddresses).filter(Boolean),
  suggestedSubject: c.suggestedSubject || "",
  suggestedBody: c.suggestedBody || "",
});

export const normalizeReply = (r = {}) => ({
  incomingEmailId: r.incomingEmailId ?? null,
  fromAddress: r.fromAddress || null,
  subject: r.subject || null,
  receivedAt: r.receivedAt || null,
  processingStatus: r.processingStatus || null,
  classification: r.classification || null,
});

export const normalizeCommunication = (c = {}) => ({
  communicationId: c.communicationId ?? null,
  followUpId: c.followUpId ?? null,
  customerId: c.customerId ?? null,
  customerName: c.customerName || null,
  invoiceId: c.invoiceId ?? null,
  invoiceNumber: c.invoiceNumber || null,
  paymentPromiseId: c.paymentPromiseId ?? null,
  conversationId: c.conversationId || null,
  messageId: c.messageId || null,
  recipient: c.recipient || null,
  cc: arr(c.cc).filter(Boolean),
  subject: c.subject || null,
  messageBody: typeof c.messageBody === "string" ? c.messageBody : "",
  sendingStatus: c.sendingStatus || null,
  deliveryStatus: c.deliveryStatus || null,
  failureReason: c.failureReason || null,
  attempts: toNumberOrNull(c.attempts) ?? 0,
  requestedBy: c.requestedBy || null,
  createdAt: c.createdAt || null,
  lastAttemptAt: c.lastAttemptAt || null,
  sentAt: c.sentAt || null,
  relatedIncomingEmailIds: arr(c.relatedIncomingEmailIds),
  replies: arr(c.replies).map(normalizeReply),
});

// Control characters other than tab / line feed / carriage return (the backend refuses them).
// eslint-disable-next-line no-control-regex
const CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Client-side checks mirroring FollowUpEmailService (subject / body / CC
 * rules). The backend still validates; this only avoids an obviously
 * invalid request. Returns { subject?, body?, cc? } messages.
 */
export const validateFollowUpEmail = ({ subject, body, cc = [] }, allowedCc = []) => {
  const errors = {};
  const subj = String(subject || "").trim();
  if (!subj) errors.subject = "The subject is required.";
  else if (/[\r\n]/.test(subj)) errors.subject = "The subject must be a single line of text.";
  else if (subj.length > EMAIL_SUBJECT_MAX) errors.subject = `The subject may have at most ${EMAIL_SUBJECT_MAX} characters.`;

  const text = String(body || "");
  if (!text.trim()) errors.body = "The message is required.";
  else if (text.length > EMAIL_BODY_MAX) errors.body = `The message may have at most ${EMAIL_BODY_MAX} characters.`;
  else if (CONTROL_CHARS.test(text)) errors.body = "The message contains control characters.";

  const allowed = new Set(allowedCc.map((a) => String(a).toLowerCase()));
  if (cc.length > EMAIL_CC_MAX) errors.cc = `At most ${EMAIL_CC_MAX} CC addresses are allowed.`;
  else {
    const bad = cc.find((a) => !EMAIL_PATTERN.test(a) || !allowed.has(String(a).toLowerCase()));
    if (bad) errors.cc = `CC address ${bad} is not registered for this customer.`;
  }
  return errors;
};

/** A new idempotency key — one per email composition. */
export const newEmailIdempotencyKey = () => newIdempotencyKey();

/** GET /{id}/email-context */
export const getFollowUpEmailContext = async (followUpId, { signal } = {}) =>
  normalizeEmailContext(unwrap(await api.get(`${FOLLOW_UPS_URL}/${followUpId}/email-context`, signal ? { signal } : undefined)) || {});

/**
 * POST /{id}/send-email — SendEmailRequest. Answers 200 for SENT, SIMULATED
 * and FAILED alike; the outcome is in sendingStatus.
 */
export const sendFollowUpEmail = async (followUpId, { subject, body, cc = [], idempotencyKey }) =>
  normalizeCommunication(
    unwrap(
      await api.post(`${FOLLOW_UPS_URL}/${followUpId}/send-email`, {
        subject: String(subject || "").trim(),
        body: String(body || ""),
        cc,
        attachmentIds: [],
        idempotencyKey,
      })
    ) || {}
  );

/** GET /{id}/communications — in the order the backend returns them (newest first). */
export const listFollowUpCommunications = async (followUpId, { signal } = {}) =>
  arr(unwrap(await api.get(`${FOLLOW_UPS_URL}/${followUpId}/communications`, signal ? { signal } : undefined))).map(normalizeCommunication);

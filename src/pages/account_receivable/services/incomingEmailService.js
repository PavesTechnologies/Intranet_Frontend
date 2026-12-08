import api from "../../../api/axiosInstance";

/**
 * Gmail IMAP integration (AR backend): incoming client emails, payment
 * confirmations and customer issues.
 *
 * Contracts: controller/incoming_email/*Controller.java and
 * dto/incoming_email/IncomingEmailDtos.java. Every JSON endpoint answers with
 * the common envelope { success, message, data }. Field names below are the
 * DTO record component names; nothing is derived except null-safe defaults.
 */

export const AR_BASE_URL =
  window.__APP_CONFIG__?.AR_BASE_URL ||
  window.APP_CONFIG?.AR_BASE_URL ||
  import.meta.env?.VITE_AR_API_BASE_URL ||
  "http://localhost:8080";

const EMAILS_URL = `${AR_BASE_URL}/api/v1/incoming-emails`;
const CONFIRMATIONS_URL = `${AR_BASE_URL}/api/v1/payment-confirmations`;
const ISSUES_URL = `${AR_BASE_URL}/api/v1/customer-issues`;

/** The backend caps every list at 200 rows (Math.min(limit, 200)). */
export const LIST_LIMIT = 200;

/* ------------------------------------------------------------------ */
/* Enums (backend entity_enums/incoming_email)                         */
/* ------------------------------------------------------------------ */

export const EMAIL_STATUS = Object.freeze({
  RECEIVED: "RECEIVED",
  PROCESSING: "PROCESSING",
  PROCESSED: "PROCESSED",
  MANUAL_REVIEW: "MANUAL_REVIEW",
  FAILED: "FAILED",
  IGNORED: "IGNORED",
});

export const EMAIL_CLASSIFICATION = Object.freeze({
  PAYMENT_COMPLETED: "PAYMENT_COMPLETED",
  PAYMENT_NOT_COMPLETED: "PAYMENT_NOT_COMPLETED",
  UNCLASSIFIED: "UNCLASSIFIED",
});

export const MATCH_OUTCOME = Object.freeze({
  EXACT_MATCH: "EXACT_MATCH",
  UNMATCHED: "UNMATCHED",
  AMBIGUOUS_MATCH: "AMBIGUOUS_MATCH",
  INVALID_CUSTOMER_MATCH: "INVALID_CUSTOMER_MATCH",
});

export const ISSUE_STATUS = Object.freeze({
  OPEN: "OPEN",
  ASSIGNED: "ASSIGNED",
  UNDER_REVIEW: "UNDER_REVIEW",
  ACTION_REQUIRED: "ACTION_REQUIRED",
  RESOLVED: "RESOLVED",
  RESPONSE_SENT: "RESPONSE_SENT",
  CLOSED: "CLOSED",
});

/** Statuses Finance may set through PATCH; the rest are set by their own action. */
export const INVESTIGATION_STATUSES = [
  ISSUE_STATUS.OPEN,
  ISSUE_STATUS.ASSIGNED,
  ISSUE_STATUS.UNDER_REVIEW,
  ISSUE_STATUS.ACTION_REQUIRED,
];

/** PaymentConfirmationStatus. */
export const CONFIRMATION_STATUS = Object.freeze({
  PENDING_VERIFICATION: "PENDING_VERIFICATION",
  VERIFIED: "VERIFIED",
  REJECTED: "REJECTED",
});

export const RESOLUTION_STATUS = Object.freeze({
  NONE: "NONE",
  RESOLUTION_DRAFT: "RESOLUTION_DRAFT",
  RESOLUTION_APPROVED: "RESOLUTION_APPROVED",
  RESPONSE_SENT: "RESPONSE_SENT",
  DELIVERY_FAILED: "DELIVERY_FAILED",
});

export const ISSUE_PRIORITIES = ["LOW", "MEDIUM", "HIGH"];
export const ISSUE_CATEGORIES = ["PAYMENT_PENDING", "INVOICE_CORRECTION", "TAX_DETAILS", "PO_MISSING", "CLARIFICATION", "OTHER"];

export const LABELS = {
  RECEIVED: "Received",
  PROCESSING: "Processing",
  PROCESSED: "Processed",
  MANUAL_REVIEW: "Manual Review",
  FAILED: "Processing Failed",
  IGNORED: "Ignored",
  PAYMENT_COMPLETED: "Payment Completed",
  PAYMENT_NOT_COMPLETED: "Payment Not Completed",
  UNCLASSIFIED: "Unclassified",
  EXACT_MATCH: "Matched",
  UNMATCHED: "Unmatched",
  AMBIGUOUS_MATCH: "Ambiguous Match",
  INVALID_CUSTOMER_MATCH: "Sender Not Registered",
  OPEN: "Open",
  ASSIGNED: "Assigned",
  UNDER_REVIEW: "Under Review",
  ACTION_REQUIRED: "Action Required",
  RESOLVED: "Resolved",
  RESPONSE_SENT: "Response Sent",
  CLOSED: "Closed",
  NONE: "No Resolution",
  RESOLUTION_DRAFT: "Awaiting Approval",
  RESOLUTION_APPROVED: "Approved",
  DELIVERY_FAILED: "Delivery Failed",
  PENDING_VERIFICATION: "Pending Verification",
  VERIFIED: "Verified",
  REJECTED: "Rejected",
  LOW: "Low",
  MEDIUM: "Medium",
  HIGH: "High",
  PAYMENT_PENDING: "Payment Pending",
  INVOICE_CORRECTION: "Invoice Correction",
  TAX_DETAILS: "Tax Details",
  PO_MISSING: "PO Missing",
  CLARIFICATION: "Clarification",
  OTHER: "Other",
  BOUNCE: "Bounce",
  AUTO_REPLY: "Auto-reply",
  SELF_SENT: "Sent by our mailbox",
  DUPLICATE_MESSAGE_ID: "Duplicate",
  UNRELATED: "Not an AR reply",
};

export const label = (value) => (value ? LABELS[value] || String(value).replace(/_/g, " ") : "—");

/** CustomerIssueEventType — some names collide with statuses, so events get their own labels. */
const EVENT_LABELS = {
  CREATED: "Issue created",
  ASSIGNED: "Assigned",
  STATUS_CHANGED: "Updated",
  NOTE_ADDED: "Internal note",
  DOCUMENT_ADDED: "Document added",
  RESOLUTION_RECORDED: "Resolution recorded",
  RESOLUTION_APPROVED: "Resolution approved",
  RESPONSE_SENT: "Response sent",
  RESPONSE_FAILED: "Response failed",
  CLOSED: "Closed",
};

export const eventLabel = (type) => EVENT_LABELS[type] || label(type);

/**
 * Status colours used across the screens:
 * green = success/approved/sent, amber = pending/review/action,
 * red = failed, blue = information/received, gray = closed/inactive.
 */
const TONE = {
  PROCESSED: "success",
  EXACT_MATCH: "success",
  PAYMENT_COMPLETED: "success",
  RESOLUTION_APPROVED: "success",
  RESPONSE_SENT: "success",
  RESOLVED: "success",
  MANUAL_REVIEW: "warning",
  UNMATCHED: "warning",
  AMBIGUOUS_MATCH: "warning",
  INVALID_CUSTOMER_MATCH: "warning",
  PAYMENT_NOT_COMPLETED: "warning",
  UNCLASSIFIED: "warning",
  PENDING_VERIFICATION: "warning",
  VERIFIED: "success",
  REJECTED: "danger",
  ASSIGNED: "warning",
  UNDER_REVIEW: "warning",
  ACTION_REQUIRED: "warning",
  RESOLUTION_DRAFT: "warning",
  HIGH: "danger",
  FAILED: "danger",
  DELIVERY_FAILED: "danger",
  RECEIVED: "info",
  PROCESSING: "info",
  OPEN: "info",
  MEDIUM: "info",
  IGNORED: "neutral",
  CLOSED: "neutral",
  NONE: "neutral",
  LOW: "neutral",
};

export const toneOf = (value) => TONE[value] || "neutral";

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

export const toNumberOrNull = (v) => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

export const arr = (v) => (Array.isArray(v) ? v : []);

/** Unwraps { success, message, data }; throws on success:false (HTTP 200 failures). */
export const unwrap = (response) => {
  const payload = response?.data;
  if (payload && typeof payload === "object" && "success" in payload) {
    if (payload.success === false) {
      const err = new Error(payload.message || "The request was not completed.");
      err.envelope = payload;
      throw err;
    }
    return payload.data;
  }
  return payload;
};

/** Safe, user-facing message for a failed request. Never echoes stack traces or URLs. */
export const getErrorMessage = (err, fallback = "The request could not be completed.") => {
  if (!err) return fallback;
  if (err.envelope?.message) return err.envelope.message;
  const status = err?.response?.status;
  if (err?.response === undefined && err?.request !== undefined) {
    return "The AR service could not be reached. Check your connection and try again.";
  }
  if (status === 401) return "Your session has expired. Please sign in again.";
  if (status === 403) {
    const msg = err?.response?.data?.message;
    // Maker-checker refusals arrive as 403 with an explanatory message — keep it.
    return typeof msg === "string" && /approv|submitted|another/i.test(msg)
      ? msg
      : "You do not have permission to perform this action.";
  }
  const data = err?.response?.data;
  const message = (data && typeof data === "object" && (data.message || data.error)) || null;
  if (typeof message === "string" && message.trim() && message.length < 400 && !/exception|\bat [a-z]+\./i.test(message)) {
    return message.trim();
  }
  if (typeof err.message === "string" && err.message && !err.response && !/network error/i.test(err.message)) {
    return err.message;
  }
  return fallback;
};

export const clean = (params) =>
  Object.fromEntries(Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== ""));

/* ------------------------------------------------------------------ */
/* Normalizers                                                         */
/* ------------------------------------------------------------------ */

export const normalizeInvoiceRef = (r) =>
  r && typeof r === "object"
    ? {
        invoiceId: r.invoiceId ?? null,
        invoiceNumber: r.invoiceNumber || null,
        clientId: r.clientId ?? null,
        clientName: r.clientName || null,
        currencyCode: r.currencyCode || null,
        grandTotal: toNumberOrNull(r.grandTotal),
        dueDate: r.dueDate || null,
        status: r.status || null,
      }
    : null;

export const normalizeAttachment = (a = {}) => ({
  attachmentId: a.attachmentId ?? null,
  fileName: a.fileName || "attachment",
  contentType: a.contentType || null,
  sizeBytes: toNumberOrNull(a.sizeBytes),
  accepted: Boolean(a.accepted),
  rejectionReason: a.rejectionReason || null,
  inline: Boolean(a.inline),
});

/**
 * IncomingEmailDtos.FollowUpReply — the customer follow-up email this message
 * replies to (null when it is not such a reply). Informational only: it never
 * changes the classification or completes the follow-up.
 */
export const normalizeFollowUpReply = (f) =>
  f && typeof f === "object" && f.relatedFollowUpId
    ? {
        communicationId: f.communicationId ?? null,
        matchedOutgoingMessageId: f.matchedOutgoingMessageId || null,
        conversationId: f.conversationId || null,
        relatedFollowUpId: f.relatedFollowUpId,
        relatedCustomerId: f.relatedCustomerId ?? null,
        relatedCustomerName: f.relatedCustomerName || null,
        relatedInvoiceId: f.relatedInvoiceId ?? null,
        relatedInvoiceNumber: f.relatedInvoiceNumber || null,
        relatedPaymentPromiseId: f.relatedPaymentPromiseId ?? null,
        outgoingSubject: f.outgoingSubject || null,
        outgoingSentAt: f.outgoingSentAt || null,
      }
    : null;

export const normalizeEmailSummary = (e = {}) => ({
  incomingEmailId: e.incomingEmailId ?? null,
  fromAddress: e.fromAddress || null,
  fromName: e.fromName || null,
  subject: e.subject || null,
  receivedAt: e.receivedAt || null,
  processingStatus: e.processingStatus || null,
  classification: e.classification || null,
  matchOutcome: e.matchOutcome || null,
  matchedInvoiceId: e.matchedInvoiceId ?? null,
  matchedInvoiceNumber: e.matchedInvoiceNumber || null,
  acceptedAttachmentCount: toNumberOrNull(e.acceptedAttachmentCount) ?? 0,
  followUp: normalizeFollowUpReply(e.followUp),
});

export const normalizeEmailDetail = (e = {}) => ({
  incomingEmailId: e.incomingEmailId ?? null,
  fromAddress: e.fromAddress || null,
  fromName: e.fromName || null,
  toAddresses: e.toAddresses || null,
  ccAddresses: e.ccAddresses || null,
  subject: e.subject || null,
  receivedAt: e.receivedAt || null,
  bodyText: typeof e.bodyText === "string" ? e.bodyText : "",
  hasHtmlBody: Boolean(e.hasHtmlBody),
  bodyTruncated: Boolean(e.bodyTruncated),
  processingStatus: e.processingStatus || null,
  ignoreReason: e.ignoreReason || null,
  matchOutcome: e.matchOutcome || null,
  matchDetail: e.matchDetail || null,
  classification: e.classification || null,
  classificationReason: e.classificationReason || null,
  classifiedBy: e.classifiedBy || null,
  processingAttempts: toNumberOrNull(e.processingAttempts),
  processingError: e.processingError || null,
  processedAt: e.processedAt || null,
  invoice: normalizeInvoiceRef(e.invoice),
  attachments: arr(e.attachments).map(normalizeAttachment),
  paymentConfirmationId: e.paymentConfirmationId ?? null,
  customerIssueId: e.customerIssueId ?? null,
  followUp: normalizeFollowUpReply(e.followUp),
});

export const normalizeConfirmationSummary = (p = {}) => ({
  paymentConfirmationId: p.paymentConfirmationId ?? null,
  invoiceId: p.invoiceId ?? null,
  invoiceNumber: p.invoiceNumber || null,
  clientId: p.clientId ?? null,
  reportedAmount: toNumberOrNull(p.reportedAmount),
  reportedCurrency: p.reportedCurrency || null,
  reportedPaymentDate: p.reportedPaymentDate || null,
  transactionReference: p.transactionReference || null,
  receiptCount: toNumberOrNull(p.receiptCount) ?? 0,
  evidenceMissing: Boolean(p.evidenceMissing),
  status: p.status || null,
  createdAt: p.createdAt || null,
});

export const normalizeConfirmationDetail = (d = {}) => ({
  confirmation: normalizeConfirmationSummary(d.confirmation || {}),
  paymentMethod: d.paymentMethod || null,
  bankReference: d.bankReference || null,
  clientRemarks: d.clientRemarks || null,
  invoice: normalizeInvoiceRef(d.invoice),
  email: d.email ? normalizeEmailSummary(d.email) : null,
  receipts: arr(d.receipts).map(normalizeAttachment),
  missingInformation: arr(d.missingInformation).filter((m) => typeof m === "string" && m.trim()),
  paymentId: d.paymentId ?? null,
  verifiedBy: d.verifiedBy || null,
  verifiedAt: d.verifiedAt || null,
  verificationRemarks: d.verificationRemarks || null,
  rejectedBy: d.rejectedBy || null,
  rejectedAt: d.rejectedAt || null,
  rejectionReason: d.rejectionReason || null,
});

export const normalizeIssueSummary = (i = {}) => ({
  customerIssueId: i.customerIssueId ?? null,
  invoiceId: i.invoiceId ?? null,
  invoiceNumber: i.invoiceNumber || null,
  clientId: i.clientId ?? null,
  category: i.category || null,
  priority: i.priority || null,
  status: i.status || null,
  resolutionStatus: i.resolutionStatus || RESOLUTION_STATUS.NONE,
  assignedToUserId: i.assignedToUserId ?? null,
  assignedToName: i.assignedToName || null,
  createdAt: i.createdAt || null,
  updatedAt: i.updatedAt || null,
});

const normalizeEvent = (e = {}) => ({
  eventType: e.eventType || null,
  fromStatus: e.fromStatus || null,
  toStatus: e.toStatus || null,
  note: e.note || null,
  actorName: e.actorName || null,
  occurredAt: e.occurredAt || null,
});

const normalizeDocument = (d = {}) => ({
  documentId: d.documentId ?? null,
  fileName: d.fileName || "document",
  contentType: d.contentType || null,
  sizeBytes: toNumberOrNull(d.sizeBytes),
  includeInResponse: Boolean(d.includeInResponse),
  uploadedBy: d.uploadedBy || null,
  createdAt: d.createdAt || null,
});

export const normalizeIssueDetail = (d = {}) => ({
  issue: normalizeIssueSummary(d.issue || {}),
  reportedReason: d.reportedReason || null,
  resolutionText: d.resolutionText || null,
  resolutionRecordedBy: d.resolutionRecordedBy || null,
  resolutionRecordedAt: d.resolutionRecordedAt || null,
  resolutionApprovedBy: d.resolutionApprovedBy || null,
  resolutionApprovedAt: d.resolutionApprovedAt || null,
  responseRecipient: d.responseRecipient || null,
  responseSentAt: d.responseSentAt || null,
  responseFailureReason: d.responseFailureReason || null,
  responseAttempts: toNumberOrNull(d.responseAttempts) ?? 0,
  closedAt: d.closedAt || null,
  closedBy: d.closedBy || null,
  approvalRequired: Boolean(d.approvalRequired),
  invoice: normalizeInvoiceRef(d.invoice),
  email: d.email ? normalizeEmailSummary(d.email) : null,
  clientAttachments: arr(d.clientAttachments).map(normalizeAttachment),
  documents: arr(d.documents).map(normalizeDocument),
  history: arr(d.history).map(normalizeEvent),
});

export const normalizeMailboxStatus = (s = {}) => ({
  enabled: Boolean(s.enabled),
  configured: Boolean(s.configured),
  folder: s.folder || null,
  lastSyncStartedAt: s.lastSyncStartedAt || null,
  lastSuccessfulSyncAt: s.lastSuccessfulSyncAt || null,
  lastErrorAt: s.lastErrorAt || null,
  lastError: s.lastError || null,
  // Present for every IncomingEmailStatus; null means the backend did not send counts.
  countsByStatus: s.countsByStatus && typeof s.countsByStatus === "object" ? s.countsByStatus : null,
});

/* ------------------------------------------------------------------ */
/* Mailbox                                                             */
/* ------------------------------------------------------------------ */

export const getMailboxStatus = async () =>
  normalizeMailboxStatus(unwrap(await api.get(`${EMAILS_URL}/mailbox/status`)) || {});

/** Returns { connected, messageCount, error, message } — a failed connection is data, not an error. */
export const testMailboxConnection = async () => {
  const response = await api.post(`${EMAILS_URL}/mailbox/test-connection`);
  const data = unwrap(response) || {};
  return {
    connected: Boolean(data.connected),
    messageCount: toNumberOrNull(data.messageCount),
    error: data.error || null,
    message: response?.data?.message || null,
  };
};

/** Returns { ran, message, stored, processed, failed }. */
export const syncMailbox = async () => {
  const data = unwrap(await api.post(`${EMAILS_URL}/mailbox/sync`)) || {};
  return {
    ran: Boolean(data.ran),
    message: data.message || null,
    stored: toNumberOrNull(data.stored) ?? 0,
    processed: toNumberOrNull(data.processed) ?? 0,
    failed: toNumberOrNull(data.failed) ?? 0,
  };
};

/* ------------------------------------------------------------------ */
/* Incoming emails                                                     */
/* ------------------------------------------------------------------ */

/** Backend list: newest received first, at most LIST_LIMIT rows. */
export const listIncomingEmails = async ({ status, classification, invoiceId, includeIgnored = false, limit = LIST_LIMIT } = {}) => {
  const data = unwrap(
    await api.get(EMAILS_URL, { params: clean({ status, classification, invoiceId, includeIgnored, limit }) })
  );
  return arr(data).map(normalizeEmailSummary);
};

export const getIncomingEmail = async (id) => normalizeEmailDetail(unwrap(await api.get(`${EMAILS_URL}/${id}`)) || {});

export const retryIncomingEmail = async (id) =>
  normalizeEmailDetail(unwrap(await api.post(`${EMAILS_URL}/${id}/retry`)) || {});

/**
 * PUT /{id}/review — body is the backend ReviewRequest exactly:
 * { classification, invoiceId, dismiss, note }.
 */
export const reviewIncomingEmail = async (id, { classification = null, invoiceId = null, dismiss = false, note = null } = {}) =>
  normalizeEmailDetail(
    unwrap(
      await api.put(`${EMAILS_URL}/${id}/review`, {
        classification: dismiss ? null : classification,
        invoiceId: dismiss ? null : invoiceId,
        dismiss: Boolean(dismiss),
        note: note && note.trim() ? note.trim() : null,
      })
    ) || {}
  );

/* ------------------------------------------------------------------ */
/* Authenticated files                                                 */
/* ------------------------------------------------------------------ */

const fileNameFromDisposition = (header) => {
  if (!header) return null;
  const star = /filename\*=(?:UTF-8'')?([^;]+)/i.exec(header);
  if (star) {
    try {
      return decodeURIComponent(star[1].trim().replace(/^"|"$/g, ""));
    } catch {
      /* fall through */
    }
  }
  const plain = /filename="?([^";]+)"?/i.exec(header);
  return plain ? plain[1].trim() : null;
};

/**
 * Downloads a protected file through the authenticated API client. Returns
 * { blob, fileName, contentType }. The content type is the one the server set.
 */
export const fetchFile = async (url, fallbackName, fallbackType) => {
  const response = await api.get(url, { responseType: "blob" });
  const headers = response?.headers || {};
  const contentType = headers["content-type"] || fallbackType || "application/octet-stream";
  const raw = response?.data;
  const blob = raw instanceof Blob ? raw : new Blob([raw], { type: contentType });
  return {
    blob: blob.type ? blob : new Blob([blob], { type: contentType }),
    fileName: fileNameFromDisposition(headers["content-disposition"]) || fallbackName || "download",
    contentType: String(contentType).split(";")[0].trim(),
  };
};

export const fetchEmailAttachment = (emailId, attachment) =>
  fetchFile(`${EMAILS_URL}/${emailId}/attachments/${attachment.attachmentId}`, attachment.fileName, attachment.contentType);

export const fetchIssueDocument = (issueId, document) =>
  fetchFile(`${ISSUES_URL}/${issueId}/documents/${document.documentId}`, document.fileName, document.contentType);

/** Turns a failed blob request's JSON error body back into a readable message. */
export const getFileErrorMessage = async (err, fallback = "The file could not be downloaded.") => {
  const data = err?.response?.data;
  if (data instanceof Blob) {
    try {
      const parsed = JSON.parse(await data.text());
      if (parsed?.message) return getErrorMessage({ response: { status: err.response.status, data: parsed } }, fallback);
    } catch {
      /* not JSON */
    }
  }
  return getErrorMessage(err, fallback);
};

export const PREVIEWABLE_TYPES = ["application/pdf", "image/png", "image/jpeg", "image/gif", "image/webp"];

export const isPreviewable = (contentType) =>
  PREVIEWABLE_TYPES.includes(String(contentType || "").split(";")[0].trim().toLowerCase());

/* ------------------------------------------------------------------ */
/* Payment confirmations (verify/reject live in paymentService.js)     */
/* ------------------------------------------------------------------ */

export const listPaymentConfirmations = async ({ status, invoiceId, limit = LIST_LIMIT } = {}) =>
  arr(unwrap(await api.get(CONFIRMATIONS_URL, { params: clean({ status, invoiceId, limit }) }))).map(
    normalizeConfirmationSummary
  );

export const getPaymentConfirmation = async (id) =>
  normalizeConfirmationDetail(unwrap(await api.get(`${CONFIRMATIONS_URL}/${id}`)) || {});

/* ------------------------------------------------------------------ */
/* Customer issues                                                     */
/* ------------------------------------------------------------------ */

export const listCustomerIssues = async ({ status, invoiceId, assignedTo, limit = LIST_LIMIT } = {}) =>
  arr(unwrap(await api.get(ISSUES_URL, { params: clean({ status, invoiceId, assignedTo, limit }) }))).map(
    normalizeIssueSummary
  );

export const getCustomerIssue = async (id) => normalizeIssueDetail(unwrap(await api.get(`${ISSUES_URL}/${id}`)) || {});

/** Body: AssignRequest { assigneeUserId (required), assigneeName (required, ≤100), note (≤2000) }. */
export const assignCustomerIssue = async (id, { assigneeUserId, assigneeName, note }) =>
  normalizeIssueDetail(
    unwrap(
      await api.put(`${ISSUES_URL}/${id}/assign`, {
        assigneeUserId: Number(assigneeUserId),
        assigneeName: String(assigneeName || "").trim().slice(0, 100),
        note: note && note.trim() ? note.trim() : null,
      })
    ) || {}
  );

/** Body: UpdateRequest { status, priority, category, note } — only changed fields are sent. */
export const updateCustomerIssue = async (id, { status, priority, category, note } = {}) =>
  normalizeIssueDetail(
    unwrap(
      await api.patch(`${ISSUES_URL}/${id}`, {
        status: status || null,
        priority: priority || null,
        category: category || null,
        note: note && note.trim() ? note.trim() : null,
      })
    ) || {}
  );

export const addCustomerIssueNote = async (id, note) =>
  normalizeIssueDetail(unwrap(await api.post(`${ISSUES_URL}/${id}/notes`, { note: String(note || "").trim() })) || {});

/** Multipart: part "file"; includeInResponse is a request parameter on the backend. */
export const uploadCustomerIssueDocument = async (id, file, includeInResponse = false) => {
  const form = new FormData();
  form.append("file", file);
  return normalizeIssueDetail(
    unwrap(
      await api.post(`${ISSUES_URL}/${id}/documents`, form, {
        params: { includeInResponse: Boolean(includeInResponse) },
        headers: { "Content-Type": "multipart/form-data" },
      })
    ) || {}
  );
};

export const recordCustomerIssueResolution = async (id, resolutionText) =>
  normalizeIssueDetail(
    unwrap(await api.put(`${ISSUES_URL}/${id}/resolution`, { resolutionText: String(resolutionText || "").trim() })) || {}
  );

export const approveCustomerIssueResolution = async (id) =>
  normalizeIssueDetail(unwrap(await api.post(`${ISSUES_URL}/${id}/resolution/approve`)) || {});

/**
 * POST /send-response. A delivery failure is answered with HTTP 200,
 * success:false and the updated issue (DELIVERY_FAILED), so this never throws
 * for it: returns { sent, message, detail }.
 */
export const sendCustomerIssueResponse = async (id) => {
  const response = await api.post(`${ISSUES_URL}/${id}/send-response`);
  const payload = response?.data || {};
  const detail = payload.data ? normalizeIssueDetail(payload.data) : null;
  return {
    sent: payload.success !== false && detail?.issue?.resolutionStatus === RESOLUTION_STATUS.RESPONSE_SENT,
    message: payload.message || null,
    detail,
  };
};

export const closeCustomerIssue = async (id, note) =>
  normalizeIssueDetail(
    unwrap(await api.post(`${ISSUES_URL}/${id}/close`, { note: note && note.trim() ? note.trim() : null })) || {}
  );

/* ------------------------------------------------------------------ */
/* Counts                                                              */
/* ------------------------------------------------------------------ */

/**
 * Counts a list by key — only when the list is complete. The backend returns
 * at most LIST_LIMIT rows and has no count endpoint for these values, so a
 * full page means the counts would be a lower bound: { complete:false }.
 */
export const countBy = (rows, keyFn) => {
  const complete = rows.length < LIST_LIMIT;
  const counts = {};
  for (const row of rows) {
    const key = keyFn(row);
    if (key) counts[key] = (counts[key] || 0) + 1;
  }
  return { complete, counts, total: rows.length };
};

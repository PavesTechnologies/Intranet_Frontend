import api from "../../../api/axiosInstance";
import { AR_BASE_URL, arr, clean, toNumberOrNull, unwrap } from "./incomingEmailService";
import { normalizePaged } from "./paymentPromiseService";
import { newIdempotencyKey } from "./paymentTrackingService";

/**
 * Payment Reminder Management (AR backend).
 *
 * Contracts: controller/collections/PaymentReminderController.java and
 * dto/collections/ReminderDtos.java. Every status, eligibility decision,
 * outstanding amount, stage and escalation state is the backend's — this
 * module only displays it. SENT means the mail provider accepted the email;
 * inbox delivery is never confirmed (deliveryStatus is always UNKNOWN).
 */

const URL = `${AR_BASE_URL}/api/v1/receivables/payment-reminders`;

/* ------------------------------------------------------------------ */
/* Enums and labels (ReminderEnums)                                    */
/* ------------------------------------------------------------------ */

export const REMINDER_STATUS = Object.freeze({
  PENDING: "PENDING",
  SENDING: "SENDING",
  SENT: "SENT",
  SIMULATED: "SIMULATED",
  FAILED: "FAILED",
  CANCELLED: "CANCELLED",
  SKIPPED: "SKIPPED",
});
export const REMINDER_STAGE = Object.freeze({ BEFORE_DUE: "BEFORE_DUE", DUE_TODAY: "DUE_TODAY", OVERDUE: "OVERDUE" });
/** Backend EscalationStatus: OPEN → ACKNOWLEDGED → RESOLVED. */
export const ESCALATION_STATUS = Object.freeze({ OPEN: "OPEN", ACKNOWLEDGED: "ACKNOWLEDGED", RESOLVED: "RESOLVED" });

/** Only these can be overridden with a reason (PaymentReminderService.OVERRIDABLE). */
export const OVERRIDABLE_REASONS = ["COMMITMENT_ACTIVE", "TOO_SOON"];
export const isOverridable = (reason) => OVERRIDABLE_REASONS.includes(reason);

/** A PENDING or FAILED reminder can be sent, rescheduled or cancelled. */
export const isActionableReminder = (status) => status === REMINDER_STATUS.PENDING || status === REMINDER_STATUS.FAILED;

const LABELS = {
  PENDING: "Scheduled",
  SENDING: "Sending (outcome unknown)",
  SENT: "Sent",
  SIMULATED: "Simulated — not sent",
  FAILED: "Failed",
  CANCELLED: "Cancelled",
  SKIPPED: "Skipped",
  BEFORE_DUE: "Before due",
  DUE_TODAY: "Due today",
  OVERDUE: "Overdue",
  AUTOMATIC: "Automatic",
  MANUAL: "Manual",
  OPEN: "Open",
  ACKNOWLEDGED: "Acknowledged",
  RESOLVED: "Resolved",
};
export const reminderLabel = (v) => (v ? LABELS[v] || String(v).replace(/_/g, " ").toLowerCase().replace(/^\w/, (c) => c.toUpperCase()) : "—");

const TONES = {
  PENDING: "info",
  SENDING: "warning",
  SENT: "success",
  SIMULATED: "neutral",
  FAILED: "danger",
  CANCELLED: "neutral",
  SKIPPED: "warning",
  BEFORE_DUE: "info",
  DUE_TODAY: "warning",
  OVERDUE: "danger",
  OPEN: "danger",
  ACKNOWLEDGED: "warning",
  RESOLVED: "success",
};
export const reminderTone = (v) => TONES[v] || "neutral";

/** IneligibleReason → why no reminder can be sent now. */
const INELIGIBLE = {
  INVOICE_NOT_SENT: "The invoice has not been sent to the customer.",
  NO_DUE_DATE: "The invoice has no due date.",
  FULLY_PAID: "The invoice is fully paid.",
  COMMITMENT_ACTIVE: "Paused: the customer has an active payment commitment.",
  MAX_REMINDERS_REACHED: "The maximum number of reminders for this invoice has been reached.",
  TOO_SOON: "The minimum interval since the last reminder has not passed.",
  NO_RECIPIENT: "The customer has no valid registered email address.",
  TDS_CLAIM_UNDER_REVIEW: "Held for Finance review: everything still owed is a customer TDS claim (with evidence) awaiting Finance acceptance.",
};
export const ineligibleLabel = (reason) => (reason ? INELIGIBLE[reason] || String(reason).replace(/_/g, " ") : null);

/** Short reminder-status text for tables (the full sentence is ineligibleLabel). */
const INELIGIBLE_SHORT = {
  INVOICE_NOT_SENT: "Invoice not sent",
  NO_DUE_DATE: "No due date",
  FULLY_PAID: "Fully paid",
  COMMITMENT_ACTIVE: "Commitment active",
  MAX_REMINDERS_REACHED: "Maximum reached",
  TOO_SOON: "Too soon",
  NO_RECIPIENT: "No recipient",
  TDS_CLAIM_UNDER_REVIEW: "Held for Finance Review",
};
export const ineligibleShortLabel = (reason) => (reason ? INELIGIBLE_SHORT[reason] || String(reason).replace(/_/g, " ") : null);

const EVENTS = {
  POLICY_UPDATED: "Policy updated",
  SCHEDULED: "Reminder scheduled",
  RESCHEDULED: "Reminder rescheduled",
  CANCELLED: "Reminder cancelled",
  SEND_REQUESTED: "Send requested",
  SENT: "Reminder sent",
  SEND_FAILED: "Send failed",
  SKIPPED: "Reminder skipped",
  ESCALATED: "Escalated",
  ESCALATION_ASSIGNED: "Escalation assigned",
  ESCALATION_ACKNOWLEDGED: "Escalation acknowledged",
  ESCALATION_RESOLVED: "Escalation resolved",
};
export const reminderEventLabel = (t) => EVENTS[t] || reminderLabel(t);

/** What a send result means — never a false "sent". */
export const reminderOutcome = (r) => {
  switch (r?.status) {
    case REMINDER_STATUS.SENT:
      return { tone: "success", text: "Reminder sent — accepted by the mail provider. Delivery to the customer's inbox is not confirmed." };
    case REMINDER_STATUS.SIMULATED:
      return { tone: "info", text: "Reminder delivery simulated (local demo) — nothing was sent to the customer." };
    case REMINDER_STATUS.FAILED:
      return { tone: "error", text: `The reminder could not be sent${r.failureReason ? `: ${r.failureReason}` : "."}` };
    case REMINDER_STATUS.SKIPPED:
      return { tone: "warning", text: `The reminder was not sent: ${ineligibleLabel(r.skipReason) || "the invoice is no longer eligible."}` };
    case REMINDER_STATUS.PENDING:
      return { tone: "success", text: `Reminder scheduled for ${r.scheduledDate || "the selected date"}.` };
    case REMINDER_STATUS.CANCELLED:
      return { tone: "info", text: "Reminder cancelled." };
    default:
      return { tone: "warning", text: "The reminder's outcome is not known yet; check its history before sending again." };
  }
};

/* ------------------------------------------------------------------ */
/* Normalizers                                                         */
/* ------------------------------------------------------------------ */

const money = (v) => toNumberOrNull(v);

/**
 * A Java LocalDate → "yyyy-MM-dd", or null when missing or not a real date.
 * The AR backend's @Primary ObjectMapper (cdc/serialization/JacksonConfig) is a
 * plain ObjectMapper, so spring.jackson.serialization.write-dates-as-timestamps
 * does not apply and LocalDate arrives as [yyyy, M, d]; ISO strings ("2026-12-10",
 * "2026-12-10T00:00:00") are accepted too. Never shifted through UTC.
 */
export const toLocalDate = (v) => {
  let parts = null;
  if (Array.isArray(v)) parts = v.slice(0, 3);
  else if (typeof v === "string") {
    const t = v.trim();
    const m = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/) || t.match(/^(\d{4}),\s*(\d{1,2}),\s*(\d{1,2})/);
    if (m) parts = [m[1], m[2], m[3]];
  }
  if (!parts || parts.length < 3) return null;
  const [y, mo, d] = parts.map(Number);
  if (![y, mo, d].every(Number.isInteger)) return null;
  const date = new Date(y, mo - 1, d);
  if (date.getFullYear() !== y || date.getMonth() !== mo - 1 || date.getDate() !== d) return null;
  return `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
};

export const normalizeTemplate = (t = {}) => ({ subject: t?.subject || "", body: t?.body || "" });

export const normalizePolicy = (p = {}) => ({
  saved: Boolean(p.saved),
  automaticEnabled: Boolean(p.automaticEnabled),
  reminderOffsetsDays: arr(p.reminderOffsetsDays).map(Number),
  minIntervalDays: toNumberOrNull(p.minIntervalDays),
  maxRemindersPerInvoice: toNumberOrNull(p.maxRemindersPerInvoice),
  maxSendAttempts: toNumberOrNull(p.maxSendAttempts),
  pauseWhileCommitmentActive: Boolean(p.pauseWhileCommitmentActive),
  escalationEnabled: Boolean(p.escalationEnabled),
  escalationDaysOverdue: toNumberOrNull(p.escalationDaysOverdue),
  escalationAssigneeUserId: p.escalationAssigneeUserId ?? null,
  escalationAssigneeName: p.escalationAssigneeName || null,
  upcoming: normalizeTemplate(p.upcoming),
  dueToday: normalizeTemplate(p.dueToday),
  overdue: normalizeTemplate(p.overdue),
  placeholders: arr(p.placeholders),
  updatedBy: p.updatedBy || null,
  updatedAt: p.updatedAt || null,
});

export const normalizeReminder = (r = {}) => ({
  reminderId: r.reminderId ?? null,
  invoiceId: r.invoiceId ?? null,
  invoiceNumber: r.invoiceNumber || null,
  customerId: r.customerId ?? null,
  customerName: r.customerName || null,
  trigger: r.trigger || null,
  stage: r.stage || null,
  offsetDays: r.offsetDays ?? null,
  status: r.status || null,
  scheduledDate: toLocalDate(r.scheduledDate),
  dueDate: r.dueDate || null,
  recipient: r.recipient || null,
  subject: r.subject || null,
  body: typeof r.body === "string" ? r.body : "",
  currency: r.currency || null,
  outstandingAtSend: money(r.outstandingAtSend),
  messageId: r.messageId || null,
  attempts: toNumberOrNull(r.attempts) ?? 0,
  lastAttemptAt: r.lastAttemptAt || null,
  sentAt: r.sentAt || null,
  deliveryStatus: r.deliveryStatus || null,
  failureReason: r.failureReason || null,
  skipReason: r.skipReason || null,
  overrideReason: r.overrideReason || null,
  cancelledAt: r.cancelledAt || null,
  cancelledBy: r.cancelledBy || null,
  cancelReason: r.cancelReason || null,
  createdBy: r.createdBy || null,
  createdAt: r.createdAt || null,
});

export const normalizeEligibleInvoice = (i = {}) => ({
  invoiceId: i.invoiceId ?? null,
  invoiceNumber: i.invoiceNumber || null,
  customerId: i.customerId ?? null,
  customerName: i.customerName || null,
  recipient: i.recipient || null,
  currency: i.currency || null,
  invoiceAmount: money(i.invoiceAmount),
  // outstandingAmount stays the accounting outstanding; tdsClaimUnderReview (evidenced TDS claims awaiting Finance
  // acceptance) is excluded from what a reminder asks for: remindableAmount. Both null when the backend predates them.
  outstandingAmount: money(i.outstandingAmount),
  tdsClaimUnderReview: money(i.tdsClaimUnderReview),
  remindableAmount: money(i.remindableAmount),
  paymentStatus: i.paymentStatus || null,
  invoiceDate: i.invoiceDate || null,
  dueDate: i.dueDate || null,
  daysOverdue: toNumberOrNull(i.daysOverdue),
  stage: i.stage || null,
  currentRuleOffsetDays: i.currentRuleOffsetDays ?? null,
  eligible: i.eligible === true,
  ineligibleReason: i.ineligibleReason || null,
  remindersSent: toNumberOrNull(i.remindersSent) ?? 0,
  lastReminderAt: i.lastReminderAt || null,
  nextReminderDate: i.nextReminderDate || null,
  commitmentStatus: i.commitmentStatus || null,
  commitmentNextDate: i.commitmentNextDate || null,
  escalationStatus: i.escalationStatus || null,
});

export const normalizeEscalation = (e = {}) => ({
  escalationId: e.escalationId ?? null,
  invoiceId: e.invoiceId ?? null,
  invoiceNumber: e.invoiceNumber || null,
  customerId: e.customerId ?? null,
  customerName: e.customerName || null,
  status: e.status || null,
  automatic: Boolean(e.automatic),
  reason: e.reason || null,
  daysOverdue: toNumberOrNull(e.daysOverdue),
  outstandingAmount: money(e.outstandingAmount),
  currency: e.currency || null,
  remindersSent: toNumberOrNull(e.remindersSent) ?? 0,
  assignedToUserId: e.assignedToUserId ?? null,
  assignedToName: e.assignedToName || null,
  escalatedAt: e.escalatedAt || null,
  escalatedBy: e.escalatedBy || null,
  acknowledgedAt: e.acknowledgedAt || null,
  acknowledgedBy: e.acknowledgedBy || null,
  resolvedAt: e.resolvedAt || null,
  resolvedBy: e.resolvedBy || null,
  resolutionNote: e.resolutionNote || null,
});

export const normalizeReminderEvent = (e = {}) => ({
  eventType: e.eventType || null,
  reminderId: e.reminderId ?? null,
  escalationId: e.escalationId ?? null,
  note: e.note || null,
  actorName: e.actorName || null,
  occurredAt: e.occurredAt || null,
});

export const normalizeInvoiceHistory = (h = {}) => ({
  current: h.current ? normalizeEligibleInvoice(h.current) : null,
  reminders: arr(h.reminders).map(normalizeReminder),
  escalations: arr(h.escalations).map(normalizeEscalation),
  history: arr(h.history).map(normalizeReminderEvent),
});

export const normalizeSummary = (s = {}) => {
  const n = (v) => toNumberOrNull(v) ?? 0;
  return {
    asOfDate: s.asOfDate || null,
    automaticEnabled: Boolean(s.automaticEnabled),
    outstandingInvoices: n(s.outstandingInvoices),
    eligibleNow: n(s.eligibleNow),
    suppressedByCommitment: n(s.suppressedByCommitment),
    pendingDue: n(s.pendingDue),
    pendingUpcoming: n(s.pendingUpcoming),
    sentLast30Days: n(s.sentLast30Days),
    failed: n(s.failed),
    cancelled: n(s.cancelled),
    skipped: n(s.skipped),
    escalationsOpen: n(s.escalationsOpen),
    escalationsAcknowledged: n(s.escalationsAcknowledged),
    eligibleByStage: s.eligibleByStage && typeof s.eligibleByStage === "object" ? s.eligibleByStage : {},
  };
};

/**
 * ReminderDtos.CalendarItem — one reminder placed on its scheduledDate (a date,
 * no time of day). Field names are the backend's: status, trigger, attempts,
 * recipient (only known once a send was attempted). outstandingAmount is the
 * invoice's current balance; outstandingAtSend the balance quoted in the email.
 * The can* flags reflect the reminder's state only — the action endpoints
 * re-check permissions and eligibility.
 */
export const normalizeCalendarItem = (c = {}) => ({
  reminderId: c.reminderId ?? null,
  invoiceId: c.invoiceId ?? null,
  invoiceNumber: c.invoiceNumber || null,
  customerId: c.customerId ?? null,
  customerName: c.customerName || null,
  recipient: c.recipient || null,
  outstandingAmount: money(c.outstandingAmount),
  outstandingAtSend: money(c.outstandingAtSend),
  currency: c.currency || null,
  // The calendar places events by this value: missing / invalid stays null (reported by the page, never defaulted to today).
  scheduledDate: toLocalDate(c.scheduledDate),
  dueDate: toLocalDate(c.dueDate),
  sentAt: c.sentAt || null,
  lastAttemptAt: c.lastAttemptAt || null,
  status: c.status || null,
  deliveryStatus: c.deliveryStatus || null,
  stage: c.stage || null,
  trigger: c.trigger || null,
  offsetDays: c.offsetDays ?? null,
  attempts: toNumberOrNull(c.attempts) ?? 0,
  maxAttempts: toNumberOrNull(c.maxAttempts),
  failureReason: c.failureReason || null,
  skipReason: c.skipReason || null,
  cancelledAt: c.cancelledAt || null,
  cancelReason: c.cancelReason || null,
  escalationId: c.escalationId ?? null,
  escalationStatus: c.escalationStatus || null,
  promiseToPayStatus: c.promiseToPayStatus || null,
  promiseNextDate: toLocalDate(c.promiseNextDate),
  paused: c.paused === true,
  pauseReason: c.pauseReason || null,
  canReschedule: c.canReschedule === true,
  canCancel: c.canCancel === true,
  canSend: c.canSend === true,
  sendRequiresOverride: c.sendRequiresOverride === true,
});

/** ReminderDtos.CalendarSummary — counts by persisted status for the range (escalated = raised in the range). */
export const normalizeCalendarSummary = (s = {}) => {
  const n = (v) => toNumberOrNull(v) ?? 0;
  return {
    startDate: s.startDate || null,
    endDate: s.endDate || null,
    customerId: s.customerId ?? null,
    total: n(s.total),
    scheduled: n(s.scheduled),
    sending: n(s.sending),
    sent: n(s.sent),
    simulated: n(s.simulated),
    failed: n(s.failed),
    skipped: n(s.skipped),
    cancelled: n(s.cancelled),
    paused: n(s.paused),
    escalated: n(s.escalated),
  };
};

/* ------------------------------------------------------------------ */
/* Policy validation (mirrors PolicyRequest constraints)                */
/* ------------------------------------------------------------------ */

export const POLICY_LIMITS = Object.freeze({
  offset: [-90, 365],
  offsetsMax: 20,
  minIntervalDays: [0, 90],
  maxRemindersPerInvoice: [1, 50],
  maxSendAttempts: [1, 10],
  escalationDaysOverdue: [1, 365],
  subjectMax: 255,
  bodyMax: 20000,
  assigneeNameMax: 100,
});

const PLACEHOLDER = /\{\{\s*([A-Za-z]+)\s*}}/g;

/** "-7, 0, 3" → [-7, 0, 3]; null when any entry is not a whole number. */
export const parseOffsets = (text) => {
  const parts = String(text || "").split(",").map((p) => p.trim()).filter(Boolean);
  if (!parts.every((p) => /^-?\d+$/.test(p))) return null;
  return parts.map(Number);
};

/** form → { field: message }. Placeholders must be among the backend's list. */
export const validatePolicyForm = (form, placeholders = []) => {
  const errors = {};
  const offsets = parseOffsets(form.offsetsText);
  const [lo, hi] = POLICY_LIMITS.offset;
  if (!offsets || offsets.length === 0) errors.offsetsText = "Enter at least one whole number of days, separated by commas.";
  else if (offsets.length > POLICY_LIMITS.offsetsMax) errors.offsetsText = `At most ${POLICY_LIMITS.offsetsMax} reminder points.`;
  else if (offsets.some((o) => o < lo || o > hi)) errors.offsetsText = `Each offset must be between ${lo} and ${hi}.`;
  else if (new Set(offsets).size !== offsets.length) errors.offsetsText = "Each reminder offset may appear only once.";

  const range = (key, label) => {
    const [min, max] = POLICY_LIMITS[key];
    const v = String(form[key] ?? "").trim();
    if (!/^\d+$/.test(v) || Number(v) < min || Number(v) > max) errors[key] = `${label} must be a whole number from ${min} to ${max}.`;
  };
  range("minIntervalDays", "Minimum interval");
  range("maxRemindersPerInvoice", "Maximum reminders");
  range("maxSendAttempts", "Maximum send attempts");
  range("escalationDaysOverdue", "Escalation threshold");

  const idText = String(form.escalationAssigneeUserId ?? "").trim();
  if (idText && (!/^\d+$/.test(idText) || Number(idText) <= 0)) errors.escalationAssigneeUserId = "Enter a positive user ID.";
  if (idText && !String(form.escalationAssigneeName || "").trim()) errors.escalationAssigneeName = "Enter the assignee's name.";
  if (String(form.escalationAssigneeName || "").length > POLICY_LIMITS.assigneeNameMax)
    errors.escalationAssigneeName = `At most ${POLICY_LIMITS.assigneeNameMax} characters.`;

  const allowed = new Set(placeholders);
  for (const key of ["upcoming", "dueToday", "overdue"]) {
    const t = form[key] || {};
    const subject = String(t.subject || "");
    const body = String(t.body || "");
    if (!subject.trim()) errors[`${key}.subject`] = "The subject is required.";
    else if (/[\r\n]/.test(subject)) errors[`${key}.subject`] = "The subject must be a single line of text.";
    else if (subject.length > POLICY_LIMITS.subjectMax) errors[`${key}.subject`] = `At most ${POLICY_LIMITS.subjectMax} characters.`;
    if (!body.trim()) errors[`${key}.body`] = "The message is required.";
    else if (body.length > POLICY_LIMITS.bodyMax) errors[`${key}.body`] = `At most ${POLICY_LIMITS.bodyMax} characters.`;
    if (allowed.size) {
      const unknown = new Set();
      for (const text of [subject, body]) for (const m of text.matchAll(PLACEHOLDER)) if (!allowed.has(m[1])) unknown.add(m[1]);
      if (unknown.size) errors[`${key}.body`] = `Unknown placeholder(s): ${[...unknown].join(", ")}.`;
    }
  }
  return errors;
};

export const policyToForm = (p) => ({
  automaticEnabled: p.automaticEnabled,
  offsetsText: p.reminderOffsetsDays.join(", "),
  minIntervalDays: String(p.minIntervalDays ?? ""),
  maxRemindersPerInvoice: String(p.maxRemindersPerInvoice ?? ""),
  maxSendAttempts: String(p.maxSendAttempts ?? ""),
  pauseWhileCommitmentActive: p.pauseWhileCommitmentActive,
  escalationEnabled: p.escalationEnabled,
  escalationDaysOverdue: String(p.escalationDaysOverdue ?? ""),
  escalationAssigneeUserId: p.escalationAssigneeUserId != null ? String(p.escalationAssigneeUserId) : "",
  escalationAssigneeName: p.escalationAssigneeName || "",
  upcoming: { ...p.upcoming },
  dueToday: { ...p.dueToday },
  overdue: { ...p.overdue },
});

/** form → PolicyRequest (the whole policy, replaced at once). */
export const buildPolicyRequest = (form) => {
  const idText = String(form.escalationAssigneeUserId || "").trim();
  const tpl = (t) => ({ subject: String(t.subject || "").trim(), body: String(t.body || "") });
  return {
    automaticEnabled: Boolean(form.automaticEnabled),
    reminderOffsetsDays: parseOffsets(form.offsetsText) || [],
    minIntervalDays: Number(form.minIntervalDays),
    maxRemindersPerInvoice: Number(form.maxRemindersPerInvoice),
    maxSendAttempts: Number(form.maxSendAttempts),
    pauseWhileCommitmentActive: Boolean(form.pauseWhileCommitmentActive),
    escalationEnabled: Boolean(form.escalationEnabled),
    escalationDaysOverdue: Number(form.escalationDaysOverdue),
    escalationAssigneeUserId: idText ? Number(idText) : null,
    escalationAssigneeName: idText ? String(form.escalationAssigneeName || "").trim() : null,
    upcoming: tpl(form.upcoming),
    dueToday: tpl(form.dueToday),
    overdue: tpl(form.overdue),
  };
};

export const newReminderKey = () => newIdempotencyKey();

/* ------------------------------------------------------------------ */
/* API                                                                 */
/* ------------------------------------------------------------------ */

const opt = (signal) => (signal ? { signal } : undefined);

export const getReminderPolicy = async ({ signal } = {}) => normalizePolicy(unwrap(await api.get(`${URL}/policy`, opt(signal))) || {});

export const updateReminderPolicy = async (request) => normalizePolicy(unwrap(await api.put(`${URL}/policy`, request)) || {});

export const getReminderSummary = async ({ signal } = {}) => normalizeSummary(unwrap(await api.get(`${URL}/summary`, opt(signal))) || {});

export const listEligibleInvoices = async ({ customerId, stage, eligibleOnly, page = 0, size = 20 } = {}, { signal } = {}) =>
  normalizePaged(
    unwrap(await api.get(`${URL}/eligible-invoices`, { params: clean({ customerId, stage, eligibleOnly, page, size }), signal })),
    normalizeEligibleInvoice
  );

export const getInvoiceReminders = async (invoiceId, { signal } = {}) =>
  normalizeInvoiceHistory(unwrap(await api.get(`${URL}/invoices/${invoiceId}`, opt(signal))) || {});

export const listReminders = async ({ status, customerId, invoiceId, fromDate, toDate, page = 0, size = 20 } = {}, { signal } = {}) =>
  normalizePaged(
    unwrap(await api.get(URL, { params: clean({ status, customerId, invoiceId, fromDate, toDate, page, size }), signal })),
    normalizeReminder
  );

/* Calendar (read only) — GET /calendar and /calendar/summary. */

/** Backend limits: page size ≤ 200 (checkPage), range ≤ 366 days (MAX_CALENDAR_DAYS). */
export const CALENDAR_PAGE_SIZE = 200;
export const CALENDAR_MAX_DAYS = 366;
/** Pages read for one visible range before the calendar reports itself as partial. */
export const CALENDAR_MAX_PAGES = 5;
export const CALENDAR_SORT = "scheduledDate,asc";

/** One page of GET /calendar (startDate and endDate are required, ISO yyyy-MM-dd, inclusive). */
export const getReminderCalendarPage = async (
  { startDate, endDate, customerId, invoiceId, status, page = 0, size = CALENDAR_PAGE_SIZE, sort = CALENDAR_SORT } = {},
  { signal } = {}
) =>
  normalizePaged(
    unwrap(await api.get(`${URL}/calendar`, { params: clean({ startDate, endDate, customerId, invoiceId, status, page, size, sort }), signal })),
    normalizeCalendarItem
  );

/**
 * Every reminder of the range, page by page (the backend's paging, sorted by
 * scheduledDate). Stops after CALENDAR_MAX_PAGES and reports `truncated`.
 * → { items, totalElements, truncated }.
 */
export const getReminderCalendar = async (filters = {}, { signal } = {}) => {
  const items = [];
  let pageNo = 0;
  let totalElements = 0;
  let totalPages = 0;
  do {
    const p = await getReminderCalendarPage({ ...filters, page: pageNo, size: CALENDAR_PAGE_SIZE }, { signal });
    items.push(...p.content);
    totalElements = p.totalElements;
    totalPages = p.totalPages;
    pageNo += 1;
  } while (pageNo < totalPages && pageNo < CALENDAR_MAX_PAGES);
  return { items, totalElements, truncated: items.length < totalElements };
};

export const getReminderCalendarSummary = async ({ startDate, endDate, customerId } = {}, { signal } = {}) =>
  normalizeCalendarSummary(unwrap(await api.get(`${URL}/calendar/summary`, { params: clean({ startDate, endDate, customerId }), signal })) || {});

/** POST /schedule — ScheduleRequest (template text when subject/body are omitted). */
export const scheduleReminder = async ({ invoiceId, scheduledDate, idempotencyKey }) =>
  normalizeReminder(unwrap(await api.post(`${URL}/schedule`, { invoiceId, scheduledDate, subject: null, body: null, idempotencyKey })) || {});

/** POST /send — SendRequest. 200 for SENT / SIMULATED / FAILED / SKIPPED: the outcome is in status. */
export const sendReminderNow = async ({ invoiceId, overrideReason, idempotencyKey }) =>
  normalizeReminder(
    unwrap(
      await api.post(`${URL}/send`, {
        invoiceId,
        subject: null,
        body: null,
        overrideReason: overrideReason && overrideReason.trim() ? overrideReason.trim() : null,
        idempotencyKey,
      })
    ) || {}
  );

/** POST /{id}/send — sends (or retries) a PENDING or FAILED reminder; overrideReason is a query parameter. */
export const sendExistingReminder = async (reminderId, overrideReason) =>
  normalizeReminder(
    unwrap(
      await api.post(`${URL}/${reminderId}/send`, null, {
        params: clean({ overrideReason: overrideReason && overrideReason.trim() ? overrideReason.trim() : null }),
      })
    ) || {}
  );

export const rescheduleReminder = async (reminderId, { scheduledDate, reason }) =>
  normalizeReminder(unwrap(await api.put(`${URL}/${reminderId}/reschedule`, { scheduledDate, reason: String(reason || "").trim() })) || {});

export const cancelReminder = async (reminderId, reason) =>
  normalizeReminder(unwrap(await api.post(`${URL}/${reminderId}/cancel`, { reason: String(reason || "").trim() })) || {});

export const listEscalations = async ({ status, customerId, assignedTo, page = 0, size = 20 } = {}, { signal } = {}) =>
  normalizePaged(
    unwrap(await api.get(`${URL}/escalations`, { params: clean({ status, customerId, assignedTo, page, size }), signal })),
    normalizeEscalation
  );

export const raiseEscalation = async ({ invoiceId, reason, assigneeUserId, assigneeName }) =>
  normalizeEscalation(
    unwrap(
      await api.post(`${URL}/escalations`, {
        invoiceId,
        reason: String(reason || "").trim(),
        assigneeUserId: assigneeUserId ?? null,
        assigneeName: assigneeUserId != null ? assigneeName : null,
      })
    ) || {}
  );

export const assignEscalation = async (escalationId, { assigneeUserId, assigneeName, note }) =>
  normalizeEscalation(
    unwrap(
      await api.post(`${URL}/escalations/${escalationId}/assign`, {
        assigneeUserId,
        assigneeName: String(assigneeName || "").trim(),
        note: note && note.trim() ? note.trim() : null,
      })
    ) || {}
  );

export const acknowledgeEscalation = async (escalationId) =>
  normalizeEscalation(unwrap(await api.post(`${URL}/escalations/${escalationId}/acknowledge`)) || {});

export const resolveEscalation = async (escalationId, resolutionNote) =>
  normalizeEscalation(unwrap(await api.post(`${URL}/escalations/${escalationId}/resolve`, { resolutionNote: String(resolutionNote || "").trim() })) || {});

/** POST /run — Finance Manager: one scheduler run now. */
export const runReminderJob = async () => {
  const r = unwrap(await api.post(`${URL}/run`)) || {};
  const n = (v) => toNumberOrNull(v) ?? 0;
  return {
    scheduled: n(r.scheduled),
    sent: n(r.sent),
    failed: n(r.failed),
    skipped: n(r.skipped),
    escalated: n(r.escalated),
    escalationsResolved: n(r.escalationsResolved),
    notClaimed: n(r.notClaimed),
  };
};

import { useCallback, useEffect, useRef, useState } from "react";
import { Link, NavLink } from "react-router-dom";
import { BellRing, History, Send, CalendarPlus, CalendarClock, AlertTriangle, ShieldAlert, Mail, RotateCcw, XCircle, ChevronDown } from "lucide-react";

import Button from "../../../../components/Button/Button";
import ARTable from "../common/ARTable";
import { Dialog, FieldError, inputClass, Timeline } from "../payments/PaymentUI";
import { Field, Section, StatusPill, ErrorBanner, SkeletonRows } from "../inbox/InboxUI";
import useInboxRoles from "../inbox/useInboxRoles";
import { PromiseStatusPill, PROMISE_PATHS } from "../collections/PromiseUI";
import { formatCurrency, formatDisplayDate, formatDisplayDateTime } from "../../utils/format";
import { getErrorMessage } from "../../services/incomingEmailService";
import {
  ESCALATION_STATUS,
  REMINDER_STATUS,
  cancelReminder,
  getInvoiceReminders,
  ineligibleLabel,
  isActionableReminder,
  isOverridable,
  newReminderKey,
  raiseEscalation,
  reminderEventLabel,
  reminderLabel,
  reminderOutcome,
  reminderTone,
  rescheduleReminder,
  scheduleReminder,
  sendExistingReminder,
  sendReminderNow,
} from "../../services/paymentReminderService";

const AR = "/account-receivable";
export const REMINDER_PATHS = {
  dashboard: `${AR}/payment-reminders`,
  invoices: `${AR}/payment-reminders/invoices`,
  invoice: (invoiceId) => `${AR}/payment-reminders/invoices/${invoiceId}`,
  escalations: `${AR}/payment-reminders/escalations`,
  policy: `${AR}/payment-reminders/policy`,
  calendar: `${AR}/payment-reminders/calendar`,
  invoiceDetail: (invoiceId) => `${AR}/invoices/${invoiceId}`,
};

/** Finance Executive and Manager act on reminders; policy, escalation actions and the manual run are Manager-only. */
export function useReminderRoles() {
  const r = useInboxRoles();
  return { ...r, canRemind: r.isFinance, canManage: r.isManager };
}

export const todayIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

export const moneyText = (amount, currency) => (amount === null || amount === undefined ? "—" : formatCurrency(amount, currency || "INR"));

export function ReminderPill({ value }) {
  return <StatusPill value={value} text={value ? reminderLabel(value) : undefined} tone={reminderTone(value)} />;
}

export function ReminderTabs() {
  const { isManager } = useInboxRoles();
  const tabs = [
    { to: REMINDER_PATHS.dashboard, label: "Dashboard", end: true },
    { to: REMINDER_PATHS.invoices, label: "Invoices", end: true },
    { to: REMINDER_PATHS.calendar, label: "Calendar", end: true },
    { to: REMINDER_PATHS.escalations, label: "Escalations", end: true },
    { to: REMINDER_PATHS.policy, label: isManager ? "Policy & Templates" : "Policy", end: true },
  ];
  return (
    <nav aria-label="Payment reminders" className="flex gap-1 overflow-x-auto border-b border-slate-200">
      {tabs.map((t) => (
        <NavLink
          key={t.to}
          to={t.to}
          end={t.end}
          className={({ isActive }) =>
            `whitespace-nowrap border-b-2 px-3 py-2 text-sm font-medium ${
              isActive ? "border-[#0A0082] text-[#0A0082]" : "border-transparent text-slate-500 hover:text-slate-800"
            }`
          }
        >
          {t.label}
        </NavLink>
      ))}
    </nav>
  );
}

/** Eligibility as the backend reported it, with the commitment that pauses reminders. */
export function EligibilityNote({ invoice }) {
  if (!invoice) return null;
  if (invoice.eligible) return <span className="text-xs font-semibold text-emerald-700">Eligible for a reminder now</span>;
  return (
    <span className={`text-xs ${isOverridable(invoice.ineligibleReason) ? "text-amber-700" : "text-slate-600"}`}>
      {ineligibleLabel(invoice.ineligibleReason) || "Not eligible now."}
      {invoice.ineligibleReason === "COMMITMENT_ACTIVE" && invoice.commitmentNextDate && (
        <> Next promised date {formatDisplayDate(invoice.commitmentNextDate)}.</>
      )}
    </span>
  );
}

function OutcomeBanner({ result }) {
  if (!result) return null;
  const o = reminderOutcome(result);
  const cls =
    o.tone === "error" ? "border-red-200 bg-red-50 text-red-800" : o.tone === "success" ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-amber-200 bg-amber-50 text-amber-800";
  return (
    <div role="alert" className={`rounded-lg border p-3 text-sm ${cls}`}>
      {o.text}
    </div>
  );
}

function InvoiceFacts({ invoice }) {
  return (
    <dl className="grid grid-cols-2 gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3">
      <Field label="Invoice">{invoice.invoiceNumber}</Field>
      <Field label="Customer">{invoice.customerName}</Field>
      <Field label="Recipient">{invoice.recipient || "— (no registered email)"}</Field>
      <Field label="Reminder stage">{reminderLabel(invoice.stage)}</Field>
      <Field label="Accounting outstanding">{moneyText(invoice.outstandingAmount, invoice.currency)}</Field>
      <Field label="Due date">{formatDisplayDate(invoice.dueDate)}</Field>
      {invoice.tdsClaimUnderReview > 0 && (
        <>
          <Field label="TDS claim under Finance review">{moneyText(invoice.tdsClaimUnderReview, invoice.currency)}</Field>
          <Field label="Amount the reminder asks for">
            <strong data-testid="remindable-amount">{moneyText(invoice.remindableAmount, invoice.currency)}</strong>
          </Field>
          <p className="col-span-2 text-[11px] text-slate-500">
            The email asks for the remindable amount and names the excluded TDS claim (backend template: {"{{outstandingAmount}}"} and {"{{tdsClaimUnderReview}}"}).
          </p>
        </>
      )}
      <Field label="Payment commitment">{invoice.commitmentStatus ? <PromiseStatusPill value={invoice.commitmentStatus} /> : "None"}</Field>
      <Field label="Eligibility">
        <EligibilityNote invoice={invoice} />
      </Field>
    </dl>
  );
}

/** Shared guard: one request at a time. */
function useBusy() {
  const ref = useRef(false);
  const [busy, setBusy] = useState(false);
  const run = useCallback(async (fn) => {
    if (ref.current) return undefined;
    ref.current = true;
    setBusy(true);
    try {
      return await fn();
    } finally {
      ref.current = false;
      setBusy(false);
    }
  }, []);
  return [busy, run];
}

const OVERRIDE_MAX = 500;
const REASON_MAX = 1000;

/**
 * Send a reminder now (POST /send) after confirmation. The backend decides
 * eligibility: an active commitment or the minimum interval can be
 * overridden with a reason; any other reason (fully paid, limit reached, no
 * recipient…) blocks sending and offers no override.
 */
export function SendReminderDialog({ invoice, open, onClose, onDone }) {
  const [override, setOverride] = useState("");
  const [error, setError] = useState(null);
  const [fieldError, setFieldError] = useState(null);
  const [result, setResult] = useState(null);
  const [busy, run] = useBusy();
  const keyRef = useRef(null);

  useEffect(() => {
    if (!open) return;
    keyRef.current = newReminderKey(); // one key per send request opened
    setOverride("");
    setError(null);
    setFieldError(null);
    setResult(null);
  }, [open]);

  if (!invoice) return null;
  const needsOverride = !invoice.eligible && isOverridable(invoice.ineligibleReason);
  const blocked = !invoice.eligible && !needsOverride;
  const done = Boolean(result);

  const submit = () =>
    run(async () => {
      if (needsOverride && !override.trim()) {
        setFieldError("An override reason is required to send while this restriction applies.");
        return;
      }
      setFieldError(null);
      setError(null);
      try {
        const r = await sendReminderNow({ invoiceId: invoice.invoiceId, overrideReason: needsOverride ? override : null, idempotencyKey: keyRef.current });
        setResult(r);
        onDone?.(r);
      } catch (err) {
        setError(getErrorMessage(err, "The reminder could not be sent."));
      }
    });

  return (
    <Dialog
      open={open}
      title="Send payment reminder"
      busy={busy}
      onClose={onClose}
      footer={
        <>
          <Button variant="outline" size="small" onClick={onClose} disabled={busy}>
            {done ? "Close" : "Cancel"}
          </Button>
          {!done && (
            <Button variant="primary" size="small" onClick={submit} loading={busy} loadingText="Sending..." disabled={blocked}>
              <Send className="h-4 w-4" /> {needsOverride ? "Override and Send" : "Confirm and Send"}
            </Button>
          )}
        </>
      }
    >
      <div className="space-y-3">
        <InvoiceFacts invoice={invoice} />
        {blocked && (
          <p role="alert" className="rounded-lg border border-slate-200 bg-slate-100 p-3 text-sm text-slate-700">
            A reminder cannot be sent for this invoice: {ineligibleLabel(invoice.ineligibleReason)} This cannot be overridden.
          </p>
        )}
        {needsOverride && !done && (
          <label className="block">
            <span className="text-xs font-semibold text-slate-600">Override reason (required)</span>
            <textarea aria-label="Override reason" rows={3} maxLength={OVERRIDE_MAX} className={inputClass(fieldError)} value={override} onChange={(e) => setOverride(e.target.value)} />
            <FieldError message={fieldError} />
          </label>
        )}
        {!done && !blocked && (
          <p className="text-xs text-slate-500">
            The reminder uses the policy&apos;s {reminderLabel(invoice.stage).toLowerCase()} template and goes to the customer&apos;s registered email. &quot;Sent&quot; means the mail provider accepted it — inbox delivery is not confirmed.
          </p>
        )}
        {error && <ErrorBanner message={error} />}
        <OutcomeBanner result={result} />
      </div>
    </Dialog>
  );
}

/** Schedule a reminder for a later date (POST /schedule). */
export function ScheduleReminderDialog({ invoice, open, onClose, onDone }) {
  const [date, setDate] = useState("");
  const [error, setError] = useState(null);
  const [fieldError, setFieldError] = useState(null);
  const [busy, run] = useBusy();
  const keyRef = useRef(null);

  useEffect(() => {
    if (!open) return;
    keyRef.current = newReminderKey();
    setDate("");
    setError(null);
    setFieldError(null);
  }, [open]);

  if (!invoice) return null;
  const blocked = !invoice.eligible && !isOverridable(invoice.ineligibleReason);

  const submit = () =>
    run(async () => {
      if (!date) return setFieldError("Choose a date.");
      if (date < todayIso()) return setFieldError("The reminder date cannot be in the past.");
      setFieldError(null);
      setError(null);
      try {
        const r = await scheduleReminder({ invoiceId: invoice.invoiceId, scheduledDate: date, idempotencyKey: keyRef.current });
        onDone?.(r);
        onClose?.();
      } catch (err) {
        setError(getErrorMessage(err, "The reminder could not be scheduled."));
      }
    });

  return (
    <Dialog
      open={open}
      title="Schedule payment reminder"
      busy={busy}
      onClose={onClose}
      footer={
        <>
          <Button variant="outline" size="small" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button variant="primary" size="small" onClick={submit} loading={busy} loadingText="Scheduling..." disabled={blocked}>
            <CalendarPlus className="h-4 w-4" /> Schedule
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <InvoiceFacts invoice={invoice} />
        {blocked ? (
          <p role="alert" className="rounded-lg border border-slate-200 bg-slate-100 p-3 text-sm text-slate-700">
            A reminder cannot be scheduled: {ineligibleLabel(invoice.ineligibleReason)}
          </p>
        ) : (
          <label className="block">
            <span className="text-xs font-semibold text-slate-600">Send on</span>
            <input type="date" aria-label="Send on" min={todayIso()} className={inputClass(fieldError)} value={date} onChange={(e) => setDate(e.target.value)} />
            <FieldError message={fieldError} />
            {invoice.ineligibleReason === "COMMITMENT_ACTIVE" && invoice.commitmentNextDate && (
              <span className="mt-1 block text-xs text-amber-700">A payment commitment is active — choose a date after {formatDisplayDate(invoice.commitmentNextDate)}.</span>
            )}
            <span className="mt-1 block text-xs text-slate-500">The scheduler re-checks eligibility on that date and skips the reminder if the invoice no longer qualifies.</span>
          </label>
        )}
        {error && <ErrorBanner message={error} />}
      </div>
    </Dialog>
  );
}

/**
 * Actions on an existing reminder (PENDING or FAILED only):
 * mode "send" — POST /{id}/send (send now / retry), optional override reason;
 * mode "reschedule" — PUT /{id}/reschedule { scheduledDate, reason };
 * mode "cancel" — POST /{id}/cancel { reason }.
 * overrideRequired: the backend said sending needs an override reason
 * (CalendarItem.sendRequiresOverride) — an empty reason is then blocked.
 */
export function ReminderActionDialog({ reminder, mode, onClose, onDone, overridable = false, overrideRequired = false }) {
  const [date, setDate] = useState(reminder?.scheduledDate || "");
  const [text, setText] = useState("");
  const [error, setError] = useState(null);
  const [fieldError, setFieldError] = useState(null);
  const [result, setResult] = useState(null);
  const [busy, run] = useBusy();
  if (!reminder || !mode) return null;

  const title = { send: reminder.status === REMINDER_STATUS.FAILED ? "Retry reminder" : "Send reminder now", reschedule: "Reschedule reminder", cancel: "Cancel reminder" }[mode];
  const done = Boolean(result);

  const submit = () =>
    run(async () => {
      setError(null);
      if (mode === "reschedule") {
        if (!date || date < todayIso()) return setFieldError("Choose today or a later date.");
        if (!text.trim()) return setFieldError("A reason is required.");
      }
      if (mode === "cancel" && !text.trim()) return setFieldError("A reason is required.");
      if (mode === "send" && overrideRequired && !text.trim()) return setFieldError("An override reason is required to send while this restriction applies.");
      setFieldError(null);
      try {
        let r;
        if (mode === "send") r = await sendExistingReminder(reminder.reminderId, overridable || overrideRequired ? text : null);
        else if (mode === "reschedule") r = await rescheduleReminder(reminder.reminderId, { scheduledDate: date, reason: text });
        else r = await cancelReminder(reminder.reminderId, text);
        onDone?.(r);
        if (mode === "send") setResult(r);
        else onClose?.();
      } catch (err) {
        setError(getErrorMessage(err, "The reminder could not be updated."));
      }
    });

  return (
    <Dialog
      open
      title={title}
      busy={busy}
      onClose={onClose}
      footer={
        <>
          <Button variant="outline" size="small" onClick={onClose} disabled={busy}>
            {done ? "Close" : "Back"}
          </Button>
          {!done && (
            <Button variant={mode === "cancel" ? "danger" : "primary"} size="small" onClick={submit} loading={busy} loadingText="Processing...">
              {mode === "send" ? "Confirm and Send" : mode === "reschedule" ? "Reschedule" : "Cancel Reminder"}
            </Button>
          )}
        </>
      }
    >
      <div className="space-y-3">
        <dl className="grid grid-cols-2 gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3">
          <Field label="Invoice">{reminder.invoiceNumber}</Field>
          <Field label="Status"><ReminderPill value={reminder.status} /></Field>
          <Field label="Recipient">{reminder.recipient || "—"}</Field>
          <Field label="Scheduled">{formatDisplayDate(reminder.scheduledDate)}</Field>
          {reminder.failureReason && <Field label="Last failure" wide>{reminder.failureReason}</Field>}
        </dl>
        {mode === "reschedule" && (
          <label className="block">
            <span className="text-xs font-semibold text-slate-600">New date</span>
            <input type="date" aria-label="New date" min={todayIso()} className={inputClass(false)} value={date} onChange={(e) => setDate(e.target.value)} />
          </label>
        )}
        {(mode !== "send" || overridable || overrideRequired) && !done && (
          <label className="block">
            <span className="text-xs font-semibold text-slate-600">{mode === "send" ? "Override reason (required while the restriction applies)" : "Reason"}</span>
            <textarea aria-label={mode === "send" ? "Override reason" : "Reason"} rows={3} maxLength={mode === "send" ? OVERRIDE_MAX : REASON_MAX} className={inputClass(false)} value={text} onChange={(e) => setText(e.target.value)} />
          </label>
        )}
        <FieldError message={fieldError} />
        {mode === "send" && !done && (
          <p className="text-xs text-slate-500">&quot;Sent&quot; means the mail provider accepted the email — inbox delivery is not confirmed.</p>
        )}
        {error && <ErrorBanner message={error} />}
        <OutcomeBanner result={result} />
      </div>
    </Dialog>
  );
}

/** Raise a manual escalation (any finance role). The backend picks the policy's assignee when none is given. */
export function RaiseEscalationDialog({ invoice, open, onClose, onDone }) {
  const [reason, setReason] = useState("");
  const [error, setError] = useState(null);
  const [fieldError, setFieldError] = useState(null);
  const [busy, run] = useBusy();
  useEffect(() => {
    if (open) {
      setReason("");
      setError(null);
      setFieldError(null);
    }
  }, [open]);
  if (!invoice) return null;
  const submit = () =>
    run(async () => {
      if (!reason.trim()) return setFieldError("A reason is required.");
      setFieldError(null);
      try {
        const e = await raiseEscalation({ invoiceId: invoice.invoiceId, reason });
        onDone?.(e);
        onClose?.();
      } catch (err) {
        setError(getErrorMessage(err, "The invoice could not be escalated."));
      }
    });
  return (
    <Dialog
      open={open}
      title="Escalate invoice"
      busy={busy}
      onClose={onClose}
      footer={
        <>
          <Button variant="outline" size="small" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button variant="danger" size="small" onClick={submit} loading={busy} loadingText="Escalating...">
            <ShieldAlert className="h-4 w-4" /> Escalate
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <InvoiceFacts invoice={invoice} />
        <label className="block">
          <span className="text-xs font-semibold text-slate-600">Reason</span>
          <textarea aria-label="Escalation reason" rows={3} maxLength={REASON_MAX} className={inputClass(fieldError)} value={reason} onChange={(e) => setReason(e.target.value)} />
          <FieldError message={fieldError} />
        </label>
        <p className="text-xs text-slate-500">The escalation goes to the Finance Manager set in the reminder policy.</p>
        {error && <ErrorBanner message={error} />}
      </div>
    </Dialog>
  );
}

/* ------------------------------------------------------------------ */
/* Reminder table                                                       */
/* ------------------------------------------------------------------ */

const HEADERS = ["Invoice", "Customer", "Stage", "Type", "Scheduled", "Sent", "Outstanding at send", "Attempts", "Status", "Actions"];
const COLUMNS = ["invoice", "customer", "stage", "trigger", "scheduled", "sent", "outstanding", "attempts", "status", "actions"];

/** Reminders with actions on PENDING / FAILED rows (only for users who may remind). */
export function ReminderTable({ reminders, loading, emptyMessage, onAction, canAct, hideInvoice = false }) {
  const headers = hideInvoice ? HEADERS.filter((h) => h !== "Invoice" && h !== "Customer") : HEADERS;
  const columns = hideInvoice ? COLUMNS.filter((c) => c !== "invoice" && c !== "customer") : COLUMNS;
  const rows = (reminders || []).map((r) => ({
    invoice: r.invoiceId ? (
      <Link to={REMINDER_PATHS.invoice(r.invoiceId)} className="font-mono font-semibold text-indigo-700 hover:underline">
        {r.invoiceNumber || "Invoice"}
      </Link>
    ) : (
      r.invoiceNumber || "—"
    ),
    customer: r.customerName || "—",
    stage: <ReminderPill value={r.stage} />,
    trigger: reminderLabel(r.trigger),
    scheduled: formatDisplayDate(r.scheduledDate),
    sent: r.sentAt ? formatDisplayDateTime(r.sentAt) : "—",
    outstanding: moneyText(r.outstandingAtSend, r.currency),
    attempts: r.attempts,
    status: (
      <div className="flex flex-col items-center gap-0.5">
        <ReminderPill value={r.status} />
        {r.failureReason && <span className="max-w-[180px] truncate text-[10px] text-red-600" title={r.failureReason}>{r.failureReason}</span>}
        {r.skipReason && <span className="text-[10px] text-amber-700">{ineligibleLabel(r.skipReason)}</span>}
      </div>
    ),
    actions:
      canAct && isActionableReminder(r.status) ? (
        <div className="flex items-center justify-center gap-1">
          {r.status === REMINDER_STATUS.FAILED ? (
            <Button variant="ghost" size="icon" title="Retry sending" aria-label="Retry" onClick={() => onAction(r, "send")}>
              <RotateCcw className="h-4 w-4" />
            </Button>
          ) : (
            <Button variant="ghost" size="icon" title="Send reminder now" aria-label="Send now" onClick={() => onAction(r, "send")}>
              <Send className="h-4 w-4" />
            </Button>
          )}
          <Button variant="ghost" size="icon" title="Reschedule reminder" aria-label="Reschedule" onClick={() => onAction(r, "reschedule")}>
            <CalendarClock className="h-4 w-4" />
          </Button>
          <Button variant="ghost" size="icon" className="text-red-700" title="Cancel reminder" aria-label="Cancel" onClick={() => onAction(r, "cancel")}>
            <XCircle className="h-4 w-4" />
          </Button>
        </div>
      ) : null,
  }));
  return <ARTable headers={headers} columns={columns} rows={rows} loading={loading} emptyMessage={emptyMessage} />;
}

/* ------------------------------------------------------------------ */
/* Invoice-wise reminder panel                                          */
/* ------------------------------------------------------------------ */

function StatTile({ label, value, strong = false, alert = false }) {
  return (
    <div className="rounded-lg border border-slate-200 bg-slate-50/60 px-3 py-2.5">
      <div className="text-[11px] font-medium uppercase tracking-wide text-slate-400">{label}</div>
      <div className={`mt-0.5 truncate text-base tabular-nums ${alert ? "font-semibold text-red-700" : strong ? "font-semibold text-slate-900" : "font-medium text-slate-800"}`}>
        {value}
      </div>
    </div>
  );
}

/** Native <details> keeps the content mounted (searchable / testable) while collapsed. */
function Collapsible({ icon: Icon, title, count, children }) {
  return (
    <details className="group rounded-lg border border-slate-200">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-3 py-2.5 text-xs font-bold uppercase tracking-wide text-slate-500 hover:bg-slate-50 [&::-webkit-details-marker]:hidden">
        <span className="flex items-center gap-1.5">
          {Icon && <Icon className="h-3.5 w-3.5" />} {title}
          {count !== undefined && <span className="rounded-full bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">{count}</span>}
        </span>
        <ChevronDown className="h-4 w-4 transition-transform group-open:rotate-180" />
      </summary>
      <div className="space-y-2 border-t border-slate-100 p-3">{children}</div>
    </details>
  );
}

/**
 * Reminder position, reminders (with full email text), escalations and audit
 * history of one invoice (GET /invoices/{invoiceId}). Used on the invoice
 * details view and on the reminder invoice page. Finance roles only.
 */
export function InvoiceReminderPanel({ invoiceId, compact = false }) {
  const roles = useReminderRoles();
  const [state, setState] = useState({ data: null, loading: true, error: null });
  const [dialog, setDialog] = useState(null); // { kind, reminder? }
  const [expanded, setExpanded] = useState(null);

  const load = useCallback(async () => {
    setState((s) => ({ ...s, loading: true, error: null }));
    try {
      setState({ data: await getInvoiceReminders(invoiceId), loading: false, error: null });
    } catch (err) {
      setState({ data: null, loading: false, error: getErrorMessage(err, "The reminder history could not be loaded.") });
    }
  }, [invoiceId]);

  useEffect(() => {
    if (roles.isFinance && invoiceId) load();
  }, [roles.isFinance, invoiceId, load]);

  if (!roles.isFinance) return null;
  const d = state.data;
  const cur = d?.current;
  const openEscalation = (d?.escalations || []).some((e) => e.status !== ESCALATION_STATUS.RESOLVED);

  return (
    <Section
      title="Payment Reminders"
      icon={BellRing}
      right={
        cur && roles.canRemind ? (
          <div className="flex flex-wrap gap-1.5">
            <Button variant="primary" size="small" className="text-xs" onClick={() => setDialog({ kind: "send" })}>
              <Send className="h-3.5 w-3.5" /> Send Reminder
            </Button>
            <Button variant="outline" size="small" className="text-xs" onClick={() => setDialog({ kind: "schedule" })}>
              <CalendarPlus className="h-3.5 w-3.5" /> Schedule
            </Button>
            {!openEscalation && (
              <Button variant="outline" size="small" className="text-xs text-red-700" onClick={() => setDialog({ kind: "escalate" })}>
                <AlertTriangle className="h-3.5 w-3.5" /> Escalate
              </Button>
            )}
          </div>
        ) : null
      }
    >
      {state.loading ? (
        <SkeletonRows rows={3} />
      ) : state.error ? (
        <ErrorBanner message={state.error} onRetry={load} />
      ) : !d ? null : (
        <div className="space-y-4" data-testid="invoice-reminder-panel">
          {cur ? (
            <>
              <div className={`flex items-center gap-2 rounded-lg px-3 py-2 ${cur.eligible ? "bg-emerald-50" : "bg-slate-50"}`}>
                <span className={`h-2 w-2 shrink-0 rounded-full ${cur.eligible ? "bg-emerald-500" : isOverridable(cur.ineligibleReason) ? "bg-amber-500" : "bg-slate-400"}`} />
                <EligibilityNote invoice={cur} />
              </div>

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <StatTile label="Accounting outstanding" value={moneyText(cur.outstandingAmount, cur.currency)} strong />
                {cur.tdsClaimUnderReview > 0 && <StatTile label="TDS under review" value={moneyText(cur.tdsClaimUnderReview, cur.currency)} />}
                {cur.remindableAmount != null && <StatTile label="Remindable" value={moneyText(cur.remindableAmount, cur.currency)} />}
                <StatTile label="Stage" value={reminderLabel(cur.stage)} />
                <StatTile label="Days overdue" value={cur.daysOverdue ?? "—"} alert={Number(cur.daysOverdue) > 0} />
                <StatTile label="Reminders sent" value={cur.remindersSent ?? 0} />
              </div>

              <dl className="grid grid-cols-2 gap-x-4 gap-y-2 border-t border-slate-100 pt-3 sm:grid-cols-4">
                <Field label="Last reminder">{cur.lastReminderAt ? formatDisplayDateTime(cur.lastReminderAt) : "—"}</Field>
                <Field label="Next reminder">{cur.nextReminderDate ? formatDisplayDate(cur.nextReminderDate) : "—"}</Field>
                <Field label="Payment commitment">
                  {cur.commitmentStatus ? <PromiseStatusPill value={cur.commitmentStatus} /> : "None"}
                </Field>
                <Field label="Escalation">{cur.escalationStatus ? <ReminderPill value={cur.escalationStatus} /> : "—"}</Field>
              </dl>
            </>
          ) : (
            <p className="text-sm text-slate-500">This invoice has no reminder position (it is not an outstanding sent invoice).</p>
          )}

          {d.reminders.length === 0 ? (
            <div className="flex items-center justify-center gap-2 rounded-lg border border-dashed border-slate-200 px-4 py-5 text-sm text-slate-500">
              <BellRing className="h-4 w-4 text-slate-400" />
              No reminders for this invoice yet.
            </div>
          ) : (
            <ReminderTable
              reminders={d.reminders}
              loading={false}
              hideInvoice
              canAct={roles.canRemind}
              emptyMessage="No reminders for this invoice yet."
              onAction={(reminder, kind) => setDialog({ kind, reminder })}
            />
          )}

          {d.reminders.length > 0 && !compact && (
            <Collapsible icon={Mail} title="Reminder emails" count={d.reminders.length}>
              {d.reminders.map((r) => (
                <div key={r.reminderId} className="rounded-lg border border-slate-200 p-3 text-sm">
                  <button type="button" className="flex w-full items-center justify-between gap-2 text-left" onClick={() => setExpanded(expanded === r.reminderId ? null : r.reminderId)}>
                    <span className="font-medium text-slate-800">{r.subject || "(subject set when sent)"}</span>
                    <ReminderPill value={r.status} />
                  </button>
                  {expanded === r.reminderId && (
                    <div className="mt-2 space-y-1 text-xs text-slate-600">
                      <p>To {r.recipient || "—"} · {reminderLabel(r.trigger)} · {reminderLabel(r.stage)}</p>
                      {r.overrideReason && <p>Override: {r.overrideReason}</p>}
                      {r.cancelReason && <p>Cancelled by {r.cancelledBy}: {r.cancelReason}</p>}
                      <p>Inbox delivery: not tracked (SMTP acceptance only).</p>
                      <pre className="mt-1 max-h-64 overflow-auto whitespace-pre-wrap rounded bg-slate-50 p-2 font-sans text-sm text-slate-700">{r.body || "(the template text is used when the reminder is sent)"}</pre>
                    </div>
                  )}
                </div>
              ))}
            </Collapsible>
          )}

          {d.escalations.length > 0 && (
            <div className="space-y-1">
              <h4 className="text-xs font-bold uppercase tracking-wide text-slate-500">Escalations</h4>
              {d.escalations.map((e) => (
                <p key={e.escalationId} className="flex flex-wrap items-center gap-2 text-sm">
                  <ReminderPill value={e.status} /> {e.reason || "—"}
                  <span className="text-xs text-slate-500">
                    {e.assignedToName ? `Assigned to ${e.assignedToName}` : "Unassigned"} · {formatDisplayDateTime(e.escalatedAt)}
                  </span>
                </p>
              ))}
              <Link to={REMINDER_PATHS.escalations} className="text-xs font-semibold text-blue-700 hover:underline">
                Open escalation queue
              </Link>
            </div>
          )}

          {cur?.commitmentStatus && (
            <Link to={`${PROMISE_PATHS.list}`} className="text-xs font-semibold text-blue-700 hover:underline">
              View payment commitments
            </Link>
          )}

          {!compact && (
            <Collapsible icon={History} title="Audit history" count={d.history.length}>
              <Timeline
                items={d.history.map((e) => ({ title: reminderEventLabel(e.eventType), actor: e.actorName, at: e.occurredAt, note: e.note }))}
                emptyMessage="No reminder activity yet."
              />
            </Collapsible>
          )}
        </div>
      )}

      <SendReminderDialog invoice={cur} open={dialog?.kind === "send"} onClose={() => setDialog(null)} onDone={load} />
      <ScheduleReminderDialog invoice={cur} open={dialog?.kind === "schedule"} onClose={() => setDialog(null)} onDone={load} />
      <RaiseEscalationDialog invoice={cur} open={dialog?.kind === "escalate"} onClose={() => setDialog(null)} onDone={load} />
      {dialog?.reminder && (
        <ReminderActionDialog
          key={`${dialog.reminder.reminderId}-${dialog.kind}`}
          reminder={dialog.reminder}
          mode={dialog.kind}
          overridable={isOverridable(cur?.ineligibleReason)}
          onClose={() => setDialog(null)}
          onDone={load}
        />
      )}
    </Section>
  );
}

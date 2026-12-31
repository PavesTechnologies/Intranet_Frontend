import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { AlertTriangle, CalendarClock, ExternalLink, Handshake, History, PauseCircle, Send, ShieldAlert, XCircle } from "lucide-react";

import Button from "../../../../components/Button/Button";
import { Field, SidePanel, ErrorBanner, SkeletonRows, EmptyState } from "../inbox/InboxUI";
import { Timeline } from "../payments/PaymentUI";
import { PromiseStatusPill, PROMISE_PATHS } from "../collections/PromiseUI";
import { ReminderPill, REMINDER_PATHS, moneyText } from "./ReminderUI";
import { WEEKDAY_LABELS, fromIso } from "./calendarDates";
import { formatDisplayDate, formatDisplayDateTime } from "../../utils/format";
import { getErrorMessage } from "../../services/incomingEmailService";
import { REMINDER_STATUS, getInvoiceReminders, ineligibleLabel, reminderEventLabel, reminderLabel } from "../../services/paymentReminderService";
import { promiseLabel } from "../../services/paymentPromiseService";

/* ------------------------------------------------------------------ */
/* Status styling — one map for chips, legend and details               */
/* ------------------------------------------------------------------ */

/** Backend ReminderStatus → calendar label, colours and meaning (legend tooltip). */
export const CALENDAR_STATUS = Object.freeze({
  [REMINDER_STATUS.PENDING]: {
    label: "Scheduled",
    meaning: "Waiting for its scheduled date.",
    chip: "border-l-blue-500 bg-blue-50 text-blue-950 hover:bg-blue-100",
    dot: "bg-blue-500",
    badge: "border-blue-200 bg-blue-50 text-blue-700",
  },
  [REMINDER_STATUS.SENDING]: {
    label: "Sending",
    meaning: "A send is in progress or its outcome is not known yet.",
    chip: "border-l-amber-500 bg-amber-50 text-amber-950 hover:bg-amber-100",
    dot: "bg-amber-500",
    badge: "border-amber-200 bg-amber-50 text-amber-700",
  },
  [REMINDER_STATUS.SENT]: {
    label: "Sent",
    meaning: "Accepted by the mail provider. Inbox delivery is not confirmed.",
    chip: "border-l-emerald-500 bg-emerald-50 text-emerald-950 hover:bg-emerald-100",
    dot: "bg-emerald-500",
    badge: "border-emerald-200 bg-emerald-50 text-emerald-700",
  },
  [REMINDER_STATUS.SIMULATED]: {
    label: "Simulated",
    meaning: "Delivery simulated (local demo) — nothing was sent.",
    chip: "border-l-violet-500 bg-violet-50 text-violet-950 hover:bg-violet-100",
    dot: "bg-violet-500",
    badge: "border-violet-200 bg-violet-50 text-violet-700",
  },
  [REMINDER_STATUS.FAILED]: {
    label: "Failed",
    meaning: "The send failed; it can be retried while attempts remain.",
    chip: "border-l-red-500 bg-red-50 text-red-950 hover:bg-red-100",
    dot: "bg-red-500",
    badge: "border-red-200 bg-red-50 text-red-700",
  },
  [REMINDER_STATUS.CANCELLED]: {
    label: "Cancelled",
    meaning: "Cancelled by Finance; it will not be sent.",
    chip: "border-l-slate-400 bg-slate-100 text-slate-500 line-through hover:bg-slate-200",
    dot: "bg-slate-400",
    badge: "border-slate-200 bg-slate-100 text-slate-600",
  },
  [REMINDER_STATUS.SKIPPED]: {
    label: "Skipped",
    meaning: "Not sent: the invoice was no longer eligible on that date.",
    chip: "border-l-orange-500 bg-orange-50 text-orange-950 hover:bg-orange-100",
    dot: "bg-orange-500",
    badge: "border-orange-200 bg-orange-50 text-orange-700",
  },
});

const FALLBACK = {
  label: null,
  meaning: "",
  chip: "border-l-slate-400 bg-slate-50 text-slate-800 hover:bg-slate-100",
  dot: "bg-slate-400",
  badge: "border-slate-200 bg-slate-100 text-slate-600",
};
export const calendarStatus = (status) => CALENDAR_STATUS[status] || { ...FALLBACK, label: reminderLabel(status) };

export function CalendarStatusBadge({ status }) {
  const s = calendarStatus(status);
  return (
    <span title={s.meaning || undefined} className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-semibold ${s.badge}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${s.dot}`} aria-hidden="true" />
      {s.label}
    </span>
  );
}

/* ------------------------------------------------------------------ */
/* Indicators                                                           */
/* ------------------------------------------------------------------ */

/** Escalation / Promise-to-Pay / paused / failed markers, from backend fields only. */
export const indicatorsOf = (item) => {
  const out = [];
  if (item.escalationId) out.push({ key: "escalation", icon: ShieldAlert, cls: "text-red-600", text: item.escalationStatus ? `Escalation ${reminderLabel(item.escalationStatus).toLowerCase()}` : "Escalation open" });
  if (item.promiseToPayStatus) out.push({ key: "promise", icon: Handshake, cls: "text-indigo-600", text: `Promise-to-Pay: ${promiseLabel(item.promiseToPayStatus)}` });
  if (item.paused) out.push({ key: "paused", icon: PauseCircle, cls: "text-amber-600", text: `Paused${item.pauseReason ? `: ${ineligibleLabel(item.pauseReason)}` : ""}` });
  if (item.status === REMINDER_STATUS.FAILED) out.push({ key: "failed", icon: AlertTriangle, cls: "text-red-600", text: `Failed${item.failureReason ? `: ${item.failureReason}` : ""}` });
  return out;
};

export function Indicators({ item, withText = false }) {
  const list = indicatorsOf(item);
  if (!list.length) return null;
  return (
    <span className={`inline-flex shrink-0 items-center ${withText ? "flex-wrap gap-2" : "gap-0.5"}`}>
      {list.map(({ key, icon: Icon, cls, text }) => (
        <span key={key} className={`inline-flex items-center gap-1 ${cls}`} title={text} data-indicator={key}>
          <Icon className="h-3 w-3" aria-hidden="true" />
          {withText ? <span className="text-[11px] font-medium">{text}</span> : <span className="sr-only">{text}</span>}
        </span>
      ))}
    </span>
  );
}

const eventTitle = (item) =>
  [
    `${item.invoiceNumber || "Invoice"} — ${item.customerName || "Unknown customer"}`,
    `Status: ${calendarStatus(item.status).label}`,
    `Type: ${reminderLabel(item.trigger)}`,
    `Outstanding: ${moneyText(item.outstandingAmount, item.currency)}`,
    ...indicatorsOf(item).map((i) => i.text),
  ].join("\n");

/* ------------------------------------------------------------------ */
/* Event chip / card                                                    */
/* ------------------------------------------------------------------ */

/** Compact event for month and week cells: invoice + customer; details in the tooltip. */
export function EventChip({ item, onOpen, showSecondary = false }) {
  const s = calendarStatus(item.status);
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onOpen(item);
      }}
      title={eventTitle(item)}
      aria-label={`${item.invoiceNumber || "Invoice"}, ${item.customerName || "unknown customer"}, ${s.label}`}
      data-testid="calendar-event"
      className={`block w-full rounded border-l-[3px] px-1.5 py-0.5 text-left text-[11px] leading-tight focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${s.chip}`}
    >
      <span className="flex items-center gap-1">
        <span className="min-w-0 flex-1 truncate font-mono font-semibold">{item.invoiceNumber || "—"}</span>
        <Indicators item={item} />
      </span>
      <span className="block truncate">{item.customerName || "—"}</span>
      {showSecondary && (
        <span className="mt-0.5 block truncate text-[10px] opacity-80">
          {moneyText(item.outstandingAmount, item.currency)} · {reminderLabel(item.trigger)} · {s.label}
        </span>
      )}
    </button>
  );
}

/* ------------------------------------------------------------------ */
/* Month view                                                           */
/* ------------------------------------------------------------------ */

export const MONTH_CELL_LIMIT = 3;

export function MonthGrid({ days, month, today, selected, byDate, onSelectDate, onOpenDay, onOpenItem }) {
  return (
    <div className="overflow-x-auto">
      <div role="grid" aria-label="Reminder calendar, month view" className="min-w-[720px] overflow-hidden rounded-lg border border-slate-200">
        <div role="row" className="grid grid-cols-7 border-b border-slate-200 bg-slate-50">
          {WEEKDAY_LABELS.map((d) => (
            <div key={d} role="columnheader" className="px-2 py-2 text-center text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              {d}
            </div>
          ))}
        </div>
        <div className="grid grid-cols-7">
          {days.map((iso, i) => {
            const items = byDate.get(iso) || [];
            const outside = fromIso(iso).getMonth() !== month;
            const isToday = iso === today;
            const isSelected = iso === selected;
            const shown = items.slice(0, MONTH_CELL_LIMIT);
            const more = items.length - shown.length;
            return (
              <div
                key={iso}
                role="gridcell"
                aria-selected={isSelected}
                data-date={iso}
                onClick={() => onSelectDate(iso)}
                className={`min-h-[118px] cursor-pointer border-slate-200 p-1.5 ${i % 7 !== 6 ? "border-r" : ""} ${i < days.length - 7 ? "border-b" : ""} ${
                  outside ? "bg-slate-50/70" : "bg-white"
                } ${isSelected ? "ring-2 ring-inset ring-[#0A0082]/50" : ""}`}
              >
                <div className="mb-1 flex items-center justify-between gap-1">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpenDay(iso);
                    }}
                    aria-label={`Open ${formatDisplayDate(iso)} in day view`}
                    className={`flex h-6 min-w-6 items-center justify-center rounded-full px-1 text-xs font-semibold focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                      isToday ? "bg-[#0A0082] text-white" : outside ? "text-slate-400 hover:bg-slate-200" : "text-slate-700 hover:bg-slate-100"
                    }`}
                  >
                    {Number(iso.slice(8))}
                  </button>
                  {items.length > 1 && (
                    <span className="rounded-full bg-slate-200 px-1.5 text-[10px] font-semibold tabular-nums text-slate-700" title={`${items.length} reminders`} data-testid="day-count">
                      {items.length}
                    </span>
                  )}
                </div>
                <div className="space-y-1">
                  {shown.map((item) => (
                    <EventChip key={item.reminderId} item={item} onOpen={onOpenItem} />
                  ))}
                  {more > 0 && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onOpenDay(iso);
                      }}
                      className="w-full rounded px-1.5 py-0.5 text-left text-[11px] font-semibold text-blue-700 hover:bg-blue-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                    >
                      +{more} more
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Week view                                                            */
/* ------------------------------------------------------------------ */

export function WeekGrid({ days, today, selected, byDate, onSelectDate, onOpenDay, onOpenItem }) {
  return (
    <div className="overflow-x-auto">
      <div role="grid" aria-label="Reminder calendar, week view" className="grid min-w-[840px] grid-cols-7 overflow-hidden rounded-lg border border-slate-200">
        {days.map((iso, i) => {
          const items = byDate.get(iso) || [];
          const d = fromIso(iso);
          const isSelected = iso === selected;
          return (
            <div
              key={iso}
              role="gridcell"
              aria-selected={isSelected}
              data-date={iso}
              onClick={() => onSelectDate(iso)}
              className={`flex min-h-[360px] cursor-pointer flex-col ${i < 6 ? "border-r border-slate-200" : ""} ${isSelected ? "ring-2 ring-inset ring-[#0A0082]/50" : ""}`}
            >
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenDay(iso);
                }}
                aria-label={`Open ${formatDisplayDate(iso)} in day view`}
                className={`border-b border-slate-200 px-2 py-2 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-500 ${
                  iso === today ? "bg-[#0A0082] text-white" : "bg-slate-50 text-slate-700 hover:bg-slate-100"
                }`}
              >
                <span className="block text-[11px] font-semibold uppercase tracking-wide opacity-80">{WEEKDAY_LABELS[i]}</span>
                <span className="flex items-center justify-between">
                  <span className="text-lg font-bold tabular-nums">{d.getDate()}</span>
                  {items.length > 0 && <span className="text-[11px] font-semibold tabular-nums" data-testid="day-count">{items.length} reminder{items.length === 1 ? "" : "s"}</span>}
                </span>
              </button>
              <div className="max-h-[480px] flex-1 space-y-1.5 overflow-y-auto p-1.5">
                {items.length === 0 ? (
                  <p className="pt-2 text-center text-[11px] text-slate-400">No reminders</p>
                ) : (
                  items.map((item) => <EventChip key={item.reminderId} item={item} onOpen={onOpenItem} showSecondary />)
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Day view                                                             */
/* ------------------------------------------------------------------ */

/** Actions the backend flags allow (and only for users who may remind). */
export function ReminderActions({ item, canRemind, onAction, size = "small" }) {
  if (!canRemind) return null;
  const sendLabel = item.status === REMINDER_STATUS.FAILED ? "Retry send" : "Send now";
  return (
    <div className="flex flex-wrap gap-1.5">
      {item.canSend && (
        <Button variant="outline" size={size} className="text-xs" onClick={() => onAction(item, "send")}>
          <Send className="h-3.5 w-3.5" /> {item.sendRequiresOverride ? `${sendLabel} (override)` : sendLabel}
        </Button>
      )}
      {item.canReschedule && (
        <Button variant="outline" size={size} className="text-xs" onClick={() => onAction(item, "reschedule")}>
          <CalendarClock className="h-3.5 w-3.5" /> Reschedule
        </Button>
      )}
      {item.canCancel && (
        <Button variant="outline" size={size} className="text-xs text-red-700" onClick={() => onAction(item, "cancel")}>
          <XCircle className="h-3.5 w-3.5" /> Cancel
        </Button>
      )}
    </div>
  );
}

export function DayAgenda({ date, items, canRemind, onOpenItem, onAction }) {
  if (!items.length) return <EmptyState message={`No reminders scheduled on ${formatDisplayDate(date)}.`} />;
  return (
    <ul aria-label={`Reminders on ${formatDisplayDate(date)}`} className="divide-y divide-slate-100 rounded-lg border border-slate-200">
      {items.map((item) => (
        <li key={item.reminderId} className={`border-l-4 p-3 sm:p-4 ${calendarStatus(item.status).chip.split(" ")[0]}`} data-testid="day-reminder">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
            <div className="min-w-0 space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <button type="button" onClick={() => onOpenItem(item)} className="font-mono text-sm font-semibold text-indigo-700 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500">
                  {item.invoiceNumber || "Invoice"}
                </button>
                <CalendarStatusBadge status={item.status} />
                <ReminderPill value={item.stage} />
              </div>
              <p className="text-sm text-slate-800">{item.customerName || "—"}</p>
              <dl className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-slate-600">
                <div>
                  <dt className="inline text-slate-400">Outstanding </dt>
                  <dd className="inline font-semibold text-slate-800">{moneyText(item.outstandingAmount, item.currency)}</dd>
                </div>
                <div>
                  <dt className="inline text-slate-400">Type </dt>
                  <dd className="inline">{reminderLabel(item.trigger)}</dd>
                </div>
                <div>
                  <dt className="inline text-slate-400">Attempts </dt>
                  <dd className="inline tabular-nums">
                    {item.attempts}
                    {item.maxAttempts != null ? ` / ${item.maxAttempts}` : ""}
                  </dd>
                </div>
                <div>
                  <dt className="inline text-slate-400">Due </dt>
                  <dd className="inline">{formatDisplayDate(item.dueDate)}</dd>
                </div>
                {item.sentAt && (
                  <div>
                    <dt className="inline text-slate-400">Sent </dt>
                    <dd className="inline">{formatDisplayDateTime(item.sentAt)}</dd>
                  </div>
                )}
              </dl>
              <Indicators item={item} withText />
            </div>
            <div className="flex shrink-0 flex-wrap items-center gap-1.5">
              <Button variant="ghost" size="small" className="text-xs" onClick={() => onOpenItem(item)}>
                Details
              </Button>
              <ReminderActions item={item} canRemind={canRemind} onAction={onAction} />
            </div>
          </div>
        </li>
      ))}
    </ul>
  );
}

/* ------------------------------------------------------------------ */
/* Legend, skeleton                                                     */
/* ------------------------------------------------------------------ */

export function CalendarLegend() {
  const markers = [
    { icon: ShieldAlert, cls: "text-red-600", text: "Escalation open" },
    { icon: Handshake, cls: "text-indigo-600", text: "Promise-to-Pay" },
    { icon: PauseCircle, cls: "text-amber-600", text: "Paused (commitment)" },
    { icon: AlertTriangle, cls: "text-red-600", text: "Send failed" },
  ];
  return (
    <div aria-label="Calendar legend" className="flex flex-wrap items-center gap-x-4 gap-y-2 text-[11px] text-slate-600">
      {Object.entries(CALENDAR_STATUS).map(([key, s]) => (
        <span key={key} className="inline-flex items-center gap-1.5" title={s.meaning}>
          <span className={`h-2.5 w-2.5 rounded-sm ${s.dot}`} aria-hidden="true" />
          {s.label}
        </span>
      ))}
      <span className="hidden h-4 w-px bg-slate-200 sm:inline-block" aria-hidden="true" />
      {markers.map(({ icon: Icon, cls, text }) => (
        <span key={text} className="inline-flex items-center gap-1">
          <Icon className={`h-3.5 w-3.5 ${cls}`} aria-hidden="true" />
          {text}
        </span>
      ))}
    </div>
  );
}

export function CalendarSkeleton({ view }) {
  if (view === "day") return <SkeletonRows rows={4} />;
  const cells = view === "week" ? 7 : 35;
  return (
    <div aria-hidden="true" data-testid="calendar-skeleton" className={`grid grid-cols-7 gap-px overflow-hidden rounded-lg border border-slate-200 bg-slate-200`}>
      {Array.from({ length: cells }).map((_, i) => (
        <div key={i} className={`${view === "week" ? "h-72" : "h-28"} bg-white p-2`}>
          <div className="h-3 w-5 animate-pulse rounded bg-slate-100" />
          <div className="mt-2 h-8 animate-pulse rounded bg-slate-100" />
        </div>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Detail panel                                                         */
/* ------------------------------------------------------------------ */

/**
 * Reminder details from the CalendarItem, plus this reminder's audit events
 * and the customer's registered email from the existing invoice history
 * endpoint (GET /invoices/{invoiceId}). Actions follow the backend flags.
 */
export function ReminderDetailPanel({ item, canRemind, onClose, onAction }) {
  const [history, setHistory] = useState({ data: null, loading: false, error: null });
  const invoiceId = item?.invoiceId;

  useEffect(() => {
    if (!invoiceId) return undefined;
    const ctrl = new AbortController();
    setHistory({ data: null, loading: true, error: null });
    getInvoiceReminders(invoiceId, { signal: ctrl.signal })
      .then((data) => setHistory({ data, loading: false, error: null }))
      .catch((err) => {
        if (ctrl.signal.aborted) return;
        setHistory({ data: null, loading: false, error: getErrorMessage(err, "The reminder history could not be loaded.") });
      });
    return () => ctrl.abort();
  }, [invoiceId]);

  if (!item) return null;
  const registeredEmail = history.data?.current?.recipient || null;
  const events = (history.data?.history || []).filter((e) => !e.reminderId || e.reminderId === item.reminderId);
  const s = calendarStatus(item.status);

  return (
    <SidePanel
      open
      onClose={onClose}
      title={`Reminder · ${item.invoiceNumber || "Invoice"}`}
      subtitle={item.customerName || undefined}
      badge={
        <>
          <CalendarStatusBadge status={item.status} />
          <Indicators item={item} withText />
        </>
      }
      footer={
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-3 text-sm">
            {item.invoiceId && (
              <Link to={REMINDER_PATHS.invoiceDetail(item.invoiceId)} className="inline-flex items-center gap-1 font-semibold text-blue-700 hover:underline">
                <ExternalLink className="h-4 w-4" /> View invoice
              </Link>
            )}
            {item.invoiceId && (
              <Link to={REMINDER_PATHS.invoice(item.invoiceId)} className="inline-flex items-center gap-1 font-semibold text-blue-700 hover:underline">
                <History className="h-4 w-4" /> Reminder history
              </Link>
            )}
          </div>
          <ReminderActions item={item} canRemind={canRemind} onAction={(it, mode) => onAction(it, mode, { registeredEmail })} />
        </div>
      }
    >
      {s.meaning && <p className="text-xs text-slate-500">{s.meaning}</p>}

      <section className="rounded-lg border border-slate-200 bg-white p-4">
        <h3 className="mb-3 text-xs font-bold uppercase tracking-wider text-slate-500">Invoice</h3>
        <dl className="grid grid-cols-2 gap-3">
          <Field label="Invoice number">{item.invoiceNumber}</Field>
          <Field label="Customer">{item.customerName}</Field>
          <Field label="Invoice ID">
            <span className="font-mono text-xs">{item.invoiceId || "—"}</span>
          </Field>
          <Field label="Due date">{formatDisplayDate(item.dueDate)}</Field>
          <Field label="Current outstanding">{moneyText(item.outstandingAmount, item.currency)}</Field>
          <Field label="Currency">{item.currency || "—"}</Field>
          <Field label="Recipient email" wide>
            {item.recipient ||
              (history.loading ? "Loading…" : registeredEmail ? `${registeredEmail} (customer's registered email; confirmed when sent)` : "— (resolved from the customer's registered email when sent)")}
          </Field>
        </dl>
      </section>

      <section className="rounded-lg border border-slate-200 bg-white p-4">
        <h3 className="mb-3 text-xs font-bold uppercase tracking-wider text-slate-500">Reminder</h3>
        <dl className="grid grid-cols-2 gap-3">
          <Field label="Reminder ID">
            <span className="font-mono text-xs">{item.reminderId || "—"}</span>
          </Field>
          <Field label="Status">
            <span className="inline-flex flex-col gap-0.5">
              <CalendarStatusBadge status={item.status} />
              <span className="text-[11px] text-slate-500">{reminderLabel(item.status)}</span>
            </span>
          </Field>
          <Field label="Scheduled date">{formatDisplayDate(item.scheduledDate)}</Field>
          <Field label="Sent">{item.sentAt ? formatDisplayDateTime(item.sentAt) : "—"}</Field>
          <Field label="Type">{reminderLabel(item.trigger)}</Field>
          <Field label="Stage">{reminderLabel(item.stage)}</Field>
          <Field label="Attempts">
            {item.attempts}
            {item.maxAttempts != null ? ` of ${item.maxAttempts}` : ""}
          </Field>
          <Field label="Last attempt">{item.lastAttemptAt ? formatDisplayDateTime(item.lastAttemptAt) : "—"}</Field>
          {item.outstandingAtSend != null && <Field label="Amount quoted in email">{moneyText(item.outstandingAtSend, item.currency)}</Field>}
          {(item.status === REMINDER_STATUS.SENT || item.status === REMINDER_STATUS.SIMULATED) && (
            <Field label="Inbox delivery">{item.deliveryStatus === "UNKNOWN" || !item.deliveryStatus ? "Not confirmed (provider acceptance only)" : item.deliveryStatus}</Field>
          )}
          {item.failureReason && (
            <Field label="Failure reason" wide>
              <span className="text-red-700">{item.failureReason}</span>
            </Field>
          )}
          {item.skipReason && (
            <Field label="Skip reason" wide>
              {ineligibleLabel(item.skipReason)}
            </Field>
          )}
          {item.cancelledAt && (
            <Field label="Cancelled" wide>
              {formatDisplayDateTime(item.cancelledAt)}
              {item.cancelReason ? ` — ${item.cancelReason}` : ""}
            </Field>
          )}
        </dl>
      </section>

      <section className="rounded-lg border border-slate-200 bg-white p-4">
        <h3 className="mb-3 text-xs font-bold uppercase tracking-wider text-slate-500">Collections</h3>
        <dl className="grid grid-cols-2 gap-3">
          <Field label="Escalation">
            {item.escalationId ? (
              <span className="inline-flex flex-wrap items-center gap-2">
                <ReminderPill value={item.escalationStatus} />
                <Link to={`${REMINDER_PATHS.escalations}?status=${encodeURIComponent(item.escalationStatus || "")}`} className="text-xs font-semibold text-blue-700 hover:underline">
                  Open escalations
                </Link>
              </span>
            ) : (
              "None"
            )}
          </Field>
          <Field label="Promise-to-Pay">
            {item.promiseToPayStatus ? (
              <span className="inline-flex flex-wrap items-center gap-2">
                <PromiseStatusPill value={item.promiseToPayStatus} />
                {item.customerId && (
                  <Link to={`${PROMISE_PATHS.list}?customerId=${encodeURIComponent(item.customerId)}`} className="text-xs font-semibold text-blue-700 hover:underline">
                    View commitments
                  </Link>
                )}
              </span>
            ) : (
              "None"
            )}
          </Field>
          {item.promiseNextDate && <Field label="Next promised date">{formatDisplayDate(item.promiseNextDate)}</Field>}
          <Field label="Sending paused">{item.paused ? "Yes" : "No"}</Field>
          {item.paused && <Field label="Pause reason">{ineligibleLabel(item.pauseReason) || "—"}</Field>}
          <Field label="Send needs override">{item.sendRequiresOverride ? "Yes — an override reason is required" : "No"}</Field>
        </dl>
      </section>

      <section className="rounded-lg border border-slate-200 bg-white p-4">
        <h3 className="mb-3 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-500">
          <History className="h-3.5 w-3.5" /> Reminder history
        </h3>
        {history.loading ? (
          <SkeletonRows rows={2} />
        ) : history.error ? (
          <ErrorBanner message={history.error} />
        ) : (
          <Timeline items={events.map((e) => ({ title: reminderEventLabel(e.eventType), actor: e.actorName, at: e.occurredAt, note: e.note }))} emptyMessage="No activity recorded for this reminder yet." />
        )}
      </section>
    </SidePanel>
  );
}

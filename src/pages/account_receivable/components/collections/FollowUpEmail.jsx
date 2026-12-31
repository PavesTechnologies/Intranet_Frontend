import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Mail, MessageSquareReply, Send, AlertTriangle, Reply, Link2 } from "lucide-react";

import Button from "../../../../components/Button/Button";
import { Dialog, FieldError, inputClass } from "../payments/PaymentUI";
import { Field, Section, StatusPill, ErrorBanner, SkeletonRows, INBOX_PATHS } from "../inbox/InboxUI";
import { FOLLOW_UP_PATHS, PROMISE_PATHS, shortRef } from "./PromiseUI";
import { formatCurrency, formatDisplayDate, formatDisplayDateTime } from "../../utils/format";
import { getErrorMessage } from "../../services/incomingEmailService";
import { promiseLabel } from "../../services/paymentPromiseService";
import {
  EMAIL_BODY_MAX,
  EMAIL_SENDING_STATUS,
  EMAIL_SUBJECT_MAX,
  emailStatusLabel,
  emailStatusTone,
  getFollowUpEmailContext,
  listFollowUpCommunications,
  newEmailIdempotencyKey,
  sendFollowUpEmail,
  sendOutcomeMessage,
  validateFollowUpEmail,
} from "../../services/customerFollowUpService";

/* ------------------------------------------------------------------ */
/* Composer                                                             */
/* ------------------------------------------------------------------ */

const money = (amount, currency) => (amount === null || amount === undefined ? null : formatCurrency(amount, currency || "INR"));

/**
 * Compose and send an email to the customer from a follow-up.
 * - Composer data (recipient, allowed CC, invoice, outstanding, commitment,
 *   suggested text) comes from GET /email-context; nothing is calculated here.
 * - The backend's canSend / cannotSendReason decide whether it can be sent.
 * - Each composition (each time the dialog opens) gets a fresh idempotency
 *   key. Retrying the same text after a FAILED attempt reuses it (the backend
 *   retries that record); changing the text after an attempt uses a new key.
 * - Sending never completes the follow-up.
 */
export function FollowUpEmailComposer({ followUpId, open, onClose, onResult }) {
  const [ctx, setCtx] = useState({ data: null, loading: false, error: null });
  const [form, setForm] = useState({ subject: "", body: "", cc: [] });
  const [errors, setErrors] = useState({});
  const [sendError, setSendError] = useState(null);
  const [outcome, setOutcome] = useState(null); // last send result shown in the dialog (FAILED / SENDING)
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const keyRef = useRef(null);
  const lastAttemptRef = useRef(null);

  const loadContext = useCallback(async () => {
    setCtx({ data: null, loading: true, error: null });
    try {
      const data = await getFollowUpEmailContext(followUpId);
      setCtx({ data, loading: false, error: null });
      setForm({ subject: data.suggestedSubject || "", body: data.suggestedBody || "", cc: [] });
    } catch (err) {
      setCtx({ data: null, loading: false, error: getErrorMessage(err, "The email details could not be loaded.") });
    }
  }, [followUpId]);

  useEffect(() => {
    if (!open) return;
    // A new composition: new idempotency key, clean state.
    keyRef.current = newEmailIdempotencyKey();
    lastAttemptRef.current = null;
    setErrors({});
    setSendError(null);
    setOutcome(null);
    loadContext();
  }, [open, loadContext]);

  const c = ctx.data;
  const canSend = Boolean(c?.canSend);
  const ccOptions = (c?.allowedCcAddresses || []).filter((a) => a.toLowerCase() !== String(c?.customerEmail || "").toLowerCase());
  const blockedByUnknown = outcome?.sendingStatus === EMAIL_SENDING_STATUS.SENDING;

  const toggleCc = (address) =>
    setForm((f) => ({ ...f, cc: f.cc.includes(address) ? f.cc.filter((a) => a !== address) : [...f.cc, address] }));

  const send = async () => {
    if (busyRef.current || !canSend || blockedByUnknown) return;
    const problems = validateFollowUpEmail(form, c?.allowedCcAddresses || []);
    setErrors(problems);
    if (Object.keys(problems).length) return;

    const content = { subject: form.subject.trim(), body: form.body, cc: [...form.cc].sort().join(",") };
    const last = lastAttemptRef.current;
    if (last && (last.subject !== content.subject || last.body !== content.body || last.cc !== content.cc)) {
      // Different email than the previous attempt: never reuse its key.
      keyRef.current = newEmailIdempotencyKey();
    }
    lastAttemptRef.current = content;

    busyRef.current = true;
    setBusy(true);
    setSendError(null);
    try {
      const result = await sendFollowUpEmail(followUpId, { ...form, idempotencyKey: keyRef.current });
      onResult?.(result);
      if (result.sendingStatus === EMAIL_SENDING_STATUS.SENT || result.sendingStatus === EMAIL_SENDING_STATUS.SIMULATED) {
        onClose?.();
      } else {
        setOutcome(result);
      }
    } catch (err) {
      setSendError(getErrorMessage(err, "The email could not be sent."));
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const outcomeMsg = outcome ? sendOutcomeMessage(outcome.sendingStatus, outcome.failureReason) : null;

  return (
    <Dialog
      open={open}
      title="Send email to customer"
      size="lg"
      busy={busy}
      onClose={onClose}
      footer={
        <>
          <Button variant="outline" size="small" onClick={onClose} disabled={busy}>
            Close
          </Button>
          <Button
            variant="primary"
            size="small"
            onClick={send}
            loading={busy}
            loadingText="Sending..."
            disabled={!canSend || ctx.loading || blockedByUnknown}
          >
            <Send className="h-4 w-4" /> {outcome?.sendingStatus === EMAIL_SENDING_STATUS.FAILED ? "Send Again" : "Send Email"}
          </Button>
        </>
      }
    >
      {ctx.loading && <SkeletonRows rows={5} />}
      <ErrorBanner message={ctx.error} onRetry={loadContext} />

      {c && (
        <div className="space-y-4">
          {!canSend && (
            <div role="alert" className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>This email cannot be sent: {c.cannotSendReason || "the backend does not allow sending from this follow-up."}</span>
            </div>
          )}

          <dl className="grid grid-cols-2 gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3 sm:grid-cols-3">
            <Field label="To (registered customer email)">{c.customerEmail || "—"}</Field>
            <Field label="Customer">{c.customerName}</Field>
            <Field label="Invoice">{c.invoiceNumber || "—"}</Field>
            {c.invoiceId && <Field label="Invoice amount">{money(c.invoiceAmount, c.currency) || "—"}</Field>}
            {c.invoiceId && (
              <Field label="Outstanding (current)">{money(c.outstandingAmount, c.currency) || "Not available — invoice not sent yet"}</Field>
            )}
            {c.invoiceId && <Field label="Due date">{c.dueDate ? formatDisplayDate(c.dueDate) : "—"}</Field>}
            {c.paymentPromiseId && <Field label="Payment commitment">{promiseLabel(c.promiseStatus)}</Field>}
          </dl>

          {canSend && ccOptions.length > 0 && (
            <fieldset>
              <legend className="mb-1 text-xs font-semibold text-slate-600">CC (addresses registered for this customer)</legend>
              <div className="flex flex-wrap gap-3">
                {ccOptions.map((address) => (
                  <label key={address} className="flex items-center gap-1.5 text-sm text-slate-700">
                    <input type="checkbox" checked={form.cc.includes(address)} onChange={() => toggleCc(address)} disabled={busy} />
                    {address}
                  </label>
                ))}
              </div>
              <FieldError message={errors.cc} />
            </fieldset>
          )}

          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-slate-600">Subject</span>
            <input
              type="text"
              aria-label="Subject"
              className={inputClass(errors.subject)}
              value={form.subject}
              maxLength={EMAIL_SUBJECT_MAX}
              disabled={!canSend || busy}
              onChange={(e) => setForm((f) => ({ ...f, subject: e.target.value }))}
            />
            <FieldError message={errors.subject} />
          </label>

          <label className="block">
            <span className="mb-1 flex items-center justify-between text-xs font-semibold text-slate-600">
              Message (plain text)
              <span className="font-normal text-slate-400">{form.body.length} / {EMAIL_BODY_MAX}</span>
            </span>
            <textarea
              aria-label="Message"
              rows={12}
              className={inputClass(errors.body)}
              value={form.body}
              maxLength={EMAIL_BODY_MAX}
              disabled={!canSend || busy}
              onChange={(e) => setForm((f) => ({ ...f, body: e.target.value }))}
            />
            <FieldError message={errors.body} />
          </label>

          <p className="text-xs text-slate-500">
            Sending records the email in this follow-up&apos;s communication history. It does not complete the follow-up and does not change any payment, balance or commitment.
          </p>

          {sendError && <ErrorBanner message={sendError} />}
          {outcomeMsg && (
            <div
              role="alert"
              className={`rounded-lg border p-3 text-sm ${
                outcomeMsg.tone === "error" ? "border-red-200 bg-red-50 text-red-800" : "border-amber-200 bg-amber-50 text-amber-800"
              }`}
            >
              {outcomeMsg.text}
            </div>
          )}
        </div>
      )}
    </Dialog>
  );
}

/* ------------------------------------------------------------------ */
/* Communication history                                                */
/* ------------------------------------------------------------------ */

/** Emails sent from the follow-up (newest first) with the customer replies linked to each. */
export function FollowUpCommunications({ followUpId, reloadKey = 0 }) {
  const [state, setState] = useState({ items: [], loading: true, error: null });

  const load = useCallback(async () => {
    setState((s) => ({ ...s, loading: true, error: null }));
    try {
      const items = await listFollowUpCommunications(followUpId);
      setState({ items, loading: false, error: null });
    } catch (err) {
      setState({ items: [], loading: false, error: getErrorMessage(err, "The communication history could not be loaded.") });
    }
  }, [followUpId]);

  useEffect(() => {
    load();
  }, [load, reloadKey]);

  return (
    <Section title="Email Communication History" icon={Mail}>
      {state.loading ? (
        <SkeletonRows rows={3} />
      ) : state.error ? (
        <ErrorBanner message={state.error} onRetry={load} />
      ) : state.items.length === 0 ? (
        <p className="text-sm text-slate-500">No emails have been sent from this follow-up.</p>
      ) : (
        <ol className="space-y-3" aria-label="Sent emails">
          {state.items.map((m) => (
            <CommunicationItem key={m.communicationId || m.messageId} item={m} />
          ))}
        </ol>
      )}
    </Section>
  );
}

function CommunicationItem({ item: m }) {
  const when = m.sentAt || m.lastAttemptAt || m.createdAt;
  return (
    <li className="rounded-lg border border-slate-200 p-3" data-testid="communication">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-semibold text-slate-900">{m.subject || "(no subject)"}</p>
          <p className="text-xs text-slate-500">
            To {m.recipient || "—"}
            {m.cc.length > 0 && <> · Cc {m.cc.join(", ")}</>}
          </p>
        </div>
        <StatusPill value={m.sendingStatus} text={emailStatusLabel(m.sendingStatus)} tone={emailStatusTone(m.sendingStatus)} />
      </div>

      <dl className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Field label={m.sentAt ? "Sent at" : "Last attempt"}>{when ? formatDisplayDateTime(when) : "—"}</Field>
        <Field label="Requested by">{m.requestedBy || "—"}</Field>
        <Field label="Attempts">{m.attempts}</Field>
        <Field label="Delivery">Inbox delivery not tracked</Field>
      </dl>
      {m.failureReason && <p className="mt-2 text-xs text-red-700">Not sent: {m.failureReason}</p>}
      {m.sendingStatus === EMAIL_SENDING_STATUS.SENDING && (
        <p className="mt-2 text-xs text-amber-700">{sendOutcomeMessage(EMAIL_SENDING_STATUS.SENDING).text}</p>
      )}

      <details className="mt-2">
        <summary className="cursor-pointer text-xs font-semibold text-blue-700">Show message</summary>
        <pre className="mt-2 max-h-64 overflow-auto whitespace-pre-wrap rounded-md bg-slate-50 p-2 font-sans text-sm text-slate-700">{m.messageBody || "—"}</pre>
      </details>

      <div className="mt-3 border-t border-slate-100 pt-2">
        <p className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-slate-600">
          <MessageSquareReply className="h-3.5 w-3.5" /> Customer replies ({m.replies.length})
        </p>
        {m.replies.length === 0 ? (
          <p className="text-xs text-slate-400">No reply linked yet.</p>
        ) : (
          <ul className="space-y-1.5" aria-label="Customer replies">
            {m.replies.map((r) => (
              <li key={r.incomingEmailId} className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-slate-50 px-2 py-1.5 text-sm">
                <span className="min-w-0">
                  <Link to={`${INBOX_PATHS.emails}?id=${r.incomingEmailId}`} className="font-medium text-blue-700 hover:underline">
                    {r.subject || "(no subject)"}
                  </Link>
                  <span className="ml-2 text-xs text-slate-500">
                    {r.fromAddress} · {r.receivedAt ? formatDisplayDateTime(r.receivedAt) : "—"}
                  </span>
                </span>
                <span className="flex gap-1.5">
                  <StatusPill value={r.classification} />
                  <StatusPill value={r.processingStatus} />
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </li>
  );
}

/* ------------------------------------------------------------------ */
/* Incoming email ↔ follow-up                                           */
/* ------------------------------------------------------------------ */

/** Badge on an incoming-email row that replies to a follow-up email; opens the follow-up. */
export function FollowUpReplyBadge({ followUp }) {
  if (!followUp?.relatedFollowUpId) return null;
  return (
    <Link
      to={FOLLOW_UP_PATHS.detail(followUp.relatedFollowUpId)}
      onClick={(e) => e.stopPropagation()}
      title={followUp.outgoingSubject ? `Reply to: ${followUp.outgoingSubject}` : "Reply to a follow-up email"}
      className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-violet-200 bg-violet-50 px-2 py-0.5 text-[11px] font-semibold text-violet-700 hover:bg-violet-100"
    >
      <Reply className="h-3 w-3" /> Follow-up reply
    </Link>
  );
}

/** Detail section for an incoming email that replies to a follow-up email. */
export function FollowUpReplySection({ followUp }) {
  if (!followUp?.relatedFollowUpId) return null;
  const f = followUp;
  return (
    <Section title="Follow-up Reply" icon={Link2}>
      <p className="mb-3 text-xs text-slate-500">
        This email replies to an email sent from a customer follow-up (matched by the email thread). Review it as usual — it does not complete the follow-up.
      </p>
      <dl className="grid grid-cols-2 gap-3">
        <Field label="Follow-up">
          <Link to={FOLLOW_UP_PATHS.detail(f.relatedFollowUpId)} className="font-semibold text-blue-700 hover:underline">
            Open follow-up {shortRef(f.relatedFollowUpId)}
          </Link>
        </Field>
        <Field label="Customer">
          {f.relatedCustomerId ? (
            <Link to={`/account-receivable/customer-ledger/${f.relatedCustomerId}`} className="text-blue-700 hover:underline">
              {f.relatedCustomerName || shortRef(f.relatedCustomerId)}
            </Link>
          ) : (
            f.relatedCustomerName || "—"
          )}
        </Field>
        <Field label="Invoice">
          {f.relatedInvoiceId ? (
            <Link to={`/account-receivable/invoices/${f.relatedInvoiceId}`} className="font-mono text-blue-700 hover:underline">
              {f.relatedInvoiceNumber || shortRef(f.relatedInvoiceId)}
            </Link>
          ) : (
            "—"
          )}
        </Field>
        <Field label="Payment commitment">
          {f.relatedPaymentPromiseId ? (
            <Link to={PROMISE_PATHS.detail(f.relatedPaymentPromiseId)} className="font-mono text-blue-700 hover:underline">
              {shortRef(f.relatedPaymentPromiseId)}
            </Link>
          ) : (
            "—"
          )}
        </Field>
        <Field label="Original email" wide>{f.outgoingSubject || "—"}</Field>
        <Field label="Original sent">{f.outgoingSentAt ? formatDisplayDateTime(f.outgoingSentAt) : "—"}</Field>
      </dl>
    </Section>
  );
}

import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Mail, FileText, Paperclip, Tags, Send, Link2, ClipboardCheck } from "lucide-react";

import { formatCurrency, formatDisplayDate, formatDisplayDateTime } from "../../utils/format";
import { getInvoiceDeliveries, toDeliveryState } from "../../services/invoiceService";
import {
  getIncomingEmail,
  fetchEmailAttachment,
  getErrorMessage,
  label,
  MATCH_OUTCOME,
} from "../../services/incomingEmailService";
import { Field, Section, StatusPill, EmailBody, AttachmentList, ErrorBanner, SkeletonRows, INBOX_PATHS } from "./InboxUI";
import ManualReviewForm, { canReviewEmail } from "./ManualReviewForm";
import useInboxRoles from "./useInboxRoles";
import { FollowUpReplySection } from "../collections/FollowUpEmail";

/** Loads one incoming email (GET /incoming-emails/{id}); `reloadKey` forces a re-read. */
export function useIncomingEmail(emailId, reloadKey = 0) {
  const [state, setState] = useState({ email: null, loading: Boolean(emailId), error: null });
  const reqRef = useRef(0);
  const load = useCallback(async () => {
    if (!emailId) {
      setState({ email: null, loading: false, error: null });
      return;
    }
    const req = ++reqRef.current;
    setState((s) => ({ ...s, loading: true, error: null }));
    try {
      const email = await getIncomingEmail(emailId);
      if (req === reqRef.current) setState({ email, loading: false, error: null });
    } catch (err) {
      if (req === reqRef.current) setState({ email: null, loading: false, error: getErrorMessage(err, "The email could not be loaded.") });
    }
  }, [emailId]);
  useEffect(() => {
    load();
  }, [load, reloadKey]);
  return { ...state, reload: load, setEmail: (email) => setState({ email, loading: false, error: null }) };
}

/** Invoice reference block shared by the three screens (backend InvoiceRef). */
export function InvoiceRefFields({ invoice, fallbackNumber }) {
  if (!invoice) {
    return <p className="text-sm text-slate-500">{fallbackNumber ? `Invoice ${fallbackNumber}` : "No invoice is linked yet."}</p>;
  }
  return (
    <dl className="grid grid-cols-2 gap-3">
      <Field label="Invoice number">
        <span className="font-mono font-semibold">{invoice.invoiceNumber || "—"}</span>
      </Field>
      <Field label="Customer">{invoice.clientName || "—"}</Field>
      <Field label="Invoice amount">
        {invoice.grandTotal != null ? formatCurrency(invoice.grandTotal, invoice.currencyCode || "USD") : "—"}
      </Field>
      <Field label="Due date">{invoice.dueDate ? formatDisplayDate(invoice.dueDate) : "—"}</Field>
      <Field label="Invoice status">{invoice.status ? String(invoice.status).replace(/_/g, " ") : "—"}</Field>
      <Field label="Invoice reference">
        {invoice.invoiceId ? (
          <Link to={INBOX_PATHS.invoice(invoice.invoiceId)} className="font-medium text-blue-700 hover:underline">
            Open invoice
          </Link>
        ) : (
          "—"
        )}
      </Field>
    </dl>
  );
}

/**
 * Sent emails of the invoice — a summary of the existing SMTP delivery history
 * (GET /api/v1/invoices/{id}/deliveries). The full history stays on the
 * invoice page; nothing is duplicated here.
 */
export function SentEmailSummary({ invoiceId }) {
  const [state, setState] = useState({ loading: true, error: null, delivery: null });
  useEffect(() => {
    let live = true;
    if (!invoiceId) return undefined;
    setState({ loading: true, error: null, delivery: null });
    getInvoiceDeliveries(invoiceId)
      .then((d) => live && setState({ loading: false, error: null, delivery: toDeliveryState(d) }))
      .catch((err) => live && setState({ loading: false, error: getErrorMessage(err, "Delivery history could not be loaded."), delivery: null }));
    return () => {
      live = false;
    };
  }, [invoiceId]);

  if (!invoiceId) return null;
  const { loading, error, delivery } = state;
  return (
    <Section
      title="Sent Emails"
      icon={Send}
      right={
        <Link to={INBOX_PATHS.invoice(invoiceId)} className="text-xs font-semibold text-blue-700 hover:underline">
          Delivery history
        </Link>
      }
    >
      {loading ? (
        <p className="text-xs text-slate-500">Loading invoice delivery…</p>
      ) : error ? (
        <p className="text-xs text-red-600">{error}</p>
      ) : delivery.attempts === 0 ? (
        <p className="text-sm text-slate-500">No invoice email delivery is recorded for this invoice.</p>
      ) : (
        <dl className="grid grid-cols-2 gap-3">
          <Field label="Invoice email">
            <StatusPill text={delivery.deliveryStatus === "SENT_TO_CLIENT" ? "Sent" : "Not sent"} tone={delivery.deliveryStatus === "SENT_TO_CLIENT" ? "success" : "neutral"} />
          </Field>
          <Field label="Sent on">{formatDisplayDateTime(delivery.sentAt)}</Field>
          <Field label="Recipient">{delivery.recipientEmail || "—"}</Field>
          <Field label="Delivery attempts">{delivery.attempts}</Field>
          {delivery.lastAttemptFailed && (
            <Field label="Latest attempt" wide>
              <span className="text-red-600">Failed{delivery.failureReason ? `: ${delivery.failureReason}` : ""}</span>
            </Field>
          )}
        </dl>
      )}
    </Section>
  );
}

/** The original client email (headers + safe text body + optional attachments). */
export function OriginalEmail({ emailId, showAttachments = true, attachmentsTitle = "Attachments" }) {
  const { email, loading, error, reload } = useIncomingEmail(emailId);
  if (!emailId) return <p className="text-sm text-slate-500">The original email is not available.</p>;
  if (loading) return <SkeletonRows rows={3} />;
  if (error) return <ErrorBanner message={error} onRetry={reload} />;
  if (!email) return null;
  return (
    <div className="space-y-3">
      <dl className="grid grid-cols-2 gap-3">
        <Field label="From">{email.fromName ? `${email.fromName} <${email.fromAddress}>` : email.fromAddress}</Field>
        <Field label="Received">{formatDisplayDateTime(email.receivedAt)}</Field>
        <Field label="To">{email.toAddresses || "—"}</Field>
        {email.ccAddresses && <Field label="Cc">{email.ccAddresses}</Field>}
        <Field label="Subject" wide>{email.subject || "(no subject)"}</Field>
      </dl>
      <EmailBody text={email.bodyText} hasHtmlBody={email.hasHtmlBody} bodyTruncated={email.bodyTruncated} />
      {showAttachments && (
        <div>
          <p className="mb-2 text-[11px] font-medium uppercase tracking-wide text-slate-400">{attachmentsTitle}</p>
          <AttachmentList items={email.attachments} fetchFile={(a) => fetchEmailAttachment(email.incomingEmailId, a)} />
        </div>
      )}
    </div>
  );
}

/**
 * Body of the incoming email side panel: message, invoice and customer,
 * classification and matching, attachments, related record, manual review.
 */
export default function EmailDetailBody({ email, onUpdated }) {
  const roles = useInboxRoles();
  const reviewable = roles.isFinance && canReviewEmail(email);

  return (
    <>
      {reviewable && (
        <Section title="Manual Review" icon={ClipboardCheck} className="border-amber-300">
          <ManualReviewForm email={email} onUpdated={onUpdated} />
        </Section>
      )}

      <Section title="Message" icon={Mail}>
        <dl className="mb-3 grid grid-cols-2 gap-3">
          <Field label="Sender">{email.fromName ? `${email.fromName} <${email.fromAddress}>` : email.fromAddress}</Field>
          <Field label="Received">{formatDisplayDateTime(email.receivedAt)}</Field>
          <Field label="Recipient">{email.toAddresses || "—"}</Field>
          {email.ccAddresses && <Field label="Cc">{email.ccAddresses}</Field>}
          <Field label="Subject" wide>{email.subject || "(no subject)"}</Field>
        </dl>
        <EmailBody text={email.bodyText} hasHtmlBody={email.hasHtmlBody} bodyTruncated={email.bodyTruncated} />
      </Section>

      <Section title="Invoice & Customer" icon={FileText}>
        <InvoiceRefFields invoice={email.invoice} />
        {email.matchOutcome && email.matchOutcome !== MATCH_OUTCOME.EXACT_MATCH && email.invoice && (
          <p className="mt-2 text-[11px] text-amber-700">This invoice is the backend's uncertain match and is not confirmed.</p>
        )}
      </Section>

      <FollowUpReplySection followUp={email.followUp} />

      <Section title="Classification & Matching" icon={Tags}>
        <dl className="grid grid-cols-2 gap-3">
          <Field label="Classification"><StatusPill value={email.classification} /></Field>
          <Field label="Processing status"><StatusPill value={email.processingStatus} /></Field>
          <Field label="Matching result"><StatusPill value={email.matchOutcome} /></Field>
          <Field label="Classified by">{email.classifiedBy || "Rules"}</Field>
          {email.classificationReason && <Field label="Classification reason" wide>{email.classificationReason}</Field>}
          {email.matchDetail && <Field label="Matching detail" wide>{email.matchDetail}</Field>}
          {email.ignoreReason && <Field label="Ignored because">{label(email.ignoreReason)}</Field>}
          <Field label="Processed">{formatDisplayDateTime(email.processedAt)}</Field>
          <Field label="Processing attempts">{email.processingAttempts ?? "—"}</Field>
          {email.processingError && <Field label="Processing error" wide><span className="text-red-600">{email.processingError}</span></Field>}
        </dl>
      </Section>

      <Section title="Attachments" icon={Paperclip}>
        <AttachmentList items={email.attachments} fetchFile={(a) => fetchEmailAttachment(email.incomingEmailId, a)} />
      </Section>

      {(email.paymentConfirmationId || email.customerIssueId) && (
        <Section title="Related Record" icon={Link2}>
          {email.paymentConfirmationId && (
            <Link
              to={`${INBOX_PATHS.confirmations}?id=${email.paymentConfirmationId}`}
              className="text-sm font-semibold text-blue-700 hover:underline"
            >
              View payment confirmation
            </Link>
          )}
          {email.customerIssueId && (
            <Link to={INBOX_PATHS.issue(email.customerIssueId)} className="text-sm font-semibold text-blue-700 hover:underline">
              View customer issue
            </Link>
          )}
        </Section>
      )}

      {email.invoice?.invoiceId && <SentEmailSummary invoiceId={email.invoice.invoiceId} />}
    </>
  );
}

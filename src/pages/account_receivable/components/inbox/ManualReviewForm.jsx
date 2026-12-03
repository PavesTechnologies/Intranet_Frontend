import { useEffect, useMemo, useRef, useState } from "react";
import { Search, ClipboardCheck, Ban, RotateCcw } from "lucide-react";

import Button from "../../../../components/Button/Button";
import ConfirmationModal from "../../../../components/confirmation_modal/ConfirmationModal";
import { showStatusToast } from "../../../../components/toastfy/toast";
import { getInvoices } from "../../services/invoiceService";
import { getOutstandingReceivables } from "../../services/receivableService";
import { formatCurrency } from "../../utils/format";
import {
  EMAIL_CLASSIFICATION,
  EMAIL_STATUS,
  MATCH_OUTCOME,
  label,
  getErrorMessage,
  reviewIncomingEmail,
  retryIncomingEmail,
} from "../../services/incomingEmailService";
import useInboxRoles from "./useInboxRoles";
import { StatusPill } from "./InboxUI";

/**
 * Invoices the user may pick, from the backend list their role can read:
 * GET /api/v1/invoices (Finance Executive) and/or
 * GET /api/v1/receivables/outstanding (Finance Manager). Never typed in.
 */
async function loadInvoiceOptions({ isExecutive, isManager }) {
  const byId = new Map();
  const errors = [];
  if (isExecutive) {
    try {
      const { invoices } = await getInvoices();
      invoices.forEach((inv) => {
        if (inv?.invoiceId && inv.invoiceNumber) {
          byId.set(String(inv.invoiceId), {
            invoiceId: inv.invoiceId,
            invoiceNumber: inv.invoiceNumber,
            clientName: inv.clientName || null,
            amount: inv.grandTotal ?? null,
            currencyCode: inv.currencyCode || inv.currency || null,
            status: inv.invoiceStatus || inv.status || null,
          });
        }
      });
    } catch (err) {
      errors.push(err);
    }
  }
  if (isManager) {
    try {
      const receivables = await getOutstandingReceivables();
      receivables.forEach((r) => {
        if (r?.invoiceId && !byId.has(String(r.invoiceId))) {
          byId.set(String(r.invoiceId), {
            invoiceId: r.invoiceId,
            invoiceNumber: r.invoiceNumber,
            clientName: r.clientName !== "—" ? r.clientName : null,
            amount: r.invoiceAmount ?? null,
            currencyCode: r.currencyCode || null,
            status: r.status || null,
          });
        }
      });
    } catch (err) {
      errors.push(err);
    }
  }
  if (byId.size === 0 && errors.length > 0) throw errors[0];
  return [...byId.values()].sort((a, b) => String(a.invoiceNumber).localeCompare(String(b.invoiceNumber)));
}

/** True when the backend allows a review (MANUAL_REVIEW or FAILED, with no business record yet). */
export function canReviewEmail(email) {
  if (!email) return false;
  const reviewable = email.processingStatus === EMAIL_STATUS.MANUAL_REVIEW || email.processingStatus === EMAIL_STATUS.FAILED;
  return reviewable && !email.paymentConfirmationId && !email.customerIssueId;
}

/**
 * Finance's manual review of an incoming email (PUT /incoming-emails/{id}/review):
 * confirm the invoice and classification, or dismiss it as not an AR reply.
 * Linking always requires an explicit invoice choice and a confirmation.
 */
export default function ManualReviewForm({ email, onUpdated }) {
  const roles = useInboxRoles();
  const [classification, setClassification] = useState("");
  const [invoices, setInvoices] = useState({ loading: false, error: null, items: [] });
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState(null);
  const [note, setNote] = useState("");
  const [formError, setFormError] = useState(null);
  const [confirm, setConfirm] = useState(null); // "link" | "dismiss"
  const [submitting, setSubmitting] = useState(false);
  const busyRef = useRef(false);

  const isFailed = email.processingStatus === EMAIL_STATUS.FAILED;

  useEffect(() => {
    let live = true;
    setInvoices({ loading: true, error: null, items: [] });
    loadInvoiceOptions(roles)
      .then((items) => {
        if (!live) return;
        setInvoices({ loading: false, error: null, items });
        // Offer the backend's own match as a starting point; the user still has to confirm it.
        if (email.invoice?.invoiceId) {
          const match = items.find((i) => String(i.invoiceId) === String(email.invoice.invoiceId));
          if (match) setSelected(match);
        }
      })
      .catch((err) => live && setInvoices({ loading: false, error: getErrorMessage(err, "Invoices could not be loaded."), items: [] }));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [email.incomingEmailId, roles.isExecutive, roles.isManager]);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = q
      ? invoices.items.filter((i) => [i.invoiceNumber, i.clientName].some((v) => String(v || "").toLowerCase().includes(q)))
      : invoices.items;
    return list.slice(0, 25);
  }, [invoices.items, query]);

  const submit = async (payload, successMessage) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setSubmitting(true);
    try {
      const detail = await reviewIncomingEmail(email.incomingEmailId, payload);
      showStatusToast(successMessage, "success");
      setConfirm(null);
      await onUpdated?.(detail);
    } catch (err) {
      showStatusToast(getErrorMessage(err, "The review could not be saved."), "error");
    } finally {
      busyRef.current = false;
      setSubmitting(false);
    }
  };

  const requestLink = () => {
    if (!classification) return setFormError("Choose whether the client reports the payment as completed or not completed.");
    if (!selected) return setFormError("Select the invoice this email refers to from the search results.");
    if (note.length > 500) return setFormError("The note can be at most 500 characters.");
    setFormError(null);
    setConfirm("link");
  };

  const retry = async () => {
    if (busyRef.current) return;
    busyRef.current = true;
    setSubmitting(true);
    try {
      const detail = await retryIncomingEmail(email.incomingEmailId);
      showStatusToast("The email was processed again.", "success");
      await onUpdated?.(detail);
    } catch (err) {
      showStatusToast(getErrorMessage(err, "The email could not be processed again."), "error");
    } finally {
      busyRef.current = false;
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="rounded-md border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
        <p className="font-semibold">
          {isFailed ? "Processing failed" : "Manual review required"}
          {email.matchOutcome && email.matchOutcome !== MATCH_OUTCOME.EXACT_MATCH ? ` · ${label(email.matchOutcome)}` : ""}
        </p>
        {email.matchDetail && <p className="mt-0.5">{email.matchDetail}</p>}
        {isFailed && email.processingError && <p className="mt-0.5">Error: {email.processingError}</p>}
      </div>

      {isFailed && (
        <Button variant="outline" size="small" className="text-xs" onClick={retry} disabled={submitting}>
          <RotateCcw className="h-3.5 w-3.5" /> Retry Processing
        </Button>
      )}

      <fieldset className="space-y-2">
        <legend className="text-xs font-semibold text-slate-700">What does the client report?</legend>
        <div className="flex flex-wrap gap-2">
          {[EMAIL_CLASSIFICATION.PAYMENT_COMPLETED, EMAIL_CLASSIFICATION.PAYMENT_NOT_COMPLETED].map((value) => (
            <label
              key={value}
              className={`flex cursor-pointer items-center gap-2 rounded-md border px-3 py-2 text-sm ${
                classification === value ? "border-blue-400 bg-blue-50 text-blue-800" : "border-slate-200 bg-white text-slate-700"
              }`}
            >
              <input type="radio" name="classification" value={value} checked={classification === value} onChange={() => setClassification(value)} />
              {label(value)}
            </label>
          ))}
        </div>
        <p className="text-[11px] text-slate-500">
          Payment Completed creates a payment confirmation for verification; Payment Not Completed opens a customer issue.
          {email.classification ? ` The rules classified it as ${label(email.classification)}.` : ""}
        </p>
      </fieldset>

      <div className="space-y-2">
        <label htmlFor="invoice-search" className="text-xs font-semibold text-slate-700">Invoice</label>
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-slate-400" />
          <input
            id="invoice-search"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by invoice number or client"
            className="w-full rounded-md border border-slate-300 py-2 pl-8 pr-3 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
          />
        </div>
        {invoices.loading ? (
          <p className="text-xs text-slate-500">Loading invoices…</p>
        ) : invoices.error ? (
          <p className="text-xs text-red-600" role="alert">{invoices.error}</p>
        ) : results.length === 0 ? (
          <p className="text-xs text-slate-500">No invoice matches the search.</p>
        ) : (
          <ul className="max-h-56 divide-y divide-slate-100 overflow-y-auto rounded-md border border-slate-200 bg-white" role="listbox" aria-label="Invoice search results">
            {results.map((inv) => {
              const active = selected && String(selected.invoiceId) === String(inv.invoiceId);
              return (
                <li key={inv.invoiceId}>
                  <button
                    type="button"
                    role="option"
                    aria-selected={Boolean(active)}
                    onClick={() => setSelected(inv)}
                    className={`flex w-full flex-wrap items-center justify-between gap-2 px-3 py-2 text-left text-sm ${active ? "bg-blue-50" : "hover:bg-slate-50"}`}
                  >
                    <span>
                      <span className="font-mono font-semibold text-slate-800">{inv.invoiceNumber}</span>
                      {inv.clientName && <span className="ml-2 text-slate-500">{inv.clientName}</span>}
                    </span>
                    <span className="text-xs text-slate-500">
                      {inv.amount != null && inv.currencyCode ? formatCurrency(inv.amount, inv.currencyCode) : ""}
                      {inv.status ? ` · ${String(inv.status).replace(/_/g, " ")}` : ""}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        {selected && (
          <p className="text-xs text-slate-600">
            Selected: <span className="font-mono font-semibold">{selected.invoiceNumber}</span>
            {selected.clientName ? ` · ${selected.clientName}` : ""}
          </p>
        )}
      </div>

      <div className="space-y-1">
        <label htmlFor="review-note" className="text-xs font-semibold text-slate-700">Note (optional)</label>
        <textarea
          id="review-note"
          rows={2}
          maxLength={500}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
        />
        <p className="text-right text-[11px] text-slate-400">{note.length}/500</p>
      </div>

      {formError && <p className="text-xs font-medium text-red-600" role="alert">{formError}</p>}

      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="outline" size="small" className="text-xs" onClick={() => setConfirm("dismiss")} disabled={submitting}>
          <Ban className="h-3.5 w-3.5" /> Dismiss — Not an AR Reply
        </Button>
        <Button variant="primary" size="small" className="text-xs" onClick={requestLink} disabled={submitting || invoices.loading}>
          <ClipboardCheck className="h-3.5 w-3.5" /> Confirm Invoice & Classification
        </Button>
      </div>

      <ConfirmationModal
        isOpen={confirm === "link"}
        title="Link email to invoice?"
        message="This links the email to the invoice below and creates the business record. It cannot be undone from this screen."
        confirmText="Link and Create Record"
        variant="primary"
        isLoading={submitting}
        onCancel={() => setConfirm(null)}
        onConfirm={() =>
          submit(
            { classification, invoiceId: selected?.invoiceId, dismiss: false, note },
            classification === EMAIL_CLASSIFICATION.PAYMENT_COMPLETED
              ? "Email linked; payment confirmation created."
              : "Email linked; customer issue created."
          )
        }
      >
        <dl className="space-y-1 text-sm">
          <div className="flex justify-between gap-3"><dt className="text-slate-500">Invoice</dt><dd className="font-mono font-semibold">{selected?.invoiceNumber}</dd></div>
          {selected?.clientName && <div className="flex justify-between gap-3"><dt className="text-slate-500">Client</dt><dd>{selected.clientName}</dd></div>}
          <div className="flex justify-between gap-3"><dt className="text-slate-500">Classification</dt><dd><StatusPill value={classification} /></dd></div>
          <div className="flex justify-between gap-3"><dt className="text-slate-500">Sender</dt><dd className="truncate">{email.fromAddress}</dd></div>
        </dl>
      </ConfirmationModal>

      <ConfirmationModal
        isOpen={confirm === "dismiss"}
        title="Dismiss this email?"
        message="The email will be marked as not an AR reply and moved to Ignored. No payment confirmation or issue is created."
        confirmText="Dismiss Email"
        isLoading={submitting}
        onCancel={() => setConfirm(null)}
        onConfirm={() => submit({ dismiss: true, note }, "Email dismissed as not an AR reply.")}
      />
    </div>
  );
}

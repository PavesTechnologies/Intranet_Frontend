import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  ArrowLeft,
  RefreshCw,
  Pencil,
  Send,
  CheckCircle2,
  XCircle,
  BookCheck,
  Split,
  Undo2,
  Wallet,
  FileText,
  History,
  Receipt,
  ShieldCheck,
  Paperclip,
  Scale,
  AlertTriangle,
  Info,
} from "lucide-react";

import Button from "../../../components/Button/Button";
import ConfirmationModal from "../../../components/confirmation_modal/ConfirmationModal";
import { showStatusToast } from "../../../components/toastfy/toast";
import { ConsoleHeader } from "../components/receivables/ConsoleUI";
import { Section, Field, ErrorBanner, SkeletonRows, AttachmentList } from "../components/inbox/InboxUI";
import useInboxRoles from "../components/inbox/useInboxRoles";
import AllocationDialog from "../components/payments/AllocationDialog";
import { TaxPill, rateText } from "../components/tax/TaxUI";
import PaymentDocuments from "../components/payments/PaymentDocuments";
import { PaymentPill, Money, ReasonDialog, Timeline, PAYMENT_PATHS, shortId } from "../components/payments/PaymentUI";
import { formatDisplayDate, formatDisplayDateTime } from "../utils/format";
import { TdsDualAmount } from "../components/tax/InvoiceTaxPanels";
import { isForeignCurrencyTds } from "../services/taxComplianceService";
import { getErrorMessage, getPaymentConfirmation, fetchEmailAttachment } from "../services/incomingEmailService";
import {
  getPayment,
  getInvoiceBalance,
  submitPayment,
  approvePayment,
  rejectPayment,
  unallocatePayment,
  requestPaymentReversal,
  approvePaymentReversal,
  rejectPaymentReversal,
  paymentActions,
  paymentLabel,
  paymentEventLabel,
  formatMoney,
  PAYMENT_STATUS,
  ALLOCATION_STATUS,
  LIMITS,
} from "../services/paymentTrackingService";

/** Current backend balance of every invoice this payment touched. */
function InvoiceBalances({ invoiceIds, reloadKey }) {
  const [state, setState] = useState({ rows: [], loading: true });
  const key = invoiceIds.join(",");
  useEffect(() => {
    let alive = true;
    if (!invoiceIds.length) {
      setState({ rows: [], loading: false });
      return undefined;
    }
    setState((s) => ({ ...s, loading: true }));
    Promise.all(
      invoiceIds.map((id) =>
        getInvoiceBalance(id)
          .then((b) => ({ id, balance: b, error: null }))
          .catch((err) => ({ id, balance: null, error: getErrorMessage(err, "Balance unavailable.") }))
      )
    ).then((rows) => alive && setState({ rows, loading: false }));
    return () => {
      alive = false;
    };
  }, [key, reloadKey]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!invoiceIds.length) return <p className="text-sm text-slate-500">This payment has not been allocated to any invoice.</p>;
  if (state.loading) return <SkeletonRows rows={2} />;
  return (
    <ul className="divide-y divide-slate-100">
      {state.rows.map(({ id, balance, error }) => (
        <li key={id} className="flex flex-wrap items-center justify-between gap-2 py-2">
          <Link to={PAYMENT_PATHS.invoice(id)} className="font-mono text-xs font-semibold text-blue-700 hover:underline">
            {balance?.invoiceNumber || shortId(id)}
          </Link>
          {error ? (
            <span className="text-xs text-red-600">{error}</span>
          ) : (
            <span className="flex items-center gap-2 text-sm">
              <span className="text-xs text-slate-500">Outstanding</span>
              <Money amount={balance.outstandingBalance} currency={balance.currencyCode} className="font-semibold" />
              <PaymentPill value={balance.paymentStatus} />
            </span>
          )}
        </li>
      ))}
    </ul>
  );
}

/**
 * One payment: details, the separated reported / verified / posted figures,
 * status-driven actions, allocations, reversals, documents and full history.
 * Every action calls the backend and replaces the page data with the
 * PaymentDetail it returns.
 */
export default function PaymentDetail() {
  const { paymentId } = useParams();
  const navigate = useNavigate();
  const roles = useInboxRoles();
  const [state, setState] = useState({ data: null, loading: true, error: null });
  const [confirmation, setConfirmation] = useState(null);
  const [dialog, setDialog] = useState(null); // { type, allocation? }
  const [submitBusy, setSubmitBusy] = useState(false);
  const [balanceKey, setBalanceKey] = useState(0);
  const busyRef = useRef(false);

  const load = useCallback(async () => {
    setState((s) => ({ ...s, loading: true, error: null }));
    try {
      setState({ data: await getPayment(paymentId), loading: false, error: null });
    } catch (err) {
      setState({ data: null, loading: false, error: getErrorMessage(err, "The payment could not be loaded.") });
    }
  }, [paymentId]);

  useEffect(() => {
    load();
  }, [load]);

  const confirmationId = state.data?.payment.paymentConfirmationId;
  useEffect(() => {
    if (!confirmationId) {
      setConfirmation(null);
      return undefined;
    }
    let alive = true;
    getPaymentConfirmation(confirmationId)
      .then((c) => alive && setConfirmation(c))
      .catch(() => alive && setConfirmation(null));
    return () => {
      alive = false;
    };
  }, [confirmationId]);

  const applied = (detail, message) => {
    setState({ data: detail, loading: false, error: null });
    setBalanceKey((k) => k + 1);
    setDialog(null);
    if (message) showStatusToast(message, "success");
  };

  /** For ReasonDialog: run the request, or throw a readable error for the dialog to show. */
  const reasoned = (fn, message, fallback) => async (text) => {
    try {
      const result = await fn(text);
      applied(result.detail || result, result.message || message);
    } catch (err) {
      throw new Error(getErrorMessage(err, fallback));
    }
  };

  const submitForApproval = async () => {
    if (busyRef.current) return;
    busyRef.current = true;
    setSubmitBusy(true);
    try {
      applied(await submitPayment(paymentId), "Payment submitted for approval.");
    } catch (err) {
      showStatusToast(getErrorMessage(err, "The payment could not be submitted."), "error");
    } finally {
      busyRef.current = false;
      setSubmitBusy(false);
    }
  };

  const detail = state.data;
  const p = detail?.payment;
  const actions = useMemo(() => (detail ? paymentActions(detail, roles) : null), [detail, roles]);
  const allocatedInvoiceIds = useMemo(
    () => Array.from(new Set((detail?.allocations || []).map((a) => a.invoiceId).filter(Boolean).map(String))),
    [detail]
  );
  const activeAllocations = (detail?.allocations || []).filter((a) => a.status === ALLOCATION_STATUS.ACTIVE);

  if (state.loading && !detail) {
    return (
      <div className="space-y-4">
        <SkeletonRows rows={8} />
      </div>
    );
  }
  if (state.error && !detail) {
    return (
      <div className="space-y-4">
        <Link to={PAYMENT_PATHS.list} className="inline-flex items-center gap-1 text-sm font-medium text-blue-700 hover:underline">
          <ArrowLeft className="h-4 w-4" /> Back to Payment Tracking
        </Link>
        <ErrorBanner message={state.error} onRetry={load} />
      </div>
    );
  }
  if (!detail) return null;

  const isPosted = p.status === PAYMENT_STATUS.POSTED;
  const reported = confirmation?.confirmation;

  const historyItems = detail.history.map((e) => ({
    title: paymentEventLabel(e.eventType),
    badge: e.toStatus && e.fromStatus !== e.toStatus ? <PaymentPill value={e.toStatus} /> : null,
    amount: e.amount != null ? formatMoney(e.amount, p.currencyCode) : null,
    actor: e.actorName,
    at: e.occurredAt,
    note: e.note,
  }));

  return (
    <div className="space-y-5">
      <Link to={PAYMENT_PATHS.list} className="inline-flex items-center gap-1 text-sm font-medium text-blue-700 hover:underline">
        <ArrowLeft className="h-4 w-4" /> Back to Payment Tracking
      </Link>

      <ConsoleHeader
        eyebrow="Payment Tracking"
        tagline={p.clientName || "Payment"}
        title={`Payment ${shortId(p.paymentId)}`}
        subtitle={`${formatMoney(p.amount, p.currencyCode)} · ${p.paymentDate ? formatDisplayDate(p.paymentDate) : "no date"} · ${paymentLabel(p.paymentMethod)}`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <PaymentPill value={p.status} />
            {p.applicationState && <PaymentPill value={p.applicationState} />}
            <Button variant="outline" size="small" onClick={load} disabled={state.loading}>
              <RefreshCw className={`h-3.5 w-3.5 ${state.loading ? "animate-spin" : ""}`} /> Refresh
            </Button>
          </div>
        }
      />

      {state.error && <ErrorBanner message={state.error} onRetry={load} />}

      {p.status === PAYMENT_STATUS.REJECTED && (
        <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800" role="alert">
          Rejected by {detail.rejectedBy || "—"} on {formatDisplayDateTime(detail.rejectedAt)}: {detail.rejectionReason || "—"}
        </div>
      )}
      {p.status === PAYMENT_STATUS.REVERSED && (
        <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800" role="alert">
          Reversed on {formatDisplayDateTime(detail.reversedAt)}. The record and its history are kept; its allocations were released.
        </div>
      )}

      {/* Actions */}
      <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm" aria-label="Payment actions">
        <p className="mb-3 flex items-start gap-2 text-xs text-slate-500">
          <Info className="mt-0.5 h-3.5 w-3.5 flex-shrink-0" />
          {detail.approvalRequired
            ? "Payment approval is configured: a Finance Manager other than the recorder must approve before posting."
            : "Payment approval is not configured: a draft payment can be posted directly."}{" "}
          {detail.reversalApprovalRequired
            ? "Reversals need Finance Manager approval."
            : "Reversals take effect immediately."}
        </p>
        <div className="flex flex-wrap gap-2">
          {actions.canEdit && (
            <Button variant="outline" size="small" onClick={() => navigate(PAYMENT_PATHS.edit(p.paymentId))}>
              <Pencil className="h-3.5 w-3.5" /> Edit Draft
            </Button>
          )}
          {actions.canSubmit && (
            <Button variant="primary" size="small" onClick={() => setDialog({ type: "submit" })}>
              <Send className="h-3.5 w-3.5" /> Submit for Approval
            </Button>
          )}
          {actions.showApprove && (
            <span title={actions.approveBlockedReason || undefined}>
              <Button variant="primary" size="small" onClick={() => setDialog({ type: "approve" })} disabled={Boolean(actions.approveBlockedReason)}>
                <CheckCircle2 className="h-3.5 w-3.5" /> Approve Payment
              </Button>
            </span>
          )}
          {actions.canPost && (
            <Button variant="primary" size="small" onClick={() => setDialog({ type: "post" })}>
              <BookCheck className="h-3.5 w-3.5" /> Post Payment
            </Button>
          )}
          {actions.canAllocate && (
            <Button variant="primary" size="small" onClick={() => setDialog({ type: "allocate" })}>
              <Split className="h-3.5 w-3.5" /> Allocate to Invoices
            </Button>
          )}
          {actions.canReject && (
            <Button variant="outline" size="small" onClick={() => setDialog({ type: "reject" })}>
              <XCircle className="h-3.5 w-3.5" /> {p.status === PAYMENT_STATUS.DRAFT ? "Reject / Discard Draft" : "Reject Payment"}
            </Button>
          )}
          {actions.canReverse && (
            <Button variant="danger" size="small" onClick={() => setDialog({ type: "reverse" })}>
              <Undo2 className="h-3.5 w-3.5" /> Reverse Payment
            </Button>
          )}
          {actions.showReversalDecision && (
            <>
              <span title={actions.reversalBlockedReason || undefined}>
                <Button variant="danger" size="small" onClick={() => setDialog({ type: "approveReversal" })} disabled={Boolean(actions.reversalBlockedReason)}>
                  <CheckCircle2 className="h-3.5 w-3.5" /> Approve Reversal
                </Button>
              </span>
              <span title={actions.reversalBlockedReason || undefined}>
                <Button variant="outline" size="small" onClick={() => setDialog({ type: "rejectReversal" })} disabled={Boolean(actions.reversalBlockedReason)}>
                  <XCircle className="h-3.5 w-3.5" /> Reject Reversal
                </Button>
              </span>
            </>
          )}
        </div>
        {actions.approveBlockedReason && <p className="mt-2 text-xs text-amber-700">{actions.approveBlockedReason}</p>}
        {p.status === PAYMENT_STATUS.PENDING_APPROVAL && !roles.isManager && (
          <p className="mt-2 text-xs text-slate-500">Awaiting approval by a Finance Manager.</p>
        )}
        {actions.pendingReversal && (
          <p className="mt-2 flex items-start gap-1.5 text-xs text-amber-700">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 flex-shrink-0" />
            Reversal requested by {actions.pendingReversal.requestedBy || "—"} on {formatDisplayDateTime(actions.pendingReversal.requestedAt)} — awaiting Finance Manager decision.
            {actions.reversalBlockedReason ? ` ${actions.reversalBlockedReason}` : ""}
          </p>
        )}
        {[PAYMENT_STATUS.REJECTED, PAYMENT_STATUS.REVERSED].includes(p.status) && (
          <p className="text-xs text-slate-500">No further action is possible on a {paymentLabel(p.status).toLowerCase()} payment.</p>
        )}
      </section>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
        <div className="space-y-5 xl:col-span-2">
          <Section title="Amounts" icon={Scale}>
            <dl className="grid grid-cols-2 gap-3 sm:grid-cols-5">
              <Field label="Client reported">
                {reported ? <Money amount={reported.reportedAmount} currency={reported.reportedCurrency} /> : p.paymentConfirmationId ? "…" : "Manual entry"}
              </Field>
              <Field label="Bank verified">
                <Money amount={p.amount} currency={p.currencyCode} className="font-semibold" />
              </Field>
              <Field label="Posted">{isPosted || p.status === PAYMENT_STATUS.REVERSED ? <Money amount={p.amount} currency={p.currencyCode} /> : "Not posted"}</Field>
              <Field label="Allocated">{isPosted ? <Money amount={p.allocatedAmount} currency={p.currencyCode} /> : "—"}</Field>
              <Field label="Unapplied">{isPosted ? <Money amount={p.unappliedAmount} currency={p.currencyCode} className="font-semibold" /> : "—"}</Field>
            </dl>
            {isPosted && (p.unappliedAmount || 0) > 0 && (
              <p className="mt-3 rounded-md border border-amber-200 bg-amber-50 p-2 text-xs text-amber-800">
                {formatMoney(p.unappliedAmount, p.currencyCode)} is unapplied (on account). Allocate it to outstanding invoices of this customer, or keep it as excess payment.
              </p>
            )}
          </Section>

          <Section title="Payment Information" icon={Wallet}>
            <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              <Field label="Payment ID"><span className="font-mono text-xs">{p.paymentId}</span></Field>
              <Field label="Customer">{p.clientName || "—"}</Field>
              <Field label="Source">
                {p.paymentConfirmationId ? (
                  <Link to={PAYMENT_PATHS.confirmation(p.paymentConfirmationId)} className="font-mono text-xs font-semibold text-blue-700 hover:underline">
                    Confirmation {shortId(p.paymentConfirmationId)}
                  </Link>
                ) : (
                  "Manual entry"
                )}
              </Field>
              <Field label="Amount"><Money amount={p.amount} currency={p.currencyCode} /></Field>
              <Field label="Payment date">{p.paymentDate ? formatDisplayDate(p.paymentDate) : "—"}</Field>
              <Field label="Bank credit date">{detail.valueDate ? formatDisplayDate(detail.valueDate) : "—"}</Field>
              <Field label="Payment method">{paymentLabel(p.paymentMethod)}</Field>
              <Field label="Transaction ref / UTR">{p.transactionReference || "—"}</Field>
              <Field label="Receiving bank account">{detail.bankAccountReference || "—"}</Field>
              <Field label="Payer name">{detail.payerName || "—"}</Field>
              <Field label="Payer details">{detail.payerDetails || "—"}</Field>
              <Field label="Recorded">{detail.createdBy || "—"} · {formatDisplayDateTime(p.createdAt)}</Field>
              {detail.remarks && <Field label="Remarks" wide>{detail.remarks}</Field>}
            </dl>
          </Section>

          <Section title={`Allocations (${detail.allocations.length})`} icon={Split}>
            {detail.allocations.length === 0 ? (
              <p className="text-sm text-slate-500">{isPosted ? "Nothing allocated yet — the full amount is unapplied." : "Allocations are made when the payment is posted."}</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="min-w-full text-sm" aria-label="Payment allocations">
                  <thead className="text-left text-[11px] uppercase tracking-wide text-slate-500">
                    <tr>
                      <th className="py-1 pr-3">Invoice</th>
                      <th className="py-1 pr-3 text-right">Amount</th>
                      <th className="py-1 pr-3">Status</th>
                      <th className="py-1 pr-3">Allocated</th>
                      <th className="py-1 pr-3">Undone</th>
                      <th className="py-1" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {detail.allocations.map((a) => (
                      <tr key={a.allocationId}>
                        <td className="py-2 pr-3">
                          <Link to={PAYMENT_PATHS.invoice(a.invoiceId)} className="font-mono text-xs font-semibold text-blue-700 hover:underline">
                            {a.invoiceNumber || shortId(a.invoiceId)}
                          </Link>
                        </td>
                        <td className="py-2 pr-3 text-right"><Money amount={a.amount} currency={p.currencyCode} /></td>
                        <td className="py-2 pr-3"><PaymentPill value={a.status} /></td>
                        <td className="py-2 pr-3 text-xs text-slate-600">{a.allocatedBy || "—"} · {formatDisplayDateTime(a.allocatedAt)}</td>
                        <td className="py-2 pr-3 text-xs text-slate-600">
                          {a.unallocatedAt ? (
                            <>
                              {a.unallocatedBy || "—"} · {formatDisplayDateTime(a.unallocatedAt)}
                              {a.unallocationReason && <span className="block text-slate-500">{a.unallocationReason}</span>}
                            </>
                          ) : (
                            "—"
                          )}
                        </td>
                        <td className="py-2 text-right">
                          {actions.canUnallocate && a.status === ALLOCATION_STATUS.ACTIVE && (
                            <Button variant="outline" size="small" className="text-xs" onClick={() => setDialog({ type: "unallocate", allocation: a })}>
                              Unallocate
                            </Button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Section>

          {detail.tdsDeductions?.length > 0 && (
            <Section title={`Customer TDS (${detail.tdsDeductions.length})`} icon={Receipt}>
              <PaymentTdsTable deductions={detail.tdsDeductions} currency={p.currencyCode} />
            </Section>
          )}

          <Section title="Invoice Balances" icon={Receipt}>
            <InvoiceBalances invoiceIds={allocatedInvoiceIds} reloadKey={balanceKey} />
          </Section>

          {detail.reversals.length > 0 && (
            <Section title="Reversals" icon={Undo2}>
              <ul className="space-y-3">
                {detail.reversals.map((r) => (
                  <li key={r.reversalId} className="rounded-md border border-slate-200 p-3 text-sm">
                    <div className="flex flex-wrap items-center gap-2">
                      <PaymentPill value={r.status} />
                      <span className="text-xs text-slate-500">Requested by {r.requestedBy || "—"} · {formatDisplayDateTime(r.requestedAt)}</span>
                    </div>
                    <p className="mt-1 text-slate-700">{r.reason}</p>
                    {r.decidedAt && (
                      <p className="mt-1 text-xs text-slate-500">
                        Decided by {r.decidedBy || "—"} · {formatDisplayDateTime(r.decidedAt)}
                        {r.decisionComment ? ` — ${r.decisionComment}` : ""}
                      </p>
                    )}
                    {r.reversedAllocationAmount != null && (
                      <p className="mt-1 text-xs text-slate-600">Released allocations: {formatMoney(r.reversedAllocationAmount, p.currencyCode)}</p>
                    )}
                  </li>
                ))}
              </ul>
            </Section>
          )}

          <Section title="Payment History" icon={History}>
            <Timeline items={historyItems} />
          </Section>
        </div>

        <div className="space-y-5">
          <Section title="Verification, Approval & Posting" icon={ShieldCheck}>
            <dl className="grid grid-cols-1 gap-3">
              <Field label="Verified against the bank">
                {detail.verifiedAt ? `${detail.verifiedBy || "—"} · ${formatDisplayDateTime(detail.verifiedAt)}` : "—"}
              </Field>
              {detail.verificationRemarks && <Field label="Verification remarks">{detail.verificationRemarks}</Field>}
              <Field label="Approval">
                {detail.approvedAt
                  ? `${detail.approvedBy || "—"} · ${formatDisplayDateTime(detail.approvedAt)}`
                  : detail.approvalRequired
                    ? "Required — not approved yet"
                    : "Not required (not configured)"}
              </Field>
              {detail.approvalComment && <Field label="Approval comment">{detail.approvalComment}</Field>}
              <Field label="Posted">{detail.postedAt ? `${detail.postedBy || "—"} · ${formatDisplayDateTime(detail.postedAt)}` : "Not posted"}</Field>
              {detail.rejectedAt && <Field label="Rejected">{`${detail.rejectedBy || "—"} · ${formatDisplayDateTime(detail.rejectedAt)} — ${detail.rejectionReason || ""}`}</Field>}
            </dl>
          </Section>

          {reported && (
            <Section title="Client-Reported (unverified)" icon={FileText}>
              <dl className="grid grid-cols-2 gap-3">
                <Field label="Reported amount"><Money amount={reported.reportedAmount} currency={reported.reportedCurrency} /></Field>
                <Field label="Reported date">{reported.reportedPaymentDate ? formatDisplayDate(reported.reportedPaymentDate) : "—"}</Field>
                <Field label="Reported reference">{reported.transactionReference || "—"}</Field>
                <Field label="Invoice named">{reported.invoiceNumber || "—"}</Field>
              </dl>
            </Section>
          )}

          <Section title={`Client Receipts (${detail.clientReceipts.length})`} icon={Paperclip}>
            <AttachmentList
              items={detail.clientReceipts}
              fetchFile={(a) => fetchEmailAttachment(detail.incomingEmailId, a)}
              emptyMessage={p.paymentConfirmationId ? "The client attached no receipt." : "Manual entry — no client email."}
            />
          </Section>

          <Section title={`Supporting Documents (${detail.documents.length})`} icon={FileText}>
            <PaymentDocuments
              paymentId={p.paymentId}
              documents={detail.documents}
              canUpload={actions.canUpload}
              onUploaded={(d) => applied(d, "Document added.")}
            />
          </Section>
        </div>
      </div>

      {/* Dialogs */}
      <ConfirmationModal
        isOpen={dialog?.type === "submit"}
        title="Submit for approval"
        message={`Submit ${formatMoney(p.amount, p.currencyCode)} from ${p.clientName || "this customer"} for Finance Manager approval? The draft can no longer be edited while it is awaiting approval.`}
        confirmText="Submit"
        variant="primary"
        isLoading={submitBusy}
        onConfirm={submitForApproval}
        onCancel={() => setDialog(null)}
      />

      <AllocationDialog
        open={dialog?.type === "post" || dialog?.type === "allocate"}
        mode={dialog?.type === "post" ? "post" : "allocate"}
        payment={p}
        onClose={() => setDialog(null)}
        onDone={applied}
      />

      <ReasonDialog
        open={dialog?.type === "approve"}
        title="Approve payment"
        message={`Approve ${formatMoney(p.amount, p.currencyCode)} from ${p.clientName || "this customer"}. After approval the payment can be posted.`}
        fieldLabel="Approval comment"
        required={false}
        maxLength={LIMITS.comment}
        confirmText="Approve"
        variant="primary"
        onConfirm={reasoned((c) => approvePayment(paymentId, c), "Payment approved.", "The payment could not be approved.")}
        onClose={() => setDialog(null)}
      />

      <ReasonDialog
        open={dialog?.type === "reject"}
        title={p.status === PAYMENT_STATUS.DRAFT ? "Reject draft payment" : "Reject payment"}
        message={
          p.paymentConfirmationId
            ? "The payment is kept as rejected history. Its client confirmation returns to Pending Verification so a corrected entry can be made."
            : "The payment is kept as rejected history; its transaction reference becomes free for a corrected entry."
        }
        fieldLabel="Rejection reason"
        maxLength={LIMITS.reason}
        confirmText="Reject Payment"
        onConfirm={reasoned((r) => rejectPayment(paymentId, r), "Payment rejected.", "The payment could not be rejected.")}
        onClose={() => setDialog(null)}
      />

      <ReasonDialog
        open={dialog?.type === "unallocate"}
        title="Unallocate"
        message="The amount returns to the payment's unapplied balance and to the invoice's outstanding balance. The original allocation is kept in the history."
        fieldLabel="Reason"
        maxLength={LIMITS.reason}
        confirmText="Unallocate"
        onConfirm={reasoned(
          (r) => unallocatePayment(paymentId, dialog.allocation.allocationId, r),
          "Allocation undone.",
          "The allocation could not be undone."
        )}
        onClose={() => setDialog(null)}
      >
        {dialog?.allocation && (
          <dl className="mb-3 grid grid-cols-2 gap-2 rounded-md border border-slate-200 bg-slate-50 p-3 text-sm">
            <Field label="Invoice">{dialog.allocation.invoiceNumber || shortId(dialog.allocation.invoiceId)}</Field>
            <Field label="Amount"><Money amount={dialog.allocation.amount} currency={p.currencyCode} /></Field>
            <Field label="Allocated by">{dialog.allocation.allocatedBy || "—"}</Field>
            <Field label="Allocated on">{formatDisplayDateTime(dialog.allocation.allocatedAt)}</Field>
          </dl>
        )}
      </ReasonDialog>

      <ReasonDialog
        open={dialog?.type === "reverse"}
        title="Reverse payment"
        message={
          detail.reversalApprovalRequired
            ? "The reversal request goes to a Finance Manager (not you) for approval. Until then the payment stays posted."
            : "The payment is reversed immediately: all its active allocations are released and the invoice balances are recomputed. The original record is kept."
        }
        fieldLabel="Reversal reason"
        maxLength={LIMITS.reason}
        confirmText={detail.reversalApprovalRequired ? "Request Reversal" : "Reverse Payment"}
        onConfirm={reasoned((r) => requestPaymentReversal(paymentId, r), null, "The payment could not be reversed.")}
        onClose={() => setDialog(null)}
      >
        <div className="mb-3 rounded-md border border-slate-200 bg-slate-50 p-3 text-sm">
          <p>
            Payment <span className="font-mono">{shortId(p.paymentId)}</span> · <Money amount={p.amount} currency={p.currencyCode} className="font-semibold" /> · {p.clientName || "—"}
          </p>
          {activeAllocations.length > 0 ? (
            <ul className="mt-2 list-disc pl-5 text-xs text-slate-600">
              {activeAllocations.map((a) => (
                <li key={a.allocationId}>
                  {a.invoiceNumber || shortId(a.invoiceId)}: {formatMoney(a.amount, p.currencyCode)} will be released
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-1 text-xs text-slate-500">No active allocation.</p>
          )}
        </div>
      </ReasonDialog>

      <ReasonDialog
        open={dialog?.type === "approveReversal"}
        title="Approve reversal"
        message={`Reason given: ${actions.pendingReversal?.reason || "—"}. Approving reverses the payment now and releases its allocations.`}
        fieldLabel="Comment"
        required={false}
        maxLength={LIMITS.comment}
        confirmText="Approve Reversal"
        onConfirm={reasoned((c) => approvePaymentReversal(paymentId, c), "Payment reversed.", "The reversal could not be approved.")}
        onClose={() => setDialog(null)}
      />

      <ReasonDialog
        open={dialog?.type === "rejectReversal"}
        title="Reject reversal"
        message="The payment stays posted with its allocations."
        fieldLabel="Reason"
        maxLength={LIMITS.reason}
        confirmText="Reject Reversal"
        onConfirm={reasoned((r) => rejectPaymentReversal(paymentId, r), "Reversal rejected.", "The reversal could not be rejected.")}
        onClose={() => setDialog(null)}
      />
    </div>
  );
}

/** TDS the customer deducted, recorded with this payment (separate from the bank amount; evidence reconciled later). */
function PaymentTdsTable({ deductions, currency }) {
  return (
    <div className="overflow-x-auto rounded-lg border border-slate-200">
      <table className="min-w-full text-sm" aria-label="Customer TDS with this payment">
        <thead className="bg-slate-50 text-left text-[11px] uppercase tracking-wide text-slate-500">
          <tr>
            <th className="px-3 py-2">Invoice</th>
            <th className="px-3 py-2">Section</th>
            <th className="px-3 py-2 text-right">Base</th>
            <th className="px-3 py-2 text-right">Rate</th>
            <th className="px-3 py-2 text-right">TDS deducted</th>
            <th className="px-3 py-2">Deduction date</th>
            <th className="px-3 py-2">Status</th>
            <th className="px-3 py-2">Reconciliation</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {deductions.map((d) => (
            <tr key={d.tdsDeductionId}>
              <td className="px-3 py-2 font-mono text-xs font-semibold">{d.invoiceNumber || "—"}</td>
              <td className="px-3 py-2 font-mono text-xs">{d.sectionCode || "—"}</td>
              <td className="px-3 py-2 text-right"><Money amount={d.baseAmount} currency={d.currencyCode || currency} /></td>
              <td className="px-3 py-2 text-right">{rateText(d.tdsRate)}</td>
              <td className="px-3 py-2 text-right font-semibold">
                {/* Foreign-currency invoice: the INR deducted over its invoice-currency equivalent (backend values). */}
                {isForeignCurrencyTds(d.currencyCode, d.reportingCurrency) ? <TdsDualAmount deduction={d} /> : <Money amount={d.deductedAmount} currency={d.currencyCode || currency} />}
              </td>
              <td className="px-3 py-2">{d.deductionDate ? formatDisplayDate(d.deductionDate) : "—"}</td>
              <td className="px-3 py-2"><TaxPill value={d.status} /></td>
              <td className="px-3 py-2">
                <TaxPill value={d.reconciliationStatus} />
                {d.evidencePending && d.status === "ACTIVE" && <span className="ml-1 text-[11px] text-amber-700">Tax credit not verified</span>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

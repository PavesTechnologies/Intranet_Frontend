import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, Info } from "lucide-react";

import Button from "../../../../components/Button/Button";
import { ErrorBanner, SkeletonRows } from "../inbox/InboxUI";
import { Dialog, Money, PaymentPill, inputClass } from "./PaymentUI";
import { formatDisplayDate } from "../../utils/format";
import { getErrorMessage } from "../../services/incomingEmailService";
import {
  getEligibleInvoices,
  postPayment,
  allocatePayment,
  validateAllocations,
  newIdempotencyKey,
  amountToMinor,
  minorToAmount,
  minorToInput,
  formatMoney,
} from "../../services/paymentTrackingService";

/**
 * Post a payment (optionally allocating it in the same request) or allocate a
 * posted payment's unapplied amount. Eligible invoices come from the backend
 * (same client, same currency, sent, outstanding > 0). Amounts entered here
 * are checked against the backend's figures before sending; the backend
 * re-validates under locks and recomputes every balance.
 *
 * mode: "post" | "allocate"
 */
export default function AllocationDialog({ open, mode, payment, onClose, onDone }) {
  const [invoices, setInvoices] = useState({ rows: [], loading: false, error: null });
  const [amounts, setAmounts] = useState({}); // invoiceId → amount text (selected rows only)
  const [step, setStep] = useState("edit");
  const [submitError, setSubmitError] = useState(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const keyRef = useRef(null);

  const isPost = mode === "post";
  const currency = payment?.currencyCode;
  // Posting: nothing is allocated yet, so the whole amount is available. Allocating: the backend's unapplied amount.
  const available = isPost ? payment?.amount : payment?.unappliedAmount;

  const load = useCallback(async () => {
    if (!payment?.clientId) return;
    setInvoices({ rows: [], loading: true, error: null });
    try {
      const rows = await getEligibleInvoices(payment.clientId, currency);
      setInvoices({ rows, loading: false, error: null });
    } catch (err) {
      setInvoices({ rows: [], loading: false, error: getErrorMessage(err, "Outstanding invoices could not be loaded.") });
    }
  }, [payment?.clientId, currency]);

  useEffect(() => {
    if (!open) return;
    setAmounts({});
    setStep("edit");
    setSubmitError(null);
    keyRef.current = newIdempotencyKey();
    load();
  }, [open, load]);

  const selected = useMemo(
    () =>
      invoices.rows
        .filter((inv) => Object.prototype.hasOwnProperty.call(amounts, String(inv.invoiceId)))
        .map((inv) => ({ ...inv, amountText: amounts[String(inv.invoiceId)] })),
    [invoices.rows, amounts]
  );

  const check = useMemo(() => validateAllocations(selected, available), [selected, available]);
  const hasLineErrors = Object.keys(check.lineErrors).length > 0;
  const needsLine = !isPost && selected.length === 0;
  const canContinue = !hasLineErrors && !check.error && !needsLine && !invoices.loading;

  const toggle = (inv) => {
    const id = String(inv.invoiceId);
    setAmounts((prev) => {
      const next = { ...prev };
      if (id in next) {
        delete next[id];
        return next;
      }
      const used = validateAllocations(
        invoices.rows.filter((r) => String(r.invoiceId) in prev).map((r) => ({ ...r, amountText: prev[String(r.invoiceId)] })),
        available
      );
      const outstanding = amountToMinor(inv.outstandingBalance) ?? 0;
      const fill = Math.min(outstanding, Math.max(0, used.remainingMinor));
      next[id] = fill > 0 ? minorToInput(fill) : "";
      return next;
    });
  };

  const submit = async () => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setSubmitError(null);
    try {
      const allocations = selected.map((s) => ({ invoiceId: s.invoiceId, amountText: s.amountText }));
      const detail = isPost
        ? await postPayment(payment.paymentId, { allocations, idempotencyKey: keyRef.current })
        : await allocatePayment(payment.paymentId, { allocations, idempotencyKey: keyRef.current });
      onDone(detail, isPost ? "Payment posted." : "Payment allocated.");
    } catch (err) {
      setSubmitError(getErrorMessage(err, isPost ? "The payment could not be posted." : "The payment could not be allocated."));
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const title = isPost ? "Post Payment" : "Allocate Payment";

  const footer =
    step === "edit" ? (
      <>
        <Button variant="outline" size="small" onClick={onClose}>
          Cancel
        </Button>
        <Button variant="primary" size="small" onClick={() => setStep("confirm")} disabled={!canContinue}>
          Review {isPost ? "and Post" : "Allocation"}
        </Button>
      </>
    ) : (
      <>
        <Button variant="outline" size="small" onClick={() => setStep("edit")} disabled={busy}>
          Back
        </Button>
        <Button variant="primary" size="small" onClick={submit} loading={busy} loadingText="Processing...">
          {isPost ? "Confirm and Post" : "Confirm Allocation"}
        </Button>
      </>
    );

  return (
    <Dialog open={open} title={title} onClose={onClose} busy={busy} size="xl" footer={footer}>
      <dl className="mb-4 grid grid-cols-2 gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3 sm:grid-cols-4">
        <div>
          <dt className="text-[11px] uppercase tracking-wide text-slate-400">Customer</dt>
          <dd className="text-sm font-medium text-slate-800">{payment?.clientName || "—"}</dd>
        </div>
        <div>
          <dt className="text-[11px] uppercase tracking-wide text-slate-400">Payment amount</dt>
          <dd className="text-sm font-semibold"><Money amount={payment?.amount} currency={currency} /></dd>
        </div>
        <div>
          <dt className="text-[11px] uppercase tracking-wide text-slate-400">Available to allocate</dt>
          <dd className="text-sm font-semibold"><Money amount={available} currency={currency} /></dd>
        </div>
        <div>
          <dt className="text-[11px] uppercase tracking-wide text-slate-400">Payment currency</dt>
          <dd className="text-sm font-medium text-slate-800">{currency || "—"}</dd>
        </div>
      </dl>

      {step === "edit" ? (
        <>
          <p className="mb-3 flex items-start gap-2 text-xs text-slate-500">
            <Info className="mt-0.5 h-3.5 w-3.5 flex-shrink-0" />
            Only sent invoices of this customer in {currency || "the payment currency"} with an outstanding balance are listed.
            {isPost ? " You can post without allocating; the whole amount then stays unapplied." : ""} Any amount not allocated stays unapplied on the payment.
          </p>
          {invoices.loading ? (
            <SkeletonRows rows={4} />
          ) : invoices.error ? (
            <ErrorBanner message={invoices.error} onRetry={load} />
          ) : invoices.rows.length === 0 ? (
            <p className="rounded-lg border border-dashed border-slate-300 p-4 text-center text-sm text-slate-500">
              This customer has no outstanding {currency} invoices.{isPost ? " The payment can still be posted as unapplied." : ""}
            </p>
          ) : (
            <div className="overflow-x-auto rounded-lg border border-slate-200">
              <table className="min-w-full text-sm" aria-label="Eligible invoices">
                <thead className="bg-slate-50 text-left text-[11px] uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-3 py-2"><span className="sr-only">Select</span></th>
                    <th className="px-3 py-2">Invoice</th>
                    <th className="px-3 py-2">Invoice date</th>
                    <th className="px-3 py-2">Due date</th>
                    <th className="px-3 py-2 text-right">Invoice amount</th>
                    <th className="px-3 py-2 text-right">Paid to date</th>
                    <th className="px-3 py-2 text-right">Outstanding</th>
                    <th className="px-3 py-2">Status</th>
                    <th className="px-3 py-2">Allocate</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {invoices.rows.map((inv) => {
                    const id = String(inv.invoiceId);
                    const isSelected = id in amounts;
                    const gross = amountToMinor(inv.invoiceAmount);
                    const outstanding = amountToMinor(inv.outstandingBalance);
                    const paid = gross !== null && outstanding !== null ? gross - outstanding : null;
                    const lineError = check.lineErrors[inv.invoiceId];
                    return (
                      <tr key={id} className={isSelected ? "bg-blue-50/50" : ""}>
                        <td className="px-3 py-2">
                          <input type="checkbox" checked={isSelected} onChange={() => toggle(inv)} aria-label={`Select invoice ${inv.invoiceNumber}`} />
                        </td>
                        <td className="px-3 py-2 font-mono text-xs font-semibold text-slate-800">{inv.invoiceNumber || "—"}</td>
                        <td className="px-3 py-2 whitespace-nowrap text-slate-600">{inv.invoiceDate ? formatDisplayDate(inv.invoiceDate) : "—"}</td>
                        <td className="px-3 py-2 whitespace-nowrap text-slate-600">{inv.dueDate ? formatDisplayDate(inv.dueDate) : "—"}</td>
                        <td className="px-3 py-2 text-right whitespace-nowrap"><Money amount={inv.invoiceAmount} currency={inv.currencyCode} /></td>
                        <td className="px-3 py-2 text-right whitespace-nowrap text-slate-600"><Money amount={minorToAmount(paid)} currency={inv.currencyCode} /></td>
                        <td className="px-3 py-2 text-right whitespace-nowrap font-semibold"><Money amount={inv.outstandingBalance} currency={inv.currencyCode} /></td>
                        <td className="px-3 py-2"><PaymentPill value={inv.paymentStatus} /></td>
                        <td className="px-3 py-2">
                          {isSelected && (
                            <div className="w-36">
                              <input
                                type="text"
                                inputMode="decimal"
                                value={amounts[id]}
                                onChange={(e) => setAmounts((prev) => ({ ...prev, [id]: e.target.value }))}
                                className={`${inputClass(lineError)} !mt-0 text-right`}
                                aria-label={`Allocation amount for ${inv.invoiceNumber}`}
                                aria-invalid={Boolean(lineError)}
                              />
                              {lineError && <p className="mt-1 text-[11px] text-red-600" role="alert">{lineError}</p>}
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </>
      ) : (
        <div className="space-y-3">
          <p className="text-sm text-slate-600">
            {isPost
              ? "Posting records this payment as received money. The allocations below are applied in the same step; invoice balances and statuses are then recomputed by the system."
              : "These allocations reduce the invoices' outstanding balances, which the system recomputes."}
          </p>
          {selected.length ? (
            <table className="min-w-full text-sm" aria-label="Allocations to confirm">
              <thead className="text-left text-[11px] uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="py-1">Invoice</th>
                  <th className="py-1 text-right">Outstanding now</th>
                  <th className="py-1 text-right">Allocation</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {selected.map((s) => (
                  <tr key={s.invoiceId}>
                    <td className="py-1.5 font-mono text-xs">{s.invoiceNumber}</td>
                    <td className="py-1.5 text-right"><Money amount={s.outstandingBalance} currency={currency} /></td>
                    <td className="py-1.5 text-right font-semibold">{formatMoney(Number(s.amountText), currency)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">No invoice selected — the full amount stays unapplied after posting.</p>
          )}
        </div>
      )}

      <dl className="mt-4 grid grid-cols-2 gap-3 border-t border-slate-200 pt-3 text-sm">
        <div>
          <dt className="text-[11px] uppercase tracking-wide text-slate-400">Total allocated</dt>
          <dd className="font-semibold tabular-nums">{formatMoney(minorToAmount(check.totalMinor), currency)}</dd>
        </div>
        <div>
          <dt className="text-[11px] uppercase tracking-wide text-slate-400">Remains unapplied</dt>
          <dd className={`font-semibold tabular-nums ${check.remainingMinor < 0 ? "text-red-600" : "text-slate-800"}`}>
            {formatMoney(minorToAmount(check.remainingMinor), currency)}
          </dd>
        </div>
      </dl>
      {check.error && (
        <p className="mt-2 flex items-center gap-1.5 text-xs text-red-600" role="alert">
          <AlertTriangle className="h-3.5 w-3.5" /> {check.error}
        </p>
      )}
      {needsLine && step === "edit" && !invoices.loading && invoices.rows.length > 0 && (
        <p className="mt-2 text-xs text-slate-500">Select at least one invoice to allocate.</p>
      )}
      {submitError && (
        <div className="mt-3">
          <ErrorBanner message={submitError} />
        </div>
      )}
    </Dialog>
  );
}

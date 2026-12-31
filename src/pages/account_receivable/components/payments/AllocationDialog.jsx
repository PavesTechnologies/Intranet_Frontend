import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, Info } from "lucide-react";

import Button from "../../../../components/Button/Button";
import { ErrorBanner, SkeletonRows } from "../inbox/InboxUI";
import { Dialog, Money, PaymentPill, inputClass } from "./PaymentUI";
import { TdsLineFields, checkTdsLine, tdsLineFromExpected, tdsNotRecordableReason, ExpectedTdsHint, tdsAmountText } from "../tax/InvoiceTaxPanels";
import { getInvoiceSettlement, isForeignCurrencyTds, tdsReportingCurrency } from "../../services/taxComplianceService";
import { formatDisplayDate, formatCurrencyPrecise } from "../../utils/format";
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
import { todayIso } from "../../services/receivablesReportingService";

/**
 * Post a payment (optionally allocating it in the same request) or allocate a
 * posted payment's unapplied amount. Eligible invoices come from the backend
 * (same client, same currency, sent, outstanding > 0). Amounts entered here
 * are checked against the backend's figures before sending; the backend
 * re-validates under locks and recomputes every balance.
 *
 * mode: "post" | "allocate"
 *
 * Customer TDS: a selected invoice can carry the TDS the customer deducted
 * from it (AllocationLine.tds). The backend records it in the same
 * transaction; it settles the invoice without consuming cash, so a line may
 * be TDS-only (cash 0). Cash + TDS can never exceed the invoice's
 * outstanding balance; the backend re-checks this and recomputes every
 * balance. TDS is recorded as "deducted by customer" — evidence (Form 16A /
 * 26AS) is reconciled later, never at payment time.
 *
 * Foreign-currency invoice: the customer deducts TDS in INR. The amount is
 * entered in INR and sent as tdsAmountInr (never tdsAmount); the backend
 * converts it at the invoice's frozen exchange rate. Nothing is converted
 * here: the invoice-currency equivalent is shown only from backend values,
 * and cash + TDS is checked by the backend (it is in two currencies here).
 */
export default function AllocationDialog({ open, mode, payment, onClose, onDone }) {
  const [invoices, setInvoices] = useState({ rows: [], loading: false, error: null });
  const [amounts, setAmounts] = useState({}); // invoiceId → amount text (selected rows only)
  const [tds, setTds] = useState({}); // invoiceId → TdsLine form (only for lines where the customer deducted TDS)
  // invoiceId → { loading, expected, error }: the backend's expected TDS for a line, read when TDS is ticked.
  const [expectedTds, setExpectedTds] = useState({});
  const [step, setStep] = useState("edit");
  const [submitError, setSubmitError] = useState(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const keyRef = useRef(null);

  const isPost = mode === "post";
  const lineForeign = (inv) => isForeignCurrencyTds(inv?.currencyCode, expectedTds[String(inv?.invoiceId)]?.expected?.reportingCurrency);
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
    setTds({});
    setExpectedTds({});
    setStep("edit");
    setSubmitError(null);
    keyRef.current = newIdempotencyKey();
    load();
  }, [open, load]);

  const selected = useMemo(
    () =>
      invoices.rows
        .filter((inv) => Object.prototype.hasOwnProperty.call(amounts, String(inv.invoiceId)))
        .map((inv) => ({
          ...inv,
          amountText: amounts[String(inv.invoiceId)],
          tds: tds[String(inv.invoiceId)] || null,
          foreign: isForeignCurrencyTds(inv.currencyCode, expectedTds[String(inv.invoiceId)]?.expected?.reportingCurrency),
        })),
    [invoices.rows, amounts, tds, expectedTds]
  );

  // Cash is validated as before, except that a line with TDS may carry no cash (TDS-only).
  const cashLines = useMemo(
    () => selected.filter((s) => !(s.tds && (String(s.amountText ?? "").trim() === "" || amountToMinor(s.amountText) === 0))),
    [selected]
  );
  const check = useMemo(() => validateAllocations(cashLines, available), [cashLines, available]);
  const tdsErrors = useMemo(() => {
    const out = {};
    for (const s of selected) {
      if (!s.tds) continue;
      const e = checkTdsLine(s.tds);
      const cash = amountToMinor(s.amountText) || 0;
      const tdsMinor = amountToMinor(s.tds.tdsAmount);
      const outstanding = amountToMinor(s.outstandingBalance);
      // An INR amount cannot be added to an invoice-currency balance: the backend checks a foreign-currency line.
      if (!s.foreign && !e.tdsAmount && tdsMinor !== null && outstanding !== null && cash + tdsMinor > outstanding) {
        e.tdsAmount = "Cash + TDS is more than the invoice's outstanding balance.";
      }
      if (Object.keys(e).length) out[s.invoiceId] = e;
    }
    return out;
  }, [selected]);
  const hasLineErrors = Object.keys(check.lineErrors).length > 0 || Object.keys(tdsErrors).length > 0;
  const needsLine = !isPost && selected.length === 0;
  const canContinue = !hasLineErrors && !check.error && !needsLine && !invoices.loading;

  const toggle = (inv) => {
    const id = String(inv.invoiceId);
    setAmounts((prev) => {
      const next = { ...prev };
      if (id in next) {
        delete next[id];
        setTds((t) => {
          const copy = { ...t };
          delete copy[id];
          return copy;
        });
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
      // A foreign-currency line sends its INR entry as tdsAmountInr (tdsLinePayload); an INR line is sent as before.
      const allocations = selected.map((s) => ({ invoiceId: s.invoiceId, amountText: s.amountText || "0", tds: s.tds && s.foreign ? { ...s.tds, foreignCurrency: true } : s.tds }));
      const detail = isPost
        ? await postPayment(payment.paymentId, { allocations, idempotencyKey: keyRef.current })
        : await allocatePayment(payment.paymentId, { allocations, idempotencyKey: keyRef.current });
      const recorded = detail?.tdsDeductions || [];
      const pendingClaims = recorded.filter((d) => d?.status === "PENDING_ACCEPTANCE").length;
      // The backend's conversion of each foreign-currency TDS line (INR deducted and its invoice-currency equivalent).
      const converted = recorded
        .filter((d) => d && isForeignCurrencyTds(d.currencyCode, d.reportingCurrency) && selected.some((s) => String(s.invoiceId) === String(d.invoiceId)))
        .map((d) => `TDS on ${d.invoiceNumber || "the invoice"}: ${tdsAmountText(d)}.`)
        .join(" ");
      const base = isPost ? "Payment posted." : "Payment allocated.";
      const message = pendingClaims ? `${base} ${pendingClaims === 1 ? "The TDS claim awaits" : `${pendingClaims} TDS claims await`} Finance acceptance.` : base;
      onDone(detail, converted ? `${message} ${converted}` : message);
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
      <dl className={`mb-4 grid grid-cols-2 gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3 ${payment?.paymentDate || payment?.transactionReference ? "sm:grid-cols-3" : "sm:grid-cols-4"}`}>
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
        {payment?.paymentDate && (
          <div>
            <dt className="text-[11px] uppercase tracking-wide text-slate-400">Payment date</dt>
            <dd className="text-sm font-medium text-slate-800">{formatDisplayDate(payment.paymentDate)}</dd>
          </div>
        )}
        {payment?.transactionReference && (
          <div>
            <dt className="text-[11px] uppercase tracking-wide text-slate-400">Reference / UTR</dt>
            <dd className="font-mono text-xs font-medium text-slate-800">{payment.transactionReference}</dd>
          </div>
        )}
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
                    const lineTds = tds[id];
                    return (
                      <Fragment key={id}>
                      <tr className={isSelected ? "bg-blue-50/50" : ""}>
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
                              <label className="mt-1 flex items-center gap-1.5 text-[11px] font-medium text-slate-600">
                                <input
                                  type="checkbox"
                                  checked={Boolean(lineTds)}
                                  onChange={(e) => {
                                    const checked = e.target.checked;
                                    setTds((t) => {
                                      const copy = { ...t };
                                      if (checked) copy[id] = { tdsAmount: "", deductionDate: todayIso() };
                                      else delete copy[id];
                                      return copy;
                                    });
                                    if (checked && !expectedTds[id]) {
                                      // Pre-fill from the backend's expected TDS; the user enters what was actually deducted.
                                      setExpectedTds((m) => ({ ...m, [id]: { loading: true } }));
                                      getInvoiceSettlement(inv.invoiceId)
                                        .then((st) => {
                                          setExpectedTds((m) => ({ ...m, [id]: { loading: false, expected: st.expectedTds } }));
                                          setTds((t) =>
                                            t[id] && !String(t[id].tdsAmount || "").trim()
                                              ? { ...t, [id]: tdsLineFromExpected(st.expectedTds, { deductionDate: t[id].deductionDate }, inv.currencyCode) }
                                              : t
                                          );
                                        })
                                        .catch((err) => setExpectedTds((m) => ({ ...m, [id]: { loading: false, error: getErrorMessage(err, "Expected TDS could not be loaded.") } })));
                                    }
                                  }}
                                  aria-label={`Customer deducted TDS on ${inv.invoiceNumber}`}
                                />
                                Customer deducted TDS
                              </label>
                            </div>
                          )}
                        </td>
                      </tr>
                      {isSelected && lineTds && (
                        <tr className="bg-indigo-50/40">
                          <td />
                          <td colSpan={8} className="px-3 pb-3 pt-1">
                            <p className="mb-2 text-[11px] text-slate-500">
                              TDS on {inv.invoiceNumber} settles the invoice without using this payment&apos;s cash. Leave section, TAN and base empty to use
                              the customer&apos;s approved tax profile. Cash may be 0 for a TDS-only line.
                            </p>
                            {lineForeign(inv) && (
                              <p className="mb-2 rounded-md border border-sky-200 bg-sky-50 px-3 py-2 text-[11px] text-sky-800" data-testid="foreign-tds-note">
                                {inv.invoiceNumber} is in {inv.currencyCode}. Enter the TDS the customer actually deducted in{" "}
                                {tdsReportingCurrency(expectedTds[id]?.expected)}. AR converts it at the invoice&apos;s frozen exchange rate when saved; the
                                rate and the converted amount cannot be edited.
                              </p>
                            )}
                            {tdsNotRecordableReason(expectedTds[id]?.expected) && (
                              <p role="alert" className="mb-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-800" data-testid="tds-not-recordable">
                                {tdsNotRecordableReason(expectedTds[id].expected)}
                              </p>
                            )}
                            <TdsLineFields
                              value={lineTds}
                              onChange={(v) => setTds((t) => ({ ...t, [id]: v }))}
                              errors={tdsErrors[inv.invoiceId] || {}}
                              idPrefix={`tds-${id}`}
                              compact
                              foreignCurrency={lineForeign(inv) ? inv.currencyCode : null}
                              reportingCurrency={tdsReportingCurrency(expectedTds[id]?.expected)}
                            />
                            <div className="mt-1.5">
                              {expectedTds[id]?.loading && <p className="text-[11px] text-slate-500">Loading expected TDS…</p>}
                              {expectedTds[id]?.error && <p className="text-[11px] text-amber-700">{expectedTds[id].error}</p>}
                              <ExpectedTdsHint expected={expectedTds[id]?.expected} entered={lineTds.tdsAmount} currency={inv.currencyCode} />
                            </div>
                          </td>
                        </tr>
                      )}
                      </Fragment>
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
          {selected.some((s) => s.tds) && (
            <p className="rounded-md border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs text-indigo-800">
              Customer TDS is recorded with these lines. It does not use this payment&apos;s cash. Where Finance acceptance is required, it is a
              claim that settles the invoice only once a Finance Manager accepts it; otherwise it settles the invoice now. Either way it stays pending
              until the tax credit (Form 131 / 16A, Form 168 / 26AS) is reconciled.
            </p>
          )}
          {selected.length ? (
            <table className="min-w-full text-sm" aria-label="Allocations to confirm">
              <thead className="text-left text-[11px] uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="py-1">Invoice</th>
                  <th className="py-1 text-right">Outstanding now</th>
                  <th className="py-1 text-right">Bank / cash</th>
                  <th className="py-1 text-right">TDS deducted</th>
                  <th className="py-1 text-right">Settling</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {selected.map((s) => (
                  <tr key={s.invoiceId}>
                    <td className="py-1.5 font-mono text-xs">{s.invoiceNumber}</td>
                    <td className="py-1.5 text-right"><Money amount={s.outstandingBalance} currency={currency} /></td>
                    <td className="py-1.5 text-right font-semibold">{formatMoney(minorToAmount(amountToMinor(s.amountText) || 0), currency)}</td>
                    <td className="py-1.5 text-right">
                      {!s.tds ? (
                        "—"
                      ) : s.foreign ? (
                        <span className="inline-flex flex-col items-end">
                          <span>{formatCurrencyPrecise(minorToAmount(amountToMinor(s.tds.tdsAmount) || 0), tdsReportingCurrency(expectedTds[String(s.invoiceId)]?.expected))}</span>
                          <span className="text-[10px] text-slate-500">converted by AR at the frozen rate</span>
                        </span>
                      ) : (
                        formatMoney(minorToAmount(amountToMinor(s.tds.tdsAmount) || 0), currency)
                      )}
                    </td>
                    <td className="py-1.5 text-right font-semibold">
                      {s.tds && s.foreign
                        ? `${formatMoney(minorToAmount(amountToMinor(s.amountText) || 0), currency)} + TDS`
                        : formatMoney(minorToAmount((amountToMinor(s.amountText) || 0) + (s.tds ? amountToMinor(s.tds.tdsAmount) || 0 : 0)), currency)}
                    </td>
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

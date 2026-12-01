import { useEffect, useMemo, useRef, useState } from "react";
import { ShieldCheck, XCircle } from "lucide-react";

import Button from "../../../../components/Button/Button";
import { ErrorBanner } from "../inbox/InboxUI";
import PaymentFields, { EMPTY_PAYMENT_FORM, useConfiguredCurrencies } from "./PaymentFields";
import { Dialog, ReasonDialog, Money } from "./PaymentUI";
import { formatDisplayDate } from "../../utils/format";
import { getErrorMessage } from "../../services/incomingEmailService";
import {
  PAYMENT_METHODS,
  LIMITS,
  paymentLabel,
  validatePaymentForm,
  verifyPaymentConfirmation,
  rejectPaymentConfirmation,
  uploadPaymentDocument,
  formatMoney,
} from "../../services/paymentTrackingService";

/** Client-reported values as an editable starting point — never submitted without Finance confirming them. */
const initialForm = (detail) => {
  const c = detail?.confirmation || {};
  const method = String(detail?.paymentMethod || "").trim().toUpperCase().replace(/\s+/g, "_");
  return {
    ...EMPTY_PAYMENT_FORM,
    amount: c.reportedAmount != null ? Number(c.reportedAmount).toFixed(2) : "",
    currencyCode: c.reportedCurrency || detail?.invoice?.currencyCode || "",
    paymentDate: c.reportedPaymentDate || "",
    transactionReference: c.transactionReference || detail?.bankReference || "",
    paymentMethod: PAYMENT_METHODS.includes(method) ? method : "",
  };
};

/**
 * Finance verification of a client payment confirmation against the actual
 * bank credit: POST /verify creates a DRAFT payment (confirmation → VERIFIED);
 * POST /reject records the reason (no payment). Neither changes a balance.
 */
export default function VerifyConfirmation({ detail, onVerified, onRejected }) {
  const currencies = useConfiguredCurrencies();
  const [form, setForm] = useState(() => initialForm(detail));
  const [errors, setErrors] = useState({});
  const [checked, setChecked] = useState(false);
  const [file, setFile] = useState(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [rejectOpen, setRejectOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [submitError, setSubmitError] = useState(null);
  const busyRef = useRef(false);
  const confirmationId = detail?.confirmation?.paymentConfirmationId;

  useEffect(() => {
    setForm(initialForm(detail));
    setErrors({});
    setChecked(false);
    setFile(null);
    setSubmitError(null);
  }, [confirmationId]); // eslint-disable-line react-hooks/exhaustive-deps

  const c = detail?.confirmation || {};
  const differences = useMemo(() => {
    const out = [];
    if (c.reportedAmount != null && form.amount && Number(form.amount) !== Number(c.reportedAmount)) out.push("amount");
    if (c.reportedCurrency && form.currencyCode && form.currencyCode !== c.reportedCurrency) out.push("currency");
    if (c.reportedPaymentDate && form.paymentDate && form.paymentDate !== c.reportedPaymentDate) out.push("payment date");
    return out;
  }, [c.reportedAmount, c.reportedCurrency, c.reportedPaymentDate, form.amount, form.currencyCode, form.paymentDate]);

  const review = () => {
    const next = validatePaymentForm(form, { requireClient: false });
    if (!checked) next.checked = "Confirm that you checked these values against the bank statement.";
    setErrors(next);
    if (Object.keys(next).length === 0) {
      setSubmitError(null);
      setConfirmOpen(true);
    }
  };

  const verify = async () => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setSubmitError(null);
    try {
      let payment = await verifyPaymentConfirmation(confirmationId, form);
      let uploadError = null;
      if (file) {
        try {
          payment = await uploadPaymentDocument(payment.payment.paymentId, file);
        } catch (err) {
          uploadError = getErrorMessage(err, "The supporting document could not be uploaded.");
        }
      }
      setConfirmOpen(false);
      onVerified(payment, uploadError);
    } catch (err) {
      setSubmitError(getErrorMessage(err, "The payment could not be verified."));
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const reject = async (reason) => {
    try {
      const updated = await rejectPaymentConfirmation(confirmationId, reason);
      setRejectOpen(false);
      onRejected(updated);
    } catch (err) {
      throw new Error(getErrorMessage(err, "The confirmation could not be rejected."));
    }
  };

  return (
    <section className="rounded-lg border border-blue-200 bg-white p-4" aria-label="Verify payment">
      <h3 className="mb-1 flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-blue-800">
        <ShieldCheck className="h-3.5 w-3.5" /> Bank Verification
      </h3>
      <p className="mb-4 text-xs text-slate-600">
        Enter the values from the company&apos;s bank statement or bank portal. The client&apos;s figures are pre-filled only as a reference —
        change anything that differs. Verifying records a <strong>draft payment</strong>; no invoice or balance changes until it is posted and allocated.
      </p>

      <PaymentFields
        form={form}
        onChange={setForm}
        errors={errors}
        currencies={currencies}
        disabled={busy}
        labels={{ amount: "Verified payment amount", remarks: "Verification remarks" }}
      />

      <label className="mt-4 block text-xs font-semibold text-slate-600">
        Supporting document <span className="font-normal text-slate-400">(optional — e.g. bank statement extract)</span>
        <input
          type="file"
          onChange={(e) => setFile(e.target.files?.[0] || null)}
          disabled={busy}
          className="mt-1 block w-full text-xs text-slate-600 file:mr-3 file:rounded file:border-0 file:bg-slate-100 file:px-3 file:py-1.5 file:text-xs file:font-medium"
        />
      </label>

      {differences.length > 0 && (
        <p className="mt-3 rounded-md border border-amber-200 bg-amber-50 p-2 text-xs text-amber-800">
          The verified {differences.join(", ")} differ{differences.length === 1 ? "s" : ""} from what the client reported. The verified values are recorded.
        </p>
      )}

      <label className="mt-4 flex items-start gap-2 text-sm text-slate-700">
        <input type="checkbox" checked={checked} onChange={(e) => setChecked(e.target.checked)} className="mt-0.5" disabled={busy} />
        <span>I checked these values against the actual bank credit.</span>
      </label>
      {errors.checked && (
        <p className="mt-1 text-xs text-red-600" role="alert">
          {errors.checked}
        </p>
      )}

      <div className="mt-4 flex flex-wrap justify-end gap-2">
        <Button variant="outline" size="small" onClick={() => setRejectOpen(true)} disabled={busy}>
          <XCircle className="h-3.5 w-3.5" /> Reject Confirmation
        </Button>
        <Button variant="primary" size="small" onClick={review} disabled={busy}>
          <ShieldCheck className="h-3.5 w-3.5" /> Verify Payment
        </Button>
      </div>

      <Dialog
        open={confirmOpen}
        title="Verify payment"
        onClose={() => setConfirmOpen(false)}
        busy={busy}
        footer={
          <>
            <Button variant="outline" size="small" onClick={() => setConfirmOpen(false)} disabled={busy}>
              Back
            </Button>
            <Button variant="primary" size="small" onClick={verify} loading={busy} loadingText="Verifying...">
              Verify and Record Draft
            </Button>
          </>
        }
      >
        <p className="mb-3 text-sm text-slate-600">A draft payment is recorded with these bank-verified values. Invoice {c.invoiceNumber || ""} is not marked as paid.</p>
        <table className="w-full text-sm" aria-label="Reported and verified values">
          <thead className="text-left text-[11px] uppercase tracking-wide text-slate-500">
            <tr>
              <th className="py-1" />
              <th className="py-1">Client reported</th>
              <th className="py-1">Bank verified</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            <tr>
              <td className="py-1.5 text-slate-500">Amount</td>
              <td className="py-1.5"><Money amount={c.reportedAmount} currency={c.reportedCurrency} /></td>
              <td className="py-1.5 font-semibold">{formatMoney(Number(form.amount), form.currencyCode)}</td>
            </tr>
            <tr>
              <td className="py-1.5 text-slate-500">Payment date</td>
              <td className="py-1.5">{c.reportedPaymentDate ? formatDisplayDate(c.reportedPaymentDate) : "—"}</td>
              <td className="py-1.5 font-semibold">{form.paymentDate ? formatDisplayDate(form.paymentDate) : "—"}</td>
            </tr>
            <tr>
              <td className="py-1.5 text-slate-500">Bank credit date</td>
              <td className="py-1.5">—</td>
              <td className="py-1.5 font-semibold">{form.valueDate ? formatDisplayDate(form.valueDate) : "—"}</td>
            </tr>
            <tr>
              <td className="py-1.5 text-slate-500">Reference / UTR</td>
              <td className="py-1.5">{c.transactionReference || "—"}</td>
              <td className="py-1.5 font-semibold">{form.transactionReference || "—"}</td>
            </tr>
            <tr>
              <td className="py-1.5 text-slate-500">Method</td>
              <td className="py-1.5">{detail?.paymentMethod || "—"}</td>
              <td className="py-1.5 font-semibold">{paymentLabel(form.paymentMethod)}</td>
            </tr>
            <tr>
              <td className="py-1.5 text-slate-500">Receiving account</td>
              <td className="py-1.5">—</td>
              <td className="py-1.5 font-semibold">{form.bankAccountReference || "—"}</td>
            </tr>
          </tbody>
        </table>
        {file && <p className="mt-3 text-xs text-slate-500">Supporting document {file.name} is uploaded to the new payment.</p>}
        {submitError && (
          <div className="mt-3">
            <ErrorBanner message={submitError} />
          </div>
        )}
      </Dialog>

      <ReasonDialog
        open={rejectOpen}
        title="Reject payment confirmation"
        message="Use this when the claimed payment cannot be found in the bank. No payment is recorded; the confirmation and the client's email are kept."
        fieldLabel="Rejection reason"
        maxLength={LIMITS.reason}
        confirmText="Reject Confirmation"
        onConfirm={reject}
        onClose={() => setRejectOpen(false)}
      />
    </section>
  );
}

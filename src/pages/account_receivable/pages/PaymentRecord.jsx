import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, Save, Info } from "lucide-react";

import Button from "../../../components/Button/Button";
import { showStatusToast } from "../../../components/toastfy/toast";
import { ConsoleHeader } from "../components/receivables/ConsoleUI";
import { ErrorBanner, SkeletonRows } from "../components/inbox/InboxUI";
import useInboxRoles from "../components/inbox/useInboxRoles";
import PaymentFields, { EMPTY_PAYMENT_FORM, Labeled, useConfiguredCurrencies } from "../components/payments/PaymentFields";
import { PAYMENT_PATHS, PaymentPill, inputClass, shortId } from "../components/payments/PaymentUI";
import { getErrorMessage } from "../services/incomingEmailService";
import {
  createPayment,
  updateDraftPayment,
  getPayment,
  loadClientOptions,
  validatePaymentForm,
  newIdempotencyKey,
  PAYMENT_STATUS,
} from "../services/paymentTrackingService";

const formFromDetail = (d) => ({
  ...EMPTY_PAYMENT_FORM,
  clientId: d.payment.clientId ? String(d.payment.clientId) : "",
  amount: d.payment.amount != null ? Number(d.payment.amount).toFixed(2) : "",
  currencyCode: d.payment.currencyCode || "",
  paymentDate: d.payment.paymentDate || "",
  valueDate: d.valueDate || "",
  paymentMethod: d.payment.paymentMethod || "",
  bankAccountReference: d.bankAccountReference || "",
  transactionReference: d.payment.transactionReference || "",
  payerName: d.payerName || "",
  payerDetails: d.payerDetails || "",
  remarks: d.remarks || "",
});

/**
 * Manual payment recording (POST /payments) and draft correction
 * (PUT /payments/{id}, DRAFT only). Supporting documents are uploaded on the
 * payment detail page once the payment exists.
 */
export default function PaymentRecord() {
  const { paymentId } = useParams();
  const isEdit = Boolean(paymentId);
  const navigate = useNavigate();
  const { isFinance, isExecutive, isManager } = useInboxRoles();
  const currencies = useConfiguredCurrencies();

  const [form, setForm] = useState(EMPTY_PAYMENT_FORM);
  const [errors, setErrors] = useState({});
  const [existing, setExisting] = useState({ data: null, loading: isEdit, error: null });
  const [clients, setClients] = useState({ options: [], partial: false, loading: true, error: null });
  const [saving, setSaving] = useState(false);
  const [submitError, setSubmitError] = useState(null);
  const busyRef = useRef(false);
  const keyRef = useRef(newIdempotencyKey());

  useEffect(() => {
    if (!isFinance) return;
    let alive = true;
    loadClientOptions({ isExecutive, isManager })
      .then((r) => alive && setClients({ ...r, loading: false, error: null }))
      .catch((err) => alive && setClients({ options: [], partial: false, loading: false, error: getErrorMessage(err, "Customers could not be loaded.") }));
    return () => {
      alive = false;
    };
  }, [isFinance, isExecutive, isManager]);

  useEffect(() => {
    if (!isEdit) return;
    let alive = true;
    getPayment(paymentId)
      .then((d) => {
        if (!alive) return;
        setExisting({ data: d, loading: false, error: null });
        setForm(formFromDetail(d));
      })
      .catch((err) => alive && setExisting({ data: null, loading: false, error: getErrorMessage(err, "The payment could not be loaded.") }));
    return () => {
      alive = false;
    };
  }, [isEdit, paymentId]);

  const detail = existing.data;
  const notEditable = isEdit && detail && detail.payment.status !== PAYMENT_STATUS.DRAFT;
  const clientLocked = isEdit && Boolean(detail?.payment.paymentConfirmationId);

  // Keep the current client selectable even if it is not in this role's lookup list.
  const clientOptions =
    detail?.payment.clientId && !clients.options.some((c) => String(c.clientId) === String(detail.payment.clientId))
      ? [{ clientId: detail.payment.clientId, clientName: detail.payment.clientName || String(detail.payment.clientId) }, ...clients.options]
      : clients.options;

  const save = async () => {
    if (busyRef.current) return;
    const next = validatePaymentForm(form);
    setErrors(next);
    if (Object.keys(next).length) return;
    busyRef.current = true;
    setSaving(true);
    setSubmitError(null);
    try {
      const result = isEdit ? await updateDraftPayment(paymentId, form) : await createPayment(form, keyRef.current);
      showStatusToast(isEdit ? "Draft payment updated." : "Payment recorded as a draft.", "success");
      navigate(PAYMENT_PATHS.detail(result.payment.paymentId));
    } catch (err) {
      setSubmitError(getErrorMessage(err, isEdit ? "The draft could not be updated." : "The payment could not be recorded."));
    } finally {
      busyRef.current = false;
      setSaving(false);
    }
  };

  const back = isEdit ? PAYMENT_PATHS.detail(paymentId) : PAYMENT_PATHS.list;

  const clientField = (
    <Labeled label="Customer" required error={errors.clientId || clients.error} className="sm:col-span-2"
      hint={clientLocked ? "Recorded from a client confirmation — the customer cannot be changed." : clients.partial ? "Showing customers with outstanding receivables." : null}
    >
      <select
        value={form.clientId}
        onChange={(e) => setForm({ ...form, clientId: e.target.value })}
        disabled={saving || clientLocked || clients.loading}
        className={inputClass(errors.clientId)}
        aria-label="Customer"
      >
        <option value="">{clients.loading ? "Loading customers…" : "Select customer"}</option>
        {clientOptions.map((c) => (
          <option key={c.clientId} value={String(c.clientId)}>
            {c.clientName}
          </option>
        ))}
      </select>
    </Labeled>
  );

  return (
    <div className="space-y-5">
      <Link to={back} className="inline-flex items-center gap-1 text-sm font-medium text-blue-700 hover:underline">
        <ArrowLeft className="h-4 w-4" /> {isEdit ? "Back to payment" : "Back to Payment Tracking"}
      </Link>
      <ConsoleHeader
        eyebrow="Payment Tracking"
        tagline={isEdit ? `Payment ${shortId(paymentId)}` : "New payment"}
        title={isEdit ? "Edit Draft Payment" : "Record Payment"}
        subtitle="Record only money confirmed on the company's bank statement or bank portal."
      />

      {existing.loading ? (
        <SkeletonRows rows={6} />
      ) : existing.error ? (
        <ErrorBanner message={existing.error} />
      ) : notEditable ? (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800" role="alert">
          This payment is <PaymentPill value={detail.payment.status} /> and can no longer be edited. Posted payments are corrected by reversal.
        </div>
      ) : (
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <p className="mb-4 flex items-start gap-2 text-xs text-slate-500">
            <Info className="mt-0.5 h-3.5 w-3.5 flex-shrink-0" />
            The payment is saved as a <strong>draft</strong>. It changes no invoice balance until it is posted and allocated. Receipts and supporting documents can be uploaded on the payment page after saving.
          </p>
          {detail?.payment.paymentConfirmationId && (
            <p className="mb-4 text-xs text-slate-600">
              Related payment confirmation:{" "}
              <Link to={PAYMENT_PATHS.confirmation(detail.payment.paymentConfirmationId)} className="font-mono font-semibold text-blue-700 hover:underline">
                {shortId(detail.payment.paymentConfirmationId)}
              </Link>
            </p>
          )}
          <PaymentFields form={form} onChange={setForm} errors={errors} currencies={currencies} client={clientField} disabled={saving} />
          {submitError && (
            <div className="mt-4">
              <ErrorBanner message={submitError} />
            </div>
          )}
          <div className="mt-5 flex justify-end gap-2">
            <Button variant="outline" size="small" onClick={() => navigate(back)} disabled={saving}>
              Cancel
            </Button>
            <Button variant="primary" size="small" onClick={save} loading={saving} loadingText="Saving...">
              <Save className="h-3.5 w-3.5" /> {isEdit ? "Save Draft" : "Record Draft Payment"}
            </Button>
          </div>
        </section>
      )}
    </div>
  );
}

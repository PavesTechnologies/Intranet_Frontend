import { useEffect, useState } from "react";

import { FieldError, inputClass } from "./PaymentUI";
import { PAYMENT_METHODS, LIMITS, paymentLabel, getConfiguredCurrencyCodes, today } from "../../services/paymentTrackingService";
import { getErrorMessage } from "../../services/incomingEmailService";

export const EMPTY_PAYMENT_FORM = Object.freeze({
  clientId: "",
  amount: "",
  currencyCode: "",
  paymentDate: "",
  valueDate: "",
  paymentMethod: "",
  bankAccountReference: "",
  transactionReference: "",
  payerName: "",
  payerDetails: "",
  remarks: "",
});

/** Configured currency codes from the backend (no built-in fallback list). */
export function useConfiguredCurrencies() {
  const [state, setState] = useState({ codes: [], loading: true, error: null });
  useEffect(() => {
    let alive = true;
    getConfiguredCurrencyCodes()
      .then((codes) => alive && setState({ codes, loading: false, error: null }))
      .catch((err) => alive && setState({ codes: [], loading: false, error: getErrorMessage(err, "Currencies could not be loaded.") }));
    return () => {
      alive = false;
    };
  }, []);
  return state;
}

function Labeled({ label, required, hint, children, error, className = "" }) {
  return (
    <label className={`block text-xs font-semibold text-slate-600 ${className}`}>
      {label}
      {required && <span className="text-red-600"> *</span>}
      {children}
      {hint && !error && <span className="mt-1 block text-[11px] font-normal text-slate-400">{hint}</span>}
      <FieldError message={error} />
    </label>
  );
}

/**
 * The bank-verified payment fields (PaymentRequest / VerifyConfirmationRequest).
 * `client` renders the customer selector (manual recording only).
 */
export default function PaymentFields({ form, onChange, errors = {}, currencies, client = null, disabled = false, labels = {} }) {
  const set = (field) => (e) => onChange({ ...form, [field]: e.target.value });
  const max = today();
  const currencyCodes = currencies.codes.includes(form.currencyCode) || !form.currencyCode
    ? currencies.codes
    : [form.currencyCode, ...currencies.codes];

  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
      {client}
      <Labeled label={labels.amount || "Amount received"} required error={errors.amount}>
        <input
          type="text"
          inputMode="decimal"
          value={form.amount}
          onChange={set("amount")}
          disabled={disabled}
          placeholder="0.00"
          className={inputClass(errors.amount)}
          aria-invalid={Boolean(errors.amount)}
        />
      </Labeled>
      <Labeled
        label="Currency"
        required
        error={errors.currencyCode || currencies.error}
        hint={currencies.loading ? "Loading configured currencies…" : null}
      >
        <select value={form.currencyCode} onChange={set("currencyCode")} disabled={disabled || currencies.loading} className={inputClass(errors.currencyCode)}>
          <option value="">Select currency</option>
          {currencyCodes.map((code) => (
            <option key={code} value={code}>
              {code}
            </option>
          ))}
        </select>
      </Labeled>
      <Labeled label="Payment date" required error={errors.paymentDate}>
        <input type="date" value={form.paymentDate} max={max} onChange={set("paymentDate")} disabled={disabled} className={inputClass(errors.paymentDate)} />
      </Labeled>
      <Labeled label="Actual bank credit date" error={errors.valueDate} hint="The value date on the bank statement.">
        <input type="date" value={form.valueDate} max={max} onChange={set("valueDate")} disabled={disabled} className={inputClass(errors.valueDate)} />
      </Labeled>
      <Labeled label="Payment method" required error={errors.paymentMethod}>
        <select value={form.paymentMethod} onChange={set("paymentMethod")} disabled={disabled} className={inputClass(errors.paymentMethod)}>
          <option value="">Select method</option>
          {PAYMENT_METHODS.map((m) => (
            <option key={m} value={m}>
              {paymentLabel(m)}
            </option>
          ))}
        </select>
      </Labeled>
      <Labeled label="Transaction reference / UTR" error={errors.transactionReference} hint="Must be unique per customer.">
        <input
          type="text"
          value={form.transactionReference}
          maxLength={LIMITS.transactionReference}
          onChange={set("transactionReference")}
          disabled={disabled}
          className={inputClass(errors.transactionReference)}
        />
      </Labeled>
      <Labeled label="Receiving bank account" error={errors.bankAccountReference} hint="Reference of the company account credited.">
        <input
          type="text"
          value={form.bankAccountReference}
          maxLength={LIMITS.bankAccountReference}
          onChange={set("bankAccountReference")}
          disabled={disabled}
          className={inputClass(errors.bankAccountReference)}
        />
      </Labeled>
      <Labeled label="Payer name" error={errors.payerName}>
        <input type="text" value={form.payerName} maxLength={LIMITS.payerName} onChange={set("payerName")} disabled={disabled} className={inputClass(errors.payerName)} />
      </Labeled>
      <Labeled label="Payer details" error={errors.payerDetails} className="sm:col-span-2">
        <input type="text" value={form.payerDetails} maxLength={LIMITS.payerDetails} onChange={set("payerDetails")} disabled={disabled} className={inputClass(errors.payerDetails)} />
      </Labeled>
      <Labeled label={labels.remarks || "Remarks"} error={errors.remarks} className="sm:col-span-2">
        <textarea value={form.remarks} maxLength={LIMITS.remarks} onChange={set("remarks")} rows={3} disabled={disabled} className={inputClass(errors.remarks)} />
      </Labeled>
    </div>
  );
}

export { Labeled };

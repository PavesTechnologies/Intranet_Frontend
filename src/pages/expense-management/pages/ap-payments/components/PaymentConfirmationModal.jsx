import React, { useEffect, useState } from "react";
import Modal from "@/components/Modal/modal";
import Button from "@/components/Button/Button";
import EmployeeLabel from "../../../approval-engine/components/EmployeeLabel";
import { formatMoney } from "../../../approval-engine/constants/approvalLabels";
import { fileInputClass } from "@/pages/expense-management/components/common/fileInputClass";

/** The backend PaymentMethod enum, without Cash: AP pays employees electronically or by cheque. */
export const PAYMENT_METHODS = [
  { value: "BANK_TRANSFER", label: "Bank transfer (NEFT / RTGS / IMPS)" },
  { value: "UPI", label: "UPI" },
  { value: "CHEQUE", label: "Cheque" },
  { value: "OTHER", label: "Other" },
];

const MIN_REFERENCE = 6;
const PROOF_TYPES = ["application/pdf", "image/jpeg", "image/png"];
const PROOF_MAX_BYTES = 10 * 1024 * 1024;

const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

/** Message for a proof file that can't be used, or null when it can. */
function proofProblem(file) {
  if (!file) return "Attach the proof of payment (PDF, JPG or PNG).";
  if (!PROOF_TYPES.includes(file.type)) return "Upload a PDF, JPG or PNG file.";
  if (file.size > PROOF_MAX_BYTES) return "The file must be 10 MB or smaller.";
  return null;
}

/** A person's name: the name the backend resolved, else the directory name for an employee id, never a raw email. */
export function PersonName({ name, id, fallback = "—", className = "" }) {
  if (name) return <span className={className}>{name}</span>;
  if (!id) return <span className={className}>{fallback}</span>;
  if (String(id).includes("@")) return <span className={className}>{fallback}</span>;
  return <EmployeeLabel employeeId={id} className={className} />;
}

const inputClass =
  "w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm focus:border-[#0A0082] focus:outline-none focus:ring-2 focus:ring-[#0A0082]/15 disabled:bg-gray-50";

function Field({ id, label, required, hint, error, className = "", children }) {
  return (
    <div className={`space-y-1 ${className}`}>
      <label htmlFor={id} className="block text-sm font-medium text-gray-700">
        {label}
        {required && <span className="ml-1 text-rose-500">*</span>}
      </label>
      {children}
      {hint && !error && <p className="text-xs text-slate-500">{hint}</p>}
      {error && <p className="text-xs text-rose-600">{error}</p>}
    </div>
  );
}

/**
 * The one AP "confirm payment" form, used for both an expense report and a supplementary (late-bill) claim, so AP sees
 * the same layout, wording and rules for every payment. The amount is fixed to what is owed: the backend accepts only that.
 *
 * onSubmit receives { reference, paymentMethod, paymentDate, amountPaid, remarks, paymentProof }.
 * `deductions` ([{ key, label, amount, plus? }]) explain why the amount differs from `claimed`.
 */
export default function PaymentConfirmationModal({
  isOpen,
  onClose,
  onSubmit,
  saving = false,
  serverError = "",
  documentLabel,
  payee,
  amount,
  currencyCode = "INR",
  claimed,
  deductions = [],
  requireProof = false,
}) {
  const [form, setForm] = useState({ reference: "", paymentMethod: "BANK_TRANSFER", paymentDate: today(), remarks: "" });
  const [proofFile, setProofFile] = useState(null);
  const [errors, setErrors] = useState({});

  useEffect(() => {
    if (isOpen) {
      setForm({ reference: "", paymentMethod: "BANK_TRANSFER", paymentDate: today(), remarks: "" });
      setProofFile(null);
      setErrors({});
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const owed = Number(amount) || 0;
  const money = (v) => formatMoney(v, currencyCode);
  const reference = form.reference.trim();
  const canSubmit = reference.length >= MIN_REFERENCE && Boolean(form.paymentDate) && (!requireProof || Boolean(proofFile)) && !saving;
  const shownDeductions = deductions.filter((d) => Number(d.amount) > 0);

  const set = (name) => (e) => {
    setForm((prev) => ({ ...prev, [name]: e.target.value }));
    if (errors[name]) setErrors((prev) => ({ ...prev, [name]: "" }));
  };

  const submit = (e) => {
    e.preventDefault();
    const next = {};
    if (reference.length < MIN_REFERENCE) next.reference = `Enter the UTR, UPI transaction id or cheque number (at least ${MIN_REFERENCE} characters).`;
    if (!form.paymentDate) next.paymentDate = "Enter the date the payment was made.";
    else if (form.paymentDate > today()) next.paymentDate = "The payment date can't be in the future.";
    if (requireProof) {
      const proofError = proofProblem(proofFile);
      if (proofError) next.paymentProof = proofError;
    }
    setErrors(next);
    if (Object.keys(next).length) return;
    onSubmit({
      reference,
      paymentMethod: form.paymentMethod,
      paymentDate: form.paymentDate,
      amountPaid: owed,
      remarks: form.remarks.trim() || null,
      paymentProof: requireProof ? proofFile : undefined,
    });
  };

  return (
    <Modal
      isOpen
      onClose={saving ? undefined : onClose}
      title="Confirm payment"
      subtitle={documentLabel}
      size="2xl"
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button variant="success" type="submit" form="ap-confirm-payment" disabled={!canSubmit} loading={saving} loadingText="Confirming...">
            Confirm payment of {money(owed)}
          </Button>
        </div>
      }
    >
      <form id="ap-confirm-payment" onSubmit={submit} noValidate className="space-y-4 text-sm">
        {/* Who is paid and how much, before anything is typed. */}
        <div className="rounded-xl border border-indigo-100 bg-indigo-50/50 p-3">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Payee</p>
              <p className="truncate text-base font-semibold text-[#0a174e]">
                <PersonName name={payee?.name} id={payee?.id} />
              </p>
            </div>
            <div className="text-right">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Amount payable</p>
              <p className="font-mono text-lg font-bold text-[#0a174e]">{money(owed)}</p>
            </div>
          </div>
          {shownDeductions.length > 0 && claimed != null && (
            <p className="mt-2 border-t border-indigo-100 pt-2 text-xs text-slate-600">
              {money(claimed)} claimed
              {shownDeductions.map((d) => ` ${d.plus ? "+" : "−"} ${money(d.amount)} ${d.label.toLowerCase()}`).join("")}. Pay only the remaining {money(owed)}.
            </p>
          )}
        </div>

        <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
          Confirm only after the funds have been transferred. The employee is notified with this reference immediately, and
          the confirmation can&apos;t be reversed.
        </p>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field id="ap-pay-reference" label="Payment reference" required className="sm:col-span-2"
            hint={`UTR, UPI transaction id or cheque number. At least ${MIN_REFERENCE} characters; each payment needs its own reference.`}
            error={errors.reference}>
            <input id="ap-pay-reference" className={inputClass} value={form.reference} maxLength={100} autoFocus
              placeholder="UTR / transaction number" onChange={set("reference")} disabled={saving} />
          </Field>
          <Field id="ap-pay-method" label="Payment method" required>
            <select id="ap-pay-method" className={inputClass} value={form.paymentMethod} onChange={set("paymentMethod")} disabled={saving}>
              {PAYMENT_METHODS.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
            </select>
          </Field>
          <Field id="ap-pay-date" label="Payment date" required error={errors.paymentDate}>
            <input id="ap-pay-date" type="date" className={inputClass} value={form.paymentDate} max={today()}
              onChange={set("paymentDate")} disabled={saving} />
          </Field>
          <Field id="ap-pay-amount" label={`Amount paid (${currencyCode})`} className="sm:col-span-2"
            hint="Fixed to the amount payable.">
            <input id="ap-pay-amount" className={`${inputClass} font-mono`} value={owed.toFixed(2)} readOnly disabled />
          </Field>
          {requireProof && (
            <Field id="ap-pay-proof" label="Proof of payment" required className="sm:col-span-2"
              hint="Bank confirmation, transaction screenshot or cheque copy. PDF, JPG or PNG, up to 10 MB."
              error={errors.paymentProof}>
              <input id="ap-pay-proof" type="file" className={fileInputClass} disabled={saving}
                accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
                onChange={(e) => {
                  setProofFile(e.target.files?.[0] || null);
                  if (errors.paymentProof) setErrors((prev) => ({ ...prev, paymentProof: "" }));
                }} />
            </Field>
          )}
          <Field id="ap-pay-remarks" label="Remarks (optional)" className="sm:col-span-2">
            <input id="ap-pay-remarks" className={inputClass} value={form.remarks} maxLength={500}
              placeholder="e.g. Paid in the 15 Oct payment batch" onChange={set("remarks")} disabled={saving} />
          </Field>
        </div>

        {serverError && (
          <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">{serverError}</p>
        )}
      </form>
    </Modal>
  );
}

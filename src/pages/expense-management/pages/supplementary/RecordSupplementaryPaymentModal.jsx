import React, { useEffect, useState } from "react";
import Modal from "@/components/Modal/modal";
import Button from "@/components/Button/Button";
import FormSelect from "@/components/forms/FormSelect";
import { showStatusToast } from "@/components/toastfy/toast";
import EmployeeLabel from "../../approval-engine/components/EmployeeLabel";
import { formatMoney } from "../../approval-engine/constants/approvalLabels";
import { errorMessage, supplementaryPaymentService, unwrap } from "@/pages/expense-management/api/supplementaryClaimApi";

// Mirrors the backend PaymentMethod enum.
const METHOD_OPTIONS = [
  { value: "BANK_TRANSFER", label: "Bank transfer (NEFT/RTGS/IMPS)" },
  { value: "UPI", label: "UPI" },
  { value: "CHEQUE", label: "Cheque" },
  { value: "CASH", label: "Cash" },
  { value: "OTHER", label: "Other" },
];

const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

/** A person's name: the name the backend resolved, else the directory name for an employee id, never a raw email. */
export function PersonName({ name, id, fallback = "—", className = "" }) {
  if (name) return <span className={className}>{name}</span>;
  if (!id) return <span className={className}>{fallback}</span>;
  if (String(id).includes("@")) return <span className={className}>{fallback}</span>;
  return <EmployeeLabel employeeId={id} className={className} />;
}

/**
 * Records the bank payment for one supplementary claim. The amount is fixed to what is owed (the backend accepts only that
 * amount), the date cannot be in the future, and the bank reference must be new. On success the claim is settled.
 */
export default function RecordSupplementaryPaymentModal({ payment, onClose, onPaid }) {
  const [form, setForm] = useState({ bankReference: "", paymentMethod: "BANK_TRANSFER", paymentDate: today(), remarks: "" });
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (payment) {
      setForm({ bankReference: "", paymentMethod: "BANK_TRANSFER", paymentDate: today(), remarks: "" });
      setError("");
    }
  }, [payment]);

  if (!payment) return null;
  const amount = Number(payment.amount) || 0;
  const reference = form.bankReference.trim();
  const canSubmit = reference.length >= 6 && Boolean(form.paymentDate) && !saving;

  const submit = async (e) => {
    e.preventDefault();
    setError("");
    if (reference.length < 6) return setError("Enter the bank reference (UTR or transaction number), at least 6 characters.");
    if (!form.paymentDate) return setError("Enter the date the money was sent.");
    if (form.paymentDate > today()) return setError("The payment date cannot be in the future.");
    setSaving(true);
    try {
      unwrap(
        await supplementaryPaymentService.confirm(payment.paymentId, {
          bankReference: reference,
          paymentMethod: form.paymentMethod,
          paymentDate: form.paymentDate,
          amountPaid: amount,
          remarks: form.remarks.trim() || null,
        })
      );
      showStatusToast(`Payment recorded. ${payment.claimNumber} is settled and the employee has been notified.`, "success");
      onPaid?.(payment);
      onClose();
    } catch (err) {
      setError(errorMessage(err, "Could not record the payment. Please try again."));
    } finally {
      setSaving(false);
    }
  };

  const input = "w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm focus:border-[#0A0082] focus:outline-none focus:ring-2 focus:ring-[#0A0082]/15";

  return (
    <Modal
      isOpen
      onClose={() => !saving && onClose()}
      title="Record payment"
      subtitle={`${payment.claimNumber}${payment.reportNumber ? ` · for report ${payment.reportNumber}` : ""}`}
      size="md"
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button variant="primary" type="submit" form="record-supp-payment" disabled={!canSubmit} loading={saving}>
            Confirm payment of {formatMoney(amount, payment.currencyCode)}
          </Button>
        </div>
      }
    >
      <form id="record-supp-payment" onSubmit={submit} noValidate className="space-y-4 text-sm">
        {/* Who is paid and how much, before anything is typed. */}
        <div className="rounded-xl border border-indigo-100 bg-indigo-50/50 p-3">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Pay this employee</p>
              <p className="truncate text-base font-semibold text-[#0a174e]">
                <PersonName name={payment.employeeName} id={payment.employeeId} />
              </p>
            </div>
            <div className="text-right">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Amount</p>
              <p className="font-mono text-lg font-bold text-[#0a174e]">{formatMoney(amount, payment.currencyCode)}</p>
            </div>
          </div>
          {Number(payment.advanceOffsetAmount) > 0 && payment.claimTotal != null && (
            <p className="mt-2 border-t border-indigo-100 pt-2 text-xs text-slate-600">
              {formatMoney(payment.claimTotal, payment.currencyCode)} claimed, of which{" "}
              {formatMoney(payment.advanceOffsetAmount, payment.currencyCode)} was covered by the employee&apos;s cash advance balance.
              Pay only the remaining {formatMoney(amount, payment.currencyCode)}.
            </p>
          )}
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="block sm:col-span-2">
            <span className="mb-1 block font-medium text-gray-700">Bank reference <span className="text-rose-500">*</span></span>
            <input
              className={input}
              value={form.bankReference}
              maxLength={100}
              autoFocus
              placeholder="UTR / transaction number"
              onChange={(e) => setForm({ ...form, bankReference: e.target.value })}
            />
            <span className="mt-1 block text-xs text-slate-500">At least 6 characters. Each payment needs its own reference.</span>
          </label>
          <FormSelect
            label="Payment method"
            name="paymentMethod"
            value={form.paymentMethod}
            onChange={(e) => setForm({ ...form, paymentMethod: e.target.value })}
            options={METHOD_OPTIONS}
          />
          <label className="block">
            <span className="mb-1 block font-medium text-gray-700">Payment date <span className="text-rose-500">*</span></span>
            <input type="date" className={input} value={form.paymentDate} max={today()}
              onChange={(e) => setForm({ ...form, paymentDate: e.target.value })} />
          </label>
          <label className="block sm:col-span-2">
            <span className="mb-1 block font-medium text-gray-700">Remarks (optional)</span>
            <input className={input} value={form.remarks} maxLength={500}
              onChange={(e) => setForm({ ...form, remarks: e.target.value })} />
          </label>
        </div>

        {error && (
          <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>
        )}
      </form>
    </Modal>
  );
}

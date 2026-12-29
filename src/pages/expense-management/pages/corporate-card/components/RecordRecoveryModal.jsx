import React, { useState } from "react";
import Modal from "@/components/Modal/modal";
import Button from "@/components/Button/Button";
import FormInput from "@/components/forms/FormInput";
import FormSelect from "@/components/forms/FormSelect";
import FormTextArea from "@/components/forms/FormTextArea";
import { showStatusToast } from "@/components/toastfy/toast";
import {
  cardRequestApi,
  errorMessage,
  formatCardMoney,
  parseCardAmount,
  RECOVERY_METHODS,
  todayIso,
} from "@/pages/expense-management/api/corporateCardApi";

/** Client checks for a recovery; field -> message, empty when it can be sent. Mirrors the server's rules. */
export const recoveryErrors = ({ method, amount, note }, outstanding) => {
  const errors = {};
  if (!method) errors.method = "Choose how the overspend is recovered.";
  const n = parseCardAmount(amount);
  if (n === null) errors.amount = "Enter the amount recovered.";
  else if (Number.isNaN(n)) errors.amount = "Enter an amount above zero, with at most 2 decimals.";
  else if (outstanding != null && n > Number(outstanding) + 0.005) {
    errors.amount = `The amount cannot be more than the outstanding ${formatCardMoney(outstanding)}.`;
  }
  if (method === "OVERSPEND_APPROVED" && !String(note || "").trim()) {
    errors.note = "Give the reason the overspend is approved; it is kept on record.";
  }
  return errors;
};

/**
 * Finance records how a returned card's overspend (spend above the approved limit) is recovered: salary deduction,
 * repayment by the employee, or approved as a write-off (reason required). Only for requests in SETTLEMENT_PENDING.
 */
export default function RecordRecoveryModal({ request, onClose, onSaved }) {
  const outstanding = request?.outstanding ?? null;
  const [form, setForm] = useState({
    method: "SALARY_DEDUCTION",
    amount: outstanding != null ? String(Number(outstanding).toFixed(2)) : "",
    effectiveDate: todayIso(),
    reference: "",
    note: "",
  });
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);

  const set = (field) => (e) => {
    const value = e.target.value;
    setForm((p) => ({ ...p, [field]: value }));
    setErrors((p) => (p[field] ? { ...p, [field]: undefined } : p));
  };

  const submit = async (e) => {
    e.preventDefault();
    const found = recoveryErrors(form, outstanding);
    setErrors(found);
    if (Object.keys(found).length) return;
    setSaving(true);
    try {
      await cardRequestApi.recordRecovery(request.requestId, {
        method: form.method,
        amount: parseCardAmount(form.amount),
        effectiveDate: form.effectiveDate || null,
        reference: form.reference.trim() || null,
        note: form.note.trim() || null,
      });
      showStatusToast(`Recovery recorded on ${request.requestNumber || "the card request"}.`, "success");
      onSaved?.();
    } catch (err) {
      showStatusToast(errorMessage(err, "Could not record the recovery."), "error", { autoClose: 8000 });
    } finally {
      setSaving(false);
    }
  };

  const noteRequired = form.method === "OVERSPEND_APPROVED";

  return (
    <Modal
      isOpen
      onClose={onClose}
      title="Record recovery"
      subtitle={`${request.requestNumber || ""} · ${request.employeeName || request.employeeId || ""}`}
      size="md"
      closeOnBackdrop={false}
      footer={
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button type="button" variant="outline" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button type="submit" form="record-recovery-form" variant="primary" loading={saving} loadingText="Saving..." disabled={saving}>
            Record recovery
          </Button>
        </div>
      }
    >
      <form id="record-recovery-form" onSubmit={submit} className="space-y-4 py-2" noValidate>
        <dl className="grid grid-cols-3 gap-2 rounded-lg border border-violet-100 bg-violet-50/50 p-3 text-xs">
          <div>
            <dt className="text-gray-500">Overspend</dt>
            <dd className="font-semibold tabular-nums text-gray-900">{formatCardMoney(request.overspend ?? 0)}</dd>
          </div>
          <div>
            <dt className="text-gray-500">Recovered</dt>
            <dd className="font-semibold tabular-nums text-gray-900">{formatCardMoney(request.recovered ?? 0)}</dd>
          </div>
          <div>
            <dt className="text-gray-500">Outstanding</dt>
            <dd className="font-semibold tabular-nums text-rose-700">{formatCardMoney(outstanding ?? 0)}</dd>
          </div>
        </dl>

        <FormSelect
          label="Recovery method"
          name="method"
          value={form.method}
          onChange={set("method")}
          options={RECOVERY_METHODS}
          error={errors.method}
        />
        <div className="grid gap-4 sm:grid-cols-2">
          <FormInput label="Amount (INR)" name="amount" type="number" min="0" step="0.01" requiredMark
            value={form.amount} onChange={set("amount")} error={errors.amount} />
          <FormInput label="Effective date" name="effectiveDate" type="date"
            value={form.effectiveDate} onChange={set("effectiveDate")} error={errors.effectiveDate} />
        </div>
        <FormInput label="Reference" name="reference" value={form.reference} onChange={set("reference")} maxLength={100}
          placeholder={form.method === "SALARY_DEDUCTION" ? "e.g. Payroll Jan 2027" : form.method === "EMPLOYEE_REPAYMENT" ? "e.g. UTR / receipt number" : "e.g. CFO approval ref"} />
        <FormTextArea
          label={noteRequired ? <span>Reason <span className="text-red-500">*</span></span> : <span>Note <span className="text-xs font-normal text-gray-400">(Optional)</span></span>}
          name="note"
          rows={3}
          maxLength={500}
          value={form.note}
          onChange={set("note")}
          error={errors.note}
          placeholder={noteRequired ? "Why the company absorbs this overspend." : ""}
        />
      </form>
    </Modal>
  );
}

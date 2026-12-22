import React, { useState } from "react";
import Button from "@/components/Button/Button";
import { showStatusToast } from "@/components/toastfy/toast";
import { recoveryApi } from "@/pages/expense-management/api/recoveryApi";
import { Field, confirmationInputClass } from "@/pages/expense-management/components/disbursement/DisbursementConfirmationFields";

/** Shortest reason the server accepts for a bypass. */
export const MIN_BYPASS_REASON = 10;

const formatMoney = (amount, currency) =>
  `${currency || "INR"} ${Number(amount || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/**
 * Company card requests only: Finance decides not to deduct (part of) the spend above the card limit from salary, and
 * says why. The bypass clears that much of what is owed, like a deduction would, and is kept with its reason.
 */
export default function CardDeductionBypassPanel({ advanceId, outstanding, currencyCode, onChanged }) {
  const [amount, setAmount] = useState(String(outstanding ?? ""));
  const [reason, setReason] = useState("");
  const [errors, setErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    const value = Number(amount);
    const next = {};
    if (!amount || !(value > 0)) next.amount = "Enter an amount greater than zero.";
    else if (value > Number(outstanding)) next.amount = `It cannot be more than the ${formatMoney(outstanding, currencyCode)} owed.`;
    if (reason.trim().length < MIN_BYPASS_REASON) next.reason = `Give the reason (at least ${MIN_BYPASS_REASON} characters).`;
    setErrors(next);
    if (Object.keys(next).length) return;
    setSubmitting(true);
    try {
      await recoveryApi.bypassCardDeduction(advanceId, { amount: value, reason: reason.trim() });
      showStatusToast(`Salary deduction of ${formatMoney(value, currencyCode)} bypassed`, "success");
      setReason("");
      onChanged?.();
    } catch (err) {
      showStatusToast(err.response?.data?.message || "Could not bypass the salary deduction", "error");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-3 rounded-lg border border-violet-200 bg-violet-50/40 p-4" data-card-bypass>
      <p className="text-xs text-gray-600">
        The employee is not charged for this amount. It is recorded as bypassed by Finance, with your reason, and the card
        request closes when nothing is left to recover.
      </p>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Field id="bypass-amount" label={`Amount to bypass (${currencyCode || "INR"})`} error={errors.amount}>
          <input
            id="bypass-amount"
            type="number"
            min="0"
            step="0.01"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            className={confirmationInputClass}
          />
        </Field>
        <div className="sm:col-span-2">
          <Field id="bypass-reason" label="Reason for bypassing the deduction" error={errors.reason}>
            <textarea
              id="bypass-reason"
              rows={2}
              maxLength={500}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g. Extra spend approved by the CFO for the client dinner"
              className={confirmationInputClass}
            />
          </Field>
        </div>
      </div>
      <div className="flex justify-end">
        <Button type="submit" disabled={submitting}>
          {submitting ? "Bypassing..." : "Bypass deduction"}
        </Button>
      </div>
    </form>
  );
}

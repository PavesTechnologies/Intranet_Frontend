import React, { useEffect, useState } from "react";
import { showStatusToast } from "@/components/toastfy/toast";
import PaymentConfirmationModal, { PersonName } from "../ap-payments/components/PaymentConfirmationModal";
import { errorMessage, supplementaryPaymentService, unwrap } from "@/pages/expense-management/api/supplementaryClaimApi";

export { PersonName };

/**
 * Records the bank payment for one supplementary claim, on the shared AP payment form (the same one used for expense
 * reports). The amount is fixed to what is owed (the backend accepts only that amount), the date cannot be in the future,
 * and the bank reference must be new. On success the claim is settled.
 */
export default function RecordSupplementaryPaymentModal({ payment, onClose, onPaid }) {
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setError("");
  }, [payment]);

  if (!payment) return null;
  const amount = Number(payment.amount) || 0;

  const submit = async ({ reference, paymentMethod, paymentDate, remarks }) => {
    setError("");
    setSaving(true);
    try {
      unwrap(
        await supplementaryPaymentService.confirm(payment.paymentId, {
          bankReference: reference,
          paymentMethod,
          paymentDate,
          amountPaid: amount,
          remarks,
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

  return (
    <PaymentConfirmationModal
      isOpen
      onClose={onClose}
      onSubmit={submit}
      saving={saving}
      serverError={error}
      documentLabel={`Supplementary claim ${payment.claimNumber}${payment.reportNumber ? ` · for report ${payment.reportNumber}` : ""}`}
      payee={{ name: payment.employeeName, id: payment.employeeId }}
      amount={amount}
      currencyCode={payment.currencyCode || "INR"}
      claimed={payment.claimTotal}
      deductions={[{ key: "advance", label: "Covered by cash advance", amount: payment.advanceOffsetAmount }]}
    />
  );
}

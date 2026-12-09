import React from "react";
import PaymentConfirmationModal from "./PaymentConfirmationModal";

/**
 * AP records the payment it actually made for an expense report, on the shared payment form (the same one used for
 * supplementary claims). The report becomes "Paid" only when the server accepts this; the amount is fixed to what the
 * employee is owed, so a stale screen can't confirm the wrong figure.
 * onConfirm receives { paymentReference, paymentMethod, paymentDate, amountPaid, remarks, paymentProof }.
 */
export default function ConfirmPaymentModal({
  isOpen,
  onClose,
  onConfirm,
  isSaving,
  reportNumber,
  amountOwed,
  currencyCode,
  employeeId,
  employeeName,
  claimedAmount,
  deductions,
}) {
  return (
    <PaymentConfirmationModal
      isOpen={isOpen}
      onClose={onClose}
      saving={isSaving}
      documentLabel={`Expense report ${reportNumber || ""}`.trim()}
      payee={{ name: employeeName, id: employeeId }}
      amount={amountOwed}
      currencyCode={currencyCode || "INR"}
      claimed={claimedAmount}
      deductions={deductions}
      requireProof
      onSubmit={({ reference, ...rest }) => onConfirm({ paymentReference: reference, ...rest })}
    />
  );
}

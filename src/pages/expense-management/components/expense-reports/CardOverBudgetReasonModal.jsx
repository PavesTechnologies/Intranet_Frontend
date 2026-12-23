import React, { useEffect, useState } from "react";
import { AlertTriangle } from "lucide-react";
import Modal from "@/components/Modal/modal";
import Button from "@/components/Button/Button";
import { MIN_OVER_LIMIT_REASON_LENGTH } from "@/pages/expense-management/components/expense-reports/OverLimitReasonModal";

/** Start of the backend's error asking for a reason (BudgetEncumbranceService.CARD_OVER_BUDGET_MESSAGE_PREFIX). */
const CARD_OVER_BUDGET_PREFIX = "Company card spend takes cost center";

/** The backend's message when company card spend takes a cost center over its budget and needs a reason; else null. */
export function cardOverBudgetMessage(err) {
  const message = err?.response?.data?.message || "";
  return message.startsWith(CARD_OVER_BUDGET_PREFIX) ? message : null;
}

/**
 * Asked when the report's company card spend takes a cost center over its budget. The bank has already paid the card,
 * so the report can still be submitted with a reason; the reason is recorded for the approvers and Finance. (Spend
 * paid any other way that doesn't fit the budget is still refused by the backend.)
 */
export default function CardOverBudgetReasonModal({ isOpen, message = "", submitting = false, onCancel, onSubmit }) {
  const [reason, setReason] = useState("");
  const [touched, setTouched] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setReason("");
      setTouched(false);
    }
  }, [isOpen]);

  const trimmed = reason.trim();
  const tooShort = trimmed.length < MIN_OVER_LIMIT_REASON_LENGTH;
  // The backend's sentence up to "The card has already been charged…" says which cost center and by how much.
  const detail = message.split(" The card has already been charged")[0];

  const handleSubmit = () => {
    setTouched(true);
    if (!tooShort) onSubmit(trimmed);
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={() => !submitting && onCancel()}
      title="Card spend is over the cost center budget"
      size="md"
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onCancel} disabled={submitting}>
            Cancel
          </Button>
          <Button variant="primary" onClick={handleSubmit} loading={submitting} loadingText="Submitting..." disabled={submitting}>
            Submit with reason
          </Button>
        </div>
      }
    >
      <div className="space-y-3 text-sm">
        <div className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">
          <p className="flex items-start gap-2">
            <AlertTriangle size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
            <span>
              {detail || "Company card spend on this report goes over the cost center's budget."} The card has already been
              charged, so you can still submit this report — tell your approvers and Finance why.
            </span>
          </p>
        </div>
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-gray-700">
            Reason for going over the budget <span className="text-red-600">*</span>
          </span>
          <textarea
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            onBlur={() => setTouched(true)}
            rows={4}
            maxLength={2000}
            disabled={submitting}
            placeholder="For example: Urgent client visit; hotel rates were higher than planned."
            className="w-full resize-y rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-[#0A0082] focus:outline-none focus:ring-2 focus:ring-[#0A0082]/15"
          />
        </label>
        <div className="flex justify-between text-[11px]">
          <span className={touched && tooShort ? "text-red-600" : "text-gray-400"}>
            {touched && tooShort
              ? `Please write at least ${MIN_OVER_LIMIT_REASON_LENGTH} characters.`
              : "Your approvers and Finance will see this reason."}
          </span>
          <span className="text-gray-400">{trimmed.length}/2000</span>
        </div>
      </div>
    </Modal>
  );
}

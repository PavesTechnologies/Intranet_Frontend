import React, { useEffect, useState } from "react";
import { AlertTriangle } from "lucide-react";
import Modal from "@/components/Modal/modal";
import Button from "@/components/Button/Button";
import { corporateCardApi, formatCardMoney, tripLabel } from "@/pages/expense-management/api/corporateCardApi";

/** Matches the backend's minimum (ApprovalWorkflowServiceImpl.MIN_OVER_LIMIT_REASON_LENGTH). */
export const MIN_OVER_LIMIT_REASON_LENGTH = 10;

/**
 * Card holdings of the report that are over their spending limit and still need the employee's reason. Empty when
 * nothing is over the limit, when a reason was already given on an earlier submit, or when the limits can't be read
 * (the backend still checks on submit).
 */
export async function overLimitRowsNeedingReason(reportId) {
  if (!reportId) return [];
  try {
    const data = await corporateCardApi.limitsForReport(reportId);
    const rows = Array.isArray(data) ? data : [];
    const over = rows.filter((r) => r.overLimit);
    if (over.length === 0 || rows.some((r) => r.overLimitReason)) return [];
    return over;
  } catch {
    return [];
  }
}

/**
 * Asked when the employee submits a report whose company card spend is over the trip's spending limit. Over the limit
 * never blocks the report (the card was already charged); the employee explains the extra spend and the reason is shown
 * to the manager, approvers and Finance next to the over-limit banner.
 */
export default function OverLimitReasonModal({ isOpen, rows = [], submitting = false, onCancel, onSubmit }) {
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

  const handleSubmit = () => {
    setTouched(true);
    if (!tooShort) onSubmit(trimmed);
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={() => !submitting && onCancel()}
      title="Card spend is over the trip limit"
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
        <div className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-800">
          <p className="flex items-start gap-2">
            <AlertTriangle size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
            You can still submit this report. Tell your approver why the company card spend went over the limit.
          </p>
          <ul className="mt-1.5 space-y-0.5 pl-5">
            {rows.map((r) => (
              <li key={r.assignmentId}>
                <span className="font-medium">{r.cardLabel}</span>
                {r.trip && <span className="opacity-80"> · {tripLabel(r.trip)}</span>}
                <span className="tabular-nums">
                  {" "}
                  · {formatCardMoney(r.spent, r.currencyCode)} spent of {formatCardMoney(r.spendLimit, r.currencyCode)}, over by{" "}
                  <span className="font-semibold">{formatCardMoney(r.overBy, r.currencyCode)}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-gray-700">
            Reason for the extra spend <span className="text-red-600">*</span>
          </span>
          <textarea
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            onBlur={() => setTouched(true)}
            rows={4}
            maxLength={2000}
            disabled={submitting}
            placeholder="For example: The trip was extended by 2 days at the client's request."
            className="w-full resize-y rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-[#0A0082] focus:outline-none focus:ring-2 focus:ring-[#0A0082]/15"
          />
        </label>
        <div className="flex justify-between text-[11px]">
          <span className={touched && tooShort ? "text-red-600" : "text-gray-400"}>
            {touched && tooShort
              ? `Please write at least ${MIN_OVER_LIMIT_REASON_LENGTH} characters.`
              : "Your manager, approvers and Finance will see this reason."}
          </span>
          <span className="text-gray-400">{trimmed.length}/2000</span>
        </div>
      </div>
    </Modal>
  );
}

import React, { useState } from "react";
import { XCircle } from "lucide-react";
import Button from "@/components/Button/Button";
import Modal from "@/components/Modal/modal";
import FormTextArea from "@/components/forms/FormTextArea";
import { showStatusToast } from "@/components/toastfy/toast";
import { corporateCardApi, errorMessage, formatCardDate, formatCardMoney, withoutReference } from "@/pages/expense-management/api/corporateCardApi";

/**
 * Finance declines a card request the manager approved (for example, no card is free for those dates). The reason is
 * required and shown to the employee, who may ask again (it then goes back to their manager).
 * Used by the Corporate Cards page and the Finance page.
 */
export default function DeclineCardRequestModal({ request, onClose, onDeclined }) {
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const who = request.employeeName || request.employeeId;

  const submit = async (ev) => {
    ev.preventDefault();
    const text = reason.trim();
    if (!text) {
      setError("Give a reason; the employee will see it.");
      return;
    }
    try {
      setSubmitting(true);
      await corporateCardApi.declineRequest(request.requestId, text);
      showStatusToast(`Card request from ${who} declined. They have been told why.`, "success");
      onDeclined();
    } catch (err) {
      showStatusToast(errorMessage(err, "Could not decline the request."), "error", 8000);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen
      onClose={() => !submitting && onClose()}
      title="Decline card request"
      subtitle={`${who} · ${withoutReference(request.title) || "Card request"}`}
      size="md"
      fullScreenMobile
      closeOnBackdrop={false}
      footer={
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button type="button" variant="outline" onClick={onClose} disabled={submitting} className="w-full sm:w-auto">Cancel</Button>
          <Button type="submit" form="decline-card-request-form" variant="danger" loading={submitting} loadingText="Declining..." disabled={submitting} className="w-full sm:w-auto">
            <XCircle size={14} /> Decline request
          </Button>
        </div>
      }
    >
      <form id="decline-card-request-form" onSubmit={submit} className="space-y-4 py-2">
        <div className="rounded-lg border border-gray-200 px-3 py-2 text-sm text-gray-700">
          <p>
            Trip dates <b>{formatCardDate(request.startDate)} – {formatCardDate(request.endDate)}</b>
            {request.amountNeeded != null && <> · needed on card <b>{formatCardMoney(request.amountNeeded)}</b></>}
          </p>
          {request.note && <p className="mt-1 text-xs text-gray-500">“{request.note}”</p>}
        </div>
        <FormTextArea
          label="Reason"
          name="reason"
          requiredMark
          value={reason}
          onChange={(e) => { setReason(e.target.value); setError(""); }}
          maxLength={500}
          placeholder="e.g. No pooled card is free for these dates; please pay and claim the expense"
          error={error}
          disabled={submitting}
        />
        <p className="-mt-2 text-xs text-gray-500">The employee is notified with this reason and can ask again; a new request goes back to their manager.</p>
      </form>
    </Modal>
  );
}

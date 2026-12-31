import React, { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, CreditCard, XCircle } from "lucide-react";
import Button from "@/components/Button/Button";
import Modal from "@/components/Modal/modal";
import FormTextArea from "@/components/forms/FormTextArea";
import { showStatusToast } from "@/components/toastfy/toast";
import {
  corporateCardApi,
  errorMessage,
  formatCardDate, formatCardMoney,
  MANAGER_CARD_REQUESTS_KEY,
} from "@/pages/expense-management/api/corporateCardApi";

/**
 * The manager's decision on one company card request, opened from the row of the cash advance it was asked for with
 * (an advance already decided, so its own dialog no longer applies). Same rules as the "Company card requests" panel:
 * approving sends it to Finance; rejecting needs a reason, which the employee sees.
 */
export default function CardRequestDecisionModal({ request, onClose }) {
  const queryClient = useQueryClient();
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState("");
  const [reasonError, setReasonError] = useState("");
  const [busy, setBusy] = useState(null); // "approve" | "reject"

  const done = () => {
    queryClient.invalidateQueries({ queryKey: MANAGER_CARD_REQUESTS_KEY });
    onClose();
  };

  const approve = async () => {
    try {
      setBusy("approve");
      await corporateCardApi.approveRequest(request.requestId);
      showStatusToast(`Approved. Finance has been asked to assign a card to ${request.employeeName}.`, "success");
      done();
    } catch (err) {
      showStatusToast(errorMessage(err, "Could not approve the request."), "error", 8000);
      queryClient.invalidateQueries({ queryKey: MANAGER_CARD_REQUESTS_KEY });
    } finally {
      setBusy(null);
    }
  };

  const reject = async (ev) => {
    ev.preventDefault();
    if (!reason.trim()) {
      setReasonError("Say why, so the employee knows what to do next.");
      return;
    }
    try {
      setBusy("reject");
      await corporateCardApi.rejectRequest(request.requestId, reason.trim());
      showStatusToast(`Request rejected. ${request.employeeName} has been told why.`, "success");
      done();
    } catch (err) {
      showStatusToast(errorMessage(err, "Could not reject the request."), "error", 8000);
    } finally {
      setBusy(null);
    }
  };

  const dates = request.startDate || request.endDate
    ? `${formatCardDate(request.startDate)} – ${formatCardDate(request.endDate)}`
    : null;

  return (
    <Modal
      isOpen
      onClose={() => busy === null && onClose()}
      title={rejecting ? "Reject company card request" : "Company card request"}
      subtitle={`${request.employeeName} · ${request.title}`}
      size="md"
      fullScreenMobile
      closeOnBackdrop={false}
      footer={
        rejecting ? (
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button type="button" variant="outline" onClick={() => setRejecting(false)} disabled={busy !== null} className="w-full sm:w-auto">Back</Button>
            <Button type="submit" form="row-reject-card-request-form" variant="primary" loading={busy === "reject"} loadingText="Rejecting..." disabled={busy !== null} className="w-full sm:w-auto">
              Reject request
            </Button>
          </div>
        ) : (
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button type="button" variant="outline" onClick={onClose} disabled={busy !== null} className="w-full sm:w-auto">Cancel</Button>
            <Button
              type="button"
              variant="outline"
              disabled={busy !== null}
              onClick={() => { setRejecting(true); setReason(""); setReasonError(""); }}
              className="w-full sm:w-auto"
            >
              <XCircle size={14} className="mr-1.5 text-rose-600" aria-hidden="true" /> Reject
            </Button>
            <Button type="button" variant="primary" loading={busy === "approve"} loadingText="Approving..." disabled={busy !== null} onClick={approve} className="w-full sm:w-auto">
              <CheckCircle2 size={14} className="mr-1.5" aria-hidden="true" /> Approve
            </Button>
          </div>
        )
      }
    >
      {rejecting ? (
        <form id="row-reject-card-request-form" onSubmit={reject} className="space-y-3 py-2 text-sm text-gray-600">
          <p>The request will not go to Finance. {request.employeeName} will see your reason and can ask again.</p>
          <FormTextArea
            label="Reason"
            name="reason"
            value={reason}
            onChange={(e) => { setReason(e.target.value); setReasonError(""); }}
            maxLength={500}
            requiredMark
            error={reasonError}
            disabled={busy !== null}
            placeholder="e.g. Trip dates are not confirmed yet"
          />
        </form>
      ) : (
        <div className="space-y-3 py-2 text-sm text-gray-600">
          <div className="flex items-start gap-3 rounded-xl border border-indigo-200 bg-indigo-50/60 px-4 py-3 text-xs">
            <CreditCard size={16} className="mt-0.5 shrink-0 text-indigo-700" aria-hidden="true" />
            <div className="min-w-0 space-y-0.5">
              <p className="font-semibold text-indigo-900">A company card was asked for this cash advance's trip.</p>
              {dates && <p className="text-gray-600">Trip {dates}</p>}
              {request.amountNeeded != null && (
                <p className="font-medium text-gray-800">Needed on card: {formatCardMoney(request.amountNeeded)}</p>
              )}
              {request.requestedAt && <p className="text-gray-600">Asked {formatCardDate(request.requestedAt.slice(0, 10))}</p>}
              {request.note && <p className="truncate text-gray-600" title={request.note}>Employee's note: {request.note}</p>}
            </div>
          </div>
          <p>Approve to send it to Finance, who will assign a card. Reject with a reason to send it back.</p>
        </div>
      )}
    </Modal>
  );
}

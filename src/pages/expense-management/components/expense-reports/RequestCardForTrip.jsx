import React, { useCallback, useEffect, useState } from "react";
import { CreditCard } from "lucide-react";
import Button from "@/components/Button/Button";
import Modal from "@/components/Modal/modal";
import FormTextArea from "@/components/forms/FormTextArea";
import { showStatusToast } from "@/components/toastfy/toast";
import { corporateCardApi, errorMessage, todayIso, tripDates, tripLabel } from "@/pages/expense-management/api/corporateCardApi";

/**
 * "Request company card" on the employee's own cash advance, before the trip. (For a trip with no advance, the
 * employee asks from Corporate Cards → "Request card for a trip"; the expense report itself comes after the trip.)
 * Finance is notified and still chooses and assigns the card. The server decides whether a request can be sent
 * (open trip, no usable card already held, not asked in the last 24 hours) and says why not; the button shows that.
 */
export default function RequestCardForTrip({ tripType, tripId }) {
  const [status, setStatus] = useState(null);
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const [sending, setSending] = useState(false);

  const load = useCallback(() => {
    if (!tripType || !tripId) return undefined;
    let live = true;
    corporateCardApi
      .requestStatus(tripType, tripId)
      .then((data) => live && setStatus(data))
      .catch(() => live && setStatus(null)); // no button when the status can't be read (e.g. not the owner)
    return () => { live = false; };
  }, [tripType, tripId]);

  useEffect(() => load(), [load]);

  // A card is asked for before the trip. Once it has ended (and no card is held for it) there is nothing to offer.
  const tripEnded = !!status?.trip?.endDate && status.trip.endDate < todayIso();
  if (!status || (tripEnded && !status.heldCardLabel)) return null;

  const send = async (ev) => {
    ev.preventDefault();
    try {
      setSending(true);
      const data = await corporateCardApi.requestCard({ tripType, tripId, note: note.trim() || null });
      setStatus(data);
      setOpen(false);
      setNote("");
      showStatusToast("Finance has been asked for a company card for this trip.", "success");
    } catch (err) {
      showStatusToast(errorMessage(err, "Could not send the request."), "error", 8000);
      load();
    } finally {
      setSending(false);
    }
  };

  const reminder = !!status.lastRequestedAt;

  return (
    <>
      <span title={status.canRequest ? undefined : status.reason} className="inline-flex">
        <Button
          variant="outline"
          size="small"
          disabled={!status.canRequest}
          onClick={() => setOpen(true)}
          className={!status.canRequest ? "!pointer-events-auto cursor-not-allowed" : ""}
        >
          <CreditCard size={14} className="mr-1.5" />
          {status.heldCardLabel ? "Company card assigned" : reminder ? (status.canRequest ? "Remind Finance about card" : "Card requested") : "Request company card"}
        </Button>
      </span>

      {open && (
        <Modal
          isOpen
          onClose={() => !sending && setOpen(false)}
          title={reminder ? "Remind Finance about a company card" : "Request a company card"}
          subtitle={[tripLabel(status.trip), tripDates(status.trip)].filter(Boolean).join(" · ")}
          size="md"
          fullScreenMobile
          closeOnBackdrop={false}
          footer={
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button type="button" variant="outline" onClick={() => setOpen(false)} disabled={sending} className="w-full sm:w-auto">Cancel</Button>
              <Button type="submit" form="request-card-form" variant="primary" loading={sending} loadingText="Sending..." disabled={sending} className="w-full sm:w-auto">
                {reminder ? "Send reminder" : "Send request"}
              </Button>
            </div>
          }
        >
          <form id="request-card-form" onSubmit={send} className="space-y-3 py-2 text-sm text-gray-600">
            <p>
              Finance will choose a company card and assign it to you for this trip. You will then pick it under
              <span className="font-medium text-gray-800"> How did you pay? → Company card</span> on this trip's expenses.
              Card spend is paid by the company and is not added to your reimbursement.
            </p>
            <FormTextArea
              label="Note for Finance (optional)"
              name="note"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              maxLength={500}
              disabled={sending}
              placeholder="e.g. Need it from 5 Dec for hotel and cab bookings"
            />
          </form>
        </Modal>
      )}
    </>
  );
}

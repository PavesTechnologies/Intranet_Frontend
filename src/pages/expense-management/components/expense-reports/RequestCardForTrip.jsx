import React, { useCallback, useEffect, useState } from "react";
import { CreditCard } from "lucide-react";
import Button from "@/components/Button/Button";
import Modal from "@/components/Modal/modal";
import FormInput from "@/components/forms/FormInput";
import FormTextArea from "@/components/forms/FormTextArea";
import { showStatusToast } from "@/components/toastfy/toast";
import {
  corporateCardApi,
  errorMessage,
  parseCardAmount,
  requestSentMessage,
  todayIso,
  tripDates,
  tripLabel,
} from "@/pages/expense-management/api/corporateCardApi";

/**
 * "Request company card" on the employee's own cash advance, before the trip. (For a trip with no advance, the
 * employee asks from Corporate Cards → "Request card for a trip"; the expense report itself comes after the trip.)
 * The request goes to the employee's reporting manager first; once approved, Finance is notified and chooses and
 * assigns the card. The server decides whether a request can be sent (open trip, no card already given for this trip,
 * not asked in the last 24 hours unless the manager rejected it) and says why not; the button shows that. Holding a
 * general card does not stop a request: the employee can still ask for another card for this trip.
 */
export default function RequestCardForTrip({ tripType, tripId, onStatus }) {
  const [status, setStatus] = useState(null);
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  // How much they expect to spend on the card; Finance's spending limit is pre-filled with it.
  const [amount, setAmount] = useState("");
  const [amountError, setAmountError] = useState("");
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
  // Lets the page show the request's progress (TripCardRequestPanel) from this same status.
  useEffect(() => { onStatus?.(status); }, [status, onStatus]);

  // A card is asked for before the trip. Once it has ended (and no card is held for it) there is nothing to offer.
  const tripEnded = !!status?.trip?.endDate && status.trip.endDate < todayIso();
  if (!status || (tripEnded && !status.heldCardLabel)) return null;

  const send = async (ev) => {
    ev.preventDefault();
    const needed = parseCardAmount(amount);
    // Required on a new request; a reminder may leave it empty to keep the amount asked for before.
    if (needed === null && !reminder) {
      setAmountError("Enter how much you need on the card. Finance uses it as the card's spending limit.");
      return;
    }
    if (Number.isNaN(needed)) {
      setAmountError("Enter a valid amount above zero, with at most 2 decimals.");
      return;
    }
    try {
      setSending(true);
      const data = await corporateCardApi.requestCard({ tripType, tripId, note: note.trim() || null, amountNeeded: needed });
      setStatus(data);
      setOpen(false);
      setNote("");
      setAmount("");
      showStatusToast(requestSentMessage(data?.stage), "success", 6000);
    } catch (err) {
      showStatusToast(errorMessage(err, "Could not send the request."), "error", 8000);
      load();
    } finally {
      setSending(false);
    }
  };

  // Rejected by the manager or declined by Finance: a new request goes back to the manager.
  const rejected = status.stage === "MANAGER_REJECTED" || status.stage === "FINANCE_DECLINED";
  const rejectedBy = status.stage === "FINANCE_DECLINED" ? "Finance declined" : "Your manager rejected";
  // A reminder only while a request is still waiting; after a rejection a new request goes back to the manager.
  const reminder = !!status.lastRequestedAt && !rejected;
  const withFinance = status.stage === "PENDING_FINANCE";
  const who = withFinance ? "Finance" : "your manager";
  const otherCard = status.otherCardLabel;

  const label = status.heldCardLabel
    ? "Company card assigned"
    : rejected
      ? "Request company card again"
      : reminder
        ? (status.canRequest ? `Remind ${who} about card` : withFinance ? "Card approved · with Finance" : "Card awaiting manager approval")
        : otherCard ? "Request another company card" : "Request company card";
  const tooltip = !status.canRequest
    ? status.reason
    : rejected
      ? `${rejectedBy} the last request${status.stageNote ? `: ${status.stageNote}` : "."}`
      : undefined;

  return (
    <>
      <span title={tooltip} className="inline-flex">
        <Button
          variant="outline"
          size="small"
          disabled={!status.canRequest}
          onClick={() => setOpen(true)}
          className={!status.canRequest ? "!pointer-events-auto cursor-not-allowed" : ""}
        >
          <CreditCard size={14} className="mr-1.5" />
          {label}
        </Button>
      </span>

      {open && (
        <Modal
          isOpen
          onClose={() => !sending && setOpen(false)}
          title={reminder ? `Remind ${who} about a company card` : "Request a company card"}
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
            {otherCard && !reminder && (
              <p className="rounded-lg border border-indigo-100 bg-indigo-50 px-3 py-2 text-xs text-indigo-900">
                You already hold <span className="font-semibold">{otherCard}</span>, which you can also use on this trip. Ask for
                another card only if you need a separate one for it.
              </p>
            )}
            {rejected && (
              <p className="rounded-lg border border-rose-100 bg-rose-50 px-3 py-2 text-xs text-rose-800">
                {rejectedBy} the last request{status.stageNote ? `: ${status.stageNote}` : "."}
              </p>
            )}
            <p>
              {withFinance
                ? "Your manager has approved this request. Finance will choose a company card and assign it to you for this trip."
                : "Your reporting manager approves the request first. Then Finance chooses a company card and assigns it to you for this trip."}
              {" "}You will then pick it under
              <span className="font-medium text-gray-800"> How did you pay? → Company card</span> on this trip's expenses.
              Card spend is paid by the company and is not added to your reimbursement.
            </p>
            <FormInput
              label={reminder ? "Amount needed on card (INR, optional)" : "Amount needed on card (INR)"}
              name="amountNeeded"
              type="number"
              min="0"
              step="0.01"
              value={amount}
              onChange={(e) => { setAmount(e.target.value); setAmountError(""); }}
              disabled={sending}
              placeholder={reminder ? "Leave empty to keep the amount you asked for" : "e.g. 40000"}
              error={amountError}
            />
            <p className="-mt-1 text-xs text-gray-500">
              Your manager sees this amount, and Finance sets it as the card&apos;s spending limit for this trip. Spend above
              it is flagged for review.
            </p>
            <FormTextArea
              label="Note (optional)"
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

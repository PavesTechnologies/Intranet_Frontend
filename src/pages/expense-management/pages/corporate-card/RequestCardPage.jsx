import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { CreditCard, Info } from "lucide-react";

import Breadcrumb from "@/components/Breadcrumb/Breadcrumb";
import Button from "@/components/Button/Button";
import ConfirmationModal from "@/components/confirmation_modal/ConfirmationModal";
import FormInput from "@/components/forms/FormInput";
import FormTextArea from "@/components/forms/FormTextArea";
import { showStatusToast } from "@/components/toastfy/toast";
import { corporateCardApi, errorMessage, formatCardDate, formatCardMoney } from "@/pages/expense-management/api/corporateCardApi";
import {
  cardRequestPayload,
  cardSettlementRange,
  CARD_SETTLEMENT_WINDOW_DAYS,
  EMPTY_CARD_REQUEST,
  todayIso,
  validateCardRequest,
} from "./cardRequestForm";

export const MY_CARD_REQUESTS_PATH = "/expense-management/corporate-cards?myTab=requests";

const RequiredLabel = ({ children }) => (
  <span>
    {children} <span className="text-red-500">*</span>
  </span>
);

const OptionalLabel = ({ children }) => (
  <span>
    {children} <span className="text-xs font-normal text-gray-400">(Optional)</span>
  </span>
);

const breadcrumbs = [
  { label: "Expense Management", to: "/expense-management/dashboard" },
  { label: "Corporate Cards", to: "/expense-management/corporate-cards" },
  { label: "Request a Card" },
];

/**
 * "Request a company card": the only way to ask for a corporate card. It is its own flow (CCR-YYYY-NNNN), separate
 * from cash advances and expense reports: the reporting manager approves it, Finance assigns a card with the approved
 * amount as its limit, and when the card comes back any spend above that limit is recovered by Finance.
 */
export default function RequestCardPage() {
  const navigate = useNavigate();
  const [form, setForm] = useState(EMPTY_CARD_REQUEST);
  const [errors, setErrors] = useState({});
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const today = todayIso();
  const settlementRange = cardSettlementRange(form.endDate);

  const update = (field) => (event) => {
    const value = event.target.value;
    setForm((prev) => ({ ...prev, [field]: value }));
    setErrors((prev) => (prev[field] ? { ...prev, [field]: undefined } : prev));
  };

  const handleSubmit = (event) => {
    event.preventDefault();
    const found = validateCardRequest(form, today);
    setErrors(found);
    const first = Object.keys(found)[0];
    if (first) {
      document.getElementById(first)?.focus?.();
      return;
    }
    setConfirmOpen(true);
  };

  const send = async () => {
    setSubmitting(true);
    try {
      const sent = await corporateCardApi.requestUpcomingTrip(cardRequestPayload(form));
      showStatusToast(
        sent?.stage === "PENDING_FINANCE"
          ? "Card request sent to Finance, who will assign the card."
          : "Card request sent to your reporting manager. Once approved, Finance assigns the card.",
        "success", { autoClose: 6000 }
      );
      setConfirmOpen(false);
      navigate(MY_CARD_REQUESTS_PATH);
    } catch (error) {
      showStatusToast(errorMessage(error, "Could not send the card request."), "error", { autoClose: 8000 });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-3">
      <Breadcrumb items={breadcrumbs} />

      <div className="flex flex-col gap-3 rounded-xl border border-gray-200 bg-white p-3.5 shadow-sm sm:p-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-indigo-50 text-[#0A0082]">
            <CreditCard size={20} aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h1 className="text-lg font-bold text-[#0a174e]">Request a company card</h1>
            <p className="mt-0.5 text-xs text-gray-500">
              Ask for a corporate card for an upcoming business trip. Your reporting manager approves it, then Finance assigns the card.
            </p>
          </div>
        </div>
      </div>

      <div className="flex gap-2.5 rounded-lg border border-indigo-100 bg-indigo-50/60 px-3 py-2.5 text-xs text-indigo-900">
        <Info size={16} className="mt-0.5 shrink-0 text-indigo-600" aria-hidden="true" />
        <ul className="space-y-0.5">
          <li>A company card is <b>separate from a cash advance</b>: no cash is paid to you and nothing is added to your advance balance.</li>
          <li>The amount you ask for becomes the card's <b>approved limit</b>. Spend above it is recovered when the card is returned (salary deduction or repayment).</li>
          <li>Card spend is tracked against your cost center's <b>card budget</b>, not the cash advance budget.</li>
        </ul>
      </div>

      <form onSubmit={handleSubmit} noValidate className="space-y-4 rounded-xl border border-gray-200 bg-white p-4 shadow-sm" aria-label="Request a company card">
        <div>
          <h2 className="text-sm font-bold text-gray-900">Trip</h2>
          <p className="mt-0.5 text-[11px] text-gray-500">The business trip the card is for.</p>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <FormInput
            label={<RequiredLabel>Trip start date</RequiredLabel>}
            name="startDate"
            type="date"
            min={today}
            value={form.startDate}
            onChange={update("startDate")}
            error={errors.startDate}
          />
          <FormInput
            label={<RequiredLabel>Trip end date</RequiredLabel>}
            name="endDate"
            type="date"
            min={form.startDate || today}
            value={form.endDate}
            onChange={update("endDate")}
            error={errors.endDate}
          />
          <FormInput
            className="md:col-span-2"
            label={<RequiredLabel>Purpose</RequiredLabel>}
            name="purpose"
            value={form.purpose}
            maxLength={200}
            onChange={update("purpose")}
            placeholder="e.g. Client visit, Pune"
            error={errors.purpose}
          />
          <FormInput
            label={<RequiredLabel>Amount needed on card (INR)</RequiredLabel>}
            name="amountNeeded"
            type="number"
            min="0"
            step="0.01"
            value={form.amountNeeded}
            onChange={update("amountNeeded")}
            placeholder="e.g. 25000"
            error={errors.amountNeeded}
          />
        </div>

        <div>
          <h2 className="text-sm font-bold text-gray-900">Card dates</h2>
          <p className="mt-0.5 text-[11px] text-gray-500">
            When the card must reach you, and when you will submit the trip's card expenses (within {CARD_SETTLEMENT_WINDOW_DAYS} days after the trip).
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <FormInput
            label={<RequiredLabel>Needed by date</RequiredLabel>}
            name="neededByDate"
            type="date"
            min={today}
            max={form.startDate || undefined}
            value={form.neededByDate}
            onChange={update("neededByDate")}
            error={errors.neededByDate}
          />
          <FormInput
            label={<RequiredLabel>Settlement expected date</RequiredLabel>}
            name="settlementDueDate"
            type="date"
            min={settlementRange?.min}
            max={settlementRange?.max}
            value={form.settlementDueDate}
            onChange={update("settlementDueDate")}
            error={errors.settlementDueDate}
          />
        </div>

        <FormTextArea
          label={<OptionalLabel>Note</OptionalLabel>}
          name="note"
          value={form.note}
          onChange={update("note")}
          placeholder="Anything Finance should know, e.g. expected hotel and travel spend."
          rows={3}
          error={errors.note}
        />

        <div className="flex flex-col-reverse gap-2 border-t border-gray-100 pt-4 sm:flex-row sm:justify-end">
          <Button type="button" variant="outline" onClick={() => navigate("/expense-management/corporate-cards")} disabled={submitting} className="text-xs">
            Cancel
          </Button>
          <Button type="submit" variant="primary" disabled={submitting} className="text-xs">
            Send card request
          </Button>
        </div>
      </form>

      <ConfirmationModal
        isOpen={confirmOpen}
        title="Send company card request"
        variant="primary"
        message={
          `Company card for ${formatCardDate(form.startDate)} – ${formatCardDate(form.endDate)}, ` +
          `amount needed ${formatCardMoney(Number(form.amountNeeded) || 0)}. ` +
          `Card needed by ${formatCardDate(form.neededByDate)}; card expenses settled by ${formatCardDate(form.settlementDueDate)}. ` +
          "It goes to your reporting manager, then Finance. No cash advance is created."
        }
        confirmText="Send request"
        cancelText="Cancel"
        onConfirm={send}
        onCancel={() => setConfirmOpen(false)}
        isLoading={submitting}
      />
    </div>
  );
}

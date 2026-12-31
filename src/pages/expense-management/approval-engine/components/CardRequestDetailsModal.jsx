import React from "react";
import Modal from "@/components/Modal/modal";
import { formatCardDate, formatCardMoney } from "@/pages/expense-management/api/corporateCardApi";

export const CARD_REQUEST_KIND_LABELS = { CARD_REQUEST: "Card request", UPCOMING_TRIP: "Upcoming trip", CASH_ADVANCE: "Cash advance", EXPENSE_REPORT: "Expense report" };

export const cardTripDates = (r) =>
  r?.startDate || r?.endDate ? `${formatCardDate(r.startDate)} – ${formatCardDate(r.endDate)}` : null;

/**
 * Read-only details of one company card request (employee, trip, amount, needed-by and settlement dates, purpose),
 * opened by View on a card request row. The caller supplies the footer with the actions that apply to them: the
 * manager approves or rejects; Finance assigns a card or declines. `intro` is a line under the details.
 */
export default function CardRequestDetailsModal({ request, onClose, footer, intro }) {
  if (!request) return null;
  const rows = [
    ["Employee", request.employeeName || request.employeeId],
    ["Request for", CARD_REQUEST_KIND_LABELS[request.kind] || "Trip"],
    ["Trip dates", cardTripDates(request)],
    ["Amount needed on card", request.amountNeeded != null ? formatCardMoney(request.amountNeeded) : null],
    ["Card needed by", request.neededByDate ? formatCardDate(request.neededByDate) : null],
    ["Expenses to be submitted by", request.settlementDueDate ? formatCardDate(request.settlementDueDate) : null],
    ["Asked on", request.requestedAt ? formatCardDate(String(request.requestedAt).slice(0, 10)) : null],
  ];
  return (
    <Modal
      isOpen
      onClose={onClose}
      title="Corporate card request"
      subtitle={[request.employeeName || request.employeeId, request.title].filter(Boolean).join(" · ")}
      size="md"
      fullScreenMobile
      footer={footer}
    >
      <dl className="grid grid-cols-1 gap-x-6 gap-y-3 py-2 text-sm sm:grid-cols-2" data-card-request-details>
        {rows.map(([label, value]) => (
          <div key={label}>
            <dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{label}</dt>
            <dd className="mt-0.5 text-gray-900">{value || <span className="text-gray-400">—</span>}</dd>
          </div>
        ))}
        <div className="sm:col-span-2">
          <dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Purpose / justification</dt>
          <dd className="mt-0.5 whitespace-pre-wrap text-gray-900">{request.note || <span className="text-gray-400">—</span>}</dd>
        </div>
      </dl>
      {intro && <p className="mt-2 text-xs text-slate-500">{intro}</p>}
    </Modal>
  );
}

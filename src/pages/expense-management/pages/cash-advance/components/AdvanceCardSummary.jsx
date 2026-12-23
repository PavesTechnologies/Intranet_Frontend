import React from "react";
import { CreditCard } from "lucide-react";
import { formatCardDate, formatCardMoney } from "@/pages/expense-management/api/corporateCardApi";
import { describeCardStatus } from "@/pages/expense-management/components/expense-reports/TripCardRequestPanel";

/**
 * Short company-card box under the advance's account summary: which card was given for this trip, its limit, and when
 * it is due back or was returned. Renders nothing when no card was asked for or given.
 */
export default function AdvanceCardSummary({ status }) {
  const d = describeCardStatus(status);
  if (!d) return null;
  const { p, currency, assigned, returned, overdue, badge } = d;

  return (
    <section className="mt-4 rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-sm font-bold text-[#0a174e]">
          <CreditCard size={16} className="text-[#0A0082]" /> Company card
        </h3>
        <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${badge.cls}`}>{badge.text}</span>
      </div>
      <dl className="space-y-2 text-xs">
        <Row label="Card" value={assigned ? p.cardLabel : "Not assigned yet"} muted={!assigned} />
        {p.amountRequested != null && <Row label="Requested on card" value={formatCardMoney(p.amountRequested, currency)} />}
        {assigned && (
          <Row label="Approved limit" value={p.spendLimit != null ? formatCardMoney(p.spendLimit, currency) : "No limit set"} />
        )}
        {assigned && p.assignedFrom && <Row label="Issued from" value={formatCardDate(p.assignedFrom)} />}
        {returned ? (
          <Row label="Returned on" value={formatCardDate(p.returnedOn)} />
        ) : (
          assigned && (
            <Row
              label="Return card by"
              value={p.expectedReturnDate ? formatCardDate(p.expectedReturnDate) : "—"}
              tone={overdue ? "text-rose-700 font-semibold" : undefined}
            />
          )
        )}
      </dl>
    </section>
  );
}

function Row({ label, value, muted = false, tone }) {
  return (
    <div className="flex items-start justify-between gap-3">
      <dt className="text-gray-500">{label}</dt>
      <dd className={`text-right break-words ${tone || (muted ? "text-gray-400" : "font-medium text-gray-900")}`}>{value}</dd>
    </div>
  );
}

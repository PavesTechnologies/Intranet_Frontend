import React from "react";
import {
  CARD_REQUEST_STATUS_STYLE,
  cardRequestStatusLabel,
  formatCardDate,
  formatCardMoney,
  recoveryMethodLabel,
} from "@/pages/expense-management/api/corporateCardApi";

/** Shared pieces of the card request tables (employee "My card requests" and Finance "Card settlement"). */

export const intranetThead = "bg-gradient-to-r from-blue-900 to-indigo-900 text-left text-xs font-semibold uppercase text-white";
export const th = "px-2.5 py-2 whitespace-nowrap";
export const td = "px-2.5 py-2 align-top";
export const zebra = (i) => (i % 2 === 0 ? "bg-white" : "bg-slate-50/70");

export function CardRequestStatusChip({ status, stage }) {
  return (
    <span
      className={`inline-flex items-center whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${
        CARD_REQUEST_STATUS_STYLE[status] || "bg-gray-100 text-gray-600 ring-gray-500/20"
      }`}
    >
      {cardRequestStatusLabel(status, stage)}
    </span>
  );
}

/** "₹1,200.00", or a dash for no amount; red for a positive overspend / outstanding when {@code warn}. */
export function Money({ value, currency = "INR", warn = false, muted = false }) {
  if (value === null || value === undefined || value === "") return <span className="text-gray-400">—</span>;
  const n = Number(value);
  const tone = warn && n > 0 ? "font-semibold text-rose-700" : muted ? "text-gray-500" : "text-gray-800";
  return <span className={`tabular-nums ${tone}`}>{formatCardMoney(n, currency)}</span>;
}

export const tripRange = (r) =>
  r?.tripStartDate || r?.tripEndDate ? `${formatCardDate(r.tripStartDate)} – ${formatCardDate(r.tripEndDate)}` : "—";

/** The cards issued for a request and the overspend recoveries recorded on it (expanded row). */
export function CardRequestBreakdown({ request: r }) {
  const cards = r.cards || [];
  const recoveries = r.recoveries || [];
  const cur = r.currencyCode || "INR";
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <div>
        <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-gray-500">Cards issued</p>
        {cards.length === 0 ? (
          <p className="text-xs text-gray-500">No card has been assigned yet.</p>
        ) : (
          <table className="w-full text-xs">
            <thead className="text-left text-[11px] text-gray-500">
              <tr>
                <th className="py-1 pr-2 font-medium">Card</th>
                <th className="py-1 pr-2 font-medium">Issued</th>
                <th className="py-1 pr-2 font-medium">Return by / returned</th>
                <th className="py-1 pr-2 text-right font-medium">Limit</th>
                <th className="py-1 text-right font-medium">Spent</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {cards.map((c) => (
                <tr key={c.assignmentId}>
                  <td className="py-1 pr-2 font-medium text-gray-800">{c.cardLabel || "Card"}</td>
                  <td className="py-1 pr-2 text-gray-700">{formatCardDate(c.assignedFrom)}</td>
                  <td className="py-1 pr-2 text-gray-700">
                    {c.returnedOn ? (
                      <>Returned {formatCardDate(c.returnedOn)}</>
                    ) : (
                      <>Due {formatCardDate(c.expectedReturnDate)} <span className="text-amber-700">· with employee</span></>
                    )}
                  </td>
                  <td className="py-1 pr-2 text-right"><Money value={c.spendLimit} currency={cur} /></td>
                  <td className="py-1 text-right"><Money value={c.spent} currency={cur} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      <div>
        <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-gray-500">Overspend recoveries</p>
        {recoveries.length === 0 ? (
          <p className="text-xs text-gray-500">No recovery recorded.</p>
        ) : (
          <table className="w-full text-xs">
            <thead className="text-left text-[11px] text-gray-500">
              <tr>
                <th className="py-1 pr-2 font-medium">Method</th>
                <th className="py-1 pr-2 font-medium">Date</th>
                <th className="py-1 pr-2 font-medium">Reference / note</th>
                <th className="py-1 text-right font-medium">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {recoveries.map((x) => (
                <tr key={x.recoveryId}>
                  <td className="py-1 pr-2 font-medium text-gray-800">{recoveryMethodLabel(x.method)}</td>
                  <td className="py-1 pr-2 text-gray-700">{formatCardDate(x.effectiveDate || (x.recordedAt || "").slice(0, 10))}</td>
                  <td className="py-1 pr-2 text-gray-600">
                    {[x.reference, x.note].filter(Boolean).join(" · ") || "—"}
                    {x.recordedBy && <span className="block text-[10px] text-gray-400">by {x.recordedBy}</span>}
                  </td>
                  <td className="py-1 text-right"><Money value={x.amount} currency={cur} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {r.statusReason && (
          <p className="mt-2 text-xs text-gray-600">
            <span className="font-medium text-gray-700">Remarks:</span> {r.statusReason}
          </p>
        )}
        {r.note && (
          <p className="mt-1 text-xs text-gray-600">
            <span className="font-medium text-gray-700">Note:</span> {r.note}
          </p>
        )}
      </div>
    </div>
  );
}

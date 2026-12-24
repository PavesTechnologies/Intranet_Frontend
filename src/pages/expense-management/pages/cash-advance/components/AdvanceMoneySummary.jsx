import React from "react";
import { Wallet } from "lucide-react";
import { formatMoney } from "@/pages/expense-management/pages/cash-advance/cashAdvanceDisplay";
import { openLinkedReports } from "@/pages/expense-management/pages/cash-advance/settlementFigures";
import { UsageBar, UsageLegend } from "@/pages/expense-management/pages/cash-advance/components/AdvanceRowDetails";
import { carryForwardRequest } from "@/pages/expense-management/pages/cash-advance/carryForwardRequest";

function Row({ label, value, note, tone = "text-gray-900", muted = false, strong = false }) {
  return (
    <div className="flex items-start justify-between gap-3 py-2.5">
      <div className="min-w-0">
        <p className={`text-xs ${strong ? "font-semibold text-gray-900" : "text-gray-600"}`}>{label}</p>
        {note && <p className="mt-0.5 text-[11px] leading-snug text-gray-400">{note}</p>}
      </div>
      <p className={`shrink-0 tabular-nums ${strong ? "text-base font-bold" : "text-sm font-semibold"} ${muted ? "text-gray-300" : tone}`}>
        {value}
      </p>
    </div>
  );
}

export { carryForwardRequest };

/**
 * A statement-style summary of one advance's money. Every amount is listed, in the order the money moves: requested,
 * approved, paid out, spent on expenses, left with the employee, carried forward, deducted from salary, and what is
 * still outstanding. {@code figures} comes from figuresForAdvance(); nothing is recalculated here.
 */
export default function AdvanceMoneySummary({ advance, figures: f }) {
  const cur = advance.currencyCode || "INR";
  const money = (v) => formatMoney(v, cur);
  const later = (v) => (f.paidOut ? money(v) : "—");
  const cf = carryForwardRequest(advance);
  // For a Carry Forward request the approved amount includes the carried part, so the cash approved is compared with the
  // new cash asked for, not with the total.
  // figures.approved is already cash only (carried-in balance taken out in settlementFiguresFor).
  const cashApproved = f.approved;
  const cashAsked = cf ? cf.newCash : f.requested;
  const owing = f.paidOut && f.outstanding > 0;
  // Expenses still in approval are counted in "Spent" and held against the advance, so Outstanding is what is left to
  // settle now (the server's settleableAmount).
  const inApproval = openLinkedReports(f.reports).reduce((t, r) => t + Number(r.claimedAmount || 0), 0);

  // A company card request, settled like a cash advance: the card limit, the spend on it, and what is owed back.
  const cs = f.cardSettlement;
  if (cs) {
    return (
      <section aria-label="Account summary" className="rounded-xl border border-gray-200 bg-white shadow-sm" data-card-summary>
        <div className="flex items-center gap-2 border-b border-gray-100 px-4 py-3">
          <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#0A0082]/10 text-[#0A0082]">
            <Wallet size={15} aria-hidden="true" />
          </span>
          <h3 className="text-sm font-bold text-[#0a174e]">Company card settlement</h3>
        </div>
        <div className="divide-y divide-dashed divide-gray-200 px-4">
          <Row label="Card limit" value={money(cs.accepted)} note="Accepted amount for this trip" />
          <Row label="Spent on card" value={money(cs.spent)} tone="text-sky-700" note={inApproval > 0 ? `${money(inApproval)} is on reports still in approval` : null} />
          <Row label="Over the limit" value={money(cs.excess)} tone={cs.excess > 0 ? "text-rose-700" : "text-gray-400"} note="Owed back by the employee" />
          {cs.recovered > 0 && <Row label="Recovered" value={`− ${money(cs.recovered)}`} tone="text-emerald-700" note="Salary deduction or repaid" />}
          {cs.bypassed > 0 && (
            <Row
              label="Deduction bypassed by Finance"
              value={`− ${money(cs.bypassed)}`}
              tone="text-violet-700"
              note={cs.bypasses.map((b) => b.reason).filter(Boolean).join(" · ") || null}
            />
          )}
          <Row
            label="Outstanding"
            value={money(cs.outstanding)}
            strong
            tone={cs.outstanding > 0 ? "text-amber-700" : "text-emerald-700"}
            note={cs.outstanding > 0 ? (cs.cardReturned ? "To recover from salary, or bypass" : "Settled after the card is returned") : "Nothing to recover"}
          />
        </div>
      </section>
    );
  }

  return (
    <section aria-label="Account summary" className="rounded-xl border border-gray-200 bg-white shadow-sm">
      <div className="flex items-center gap-2 border-b border-gray-100 px-4 py-3">
        <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#0A0082]/10 text-[#0A0082]">
          <Wallet size={15} aria-hidden="true" />
        </span>
        <h3 className="text-sm font-bold text-[#0a174e]">Account summary</h3>
      </div>

      <div className="divide-y divide-dashed divide-gray-200 px-4">
        {cf ? (
          <>
            <Row label="New cash requested" value={money(cf.newCash)} note="Cash Advance + Carry Forward" />
            <Row
              label="Carry forward added"
              value={`+ ${money(cf.carry)}`}
              tone="text-violet-700"
              note={cf.moved ? "Brought forward from your earlier advance. Not disbursed again." : "Credited when Finance gives final approval. Not disbursed again."}
            />
            <Row label="Total advance" value={money(cf.total)} strong />
          </>
        ) : (
          <Row label="Requested" value={money(f.requested)} />
        )}
        <Row
          label="Approved"
          value={f.approvedKnown ? money(f.approved) : "—"}
          muted={!f.approvedKnown}
          tone="text-indigo-700"
          note={
            !f.approvedKnown
              ? "Not approved yet"
              : cashApproved > 0 && cashAsked > cashApproved
                ? `Reduced by ${money(cashAsked - cashApproved)}`
                : null
          }
        />
        <Row label="Amount disbursed" value={later(f.disbursed)} muted={!f.paidOut} tone="text-indigo-700" note={f.paidOut ? null : f.cardDisbursed ? `Given on company card${f.card?.maskedNumber ? ` ${f.card.maskedNumber}` : ""}: no cash paid` : "Pending disbursement"} />

        {f.carriedIn > 0 && (
          <Row label="Outstanding" value={later(f.owed)} muted={!f.paidOut} note={`incl. ${money(f.carriedIn)} brought forward`} />
        )}
        <Row
          label="Utilised against expenses"
          value={later(f.consumed)}
          muted={!f.paidOut}
          tone="text-sky-700"
          note={f.paidOut && f.approvedConsumed !== null && f.consumed > 0 ? `${money(f.approvedConsumed)} approved` : "Expenses added"}
        />
        <Row
          label="Unutilised balance"
          value={later(f.remaining)}
          muted={!f.paidOut}
          note={f.paidOut && f.owedToEmployee > 0 ? `Payable to you: ${money(f.owedToEmployee)}` : "Disbursed − utilised"}
        />
        <Row
          label="Carried forward"
          value={later(f.carriedForward)}
          muted={!f.paidOut}
          tone="text-violet-700"
          note={f.held > 0 ? `${money(f.held)} held in outstanding` : f.moved > 0 ? `${money(f.moved)} taken into a later advance` : null}
        />
        <Row
          label="Salary deducted"
          value={later(f.salaryDeducted)}
          muted={!f.paidOut}
          tone="text-emerald-700"
          note={f.paidOut && f.otherRepaid > 0 ? `+ ${money(f.otherRepaid)} repaid` : null}
        />
      </div>

      <div className={`mx-4 mb-3 mt-1 rounded-lg px-3 ${owing ? "bg-amber-50" : "bg-[#F4F6FC]"}`}>
        <Row
          label="Outstanding"
          value={later(f.outstanding)}
          muted={!f.paidOut}
          tone={owing ? "text-amber-700" : "text-[#0a174e]"}
          strong
          note={f.paidOut && inApproval > 0 ? `${money(inApproval)} more is held for expenses in approval, and set against the advance once approved.` : null}
        />
      </div>

      {f.paidOut && f.owed > 0 && (
        <div className="px-4 pb-3">
          <UsageBar figures={f} />
          <UsageLegend />
        </div>
      )}

    </section>
  );
}

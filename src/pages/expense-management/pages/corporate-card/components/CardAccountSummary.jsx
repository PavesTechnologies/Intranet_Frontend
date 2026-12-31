import React from "react";
import { CreditCard } from "lucide-react";
import { formatCardDate, formatCardMoney } from "@/pages/expense-management/api/corporateCardApi";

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

/**
 * Statement-style money of one card request, beside the request like the cash advance's account summary: asked for,
 * limit Finance approved, spent on the card, and how much of that is verified, in review or still in draft.
 */
export default function CardAccountSummary({ details, figures: f }) {
  const money = (v) => formatCardMoney(v, f.currency) || "—";
  const later = (v) => (f.assigned ? money(v) : "—");
  const p = details.progress || {};

  return (
    <section aria-label="Card summary" className="rounded-xl border border-gray-200 bg-white shadow-sm">
      <div className="flex items-center gap-2 border-b border-gray-100 px-4 py-3">
        <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#0A0082]/10 text-[#0A0082]">
          <CreditCard size={15} aria-hidden="true" />
        </span>
        <h3 className="text-sm font-bold text-[#0a174e]">Card summary</h3>
      </div>

      <div className="divide-y divide-dashed divide-gray-200 px-4">
        <Row label="Requested on card" value={f.requested != null ? money(f.requested) : "—"} muted={f.requested == null}
          note={f.requested == null ? "No amount given" : null} />
        <Row
          label="Card assigned"
          value={f.assigned ? p.cardLabel : "—"}
          muted={!f.assigned}
          tone="text-indigo-700"
          note={f.assigned
            ? [p.assignedByName && `By ${p.assignedByName}`, p.assignedFrom && `from ${formatCardDate(p.assignedFrom)}`].filter(Boolean).join(" ")
            : "Pending Finance assignment"}
        />
        <Row
          label="Approved limit"
          value={f.assigned ? (f.limit != null ? money(f.limit) : "No limit") : "—"}
          muted={!f.assigned}
          tone="text-indigo-700"
          note={f.assigned && f.limit != null && f.requested != null && f.limit < f.requested ? `Reduced by ${money(f.requested - f.limit)}` : null}
        />
        <Row label="Spent on card" value={later(f.used)} muted={!f.assigned} tone="text-sky-700"
          note={f.assigned ? `${f.lines.length} line item${f.lines.length === 1 ? "" : "s"}` : "Line items added"} />
        <Row label="Verified expenses" value={later(f.verified)} muted={!f.assigned} tone="text-emerald-700" note="Approved line items" />
        <Row label="In verification" value={later(f.inReview)} muted={!f.assigned} tone="text-amber-700" note="Submitted, being checked" />
        <Row label="Not yet submitted" value={later(f.drafted)} muted={!f.assigned} note="Still in a draft report" />
        <Row label="Unused limit" value={f.assigned && f.limit != null ? money(f.left) : "—"} muted={!f.assigned || f.limit == null}
          note="Limit − spent" />
        <Row
          label="Card return"
          value={f.returned ? formatCardDate(p.returnedOn) : f.assigned && p.expectedReturnDate ? formatCardDate(p.expectedReturnDate) : "—"}
          muted={!f.assigned}
          note={f.returned ? "Returned" : f.assigned ? "Return to Finance by" : null}
        />
      </div>

      <div className={`mx-4 mb-3 mt-1 rounded-lg px-3 ${f.overLimit > 0 ? "bg-rose-50" : "bg-[#F4F6FC]"}`}>
        <Row
          label={f.overLimit > 0 ? "Over the limit" : "Outstanding to verify"}
          value={f.overLimit > 0 ? money(f.overLimit) : later(f.inReview + f.drafted)}
          muted={!f.assigned}
          tone={f.overLimit > 0 ? "text-rose-700" : "text-[#0a174e]"}
          strong
          note={f.overLimit > 0 ? "Spent more than the approved limit. Shown to reviewers, not blocked." : null}
        />
      </div>
    </section>
  );
}

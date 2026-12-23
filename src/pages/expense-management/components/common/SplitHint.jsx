import React, { useState } from "react";
import { createPortal } from "react-dom";
import { Info } from "lucide-react";

const money = (v) => Number(v || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export const SPLIT_DOT = {
  advance: "bg-sky-500",
  paid: "bg-emerald-500",
  due: "bg-amber-500",
  none: "bg-slate-400",
  salary: "bg-rose-500",
  refund: "bg-teal-500",
  carried: "bg-violet-500",
};

/**
 * A small info icon beside an amount. Hovering or focusing it shows where the money went, one line per part
 * (e.g. "From cash advance 2,000.00 / Paid to you 59.55"), so the table cell keeps to a single figure.
 * The popup is fixed-positioned in a portal, so a table's scroll box cannot clip it.
 * parts: [{ key, label, amount, dot: "advance" | "paid" | "due" | "none" }]
 * totalLabel names the line under the divider (default "Total"); note is one short line at the bottom.
 */
export default function SplitHint({ parts, label = "Breakdown", total = null, totalLabel = "Total", note = null }) {
  const [at, setAt] = useState(null);
  if (!parts?.length) return null;
  const show = (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    setAt({ left: r.left + r.width / 2, top: r.bottom + 6 });
  };
  const hide = () => setAt(null);
  return (
    <>
      <button
        type="button"
        data-split-hint
        onClick={(e) => e.stopPropagation()}
        onMouseEnter={show}
        onMouseLeave={hide}
        onFocus={show}
        onBlur={hide}
        aria-label={`${label}: ${parts.map((p) => `${p.label} ${money(p.amount)}`).join(", ")}`}
        className="inline-flex shrink-0 rounded-full p-0.5 text-slate-400 hover:text-[#0A0082] focus:text-[#0A0082] focus:outline-none"
      >
        <Info size={13} aria-hidden="true" />
      </button>
      {at &&
        createPortal(
          <span
            role="tooltip"
            style={{ left: at.left, top: at.top }}
            className="pointer-events-none fixed z-[1000] w-60 -translate-x-1/2 rounded-lg border border-slate-200 bg-white p-2.5 text-left shadow-lg"
          >
            <span className="mb-1 block text-[10px] font-semibold uppercase tracking-wide text-slate-400">{label}</span>
            {parts.map((p) => (
              <span key={p.key || p.label} className="flex items-center justify-between gap-3 py-0.5 text-[11px] text-slate-600">
                <span className="inline-flex items-center gap-1.5">
                  <span className={`h-2 w-2 rounded-full ${SPLIT_DOT[p.dot] || SPLIT_DOT.none}`} />
                  {p.label}
                </span>
                <span className="font-semibold tabular-nums text-slate-900">{money(p.amount)}</span>
              </span>
            ))}
            {/* The parts add up to this, so the reader can check the sum. */}
            {total != null && (
              <span className="mt-1 flex items-center justify-between gap-3 border-t border-slate-100 pt-1 text-[11px] font-semibold text-slate-900">
                <span>{totalLabel}</span>
                <span className="tabular-nums">{money(total)}</span>
              </span>
            )}
            {note && <span className="mt-1.5 block text-[10.5px] leading-snug text-slate-500">{note}</span>}
          </span>,
          document.body,
        )}
    </>
  );
}

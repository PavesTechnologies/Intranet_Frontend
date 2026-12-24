import { ChevronRight } from "lucide-react";
import { ChangeBadge } from "./primitives";

/** Gradient strip along the card's bottom edge. */
const BARS = {
  navy: "linear-gradient(90deg, #0A0082, #4f46e5)",
  red: "linear-gradient(90deg, #dc2626, #f87171)",
};

/**
 * One KPI tile: title, headline value, % change against the comparison period
 * with the previous value, and an optional detail line. When `onClick` is set
 * the whole card is a button that drills into the related view.
 *
 *   accent     — module colour for the icon chip (omit for neutral)
 *   change     — { pct, goodWhenUp, previous } ; pct null hides the trend
 *   footnote   — small secondary line (breakdown / definition)
 *   bar        — colour of the bottom strip: "navy" | "red" (omit for none)
 */
export default function KpiCard({ title, value, icon: Icon, accent, change, footnote, onClick, actionLabel, loading, bar }) {
  const Wrapper = onClick ? "button" : "div";
  return (
    <Wrapper
      type={onClick ? "button" : undefined}
      onClick={onClick}
      aria-label={onClick ? `${title}: ${value}. ${actionLabel ?? "View details"}` : undefined}
      className={`group relative flex h-full min-w-0 flex-col overflow-hidden rounded-xl border border-slate-200 bg-white px-3 pt-2 ${bar ? "pb-3" : "pb-2"} text-left transition ${
        onClick ? "cursor-pointer hover:border-[#0A0082]/30 hover:shadow-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0A0082]/40" : ""
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <p className="min-w-0 truncate text-[10px] font-semibold uppercase leading-snug tracking-wider text-slate-500">{title}</p>
        {Icon && (
          <span
            className="hidden h-5 w-5 shrink-0 items-center justify-center rounded min-[420px]:flex"
            style={{ backgroundColor: `${accent ?? "#0A0082"}14`, color: accent ?? "#0A0082" }}
          >
            <Icon className="h-3 w-3" aria-hidden="true" />
          </span>
        )}
      </div>

      <p className={`mt-0.5 font-heading text-base font-semibold leading-tight tracking-tight text-slate-900 tabular-nums ${loading ? "animate-pulse text-slate-300" : ""}`}>
        {value}
      </p>

      <div className="mt-auto pt-1">
        {change && (
          <p className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-1 text-[11px] text-slate-500">
            <ChangeBadge pct={change.pct} goodWhenUp={change.goodWhenUp} tone={change.tone} />
            <span className="truncate">{change.available === false ? "No comparison data" : `vs ${change.previous}`}</span>
          </p>
        )}
        {(footnote || onClick) && (
          <p className="mt-0.5 flex min-w-0 items-center justify-between gap-1 text-[10.5px] text-slate-400">
            <span className="truncate" title={typeof footnote === "string" ? footnote : undefined}>{footnote}</span>
            {onClick && (
              <span className="flex shrink-0 items-center text-[#0A0082] opacity-60 transition group-hover:opacity-100" title={actionLabel ?? "View details"}>
                <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
              </span>
            )}
          </p>
        )}
      </div>
      {BARS[bar] && <span className="absolute inset-x-0 bottom-0 h-1" style={{ background: BARS[bar] }} aria-hidden="true" />}
    </Wrapper>
  );
}

/** Responsive grid for KPI cards (4 per row on wide screens for 8 cards, 3 for 6). */
export function KpiGrid({ children, count }) {
  const cols = count > 6 ? "xl:grid-cols-4" : count === 5 ? "sm:grid-cols-3 xl:grid-cols-5" : "lg:grid-cols-3 2xl:grid-cols-6";
  return <div className={`grid grid-cols-2 gap-2 ${cols}`}>{children}</div>;
}

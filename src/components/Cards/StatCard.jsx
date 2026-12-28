import React, { useState } from "react";
import { ChevronRight, Info } from "lucide-react";

/**
 * `variant="detailed"` is the dashboard KPI card: label + boxed icon on top, value, then the
 * description. The header row is never shorter than the icon box, so one- and two-line labels put
 * every value in a row on the same line, and long values/descriptions wrap instead of overflowing.
 *
 * Optional extras for the detailed card (all off by default, so existing cards are unchanged):
 *   accent  — hex colour for the top strip and the icon box (tinted background + coloured icon) instead of slate
 *   trend   — a node under the value, e.g. a % change badge and "vs last period"
 *   footer  — a detail line at the bottom of the card, above a hairline
 *   onClick — the whole card becomes a button (hover lift, focus ring, arrow in the header)
 *   actionLabel — what clicking does, for screen readers ("Open receivables")
 */
export default function StatCard({
  title,
  value,
  subtitle,
  textColor = "text-slate-800",
  icon: Icon,
  info,
  variant = "default",
  accent,
  trend,
  footer,
  onClick,
  actionLabel,
}) {
  const [open, setOpen] = useState(false);
  const infoButton = info && (
    <span
      role="button"
      tabIndex={0}
      aria-label={`What does ${title} mean?`}
      aria-expanded={open}
      onClick={(e) => {
        e.stopPropagation();
        setOpen((v) => !v);
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          e.stopPropagation();
          setOpen((v) => !v);
        }
      }}
      onBlur={() => setOpen(false)}
      className="inline-flex cursor-help rounded-full text-slate-400 hover:text-[#0A0082] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0A0082]/40"
    >
      <Info className="h-3.5 w-3.5" aria-hidden="true" />
    </span>
  );
  const tooltip = info && open && (
    <p role="tooltip" className="absolute left-3 right-3 top-full z-20 mt-1 rounded-lg border border-slate-200 bg-white p-2.5 text-xs normal-case leading-relaxed tracking-normal text-slate-700 shadow-lg">
      {info}
    </p>
  );

  if (variant === "detailed") {
    const Wrapper = onClick ? "button" : "div";
    // Text blocks are paragraphs in a plain card, spans inside a button (a button may not contain paragraphs).
    const Text = onClick ? "span" : "p";
    return (
      <Wrapper
        type={onClick ? "button" : undefined}
        onClick={onClick}
        aria-label={onClick ? `${title}: ${value}. ${actionLabel ?? "View details"}` : undefined}
        className={`group relative flex h-full w-full min-w-0 flex-col overflow-hidden rounded-xl border border-slate-200 bg-white p-5 py-4 text-left shadow-sm transition ${
          onClick
            ? "cursor-pointer hover:-translate-y-0.5 hover:border-slate-300 hover:shadow-md focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0A0082]/40"
            : ""
        }`}
      >
        {/* Thin strip in the card's colour, so cards of different modules are told apart at a glance. */}
        {accent && <span className="absolute inset-x-0 top-0 h-[3px]" style={{ backgroundColor: accent }} aria-hidden="true" />}

        {/* Header: icon, one-line label (full text on hover), arrow. Same height on every card, so values line up. */}
        <span className="flex h-9 items-center gap-2.5">
          {Icon && (
            <span
              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${accent ? "" : "bg-slate-100 text-slate-500"}`}
              style={accent ? { backgroundColor: `${accent}14`, color: accent } : undefined}
            >
              <Icon className="h-4 w-4" aria-hidden="true" />
            </span>
          )}
          <span className="flex min-w-0 flex-1 items-center gap-1 text-sm font-medium text-slate-600">
            <span className="truncate" title={typeof title === "string" ? title : undefined}>{title}</span>
            {infoButton}
          </span>
          {onClick && (
            <ChevronRight className="h-4 w-4 shrink-0 text-slate-300 transition group-hover:translate-x-0.5 group-hover:text-[#0A0082]" aria-hidden="true" />
          )}
        </span>

        <Text className={`mt-2 block break-words text-2xl font-bold leading-tight tracking-tight tabular-nums ${textColor}`}>{value}</Text>
        {trend && <span className="mt-1.5 flex min-w-0 items-center gap-1.5 text-xs text-slate-500">{trend}</span>}
        {subtitle && <Text className="mt-1.5 block break-words text-xs leading-relaxed text-slate-500">{subtitle}</Text>}
        {footer && (
          <>
            {/* Pushes the footer down so every card in a row lines up, keeping at least a small gap. */}
            <span className="min-h-2.5 flex-1" aria-hidden="true" />
            <span className="block truncate border-t border-slate-100 pt-2 text-xs text-slate-500" title={typeof footer === "string" ? footer : undefined}>
              {footer}
            </span>
          </>
        )}
        {tooltip}
      </Wrapper>
    );
  }

  return (
    <div className="relative rounded-xl border bg-white p-4 shadow-sm">
      <div className="flex items-start justify-between gap-2">
        <p className="flex items-center gap-1 text-xs uppercase tracking-wide text-slate-500">
          {title}
          {infoButton}
        </p>
        {Icon && <Icon className="h-4 w-4 shrink-0 text-slate-400" />}
      </div>

      <p className={`mt-2 text-2xl font-bold ${textColor}`}>
        {value}
      </p>

      {subtitle && (
        <p className="mt-1 text-xs text-slate-500">{subtitle}</p>
      )}
      {tooltip}
    </div>
  );
}

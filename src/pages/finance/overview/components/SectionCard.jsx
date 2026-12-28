/**
 * Financial Overview card shell (local copy, so this page never depends on
 * or changes the shared Finance dashboard card): icon (or brand
 * indicator bar), title, optional subtitle and right-aligned header action.
 *   icon        — optional lucide icon shown in a brand-tinted chip
 *   accent      — Tailwind bg-* class for the indicator bar when no icon is given
 *   linkLabel   — optional header link text (rendered with a trailing arrow)
 *   onLinkClick — handler for that link
 */
export default function SectionCard({
  title,
  subtitle,
  icon: Icon,
  action,
  linkLabel,
  onLinkClick,
  children,
  accent = "bg-[#0A0082]",
  className = "",
}) {
  const headerAction =
    action ??
    (linkLabel && onLinkClick ? (
      <button
        type="button"
        onClick={onLinkClick}
        className="shrink-0 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-[#0A0082] transition hover:bg-[#0A0082]/5 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0A0082]/40"
      >
        {linkLabel} →
      </button>
    ) : linkLabel ? (
      <span className="shrink-0 text-xs font-medium text-slate-400">{linkLabel}</span>
    ) : null);

  return (
    <section
      className={`flex min-w-0 flex-col bg-white p-5 ${className}`}
    >
      <div className="mb-4 flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <div className="flex min-w-0 items-center gap-3">
          {Icon ? (
            <Icon className="h-[18px] w-[18px] shrink-0 text-[#0A0082]" aria-hidden="true" />
          ) : (
            <span className={`h-5 w-1 shrink-0 rounded-full ${accent}`} aria-hidden="true" />
          )}
          <div className="min-w-0">
            <h2 className="text-base font-semibold leading-tight text-slate-900">{title}</h2>
            {subtitle && <p className="mt-0.5 text-xs text-slate-500">{subtitle}</p>}
          </div>
        </div>
        {headerAction}
      </div>
      <div className="flex min-h-0 flex-1 flex-col">{children}</div>
    </section>
  );
}

/**
 * One surface for a row of sections: the sections sit side by side, split by
 * hairlines (the 1px gap shows the panel colour), instead of a box per section.
 *   cols — grid column classes, e.g. "lg:grid-cols-2"
 */
export function Panel({ cols = "", className = "", children }) {
  return (
    <div className={`grid min-w-0 gap-px overflow-hidden rounded-2xl bg-slate-200/70 shadow-[0_1px_2px_rgba(15,23,42,0.04)] ring-1 ring-slate-200/70 ${cols} ${className}`}>
      {children}
    </div>
  );
}

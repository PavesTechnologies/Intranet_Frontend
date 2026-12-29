import { useId, useState } from "react";
import { ArrowDown, ArrowUp, ChevronDown, Minus } from "lucide-react";

/**
 * Module identity colours. Validated as a categorical set (lightness band,
 * colour-vision-deficiency separation and ≥3:1 contrast on white all pass), so
 * AR / AP / Expenses stay distinguishable everywhere they appear together.
 * Comparison series use NEUTRAL so the module colour always marks the focus.
 */
export const MODULE_COLORS = { ar: "#4f46e5", ap: "#d9480f", exp: "#0d9488", cards: "#2a78d6" };
export const NEUTRAL = "#94a3b8";

// ---------------------------------------------------------------------------
// % change badge. `goodWhenUp` decides whether an increase is favourable.
// ---------------------------------------------------------------------------
/** tone — "good" | "bad" forces the colour (e.g. by the value's sign) instead of the direction. */
export function ChangeBadge({ pct, goodWhenUp = true, tone }) {
  if (pct === null || pct === undefined || !Number.isFinite(pct)) {
    return <span className="inline-flex items-center rounded-md bg-slate-100 px-1.5 py-0.5 text-xs font-semibold text-slate-500">—</span>;
  }
  const flat = Math.abs(pct) < 0.5;
  const up = pct > 0;
  const good = tone ? tone === "good" : flat ? null : up === goodWhenUp;
  const Icon = flat ? Minus : up ? ArrowUp : ArrowDown;
  const cls = good === null ? "bg-slate-100 text-slate-600" : good ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-600";
  return (
    <span className={`inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 text-xs font-semibold ${cls}`}>
      <Icon className="h-3 w-3" aria-hidden="true" />
      {flat ? "0%" : `${Math.abs(pct) >= 100 ? Math.round(Math.abs(pct)) : Math.abs(pct).toFixed(1)}%`}
      <span className="sr-only">{flat ? "no change" : up ? "increase" : "decrease"}</span>
    </span>
  );
}

// ---------------------------------------------------------------------------
// Page section with a collapse toggle.
// ---------------------------------------------------------------------------
export function CollapsibleSection({ id, title, description, actions, children, defaultOpen = true }) {
  const [open, setOpen] = useState(defaultOpen);
  const bodyId = useId();
  return (
    <section id={id} aria-labelledby={`${bodyId}-title`} className="scroll-mt-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          aria-controls={bodyId}
          className="group flex min-w-0 items-center gap-2 rounded-md text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0A0082]/40"
        >
          <ChevronDown className={`h-4 w-4 shrink-0 text-slate-400 transition-transform group-hover:text-slate-600 ${open ? "" : "-rotate-90"}`} aria-hidden="true" />
          <span className="min-w-0">
            <span id={`${bodyId}-title`} className="block text-base font-semibold text-slate-900">
              {title}
            </span>
            {description && <span className="block text-xs text-slate-500">{description}</span>}
          </span>
        </button>
        {open && actions}
      </div>
      <div id={bodyId} hidden={!open}>
        {children}
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------
// Compact labelled <select>.
// ---------------------------------------------------------------------------
export function SelectField({ label, value, onChange, options, className = "", icon: Icon }) {
  const id = useId();
  return (
    <div className={`min-w-0 ${className}`}>
      <label htmlFor={id} className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-slate-500">
        {label}
      </label>
      <div className="relative">
        {Icon && <Icon className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />}
        <select
          id={id}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className={`h-9 w-full cursor-pointer appearance-none truncate rounded-lg border border-slate-200 bg-white pr-8 text-sm text-slate-800 transition hover:border-slate-300 focus:border-[#0A0082]/50 focus:outline-none focus:ring-2 focus:ring-[#0A0082]/15 ${Icon ? "pl-8" : "pl-3"}`}
        >
          {options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
        <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
      </div>
    </div>
  );
}

/** Small link-style button used in card headers. */
export function TextButton({ onClick, children, className = "" }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`shrink-0 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-[#0A0082] transition hover:bg-[#0A0082]/5 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0A0082]/40 ${className}`}
    >
      {children}
    </button>
  );
}

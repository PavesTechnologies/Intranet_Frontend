import { useId } from "react";
import { AlertTriangle, ArrowRight, ChevronRight, Info } from "lucide-react";
import { MODULE_COLORS } from "./primitives";
import { formatInrCompact } from "../utils/currency";

/** Step colours by what the step means; always shown with its label. */
const TONES = {
  waiting: { dot: "bg-amber-500", ring: "ring-amber-100", amount: "text-slate-900" },
  progress: { dot: "bg-[#0A0082]", ring: "ring-indigo-100", amount: "text-slate-900" },
  late: { dot: "bg-rose-500", ring: "ring-rose-100", amount: "text-rose-700" },
  done: { dot: "bg-emerald-500", ring: "ring-emerald-100", amount: "text-emerald-700" },
  closed: { dot: "bg-slate-300", ring: "ring-slate-100", amount: "text-slate-400" },
};

/**
 * A small (i) next to a label; its explanation shows on hover and on keyboard focus, and is read out with the label.
 * `align` keeps the bubble inside the box: "left" opens to the right of the icon, "right" to its left.
 */
function InfoTip({ label, text, align = "left" }) {
  const id = useId();
  return (
    <span className="group/tip relative inline-flex align-middle">
      <button
        type="button"
        aria-label={`What does ${label} mean?`}
        aria-describedby={id}
        className="inline-flex rounded-full text-slate-400 transition hover:text-[#0A0082] focus:outline-none focus-visible:text-[#0A0082] focus-visible:ring-2 focus-visible:ring-[#0A0082]/40"
      >
        <Info className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
      <span
        id={id}
        role="tooltip"
        className={`pointer-events-none invisible absolute top-full z-30 mt-1.5 w-64 rounded-lg border border-slate-200 bg-white p-2.5 text-xs font-normal normal-case leading-relaxed tracking-normal text-slate-700 opacity-0 shadow-lg transition group-hover/tip:visible group-hover/tip:opacity-100 group-focus-within/tip:visible group-focus-within/tip:opacity-100 ${
          align === "right" ? "right-0 text-left" : "left-0"
        }`}
      >
        {text}
      </span>
    </span>
  );
}

function Step({ step, last }) {
  const t = TONES[step.tone];
  const Wrapper = step.onClick ? "button" : "div";
  return (
    <li className="relative">
      {/* The line down to the next step */}
      {!last && <span className="absolute bottom-[-6px] left-[17px] top-[26px] w-px bg-slate-200" aria-hidden="true" />}
      <Wrapper
        type={step.onClick ? "button" : undefined}
        onClick={step.onClick}
        aria-label={step.onClick ? `${step.label}: ${formatInrCompact(step.amount)}, ${step.sub}. ${step.actionLabel}` : undefined}
        className={`group flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left ${step.onClick ? "transition hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0A0082]/40" : ""}`}
      >
        <span className={`relative z-10 ml-[5px] h-2.5 w-2.5 shrink-0 rounded-full ring-4 ${t.dot} ${t.ring}`} aria-hidden="true" />
        <span className="min-w-0 shrink">
          <span className="block truncate text-[13px] font-medium text-slate-800">{step.label}</span>
          <span className="block truncate text-[11px] text-slate-400">{step.sub}</span>
        </span>
        {/* Dotted leader from the step name to its amount, so each amount reads with its own step. */}
        <span className="mb-3 min-w-[1.5rem] flex-1 self-end border-b border-dotted border-slate-300" aria-hidden="true" />
        <span className={`shrink-0 text-sm font-semibold tabular-nums ${t.amount}`}>{formatInrCompact(step.amount)}</span>
        <ChevronRight
          className={`h-4 w-4 shrink-0 transition ${step.onClick ? "text-slate-300 group-hover:translate-x-0.5 group-hover:text-[#0A0082]" : "invisible"}`}
          aria-hidden="true"
        />
      </Wrapper>
    </li>
  );
}

/**
 * One module as a column: its name and headline balance, then each step money
 * passes through, top to bottom, with the amount and count at that step. Steps
 * with something to act on open the matching work queue.
 *   headline — { label, amount, info?, side?: { label, value, tone: late|plain, info? } }
 *   steps    — [{ label, amount, sub, tone: waiting|progress|late|done|closed, onClick?, actionLabel? }]
 *
 * Collapsed, the card keeps the parts that are read at a glance - the module
 * name, its Open link and the headline figures - and hides the stage-by-stage
 * breakdown, so the three modules fit on screen together. `open` is owned by
 * the section around it and `onToggle` flips it, so the chevron beside any
 * module name expands or collapses all three cards at once.
 *
 * When this module's service failed, `failure` replaces its figures with what
 * the backend said and a retry for this module alone. The card keeps its header
 * so the row still reads as three modules, one of which is simply not in.
 *   failure — { reason, onRetry }
 */
export default function ModuleFlow({ module, title, icon: Icon, onOpen, headline, steps, open = false, onToggle, stepsId, failure }) {
  const color = MODULE_COLORS[module];
  const fallbackId = useId();
  const panelId = stepsId ?? fallbackId;
  return (
    <section aria-label={`${title} summary`} className="flex min-w-0 flex-col bg-white p-5">
      <header className="flex items-center justify-between gap-2">
        <h3 className="flex min-w-0 items-center gap-1.5 text-sm font-semibold text-slate-900">
          {onToggle && !failure && (
            <button
              type="button"
              onClick={onToggle}
              aria-expanded={open}
              aria-controls={panelId}
              aria-label={open ? "Collapse every module's stages" : "Expand every module's stages"}
              className="-ml-1 inline-flex shrink-0 rounded-md p-0.5 text-slate-400 transition hover:bg-slate-100 hover:text-[#0A0082] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0A0082]/40"
            >
              <ChevronRight className={`h-4 w-4 transition-transform duration-200 ${open ? "rotate-90" : ""}`} aria-hidden="true" />
            </button>
          )}
          <span className="ml-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-white" style={{ backgroundColor: color }}>
            <Icon className="h-3.5 w-3.5" aria-hidden="true" />
          </span>
          <span className="ml-1 truncate">{title}</span>
        </h3>
        {onOpen && !failure && (
          <button
            type="button"
            onClick={onOpen}
            aria-label={`Open ${title}`}
            className="inline-flex shrink-0 items-center gap-1 rounded-md px-1.5 py-1 text-xs font-semibold text-[#0A0082] transition hover:bg-[#0A0082]/5 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0A0082]/40"
          >
            Open <ArrowRight className="h-3 w-3" aria-hidden="true" />
          </button>
        )}
      </header>

      {failure ? (
        <div role="alert" className="mt-4 flex flex-1 flex-col items-start rounded-xl bg-amber-50/70 px-4 py-3 text-[13px] ring-1 ring-inset ring-amber-200">
          <p className="flex items-center gap-1.5 font-semibold text-amber-900">
            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
            Figures not received
          </p>
          <p className="mt-1 text-amber-900/90">{title} did not answer, so nothing here is shown as zero.</p>
          {failure.reason && <p className="mt-1 break-words text-[12px] text-amber-900/70">{failure.reason}</p>}
          {failure.onRetry && (
            <button
              type="button"
              onClick={failure.onRetry}
              className="mt-3 inline-flex h-8 items-center rounded-lg bg-white px-3 text-xs font-semibold text-amber-900 ring-1 ring-amber-300 transition hover:bg-amber-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0A0082]/40"
            >
              Retry {title}
            </button>
          )}
        </div>
      ) : (
        <>
      {/* Headline: the total on the left, its second figure (overdue, or number of claims) on the right, each with
          its own label, split by a hairline so the box has no empty half. */}
      <div className="mt-4 grid grid-cols-[minmax(0,1fr)_auto] items-center rounded-xl bg-slate-100 px-4 py-3 ring-1 ring-inset ring-slate-200/80">
        <div className="min-w-0">
          <p className="flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            {headline.label}
            {headline.info && <InfoTip label={headline.label} text={headline.info} />}
          </p>
          <p className="mt-0.5 truncate text-xl font-bold leading-tight tabular-nums text-slate-900">{formatInrCompact(headline.amount)}</p>
        </div>
        {headline.side && (
          <div className="border-l border-slate-300 pl-4 text-right">
            <p className="flex items-center justify-end gap-1 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              {headline.side.label}
              {headline.side.info && <InfoTip label={headline.side.label} text={headline.side.info} align="right" />}
            </p>
            <p className={`mt-0.5 text-base font-semibold leading-tight tabular-nums ${headline.side.tone === "late" ? "text-rose-600" : "text-slate-700"}`}>
              {headline.side.value}
            </p>
          </div>
        )}
      </div>

      {/* The stage breakdown: hidden until the card is expanded. */}
      <div id={panelId} hidden={!open}>
        {/* Column captions for the steps below. */}
        <div className="mt-4 flex items-center justify-between border-b border-slate-100 pb-1.5 pr-6 text-[11px] font-semibold uppercase tracking-wide text-slate-400" aria-hidden="true">
          <span>Stage</span>
          <span>Amount</span>
        </div>

        <ol className="-mx-2 mt-1" aria-label={`${title} flow`}>
          {steps.map((s, i) => (
            <Step key={s.label} step={s} last={i === steps.length - 1} />
          ))}
        </ol>
      </div>
        </>
      )}
    </section>
  );
}

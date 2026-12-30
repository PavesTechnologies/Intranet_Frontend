import React, { Fragment, createContext, useContext, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, ArrowUpRight, ChevronLeft, ChevronRight } from "lucide-react";

/**
 * Which links the reader may follow. A guide page passes the signed-in user's hasRole; an action or
 * related-page link that declares `allowedRoles` is left out for anyone the route would turn away,
 * so a guide never points at a page that answers "unauthorized". Without a provider every link shows.
 */
const ARGuideAccessContext = createContext(() => true);

export function ARGuideAccessProvider({ hasRole, children }) {
  const canOpen = (allowedRoles) =>
    !allowedRoles?.length || typeof hasRole !== "function" || hasRole(allowedRoles);
  return <ARGuideAccessContext.Provider value={canOpen}>{children}</ARGuideAccessContext.Provider>;
}

const useCanOpen = () => useContext(ARGuideAccessContext);

/**
 * Building blocks for an Account Receivable "How it works" view, laid out the same way Expense Management
 * lays out its page guides (components/page-guide/GuideSections.jsx) but kept inside the AR module so the
 * two modules stay independent, and themed with the AR navy (#0A0082).
 *
 * Each page passes its own content; these only lay it out:
 *   ARGuideHero        - what the area is for, the main actions, and example cards you can page through
 *   ARGuideTabs        - the stages of the flow, one tab each
 *   ARGuideFlowChart   - the flow from start to finish, with the branch back to the Maker and the end results
 *   ARGuideCardGrid    - what each part of the data view means (cards, columns, actions)
 *   ARGuideStatusTable - every status, what it means, and who acts next
 *   ARGuideMoreList    - related pages
 */

const AR_NAVY = "#0A0082";
const sectionClass = "rounded-xl border border-gray-200 bg-white shadow-sm";

export function ARGuideSection({ title, subtitle, children, className = "", tinted = false }) {
  return (
    <section className={`${sectionClass} ${tinted ? "bg-slate-50/70" : ""} ${className}`}>
      {title && (
        <header className="border-b border-gray-100 px-5 py-4 text-center">
          <h2 className="text-lg font-semibold" style={{ color: AR_NAVY }}>
            {title}
          </h2>
          {subtitle && <p className="mx-auto mt-1 max-w-2xl text-xs text-gray-500">{subtitle}</p>}
        </header>
      )}
      {children}
    </section>
  );
}

function ARGuideAction({ action }) {
  const canOpen = useCanOpen();
  const { label, icon: Icon, onClick, to, variant = "primary", disabled, title, allowedRoles } = action;
  if (!canOpen(allowedRoles)) return null;
  const classes = `inline-flex items-center justify-center gap-1.5 rounded-lg px-4 py-2 text-sm font-semibold shadow-sm transition focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-300 disabled:cursor-not-allowed disabled:opacity-50 ${
    variant === "primary"
      ? "text-white hover:opacity-90"
      : "border border-gray-300 bg-white text-gray-700 hover:bg-gray-50"
  }`;
  const style = variant === "primary" ? { backgroundColor: AR_NAVY } : undefined;
  const content = (
    <>
      {Icon && <Icon size={16} aria-hidden="true" />}
      {label}
    </>
  );
  if (to && !disabled) {
    return (
      <Link to={to} className={classes} style={style} title={title}>
        {content}
      </Link>
    );
  }
  return (
    <button type="button" onClick={onClick} disabled={disabled} title={title} className={classes} style={style}>
      {content}
    </button>
  );
}

/** Left: icon, title, description and actions. Right: example cards with "1 of N" paging. */
export function ARGuideHero({ icon: Icon, title, description, highlights = [], actions: allActions = [], slides = [] }) {
  const canOpen = useCanOpen();
  const actions = allActions.filter((action) => canOpen(action.allowedRoles));
  const [index, setIndex] = useState(0);
  const slide = slides[index];
  const count = slides.length;
  return (
    <section
      className={`${sectionClass} grid gap-8 bg-gradient-to-br from-white via-white to-indigo-50/60 p-5 sm:p-7 md:grid-cols-2 md:items-center lg:gap-12 lg:px-10`}
    >
      <div className="mx-auto w-full min-w-0 max-w-lg md:mx-0 md:justify-self-end">
        <div className="flex items-center gap-3">
          {Icon && (
            <span
              className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-indigo-100 bg-white shadow-sm"
              style={{ color: AR_NAVY }}
            >
              <Icon size={24} aria-hidden="true" />
            </span>
          )}
          <h2 className="text-2xl font-bold leading-tight sm:text-[1.75rem]" style={{ color: AR_NAVY }}>
            {title}
          </h2>
        </div>
        <p className="mt-3 text-[14px] leading-6 text-gray-600">{description}</p>
        {highlights.length > 0 && (
          <ul className="mt-5 space-y-3">
            {highlights.map(({ icon: HighlightIcon, label, body }) => (
              <li key={label} className="flex items-start gap-3">
                <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
                  <HighlightIcon size={15} aria-hidden="true" />
                </span>
                <span className="min-w-0 text-[13px] leading-5">
                  <span className="font-semibold text-gray-900">{label}</span>
                  <span className="text-gray-600"> {body}</span>
                </span>
              </li>
            ))}
          </ul>
        )}
        {actions.length > 0 && (
          <div className="mt-6 flex flex-wrap gap-2.5">
            {actions.map((action) => (
              <ARGuideAction key={action.label} action={action} />
            ))}
          </div>
        )}
      </div>

      {slide && (
        <div
          className="mx-auto w-full min-w-0 max-w-lg overflow-hidden rounded-xl border border-indigo-100 bg-white shadow-md md:mx-0 md:justify-self-start"
          data-guide-slides
        >
          <div className="min-h-[18rem]">{slide.content}</div>
          <div className="flex items-center justify-between gap-3 border-t border-indigo-100 px-4 py-2.5">
            <span className="text-sm text-gray-700">{slide.caption}</span>
            {count > 1 && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  aria-label="Previous example"
                  onClick={() => setIndex((i) => (i - 1 + count) % count)}
                  className="flex h-8 w-8 items-center justify-center rounded-full bg-gray-100 text-gray-500 hover:bg-gray-200"
                >
                  <ChevronLeft size={16} />
                </button>
                <span className="text-sm font-semibold text-gray-800" aria-live="polite">
                  {index + 1} of {count}
                </span>
                <button
                  type="button"
                  aria-label="Next example"
                  onClick={() => setIndex((i) => (i + 1) % count)}
                  className="flex h-8 w-8 items-center justify-center rounded-full bg-gray-100 text-gray-500 hover:bg-gray-200"
                >
                  <ChevronRight size={16} />
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}

/** Vertical tabs on the left, the chosen tab's explanation and picture on the right. */
export function ARGuideTabs({ title, subtitle, tabs = [] }) {
  const canOpen = useCanOpen();
  const [activeKey, setActiveKey] = useState(tabs[0]?.key);
  const active = tabs.find((t) => t.key === activeKey) || tabs[0];
  if (!active) return null;
  return (
    <ARGuideSection title={title} subtitle={subtitle}>
      <div className="grid md:grid-cols-[17rem_minmax(0,1fr)]">
        <div
          role="tablist"
          aria-orientation="vertical"
          className="flex gap-1 overflow-x-auto border-b border-gray-100 p-2 md:flex-col md:border-b-0 md:border-r md:p-0"
        >
          {tabs.map(({ key, label, icon: Icon }) => {
            const selected = key === active.key;
            return (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => setActiveKey(key)}
                style={selected ? { color: AR_NAVY } : undefined}
                className={`flex shrink-0 items-center gap-3 px-3 py-2.5 text-left text-sm transition md:border-b md:border-gray-100 md:px-4 md:py-3 ${
                  selected ? "font-semibold md:bg-white" : "text-gray-600 hover:bg-gray-50"
                } ${selected ? "rounded-lg bg-blue-50 md:rounded-none" : "rounded-lg md:rounded-none"}`}
              >
                <span
                  className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border ${
                    selected ? "border-blue-200 bg-blue-50 text-blue-700" : "border-gray-200 bg-white text-gray-500"
                  }`}
                >
                  <Icon size={17} aria-hidden="true" />
                </span>
                {label}
              </button>
            );
          })}
        </div>

        <div role="tabpanel" className="grid gap-5 p-5 sm:p-6 lg:grid-cols-[minmax(0,1fr)_14rem] lg:items-center">
          <div className="min-w-0">
            <h3 className="text-base font-semibold text-gray-900">{active.heading || active.label}</h3>
            <p className="mt-1.5 text-sm leading-relaxed text-gray-600">{active.body}</p>
            {active.points?.length > 0 && (
              <ul className="mt-3 space-y-1.5">
                {active.points.map((point) => (
                  <li key={point} className="flex gap-2 text-[13px] leading-snug text-gray-600">
                    <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-blue-500" aria-hidden="true" />
                    <span>{point}</span>
                  </li>
                ))}
              </ul>
            )}
            {active.action && canOpen(active.action.allowedRoles) && (
              <div className="mt-4 border-t border-gray-100 pt-4">
                <ARGuideAction action={{ variant: "outline", ...active.action }} />
              </div>
            )}
          </div>
          {active.visual && <div className="hidden justify-center lg:flex">{active.visual}</div>}
        </div>
      </div>
    </ARGuideSection>
  );
}

/** A picture for a tab: one icon in the middle with smaller ones around it. */
export function AROrbitVisual({ icon: Center, around = [] }) {
  const positions = [
    "left-1/2 top-0 -translate-x-1/2",
    "right-0 top-1/4",
    "right-2 bottom-2",
    "left-1/2 bottom-0 -translate-x-1/2",
    "left-2 bottom-2",
    "left-0 top-1/4",
  ];
  return (
    <div className="relative h-52 w-52" aria-hidden="true">
      <span
        className="absolute inset-[30%] flex items-center justify-center rounded-full text-white shadow-lg"
        style={{ backgroundColor: AR_NAVY }}
      >
        <Center size={30} />
      </span>
      {around.slice(0, 6).map(({ icon: Icon, tone = "text-gray-500" }, i) => (
        <span
          key={i}
          className={`absolute flex h-12 w-12 items-center justify-center rounded-full border border-gray-200 bg-white shadow-sm ${positions[i]}`}
        >
          <Icon size={20} className={tone} />
        </span>
      ))}
    </div>
  );
}

/**
 * One step. In the one-row layout (xl) a step is a narrow column, so the icon sits above centred text; when the
 * steps stack (smaller screens) the icon sits beside the text.
 */
function FlowNode({ node }) {
  const { icon: Icon, label, who, tone = "bg-[#5b5f97] text-white" } = node;
  return (
    <div className="flex h-full items-center gap-3 rounded-xl border border-gray-100 bg-white px-4 py-3 shadow-sm xl:flex-col xl:justify-center xl:gap-2 xl:px-2.5 xl:py-4 xl:text-center">
      <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${tone}`}>
        <Icon size={19} aria-hidden="true" />
      </span>
      <span className="min-w-0">
        <span className="block text-[13px] font-semibold leading-snug text-[#4b4f7c]">{label}</span>
        {who && <span className="mt-1 block text-[11px] leading-snug text-gray-500">{who}</span>}
      </span>
    </div>
  );
}

/** One option inside a choice stage: a small tile with the icon above a short label, so it fits the stage's box. */
function ChoiceNode({ node }) {
  const { icon: Icon, label, tone = "bg-[#5b5f97] text-white" } = node;
  return (
    <div className="flex min-w-0 flex-col items-center gap-1.5 rounded-lg border border-gray-100 bg-white px-1.5 py-2 text-center shadow-sm">
      <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${tone}`}>
        <Icon size={16} aria-hidden="true" />
      </span>
      <span className="w-full break-words text-[11px] font-semibold leading-tight text-[#4b4f7c]">{label}</span>
    </div>
  );
}

function FlowArrow() {
  return (
    <span className="flex shrink-0 items-center justify-center self-center text-[#5b5f97]" aria-hidden="true">
      <ArrowRight size={20} className="rotate-90 xl:rotate-0" />
    </span>
  );
}

/**
 * The flow from start to end. `stages` run left to right (top to bottom on small screens); a stage is either one
 * step `{ icon, label, who }` or a choice of steps `{ choices: [step, ...], label }` drawn as a small grid.
 * `outcomes` are the possible end results, `loop` is the path back to the Maker.
 */
export function ARGuideFlowChart({ title, subtitle, stages = [], outcomes, loop, footnote }) {
  return (
    <ARGuideSection title={title} subtitle={subtitle} tinted>
      <div className="px-4 py-6 sm:px-6" data-guide-flow>
        <ol className="flex flex-col items-stretch gap-3 xl:flex-row xl:gap-2">
          {stages.map((stage, i) => (
            <Fragment key={stage.label}>
              {i > 0 && <FlowArrow />}
              <li
                className={`min-w-0 xl:flex xl:flex-col ${
                  stage.choices ? (stage.choices.length > 2 ? "xl:flex-[1.6]" : "xl:flex-[1.3]") : "xl:flex-1"
                }`}
              >
                {stage.choices ? (
                  <div className="flex h-full flex-col justify-center rounded-xl border border-dashed border-[#5b5f97]/40 bg-white/60 p-2">
                    <p className="px-1 pb-1.5 text-[10.5px] font-semibold uppercase tracking-wide text-[#5b5f97]">
                      {stage.label}
                    </p>
                    <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4 xl:grid-cols-2">
                      {stage.choices.map((choice) => (
                        <ChoiceNode key={choice.label} node={choice} />
                      ))}
                    </div>
                  </div>
                ) : (
                  <FlowNode node={stage} />
                )}
              </li>
            </Fragment>
          ))}
          {outcomes && (
            <>
              <FlowArrow />
              <li className="min-w-0 xl:flex xl:flex-[1.1] xl:flex-col">
                <div className="flex h-full flex-col justify-center rounded-xl border border-dashed border-emerald-300 bg-white/60 p-2">
                  <p className="px-1 pb-1.5 text-[10.5px] font-semibold uppercase tracking-wide text-emerald-700">
                    {outcomes.label}
                  </p>
                  <div className="grid grid-cols-2 gap-1.5 xl:grid-cols-1">
                    {outcomes.items.map((item) => (
                      <ChoiceNode key={item.label} node={item} />
                    ))}
                  </div>
                </div>
              </li>
            </>
          )}
        </ol>

        {loop && (
          <div
            className="mt-5 flex flex-col gap-3 rounded-xl border border-dashed border-orange-300 bg-orange-50/70 p-3.5 sm:flex-row sm:items-center"
            data-guide-loop
          >
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-orange-500 text-white">
              <loop.icon size={19} aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-[13px] font-semibold text-orange-900">{loop.label}</p>
              <p className="mt-0.5 text-xs leading-relaxed text-orange-800">{loop.body}</p>
            </div>
            {loop.tags?.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {loop.tags.map((tag) => (
                  <span
                    key={tag}
                    className="rounded-full border border-orange-200 bg-white px-2 py-0.5 text-[11px] font-medium text-orange-700"
                  >
                    {tag}
                  </span>
                ))}
              </div>
            )}
          </div>
        )}

        {footnote && <p className="mt-4 text-center text-xs text-gray-500">{footnote}</p>}
      </div>
    </ARGuideSection>
  );
}

/** Cards explaining the parts of the data view. */
export function ARGuideCardGrid({ title, subtitle, items = [] }) {
  return (
    <ARGuideSection title={title} subtitle={subtitle}>
      <div className="grid gap-3 p-4 sm:grid-cols-2 sm:p-5 xl:grid-cols-3">
        {items.map(({ icon: Icon, tone = "bg-blue-50 text-blue-600", title: itemTitle, body }) => (
          <div key={itemTitle} className="flex gap-3 rounded-xl border border-gray-100 bg-white p-3.5">
            <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${tone}`}>
              <Icon size={17} aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <p className="text-[13px] font-semibold text-gray-900">{itemTitle}</p>
              <p className="mt-0.5 text-xs leading-relaxed text-gray-600">{body}</p>
            </div>
          </div>
        ))}
      </div>
    </ARGuideSection>
  );
}

/** Each status as the pages show it, what it means, and who acts next. */
export function ARGuideStatusTable({ title, subtitle, rows = [], columns }) {
  const heads = columns || ["Status", "What it means", "Who acts next"];
  return (
    <ARGuideSection title={title} subtitle={subtitle}>
      <div className="overflow-x-auto p-4 sm:p-5">
        <table className="w-full min-w-[40rem] text-left text-xs">
          <thead>
            <tr className="border-b border-gray-200 text-[11px] uppercase tracking-wide text-gray-500">
              {heads.map((head) => (
                <th key={head} className="py-2 pr-3 font-semibold">
                  {head}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.label} className="border-b border-gray-100 last:border-0">
                <td className="py-2.5 pr-3 align-top">
                  <span
                    className={`inline-flex whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-medium ${row.tone}`}
                  >
                    {row.label}
                  </span>
                </td>
                <td className="py-2.5 pr-3 align-top leading-relaxed text-gray-700">{row.meaning}</td>
                <td className="py-2.5 align-top leading-relaxed text-gray-600">{row.youCan}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </ARGuideSection>
  );
}

/** Related pages, one row each, with a link on the right. */
export function ARGuideMoreList({ title, items = [] }) {
  const canOpen = useCanOpen();
  const visible = items.filter((item) => canOpen(item.allowedRoles));
  if (visible.length === 0) return null;
  return (
    <ARGuideSection title={title}>
      <ul>
        {visible.map(({ icon: Icon, title: itemTitle, body, to, linkLabel = "Open" }) => (
          <li
            key={itemTitle}
            className="flex flex-col gap-3 border-b border-gray-100 px-5 py-4 last:border-0 sm:flex-row sm:items-center"
          >
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-gray-200 bg-white text-gray-600">
              <Icon size={19} aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-gray-900">{itemTitle}</p>
              <p className="mt-0.5 text-[13px] leading-relaxed text-gray-600">{body}</p>
            </div>
            {to && (
              <Link
                to={to}
                className="inline-flex shrink-0 items-center gap-1 text-sm font-medium text-blue-600 hover:text-blue-800"
              >
                {linkLabel}
                <ArrowUpRight size={15} aria-hidden="true" />
              </Link>
            )}
          </li>
        ))}
      </ul>
    </ARGuideSection>
  );
}

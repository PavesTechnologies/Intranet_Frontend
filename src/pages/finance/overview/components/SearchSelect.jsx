import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Check, ChevronDown, Search } from "lucide-react";

/**
 * Labelled searchable select: the field itself is the search box (type to filter the list).
 *
 *   options    — [{ value, label, meta? }] every choice; `meta` is shown on the right
 *   allOption  — optional { value, label } "All …" choice, always listed first
 *   topValues  — optional: values to list when the search box is empty (e.g. the
 *                top 5); typing searches every option. Omit to list every option.
 *   topHeading — small heading above that short list
 *   noun       — plural word for the hint and empty message, e.g. "customers"
 */
export default function SearchSelect({ label, value, onChange, options, allOption, topValues, topHeading, noun = "items", icon: Icon, className = "" }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const rootRef = useRef(null);
  const inputRef = useRef(null);
  const listRef = useRef(null);

  const selected = allOption && value === allOption.value ? allOption : options.find((o) => o.value === value);
  const q = query.trim().toLowerCase();

  // Empty search: "All" + the top list (plus the current choice if it isn't in it).
  // Typing: every option whose name matches.
  const items = useMemo(() => {
    if (q) return options.filter((o) => o.label.toLowerCase().includes(q));
    const head = allOption ? [allOption] : [];
    if (!topValues) return [...head, ...options];
    const top = topValues.map((v) => options.find((o) => o.value === v)).filter(Boolean);
    const extra = selected && selected !== allOption && !topValues.includes(selected.value) ? [selected] : [];
    return [...head, ...extra, ...top];
  }, [q, options, topValues, selected, allOption]);

  useEffect(() => {
    if (!open) return undefined;
    setActive(Math.max(0, items.findIndex((o) => o.value === value)));
    const onDown = (e) => rootRef.current && !rootRef.current.contains(e.target) && close();
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => setActive(0), [q]);

  useEffect(() => {
    listRef.current?.querySelector(`[data-index="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active]);

  function close() {
    setOpen(false);
    setQuery("");
  }
  function pick(o) {
    onChange(o.value);
    close();
  }
  function onKeyDown(e) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (!open) setOpen(true);
      else setActive((i) => Math.min(i + 1, items.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((i) => Math.max(i - 1, 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (open && items[active]) pick(items[active]);
      else setOpen(true);
    } else if (e.key === "Escape" && open) {
      e.preventDefault();
      close();
    }
  }

  const topStart = q || !topValues ? -1 : items.findIndex((o) => topValues.includes(o.value));
  const selectedLabel = selected?.label ?? allOption?.label ?? "";
  const FieldIcon = open ? Search : Icon;

  return (
    <div ref={rootRef} className={`relative min-w-0 ${className}`}>
      <label htmlFor={`${id}-input`} id={`${id}-label`} className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-slate-500">
        {label}
      </label>
      {/* The field itself is the search box: it shows the choice, and typing filters the list. */}
      <div className="relative">
        {FieldIcon && <FieldIcon className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />}
        <input
          ref={inputRef}
          id={`${id}-input`}
          type="text"
          role="combobox"
          autoComplete="off"
          aria-expanded={open}
          aria-controls={`${id}-list`}
          aria-activedescendant={open && items[active] ? `${id}-opt-${active}` : undefined}
          title={open ? undefined : selectedLabel}
          placeholder={open ? `Search ${noun}…` : selectedLabel}
          value={open ? query : selectedLabel}
          onClick={() => setOpen(true)}
          onFocus={() => setOpen(true)}
          onBlur={(e) => rootRef.current && !rootRef.current.contains(e.relatedTarget) && close()}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          onKeyDown={onKeyDown}
          className={`h-9 w-full truncate rounded-lg border bg-white pr-8 text-sm text-slate-800 placeholder:text-slate-400 transition hover:border-slate-300 focus:outline-none focus:ring-2 focus:ring-[#0A0082]/15 ${
            open ? "border-[#0A0082]/50 ring-2 ring-[#0A0082]/15" : "cursor-pointer border-slate-200"
          } ${FieldIcon ? "pl-8" : "pl-3"}`}
        />
        <ChevronDown className={`pointer-events-none absolute right-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 transition-transform ${open ? "rotate-180" : ""}`} aria-hidden="true" />
      </div>

      {open && (
        <div className="absolute left-0 top-full z-40 mt-1 w-full overflow-hidden rounded-lg border border-slate-200 bg-white shadow-lg">
          <ul ref={listRef} id={`${id}-list`} role="listbox" aria-label={label} className="max-h-40 overflow-y-auto overscroll-contain py-1 [scrollbar-width:thin]">
            {items.length === 0 && <li className="px-3 py-3 text-center text-sm text-slate-500">No {noun} match “{query}”</li>}
            {items.map((o, i) => (
              <li key={o.value} role="presentation">
                {i === topStart && topHeading && (
                  <p className="px-3 pb-1 pt-2 text-[10px] font-semibold uppercase tracking-wider text-slate-400">{topHeading}</p>
                )}
                <div
                  id={`${id}-opt-${i}`}
                  data-index={i}
                  role="option"
                  aria-selected={o.value === value}
                  title={o.meta ? `${o.label} · ${o.meta}` : o.label}
                  onMouseEnter={() => setActive(i)}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => pick(o)}
                  className={`flex cursor-pointer items-center gap-2 px-3 py-1.5 text-sm ${i === active ? "bg-[#0A0082]/[0.06]" : ""} ${
                    o.value === value ? "font-semibold text-[#0A0082]" : "text-slate-700"
                  }`}
                >
                  {/* One line; hovering shows the full name as a tooltip. */}
                  <span className="min-w-0 flex-1 truncate">{o.label}</span>
                  {o.meta && <span className="shrink-0 text-[11px] tabular-nums text-slate-400">{o.meta}</span>}
                  {o.value === value && <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
                </div>
              </li>
            ))}
          </ul>

          {!q && topValues && options.length > topValues.length && (
            <p className="border-t border-slate-100 px-3 py-1.5 text-[11px] text-slate-400">
              Showing top {topValues.length} of {options.length} {noun} · type to search all
            </p>
          )}
        </div>
      )}
    </div>
  );
}

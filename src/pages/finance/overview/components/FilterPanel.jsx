import { useEffect, useRef, useState } from "react";
import { Building2, CalendarRange, RotateCcw, SlidersHorizontal, Truck, Users, X } from "lucide-react";
import SegmentedControl from "../../../../components/ui/SegmentedControl";
import { AS_OF, GRANULARITIES, PERIODS, SELECTABLE_START, findPeriod } from "../data/periods";
import { ALL } from "../data/overviewSelectors";
import SearchSelect from "./SearchSelect";
import { formatUsdCompact } from "../utils/currency";

const TOP_N = 5;

const dateInput =
  "h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-sm text-slate-800 focus:border-[#0A0082]/50 focus:outline-none focus:ring-2 focus:ring-[#0A0082]/15";
const fieldLabel = "mb-1 block text-[11px] font-semibold uppercase tracking-wider text-slate-500";

/** The panel edits a copy of the filters; nothing changes until Apply. */
const draftFrom = (f) => ({
  granularity: f.granularity,
  periodId: f.periodId,
  from: f.range.start,
  to: f.range.end,
  customer: f.customer,
  vendor: f.vendor,
  department: f.department,
});

/**
 * "Filters" button and its form. Period type + period (or From/To dates) and
 * searchable Customer / Vendor / Department selects. Apply or Reset updates the
 * dashboard and closes the form; ✕ (or Esc / clicking outside) closes it
 * without changing anything.
 *
 * customerRanking / vendorRanking — [{ id, outstanding }] highest first;
 * departmentRanking — [{ id, spent }] highest first. Each select lists its top 5
 * and searches the rest.
 */
export default function FilterPanel({
  filters,
  customers,
  vendors,
  departments,
  customerRanking = [],
  vendorRanking = [],
  departmentRanking = [],
  onApplied,
}) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(() => draftFrom(filters));
  const rootRef = useRef(null);
  const panelRef = useRef(null);

  const amountOf = (ranking, key) => Object.fromEntries(ranking.map((r) => [r.id, r[key]]));
  const owedBy = amountOf(customerRanking, "outstanding");
  const owedTo = amountOf(vendorRanking, "outstanding");
  const spentBy = amountOf(departmentRanking, "spent");
  const meta = (map, id) => (map[id] ? formatUsdCompact(map[id]) : undefined);
  const top = (ranking) => ranking.slice(0, TOP_N).map((r) => r.id);

  const set = (patch) => setDraft((d) => ({ ...d, ...patch }));

  const openPanel = () => {
    setDraft(draftFrom(filters));
    setOpen(true);
  };
  const close = () => setOpen(false);

  // Close on a click outside the button + form.
  useEffect(() => {
    if (!open) return undefined;
    panelRef.current?.focus({ preventScroll: true });
    const onDown = (e) => rootRef.current && !rootRef.current.contains(e.target) && setOpen(false);
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  const onKeyDown = (e) => {
    // An open dropdown inside handles Esc itself (and marks it handled).
    if (e.key === "Escape" && !e.defaultPrevented) close();
  };

  const setGranularity = (granularity) => {
    if (granularity === "custom") {
      // Start the custom range from the period that was selected.
      const p = draft.granularity === "custom" ? null : findPeriod(draft.granularity, draft.periodId);
      set({ granularity, periodId: null, from: p?.start ?? draft.from, to: p?.end ?? draft.to });
    } else {
      set({ granularity, periodId: PERIODS[granularity][0].id });
    }
  };

  const apply = () => {
    filters.applyFilters(draft);
    close();
    onApplied?.();
  };
  const reset = () => {
    filters.resetFilters();
    close();
    onApplied?.();
  };

  const count = filters.activeFilterCount;
  const g = draft.granularity;

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        onClick={() => (open ? close() : openPanel())}
        aria-haspopup="dialog"
        aria-expanded={open}
        className={`inline-flex h-9 items-center gap-1.5 rounded-lg border bg-white px-3 text-sm font-medium shadow-sm transition hover:border-slate-300 hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0A0082]/40 ${
          open ? "border-[#0A0082]/50 text-[#0A0082]" : "border-slate-200 text-slate-700"
        }`}
      >
        <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
        Filters
        {count > 0 && (
          <span className="ml-0.5 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-[#0A0082] px-1.5 text-[11px] font-semibold text-white">
            {count}
          </span>
        )}
      </button>

      {open && (
        <div
          ref={panelRef}
          role="dialog"
          aria-label="Filters"
          tabIndex={-1}
          onKeyDown={onKeyDown}
          className="absolute right-0 top-full z-40 mt-2 w-[27rem] max-w-[calc(100vw-2rem)] rounded-xl border border-slate-200 bg-white shadow-xl focus:outline-none"
        >
          <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
            <h2 className="font-heading text-sm font-semibold text-slate-900">Filters</h2>
            <button
              type="button"
              onClick={close}
              aria-label="Close filters"
              className="rounded-md p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0A0082]/40"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Two columns of equal 12rem fields: period type across the top, then the fields in pairs. */}
          <div className="grid grid-cols-1 gap-x-4 gap-y-3 px-4 py-4 sm:grid-cols-[12rem_12rem]">
            <div className="min-w-0 sm:col-span-2">
              <span className={fieldLabel}>Period</span>
              <SegmentedControl
                label="Period type"
                value={g}
                onChange={setGranularity}
                options={GRANULARITIES.map((x) => ({ key: x.key, label: x.label }))}
              />
            </div>

            {g === "custom" ? (
              <>
                <label className="min-w-0">
                  <span className={fieldLabel}>From</span>
                  <input
                    type="date"
                    value={draft.from}
                    min={SELECTABLE_START}
                    max={draft.to}
                    onChange={(e) => e.target.value && set({ from: e.target.value })}
                    className={dateInput}
                  />
                </label>
                <label className="min-w-0">
                  <span className={fieldLabel}>To</span>
                  <input
                    type="date"
                    value={draft.to}
                    min={draft.from}
                    max={AS_OF}
                    onChange={(e) => e.target.value && set({ to: e.target.value })}
                    className={dateInput}
                  />
                </label>
              </>
            ) : (
              <SearchSelect
                label={g === "month" ? "Month" : g === "quarter" ? "Quarter" : "Financial year"}
                value={draft.periodId}
                onChange={(periodId) => set({ periodId })}
                icon={CalendarRange}
                noun={g === "month" ? "months" : g === "quarter" ? "quarters" : "years"}
                options={PERIODS[g].map((p) => ({ value: p.id, label: p.partial ? `${p.label} · to date` : p.label }))}
              />
            )}

            <SearchSelect
              label="Customer"
              value={draft.customer}
              onChange={(customer) => set({ customer })}
              icon={Users}
              noun="customers"
              allOption={{ value: ALL, label: "All customers" }}
              topHeading="Top customers by outstanding"
              topValues={top(customerRanking)}
              options={customers.map((c) => ({ value: c.id, label: c.name, meta: meta(owedBy, c.id) }))}
            />
            <SearchSelect
              label="Vendor"
              value={draft.vendor}
              onChange={(vendor) => set({ vendor })}
              icon={Truck}
              noun="vendors"
              allOption={{ value: ALL, label: "All vendors" }}
              topHeading="Top vendors by amount we owe"
              topValues={top(vendorRanking)}
              options={vendors.map((v) => ({ value: v.id, label: v.name, meta: meta(owedTo, v.id) }))}
            />
            <SearchSelect
              label="Department"
              value={draft.department}
              onChange={(department) => set({ department })}
              icon={Building2}
              noun="departments"
              allOption={{ value: ALL, label: "All departments" }}
              topHeading="Top departments by spending"
              topValues={top(departmentRanking)}
              options={departments.map((d) => ({ value: d, label: d, meta: meta(spentBy, d) }))}
            />
          </div>

          {/* Buttons sit on the left so the page's floating chat button never covers them. */}
          <div className="flex items-center gap-2 rounded-b-xl border-t border-slate-100 bg-slate-50/60 px-4 py-3">
            <button
              type="button"
              onClick={apply}
              className="inline-flex h-9 items-center rounded-lg bg-[#0A0082] px-4 text-sm font-semibold text-white shadow-sm transition hover:bg-[#0A0082]/90 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0A0082]/40 focus-visible:ring-offset-2"
            >
              Apply filters
            </button>
            <button
              type="button"
              onClick={reset}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-sm font-medium text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0A0082]/40"
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              Reset
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function Chip({ label, onRemove }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-[#0A0082]/[0.06] py-0.5 pl-2.5 pr-1 text-xs font-medium text-[#0A0082]">
      {label}
      <button type="button" onClick={onRemove} aria-label={`Remove filter ${label}`} className="rounded-full p-0.5 hover:bg-[#0A0082]/10">
        <X className="h-3 w-3" />
      </button>
    </span>
  );
}

/** One quiet line under the title: what is shown, what it is compared with, and removable filter chips. */
export function ActiveFilters({ filters, customers, vendors, onChanged }) {
  const name = (list, id) => list.find((x) => x.id === id)?.name ?? id;
  const remove = (fn) => () => {
    fn(ALL);
    onChanged?.();
  };
  const chips = [
    filters.customer !== ALL && { key: "c", label: `Customer: ${name(customers, filters.customer)}`, clear: remove(filters.setCustomer) },
    filters.vendor !== ALL && { key: "v", label: `Vendor: ${name(vendors, filters.vendor)}`, clear: remove(filters.setVendor) },
    filters.department !== ALL && { key: "d", label: `Department: ${filters.department}`, clear: remove(filters.setDepartment) },
  ].filter(Boolean);

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-xs text-slate-500">
      <span>
        Showing <span className="font-semibold text-slate-700">{filters.periodLabel}</span> · compared with{" "}
        <span className="font-medium text-slate-600">{filters.prevLabel}</span>
      </span>
      {chips.map((c) => (
        <Chip key={c.key} label={c.label} onRemove={c.clear} />
      ))}
    </div>
  );
}

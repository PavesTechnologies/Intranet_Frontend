import { useId, useState } from "react";
import { Building2, CalendarRange, ChevronDown, RotateCcw, SlidersHorizontal, Truck, Users } from "lucide-react";
import SegmentedControl from "../../../../components/ui/SegmentedControl";
import { AS_OF, GRANULARITIES, PERIODS, SELECTABLE_START } from "../data/periods";
import { ALL } from "../data/overviewSelectors";
import SearchSelect from "./SearchSelect";

const dateInput =
  "h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-sm text-slate-800 focus:border-[#0A0082]/50 focus:outline-none focus:ring-2 focus:ring-[#0A0082]/15";
const fieldLabel = "mb-1 block text-[11px] font-semibold uppercase tracking-wider text-slate-500";

/**
 * The filter bar, on the page under the title. Closed, it is one slim row: a Filters button (with how many filters
 * are on), what period is showing and what it is compared with, and Reset. Opening it shows, in place, the period
 * type and period (or From/To dates), then searchable Customer / Vendor / Department selects. Each change applies at
 * once; Reset clears them all.
 */
export default function FilterBar({
  filters,
  customers,
  vendors,
  departments,
  onApplied,
}) {

  // Every change applies straight away (with the short loading state).
  const run = (fn) => (...args) => {
    fn(...args);
    onApplied?.();
  };

  const [open, setOpen] = useState(false);
  const panelId = useId();
  const count = filters.activeFilterCount;
  const g = filters.granularity;
  const from = filters.range.start;
  const to = filters.range.end;

  return (
    <section aria-label="Filters" className="rounded-xl bg-white px-4 py-2.5 shadow-sm ring-1 ring-slate-200/70">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          aria-controls={panelId}
          className={`inline-flex h-9 items-center gap-2 rounded-lg border px-3 text-sm font-medium transition focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0A0082]/40 ${
            open || count > 0 ? "border-[#0A0082]/30 bg-[#0A0082]/5 text-[#0A0082]" : "border-slate-200 text-slate-700 hover:bg-slate-50"
          }`}
        >
          <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
          Filters
          {count > 0 && (
            <span className="rounded-full bg-[#0A0082] px-1.5 py-0.5 text-[11px] font-semibold leading-none text-white">
              {count}
              <span className="sr-only"> on</span>
            </span>
          )}
          <ChevronDown className={`h-4 w-4 transition-transform ${open ? "rotate-180" : ""}`} aria-hidden="true" />
        </button>
        <span className="hidden h-6 w-px bg-slate-200 sm:block" aria-hidden="true" />
        <dl className="flex min-w-0 flex-1 flex-wrap items-center gap-2 text-sm">
          <div className="inline-flex h-8 min-w-0 items-center gap-2 rounded-lg bg-slate-50 px-3 ring-1 ring-inset ring-slate-200">
            <CalendarRange className="h-4 w-4 shrink-0 text-[#0A0082]" aria-hidden="true" />
            <dt className="text-xs font-medium text-slate-500">Showing</dt>
            <dd className="truncate font-semibold text-slate-900">{filters.periodLabel}</dd>
          </div>
          <div className="inline-flex h-8 min-w-0 items-center gap-2 rounded-lg px-3 ring-1 ring-inset ring-slate-200">
            <dt className="text-xs font-medium text-slate-500">Compared with</dt>
            <dd className="truncate font-medium text-slate-700">{filters.prevLabel}</dd>
          </div>
        </dl>
        <button
          type="button"
          onClick={run(filters.resetFilters)}
          disabled={count === 0}
          className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg px-3 text-sm font-medium text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0A0082]/40 disabled:pointer-events-none disabled:opacity-40"
        >
          <RotateCcw className="h-4 w-4" aria-hidden="true" />
          Reset
        </button>
      </div>
      {open && (
      <div id={panelId} className="mt-2.5 grid grid-cols-1 items-end gap-3 border-t border-slate-100 pt-3 pb-1.5 sm:grid-cols-2 xl:grid-cols-[auto_minmax(0,1.1fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)]">
        <div className="min-w-0 sm:col-span-2 xl:col-span-1">
          <span className={fieldLabel}>Period</span>
          <SegmentedControl
            label="Period type"
            value={g}
            onChange={run(filters.setGranularity)}
            options={GRANULARITIES.map((x) => ({ key: x.key, label: x.label }))}
          />
        </div>

        {g === "custom" ? (
          <div className="grid min-w-0 grid-cols-2 gap-2">
            <label className="min-w-0">
              <span className={fieldLabel}>From</span>
              <input type="date" value={from} min={SELECTABLE_START} max={to} onChange={(e) => e.target.value && run(filters.setCustomRange)(e.target.value, to)} className={dateInput} />
            </label>
            <label className="min-w-0">
              <span className={fieldLabel}>To</span>
              <input type="date" value={to} min={from} max={AS_OF} onChange={(e) => e.target.value && run(filters.setCustomRange)(from, e.target.value)} className={dateInput} />
            </label>
          </div>
        ) : (
          <SearchSelect
            label={g === "month" ? "Month" : g === "quarter" ? "Quarter" : "Financial year"}
            value={filters.periodId ?? PERIODS[g][0].id}
            onChange={run(filters.setPeriod)}
            icon={CalendarRange}
            noun={g === "month" ? "months" : g === "quarter" ? "quarters" : "years"}
            options={PERIODS[g].map((p) => ({ value: p.id, label: p.partial ? `${p.label} · to date` : p.label }))}
          />
        )}

        <SearchSelect
          label="Customer"
          value={filters.customer}
          onChange={run(filters.setCustomer)}
          icon={Users}
          noun="customers"
          allOption={{ value: ALL, label: "All customers" }}
          options={customers.map((c) => ({ value: c.id, label: c.name }))}
        />
        <SearchSelect
          label="Vendor"
          value={filters.vendor}
          onChange={run(filters.setVendor)}
          icon={Truck}
          noun="vendors"
          allOption={{ value: ALL, label: "All vendors" }}
          options={vendors.map((v) => ({ value: v.id, label: v.name }))}
        />
        <SearchSelect
          label="Department"
          value={filters.department}
          onChange={run(filters.setDepartment)}
          icon={Building2}
          noun="departments"
          allOption={{ value: ALL, label: "All departments" }}
          options={departments.map((d) => ({ value: d, label: d }))}
        />

      </div>
      )}
    </section>
  );
}

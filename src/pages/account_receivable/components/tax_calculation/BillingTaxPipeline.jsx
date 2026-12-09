import { useEffect, useMemo, useState } from "react";
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  Calculator,
  CalendarDays,
  ChevronsUpDown,
  Eye,
  Filter,
  Inbox,
  MapPin,
} from "lucide-react";

import { PageCard } from "../../../../components/Cards/PageCard";
import SearchInput from "../../../../components/filter/Searchbar";
import ARClearFiltersButton from "../common/ARClearFiltersButton";
import useTableSort from "../../hooks/useTableSort";
import ARKPIStatusTabs from "../common/ARKPIStatusTabs";
import Pagination from "../../../../components/Pagination/pagination";
import { StageBadge, BillingTypeBadge } from "./PipelineBadges";
import { formatCurrency, formatDisplayDate } from "../../utils/format";
import {
  PIPELINE_STAGES,
  PIPELINE_STAGE_ORDER,
  PIPELINE_STAGE_LABELS,
  PIPELINE_EMPTY_MESSAGES,
  countPipelineStages,
  filterByPipelineStage,
  formatMonthKey,
} from "../../utils/taxPipeline";

const PAGE_SIZE = 10;
const ALL = "ALL";

// Widths are shared by header and body through <colgroup>, so every header
// sits exactly over its values.
const COLUMNS = [
  { key: "project", label: "Project / Client", align: "left", width: "27%" },
  { key: "billingType", label: "Billing Type", align: "left", width: "14%" },
  { key: "billingPeriod", label: "Billing Period", align: "left", width: "17%" },
  { key: "amount", label: "Amount", align: "right", width: "16%" },
  { key: "status", label: "Status", align: "center", width: "13%" },
  { key: "action", label: "Action", align: "center", width: "13%" },
];

const ALIGN_CLASS = { left: "text-left", right: "text-right", center: "text-center" };
const JUSTIFY_CLASS = { left: "justify-start", right: "justify-end", center: "justify-center" };

// Column key → raw value to sort on. With no column chosen, records keep the
// console's default order (pipeline stage, then billing date).
const SORT_ACCESSORS = {
  project: (r) => (r.project && r.project !== "—" ? r.project : null),
  billingType: (r) => r.billingType,
  billingPeriod: (r) => r.billingDateKey || null,
  amount: (r) => r.amount,
  status: (r) => PIPELINE_STAGE_ORDER.indexOf(r.stage),
};

const cellPadding = (idx) =>
  `px-3 ${idx === 0 ? "pl-4 sm:pl-5" : ""} ${idx === COLUMNS.length - 1 ? "pr-4 sm:pr-5" : ""}`;

// Left accent marks rows waiting for tax calculation.
// Only rows that need action get an accent; the rest stay neutral.
const STAGE_ACCENT = {
  [PIPELINE_STAGES.TAXABLE]: "border-l-[#0A0082]",
};

const initials = (name = "") =>
  String(name)
    .replace(/[^A-Za-z0-9 ]/g, " ")
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join("") || "—";

function ClientAvatar({ name }) {
  return (
    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#0A0082]/10 text-xs font-bold text-[#0A0082]">
      {initials(name)}
    </span>
  );
}

function AmountCell({ record, align = "right" }) {
  if (record.amount === null || record.amount === undefined) {
    return <span className="text-slate-300">—</span>;
  }
  const hasTax = record.taxAmount !== null && record.taxAmount !== undefined;
  return (
    <div className={align === "right" ? "text-right" : "text-left"}>
      <div className="whitespace-nowrap font-semibold tabular-nums text-slate-900">
        {formatCurrency(record.amount, record.currency)}
      </div>
      {hasTax ? (
        <div className="whitespace-nowrap text-[11px] tabular-nums text-slate-500">
          + Tax {formatCurrency(record.taxAmount, record.currency)}
        </div>
      ) : (
        <div className="text-[11px] text-slate-400">Taxable value</div>
      )}
    </div>
  );
}

function PeriodCell({ record }) {
  return (
    <div>
      <div className="whitespace-nowrap text-slate-700">{record.billingPeriod}</div>
      {record.billingDate && (
        <div className="mt-0.5 flex items-center gap-1 whitespace-nowrap text-[11px] text-slate-400">
          <CalendarDays className="h-3 w-3" />
          {record.stage === PIPELINE_STAGES.UPCOMING ? "Bills" : "Billed"} {formatDisplayDate(record.billingDate)}
        </div>
      )}
    </div>
  );
}

function RowActionButton({ action, fullWidth = false }) {
  if (!action) return null;
  const base = `inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0A0082]/40 disabled:cursor-not-allowed disabled:opacity-50 ${
    fullWidth ? "w-full" : "whitespace-nowrap"
  }`;
  return (
    <button
      type="button"
      disabled={action.disabled}
      onClick={(e) => {
        e.stopPropagation();
        action.onClick?.();
      }}
      className={
        action.emphasis
          ? `${base} bg-[#0A0082] text-white shadow-sm hover:bg-[#0A0082]/90`
          : `${base} border border-slate-200 bg-white text-slate-700 hover:border-[#0A0082]/30 hover:bg-[#0A0082]/5 hover:text-[#0A0082]`
      }
    >
      {action.emphasis ? <Calculator className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
      {action.label}
    </button>
  );
}

function FilterSelect({ label, value, onChange, options }) {
  return (
    <label className="flex min-w-0 flex-1 flex-col gap-1 sm:flex-none">
      <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={`h-9 w-full rounded-lg border bg-white px-2.5 text-xs font-medium text-slate-700 focus:border-[#0A0082] focus:outline-none focus:ring-2 focus:ring-[#0A0082]/15 sm:w-44 ${
          value !== ALL ? "border-[#0A0082]/40 bg-[#0A0082]/5 text-[#0A0082]" : "border-slate-200"
        }`}
      >
        <option value={ALL}>All</option>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}

function SkeletonRows() {
  return (
    <div className="divide-y divide-slate-100" aria-busy="true" aria-label="Loading billing records">
      {Array.from({ length: 5 }).map((_, i) => (
        <div key={i} className="flex animate-pulse items-center gap-4 px-4 py-3.5 sm:px-5">
          <div className="h-9 w-9 shrink-0 rounded-lg bg-slate-100" />
          <div className="flex-1 space-y-2">
            <div className="h-3 w-1/3 rounded bg-slate-100" />
            <div className="h-2.5 w-1/5 rounded bg-slate-100" />
          </div>
          <div className="hidden h-5 w-24 rounded bg-slate-100 md:block" />
          <div className="hidden h-3 w-28 rounded bg-slate-100 md:block" />
          <div className="h-3 w-20 rounded bg-slate-100" />
          <div className="hidden h-5 w-20 rounded-full bg-slate-100 sm:block" />
        </div>
      ))}
    </div>
  );
}

/**
 * Billing Tax Pipeline — every billing record (T&M snapshot or Milestone
 * Plan / Recurring occurrence) rendered in the same row layout, filtered by
 * pipeline stage. Presentation only: records arrive already normalized
 * (utils/taxPipeline) and the single row action comes from `getRowAction`.
 * Table on md+ screens, stacked cards below.
 */
export default function BillingTaxPipeline({
  records = [],
  loading = false,
  stage = ALL,
  onStageChange,
  getRowAction,
  onClearFilters,
}) {
  const [searchQuery, setSearchQuery] = useState("");
  const [billingTypeFilter, setBillingTypeFilter] = useState(ALL);
  const [regionFilter, setRegionFilter] = useState(ALL);
  const [monthFilter, setMonthFilter] = useState(ALL);
  const [clientFilter, setClientFilter] = useState(ALL);
  const [currentPage, setCurrentPage] = useState(1);

  useEffect(() => {
    setCurrentPage(1);
  }, [stage, searchQuery, billingTypeFilter, regionFilter, monthFilter, clientFilter]);

  // Filter options come from the records themselves.
  const filterOptions = useMemo(() => {
    const uniq = (values) => Array.from(new Set(values.filter(Boolean)));
    return {
      clients: uniq(records.map((r) => (r.client === "—" ? null : r.client)))
        .sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" }))
        .map((v) => ({ value: v, label: v })),
      billingTypes: uniq(records.map((r) => r.billingType)).sort().map((v) => ({ value: v, label: v })),
      regions: uniq(records.map((r) => r.taxRegion)).sort().map((v) => ({ value: v, label: v })),
      months: uniq(records.map((r) => (r.billingDateKey || "").slice(0, 7)))
        .sort()
        .reverse()
        .map((v) => ({ value: v, label: formatMonthKey(v) })),
    };
  }, [records]);

  // Search + filters apply first; stage tabs then split that result, so tab
  // counts always describe what the user would see by clicking them.
  const filteredRecords = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return records.filter((r) => {
      if (billingTypeFilter !== ALL && r.billingType !== billingTypeFilter) return false;
      if (regionFilter !== ALL && r.taxRegion !== regionFilter) return false;
      if (clientFilter !== ALL && r.client !== clientFilter) return false;
      if (monthFilter !== ALL && !(r.billingDateKey || "").startsWith(monthFilter)) return false;
      if (q && !r.searchText.includes(q)) return false;
      return true;
    });
  }, [records, searchQuery, billingTypeFilter, regionFilter, monthFilter, clientFilter]);

  const stageCounts = useMemo(() => countPipelineStages(filteredRecords), [filteredRecords]);

  const stageRecords = useMemo(
    () => filterByPipelineStage(filteredRecords, stage),
    [filteredRecords, stage]
  );

  const { sortedItems: visibleRecords, sortConfig, requestSort } = useTableSort(stageRecords, SORT_ACCESSORS);

  useEffect(() => {
    setCurrentPage(1);
  }, [sortConfig]);

  const totalPages = Math.ceil(visibleRecords.length / PAGE_SIZE) || 1;
  const pageStart = (currentPage - 1) * PAGE_SIZE;
  const pageRecords = visibleRecords.slice(pageStart, pageStart + PAGE_SIZE);

  const hasActiveFilters =
    searchQuery.trim() !== "" ||
    billingTypeFilter !== ALL ||
    regionFilter !== ALL ||
    monthFilter !== ALL ||
    clientFilter !== ALL ||
    stage !== ALL;

  const clearFilters = () => {
    setSearchQuery("");
    setBillingTypeFilter(ALL);
    setRegionFilter(ALL);
    setMonthFilter(ALL);
    setClientFilter(ALL);
    onClearFilters?.();
  };

  const emptyMessage = hasActiveFilters
    ? "No billing records match your current filters."
    : PIPELINE_EMPTY_MESSAGES[stage] || PIPELINE_EMPTY_MESSAGES.ALL;

  return (
    <PageCard>
      {/* Title and search */}
      <div className="flex flex-col gap-3 px-4 pt-4 sm:px-5 sm:pt-5 lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0">
          <h2 className="text-base font-semibold text-slate-900 sm:text-lg">Billing Tax Pipeline</h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Every billing type moves through the same stages:{" "}
            {PIPELINE_STAGE_ORDER.map((s, i) => (
              <span key={s} className="whitespace-nowrap">
                <span className="font-medium text-slate-600">{PIPELINE_STAGE_LABELS[s]}</span>
                {i < PIPELINE_STAGE_ORDER.length - 1 && (
                  <ArrowRight className="mx-1 inline h-3 w-3 text-slate-400" />
                )}
              </span>
            ))}
          </p>
        </div>
        <div className="w-full lg:w-[380px]">
          <SearchInput
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            onSearch={(val) => setSearchQuery(val)}
            placeholder="Search project, client, snapshot no..."
          />
        </div>
      </div>

      {/* Secondary filters */}
      <div className="mt-3 flex flex-wrap items-end gap-2 px-4 sm:gap-3 sm:px-5">
        <span className="hidden items-center gap-1.5 pb-2 text-xs font-semibold text-slate-500 sm:flex">
          <Filter className="h-3.5 w-3.5" /> Filters
        </span>
        <FilterSelect label="Client" value={clientFilter} onChange={setClientFilter} options={filterOptions.clients} />
        <FilterSelect
          label="Billing type"
          value={billingTypeFilter}
          onChange={setBillingTypeFilter}
          options={filterOptions.billingTypes}
        />
        <FilterSelect label="Tax region" value={regionFilter} onChange={setRegionFilter} options={filterOptions.regions} />
        <FilterSelect label="Billing month" value={monthFilter} onChange={setMonthFilter} options={filterOptions.months} />
        {hasActiveFilters && (
          <div className="pb-0.5">
            <ARClearFiltersButton onClick={clearFilters} label="Clear filters" />
          </div>
        )}
      </div>

      {/* Stage tabs */}
      <ARKPIStatusTabs
        label="Billing tax pipeline stages"
        loading={loading}
        className="mt-4"
        items={[
          { key: ALL, label: "All", value: stageCounts[ALL], active: stage === ALL, onClick: () => onStageChange?.(ALL) },
          ...PIPELINE_STAGE_ORDER.map((key) => ({
            key,
            label: PIPELINE_STAGE_LABELS[key],
            value: stageCounts[key],
            active: stage === key,
            onClick: () => onStageChange?.(stage === key ? ALL : key),
          })),
        ]}
      />

      {/* Records */}
      {loading ? (
        <SkeletonRows />
      ) : pageRecords.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-2 px-4 py-12 text-center">
          <span className="flex h-12 w-12 items-center justify-center rounded-full bg-slate-100">
            <Inbox className="h-6 w-6 text-slate-400" />
          </span>
          <p className="text-sm font-medium text-slate-700">{emptyMessage}</p>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={clearFilters}
              className="text-xs font-semibold text-[#0A0082] hover:underline"
            >
              Reset filters
            </button>
          )}
        </div>
      ) : (
        <>
          {/* Table — md and up */}
          <div className="hidden w-full overflow-x-auto md:block">
            <table className="w-full min-w-[820px] border-collapse text-[13px]">
              <colgroup>
                {COLUMNS.map((col) => (
                  <col key={col.key} style={{ width: col.width }} />
                ))}
              </colgroup>
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/80">
                  {COLUMNS.map((col, idx) => {
                    if (!SORT_ACCESSORS[col.key]) {
                      return (
                        <th
                          key={col.key}
                          scope="col"
                          className={`whitespace-nowrap py-2.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500 ${cellPadding(idx)} ${ALIGN_CLASS[col.align]}`}
                        >
                          {col.label}
                        </th>
                      );
                    }
                    const active = sortConfig.key === col.key;
                    const direction = active ? sortConfig.direction : null;
                    const Icon = direction === "asc" ? ArrowUp : direction === "desc" ? ArrowDown : ChevronsUpDown;
                    return (
                      <th
                        key={col.key}
                        scope="col"
                        aria-sort={direction === "asc" ? "ascending" : direction === "desc" ? "descending" : "none"}
                        className={`whitespace-nowrap py-1.5 text-[11px] font-semibold uppercase tracking-wide ${cellPadding(idx)} ${ALIGN_CLASS[col.align]}`}
                      >
                        <span className={`flex ${JUSTIFY_CLASS[col.align]}`}>
                          <button
                            type="button"
                            onClick={() => requestSort(col.key)}
                            title={`Sort by ${col.label.toLowerCase()}`}
                            className={`group -mx-1.5 inline-flex items-center gap-1 rounded-md px-1.5 py-1 uppercase tracking-wide transition-colors hover:bg-slate-200/60 hover:text-slate-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 ${
                              active ? "text-[#0A0082]" : "text-slate-500"
                            }`}
                          >
                            {col.label}
                            <Icon
                              className={`h-3.5 w-3.5 ${active ? "text-[#0A0082]" : "text-slate-300 group-hover:text-slate-500"}`}
                              aria-hidden="true"
                            />
                          </button>
                        </span>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {pageRecords.map((record) => {
                  const action = getRowAction?.(record);
                  const clickable = action && !action.disabled;
                  return (
                    <tr
                      key={record.key}
                      onClick={clickable ? action.onClick : undefined}
                      className={`group border-l-[3px] align-middle transition-colors hover:bg-[#0A0082]/[0.03] ${
                        STAGE_ACCENT[record.stage] || "border-l-transparent"
                      } ${clickable ? "cursor-pointer" : ""}`}
                    >
                      <td className={`max-w-0 py-3 ${cellPadding(0)}`}>
                        <div className="flex min-w-0 items-center gap-3">
                          <ClientAvatar name={record.client} />
                          <div className="min-w-0">
                            <div className="truncate font-semibold text-slate-900 group-hover:text-[#0A0082]" title={record.project}>
                              {record.project}
                            </div>
                            <div className="truncate text-xs text-slate-500" title={record.client}>
                              {record.client}
                              {record.reference && <span className="text-slate-400"> · {record.reference}</span>}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className={`py-3 ${cellPadding(1)}`}>
                        <BillingTypeBadge label={record.billingType} />
                        {record.taxRegion && (
                          <div className="mt-1 flex items-center gap-1 text-[11px] text-slate-400">
                            <MapPin className="h-3 w-3" />
                            <span className="truncate">{record.taxRegion}</span>
                          </div>
                        )}
                      </td>
                      <td className={`py-3 ${cellPadding(2)}`}>
                        <PeriodCell record={record} />
                      </td>
                      <td className={`py-3 ${cellPadding(3)}`}>
                        <AmountCell record={record} />
                      </td>
                      <td className={`py-3 text-center ${cellPadding(4)}`}>
                        <StageBadge stage={record.stage} label={record.statusLabel} title={record.rawStatus} />
                      </td>
                      <td className={`py-3 text-center ${cellPadding(5)}`}>
                        <RowActionButton action={action} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Cards — below md */}
          <ul className="divide-y divide-slate-100 md:hidden">
            {pageRecords.map((record) => {
              const action = getRowAction?.(record);
              return (
                <li
                  key={record.key}
                  className={`border-l-[3px] px-4 py-4 ${STAGE_ACCENT[record.stage] || "border-l-transparent"}`}
                >
                  <div className="flex items-start gap-3">
                    <ClientAvatar name={record.client} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-slate-900">{record.project}</p>
                          <p className="truncate text-xs text-slate-500">{record.client}</p>
                        </div>
                        <StageBadge stage={record.stage} label={record.statusLabel} title={record.rawStatus} />
                      </div>
                      <div className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2 text-xs">
                        <div>
                          <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">Type</p>
                          <div className="mt-0.5">
                            <BillingTypeBadge label={record.billingType} />
                          </div>
                        </div>
                        <div>
                          <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">Amount</p>
                          <div className="mt-0.5">
                            <AmountCell record={record} align="left" />
                          </div>
                        </div>
                        <div className="col-span-2">
                          <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">Period</p>
                          <div className="mt-0.5">
                            <PeriodCell record={record} />
                          </div>
                        </div>
                      </div>
                      <div className="mt-3">
                        <RowActionButton action={action} fullWidth />
                      </div>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        </>
      )}

      {/* Footer */}
      {!loading && visibleRecords.length > 0 && (
        <div className="flex flex-col items-center justify-between gap-2 border-t border-slate-200 px-4 py-3 text-xs text-slate-500 sm:flex-row sm:px-5">
          <span>
            Showing <span className="font-semibold text-slate-700">{pageStart + 1}</span>–
            <span className="font-semibold text-slate-700">{Math.min(pageStart + PAGE_SIZE, visibleRecords.length)}</span> of{" "}
            <span className="font-semibold text-slate-700">{visibleRecords.length}</span> records
          </span>
          {visibleRecords.length > PAGE_SIZE && (
            <Pagination
              currentPage={currentPage}
              totalPages={totalPages}
              onPrevious={() => setCurrentPage((page) => Math.max(page - 1, 1))}
              onNext={() => setCurrentPage((page) => Math.min(page + 1, totalPages))}
            />
          )}
        </div>
      )}
    </PageCard>
  );
}

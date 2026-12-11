/**
 * Billing Data Acquisition console — /account-receivable/billing-data-acquisition/workspace
 *
 * Single data source: GET /api/billing-data-acquisition?billingType=…&page=…&size=…
 * Nothing else is called from this page; one request renders one page of the queue.
 *
 * Paging is server-side. Search, the KPI cards and the status chips filter the
 * rows of the page currently loaded — the endpoint exposes no search or status
 * parameter, so the UI says "on this page" rather than implying a global filter.
 * Column sorting and the client filter are page-scoped for the same reason.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  AlertTriangle,
  ArrowDown,
  ArrowRight,
  ArrowUp,
  ChevronsUpDown,
  CheckCircle2,
  ChevronRight,
  Clock3,
  DatabaseZap,
  Eye,
  FileSpreadsheet,
  Layers,
  Play,
  Receipt,
  Search,
} from "lucide-react";

import PageHeader from "../../../components/ui/PageHeader";
import Button from "../../../components/Button/Button";
import SearchInput from "../../../components/filter/Searchbar";
import Pagination from "../../../components/Pagination/pagination";
import { PageCard } from "../../../components/Cards/PageCard";
import { showStatusToast } from "../../../components/toastfy/toast";

import ARClearFiltersButton from "../components/common/ARClearFiltersButton";
import ARFilterSelect, { buildFilterOptions } from "../components/common/ARFilterSelect";
import useTableSort from "../hooks/useTableSort";

import { fetchBillingDataAcquisitionPage } from "../services/billingDataAcquisitionService";

/** This console covers Time & Material only; the endpoint filters server-side. */
const BILLING_TYPE_PARAM = "TIME_AND_MATERIAL";

const PAGE_SIZE_OPTIONS = [10, 25, 50];

/** Muted marker for "needs attention" — deliberately not a bright brand colour. */
const ATTENTION = "#B45309"; // amber-700

/**
 * BillingAcquisitionStatus enum → display metadata. `hint` explains what the
 * state means in one line; `stage` places it on the workflow strip.
 */
const STATUS_META = {
  NOT_ACQUIRED: {
    label: "Not Acquired",
    hint: "Timesheet data not pulled yet",
    tone: "amber",
    stage: 0,
  },
  PARTIALLY_READY: {
    label: "Partially Ready",
    hint: "Some periods still need data",
    tone: "orange",
    stage: 1,
  },
  READY: { label: "Ready", hint: "Data acquired and validated", tone: "blue", stage: 1 },
  READY_FOR_TAX: { label: "Ready for Tax", hint: "Queued for tax computation", tone: "emerald", stage: 2 },
  IN_TAX: { label: "In Tax", hint: "Tax computation in progress", tone: "indigo", stage: 2 },
  TAX_COMPLETED: { label: "Tax Completed", hint: "Ready to invoice", tone: "teal", stage: 3 },
  INVOICED: { label: "Invoiced", hint: "Invoice generated", tone: "slate", stage: 3 },
  ALREADY_BILLED: { label: "Already Billed", hint: "Nothing left to acquire", tone: "slate", stage: 3 },
  CANCELLED: { label: "Cancelled", hint: "Configuration cancelled", tone: "rose", stage: -1 },
};

// Neutral pills for every status — only the small dot carries a (muted) colour.
const NEUTRAL_PILL = "bg-white text-slate-700 ring-slate-300";
const TONE_CLASSES = {
  amber: { pill: NEUTRAL_PILL, dot: "bg-amber-600" },
  orange: { pill: NEUTRAL_PILL, dot: "bg-orange-600" },
  blue: { pill: NEUTRAL_PILL, dot: "bg-sky-700" },
  emerald: { pill: NEUTRAL_PILL, dot: "bg-emerald-700" },
  indigo: { pill: NEUTRAL_PILL, dot: "bg-indigo-700" },
  teal: { pill: NEUTRAL_PILL, dot: "bg-teal-700" },
  slate: { pill: NEUTRAL_PILL, dot: "bg-slate-500" },
  rose: { pill: NEUTRAL_PILL, dot: "bg-rose-700" },
};

const WORKFLOW_STEPS = [
  { title: "Acquire data", text: "Pull approved timesheet hours for each billing period", icon: DatabaseZap },
  { title: "Validate", text: "Review periods, hours and rates before billing", icon: CheckCircle2 },
  { title: "Tax", text: "Apply tax rules to the acquired amounts", icon: Receipt },
  { title: "Invoice", text: "Generate the client invoice", icon: FileSpreadsheet },
];

function getStatusMeta(status) {
  if (!status) return { label: "Not Acquired", hint: "Timesheet data not pulled yet", tone: "amber", stage: 0 };
  return (
    STATUS_META[status] || {
      label: status.replace(/_/g, " ").toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase()),
      hint: "",
      tone: "slate",
      stage: -1,
    }
  );
}

const isNotAcquired = (row) => !row.status || row.status === "NOT_ACQUIRED";
/** Acquired and validated, waiting to enter tax calculation — the next action after acquisition. */
const TAX_QUEUE_STATUSES = new Set(["READY", "READY_FOR_TAX"]);
const isReadyForTax = (row) => TAX_QUEUE_STATUSES.has(row.status);

function initials(name) {
  const parts = String(name || "").trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  return (parts[0][0] + (parts[1]?.[0] || "")).toUpperCase();
}

// ─── Small presentational pieces ─────────────────────────────────────────────

function StatusPill({ status, showHint = false }) {
  const meta = getStatusMeta(status);
  const tone = TONE_CLASSES[meta.tone] || TONE_CLASSES.slate;
  return (
    <div className="flex flex-col items-start gap-1">
      <span
        className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ring-inset ${tone.pill}`}
      >
        <span className={`h-1.5 w-1.5 rounded-full ${tone.dot}`} />
        {meta.label}
      </span>
      {showHint && meta.hint ? <span className="text-[11px] leading-tight text-slate-500">{meta.hint}</span> : null}
    </div>
  );
}

function ClientAvatar({ name }) {
  return (
    <span
      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-slate-200 bg-slate-100 text-[11px] font-semibold text-slate-600"
      aria-hidden="true"
    >
      {initials(name)}
    </span>
  );
}

function RowAction({ row, onOpen, full = false }) {
  const pending = isNotAcquired(row);
  const base =
    "inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0A0082]/40";
  return (
    <button
      type="button"
      onClick={(event) => {
        event.stopPropagation();
        onOpen(row);
      }}
      className={`${base} ${full ? "w-full" : ""} ${
        pending
          ? "bg-[#0A0082] text-white shadow-sm hover:bg-[#080066]"
          : "border border-slate-200 bg-white text-slate-700 hover:border-[#0A0082]/40 hover:text-[#0A0082]"
      }`}
    >
      {pending ? <Play className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
      {pending ? "Acquire data" : "View periods"}
    </button>
  );
}

function KpiCard({ icon: Icon, label, value, caption, active, onClick, loading, children }) {
  const interactive = typeof onClick === "function";
  const Comp = interactive ? "button" : "div";
  return (
    <Comp
      type={interactive ? "button" : undefined}
      onClick={onClick}
      aria-pressed={interactive ? active : undefined}
      title={caption || undefined}
      className={`group relative flex w-full items-center gap-3 overflow-hidden rounded-xl border bg-white px-3.5 py-3 text-left shadow-sm transition ${
        interactive ? "cursor-pointer hover:border-slate-300 hover:shadow" : ""
      } ${active ? "border-[#0A0082]/60 bg-[#0A0082]/[0.02] ring-1 ring-[#0A0082]/20" : "border-slate-200"}`}
    >
      <span
        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${
          active ? "bg-[#0A0082]/10 text-[#0A0082]" : "bg-slate-100 text-slate-600"
        }`}
      >
        <Icon className="h-[18px] w-[18px]" />
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline justify-between gap-2">
          <p className="truncate text-[11px] font-semibold uppercase tracking-wide text-slate-500">{label}</p>
          {loading ? (
            <div className="h-5 w-8 animate-pulse rounded bg-slate-100" />
          ) : (
            <p className="text-xl font-bold leading-none tabular-nums text-slate-900">{value}</p>
          )}
        </div>
        {children}
        {caption ? <p className="mt-1 truncate text-[11px] text-slate-500">{caption}</p> : null}
      </div>
    </Comp>
  );
}

function WorkflowStrip({ stageCounts }) {
  return (
    <ol className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {WORKFLOW_STEPS.map((step, index) => {
        const Icon = step.icon;
        const count = stageCounts[index] || 0;
        return (
          <li
            key={step.title}
            className="relative flex items-start gap-3 rounded-xl border border-slate-200 bg-white p-3.5"
          >
            <span
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-slate-200 bg-slate-50 text-slate-600"
            >
              <Icon className="h-4 w-4" />
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-semibold text-slate-900">
                  <span className="mr-1 text-slate-400">{index + 1}.</span>
                  {step.title}
                </p>
                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600">
                  {count}
                </span>
              </div>
              <p className="mt-0.5 text-xs leading-snug text-slate-500">{step.text}</p>
            </div>
            {index < WORKFLOW_STEPS.length - 1 ? (
              <ChevronRight className="absolute -right-3 top-1/2 z-10 hidden h-5 w-5 -translate-y-1/2 rounded-full bg-white text-slate-300 xl:block" />
            ) : null}
          </li>
        );
      })}
    </ol>
  );
}

// Column key → raw value to sort on. Status sorts by workflow stage.
const SORT_ACCESSORS = {
  project: (row) => row.projectName,
  client: (row) => row.clientName,
  billingType: (row) => row.billingType,
  status: (row) => getStatusMeta(row.status).stage,
};

function SortableTh({ label, column, sortConfig, onSort, className = "" }) {
  const active = sortConfig.key === column;
  const direction = active ? sortConfig.direction : null;
  const Icon = direction === "asc" ? ArrowUp : direction === "desc" ? ArrowDown : ChevronsUpDown;
  return (
    <th
      className={`px-2 py-1.5 ${className}`}
      aria-sort={direction === "asc" ? "ascending" : direction === "desc" ? "descending" : "none"}
    >
      <button
        type="button"
        onClick={() => onSort(column)}
        title={`Sort rows on this page by ${label.toLowerCase()}`}
        className={`group inline-flex items-center gap-1 rounded-md px-2 py-1.5 uppercase tracking-wider transition-colors hover:bg-slate-200/60 hover:text-slate-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 ${
          active ? "text-[#0A0082]" : ""
        }`}
      >
        {label}
        <Icon
          className={`h-3.5 w-3.5 ${active ? "text-[#0A0082]" : "text-slate-300 group-hover:text-slate-500"}`}
          aria-hidden="true"
        />
      </button>
    </th>
  );
}

function SkeletonRows({ count = 5 }) {
  return Array.from({ length: count }).map((_, index) => (
    <tr key={index} className="border-b border-slate-100">
      {Array.from({ length: 5 }).map((__, cell) => (
        <td key={cell} className="px-4 py-4">
          <div className="h-4 w-full max-w-[140px] animate-pulse rounded bg-slate-100" />
        </td>
      ))}
    </tr>
  ));
}

// ─── Page ────────────────────────────────────────────────────────────────────

export default function BillingDataAcquisition() {
  const navigate = useNavigate();

  const [rows, setRows] = useState([]);
  const [pagination, setPagination] = useState({
    page: 1,
    size: PAGE_SIZE_OPTIONS[0],
    totalElements: 0,
    totalPages: 1,
    first: true,
    last: true,
  });
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState("");

  const [page, setPage] = useState(1);
  const [size, setSize] = useState(PAGE_SIZE_OPTIONS[0]);

  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [clientFilter, setClientFilter] = useState("ALL");

  const loadPage = useCallback(
    async (isManualRefresh = false) => {
      if (isManualRefresh) setRefreshing(true);
      else setLoading(true);

      const result = await fetchBillingDataAcquisitionPage({
        billingType: BILLING_TYPE_PARAM,
        page,
        size,
      });

      setRows(result.rows);
      setPagination(result.pagination);
      setLoadError(result.error || "");

      if (result.error) {
        showStatusToast(result.error, "error");
      } else if (isManualRefresh) {
        showStatusToast("Acquisition list refreshed.", "success");
      }

      setLoading(false);
      setRefreshing(false);
    },
    [page, size]
  );

  useEffect(() => {
    loadPage();
  }, [loadPage]);

  // ── Page-scoped summaries ──
  const summary = useMemo(() => {
    const counts = new Map();
    const stageCounts = [0, 0, 0, 0];
    let pending = 0;
    let readyForTax = 0;
    rows.forEach((row) => {
      const key = row.status || "NOT_ACQUIRED";
      counts.set(key, (counts.get(key) || 0) + 1);
      if (isNotAcquired(row)) pending += 1;
      if (isReadyForTax(row)) readyForTax += 1;
      const stage = getStatusMeta(row.status).stage;
      if (stage >= 0) stageCounts[stage] += 1;
    });
    const acquired = rows.length - pending;
    const clients = new Set(rows.map((row) => row.clientName).filter(Boolean)).size;
    return { counts, stageCounts, pending, acquired, readyForTax, clients };
  }, [rows]);

  const statusChips = useMemo(
    () => [
      { key: "ALL", label: "All", count: rows.length, tone: null },
      ...Array.from(summary.counts.entries())
        .sort((a, b) => getStatusMeta(a[0]).stage - getStatusMeta(b[0]).stage)
        .map(([key, count]) => ({ key, label: getStatusMeta(key).label, count, tone: getStatusMeta(key).tone })),
    ],
    [rows.length, summary.counts]
  );

  const clientOptions = useMemo(() => buildFilterOptions(rows, (row) => row.clientName), [rows]);

  const filteredRows = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return rows.filter((row) => {
      if (clientFilter !== "ALL" && row.clientName !== clientFilter) return false;
      if (statusFilter === "ACQUIRED") {
        if (isNotAcquired(row)) return false;
      } else if (statusFilter === "TAX_QUEUE") {
        if (!isReadyForTax(row)) return false;
      } else if (statusFilter !== "ALL" && (row.status || "NOT_ACQUIRED") !== statusFilter) {
        return false;
      }
      if (!query) return true;
      return [row.projectName, row.projectCode, row.clientName, row.billingType].some((value) =>
        String(value || "").toLowerCase().includes(query)
      );
    });
  }, [rows, searchQuery, statusFilter, clientFilter]);

  const { sortedItems: visibleRows, sortConfig, requestSort } = useTableSort(filteredRows, SORT_ACCESSORS);

  const openRow = useCallback(
    (row) => {
      if (!row.billingConfigurationId) {
        showStatusToast("This record has no billing configuration id, so it can't be opened.", "warning");
        return;
      }
      // The list carries no projectId — the detail route is opened with the
      // billing configuration id, and the row travels in navigation state.
      navigate(`/account-receivable/billing-data-acquisition/${row.billingConfigurationId}`, {
        state: { config: row, billingConfigurationId: row.billingConfigurationId },
      });
    },
    [navigate]
  );

  const toggleFilter = (key) => setStatusFilter((current) => (key === "ALL" || current === key ? "ALL" : key));

  const handleClearFilters = () => {
    setSearchQuery("");
    setStatusFilter("ALL");
    setClientFilter("ALL");
  };

  const isFilterActive = statusFilter !== "ALL" || clientFilter !== "ALL" || searchQuery !== "";

  const { totalElements, totalPages } = pagination;
  const rangeStart = totalElements === 0 ? 0 : (page - 1) * size + 1;
  const rangeEnd = Math.min(page * size, totalElements || rows.length);
  const scopeNote = totalPages > 1 ? "on this page" : "in the queue";

  const showNoMatch = !loading && !loadError && rows.length > 0 && visibleRows.length === 0;
  const showEmpty = !loading && !loadError && rows.length === 0;

  return (
    <div className="w-full space-y-6">
      <PageHeader
        icon={DatabaseZap}
        title="Billing Data Acquisition Console"
        subtitle="Pull approved timesheet data for Time & Material projects and move them toward tax and invoicing."
      />

      {/* ── KPI cards ── */}
      <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4" aria-label="Acquisition summary">
        <KpiCard
          icon={Layers}
          label="Total configurations"
          value={totalElements}
          caption={`${summary.clients} client${summary.clients === 1 ? "" : "s"} · Time & Material`}
          loading={loading}
          active={statusFilter === "ALL"}
          onClick={() => setStatusFilter("ALL")}
        />
        <KpiCard
          icon={AlertTriangle}
          label="Needs acquisition"
          value={summary.pending}
          caption={summary.pending ? `Waiting for timesheet data ${scopeNote}` : "Nothing pending — all caught up"}
          loading={loading}
          active={statusFilter === "NOT_ACQUIRED"}
          onClick={() => toggleFilter("NOT_ACQUIRED")}
        />
        <KpiCard
          icon={CheckCircle2}
          label="Data acquired"
          value={summary.acquired}
          caption={`${summary.acquired} of ${rows.length} acquired ${scopeNote}`}
          loading={loading}
          active={statusFilter === "ACQUIRED"}
          onClick={() => toggleFilter("ACQUIRED")}
        />
        <KpiCard
          icon={Receipt}
          label="Ready for tax"
          value={summary.readyForTax}
          caption={summary.readyForTax ? "Acquired and validated — next: tax calculation" : "Nothing waiting for tax"}
          loading={loading}
          active={statusFilter === "TAX_QUEUE"}
          onClick={() => toggleFilter("TAX_QUEUE")}
        />
      </section>

      {/* ── Workflow explainer ── */}
      <section aria-label="Acquisition workflow" className="space-y-2">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-800">How this works</h2>
          <span className="text-xs text-slate-500">Counts show where each configuration sits {scopeNote}</span>
        </div>
        <WorkflowStrip stageCounts={summary.stageCounts} />
      </section>

      {/* ── Attention banner ── */}
      {!loading && !loadError && summary.pending > 0 && statusFilter !== "NOT_ACQUIRED" ? (
        <div
          className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between"
          style={{ borderLeft: `3px solid ${ATTENTION}` }}
        >
          <div className="flex items-start gap-3">
            <span
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-amber-50"
              style={{ color: ATTENTION }}
            >
              <AlertTriangle className="h-4 w-4" />
            </span>
            <div>
              <p className="text-sm font-semibold text-slate-900">
                {summary.pending} project{summary.pending === 1 ? "" : "s"} still need{summary.pending === 1 ? "s" : ""}{" "}
                data acquisition
              </p>
              <p className="text-xs text-slate-600">
                These can't move to tax or invoicing until their timesheet data is acquired.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setStatusFilter("NOT_ACQUIRED")}
            className="inline-flex items-center justify-center gap-1.5 self-start rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition hover:border-[#0A0082]/50 hover:text-[#0A0082] sm:self-auto"
          >
            Show them <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      ) : null}

      {/* ── Queue ── */}
      <PageCard className="overflow-hidden">
        <div className="space-y-4 border-b border-slate-100 p-4 sm:p-5">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Acquisition queue</h2>
              <p className="mt-0.5 text-xs text-slate-500">
                {totalElements > 0
                  ? `Showing ${rangeStart}–${rangeEnd} of ${totalElements} configuration${totalElements === 1 ? "" : "s"}. Click a row to open its billing periods.`
                  : "Time & Material configurations returned by the acquisition service."}
              </p>
            </div>
            <div className="flex w-full flex-wrap items-center justify-end gap-2 lg:w-auto lg:flex-nowrap">
              <ARFilterSelect label="Client" value={clientFilter} onChange={setClientFilter} options={clientOptions} />
              <div className="min-w-[220px] flex-1 lg:w-[320px] lg:flex-none">
                <SearchInput
                  value={searchQuery}
                  onSearch={setSearchQuery}
                  placeholder="Search project, code or client…"
                />
              </div>
              {isFilterActive && (
                <ARClearFiltersButton onClick={handleClearFilters} title="Clear search, client and status filters" />
              )}
            </div>
          </div>

          {/* Status chips */}
          <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1" role="tablist" aria-label="Filter by status">
            {statusChips.map((chip) => {
              const active = statusFilter === chip.key;
              const tone = chip.tone ? TONE_CLASSES[chip.tone] : null;
              return (
                <button
                  key={chip.key}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => toggleFilter(chip.key)}
                  className={`inline-flex shrink-0 items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                    active
                      ? "border-[#0A0082] bg-[#0A0082] text-white"
                      : "border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50"
                  }`}
                >
                  {tone ? <span className={`h-2 w-2 rounded-full ${active ? "bg-white" : tone.dot}`} /> : null}
                  {chip.label}
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] leading-none ${
                      active ? "bg-white/20 text-white" : "bg-slate-100 text-slate-600"
                    }`}
                  >
                    {loading ? "…" : chip.count}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {loadError ? (
          <div className="m-4 flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 sm:m-5">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-500" />
            <div className="space-y-1">
              <h3 className="text-sm font-semibold text-amber-900">Couldn't load the acquisition list</h3>
              <p className="text-xs text-amber-800">{loadError}</p>
              <button
                type="button"
                onClick={() => loadPage(true)}
                className="text-xs font-semibold text-amber-900 underline underline-offset-2"
              >
                Try again
              </button>
            </div>
          </div>
        ) : showNoMatch || showEmpty ? (
          <div className="flex flex-col items-center justify-center space-y-3 px-4 py-14 text-center">
            <div className="rounded-full p-3" style={{ background: "#F1F5F9", color: "#475569" }}>
              {showNoMatch ? <Search className="h-6 w-6" /> : <Layers className="h-6 w-6" />}
            </div>
            <div className="space-y-1">
              <h3 className="text-sm font-semibold text-slate-800">
                {showNoMatch ? "Nothing matches your filters" : "No Time & Material configurations yet"}
              </h3>
              <p className="max-w-md text-xs text-slate-500">
                {showNoMatch
                  ? `Filters apply to the ${rows.length} row${rows.length === 1 ? "" : "s"} currently loaded. Clear them or move to another page.`
                  : "Configurations appear here once a Time & Material billing setup is activated."}
              </p>
            </div>
            {showNoMatch ? (
              <button
                type="button"
                onClick={handleClearFilters}
                className="text-xs font-semibold text-[#0A0082] underline underline-offset-2"
              >
                Clear filters
              </button>
            ) : null}
          </div>
        ) : (
          <>
            {/* Desktop / tablet table */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full min-w-[760px] text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    <SortableTh label="Project" column="project" sortConfig={sortConfig} onSort={requestSort} className="sm:pl-3" />
                    <SortableTh label="Client" column="client" sortConfig={sortConfig} onSort={requestSort} />
                    <SortableTh label="Billing type" column="billingType" sortConfig={sortConfig} onSort={requestSort} />
                    <SortableTh label="Status" column="status" sortConfig={sortConfig} onSort={requestSort} />
                    <th className="px-4 py-3 text-right sm:px-5">Next step</th>
                  </tr>
                </thead>
                <tbody>
                  {loading ? (
                    <SkeletonRows count={Math.min(size, 6)} />
                  ) : (
                    visibleRows.map((row) => {
                      const pending = isNotAcquired(row);
                      return (
                        <tr
                          key={row.id}
                          onClick={() => openRow(row)}
                          className="group cursor-pointer border-b border-slate-100 transition last:border-0 hover:bg-slate-50"
                        >
                          <td className="px-4 py-3.5 sm:px-5">
                            <div className="flex items-center gap-3">
                              <span
                                className={`h-9 w-1 shrink-0 rounded-full ${pending ? "" : "bg-transparent"}`}
                                style={pending ? { background: ATTENTION, opacity: 0.7 } : undefined}
                                aria-hidden="true"
                              />
                              <div className="min-w-0">
                                <p className="truncate font-semibold text-slate-900 group-hover:text-[#0A0082]">
                                  {row.projectName || "—"}
                                </p>
                                <p className="mt-0.5 font-mono text-[11px] text-slate-500">
                                  {row.projectCode || "No code"}
                                </p>
                              </div>
                            </div>
                          </td>
                          <td className="px-4 py-3.5">
                            <div className="flex items-center gap-2.5">
                              <ClientAvatar name={row.clientName} />
                              <span className="truncate font-medium text-slate-700">{row.clientName || "—"}</span>
                            </div>
                          </td>
                          <td className="px-4 py-3.5">
                            <span className="inline-flex items-center gap-1.5 rounded-md bg-slate-100 px-2 py-1 text-xs font-medium text-slate-600">
                              <Clock3 className="h-3 w-3" />
                              {row.billingType || "—"}
                            </span>
                          </td>
                          <td className="px-4 py-3.5">
                            <StatusPill status={row.status} showHint />
                          </td>
                          <td className="px-4 py-3.5 text-right sm:px-5">
                            <RowAction row={row} onOpen={openRow} />
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {/* Mobile cards */}
            <ul className="divide-y divide-slate-100 md:hidden">
              {loading
                ? Array.from({ length: 4 }).map((_, index) => (
                    <li key={index} className="space-y-2 p-4">
                      <div className="h-4 w-2/3 animate-pulse rounded bg-slate-100" />
                      <div className="h-3 w-1/3 animate-pulse rounded bg-slate-100" />
                      <div className="h-8 w-full animate-pulse rounded bg-slate-100" />
                    </li>
                  ))
                : visibleRows.map((row) => (
                    <li
                      key={row.id}
                      onClick={() => openRow(row)}
                      className="cursor-pointer space-y-3 p-4 active:bg-slate-50"
                      style={isNotAcquired(row) ? { boxShadow: `inset 3px 0 0 ${ATTENTION}b3` } : undefined}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="truncate font-semibold text-slate-900">{row.projectName || "—"}</p>
                          <p className="mt-0.5 font-mono text-[11px] text-slate-500">{row.projectCode || "No code"}</p>
                        </div>
                        <StatusPill status={row.status} />
                      </div>
                      <div className="flex items-center gap-2 text-xs text-slate-600">
                        <ClientAvatar name={row.clientName} />
                        <div className="min-w-0">
                          <p className="truncate font-medium text-slate-700">{row.clientName || "—"}</p>
                          <p className="text-[11px] text-slate-500">
                            {row.billingType || "—"} · {getStatusMeta(row.status).hint}
                          </p>
                        </div>
                      </div>
                      <RowAction row={row} onOpen={openRow} full />
                    </li>
                  ))}
            </ul>
          </>
        )}

        {/* Footer: page size + pagination */}
        {!loadError && totalElements > 0 ? (
          <div className="flex flex-col gap-3 border-t border-slate-100 bg-slate-50/50 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5">
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <span>Rows per page</span>
              <select
                value={size}
                onChange={(event) => {
                  setSize(Number(event.target.value));
                  setPage(1);
                }}
                aria-label="Rows per page"
                className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-xs text-slate-700 focus:border-[#0A0082] focus:outline-none"
              >
                {PAGE_SIZE_OPTIONS.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </select>
              <span className="hidden sm:inline">
                · {rangeStart}–{rangeEnd} of {totalElements}
              </span>
            </div>
            {totalPages > 1 ? (
              <Pagination
                currentPage={page}
                totalPages={totalPages}
                onPrevious={() => setPage((current) => Math.max(current - 1, 1))}
                onNext={() => setPage((current) => Math.min(current + 1, totalPages))}
              />
            ) : null}
          </div>
        ) : null}
      </PageCard>
    </div>
  );
}

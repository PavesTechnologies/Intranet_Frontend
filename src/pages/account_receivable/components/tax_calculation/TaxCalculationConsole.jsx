import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { BarChart3, ListChecks, Receipt, RefreshCw } from "lucide-react";

import PageHeader from "../../../../components/ui/PageHeader";
import Button from "../../../../components/Button/Button";
import { showStatusToast } from "../../../../components/toastfy/toast";

import {
  getTaxPipelinePage,
  EMPTY_TAX_PIPELINE_SUMMARY,
  EMPTY_TAX_PIPELINE_OPTIONS,
} from "../../services/taxCalculationService";
import { PIPELINE_STAGES, toPipelineRecord } from "../../utils/taxPipeline";
import BillingTaxPipeline from "./BillingTaxPipeline";
import PipelineOverview from "./PipelineOverview";
import TaxInsights from "./TaxInsights";
import ARTabs from "../common/ARTabs";

/* ------------------------------------------------------------------ */
/* Global constants                                                    */
/* ------------------------------------------------------------------ */

const OCCURRENCE_DETAIL_BASE = "/account-receivable/tax-calculation/occurrence";
const ALL = "ALL";
const PAGE_SIZE = 10;
const SEARCH_DEBOUNCE_MS = 350;

const EMPTY_FILTERS = {
  search: "",
  client: ALL,
  billingType: ALL,
  taxRegion: ALL,
  month: ALL,
};

const EMPTY_PAGINATION = { page: 1, size: PAGE_SIZE, totalElements: 0, totalPages: 0 };

export default function TaxCalculationConsole() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  // Page sections: Billing Records (stages + table, the main work area) and
  // Insights. Kept in the URL (?view=insights) so back/refresh keep it.
  const view = searchParams.get("view") === "insights" ? "insights" : "records";
  const setView = (next) =>
    setSearchParams(
      (prev) => {
        const params = new URLSearchParams(prev);
        if (next === "records") params.delete("view");
        else params.set("view", next);
        return params;
      },
      { replace: true }
    );

  /* ------------------------- Query state ------------------------- */
  // Everything the server needs to answer. One request covers the table, the
  // stage cards, the dropdowns and the Insights charts, so these are the only
  // inputs the workspace has.
  const [stage, setStage] = useState(ALL);
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  // The search box updates on every keystroke; the request waits for a pause.
  const [appliedSearch, setAppliedSearch] = useState("");
  const [sortConfig, setSortConfig] = useState({ key: null, direction: "asc" });
  const [currentPage, setCurrentPage] = useState(1);

  /* ------------------------- Server state ------------------------ */
  const [rows, setRows] = useState([]);
  const [pagination, setPagination] = useState(EMPTY_PAGINATION);
  const [stageCounts, setStageCounts] = useState({});
  const [summary, setSummary] = useState(EMPTY_TAX_PIPELINE_SUMMARY);
  const [options, setOptions] = useState(EMPTY_TAX_PIPELINE_OPTIONS);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Filters change faster than requests come back; only the newest answer may
  // write state, or a slow early request would overwrite a later one.
  const requestIdRef = useRef(0);

  const loadPipeline = useCallback(
    async (isManualRefresh = false) => {
      const requestId = ++requestIdRef.current;
      if (isManualRefresh) setRefreshing(true);
      else setLoading(true);

      try {
        const result = await getTaxPipelinePage({
          page: currentPage,
          size: PAGE_SIZE,
          stage,
          search: appliedSearch,
          client: filters.client,
          billingType: filters.billingType,
          taxRegion: filters.taxRegion,
          month: filters.month,
          sortKey: sortConfig.key,
          direction: sortConfig.direction,
        });
        if (requestId !== requestIdRef.current) return;

        setRows(result.rows);
        setPagination(result.pagination);
        setStageCounts(result.filteredStageCounts);
        setSummary(result.summary);
        setOptions(result.options);

        if (isManualRefresh) {
          showStatusToast("Tax calculation queue refreshed.", "success");
        }
      } catch (err) {
        if (requestId !== requestIdRef.current) return;
        console.error("[TaxCalculationConsole] Error loading pipeline:", err);
        setRows([]);
        setPagination(EMPTY_PAGINATION);
        setStageCounts({});
        setSummary(EMPTY_TAX_PIPELINE_SUMMARY);
        setOptions(EMPTY_TAX_PIPELINE_OPTIONS);
      } finally {
        if (requestId === requestIdRef.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    // The individual filters, not the filters object: filters.search changes on
    // every keystroke, and only the debounced appliedSearch may trigger a query.
    [
      currentPage,
      stage,
      appliedSearch,
      filters.client,
      filters.billingType,
      filters.taxRegion,
      filters.month,
      sortConfig,
    ]
  );

  useEffect(() => {
    loadPipeline();
  }, [loadPipeline]);

  // Debounce the search box so typing does not fire a request per keystroke.
  useEffect(() => {
    const timer = setTimeout(() => setAppliedSearch(filters.search.trim()), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [filters.search]);

  /* ------------------------- Query changes ------------------------ */
  // Anything that changes which rows match sends the reader back to page 1;
  // otherwise they could land on a page that no longer exists.
  const changeStage = (next) => {
    setStage(next);
    setCurrentPage(1);
  };

  const changeFilter = (key, value) => {
    // Same value: keep the same object, so nothing refetches.
    setFilters((prev) => (prev[key] === value ? prev : { ...prev, [key]: value }));
    setCurrentPage(1);
  };

  const clearFilters = () => {
    setFilters(EMPTY_FILTERS);
    setAppliedSearch("");
    setStage(ALL);
    setCurrentPage(1);
  };

  // Clicking a column cycles ascending -> descending -> the pipeline's own order.
  const requestSort = (key) => {
    setSortConfig((prev) => {
      if (prev.key !== key) return { key, direction: "asc" };
      if (prev.direction === "asc") return { key, direction: "desc" };
      return { key: null, direction: "asc" };
    });
    setCurrentPage(1);
  };

  /* ---------------------------- Records ---------------------------- */
  // Only the rows of this page are turned into display records.
  const records = useMemo(() => rows.map(toPipelineRecord).filter(Boolean), [rows]);

  const pipelineLoading = loading && !refreshing;

  /* ---------------------------- Row actions ---------------------------- */

  const openSnapshotTax = (snapshot) =>
    navigate(`/account-receivable/tax-calculation/${snapshot.snapshotId}`, {
      state: { config: snapshot.config, from: "tax-calculation-console" },
    });

  const openOccurrenceTax = (occurrence) =>
    navigate(`${OCCURRENCE_DETAIL_BASE}/${occurrence.billingScheduleId}`, {
      state: { occurrence, from: "tax-calculation-console" },
    });

  // One action per row: Calculate Tax where the record is ready for it,
  // otherwise View. Both open the record's Tax Calculation detail page, which
  // carries every follow-up action (invoice generation, view invoice).
  const getRowAction = (record) => {
    const open =
      record.source === "SNAPSHOT"
        ? () => {
          if (!record.original.snapshotId) {
            showStatusToast("Billing snapshot information is unavailable. Please refresh the billing data.", "error");
            return;
          }
          openSnapshotTax(record.original);
        }
        : () => openOccurrenceTax(record.original);

    if (record.stage === PIPELINE_STAGES.TAXABLE) {
      return { label: "Calculate Tax", emphasis: true, onClick: open };
    }
    return { label: "View", onClick: open };
  };

  return (
    <div className="w-full space-y-5 sm:space-y-6">
      {/* 1. Page Header */}
      <PageHeader
        icon={Receipt}
        title="Tax Calculation"
        subtitle="Calculate and review tax for T&M billing snapshots, milestone and recurring billing occurrences."
        actions={
          <Button
            variant="outline"
            size="small"
            onClick={() => loadPipeline(true)}
            loading={refreshing}
            loadingText="Refreshing…"
            className="border-slate-300 focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-1"
          >
            <RefreshCw className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
            Refresh
          </Button>
        }
      />

      {/* 2. Page sections */}
      <ARTabs
        label="Tax calculation sections"
        activeKey={view}
        onChange={setView}
        tabs={[
          {
            key: "records",
            icon: ListChecks,
            label: (
              <>
                Billing Records
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums ${
                    view === "records" ? "bg-[#0A0082] text-white" : "bg-slate-100 text-slate-600"
                  }`}
                >
                  {pipelineLoading ? "…" : summary.stageCounts?.ALL || 0}
                </span>
              </>
            ),
          },
          { key: "insights", label: "Insights", icon: BarChart3 },
        ]}
      />

      {view === "records" ? (
        <>
          {/* Stages + totals — the pipeline as a whole, so the cards do not
              move when the table below is filtered. */}
          <PipelineOverview
            summary={summary}
            loading={pipelineLoading}
            stage={stage}
            onStageChange={changeStage}
          />

          {/* Billing Tax Pipeline — one table for every billing type and stage */}
          <BillingTaxPipeline
            records={records}
            loading={pipelineLoading}
            stage={stage}
            onStageChange={changeStage}
            filters={filters}
            onFilterChange={changeFilter}
            onClearFilters={clearFilters}
            options={options}
            stageCounts={stageCounts}
            pagination={pagination}
            onPageChange={setCurrentPage}
            sortConfig={sortConfig}
            onRequestSort={requestSort}
            getRowAction={getRowAction}
          />
        </>
      ) : (
        <TaxInsights summary={summary} loading={pipelineLoading} />
      )}
    </div>
  );
}

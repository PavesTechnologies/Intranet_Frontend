import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  FolderKanban,
  FileText,
  Clock,
  XCircle,
  CheckCircle2,
  Eye,
  Pencil,
  ArrowRightCircle,
  Ban,
  Trash2,
  AlertTriangle,
  Plus,
  Layers,
  Building2,
  Wrench,
  ShieldCheck,
  ChevronRight,
  ChevronDown,
  BarChart3,
  CalendarClock,
} from "lucide-react";

import { PageCard, PageCardContent } from "../../../components/Cards/PageCard";
import ARKPIStatusTabs from "../components/common/ARKPIStatusTabs";
import SearchInput from "../../../components/filter/Searchbar";
import ARClearFiltersButton from "../components/common/ARClearFiltersButton";
import ARFilterSelect from "../components/common/ARFilterSelect";
import ARTable from "../components/common/ARTable";
import Pagination from "../../../components/Pagination/pagination";
import StatusBadge from "../../../components/status/statusbadge";
import ConfirmationModal from "../../../components/confirmation_modal/ConfirmationModal";
import { showStatusToast } from "../../../components/toastfy/toast";
import ActionMenu from "../components/common/ActionMenu";

import {
  getBillingConfigurationsPage,
  getBillingConfigurationOverviewStats,
  deactivateBillingConfiguration,
  deleteBillingConfiguration,
  getApiErrorMessage,
} from "../services/billingConfigService";
import { getBillingTypeDisplayName } from "../utils/billingType";

const INITIAL_FILTERS = { search: "" };
const PAGE_SIZE = 10;
const CREATE_PATH = "/account-receivable/project-billing-setup/workspace";

// The search box filters server-side, so a request per keystroke is avoided by
// waiting for a pause in typing.
const SEARCH_DEBOUNCE_MS = 350;

const TABLE_HEADERS = ["Client / Project", "Billing", "Source", "Approval", "Configuration", "Last Updated", "Actions"];
const TABLE_COLUMNS = ["clientProject", "billing", "source", "approvalStatus", "configurationStatus", "lastUpdated", "actions"];

// Columns the API can order by — the same keys the backend's sort whitelist
// accepts. "source" is not among them: it is derived client-side and has no
// column to sort on.
const SORTABLE_COLUMNS = ["clientProject", "billing", "approvalStatus", "configurationStatus", "lastUpdated"];

// Counts and filter options before the first stats response arrives, so the
// KPI tiles render their skeletons instead of reading undefined.
const EMPTY_STATS = {
  total: 0,
  DRAFT: 0,
  PENDING_APPROVAL: 0,
  APPROVED: 0,
  REJECTED: 0,
  ACTIVE: 0,
  INACTIVE: 0,
  EXPIRED: 0,
  enterprise: 0,
  standalone: 0,
  expenseBilling: 0,
  clients: 0,
  billingTypes: [],
  clientOptions: [],
  billingTypeOptions: [],
};

const TABLE_ALIGNMENTS = {
  clientProject: "left",
  billing: "left",
  source: "left",
  approvalStatus: "center",
  configurationStatus: "center",
  lastUpdated: "left",
  actions: "center",
};

const TABLE_HEADER_ALIGNMENTS = {
  clientProject: "left",
  billing: "left",
  source: "left",
  approvalStatus: "center",
  configurationStatus: "center",
  lastUpdated: "left",
  actions: "center",
};

// Paves palette — navy (#0A0082) and magenta (#B83280) brand accents, with
// semantic colours for each status so a segment reads the same everywhere.
const APPROVAL_SEGMENTS = [
  { key: "DRAFT", label: "Draft", icon: FileText, bar: "bg-slate-300", dot: "bg-slate-300", tint: "bg-slate-100 text-slate-600" },
  { key: "PENDING_APPROVAL", label: "Pending Approval", icon: Clock, bar: "bg-amber-400", dot: "bg-amber-400", tint: "bg-amber-50 text-amber-600" },
  { key: "APPROVED", label: "Approved", icon: CheckCircle2, bar: "bg-teal-500", dot: "bg-teal-500", tint: "bg-teal-50 text-teal-700" },
  { key: "REJECTED", label: "Rejected", icon: XCircle, bar: "bg-[#B83280]", dot: "bg-[#B83280]", tint: "bg-rose-50 text-rose-600" },
];

const CONFIG_SEGMENTS = [
  { key: "ACTIVE", label: "Active", icon: CheckCircle2, bar: "bg-emerald-500", dot: "bg-emerald-500", tint: "bg-emerald-50 text-emerald-700" },
  { key: "INACTIVE", label: "Inactive", icon: Ban, bar: "bg-slate-300", dot: "bg-slate-300", tint: "bg-slate-100 text-slate-600" },
  { key: "EXPIRED", label: "Expired", icon: AlertTriangle, bar: "bg-orange-400", dot: "bg-orange-400", tint: "bg-orange-50 text-orange-600" },
];

const INSIGHTS_PREF_KEY = "ar.billingOverview.showInsights";

// Collapsible-section state that survives reloads; collapsed by default.
function usePersistentToggle(storageKey, defaultValue = false) {
  const [open, setOpen] = useState(() => {
    try {
      const saved = window.localStorage.getItem(storageKey);
      return saved === null ? defaultValue : saved === "true";
    } catch {
      return defaultValue;
    }
  });
  const toggle = () =>
    setOpen((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(storageKey, String(next));
      } catch {
        /* storage unavailable — keep in-memory state only */
      }
      return next;
    });
  return [open, toggle];
}

const pct = (part, whole) => (whole > 0 ? Math.round((part / whole) * 100) : 0);

const getInitials = (name = "") =>
  String(name)
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0]?.toUpperCase())
    .join("") || "—";

/* ----------------------------- Small building blocks ----------------------------- */

function SegmentedBar({ segments, total, loading }) {
  if (loading) {
    return <div className="h-1.5 w-full animate-pulse rounded-full bg-slate-100" />;
  }
  return (
    <div className="flex h-1.5 w-full gap-px overflow-hidden rounded-full bg-slate-100" role="img" aria-label="Distribution">
      {total > 0 &&
        segments
          .filter((s) => s.value > 0)
          .map((s) => (
            <div
              key={s.key}
              className={`${s.bar} h-full transition-all duration-500 first:rounded-l-full last:rounded-r-full`}
              style={{ width: `${(s.value / total) * 100}%` }}
              title={`${s.label}: ${s.value} (${pct(s.value, total)}%)`}
            />
          ))}
    </div>
  );
}

function StatusRow({ segment, total, active, loading, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      title={`Filter by ${segment.label}`}
      className={`flex w-full items-center gap-2 rounded-md px-2 py-1 text-left text-xs transition focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0A0082]/30 ${
        active ? "bg-white text-[#0A0082] shadow-sm" : "text-slate-600 hover:bg-white"
      }`}
    >
      <span className={`h-2 w-2 shrink-0 rounded-full ${segment.dot}`} />
      <span className="min-w-0 flex-1 truncate">{segment.label}</span>
      <span className="tabular-nums text-slate-400">{loading ? "" : `${pct(segment.value, total)}%`}</span>
      <span className="w-6 text-right font-semibold tabular-nums text-slate-800">{loading ? "…" : segment.value}</span>
    </button>
  );
}

function InsightCard({ title, children, className = "" }) {
  return (
    <div className={`rounded-lg border border-slate-200 bg-slate-50/70 p-3 ${className}`}>
      <h3 className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-slate-500">{title}</h3>
      {children}
    </div>
  );
}

// Neutral-first tones: a tinted icon tile plus a thin left accent.
const TILE_TONES = {
  navy: { icon: "bg-[#0A0082]/10 text-[#0A0082]", accent: "bg-[#0A0082]" },
  amber: { icon: "bg-amber-100 text-amber-700", accent: "bg-amber-400" },
  emerald: { icon: "bg-emerald-100 text-emerald-700", accent: "bg-emerald-500" },
  magenta: { icon: "bg-[#B83280]/10 text-[#B83280]", accent: "bg-[#B83280]" },
};

function SummaryTile({ label, value, hint, icon: Icon, tone = "navy", active, loading, onClick }) {
  const t = TILE_TONES[tone] || TILE_TONES.navy;
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      title={hint}
      className={`relative flex w-full items-center gap-3 overflow-hidden rounded-lg border bg-white py-2.5 pl-4 pr-3 text-left transition-all hover:shadow-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0A0082]/30 ${
        active ? "border-[#0A0082]/50 ring-1 ring-[#0A0082]/15" : "border-slate-200 hover:border-slate-300"
      }`}
    >
      <span className={`absolute inset-y-0 left-0 w-[3px] ${t.accent}`} />
      <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${t.icon}`}>
        <Icon className="h-4 w-4" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline justify-between gap-2">
          <span className="truncate text-xs font-semibold text-slate-600">{label}</span>
          <span className="text-lg font-bold leading-none tabular-nums text-slate-900">
            {loading ? <span className="inline-block h-4 w-6 animate-pulse rounded bg-slate-100 align-middle" /> : value}
          </span>
        </span>
        <span className="mt-0.5 block truncate text-[11px] text-slate-400">{loading ? " " : hint}</span>
      </span>
    </button>
  );
}

function SourceChip({ setupMode, source }) {
  const standalone = setupMode === "STANDALONE";
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
        standalone ? "bg-[#B83280]/10 text-[#B83280]" : "bg-[#0A0082]/[0.07] text-[#0A0082]"
      }`}
    >
      {standalone ? <Layers className="h-3 w-3" /> : <Building2 className="h-3 w-3" />}
      {source || (standalone ? "Standalone" : "Enterprise")}
    </span>
  );
}

/* ----------------------------------- Page ----------------------------------- */

export default function Overview() {
  const navigate = useNavigate();

  const [configs, setConfigs] = useState([]);
  const [pagination, setPagination] = useState({
    page: 1,
    size: PAGE_SIZE,
    totalElements: 0,
    totalPages: 1,
  });
  const [stats, setStats] = useState(EMPTY_STATS);
  const [loading, setLoading] = useState(true);
  const [statsLoading, setStatsLoading] = useState(true);
  const [filters, setFilters] = useState(INITIAL_FILTERS);
  // The search text the API has actually been asked for, which lags the input
  // by SEARCH_DEBOUNCE_MS.
  const [appliedSearch, setAppliedSearch] = useState("");
  const [approvalStatusFilter, setApprovalStatusFilter] = useState("ALL");
  const [configStatusFilter, setConfigStatusFilter] = useState("ALL");
  const [clientFilter, setClientFilter] = useState("ALL");
  const [billingTypeFilter, setBillingTypeFilter] = useState("ALL");
  const [sortConfig, setSortConfig] = useState({ key: null, direction: "desc" });
  const [currentPage, setCurrentPage] = useState(1);
  const [deactivateTarget, setDeactivateTarget] = useState(null);
  const [deactivateLoading, setDeactivateLoading] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleteLoading, setDeleteLoading] = useState(false);
  const [showInsights, toggleInsights] = usePersistentToggle(INSIGHTS_PREF_KEY);

  /* ------------------------------- Data loading ------------------------------- */

  // Only the newest request may write to state: filters change faster than the
  // network answers, and an earlier response landing last would show rows that
  // do not match the filters on screen.
  const requestIdRef = useRef(0);

  const loadConfigurations = useCallback(async () => {
    const requestId = ++requestIdRef.current;
    setLoading(true);
    try {
      const result = await getBillingConfigurationsPage({
        page: currentPage,
        size: PAGE_SIZE,
        approvalStatus: approvalStatusFilter,
        billingStatus: configStatusFilter,
        clientId: clientFilter,
        billingTypeId: billingTypeFilter,
        search: appliedSearch,
        sortKey: sortConfig.key,
        direction: sortConfig.direction,
      });
      if (requestId !== requestIdRef.current) return;
      setConfigs(result.configurations);
      setPagination(result.pagination);
    } catch (error) {
      if (requestId !== requestIdRef.current) return;
      setConfigs([]);
      showStatusToast(getApiErrorMessage(error, "Failed to load billing configurations."), "error");
    } finally {
      if (requestId === requestIdRef.current) setLoading(false);
    }
  }, [
    currentPage,
    approvalStatusFilter,
    configStatusFilter,
    clientFilter,
    billingTypeFilter,
    appliedSearch,
    sortConfig,
  ]);

  // The KPI tiles, the status tabs and the two dropdowns cover every
  // configuration, not the page on screen, so they come from their own endpoint
  // and only need reloading when a configuration actually changes.
  const loadStats = useCallback(async () => {
    setStatsLoading(true);
    try {
      setStats(await getBillingConfigurationOverviewStats());
    } catch (error) {
      showStatusToast(getApiErrorMessage(error, "Failed to load billing configuration overview."), "error");
    } finally {
      setStatsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadConfigurations();
  }, [loadConfigurations]);

  useEffect(() => {
    loadStats();
  }, [loadStats]);

  // Typing filters server-side: wait for a pause, then apply and return to the
  // first page (the old page number means nothing against a new result set).
  useEffect(() => {
    const search = filters.search.trim();
    if (search === appliedSearch) return undefined;
    const timer = setTimeout(() => {
      setAppliedSearch(search);
      setCurrentPage(1);
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [filters.search, appliedSearch]);

  const refreshAfterChange = async () => {
    await Promise.all([loadConfigurations(), loadStats()]);
  };

  /* ------------------------------- Derived stats ------------------------------- */

  const approvalSegments = APPROVAL_SEGMENTS.map((s) => ({ ...s, value: stats[s.key] }));
  const configSegments = CONFIG_SEGMENTS.map((s) => ({ ...s, value: stats[s.key] }));
  const awaitingCount = stats.DRAFT + stats.PENDING_APPROVAL;
  const attentionCount = stats.REJECTED + stats.EXPIRED;
  const hasFilters =
    approvalStatusFilter !== "ALL" ||
    configStatusFilter !== "ALL" ||
    clientFilter !== "ALL" ||
    billingTypeFilter !== "ALL" ||
    Boolean(filters.search);

  /* --------------------------------- Filtering --------------------------------- */

  const handleSearchInputChange = (event) => {
    const nextSearch = event.target.value;
    setFilters((prev) => (prev.search === nextSearch ? prev : { ...prev, search: nextSearch }));
    // The page reset happens with the debounced search below, not here: resetting
    // on every keystroke would refetch the old search at page 1 first.
  };

  const handleKpiClick = (key) => {
    if (key === "TOTAL") {
      setApprovalStatusFilter("ALL");
      setConfigStatusFilter("ALL");
    } else if (key === "ACTIVE" || key === "INACTIVE" || key === "EXPIRED") {
      setConfigStatusFilter((prev) => (prev === key ? "ALL" : key));
      setApprovalStatusFilter("ALL");
    } else {
      setApprovalStatusFilter((prev) => (prev === key ? "ALL" : key));
      setConfigStatusFilter("ALL");
    }
    setCurrentPage(1);
  };

  const handleResetFilters = () => {
    setFilters(INITIAL_FILTERS);
    setAppliedSearch("");
    setApprovalStatusFilter("ALL");
    setConfigStatusFilter("ALL");
    setClientFilter("ALL");
    setBillingTypeFilter("ALL");
    setCurrentPage(1);
  };

  // Every configuration's client / billing type, not just this page's — the
  // dropdowns must offer values the current page does not contain.
  const clientOptions = stats.clientOptions;
  const billingTypeOptions = stats.billingTypeOptions;

  const handleClientFilterChange = (value) => {
    setClientFilter(value);
    setCurrentPage(1);
  };

  const handleBillingTypeFilterChange = (value) => {
    setBillingTypeFilter(value);
    setCurrentPage(1);
  };

  // Clicking a column cycles ascending → descending → the page's default order
  // (most recently updated first), matching useTableSort's behaviour on the
  // other AR list pages. The ordering itself happens in SQL.
  const requestSort = (key) => {
    setSortConfig((prev) => {
      if (prev.key !== key) return { key, direction: "asc" };
      if (prev.direction === "asc") return { key, direction: "desc" };
      return { key: null, direction: "desc" };
    });
    setCurrentPage(1);
  };

  const totalPages = pagination.totalPages;

  // A page that no longer exists — the last row on it was deleted, or a filter
  // narrowed the result set while the pager sat past the end.
  useEffect(() => {
    if (currentPage > totalPages) setCurrentPage(totalPages);
  }, [currentPage, totalPages]);

  // The rows the server returned for this page; no client-side slicing.
  const paginatedConfigs = configs;

  /* ---------------------------------- Actions ---------------------------------- */

  const handleView = (config) => {
    navigate(`/account-receivable/project-billing-setup/configurations/${config.id}?mode=view`);
  };

  const handleEdit = (config) => {
    navigate(`/account-receivable/project-billing-setup/configurations/${config.id}?mode=edit`);
  };

  const handleContinueDraft = (config) => {
    navigate(`/account-receivable/project-billing-setup/configurations/${config.id}`);
  };

  const handleConfirmDeactivate = async () => {
    setDeactivateLoading(true);
    try {
      await deactivateBillingConfiguration(deactivateTarget.id);
      // The status counts moved too, so the tiles and tabs reload with the page.
      await refreshAfterChange();
      showStatusToast("Billing configuration deactivated.", "success");
      setDeactivateTarget(null);
    } catch (error) {
      showStatusToast(getApiErrorMessage(error, "Failed to deactivate billing configuration."), "error");
    } finally {
      setDeactivateLoading(false);
    }
  };

  const handleConfirmDelete = async () => {
    setDeleteLoading(true);
    try {
      await deleteBillingConfiguration(deleteTarget.id);
      await refreshAfterChange();
      showStatusToast("Draft billing configuration deleted.", "success");
      setDeleteTarget(null);
    } catch (error) {
      showStatusToast(getApiErrorMessage(error, "Failed to delete draft billing configuration."), "error");
    } finally {
      setDeleteLoading(false);
    }
  };

  const closeDeleteModal = () => {
    if (!deleteLoading) setDeleteTarget(null);
  };

  const closeDeactivateModal = () => {
    if (!deactivateLoading) setDeactivateTarget(null);
  };

  const buildActionItems = (config) => [
    { label: "View", icon: <Eye className="h-4 w-4" />, onClick: () => handleView(config) },
    {
      label: "Continue Draft",
      icon: <ArrowRightCircle className="h-4 w-4" />,
      hidden: config.approvalStatus !== "DRAFT",
      onClick: () => handleContinueDraft(config),
    },
    {
      label: "Edit",
      icon: <Pencil className="h-4 w-4 text-gray-600" />,
      // Hidden for three cases, each for its own reason:
      //  - DRAFT: "Continue Draft" above is the edit path for those.
      //  - REJECTED (active or inactive): a rejected configuration is a
      //    closed decision, not a work-in-progress to amend.
      //  - APPROVED + INACTIVE: deactivated billing is history; editing
      //    it would silently change a configuration no longer in use.
      hidden:
        config.approvalStatus === "DRAFT" ||
        config.approvalStatus === "REJECTED" ||
        (config.approvalStatus === "APPROVED" && config.billingStatus === "INACTIVE"),
      onClick: () => handleEdit(config),
    },
    {
      label: "Deactivate",
      icon: <Ban className="h-4 w-4" />,
      hidden: !(config.approvalStatus === "APPROVED" && config.billingStatus === "ACTIVE"),
      // Shown but disabled, not hidden, once the client has been invoiced from
      // this setup: the action belongs on an approved + active row, and the
      // reason it is closed is worth saying. The backend refuses it either way
      // (BillingConfigurationServiceImpl.deactivateBillingConfiguration) - this
      // is so the user is told before clicking rather than by an error.
      disabled: Boolean(config.invoiceSentToClient),
      title: config.invoiceSentToClient
        ? "An invoice raised from this billing setup has already been sent to the client, so it can no longer be deactivated."
        : undefined,
      danger: true,
      onClick: () => setDeactivateTarget(config),
    },
    {
      label: "Delete",
      icon: <Trash2 className="h-4 w-4" />,
      hidden: config.approvalStatus !== "DRAFT",
      danger: true,
      onClick: () => setDeleteTarget(config),
    },
  ];

  const tableRows = useMemo(
    () =>
      paginatedConfigs.map((config) => ({
        clientProject: (
          <div className="flex min-w-[220px] items-center gap-3 text-left">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#0A0082]/[0.07] text-xs font-bold text-[#0A0082]">
              {getInitials(config.client)}
            </span>
            <div className="min-w-0">
              <div className="truncate font-semibold text-slate-900" title={config.projectName}>
                {config.projectName || "—"}
              </div>
              <div className="truncate text-xs text-slate-500">
                {config.client || "—"}
                {config.projectCode && <span className="text-slate-400"> · {config.projectCode}</span>}
              </div>
            </div>
          </div>
        ),
        billing: (
          <div className="min-w-[140px] text-left">
            <div className="font-medium text-slate-800">{getBillingTypeDisplayName(config.billingType) || "—"}</div>
            <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
              {config.billingFrequency && (
                <span className="inline-flex items-center gap-1">
                  <CalendarClock className="h-3 w-3" />
                  {config.billingFrequency}
                </span>
              )}
              {config.toolBillingEnabled && (
                <span className="inline-flex items-center gap-1 rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700">
                  <Wrench className="h-3 w-3" /> Tools
                </span>
              )}
            </div>
          </div>
        ),
        source: (
          <div className="text-left">
            <SourceChip setupMode={config.setupMode} source={config.source} />
          </div>
        ),
        approvalStatus: (
          <div className="flex items-center justify-center">
            <StatusBadge label={config.approvalStatusLabel || config.approvalStatus || "Draft"} size="sm" />
          </div>
        ),
        configurationStatus: (
          <div className="flex items-center justify-center">
            <StatusBadge label={config.billingStatusLabel || config.billingStatus || "Inactive"} size="sm" />
          </div>
        ),
        lastUpdated: (
          <div className="min-w-[110px] text-left">
            <div className="text-sm text-slate-700">{config.lastUpdated || "—"}</div>
            {config.updatedBy && <div className="truncate text-xs text-slate-400">by {config.updatedBy}</div>}
          </div>
        ),
        actions: (
          <div className="flex items-center justify-center">
            <ActionMenu items={buildActionItems(config)} />
          </div>
        ),
      })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [paginatedConfigs]
  );

  const statusTabs = [
    {
      key: "TOTAL",
      label: "All",
      value: stats.total,
      active: approvalStatusFilter === "ALL" && configStatusFilter === "ALL",
      onClick: () => handleKpiClick("TOTAL"),
    },
    ...[...approvalSegments, ...configSegments].map((s) => ({
      key: s.key,
      label: s.label,
      value: s.value,
      active: approvalStatusFilter === s.key || configStatusFilter === s.key,
      onClick: () => handleKpiClick(s.key),
    })),
  ];

  const maxTypeCount = stats.billingTypes[0]?.count || 1;

  return (
    <div className="w-full space-y-5 sm:space-y-6">
      {/* 1. Page header — light, Paves navy accents */}
      <section className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white px-4 py-4 shadow-sm sm:flex-row sm:items-center sm:justify-between sm:px-5">
        <div className="flex min-w-0 items-center gap-3">
          <span className="hidden h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#0A0082] text-white shadow-sm sm:flex">
            <FolderKanban className="h-5 w-5" />
          </span>
          <div className="min-w-0">
          <h1 className="text-xl font-bold tracking-tight text-slate-900">Project Billing Setup</h1>
          <p className="mt-0.5 text-sm text-slate-500">
            Billing configuration across enterprise and standalone projects
            {!statsLoading && stats.clients > 0 && (
              <span className="text-slate-400"> · {stats.clients} client{stats.clients === 1 ? "" : "s"}</span>
            )}
          </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={() => navigate(CREATE_PATH)}
            className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-[#0A0082] px-4 text-sm font-semibold text-white shadow-sm transition hover:bg-[#080066]"
          >
            <Plus className="h-4 w-4" /> Create Billing Setup
          </button>
        </div>
      </section>

      {/* 2. Headline KPIs */}
      <section className="grid grid-cols-1 gap-2.5 min-[480px]:grid-cols-2 lg:grid-cols-4">
        <SummaryTile
          label="Total Configurations"
          value={stats.total}
          hint={`${stats.enterprise} enterprise · ${stats.standalone} standalone`}
          icon={FolderKanban}
          active={!hasFilters}
          loading={statsLoading}
          onClick={() => handleKpiClick("TOTAL")}
        />
        <SummaryTile
          label="Awaiting Action"
          value={awaitingCount}
          hint={`${stats.DRAFT} draft · ${stats.PENDING_APPROVAL} pending approval`}
          icon={Clock}
          tone="amber"
          active={approvalStatusFilter === "PENDING_APPROVAL"}
          loading={statsLoading}
          onClick={() => handleKpiClick("PENDING_APPROVAL")}
        />
        <SummaryTile
          label="Live Billing"
          value={stats.ACTIVE}
          hint={`${pct(stats.ACTIVE, stats.APPROVED)}% of approved setups are active`}
          icon={ShieldCheck}
          tone="emerald"
          active={configStatusFilter === "ACTIVE"}
          loading={statsLoading}
          onClick={() => handleKpiClick("ACTIVE")}
        />
        <SummaryTile
          label="Needs Attention"
          value={attentionCount}
          hint={`${stats.REJECTED} rejected · ${stats.EXPIRED} expired`}
          icon={AlertTriangle}
          tone="magenta"
          active={approvalStatusFilter === "REJECTED" || configStatusFilter === "EXPIRED"}
          loading={statsLoading}
          onClick={() => handleKpiClick(stats.REJECTED > 0 || stats.EXPIRED === 0 ? "REJECTED" : "EXPIRED")}
        />
      </section>

      {/* 3. Draft notice — subtle, only when there's something to act on */}
      {!statsLoading && stats.DRAFT > 0 && (
        <div className="relative flex flex-col gap-2 overflow-hidden rounded-xl border border-slate-200 bg-white py-3 pl-5 pr-4 shadow-sm sm:flex-row sm:items-center sm:justify-between">
          <span className="absolute inset-y-0 left-0 w-1 bg-amber-400" />
          <p className="flex items-center gap-2.5 text-sm text-slate-600">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-amber-100 text-amber-700">
              <FileText className="h-4 w-4" />
            </span>
            <span>
              <span className="font-semibold text-slate-800">
                {stats.DRAFT} billing {stats.DRAFT === 1 ? "setup is" : "setups are"} still in draft
              </span>
              <span className="hidden text-slate-500 md:inline"> — they won't be invoiced until submitted and approved.</span>
            </span>
          </p>
          <button
            type="button"
            onClick={() => handleKpiClick("DRAFT")}
            className="inline-flex shrink-0 items-center gap-1 self-start rounded-lg border border-[#0A0082]/20 px-3 py-1.5 text-xs font-semibold text-[#0A0082] transition hover:bg-[#0A0082] hover:text-white sm:self-auto"
          >
            Review drafts <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* 4. Insights — compact, collapsible, secondary */}
      <section className="rounded-xl border border-slate-200 bg-white shadow-sm">
        <button
          type="button"
          onClick={toggleInsights}
          aria-expanded={showInsights}
          className="flex w-full items-center justify-between gap-3 rounded-xl px-4 py-2.5 text-left transition hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0A0082]/30"
        >
          <span className="flex min-w-0 items-center gap-2">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#0A0082]/10 text-[#0A0082]">
              <BarChart3 className="h-4 w-4" />
            </span>
            <span className="text-sm font-semibold text-slate-800">Insights</span>
            {!showInsights && !statsLoading && stats.total > 0 && (
              <span className="hidden truncate text-xs text-slate-400 sm:inline">
                · {pct(stats.APPROVED, stats.total)}% approved · {stats.ACTIVE} live
                {stats.billingTypes[0] && ` · mostly ${stats.billingTypes[0].name}`}
              </span>
            )}
          </span>
          <span className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-slate-500">
            {showInsights ? "Hide" : "Show"}
            <ChevronDown className={`h-3.5 w-3.5 transition-transform ${showInsights ? "rotate-180" : ""}`} />
          </span>
        </button>

        {showInsights && (
          <div className="grid grid-cols-1 gap-3 border-t border-slate-100 p-3 sm:grid-cols-2 lg:grid-cols-3">
            <InsightCard title="Approval pipeline">
              <SegmentedBar segments={approvalSegments} total={stats.total} loading={statsLoading} />
              <div className="mt-2 space-y-0.5">
                {approvalSegments.map((s) => (
                  <StatusRow
                    key={s.key}
                    segment={s}
                    total={stats.total}
                    loading={statsLoading}
                    active={approvalStatusFilter === s.key}
                    onClick={() => handleKpiClick(s.key)}
                  />
                ))}
              </div>
            </InsightCard>

            <InsightCard title="Configuration health">
              <SegmentedBar segments={configSegments} total={stats.total} loading={statsLoading} />
              <div className="mt-2 space-y-0.5">
                {configSegments.map((s) => (
                  <StatusRow
                    key={s.key}
                    segment={s}
                    total={stats.total}
                    loading={statsLoading}
                    active={configStatusFilter === s.key}
                    onClick={() => handleKpiClick(s.key)}
                  />
                ))}
              </div>
            </InsightCard>

            <InsightCard title="Billing mix" className="sm:col-span-2 lg:col-span-1">
              {loading ? (
                <div className="space-y-2">
                  {[0, 1, 2].map((i) => (
                    <div key={i} className="h-4 animate-pulse rounded bg-slate-100" />
                  ))}
                </div>
              ) : stats.billingTypes.length === 0 ? (
                <p className="text-xs text-slate-500">No billing types configured yet.</p>
              ) : (
                <ul className="space-y-2">
                  {stats.billingTypes.slice(0, 4).map((t) => (
                    <li key={t.name}>
                      <div className="mb-0.5 flex items-center justify-between gap-2 text-xs">
                        <span className="truncate text-slate-600" title={t.name}>
                          {t.name}
                        </span>
                        <span className="shrink-0 tabular-nums text-slate-500">
                          <span className="font-semibold text-slate-800">{t.count}</span> · {pct(t.count, stats.total)}%
                        </span>
                      </div>
                      <div className="h-1 w-full overflow-hidden rounded-full bg-slate-100">
                        <div
                          className="h-full rounded-full bg-[#0A0082]/70 transition-all duration-500"
                          style={{ width: `${(t.count / maxTypeCount) * 100}%` }}
                        />
                      </div>
                    </li>
                  ))}
                  {stats.billingTypes.length > 4 && (
                    <li className="text-[11px] text-slate-400">+{stats.billingTypes.length - 4} more</li>
                  )}
                </ul>
              )}
              <p className="mt-3 border-t border-slate-100 pt-2 text-[11px] text-slate-500">
                <span className="font-semibold text-slate-700">{stats.enterprise}</span> enterprise ·{" "}
                <span className="font-semibold text-slate-700">{stats.standalone}</span> standalone ·{" "}
                <span className="font-semibold text-slate-700">{stats.expenseBilling}</span> expense billing
              </p>
            </InsightCard>
          </div>
        )}
      </section>

      {/* 5. Billing configurations */}
      <PageCard>
        <PageCardContent className="space-y-4 p-4 sm:p-5">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Billing configurations</h2>
              <p className="mt-0.5 text-xs text-slate-500">
                {loading
                  ? "Loading configurations…"
                  : hasFilters
                  ? `Showing ${configs.length} of ${pagination.totalElements} matching configuration${
                      pagination.totalElements === 1 ? "" : "s"
                    }`
                  : `Showing ${configs.length} of ${pagination.totalElements} configuration${
                      pagination.totalElements === 1 ? "" : "s"
                    }`}
              </p>
            </div>

            <div className="flex w-full flex-wrap items-center justify-end gap-2 lg:w-auto lg:flex-nowrap">
              <ARFilterSelect
                label="Client"
                value={clientFilter}
                onChange={handleClientFilterChange}
                options={clientOptions}
              />
              <ARFilterSelect
                label="Billing type"
                value={billingTypeFilter}
                onChange={handleBillingTypeFilterChange}
                options={billingTypeOptions}
              />
              <div className="min-w-[220px] flex-1 lg:w-[300px] lg:flex-none">
                <SearchInput
                  value={filters.search}
                  onChange={handleSearchInputChange}
                  placeholder="Search by project, code or client..."
                />
              </div>
              {hasFilters && (
                <ARClearFiltersButton onClick={handleResetFilters} title="Clear all search, client, billing type and status filters" />
              )}
            </div>
          </div>

          <ARKPIStatusTabs label="Filter billing configurations by status" loading={statsLoading} items={statusTabs} />

          {!loading && configs.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 py-12 text-center">
              <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-[#0A0082]/[0.06]">
                <FileText className="h-6 w-6 text-[#0A0082]" />
              </div>
              <h3 className="mb-1 text-sm font-semibold text-slate-900">No billing configurations found</h3>
              <p className="mb-4 max-w-sm text-xs text-slate-500">
                {hasFilters
                  ? "Nothing matches the current search or filters."
                  : "Set up billing for a project to start generating invoices."}
              </p>
              {hasFilters ? (
                <button
                  type="button"
                  onClick={handleResetFilters}
                  className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Clear filters
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => navigate(CREATE_PATH)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#0A0082] px-3 py-2 text-xs font-semibold text-white hover:bg-[#080066]"
                >
                  <Plus className="h-3.5 w-3.5" /> Create Billing Setup
                </button>
              )}
            </div>
          ) : (
            <>
              {/* Desktop / tablet: table */}
              <div className="hidden md:block">
                <ARTable
                  headers={TABLE_HEADERS}
                  columns={TABLE_COLUMNS}
                  rows={tableRows}
                  alignments={TABLE_ALIGNMENTS}
                  headerAlignments={TABLE_HEADER_ALIGNMENTS}
                  sortableColumns={SORTABLE_COLUMNS}
                  sortConfig={sortConfig}
                  onSort={requestSort}
                  loading={loading}
                />
              </div>

              {/* Mobile: cards */}
              <ul className="space-y-3 md:hidden">
                {loading
                  ? [0, 1, 2].map((i) => <li key={i} className="h-32 animate-pulse rounded-xl bg-slate-100" />)
                  : paginatedConfigs.map((config) => (
                      <li key={config.id} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                        <div className="flex items-start gap-3">
                          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#0A0082]/[0.07] text-xs font-bold text-[#0A0082]">
                            {getInitials(config.client)}
                          </span>
                          <div className="min-w-0 flex-1">
                            <p className="truncate font-semibold text-slate-900">{config.projectName || "—"}</p>
                            <p className="truncate text-xs text-slate-500">
                              {config.client || "—"}
                              {config.projectCode && ` · ${config.projectCode}`}
                            </p>
                          </div>
                          <ActionMenu items={buildActionItems(config)} />
                        </div>

                        <div className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2 text-xs">
                          <div>
                            <p className="text-slate-400">Billing type</p>
                            <p className="font-medium text-slate-800">
                              {getBillingTypeDisplayName(config.billingType) || "—"}
                            </p>
                          </div>
                          <div>
                            <p className="text-slate-400">Frequency</p>
                            <p className="font-medium text-slate-800">{config.billingFrequency || "—"}</p>
                          </div>
                          <div>
                            <p className="text-slate-400">Last updated</p>
                            <p className="font-medium text-slate-800">{config.lastUpdated || "—"}</p>
                          </div>
                          <div>
                            <p className="mb-0.5 text-slate-400">Source</p>
                            <SourceChip setupMode={config.setupMode} source={config.source} />
                          </div>
                        </div>

                        <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
                          <StatusBadge label={config.approvalStatusLabel || config.approvalStatus || "Draft"} size="sm" />
                          <StatusBadge label={config.billingStatusLabel || config.billingStatus || "Inactive"} size="sm" />
                          {config.toolBillingEnabled && (
                            <span className="inline-flex items-center gap-1 rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700">
                              <Wrench className="h-3 w-3" /> Tools
                            </span>
                          )}
                        </div>
                      </li>
                    ))}
              </ul>

              <Pagination
                currentPage={currentPage}
                totalPages={totalPages}
                onPrevious={() => setCurrentPage((page) => Math.max(page - 1, 1))}
                onNext={() => setCurrentPage((page) => Math.min(page + 1, totalPages))}
              />
            </>
          )}
        </PageCardContent>
      </PageCard>

      {/* Deactivation Modal */}
      <ConfirmationModal
        isOpen={Boolean(deactivateTarget)}
        title="Deactivate Billing Configuration"
        message={
          deactivateTarget
            ? `Are you sure you want to deactivate the billing setup for ${deactivateTarget.projectName}? Invoice generation will stop until it is reactivated.`
            : ""
        }
        confirmText="Deactivate"
        variant="danger"
        isLoading={deactivateLoading}
        onCancel={closeDeactivateModal}
        onConfirm={handleConfirmDeactivate}
      />

      {/* Delete Draft Modal */}
      <ConfirmationModal
        isOpen={Boolean(deleteTarget)}
        title="Delete Draft Billing Configuration"
        message={
          deleteTarget
            ? `Are you sure you want to permanently delete the draft billing setup for ${deleteTarget.projectName}? This action cannot be undone.`
            : ""
        }
        confirmText="Delete"
        variant="danger"
        isLoading={deleteLoading}
        onCancel={closeDeleteModal}
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
}

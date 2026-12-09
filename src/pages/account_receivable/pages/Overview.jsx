import { useEffect, useMemo, useState } from "react";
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
  Activity,
  ChevronRight,
  ChevronDown,
  BarChart3,
  CalendarClock,
  Receipt,
  RefreshCw,
} from "lucide-react";

import { PageCard, PageCardContent } from "../../../components/Cards/PageCard";
import ARKPIStatusTabs from "../components/common/ARKPIStatusTabs";
import SearchInput from "../../../components/filter/Searchbar";
import ARClearFiltersButton from "../components/common/ARClearFiltersButton";
import ARTable from "../components/common/ARTable";
import Pagination from "../../../components/Pagination/pagination";
import StatusBadge from "../../../components/status/statusbadge";
import ConfirmationModal from "../../../components/confirmation_modal/ConfirmationModal";
import { showStatusToast } from "../../../components/toastfy/toast";
import ActionMenu from "../components/common/ActionMenu";

import {
  fetchBillingConfigurations,
  deactivateBillingConfiguration,
  deleteBillingConfiguration,
  getApiErrorMessage,
} from "../services/billingConfigService";
import { getBillingTypeDisplayName } from "../utils/billingType";

const INITIAL_FILTERS = { search: "" };
const PAGE_SIZE = 6;
const CREATE_PATH = "/account-receivable/project-billing-setup/workspace";

const TABLE_HEADERS = ["Client / Project", "Billing", "Source", "Approval", "Configuration", "Last Updated", "Actions"];
const TABLE_COLUMNS = ["clientProject", "billing", "source", "approvalStatus", "configurationStatus", "lastUpdated", "actions"];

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
  { key: "DRAFT", label: "Draft", icon: FileText, bar: "bg-slate-400", dot: "bg-slate-400", tint: "bg-slate-100 text-slate-600" },
  { key: "PENDING_APPROVAL", label: "Pending Approval", icon: Clock, bar: "bg-amber-500", dot: "bg-amber-500", tint: "bg-amber-50 text-amber-600" },
  { key: "APPROVED", label: "Approved", icon: CheckCircle2, bar: "bg-teal-600", dot: "bg-teal-600", tint: "bg-teal-50 text-teal-700" },
  { key: "REJECTED", label: "Rejected", icon: XCircle, bar: "bg-rose-600", dot: "bg-rose-600", tint: "bg-rose-50 text-rose-600" },
];

const CONFIG_SEGMENTS = [
  { key: "ACTIVE", label: "Active", icon: CheckCircle2, bar: "bg-emerald-600", dot: "bg-emerald-600", tint: "bg-emerald-50 text-emerald-700" },
  { key: "INACTIVE", label: "Inactive", icon: Ban, bar: "bg-slate-500", dot: "bg-slate-500", tint: "bg-slate-100 text-slate-600" },
  { key: "EXPIRED", label: "Expired", icon: AlertTriangle, bar: "bg-orange-600", dot: "bg-orange-600", tint: "bg-orange-50 text-orange-600" },
];

const INSIGHTS_PREF_KEY = "ar.billingOverview.showInsights";
const HERO_PREF_KEY = "ar.billingOverview.showHeroFacts";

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
    return <div className="h-2.5 w-full animate-pulse rounded-full bg-slate-100" />;
  }
  return (
    <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-slate-100" role="img" aria-label="Distribution">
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
  const Icon = segment.icon;
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`group flex w-full items-center gap-3 rounded-lg border px-3 py-2.5 text-left transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0A0082]/40 ${
        active
          ? "border-[#0A0082]/30 bg-[#0A0082]/[0.04] shadow-sm"
          : "border-transparent hover:border-slate-200 hover:bg-slate-50"
      }`}
    >
      <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${segment.tint}`}>
        <Icon className="h-4 w-4" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium text-slate-700">{segment.label}</span>
        <span className="block text-[11px] text-slate-400">{loading ? "…" : `${pct(segment.value, total)}% of total`}</span>
      </span>
      <span className="text-lg font-bold tabular-nums text-slate-900">{loading ? "…" : segment.value}</span>
      <ChevronRight
        className={`h-4 w-4 shrink-0 transition-transform ${
          active ? "text-[#0A0082]" : "text-slate-300 group-hover:translate-x-0.5 group-hover:text-slate-500"
        }`}
      />
    </button>
  );
}

function InsightCard({ title, subtitle, icon: Icon, children, className = "" }) {
  return (
    <div className={`flex h-full flex-col rounded-xl border border-slate-100 bg-slate-50/40 p-4 ${className}`}>
      <div className="mb-4 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
          {subtitle && <p className="mt-0.5 text-xs text-slate-500">{subtitle}</p>}
        </div>
        {Icon && (
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#0A0082]/[0.06] text-[#0A0082]">
            <Icon className="h-4 w-4" />
          </span>
        )}
      </div>
      <div className="flex-1">{children}</div>
    </div>
  );
}

function SummaryTile({ label, value, hint, icon: Icon, accent, active, loading, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`group relative flex w-full flex-col overflow-hidden rounded-2xl border bg-white p-4 text-left shadow-sm transition-all hover:-translate-y-0.5 hover:shadow-md focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0A0082]/40 sm:p-5 ${
        active ? "border-[#0A0082] ring-1 ring-[#0A0082]/20" : "border-slate-200"
      }`}
    >
      <span className={`absolute inset-x-0 top-0 h-1 ${accent.bar}`} />
      <div className="flex items-start justify-between gap-3">
        <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</span>
        <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${accent.icon}`}>
          <Icon className="h-5 w-5" />
        </span>
      </div>
      <span className="mt-1 text-3xl font-bold tabular-nums tracking-tight text-slate-900">
        {loading ? <span className="inline-block h-8 w-12 animate-pulse rounded bg-slate-100" /> : value}
      </span>
      <span className="mt-1 line-clamp-1 text-xs text-slate-500">{loading ? " " : hint}</span>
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
  const [loading, setLoading] = useState(true);
  const [filters, setFilters] = useState(INITIAL_FILTERS);
  const [approvalStatusFilter, setApprovalStatusFilter] = useState("ALL");
  const [configStatusFilter, setConfigStatusFilter] = useState("ALL");
  const [currentPage, setCurrentPage] = useState(1);
  const [deactivateTarget, setDeactivateTarget] = useState(null);
  const [deactivateLoading, setDeactivateLoading] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleteLoading, setDeleteLoading] = useState(false);
  const [showInsights, toggleInsights] = usePersistentToggle(INSIGHTS_PREF_KEY);
  const [showHeroFacts, toggleHeroFacts] = usePersistentToggle(HERO_PREF_KEY);

  // Stats are derived from the same list, so one request feeds the whole page.
  const loadConfigurations = async () => {
    setLoading(true);
    try {
      const configsResult = await fetchBillingConfigurations();
      setConfigs(Array.isArray(configsResult) ? configsResult : []);
    } catch (error) {
      showStatusToast(getApiErrorMessage(error, "Failed to load billing configuration overview."), "error");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadConfigurations();
  }, []);

  /* ------------------------------- Derived stats ------------------------------- */

  const stats = useMemo(() => {
    const countBy = (field, value) => configs.filter((c) => c[field] === value).length;

    const billingTypeCounts = configs.reduce((acc, c) => {
      const name = getBillingTypeDisplayName(c.billingType) || "Not set";
      acc[name] = (acc[name] || 0) + 1;
      return acc;
    }, {});
    const billingTypes = Object.entries(billingTypeCounts)
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count);

    return {
      total: configs.length,
      DRAFT: countBy("approvalStatus", "DRAFT"),
      PENDING_APPROVAL: countBy("approvalStatus", "PENDING_APPROVAL"),
      APPROVED: countBy("approvalStatus", "APPROVED"),
      REJECTED: countBy("approvalStatus", "REJECTED"),
      ACTIVE: countBy("billingStatus", "ACTIVE"),
      INACTIVE: countBy("billingStatus", "INACTIVE"),
      EXPIRED: countBy("billingStatus", "EXPIRED"),
      enterprise: configs.filter((c) => c.setupMode !== "STANDALONE").length,
      standalone: countBy("setupMode", "STANDALONE"),
      toolBilling: configs.filter((c) => c.toolBillingEnabled).length,
      expenseBilling: configs.filter((c) => c.expenseBillingEligible).length,
      clients: new Set(configs.map((c) => c.clientId || c.client).filter(Boolean)).size,
      billingTypes,
    };
  }, [configs]);

  const approvalSegments = APPROVAL_SEGMENTS.map((s) => ({ ...s, value: stats[s.key] }));
  const configSegments = CONFIG_SEGMENTS.map((s) => ({ ...s, value: stats[s.key] }));
  const awaitingCount = stats.DRAFT + stats.PENDING_APPROVAL;
  const attentionCount = stats.REJECTED + stats.EXPIRED;
  const hasFilters = approvalStatusFilter !== "ALL" || configStatusFilter !== "ALL" || Boolean(filters.search);

  /* --------------------------------- Filtering --------------------------------- */

  const handleSearchInputChange = (event) => {
    const nextSearch = event.target.value;
    setFilters((prev) => (prev.search === nextSearch ? prev : { ...prev, search: nextSearch }));
    setCurrentPage(1);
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
    setApprovalStatusFilter("ALL");
    setConfigStatusFilter("ALL");
    setCurrentPage(1);
  };

  const filteredConfigs = useMemo(() => {
    const search = filters.search.trim().toLowerCase();

    return configs.filter((config) => {
      const matchesSearch =
        !search ||
        String(config.projectName || "").toLowerCase().includes(search) ||
        String(config.projectCode || "").toLowerCase().includes(search) ||
        String(config.client || "").toLowerCase().includes(search);

      if (!matchesSearch) return false;
      if (approvalStatusFilter !== "ALL" && config.approvalStatus !== approvalStatusFilter) return false;
      if (configStatusFilter !== "ALL" && config.billingStatus !== configStatusFilter) return false;
      return true;
    });
  }, [configs, filters.search, approvalStatusFilter, configStatusFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredConfigs.length / PAGE_SIZE));

  useEffect(() => {
    if (currentPage > totalPages) setCurrentPage(totalPages);
  }, [currentPage, totalPages]);

  const paginatedConfigs = useMemo(() => {
    const startIndex = (currentPage - 1) * PAGE_SIZE;
    return filteredConfigs.slice(startIndex, startIndex + PAGE_SIZE);
  }, [filteredConfigs, currentPage]);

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
      await loadConfigurations();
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
      await loadConfigurations();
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
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#0A0082] to-[#B83280] text-xs font-bold text-white">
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
      {/* 1. Hero header */}
      <section className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#0A0082] via-[#1a1499] to-[#3b1a8f] px-4 py-3.5 text-white shadow-md sm:px-5">
        <div className="pointer-events-none absolute -right-16 -top-24 h-56 w-56 rounded-full bg-[#B83280]/30 blur-3xl" />

        <div className="relative flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 items-center gap-3">
            <span className="hidden h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/10 sm:flex">
              <Receipt className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <h1 className="truncate text-lg font-bold tracking-tight sm:text-xl">Project Billing Setup</h1>
              <p className="truncate text-xs text-white/70">
                Billing configuration across enterprise and standalone projects
              </p>
            </div>
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={toggleHeroFacts}
              aria-expanded={showHeroFacts}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/25 bg-white/10 px-3 py-2 text-xs font-semibold text-white transition hover:bg-white/20"
              title={showHeroFacts ? "Hide quick facts" : "Show quick facts"}
            >
              <span>{showHeroFacts ? "Less" : "Quick facts"}</span>
              <ChevronDown className={`h-3.5 w-3.5 transition-transform ${showHeroFacts ? "rotate-180" : ""}`} />
            </button>
            <button
              type="button"
              onClick={loadConfigurations}
              disabled={loading}
              className="inline-flex items-center gap-2 rounded-lg border border-white/25 bg-white/10 px-3 py-2 text-xs font-semibold text-white transition hover:bg-white/20 disabled:opacity-60"
              title="Refresh"
              aria-label="Refresh"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            </button>
            <button
              type="button"
              onClick={() => navigate(CREATE_PATH)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3.5 py-2 text-xs font-semibold text-[#0A0082] shadow transition hover:bg-[#B83280] hover:text-white sm:text-sm"
            >
              <Plus className="h-4 w-4" /> Create Billing Setup
            </button>
          </div>
        </div>

        {/* Quick facts strip — expandable */}
        {showHeroFacts && (
        <div className="relative mt-3.5 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          {[
            { label: "Clients covered", value: stats.clients },
            { label: "Approval rate", value: `${pct(stats.APPROVED, stats.total)}%` },
            { label: "Live billing", value: `${pct(stats.ACTIVE, stats.total)}%` },
            { label: "Tool billing on", value: stats.toolBilling },
          ].map((fact) => (
            <div key={fact.label} className="rounded-xl border border-white/10 bg-white/[0.07] px-3 py-2">
              <div className="text-base font-bold tabular-nums sm:text-lg">{loading ? "…" : fact.value}</div>
              <div className="text-[10px] font-medium uppercase tracking-wide text-white/60">{fact.label}</div>
            </div>
          ))}
        </div>
        )}
      </section>

      {/* 2. Headline KPIs */}
      <section className="grid grid-cols-1 gap-3 min-[480px]:grid-cols-2 xl:grid-cols-4 sm:gap-4">
        <SummaryTile
          label="Total Configurations"
          value={stats.total}
          hint={`${stats.enterprise} enterprise · ${stats.standalone} standalone`}
          icon={FolderKanban}
          accent={{ bar: "bg-[#0A0082]", icon: "bg-[#0A0082] text-white" }}
          active={!hasFilters}
          loading={loading}
          onClick={() => handleKpiClick("TOTAL")}
        />
        <SummaryTile
          label="Awaiting Action"
          value={awaitingCount}
          hint={`${stats.DRAFT} draft · ${stats.PENDING_APPROVAL} pending approval`}
          icon={Clock}
          accent={{ bar: "bg-amber-500", icon: "bg-amber-500 text-white" }}
          active={approvalStatusFilter === "PENDING_APPROVAL"}
          loading={loading}
          onClick={() => handleKpiClick("PENDING_APPROVAL")}
        />
        <SummaryTile
          label="Live Billing"
          value={stats.ACTIVE}
          hint={`${pct(stats.ACTIVE, stats.APPROVED)}% of approved setups are active`}
          icon={ShieldCheck}
          accent={{ bar: "bg-emerald-600", icon: "bg-emerald-600 text-white" }}
          active={configStatusFilter === "ACTIVE"}
          loading={loading}
          onClick={() => handleKpiClick("ACTIVE")}
        />
        <SummaryTile
          label="Needs Attention"
          value={attentionCount}
          hint={`${stats.REJECTED} rejected · ${stats.EXPIRED} expired`}
          icon={AlertTriangle}
          accent={{ bar: "bg-[#B83280]", icon: "bg-[#B83280] text-white" }}
          active={approvalStatusFilter === "REJECTED"}
          loading={loading}
          onClick={() => handleKpiClick(stats.REJECTED > 0 || stats.EXPIRED === 0 ? "REJECTED" : "EXPIRED")}
        />
      </section>

      {/* 3. Attention banner — only when there's something to act on */}
      {!loading && stats.DRAFT > 0 && (
        <div className="flex flex-col gap-3 rounded-2xl border border-amber-200 bg-amber-50/70 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-amber-100 text-amber-600">
              <FileText className="h-4 w-4" />
            </span>
            <div>
              <p className="text-sm font-semibold text-amber-900">
                {stats.DRAFT} billing {stats.DRAFT === 1 ? "setup is" : "setups are"} still in draft
              </p>
              <p className="text-xs text-amber-800/80">
                Drafts are not sent for approval and won't generate invoices until they're completed and submitted.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => handleKpiClick("DRAFT")}
            className="inline-flex shrink-0 items-center justify-center gap-1 rounded-lg bg-amber-600 px-3 py-2 text-xs font-semibold text-white transition hover:bg-amber-700"
          >
            Review drafts <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* 4. Insights — collapsible */}
      <section className="rounded-2xl border border-slate-200 bg-white shadow-sm">
        <button
          type="button"
          onClick={toggleInsights}
          aria-expanded={showInsights}
          className="flex w-full flex-col gap-2 rounded-2xl px-4 py-3 text-left transition hover:bg-slate-50/70 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0A0082]/30 sm:flex-row sm:items-center sm:justify-between sm:px-5"
        >
          <span className="flex min-w-0 items-center gap-3">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#0A0082]/[0.06] text-[#0A0082]">
              <BarChart3 className="h-4 w-4" />
            </span>
            <span className="min-w-0">
              <span className="block text-sm font-semibold text-slate-900">Billing insights</span>
              <span className="block text-xs text-slate-500">Approval pipeline, configuration health and billing mix</span>
            </span>
          </span>

          <span className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1.5 sm:justify-end">
            {!showInsights && !loading && stats.total > 0 && (
              <>
                {/* Mini pipeline + health bars give the gist without expanding */}
                <span className="hidden w-28 lg:block" title="Approval pipeline">
                  <SegmentedBar segments={approvalSegments} total={stats.total} loading={false} />
                </span>
                <span className="hidden w-20 lg:block" title="Configuration health">
                  <SegmentedBar segments={configSegments} total={stats.total} loading={false} />
                </span>
                <span className="text-xs text-slate-500">
                  <span className="font-semibold text-slate-700">{pct(stats.APPROVED, stats.total)}%</span> approved
                  {" · "}
                  <span className="font-semibold text-slate-700">{stats.ACTIVE}</span> live
                  {stats.billingTypes[0] && (
                    <>
                      {" · "}top: <span className="font-semibold text-slate-700">{stats.billingTypes[0].name}</span>
                    </>
                  )}
                </span>
              </>
            )}
            <span className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-[#0A0082]">
              {showInsights ? "Hide" : "Show"}
              <ChevronDown className={`h-3.5 w-3.5 transition-transform ${showInsights ? "rotate-180" : ""}`} />
            </span>
          </span>
        </button>

        {showInsights && (
      <div className="grid grid-cols-1 gap-4 border-t border-slate-100 p-4 md:grid-cols-2 xl:grid-cols-3 sm:p-5">
        <InsightCard title="Approval pipeline" subtitle="Where each setup sits in the review flow" icon={Activity}>
          <SegmentedBar segments={approvalSegments} total={stats.total} loading={loading} />
          <div className="mt-3 space-y-1">
            {approvalSegments.map((s) => (
              <StatusRow
                key={s.key}
                segment={s}
                total={stats.total}
                loading={loading}
                active={approvalStatusFilter === s.key}
                onClick={() => handleKpiClick(s.key)}
              />
            ))}
          </div>
        </InsightCard>

        <InsightCard title="Configuration health" subtitle="Whether setups are currently billing" icon={ShieldCheck}>
          <SegmentedBar segments={configSegments} total={stats.total} loading={loading} />
          <div className="mt-3 space-y-1">
            {configSegments.map((s) => (
              <StatusRow
                key={s.key}
                segment={s}
                total={stats.total}
                loading={loading}
                active={configStatusFilter === s.key}
                onClick={() => handleKpiClick(s.key)}
              />
            ))}
          </div>
          {!loading && stats.total > 0 && stats.ACTIVE === 0 && (
            <p className="mt-3 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-500">
              No configuration is live yet — setups become active once they're approved.
            </p>
          )}
        </InsightCard>

        <InsightCard
          title="Billing mix"
          subtitle="Billing models and setup sources"
          icon={Layers}
          className="md:col-span-2 xl:col-span-1"
        >
          {loading ? (
            <div className="space-y-3">
              {[0, 1, 2].map((i) => (
                <div key={i} className="h-6 animate-pulse rounded bg-slate-100" />
              ))}
            </div>
          ) : stats.billingTypes.length === 0 ? (
            <p className="text-xs text-slate-500">No billing types configured yet.</p>
          ) : (
            <ul className="space-y-3">
              {stats.billingTypes.slice(0, 5).map((t) => (
                <li key={t.name}>
                  <div className="mb-1 flex items-center justify-between gap-2 text-xs">
                    <span className="truncate font-medium text-slate-700" title={t.name}>
                      {t.name}
                    </span>
                    <span className="shrink-0 tabular-nums text-slate-500">
                      <span className="font-semibold text-slate-800">{t.count}</span> · {pct(t.count, stats.total)}%
                    </span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-[#0A0082] to-[#B83280] transition-all duration-500"
                      style={{ width: `${(t.count / maxTypeCount) * 100}%` }}
                    />
                  </div>
                </li>
              ))}
              {stats.billingTypes.length > 5 && (
                <li className="text-[11px] text-slate-400">+{stats.billingTypes.length - 5} more billing types</li>
              )}
            </ul>
          )}

          <div className="mt-5 grid grid-cols-3 gap-2 border-t border-slate-100 pt-4">
            {[
              { label: "Enterprise", value: stats.enterprise, icon: Building2, cls: "text-[#0A0082] bg-[#0A0082]/[0.06]" },
              { label: "Standalone", value: stats.standalone, icon: Layers, cls: "text-[#B83280] bg-[#B83280]/10" },
              { label: "Expense billing", value: stats.expenseBilling, icon: Receipt, cls: "text-teal-700 bg-teal-50" },
            ].map((item) => (
              <div key={item.label} className="flex flex-col items-center rounded-xl bg-slate-50/70 px-2 py-2.5 text-center">
                <span className={`mb-1 flex h-7 w-7 items-center justify-center rounded-lg ${item.cls}`}>
                  <item.icon className="h-3.5 w-3.5" />
                </span>
                <span className="text-base font-bold tabular-nums text-slate-900">{loading ? "…" : item.value}</span>
                <span className="text-[10px] font-medium uppercase tracking-wide text-slate-500">{item.label}</span>
              </div>
            ))}
          </div>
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
                  : `Showing ${filteredConfigs.length} of ${stats.total} configuration${stats.total === 1 ? "" : "s"}`}
              </p>
            </div>

            <div className="flex w-full items-center gap-2 lg:w-[420px]">
              <div className="min-w-0 flex-1">
                <SearchInput
                  value={filters.search}
                  onChange={handleSearchInputChange}
                  placeholder="Search by project, code or client..."
                />
              </div>
              {hasFilters && (
                <ARClearFiltersButton onClick={handleResetFilters} title="Clear all search and status filters" />
              )}
            </div>
          </div>

          <ARKPIStatusTabs label="Filter billing configurations by status" loading={loading} items={statusTabs} />

          {!loading && filteredConfigs.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 py-12 text-center">
              <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-[#0A0082]/[0.06]">
                <FileText className="h-6 w-6 text-[#0A0082]" />
              </div>
              <h3 className="mb-1 text-sm font-semibold text-slate-900">No billing configurations found</h3>
              <p className="mb-4 max-w-sm text-xs text-slate-500">
                {hasFilters
                  ? "Nothing matches the current search or status filter."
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
                          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#0A0082] to-[#B83280] text-xs font-bold text-white">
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

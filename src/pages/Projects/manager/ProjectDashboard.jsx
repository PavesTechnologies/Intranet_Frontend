import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  FolderKanban, Activity, ClipboardList, ShieldAlert, Search, X, Plus, ListTodo,
  CalendarDays, Target, ArrowRight, RefreshCw, FolderSearch, Crown,
} from "lucide-react";
import api from "../../../api/axiosInstance";
import { useAuth } from "../../../contexts/AuthContext";
import CreateProjectModal from "./CreateProjectModal";
import Button from "../../../components/Button/Button";
import Pagination from "../../../components/Pagination/pagination";
import { showStatusToast } from "../../../components/toastfy/toast";
import ConfirmationModal from "../../../components/confirmation_modal/ConfirmationModal";
import FilterListbox from "../../../components/filter/FilterListbox";
import ProjectMenu from "../../../components/ProjectDashboard/ProjectMenu";
import ProjectDetailDrawer from "../../../components/ProjectDashboard/ProjectDetailDrawer";

const PROJECTS_PER_PAGE = 9;
const DAY = 1000 * 60 * 60 * 24;

const STATUS_FILTERS = [
  { value: "All",       label: "All" },
  { value: "ACTIVE",    label: "Active" },
  { value: "PLANNING",  label: "Planning" },
  { value: "COMPLETED", label: "Completed" },
  { value: "ARCHIVED",  label: "Archived" },
];

const STATUS_STYLES = {
  ACTIVE:    { badge: "bg-emerald-50 text-emerald-700 border-emerald-200", strip: "bg-emerald-500", bar: "bg-emerald-500" },
  APPROVED:  { badge: "bg-indigo-50 text-indigo-700 border-indigo-200",    strip: "bg-indigo-500",  bar: "bg-indigo-500" },
  PLANNING:  { badge: "bg-sky-50 text-sky-700 border-sky-200",             strip: "bg-sky-500",     bar: "bg-sky-500" },
  COMPLETED: { badge: "bg-slate-100 text-slate-700 border-slate-200",      strip: "bg-slate-400",   bar: "bg-slate-400" },
  ARCHIVED:  { badge: "bg-slate-50 text-slate-500 border-slate-200",       strip: "bg-slate-300",   bar: "bg-slate-300" },
};
const DEFAULT_STATUS_STYLE = { badge: "bg-gray-50 text-gray-700 border-gray-200", strip: "bg-gray-300", bar: "bg-gray-400" };

const RISK_STYLES = {
  HIGH:   "bg-red-50 text-red-700 border-red-200",
  MEDIUM: "bg-amber-50 text-amber-700 border-amber-200",
  LOW:    "bg-teal-50 text-teal-700 border-teal-200",
};

const AVATAR_COLORS = [
  "bg-indigo-100 text-indigo-700",
  "bg-emerald-100 text-emerald-700",
  "bg-sky-100 text-sky-700",
  "bg-rose-100 text-rose-700",
  "bg-amber-100 text-amber-700",
  "bg-violet-100 text-violet-700",
];

// Kept for ProjectDetailDrawer, which expects class strings for a status
const getStatusStyles = (status) => (STATUS_STYLES[status] || DEFAULT_STATUS_STYLE).badge;

const formatDate = (dateStr) => {
  if (!dateStr) return "TBD";
  return new Date(dateStr).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
};

const formatCurrency = (amount, currency) =>
  new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: currency || "USD",
    maximumFractionDigits: 0,
  }).format(amount || 0);

// Elapsed share of the project's planned timeline + a human label
const getTimeline = (p) => {
  const start = p.startDate ? new Date(p.startDate) : null;
  const end   = p.endDate ? new Date(p.endDate) : null;
  const now   = new Date();
  const done  = p.status === "COMPLETED" || p.status === "ARCHIVED";

  if (done) return { percent: 100, label: p.status === "COMPLETED" ? "Completed" : "Archived", tone: "text-slate-500" };
  if (start && now < start) {
    const days = Math.ceil((start - now) / DAY);
    return { percent: 0, label: `Starts in ${days} day${days !== 1 ? "s" : ""}`, tone: "text-sky-600" };
  }
  if (!end) return { percent: null, label: "No end date set", tone: "text-slate-400" };
  if (now > end) {
    const days = Math.ceil((now - end) / DAY);
    return { percent: 100, label: `${days} day${days !== 1 ? "s" : ""} past end date`, tone: "text-red-600" };
  }
  const days = Math.ceil((end - now) / DAY);
  const percent = start && end > start ? Math.round(((now - start) / (end - start)) * 100) : null;
  return {
    percent,
    label: `${days} day${days !== 1 ? "s" : ""} left`,
    tone: days <= 14 ? "text-amber-600" : "text-slate-500",
  };
};

// ── Small presentational pieces ───────────────────────────────────────────────
const StatCard = ({ icon: Icon, label, value, tile, active, onClick }) => (
  <button
    type="button"
    onClick={onClick}
    aria-pressed={active}
    className={`flex items-center gap-3 p-4 rounded-xl border text-left transition-all
      focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500
      ${active ? "bg-indigo-50/60 border-indigo-300 ring-2 ring-indigo-500" : "bg-white border-slate-200 hover:border-slate-300 hover:shadow-sm"}`}
  >
    <span className={`flex items-center justify-center w-11 h-11 rounded-xl shrink-0 ${tile}`}>
      <Icon className="w-5 h-5" />
    </span>
    <span>
      <span className="block text-2xl font-bold text-slate-900 leading-none tabular-nums">{value}</span>
      <span className="block text-xs font-medium text-slate-500 mt-1">{label}</span>
    </span>
  </button>
);

const CardSkeleton = () => (
  <div className="bg-white border border-slate-200 rounded-xl p-5 animate-pulse">
    <div className="flex gap-3 mb-4">
      <div className="w-10 h-10 rounded-lg bg-slate-200" />
      <div className="flex-1 space-y-2">
        <div className="h-4 bg-slate-200 rounded w-2/3" />
        <div className="h-3 bg-slate-200 rounded w-1/4" />
      </div>
    </div>
    <div className="flex gap-2 mb-5">
      <div className="h-5 w-16 bg-slate-200 rounded-full" />
      <div className="h-5 w-20 bg-slate-200 rounded-full" />
    </div>
    <div className="h-2 bg-slate-200 rounded-full mb-4" />
    <div className="h-3 bg-slate-200 rounded w-1/2" />
  </div>
);

const ProjectCard = ({ item, onOpen, onView, onEdit, onDelete }) => {
  const p        = item.project;
  const style    = STATUS_STYLES[p.status] || DEFAULT_STATUS_STYLE;
  const timeline = getTimeline(p);
  const isOwner  = item.canEdit && item.canDelete;
  const avatar   = AVATAR_COLORS[Math.abs(Number(p.id) || 0) % AVATAR_COLORS.length];

  return (
    <article
      role="link"
      tabIndex={0}
      onClick={onOpen}
      onKeyDown={(e) => { if (e.key === "Enter") onOpen(); }}
      className="group relative flex flex-col bg-white border border-slate-200 rounded-xl overflow-hidden cursor-pointer
        shadow-sm hover:shadow-md hover:border-indigo-200 transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
    >
      <span className={`absolute inset-x-0 top-0 h-1 ${style.strip}`} />

      <div className="p-5 flex-1 flex flex-col">
        {/* Title row */}
        <div className="flex items-start gap-3 mb-3">
          <span className={`flex items-center justify-center w-10 h-10 rounded-lg text-base font-bold shrink-0 ${avatar}`}>
            {(p.name || "?").charAt(0).toUpperCase()}
          </span>
          <div className="min-w-0 flex-1">
            <h3 className="font-semibold text-slate-900 text-base leading-snug line-clamp-2 break-words group-hover:text-indigo-700">
              {p.name}
            </h3>
            <p className="text-xs font-mono font-medium text-slate-400 mt-0.5 truncate">{p.projectKey}</p>
          </div>
          <div className="shrink-0 -mr-1 -mt-1 opacity-70 group-hover:opacity-100 transition-opacity">
            <ProjectMenu project={item} canEdit={isOwner} onView={onView} onEdit={onEdit} onDelete={onDelete} />
          </div>
        </div>

        {/* Badges */}
        <div className="flex flex-wrap items-center gap-1.5 mb-4">
          <span className={`px-2 py-0.5 text-[10px] font-bold tracking-wider uppercase rounded-full border ${style.badge}`}>
            {p.status?.replace(/_/g, " ") || "Unknown"}
          </span>
          {p.riskLevel && (
            <span className={`px-2 py-0.5 text-[10px] font-bold tracking-wider uppercase rounded-full border ${RISK_STYLES[p.riskLevel] || RISK_STYLES.LOW}`}>
              {p.riskLevel} risk
            </span>
          )}
          {isOwner && (
            <span className="flex items-center gap-1 px-2 py-0.5 text-[10px] font-bold tracking-wider uppercase rounded-full border bg-violet-50 text-violet-700 border-violet-200">
              <Crown className="w-3 h-3" /> Manager
            </span>
          )}
        </div>

        {/* Timeline */}
        <div className="mt-auto">
          <div className="flex items-center justify-between text-xs mb-1.5">
            <span className="flex items-center gap-1.5 text-slate-600 min-w-0">
              <Target className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
              <span className="capitalize truncate">
                {p.currentStage?.toLowerCase()?.replace(/_/g, " ") || "Initiation"}
              </span>
            </span>
            <span className={`font-medium shrink-0 ${timeline.tone}`}>{timeline.label}</span>
          </div>
          <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
            {timeline.percent != null && (
              <div
                className={`h-full rounded-full ${timeline.tone === "text-red-600" ? "bg-red-500" : style.bar}`}
                style={{ width: `${Math.min(100, Math.max(2, timeline.percent))}%` }}
              />
            )}
          </div>
        </div>
      </div>

      <div className="flex items-center justify-between px-5 py-3 border-t border-slate-100 bg-slate-50/60 text-xs">
        <span className="flex items-center gap-1.5 text-slate-500 min-w-0">
          <CalendarDays className="w-3.5 h-3.5 text-slate-400 shrink-0" />
          <span className="truncate">{formatDate(p.startDate)} – {formatDate(p.endDate)}</span>
        </span>
        <span className="flex items-center gap-1 font-semibold text-indigo-600 shrink-0 group-hover:gap-1.5 transition-all">
          Open <ArrowRight className="w-3.5 h-3.5" />
        </span>
      </div>
    </article>
  );
};

// ------------------ MAIN COMPONENT ------------------
const ProjectDashboard = () => {
  const [allProjects, setAllProjects] = useState([]);     // unfiltered — drives stats
  const [projects, setProjects]       = useState([]);     // server result for the chosen status
  const [loading, setLoading]         = useState(true);
  const [refreshing, setRefreshing]   = useState(false);
  const [editingProjectId, setEditingProjectId]   = useState(null);
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [searchTerm, setSearchTerm]     = useState("");
  const [filterStatus, setFilterStatus] = useState("All");
  const [roleFilter, setRoleFilter]     = useState("ALL");
  const [highRiskOnly, setHighRiskOnly] = useState(false);
  const [currentPage, setCurrentPage]   = useState(1);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [projectIdToDelete, setProjectIdToDelete] = useState(null);
  const [viewingProjectId, setViewingProjectId]   = useState(null);

  const { user } = useAuth();
  const navigate = useNavigate();

  const roles             = user?.roles || [];
  const canManageProjects = roles.includes("Project_Manager") || roles.includes("Admin");
  const canSeeFinancials  = canManageProjects;

  // ------------------- FETCH PROJECTS -------------------
  const fetchProjects = useCallback(async (status, { silent = false } = {}) => {
    silent ? setRefreshing(true) : setLoading(true);
    try {
      const base = window.__APP_CONFIG__.PMS_BASE_URL;
      const headers = { Authorization: `Bearer ${localStorage.getItem("token")}` };
      const params = status && status !== "All" ? { status } : undefined;
      const { data } = await api.get(`${base}/api/projects/my-projects`, { headers, params });
      const list = Array.isArray(data) ? data : [];
      setProjects(list);
      if (!params) setAllProjects(list);
    } catch (error) {
      console.error("❌ Failed to load projects", error);
      showStatusToast("Failed to load projects.", "error");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    fetchProjects(filterStatus);
  }, [filterStatus, fetchProjects]);

  // Back to page 1 whenever the result set changes
  useEffect(() => { setCurrentPage(1); }, [searchTerm, filterStatus, roleFilter, highRiskOnly]);

  const refreshAll = () => {
    fetchProjects(filterStatus, { silent: true });
    // keep stats current even while a status filter is applied
    if (filterStatus !== "All") {
      const base = window.__APP_CONFIG__.PMS_BASE_URL;
      api.get(`${base}/api/projects/my-projects`, {
        headers: { Authorization: `Bearer ${localStorage.getItem("token")}` },
      }).then(({ data }) => setAllProjects(Array.isArray(data) ? data : [])).catch(() => {});
    }
  };

  // ------------------ DELETE PROJECT ------------------
  const handleDelete = (projectId) => {
    setProjectIdToDelete(projectId);
    setDeleteConfirmOpen(true);
  };

  const executeDeleteProject = async () => {
    try {
      await api.delete(`${window.__APP_CONFIG__.PMS_BASE_URL}/api/projects/${projectIdToDelete}`, {
        headers: { Authorization: `Bearer ${localStorage.getItem("token")}` },
      });
      const drop = (prev) => prev.filter((p) => p.project.id !== projectIdToDelete);
      setProjects(drop);
      setAllProjects(drop);
      showStatusToast("Project deleted successfully!", "success");
    } catch (err) {
      console.error("❌ Delete failed", err);
      showStatusToast("Failed to delete project.", "error");
    } finally {
      setDeleteConfirmOpen(false);
      setProjectIdToDelete(null);
    }
  };

  const startEdit = (p) => {
    setEditingProjectId(p.id);
    setIsCreateModalOpen(true);
  };

  // ------------------ STATS ------------------
  const stats = useMemo(() => {
    const list = allProjects.map((i) => i.project);
    const count = (fn) => list.filter(fn).length;
    return {
      total:    list.length,
      ACTIVE:   count((p) => p.status === "ACTIVE"),
      PLANNING: count((p) => p.status === "PLANNING"),
      COMPLETED: count((p) => p.status === "COMPLETED"),
      ARCHIVED: count((p) => p.status === "ARCHIVED"),
      highRisk: count((p) => p.riskLevel === "HIGH" && p.status !== "ARCHIVED" && p.status !== "COMPLETED"),
    };
  }, [allProjects]);

  // ------------------ SEARCH / FILTER ------------------
  const filteredProjects = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    return projects.filter((item) => {
      const p = item.project;
      if (term && !(p.name?.toLowerCase().includes(term) || p.projectKey?.toLowerCase().includes(term))) return false;
      if (filterStatus !== "All" && p.status !== filterStatus) return false;
      if (highRiskOnly && p.riskLevel !== "HIGH") return false;
      if (roleFilter === "OWNER" && !(item.canEdit && item.canDelete)) return false;
      if (roleFilter === "MEMBER" && !(item.canView && !item.canEdit)) return false;
      return true;
    });
  }, [projects, searchTerm, filterStatus, highRiskOnly, roleFilter]);

  const totalPages      = Math.ceil(filteredProjects.length / PROJECTS_PER_PAGE);
  const currentProjects = filteredProjects.slice((currentPage - 1) * PROJECTS_PER_PAGE, currentPage * PROJECTS_PER_PAGE);
  const hasFilters      = !!searchTerm || filterStatus !== "All" || roleFilter !== "ALL" || highRiskOnly;

  const clearFilters = () => {
    setSearchTerm("");
    setFilterStatus("All");
    setRoleFilter("ALL");
    setHighRiskOnly(false);
  };

  const pickStat = (status) => {
    setHighRiskOnly(false);
    setFilterStatus(status);
  };

  // ------------------ RENDER ------------------
  return (
    <div className="min-h-screen bg-slate-50">
      <div className="max-w-[1400px] mx-auto px-4 sm:px-6 py-6">
        {/* HEADER */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">Projects</h1>
            <p className="text-sm text-slate-500 mt-0.5">
              Track and manage your active and upcoming project portfolio.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={refreshAll}
              title="Refresh"
              className="flex items-center justify-center w-10 h-10 rounded-lg bg-white border border-slate-200 text-slate-500
                hover:text-slate-800 hover:bg-slate-50 shadow-sm transition-colors"
            >
              <RefreshCw className={`w-4 h-4 ${refreshing ? "animate-spin" : ""}`} />
            </button>
            <Button onClick={() => navigate("/my-work")} variant="secondary" size="medium" className="flex items-center gap-2">
              <ListTodo className="w-4 h-4" />
              My Work
            </Button>
            {canManageProjects && (
              <Button
                variant="primary"
                size="medium"
                className="flex items-center gap-2 bg-[#0a0a4a] hover:bg-[#1a1a5a]"
                onClick={() => {
                  setEditingProjectId(null);
                  setIsCreateModalOpen(true);
                }}
              >
                <Plus className="w-4 h-4" />
                Create Project
              </Button>
            )}
          </div>
        </div>

        {/* STATS */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-6">
          <StatCard icon={FolderKanban}  label="Total projects" value={stats.total}    tile="bg-indigo-50 text-indigo-600"
            active={filterStatus === "All" && !highRiskOnly} onClick={() => pickStat("All")} />
          <StatCard icon={Activity}      label="Active"         value={stats.ACTIVE}   tile="bg-emerald-50 text-emerald-600"
            active={filterStatus === "ACTIVE" && !highRiskOnly} onClick={() => pickStat("ACTIVE")} />
          <StatCard icon={ClipboardList} label="Planning"       value={stats.PLANNING} tile="bg-sky-50 text-sky-600"
            active={filterStatus === "PLANNING" && !highRiskOnly} onClick={() => pickStat("PLANNING")} />
          <StatCard icon={ShieldAlert}   label="High risk"      value={stats.highRisk} tile="bg-red-50 text-red-600"
            active={highRiskOnly} onClick={() => { setFilterStatus("All"); setHighRiskOnly((v) => !v); }} />
        </div>

        {/* TOOLBAR */}
        <div className="bg-white border border-slate-200 rounded-xl p-3 mb-5 flex flex-col lg:flex-row lg:items-center gap-3 shadow-sm">
          <div className="relative flex-1 min-w-0 lg:max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search by name or key"
              className="w-full h-10 pl-9 pr-9 rounded-lg border border-slate-200 bg-slate-50 text-sm text-slate-800
                placeholder:text-slate-400 focus:bg-white focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100 outline-none transition"
            />
            {searchTerm && (
              <button
                type="button"
                onClick={() => setSearchTerm("")}
                className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded text-slate-400 hover:text-slate-700"
                title="Clear search"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
            {STATUS_FILTERS.map(({ value, label }) => {
              const active = filterStatus === value;
              const count  = value === "All" ? stats.total : stats[value];
              return (
                <button
                  type="button"
                  key={value}
                  onClick={() => setFilterStatus(value)}
                  className={`flex items-center gap-1.5 h-8 px-3 rounded-md text-sm font-medium whitespace-nowrap transition-colors
                    ${active ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-800"}`}
                >
                  {label}
                  {typeof count === "number" && (
                    <span className={`text-[11px] font-semibold px-1.5 rounded-full
                      ${active ? "bg-indigo-100 text-indigo-700" : "bg-slate-200 text-slate-600"}`}>
                      {count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2 lg:ml-auto">
            <div className="w-44">
              <FilterListbox
                options={[
                  { value: "ALL", label: "All projects" },
                  { value: "OWNER", label: "Managed by me" },
                  { value: "MEMBER", label: "I am a member" },
                ]}
                value={roleFilter}
                onChange={setRoleFilter}
              />
            </div>
            {hasFilters && (
              <button
                type="button"
                onClick={clearFilters}
                className="flex items-center gap-1 h-10 px-3 rounded-lg text-xs font-medium text-slate-500 hover:text-red-600 hover:bg-red-50 transition-colors"
              >
                <X className="w-3.5 h-3.5" /> Clear
              </button>
            )}
          </div>
        </div>

        {/* RESULT SUMMARY */}
        {!loading && filteredProjects.length > 0 && (
          <p className="text-xs text-slate-500 mb-3">
            Showing {(currentPage - 1) * PROJECTS_PER_PAGE + 1}–
            {Math.min(currentPage * PROJECTS_PER_PAGE, filteredProjects.length)} of {filteredProjects.length} project
            {filteredProjects.length !== 1 ? "s" : ""}
          </p>
        )}

        {/* PROJECT LIST */}
        {loading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-5">
            {[...Array(6)].map((_, i) => <CardSkeleton key={i} />)}
          </div>
        ) : currentProjects.length === 0 ? (
          <div className="bg-white border border-dashed border-slate-300 rounded-xl flex flex-col items-center justify-center text-center py-16 px-6">
            <span className="flex items-center justify-center w-14 h-14 rounded-2xl bg-slate-100 text-slate-400 mb-4">
              <FolderSearch className="w-7 h-7" />
            </span>
            <h3 className="text-base font-semibold text-slate-800">
              {hasFilters ? "No projects match your filters" : "No projects yet"}
            </h3>
            <p className="text-sm text-slate-500 mt-1 max-w-sm">
              {hasFilters
                ? "Try a different search term or clear the filters."
                : canManageProjects
                  ? "Create your first project to start tracking work."
                  : "You haven't been added to any projects yet."}
            </p>
            <div className="mt-5">
              {hasFilters ? (
                <Button variant="secondary" size="medium" onClick={clearFilters}>Clear filters</Button>
              ) : canManageProjects ? (
                <Button
                  variant="primary"
                  size="medium"
                  className="flex items-center gap-2 bg-[#0a0a4a] hover:bg-[#1a1a5a]"
                  onClick={() => { setEditingProjectId(null); setIsCreateModalOpen(true); }}
                >
                  <Plus className="w-4 h-4" /> Create Project
                </Button>
              ) : null}
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-5">
            {currentProjects.map((item) => (
              <ProjectCard
                key={item.project.id}
                item={item}
                onOpen={() => navigate(`/projects/${item.project.id}`)}
                onView={(proj) => setViewingProjectId(proj.id)}
                onEdit={startEdit}
                onDelete={handleDelete}
              />
            ))}
          </div>
        )}

        {totalPages > 1 && (
          <div className="mt-6">
            <Pagination
              currentPage={currentPage}
              totalPages={totalPages}
              onPrevious={() => setCurrentPage((p) => Math.max(p - 1, 1))}
              onNext={() => setCurrentPage((p) => Math.min(p + 1, totalPages))}
            />
          </div>
        )}
      </div>

      {/* MODALS */}
      <CreateProjectModal
        isOpen={isCreateModalOpen}
        onClose={() => {
          setIsCreateModalOpen(false);
          setEditingProjectId(null);
        }}
        editingProjectId={editingProjectId}
        onProjectCreated={() => {
          refreshAll();
          setIsCreateModalOpen(false);
          setEditingProjectId(null);
        }}
      />

      <ConfirmationModal
        isOpen={deleteConfirmOpen}
        title="Delete Project"
        message="Are you sure you want to delete this project? This action cannot be undone."
        onConfirm={executeDeleteProject}
        onCancel={() => { setDeleteConfirmOpen(false); setProjectIdToDelete(null); }}
        confirmText="Delete"
        variant="danger"
      />

      {viewingProjectId && (
        <ProjectDetailDrawer
          projectId={viewingProjectId}
          onClose={() => setViewingProjectId(null)}
          navigate={navigate}
          getStatusStyles={getStatusStyles}
          formatDate={formatDate}
          formatCurrency={formatCurrency}
          canSeeFinancials={canSeeFinancials}
        />
      )}
    </div>
  );
};

export default ProjectDashboard;

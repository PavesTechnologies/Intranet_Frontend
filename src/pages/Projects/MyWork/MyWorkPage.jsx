// src/pages/Projects/MyWork/MyWorkPage.jsx
import React, { useState, useMemo, useCallback, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { RefreshCw, CheckCheck, ArrowLeft, FolderKanban, SearchX, AlertTriangle } from "lucide-react";

import { useAuth } from "../../../contexts/AuthContext";
import { ROLES } from "../../../config/sidebarConfig";
import { showStatusToast } from "../../../components/toastfy/toast";
import Button from "../../../components/Button/Button";

import { useMyWorkData, useUpdateStatus, useMarkDone } from "./hooks/useMyWork";
import { useMyWorkStore } from "./hooks/myWorkStore";
import { applyFilters, groupManagerItems, getManagerItems, computeSnapshot } from "./utils/myWorkUtils";
import SnapshotBar      from "../../../components/MyWork/SnapshotBar";
import FilterBar        from "../../../components/MyWork/FilterBar";
import ProjectGroup     from "../../../components/MyWork/ProjectGroup";
import TestWorkSection  from "../../../components/MyWork/TestWorkSection";
import CompletedSection from "../../../components/MyWork/CompletedSection";
import ItemDetailPanel  from "../../../components/MyWork/ItemDetailPanel";
import { MyWorkPageSkeleton } from "./skeletons/MyWorkSkeletons";

const errorMessage = (err, fallback) =>
  err?.response?.data?.message || err?.message || fallback;

export default function MyWorkPage() {
  const { user, hasRole } = useAuth();
  const userId   = user?.id || user?.user_id;
  const navigate = useNavigate();

  // ── Data ────────────────────────────────────────────────────────────────────
  const { data, isLoading, isError, isFetching, refetch } = useMyWorkData(userId);
  const { mutate: updateStatus } = useUpdateStatus(userId);
  const { mutate: markDone }     = useMarkDone(userId);

  // ── UI state ────────────────────────────────────────────────────────────────
  const [quickViewItem, setQuickViewItem] = useState(null);
  const store = useMyWorkStore();

  // Default the view to the user's role. The toggle stays available to everyone.
  useEffect(() => {
    store.setViewMode(hasRole([ROLES.PROJECT_MANAGER]) ? "manager" : "member");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const isManagerView = store.viewMode === "manager";

  // ── Client-side filtering (instant — no network) ─────────────────────────────
  const filters = {
    selectedProjects:   store.selectedProjects,
    selectedTypes:      store.selectedTypes,
    selectedPriorities: store.selectedPriorities,
  };
  const filteredData = useMemo(
    () => applyFilters(data, { ...filters, activeChip: store.activeChip }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [data, store.selectedProjects, store.selectedTypes, store.selectedPriorities, store.activeChip],
  );
  // Same filters minus the urgency chip — drives the snapshot counts so that
  // picking a chip doesn't zero out every other card.
  const chiplessData = useMemo(
    () => applyFilters(data, { ...filters, activeChip: null }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [data, store.selectedProjects, store.selectedTypes, store.selectedPriorities],
  );

  const rawManagerItems    = getManagerItems(data);
  const rawManagerProjects = useMemo(() => groupManagerItems(rawManagerItems), [rawManagerItems]);
  const rawMemberProjects  = data?.projects || [];
  const memberItemCount    = rawMemberProjects.reduce((n, g) => n + (g.items?.length || 0), 0);

  const projects = isManagerView
    ? groupManagerItems(getManagerItems(filteredData))
    : (filteredData?.projects || []);

  const snapshot = useMemo(() => {
    const items = isManagerView
      ? getManagerItems(chiplessData)
      : (chiplessData?.projects || []).flatMap((g) => g.items || []);
    return computeSnapshot(items);
  }, [chiplessData, isManagerView]);

  const hasAnyFilter = !!store.activeChip || store.selectedProjects.length > 0
    || store.selectedTypes.length > 0 || store.selectedPriorities.length > 0;
  const viewHasNoItems = isManagerView ? rawManagerItems.length === 0 : memberItemCount === 0;

  // ── Handlers ─────────────────────────────────────────────────────────────────
  const handleStatusChange = useCallback((args) => {
    updateStatus(args, {
      onSuccess: () => showStatusToast(`Status updated to ${args.statusName}`, "success"),
      onError:   (err) => showStatusToast(errorMessage(err, "Failed to update status."), "error"),
    });
  }, [updateStatus]);

  const handleMarkDone = useCallback((item) => {
    markDone(
      { type: item.type, id: item.id, projectId: item.projectId, doneStatus: "CLOSED" },
      {
        onSuccess: () => showStatusToast(`"${item.title}" marked as done`, "success"),
        onError:   (err) => showStatusToast(errorMessage(err, "Failed to mark item as done."), "error"),
      },
    );
  }, [markDone]);

  // ── Loading / error states ────────────────────────────────────────────────────
  if (isLoading) return <MyWorkPageSkeleton />;

  if (isError) return (
    <div className="min-h-full bg-slate-50 flex flex-col items-center justify-center py-24 text-center px-6">
      <span className="flex items-center justify-center w-14 h-14 rounded-2xl bg-red-50 text-red-500 mb-4">
        <AlertTriangle className="w-7 h-7" />
      </span>
      <h3 className="text-base font-semibold text-slate-800 mb-1">Failed to load your work</h3>
      <p className="text-sm text-slate-500 mb-5">Something went wrong fetching your items.</p>
      <Button variant="primary" onClick={() => refetch()}>Retry</Button>
    </div>
  );

  return (
    <div className="min-h-full bg-slate-50">
      <div className="w-full max-w-[1400px] mx-auto px-4 sm:px-6 py-6">

        {/* ── Page header ───────────────────────────────────────────────────── */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => navigate(-1)}
              className="flex items-center justify-center w-9 h-9 bg-white border border-slate-200 text-slate-600
                rounded-lg shadow-sm hover:bg-slate-50 hover:text-slate-900 transition-colors shrink-0"
              title="Go back"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div>
              <h1 className="text-2xl font-bold text-slate-900 leading-tight">My Work</h1>
              <p className="text-sm text-slate-500 mt-0.5">
                {isManagerView
                  ? "Every open item across the projects you manage"
                  : "Everything assigned to you across all projects"}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Button variant="secondary" size="medium" onClick={() => navigate("/projects")} className="flex items-center gap-2">
              <FolderKanban className="w-4 h-4" />
              All projects
            </Button>
            <button
              type="button"
              onClick={() => refetch()}
              title="Refresh"
              disabled={isFetching}
              className="flex items-center justify-center w-9 h-9 rounded-lg bg-white border border-slate-200 text-slate-500
                hover:text-slate-800 hover:bg-slate-50 shadow-sm transition-colors disabled:opacity-60"
            >
              <RefreshCw className={`w-4 h-4 ${isFetching ? "animate-spin" : ""}`} />
            </button>
          </div>
        </div>

        {/* ── Snapshot ──────────────────────────────────────────────────────── */}
        <SnapshotBar snapshot={snapshot} />

        {/* ── Filters ───────────────────────────────────────────────────────── */}
        <FilterBar
          projects={isManagerView ? rawManagerProjects : rawMemberProjects}
          memberCount={memberItemCount}
          managerCount={rawManagerItems.length}
        />

        {/* ── Content ───────────────────────────────────────────────────────── */}
        {viewHasNoItems ? (
          <div className="bg-white border border-slate-200 rounded-xl flex flex-col items-center justify-center py-16 px-6 text-center">
            <span className="flex items-center justify-center w-14 h-14 rounded-2xl bg-emerald-50 text-emerald-500 mb-4">
              <CheckCheck className="w-7 h-7" />
            </span>
            <h3 className="text-base font-semibold text-slate-800 mb-1">You're all caught up!</h3>
            <p className="text-sm text-slate-500 max-w-sm">
              {isManagerView
                ? "There are no open items in the projects you manage right now."
                : "No active work items are assigned to you right now."}
            </p>
            <div className="flex items-center gap-2 mt-5">
              <Button variant="secondary" size="medium" onClick={() => navigate("/projects")}>Browse projects</Button>
              <Button
                variant="primary"
                size="medium"
                onClick={() => store.setViewMode(isManagerView ? "member" : "manager")}
              >
                {isManagerView ? "View items assigned to me" : "View as project manager"}
              </Button>
            </div>
          </div>
        ) : (
          <>
            {projects.length === 0 && (
              <div className="bg-white border border-dashed border-slate-300 rounded-xl flex flex-col items-center py-12 px-6 text-center mb-4">
                <SearchX className="w-8 h-8 text-slate-300 mb-2" />
                <p className="text-sm font-medium text-slate-600">No items match the current filters</p>
                {hasAnyFilter && (
                  <button
                    type="button"
                    onClick={store.clearFilters}
                    className="mt-3 text-xs font-semibold text-indigo-600 hover:text-indigo-800"
                  >
                    Clear all filters
                  </button>
                )}
              </div>
            )}

            {projects.map((group) => (
              <ProjectGroup
                key={group.projectId}
                group={group}
                onStatusChange={handleStatusChange}
                onMarkDone={handleMarkDone}
                onQuickView={setQuickViewItem}
                showAssignee={isManagerView}
              />
            ))}
          </>
        )}

        {!isManagerView && (
          <>
            {data?.testWork?.length > 0 && <TestWorkSection testWork={data.testWork} />}
            <CompletedSection userId={userId} />
          </>
        )}
      </div>

      {quickViewItem && (
        <ItemDetailPanel item={quickViewItem} onClose={() => setQuickViewItem(null)} />
      )}
    </div>
  );
}

// src/components/MyWork/ProjectGroup.jsx
import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { ChevronDown, AlertCircle, Calendar, ArrowUpRight } from "lucide-react";
import { useMyWorkStore } from "../../pages/Projects/MyWork/hooks/myWorkStore";
import { getProjectRoute } from "../../pages/Projects/MyWork/utils/myWorkUtils";
import WorkItemCard from "./WorkItemCard";

const SHOW_BY_DEFAULT = 5;

const AVATAR_COLORS = [
  "bg-indigo-100 text-indigo-700",
  "bg-emerald-100 text-emerald-700",
  "bg-sky-100 text-sky-700",
  "bg-rose-100 text-rose-700",
  "bg-amber-100 text-amber-700",
  "bg-violet-100 text-violet-700",
];

export default function ProjectGroup({ group, onStatusChange, onMarkDone, onQuickView, showAssignee }) {
  const navigate = useNavigate();
  const { collapsedGroups, toggleGroup } = useMyWorkStore();
  const [expanded, setExpanded] = useState(false);

  const isCollapsed = collapsedGroups.has(group.projectId);
  const items       = group.items || [];
  const visible     = expanded ? items : items.slice(0, SHOW_BY_DEFAULT);
  const hidden      = items.length - SHOW_BY_DEFAULT;
  const avatarColor = AVATAR_COLORS[Math.abs(Number(group.projectId) || 0) % AVATAR_COLORS.length];

  return (
    <section className="bg-white border border-slate-200 rounded-xl mb-4 shadow-sm">
      {/* ── Group header ────────────────────────────────────────────────────── */}
      <div className={`flex items-center gap-3 px-4 py-3 bg-slate-50/70 rounded-t-xl
        ${isCollapsed ? "rounded-b-xl" : "border-b border-slate-100"}`}>
        <button
          type="button"
          onClick={() => toggleGroup(group.projectId)}
          className="flex items-center gap-3 flex-1 min-w-0 text-left"
          aria-expanded={!isCollapsed}
        >
          <ChevronDown className={`w-4 h-4 text-slate-400 transition-transform shrink-0 ${isCollapsed ? "-rotate-90" : ""}`} />
          <span className={`flex items-center justify-center w-8 h-8 rounded-lg text-sm font-bold shrink-0 ${avatarColor}`}>
            {(group.projectName || "?").charAt(0).toUpperCase()}
          </span>
          <span className="min-w-0">
            <span className="block text-sm font-semibold text-slate-800 truncate">{group.projectName}</span>
            <span className="block text-xs text-slate-400">
              {items.length} open item{items.length !== 1 ? "s" : ""}
            </span>
          </span>
          {group.overdueCount > 0 && (
            <span className="hidden sm:flex items-center gap-1 px-2 py-0.5 bg-red-50 border border-red-200 text-red-700 text-xs font-semibold rounded-full">
              <AlertCircle className="w-3 h-3" />
              {group.overdueCount} overdue
            </span>
          )}
          {group.dueTodayCount > 0 && (
            <span className="hidden sm:flex items-center gap-1 px-2 py-0.5 bg-orange-50 border border-orange-200 text-orange-700 text-xs font-semibold rounded-full">
              <Calendar className="w-3 h-3" />
              {group.dueTodayCount} due today
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => navigate(getProjectRoute(group.projectId))}
          className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium text-indigo-600
            hover:bg-indigo-50 transition-colors shrink-0"
        >
          Open project
          <ArrowUpRight className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* ── Items ───────────────────────────────────────────────────────────── */}
      {!isCollapsed && (
        items.length === 0 ? (
          <div className="px-4 py-6 text-center text-sm text-slate-400">All caught up in this project</div>
        ) : (
          <>
            {visible.map((item) => (
              <WorkItemCard
                key={`${item.type}-${item.id}`}
                item={item}
                onStatusChange={onStatusChange}
                onMarkDone={onMarkDone}
                onQuickView={onQuickView}
                showAssignee={showAssignee}
                hideProject
              />
            ))}

            {items.length > SHOW_BY_DEFAULT && (
              <button
                type="button"
                onClick={() => setExpanded((x) => !x)}
                className="w-full px-4 py-2.5 text-xs font-semibold text-indigo-600 hover:bg-indigo-50
                  transition-colors border-t border-slate-100 rounded-b-xl"
              >
                {expanded ? "Show less" : `Show ${hidden} more item${hidden !== 1 ? "s" : ""}`}
              </button>
            )}
          </>
        )
      )}
    </section>
  );
}

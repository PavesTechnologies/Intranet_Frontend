// src/components/MyWork/WorkItemCard.jsx
import React, { useState, useRef, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import {
  Check, ChevronDown, MoreHorizontal, Clock, AlertTriangle, Flame,
  CheckSquare, BookOpen, Bug, PanelRightOpen, ExternalLink, FolderOpen, ArrowUpRight,
} from "lucide-react";
import { useProjectStatuses } from "../../pages/Projects/MyWork/hooks/useMyWork";
import {
  TYPE_CONFIG, PRIORITY_CONFIG, BUG_STATUSES,
  formatDueDate, isStale, isDoneStatus, getItemRoute, getProjectRoute,
} from "../../pages/Projects/MyWork/utils/myWorkUtils";

const TYPE_ICON = { TASK: CheckSquare, STORY: BookOpen, BUG: Bug };

const DUE_PILL = {
  OVERDUE:       "bg-red-50 text-red-700 border-red-200",
  DUE_TODAY:     "bg-orange-50 text-orange-700 border-orange-200",
  DUE_THIS_WEEK: "bg-amber-50 text-amber-700 border-amber-200",
};

const PRIORITY_DOT = {
  CRITICAL: "bg-red-500",
  HIGH:     "bg-orange-500",
  MEDIUM:   "bg-amber-400",
  LOW:      "bg-slate-300",
};

const initials = (name = "") =>
  name.split(" ").filter(Boolean).slice(0, 2).map((p) => p[0]).join("").toUpperCase() || "?";

// Close a popover when clicking outside of it
const useOutsideClose = (open, setOpen) => {
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const handler = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [open, setOpen]);
  return ref;
};

// ── Status dropdown ────────────────────────────────────────────────────────────
const StatusDropdown = ({ item, onStatusChange }) => {
  const [open, setOpen] = useState(false);
  const ref = useOutsideClose(open, setOpen);

  // Only fetch project statuses for non-bug items, and only once opened
  const { data: projectStatuses, isLoading } = useProjectStatuses(
    open && item.type !== "BUG" ? item.projectId : null
  );

  const statuses = item.type === "BUG" ? BUG_STATUSES : (projectStatuses || []);

  const handleSelect = (status) => {
    setOpen(false);
    if (item.type === "BUG") {
      onStatusChange({ type: "BUG", id: item.id, status: status.name, statusName: status.label });
    } else {
      onStatusChange({ type: item.type, id: item.id, statusId: status.id, statusName: status.name });
    }
  };

  return (
    <div ref={ref} className="relative flex-shrink-0">
      <button
        type="button"
        onClick={(e) => { e.stopPropagation(); setOpen((o) => !o); }}
        className="flex items-center gap-1.5 h-8 px-2.5 rounded-lg border border-slate-200 bg-white
          text-xs font-medium text-slate-700 hover:border-indigo-300 hover:bg-indigo-50/40
          transition-colors max-w-[150px]"
        title="Change status"
      >
        <span className="w-1.5 h-1.5 rounded-full bg-indigo-400 shrink-0" />
        <span className="truncate">{item.statusName || "—"}</span>
        <ChevronDown className={`w-3 h-3 flex-shrink-0 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>

      {open && (
        <div className="absolute right-0 top-full mt-1 bg-white border border-slate-200
          rounded-xl shadow-xl z-[200] min-w-[180px] max-h-60 overflow-y-auto py-1">
          {isLoading && item.type !== "BUG" && (
            <div className="px-3 py-2 text-xs text-slate-400">Loading statuses…</div>
          )}
          {!isLoading && statuses.length === 0 && (
            <div className="px-3 py-2 text-xs text-slate-400">No statuses available</div>
          )}
          {statuses.map((s) => {
            const name = item.type === "BUG" ? s.label : s.name;
            const isCurrent = item.type === "BUG" ? item.bugStatus === s.name : item.statusId === s.id;
            return (
              <button
                type="button"
                key={item.type === "BUG" ? s.name : s.id}
                onClick={(e) => { e.stopPropagation(); handleSelect(s); }}
                className={`w-full flex items-center gap-2 px-3 py-2 text-xs text-left hover:bg-slate-50 transition-colors
                  ${isCurrent ? "text-indigo-600 font-semibold bg-indigo-50" : "text-slate-700"}`}
              >
                {isCurrent ? <Check className="w-3 h-3" /> : <span className="w-3" />}
                {name}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};

// ── Overflow menu ──────────────────────────────────────────────────────────────
const OverflowMenu = ({ item, onOpen, onQuickView }) => {
  const [open, setOpen] = useState(false);
  const ref = useOutsideClose(open, setOpen);
  const navigate = useNavigate();

  const actions = [
    { label: "Open item", icon: ExternalLink, run: onOpen },
    onQuickView && { label: "Quick view & comments", icon: PanelRightOpen, run: () => onQuickView(item) },
    { label: "Open project", icon: FolderOpen, run: () => navigate(getProjectRoute(item.projectId)) },
    { label: "Open in backlog", icon: BookOpen, run: () => navigate(getProjectRoute(item.projectId, "backlog")) },
  ].filter(Boolean);

  return (
    <div ref={ref} className="relative flex-shrink-0">
      <button
        type="button"
        onClick={(e) => { e.stopPropagation(); setOpen((o) => !o); }}
        className="flex items-center justify-center w-8 h-8 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors"
        title="More actions"
      >
        <MoreHorizontal className="w-4 h-4" />
      </button>

      {open && (
        <div className="absolute right-0 top-full mt-1 bg-white border border-slate-200 rounded-xl shadow-xl z-[200] min-w-[200px] py-1">
          {actions.map(({ label, icon: Icon, run }) => (
            <button
              type="button"
              key={label}
              onClick={(e) => { e.stopPropagation(); setOpen(false); run(); }}
              className="w-full flex items-center gap-2.5 px-3 py-2 text-xs text-slate-700 text-left hover:bg-slate-50 transition-colors"
            >
              <Icon className="w-3.5 h-3.5 text-slate-400" />
              {label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

// ── Main card ─────────────────────────────────────────────────────────────────
export default function WorkItemCard({
  item, onStatusChange, onMarkDone, onQuickView, readOnly, showAssignee, hideProject,
}) {
  const navigate       = useNavigate();
  const typeConfig     = TYPE_CONFIG[item.type]         || TYPE_CONFIG.TASK;
  const priorityConfig = PRIORITY_CONFIG[item.priority] || PRIORITY_CONFIG.MEDIUM;
  const TypeIcon       = TYPE_ICON[item.type]           || CheckSquare;
  const dueDateLabel   = formatDueDate(item.dueDate);
  const stale          = isStale(item);
  const done           = isDoneStatus(item.statusName);
  const route          = getItemRoute(item);
  const itemKey        = item.issueKey || item.key || item.code;

  const open = () => { if (route) navigate(route); };

  return (
    <div
      role="link"
      tabIndex={0}
      onClick={open}
      onKeyDown={(e) => { if (e.key === "Enter") open(); }}
      className={`group flex items-center gap-3 px-4 py-3 border-b border-slate-100 last:border-0
        cursor-pointer transition-colors duration-100 hover:bg-indigo-50/40 focus:outline-none focus-visible:bg-indigo-50/60
        ${done ? "opacity-60" : ""}`}
    >
      {/* Type icon */}
      <span
        title={typeConfig.label}
        className={`flex items-center justify-center w-8 h-8 rounded-lg shrink-0 border ${typeConfig.bg} ${typeConfig.color} ${typeConfig.border}`}
      >
        <TypeIcon className="w-4 h-4" />
      </span>

      {/* Title + meta */}
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-1.5 min-w-0">
          {itemKey && (
            <span className="text-[11px] font-mono font-semibold text-slate-400 shrink-0">{itemKey}</span>
          )}
          <span className={`text-sm font-medium text-slate-800 truncate group-hover:text-indigo-700 ${done ? "line-through" : ""}`}>
            {item.title || "Untitled"}
          </span>
          {stale && (
            <span title="No update in 5+ days" className="flex-shrink-0">
              <Clock className="w-3.5 h-3.5 text-amber-500" />
            </span>
          )}
          {item.urgency === "BLOCKED" && (
            <span title="Blocked" className="flex-shrink-0">
              <AlertTriangle className="w-3.5 h-3.5 text-red-500" />
            </span>
          )}
          {item.priority === "CRITICAL" && (
            <span title="Critical priority" className="flex-shrink-0">
              <Flame className="w-3.5 h-3.5 text-red-500" />
            </span>
          )}
          <ArrowUpRight className="w-3.5 h-3.5 text-indigo-400 opacity-0 group-hover:opacity-100 transition-opacity shrink-0" />
        </div>

        <div className="flex items-center flex-wrap gap-x-2 gap-y-1 mt-1 text-xs text-slate-500">
          <span className={`font-medium ${typeConfig.color}`}>{typeConfig.label}</span>
          {!hideProject && item.projectName && (
            <><span className="text-slate-300">•</span><span className="truncate max-w-[180px]">{item.projectName}</span></>
          )}
          {item.sprintName && (
            <><span className="text-slate-300">•</span><span className="truncate max-w-[160px]">{item.sprintName}</span></>
          )}
          {dueDateLabel && (
            <span className={`inline-flex items-center px-1.5 py-0.5 rounded-md border text-[11px] font-medium
              ${DUE_PILL[item.urgency] || "bg-slate-50 text-slate-500 border-slate-200"}`}>
              {dueDateLabel}
            </span>
          )}
        </div>
      </div>

      {/* Assignee (manager view) */}
      {showAssignee && (
        <span
          className="hidden md:flex items-center gap-1.5 shrink-0 max-w-[150px]"
          title={item.assigneeName ? `Assigned to ${item.assigneeName}` : "Unassigned"}
        >
          <span className={`flex items-center justify-center w-6 h-6 rounded-full text-[10px] font-bold
            ${item.assigneeName ? "bg-indigo-100 text-indigo-700" : "bg-slate-100 text-slate-400"}`}>
            {item.assigneeName ? initials(item.assigneeName) : "—"}
          </span>
          <span className="text-xs text-slate-600 truncate">{item.assigneeName || "Unassigned"}</span>
        </span>
      )}

      {/* Priority */}
      <span className={`hidden sm:inline-flex items-center gap-1.5 shrink-0 px-2 py-1 rounded-md text-[11px] font-semibold
        ${priorityConfig.bg} ${priorityConfig.color}`}>
        <span className={`w-1.5 h-1.5 rounded-full ${PRIORITY_DOT[item.priority] || PRIORITY_DOT.MEDIUM}`} />
        {priorityConfig.label}
      </span>

      {!readOnly ? (
        <div className="flex items-center gap-1.5 flex-shrink-0" onClick={(e) => e.stopPropagation()}>
          <StatusDropdown item={item} onStatusChange={onStatusChange} />
          <button
            type="button"
            onClick={() => onMarkDone?.(item)}
            title="Mark as done"
            className="flex items-center gap-1 h-8 px-2.5 rounded-lg text-xs font-medium
              text-emerald-700 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 transition-colors"
          >
            <Check className="w-3.5 h-3.5" />
            Done
          </button>
          <OverflowMenu item={item} onOpen={open} onQuickView={onQuickView} />
        </div>
      ) : (
        <span className="text-xs font-medium text-slate-500 bg-slate-100 px-2 py-1 rounded-md shrink-0">
          {item.statusName}
        </span>
      )}
    </div>
  );
}

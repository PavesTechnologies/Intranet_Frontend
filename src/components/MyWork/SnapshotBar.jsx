// src/components/MyWork/SnapshotBar.jsx
import React from "react";
import { AlertCircle, Calendar, CalendarClock, LayoutList, Ban } from "lucide-react";
import { useMyWorkStore } from "../../pages/Projects/MyWork/hooks/myWorkStore";

const CHIPS = [
  {
    key: "overdue", label: "Overdue", hint: "Past due date", icon: AlertCircle,
    tile: "bg-red-50 text-red-600", count: "text-red-600",
    ring: "ring-red-500 border-red-200 bg-red-50/60",
  },
  {
    key: "dueToday", label: "Due Today", hint: "Finish today", icon: Calendar,
    tile: "bg-orange-50 text-orange-600", count: "text-orange-600",
    ring: "ring-orange-500 border-orange-200 bg-orange-50/60",
  },
  {
    key: "dueThisWeek", label: "This Week", hint: "Due in 7 days", icon: CalendarClock,
    tile: "bg-amber-50 text-amber-600", count: "text-amber-600",
    ring: "ring-amber-500 border-amber-200 bg-amber-50/60",
  },
  {
    key: "allActive", label: "All Active", hint: "Open items", icon: LayoutList,
    tile: "bg-indigo-50 text-indigo-600", count: "text-indigo-700",
    ring: "ring-indigo-500 border-indigo-200 bg-indigo-50/60",
  },
  {
    key: "blocked", label: "Blocked", hint: "Needs unblocking", icon: Ban,
    tile: "bg-slate-100 text-slate-600", count: "text-slate-700",
    ring: "ring-slate-500 border-slate-300 bg-slate-100/70",
  },
];

const countMap = (snapshot) => ({
  overdue:     snapshot?.overdueCount     ?? 0,
  dueToday:    snapshot?.dueTodayCount    ?? 0,
  dueThisWeek: snapshot?.dueThisWeekCount ?? 0,
  allActive:   snapshot?.allActiveCount   ?? 0,
  blocked:     snapshot?.blockedCount     ?? 0,
});

export default function SnapshotBar({ snapshot }) {
  const { activeChip, setActiveChip, clearChip } = useMyWorkStore();
  const counts = countMap(snapshot);

  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 mb-6">
      {CHIPS.map(({ key, label, hint, icon: Icon, tile, count: countColor, ring }) => {
        // "All Active" is the "no chip" state — it clears the urgency filter.
        const isActive = key === "allActive" ? !activeChip : activeChip === key;
        const count = counts[key];

        return (
          <button
            key={key}
            type="button"
            aria-pressed={isActive}
            onClick={() => (key === "allActive" ? clearChip() : setActiveChip(key))}
            className={`group relative flex items-center gap-3 px-4 py-3.5 rounded-xl border text-left
              transition-all duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500
              ${isActive
                ? `ring-2 ring-offset-0 ${ring} shadow-sm`
                : "bg-white border-slate-200 hover:border-slate-300 hover:shadow-sm"}`}
          >
            <span className={`flex items-center justify-center w-10 h-10 rounded-lg shrink-0 ${tile}`}>
              <Icon className="w-5 h-5" />
            </span>
            <span className="min-w-0">
              <span className={`block text-2xl font-bold leading-none tabular-nums
                ${count === 0 ? "text-slate-300" : countColor}`}>
                {count}
              </span>
              <span className="block text-xs font-semibold text-slate-700 mt-1">{label}</span>
              <span className="block text-[11px] text-slate-400 truncate">{hint}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}

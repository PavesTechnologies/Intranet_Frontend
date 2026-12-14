import React, { useEffect, useRef, useState } from "react";
import Pagination from "../../components/Pagination/pagination";
import { TimesheetGroup } from "./TimesheetGroup";
import { CalendarClock, Plus } from "lucide-react";
import LoadingSpinner from "../../components/LoadingSpinner";
import WeeklyEntryModal from "./WeeklyEntry/WeeklyEntryModal";
import { showStatusToast } from "../../components/toastfy/toast";
import { useHolidays } from "./hooks/useHolidays";
import { useExpandedWeeks } from "./hooks/useExpandedWeeks";
import { useAllowedDayCheck } from "./hooks/useAllowedDayCheck";

const TimesheetTable = ({
  loading,
  data,
  totalPages,
  currentPage,
  setCurrentPage,
  mapWorkType,
  refreshData,
  projectInfo,
  getWeeklyStatusColor,
  toolbar = null,
  hasFilters = false,
  // When the page shows "New timesheet" in its own header, it bumps this number to open the
  // form, and the table hides its own button. The allowed-day check still runs here.
  newRequest = null,
}) => {
  const [weeklyEntryOpen, setWeeklyEntryOpen] = useState(false);
  const { holidaysMap, loading: holidayLoading } = useHolidays();
  const { expandedWeeks, toggleWeek } = useExpandedWeeks();
  const { hasAnyAllowedDay } = useAllowedDayCheck(holidaysMap);

  const handleOpenWeeklyEntry = () => {
    if (!hasAnyAllowedDay()) {
      showStatusToast("No dates available for timesheet entry", "error");
      return;
    }
    setWeeklyEntryOpen(true);
  };

  const lastRequest = useRef(newRequest);
  useEffect(() => {
    if (newRequest == null || newRequest === lastRequest.current) return;
    lastRequest.current = newRequest;
    handleOpenWeeklyEntry();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [newRequest]);

  return (
    <section className="overflow-hidden rounded-2xl border border-slate-100 bg-white shadow-[0_1px_2px_rgba(10,0,130,0.04),0_10px_30px_-18px_rgba(10,0,130,0.18)]">
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 p-3">
        {toolbar}
        {newRequest == null && (
        <button
          type="button"
          onClick={handleOpenWeeklyEntry}
          disabled={holidayLoading}
          className="ml-auto inline-flex h-9 shrink-0 items-center gap-1.5 rounded-md bg-brand-primary px-3.5 text-sm font-medium text-white transition-colors hover:bg-brand-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary/40 focus-visible:ring-offset-1 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Plus size={16} aria-hidden="true" />
          New timesheet
        </button>
        )}
      </div>

      <WeeklyEntryModal
        isOpen={weeklyEntryOpen}
        onClose={() => setWeeklyEntryOpen(false)}
        projectInfo={projectInfo}
        holidaysMap={holidaysMap}
        onSaved={async () => {
          await refreshData?.();
        }}
      />

      <div className="p-3">
        {loading ? (
          <LoadingSpinner text="Loading timesheets..." />
        ) : data.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 py-14 text-center">
            <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#0A0082]/10 text-[#0A0082]">
              <CalendarClock size={20} aria-hidden="true" />
            </span>
            <p className="text-sm font-semibold text-[#0a174e]">
              {hasFilters ? "No timesheets match these filters" : "No timesheets yet"}
            </p>
            <p className="max-w-sm text-xs text-slate-500">
              {hasFilters
                ? "Try a different project name, date range or status."
                : "Start with “New timesheet” to log this week's hours."}
            </p>
          </div>
        ) : (
          <>
            <div className="overflow-hidden rounded-xl border border-gray-200 shadow-sm">
            {/* Column strip in the Expense tables' navy; the widths match the week rows below. */}
            <div className="flex items-center justify-between gap-3 bg-gradient-to-r from-blue-900 to-indigo-900 px-4 py-3 text-[11px] font-semibold uppercase tracking-wider text-white" aria-hidden="true">
              <span className="pl-[29px]">Week</span>
              <span className="flex items-center gap-3">
                <span className="w-20 text-right">Hours</span>
                <span className="w-36">Status</span>
                <span className="w-4" />
              </span>
            </div>
            {data.map((weekGroup) => {
              if (weekGroup.timesheets.length === 0) return null;
              const weekKey = weekGroup.weekStart;
              const isCollapsed = !expandedWeeks[weekKey];
              return (
                <TimesheetGroup
                  weekGroup={weekGroup}
                  key={weekKey}
                  mapWorkType={mapWorkType}
                  refreshData={refreshData}
                  projectInfo={projectInfo}
                  approvers={weekGroup.actionStatus}
                  getWeeklyStatusColor={getWeeklyStatusColor}
                  holidaysMap={holidaysMap}
                  isCollapsed={isCollapsed}
                  onToggleCollapse={() => toggleWeek(weekKey)}
                />
              );
            })}
            </div>

            {totalPages > 1 && (
              <Pagination
                currentPage={currentPage}
                totalPages={totalPages}
                onPrevious={() => setCurrentPage((prev) => Math.max(prev - 1, 1))}
                onNext={() =>
                  setCurrentPage((prev) => Math.min(prev + 1, totalPages))
                }
              />
            )}
          </>
        )}
      </div>
    </section>
  );
};

export { TimesheetTable };

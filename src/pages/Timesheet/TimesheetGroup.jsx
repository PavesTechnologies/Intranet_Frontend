import React, { useState, useEffect } from "react";
import StatusBadge from "../../components/status/statusbadge";
import EntriesTable from "./EntriesTable";
import {
  CheckCircle,
  XCircle,
  Clock,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Plus,
  Trash2,
  Lock,
  Users,
  TrendingUp,
  TrendingDown,
  Send,
  Layers,
} from "lucide-react";
import TsStatusBadge, { statusAccent } from "./components/TsStatusBadge";
import Tooltip from "../../components/status/Tooltip";
import { showStatusToast } from "../../components/toastfy/toast";
import api from "../../api/axiosInstance";
import { submitWeeklyTimesheet } from "./api";
import SelectedEntriesMenu from "./SelectedEntriesMenu";
import {
  dayKeyFor,
  getEntryRowIds,
  isDeletableRowId,
  isPendingRowId,
} from "./entrySelection";
import "react-datepicker/dist/react-datepicker.css";
import DatePicker from "react-datepicker";
import { addDays, startOfMonth } from "date-fns";

// Converts a "YYYY-MM-DD" string safely to a Date object in local Indian time
const parseLocalDate = (dateStr) => {
  if (!dateStr) return null;
  const [year, month, day] = dateStr.split("-").map(Number); // month is 0-based
  return new Date(year, month - 1, day, 0, 0, 0);
};

// Formats a Date to "YYYY-MM-DD" in local (India) time
const toLocalISODate = (date) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

export const ConfirmDialog = ({
  open,
  title,
  message,
  onConfirm,
  onCancel,
}) => {
  if (!open) return null;

  return (
    <div className="fixed inset-0 bg-black bg-opacity-30 flex justify-center items-center z-50">
      <div className="bg-white p-6 rounded shadow-lg max-w-sm w-full">
        <h2 className="text-lg font-semibold mb-4 text-left">{title}</h2> {" "}
        <p className="mb-6 text-left">{message}</p> {" "}
        <div className="flex justify-end space-x-3">
          <button
            onClick={onCancel}
            className="px-4 py-2 bg-gray-300 rounded hover:bg-gray-400"
          >
                        Cancel {" "}
          </button>
          <button
            onClick={onConfirm}
            className="px-4 py-2 bg-red-600 text-white rounded hover:bg-red-700"
          >
                        Confirm {" "}
          </button>
        </div>
      </div>
    </div>
  );
};

const formatDate = (dateStr) => {
  const date = new Date(dateStr);
  const dayOfWeek = date.getDay();
  return {
    // The original formatted string
    text: date.toLocaleDateString("en-US", {
      weekday: "short",
      day: "numeric",
      month: "short",
    }), // Check if day is Sunday (0) or Saturday (6)
    isWeekend: dayOfWeek === 0 || dayOfWeek === 6,
    weekday: date.toLocaleDateString("en-US", { weekday: "short" }),
    day: date.getDate(),
  };
};

const formatWeekRange = (weekRange) => {
  return weekRange;
};

// Function to get week number of the year
const getWeekNumber = (date) => {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() + 3 - ((d.getDay() + 6) % 7));
  const week1 = new Date(d.getFullYear(), 0, 4);
  return (
    1 +
    Math.round(
      ((d.getTime() - week1.getTime()) / 86400000 -
        3 +
        ((week1.getDay() + 6) % 7)) /
        7,
    )
  );
};

// Function to get month name
const getMonthName = (date) => {
  return new Date(date).toLocaleDateString("en-US", { month: "long" });
};

const calculateTotalHours = (entries) => {
  let totalMinutes = 0;
  entries.forEach((entry) => {
    try {
      let start, end; // Handle time-only strings (HH:MM:SS or HH:MM:SS.mmm)

      if (/^\d{2}:\d{2}:\d{2}(\.\d{3})?$/.test(entry.fromTime)) {
        const [startHours, startMinutes, startSeconds] =
          entry.fromTime.split(":");
        start = new Date(
          0,
          0,
          0,
          parseInt(startHours),
          parseInt(startMinutes),
          parseInt(startSeconds.split(".")[0]),
        );
      } else {
        start = new Date(entry.fromTime);
      }
      if (/^\d{2}:\d{2}:\d{2}(\.\d{3})?$/.test(entry.toTime)) {
        const [endHours, endMinutes, endSeconds] = entry.toTime.split(":");
        end = new Date(
          0,
          0,
          0,
          parseInt(endHours),
          parseInt(endMinutes),
          parseInt(endSeconds.split(".")[0]),
        );
      } else {
        end = new Date(entry.toTime);
      }

      if (!isNaN(start.getTime()) && !isNaN(end.getTime())) {
        totalMinutes += (end - start) / (1000 * 60);
      }
    } catch (error) {
      console.error("Error calculating hours for entry:", entry, error);
    }
  });
  return (totalMinutes / 60).toFixed(2);
};

const TimesheetGroup = ({
  weekGroup,
  timesheetId,
  workDate,
  entries,
  status,
  mapWorkType,
  emptyTimesheet,
  refreshData,
  projectInfo,
  getWeeklyStatusColor,
  holidaysMap = {},
  approvers = [
    { approverName: "Dummy Approver1", status: "Pending" },
    { approverName: "Dummy Approver2", status: "Approved" },
  ],
  isCollapsed,
  onToggleCollapse,
  onApproveDay,
}) => {
  const collapsible = typeof onToggleCollapse === "function";
  const showBody = !collapsible || !isCollapsed;
  // Editing affordances (select, add entry, delete) belong to the employee's
  // own timesheet page only. The Manager / Reporting-Manager / Admin approval
  // views mount this same component from /managerapproval and must stay
  // read-only — matches EntriesTable's `showActions` guard.
  const isEmployeeView = window.location.pathname === "/timesheets";
  const isWeeklyFormat = weekGroup && weekGroup.timesheets;
  const weekData = isWeeklyFormat ? weekGroup : null;
  const dailyData = !isWeeklyFormat
    ? { timesheetId, workDate, entries, status }
    : null;

  const [entriesState, setEntriesState] = useState(
    isWeeklyFormat ? [] : entries,
  );
  const [selectedEntryIds, setSelectedEntryIds] = useState([]);
  const [pendingEntries, setPendingEntries] = useState([]);
  const [timesheetIdAdding, setTimesheetIdAdding] = useState(null);
  const [loadingHolidays, setLoadingHolidays] = useState(false);
  const [date, setDate] = useState(
    isWeeklyFormat ? weekData.weekStart : workDate,
  );
  const [editDateIndex, setEditDateIndex] = useState(null);
  const [approvingDay, setApprovingDay] = useState(null); // per-day overturn (re-approve) in flight
  // Which day's entries are currently selectable, namespaced so the draft
  // panel (timesheetId === undefined) can't collide with a real day.
  const [selection, setSelection] = useState({ key: null, timesheetId: null });
  // Employee view: each day of the week starts collapsed behind a chevron.
  // Approver views are unaffected — their days are always open.
  const [openDays, setOpenDays] = useState({});
  const toggleDayOpen = (id) =>
    setOpenDays((prev) => ({ ...prev, [id]: !prev[id] }));
  const [isConfirmOpen, setIsConfirmOpen] = useState(false);
  // Timesheet-level (whole day) delete — separate from the entry-level delete above.
  const [timesheetToDelete, setTimesheetToDelete] = useState(null);
  const [deletingTimesheet, setDeletingTimesheet] = useState(false);
  const [isSubmittingWeek, setIsSubmittingWeek] = useState(false);

  // Check if submit button should be disabled
  const isSubmitDisabled = () => {
    if (!isWeeklyFormat || !weekData) return true;

    const weeklyStatus = weekData.status?.toUpperCase();

    if (
      weeklyStatus === "SUBMITTED" ||
      weeklyStatus === "PARTIALLY APPROVED" ||
      weeklyStatus === "APPROVED"
    ) {
      const allSubmitted = weekData.timesheets.every(
        (ts) => ts.status?.toUpperCase() !== "DRAFT",
      );
      return allSubmitted;
    }

    return false; // Enabled for DRAFT or other statuses
  }; // Get the button text based on status

  const getSubmitButtonText = () => {
    if (!isWeeklyFormat || !weekData) return "SUBMIT WEEK";

    const weeklyStatus = weekData.status?.toUpperCase();

    if (weeklyStatus === "APPROVED") {
      return "This week is approved. Nothing left to submit.";
    }
    if (weeklyStatus === "PARTIALLY APPROVED") {
      return "Submitted. Some days are approved, the rest are waiting for approval.";
    }
    if (weeklyStatus === "SUBMITTED") {
      return "Submitted. Waiting for approval.";
    }

    return "SUBMIT WEEK";
  }; // Handle weekly submission

  const handleSubmitWeek = async () => {
    if (!isWeeklyFormat) return; // Get all timesheet IDs for the week

    const timesheetIds = weekData.timesheets.map((ts) => ts.timesheetId);

    if (timesheetIds.length === 0) {
      showStatusToast("No timesheets to submit", "error");
      return;
    }

    try {
      setIsSubmittingWeek(true);
      await submitWeeklyTimesheet(timesheetIds);
      if (refreshData) await refreshData();
    } catch (error) {
      showStatusToast("Failed to submit weekly timesheet", "error");
    } finally {
      setIsSubmittingWeek(false);
    }
  };

  // Calculate total hours based on format
  const totalHours = isWeeklyFormat
    ? weekData.totalHours.toFixed(2)
    : calculateTotalHours(entriesState);

  const handleAddEntryDaily = () => {
    setTimesheetIdAdding(timesheetId);
  };

  const handleAddEntryWeekly = (id) => {
    setTimesheetIdAdding(id);
    setOpenDays((prev) => ({ ...prev, [id]: true })); // reveal a collapsed day
  };

  const handleDeleteClick = () => {
    if (selectedEntryIds.length === 0) {
      showStatusToast("No entries selected for deletion.", "error");
      return;
    }

    setIsConfirmOpen(true);
  };

  const toggleDateChange = (e) => {
    if (status?.toLowerCase() === "approved") return; // prevent date change if approved
    setEditDateIndex((prev) => (prev === null ? 0 : null));
  };

  const handleConfirmDelete = async () => {
    setIsConfirmOpen(false);

    const pendingIds = selectedEntryIds.filter(isPendingRowId);
    // `new-<idx>` placeholders are render-time fallbacks, not real entry ids —
    // isDeletableRowId keeps them out of the delete request.
    const realIds = selectedEntryIds.filter(
      (id) => !isPendingRowId(id) && isDeletableRowId(id),
    );

    // 1. Local-only removal for pending (draft) entries — no backend call.
    if (pendingIds.length > 0) {
      setPendingEntries((prev) =>
        prev.filter((e) => !pendingIds.includes(e.timesheetEntryId)),
      );
    }

    // 2. Backend call only when there are persisted ids AND a valid target timesheet.
    //    Selection is scoped to one timesheet at a time, so we only ever delete
    //    from that timesheet's URL — never fan out across the week.
    const targetTimesheetId = selection.timesheetId ?? timesheetId;

    try {
      let responseText = "";

      if (realIds.length > 0 && targetTimesheetId) {
        const response = await api.delete(
          `${
            window.__APP_CONFIG__.TIMESHEET_API_ENDPOINT
          }/api/timesheet/deleteEntries/${targetTimesheetId}`,
          {
            data: { entryIds: realIds },
          },
        );

        const data = response.data;
        responseText = typeof data === "string" ? data : data?.message || "";

        if (responseText) showStatusToast(responseText, "success");
        if (refreshData) await refreshData();
      } else if (pendingIds.length > 0) {
        showStatusToast("Entry deleted successfully", "success");
      }

      setSelectedEntryIds([]);
      setSelection({ key: null, timesheetId: null });
    } catch (error) {
      const respData = error.response?.data;
      const message =
        (typeof respData === "string" ? respData : respData?.message) ||
        error.message ||
        "Error deleting entries";
      showStatusToast(message, "error");
    }
  };

  const handleCancelDelete = () => {
    setIsConfirmOpen(false);
  };

  // ---- Timesheet-level delete (removes the whole day, not single entries) ----
  // The backend has no "delete timesheet" route: deleteEntries drops the timesheet
  // itself once its last entry is gone, so we send every entry id for that day.
  const getEntryIds = (timesheet) =>
    (timesheet?.entries || [])
      .map((e) => e.timesheetEntryId ?? e.timesheetEntryid ?? e.id)
      .filter((id) => id != null);

  // Locked = already reviewed. Both spellings of "partially approved" are in
  // circulation (the API sends the underscore form in places).
  const isStatusLocked = (value) => {
    const s = value?.toLowerCase().replace(/_/g, " ");
    return s === "approved" || s === "partially approved";
  };

  // A day is locked by the same rule the backend enforces on add/update/delete
  // (TimeSheetService.loadEditableTimesheet): the day is approved or partially
  // approved, its WEEK is, or it was created automatically for a holiday/leave.
  // Returns the reason shown to the user, or null when the day is editable.
  const weekLocked = isWeeklyFormat && isStatusLocked(weekData?.status);
  const statusWords = (value) => value?.toLowerCase().replace(/_/g, " ");
  const dayLockReason = (timesheet) => {
    if (timesheet?.defaultHolidayTimesheet || timesheet?.isLeaveTimesheet) {
      return "This day was created automatically for a holiday or leave, so it can't be edited.";
    }
    if (isStatusLocked(timesheet?.status)) {
      return `This day is ${statusWords(timesheet.status)}, so it can't be edited.`;
    }
    if (weekLocked) {
      return `This week is ${statusWords(weekData.status)}, so its days can't be edited.`;
    }
    return null;
  };
  const isDayLocked = (timesheet) => dayLockReason(timesheet) !== null;

  // Tooltip for the Locked label: why, and who approved it.
  const lockTooltip = (timesheet) => {
    const approvedBy = (timesheet?.actionStatus || [])
      .filter((a) => (a.status || "").toLowerCase() === "approved")
      .map((a) => a.approverName)
      .filter(Boolean);
    return (
      <div className="max-w-xs space-y-1 text-xs">
        <p className="font-semibold">Locked</p>
        <p>{dayLockReason(timesheet)}</p>
        {approvedBy.length > 0 && <p>Approved by {approvedBy.join(", ")}</p>}
      </div>
    );
  };

  // ---- Entry selection (day-scoped) ----
  // Counts are derived by intersecting with this day's row ids, never by
  // comparing lengths: after a refresh the ids change, and stale ids must
  // contribute 0 rather than corrupt the "all selected" state.
  const getDaySelection = (rowIds) => {
    const selectedForDay = rowIds.filter((id) => selectedEntryIds.includes(id));
    return {
      selectedForDay,
      allSelected:
        rowIds.length > 0 && selectedForDay.length === rowIds.length,
      someSelected:
        selectedForDay.length > 0 && selectedForDay.length < rowIds.length,
    };
  };

  // What a Delete would actually remove — `new-<idx>` placeholders are dropped,
  // so the confirmation copy can never promise more than the request sends.
  const deletableSelectedCount =
    selectedEntryIds.filter(isDeletableRowId).length;

  // Ticking a day replaces the selection wholesale, so ticking day B clears
  // day A in the same commit. Unticking individual rows leaves `selection.key`
  // alone, which is what keeps cherry-picking possible.
  const toggleDaySelectAll = (targetTimesheetId, checked, rowIds) => {
    if (!checked) {
      setSelectedEntryIds([]);
      setSelection({ key: null, timesheetId: null });
      return;
    }
    setSelection({
      key: dayKeyFor(targetTimesheetId),
      timesheetId: targetTimesheetId ?? null,
    });
    setSelectedEntryIds(rowIds);
    if (targetTimesheetId != null)
      setOpenDays((prev) => ({ ...prev, [targetTimesheetId]: true }));
  };

  // Ticking one row: a row from another day starts a fresh selection for this day,
  // so a bulk delete never mixes days.
  const toggleDayRow = (targetTimesheetId, rowId, checked) => {
    const key = dayKeyFor(targetTimesheetId);
    if (selection.key !== key) {
      if (!checked) return;
      setSelection({ key, timesheetId: targetTimesheetId ?? null });
      setSelectedEntryIds([rowId]);
      return;
    }
    const next = checked
      ? [...new Set([...selectedEntryIds, rowId])]
      : selectedEntryIds.filter((id) => id !== rowId);
    setSelectedEntryIds(next);
    if (!next.length) setSelection({ key: null, timesheetId: null });
  };

  // Bulk props for EntriesTable — only when the day has more than one row to pick from.
  const bulkFor = (targetTimesheetId, rowIds, sel, canSelect, label) =>
    canSelect && rowIds.length > 1
      ? {
          checked: selection.key === dayKeyFor(targetTimesheetId) && sel.allSelected,
          indeterminate: selection.key === dayKeyFor(targetTimesheetId) && sel.someSelected,
          onToggleAll: (checked) => toggleDaySelectAll(targetTimesheetId, checked, rowIds),
          onToggleRow: (rowId, checked) => toggleDayRow(targetTimesheetId, rowId, checked),
          label,
        }
      : null;

  const handleDeleteTimesheetClick = (timesheet) => {
    if (getEntryIds(timesheet).length === 0) {
      showStatusToast("This day has no entries to delete.", "error");
      return;
    }
    setTimesheetToDelete(timesheet);
  };

  const handleConfirmDeleteTimesheet = async () => {
    const target = timesheetToDelete;
    if (!target || deletingTimesheet) return;

    const entryIds = getEntryIds(target);
    if (entryIds.length === 0) {
      showStatusToast("This day has no entries to delete.", "error");
      setTimesheetToDelete(null);
      return;
    }

    setDeletingTimesheet(true);
    try {
      const response = await api.delete(
        `${
          window.__APP_CONFIG__.TIMESHEET_API_ENDPOINT
        }/api/timesheet/deleteEntries/${target.timesheetId}`,
        { data: { entryIds } },
      );

      const data = response.data;
      const message =
        (typeof data === "string" ? data : data?.message) ||
        "Timesheet deleted successfully";
      showStatusToast(message, "success");

      // Drop any UI state that pointed at the timesheet we just removed,
      // otherwise selection/add-entry stay bound to a dead id after refresh.
      if (selection.key === dayKeyFor(target.timesheetId)) {
        setSelection({ key: null, timesheetId: null });
        setSelectedEntryIds([]);
      }
      if (timesheetIdAdding === target.timesheetId) setTimesheetIdAdding(null);

      setTimesheetToDelete(null);
      if (refreshData) await refreshData();
    } catch (error) {
      const respData = error.response?.data;
      const message =
        (typeof respData === "string" ? respData : respData?.message) ||
        error.message ||
        "Failed to delete timesheet";
      showStatusToast(message, "error");
    } finally {
      setDeletingTimesheet(false);
    }
  };

  const approveStatus = approvers.every(
    (a) => a.status?.toUpperCase() === "APPROVED",
  ); // Get current status and date display

  const currentStatus = isWeeklyFormat ? weekData.status : status;
  const currentDate = isWeeklyFormat
    ? weekData.weekRange
    : formatDate(date).text; // Get week number and month for weekly format

  const weekNumber = isWeeklyFormat ? weekData.weekNumber : null;
  const monthName = isWeeklyFormat ? weekData.monthName : null;
  const year = isWeeklyFormat ? weekData.year : null; // Custom status badge with correct colors

  const CustomStatusBadge = ({ label, size = "sm" }) => (
    <TsStatusBadge status={label} size={size} />
  );

  const formatApproverTooltip = (approvers) => {
    if (!approvers || approvers.length === 0) {
      return <p className="text-gray-400">No approver data</p>;
    }
    const approved = approvers.filter(
      (a) => a.status?.toUpperCase() === "APPROVED",
    );
    const rejected = approvers.filter(
      (a) => a.status?.toUpperCase() === "REJECTED",
    );
    const pending = approvers.filter(
      (a) =>
        a.status?.toUpperCase() === "PENDING" ||
        a.status?.toUpperCase() === "SUBMITTED",
    );

    return (
      <div className="space-y-2 text-xs">
        {approved.length > 0 && (
          <div>
            <div className="flex items-center gap-1 font-medium text-green-400">
                            <CheckCircle size={14} /> Approved by:
            </div>
            <ul className="list-disc list-inside text-gray-200 ml-4">
              {approved.map((a) => (
                <li key={a.approverName}>{a.approverName}</li>
              ))}
            </ul>
          </div>
        )}
        {pending.length > 0 && (
          <div>
            <div className="flex items-center gap-1 font-medium text-yellow-400">
                            <Clock size={14} /> Yet to be approved by:
            </div>
            <ul className="list-disc list-inside text-gray-200 ml-4">
              {pending.map((a) => (
                <li key={a.approverName}>{a.approverName}</li>
              ))}
            </ul>
          </div>
        )}
        {rejected.length > 0 && (
          <div>
            <div className="flex items-center gap-1 font-medium text-red-400">
                            <XCircle size={14} /> Rejected by: {" "}
            </div>
            <ul className="list-disc list-inside text-gray-200 ml-4">
              {rejected.map((a) => (
                <li key={a.approverName}>
                  <span>{a.approverName}</span>
                  {a.comments && a.comments.trim() !== "" && (
                    <div className="text-[11px] text-gray-300 italic mt-0.5 ml-1">
                      Reason : {a.comments}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    );
  };

  // First and last date of the current month
  const today = new Date();
  const firstDateOfMonth = new Date(today.getFullYear(), today.getMonth(), 1)
    .toISOString()
    .split("T")[0];
  const lastDateOfMonth = new Date(today.getFullYear(), today.getMonth() + 1, 0)
    .toISOString()
    .split("T")[0];
  const todaysDate = today.toISOString().split("T")[0]; // helper to normalize date string to yyyy-mm-dd

  const normalize = (d) => {
    if (!d) return "";
    return new Date(d).toISOString().split("T")[0];
  };

  // Daily ("+ New Timesheet") panel: its rows live in pendingEntries until the
  // timesheet is created, so they are selectable exactly like persisted ones.
  const draftRowIds = getEntryRowIds(entriesState, pendingEntries);
  const draftSelection = getDaySelection(draftRowIds);
  const canSelectDraft =
    !isWeeklyFormat &&
    isEmployeeView &&
    !isStatusLocked(currentStatus) &&
    draftRowIds.length > 0;

  return (
    <div
      className={
        isWeeklyFormat
          ? "overflow-visible border-b border-gray-100 bg-white text-xs last:border-b-0"
          : "mb-2 overflow-visible rounded-xl border border-gray-200 bg-white text-xs shadow-sm"
      }
    >
      {/* Week header: one compact row — range, week no., change, hours, status */}
      {isWeeklyFormat && (
        <div
          className={`border-l-[3px] px-4 py-3 ${statusAccent(currentStatus)} ${showBody ? "bg-indigo-50/40" : ""} ${collapsible ? `cursor-pointer transition-colors ${showBody ? "" : "hover:bg-gray-50/80"} focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-primary/40` : ""}`}
          onClick={collapsible ? () => onToggleCollapse() : undefined}
          onKeyDown={
            collapsible
              ? (e) => {
                  if (e.target !== e.currentTarget) return;
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    onToggleCollapse();
                  }
                }
              : undefined
          }
          role={collapsible ? "button" : undefined}
          tabIndex={collapsible ? 0 : undefined}
          aria-expanded={collapsible ? !isCollapsed : undefined}
        >
          <div className="flex items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-2.5">
              {collapsible &&
                (isCollapsed ? (
                  <ChevronRight size={16} className="shrink-0 text-gray-400" aria-hidden="true" />
                ) : (
                  <ChevronDown size={16} className="shrink-0 text-gray-400" aria-hidden="true" />
                ))}
              <span className="truncate text-[13px] font-semibold text-[#0a174e]">
                {weekData.weekRange}
              </span>
              <span className="hidden shrink-0 rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-indigo-700 sm:inline">
                Week {weekGroup.weekId || weekNumber}
              </span>
            </div>
            <div className="flex shrink-0 items-center gap-3">
              {weekData.hoursDifference !== undefined &&
                weekData.hoursDifference > 0 && (
                  <span
                    className={`hidden items-center gap-1 text-xs md:inline-flex ${
                      weekData.differenceType === "increase"
                        ? "text-emerald-600"
                        : weekData.differenceType === "decrease"
                          ? "text-red-600"
                          : "text-gray-500"
                    }`}
                    title="Change in hours compared with the previous week"
                  >
                    {weekData.differenceType === "decrease" ? (
                      <TrendingDown size={13} aria-hidden="true" />
                    ) : (
                      <TrendingUp size={13} aria-hidden="true" />
                    )}
                    {weekData.differenceType === "decrease" ? "−" : "+"}
                    {weekData.hoursDifference.toFixed(1)}h
                    <span className="text-gray-400">vs last week</span>
                  </span>
                )}
              <span className="w-20 text-right text-[13px] font-bold tabular-nums text-[#0a174e]" title="Total hours this week">
                {totalHours}
                <span className="ml-0.5 text-xs font-medium text-gray-500">h</span>
              </span>
              <span className="flex w-36 justify-start">
                <CustomStatusBadge label={currentStatus} size="sm" />
              </span>
              {isEmployeeView && (
                <span
                  className={`inline-flex w-4 items-center text-gray-400 ${weekLocked ? "" : "invisible"}`}
                  title={`This week is ${statusWords(currentStatus)}, so its days can't be edited.`}
                  aria-label="Week locked"
                >
                  <Lock size={14} />
                </span>
              )}
            </div>
          </div>
        </div>
      )}
      {showBody && (
        <>
      <div
        className={
          !isWeeklyFormat
            ? "relative flex items-center mb-1 mx-4 min-h-12"
            : "flex justify-between items-center mb-1 mx-4"
        }
      >
                {/* Daily format header */}
        {!isWeeklyFormat && (
          <>
            <div className="absolute left-0 top-1/2 flex -translate-y-1/2 items-center gap-3">
            {canSelectDraft && draftSelection.selectedForDay.length > 0 && (
              <SelectedEntriesMenu
                count={draftSelection.selectedForDay.length}
                onDelete={handleDeleteClick}
                disabled={deletingTimesheet}
                label="Actions for the selected entries"
              />
            )}
            {editDateIndex === timesheetId &&
            emptyTimesheet &&
            status?.toLowerCase() !== "approved" ? (
              <div className="relative">
                <DatePicker
                  selected={date ? parseLocalDate(date) : null}
                  onChange={(selectedDate) => {
                    if (!selectedDate) return;

                    const iso = toLocalISODate(selectedDate);
                    // 🧩 Future date guard (defensive — maxDate already blocks the click)
                    if (iso > toLocalISODate(new Date())) {
                      showStatusToast(
                        "Future date — Timesheet not allowed",
                        "error",
                      );
                      return;
                    }
                    const holiday = holidaysMap[iso];
                    const day = selectedDate.getDay(); // 0=Sunday, 6=Saturday
                    // 🧩 Weekend check (Saturday/Sunday)

                    if (day === 0 || day === 6) {
                      // Weekend, but check if allowed in holiday list
                      if (!holiday || holiday.submitTimesheet === false) {
                        showStatusToast(
                          "Weekend — Timesheet not allowed",
                          "error",
                        );
                        return;
                      }
                    } // 🧩 Regular holiday check

                    if (holiday && holiday.submitTimesheet === false) {
                      showStatusToast(
                        `Holiday: ${holiday.holidayName} — timesheet not allowed`,
                        "error",
                      );
                      return;
                    } // ✅ If allowed, set date

                    setDate(iso);
                    setEditDateIndex(null);
                  }}
                  open
                  onClickOutside={() => setEditDateIndex(null)}
                  calendarClassName="timesheet-datepicker shadow-lg rounded-xl border border-gray-200 p-2 z-[9999]"
                  popperClassName="z-[9999]"
                  shouldCloseOnSelect={true}
                  showPopperArrow={false}
                  popperPlacement="top-start"
                  minDate={startOfMonth(
                    parseLocalDate(toLocalISODate(new Date())),
                  )}
                  // Future dates are not allowed: cap at today (current month only).
                  maxDate={parseLocalDate(toLocalISODate(new Date()))}
                  calendarStartDay={1} // Monday first (Indian style)
                  renderCustomHeader={({ date }) => (
                    <div className="text-center font-semibold text-indigo-600 mb-1">
                      {date.toLocaleDateString("en-IN", {
                        month: "long",
                        year: "numeric",
                      })}
                    </div>
                  )} // ✅ Determine background color dynamically
                  dayClassName={(dateObj) => {
                    const iso = toLocalISODate(dateObj);
                    const holiday = holidaysMap[iso];
                    const day = dateObj.getDay(); // 0=Sunday, 6=Saturday
                    // --- 0️⃣ Out-of-range days (previous month + future): low-color ---
                    const todayIso = toLocalISODate(new Date());
                    const monthStartIso = toLocalISODate(
                      startOfMonth(parseLocalDate(todayIso)),
                    );
                    if (iso < monthStartIso || iso > todayIso) {
                      return "text-gray-300 cursor-not-allowed opacity-50";
                    }
                    // --- 1️⃣ Weekends ---

                    if (day === 0 || day === 6) {
                      // Check if weekend has holiday override
                      if (holiday && holiday.submitTimesheet === true) {
                        return "bg-green-200 text-green-800 rounded-full font-semibold hover:bg-green-300 transition-all";
                      } else {
                        return "bg-yellow-100 text-yellow-800 rounded-full font-semibold hover:bg-yellow-200 transition-all cursor-not-allowed";
                      }
                    } // --- 2️⃣ Holidays ---

                    if (holiday && holiday.submitTimesheet === false) {
                      return "bg-red-200 text-red-800 rounded-full font-semibold hover:bg-red-300 transition-all cursor-not-allowed";
                    }
                    if (holiday && holiday.submitTimesheet === true) {
                      return "bg-green-200 text-green-800 rounded-full font-semibold hover:bg-green-300 transition-all";
                    } // --- 3️⃣ Default ---

                    return "hover:bg-blue-100 text-gray-700 transition-all";
                  }} // ✅ Tooltip (hover)
                  renderDayContents={(day, dateObj) => {
                    const iso = toLocalISODate(dateObj);
                    const holiday = holidaysMap[iso];
                    const dayName = dateObj.toLocaleDateString("en-IN", {
                      weekday: "long",
                    });
                    const isWeekend =
                      dateObj.getDay() === 0 || dateObj.getDay() === 6;

                    let tooltipText = "";
                    if (holiday) {
                      tooltipText =
                        holiday.holidayDescription || holiday.holidayName;
                    } else if (isWeekend) {
                      tooltipText = `${dayName} — Weekend`;
                    }

                    return (
                      <div
                        className="relative group flex h-full w-full items-center justify-center cursor-pointer"
                        title={tooltipText}
                      >
                        {day}
                        {tooltipText && (
                          <div className="absolute -bottom-7 left-1/2 transform -translate-x-1/2 bg-gray-800 text-white text-xs px-2 py-1 rounded opacity-0 group-hover:opacity-100 transition-opacity whitespace-nowrap z-[9999]">
                            {tooltipText}
                          </div>
                        )}
                      </div>
                    );
                  }}
                />
                                {/* ✅ Legend */}
                <div className="mt-2 flex gap-4 text-xs justify-center">
                  <div className="flex items-center gap-1">
                    <span className="w-3 h-3 rounded-full bg-green-400"></span>
                                      <span>Allowed</span> {" "}
                  </div>
                  <div className="flex items-center gap-1">
                    <span className="w-3 h-3 rounded-full bg-red-400"></span>
                                    <span>Blocked</span> {" "}
                  </div>
                  <div className="flex items-center gap-1">
                    <span className="w-3 h-3 rounded-full bg-yellow-300"></span>
                                        <span>Weekend</span>
                  </div>
                </div>
              </div>
            ) : (
              <div
                onClick={() =>
                  status?.toLowerCase() !== "approved" &&
                  setEditDateIndex(timesheetId)
                }
                className={`whitespace-nowrap text-gray-500 font-semibold ${
                  status?.toLowerCase() !== "approved"
                    ? "cursor-pointer hover:text-blue-600"
                    : "cursor-not-allowed"
                }`}
              >
                {currentDate}
              </div>
            )}
            </div>
            <div className="absolute left-1/2 top-1/2 flex -translate-x-1/2 -translate-y-1/2 items-center gap-2">
              <span className="font-medium text-gray-700">
                Total hours : {totalHours} hrs
              </span>
              <CustomStatusBadge label={currentStatus} size="sm" />
              {isEmployeeView && weekLocked && (
                <span
                  className="inline-flex items-center text-gray-500"
                  title={`This week is ${statusWords(currentStatus)}, so its days can't be edited.`}
                  aria-label="Week locked"
                >
                  <Lock size={14} />
                </span>
              )}
            </div>
          </>
        )}
        {/* Daily format actions */}
        {!isWeeklyFormat &&
          isEmployeeView && (
            <div className="absolute right-0 top-1/2 flex -translate-y-1/2 items-center gap-2">
              <button
                onClick={handleAddEntryDaily}
                className="inline-flex items-center gap-1.5 rounded-lg border border-gray-200 px-3 py-1.5 text-sm font-medium text-[#263383] transition-colors hover:bg-[#f4f6fc] focus:outline-none disabled:opacity-50 disabled:cursor-not-allowed"
                type="button"
                disabled={isStatusLocked(currentStatus)}
                title={
                  isStatusLocked(currentStatus)
                    ? "Cannot edit approved timesheet"
                    : "Add Entry"
                }
              >
                <Plus size={16} className="flex-shrink-0" /> Add Entry
              </button>
            </div>
          )}
      </div>
      {isWeeklyFormat ? (
        // Render weekly timesheets — one "Daily entries" panel, like the History page
        <div className="border-l-4 border-blue-900 bg-gradient-to-b from-indigo-50/60 to-white px-3 py-3 sm:pl-8">
        <div className="overflow-visible rounded-xl border border-gray-200 bg-white shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-t-xl border-b border-gray-200 px-4 py-2.5">
            <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#0a174e]">
              <Layers size={14} className="text-blue-600" aria-hidden="true" />
              Daily entries
            </h3>
            <span className="text-[11px] font-medium text-gray-500">
              {weekData.timesheets.length} {weekData.timesheets.length === 1 ? "day" : "days"}
              <span className="mx-1.5" aria-hidden="true">·</span>
              <span className="font-bold text-[#0a174e]">{totalHours}h</span>
            </span>
          </div>
          <div className="divide-y divide-gray-100">
          {weekData.timesheets
            .sort((a, b) => new Date(a.workDate) - new Date(b.workDate))
            .map((timesheet, index) => {
              const rowIds = getEntryRowIds(timesheet.entries, pendingEntries);
              const daySelection = getDaySelection(rowIds);
              // Holiday / leave days render no EntriesTable at all, so a
              // checkbox there would toggle a table that doesn't exist.
              const canSelectDay =
                isEmployeeView &&
                !(
                  timesheet.defaultHolidayTimesheet ||
                  timesheet.isLeaveTimesheet
                ) &&
                !isDayLocked(timesheet) &&
                rowIds.length > 0;
              // Collapsible only on the employee page, and collapsed by default.
              const dayCollapsible = isEmployeeView;
              const dayOpen = dayCollapsible
                ? !!openDays[timesheet.timesheetId]
                : true;

              return (
              <div
                key={timesheet.timesheetId}
                data-day={timesheet.workDate}
                className="overflow-visible"
              >
                                {/* Individual Day Header */}
                <div
                  className={`${formatDate(timesheet.workDate).isWeekend ? "bg-amber-50/60" : timesheet.defaultHolidayTimesheet || timesheet.isLeaveTimesheet ? "bg-violet-50/60" : dayOpen && dayCollapsible ? "bg-gray-50/70" : "hover:bg-gray-50/60"} flex min-h-[52px] items-center justify-between gap-3 overflow-visible px-4 py-2 transition-colors`}
                >
                  {/* Selector first, then the date + hours it applies to */}
                  <div className="flex items-center gap-3">
                    {dayCollapsible && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleDayOpen(timesheet.timesheetId);
                        }}
                        aria-expanded={dayOpen}
                        aria-label={`${dayOpen ? "Collapse" : "Expand"} ${
                          formatDate(timesheet.workDate).text
                        }`}
                        className="-ml-1 shrink-0 rounded p-1 text-gray-400 transition-colors hover:bg-gray-100 hover:text-gray-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary/40"
                      >
                        {dayOpen ? (
                          <ChevronDown size={16} />
                        ) : (
                          <ChevronRight size={16} />
                        )}
                      </button>
                    )}
                    <span className="flex h-9 w-9 shrink-0 flex-col items-center justify-center rounded-lg bg-gradient-to-br from-blue-900 to-indigo-900 text-white shadow-sm" aria-hidden="true">
                      <span className="text-[8px] font-semibold uppercase leading-none opacity-80">
                        {formatDate(timesheet.workDate).weekday}
                      </span>
                      <span className="text-[13px] font-bold leading-tight">{formatDate(timesheet.workDate).day}</span>
                    </span>
                    <span className="flex flex-col">
                      <span className="whitespace-nowrap text-[13px] font-semibold text-[#0a174e]">
                        {formatDate(timesheet.workDate).text}
                      </span>
                      <span className="whitespace-nowrap text-[11px] font-semibold tabular-nums text-blue-700">
                        {timesheet.hoursWorked}h logged
                      </span>
                    </span>
                  </div>
                  {!(
                    timesheet.defaultHolidayTimesheet ||
                    timesheet.isLeaveTimesheet
                  ) ? (
                    <div className="flex items-center gap-2 relative overflow-visible">
                      {canSelectDay && daySelection.selectedForDay.length > 0 && (
                        <SelectedEntriesMenu
                          count={daySelection.selectedForDay.length}
                          onDelete={handleDeleteClick}
                          disabled={deletingTimesheet}
                          label={`Actions for the entries selected on ${formatDate(timesheet.workDate).text}`}
                        />
                      )}
                      <CustomStatusBadge label={timesheet.status} size="sm" />
                      {typeof onApproveDay === "function" &&
                        (timesheet.status || "").toUpperCase() === "REJECTED" && (
                          <button
                            type="button"
                            disabled={approvingDay === timesheet.timesheetId}
                            title="Re-approve this rejected day"
                            onClick={() => {
                              setApprovingDay(timesheet.timesheetId);
                              Promise.resolve(
                                onApproveDay(timesheet.timesheetId),
                              ).finally(() => setApprovingDay(null));
                            }}
                            className="inline-flex items-center gap-1 rounded-md bg-green-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-green-700 disabled:opacity-60 disabled:cursor-not-allowed"
                          >
                            <CheckCircle size={13} /> Approve
                          </button>
                        )}
                      {/* Show approval status tooltip if available */}
                      {timesheet.actionStatus &&
                        timesheet.actionStatus.length > 0 && (
                          <div
                            style={{
                              position: "relative",
                              display: "inline-block",
                            }}
                          >
                            <Tooltip
                              content={formatApproverTooltip(
                                timesheet.actionStatus,
                              )}
                            >
                              <span
                                className="inline-flex cursor-help items-center gap-1 whitespace-nowrap rounded px-1.5 py-0.5 text-xs text-gray-500 hover:bg-gray-100 hover:text-gray-700"
                                aria-label={`${timesheet.actionStatus.length} approver${timesheet.actionStatus.length > 1 ? "s" : ""}`}
                              >
                                <Users size={13} aria-hidden="true" />
                                {timesheet.actionStatus.length}
                              </span>
                            </Tooltip>
                          </div>
                        )}
                      {/* Locked day (approved / partially approved / week approved):
                          one clear label instead of faded Add Entry + Delete buttons */}
                      {isEmployeeView && isDayLocked(timesheet) && (
                        <Tooltip content={lockTooltip(timesheet)}>
                          <span
                            className="inline-flex cursor-help items-center gap-1 whitespace-nowrap rounded px-1.5 py-0.5 text-xs font-medium text-gray-500 hover:bg-gray-100"
                            aria-label={dayLockReason(timesheet)}
                          >
                            <Lock size={12} className="flex-shrink-0" /> Locked
                          </span>
                        </Tooltip>
                      )}
                      {/* Add Entry — available on draft/submitted/rejected days */}
                      {isEmployeeView && !isDayLocked(timesheet) && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleAddEntryWeekly(timesheet.timesheetId);
                            setOpenMenuId(null);
                          }}
                          disabled={isDayLocked(timesheet)}
                          className="inline-flex h-7 items-center gap-1 rounded-md px-2 text-xs font-medium text-brand-primary transition-colors hover:bg-indigo-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary/40 disabled:cursor-not-allowed disabled:opacity-40"
                          title="Add an entry to this day"
                        >
                          <Plus size={14} className="flex-shrink-0" aria-hidden="true" /> Add entry
                        </button>
                      )}
                      {/* Timesheet-level delete — removes the whole day */}
                      {isEmployeeView && !isDayLocked(timesheet) && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDeleteTimesheetClick(timesheet);
                          }}
                          disabled={
                            isDayLocked(timesheet) ||
                            getEntryIds(timesheet).length === 0 ||
                            deletingTimesheet
                          }
                          className="inline-flex h-7 w-7 items-center justify-center rounded-md text-gray-400 transition-colors hover:bg-red-50 hover:text-red-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-300 disabled:cursor-not-allowed disabled:opacity-40"
                          title={
                            isDayLocked(timesheet)
                              ? "Cannot delete approved timesheet"
                              : getEntryIds(timesheet).length === 0
                                ? "No entries to delete"
                                : "Delete this timesheet"
                          }
                          aria-label="Delete this timesheet"
                        >
                          <Trash2 size={15} aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  ) : formatDate(timesheet.workDate).isWeekend ? (
                    <CustomStatusBadge label="WeekEnd" size="sm" />
                  ) : timesheet.defaultHolidayTimesheet ? (
                    <CustomStatusBadge label="Holiday" size="sm" />
                  ) : (
                    <CustomStatusBadge label="Leave Day" size="sm" />
                  )}
                </div>
                                {/* Entries Table */}
                {dayOpen &&
                  !(
                  timesheet.defaultHolidayTimesheet ||
                  timesheet.isLeaveTimesheet
                  ) && (
                  <div className="bg-gray-50/70 px-4 pb-3 pt-1 sm:pl-16">
                    <EntriesTable
                      entries={timesheet.entries}
                      selectedEntryIds={selectedEntryIds}
                      setSelectedEntryIds={setSelectedEntryIds}
                      pendingEntries={pendingEntries}
                      setPendingEntries={setPendingEntries}
                      timesheetId={timesheet.timesheetId}
                      workDate={timesheet.workDate}
                      status={timesheet.status}
                      locked={isDayLocked(timesheet)}
                      mapWorkType={mapWorkType}
                      addingNewEntry={
                        timesheetIdAdding === timesheet.timesheetId
                      }
                      setAddingNewEntry={(isAdding) =>
                        setTimesheetIdAdding(
                          isAdding ? timesheet.timesheetId : null,
                        )
                      }
                      refreshData={refreshData}
                      projectInfo={projectInfo}
                      bulk={bulkFor(
                        timesheet.timesheetId,
                        rowIds,
                        daySelection,
                        canSelectDay,
                        `Select all entries for ${formatDate(timesheet.workDate).text}`,
                      )}
                    />
                  </div>
                )}
              </div>
            );
            })}
                    {/* Submit Week Button */}
          {isEmployeeView &&
            isWeeklyFormat &&
            weekData && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-b-xl bg-gray-50 px-4 py-2.5">
                <p className="text-xs text-gray-500">
                  {isSubmitDisabled() ? (
                    getSubmitButtonText()
                  ) : (
                    <>
                      <span className="font-medium tabular-nums text-gray-700">
                        {weekData.timesheets.length} day{weekData.timesheets.length === 1 ? "" : "s"} · {totalHours}h
                      </span>{" "}
                      ready to send for approval
                    </>
                  )}
                </p>
                {!isSubmitDisabled() && (
                  <button
                    type="button"
                    onClick={handleSubmitWeek}
                    disabled={isSubmittingWeek}
                    className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-gradient-to-r from-blue-900 to-indigo-900 px-3.5 text-xs font-semibold text-white shadow-sm transition hover:from-blue-800 hover:to-indigo-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 focus-visible:ring-offset-1 disabled:cursor-wait disabled:opacity-70"
                  >
                    <Send size={13} aria-hidden="true" />
                    {isSubmittingWeek ? "Submitting…" : "Submit week"}
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
        </div>
      ) : (
        <EntriesTable
          entries={entriesState}
          selectedEntryIds={selectedEntryIds}
          setSelectedEntryIds={setSelectedEntryIds}
          pendingEntries={pendingEntries}
          setPendingEntries={setPendingEntries}
          timesheetId={timesheetId}
          workDate={date}
          status={status}
          locked={isStatusLocked(status)}
          mapWorkType={mapWorkType}
          addingNewEntry={timesheetIdAdding === timesheetId}
          setAddingNewEntry={(isAdding) =>
            setTimesheetIdAdding(isAdding ? timesheetId : null)
          }
          refreshData={refreshData}
          projectInfo={projectInfo}
          bulk={bulkFor(timesheetId, draftRowIds, draftSelection, canSelectDraft, "Select all entries for this timesheet")}
        />
      )}
        </>
      )}
      <ConfirmDialog
        open={isConfirmOpen}
        title="Confirm Delete"
        message={`Are you sure you want to delete ${
          deletableSelectedCount
        } selected entr${deletableSelectedCount > 1 ? "ies" : "y"}?`}
        onConfirm={handleConfirmDelete}
        onCancel={handleCancelDelete}
      />
      <ConfirmDialog
        open={!!timesheetToDelete}
        title="Delete Timesheet"
        message={`This will delete the timesheet for ${
          timesheetToDelete ? formatDate(timesheetToDelete.workDate).text : ""
        } along with all ${
          timesheetToDelete ? getEntryIds(timesheetToDelete).length : 0
        } of its entries. This action cannot be undone.`}
        onConfirm={handleConfirmDeleteTimesheet}
        onCancel={() => {
          if (!deletingTimesheet) setTimesheetToDelete(null);
        }}
      />
    </div>
  );
};

export { TimesheetGroup };

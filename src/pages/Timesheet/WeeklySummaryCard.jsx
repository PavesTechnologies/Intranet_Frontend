import React, { useState, useEffect } from "react";
import { ChevronDown } from "lucide-react";
import { convertUTCtoLocalTime } from "./utils";

const computeWeekOfMonth = (dateStr) => {
  const d = new Date(dateStr);
  const first = new Date(d.getFullYear(), d.getMonth(), 1);
  const dayOfMonth = d.getDate();
  const offset = (first.getDay() + 6) % 7;
  return Math.ceil((dayOfMonth + offset) / 7);
};

// Soft Paves-style status tones: { accent, pill } where pill is bg + text.
const statusTone = (status) => {
  const s = (status || "").toLowerCase();
  if (s.includes("rejected"))
    return { accent: "#dc2626", pill: "bg-red-50 text-red-700" };
  if (s.includes("approved"))
    return { accent: "#059669", pill: "bg-green-50 text-green-700" };
  if (s.includes("submitted"))
    return { accent: "#d97706", pill: "bg-amber-50 text-amber-700" };
  if (s === "draft")
    return { accent: "#6366f1", pill: "bg-gray-100 text-gray-700" };
  return { accent: "#94a3b8", pill: "bg-gray-100 text-gray-500" };
};

const CustomStatusBadge = ({ label }) => (
  <span className={`mtr-pill ${statusTone(label).pill}`}>
    {label || "Unknown"}
  </span>
);

const formatRangeDate = (isoDate) =>
  isoDate
    ? new Date(isoDate).toLocaleDateString("en-US", { month: "short", day: "numeric" })
    : "";

const formatShortDate = (isoDate) => {
  const d = new Date(isoDate);
  return d.toLocaleDateString("en-US", {
    weekday: "short",
    day: "numeric",
    month: "short",
  });
};

const WeeklySummaryCard = ({ week, projectInfo }) => {
  const [isExpanded, setIsExpanded] = useState(false);

  const toggleExpand = () => setIsExpanded(!isExpanded);

  const getProjectName = (projectId) => {
    const p = projectInfo?.find((pr) => pr.projectId === projectId);
    return p ? p.project : `Project ${projectId}`;
  };

  const getTaskName = (taskId) => {
    for (const p of projectInfo || []) {
      const t = p.tasks.find((t) => t.taskId === taskId);
      if (t) return t.task;
    }
    return `Task ${taskId}`;
  };

  const anchor = week.timesheets?.[0]?.workDate ?? week.startDate;
  const weekNo = computeWeekOfMonth(anchor);
  const tone = statusTone(week.weeklyStatus);
  const dayCount = week.timesheets?.length || 0;

  return (
    <div className="mtr-week">
      {/* HEADER (Clickable) */}
      <button
        type="button"
        className="mtr-week-head"
        style={{ "--week-accent": tone.accent }}
        onClick={toggleExpand}
        aria-expanded={isExpanded}
      >
        <div className="flex items-center gap-3 min-w-0">
          <span className="mtr-week-no">
            <small>Week</small>
            <b>{weekNo}</b>
          </span>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-[#0a174e]">
              {formatRangeDate(week.startDate)} – {formatRangeDate(week.endDate)}
            </p>
            <p className="text-xs text-slate-500 mt-0.5">
              {dayCount} {dayCount === 1 ? "day" : "days"} logged
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3 sm:gap-4 shrink-0">
          <div className="text-right">
            <p className="text-base font-bold text-[#0a174e] tabular-nums leading-none">
              {Number(week.totalHours || 0)}
              <span className="ml-1 text-xs font-semibold text-slate-500">hrs</span>
            </p>
          </div>
          <span className="hidden sm:inline-flex">
            <CustomStatusBadge label={week.weeklyStatus} />
          </span>
          <ChevronDown
            size={18}
            className={`text-slate-400 transition-transform ${isExpanded ? "rotate-180" : ""}`}
          />
        </div>
      </button>

      {/* BODY (Expandable) */}
      {isExpanded && (
        <div className="px-4 pb-4 pt-1 space-y-3 border-t border-slate-100 bg-[#f8f9fc]">
          <div className="sm:hidden pt-3">
            <CustomStatusBadge label={week.weeklyStatus} />
          </div>
          {week.timesheets?.length > 0 ? (
            week.timesheets
              .slice()
              .sort((a, b) => new Date(a.workDate) - new Date(b.workDate))
              .map((ts) => (
                <div key={ts.timesheetId} className="mtr-day bg-white mt-3">
                  <div
                    className={`mtr-day-head ${ts.defaultHolidayTimesheet ? "!bg-gray-100" : ""}`}
                  >
                    <div className="flex items-center gap-3">
                      <span className="text-sm font-medium text-gray-800">
                        {formatShortDate(ts.workDate)}
                      </span>
                      <span className="text-xs font-medium text-gray-500 tabular-nums">
                        {ts.hoursWorked} hrs
                      </span>
                      {ts.defaultHolidayTimesheet && (
                        <span className="text-xs font-medium text-gray-500">
                          Holiday
                        </span>
                      )}
                    </div>

                    <CustomStatusBadge label={ts.status} />
                  </div>

                  {!ts.defaultHolidayTimesheet && (
                    <div className="overflow-x-auto">
                      <table className="mtr-table">
                        <thead>
                          <tr>
                            <th>Project</th>
                            <th>Task</th>
                            <th>Start</th>
                            <th>End</th>
                            <th>Location</th>
                            <th>Description</th>
                            <th>Billable</th>
                          </tr>
                        </thead>
                        <tbody>
                          {ts.entries.map((e, idx) => (
                            <tr key={idx}>
                              <td className="font-medium !text-gray-900">
                                {getProjectName(e.projectId)}
                              </td>
                              <td>{getTaskName(e.taskId)}</td>
                              <td className="whitespace-nowrap">
                                {e.fromTime ? convertUTCtoLocalTime(e.fromTime) : "-"}
                              </td>
                              <td className="whitespace-nowrap">
                                {e.toTime ? convertUTCtoLocalTime(e.toTime) : "-"}
                              </td>
                              <td>{e.workLocation || "-"}</td>
                              <td className="min-w-[12rem]">{e.description || "-"}</td>
                              <td>
                                <span
                                  className={`mtr-pill ${
                                    e.isBillable
                                      ? "bg-green-50 text-green-700"
                                      : "bg-gray-100 text-gray-600"
                                  }`}
                                >
                                  {e.isBillable ? "Yes" : "No"}
                                </span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              ))
          ) : (
            <p className="pt-3 text-sm text-slate-500">No timesheets for this week.</p>
          )}
        </div>
      )}
    </div>
  );
};

export default WeeklySummaryCard;

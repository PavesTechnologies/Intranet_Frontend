import React from "react";
import { Clock3, MapPin } from "lucide-react";
import TsStatusBadge from "./components/TsStatusBadge";
import { Col, Hrs, Table } from "./components/ReportParts";
import { fmtEntryTime, parseLocalDate } from "./historyStats";

const dayLabel = (iso) =>
  parseLocalDate(iso)?.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" }) ?? "—";

/**
 * Daily entries of one week of the monthly report, in the app-wide table style.
 * Holiday rows have no entries and show as a single "Holiday" line.
 */
const WeeklySummaryCard = ({ week, projectInfo }) => {
  const projectName = (projectId) => {
    const p = projectInfo?.find((pr) => pr.projectId === projectId);
    return p ? p.project : `Project ${projectId}`;
  };
  const taskName = (projectId, taskId) => {
    const p = projectInfo?.find((pr) => pr.projectId === projectId);
    const t = p?.tasks?.find((x) => x.taskId === taskId);
    if (t) return t.task;
    for (const q of projectInfo || []) {
      const hit = q.tasks?.find((x) => x.taskId === taskId);
      if (hit) return hit.task;
    }
    return taskId ? `Task ${taskId}` : "—";
  };

  const days = (week.timesheets || []).slice().sort((a, b) => String(a.workDate).localeCompare(String(b.workDate)));

  const rows = [];
  for (const ts of days) {
    const date = (
      <div className="leading-tight">
        <p className="font-semibold text-[#0a174e]">{dayLabel(ts.workDate)}</p>
        <TsStatusBadge status={ts.status} className="mt-1" />
      </div>
    );
    if (ts.defaultHolidayTimesheet || !ts.entries?.length) {
      rows.push([
        date,
        <span className="text-slate-500">{ts.defaultHolidayTimesheet ? "Holiday" : "No entries"}</span>,
        "—",
        "—",
        "—",
        "—",
        "—",
        <Hrs value={ts.hoursWorked} />,
      ]);
      continue;
    }
    ts.entries.forEach((e, i) => {
      const from = fmtEntryTime(e.fromTime);
      const to = fmtEntryTime(e.toTime);
      rows.push([
        i === 0 ? date : <span className="sr-only">{dayLabel(ts.workDate)}</span>,
        <span className="font-medium text-gray-900">{projectName(e.projectId)}</span>,
        taskName(e.projectId, e.taskId),
        from || to ? (
          <span className="inline-flex items-center gap-1 whitespace-nowrap text-slate-600">
            <Clock3 size={12} className="text-slate-400" aria-hidden="true" />
            {from || "—"} – {to || "—"}
          </span>
        ) : (
          "—"
        ),
        e.workLocation ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] text-slate-600">
            <MapPin size={11} aria-hidden="true" />
            {e.workLocation}
          </span>
        ) : (
          "—"
        ),
        <span className="block max-w-[18rem] whitespace-normal text-left text-slate-600">{e.description || "—"}</span>,
        <span
          className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
            e.isBillable ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-600"
          }`}
        >
          {e.isBillable ? "Billable" : "Non-billable"}
        </span>,
        <Hrs value={e.hoursWorked} strong />,
      ]);
    });
  }

  return (
    <Table
      padded={false}
      empty="No timesheets for this week."
      head={[
        "Day",
        "Project",
        "Task",
        <Col label="Time" unit="local time" hint="Start – end time of the entry, in your time zone" />,
        "Location",
        "Description",
        <Col label="Type" unit="billable or not" hint="Whether the entry's task is billable" />,
        <Col label="Hours" unit="hours" hint="Hours logged on the entry" />,
      ]}
      rows={rows}
    />
  );
};

export default WeeklySummaryCard;

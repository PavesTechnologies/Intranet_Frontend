import React from "react";
import { Clock3, Layers, MapPin } from "lucide-react";
import TsStatusBadge from "./TsStatusBadge";
import { entryHours, fmtDuration, fmtEntryTime, parseLocalDate } from "../historyStats";

// One table for the whole week: each day's date, status and total sit in the first cell of its
// rows, so the headings appear once and the entries line up across days.
const WeekDetails = ({ week, query = "", colorFor = () => "#94a3b8" }) => {
  const q = query.trim().toLowerCase();
  const days = (week.timesheets || [])
    .slice()
    .sort((a, b) => a.workDate.localeCompare(b.workDate))
    .map((ts) => {
      const kind = ts.defaultHolidayTimesheet ? "Holiday" : ts.isLeaveTimesheet ? "Leave" : ts.status;
      const entries = (ts.entries || []).filter(
        (e) => !q || [e.projectName, e.taskName, e.description, e.otherDescription].some((v) => String(v || "").toLowerCase().includes(q)),
      );
      const total = (ts.entries || []).reduce((sum, e) => sum + entryHours(e), 0) || Number(ts.hoursWorked) || 0;
      const comment = (ts.actionStatus || []).find((a) => a?.comments)?.comments;
      return { ts, kind, entries, total, comment };
    })
    .filter((d) => !q || d.entries.length);

  if (!days.length) {
    return <p className="border-l-4 border-blue-900 bg-indigo-50/40 px-6 py-4 text-xs text-gray-500">No entries in this week match “{query}”.</p>;
  }

  const entryCount = days.reduce((n, d) => n + d.entries.length, 0);
  const weekHours = days.reduce((n, d) => n + d.total, 0);
  const billable = days.reduce(
    (n, d) => n + d.entries.filter((e) => e.isBillable).reduce((h, e) => h + entryHours(e), 0),
    0,
  );

  return (
    <div className="border-l-4 border-blue-900 bg-gradient-to-b from-indigo-50/60 to-white px-4 py-3 sm:pl-10">
      <div className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-200 px-4 py-2.5">
          <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#0a174e]">
            <Layers size={14} className="text-blue-600" aria-hidden="true" />
            Daily entries
          </h3>
          <div className="flex flex-wrap items-center gap-2 text-[11px] font-medium text-gray-500">
            <span>{days.length} {days.length === 1 ? "day" : "days"}</span>
            <span aria-hidden="true">·</span>
            <span>{entryCount} {entryCount === 1 ? "entry" : "entries"}</span>
            <span aria-hidden="true">·</span>
            <span className="font-bold text-[#0a174e]">{fmtDuration(weekHours)}</span>
            {weekHours > 0 && (
              <span className="rounded-full bg-indigo-50 px-2 py-0.5 font-semibold text-indigo-700">
                {Math.round((billable / weekHours) * 100)}% billable
              </span>
            )}
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[780px] table-fixed text-left text-xs text-gray-700">
            <colgroup>
              <col className="w-[16%]" />
              <col className="w-[20%]" />
              <col className="w-[13%]" />
              <col className="w-[16%]" />
              <col className="w-[10%]" />
              <col />
              <col className="w-[8%]" />
            </colgroup>
            <thead className="border-b border-gray-200 bg-gray-50 text-[11px] font-semibold uppercase tracking-wider text-gray-500">
              <tr>
                <th scope="col" className="px-4 py-2.5">Day</th>
                <th scope="col" className="px-3 py-2.5">Project</th>
                <th scope="col" className="px-3 py-2.5">Task</th>
                <th scope="col" className="px-3 py-2.5">Time</th>
                <th scope="col" className="px-3 py-2.5">Location</th>
                <th scope="col" className="px-3 py-2.5">Description</th>
                <th scope="col" className="px-4 py-2.5 text-right">Hours</th>
              </tr>
            </thead>
            {days.map(({ ts, kind, entries, total, comment }) => {
              const rows = entries.length ? entries : [null];
              const d = parseLocalDate(ts.workDate);
              return (
                <tbody key={ts.timesheetId ?? ts.workDate} className="border-b border-gray-100 last:border-0">
                  {rows.map((e, i) => (
                    <tr key={e?.timesheetEntryid ?? i} className="align-top transition hover:bg-gray-50/80">
                      {i === 0 && (
                        <td rowSpan={rows.length} className="border-r border-gray-100 bg-gray-50/40 px-4 py-3">
                          <div className="flex items-start gap-2.5">
                            <div className="flex h-10 w-10 shrink-0 flex-col items-center justify-center rounded-lg bg-gradient-to-br from-blue-900 to-indigo-900 text-white shadow-sm">
                              <span className="text-[9px] font-semibold uppercase leading-none opacity-80">
                                {d ? d.toLocaleDateString("en-IN", { weekday: "short" }) : ""}
                              </span>
                              <span className="text-sm font-bold leading-tight">{d ? d.getDate() : ""}</span>
                            </div>
                            <div className="min-w-0">
                              <p className="font-bold tabular-nums text-[#0a174e]">{fmtDuration(total)}</p>
                              <div className="mt-1">
                                <TsStatusBadge status={kind} />
                              </div>
                            </div>
                          </div>
                          {comment && (
                            <p className="mt-2 line-clamp-2 rounded-md bg-rose-50 px-2 py-1 text-[11px] text-rose-700" title={comment}>
                              {comment}
                            </p>
                          )}
                        </td>
                      )}
                      {e ? (
                        <>
                          <td className="px-3 py-3">
                            <div className="flex items-start gap-2">
                              <span className="mt-1 h-2 w-2 shrink-0 rounded-full" style={{ background: colorFor(e.projectId) }} aria-hidden="true" />
                              <div className="min-w-0">
                                <p className="truncate font-semibold text-gray-900" title={e.projectName}>{e.projectName || "—"}</p>
                                <span
                                  className={`mt-1 inline-flex rounded-full border px-1.5 py-px text-[10px] font-semibold ${
                                    e.isBillable ? "border-emerald-200 bg-emerald-50 text-emerald-700" : "border-gray-200 bg-gray-50 text-gray-500"
                                  }`}
                                >
                                  {e.isBillable ? "Billable" : "Non-billable"}
                                </span>
                              </div>
                            </div>
                          </td>
                          <td className="truncate px-3 py-3 font-medium text-gray-700" title={e.taskName}>{e.taskName || "—"}</td>
                          <td className="whitespace-nowrap px-3 py-3">
                            {e.fromTime && e.toTime ? (
                              <span className="inline-flex items-center gap-1 font-medium tabular-nums text-gray-700">
                                <Clock3 size={12} className="text-gray-400" aria-hidden="true" />
                                {fmtEntryTime(e.fromTime)} – {fmtEntryTime(e.toTime)}
                              </span>
                            ) : (
                              <span className="text-gray-400">—</span>
                            )}
                          </td>
                          <td className="px-3 py-3">
                            {e.workLocation ? (
                              <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-700">
                                <MapPin size={11} aria-hidden="true" />
                                {e.workLocation}
                              </span>
                            ) : (
                              <span className="text-gray-400">—</span>
                            )}
                          </td>
                          <td className="truncate px-3 py-3 text-gray-500" title={e.description || e.otherDescription || ""}>
                            {e.description || e.otherDescription || <span className="italic text-gray-400">No description</span>}
                          </td>
                          <td className="px-4 py-3 text-right font-bold tabular-nums text-blue-700">{fmtDuration(entryHours(e))}</td>
                        </>
                      ) : (
                        <td colSpan={6} className="px-3 py-3 text-gray-400">
                          {kind === "Holiday" ? "Holiday — no hours needed" : kind === "Leave" ? "On leave" : "No entries"}
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              );
            })}
          </table>
        </div>
      </div>
    </div>
  );
};

export default WeekDetails;

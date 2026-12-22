// Pure helpers that turn the `/api/timesheet/historyRange` response into the
// numbers the Dashboard and History pages show. Nothing here calls the API, so
// it is easy to test and both pages count hours the same way.
import api from "../../api/axiosInstance";

export const parseLocalDate = (dateStr) => {
  if (!dateStr) return null;
  const [y, m, d] = String(dateStr).slice(0, 10).split("-").map(Number);
  return new Date(y, m - 1, d);
};

export const toISO = (date) => {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
};

const addDays = (date, n) => {
  const d = new Date(date);
  d.setDate(d.getDate() + n);
  return d;
};

const startOfWeek = (date) => {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  return addDays(d, -((d.getDay() + 6) % 7)); // Monday
};

/**
 * Identity of a week in the history response. weekId is the backend's own id;
 * the date range is the fallback for rows that arrive without one.
 */
export const weekKey = (week) =>
  week?.weekId != null ? `id:${week.weekId}` : `range:${week?.startDate}|${week?.endDate}`;

const countDays = (week) => (week?.timesheets || []).length;

/**
 * One row per week, newest first.
 *
 * The endpoint has been observed returning the same week more than once in a
 * single payload, which rendered the week two or three times over and gave the
 * expand toggle duplicate ids. Collapse repeats to the most complete copy (the
 * one carrying the most days) rather than trusting the order they arrive in.
 */
export const normaliseWeeks = (weeks) => {
  const byKey = new Map();
  (Array.isArray(weeks) ? weeks : []).forEach((week) => {
    if (!week) return;
    const key = weekKey(week);
    const seen = byKey.get(key);
    if (!seen || countDays(week) > countDays(seen)) byKey.set(key, week);
  });
  return [...byKey.values()].sort((a, b) =>
    String(b.startDate ?? "").localeCompare(String(a.startDate ?? "")),
  );
};

export const fetchHistoryRange = async (start, end) => {
  const base = window.__APP_CONFIG__.TIMESHEET_API_ENDPOINT;
  const res = await api.get(
    `${base}/api/timesheet/historyRange?startDate=${toISO(start)}&endDate=${toISO(end)}`,
  );
  return normaliseWeeks(res.data?.weeklySummary);
};

/** Fallback daily minimum, used only when the hour settings can't be read. */
export const DEFAULT_DAY_GOAL = 8;

/**
 * Daily minimum hours from the admin's active hour settings — the same value the
 * entry form enforces. Settings store 8.30 as 8h30m, so read it that way.
 */
export const fetchDayGoalHours = async () => {
  const base = window.__APP_CONFIG__.TIMESHEET_API_ENDPOINT;
  const res = await api.get(`${base}/api/timesheet-settings/active`);
  const raw = Number(res.data?.minHrsRegular);
  if (!raw || Number.isNaN(raw)) return DEFAULT_DAY_GOAL;
  const cents = Math.round(raw * 100);
  return Math.floor(cents / 100) + (cents % 100) / 60;
};

export const fetchProjectInfo = async () => {
  const base = window.__APP_CONFIG__.TIMESHEET_API_ENDPOINT;
  const res = await api.get(`${base}/api/project-info`);
  return Array.isArray(res.data) ? res.data : [];
};

/** Preset periods. Each returns { start, end } as local dates. */
export const PERIODS = [
  { key: "week", label: "This week" },
  { key: "month", label: "This month" },
  { key: "lastMonth", label: "Last month" },
  { key: "last3", label: "Last 3 months" },
  { key: "custom", label: "Custom" },
];

export const periodRange = (key, today = new Date()) => {
  const t = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  switch (key) {
    case "week": {
      // Up to today, so the trend compares days worked with the same number before.
      return { start: startOfWeek(t), end: t };
    }
    case "lastMonth":
      return {
        start: new Date(t.getFullYear(), t.getMonth() - 1, 1),
        end: new Date(t.getFullYear(), t.getMonth(), 0),
      };
    case "last3":
      return { start: new Date(t.getFullYear(), t.getMonth() - 2, 1), end: t };
    case "month":
    default:
      return { start: new Date(t.getFullYear(), t.getMonth(), 1), end: t };
  }
};

/** The period of the same length that ends the day before `start`. */
export const previousRange = (start, end) => {
  const days = Math.round((end - start) / 86400000) + 1;
  const prevEnd = addDays(start, -1);
  return { start: addDays(prevEnd, -(days - 1)), end: prevEnd };
};

const minutes = (hhmm) => {
  if (!hhmm) return null;
  // Accepts "10:30", "10:30:00" and full date-times like "2026-12-07T10:30:00".
  const time = String(hhmm).includes("T") ? String(hhmm).split("T")[1] : String(hhmm);
  const [h, m] = time.split(":").map(Number);
  return Number.isFinite(h) ? h * 60 + (m || 0) : null;
};

/** Hours for one entry: the server's hoursWorked, else to-from. */
export const entryHours = (entry) => {
  const h = Number(entry?.hoursWorked);
  if (Number.isFinite(h) && h > 0) return h;
  const from = minutes(entry?.fromTime);
  const to = minutes(entry?.toTime);
  if (from == null || to == null) return 0;
  return Math.max(0, (to >= from ? to - from : to + 1440 - from) / 60);
};

/** Holiday and leave rows are placeholders, not work. */
export const isWorkDay = (ts) => !ts?.defaultHolidayTimesheet && !ts?.isLeaveTimesheet;

export const fmtDuration = (hours) => {
  const total = Math.round((Number(hours) || 0) * 60);
  const h = Math.floor(total / 60);
  const m = total % 60;
  return m ? `${h}h ${m}m` : `${h}h`;
};

export const fmtHours = (hours) => {
  const n = Number(hours) || 0;
  return Number.isInteger(n) ? String(n) : n.toFixed(1);
};

export const fmtDate = (dateStr, opts = { day: "numeric", month: "short" }) =>
  parseLocalDate(dateStr)?.toLocaleDateString("en-GB", opts) ?? "";

export const fmtWeekRange = (start, end) => {
  const s = parseLocalDate(start);
  const e = parseLocalDate(end);
  if (!s || !e) return "";
  // A one-day week (e.g. the 30th at a month boundary) reads as a single date.
  if (s.getTime() === e.getTime()) return s.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
  const sameYear = s.getFullYear() === e.getFullYear();
  const left = s.toLocaleDateString("en-GB", { day: "numeric", month: "short", ...(sameYear ? {} : { year: "numeric" }) });
  const right = e.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
  return `${left} – ${right}`;
};

/**
 * Entry time for display. The backend sends UTC date-times ("2026-11-30T04:30:00"), shown in
 * the viewer's local time like My timesheets does ("10:00 am"); plain "HH:mm" is shown as is.
 */
export const fmtEntryTime = (value) => {
  if (!value) return "";
  const v = String(value);
  if (/^\d{1,2}:\d{2}(:\d{2})?$/.test(v)) return v.slice(0, 5);
  const d = new Date(/[zZ]|[+-]\d{2}:\d{2}$/.test(v) ? v : `${v}Z`);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", hour12: true });
};

/**
 * historyRange sends project/task ids only. Fill in names from /api/project-info
 * ({ projectId, project | projectName, tasks: [{ taskId, task }] }), keeping any name already present.
 */
export const withNames = (weeks, projectInfo) => {
  const projects = {};
  const tasks = {};
  (projectInfo || []).forEach((p) => {
    projects[p.projectId] = p.projectName || p.project;
    (p.tasks || []).forEach((t) => {
      tasks[t.taskId] = t.task || t.taskName;
    });
  });
  return (weeks || []).map((w) => ({
    ...w,
    timesheets: (w.timesheets || []).map((ts) => ({
      ...ts,
      entries: (ts.entries || []).map((e) => ({
        ...e,
        projectName: e.projectName || projects[e.projectId] || (e.projectId != null ? `Project ${e.projectId}` : undefined),
        taskName: e.taskName || tasks[e.taskId] || (e.taskId != null ? `Task ${e.taskId}` : undefined),
      })),
    })),
  }));
};

/** Monday-Friday count between two dates, inclusive. */
export const weekdaysBetween = (start, end) => {
  let n = 0;
  for (let d = new Date(start); d <= end; d = addDays(d, 1)) {
    const wd = d.getDay();
    if (wd !== 0 && wd !== 6) n += 1;
  }
  return n;
};

/**
 * The days someone is expected to log between two dates (inclusive): Monday–Friday,
 * minus any date in `offDays` (public holidays and approved leave, as ISO strings).
 */
export const workingDates = (start, end, offDays = new Set()) => {
  const out = [];
  const last = new Date(end.getFullYear(), end.getMonth(), end.getDate());
  for (let d = new Date(start.getFullYear(), start.getMonth(), start.getDate()); d <= last; d = addDays(d, 1)) {
    const wd = d.getDay();
    const iso = toISO(d);
    if (wd !== 0 && wd !== 6 && !offDays.has(iso)) out.push(iso);
  }
  return out;
};

/**
 * Dates that are not expected work: the holiday/leave calendar (ISO keys) plus any
 * holiday or leave row already present in the weeks.
 */
export const offDaySet = (weeks, holidaysMap) => {
  const off = new Set(Object.keys(holidaysMap || {}));
  (weeks || []).forEach((w) =>
    (w.timesheets || []).forEach((ts) => {
      if (!isWorkDay(ts) && ts.workDate) off.add(String(ts.workDate).slice(0, 10));
    }),
  );
  return off;
};

/** "Mon 7, Tue 8, Wed 9 +2" */
export const fmtDayList = (isoDates, max = 3) => {
  const label = (iso) => parseLocalDate(iso).toLocaleDateString("en-IN", { weekday: "short", day: "numeric" });
  const shown = isoDates.slice(0, max).map(label).join(", ");
  return isoDates.length > max ? `${shown} +${isoDates.length - max}` : shown;
};

/** "9h", "8.5h" */
export const fmtGoal = (hours) => `${Number.isInteger(hours) ? hours : Number(hours.toFixed(1))}h`;

/**
 * Hours per day status inside [start, end], for the approval cards.
 * Status comes from the day (approved / waiting / draft / rejected), not the week,
 * so a partly approved week is counted day by day.
 */
export const statusBreakdown = (weeks, start, end) => {
  const out = {
    days: { approved: 0, waiting: 0, draft: 0, rejected: 0 },
    hours: { approved: 0, waiting: 0, draft: 0, rejected: 0 },
  };
  const waiting = ["submitted", "re_submitted", "resubmitted", "pending", "partially_approved"];
  (weeks || []).forEach((w) =>
    (w.timesheets || []).forEach((ts) => {
      if (!isWorkDay(ts) || !inRange(ts.workDate, start, end)) return;
      const h = (ts.entries || []).reduce((sum, e) => sum + entryHours(e), 0) || Number(ts.hoursWorked) || 0;
      if (!h) return;
      const st = String(ts.status || "").trim().toLowerCase().replace(/[\s-]+/g, "_");
      const key = st === "approved" ? "approved" : st === "rejected" ? "rejected" : waiting.includes(st) ? "waiting" : "draft";
      out.days[key] += 1;
      out.hours[key] += h;
    }),
  );
  return out;
};

const inRange = (dateStr, start, end) => {
  const d = parseLocalDate(dateStr);
  return d && d >= start && d <= end;
};

/**
 * Totals, per-day and per-project hours for the work days inside [start, end].
 * The API returns whole weeks, so days outside the range are dropped here.
 */
export const summarise = (weeks, start, end) => {
  const byDay = new Map();
  const projects = new Map();
  let billable = 0;
  let nonBillable = 0;

  (weeks || []).forEach((week) =>
    (week.timesheets || []).forEach((ts) => {
      if (!isWorkDay(ts) || !inRange(ts.workDate, start, end)) return;
      const day = byDay.get(ts.workDate) || { date: ts.workDate, billable: 0, nonBillable: 0 };
      (ts.entries || []).forEach((e) => {
        const h = entryHours(e);
        if (!h) return;
        const key = e.projectId ?? e.projectName ?? "unknown";
        const p = projects.get(key) || {
          id: key,
          name: e.projectName || "Unassigned",
          hours: 0,
          billable: 0,
          days: new Set(),
        };
        p.hours += h;
        p.days.add(ts.workDate);
        if (e.isBillable) {
          p.billable += h;
          day.billable += h;
          billable += h;
        } else {
          day.nonBillable += h;
          nonBillable += h;
        }
        projects.set(key, p);
      });
      byDay.set(ts.workDate, day);
    }),
  );

  const days = [...byDay.values()].filter((d) => d.billable + d.nonBillable > 0);
  const total = billable + nonBillable;
  return {
    total,
    billable,
    nonBillable,
    billablePct: total ? Math.round((billable / total) * 100) : 0,
    daysLogged: days.length,
    avgPerDay: days.length ? total / days.length : 0,
    days: days.sort((a, b) => a.date.localeCompare(b.date)),
    projects: [...projects.values()]
      .map((p) => ({ ...p, days: p.days.size }))
      .sort((a, b) => b.hours - a.hours),
  };
};

/** Chart rows: one per calendar day (weekends only if logged) or per week. */
export const chartBuckets = (summary, start, end, view) => {
  const map = new Map(summary.days.map((d) => [d.date, d]));
  const rows = [];
  if (view === "week") {
    for (let w = startOfWeek(start); w <= end; w = addDays(w, 7)) {
      let b = 0;
      let n = 0;
      for (let i = 0; i < 7; i += 1) {
        const d = map.get(toISO(addDays(w, i)));
        if (d) {
          b += d.billable;
          n += d.nonBillable;
        }
      }
      const from = w < start ? start : w;
      rows.push({
        key: toISO(w),
        label: from.toLocaleDateString("en-GB", { day: "numeric", month: "short" }),
        tooltip: `Week of ${w.toLocaleDateString("en-GB", { day: "numeric", month: "short" })}`,
        billable: b,
        nonBillable: n,
      });
    }
    return rows;
  }
  for (let d = new Date(start); d <= end; d = addDays(d, 1)) {
    const iso = toISO(d);
    const hit = map.get(iso);
    const weekend = d.getDay() === 0 || d.getDay() === 6;
    if (weekend && !hit) continue;
    rows.push({
      key: iso,
      label: d.toLocaleDateString("en-GB", { day: "numeric", month: "short" }),
      tooltip: d.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "short" }),
      billable: hit?.billable || 0,
      nonBillable: hit?.nonBillable || 0,
    });
  }
  return rows;
};

// Validated categorical palette (dataviz validator, light mode: all checks pass).
// Assigned in this fixed order to projects sorted by id, never by hours, so a
// project keeps its colour when the period changes. A 7th project folds into Other.
export const PROJECT_COLORS = ["#3240c8", "#ff3d72", "#0d9488", "#ea580c", "#7c3aed", "#16a34a"];
export const OTHER_COLOR = "#94a3b8";

export const projectColorMap = (projectInfo, projects) => {
  const ids = [
    ...new Set([
      ...(projectInfo || []).map((p) => p.projectId),
      ...(projects || []).map((p) => p.id),
    ]),
  ].sort((a, b) => String(a).localeCompare(String(b), undefined, { numeric: true }));
  const map = {};
  ids.forEach((id, i) => {
    map[id] = PROJECT_COLORS[i] || OTHER_COLOR;
  });
  return map;
};

export const toCsv = (rows) =>
  rows
    .map((r) =>
      r
        .map((v) => {
          const s = v == null ? "" : String(v);
          return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
        })
        .join(","),
    )
    .join("\n");

export const downloadCsv = (filename, rows) => {
  const blob = new Blob([toCsv(rows)], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
};

/** One CSV row per entry, holiday/leave days included so the export is complete. */
export const weeksToCsvRows = (weeks) => {
  const rows = [["Week", "Week status", "Date", "Day status", "Project", "Task", "From", "To", "Hours", "Billable", "Location", "Description"]];
  weeks.forEach((w) =>
    (w.timesheets || []).forEach((ts) => {
      const kind = ts.defaultHolidayTimesheet ? "Holiday" : ts.isLeaveTimesheet ? "Leave" : ts.status;
      const entries = ts.entries?.length ? ts.entries : [{}];
      entries.forEach((e) =>
        rows.push([
          `${w.startDate} to ${w.endDate}`,
          w.weeklyStatus,
          ts.workDate,
          kind,
          e.projectName,
          e.taskName,
          e.fromTime,
          e.toTime,
          e.projectName ? fmtHours(entryHours(e)) : "",
          e.projectName ? (e.isBillable ? "Yes" : "No") : "",
          e.workLocation,
          e.description || e.otherDescription,
        ]),
      );
    }),
  );
  return rows;
};

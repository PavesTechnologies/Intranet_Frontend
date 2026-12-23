import React, { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import DatePicker from "react-datepicker";
import "react-datepicker/dist/react-datepicker.css";
import {
  CalendarCheck,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Download,
  Eye,
  EyeOff,
  Filter,
  History as HistoryIcon,
  MoreVertical,
  Plus,
  Search,
  Wallet,
} from "lucide-react";
import { showStatusToast } from "../../components/toastfy/toast";
import SegmentedControl from "../../components/ui/SegmentedControl";
import TimesheetHeader from "./TimesheetHeader";
import TsStatusBadge, { statusLabel } from "./components/TsStatusBadge";
import WeekDetails from "./components/WeekDetails";
import { Delta, GoalCard } from "./components/TsFigures";
import {
  downloadCsv,
  entryHours,
  fetchHistoryRange,
  fetchProjectInfo,
  OTHER_COLOR,
  projectColorMap,
  fmtDate,
  fmtDuration,
  fmtWeekRange,
  isWorkDay,
  PERIODS,
  periodRange,
  previousRange,
  summarise,
  toISO,
  weeksToCsvRows,
  withNames,
  weekKey,
  DEFAULT_DAY_GOAL,
  fetchDayGoalHours,
  fmtDayList,
  fmtGoal,
  offDaySet,
  statusBreakdown,
  workingDates,
} from "./historyStats";
import { useHolidays } from "./hooks/useHolidays";

const PAGE_SIZE = 8;
const inputCls =
  "h-9 rounded-full border border-slate-200 bg-white text-xs text-slate-700 focus:border-[#0A0082] focus:outline-none focus:ring-2 focus:ring-[#0A0082]/20";

const initials = (name = "") =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0].toUpperCase())
    .join("") || "?";

const CARD =
  "overflow-hidden rounded-2xl border border-slate-100 bg-white shadow-[0_1px_2px_rgba(10,0,130,0.04),0_10px_30px_-18px_rgba(10,0,130,0.18)]";
const fmtRange = (s, e) =>
  `${s.toLocaleDateString("en-GB", { day: "numeric", month: "short" })} – ${e.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}`;

// Week-level numbers for one row of the table.
const weekStats = (week) => {
  let hours = 0;
  let billable = 0;
  const days = new Set();
  const approvers = new Map();
  (week.timesheets || []).forEach((ts) => {
    (ts.actionStatus || []).forEach((a) => {
      if (a?.approverName) approvers.set(a.approverName, a);
    });
    if (!isWorkDay(ts)) return;
    (ts.entries || []).forEach((e) => {
      const h = entryHours(e);
      hours += h;
      if (e.isBillable) billable += h;
      if (h) days.add(ts.workDate);
    });
  });
  return { hours, billable, days: days.size, approvers: [...approvers.values()] };
};

const RowMenu = ({ week, menuKey, open, onToggle, onView, onDownload, expanded }) => {
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => {
      if (ref.current && !ref.current.contains(e.target)) onToggle(null);
    };
    const esc = (e) => e.key === "Escape" && onToggle(null);
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", esc);
    };
  }, [open, onToggle]);

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Actions for week ${fmtWeekRange(week.startDate, week.endDate)}`}
        onClick={() => onToggle(open ? null : menuKey)}
        className="inline-flex h-8 w-8 items-center justify-center rounded-full text-slate-500 hover:bg-slate-100 hover:text-[#0a174e] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0A0082]/30"
      >
        <MoreVertical size={16} aria-hidden="true" />
      </button>
      {open && (
        <div role="menu" className="absolute right-0 z-20 mt-1 w-44 overflow-hidden rounded-xl border border-slate-100 bg-white py-1 text-sm shadow-lg">
          <button type="button" role="menuitem" onClick={onView} className="flex w-full items-center gap-2 px-3 py-2 text-left text-slate-700 hover:bg-slate-50">
            {expanded ? <EyeOff size={14} aria-hidden="true" /> : <Eye size={14} aria-hidden="true" />}
            {expanded ? "Hide details" : "View details"}
          </button>
          <button type="button" role="menuitem" onClick={onDownload} className="flex w-full items-center gap-2 px-3 py-2 text-left text-slate-700 hover:bg-slate-50">
            <Download size={14} aria-hidden="true" />
            Download CSV
          </button>
        </div>
      )}
    </div>
  );
};

const TimesheetHistory = () => {
  const navigate = useNavigate();
  // Last month stays the default: a finished month is what people usually look back at.
  const [period, setPeriod] = useState("lastMonth");
  const [custom, setCustom] = useState([null, null]);
  const [rawWeeks, setWeeks] = useState([]);
  const [prevWeeks, setPrevWeeks] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("all");
  const [page, setPage] = useState(1);
  const [expanded, setExpanded] = useState({});
  const [menuFor, setMenuFor] = useState(null);
  const [projectInfo, setProjectInfo] = useState([]);
  // Daily minimum from the hour settings; holidays and leave from the user's calendar.
  const [dayGoal, setDayGoal] = useState(DEFAULT_DAY_GOAL);
  const { holidaysMap } = useHolidays();
  useEffect(() => {
    fetchDayGoalHours()
      .then(setDayGoal)
      .catch(() => {});
  }, []);

  // The API sends project/task ids only; give every entry its names once, for the table, search and CSV.
  const weeks = useMemo(() => withNames(rawWeeks, projectInfo), [rawWeeks, projectInfo]);
  // Same project colours as the dashboard: assigned by project id, so they never shift between pages.
  const colorMap = useMemo(() => {
    const ids = new Set();
    weeks.forEach((w) => (w.timesheets || []).forEach((t) => (t.entries || []).forEach((e) => ids.add(e.projectId))));
    return projectColorMap(projectInfo, [...ids].map((id) => ({ id })));
  }, [weeks, projectInfo]);
  const colorFor = (id) => colorMap[id] || OTHER_COLOR;

  useEffect(() => {
    fetchProjectInfo()
      .then(setProjectInfo)
      .catch(() => setProjectInfo([]));
  }, []);

  const [start, end] = useMemo(() => {
    if (period === "custom") return custom;
    const r = periodRange(period);
    return [r.start, r.end];
  }, [period, custom]);

  useEffect(() => {
    if (!start || !end) return undefined;
    let cancelled = false;
    setLoading(true);
    setError(null);
    const before = previousRange(start, end);
    Promise.all([fetchHistoryRange(start, end), fetchHistoryRange(before.start, before.end).catch(() => [])])
      .then(([data, prevData]) => {
        if (cancelled) return;
        // fetchHistoryRange already collapses repeated weeks and orders them newest first.
        setWeeks(data);
        setPrevWeeks(prevData);
        setExpanded({});
        setPage(1);
      })
      .catch((err) => {
        if (cancelled) return;
        setWeeks([]);
        setPrevWeeks([]);
        setError("We couldn't load your history. Check your connection and try again.");
        showStatusToast(err?.response?.data || "Error loading timesheet history", "error");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [start, end]);

  const statuses = useMemo(
    () => [...new Set(weeks.map((w) => String(w.weeklyStatus || "").toUpperCase()).filter(Boolean))].sort(),
    [weeks],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return weeks.filter((w) => {
      if (status !== "all" && String(w.weeklyStatus || "").toUpperCase() !== status) return false;
      if (!q) return true;
      return (w.timesheets || []).some((ts) =>
        (ts.entries || []).some((e) =>
          [e.projectName, e.taskName, e.description, e.otherDescription].some((v) => String(v || "").toLowerCase().includes(q)),
        ),
      );
    });
  }, [weeks, query, status]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const pageWeeks = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  useEffect(() => {
    if (page > totalPages) setPage(totalPages);
  }, [page, totalPages]);

  const kpi = useMemo(() => {
    if (!start || !end) return null;
    const s = summarise(weeks, start, end);
    // Expected days: weekdays minus holidays and leave; missing = past ones with no hours.
    const workDates = workingDates(start, end, offDaySet(weeks, holidaysMap));
    const logged = new Set(s.days.map((d) => d.date));
    const todayISO = toISO(new Date());
    const missing = workDates.filter((d) => d < todayISO && !logged.has(d));
    return { ...s, workdays: workDates.length, missing, approval: statusBreakdown(weeks, start, end) };
  }, [weeks, start, end, holidaysMap]);
  const prev = useMemo(() => {
    if (!start || !end) return null;
    const p = previousRange(start, end);
    return summarise(prevWeeks, p.start, p.end);
  }, [prevWeeks, start, end]);
  const ready = !loading && !!kpi;
  const goalHours = Math.round((kpi?.workdays || 0) * dayGoal * 10) / 10;

  const hasFilters = query.trim() !== "" || status !== "all";
  const fileStem = start && end ? `${toISO(start)}_${toISO(end)}` : "range";

  const toggle = (id) => setExpanded((prev) => ({ ...prev, [id]: !prev[id] }));

  return (
    <div className="min-h-full space-y-3 bg-slate-50/60 p-3 sm:p-4">
      <TimesheetHeader
        rightSlot={
          <>
            <button
              type="button"
              disabled={!filtered.length}
              onClick={() => downloadCsv(`timesheet-history_${fileStem}.csv`, weeksToCsvRows(filtered))}
              className="inline-flex h-9 items-center gap-1.5 rounded-full border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Download size={14} aria-hidden="true" />
              Export
            </button>
            <button
              type="button"
              onClick={() => navigate("/timesheets")}
              className="inline-flex h-9 items-center gap-1.5 rounded-full bg-brand-secondary px-4 text-xs font-semibold text-white shadow-md shadow-[#B83280]/25 transition hover:bg-brand-secondary-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-[#B83280]/40"
            >
              <Plus size={14} aria-hidden="true" />
              Log hours
            </button>
          </>
        }
      />

      {/* Filters: one row above everything they control. */}
      <div className="flex flex-wrap items-center gap-2">
        <SegmentedControl label="Period" options={PERIODS} value={period} onChange={setPeriod} />
        {period === "custom" && (
          <div className="relative">
            <CalendarDays size={14} className="pointer-events-none absolute left-3 top-1/2 z-10 -translate-y-1/2 text-slate-400" aria-hidden="true" />
            <DatePicker
              selectsRange
              startDate={custom[0]}
              endDate={custom[1]}
              onChange={(v) => setCustom(v)}
              maxDate={new Date()}
              dateFormat="d MMM yyyy"
              placeholderText="Pick a date range"
              className={`${inputCls} w-60 pl-8 pr-3`}
            />
          </div>
        )}
        {start && end && (
          <span className="ml-auto inline-flex h-9 items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 text-xs font-medium text-slate-600">
            <CalendarDays size={13} className="text-slate-400" aria-hidden="true" />
            {fmtRange(start, end)}
          </span>
        )}
      </div>

      {/* Figure cards with goal bars (same as the Dashboard) */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <GoalCard
          loading={!ready}
          icon={Clock3}
          tone="navy"
          label="Hours worked"
          value={ready ? fmtDuration(kpi.total) : ""}
          delta={ready && <Delta current={kpi.total} previous={prev?.total} />}
          pct={goalHours ? ((kpi?.total || 0) / goalHours) * 100 : 0}
          goal={
            !kpi?.workdays
              ? "No working days in this range"
              : `Goal ${goalHours}h · ${fmtGoal(dayGoal)} × ${kpi.workdays} working ${kpi.workdays === 1 ? "day" : "days"}`
          }
        />
        <GoalCard
          loading={!ready}
          icon={Wallet}
          tone="pink"
          label="Billable hours"
          value={ready ? fmtDuration(kpi.billable) : ""}
          delta={ready && prev?.total ? <Delta current={kpi.billablePct} previous={prev.billablePct} unit="pts" /> : null}
          pct={kpi?.billablePct || 0}
          goal={ready ? `${kpi.billablePct}% billable · ${fmtDuration(kpi.nonBillable)} non-billable` : "Share of hours billable"}
        />
        <GoalCard
          loading={!ready}
          icon={CalendarCheck}
          tone="amber"
          label="Days logged"
          value={ready ? `${kpi.daysLogged} of ${kpi.workdays}` : ""}
          delta={ready && <Delta current={kpi.daysLogged} previous={prev?.daysLogged} />}
          pct={kpi?.workdays ? (kpi.daysLogged / kpi.workdays) * 100 : 0}
          goal={
            !ready
              ? "Working days with hours"
              : kpi.missing.length
                ? `Not logged: ${fmtDayList(kpi.missing)}`
                : `All logged · average ${fmtDuration(kpi.avgPerDay)} a day`
          }
        />
        <GoalCard
          loading={!ready}
          icon={CheckCircle2}
          tone="teal"
          label="Approved hours"
          value={ready ? fmtDuration(kpi.approval.hours.approved) : ""}
          pct={kpi?.total ? (kpi.approval.hours.approved / kpi.total) * 100 : 0}
          goal={
            !ready
              ? "Hours your approver has signed off"
              : kpi.total
                ? `${fmtDuration(kpi.approval.hours.waiting)} waiting · ${fmtDuration(kpi.approval.hours.draft + kpi.approval.hours.rejected)} not sent`
                : "Nothing logged in this range"
          }
        />
      </div>

      {/* Weeks table */}
      <section className={CARD}>
        <div className="flex flex-wrap items-center justify-between gap-2 p-3">
          <label className="relative min-w-[14rem] flex-1">
            <span className="sr-only">Search project, task or description</span>
            <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden="true" />
            <input
              type="search"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(1);
              }}
              placeholder="Search by project, task or description"
              className={`${inputCls} w-full max-w-md pl-8 pr-3`}
            />
          </label>
          <div className="flex flex-wrap items-center gap-2">
            {!loading && (
              <span className="inline-flex items-center gap-1.5 text-xs text-slate-500">
                <HistoryIcon size={13} aria-hidden="true" />
                {filtered.length} {filtered.length === 1 ? "week" : "weeks"}
              </span>
            )}
            <label className="sr-only" htmlFor="ts-history-status">Status</label>
            <div className="relative">
              <Filter size={13} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" aria-hidden="true" />
              <select
                id="ts-history-status"
                value={status}
                onChange={(e) => {
                  setStatus(e.target.value);
                  setPage(1);
                }}
                className={`${inputCls} w-44 appearance-none pl-8 pr-3 font-semibold ${status !== "all" ? "border-[#0A0082]/40 bg-[#0A0082]/5 text-[#0A0082]" : ""}`}
              >
                <option value="all">All statuses</option>
                {statuses.map((st) => (
                  <option key={st} value={st}>{statusLabel(st)}</option>
                ))}
              </select>
            </div>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-xs text-gray-700">
            <thead className="bg-gradient-to-r from-blue-900 to-indigo-900 text-[11px] font-semibold uppercase tracking-wider text-white [&_th]:whitespace-nowrap">
              <tr>
                <th scope="col" className="w-8 px-2 py-2" aria-label="Expand" />
                <th scope="col" className="px-3 py-3 text-left">Week</th>
                <th scope="col" className="px-3 py-3 text-right">Days</th>
                <th scope="col" className="px-3 py-3 text-right">Hours</th>
                <th scope="col" className="px-3 py-3 text-left">Billable</th>
                <th scope="col" className="px-3 py-3 text-left">Status</th>
                <th scope="col" className="px-3 py-3 text-left">Reviewed by</th>
                <th scope="col" className="w-10 px-2 py-2"><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                [0, 1, 2, 3].map((i) => (
                  <tr key={i} className="border-b border-slate-100">
                    <td colSpan={8} className="px-3 py-3">
                      <div className="h-4 animate-pulse rounded bg-slate-100" />
                    </td>
                  </tr>
                ))
              ) : error ? (
                <tr>
                  <td colSpan={8} className="px-3 py-10 text-center text-sm text-rose-700">{error}</td>
                </tr>
              ) : pageWeeks.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-3 py-10 text-center">
                    <p className="text-sm font-medium text-slate-700">
                      {!start || !end ? "Pick a start and end date." : hasFilters ? "No weeks match your filters." : "No timesheets in this date range."}
                    </p>
                    {hasFilters && (
                      <button
                        type="button"
                        onClick={() => {
                          setQuery("");
                          setStatus("all");
                        }}
                        className="mt-1 text-xs font-semibold text-[#0A0082] hover:underline"
                      >
                        Clear filters
                      </button>
                    )}
                  </td>
                </tr>
              ) : (
                pageWeeks.map((w) => {
                  const st = weekStats(w);
                  const pct = st.hours ? Math.round((st.billable / st.hours) * 100) : 0;
                  // Key on the week's identity, not its id alone: a row without a
                  // weekId would otherwise collide with every other such row.
                  const key = weekKey(w);
                  const open = !!expanded[key];
                  return (
                    <React.Fragment key={key}>
                      <tr className={`border-b border-gray-100 transition ${open ? "bg-indigo-50/40" : "hover:bg-gray-50/80"}`}>
                        <td className="px-2 py-2.5">
                          <button
                            type="button"
                            onClick={() => toggle(key)}
                            aria-expanded={open}
                            aria-label={`${open ? "Hide" : "Show"} days for ${fmtWeekRange(w.startDate, w.endDate)}`}
                            className="inline-flex h-7 w-7 items-center justify-center rounded-full text-slate-500 hover:bg-slate-100"
                          >
                            <ChevronRight size={16} className={`transition-transform ${open ? "rotate-90" : ""}`} aria-hidden="true" />
                          </button>
                        </td>
                        <td className="px-3 py-2.5">
                          <button type="button" onClick={() => toggle(key)} className="text-left text-[13px] font-semibold text-[#0a174e] hover:text-blue-700">
                            {fmtWeekRange(w.startDate, w.endDate)}
                          </button>
                        </td>
                        <td className="px-3 py-2.5 text-right tabular-nums text-slate-600">{st.days}</td>
                        <td className="px-3 py-2.5 text-right text-[13px] font-bold tabular-nums text-[#0a174e]">{fmtDuration(st.hours)}</td>
                        <td className="px-3 py-2.5">
                          <div className="flex items-center gap-2">
                            <div className="h-1.5 w-16 overflow-hidden rounded-full bg-slate-100" aria-hidden="true">
                              <div className="h-full rounded-full bg-[#3240c8]" style={{ width: `${pct}%` }} />
                            </div>
                            <span className="text-xs tabular-nums text-slate-600">{pct}%</span>
                          </div>
                        </td>
                        <td className="px-3 py-2.5">
                          <TsStatusBadge status={w.weeklyStatus} />
                        </td>
                        <td className="px-3 py-2.5">
                          {st.approvers.length ? (
                            <div className="flex items-center gap-2">
                              <div className="flex -space-x-1.5">
                                {st.approvers.slice(0, 3).map((a) => (
                                  <span
                                    key={a.approverName}
                                    title={`${a.approverName} · ${statusLabel(a.status)}`}
                                    className="flex h-6 w-6 items-center justify-center rounded-full bg-[#0A0082]/10 text-[10px] font-semibold text-[#0A0082] ring-2 ring-white"
                                  >
                                    {initials(a.approverName)}
                                  </span>
                                ))}
                              </div>
                              <span className="max-w-[9rem] truncate text-xs text-slate-600">
                                {st.approvers[0].approverName}
                                {st.approvers.length > 1 ? ` +${st.approvers.length - 1}` : ""}
                              </span>
                            </div>
                          ) : (
                            <span className="text-xs text-slate-400">Not reviewed</span>
                          )}
                        </td>
                        <td className="px-2 py-2.5">
                          <RowMenu
                            week={w}
                            menuKey={key}
                            open={menuFor === key}
                            onToggle={setMenuFor}
                            expanded={open}
                            onView={() => {
                              toggle(key);
                              setMenuFor(null);
                            }}
                            onDownload={() => {
                              downloadCsv(`timesheet_${w.startDate}_${w.endDate}.csv`, weeksToCsvRows([w]));
                              setMenuFor(null);
                            }}
                          />
                        </td>
                      </tr>
                      {open && (
                        <tr className="border-b border-slate-100">
                          <td colSpan={8} className="p-0">
                            <WeekDetails week={w} query={query} colorFor={colorFor} />
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {!loading && filtered.length > PAGE_SIZE && (
          <nav aria-label="Pagination" className="flex items-center justify-between border-t border-slate-100 px-4 py-3 text-xs text-slate-500">
            <span>
              Showing {(page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, filtered.length)} of {filtered.length} weeks
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={page === 1}
                aria-label="Previous page"
                className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-slate-200 hover:bg-slate-50 disabled:opacity-40"
              >
                <ChevronLeft size={14} aria-hidden="true" />
              </button>
              <span className="px-2 tabular-nums">
                {page} / {totalPages}
              </span>
              <button
                type="button"
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                disabled={page === totalPages}
                aria-label="Next page"
                className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-slate-200 hover:bg-slate-50 disabled:opacity-40"
              >
                <ChevronRight size={14} aria-hidden="true" />
              </button>
            </div>
          </nav>
        )}
      </section>
    </div>
  );
};

export default TimesheetHistory;

import React, { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import DatePicker from "react-datepicker";
import "react-datepicker/dist/react-datepicker.css";
import {
  AlertCircle,
  BarChart3,
  CalendarCheck,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock3,
  FolderKanban,
  Plus,
  Search,
  Send,
  Table2,
  Wallet,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { showStatusToast } from "../../components/toastfy/toast";
import SectionCard from "../../components/ui/SectionCard";
import SegmentedControl from "../../components/ui/SegmentedControl";
import TimesheetHeader from "./TimesheetHeader";
import { Delta, GoalCard, NOT_SENT, WAITING, normStatus } from "./components/TsFigures";
import {
  OTHER_COLOR,
  PERIODS,
  chartBuckets,
  fetchHistoryRange,
  fetchProjectInfo,
  fmtDuration,
  fmtHours,
  periodRange,
  previousRange,
  projectColorMap,
  summarise,
  DEFAULT_DAY_GOAL,
  fetchDayGoalHours,
  fmtDayList,
  fmtGoal,
  offDaySet,
  statusBreakdown,
  toISO,
  withNames,
  workingDates,
} from "./historyStats";
import { useHolidays } from "./hooks/useHolidays";

// Billable is the dark step, non-billable the light step of one blue family
// (validated: lightness band, CVD separation and contrast all pass).
const BILLABLE = "#3240c8";
const NON_BILLABLE = "#7c8cf8";

const VIEWS = [
  { key: "day", label: "Daily" },
  { key: "week", label: "Weekly" },
];

const fmtRange = (s, e) =>
  `${s.toLocaleDateString("en-GB", { day: "numeric", month: "short" })} – ${e.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}`;

const fmtDay = (iso) =>
  new Date(`${iso}T00:00:00`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });

const LegendKey = ({ color, label }) => (
  <span className="inline-flex items-center gap-1.5 text-xs text-slate-600">
    <span className="h-2.5 w-2.5 rounded-full" style={{ background: color }} aria-hidden="true" />
    {label}
  </span>
);

const DarkTooltip = ({ active, payload }) => {
  if (!active || !payload?.length) return null;
  const row = payload[0].payload;
  return (
    <div className="rounded-lg bg-[#0a174e] px-3 py-2 text-xs text-white shadow-lg">
      <p className="mb-1 flex items-center gap-1.5 text-[11px] text-white/60">
        <BarChart3 size={11} aria-hidden="true" /> {row.tooltip}
      </p>
      <p className="mb-1 font-semibold">Billable &amp; non-billable</p>
      <p className="flex items-center gap-3 tabular-nums">
        <span className="inline-flex items-center gap-1">
          <span className="h-2 w-2 rounded-full" style={{ background: BILLABLE }} />
          {fmtDuration(row.billable)}
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="h-2 w-2 rounded-full" style={{ background: NON_BILLABLE }} />
          {fmtDuration(row.nonBillable)}
        </span>
      </p>
    </div>
  );
};

// Small ring for the "% of time" column.
const Ring = ({ pct, color }) => {
  const r = 7;
  const c = 2 * Math.PI * r;
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true" className="-rotate-90">
      <circle cx="9" cy="9" r={r} fill="none" stroke="#e2e8f0" strokeWidth="3" />
      <circle cx="9" cy="9" r={r} fill="none" stroke={color} strokeWidth="3" strokeDasharray={`${(pct / 100) * c} ${c}`} strokeLinecap="round" />
    </svg>
  );
};

const SORTS = {
  name: (a, b) => a.name.localeCompare(b.name),
  days: (a, b) => a.days - b.days,
  hours: (a, b) => a.hours - b.hours,
  billable: (a, b) => a.billable - b.billable,
};

const SortHeader = ({ id, label, sort, setSort, right = false }) => {
  const active = sort.key === id;
  const Icon = active && sort.dir === "asc" ? ChevronUp : ChevronDown;
  return (
    <th
      scope="col"
      aria-sort={active ? (sort.dir === "asc" ? "ascending" : "descending") : "none"}
      className={`px-3 py-2.5 font-medium ${right ? "text-right" : "text-left"}`}
    >
      <button
        type="button"
        onClick={() => setSort({ key: id, dir: active && sort.dir === "desc" ? "asc" : "desc" })}
        className={`inline-flex items-center gap-1 hover:text-[#0a174e] ${active ? "text-[#0a174e]" : ""}`}
      >
        {label}
        <Icon size={12} className={active ? "" : "opacity-30"} aria-hidden="true" />
      </button>
    </th>
  );
};

const DashboardPage = () => {
  const navigate = useNavigate();
  const [period, setPeriod] = useState("month");
  const [custom, setCustom] = useState([null, null]);
  const [view, setView] = useState("day");
  const [weeks, setWeeks] = useState([]);
  const [prevWeeks, setPrevWeeks] = useState([]);
  const [projectInfo, setProjectInfo] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [showTable, setShowTable] = useState(false);
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState({ key: "hours", dir: "desc" });

  const range = useMemo(() => {
    if (period === "custom") {
      return custom[0] && custom[1] ? { start: custom[0], end: custom[1] } : null;
    }
    return periodRange(period);
  }, [period, custom]);

  // Long ranges read better by week.
  useEffect(() => {
    if (!range) return;
    const days = (range.end - range.start) / 86400000;
    setView(days > 35 ? "week" : "day");
  }, [range]);

  // Daily minimum from the hour settings; holidays and leave from the user's calendar.
  const [dayGoal, setDayGoal] = useState(DEFAULT_DAY_GOAL);
  const { holidaysMap } = useHolidays();
  useEffect(() => {
    fetchDayGoalHours()
      .then(setDayGoal)
      .catch(() => {});
  }, []);

  useEffect(() => {
    fetchProjectInfo()
      .then(setProjectInfo)
      .catch(() => setProjectInfo([]));
  }, []);

  useEffect(() => {
    if (!range) return undefined;
    let cancelled = false;
    const prev = previousRange(range.start, range.end);
    setLoading(true);
    setError(null);
    Promise.all([
      fetchHistoryRange(range.start, range.end),
      fetchHistoryRange(prev.start, prev.end).catch(() => []),
    ])
      .then(([cur, before]) => {
        if (cancelled) return;
        setWeeks(cur);
        setPrevWeeks(before);
      })
      .catch((err) => {
        if (cancelled) return;
        setWeeks([]);
        setPrevWeeks([]);
        setError("We couldn't load your hours. Check your connection and try again.");
        showStatusToast(err?.response?.data || "Failed to load dashboard", "error");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [range]);

  // historyRange carries project/task ids only; names come from project-info.
  const namedWeeks = useMemo(() => withNames(weeks, projectInfo), [weeks, projectInfo]);
  const summary = useMemo(() => (range ? summarise(namedWeeks, range.start, range.end) : null), [namedWeeks, range]);
  const prev = useMemo(() => {
    if (!range) return null;
    const p = previousRange(range.start, range.end);
    return summarise(prevWeeks, p.start, p.end);
  }, [prevWeeks, range]);
  const rows = useMemo(() => (summary ? chartBuckets(summary, range.start, range.end, view) : []), [summary, range, view]);
  const colors = useMemo(() => projectColorMap(projectInfo, summary?.projects), [projectInfo, summary]);
  // Expected working days in the range: weekdays minus holidays and leave.
  const workDates = useMemo(
    () => (range ? workingDates(range.start, range.end, offDaySet(weeks, holidaysMap)) : []),
    [range, weeks, holidaysMap],
  );
  const workdays = workDates.length;
  const goalHours = Math.round(workdays * dayGoal * 10) / 10;
  // Working days already past with nothing logged (today is still open).
  const missing = useMemo(() => {
    if (!summary) return [];
    const logged = new Set(summary.days.map((d) => d.date));
    const todayISO = toISO(new Date());
    return workDates.filter((d) => d < todayISO && !logged.has(d));
  }, [workDates, summary]);
  const approval = useMemo(
    () => (range ? statusBreakdown(weeks, range.start, range.end) : null),
    [weeks, range],
  );

  const weekCounts = useMemo(() => {
    const c = { approved: 0, waiting: 0, notSent: 0 };
    // Only weeks with days in them; empty future weeks aren't "not sent".
    weeks.filter((w) => (w.timesheets || []).length > 0).forEach((w) => {
      const st = normStatus(w.weeklyStatus);
      if (st === "approved") c.approved += 1;
      else if (WAITING.includes(st)) c.waiting += 1;
      else if (NOT_SENT.includes(st)) c.notSent += 1;
    });
    return c;
  }, [weeks]);

  const busiest = useMemo(() => {
    if (!summary?.days.length) return null;
    return summary.days.reduce((a, b) => (b.billable + b.nonBillable > a.billable + a.nonBillable ? b : a));
  }, [summary]);

  const donut = useMemo(() => {
    if (!summary) return [];
    const named = [];
    let other = 0;
    summary.projects.forEach((p) => {
      const color = colors[p.id] || OTHER_COLOR;
      if (color === OTHER_COLOR) other += p.hours;
      else named.push({ id: p.id, name: p.name, value: p.hours, color });
    });
    if (other) named.push({ id: "other", name: "Other projects", value: other, color: OTHER_COLOR });
    return named;
  }, [summary, colors]);

  const tableRows = useMemo(() => {
    if (!summary) return [];
    const q = query.trim().toLowerCase();
    const list = summary.projects.filter((p) => !q || p.name.toLowerCase().includes(q));
    const cmp = SORTS[sort.key];
    return list.sort((a, b) => (sort.dir === "asc" ? cmp(a, b) : cmp(b, a)));
  }, [summary, query, sort]);

  const maxBar = Math.max(0, ...rows.map((r) => r.billable + r.nonBillable));
  const ready = !loading && !!summary;

  return (
    <div className="min-h-full space-y-3 bg-slate-50/60 p-3 sm:p-4">
      <TimesheetHeader
        rightSlot={
          <button
            type="button"
            onClick={() => navigate("/timesheets")}
            className="inline-flex h-9 items-center gap-1.5 rounded-full bg-brand-secondary px-4 text-xs font-semibold text-white shadow-md shadow-[#B83280]/25 transition hover:bg-brand-secondary-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-[#B83280]/40"
          >
            {weekCounts.notSent > 0 && !loading ? <Send size={14} aria-hidden="true" /> : <Plus size={14} aria-hidden="true" />}
            {weekCounts.notSent > 0 && !loading
              ? `Send ${weekCounts.notSent} ${weekCounts.notSent === 1 ? "week" : "weeks"} for approval`
              : "Log hours"}
          </button>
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
              className="h-9 w-60 rounded-full border border-slate-200 bg-white pl-8 pr-3 text-xs text-slate-700 focus:border-[#0A0082] focus:outline-none focus:ring-2 focus:ring-[#0A0082]/20"
            />
          </div>
        )}
        {range && (
          <span className="ml-auto inline-flex h-9 items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 text-xs font-medium text-slate-600">
            <CalendarDays size={13} className="text-slate-400" aria-hidden="true" />
            {fmtRange(range.start, range.end)}
          </span>
        )}
      </div>

      {!range ? (
        <SectionCard title="Pick a date range" icon={CalendarDays}>
          <p className="text-sm text-slate-500">Choose a start and end date to see your hours.</p>
        </SectionCard>
      ) : error ? (
        <SectionCard title="Something went wrong" icon={AlertCircle} tone="pink">
          <p className="text-sm text-slate-600">{error}</p>
        </SectionCard>
      ) : (
        <>
          {/* Figure cards with goal bars */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <GoalCard
              loading={!ready}
              icon={Clock3}
              tone="navy"
              label="Hours worked"
              value={ready ? fmtDuration(summary.total) : ""}
              delta={ready && <Delta current={summary.total} previous={prev?.total} />}
              pct={goalHours ? (summary?.total / goalHours) * 100 : 0}
              goal={
                !workdays
                  ? "No working days in this range"
                  : `Goal ${goalHours}h · ${fmtGoal(dayGoal)} × ${workdays} working ${workdays === 1 ? "day" : "days"}`
              }
            />
            <GoalCard
              loading={!ready}
              icon={Wallet}
              tone="pink"
              label="Billable hours"
              value={ready ? fmtDuration(summary.billable) : ""}
              delta={ready && prev?.total ? <Delta current={summary.billablePct} previous={prev.billablePct} unit="pts" /> : null}
              pct={summary?.billablePct || 0}
              goal={
                ready
                  ? `${summary.billablePct}% billable · ${fmtDuration(summary.nonBillable)} non-billable`
                  : "Share of hours billable"
              }
            />
            <GoalCard
              loading={!ready}
              icon={CalendarCheck}
              tone="amber"
              label="Days logged"
              value={ready ? `${summary.daysLogged} of ${workdays}` : ""}
              delta={ready && <Delta current={summary.daysLogged} previous={prev?.daysLogged} />}
              pct={workdays ? ((summary?.daysLogged || 0) / workdays) * 100 : 0}
              goal={
                !ready
                  ? "Working days with hours"
                  : missing.length
                    ? `Not logged: ${fmtDayList(missing)}`
                    : `All logged · average ${fmtDuration(summary.avgPerDay)} a day`
              }
              onClick={missing.length ? () => navigate("/timesheets") : undefined}
            />
            <GoalCard
              loading={!ready}
              icon={CheckCircle2}
              tone="teal"
              label="Approved hours"
              value={ready ? fmtDuration(approval?.hours.approved || 0) : ""}
              pct={summary?.total ? ((approval?.hours.approved || 0) / summary.total) * 100 : 0}
              goal={
                !ready || !approval
                  ? "Hours your approver has signed off"
                  : summary.total
                    ? `${fmtDuration(approval.hours.waiting)} waiting · ${fmtDuration(approval.hours.draft + approval.hours.rejected)} not sent`
                    : "Nothing logged in this range"
              }
              onClick={() => navigate("/timesheets/history")}
            />
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            {/* Total hours over time */}
            <section className="rounded-2xl border border-slate-100 bg-white p-4 shadow-[0_1px_2px_rgba(10,0,130,0.04),0_10px_30px_-18px_rgba(10,0,130,0.18)] lg:col-span-2">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-400">Total hours</p>
                  <div className="mt-0.5 flex items-center gap-2">
                    <p className="text-xl font-semibold tabular-nums text-[#0a174e]">{ready ? fmtDuration(summary.total) : "—"}</p>
                    {ready && <Delta current={summary.total} previous={prev?.total} />}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <SegmentedControl label="Group bars by" options={VIEWS} value={view} onChange={setView} />
                  <button
                    type="button"
                    onClick={() => setShowTable((v) => !v)}
                    aria-pressed={showTable}
                    className="inline-flex h-8 items-center gap-1 rounded-full border border-slate-200 px-3 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                  >
                    {showTable ? <BarChart3 size={13} aria-hidden="true" /> : <Table2 size={13} aria-hidden="true" />}
                    {showTable ? "Chart" : "Table"}
                  </button>
                </div>
              </div>
              <div className="mb-1 mt-2 flex justify-end gap-4">
                <LegendKey color={BILLABLE} label="Billable hours" />
                <LegendKey color={NON_BILLABLE} label="Non-billable hours" />
              </div>

              {loading ? (
                <div className="h-64 animate-pulse rounded-xl bg-slate-100" />
              ) : maxBar === 0 ? (
                <div className="flex h-64 flex-col items-center justify-center gap-1 text-center">
                  <p className="text-sm font-medium text-slate-700">No hours logged in this period</p>
                  <Link to="/timesheets" className="text-xs font-semibold text-[#0A0082] hover:underline">
                    Log your hours
                  </Link>
                </div>
              ) : showTable ? (
                <div className="max-h-64 overflow-auto rounded-lg border border-slate-100">
                  <table className="w-full text-sm">
                    <thead className="sticky top-0 bg-slate-50 text-xs text-slate-500">
                      <tr>
                        <th scope="col" className="px-3 py-2 text-left font-medium">{view === "week" ? "Week" : "Day"}</th>
                        <th scope="col" className="px-3 py-2 text-right font-medium">Billable</th>
                        <th scope="col" className="px-3 py-2 text-right font-medium">Non-billable</th>
                        <th scope="col" className="px-3 py-2 text-right font-medium">Total</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 tabular-nums">
                      {rows.map((r) => (
                        <tr key={r.key}>
                          <td className="px-3 py-1.5 text-slate-700">{r.tooltip}</td>
                          <td className="px-3 py-1.5 text-right">{fmtDuration(r.billable)}</td>
                          <td className="px-3 py-1.5 text-right">{fmtDuration(r.nonBillable)}</td>
                          <td className="px-3 py-1.5 text-right font-medium">{fmtDuration(r.billable + r.nonBillable)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={rows} margin={{ top: 4, right: 4, left: -18, bottom: 0 }} barCategoryGap="28%">
                      <CartesianGrid vertical={false} stroke="#eef2f7" strokeDasharray="3 3" />
                      <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: "#64748b" }} interval="preserveStartEnd" minTickGap={8} />
                      <YAxis tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: "#64748b" }} unit="h" allowDecimals={false} />
                      <Tooltip content={<DarkTooltip />} cursor={{ fill: "rgba(50,64,200,0.06)" }} />
                      <Bar dataKey="billable" stackId="h" fill={BILLABLE} stroke="#fff" strokeWidth={1} maxBarSize={32} isAnimationActive={false}>
                        {rows.map((r) => (
                          <Cell key={r.key} radius={r.nonBillable ? [0, 0, 0, 0] : [6, 6, 0, 0]} />
                        ))}
                      </Bar>
                      <Bar dataKey="nonBillable" stackId="h" fill={NON_BILLABLE} stroke="#fff" strokeWidth={1} radius={[6, 6, 0, 0]} maxBarSize={32} isAnimationActive={false} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </section>

            {/* Project summary */}
            <section className="flex flex-col overflow-hidden rounded-2xl border border-slate-100 bg-white shadow-[0_1px_2px_rgba(10,0,130,0.04),0_10px_30px_-18px_rgba(10,0,130,0.18)]">
              <div className="flex flex-1 flex-col p-4">
                <h2 className="text-sm font-semibold text-[#0a174e]">Project summary</h2>
                {loading ? (
                  <div className="mx-auto mt-4 h-40 w-40 animate-pulse rounded-full bg-slate-100" />
                ) : !donut.length ? (
                  <p className="py-16 text-center text-sm text-slate-500">No project hours yet.</p>
                ) : (
                  <div className="flex flex-1 flex-wrap items-center justify-center gap-5 py-2">
                    <div className="relative h-36 w-36 shrink-0">
                      <ResponsiveContainer width="100%" height="100%">
                        <PieChart>
                          <Pie
                            data={donut}
                            dataKey="value"
                            nameKey="name"
                            innerRadius="72%"
                            outerRadius="100%"
                            stroke="#fff"
                            strokeWidth={2}
                            startAngle={90}
                            endAngle={-270}
                            isAnimationActive={false}
                          >
                            {donut.map((d) => (
                              <Cell key={d.id} fill={d.color} />
                            ))}
                          </Pie>
                          <Tooltip
                            formatter={(v, n) => [fmtDuration(v), n]}
                            contentStyle={{ background: "#0a174e", border: 0, borderRadius: 8, fontSize: 12 }}
                            itemStyle={{ color: "#fff" }}
                          />
                        </PieChart>
                      </ResponsiveContainer>
                      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                        <span className="text-lg font-semibold tabular-nums text-[#0a174e]">{summary.projects.length}</span>
                        <span className="text-[11px] text-slate-500">{summary.projects.length === 1 ? "project" : "projects"}</span>
                      </div>
                    </div>
                    <ul className="min-w-[10rem] flex-1 space-y-2.5">
                      {donut.map((d) => (
                        <li key={d.id} className="flex items-center gap-2 text-xs">
                          <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: d.color }} aria-hidden="true" />
                          <span className="min-w-0 flex-1 truncate text-slate-700" title={d.name}>{d.name}</span>
                          <span className="tabular-nums font-medium text-slate-700">{Math.round((d.value / summary.total) * 100)}%</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
              <div className="grid grid-cols-2 divide-x divide-slate-100 border-t border-slate-100">
                <div className="p-3.5">
                  <p className="text-[11px] text-slate-500">Average per day</p>
                  <p className="mt-0.5 flex items-center gap-1.5 text-base font-bold tabular-nums text-[#0a174e]">
                    {ready ? fmtDuration(summary.avgPerDay) : "—"}
                    {ready && <Delta current={summary.avgPerDay} previous={prev?.avgPerDay} />}
                  </p>
                </div>
                <div className="p-3.5">
                  <p className="text-[11px] text-slate-500">Longest day</p>
                  <p className="mt-0.5 text-base font-bold tabular-nums text-[#0a174e]">
                    {ready && busiest ? fmtDuration(busiest.billable + busiest.nonBillable) : "—"}
                  </p>
                  {ready && busiest && <p className="text-[11px] text-slate-400">{fmtDay(busiest.date)}</p>}
                </div>
              </div>
            </section>
          </div>

          {/* Projects table */}
          <section className="overflow-hidden rounded-2xl border border-slate-100 bg-white shadow-[0_1px_2px_rgba(10,0,130,0.04),0_10px_30px_-18px_rgba(10,0,130,0.18)]">
            <div className="flex flex-wrap items-center justify-between gap-2 p-3">
              <label className="relative min-w-[14rem] flex-1">
                <span className="sr-only">Search by project name</span>
                <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden="true" />
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search by project name"
                  className="h-9 w-full max-w-xl rounded-full border border-slate-200 bg-white pl-8 pr-3 text-xs text-slate-700 focus:border-[#0A0082] focus:outline-none focus:ring-2 focus:ring-[#0A0082]/20"
                />
              </label>
              {ready && (
                <span className="inline-flex items-center gap-1.5 text-xs text-slate-500">
                  <FolderKanban size={13} aria-hidden="true" />
                  {summary.projects.length} {summary.projects.length === 1 ? "project" : "projects"} · {summary.daysLogged} days logged
                </span>
              )}
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px] text-sm">
                <thead className="border-y border-slate-100 bg-slate-50/80 text-xs text-slate-500">
                  <tr>
                    <SortHeader id="name" label="Project" sort={sort} setSort={setSort} />
                    <SortHeader id="days" label="Days" sort={sort} setSort={setSort} right />
                    <SortHeader id="hours" label="Duration" sort={sort} setSort={setSort} right />
                    <SortHeader id="billable" label="Billable" sort={sort} setSort={setSort} right />
                    <th scope="col" className="px-3 py-2.5 text-right font-medium">% of time</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {loading ? (
                    [0, 1, 2].map((i) => (
                      <tr key={i}>
                        <td colSpan={5} className="px-3 py-3">
                          <div className="h-4 animate-pulse rounded bg-slate-100" />
                        </td>
                      </tr>
                    ))
                  ) : tableRows.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-3 py-8 text-center text-sm text-slate-500">
                        {query ? `No project matches “${query}”.` : "No project hours in this period."}
                      </td>
                    </tr>
                  ) : (
                    tableRows.map((p) => {
                      const pct = summary.total ? Math.round((p.hours / summary.total) * 100) : 0;
                      const color = colors[p.id] || OTHER_COLOR;
                      return (
                        <tr key={p.id} className="hover:bg-slate-50/70">
                          <td className="px-3 py-3">
                            <span className="flex items-center gap-2 font-medium text-[#0a174e]">
                              <span className="h-2.5 w-2.5 shrink-0 rounded-full ring-2 ring-offset-1" style={{ background: color, "--tw-ring-color": `${color}33` }} aria-hidden="true" />
                              {p.name}
                            </span>
                          </td>
                          <td className="px-3 py-3 text-right tabular-nums text-slate-600">{p.days}</td>
                          <td className="px-3 py-3 text-right font-medium tabular-nums text-slate-800">{fmtDuration(p.hours)}</td>
                          <td className="px-3 py-3 text-right tabular-nums text-slate-600">{fmtHours(p.billable)}h</td>
                          <td className="px-3 py-3">
                            <span className="flex items-center justify-end gap-2 tabular-nums text-slate-600">
                              <Ring pct={pct} color={color} />
                              {pct}%
                            </span>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </div>
  );
};

export default DashboardPage;

import React, { useEffect, useMemo, useState } from "react";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
  Cell,
} from "recharts";
import {
  AlertTriangle,
  BarChart3,
  BellRing,
  CheckCircle2,
  Clock,
  Hourglass,
  Inbox,
  Loader2,
  Scale,
  UserX,
} from "lucide-react";

import LoadingSpinner from "../../components/LoadingSpinner";
import { showStatusToast } from "../../components/toastfy/toast";
import api from "../../api/axiosInstance";
import { useNavigate } from "react-router-dom";
import TimesheetHeader from "./TimesheetHeader";
import useMonthScope from "./components/useMonthScope";
import MonthScopeSelect from "./components/MonthScopeSelect";
import { getManagerDashboardData } from "./api";
import { GoalCard } from "./components/TsFigures";

const DAY_ORDER = ["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY", "SUNDAY"];
const DAY_SHORT = { MONDAY: "Mon", TUESDAY: "Tue", WEDNESDAY: "Wed", THURSDAY: "Thu", FRIDAY: "Fri", SATURDAY: "Sat", SUNDAY: "Sun" };

const fmt = (n) => Number(n || 0).toLocaleString("en-US", { maximumFractionDigits: 1 });

const initials = (name = "") =>
  name.trim().split(/\s+/).slice(0, 2).map((w) => w.charAt(0).toUpperCase()).join("") || "?";

function CardShell({ icon: Icon, title, subtitle, aside, children, className = "" }) {
  return (
    <section className={`flex min-w-0 flex-col overflow-hidden rounded-xl border border-slate-200/80 bg-white shadow-sm ${className}`}>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 px-4 py-2.5">
        <div className="min-w-0">
          <h2 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#0a174e]">
            <Icon size={14} className="text-blue-600" aria-hidden="true" />
            {title}
          </h2>
          {subtitle && <p className="mt-0.5 text-[11px] text-slate-500">{subtitle}</p>}
        </div>
        {aside}
      </div>
      <div className="flex min-h-0 flex-1 flex-col px-4 py-3">{children}</div>
    </section>
  );
}

function EmptyBlock({ icon: Icon = Inbox, title, text, tone = "brand" }) {
  const tile = tone === "good" ? "bg-emerald-50 text-emerald-600" : "bg-[#0A0082]/[0.07] text-[#0A0082]";
  return (
    <div className="flex flex-1 items-center gap-3 rounded-xl border border-dashed border-slate-200 bg-slate-50/60 px-4 py-4">
      <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${tile}`}>
        <Icon size={18} aria-hidden="true" />
      </span>
      <div className="min-w-0">
        <p className="text-sm font-semibold text-[#0a174e]">{title}</p>
        {text && <p className="text-xs text-slate-500">{text}</p>}
      </div>
    </div>
  );
}

const ChartTooltip = ({ active, payload }) => {
  if (!active || !payload?.length) return null;
  const { label, hours } = payload[0].payload;
  return (
    <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 shadow-lg">
      <p className="text-xs font-semibold text-slate-500">{label}</p>
      <p className="text-sm font-bold text-[#0a174e]">{fmt(hours)} hrs</p>
    </div>
  );
};

// `periodLabel` names the month the summary covers. Defaulted so the other consumers
// of this component render exactly as before.
const ManagerDashboardView = ({
  data,
  loading,
  setStatusFilter,
  handleScroll,
  periodLabel = "Last 15 days",
}) => {
  const [stats, setStats] = useState(null);
  const [reminding, setReminding] = useState(false);

  useEffect(() => {
    if (!data) return;
    setStats({
      hoursLogged: Number(data.totalHours || 0),
      billableUtilization: Number(data.billablePercentage || 0),
      missingTimesheets: data.missingTimesheets || [],
      pending: Number(data.pending || 0),
    });
  }, [data]);

  const weeklyData = useMemo(() => {
    const summary = data?.weeklySummary || {};
    const keys = Object.keys(summary);
    if (!keys.length) return [];
    const ordered = [
      ...DAY_ORDER.filter((d) => d in summary),
      ...keys.filter((k) => !DAY_ORDER.includes(k)),
    ];
    return ordered.map((d) => ({
      day: DAY_SHORT[d] || d,
      label: d.charAt(0) + d.slice(1).toLowerCase(),
      hours: Number(summary[d] || 0),
    }));
  }, [data]);

  if (loading) {
    return <LoadingSpinner text="Loading manager dashboard..." />;
  }

  if (!stats) {
    return (
      <div className="my-4 flex items-center gap-2 rounded-xl border border-rose-100 bg-rose-50 px-4 py-3 text-sm text-rose-700">
        <AlertTriangle size={16} /> Failed to load dashboard data.
      </div>
    );
  }

  const handleRemind = async () => {
    if (!stats || stats.missingTimesheets.length === 0) {
      showStatusToast("No users to remind 🎉", "info");
      return;
    }

    const emails = stats.missingTimesheets.map((u) => u.email);

    setReminding(true);
    try {
      await api.post(
        `${window.__APP_CONFIG__.TIMESHEET_API_ENDPOINT}/api/timesheet/send_reminder`,
        emails,
      );
      showStatusToast(`Reminder emails sent to ${emails.length} users successfully!`, "success");
    } catch (error) {
      const respData = error.response?.data;
      if (respData !== undefined) {
        const errMsg = typeof respData === "string" ? respData : respData?.message || "";
        showStatusToast(`Failed to send reminders. Server response: ${errMsg}`, "error");
      } else {
        showStatusToast(`Failed to send reminders. Please try again.`, "error");
      }
    } finally {
      setReminding(false);
    }
  };

  const util = Math.min(Math.max(stats.billableUtilization, 0), 100);
  const billableHrs = (stats.hoursLogged * util) / 100;
  const nonBillableHrs = stats.hoursLogged - billableHrs;
  const missingCount = stats.missingTimesheets.length;
  const weekTotal = weeklyData.reduce((s, d) => s + d.hours, 0);
  const peak = weeklyData.reduce((best, d) => (d.hours > (best?.hours || 0) ? d : best), null);
  const canReview = typeof setStatusFilter === "function" && typeof handleScroll === "function";

  const utilChip =
    stats.hoursLogged === 0
      ? { text: "No data", tone: "neutral" }
      : util >= 80
        ? { text: "High", tone: "good" }
        : util >= 50
          ? { text: "Moderate", tone: "warn" }
          : { text: "Low", tone: "bad" };

  const remindButton = (
    <button
      type="button"
      onClick={handleRemind}
      disabled={reminding || missingCount === 0}
      className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full bg-brand-secondary px-3 text-xs font-semibold text-white shadow-md shadow-[#B83280]/25 transition hover:bg-brand-secondary-hover disabled:cursor-not-allowed disabled:opacity-50"
    >
      {reminding ? <Loader2 size={13} className="animate-spin" /> : <BellRing size={13} />}
      {reminding ? "Sending..." : missingCount > 0 ? "Remind all" : "Remind"}
    </button>
  );

  return (
    <div className="space-y-3">
      {/* KPI strip — same compact cards as the other Timesheet pages */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <GoalCard
          icon={Clock}
          tone="navy"
          label="Team hours"
          value={`${fmt(stats.hoursLogged)}h`}
          pct={stats.hoursLogged ? (billableHrs / stats.hoursLogged) * 100 : 0}
          goal={`${fmt(billableHrs)}h billable · ${fmt(nonBillableHrs)}h non-billable`}
        />
        <GoalCard
          icon={Scale}
          tone="teal"
          label="Billable utilisation"
          value={`${fmt(util)}%`}
          pct={util}
          goal={`${utilChip.text} · billable ÷ team hours`}
        />
        <GoalCard
          icon={Hourglass}
          tone="amber"
          label="Pending approval"
          value={`${stats.pending} ${stats.pending === 1 ? "week" : "weeks"}`}
          pct={stats.pending > 0 ? 100 : 0}
          goal={stats.pending > 0 ? (canReview ? "Waiting for you · click to review" : "Submitted weeks waiting for you") : "All clear — nothing to review"}
          onClick={
            canReview && stats.pending > 0
              ? () => {
                  setStatusFilter("Submitted");
                  handleScroll();
                }
              : undefined
          }
        />
        <GoalCard
          icon={UserX}
          tone="pink"
          label="Missing timesheets"
          value={`${missingCount} ${missingCount === 1 ? "person" : "people"}`}
          pct={missingCount > 0 ? 100 : 0}
          goal={missingCount > 0 ? `No timesheet · ${periodLabel}` : `Everyone logged · ${periodLabel}`}
        />
      </div>

      {/* Chart + missing list */}
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-5">
        <CardShell
          className="lg:col-span-3"
          icon={BarChart3}
          title="Hours logged by weekday"
          subtitle="Team hours for the selected period, by day of the week"
          aside={
            peak && weekTotal > 0 ? (
              <span className="rounded-full bg-[#0A0082]/[0.06] px-2.5 py-1 text-[11px] font-semibold text-[#0A0082]">
                Busiest: {peak.label} · {fmt(peak.hours)} hrs
              </span>
            ) : null
          }
        >
          {weekTotal > 0 ? (
            <ResponsiveContainer width="100%" height={200}>
              <BarChart data={weeklyData} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                <defs>
                  <linearGradient id="mgrBar" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#c9cdf0" />
                    <stop offset="100%" stopColor="#b3b9e8" />
                  </linearGradient>
                  <linearGradient id="mgrBarPeak" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#2f3f9e" />
                    <stop offset="100%" stopColor="#0A0082" />
                  </linearGradient>
                </defs>
                <CartesianGrid vertical={false} stroke="#eef0f5" />
                <XAxis dataKey="day" tick={{ fill: "#64748b", fontSize: 12 }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fill: "#94a3b8", fontSize: 12 }} axisLine={false} tickLine={false} allowDecimals={false} />
                <Tooltip cursor={{ fill: "rgba(10, 0, 130, 0.04)" }} content={<ChartTooltip />} />
                <Bar dataKey="hours" maxBarSize={40} radius={[6, 6, 0, 0]}>
                  {weeklyData.map((d) => (
                    <Cell key={d.day} fill={peak && d.day === peak.day ? "url(#mgrBarPeak)" : "url(#mgrBar)"} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          ) : (
            <EmptyBlock
              icon={BarChart3}
              title="No hours logged yet"
              text="Weekday totals appear once your team logs time for this period."
            />
          )}
        </CardShell>

        <CardShell
          className="lg:col-span-2"
          icon={UserX}
          title="Missing timesheets"
          subtitle={periodLabel}
          aside={missingCount > 0 ? remindButton : null}
        >
          {missingCount > 0 ? (
            <>
              <ul className="-mx-1 flex-1 space-y-0.5 overflow-y-auto pr-1" style={{ maxHeight: 200 }}>
                {stats.missingTimesheets.map((u, idx) => (
                  <li key={u.email || idx} className="flex items-center gap-3 rounded-lg px-1.5 py-2 transition hover:bg-slate-50">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#B83280]/10 text-[11px] font-bold text-[#B83280]">
                      {initials(u.fullName)}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-[#0a174e]">{u.fullName || "—"}</p>
                      <p className="truncate text-xs text-slate-500" title={u.email}>{u.email}</p>
                    </div>
                  </li>
                ))}
              </ul>
              <p className="mt-3 border-t border-slate-100 pt-2.5 text-[11px] leading-snug text-slate-400">
                Before the 15th, the period starts on the 1st of the month; on or after the 15th, it covers the last 15 days.
              </p>
            </>
          ) : (
            <EmptyBlock
              icon={CheckCircle2}
              tone="good"
              title="Everyone is up to date"
              text="No missing timesheets for this period. 🎉"
            />
          )}
        </CardShell>
      </div>
    </div>
  );
};

/**
 * The "Team dashboard" route (/timesheets/managerdashboard) renders this component on
 * its own, with no props. The Approvals page embeds it and passes the summary it has
 * already loaded. Standalone, it loads the same summary itself from
 * GET /api/manager/summary for the chosen month, so both views show the same figures.
 */
const TeamDashboardPage = () => {
  const navigate = useNavigate();
  const { startDate, endDate, label, monthKey, setMonthKey, options } = useMonthScope();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    getManagerDashboardData(startDate, endDate)
      .then((d) => {
        if (!cancelled) setData(d);
      })
      .catch(() => {
        if (!cancelled) setData(null);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [monthKey]);

  return (
    <div className="min-h-full space-y-3 bg-slate-50/60 p-3 sm:p-4">
      <TimesheetHeader
        rightSlot={
          <MonthScopeSelect options={options} value={monthKey} onChange={setMonthKey} disabled={loading} />
        }
      />
      <ManagerDashboardView
        data={data}
        loading={loading}
        // "Review" opens the approvals queue, where the decisions are made.
        setStatusFilter={() => {}}
        handleScroll={() => navigate("/managerapproval")}
        periodLabel={monthKey === options[0]?.value ? "Last 15 days" : label}
      />
    </div>
  );
};

// Embedded (Approvals page passes `data`/`loading`) or standalone (route, no props).
const ManagerDashboard = (props) =>
  props.data !== undefined || props.loading !== undefined ? (
    <ManagerDashboardView {...props} />
  ) : (
    <TeamDashboardPage />
  );

export default ManagerDashboard;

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
  ArrowRight,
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

const DAY_ORDER = ["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY", "SUNDAY"];
const DAY_SHORT = { MONDAY: "Mon", TUESDAY: "Tue", WEDNESDAY: "Wed", THURSDAY: "Thu", FRIDAY: "Fri", SATURDAY: "Sat", SUNDAY: "Sun" };

const fmt = (n) => Number(n || 0).toLocaleString("en-US", { maximumFractionDigits: 1 });

const initials = (name = "") =>
  name.trim().split(/\s+/).slice(0, 2).map((w) => w.charAt(0).toUpperCase()).join("") || "?";

// Paves figure-card tones (same family as the Expense dashboards / monthly report).
const TONES = {
  navy: { tile: "bg-[#0A0082]/[0.08] text-[#0A0082]", bar: "from-[#0A0082] to-[#4f63c9]" },
  emerald: { tile: "bg-emerald-500/10 text-emerald-700", bar: "from-emerald-600 to-teal-400" },
  amber: { tile: "bg-amber-400/15 text-amber-700", bar: "from-amber-500 to-orange-300" },
  magenta: { tile: "bg-[#B83280]/10 text-[#B83280]", bar: "from-[#B83280] to-[#ff7aa0]" },
};

const CHIP = {
  good: "bg-emerald-50 text-emerald-700",
  warn: "bg-amber-50 text-amber-700",
  bad: "bg-rose-50 text-rose-700",
  neutral: "bg-slate-100 text-slate-600",
};

/** One cell of the KPI strip: icon, short label, figure + unit, status chip, one line of detail, optional action. */
function FigureCard({ icon: Icon, tone, label, value, unit, chip, children, action }) {
  const t = TONES[tone] || TONES.navy;
  return (
    <div className="flex min-w-0 flex-col gap-2 px-4 py-4">
      <div className="flex items-center gap-3">
        <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${t.tile}`}>
          <Icon size={18} aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[11px] font-bold uppercase tracking-wide text-slate-500" title={label}>{label}</p>
          <p className="mt-0.5 flex items-baseline gap-1">
            <span className={`text-2xl font-bold leading-none tabular-nums tracking-tight ${Number(value) ? "text-[#0a174e]" : "text-slate-300"}`}>
              {value}
            </span>
            {unit && <span className="text-xs font-semibold text-slate-500">{unit}</span>}
          </p>
        </div>
        {chip && (
          <span className={`shrink-0 self-start rounded-full px-2 py-0.5 text-[10px] font-bold ${CHIP[chip.tone]}`}>
            {chip.text}
          </span>
        )}
      </div>
      <div className="flex min-h-[2rem] items-center justify-between gap-2">
        <div className="min-w-0 flex-1 text-xs leading-snug text-slate-500">{children}</div>
        {action}
      </div>
    </div>
  );
}

function CardShell({ icon: Icon, title, subtitle, aside, children, className = "" }) {
  return (
    <section className={`flex min-w-0 flex-col rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5 ${className}`}>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#0A0082]/[0.08] text-[#0A0082]">
            <Icon size={15} aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h2 className="text-sm font-bold text-[#0a174e]">{title}</h2>
            {subtitle && <p className="text-xs text-slate-500">{subtitle}</p>}
          </div>
        </div>
        {aside}
      </div>
      <div className="flex min-h-0 flex-1 flex-col">{children}</div>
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
const ManagerDashboard = ({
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
      className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-[#B83280] px-3 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-[#9D286D] disabled:cursor-not-allowed disabled:opacity-50"
    >
      {reminding ? <Loader2 size={13} className="animate-spin" /> : <BellRing size={13} />}
      {reminding ? "Sending..." : missingCount > 0 ? "Remind all" : "Remind"}
    </button>
  );

  return (
    <div className="my-5 space-y-4">
      {/* KPI row */}
      <div className="grid grid-cols-1 divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm sm:grid-cols-2 sm:divide-y-0 xl:grid-cols-4 [&>*]:border-slate-100 sm:[&>*:nth-child(even)]:border-l sm:[&>*:nth-child(n+3)]:border-t xl:[&>*:nth-child(n+3)]:border-t-0 xl:[&>*:not(:first-child)]:border-l">
        <FigureCard
          icon={Clock}
          tone="navy"
          label="Team hours"
          value={fmt(stats.hoursLogged)}
          unit="hrs"
        >
          <span className="font-semibold text-[#0a174e]">{fmt(billableHrs)}</span> billable ·{" "}
          <span className="font-semibold text-[#0a174e]">{fmt(nonBillableHrs)}</span> non-billable
        </FigureCard>

        <FigureCard
          icon={Scale}
          tone="emerald"
          label="Billable"
          value={fmt(util)}
          unit="%"
          chip={utilChip}
        >
          <div className="mb-1.5 h-1.5 w-full overflow-hidden rounded-full bg-emerald-50">
            <div className="h-full rounded-full bg-emerald-600 transition-all duration-500" style={{ width: `${util}%` }} />
          </div>
          of team hours are billable
        </FigureCard>

        <FigureCard
          icon={Hourglass}
          tone="amber"
          label="Pending"
          value={stats.pending}
          unit={stats.pending === 1 ? "week" : "weeks"}
          chip={stats.pending > 0 ? { text: "Action needed", tone: "warn" } : { text: "All clear", tone: "good" }}
          action={
            canReview && stats.pending > 0 ? (
              <button
                type="button"
                onClick={() => {
                  setStatusFilter("Submitted");
                  handleScroll();
                }}
                className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-[#0A0082] px-3 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-[#080066]"
              >
                Review <ArrowRight size={12} />
              </button>
            ) : null
          }
        >
          Submitted weeks waiting for you
        </FigureCard>

        <FigureCard
          icon={UserX}
          tone="magenta"
          label="Missing"
          value={missingCount}
          unit={missingCount === 1 ? "person" : "people"}
          chip={missingCount > 0 ? { text: "Follow up", tone: "bad" } : { text: "All filled", tone: "good" }}
          action={missingCount > 0 ? remindButton : null}
        >
          No timesheet · {periodLabel}
        </FigureCard>
      </div>

      {/* Chart + missing list */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-5">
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
            <ResponsiveContainer width="100%" height={240}>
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
              <ul className="-mx-1 flex-1 space-y-0.5 overflow-y-auto pr-1" style={{ maxHeight: 220 }}>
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

export default ManagerDashboard;

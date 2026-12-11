import React, { useEffect, useState } from "react";
import {
  BarChart,
  Bar,
  CartesianGrid,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
} from "recharts";
import { BellRing, CheckCircle2 } from "lucide-react";

// One series, so one colour: slot 1 of the validated categorical palette.
const TEAM_HOURS = "#257de0";

const HoursTip = ({ active, payload, label }) =>
  active && payload?.length ? (
    <div className="rounded-md border border-gray-200 bg-white px-3 py-2 text-xs shadow-md">
      <p className="font-semibold text-gray-900">{label}</p>
      <p className="tabular-nums text-gray-600">{payload[0].value} h logged</p>
    </div>
  ) : null;

import LoadingSpinner from "../../components/LoadingSpinner";
import { showStatusToast } from "../../components/toastfy/toast";
import api from "../../api/axiosInstance";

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
  const [weeklyData, setWeeklyData] = useState([]);
  const [reminding, setReminding] = useState(false);

  // Map server weekday names to short labels
  const dayMap = {
    MONDAY: "Mon",
    TUESDAY: "Tue",
    WEDNESDAY: "Wed",
    THURSDAY: "Thu",
    FRIDAY: "Fri",
    SATURDAY: "Sat",
    SUNDAY: "Sun",
  };

  useEffect(() => {
    if (!data) return;
    setStats({
      hoursLogged: data.totalHours,
      billableUtilization: data.billablePercentage,
      missingTimesheets: data.missingTimesheets || [],
      pending: data.pending,
    });

    const summary = data.weeklySummary || {};
    const formattedWeekly = Object.entries(summary).map(([day, hours]) => ({
      day: dayMap[day] || day,
      hours,
      utilization: data.billablePercentage,
    }));

    setWeeklyData(formattedWeekly);
  }, [data]);

  if (loading) {
    return <LoadingSpinner text="Loading team summary..." />;
  }

  if (!stats) {
    return (
      <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
        Couldn't load the team summary. Refresh the page to try again.
      </div>
    );
  }
  // ✅ NEW: Handle "Remind" button click
  const handleRemind = async () => {
    if (!stats || stats.missingTimesheets.length === 0) {
      showStatusToast("Nobody to remind.", "info");
      return;
    }

    const emails = stats.missingTimesheets.map((u) => u.email);

    setReminding(true);
    try {
      // ✅ FIXED URL: removed extra brace and ensured correct base URL usage
      await api.post(
        `${
          window.__APP_CONFIG__.TIMESHEET_API_ENDPOINT
        }/api/timesheet/send_reminder`,
        emails,
      );

      showStatusToast(
        `Reminder emails sent to ${emails.length} users successfully!`,
        "success",
      );
    } catch (error) {
      const respData = error.response?.data;
      if (respData !== undefined) {
        const errMsg = typeof respData === "string" ? respData : respData?.message || "";
        showStatusToast(
          `Failed to send reminders. Server response: ${errMsg}`,
          "error",
        );
      } else {
        showStatusToast(`Failed to send reminders. Please try again.`, "error");
      }
    } finally {
      setReminding(false);
    }
  };

  const missing = stats.missingTimesheets;
  const util = Number(stats.billableUtilization) || 0;

  return (
    <div className="space-y-4">
      <section
        aria-label="Team summary"
        className="grid grid-cols-2 rounded-lg border border-gray-200 bg-white lg:grid-cols-4 lg:divide-x lg:divide-gray-100"
      >
        <div className="px-4 py-3">
          <p className="text-xs font-medium text-gray-500">Team hours logged</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums text-gray-900">
            {stats.hoursLogged ?? 0}
            <span className="ml-1 text-sm font-normal text-gray-500">h</span>
          </p>
        </div>
        <div className="px-4 py-3">
          <p className="text-xs font-medium text-gray-500">Billable utilisation</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums text-gray-900">
            {util}
            <span className="ml-1 text-sm font-normal text-gray-500">%</span>
          </p>
          <div
            className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-gray-100"
            role="img"
            aria-label={`${util}% of logged hours are billable`}
          >
            <div className="h-full rounded-full" style={{ width: `${Math.min(util, 100)}%`, background: TEAM_HOURS }} />
          </div>
        </div>
        <div className="px-4 py-3">
          <p className="text-xs font-medium text-gray-500">Weeks waiting for you</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums text-gray-900">{stats.pending ?? 0}</p>
          {stats.pending > 0 && (
            <button
              type="button"
              onClick={() => {
                setStatusFilter?.("Submitted");
                handleScroll?.();
              }}
              className="mt-0.5 text-xs font-medium text-brand-primary hover:underline"
            >
              Review now
            </button>
          )}
        </div>
        <div className="px-4 py-3">
          <p className="text-xs font-medium text-gray-500">Missing timesheets</p>
          <p className={`mt-1 text-2xl font-semibold tabular-nums ${missing.length ? "text-amber-700" : "text-gray-900"}`}>
            {missing.length}
          </p>
          <p className="mt-0.5 text-xs text-gray-500">{periodLabel}</p>
        </div>
      </section>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <section className="rounded-lg border border-gray-200 bg-white lg:col-span-2">
          <header className="border-b border-gray-100 px-4 py-2.5">
            <h2 className="text-sm font-semibold text-gray-900">Team hours by day of week</h2>
          </header>
          <div className="p-4">
            {weeklyData.length > 0 ? (
              <ResponsiveContainer width="100%" height={200}>
                <BarChart data={weeklyData} margin={{ top: 4, right: 4, left: -16, bottom: 0 }}>
                  <CartesianGrid vertical={false} stroke="#eef0f3" />
                  <XAxis dataKey="day" tickLine={false} axisLine={{ stroke: "#e5e7eb" }} tick={{ fontSize: 11, fill: "#6b7280" }} />
                  <YAxis tickLine={false} axisLine={false} allowDecimals={false} tick={{ fontSize: 11, fill: "#9ca3af" }} unit="h" />
                  <Tooltip cursor={{ fill: "rgba(17,24,39,0.04)" }} content={<HoursTip />} />
                  <Bar dataKey="hours" fill={TEAM_HOURS} barSize={26} radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <p className="py-16 text-center text-xs text-gray-500">No hours logged yet.</p>
            )}
          </div>
        </section>

        <section className="flex flex-col rounded-lg border border-gray-200 bg-white">
          <header className="flex items-center justify-between gap-2 border-b border-gray-100 px-4 py-2.5">
            <h2 className="text-sm font-semibold text-gray-900">
              Missing timesheets
              <span className="ml-1.5 font-normal text-gray-500">· {periodLabel}</span>
            </h2>
            {missing.length > 0 && (
              <button
                type="button"
                onClick={handleRemind}
                disabled={reminding}
                className="inline-flex h-7 items-center gap-1 rounded-md border border-gray-200 px-2 text-xs font-medium text-gray-700 transition-colors hover:bg-gray-50 disabled:cursor-wait disabled:opacity-60"
              >
                <BellRing size={13} aria-hidden="true" />
                {reminding ? "Sending…" : `Remind ${missing.length}`}
              </button>
            )}
          </header>
          {missing.length > 0 ? (
            <ul className="max-h-56 flex-1 divide-y divide-gray-100 overflow-y-auto">
              {missing.map((u, idx) => (
                <li key={u.email || idx} className="flex items-center gap-2.5 px-4 py-2">
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-gray-100 text-[11px] font-semibold text-gray-600">
                    {(u.fullName || "?").trim().split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase()).join("")}
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-sm text-gray-900">{u.fullName}</span>
                    <span className="block truncate text-xs text-gray-500">{u.email}</span>
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <div className="flex flex-1 flex-col items-center justify-center gap-1.5 py-10 text-center">
              <CheckCircle2 size={20} className="text-emerald-500" aria-hidden="true" />
              <p className="text-xs text-gray-600">Everyone has logged their time.</p>
            </div>
          )}
          <p className="border-t border-gray-100 px-4 py-2 text-[11px] text-gray-400">
            Before the 15th this counts from the 1st of the month; from the 15th, the last 15 days.
          </p>
        </section>
      </div>
    </div>
  );
};

export default ManagerDashboard;

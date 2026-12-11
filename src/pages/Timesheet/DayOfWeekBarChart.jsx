import React, { useMemo } from "react";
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
import { BarChart3, Inbox } from "lucide-react";

// Helper to get weekday name from date
const getWeekday = (dateStr) => {
  const date = new Date(dateStr);
  return date.toLocaleDateString("en-US", { weekday: "long" });
};

const fmt = (n) =>
  Number(n || 0).toLocaleString("en-US", { maximumFractionDigits: 1 });

const ChartTooltip = ({ active, payload }) => {
  if (!active || !payload?.length) return null;
  const { day, hours } = payload[0].payload;
  return (
    <div className="rounded-lg bg-white px-3 py-2 shadow-lg ring-1 ring-slate-200">
      <p className="text-xs font-semibold text-slate-500">{day}</p>
      <p className="text-sm font-bold text-[#0a174e]">{fmt(hours)} hrs</p>
    </div>
  );
};

const DayOfWeekBarChart = ({ entries, dataOverride }) => {
  const data = useMemo(() => {
    if (Array.isArray(dataOverride)) return dataOverride;
    const weekdayTotals = {};
    entries.forEach((entry) => {
      const day = getWeekday(entry.date);
      const hours = parseFloat(entry.hours) || 0;
      if (!weekdayTotals[day]) weekdayTotals[day] = 0;
      weekdayTotals[day] += hours;
    });
    const orderedDays = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
    return orderedDays.map((day) => ({ day, hours: weekdayTotals[day] || 0 }));
  }, [entries, dataOverride]);

  const total = data.reduce((s, d) => s + (Number(d.hours) || 0), 0);
  const peak = data.reduce(
    (best, d) => (Number(d.hours) > Number(best?.hours || 0) ? d : best),
    null,
  );

  return (
    <section className="mtr-card">
      <div className="mtr-card-head">
        <div>
          <h2 className="mtr-card-title">
            <span className="mtr-card-title-icon">
              <BarChart3 />
            </span>
            Hours by Weekday
          </h2>
          <p className="mtr-card-sub">
            How this month&apos;s hours spread across the week.
          </p>
        </div>
        {peak && total > 0 && (
          <span className="mtr-badge !bg-[#0A0082]/[0.06] !text-[#0A0082]">
            Busiest: {peak.day} · {fmt(peak.hours)} hrs
          </span>
        )}
      </div>

      {total === 0 ? (
        <div className="mtr-empty">
          <span className="mtr-empty-icon">
            <Inbox size={18} />
          </span>
          <strong>No hours logged</strong>
          Day-wise totals will appear once timesheets are filled for this month.
        </div>
      ) : (
        <div className="flex-1" style={{ minHeight: 230 }}>
        <ResponsiveContainer width="100%" height={230}>
          <BarChart data={data} margin={{ top: 10, right: 8, left: -12, bottom: 0 }}>
            <defs>
              <linearGradient id="mtrBar" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#c9cdf0" />
                <stop offset="100%" stopColor="#b3b9e8" />
              </linearGradient>
              <linearGradient id="mtrBarPeak" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#2f3f9e" />
                <stop offset="100%" stopColor="#0A0082" />
              </linearGradient>
            </defs>
            <CartesianGrid vertical={false} stroke="#eef0f5" />
            <XAxis
              dataKey="day"
              tickFormatter={(d) => String(d).slice(0, 3)}
              tick={{ fill: "#6b7280", fontSize: 12 }}
              axisLine={false}
              tickLine={false}
            />
            <YAxis
              tick={{ fill: "#94a3b8", fontSize: 12 }}
              axisLine={false}
              tickLine={false}
              allowDecimals={false}
            />
            <Tooltip cursor={{ fill: "rgba(10, 0, 130, 0.04)" }} content={<ChartTooltip />} />
            <Bar dataKey="hours" name="Total Hours" maxBarSize={36} radius={[6, 6, 0, 0]}>
              {data.map((d) => (
                <Cell
                  key={d.day}
                  fill={peak && d.day === peak.day ? "url(#mtrBarPeak)" : "url(#mtrBar)"}
                />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
        </div>
      )}
    </section>
  );
};

export default DayOfWeekBarChart;

import React, { useState, useMemo } from "react";
import { PieChart, Inbox } from "lucide-react";

// Paves navy + magenta first, then the Expense dashboards' categorical series.
const COLORS = ["#0A0082", "#B83280", "#2a78d6", "#1baf7a", "#eda100", "#eb6834", "#e87ba4", "#008300"];

const fmt = (n) => Number(n || 0).toLocaleString("en-US", { maximumFractionDigits: 1 });
const pct = (part, whole) => (whole > 0 ? Math.round((part / whole) * 100) : 0);

const CENTER = 100;
const OUTER_R = 86;
const INNER_R = 60;

const slicePath = (startDeg, endDeg) => {
  const toXY = (r, deg) => {
    const rad = (deg * Math.PI) / 180;
    return [CENTER + r * Math.cos(rad), CENTER + r * Math.sin(rad)];
  };
  const [x1, y1] = toXY(OUTER_R, startDeg);
  const [x2, y2] = toXY(OUTER_R, endDeg);
  const [x3, y3] = toXY(INNER_R, endDeg);
  const [x4, y4] = toXY(INNER_R, startDeg);
  const large = endDeg - startDeg > 180 ? 1 : 0;
  return `M ${x1} ${y1} A ${OUTER_R} ${OUTER_R} 0 ${large} 1 ${x2} ${y2} L ${x3} ${y3} A ${INNER_R} ${INNER_R} 0 ${large} 0 ${x4} ${y4} Z`;
};

const ProjectDonutChart = ({ entries }) => {
  const [hovered, setHovered] = useState(null);

  const projects = useMemo(
    () =>
      (entries || []).map((e, i) => ({
        name: e.projectName,
        totalHours: Number(e.totalHours || 0),
        billableHours: Number(e.billableHours || 0),
        nonBillableHours: Number(e.nonBillableHours || 0),
        percentage: e.contribution,
        color: COLORS[i % COLORS.length],
      })),
    [entries],
  );

  const totalHours = projects.reduce((s, p) => s + p.totalHours, 0);

  const segments = useMemo(() => {
    if (totalHours <= 0) return [];
    let angle = -90;
    return projects
      .filter((p) => p.totalHours > 0)
      .map((p) => {
        const sweep = (p.totalHours / totalHours) * 360;
        const seg = { ...p, start: angle, end: angle + sweep };
        angle += sweep;
        return seg;
      });
  }, [projects, totalHours]);

  const active = projects.find((p) => p.name === hovered);

  return (
    <section className="mtr-card">
      <div className="mtr-card-head">
        <div>
          <h2 className="mtr-card-title">
            <span className="mtr-card-title-icon">
              <PieChart />
            </span>
            Project-wise Hours
          </h2>
          <p className="mtr-card-sub">Share of logged hours per project. Hover for the billable split.</p>
        </div>
        {projects.length > 0 && (
          <span className="mtr-badge">
            {projects.length} {projects.length === 1 ? "project" : "projects"}
          </span>
        )}
      </div>

      {projects.length === 0 ? (
        <div className="mtr-empty">
          <span className="mtr-empty-icon">
            <Inbox size={18} />
          </span>
          <strong>No project hours yet</strong>
          No project time was logged for this month.
        </div>
      ) : (
        <div className="flex flex-1 flex-col items-center gap-5 sm:flex-row sm:items-center">
          {/* Donut */}
          <div className="relative shrink-0" style={{ width: 200, height: 200 }}>
            <svg width="100%" height="100%" viewBox="0 0 200 200" role="img" aria-label="Project-wise hours distribution">
              <circle cx={CENTER} cy={CENTER} r={(OUTER_R + INNER_R) / 2} fill="none" stroke="#eef0f6" strokeWidth={OUTER_R - INNER_R} />
              {segments.length === 1 ? (
                <circle
                  cx={CENTER}
                  cy={CENTER}
                  r={(OUTER_R + INNER_R) / 2}
                  fill="none"
                  stroke={segments[0].color}
                  strokeWidth={OUTER_R - INNER_R}
                  onMouseEnter={() => setHovered(segments[0].name)}
                  onMouseLeave={() => setHovered(null)}
                />
              ) : (
                segments.map((s) => (
                  <path
                    key={s.name}
                    d={slicePath(s.start, s.end)}
                    fill={s.color}
                    stroke="#fff"
                    strokeWidth="2"
                    opacity={hovered && hovered !== s.name ? 0.35 : 1}
                    className="cursor-pointer transition-opacity duration-200"
                    onMouseEnter={() => setHovered(s.name)}
                    onMouseLeave={() => setHovered(null)}
                  />
                ))
              )}
            </svg>
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-12 text-center">
              {active ? (
                <>
                  <span className="max-w-full truncate text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                    {active.name}
                  </span>
                  <span className="text-xl font-bold tabular-nums text-[#0a174e]">{fmt(active.totalHours)}</span>
                  <span className="text-[11px] font-semibold text-slate-500">{active.percentage}% of total</span>
                </>
              ) : (
                <>
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Total hours</span>
                  <span className="text-2xl font-bold tabular-nums text-[#0a174e]">{fmt(totalHours)}</span>
                </>
              )}
            </div>
          </div>

          {/* Legend */}
          <ul className="w-full min-w-0 flex-1 space-y-0.5 overflow-y-auto" style={{ maxHeight: 240 }}>
            {projects.map((p) => (
              <li
                key={p.name}
                className="mtr-legend-row"
                data-active={hovered === p.name}
                onMouseEnter={() => setHovered(p.name)}
                onMouseLeave={() => setHovered(null)}
              >
                <span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: p.color }} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-slate-800" title={p.name}>{p.name}</p>
                  <p className="text-[11px] text-slate-500">
                    <span className="text-emerald-700">{fmt(p.billableHours)} billable ({pct(p.billableHours, p.totalHours)}%)</span>
                    {" · "}
                    {fmt(p.nonBillableHours)} non-billable
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-sm font-bold tabular-nums text-[#0a174e]">{p.percentage}%</p>
                  <p className="text-[11px] tabular-nums text-slate-500">{fmt(p.totalHours)} hrs</p>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
};

export default ProjectDonutChart;

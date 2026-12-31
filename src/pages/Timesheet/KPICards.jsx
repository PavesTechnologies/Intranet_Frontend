import React from "react";
import {
  Clock,
  CalendarDays,
  Scale,
  FolderKanban,
  Plane,
  CalendarOff,
} from "lucide-react";

const fmt = (n) =>
  Number(n || 0).toLocaleString("en-US", { maximumFractionDigits: 1 });

const HOURS_PER_DAY = 8;

// Paves figure-card tones (same family as the Expense dashboards).
const TONES = {
  navy: { accent: "#0A0082", accent2: "#4f63c9", tint: "rgba(10, 0, 130, 0.08)" },
  violet: { accent: "#6d28d9", accent2: "#a78bfa", tint: "rgba(109, 40, 217, 0.09)" },
  emerald: { accent: "#047857", accent2: "#2dd4bf", tint: "rgba(16, 185, 129, 0.11)" },
  blue: { accent: "#263383", accent2: "#4f63c9", tint: "rgba(38, 51, 131, 0.09)" },
  amber: { accent: "#b45309", accent2: "#fbbf24", tint: "rgba(251, 191, 36, 0.16)" },
  magenta: { accent: "#B83280", accent2: "#ff7aa0", tint: "rgba(184, 50, 128, 0.09)" },
};

// Status chip tones.
const CHIP = {
  good: "bg-emerald-50 text-emerald-700",
  warn: "bg-amber-50 text-amber-700",
  bad: "bg-rose-50 text-rose-700",
  neutral: "bg-slate-100 text-slate-600",
  brand: "bg-[#0A0082]/[0.07] text-[#0A0082]",
};

const Tile = ({ icon: Icon, label, value, unit, tone, chip, bar, rows }) => {
  const t = TONES[tone] || TONES.navy;
  return (
    <div
      className="mtr-kpi"
      style={{ "--kpi-accent": t.accent, "--kpi-accent-2": t.accent2, "--kpi-tint": t.tint }}
    >
      <div className="mtr-kpi-top">
        <span className="mtr-kpi-icon">
          <Icon strokeWidth={2} aria-hidden="true" />
        </span>
        <p className="mtr-kpi-label">{label}</p>
      </div>

      <div className="mtr-kpi-mid">
        <p className="mtr-kpi-value">
          {value}
          {unit && <span className="mtr-kpi-unit">{unit}</span>}
        </p>
        {chip && <span className={`mtr-kpi-chip ${CHIP[chip.tone]}`}>{chip.text}</span>}
      </div>

      {bar && (
        <div className="mtr-track" aria-hidden="true">
          {bar.map((b, i) => (
            <span key={i} style={{ width: `${b.pct}%`, background: b.color }} />
          ))}
        </div>
      )}

      <dl className="mtr-kpi-rows">
        {rows.map(([k, v, dot]) => (
          <div key={k}>
            <dt>
              {dot && <span className="mtr-kpi-dot" style={{ background: dot }} />}
              {k}
            </dt>
            <dd title={typeof v === "string" ? v : undefined}>{v}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
};

/**
 * KPI figure cards (Paves theme): headline figure, a status chip and two supporting figures each.
 */
const KPICards = ({ kpis, projects = [] }) => {
  const total = Number(kpis.monthlyTotalAdjusted || 0);
  const billable = Number(kpis.monthlyBillableHours || 0);
  const nonBillable = Number(kpis.monthlyNonBillableHours || 0);
  const workingDays = Number(kpis.totalWorkingDays || 0);
  const expected = workingDays * HOURS_PER_DAY;
  const progress = expected > 0 ? (total / expected) * 100 : 0;
  const gap = expected - total;
  const split = billable + nonBillable;
  const billPct = split > 0 ? Math.round((billable / split) * 100) : 0;
  const leaveDays = Number(kpis.leaves?.days || 0);
  const leaveHours = Number(kpis.leaves?.hours || 0);
  const nonWorkingDays = Number(kpis.holidays?.days || 0);
  const projectCount = Number(kpis.activeProjectsCount || 0);
  const availableDays = Math.max(workingDays - leaveDays, 0);
  const avgPerDay = availableDays > 0 ? total / availableDays : 0;

  const topProject = [...projects].sort(
    (a, b) => Number(b.totalHours || 0) - Number(a.totalHours || 0),
  )[0];

  const hoursChip =
    total === 0
      ? { text: "No entries", tone: "bad" }
      : progress >= 100
        ? { text: "Target met", tone: "good" }
        : progress >= 80
          ? { text: "Near target", tone: "warn" }
          : { text: "Below target", tone: "bad" };

  const billChip =
    split === 0
      ? { text: "No data", tone: "neutral" }
      : billPct >= 80
        ? { text: "High", tone: "good" }
        : billPct >= 50
          ? { text: "Moderate", tone: "warn" }
          : { text: "Low", tone: "bad" };

  return (
    <div className="mtr-kpis">
      <Tile
        icon={Clock}
        label="Hours Logged"
        value={fmt(total)}
        unit="hrs"
        tone="navy"
        chip={hoursChip}
        bar={[{ pct: Math.min(progress, 100), color: "linear-gradient(90deg,#0A0082,#4f63c9)" }]}
        rows={[
          ["Target", `${fmt(expected)} hrs · ${Math.round(progress)}%`],
          gap > 0 ? ["Short by", `${fmt(gap)} hrs`] : ["Extra", `${fmt(-gap)} hrs`],
        ]}
      />

      <Tile
        icon={CalendarDays}
        label="Working Days"
        value={workingDays}
        unit={workingDays === 1 ? "day" : "days"}
        tone="violet"
        chip={{ text: `${HOURS_PER_DAY} hrs/day`, tone: "brand" }}
        rows={[
          ["Available", `${fmt(availableDays)} days`],
          ["Avg logged", `${fmt(avgPerDay)} hrs/day`],
        ]}
      />

      <Tile
        icon={Scale}
        label="Billable Utilization"
        value={billPct}
        unit="%"
        tone="emerald"
        chip={billChip}
        bar={[
          { pct: billPct, color: "#059669" },
          { pct: split > 0 ? 100 - billPct : 0, color: "#a7f3d0" },
        ]}
        rows={[
          ["Billable", `${fmt(billable)} hrs`, "#059669"],
          ["Non-billable", `${fmt(nonBillable)} hrs`, "#a7f3d0"],
        ]}
      />

      <Tile
        icon={FolderKanban}
        label="Active Projects"
        value={projectCount}
        unit={projectCount === 1 ? "project" : "projects"}
        tone="blue"
        chip={projectCount > 0 ? { text: "Logged", tone: "brand" } : { text: "None", tone: "neutral" }}
        rows={[
          ["Top project", topProject?.projectName || "—"],
          [
            "Avg / project",
            projectCount > 0 ? `${fmt(total / projectCount)} hrs` : "—",
          ],
        ]}
      />

      <Tile
        icon={Plane}
        label="Leaves Taken"
        value={fmt(leaveDays)}
        unit={leaveDays === 1 ? "day" : "days"}
        tone="amber"
        chip={leaveDays > 0 ? { text: "Approved", tone: "good" } : { text: "None", tone: "neutral" }}
        rows={[
          ["Leave hours", `${fmt(leaveHours)} hrs`],
          [
            "Of working days",
            `${workingDays > 0 ? Math.round((leaveDays / workingDays) * 100) : 0}%`,
          ],
        ]}
      />

      <Tile
        icon={CalendarOff}
        label="Non-working Days"
        value={nonWorkingDays}
        unit={nonWorkingDays === 1 ? "day" : "days"}
        tone="magenta"
        chip={{ text: "Off days", tone: "neutral" }}
        rows={[
          ["Includes", "Weekends & holidays"],
          ["Calendar days", `${workingDays + nonWorkingDays}`],
        ]}
      />
    </div>
  );
};

export default KPICards;

import React from "react";
import { ArrowDownRight, ArrowUpRight } from "lucide-react";

// Pieces shared by the Timesheet Dashboard and History pages, so both read the same way.

export const normStatus = (st) => String(st || "").trim().toLowerCase().replace(/[\s-]+/g, "_");
export const WAITING = ["submitted", "re_submitted", "resubmitted", "pending", "partially_approved"];
export const NOT_SENT = ["draft", "rejected"];


/** "+12%" / "−4 pts" chip; green when the change is good, red when it isn't. */
export const Delta = ({ current, previous, unit = "%", invert = false, className = "" }) => {
  if (previous == null || (unit === "%" && !previous)) return null;
  const diff = unit === "%" ? Math.round(((current - previous) / previous) * 100) : Math.round(current - previous);
  const good = invert ? diff <= 0 : diff >= 0;
  const Icon = diff >= 0 ? ArrowUpRight : ArrowDownRight;
  return (
    <span
      title="Compared with the same number of days just before"
      className={`inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[11px] font-semibold tabular-nums ${
        good ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-700"
      } ${className}`}
    >
      <Icon size={11} aria-hidden="true" />
      {diff > 0 ? "+" : ""}
      {diff}
      {unit === "%" ? "%" : " pts"}
    </span>
  );
};

const BAR_TONES = {
  navy: { tile: "bg-[#0A0082]/10 text-[#0A0082]", bar: "from-[#0A0082] to-[#4f63c9]" },
  pink: { tile: "bg-[#ff3d72]/10 text-[#ff3d72]", bar: "from-[#ff3d72] to-[#ff7aa0]" },
  teal: { tile: "bg-teal-500/10 text-teal-700", bar: "from-emerald-500 to-teal-400" },
  amber: { tile: "bg-amber-400/15 text-amber-700", bar: "from-amber-400 to-orange-300" },
};

/** Figure card: label, value with change chip, a goal bar and what the bar measures. */
export const GoalCard = ({ icon: Icon, tone, label, value, delta, pct, goal, onClick, loading }) => {
  const t = BAR_TONES[tone];
  const Tag = onClick ? "button" : "div";
  return (
    <Tag
      type={onClick ? "button" : undefined}
      onClick={onClick}
      className={`flex flex-col rounded-xl border border-slate-200/80 bg-white px-3 py-2.5 text-left shadow-sm transition ${
        onClick ? "hover:border-slate-300 hover:shadow focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0A0082]/40" : ""
      }`}
    >
      <div className="flex items-center gap-3">
        <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-md ${t.tile}`}>
          <Icon size={14} aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate font-sans text-[10.5px] font-medium uppercase tracking-wider text-slate-500">{label}</p>
          <div className="flex items-baseline justify-between gap-2">
            <p className="truncate font-heading text-[15px] font-semibold leading-snug tabular-nums text-[#0a174e]">{loading ? "—" : value}</p>
            {!loading && delta}
          </div>
        </div>
      </div>
      <div className="mt-2 h-1 overflow-hidden rounded-full bg-slate-100" role="presentation">
        <div
          className={`h-full rounded-full bg-gradient-to-r ${t.bar} transition-[width] duration-500`}
          style={{ width: `${loading ? 0 : Math.min(100, Math.max(0, pct))}%` }}
        />
      </div>
      <p className="mt-1 truncate font-sans text-[10.5px] text-slate-500" title={typeof goal === "string" ? goal : undefined}>{goal}</p>
    </Tag>
  );
};


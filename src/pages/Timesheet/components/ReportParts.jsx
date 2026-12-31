import React from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import GenericTable from "../../../components/Table/table";

// Shared building blocks for the Timesheet report pages (Finance report, Monthly report).

export const num = (v) => {
  const n = parseFloat(String(v ?? "").replace("%", ""));
  return Number.isFinite(n) ? n : 0;
};
export const fmtNum = (v) => num(v).toLocaleString("en-IN", { maximumFractionDigits: 2 });

const initials = (name = "") =>
  String(name).trim().split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join("") || "?";

/**
 * Column header that says what the numbers are: the name, its unit underneath,
 * and the full definition as a tooltip, e.g. Billable / hours.
 */
export function Col({ label, unit, hint }) {
  return (
    <span className="flex flex-col items-center leading-tight" title={hint}>
      <span>{label}</span>
      {unit && <span className="text-[10px] font-normal normal-case tracking-normal text-blue-100/80">{unit}</span>}
    </span>
  );
}

/** An hours figure with its unit, so a bare "90" is never ambiguous. */
export function Hrs({ value, strong = false }) {
  if (value == null || value === "") return <span className="text-slate-400">—</span>;
  return (
    <span className={`tabular-nums ${strong ? "font-semibold text-[#0a174e]" : ""}`}>
      {fmtNum(value)}
      <span className="ml-0.5 text-[11px] font-normal text-slate-400">h</span>
    </span>
  );
}

/** A day count with its unit. */
export function Days({ value }) {
  if (value == null || value === "") return <span className="text-slate-400">—</span>;
  const n = num(value);
  return (
    <span className="tabular-nums">
      {fmtNum(n)}
      <span className="ml-1 text-[11px] font-normal text-slate-400">{n === 1 ? "day" : "days"}</span>
    </span>
  );
}

export function Person({ name, sub }) {
  return (
    <div className="flex items-center gap-2">
      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#0A0082]/10 text-[10px] font-semibold text-[#0A0082]">
        {initials(name)}
      </span>
      <div className="min-w-0">
        <p className="truncate font-medium capitalize text-gray-900">{name ?? "—"}</p>
        {sub != null && <p className="text-[10.5px] text-slate-400">#{sub}</p>}
      </div>
    </div>
  );
}

const BAR = {
  navy: "from-[#0A0082] to-[#4f63c9]",
  teal: "from-emerald-600 to-teal-400",
  amber: "from-amber-500 to-orange-300",
  pink: "from-[#B83280] to-[#e57bb5]",
};

/** A percentage with a small bar; `detail` (e.g. "90 of 90 h") says what it is a share of. */
export function PctBar({ value, tone, detail }) {
  if (value == null || value === "") return <span className="text-slate-400">—</span>;
  const v = num(value);
  return (
    <div className="flex items-center gap-2" title={detail}>
      <div className="h-1.5 w-16 overflow-hidden rounded-full bg-slate-100" aria-hidden="true">
        <div className={`h-full rounded-full bg-gradient-to-r ${BAR[tone]}`} style={{ width: `${Math.min(100, Math.max(0, v))}%` }} />
      </div>
      <div className="text-left leading-tight">
        <span className="text-xs font-semibold tabular-nums text-slate-700">{v.toFixed(v % 1 ? 1 : 0)}%</span>
        {detail && <p className="text-[10.5px] font-normal text-slate-400">{detail}</p>}
      </div>
    </div>
  );
}

/** Card with a small uppercase title, an optional right-hand slot and a one-line note explaining the figures. */
export function Section({ icon: Icon, title, aside, note, children }) {
  return (
    <section className="overflow-hidden rounded-xl border border-slate-200/80 bg-white shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 px-4 py-2.5">
        <div className="min-w-0">
          <h2 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#0a174e]">
            <Icon size={14} className="text-blue-600" aria-hidden="true" />
            {title}
          </h2>
          {note && <p className="mt-0.5 text-[11px] text-slate-500">{note}</p>}
        </div>
        {typeof aside === "string" ? <span className="text-[11px] font-semibold text-slate-500">{aside}</span> : aside}
      </div>
      {children}
    </section>
  );
}

// Thin adapter over the app-wide GenericTable (components/Table/table.jsx), so report
// tables share the global look: navy gradient header, striped rows, blue hover.
// `rows` is a list of cell arrays in header order; an empty list shows `empty`.
export function Table({ head, rows, empty, padded = true }) {
  if (!rows.length) {
    return <p className="px-4 py-8 text-center text-xs text-slate-500">{empty}</p>;
  }
  const columns = head.map((_, i) => `c${i}`);
  return (
    <div className={`overflow-x-auto ${padded ? "p-3" : ""}`}>
      <GenericTable
        headers={head}
        columns={columns}
        rows={rows.map((cells) => Object.fromEntries(cells.map((c, i) => [columns[i], c])))}
      />
    </div>
  );
}

export function PerPage({ value, onChange, count }) {
  return (
    <label className="flex items-center gap-2 text-[11px] text-slate-500">
      <span>{count} {count === 1 ? "row" : "rows"}</span>
      <span aria-hidden="true">·</span>
      <span>Show</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="h-7 w-16 rounded-md border border-slate-200 bg-white py-0 pl-2 pr-6 text-[11px] font-semibold text-[#0a174e] focus:border-[#0A0082] focus:outline-none focus:ring-2 focus:ring-[#0A0082]/20"
      >
        {[5, 8, 10, 15, 20].map((n) => (
          <option key={n} value={n}>{n}</option>
        ))}
      </select>
    </label>
  );
}

export function Pager({ page, total, setPage }) {
  if (total <= 1) return null;
  return (
    <nav aria-label="Pagination" className="flex items-center justify-end gap-2 border-t border-gray-100 px-4 py-2 text-[11px] text-slate-500">
      <span>Page {page} of {total}</span>
      <button
        type="button"
        onClick={() => setPage((p) => Math.max(1, p - 1))}
        disabled={page <= 1}
        aria-label="Previous page"
        className="flex h-7 w-7 items-center justify-center rounded-md border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-40"
      >
        <ChevronLeft size={14} />
      </button>
      <button
        type="button"
        onClick={() => setPage((p) => Math.min(total, p + 1))}
        disabled={page >= total}
        aria-label="Next page"
        className="flex h-7 w-7 items-center justify-center rounded-md border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-40"
      >
        <ChevronRight size={14} />
      </button>
    </nav>
  );
}

export function EmptyState({ icon: Icon, tone, title, text, action }) {
  const tones = {
    amber: "bg-amber-50 text-amber-600",
    rose: "bg-rose-50 text-rose-600",
    slate: "bg-slate-100 text-slate-500",
  };
  return (
    <div className="flex flex-col items-center rounded-xl border border-slate-200/80 bg-white px-6 py-12 text-center shadow-sm">
      <span className={`flex h-11 w-11 items-center justify-center rounded-2xl ${tones[tone]}`}>
        <Icon size={20} aria-hidden="true" />
      </span>
      <p className="mt-3 text-sm font-semibold text-[#0a174e]">{title}</p>
      <p className="mt-1 max-w-md text-xs text-slate-500">{text}</p>
      {action}
    </div>
  );
}

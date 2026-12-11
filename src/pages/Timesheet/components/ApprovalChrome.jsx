// Shared page chrome for the three approval views (Manager, Reporting Manager, Admin) so
// they read as one product, in the same Paves style as the Expense dashboards:
// a navy banner, queue summary cards, a section heading and one filter bar.

import React from "react";
import { Menu, MenuButton, MenuItem, MenuItems } from "@headlessui/react";
import { useNavigate } from "react-router-dom";
import {
  ArrowLeft,
  ChevronDown,
  MoreHorizontal,
  CheckCircle2,
  Hourglass,
  ListFilter,
  RotateCcw,
  Search,
  Users,
  XCircle,
} from "lucide-react";
import FilterListbox from "../../../components/filter/FilterListbox";

/** Navy banner: back button, icon, eyebrow, title, one line of detail and a right-hand action slot. */
export function ApprovalBanner({ icon: Icon, eyebrow, title, detail, actions, children }) {
  const navigate = useNavigate();
  return (
    <section
      onMouseMove={(e) => {
        const r = e.currentTarget.getBoundingClientRect();
        e.currentTarget.style.setProperty("--mx", `${e.clientX - r.left}px`);
        e.currentTarget.style.setProperty("--my", `${e.clientY - r.top}px`);
      }}
      className="group/hero paves-hero-bg relative z-10 rounded-2xl border border-[#E3E6F2] px-5 py-5 text-[#0A174E] shadow-[0_10px_28px_-18px_rgba(10,23,78,0.35)] sm:px-6"
    >
      {/* Same treatment as the dashboard welcome strip: cursor spotlight + thin brand line on top. */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden rounded-2xl">
        <div
          className="absolute inset-0 opacity-0 transition-opacity duration-500 group-hover/hero:opacity-100"
          style={{
            background:
              "radial-gradient(260px circle at var(--mx, 50%) var(--my, 50%), rgba(255,61,114,0.13), rgba(10,0,130,0.06) 45%, transparent 70%)",
          }}
        />
        <div className="absolute inset-x-0 top-0 h-[3px] bg-gradient-to-r from-[#0A0082] via-[#5B66B8] to-[#FF3D72]" />
      </div>
      <div className="relative flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex min-w-0 items-center gap-4">
          <button
            type="button"
            onClick={() => navigate(-1)}
            aria-label="Go back"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#E3E6F2] bg-white/90 text-[#78716C] shadow-sm transition hover:border-[#0A0082]/30 hover:text-[#0A0082] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0A0082]/20"
          >
            <ArrowLeft size={18} />
          </button>
          {Icon && (
            <span className="hidden h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-[#E3E6F2] bg-white/90 text-[#0A0082] shadow-sm sm:flex">
              <Icon size={22} aria-hidden="true" />
            </span>
          )}
          <div className="min-w-0">
            <p className="text-[11px] font-medium uppercase tracking-[0.12em] text-[#78716C]">{eyebrow}</p>
            <h1 className="mt-0.5 font-heading text-xl font-bold leading-snug tracking-tight sm:text-2xl">{title}</h1>
            {detail && <p className="mt-0.5 text-sm text-[#78716C]">{detail}</p>}
          </div>
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2 lg:shrink-0">{actions}</div>}
      </div>
      {children && <div className="relative mt-4 border-t border-[#E3E6F2] pt-3">{children}</div>}
    </section>
  );
}

/** A glass button for the banner's action slot. */
export function BannerButton({ icon: Icon, children, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex h-10 items-center gap-2 rounded-xl border border-[#E3E6F2] bg-white/90 px-4 text-sm font-semibold text-[#0A0082] shadow-sm transition hover:border-[#0A0082]/30 hover:bg-[#0A0082]/[0.03] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0A0082]/20"
    >
      {Icon && <Icon size={16} aria-hidden="true" />}
      {children}
    </button>
  );
}

const countWeeks = (data, match) =>
  (data || []).reduce(
    (n, user) => n + (user.weeklySummary || []).filter((w) => match((w.weeklyStatus || "").toUpperCase())).length,
    0,
  );

/**
 * Queue summary as one compact strip. Each figure is computed from the grouped timesheets the
 * view already loaded; when `onSelect` is given, clicking a figure filters the queue by that
 * status (click again to clear).
 */
export function QueueStats({ data, periodLabel, activeStatus = "All", onSelect }) {
  const people = (data || []).filter((u) =>
    (u.weeklySummary || []).some((w) => (w.weeklyStatus || "").toUpperCase() !== "APPROVED"),
  ).length;
  const submitted = countWeeks(data, (s) => s.includes("SUBMITTED"));
  const rejected = countWeeks(data, (s) => s.includes("REJECTED"));
  const approved = countWeeks(data, (s) => s === "APPROVED");

  const cells = [
    { key: "All", icon: Users, label: "People in queue", value: people, help: periodLabel, tile: "bg-[#0A0082]/[0.08] text-[#0A0082]", ring: "ring-[#0A0082]/30", unit: people === 1 ? "person" : "people" },
    { key: "Submitted", icon: Hourglass, label: "Awaiting approval", value: submitted, help: "Submitted weeks", tile: "bg-amber-400/15 text-amber-700", ring: "ring-amber-400/50", unit: submitted === 1 ? "week" : "weeks" },
    { key: "Rejected", icon: XCircle, label: "Sent back", value: rejected, help: "Rejected, to be fixed", tile: "bg-rose-500/10 text-rose-600", ring: "ring-rose-400/40", unit: rejected === 1 ? "week" : "weeks" },
    { key: "Approved", icon: CheckCircle2, label: "Approved", value: approved, help: "Already approved", tile: "bg-emerald-500/10 text-emerald-700", ring: "ring-emerald-400/40", unit: approved === 1 ? "week" : "weeks" },
  ];

  return (
    <div className="mt-4 grid grid-cols-2 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm xl:grid-cols-4">
      {cells.map((c, i) => {
        const clickable = typeof onSelect === "function";
        const active = clickable && activeStatus === c.key && c.key !== "All";
        const Tag = clickable ? "button" : "div";
        return (
          <Tag
            key={c.key}
            type={clickable ? "button" : undefined}
            onClick={clickable ? () => onSelect(active || c.key === "All" ? "All" : c.key) : undefined}
            aria-pressed={clickable ? active : undefined}
            title={clickable ? (c.key === "All" ? "Show everyone" : `Show only ${c.label.toLowerCase()}`) : undefined}
            className={`group flex items-center gap-3 px-4 py-3.5 text-left transition ${
              i > 0 ? "border-l border-slate-100" : ""
            } ${i >= 2 ? "border-t border-slate-100 xl:border-t-0" : ""} ${i === 2 ? "border-l-0 xl:border-l" : ""} ${
              clickable ? "hover:bg-[#0A0082]/[0.025] focus:outline-none focus-visible:bg-[#0A0082]/[0.04]" : ""
            } ${active ? "bg-[#0A0082]/[0.04]" : ""}`}
          >
            <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${c.tile} ${active ? `ring-2 ${c.ring}` : ""}`}>
              <c.icon size={18} aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[11px] font-bold uppercase tracking-wide text-slate-500">{c.label}</p>
              <p className="mt-0.5 flex items-baseline gap-1.5">
                <span className={`text-xl font-bold leading-none tabular-nums ${c.value ? "text-[#0a174e]" : "text-slate-300"}`}>
                  {c.value}
                </span>
                <span className="truncate text-xs text-slate-500">{c.unit} · {c.help}</span>
              </p>
            </div>
            {active && <span className="rounded-full bg-[#0A0082] px-2 py-0.5 text-[10px] font-bold text-white">Filtered</span>}
          </Tag>
        );
      })}
    </div>
  );
}

/**
 * One card for the whole queue: title + count, the filter bar, then the list (children).
 * Keeps the queue to a single block instead of heading / filters / toolbar / list rows.
 */
export function QueuePanel({ title = "Approval queue", subtitle, count, filters, children }) {
  return (
    <section className="mt-5 overflow-visible rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 pt-4 sm:px-5">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#0A0082]/[0.08] text-[#0A0082]">
            <ListFilter size={15} aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h2 className="text-sm font-bold text-[#0a174e]">{title}</h2>
            {subtitle && <p className="text-xs text-slate-500">{subtitle}</p>}
          </div>
        </div>
        {count != null && (
          <span className="rounded-full bg-[#0A0082]/[0.06] px-2.5 py-1 text-xs font-semibold text-[#0A0082]">
            {count} {count === 1 ? "person" : "people"}
          </span>
        )}
      </div>
      {filters && <div className="border-b border-slate-100 px-4 pb-4 pt-3 sm:px-5">{filters}</div>}
      <div className="rounded-b-2xl bg-[#f8f9fc] p-4 sm:p-5">{children}</div>
    </section>
  );
}

/** "Approval queue" heading with a count on the right. */
export function QueueHeading({ title = "Approval queue", subtitle, count }) {
  return (
    <div className="mb-3 mt-6 flex items-center justify-between gap-3">
      <div>
        <h2 className="text-base font-bold text-[#0a174e]">{title}</h2>
        {subtitle && <p className="text-xs text-slate-500">{subtitle}</p>}
      </div>
      {count != null && (
        <span className="rounded-full bg-[#0A0082]/[0.06] px-2.5 py-1 text-xs font-semibold text-[#0A0082]">
          {count} {count === 1 ? "person" : "people"}
        </span>
      )}
    </div>
  );
}

const STATUS_OPTIONS = [
  { value: "All", label: "All Statuses" },
  { value: "Submitted", label: "Submitted" },
  { value: "Approved", label: "Approved" },
  { value: "Rejected", label: "Rejected" },
];

const inputCls =
  "h-10 rounded-xl border border-slate-200 bg-slate-50 text-sm text-slate-700 placeholder-slate-400 transition focus:border-[#0A0082] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0A0082]/15";

/** Search, date, status, user and reset — identical in every view. */
export function ApprovalFilterBar({
  searchTerm,
  onSearch,
  selectedDate,
  onDate,
  statusFilter,
  onStatus,
  userFilter,
  onUser,
  userOptions = [],
  onReset,
  embedded = false,
}) {
  const active =
    Boolean(searchTerm?.trim()) || Boolean(selectedDate) || statusFilter !== "All" || userFilter !== "All Users";
  return (
    <div
      className={
        embedded
          ? "flex flex-wrap items-center gap-3"
          : "mb-5 flex flex-wrap items-center gap-3 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm"
      }
    >
      <div className="relative min-w-[240px] flex-1">
        <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
        <input
          type="text"
          placeholder="Search by user, description, location..."
          value={searchTerm}
          onChange={(e) => onSearch(e.target.value)}
          className={`${inputCls} w-full pl-9 pr-3`}
        />
      </div>
      <input
        type="date"
        value={selectedDate}
        onChange={(e) => onDate(e.target.value)}
        className={`${inputCls} shrink-0 px-3`}
        aria-label="Filter by date"
      />
      <div className="min-w-[140px] shrink-0">
        <FilterListbox options={STATUS_OPTIONS} value={statusFilter} onChange={onStatus} />
      </div>
      <div className="min-w-[160px] shrink-0">
        <FilterListbox
          options={[{ value: "All Users", label: "All Users" }, ...userOptions.map((u) => ({ value: u, label: u }))]}
          value={userFilter}
          onChange={onUser}
        />
      </div>
      <button
        type="button"
        onClick={onReset}
        disabled={!active}
        className="inline-flex h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border border-slate-200 bg-white px-3.5 text-sm font-semibold text-slate-600 transition hover:border-[#B83280]/40 hover:bg-[#B83280]/[0.05] hover:text-[#B83280] disabled:cursor-not-allowed disabled:opacity-50"
      >
        <RotateCcw size={14} />
        Reset
      </button>
    </div>
  );
}

/** Segment button used inside the approval tables' grouped toolbars. */
export const TOOL_BTN =
  "inline-flex h-10 items-center gap-2 px-3.5 text-sm font-semibold text-slate-700 transition hover:bg-[#0A0082]/[0.04] hover:text-[#0A0082] focus:outline-none focus-visible:bg-[#0A0082]/[0.06]";

/** Bordered group that holds TOOL_BTN segments. */
export const TOOL_GROUP = "inline-flex overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm";

/** Standalone outline button matching TOOL_GROUP height. */
export const TOOL_SOLO =
  "inline-flex h-10 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 text-sm font-semibold text-slate-700 shadow-sm transition hover:border-[#0A0082]/30 hover:text-[#0A0082] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0A0082]/20";

/** Select-all chip style. */
export const SELECT_ALL =
  "inline-flex h-10 items-center gap-2 cursor-pointer select-none rounded-xl border border-slate-200 bg-white px-3.5 text-sm font-semibold text-slate-600 shadow-sm";

/**
 * One "Actions" dropdown for an approval table: grouped sections (e.g. Export, Settings),
 * each item with an icon tile, a label and one line of help.
 * sections: [{ title, items: [{ key, icon, tone, label, help, onClick }] }]
 */
export function ActionsMenu({ sections = [], label = "Actions" }) {
  const visible = sections.filter((sec) => sec.items?.length);
  if (!visible.length) return null;
  return (
    <Menu as="div" className="relative">
      <MenuButton className="group inline-flex h-10 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 text-sm font-semibold text-slate-700 shadow-sm transition hover:border-[#0A0082]/30 hover:text-[#0A0082] focus:outline-none data-[open]:border-[#0A0082] data-[open]:text-[#0A0082] data-[open]:ring-2 data-[open]:ring-[#0A0082]/15 data-[focus]:ring-2 data-[focus]:ring-[#0A0082]/20">
        <MoreHorizontal size={16} aria-hidden="true" />
        {label}
        <ChevronDown
          size={14}
          aria-hidden="true"
          className="text-slate-400 transition-transform duration-200 group-data-[open]:rotate-180"
        />
      </MenuButton>

      {/* Anchored: the panel is portalled to <body>, so no card, overflow or z-index can hide it. */}
      <MenuItems
        anchor="bottom end"
        transition
        className="z-[9999] mt-2 w-72 origin-top-right overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl ring-1 ring-black/5 transition duration-150 ease-out focus:outline-none data-[closed]:-translate-y-1 data-[closed]:opacity-0"
      >
        {visible.map((sec, si) => (
          <div key={sec.title} className={`p-1.5 ${si > 0 ? "border-t border-slate-100" : ""}`}>
            <p className="px-2.5 pb-1 pt-1.5 text-[10px] font-bold uppercase tracking-[0.12em] text-slate-400">
              {sec.title}
            </p>
            {sec.items.map((item) => (
              <MenuItem key={item.key || item.label}>
                <button
                  type="button"
                  onClick={item.onClick}
                  className="group flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left transition data-[focus]:bg-[#0A0082]/[0.05]"
                >
                  <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${item.tone}`}>
                    <item.icon size={16} aria-hidden="true" />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold text-[#0a174e] group-data-[focus]:text-[#0A0082]">
                      {item.label}
                    </span>
                    {item.help && <span className="block truncate text-xs text-slate-500">{item.help}</span>}
                  </span>
                </button>
              </MenuItem>
            ))}
          </div>
        ))}
      </MenuItems>
    </Menu>
  );
}

/** "All caught up" card used by every approval table when its queue is empty. */
export function QueueEmpty({ message }) {
  return (
    <div className="flex flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-slate-200 bg-white px-6 py-10 text-center">
      <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600">
        <CheckCircle2 size={24} />
      </span>
      <p className="mt-2 text-sm font-bold text-[#0a174e]">All caught up</p>
      <p className="max-w-sm text-sm text-slate-500">{message}</p>
    </div>
  );
}

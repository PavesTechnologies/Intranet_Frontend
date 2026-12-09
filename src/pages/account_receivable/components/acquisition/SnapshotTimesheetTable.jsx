/**
 * Snapshot timesheets — the acquired labour records of one billing period.
 *
 * A snapshot is one row per person per day, so a period with several resources
 * is a long undifferentiated list: 8 people over a fortnight is 80 rows that
 * all look alike, and the questions a reviewer actually asks ("who worked on
 * this period, how much is each person costing, does anyone's line look
 * wrong?") can only be answered by scrolling and adding up by eye.
 *
 * So the default view is per resource: one summary row per person — hours,
 * rate, amount and share of the period — expandable to that person's daily
 * entries. "All entries" keeps the flat, sortable, paginated day-by-day list
 * for reconciling against TMS. With a single resource the grouping buys
 * nothing, so the flat list is the default and the toggle is hidden.
 */
import { useEffect, useMemo, useState } from "react";
import {
  ArrowUpDown,
  CalendarDays,
  ChevronDown,
  ChevronRight,
  Layers,
  Rows3,
  Search,
  Users,
  X,
} from "lucide-react";

import Pagination from "../../../../components/Pagination/pagination";
import { formatCurrency, formatDisplayDate } from "../../utils/format";

const PAGE_SIZE = 15;

/* ───────────────────────── helpers ───────────────────────── */

const toNumber = (value) => {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
};

/** Amount as stored, or derived from hours × rate when the API omits it. */
const amountOf = (record) =>
  record.amount !== undefined && record.amount !== null
    ? toNumber(record.amount)
    : toNumber(record.hours) * toNumber(record.rate);

const formatHours = (value) =>
  toNumber(value).toLocaleString(undefined, { maximumFractionDigits: 2 });

/** Two letters for the resource chip — "swaran raj alwala" → "SA". */
function initialsOf(name) {
  const parts = String(name || "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

/** Stable colour per resource so a person reads the same down the list. */
const AVATAR_TONES = [
  "bg-indigo-100 text-indigo-700",
  "bg-sky-100 text-sky-700",
  "bg-emerald-100 text-emerald-700",
  "bg-amber-100 text-amber-700",
  "bg-violet-100 text-violet-700",
  "bg-rose-100 text-rose-700",
  "bg-teal-100 text-teal-700",
];

function toneFor(key) {
  let hash = 0;
  const str = String(key || "");
  for (let i = 0; i < str.length; i += 1) hash = (hash * 31 + str.charCodeAt(i)) | 0;
  return AVATAR_TONES[Math.abs(hash) % AVATAR_TONES.length];
}

/** One group per resource, with the period totals that group contributes. */
function groupByResource(records) {
  const groups = new Map();

  records.forEach((record, idx) => {
    const name = record.employee || "Unassigned";
    const key = String(record.employeeId || record.resourceId || name);
    if (!groups.has(key)) {
      groups.set(key, {
        key,
        name,
        roles: new Set(),
        rates: new Set(),
        entries: [],
        hours: 0,
        amount: 0,
      });
    }
    const group = groups.get(key);
    if (record.role) group.roles.add(record.role);
    if (record.rate !== undefined && record.rate !== null && record.rate !== "") {
      group.rates.add(toNumber(record.rate));
    }
    group.entries.push({ ...record, __key: record.id || `${key}-${idx}` });
    group.hours += toNumber(record.hours);
    group.amount += amountOf(record);
  });

  return Array.from(groups.values()).map((group) => ({
    ...group,
    roles: Array.from(group.roles),
    rates: Array.from(group.rates).sort((a, b) => a - b),
    entries: group.entries.sort((a, b) => String(a.workDate).localeCompare(String(b.workDate))),
  }));
}

/* ───────────────────────── toolbar pieces ───────────────────────── */

function ViewToggle({ view, onChange }) {
  const options = [
    { key: "RESOURCE", label: "By resource", Icon: Layers },
    { key: "ENTRIES", label: "All entries", Icon: Rows3 },
  ];
  return (
    <div className="inline-flex h-8 shrink-0 items-center rounded-lg border border-slate-200 bg-slate-50 p-0.5" role="tablist">
      {options.map(({ key, label, Icon }) => {
        const active = view === key;
        return (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(key)}
            className={`inline-flex h-7 items-center gap-1.5 whitespace-nowrap rounded-md px-2.5 text-[11px] font-semibold transition ${
              active ? "bg-white text-indigo-700 shadow-sm" : "text-slate-500 hover:text-slate-700"
            }`}
          >
            <Icon className="h-3.5 w-3.5" />
            {label}
          </button>
        );
      })}
    </div>
  );
}

function TableSearch({ value, onChange, placeholder }) {
  return (
    <div className="relative w-full sm:w-56">
      <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
      <input
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
        className="h-8 w-full rounded-lg border border-slate-200 bg-white pl-8 pr-7 text-xs text-slate-700 outline-none transition placeholder:text-slate-400 focus:border-indigo-400 focus:ring-2 focus:ring-indigo-500/15"
      />
      {value && (
        <button
          type="button"
          onClick={() => onChange("")}
          aria-label="Clear search"
          className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  );
}

function SortHeader({ label, field, sort, onSort, align = "left" }) {
  const active = sort.field === field;
  return (
    <th
      scope="col"
      aria-sort={active ? (sort.asc ? "ascending" : "descending") : "none"}
      className={`px-3 py-2 ${align === "right" ? "text-right" : "text-left"}`}
    >
      <button
        type="button"
        onClick={() => onSort(field)}
        className={`inline-flex items-center gap-1 whitespace-nowrap transition hover:text-slate-700 ${
          align === "right" ? "flex-row-reverse" : ""
        } ${active ? "text-indigo-700" : ""}`}
      >
        {label}
        <ArrowUpDown className={`h-3 w-3 ${active ? "text-indigo-600" : "text-slate-300"}`} />
      </button>
    </th>
  );
}

/* ───────────────────────── resource view ───────────────────────── */

function ResourceRow({ group, currency, periodAmount, expanded, onToggle }) {
  const share = periodAmount > 0 ? Math.round((group.amount / periodAmount) * 100) : 0;
  const rateLabel =
    group.rates.length === 0
      ? "—"
      : group.rates.length === 1
        ? formatCurrency(group.rates[0], currency)
        : `${formatCurrency(group.rates[0], currency)} – ${formatCurrency(group.rates[group.rates.length - 1], currency)}`;

  return (
    <>
      <tr className={`transition ${expanded ? "bg-indigo-50/40" : "hover:bg-slate-50/70"}`}>
        <td className="py-2 pl-3 pr-2">
          <button
            type="button"
            onClick={onToggle}
            aria-expanded={expanded}
            aria-label={`${expanded ? "Hide" : "Show"} daily entries for ${group.name}`}
            className="flex w-full items-center gap-2.5 text-left"
          >
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-slate-400 transition hover:bg-slate-100 hover:text-slate-600">
              {expanded ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
            </span>
            <span
              className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[10px] font-bold ${toneFor(group.key)}`}
              aria-hidden="true"
            >
              {initialsOf(group.name)}
            </span>
            <span className="min-w-0">
              <span className="block truncate font-semibold text-slate-800">{group.name}</span>
              <span className="block truncate text-[11px] text-slate-500">
                {group.roles.length > 0 ? group.roles.join(", ") : "Role not set"}
              </span>
            </span>
          </button>
        </td>
        <td className="px-3 py-2 text-right tabular-nums text-slate-600">
          {group.entries.length}
        </td>
        <td className="px-3 py-2 text-right font-semibold tabular-nums text-slate-800">
          {formatHours(group.hours)}
        </td>
        <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums text-slate-600">{rateLabel}</td>
        <td className="px-3 py-2 text-right">
          <span className="block font-bold tabular-nums text-slate-900">
            {formatCurrency(group.amount, currency)}
          </span>
          <span className="mt-1 flex items-center justify-end gap-1.5">
            <span className="h-1 w-14 overflow-hidden rounded-full bg-slate-100" aria-hidden="true">
              <span className="block h-full rounded-full bg-indigo-500" style={{ width: `${share}%` }} />
            </span>
            <span className="w-8 text-right text-[10px] font-medium tabular-nums text-slate-400">{share}%</span>
          </span>
        </td>
      </tr>

      {expanded && (
        <tr>
          <td colSpan={5} className="bg-slate-50/70 px-3 pb-3 pt-1">
            <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
              <table className="min-w-full text-xs">
                <thead className="bg-slate-50 text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                  <tr>
                    <th scope="col" className="px-3 py-1.5 text-left">Work Date</th>
                    <th scope="col" className="px-3 py-1.5 text-left">Role</th>
                    <th scope="col" className="px-3 py-1.5 text-right">Hours</th>
                    <th scope="col" className="px-3 py-1.5 text-right">Rate</th>
                    <th scope="col" className="px-3 py-1.5 text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {group.entries.map((entry) => (
                    <tr key={entry.__key} className="hover:bg-slate-50/70">
                      <td className="whitespace-nowrap px-3 py-1.5 tabular-nums text-slate-600">
                        {formatDisplayDate(entry.workDate)}
                      </td>
                      <td className="whitespace-nowrap px-3 py-1.5 text-slate-500">{entry.role || "—"}</td>
                      <td className="px-3 py-1.5 text-right tabular-nums text-slate-700">{formatHours(entry.hours)}</td>
                      <td className="px-3 py-1.5 text-right tabular-nums text-slate-600">
                        {entry.rate ? formatCurrency(entry.rate, currency) : "—"}
                      </td>
                      <td className="px-3 py-1.5 text-right font-semibold tabular-nums text-slate-800">
                        {formatCurrency(amountOf(entry), currency)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </td>
        </tr>
      )}
    </>
  );
}

/* ───────────────────────── component ───────────────────────── */

export default function SnapshotTimesheetTable({ records, currency = "USD" }) {
  const rows = useMemo(() => (Array.isArray(records) ? records : []), [records]);

  const groups = useMemo(() => groupByResource(rows), [rows]);
  const multiResource = groups.length > 1;

  const [view, setView] = useState(multiResource ? "RESOURCE" : "ENTRIES");
  const [search, setSearch] = useState("");
  const [expandedKeys, setExpandedKeys] = useState(() => new Set());
  const [sort, setSort] = useState({ field: "workDate", asc: true });
  const [page, setPage] = useState(1);

  // A snapshot that turns out to have one resource (or several) should land on
  // the view that suits it, until the user picks one themselves.
  useEffect(() => {
    setView(multiResource ? "RESOURCE" : "ENTRIES");
    setExpandedKeys(new Set());
  }, [multiResource]);

  useEffect(() => {
    setPage(1);
  }, [search, view, sort.field, sort.asc]);

  const totals = useMemo(
    () =>
      rows.reduce(
        (acc, r) => ({ hours: acc.hours + toNumber(r.hours), amount: acc.amount + amountOf(r) }),
        { hours: 0, amount: 0 }
      ),
    [rows]
  );

  const query = search.trim().toLowerCase();

  const visibleGroups = useMemo(() => {
    const matched = query
      ? groups.filter(
          (g) =>
            g.name.toLowerCase().includes(query) ||
            g.roles.some((role) => String(role).toLowerCase().includes(query))
        )
      : groups;
    return [...matched].sort((a, b) => b.amount - a.amount || a.name.localeCompare(b.name));
  }, [groups, query]);

  const visibleEntries = useMemo(() => {
    const matched = query
      ? rows.filter((r) =>
          [r.employee, r.role, r.workDate].some((field) =>
            String(field || "").toLowerCase().includes(query)
          )
        )
      : rows;

    const { field, asc } = sort;
    const direction = asc ? 1 : -1;
    return [...matched].sort((a, b) => {
      if (field === "hours") return (toNumber(a.hours) - toNumber(b.hours)) * direction;
      if (field === "amount") return (amountOf(a) - amountOf(b)) * direction;
      const left = String(a[field] ?? "").toLowerCase();
      const right = String(b[field] ?? "").toLowerCase();
      return left.localeCompare(right) * direction;
    });
  }, [rows, query, sort]);

  const totalPages = Math.max(1, Math.ceil(visibleEntries.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const pageEntries = visibleEntries.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  const handleSort = (field) =>
    setSort((prev) => (prev.field === field ? { field, asc: !prev.asc } : { field, asc: true }));

  const toggleGroup = (key) =>
    setExpandedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  const allExpanded = visibleGroups.length > 0 && visibleGroups.every((g) => expandedKeys.has(g.key));
  const toggleAll = () =>
    setExpandedKeys(allExpanded ? new Set() : new Set(visibleGroups.map((g) => g.key)));

  if (rows.length === 0) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="flex items-center gap-2 border-b border-slate-100 px-4 py-3">
          <Users className="h-4 w-4 text-indigo-600" />
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">Timesheets (0)</h3>
        </div>
        <p className="px-3 py-6 text-center text-xs text-slate-500">
          No timesheet records in this snapshot.
        </p>
      </div>
    );
  }

  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
      {/* Header — title and period totals on the left, controls on the right.
          The totals read as one subtitle line rather than separate chips, so
          they never interleave with the controls as the card narrows. */}
      <div className="flex flex-col gap-3 border-b border-slate-100 px-4 py-3 xl:flex-row xl:items-center xl:justify-between">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
            <Users className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <h3 className="truncate text-xs font-bold uppercase tracking-wider text-slate-500">
              Timesheets ({rows.length})
            </h3>
            <p className="mt-0.5 flex items-center gap-1.5 whitespace-nowrap text-[11px] text-slate-500">
              <span>
                {groups.length} {groups.length === 1 ? "resource" : "resources"}
              </span>
              <span className="text-slate-300" aria-hidden="true">·</span>
              <span className="tabular-nums">{formatHours(totals.hours)} hrs</span>
              <span className="text-slate-300" aria-hidden="true">·</span>
              <span className="font-semibold tabular-nums text-slate-700">
                {formatCurrency(totals.amount, currency)}
              </span>
            </p>
          </div>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {multiResource && <ViewToggle view={view} onChange={setView} />}
          <TableSearch
            value={search}
            onChange={setSearch}
            placeholder={view === "RESOURCE" ? "Search resource / role" : "Search employee / role / date"}
          />
          {view === "RESOURCE" && visibleGroups.length > 0 && (
            <button
              type="button"
              onClick={toggleAll}
              className="inline-flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border border-slate-200 px-2.5 text-[11px] font-semibold text-slate-600 transition hover:bg-slate-50"
            >
              {allExpanded ? <ChevronRight className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
              {allExpanded ? "Collapse all" : "Expand all"}
            </button>
          )}
        </div>
      </div>

      {/* Resource view — one row per person, expandable to daily entries */}
      {view === "RESOURCE" ? (
        visibleGroups.length === 0 ? (
          <p className="px-3 py-8 text-center text-xs text-slate-500">
            No resource matches “{search}”.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full text-xs">
              <thead className="bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                <tr>
                  <th scope="col" className="px-3 py-2 text-left">Resource</th>
                  <th scope="col" className="px-3 py-2 text-right">Entries</th>
                  <th scope="col" className="px-3 py-2 text-right">Hours</th>
                  <th scope="col" className="px-3 py-2 text-right">Rate</th>
                  <th scope="col" className="px-3 py-2 text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {visibleGroups.map((group) => (
                  <ResourceRow
                    key={group.key}
                    group={group}
                    currency={currency}
                    periodAmount={totals.amount}
                    expanded={expandedKeys.has(group.key)}
                    onToggle={() => toggleGroup(group.key)}
                  />
                ))}
              </tbody>
              <tfoot className="border-t border-slate-200 bg-slate-50 text-xs font-semibold text-slate-700">
                <tr>
                  <td className="px-3 py-2">
                    {query ? `${visibleGroups.length} of ${groups.length} resources` : "Period total"}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">
                    {visibleGroups.reduce((s, g) => s + g.entries.length, 0)}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">
                    {formatHours(visibleGroups.reduce((s, g) => s + g.hours, 0))}
                  </td>
                  <td className="px-3 py-2" />
                  <td className="px-3 py-2 text-right tabular-nums text-slate-900">
                    {formatCurrency(
                      visibleGroups.reduce((s, g) => s + g.amount, 0),
                      currency
                    )}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        )
      ) : visibleEntries.length === 0 ? (
        <p className="px-3 py-8 text-center text-xs text-slate-500">No entry matches “{search}”.</p>
      ) : (
        /* Entry view — the flat day-by-day list, for reconciling against TMS */
        <>
          <div className="overflow-x-auto">
            <table className="min-w-full text-xs">
              <thead className="bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                <tr>
                  <SortHeader label="Employee" field="employee" sort={sort} onSort={handleSort} />
                  <SortHeader label="Role" field="role" sort={sort} onSort={handleSort} />
                  <SortHeader label="Work Date" field="workDate" sort={sort} onSort={handleSort} />
                  <SortHeader label="Hours" field="hours" sort={sort} onSort={handleSort} align="right" />
                  <th scope="col" className="px-3 py-2 text-right">Rate</th>
                  <SortHeader label="Amount" field="amount" sort={sort} onSort={handleSort} align="right" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {pageEntries.map((entry, idx) => (
                  <tr key={entry.id || `${entry.employee}-${entry.workDate}-${idx}`} className="hover:bg-slate-50/70">
                    <td className="whitespace-nowrap px-3 py-2">
                      <span className="flex items-center gap-2">
                        <span
                          className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[9px] font-bold ${toneFor(
                            entry.employeeId || entry.employee
                          )}`}
                          aria-hidden="true"
                        >
                          {initialsOf(entry.employee)}
                        </span>
                        <span className="font-medium text-slate-800">{entry.employee || "—"}</span>
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-3 py-2 text-slate-600">{entry.role || "—"}</td>
                    <td className="whitespace-nowrap px-3 py-2 tabular-nums text-slate-600">
                      <span className="inline-flex items-center gap-1.5">
                        <CalendarDays className="h-3 w-3 text-slate-300" />
                        {formatDisplayDate(entry.workDate)}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums text-slate-700">{formatHours(entry.hours)}</td>
                    <td className="px-3 py-2 text-right tabular-nums text-slate-600">
                      {entry.rate ? formatCurrency(entry.rate, currency) : "—"}
                    </td>
                    <td className="px-3 py-2 text-right font-semibold tabular-nums text-slate-900">
                      {formatCurrency(amountOf(entry), currency)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 bg-slate-50/60 px-3 py-2">
            <p className="text-[11px] tabular-nums text-slate-500">
              Showing {(currentPage - 1) * PAGE_SIZE + 1}–
              {Math.min(currentPage * PAGE_SIZE, visibleEntries.length)} of {visibleEntries.length}
              {query ? ` matching entries` : " entries"} ·{" "}
              <span className="font-semibold text-slate-700">
                {formatHours(visibleEntries.reduce((s, r) => s + toNumber(r.hours), 0))} hrs
              </span>{" "}
              ·{" "}
              <span className="font-semibold text-slate-700">
                {formatCurrency(
                  visibleEntries.reduce((s, r) => s + amountOf(r), 0),
                  currency
                )}
              </span>
            </p>
            <Pagination
              currentPage={currentPage}
              totalPages={totalPages}
              onPrevious={() => setPage((p) => Math.max(p - 1, 1))}
              onNext={() => setPage((p) => Math.min(p + 1, totalPages))}
              className="py-0"
            />
          </div>
        </>
      )}
    </div>
  );
}

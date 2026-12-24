import { formatShortDate } from "../../utils/financeFormatters";
import { formatUsdCompact, formatUsdFull } from "../utils/currency";
import { pctChange } from "../data/overviewSelectors";
import { MODULE_LABELS, statusTone } from "../components/primitives";

/** KPI comparison object for <KpiCard change>. */
export function compare(model, current, previous, { goodWhenUp = true, format = formatUsdCompact } = {}) {
  return {
    available: model.hasComparison,
    pct: model.hasComparison ? pctChange(current, previous) : null,
    goodWhenUp,
    previous: format(previous),
  };
}

export const count = (n) => n.toLocaleString("en-US");
export const percent = (n) => `${n.toFixed(1)}%`;

// Cell formats follow the intranet's work-list table (Expense Finance): bold amount,
// two-line reference with a mono sub-reference, avatar + name for the party.
const money = (v) => <span className="whitespace-nowrap text-sm font-semibold tabular-nums text-slate-900">{formatUsdFull(v)}</span>;
const date = (v) => <span className="whitespace-nowrap text-[13px] text-slate-600">{v ? formatShortDate(v) : "—"}</span>;
const ref = (row) => (
  <div className="min-w-0">
    <p className="truncate text-[13px] font-semibold text-slate-900 group-hover:text-[#0A0082]">{row.ref}</p>
    {row.secondaryRef && <p className="truncate font-mono text-[11px] text-slate-400">{row.secondaryRef}</p>}
    {row.broughtForward && <p className="text-[11px] text-slate-400">Brought forward</p>}
  </div>
);

const initialsOf = (name) =>
  String(name || "?")
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toUpperCase() || "?";

/** Avatar with initials, name and an optional second line. */
function PartyCell({ name, sub }) {
  return (
    <div className="flex min-w-0 items-center gap-2.5 text-left">
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#0A0082]/10 text-[11px] font-bold text-[#0A0082]" aria-hidden="true">
        {initialsOf(name)}
      </span>
      <div className="min-w-0">
        <p className="truncate text-sm font-medium text-slate-900" title={name}>{name || "—"}</p>
        {sub && <p className="truncate text-[11px] text-slate-400">{sub}</p>}
      </div>
    </div>
  );
}
const party = (v, sub) => <PartyCell name={v} sub={sub} />;
/** Date the item started waiting, with how long it has waited underneath (red from 3 days). */
const waitingSince = (r) => (
  <div className="whitespace-nowrap">
    <p className="text-[13px] text-slate-600">{r.waitingSince ? formatShortDate(r.waitingSince) : "—"}</p>
    <p className={`text-[11px] ${r.ageDays >= 3 ? "font-medium text-rose-600" : "text-slate-400"}`}>
      {r.ageDays > 0 ? `Waiting ${r.ageDays} day${r.ageDays === 1 ? "" : "s"}` : "Today"}
    </p>
  </div>
);
/** Project name only (no reference number). */
const projectName = (row) => (
  <p className="truncate text-[13px] font-semibold text-slate-900 group-hover:text-[#0A0082]" title={row.project}>{row.project || "—"}</p>
);
const days = (n, suffix) => (n > 0 ? <span className="whitespace-nowrap text-[13px] text-slate-600">{n} {suffix}</span> : <span className="text-slate-400">—</span>);

export const searchFields = (row) => [row.ref, row.secondaryRef, row.project, row.party, row.department, row.category, row.status, row.kind];

// ---------------------------------------------------------------------------
// Pending-actions queue columns (mixed modules)
// ---------------------------------------------------------------------------
/** Module as a soft type badge (same shape as the intranet's request-type badge). */
const MODULE_BADGE = {
  ar: "bg-indigo-100 text-indigo-800",
  ap: "bg-sky-100 text-sky-800",
  exp: "bg-emerald-100 text-emerald-800",
};

function ModuleCell({ module }) {
  return (
    <span className={`inline-flex items-center whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold ${MODULE_BADGE[module] ?? "bg-slate-100 text-slate-700"}`}>
      {MODULE_LABELS[module] ?? module}
    </span>
  );
}

const STATUS_STYLES = {
  good: "border-emerald-200 bg-emerald-50 text-emerald-700",
  warn: "border-amber-200 bg-amber-50 text-amber-700",
  bad: "border-rose-200 bg-rose-50 text-rose-700",
  info: "border-indigo-200 bg-indigo-50 text-indigo-700",
  neutral: "border-slate-200 bg-slate-50 text-slate-600",
};

/** Status: bordered pill (same shape as the intranet's approval status badge). */
function StatusCell({ status }) {
  return (
    <span className={`inline-flex items-center whitespace-nowrap rounded-full border px-2.5 py-1 text-[11px] font-semibold leading-none ${STATUS_STYLES[statusTone(status)]}`}>
      {status}
    </span>
  );
}

const moduleCol = { key: "module", header: "Module", render: (r) => <ModuleCell module={r.module} />, sortValue: (r) => r.module };

export const QUEUE_COLUMNS = {
  approvals: [
    { ...moduleCol, width: "12%" },
    { key: "party", header: "Customer", align: "block", render: (r) => party(r.party), width: "22%" },
    { key: "kind", header: "Action", render: (r) => <span className="whitespace-nowrap">{r.kind}</span>, width: "17%", hideBelow: "md" },
    { key: "ageDays", header: "Date", render: waitingSince, width: "14%", hideBelow: "sm" },
    { key: "amount", header: "Amount", align: "right", render: (r) => money(r.amount), width: "13%" },
    { key: "status", header: "Status", render: (r) => <StatusCell status={r.status} />, width: "14%" },
  ],
  overdue: [
    moduleCol,
    { key: "project", header: "Project", render: projectName, width: "20%" },
    { key: "party", header: "Customer", align: "block", render: (r) => party(r.party), width: "24%" },
    { key: "dueDate", header: "Due date", render: (r) => date(r.dueDate), hideBelow: "md" },
    { key: "ageDays", header: "Overdue by", align: "right", render: (r) => days(r.ageDays, "days") },
    { key: "amount", header: "Balance", align: "right", render: (r) => money(r.amount) },
  ],
  upcoming: [
    { key: "project", header: "Project", render: projectName, width: "20%" },
    { key: "party", header: "Vendor", align: "block", render: (r) => party(r.party), width: "24%" },
    { key: "dueDate", header: "Due date", render: (r) => date(r.dueDate) },
    { key: "ageDays", header: "Due in", align: "right", render: (r) => (r.ageDays === 0 ? "Today" : `${r.ageDays} days`), hideBelow: "sm" },
    { key: "amount", header: "Amount due", align: "right", render: (r) => money(r.amount) },
    { key: "status", header: "Status", render: (r) => <StatusCell status={r.status} />, hideBelow: "md" },
  ],
  reimbursements: [
    { key: "project", header: "Project", render: projectName, width: "20%" },
    { key: "party", header: "Employee", align: "block", render: (r) => party(r.party), width: "24%" },
    { key: "department", header: "Department", hideBelow: "md" },
    { key: "category", header: "Category", hideBelow: "lg" },
    { key: "ageDays", header: "Approved", align: "right", render: (r) => (r.ageDays ? `${r.ageDays} days ago` : "Today"), hideBelow: "sm" },
    { key: "amount", header: "Amount", align: "right", render: (r) => money(r.amount) },
  ],
};

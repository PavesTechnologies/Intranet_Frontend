import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { AlertTriangle, ArrowDownLeft, ArrowUpDown, ArrowUpRight, BookOpen, ChevronDown, ChevronLeft, ChevronRight, RefreshCw } from "lucide-react";
import Breadcrumb from "@/components/Breadcrumb/Breadcrumb";
import LoadingSpinner from "@/components/LoadingSpinner";
import TableFilterBar, { applyTableFilters, distinctOptions, emptyFilterValues, inAmountRange } from "@/pages/expense-management/components/common/TableFilterBar";
import { formatMoney, formatDate } from "@/pages/expense-management/approval-engine/constants/approvalLabels";
import { ledgerApi } from "@/pages/expense-management/api/ledgerApi";
import { useAuth } from "@/contexts/AuthContext";
import PageViewToggle, { PAGE_VIEWS, usePageView } from "@/pages/expense-management/components/page-guide/PageViewToggle";
import MyLedgerGuide from "@/pages/expense-management/pages/ledger/MyLedgerGuide";

// Money ledger, in two modes:
//   "employee": My Ledger, the signed-in employee's own money (GET /xms/employee/ledger/me)
//   "team":     Team Ledger for Finance, every employee's money and who processed each payment (GET /xms/finance/ledger)
// IN  = paid to the employee: advance paid out, reimbursement paid, late bill paid
// OUT = paid back by the employee: advance cash returned, salary deduction
// MEMO lines (bills settled from an advance) move no cash, so they never change the balance.
// Every figure comes from the backend; this page only filters and arranges them.

export const TYPE_LABELS = {
  ADVANCE_DISBURSED: "Advance received",
  REIMBURSEMENT_PAID: "Reimbursement",
  LATE_BILL_PAID: "Late bill paid",
  ADVANCE_RETURNED: "Advance returned",
  SALARY_DEDUCTION: "Salary deduction",
  SETTLED_FROM_ADVANCE: "Settled from advance",
};

// The words that differ between the two modes. Team mode reads from the company's side: money paid out, money back.
export const MODES = {
  employee: {
    title: "My Ledger",
    subtitle: "Every amount paid to you and paid back by you, with a running balance.",
    inColumn: "In",
    outColumn: "Out",
    directions: { IN: "Money in", OUT: "Money out", MEMO: "Settled from advance (no cash)" },
    types: { ADVANCE_DISBURSED: "Advance received" },
    summaryCaption: "Net cash you have received for this period.",
    inLabel: "Money in",
    inNote: "Advances and reimbursements paid to you",
    outLabel: "Money out",
    outNote: "Advance returned and salary deductions",
    memoNote: "They use money you already received, so they do not change the balance.",
    searchPlaceholder: "Reference or description",
    balanceNote: "Balance shows the running balance of your full ledger at each entry",
  },
  team: {
    title: "Team Ledger",
    subtitle: "Money paid out to every employee and paid back by them, with who processed each payment.",
    inColumn: "Paid out",
    outColumn: "Received",
    directions: { IN: "Paid out to employees", OUT: "Received back", MEMO: "Settled from advance (no cash)" },
    types: { ADVANCE_DISBURSED: "Advance paid out" },
    summaryCaption: "Net cash paid to employees for this period.",
    inLabel: "Paid out",
    inNote: "Advances, reimbursements and late bills paid",
    outLabel: "Received back",
    outNote: "Advance cash returned and salary deductions",
    memoNote: "They use advance money already paid out, so they do not change the balance.",
    searchPlaceholder: "Employee, reference or description",
    balanceNote: "Balance shows the running balance of the whole team ledger at each entry",
  },
};
const typeLabel = (cfg, type) => cfg.types[type] || TYPE_LABELS[type] || type;

/**
 * Team mode: one plain sentence saying whose money a line is and which way it went, e.g. "Advance paid to Asha Rao",
 * "Deducted from Asha Rao's salary". When it is the signed-in user's own money it says "you" / "your".
 */
export function whoseMoney(e, isMine = false) {
  const name = isMine ? "you" : e.employeeName || e.employeeId || "an employee";
  const owner = isMine ? "your" : `${name}'s`;
  switch (e.type) {
    case "ADVANCE_DISBURSED": return `Advance paid to ${name}`;
    case "REIMBURSEMENT_PAID": return `Reimbursed to ${name}`;
    case "LATE_BILL_PAID": return `Late bill paid to ${name}`;
    case "ADVANCE_RETURNED": return `Advance returned by ${name}`;
    case "SALARY_DEDUCTION": return `Deducted from ${owner} salary`;
    case "SETTLED_FROM_ADVANCE": return `${isMine ? "Your" : owner} bills settled from advance`;
    default: return isMine ? "Your money" : name;
  }
}

export const initials = (name) =>
  String(name || "?").split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join("") || "?";

// Team mode scopes, shown as tabs above the table. "Mine" is the Finance user's own money as an employee;
// "Processed by me" is what they paid out or recorded for others.
export const SCOPES = {
  ALL: { label: "Whole team", hint: "Every employee's money, including yours." },
  PROCESSED: { label: "Processed by me", hint: "Payments you recorded, for any employee." },
  MINE: { label: "My own money", hint: "Only your own advances, reimbursements and repayments, as an employee." },
};
export const inScope = (scope, e, me) => {
  if (scope === "MINE") return !!me && e.employeeId === me;
  if (scope === "PROCESSED") return !!me && e.processedById === me;
  return true;
};

/** The amount a line carries, whichever column it is in. */
export const amountOf = (e) => Number(e.amountIn ?? e.amountOut ?? e.memoAmount ?? 0);

const time = (e) => (e.date ? new Date(e.date).getTime() : Number.MAX_SAFE_INTEGER);

// Ties keep the ledger order (the backend's), so the running balance still reads sensibly.
export const SORTS = {
  DATE_ASC: { label: "Date: oldest first", compare: (a, b) => time(a) - time(b) || a.seq - b.seq },
  DATE_DESC: { label: "Date: newest first", compare: (a, b) => time(b) - time(a) || b.seq - a.seq },
  AMOUNT_DESC: { label: "Amount: high to low", compare: (a, b) => amountOf(b) - amountOf(a) || a.seq - b.seq },
  AMOUNT_ASC: { label: "Amount: low to high", compare: (a, b) => amountOf(a) - amountOf(b) || a.seq - b.seq },
  REFERENCE: { label: "Reference: A to Z", compare: (a, b) => String(a.reference || "").localeCompare(String(b.reference || "")) || a.seq - b.seq },
};
const DEFAULT_SORT = "DATE_ASC";
const PAGE_SIZES = [10, 25, 50];

/** Filters for the shared filter bar. Options list only the values the ledger actually has. */
export function ledgerFilters(entries, mode = "employee") {
  const cfg = MODES[mode] || MODES.employee;
  const has = (key, value) => entries.some((e) => e[key] === value);
  const team = mode === "team";
  const filters = [
    {
      key: "search", label: "Search", type: "search", placeholder: cfg.searchPlaceholder,
      match: (e, q) =>
        `${e.reference || ""} ${e.description || ""} ${team ? `${e.employeeName || ""} ${e.employeeId || ""}` : ""}`
          .toLowerCase()
          .includes(q.trim().toLowerCase()),
    },
  ];
  if (team) {
    filters.push(
      {
        key: "employee", label: "Employee", type: "select",
        options: distinctOptions(entries, (e) => e.employeeName || e.employeeId, "All employees"),
        match: (e, v) => (e.employeeName || e.employeeId) === v,
      },
      {
        key: "processedBy", label: "Processed by", type: "select",
        options: distinctOptions(entries, (e) => e.processedBy, "Anyone"),
        match: (e, v) => e.processedBy === v,
      },
    );
  }
  filters.push(
    {
      key: "direction", label: "Direction", type: "select",
      options: [{ label: "All directions", value: "" }, ...Object.entries(cfg.directions).filter(([v]) => has("direction", v)).map(([value, label]) => ({ value, label }))],
      match: (e, v) => e.direction === v,
    },
    {
      key: "type", label: "Entry type", type: "select",
      options: [{ label: "All entry types", value: "" }, ...Object.keys(TYPE_LABELS).filter((v) => has("type", v)).map((value) => ({ value, label: typeLabel(cfg, value) }))],
      match: (e, v) => e.type === v,
    },
    { key: "amount", label: "Amount", type: "amountRange", match: (e, v) => inAmountRange(amountOf(e), v) },
  );
  return filters;
}

/**
 * Team mode: one row per employee from the given entries, most paid out first. Net = paid out less received back;
 * memo lines are counted apart because they move no cash.
 */
export function employeeTotals(entries) {
  const byEmployee = new Map();
  entries.forEach((e) => {
    const key = e.employeeId || e.employeeName || "-";
    const row = byEmployee.get(key) || { employeeId: e.employeeId, name: e.employeeName || e.employeeId || "-", paidOut: 0, received: 0, count: 0 };
    row.paidOut += Number(e.amountIn || 0);
    row.received += Number(e.amountOut || 0);
    row.count += 1;
    byEmployee.set(key, row);
  });
  return [...byEmployee.values()]
    .map((r) => ({ ...r, net: r.paidOut - r.received }))
    .sort((a, b) => b.paidOut - a.paidOut || a.name.localeCompare(b.name));
}

/** The page numbers to show: always the first and last, the current one and its neighbours, "…" for gaps. */
export function pageNumbers(current, total) {
  const keep = new Set([1, total, current - 1, current, current + 1]);
  const out = [];
  for (let p = 1; p <= total; p += 1) {
    if (keep.has(p)) out.push(p);
    else if (out[out.length - 1] !== "…") out.push("…");
  }
  return out;
}

// Team mode links to the pages Finance may open: the advance settlement page and the claim page. Finance has no report
// detail page, so report references are shown as text there.
export const linkFor = (entry, mode = "employee") => {
  if (!entry.linkId) return null;
  const team = mode === "team";
  if (entry.linkType === "REPORT") return team ? null : `/expense-management/expenses/reports/${entry.linkId}`;
  if (entry.linkType === "ADVANCE") return team ? `/expense-management/cash-advance/settlement/${entry.linkId}` : `/expense-management/cash-advance/${entry.linkId}`;
  if (entry.linkType === "CLAIM") return `/expense-management/expenses/supplementary/${entry.linkId}`;
  return null;
};

// One summary line in the receipt style used by the dashboard ledgers: label, dotted leader, amount.
// The note sits on its own line under the label, so a long note can never push the amount out of the card.
function SummaryLine({ label, value, currency, minus = false, plus = false, result = false, note }) {
  return (
    <div className={result ? "mt-2 rounded-xl bg-[#0A0082]/[0.04] px-3 py-2.5" : "py-2"}>
      <div className="flex items-baseline gap-3">
        <p className={`shrink-0 text-sm ${result ? "font-semibold text-[#0A0082]" : "text-slate-700"}`}>{label}</p>
        <span className="min-w-4 flex-1 translate-y-[-3px] border-b border-dotted border-slate-300" aria-hidden="true" />
        <p
          className={`shrink-0 whitespace-nowrap text-right tabular-nums ${
            result ? "text-lg font-bold text-[#0A0082]" : minus ? "text-sm font-medium text-rose-600" : plus ? "text-sm font-medium text-emerald-700" : "text-sm font-medium text-slate-800"
          }`}
        >
          {`${minus ? "− " : plus ? "+ " : ""}${formatMoney(value ?? 0, currency)}`}
        </p>
      </div>
      {note && <p className="mt-0.5 text-xs text-slate-400">{note}</p>}
    </div>
  );
}

const inputClass =
  "h-10 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-700 focus:border-[#0A0082] focus:outline-none focus:ring-2 focus:ring-[#0A0082]/20";

// The entry cell: direction icon, title, the reference as a link, and the description.
// Team mode: the first line says whose money it is, in words, with their initials; tags mark your own lines.
function TeamEntryDetails({ entry: e, currency, me }) {
  const cfg = MODES.team;
  const memo = e.direction === "MEMO";
  const href = linkFor(e, "team");
  const mine = !!me && e.employeeId === me;
  const byMe = !!me && e.processedById === me;
  const tone = e.direction === "IN" ? "text-emerald-700" : e.direction === "OUT" ? "text-rose-700" : "text-slate-600";
  return (
    <div className="flex min-w-0 items-start gap-2.5" data-employee>
      <span
        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold ${mine ? "bg-amber-100 text-amber-800" : "bg-[#0A0082]/[0.07] text-[#0A0082]"}`}
        title={e.employeeName || e.employeeId}
        aria-hidden="true"
      >
        {initials(e.employeeName || e.employeeId)}
      </span>
      <div className="min-w-0">
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className={`font-semibold ${tone}`} data-whose>{whoseMoney(e, mine)}</span>
          {mine && <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-amber-800">You</span>}
        </p>
        {mine && <p className="text-[11px] text-slate-400">{e.employeeName || e.employeeId}</p>}
        <p className="mt-0.5 flex flex-wrap items-baseline gap-x-2 text-xs">
          <span className="text-slate-600">{typeLabel(cfg, e.type)}</span>
          {e.reference &&
            (href ? (
              <Link to={href} title={e.reference} className="max-w-full truncate font-medium text-[#0A0082] hover:underline">
                {e.reference}
              </Link>
            ) : (
              <span className="max-w-full truncate text-slate-500">{e.reference}</span>
            ))}
        </p>
        <p className="mt-0.5 break-words text-xs leading-snug text-slate-400">
          {e.description}
          {memo && ` · ${formatMoney(e.memoAmount, currency)} (no cash moved)`}
        </p>
        {(e.processedBy || byMe) && (
          <p className="mt-1 text-xs">
            {byMe ? (
              <span className="rounded-full bg-[#0A0082]/[0.07] px-2 py-0.5 font-medium text-[#0A0082]">Processed by you</span>
            ) : (
              <span className="text-slate-500">
                Processed by <span className="font-medium text-slate-700">{e.processedBy}</span>
              </span>
            )}
          </p>
        )}
      </div>
    </div>
  );
}

function EntryDetails({ entry: e, currency, mode = "employee", me }) {
  if (mode === "team") return <TeamEntryDetails entry={e} currency={currency} me={me} />;
  const cfg = MODES[mode] || MODES.employee;
  const memo = e.direction === "MEMO";
  const href = linkFor(e, mode);
  return (
    <div className="flex min-w-0 items-start gap-2">
      <span className="flex h-5 w-4 shrink-0 items-center" aria-hidden="true">
        {e.direction === "IN" && <ArrowDownLeft size={15} className="text-emerald-600" />}
        {e.direction === "OUT" && <ArrowUpRight size={15} className="text-rose-600" />}
        {memo && <BookOpen size={15} className="text-slate-400" />}
      </span>
      <div className="min-w-0">
        <p className="flex flex-wrap items-baseline gap-x-2">
          <span className={memo ? "" : "font-medium text-slate-800"}>{typeLabel(cfg, e.type)}</span>
          {e.reference &&
            (href ? (
              <Link to={href} title={e.reference} className="max-w-full truncate text-xs font-medium text-[#0A0082] hover:underline">
                {e.reference}
              </Link>
            ) : (
              <span className="max-w-full truncate text-xs text-slate-500">{e.reference}</span>
            ))}
        </p>
        <p className="mt-0.5 break-words text-xs leading-snug text-slate-400">
          {e.description}
          {memo && ` · ${formatMoney(e.memoAmount, currency)} (no cash moved)`}
        </p>
      </div>
    </div>
  );
}

const pageButton =
  "flex h-8 min-w-8 items-center justify-center rounded-lg border px-2 text-sm tabular-nums transition disabled:cursor-not-allowed disabled:border-slate-100 disabled:bg-slate-50 disabled:text-slate-300";

// Table footer: what is shown, numbered pages with previous/next, and how many rows per page.
function PaginationBar({ page, totalPages, pageSize, first, last, total, onPage, onPageSize }) {
  return (
    <nav aria-label="Ledger pages" className="flex flex-col gap-3 border-t border-slate-100 px-4 py-3 text-sm text-slate-500 sm:flex-row sm:items-center sm:justify-between">
      <p data-page-summary>
        Showing <span className="font-semibold text-slate-800 tabular-nums">{first}–{last}</span> of{" "}
        <span className="font-semibold text-slate-800 tabular-nums">{total}</span> entries
      </p>
      <div className="flex items-center gap-1">
        <button type="button" onClick={() => onPage(page - 1)} disabled={page === 1} aria-label="Previous page" className={`${pageButton} border-slate-200 bg-white text-slate-600 hover:border-[#0A0082] hover:text-[#0A0082]`}>
          <ChevronLeft size={15} />
        </button>
        {pageNumbers(page, totalPages).map((p, i) =>
          p === "…" ? (
            <span key={`gap-${i}`} className="px-1 text-slate-400">…</span>
          ) : (
            <button
              key={p}
              type="button"
              onClick={() => onPage(p)}
              aria-label={`Page ${p}`}
              aria-current={p === page ? "page" : undefined}
              className={`${pageButton} ${p === page ? "border-[#0A0082] bg-[#0A0082] font-semibold text-white" : "border-slate-200 bg-white text-slate-600 hover:border-[#0A0082] hover:text-[#0A0082]"}`}
            >
              {p}
            </button>
          ),
        )}
        <button type="button" onClick={() => onPage(page + 1)} disabled={page === totalPages} aria-label="Next page" className={`${pageButton} border-slate-200 bg-white text-slate-600 hover:border-[#0A0082] hover:text-[#0A0082]`}>
          <ChevronRight size={15} />
        </button>
      </div>
      <label className="flex items-center gap-2">
        Rows per page
        <select aria-label="Rows per page" value={pageSize} onChange={(e) => onPageSize(Number(e.target.value))} className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-sm text-slate-700 focus:border-[#0A0082] focus:outline-none">
          {PAGE_SIZES.map((n) => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
        </select>
      </label>
    </nav>
  );
}

export default function MyLedgerPage({ mode = "employee" }) {
  const team = mode === "team";
  const cfg = MODES[mode] || MODES.employee;
  const { user } = useAuth();
  const me = user?.employeeId ? String(user.employeeId) : null;
  const [scope, setScope] = useState("ALL");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [filterValues, setFilterValues] = useState(() => emptyFilterValues(ledgerFilters([], mode)));
  const [sortBy, setSortBy] = useState(DEFAULT_SORT);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(PAGE_SIZES[0]);
  const [ledger, setLedger] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  // "How it works" (the default) or the ledger itself (kept in the URL as ?view=data).
  const [view, setView] = usePageView();
  const showGuide = view === PAGE_VIEWS.GUIDE;

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const params = {};
      if (from) params.from = from;
      if (to) params.to = to;
      const res = await (team ? ledgerApi.getTeamLedger(params) : ledgerApi.getMyLedger(params));
      setLedger(res.data?.data ?? null);
    } catch (err) {
      setError(err.response?.data?.message || "Could not load your ledger.");
    } finally {
      setLoading(false);
    }
  }, [from, to, team]);

  useEffect(() => {
    load();
  }, [load]);

  const currency = ledger?.currencyCode || "INR";
  // seq = position in the ledger, used to break ties so equal dates or amounts keep the ledger order.
  const allEntries = useMemo(() => (ledger?.entries || []).map((e, seq) => ({ ...e, seq })), [ledger]);
  // Team mode: the scope tab (whole team / processed by me / my own money) narrows the ledger before the filters.
  const scopeCounts = useMemo(
    () => Object.fromEntries(Object.keys(SCOPES).map((k) => [k, allEntries.filter((e) => inScope(k, e, me)).length])),
    [allEntries, me],
  );
  const entries = useMemo(() => (team ? allEntries.filter((e) => inScope(scope, e, me)) : allEntries), [team, allEntries, scope, me]);
  const filterDefs = useMemo(() => ledgerFilters(entries, mode), [entries, mode]);
  const filtered = useMemo(() => applyTableFilters(entries, filterDefs, filterValues), [entries, filterDefs, filterValues]);
  const sorted = useMemo(() => [...filtered].sort((SORTS[sortBy] || SORTS[DEFAULT_SORT]).compare), [filtered, sortBy]);

  const totalPages = Math.max(1, Math.ceil(sorted.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const firstIndex = (currentPage - 1) * pageSize;
  const rows = sorted.slice(firstIndex, firstIndex + pageSize);

  // Back to page 1 whenever what is listed changes.
  useEffect(() => {
    setPage(1);
  }, [filterValues, sortBy, pageSize, ledger, scope]);

  // Opening and closing rows only make sense around the full ledger in date order: at the top of the first page and
  // the bottom of the last one. With filters or another sort they are left out; the summary card always has them.
  const filtersActive = filtered.length !== allEntries.length;
  const ledgerOrder = sortBy === "DATE_ASC" && !filtersActive;
  const showOpening = ledgerOrder && currentPage === 1;
  const showClosing = ledgerOrder && currentPage === totalPages;
  // An account whose login has no employee ID has no ledger of its own (the server returns it empty); say why.
  const noEmployeeId = !team && !me;
  const emptyText = noEmployeeId
    ? "Your login is not linked to an employee ID, so there is no ledger to show. Ask an admin to link your employee record."
    : entries.length === 0 ? "No entries for this period." : "No entries match these filters.";
  // Team mode: per-employee totals of the rows the filters keep, so the breakdown always matches the table.
  const perEmployee = useMemo(() => (team ? employeeTotals(filtered) : []), [team, filtered]);
  const [showAllEmployees, setShowAllEmployees] = useState(false);
  const showEmployee = (name) => setFilterValues((v) => ({ ...v, employee: v.employee === name ? "" : name }));

  const breadcrumbs = [
    { label: "Expense Management", to: "/expense-management/dashboard" },
    { label: cfg.title },
  ];

  return (
    <div className="space-y-3">
      <Breadcrumb items={breadcrumbs} />

      {/* Header: the same frame as My Expenses. The period picker belongs to the ledger, so it shows only there. */}
      <div className="flex flex-col gap-3 rounded-xl border border-gray-200 bg-white p-3.5 shadow-sm sm:p-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0">
          <h1 className="text-lg font-bold text-[#0a174e]">{cfg.title}</h1>
          <p className="mt-0.5 text-xs text-gray-500">{cfg.subtitle}</p>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <PageViewToggle view={view} onChange={setView} dataLabel={cfg.title} />
          {!showGuide && (
          <>
          <span className="mb-2.5 hidden text-xs font-semibold uppercase tracking-wide text-slate-400 md:block">Period</span>
          <label className="flex flex-col text-xs font-medium text-slate-500">
            From
            <input type="date" aria-label="From date" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} className={inputClass} />
          </label>
          <label className="flex flex-col text-xs font-medium text-slate-500">
            To
            <input type="date" aria-label="To date" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} className={inputClass} />
          </label>
          <button
            type="button"
            onClick={load}
            aria-label="Refresh ledger"
            className="flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
          >
            <RefreshCw size={16} />
          </button>
          </>
          )}
        </div>
      </div>

      {showGuide ? (
        <MyLedgerGuide mode={mode} onShowLedger={() => setView(PAGE_VIEWS.DATA)} />
      ) : (
      <>
      {error && (
        <p role="alert" className="flex items-start gap-1.5 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
          <AlertTriangle size={15} className="mt-0.5 shrink-0" />
          {error}
        </p>
      )}

      {loading ? (
        <div className="flex justify-center py-16">
          <LoadingSpinner />
        </div>
      ) : (
        ledger && (
          <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_360px]">
            {/* Transactions */}
            <div className="min-w-0 space-y-3">
            {team && (
              <div className="rounded-xl border border-slate-200 bg-white p-1.5 shadow-sm">
                <div role="tablist" aria-label="Whose entries" className="grid grid-cols-1 gap-1 sm:grid-cols-3">
                  {Object.entries(SCOPES).map(([key, s]) => {
                    const active = scope === key;
                    return (
                      <button
                        key={key}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => setScope(key)}
                        disabled={key !== "ALL" && !me}
                        className={`flex items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-sm transition disabled:cursor-not-allowed disabled:opacity-50 ${
                          active ? "bg-[#0A0082] text-white shadow-sm" : "text-slate-600 hover:bg-slate-50"
                        }`}
                      >
                        <span className="font-medium">{s.label}</span>
                        <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums ${active ? "bg-white/20 text-white" : "bg-slate-100 text-slate-600"}`}>
                          {scopeCounts[key] ?? 0}
                        </span>
                      </button>
                    );
                  })}
                </div>
                <p className="px-2 pb-1 pt-2 text-xs text-slate-500" data-scope-hint>
                  {SCOPES[scope].hint}
                  {scope === "MINE" && (
                    <>
                      {" "}
                      <Link to="/expense-management/ledger/my" className="font-medium text-[#0A0082] hover:underline">
                        Open My Ledger
                      </Link>{" "}
                      for your own running balance.
                    </>
                  )}
                </p>
              </div>
            )}
            <div className="flex flex-col gap-2 lg:flex-row lg:items-start">
              <div className="min-w-0 flex-1">
                <TableFilterBar
                  filters={filterDefs}
                  values={filterValues}
                  onChange={setFilterValues}
                  onReset={() => setFilterValues(emptyFilterValues(filterDefs))}
                  resultCount={filtered.length}
                  totalCount={entries.length}
                  noun="entries"
                />
              </div>
              <div className="relative lg:w-56 lg:pt-3">
                <ArrowUpDown size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 lg:top-[calc(50%+6px)]" aria-hidden="true" />
                <select
                  aria-label="Sort entries"
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value)}
                  className={`${inputClass} w-full cursor-pointer appearance-none pl-9 pr-9`}
                >
                  {Object.entries(SORTS).map(([value, s]) => (
                    <option key={value} value={value}>
                      {s.label}
                    </option>
                  ))}
                </select>
                <ChevronDown size={15} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 lg:top-[calc(50%+6px)]" aria-hidden="true" />
              </div>
            </div>
            {!ledgerOrder && entries.length > 0 && (
              <p className="px-1 text-xs text-slate-500">
                {cfg.balanceNote}, so it does not add up down a filtered or re-sorted list.
              </p>
            )}
            <section className="overflow-hidden rounded-2xl border border-slate-100 bg-white shadow-[0_1px_2px_rgba(10,0,130,0.04),0_10px_30px_-18px_rgba(10,0,130,0.18)]">
              {/* Wide screens: a table that always fits its box (no side scroll). The reference sits under the entry
                  title, so five columns are enough; fixed column widths keep the amounts lined up down the page. */}
              <table className="hidden w-full table-fixed text-sm md:table">
                <colgroup>
                  <col className="w-[104px]" />
                  <col />
                  <col className="w-[128px]" />
                  <col className="w-[128px]" />
                  <col className="w-[136px]" />
                </colgroup>
                <thead className="bg-slate-50 text-left text-[11px] font-medium uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-3 py-3 pl-4">Date</th>
                    <th className="px-3 py-3">Entry</th>
                    <th className="px-3 py-3 text-right">{cfg.inColumn}</th>
                    <th className="px-3 py-3 text-right">{cfg.outColumn}</th>
                    <th className="px-3 py-3 pr-4 text-right">Balance</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {showOpening && (
                    <tr className="bg-slate-50/50 text-slate-500">
                      <td className="px-3 py-3 pl-4" colSpan={4}>
                        Opening balance{ledger.from ? ` on ${formatDate(ledger.from)}` : ""}
                      </td>
                      <td className="whitespace-nowrap px-3 py-3 pr-4 text-right font-medium tabular-nums">{formatMoney(ledger.openingBalance, currency)}</td>
                    </tr>
                  )}
                  {rows.length === 0 && (
                    <tr>
                      <td colSpan={5} className="px-4 py-10 text-center text-slate-400">
                        {emptyText}
                      </td>
                    </tr>
                  )}
                  {rows.map((e) => {
                    const memo = e.direction === "MEMO";
                    return (
                      // align-top: the date and amounts sit on the same line as the entry title.
                      <tr key={e.seq} data-direction={e.direction} className={`align-top ${team && me && e.employeeId === me ? "bg-amber-50/40" : ""} hover:bg-slate-50/60 ${memo ? "text-slate-500" : ""}`}>
                        <td className="whitespace-nowrap px-3 py-3 pl-4 tabular-nums">{e.date ? formatDate(e.date) : "-"}</td>
                        <td className="px-3 py-3">
                          <EntryDetails entry={e} currency={currency} mode={mode} me={me} />
                        </td>
                        <td className="whitespace-nowrap px-3 py-3 text-right tabular-nums text-emerald-700">{e.amountIn != null ? formatMoney(e.amountIn, currency) : ""}</td>
                        <td className="whitespace-nowrap px-3 py-3 text-right tabular-nums text-rose-600">{e.amountOut != null ? formatMoney(e.amountOut, currency) : ""}</td>
                        <td className="whitespace-nowrap px-3 py-3 pr-4 text-right font-medium tabular-nums text-slate-800">{formatMoney(e.runningBalance, currency)}</td>
                      </tr>
                    );
                  })}
                  {showClosing && (
                    <tr className="bg-[#0A0082]/[0.04] font-semibold text-[#0A0082]">
                      <td className="px-3 py-3 pl-4" colSpan={4}>
                        Closing balance{ledger.to ? ` on ${formatDate(ledger.to)}` : ""}
                      </td>
                      <td className="whitespace-nowrap px-3 py-3 pr-4 text-right tabular-nums">{formatMoney(ledger.closingBalance, currency)}</td>
                    </tr>
                  )}
                </tbody>
              </table>

              {/* Small screens: one card per entry, nothing wider than the screen. */}
              <ul className="divide-y divide-slate-100 md:hidden">
                {showOpening && (
                  <li className="flex justify-between gap-3 bg-slate-50/50 px-4 py-3 text-sm text-slate-500">
                    <span>Opening balance</span>
                    <span className="font-medium tabular-nums">{formatMoney(ledger.openingBalance, currency)}</span>
                  </li>
                )}
                {rows.length === 0 && <li className="px-4 py-10 text-center text-sm text-slate-400">{emptyText}</li>}
                {rows.map((e) => {
                  const amount = e.amountIn ?? e.amountOut;
                  return (
                    <li key={e.seq} data-direction={e.direction} className="px-4 py-3 text-sm">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          <EntryDetails entry={e} currency={currency} mode={mode} me={me} />
                        </div>
                        {amount != null && (
                          <p className={`shrink-0 whitespace-nowrap font-semibold tabular-nums ${e.direction === "IN" ? "text-emerald-700" : "text-rose-600"}`}>
                            {e.direction === "IN" ? "+ " : "− "}
                            {formatMoney(amount, currency)}
                          </p>
                        )}
                      </div>
                      <div className="mt-1.5 flex justify-between gap-3 pl-6 text-xs text-slate-400">
                        <span className="tabular-nums">{e.date ? formatDate(e.date) : "-"}</span>
                        <span>
                          Balance <span className="font-medium tabular-nums text-slate-700">{formatMoney(e.runningBalance, currency)}</span>
                        </span>
                      </div>
                    </li>
                  );
                })}
                {showClosing && (
                  <li className="flex justify-between gap-3 bg-[#0A0082]/[0.04] px-4 py-3 text-sm font-semibold text-[#0A0082]">
                    <span>Closing balance</span>
                    <span className="tabular-nums">{formatMoney(ledger.closingBalance, currency)}</span>
                  </li>
                )}
              </ul>
              {sorted.length > 0 && (
                <PaginationBar
                  page={currentPage}
                  totalPages={totalPages}
                  pageSize={pageSize}
                  first={firstIndex + 1}
                  last={firstIndex + rows.length}
                  total={sorted.length}
                  onPage={setPage}
                  onPageSize={setPageSize}
                />
              )}
            </section>
            </div>

            {/* Receipt-style summary */}
            <div className="min-w-0 space-y-4">
            <aside className="h-fit min-w-0 rounded-2xl border border-slate-100 bg-white p-4 shadow-[0_1px_2px_rgba(10,0,130,0.04),0_10px_30px_-18px_rgba(10,0,130,0.18)] sm:p-5">
              <h2 className="text-base font-semibold tracking-tight text-[#0a174e]">Summary</h2>
              <p className="mb-2 text-xs text-slate-500">
                {cfg.summaryCaption}
                {team && scope !== "ALL" && " These totals are for the whole team, not only the selected tab."}
              </p>
              <SummaryLine label="Opening balance" value={ledger.openingBalance} currency={currency} />
              <SummaryLine label={cfg.inLabel} note={cfg.inNote} value={ledger.totalIn} currency={currency} plus />
              <SummaryLine label={cfg.outLabel} note={cfg.outNote} value={ledger.totalOut} currency={currency} minus />
              <SummaryLine label="Closing balance" value={ledger.closingBalance} currency={currency} result />
              <p className="mt-3 border-t border-slate-100 pt-3 text-xs text-slate-500">
                Bills settled from an advance in this period: <span className="font-semibold tabular-nums text-slate-700">{formatMoney(ledger.totalSettledFromAdvance, currency)}</span>. {cfg.memoNote}
              </p>
            </aside>
            {team && perEmployee.length > 0 && (
              <aside data-employee-totals className="min-w-0 rounded-2xl border border-slate-100 bg-white p-4 shadow-[0_1px_2px_rgba(10,0,130,0.04),0_10px_30px_-18px_rgba(10,0,130,0.18)] sm:p-5">
                <h2 className="text-base font-semibold tracking-tight text-[#0a174e]">By employee</h2>
                <p className="mb-2 text-xs text-slate-500">
                  {filtersActive ? "For the entries the filters show." : "For this period."} Click a name to show only their entries.
                </p>
                <ul className="divide-y divide-slate-100">
                  {(showAllEmployees ? perEmployee : perEmployee.slice(0, 6)).map((r) => {
                    const selected = filterValues.employee === r.name;
                    return (
                      <li key={r.employeeId || r.name} className="py-2">
                        <button
                          type="button"
                          onClick={() => showEmployee(r.name)}
                          aria-pressed={selected}
                          className={`flex w-full items-baseline gap-3 rounded-md text-left text-sm ${selected ? "text-[#0A0082]" : "text-slate-700 hover:text-[#0A0082]"}`}
                        >
                          <span className={`min-w-0 flex-1 truncate ${selected ? "font-semibold" : "font-medium"}`} title={r.name}>
                            {r.name}
                            {me && r.employeeId === me && (
                              <span className="ml-1.5 rounded-full bg-amber-100 px-1.5 py-0.5 align-middle text-[10px] font-semibold uppercase text-amber-800">You</span>
                            )}
                          </span>
                          <span className="shrink-0 whitespace-nowrap font-semibold tabular-nums">{formatMoney(r.net, currency)}</span>
                        </button>
                        <p className="mt-0.5 flex justify-between gap-3 text-xs tabular-nums text-slate-400">
                          <span className="text-emerald-700">+ {formatMoney(r.paidOut, currency)}</span>
                          <span className="text-rose-600">− {formatMoney(r.received, currency)}</span>
                          <span>{r.count} {r.count === 1 ? "entry" : "entries"}</span>
                        </p>
                      </li>
                    );
                  })}
                </ul>
                {perEmployee.length > 6 && (
                  <button
                    type="button"
                    onClick={() => setShowAllEmployees((v) => !v)}
                    className="mt-2 text-xs font-medium text-[#0A0082] hover:underline"
                  >
                    {showAllEmployees ? "Show top 6" : `Show all ${perEmployee.length} employees`}
                  </button>
                )}
              </aside>
            )}
            </div>
          </div>
        )
      )}
      </>
      )}
    </div>
  );
}

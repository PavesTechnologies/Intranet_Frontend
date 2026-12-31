import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  AlertCircle,
  ArrowDown,
  ArrowRight,
  ArrowUp,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  Receipt,
  Search,
  SearchX,
} from "lucide-react";

import DashboardCard from "./DashboardCard";
import SegmentedControl from "./SegmentedControl";
import StatusBadge from "./StatusBadge";
import { formatDisplayDate } from "../../utils/format";
import { formatMoney, getAgingTone, getInvoiceStatus, pluralize, toIsoDate } from "../utils/dashboardFormatters";
import { AR_ROUTES, LEDGER_ANCHOR } from "../utils/dashboardRoutes";

const VIEWS = [
  { value: "ALL", label: "All" },
  { value: "OVERDUE", label: "Overdue" },
  { value: "PENDING_APPROVAL", label: "Pending Approval" },
  { value: "AWAITING_SEND", label: "Awaiting Send" },
  { value: "SENT", label: "Sent" },
];

const COLUMNS = [
  { key: "invoiceNumber", label: "Invoice", sortable: true },
  { key: "clientName", label: "Client & Project", sortable: true },
  { key: "dueDate", label: "Due Date", sortable: true },
  { key: "grandTotal", label: "Gross Total", sortable: true, align: "right" },
  { key: "outstandingBalance", label: "Outstanding", sortable: true, align: "right" },
  { key: "status", label: "Status" },
];

const AGING_TEXT = {
  danger: "text-rose-700",
  warning: "text-amber-700",
  neutral: "text-slate-500",
};

const sortValue = (row, key) => {
  if (key === "dueDate") return toIsoDate(row.dueDate) || "9999-12-31"; // undated last
  if (key === "grandTotal" || key === "outstandingBalance") return Number(row[key]) || 0;
  return String(row[key] ?? "");
};

const compareRows = (key, dir) => (a, b) => {
  const av = sortValue(a, key);
  const bv = sortValue(b, key);
  const result = typeof av === "number" ? av - bv : av.localeCompare(bv);
  return dir === "asc" ? result : -result;
};

function SortHeader({ column, sort, dir, onSort }) {
  const active = sort === column.key;
  const Icon = !active ? ArrowUpDown : dir === "asc" ? ArrowUp : ArrowDown;
  return (
    <button
      type="button"
      onClick={() => onSort(column.key)}
      className={`-mx-1 inline-flex items-center gap-1 rounded px-1 py-0.5 font-semibold uppercase tracking-wide hover:text-slate-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
        active ? "text-slate-900" : ""
      } ${column.align === "right" ? "flex-row-reverse" : ""}`}
    >
      {column.label}
      <Icon className={`h-3 w-3 ${active ? "text-indigo-600" : "text-slate-400"}`} aria-hidden="true" />
    </button>
  );
}

const PAGE_SIZES = [10, 25, 50];

// Page numbers to show: first, last, and a window around the current page,
// with "…" where pages are skipped. e.g. 1 … 4 5 6 … 12
function pageItems(page, pageCount) {
  const pages = new Set([1, pageCount, page - 1, page, page + 1]);
  const sorted = [...pages].filter((p) => p >= 1 && p <= pageCount).sort((a, b) => a - b);
  const items = [];
  sorted.forEach((p, i) => {
    if (i > 0 && p - sorted[i - 1] > 1) items.push(`gap-${p}`);
    items.push(p);
  });
  return items;
}

const PAGER_BTN =
  "inline-flex h-7 min-w-[28px] items-center justify-center rounded-md px-2 text-xs font-semibold tabular-nums focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 disabled:cursor-not-allowed disabled:opacity-40";

function Pagination({ page, pageCount, onPage, pageSize, onPageSize }) {
  return (
    <nav aria-label="Invoice ledger pages" className="flex flex-wrap items-center gap-3">
      <label className="flex items-center gap-1.5">
        <span>Rows</span>
        <select
          value={pageSize}
          onChange={(e) => onPageSize(Number(e.target.value))}
          className="h-7 rounded-md border border-slate-300 bg-white px-1.5 text-xs text-slate-700 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
        >
          {PAGE_SIZES.map((size) => (
            <option key={size} value={size}>
              {size}
            </option>
          ))}
        </select>
      </label>
      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={() => onPage(page - 1)}
          disabled={page <= 1}
          aria-label="Previous page"
          className={`${PAGER_BTN} text-slate-600 hover:bg-slate-200/60`}
        >
          <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
        {pageItems(page, pageCount).map((item) =>
          typeof item === "string" ? (
            <span key={item} className="px-1 text-slate-400" aria-hidden="true">
              …
            </span>
          ) : (
            <button
              key={item}
              type="button"
              onClick={() => onPage(item)}
              aria-current={item === page ? "page" : undefined}
              aria-label={`Page ${item}`}
              className={`${PAGER_BTN} ${
                item === page ? "bg-indigo-600 text-white" : "text-slate-600 hover:bg-slate-200/60"
              }`}
            >
              {item}
            </button>
          )
        )}
        <button
          type="button"
          onClick={() => onPage(page + 1)}
          disabled={page >= pageCount}
          aria-label="Next page"
          className={`${PAGER_BTN} text-slate-600 hover:bg-slate-200/60`}
        >
          <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>
    </nav>
  );
}

function dueNote(row) {
  if (row.daysOverdue > 0) return { text: `${pluralize(row.daysOverdue, "day")} overdue`, tone: getAgingTone(row.daysOverdue) };
  if (row.daysOutstanding != null) return { text: `Open ${pluralize(row.daysOutstanding, "day")}`, tone: "neutral" };
  return null;
}

/**
 * Invoice ledger. The view and search are applied by the API
 * (GET /api/v1/dashboard/invoices); sorting is done here on the returned rows.
 */
export default function InvoiceLedger({ rows, loading, error, onRetry, filters, setFilter, toggleSort, resetLedgerFilters }) {
  const { q, view, sort, dir } = filters;
  const sortedRows = useMemo(() => [...rows].sort(compareRows(sort, dir)), [rows, sort, dir]);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(PAGE_SIZES[0]);

  // New data, a new sort or a new page size starts again at page 1.
  useEffect(() => setPage(1), [rows, sort, dir, pageSize]);

  const totalRows = sortedRows.length;
  const pageCount = Math.max(1, Math.ceil(totalRows / pageSize));
  const currentPage = Math.min(page, pageCount);
  const pageStart = (currentPage - 1) * pageSize;
  const visibleRows = sortedRows.slice(pageStart, pageStart + pageSize);
  const hasFilters = Boolean(q) || view !== "ALL";
  const navigate = useNavigate();

  // The whole row opens the invoice. The invoice number stays a real link
  // (keyboard / Ctrl+click); clicks that land on it are left to the link.
  const openRow = (event, invoiceId) => {
    if (event.target.closest("a, button")) return;
    const href = AR_ROUTES.invoice(invoiceId);
    if (event.ctrlKey || event.metaKey) window.open(href, "_blank", "noopener");
    else navigate(href);
  };

  let body;
  if (error) {
    body = (
      <tr>
        <td colSpan={COLUMNS.length} className="px-4 py-12 text-left">
          <div role="alert" className="flex flex-col items-center gap-2 text-center">
            <AlertCircle className="h-6 w-6 text-rose-600" aria-hidden="true" />
            <p className="text-sm font-medium text-slate-700">{error}</p>
            <button
              type="button"
              onClick={onRetry}
              className="mt-1 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-sm hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
            >
              Retry
            </button>
          </div>
        </td>
      </tr>
    );
  } else if (loading && rows.length === 0) {
    body = [0, 1, 2].map((i) => (
      <tr key={i} aria-hidden="true">
        <td colSpan={COLUMNS.length} className="px-4 py-3.5">
          <span className="block h-3 w-full rounded bg-slate-100 motion-safe:animate-pulse" />
        </td>
      </tr>
    ));
  } else if (visibleRows.length === 0) {
    body = (
      <tr>
        <td colSpan={COLUMNS.length} className="px-4 py-12 text-left">
          <div className="flex flex-col items-center gap-2 text-center">
            <span className="flex h-10 w-10 items-center justify-center rounded-full bg-slate-100">
              <SearchX className="h-5 w-5 text-slate-500" aria-hidden="true" />
            </span>
            <p className="text-sm font-medium text-slate-700">
              {hasFilters ? "No invoices match these filters" : "No invoices yet"}
            </p>
            <p className="text-xs text-slate-500">
              {hasFilters ? "Try a different search term or view." : "Generated invoices will be listed here."}
            </p>
            {hasFilters ? (
              <button
                type="button"
                onClick={resetLedgerFilters}
                className="mt-1 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-sm hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
              >
                Clear Filters
              </button>
            ) : null}
          </div>
        </td>
      </tr>
    );
  } else {
    body = visibleRows.map((row) => {
      const statusInfo = getInvoiceStatus(row.displayStatus);
      const note = dueNote(row);
      return (
        <tr
          key={row.invoiceId}
          onClick={(e) => openRow(e, row.invoiceId)}
          title="Open invoice"
          className="group cursor-pointer transition-colors hover:bg-indigo-50/50"
        >
          <td className="whitespace-nowrap px-4 py-3 text-left">
            <Link
              to={AR_ROUTES.invoice(row.invoiceId)}
              translate="no"
              className="block rounded font-mono font-semibold text-indigo-700 group-hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
            >
              {row.invoiceNumber || "—"}
            </Link>
            <span className="block text-[11px] text-slate-500">{row.billingType || "—"}</span>
          </td>
          <td className="max-w-[260px] px-4 py-3 text-left">
            <div className="truncate font-semibold text-slate-900" title={row.clientName}>
              {row.clientName || "—"}
            </div>
            <div className="truncate text-[11px] text-slate-500" title={row.projectName}>
              {row.projectName || "—"}
            </div>
          </td>
          <td className="whitespace-nowrap px-4 py-3 text-left">
            <div className="font-medium tabular-nums text-slate-800">{formatDisplayDate(row.dueDate)}</div>
            {note ? (
              <div className={`text-[11px] font-medium tabular-nums ${AGING_TEXT[note.tone]}`}>{note.text}</div>
            ) : null}
          </td>
          <td className="whitespace-nowrap px-4 py-3 text-right font-semibold tabular-nums text-slate-900">
            {formatMoney(row.grandTotal, row.currencyCode)}
          </td>
          <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums text-slate-700">
            {row.outstandingBalance != null ? (
              formatMoney(row.outstandingBalance, row.currencyCode)
            ) : (
              <span className="text-[11px] text-slate-400">Not sent</span>
            )}
          </td>
          <td className="whitespace-nowrap px-4 py-3 text-left">
            <StatusBadge tone={statusInfo.tone}>{statusInfo.label}</StatusBadge>
          </td>
        </tr>
      );
    });
  }

  return (
    <DashboardCard
      id={LEDGER_ANCHOR}
      title="Invoice Ledger"
      description="Invoices with their balance, aging and status, soonest due first."
      icon={Receipt}
      bodyClassName="p-0"
      actions={
        <>
          <div className="relative w-full sm:w-auto">
            <label htmlFor="ar-ledger-search" className="sr-only">
              Search invoices
            </label>
            <Search
              className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              id="ar-ledger-search"
              type="search"
              name="ledgerSearch"
              autoComplete="off"
              spellCheck={false}
              placeholder="Search invoice, client or project…"
              value={q}
              onChange={(e) => setFilter("q", e.target.value)}
              className="h-8 w-full rounded-md border border-slate-300 bg-white pl-8 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 sm:w-64"
            />
          </div>
          <SegmentedControl
            label="Filter invoices"
            size="sm"
            value={view}
            onChange={(value) => setFilter("view", value)}
            options={VIEWS}
          />
        </>
      }
      footer={
        <>
          <span aria-live="polite" className="tabular-nums">
            {loading
              ? "Loading invoices…"
              : totalRows > pageSize
                ? `Showing ${pageStart + 1}–${pageStart + visibleRows.length} of ${pluralize(totalRows, "invoice")}`
                : `Showing ${pluralize(totalRows, "invoice")}`}
          </span>
          {!error && totalRows > PAGE_SIZES[0] ? (
            <Pagination
              page={currentPage}
              pageCount={pageCount}
              onPage={setPage}
              pageSize={pageSize}
              onPageSize={setPageSize}
            />
          ) : null}
          <Link
            to={AR_ROUTES.invoiceGeneration}
            className="inline-flex items-center gap-1 rounded font-semibold text-indigo-700 hover:text-indigo-900 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
          >
            Open Invoice Generation
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </>
      }
    >
      {/* relative: keeps sr-only (absolute) header text inside the scroll box */}
      <div className="relative overflow-x-auto" aria-busy={loading}>
        <table className="w-full min-w-[780px] text-left text-xs">
          <caption className="sr-only">
            Invoices sorted by {COLUMNS.find((c) => c.key === sort)?.label} {dir === "asc" ? "ascending" : "descending"}
          </caption>
          <thead className="border-b border-slate-200 bg-slate-50 text-[11px] text-slate-600">
            <tr>
              {COLUMNS.map((column) => (
                <th
                  key={column.key}
                  scope="col"
                  aria-sort={
                    column.sortable && sort === column.key ? (dir === "asc" ? "ascending" : "descending") : undefined
                  }
                  className={`whitespace-nowrap px-4 py-2.5 font-semibold uppercase tracking-wide ${
                    column.align === "right" ? "text-right" : "text-left"
                  }`}
                >
                  {column.srOnly ? (
                    <span className="sr-only">{column.label}</span>
                  ) : column.sortable ? (
                    <SortHeader column={column} sort={sort} dir={dir} onSort={toggleSort} />
                  ) : (
                    column.label
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">{body}</tbody>
        </table>
      </div>
    </DashboardCard>
  );
}

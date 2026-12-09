import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { ArrowDownWideNarrow, ArrowUpNarrowWide, BarChart3, BookOpen, CalendarClock, FileText, Users, AlertTriangle, TrendingUp } from "lucide-react";

import ARTabs from "../common/ARTabs";
import { FilterSelect, NumberedPagination } from "../receivables/ReceivablesWidgets";
import { formatCurrency } from "../../utils/format";
import {
  AGING_BUCKETS,
  PAGE_SIZE_OPTIONS,
  agingBucketLabel,
  paymentStatusLabel,
  formatLongDate,
  todayIso,
  validateAsOfDate,
} from "../../services/receivablesReportingService";

const AR = "/account-receivable";

export const REPORTING_PATHS = {
  dashboard: `${AR}/outstanding-receivables`,
  customers: `${AR}/outstanding-receivables/customers`,
  invoices: `${AR}/outstanding-receivables/invoices`,
  overdue: `${AR}/outstanding-receivables/overdue`,
  ledgerPicker: `${AR}/outstanding-receivables/ledger`,
  performance: `${AR}/outstanding-receivables/collection-performance`,
  ledger: (customerId) => `${AR}/customer-ledger/${encodeURIComponent(customerId)}`,
  invoice: (invoiceId) => `${AR}/invoices/${encodeURIComponent(invoiceId)}`,
  payment: (paymentId) => `${AR}/payment-tracking/${encodeURIComponent(paymentId)}`,
};

/** Query string carrying the filters every reporting screen shares (reporting date, currency). */
export const sharedQuery = (search) => {
  const from = new URLSearchParams(search);
  const next = new URLSearchParams();
  for (const key of ["asOfDate", "currency"]) {
    if (from.get(key)) next.set(key, from.get(key));
  }
  const s = next.toString();
  return s ? `?${s}` : "";
};

const TABS = [
  { key: "dashboard", label: "Aging Dashboard", icon: BarChart3 },
  { key: "customers", label: "Customer Aging", icon: Users },
  { key: "invoices", label: "Invoice Aging", icon: FileText },
  { key: "overdue", label: "Overdue Invoices", icon: AlertTriangle },
  { key: "ledgerPicker", label: "Customer Ledger", icon: BookOpen },
  { key: "performance", label: "Collection Performance", icon: TrendingUp },
];

/** Section tabs for the Outstanding Receivables screens; the reporting date and currency carry over. */
export function ReportingNav({ active }) {
  const navigate = useNavigate();
  const location = useLocation();
  return (
    <ARTabs
      label="Outstanding receivables sections"
      tabs={TABS}
      activeKey={active}
      onChange={(key) => key !== active && navigate(`${REPORTING_PATHS[key]}${sharedQuery(location.search)}`)}
    />
  );
}

/* ------------------------------ Values ------------------------------ */

/** An amount in its own currency; "—" when the backend returned none (never shown as zero). */
export function Money({ amount, currency, className = "" }) {
  if (amount === null || amount === undefined) return <span className="text-slate-400">—</span>;
  return <span className={`whitespace-nowrap tabular-nums ${className}`}>{formatCurrency(amount, currency || "INR")}</span>;
}

export const moneyText = (amount, currency) =>
  amount === null || amount === undefined ? "—" : formatCurrency(amount, currency || "INR");

const BUCKET_TONE = {
  NOT_DUE: "bg-emerald-50 text-emerald-700 ring-emerald-600/20",
  DAYS_1_TO_30: "bg-blue-50 text-blue-700 ring-blue-600/20",
  DAYS_31_TO_60: "bg-amber-50 text-amber-800 ring-amber-600/20",
  DAYS_61_TO_90: "bg-orange-50 text-orange-800 ring-orange-600/20",
  DAYS_ABOVE_90: "bg-rose-50 text-rose-700 ring-rose-600/20",
};
const PAYMENT_TONE = {
  OPEN: "bg-slate-100 text-slate-700 ring-slate-500/20",
  PARTIALLY_PAID: "bg-amber-50 text-amber-800 ring-amber-600/20",
  PAID: "bg-emerald-50 text-emerald-700 ring-emerald-600/20",
};
const pill = "inline-flex items-center whitespace-nowrap rounded-md px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset";

export function AgingBucketBadge({ bucket }) {
  if (!bucket) return <span className="text-slate-400">—</span>;
  return <span className={`${pill} ${BUCKET_TONE[bucket] || PAYMENT_TONE.OPEN}`}>{agingBucketLabel(bucket)}</span>;
}

export function PaymentStatusBadge({ status }) {
  if (!status) return <span className="text-slate-400">—</span>;
  return <span className={`${pill} ${PAYMENT_TONE[status] || PAYMENT_TONE.OPEN}`}>{paymentStatusLabel(status)}</span>;
}

/* ------------------------------ Inputs ------------------------------ */

/**
 * Reporting date (asOfDate). Empty means "today" (the backend default). An
 * invalid or future date is shown as an error and not applied. The caption
 * states the date the backend actually reported for.
 */
export function ReportingDateField({ value, onChange, reportedDate }) {
  const [draft, setDraft] = useState(value || "");
  const [error, setError] = useState(null);
  useEffect(() => {
    setDraft(value || "");
    setError(null);
  }, [value]);

  const shown = reportedDate || value || todayIso();
  return (
    <div className="flex flex-col gap-1">
      <label className="flex flex-col gap-1">
        <span className="text-xs font-medium text-slate-500">Reporting date</span>
        <span className="flex items-center gap-2">
          <input
            type="date"
            aria-label="Reporting date"
            value={draft}
            max={todayIso()}
            onChange={(e) => {
              const next = e.target.value;
              setDraft(next);
              const problem = validateAsOfDate(next);
              setError(problem);
              if (!problem) onChange(next);
            }}
            className={`h-9 rounded-lg border bg-white px-3 text-sm text-slate-700 shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20 ${
              error ? "border-rose-400" : "border-slate-200 focus:border-blue-500"
            }`}
          />
          {value && (
            <button type="button" onClick={() => onChange("")} className="text-xs font-semibold text-blue-700 hover:underline">
              Today
            </button>
          )}
        </span>
      </label>
      {error ? (
        <span role="alert" className="text-xs text-rose-600">{error}</span>
      ) : (
        <span className="flex items-center gap-1 text-xs text-slate-500" data-testid="reporting-date-caption">
          <CalendarClock className="h-3.5 w-3.5" /> Selected reporting date: <strong className="text-slate-700">{formatLongDate(shown)}</strong>
        </span>
      )}
    </div>
  );
}

export function TextFilter({ label, value, onChange, placeholder }) {
  const [draft, setDraft] = useState(value || "");
  useEffect(() => setDraft(value || ""), [value]);
  // Applied on Enter or blur, so typing does not send a request per keystroke.
  const apply = () => draft.trim() !== (value || "") && onChange(draft.trim());
  return (
    <label className="flex flex-col gap-1">
      <span className="text-xs font-medium text-slate-500">{label}</span>
      <input
        type="search"
        aria-label={label}
        value={draft}
        placeholder={placeholder}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={apply}
        onKeyDown={(e) => e.key === "Enter" && apply()}
        className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-700 shadow-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
      />
    </label>
  );
}

export function DateFilter({ label, value, onChange, max, min }) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-xs font-medium text-slate-500">{label}</span>
      <input
        type="date"
        aria-label={label}
        value={value || ""}
        max={max || undefined}
        min={min || undefined}
        onChange={(e) => onChange(e.target.value)}
        className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-700 shadow-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
      />
    </label>
  );
}

export const allOption = (label = "All") => ({ value: "", label });
export const bucketOptions = (buckets = AGING_BUCKETS, allLabel = "All buckets") => [
  allOption(allLabel),
  ...buckets.map((b) => ({ value: b.key, label: b.label })),
];
export const currencyOptions = (codes = [], selected = "") => {
  const list = Array.from(new Set([...(codes || []), ...(selected ? [selected] : [])])).sort();
  return [allOption("All currencies"), ...list.map((c) => ({ value: c, label: c }))];
};

/** Backend sort field and direction. */
export function SortControl({ options, sortBy, sortDirection, onChange }) {
  const desc = sortDirection === "DESC";
  return (
    <div className="flex items-end gap-1.5">
      <FilterSelect label="Sort by" value={sortBy} onChange={(v) => onChange({ sortBy: v, sortDirection })} options={options} />
      <button
        type="button"
        aria-label={desc ? "Sorted descending — switch to ascending" : "Sorted ascending — switch to descending"}
        onClick={() => onChange({ sortBy, sortDirection: desc ? "ASC" : "DESC" })}
        className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 shadow-sm hover:bg-slate-50"
      >
        {desc ? <ArrowDownWideNarrow className="h-4 w-4" /> : <ArrowUpNarrowWide className="h-4 w-4" />}
      </button>
    </div>
  );
}

/** Server-side pagination: page is 0-based, as the backend's. */
export function ServerPagination({ pageData, size, onPage, onSize }) {
  if (!pageData) return null;
  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex-1">
        <NumberedPagination
          page={pageData.page + 1}
          pageSize={size}
          total={pageData.totalElements}
          onPageChange={(p) => onPage(Math.max(0, p - 1))}
        />
      </div>
      {onSize && (
        <label className="flex items-center gap-2 text-xs text-slate-500">
          Rows per page
          <select
            aria-label="Rows per page"
            value={size}
            onChange={(e) => onSize(Number(e.target.value))}
            className="h-8 rounded-md border border-slate-200 bg-white px-2 text-sm text-slate-700"
          >
            {PAGE_SIZE_OPTIONS.map((n) => (
              <option key={n} value={n}>{n}</option>
            ))}
          </select>
        </label>
      )}
    </div>
  );
}

/* ------------------------------ Totals ------------------------------ */

/**
 * Backend totalsByCurrency — over ALL matching invoices, not the visible page.
 * One row per currency; currencies are never added together.
 */
export function CurrencyTotalsTable({ totals, caption = "Totals for all matching invoices (all pages), per currency" }) {
  if (!totals || totals.length === 0) return null;
  return (
    <div className="overflow-x-auto rounded-lg border border-slate-200">
      <table className="w-full min-w-[720px] text-[12px]" aria-label="Totals by currency">
        <caption className="bg-slate-50 px-3 py-1.5 text-left text-[11px] font-medium text-slate-500">{caption}</caption>
        <thead>
          <tr className="border-y border-slate-200 bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500">
            <th className="px-3 py-1.5 text-left">Currency</th>
            <th className="px-3 py-1.5 text-right">Total Outstanding</th>
            {AGING_BUCKETS.map((b) => (
              <th key={b.key} className="px-3 py-1.5 text-right">{b.label}</th>
            ))}
            <th className="px-3 py-1.5 text-right">Total Overdue</th>
            <th className="px-3 py-1.5 text-right">Invoices</th>
            <th className="px-3 py-1.5 text-right">Overdue Invoices</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {totals.map((t) => (
            <tr key={t.currency}>
              <td className="px-3 py-1.5 font-semibold text-slate-800">{t.currency}</td>
              <td className="px-3 py-1.5 text-right font-semibold"><Money amount={t.totalOutstanding} currency={t.currency} /></td>
              {AGING_BUCKETS.map((b) => (
                <td key={b.key} className="px-3 py-1.5 text-right"><Money amount={t[b.field]} currency={t.currency} /></td>
              ))}
              <td className="px-3 py-1.5 text-right font-semibold text-rose-700"><Money amount={t.totalOverdue} currency={t.currency} /></td>
              <td className="px-3 py-1.5 text-right tabular-nums">{t.invoiceCount ?? "—"}</td>
              <td className="px-3 py-1.5 text-right tabular-nums">{t.overdueInvoiceCount ?? "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Read-only notice shown on every reporting screen. */
export function ReadOnlyNote({ children }) {
  return (
    <p className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">
      {children ||
        "Read-only report. Outstanding balances, aging buckets and days overdue are calculated by the backend from posted payment allocations by due date; unapplied cash, draft payments and payment confirmations are not counted as payments."}
    </p>
  );
}

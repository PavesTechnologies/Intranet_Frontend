import React, { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { AlertTriangle, CalendarCheck, Check, CheckCircle2, Clock, Copy, FileText, Gauge, Inbox, TrendingDown, TrendingUp, Wallet } from "lucide-react";
import Breadcrumb from "@/components/Breadcrumb/Breadcrumb";
import PageHeader from "@/components/ui/PageHeader";
import Button from "@/components/Button/Button";
import LoadingSpinner from "@/components/LoadingSpinner";
import TableFilterBar, {
  applyTableFilters,
  distinctOptions,
  inAmountRange,
  inDateRange,
} from "../../components/common/TableFilterBar";
import { DEFAULT_PAGE_SIZE } from "@/pages/expense-management/components/common/pagination";
import { useEmployeeDirectory } from "../../approval-engine/hooks/useEmployeeDirectory";
import { formatMoney, formatDate } from "../../approval-engine/constants/approvalLabels";
import { useApPaymentQueue, useApPaymentHistory } from "./hooks/useApPayments";
import ApPaymentReviewPanel from "./components/ApPaymentReviewPanel";
import { breakdownSummary } from "./paymentBreakdown";
import InvoiceHandoffBadge from "@/pages/expense-management/components/expense-reports/InvoiceHandoffBadge";
import Pagination from "@/components/Pagination/pagination";
import { supplementaryPaymentService, unwrapList } from "@/pages/expense-management/api/supplementaryClaimApi";
import SupplementaryAmount from "../supplementary/SupplementaryPaymentAmount";
import RecordSupplementaryPaymentModal from "../supplementary/RecordSupplementaryPaymentModal";

const SUPP_PAYMENTS_PATH = "/expense-management/ap/supplementary-payments";
// Each status is read in one batch so filters, sorting and the figures cover every payment, not just one page.
const FETCH_SIZE = 500;
// A payment waiting longer than this since approval counts as overdue.
const OVERDUE_DAYS = 7;

const TABS = [
  { value: "TO_PAY", label: "To pay" },
  { value: "PAID", label: "Paid" },
  { value: "FAILED", label: "Handoff failed" },
];

const EMPTY_TEXT = {
  TO_PAY: ["Nothing to pay right now.", "Expense reports and supplementary claims appear here once Finance has approved them."],
  PAID: ["No payments recorded yet.", "Everything you mark as paid is listed here, with its bank reference."],
  FAILED: ["No failed handoffs.", "Reports whose downstream handoff failed would appear here."],
};

const SORT_OPTIONS = {
  TO_PAY: [
    { label: "Waiting longest first", value: "" },
    { label: "Newest approved first", value: "NEWEST" },
    { label: "Amount, high to low", value: "AMOUNT_DESC" },
    { label: "Amount, low to high", value: "AMOUNT_ASC" },
    { label: "Employee, A to Z", value: "EMPLOYEE" },
  ],
  PAID: [
    { label: "Newest payment first", value: "" },
    { label: "Oldest payment first", value: "OLDEST" },
    { label: "Amount, high to low", value: "AMOUNT_DESC" },
    { label: "Amount, low to high", value: "AMOUNT_ASC" },
    { label: "Employee, A to Z", value: "EMPLOYEE" },
  ],
};
SORT_OPTIONS.FAILED = SORT_OPTIONS.TO_PAY;

const TYPE_OPTIONS = [
  { label: "All types", value: "" },
  { label: "Expense reports", value: "REPORT" },
  { label: "Supplementary claims", value: "SUPPLEMENTARY" },
];

const WAIT_OPTIONS = [
  { label: "Any", value: "" },
  { label: `Overdue (over ${OVERDUE_DAYS} days)`, value: "OVERDUE" },
  { label: `Within ${OVERDUE_DAYS} days`, value: "RECENT" },
];

// Every filter key on every tab, empty, so switching tabs never leaves a control without a value.
const EMPTY_VALUES = {
  search: "", type: "", employee: "", costCenter: "", waiting: "", amount: { min: "", max: "" }, date: { from: "", to: "" }, sort: "",
};

// ---------------------------------------------------------------- helpers

const DAY = 86_400_000;
const daysBetween = (from, to) => (from && to ? Math.max(0, Math.floor((new Date(to) - new Date(from)) / DAY)) : null);
const daysSince = (date) => daysBetween(date, new Date());

/** Sums amounts per currency and writes them as "INR 1,700.00 + USD 20.00". */
const moneyByCurrency = (rows) => {
  const totals = rows.reduce((acc, r) => {
    acc[r.currency || "INR"] = (acc[r.currency || "INR"] || 0) + (Number(r.amount) || 0);
    return acc;
  }, {});
  const parts = Object.entries(totals).map(([cur, amt]) => formatMoney(amt, cur));
  return parts.length ? parts.join(" + ") : formatMoney(0, "INR");
};

const isThisMonth = (date) => {
  if (!date) return false;
  const d = new Date(date);
  const now = new Date();
  return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth();
};

/** One row shape for expense reports and supplementary claims, so one table, filter and sort serve both. */
const fromReport = (item, nameOf) => ({
  key: `report-${item.reportId}`,
  kind: "REPORT",
  number: item.reportNumber,
  title: item.title,
  employeeId: item.employeeId,
  employeeName: nameOf(item.employeeId) || item.employeeId,
  costCenter: item.costCenterName || "",
  amount: item.paidAmount ?? item.reimbursableAmount ?? item.totalAmount,
  currency: item.currencyCode,
  approvedAt: item.approvedAt,
  paidOn: item.paymentDate || item.paymentCompletedAt,
  reference: item.paymentReference,
  invoiceStatus: item.invoiceHandoffStatus,
  raw: item,
});

const fromSupplementary = (p, nameOf) => ({
  key: `supp-${p.paymentId}`,
  kind: "SUPPLEMENTARY",
  number: p.claimNumber,
  title: p.reportNumber ? `Supplementary claim for ${p.reportNumber}` : "Supplementary claim",
  employeeId: p.employeeId,
  employeeName: p.employeeName || nameOf(p.employeeId) || p.employeeId,
  costCenter: "",
  amount: p.amount,
  currency: p.currencyCode,
  approvedAt: p.requestedAt,
  paidOn: p.paymentDate || p.paidAt,
  reference: p.bankReference,
  raw: p,
});

// Expense reports vs supplementary claims in the "Amount to pay" split. Checked for colour-blind separation; the light
// violet is below 3:1 on white, so every segment is also named with its value beside the bar.
const SPLIT_COLORS = { report: "#4f46e5", supp: "#a78bfa" };
// Waiting-time bands: one hue, light to dark as the wait grows.
const AGE_BANDS = [
  { label: "0–3 days", min: 0, max: 3, color: "#fecdd3" },
  { label: "4–7 days", min: 4, max: 7, color: "#fda4af" },
  { label: "8–14 days", min: 8, max: 14, color: "#f43f5e" },
  { label: "15+ days", min: 15, max: Infinity, color: "#be123c" },
];

const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

// ---------------------------------------------------------------- KPI cards

const KPI_TONES = {
  indigo: "bg-indigo-50 text-indigo-600",
  rose: "bg-rose-50 text-rose-600",
  emerald: "bg-emerald-50 text-emerald-600",
  amber: "bg-amber-50 text-amber-600",
  slate: "bg-slate-100 text-slate-600",
};
const STATUS_STYLE = {
  good: { icon: CheckCircle2, cls: "bg-emerald-50 text-emerald-700" },
  warn: { icon: AlertTriangle, cls: "bg-amber-50 text-amber-800" },
  bad: { icon: AlertTriangle, cls: "bg-rose-50 text-rose-700" },
};

/** A figure card: the headline value, one line of context, a small breakdown, and a click that opens the list. */
function KpiCard({ icon: Icon, tone, label, value, caption, status, active, onClick, children }) {
  const S = status ? STATUS_STYLE[status.kind] : null;
  const StatusIcon = S?.icon;
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`flex h-full flex-col rounded-xl border bg-white p-4 text-left shadow-sm transition hover:-translate-y-0.5 hover:shadow-md focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 ${
        active ? "border-indigo-300 ring-2 ring-indigo-200" : "border-slate-200"
      }`}
    >
      <div className="flex w-full items-start justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${KPI_TONES[tone]}`}>
            <Icon size={17} aria-hidden="true" />
          </span>
          <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{label}</span>
        </div>
        {S && (
          <span className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${S.cls}`}>
            <StatusIcon size={11} aria-hidden="true" /> {status.text}
          </span>
        )}
      </div>
      <p className="mt-3 w-full truncate text-2xl font-bold tabular-nums tracking-tight text-[#0a174e]" title={value}>{value}</p>
      <p className="mt-0.5 text-xs text-slate-500">{caption}</p>
      {children && <div className="mt-3 w-full border-t border-slate-100 pt-3">{children}</div>}
    </button>
  );
}

/** Two-part bar (reports vs supplementary), each part named with its amount and count. */
function SplitBar({ parts }) {
  const total = parts.reduce((t, p) => t + p.value, 0) || 1;
  const shown = parts.filter((p) => p.count > 0);
  return (
    <div className="space-y-2">
      <div className="flex h-2 gap-0.5 overflow-hidden rounded-full bg-slate-100" role="img" aria-label={shown.map((p) => `${p.label} ${p.text}`).join(", ")}>
        {shown.map((p) => (
          <span
            key={p.label}
            title={`${p.label}: ${p.text} (${p.count})`}
            className="h-full first:rounded-l-full last:rounded-r-full"
            style={{ width: `${(p.value / total) * 100}%`, minWidth: 6, background: p.color }}
          />
        ))}
      </div>
      <ul className="space-y-1 text-xs">
        {parts.map((p) => (
          <li key={p.label} className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 text-slate-600">
              <span className="h-2 w-2 rounded-sm" style={{ background: p.color }} aria-hidden="true" />
              {p.label} <span className="text-slate-400">({p.count})</span>
            </span>
            <span className="font-medium tabular-nums text-slate-800">{p.text}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** How long waiting payments have waited, in four bands, each labelled with its count. */
function AgeBar({ bands }) {
  const total = bands.reduce((t, b) => t + b.count, 0) || 1;
  return (
    <div className="space-y-2">
      <div className="flex h-2 gap-0.5 overflow-hidden rounded-full bg-slate-100" role="img" aria-label={bands.map((b) => `${b.label}: ${b.count}`).join(", ")}>
        {bands
          .filter((b) => b.count > 0)
          .map((b) => (
            <span
              key={b.label}
              title={`${b.label}: ${b.count} (${b.amountText})`}
              className="h-full first:rounded-l-full last:rounded-r-full"
              style={{ width: `${(b.count / total) * 100}%`, minWidth: 6, background: b.color }}
            />
          ))}
      </div>
      <ul className="grid grid-cols-4 gap-1 text-center text-[11px]">
        {bands.map((b) => (
          <li key={b.label}>
            <span className={`block font-semibold tabular-nums ${b.count ? "text-slate-800" : "text-slate-300"}`}>{b.count}</span>
            <span className="flex items-center justify-center gap-1 whitespace-nowrap text-slate-500">
              <span className="h-1.5 w-1.5 rounded-sm" style={{ background: b.color }} aria-hidden="true" />
              {b.label}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

// ---------------------------------------------------------------- small building blocks

const td = "px-4 py-3 align-middle";

function TypeBadge({ kind }) {
  return kind === "SUPPLEMENTARY" ? (
    <span className="inline-flex whitespace-nowrap rounded-full bg-violet-100 px-2 py-0.5 text-[11px] font-semibold text-violet-800">Supplementary</span>
  ) : (
    <span className="inline-flex whitespace-nowrap rounded-full bg-indigo-100 px-2 py-0.5 text-[11px] font-semibold text-indigo-800">Expense report</span>
  );
}

/** A bank reference with a copy button, so AP can paste it into a reconciliation. */
function Reference({ value }) {
  const [copied, setCopied] = useState(false);
  if (!value) return <span className="text-slate-300">—</span>;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* clipboard blocked: the reference is still visible to select */
    }
  };
  return (
    <span className="inline-flex max-w-[220px] items-center gap-1.5">
      <span className="truncate font-mono text-xs text-slate-700" title={value}>{value}</span>
      <button type="button" onClick={copy} aria-label={`Copy reference ${value}`} title={copied ? "Copied" : "Copy"}
        className="shrink-0 rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700">
        {copied ? <Check size={13} className="text-emerald-600" /> : <Copy size={13} />}
      </button>
    </span>
  );
}

/** "Waiting 9 days" in red once overdue, so the oldest payments stand out. */
function Waiting({ since }) {
  const days = daysSince(since);
  if (days == null) return null;
  const overdue = days > OVERDUE_DAYS;
  return (
    <span className={`mt-0.5 inline-flex items-center gap-1 text-xs ${overdue ? "font-semibold text-rose-600" : "text-slate-500"}`}>
      <Clock size={11} aria-hidden="true" />
      {days === 0 ? "Approved today" : `Waiting ${days} day${days === 1 ? "" : "s"}`}
    </span>
  );
}

// ---------------------------------------------------------------- page

/**
 * AP Payments - pay employees for finance-verified expense reports and approved supplementary claims. Each status is
 * read in one batch (reports from /xms/ap-payments, supplementary claims from /xms/ap/supplementary-payments), merged
 * into one list, then filtered, sorted and paged on screen. The figures above describe the same rows.
 */
export default function ApPaymentQueuePage() {
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState("TO_PAY");
  const [page, setPage] = useState(0);
  const [reviewingReport, setReviewingReport] = useState(null);
  const [payingSupp, setPayingSupp] = useState(null);
  const { data: directory } = useEmployeeDirectory();
  const nameOf = (id) => directory?.get(id)?.name || directory?.get(String(id))?.name || "";

  const reportsToPay = useApPaymentQueue(0, FETCH_SIZE);
  const reportsPaid = useApPaymentHistory("PAYMENT_COMPLETED", 0, FETCH_SIZE);
  const reportsFailed = useApPaymentHistory("HANDOFF_FAILED", 0, FETCH_SIZE);
  const suppToPay = useQuery({
    queryKey: ["apSupplementaryPayments", "queue"],
    queryFn: () => supplementaryPaymentService.queue().then(unwrapList),
    refetchOnMount: "always",
  });
  const suppPaid = useQuery({
    queryKey: ["apSupplementaryPayments", "history"],
    queryFn: () => supplementaryPaymentService.history().then(unwrapList),
    refetchOnMount: "always",
  });

  // All rows per status, reports and supplementary claims together.
  const rowsByTab = useMemo(() => {
    const reports = (q) => (q.data?.content || []).map((i) => fromReport(i, nameOf));
    const supp = (q) => (q.data || []).map((p) => fromSupplementary(p, nameOf));
    return {
      TO_PAY: [...reports(reportsToPay), ...supp(suppToPay)],
      PAID: [...reports(reportsPaid), ...supp(suppPaid)],
      FAILED: reports(reportsFailed),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reportsToPay.data, reportsPaid.data, reportsFailed.data, suppToPay.data, suppPaid.data, directory]);

  const queriesByTab = {
    TO_PAY: [reportsToPay, suppToPay],
    PAID: [reportsPaid, suppPaid],
    FAILED: [reportsFailed],
  };
  const tabQueries = queriesByTab[activeTab];
  const isLoading = tabQueries.some((q) => q.isLoading);
  const failedQuery = tabQueries.find((q) => q.isError);
  const isToPay = activeTab === "TO_PAY";
  const isPaid = activeTab === "PAID";

  // ---------------------------------------------------------------- figures

  const toPayRows = rowsByTab.TO_PAY;
  const overdueRows = toPayRows.filter((r) => (daysSince(r.approvedAt) ?? 0) > OVERDUE_DAYS);
  const oldestDays = toPayRows.reduce((max, r) => Math.max(max, daysSince(r.approvedAt) ?? 0), 0);
  const paidThisMonth = rowsByTab.PAID.filter((r) => isThisMonth(r.paidOn));
  const turnaround = rowsByTab.PAID
    .filter((r) => r.paidOn && r.approvedAt && daysSince(r.paidOn) <= 30)
    .map((r) => daysBetween(r.approvedAt, r.paidOn));
  const avgDays = turnaround.length ? turnaround.reduce((a, b) => a + b, 0) / turnaround.length : null;
  const withinTarget = turnaround.filter((d) => d <= OVERDUE_DAYS).length;
  const withinPct = turnaround.length ? Math.round((withinTarget / turnaround.length) * 100) : null;

  // To pay, split by kind.
  const toPayReports = toPayRows.filter((r) => r.kind === "REPORT");
  const toPaySupp = toPayRows.filter((r) => r.kind === "SUPPLEMENTARY");
  // How long the waiting payments have waited, in bands.
  const ageBands = AGE_BANDS.map((b) => {
    const rows = toPayRows.filter((r) => {
      const d = daysSince(r.approvedAt) ?? 0;
      return d >= b.min && d <= b.max;
    });
    return { ...b, count: rows.length, amountText: moneyByCurrency(rows) };
  });

  // Paid this month against last month (same loaded history).
  const lastMonthStart = new Date(new Date().getFullYear(), new Date().getMonth() - 1, 1);
  const lastMonthLabel = lastMonthStart.toLocaleDateString("en-IN", { month: "short" });
  const paidLastMonth = rowsByTab.PAID.filter((r) => {
    if (!r.paidOn) return false;
    const d = new Date(r.paidOn);
    return d.getFullYear() === lastMonthStart.getFullYear() && d.getMonth() === lastMonthStart.getMonth();
  });
  const sum = (rows) => rows.reduce((t, r) => t + (Number(r.amount) || 0), 0);
  const monthChange =
    paidLastMonth.length && sum(paidLastMonth) > 0
      ? Math.round(((sum(paidThisMonth) - sum(paidLastMonth)) / sum(paidLastMonth)) * 100)
      : null;
  const largestThisMonth = paidThisMonth.reduce((m, r) => (!m || Number(r.amount) > Number(m.amount) ? r : m), null);

  // ---------------------------------------------------------------- filters and sort

  const filters = useMemo(
    () => [
      {
        key: "search", label: "Search", type: "search", placeholder: "Report, claim, employee or reference",
        match: (r, v) => [r.number, r.title, r.employeeName, r.employeeId, r.reference, r.costCenter].some((x) => String(x || "").toLowerCase().includes(v.trim().toLowerCase())),
      },
      { key: "type", label: "Type", type: "select", options: TYPE_OPTIONS, match: (r, v) => r.kind === v },
      {
        key: "employee", label: "Employee", type: "search", placeholder: "Name or employee ID",
        match: (r, v) => `${r.employeeName} ${r.employeeId}`.toLowerCase().includes(v.trim().toLowerCase()),
      },
      {
        key: "costCenter", label: "Cost center", type: "select",
        options: distinctOptions(rowsByTab[activeTab], (r) => r.costCenter, "All cost centers"),
        match: (r, v) => r.costCenter === v,
      },
      ...(isPaid
        ? []
        : [{
            key: "waiting", label: "Waiting", type: "select", options: WAIT_OPTIONS,
            match: (r, v) => {
              const d = daysSince(r.approvedAt) ?? 0;
              return v === "OVERDUE" ? d > OVERDUE_DAYS : d <= OVERDUE_DAYS;
            },
          }]),
      { key: "amount", label: "Amount", type: "amountRange", match: (r, v) => inAmountRange(r.amount, v) },
      {
        key: "date", label: isPaid ? "Paid on" : "Approved on", type: "dateRange",
        match: (r, v) => inDateRange(isPaid ? r.paidOn : r.approvedAt, v),
      },
      { key: "sort", label: "Sort by", type: "select", options: SORT_OPTIONS[activeTab], match: () => true },
    ],
    [activeTab, isPaid, rowsByTab]
  );
  const [values, setValues] = useState(EMPTY_VALUES);

  const switchTab = (tab, preset = {}) => {
    setActiveTab(tab);
    setValues({ ...EMPTY_VALUES, ...preset });
    setPage(0);
  };

  const allRows = rowsByTab[activeTab];
  const visibleRows = useMemo(() => {
    const filtered = applyTableFilters(allRows, filters, values);
    const time = (d) => (d ? new Date(d).getTime() : 0);
    const by = {
      "": isPaid ? (a, b) => time(b.paidOn) - time(a.paidOn) : (a, b) => time(a.approvedAt) - time(b.approvedAt),
      NEWEST: (a, b) => time(b.approvedAt) - time(a.approvedAt),
      OLDEST: (a, b) => time(a.paidOn) - time(b.paidOn),
      AMOUNT_DESC: (a, b) => (Number(b.amount) || 0) - (Number(a.amount) || 0),
      AMOUNT_ASC: (a, b) => (Number(a.amount) || 0) - (Number(b.amount) || 0),
      EMPLOYEE: (a, b) => String(a.employeeName).localeCompare(String(b.employeeName)),
    }[values.sort || ""];
    return [...filtered].sort(by);
  }, [allRows, filters, values, isPaid]);

  const pageSize = DEFAULT_PAGE_SIZE;
  const totalPages = Math.max(1, Math.ceil(visibleRows.length / pageSize));
  const safePage = Math.min(page, totalPages - 1);
  const pageRows = visibleRows.slice(safePage * pageSize, (safePage + 1) * pageSize);

  // ---------------------------------------------------------------- columns

  const columns = isPaid
    ? [{ label: "Type" }, { label: "Report / claim" }, { label: "Employee" }, { label: "Paid on" }, { label: "Bank reference" }, { label: "Amount paid", right: true }, { label: "", right: true }]
    : [{ label: "Type" }, { label: "Report / claim" }, { label: "Employee" }, { label: "Approved" }, { label: isToPay ? "Amount to pay" : "Amount", right: true }, { label: "", right: true }];

  const firstDay = (() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-01`;
  })();

  return (
    <div className="space-y-4 p-4 sm:p-6">
      <Breadcrumb items={[{ label: "Expense Management", to: "/expense-management/dashboard" }, { label: "AP Payments" }]} />

      <PageHeader
        icon={Wallet}
        title="AP Payments"
        subtitle="Pay employees for approved expense reports and supplementary claims, and keep a record of every payment."
      />

      {/* Figures: how much is owed and in what, what is late, what was paid, and how fast. Each opens the matching list. */}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4" data-ap-kpis>
        <KpiCard
          icon={Wallet}
          tone="indigo"
          label="Amount to pay"
          value={moneyByCurrency(toPayRows)}
          caption={toPayRows.length ? `${plural(toPayRows.length, "payment")} waiting for you` : "Nothing waiting for payment"}
          active={isToPay && !values.waiting}
          onClick={() => switchTab("TO_PAY")}
        >
          {toPayRows.length > 0 && (
            <SplitBar
              parts={[
                { label: "Expense reports", color: SPLIT_COLORS.report, value: sum(toPayReports), count: toPayReports.length, text: moneyByCurrency(toPayReports) },
                { label: "Supplementary", color: SPLIT_COLORS.supp, value: sum(toPaySupp), count: toPaySupp.length, text: moneyByCurrency(toPaySupp) },
              ]}
            />
          )}
        </KpiCard>

        <KpiCard
          icon={AlertTriangle}
          tone={overdueRows.length ? "rose" : "emerald"}
          label={`Overdue (over ${OVERDUE_DAYS} days)`}
          value={overdueRows.length ? moneyByCurrency(overdueRows) : "None"}
          caption={
            overdueRows.length
              ? `${plural(overdueRows.length, "payment")} late · oldest ${plural(oldestDays, "day")}`
              : toPayRows.length
              ? `All within ${OVERDUE_DAYS} days · oldest ${plural(oldestDays, "day")}`
              : "Nothing waiting"
          }
          status={overdueRows.length ? { kind: "bad", text: "Pay these first" } : { kind: "good", text: "On time" }}
          active={isToPay && values.waiting === "OVERDUE"}
          onClick={() => switchTab("TO_PAY", { waiting: "OVERDUE" })}
        >
          {toPayRows.length > 0 && <AgeBar bands={ageBands} />}
        </KpiCard>

        <KpiCard
          icon={CalendarCheck}
          tone="emerald"
          label="Paid this month"
          value={moneyByCurrency(paidThisMonth)}
          caption={`${plural(paidThisMonth.length, "payment")} since the 1st`}
          active={isPaid && values.date?.from === firstDay}
          onClick={() => switchTab("PAID", { date: { from: firstDay, to: "" } })}
        >
          <dl className="space-y-1.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <dt className="text-slate-500">vs {lastMonthLabel}</dt>
              <dd>
                {monthChange == null ? (
                  <span className="text-slate-400">No payments in {lastMonthLabel}</span>
                ) : (
                  <span className={`inline-flex items-center gap-1 font-semibold ${monthChange >= 0 ? "text-emerald-700" : "text-slate-700"}`}>
                    {monthChange >= 0 ? <TrendingUp size={13} aria-hidden="true" /> : <TrendingDown size={13} aria-hidden="true" />}
                    {monthChange >= 0 ? "Up" : "Down"} {Math.abs(monthChange)}% ({moneyByCurrency(paidLastMonth)})
                  </span>
                )}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <dt className="shrink-0 text-slate-500">Largest payment</dt>
              <dd className="truncate font-medium text-slate-800">
                {largestThisMonth ? `${formatMoney(largestThisMonth.amount, largestThisMonth.currency)} · ${largestThisMonth.employeeName}` : "—"}
              </dd>
            </div>
          </dl>
        </KpiCard>

        <KpiCard
          icon={Gauge}
          tone={avgDays != null && avgDays > OVERDUE_DAYS ? "amber" : "slate"}
          label="Time to pay"
          value={avgDays == null ? "—" : `${avgDays.toFixed(1)} days`}
          caption={turnaround.length ? "Average, approval to payment · last 30 days" : "No payments in the last 30 days"}
          status={withinPct == null ? null : withinPct >= 80 ? { kind: "good", text: "On target" } : { kind: "warn", text: "Slow" }}
          active={false}
          onClick={() => switchTab("PAID")}
        >
          {withinPct != null && (
            <div className="space-y-1.5 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-slate-500">Paid within {OVERDUE_DAYS} days</span>
                <span className="font-semibold text-slate-800">{withinPct}% ({withinTarget} of {turnaround.length})</span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-slate-100" role="img" aria-label={`${withinPct}% paid within ${OVERDUE_DAYS} days`}>
                <div className={`h-full rounded-full ${withinPct >= 80 ? "bg-emerald-500" : "bg-amber-500"}`} style={{ width: `${withinPct}%` }} />
              </div>
              <div className="flex justify-between text-slate-500">
                <span>Fastest {plural(Math.min(...turnaround), "day")}</span>
                <span>Slowest {plural(Math.max(...turnaround), "day")}</span>
              </div>
            </div>
          )}
        </KpiCard>
      </div>

      {/* Status tabs. */}
      <div role="tablist" aria-label="Payment status" className="inline-flex w-fit flex-wrap rounded-lg bg-slate-100 p-1">
        {TABS.map((tab) => {
          const active = activeTab === tab.value;
          const count = rowsByTab[tab.value].length;
          const alert = tab.value === "FAILED" && count > 0;
          return (
            <button key={tab.value} type="button" role="tab" aria-selected={active} onClick={() => switchTab(tab.value)}
              className={`rounded-md px-3.5 py-1.5 text-sm font-medium transition ${active ? "bg-white text-[#0a174e] shadow-sm" : "text-slate-600 hover:text-slate-900"}`}>
              {tab.label}
              <span className={`ml-1.5 rounded-full px-1.5 text-xs ${alert ? "bg-rose-100 text-rose-700" : active ? "bg-indigo-50 text-indigo-700" : "text-slate-400"}`}>{count}</span>
            </button>
          );
        })}
      </div>

      {/* Filters and sort: the same bar as the Finance and Approvals pages. */}
      <TableFilterBar
        filters={filters}
        values={values}
        onChange={(v) => {
          setValues({ ...EMPTY_VALUES, ...v });
          setPage(0);
        }}
        onReset={() => {
          setValues(EMPTY_VALUES);
          setPage(0);
        }}
        resultCount={visibleRows.length}
        totalCount={allRows.length}
        noun="payments"
      />

      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        {failedQuery ? (
          <div className="flex flex-col items-center gap-2 px-4 py-10 text-center">
            <AlertTriangle className="h-5 w-5 text-rose-500" aria-hidden="true" />
            <p className="text-sm font-semibold text-rose-700">Couldn&apos;t load these payments.</p>
            <p className="max-w-md text-xs text-rose-500">{failedQuery.error?.response?.data?.message || failedQuery.error?.message || "Please check your connection and try again."}</p>
            <Button size="small" variant="outline" onClick={() => tabQueries.forEach((q) => q.refetch())}>Retry</Button>
          </div>
        ) : isLoading ? (
          <div className="flex items-center justify-center py-14"><LoadingSpinner text="Loading payments…" /></div>
        ) : allRows.length === 0 ? (
          <div className="flex flex-col items-center px-4 py-14 text-center">
            <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-400"><Inbox size={22} aria-hidden="true" /></span>
            <p className="mt-3 text-sm font-semibold text-[#0a174e]">{EMPTY_TEXT[activeTab][0]}</p>
            <p className="mt-1 text-xs text-slate-500">{EMPTY_TEXT[activeTab][1]}</p>
          </div>
        ) : visibleRows.length === 0 ? (
          <p className="flex items-center justify-center gap-2 px-4 py-10 text-sm text-slate-500">
            <Inbox className="h-4 w-4" aria-hidden="true" /> No payments match these filters.
          </p>
        ) : (
          <div className="w-full overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50">
                  {columns.map((c) => (
                    <th key={c.label || "action"} scope="col"
                      className={`whitespace-nowrap px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500 ${c.right ? "text-right" : "text-left"}`}>
                      {c.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {pageRows.map((r) => {
                  const supp = r.kind === "SUPPLEMENTARY";
                  const invoice = ["PENDING", "COMPLETED"].includes(r.invoiceStatus) ? <InvoiceHandoffBadge status={r.invoiceStatus} /> : null;
                  return (
                    <tr key={r.key} className="hover:bg-slate-50/70">
                      <td className={td}><TypeBadge kind={r.kind} /></td>
                      <td className={td}>
                        <span className="whitespace-nowrap font-mono text-xs font-semibold text-slate-800">{r.number}</span>
                        <span className="mt-0.5 flex max-w-[280px] items-center gap-1.5 text-xs text-slate-500">
                          <span className="truncate">{activeTab === "FAILED" ? <span className="font-medium text-rose-600">Handoff failed</span> : r.title}</span>
                          {invoice}
                        </span>
                      </td>
                      <td className={td}>
                        <span className="whitespace-nowrap text-sm font-medium text-slate-900">{r.employeeName || "—"}</span>
                        {r.costCenter && <span className="mt-0.5 block text-xs text-slate-500">{r.costCenter}</span>}
                      </td>
                      {isPaid ? (
                        <>
                          <td className={td}>
                            <span className="whitespace-nowrap text-sm text-slate-900">{formatDate(r.paidOn)}</span>
                            {r.approvedAt && (
                              <span className="mt-0.5 block whitespace-nowrap text-xs text-slate-500">
                                {(() => {
                                  const d = daysBetween(r.approvedAt, r.paidOn);
                                  return d == null ? `Approved ${formatDate(r.approvedAt)}` : `Paid ${d === 0 ? "same day" : `${d} day${d === 1 ? "" : "s"}`} after approval`;
                                })()}
                              </span>
                            )}
                          </td>
                          <td className={td}><Reference value={r.reference} /></td>
                        </>
                      ) : (
                        <td className={td}>
                          <span className="block whitespace-nowrap text-sm text-slate-900">{formatDate(r.approvedAt)}</span>
                          {isToPay && <Waiting since={r.approvedAt} />}
                        </td>
                      )}
                      <td className={`${td} text-right`}>
                        {supp && isToPay ? (
                          <SupplementaryAmount payment={r.raw} />
                        ) : (
                          <span className={`whitespace-nowrap font-mono text-sm font-semibold ${isPaid ? "text-emerald-700" : "text-slate-900"}`}>
                            {formatMoney(r.amount, r.currency)}
                          </span>
                        )}
                      </td>
                      <td className={`${td} text-right`}>
                        {supp ? (
                          isToPay ? (
                            <Button size="small" variant="primary" onClick={() => setPayingSupp(r.raw)}>Record payment</Button>
                          ) : (
                            <Button size="small" variant="outline" onClick={() => navigate(SUPP_PAYMENTS_PATH)}>Details</Button>
                          )
                        ) : (
                          <Button size="small" variant={isToPay ? "primary" : "outline"} onClick={() => setReviewingReport(r.raw)}>
                            {isToPay ? "Review & pay" : <><FileText size={13} aria-hidden="true" /> View</>}
                          </Button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {visibleRows.length > pageSize && (
          <div className="flex justify-center border-t border-slate-100 py-3">
            <Pagination
              currentPage={safePage + 1}
              totalPages={totalPages}
              onPrevious={() => setPage(Math.max(safePage - 1, 0))}
              onNext={() => setPage(Math.min(safePage + 1, totalPages - 1))}
            />
          </div>
        )}
      </section>

      <RecordSupplementaryPaymentModal
        payment={payingSupp}
        onClose={() => setPayingSupp(null)}
        onPaid={() => {
          suppToPay.refetch();
          suppPaid.refetch();
        }}
      />

      {reviewingReport && (
        <ApPaymentReviewPanel
          isOpen={reviewingReport != null}
          onClose={() => {
            setReviewingReport(null);
            reportsToPay.refetch();
            reportsPaid.refetch();
          }}
          reportId={reviewingReport.reportId}
          queueItem={reviewingReport}
        />
      )}
    </div>
  );
}

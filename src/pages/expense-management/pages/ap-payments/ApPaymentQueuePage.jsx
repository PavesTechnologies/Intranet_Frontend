import React, { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, Banknote, Clock, Eye, Inbox } from "lucide-react";
import Breadcrumb from "@/components/Breadcrumb/Breadcrumb";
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
import SupplementaryPaymentPanel from "./components/SupplementaryPaymentPanel";
import { breakdownSummary } from "./paymentBreakdown";
import InvoiceHandoffBadge from "@/pages/expense-management/components/expense-reports/InvoiceHandoffBadge";
import Pagination from "@/components/Pagination/pagination";
import RowActionButton, { RowActions } from "../../approval-engine/components/RowActionButton";
import { supplementaryPaymentService, unwrapList } from "@/pages/expense-management/api/supplementaryClaimApi";
import SupplementaryAmount from "../supplementary/SupplementaryPaymentAmount";
import RecordSupplementaryPaymentModal from "../supplementary/RecordSupplementaryPaymentModal";
import PageViewToggle, { PAGE_VIEWS, usePageView } from "@/pages/expense-management/components/page-guide/PageViewToggle";
import ApPaymentsGuide from "./ApPaymentsGuide";

// Each status is read in one batch so filters, sorting and the figures cover every payment, not just one page.
const FETCH_SIZE = 500;
// A payment waiting longer than this since approval counts as overdue.
const OVERDUE_DAYS = 7;

const TABS = [
  { value: "ALL", label: "All" },
  { value: "TO_PAY", label: "Pending" },
  { value: "PAID", label: "Paid" },
  { value: "FAILED", label: "Handoff" },
];

const EMPTY_TEXT = {
  ALL: ["No payments yet.", "Approved expense reports and supplementary claims appear here."],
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
SORT_OPTIONS.ALL = [{ label: "Pending first", value: "" }, ...SORT_OPTIONS.TO_PAY.slice(1)];

// Status chip per row on the All tab.
const STATUS_CHIP = {
  TO_PAY: ["Pending", "bg-amber-50 text-amber-800 ring-amber-200"],
  PAID: ["Paid", "bg-emerald-50 text-emerald-700 ring-emerald-200"],
  FAILED: ["Handoff failed", "bg-rose-50 text-rose-700 ring-rose-200"],
};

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
  // What the claim is for: the settled report's title. Reference numbers stay out of the table (search still finds them).
  title: p.reportTitle || "Supplementary claim",
  employeeId: p.employeeId,
  employeeName: p.employeeName || nameOf(p.employeeId) || p.employeeId,
  costCenter: p.costCenterName || "",
  amount: p.amount,
  currency: p.currencyCode,
  approvedAt: p.requestedAt,
  paidOn: p.paymentDate || p.paidAt,
  reference: p.bankReference,
  raw: p,
});

const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

// ---------------------------------------------------------------- figures strip

const DOT = { indigo: "bg-indigo-500", rose: "bg-rose-500", emerald: "bg-emerald-500", slate: "bg-slate-400", amber: "bg-amber-500" };

/** One figure in the strip: label, value, one line of context. Clicking opens the matching list. */
function Figure({ dot, label, value, caption, alert, active, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`group relative min-w-0 px-5 py-4 text-left transition hover:!bg-slate-50 focus:outline-none focus-visible:!bg-slate-50 ${active ? "!bg-indigo-50/50" : ""}`}
    >
      {active && <span className="absolute inset-x-5 bottom-0 h-0.5 rounded-full bg-[#0A0082]" aria-hidden="true" />}
      <span className="flex items-center gap-2 text-xs font-medium text-slate-500">
        <span className={`h-2 w-2 rounded-full ${DOT[dot]}`} aria-hidden="true" />
        {label}
      </span>
      <span className={`mt-1.5 block truncate text-xl font-bold tabular-nums tracking-tight ${alert ? "text-rose-600" : "text-[#0a174e]"}`} title={value}>
        {value}
      </span>
      <span className="mt-0.5 block truncate text-xs text-slate-500">{caption}</span>
    </button>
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
  // ?tab=, ?type= and ?pay=<paymentId> come from notifications and the old supplementary-payments address.
  const [searchParams] = useSearchParams();
  // "How it works" (the default) or "Payments" (the data). A link that opens a tab, a type or a claim to pay opens the data.
  const deepLinked = ["tab", "type", "pay"].some((key) => searchParams.get(key));
  // A link to a record opens the data, but "How it works" can still be chosen (it is then kept in the URL).
  const [view, setView] = usePageView(deepLinked ? PAGE_VIEWS.DATA : PAGE_VIEWS.GUIDE);
  const showGuide = view === PAGE_VIEWS.GUIDE;
  const [activeTab, setActiveTab] = useState(() => (["ALL", "TO_PAY", "PAID", "FAILED"].includes(searchParams.get("tab")) ? searchParams.get("tab") : "ALL"));
  const [page, setPage] = useState(0);
  const [reviewingReport, setReviewingReport] = useState(null);
  const [payingSupp, setPayingSupp] = useState(null);
  const [viewingSupp, setViewingSupp] = useState(null);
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
    const tag = (rows, status) => rows.map((r) => ({ ...r, status }));
    const byStatus = {
      TO_PAY: tag([...reports(reportsToPay), ...supp(suppToPay)], "TO_PAY"),
      PAID: tag([...reports(reportsPaid), ...supp(suppPaid)], "PAID"),
      FAILED: tag(reports(reportsFailed), "FAILED"),
    };
    return { ...byStatus, ALL: [...byStatus.TO_PAY, ...byStatus.FAILED, ...byStatus.PAID] };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reportsToPay.data, reportsPaid.data, reportsFailed.data, suppToPay.data, suppPaid.data, directory]);

  const queriesByTab = {
    TO_PAY: [reportsToPay, suppToPay],
    PAID: [reportsPaid, suppPaid],
    FAILED: [reportsFailed],
  };
  queriesByTab.ALL = [...queriesByTab.TO_PAY, ...queriesByTab.PAID, ...queriesByTab.FAILED];
  const tabQueries = queriesByTab[activeTab];
  const isLoading = tabQueries.some((q) => q.isLoading);
  const failedQuery = tabQueries.find((q) => q.isError);
  const isToPay = activeTab === "TO_PAY";
  const isPaid = activeTab === "PAID";
  const isAll = activeTab === "ALL";

  // ---------------------------------------------------------------- figures

  const toPayRows = rowsByTab.TO_PAY;
  const overdueRows = toPayRows.filter((r) => (daysSince(r.approvedAt) ?? 0) > OVERDUE_DAYS);
  const oldestDays = toPayRows.reduce((max, r) => Math.max(max, daysSince(r.approvedAt) ?? 0), 0);
  const paidThisMonth = rowsByTab.PAID.filter((r) => isThisMonth(r.paidOn));
  const failedRows = rowsByTab.FAILED;

  // ---------------------------------------------------------------- filters and sort

  const filters = useMemo(
    () => [
      {
        key: "search", label: "Search", type: "search", placeholder: "Title or employee",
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
              if (r.status === "PAID") return false;
              const d = daysSince(r.approvedAt) ?? 0;
              return v === "OVERDUE" ? d > OVERDUE_DAYS : d <= OVERDUE_DAYS;
            },
          }]),
      { key: "amount", label: "Amount", type: "amountRange", match: (r, v) => inAmountRange(r.amount, v) },
      {
        key: "date", label: isPaid ? "Paid on" : isAll ? "Date" : "Approved on", type: "dateRange",
        match: (r, v) => inDateRange(r.status === "PAID" ? r.paidOn : r.approvedAt, v),
      },
      { key: "sort", label: "Sort by", type: "select", options: SORT_OPTIONS[activeTab], match: () => true },
    ],
    [activeTab, isPaid, isAll, rowsByTab]
  );
  const [values, setValues] = useState(() => ({
    ...EMPTY_VALUES,
    type: ["REPORT", "SUPPLEMENTARY"].includes(searchParams.get("type")) ? searchParams.get("type") : "",
  }));

  // Arriving with ?pay=<paymentId>: open that supplementary claim's payment form once the queue has loaded.
  const autoOpened = useRef(false);
  useEffect(() => {
    const pay = searchParams.get("pay");
    if (autoOpened.current || !pay || suppToPay.isLoading) return;
    autoOpened.current = true;
    const row = (suppToPay.data || []).find((p) => String(p.paymentId) === pay);
    if (row) setPayingSupp(row);
  }, [searchParams, suppToPay.isLoading, suppToPay.data]);

  const switchTab = (tab, preset = {}) => {
    setActiveTab(tab);
    setValues({ ...EMPTY_VALUES, ...preset });
    setPage(0);
  };

  const allRows = rowsByTab[activeTab];
  const visibleRows = useMemo(() => {
    const filtered = applyTableFilters(allRows, filters, values);
    const time = (d) => (d ? new Date(d).getTime() : 0);
    const RANK = { TO_PAY: 0, FAILED: 1, PAID: 2 };
    const pendingFirst = (a, b) =>
      RANK[a.status] - RANK[b.status] ||
      (a.status === "PAID" ? time(b.paidOn) - time(a.paidOn) : time(a.approvedAt) - time(b.approvedAt));
    const by = {
      "": isPaid ? (a, b) => time(b.paidOn) - time(a.paidOn) : isAll ? pendingFirst : (a, b) => time(a.approvedAt) - time(b.approvedAt),
      NEWEST: (a, b) => time(b.approvedAt) - time(a.approvedAt),
      OLDEST: (a, b) => time(a.paidOn) - time(b.paidOn),
      AMOUNT_DESC: (a, b) => (Number(b.amount) || 0) - (Number(a.amount) || 0),
      AMOUNT_ASC: (a, b) => (Number(a.amount) || 0) - (Number(b.amount) || 0),
      EMPLOYEE: (a, b) => String(a.employeeName).localeCompare(String(b.employeeName)),
    }[values.sort || ""];
    return [...filtered].sort(by);
  }, [allRows, filters, values, isPaid, isAll]);

  const pageSize = DEFAULT_PAGE_SIZE;
  const totalPages = Math.max(1, Math.ceil(visibleRows.length / pageSize));
  const safePage = Math.min(page, totalPages - 1);
  const pageRows = visibleRows.slice(safePage * pageSize, (safePage + 1) * pageSize);

  // ---------------------------------------------------------------- columns

  const columns = isAll
    ? [{ label: "Type" }, { label: "Title" }, { label: "Employee" }, { label: "Status" }, { label: "Date" }, { label: "Amount", right: true }, { label: "Actions", right: true }]
    : isPaid
    ? [{ label: "Type" }, { label: "Title" }, { label: "Employee" }, { label: "Paid on" }, { label: "Amount paid", right: true }, { label: "Actions", right: true }]
    : [{ label: "Type" }, { label: "Title" }, { label: "Employee" }, { label: "Approved" }, { label: isToPay ? "Amount to pay" : "Amount", right: true }, { label: "Actions", right: true }];


  return (
    <div className="space-y-3">
      <Breadcrumb items={[{ label: "Expense Management", to: "/expense-management/dashboard" }, { label: "AP Payments" }]} />

      {/* Page header: the same frame as My Expenses. */}
      <div className="flex flex-col gap-3 rounded-xl border border-gray-200 bg-white p-3.5 shadow-sm sm:p-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0">
          <h1 className="text-lg font-bold text-[#0a174e]">AP Payments</h1>
          <p className="mt-0.5 text-xs text-gray-500">Employee reimbursements for approved claims.</p>
        </div>
        <PageViewToggle view={showGuide ? PAGE_VIEWS.GUIDE : PAGE_VIEWS.DATA} onChange={setView} dataLabel="Payments" />
      </div>

      {showGuide ? (
        <ApPaymentsGuide onOpenPayments={() => setView(PAGE_VIEWS.DATA)} />
      ) : (
      <>

      {/* Counts that tally: Total = Pending + Handoff (failed) + Paid, each the same rows as its tab; amount underneath. */}
      <div className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-slate-200 bg-slate-100 shadow-sm xl:grid-cols-4 [&>*]:bg-white" data-ap-kpis>
        <Figure
          dot="slate"
          label="Total approved"
          value={rowsByTab.ALL.length}
          caption={moneyByCurrency(rowsByTab.ALL)}
          active={isAll && !values.waiting}
          onClick={() => switchTab("ALL")}
        />
        <Figure
          dot="amber"
          label="Pending"
          value={toPayRows.length}
          caption={`${moneyByCurrency(toPayRows)}${overdueRows.length ? ` · ${overdueRows.length} overdue (>${OVERDUE_DAYS} days)` : ""}`}
          alert={overdueRows.length > 0}
          active={isToPay}
          onClick={() => switchTab("TO_PAY")}
        />
        <Figure
          dot={failedRows.length ? "rose" : "slate"}
          label="Handoff"
          value={failedRows.length}
          alert={failedRows.length > 0}
          caption={failedRows.length ? `Failed · ${moneyByCurrency(failedRows)} to retry` : "No failures"}
          active={activeTab === "FAILED"}
          onClick={() => switchTab("FAILED")}
        />
        <Figure
          dot="emerald"
          label="Paid"
          value={rowsByTab.PAID.length}
          caption={`${moneyByCurrency(rowsByTab.PAID)}${paidThisMonth.length ? ` · ${moneyByCurrency(paidThisMonth)} this month` : ""}`}
          active={isPaid}
          onClick={() => switchTab("PAID")}
        />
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
        collapsible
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
            <table className="w-full min-w-[900px] text-sm">
              {/* Blue header, the same as every other table in Expense Management. */}
              <thead className="bg-gradient-to-r from-blue-900 to-indigo-900 text-white">
                <tr>
                  {columns.map((c) => (
                    <th key={c.label} scope="col"
                      className={`whitespace-nowrap px-4 py-3 text-[11px] font-semibold uppercase tracking-wider ${c.right ? "text-right" : "text-left"}`}>
                      {c.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {pageRows.map((r) => {
                  const supp = r.kind === "SUPPLEMENTARY";
                  const rowPending = r.status === "TO_PAY";
                  const rowPaid = r.status === "PAID";
                  const invoice = ["PENDING", "COMPLETED"].includes(r.invoiceStatus) ? <InvoiceHandoffBadge status={r.invoiceStatus} /> : null;
                  return (
                    <tr key={r.key} className="hover:bg-slate-50/70">
                      <td className={td}><TypeBadge kind={r.kind} /></td>
                      <td className={td}>
                        <span className="block max-w-[300px] truncate text-sm font-semibold text-slate-900" title={r.title}>{r.title || "Untitled"}</span>
                        <span className="mt-0.5 flex max-w-[300px] items-center gap-1.5 text-xs text-slate-500">
                          {r.status === "FAILED" ? (
                            <span className="font-medium text-rose-600">Handoff failed</span>
                          ) : (
                            r.costCenter && <span className="truncate">{r.costCenter}</span>
                          )}
                          {invoice}
                        </span>
                      </td>
                      <td className={td}>
                        <span className="whitespace-nowrap text-sm font-medium text-slate-900">{r.employeeName || "—"}</span>
                      </td>
                      {isAll && (
                        <td className={td}>
                          <span className={`inline-flex whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${STATUS_CHIP[r.status][1]}`}>
                            {STATUS_CHIP[r.status][0]}
                          </span>
                        </td>
                      )}
                      {isAll ? (
                        <td className={td}>
                          <span className="block whitespace-nowrap text-sm text-slate-900">{formatDate(rowPaid ? r.paidOn : r.approvedAt)}</span>
                          {rowPending ? <Waiting since={r.approvedAt} /> : <span className="block text-xs text-slate-500">{rowPaid ? "Paid" : "Approved"}</span>}
                        </td>
                      ) : isPaid ? (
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
                        </>
                      ) : (
                        <td className={td}>
                          <span className="block whitespace-nowrap text-sm text-slate-900">{formatDate(r.approvedAt)}</span>
                          {isToPay && <Waiting since={r.approvedAt} />}
                        </td>
                      )}
                      <td className={`${td} text-right`}>
                        {supp && rowPending ? (
                          <SupplementaryAmount payment={r.raw} />
                        ) : (
                          <span className={`whitespace-nowrap tabular-nums text-sm font-semibold ${rowPaid ? "text-emerald-700" : "text-slate-900"}`}>
                            {formatMoney(r.amount, r.currency)}
                          </span>
                        )}
                      </td>
                      <td className={`${td} text-right`}>
                        {/* Same icons on every row: View always; Pay only while the payment is pending. */}
                        <RowActions>
                          <RowActionButton
                            tone="view"
                            icon={Eye}
                            label={`View ${r.title || "payment"}`}
                            title="View details"
                            onClick={() => (supp ? setViewingSupp(r.raw) : setReviewingReport(r.raw))}
                          />
                          <RowActionButton
                            tone="approve"
                            icon={Banknote}
                            label={`Pay ${r.title || "payment"}`}
                            title={rowPending ? "Review and record the payment" : rowPaid ? "Already paid" : "Retry the handoff from the details"}
                            disabled={!rowPending}
                            onClick={() => (supp ? setViewingSupp(r.raw) : setReviewingReport(r.raw))}
                          />
                        </RowActions>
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
      </>
      )}

      <RecordSupplementaryPaymentModal
        payment={payingSupp}
        onClose={() => setPayingSupp(null)}
        onPaid={() => {
          setViewingSupp(null);
          suppToPay.refetch();
          suppPaid.refetch();
        }}
      />

      <SupplementaryPaymentPanel payment={viewingSupp} onClose={() => setViewingSupp(null)} onRecordPayment={(p) => setPayingSupp(p)} />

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

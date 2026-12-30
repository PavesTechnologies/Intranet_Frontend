import { isCardDisbursed } from "@/pages/expense-management/pages/cash-advance/useAdvanceFigures";
import React, { useState, useMemo } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  AlertTriangle,
  Eye,
  Inbox,
  Lock,
  ClipboardCheck,
  MessageSquareWarning,
  Hourglass,
  BadgeCheck,
  Wallet,
  Layers,
  CheckCircle2,
  XCircle,
  UserCheck,
} from "lucide-react";
import Breadcrumb from "@/components/Breadcrumb/Breadcrumb";
import Button from "@/components/Button/Button";
import LoadingSpinner from "@/components/LoadingSpinner";
import { useFinanceQueue, useFinanceHistory, useFinancePaymentSummary } from "./hooks/useFinanceVerification";
import { useEmployeeDirectory } from "../../approval-engine/hooks/useEmployeeDirectory";
import FinanceReviewPanel from "./components/FinanceReviewPanel";
import { useApprovalLiveSync } from "../../approval-engine/hooks/useApprovalLiveSync";
import { cashAdvanceApi } from "@/pages/expense-management/api/cashAdvanceApi";
import PolicyEmptyState from "../../components/policy/common/PolicyEmptyState";
import { DEFAULT_PAGE_SIZE } from "@/pages/expense-management/components/common/pagination";
import InvoiceHandoffBadge from "../../components/expense-reports/InvoiceHandoffBadge";
import { formatMoney, formatDate } from "../../approval-engine/constants/approvalLabels";
import Pagination from "@/components/Pagination/pagination";
import RequestTypeBadge, { reportTypeOf } from "@/pages/expense-management/components/common/RequestTypeBadge";
import TableFilterBar from "@/pages/expense-management/components/common/TableFilterBar";
import { HeroQuickActions } from "@/pages/expense-management/components/dashboard/DashboardHero";
import RowActionButton, { RowActions } from "../../approval-engine/components/RowActionButton";
import { payoutOf } from "@/pages/expense-management/pages/cash-advance/components/ManagerDecisionSummary";
import { APPROVAL_STATUS_OPTIONS, ApprovalStatusBadge, cardRequestStatus, cashStatusKey, expenseStatusKey, suppStatusKey } from "../../approval-engine/components/approvalStatus";
import { supplementaryApprovalsQuery } from "../../approval-engine/components/SupplementaryApprovalsList";
import { WithHint, useReportColumns } from "../../approval-engine/components/ReportMoneyCells";
import SplitHint from "@/pages/expense-management/components/common/SplitHint";
import PageViewToggle, { PAGE_VIEWS, usePageView } from "@/pages/expense-management/components/page-guide/PageViewToggle";
import FinanceGuide from "./FinanceGuide";
import { corporateCardApi, formatCardDate, withoutReference } from "@/pages/expense-management/api/corporateCardApi";
import DeclineCardRequestModal from "../masters/DeclineCardRequestModal";

const CORPORATE_CARDS_PATH = "/expense-management/corporate-cards";
const CARD_REQUEST_KIND = { UPCOMING_TRIP: "Upcoming trip", CASH_ADVANCE: "Cash advance", EXPENSE_REPORT: "Expense report" };

/**
 * Corporate Cards link that opens this request's assign dialog there (the same link as Finance's notification), so
 * the card is chosen, linked to the trip or advance and given its spending limit in one place.
 */
export const cardRequestAssignLink = (r) =>
  r.kind === "UPCOMING_TRIP" || !r.tripId
    ? `${CORPORATE_CARDS_PATH}?cardRequestId=${encodeURIComponent(r.requestId)}`
    : `${CORPORATE_CARDS_PATH}?cardRequestFor=${encodeURIComponent(r.employeeId)}&tripType=${encodeURIComponent(r.kind)}&tripId=${encodeURIComponent(r.tripId)}`;

const EMPTY_TEXT = {
  ALL: ["Nothing to show yet.", "Reports and cash advances at every stage appear here, newest first."],
  PENDING: ["Nothing to verify right now.", "Expense reports reach Finance after the manager approves them."],
  ADVANCES: ["No cash advances waiting.", "Cash advances reach Finance after the manager approves them."],
  QUERIED: ["No open queries.", "Reports you send back to an employee for correction appear here until they resubmit."],
  VERIFIED: ["Nothing verified yet.", "Reports you verify appear here, with whether AP has paid the employee."],
};

// Type filter: the same request types as the badges in the Type column.
const TYPE_FILTER_OPTIONS = [
  { label: "All types", value: "" },
  { label: "Expense", value: "EXPENSE" },
  { label: "Advance settlement", value: "SETTLEMENT" },
  { label: "Corporate card", value: "CARD_SETTLEMENT" },
  { label: "Cash advance", value: "ADVANCE" },
  { label: "Supplementary claim", value: "SUPPLEMENTARY" },
  { label: "Card request", value: "CARD_REQUEST" },
];

// Quick actions in the banner. Each reuses an existing route; `roles` mirrors that route's guard in App.jsx.
const FINANCE_QUICK_ACTIONS = [
  { key: "settlement", label: "Settlement", hint: "Settle cash advance balances", icon: "Banknote", to: "/expense-management/cash-advance/settlement", primary: true },
  { key: "reports", label: "Expense reports", hint: "All expense reports, with their status", icon: "FileText", to: "/expense-management/reports", roles: ["FINANCE", "FINANCE_EXECUTIVE", "MANAGER", "ADMIN", "SUPER_ADMIN"] },
  { key: "financeDashboard", label: "Finance dashboard", hint: "Finance Management overview", icon: "ClipboardCheck", to: "/finance/dashboard" },
  { key: "itcRegister", label: "ITC register", hint: "Eligible input tax credit (ITC), for the GST return", icon: "Receipt", to: "/expense-management/finance/itc-register" },
  { key: "clientBilling", label: "Client billing", hint: "Client-billable expenses to invoice", icon: "ReceiptText", to: "/expense-management/client-billing", roles: ["FINANCE_EXECUTIVE"] },
];

/**
 * An expense row's status in the shared approval vocabulary (approvalStatus.jsx), so Finance, managers and employees
 * see the same name for the same stage: waiting on Finance, sent back, approved, with AP or paid.
 */
const financeStatusKey = (item) => {
  const tab = item.__tab;
  if (tab === "PENDING") return "PENDING_FINANCE";
  if (tab === "QUERIED") return "SENT_BACK";
  if (item.paymentRoutingStatus === "PAYMENT_COMPLETED") return "PAID";
  if (item.paymentRoutingStatus === "APPROVED_FOR_PAYMENT" || item.paymentRoutingStatus === "HANDOFF_FAILED") return "AWAITING_PAYMENT";
  return item.reportStatus ? expenseStatusKey(item) : "APPROVED";
};

// Rows read per status for the "All" view. Each status is paged on screen from this list.
const ALL_FETCH_SIZE = 100;

const merchantSummary = (lineItems) => {
  if (!lineItems?.length) return "—";
  const first = lineItems[0]?.merchantName || lineItems[0]?.categoryName || "Line item";
  return lineItems.length > 1 ? `${first} +${lineItems.length - 1} more` : first;
};

const isLineEligible = (line) => {
  if (!line) return false;
  if (line.eligibleForVerify === false) return false;
  if (line.ineligibleReason && String(line.ineligibleReason).trim().length > 0) return false;
  return true;
};

const hasIneligibleLines = (lineItems) => (lineItems || []).some((l) => !isLineEligible(l));

// Lines whose tax check failed: Finance must confirm the tax before verifying (same rule as the dashboard's count).
const TAX_REVIEW_STATUSES = ["MISMATCH", "REQUIRES_FINANCE_REVIEW"];
export const needsTaxReview = (lineItems) => (lineItems || []).some((l) => TAX_REVIEW_STATUSES.includes(l?.taxValidationStatus));
const TAX_FILTER_OPTIONS = [
  { label: "Any", value: "" },
  { label: "Needs tax review", value: "REVIEW" },
];

const initialsOf = (name) =>
  String(name || "?")
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toUpperCase() || "?";

/** Avatar, name and employee ID, resolved from the directory (falls back to the ID). */
function EmployeeCell({ employeeId, directory }) {
  const name = directory?.get(employeeId)?.name || directory?.get(String(employeeId))?.name;
  return (
    <div className="flex min-w-0 items-center gap-2.5">
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#0A0082]/10 text-[11px] font-bold text-[#0A0082]">
        {name ? initialsOf(name) : "#"}
      </span>
      <div className="min-w-0">
        <p className="truncate text-sm font-medium text-slate-900">{name || employeeId || "—"}</p>
        {name && employeeId && <p className="truncate text-[11px] text-slate-400">{employeeId}</p>}
      </div>
    </div>
  );
}

/**
 * What Finance needs on each row to decide without opening it: which request (title and reference, with any checks
 * that need attention), whose budget (cost center), the whole amount with its split behind the info icon, the cash
 * Finance actually releases (To pay), the stage, and how long it has waited.
 */
const FINANCE_COLUMNS = [
  // Shares of the table's width (table-fixed), so every column, Request included, keeps its room on any screen.
  { key: "type", label: "Type", className: "text-left", width: "12%" },
  { key: "employee", label: "Employee", className: "text-left", width: "13%" },
  { key: "request", label: "Request", className: "text-left", width: "20%" },
  { key: "costCenter", label: "Cost center", className: "text-left", width: "10%" },
  { key: "total", label: "Total", className: "text-right", width: "12%" },
  { key: "status", label: "Status", className: "text-left", width: "10%" },
  { key: "date", label: "Submitted", className: "text-left", width: "9%" },
  { key: "action", label: "Action", className: "text-right", width: "14%" },
];

const CHIP_TONE = {
  amber: "border-amber-200 bg-amber-50 text-amber-800",
  rose: "border-rose-200 bg-rose-50 text-rose-700",
  sky: "border-sky-200 bg-sky-50 text-sky-800",
};

/** Title, reference number, and small chips for the checks that need Finance's attention. */
// `reference` is a document number (monospace); `subtitle` is a plain-text line, e.g. a card request's trip dates.
function RequestCell({ title, reference, subtitle, chips = [] }) {
  return (
    <div className="min-w-0">
      <p className="truncate text-[13px] font-semibold text-slate-900" title={title || undefined}>{title || "—"}</p>
      {reference && <p className="truncate font-mono text-[11px] text-slate-400">{reference}</p>}
      {subtitle && <p className="truncate text-[11px] text-slate-500" title={subtitle}>{subtitle}</p>}
      {chips.length > 0 && (
        <div className="mt-1 flex flex-wrap gap-1">
          {chips.map((c) => (
            <span key={c.label} title={c.title} className={`whitespace-nowrap rounded-full border px-1.5 py-px text-[10px] font-medium ${CHIP_TONE[c.tone]}`}>
              {c.label}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

const money = (v, cur) => <span className="whitespace-nowrap text-sm font-semibold tabular-nums text-slate-900">{formatMoney(v, cur)}</span>;

/** Total for an expense or settlement report; the info icon shows what the advance covered and what AP pays. */
function ReportFigure({ item }) {
  // Same columns as the Approvals table: a settlement's Total follows its advance's flow.
  const { total, parts, showHint } = useReportColumns({ ...item, paidAmount: item.amountPaid });
  const hint = showHint ? <SplitHint parts={parts} label="Where the money goes" total={total} /> : null;
  return <WithHint hint={hint}>{money(total, item.currencyCode)}</WithHint>;
}

const daysSince = (value) => {
  if (!value) return null;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  return Math.max(0, Math.floor((Date.now() - d.getTime()) / 86400000));
};

/** Submission date, and for a row waiting on Finance how long it has waited (red from 3 days). */
function SubmittedCell({ value, waiting }) {
  const days = waiting ? daysSince(value) : null;
  return (
    <div className="whitespace-nowrap">
      <p className="text-[13px] text-slate-600">{formatDate(value)}</p>
      {days != null && days > 0 && (
        <p className={`text-[11px] ${days >= 3 ? "font-medium text-rose-600" : "text-slate-400"}`}>Waiting {days} day{days === 1 ? "" : "s"}</p>
      )}
    </div>
  );
}

/** The Finance work list. Rows waiting on this user get an amber edge so they stand out. */
function FinanceTable({ rows }) {
  return (
    <table className="w-full min-w-[72rem] table-fixed border-separate border-spacing-0 text-sm">
      <colgroup>
        {FINANCE_COLUMNS.map((col) => (
          <col key={col.key} style={col.width ? { width: col.width } : undefined} />
        ))}
      </colgroup>
      <thead>
        <tr>
          {FINANCE_COLUMNS.map((col) => (
            <th
              key={col.key}
              scope="col"
              className={`bg-blue-900 bg-gradient-to-r from-blue-900 to-indigo-900 px-3 py-3 text-[11px] font-semibold uppercase tracking-wider text-white first:rounded-tl-lg last:rounded-tr-lg ${col.className}`}
            >
              {col.label}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.key} className="group transition-colors hover:bg-slate-50/80">
            {FINANCE_COLUMNS.map((col, i) => (
              <td
                key={col.key}
                className={`border-b border-slate-100 px-3 py-3 align-middle ${col.className} ${
                  i === 0 ? `border-l-2 ${row.waiting ? "border-l-amber-400 bg-amber-50/30" : "border-l-transparent"}` : ""
                }`}
              >
                {row[col.key]}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/**
 * Finance - one page for the whole Finance Executive job: verify expense reports (To verify),
 * follow up on what was sent back (Queried), and see whether AP has paid verified reports
 * (Verified & payments). Replaces the old Verification / Reimbursements / Payment Status items.
 * Tabs: my-queue, history?status=QUERIED, history?status=VERIFIED; payment counts from
 * /payment-summary. Verify / Query happen in FinanceReviewPanel (opened with Review).
 */
export default function FinancePage() {
  // ?tab=QUERIED / VERIFIED / PENDING / ADVANCES opens that view (the Finance dashboard's cards link here).
  const [searchParams] = useSearchParams();
  // "How it works" (the default) or "Review queue" (the data). A link that opens a stage, payment state, type or the
  // tax filter (the Finance dashboard's cards) opens the data straight away.
  const deepLinked = ["tab", "payment", "type", "tax", "q"].some((key) => searchParams.get(key));
  // A link to a record opens the data, but "How it works" can still be chosen (it is then kept in the URL).
  const [view, setView] = usePageView(deepLinked ? PAGE_VIEWS.DATA : PAGE_VIEWS.GUIDE);
  const showGuide = view === PAGE_VIEWS.GUIDE;
  const [activeTab, setActiveTab] = useState(() => {
    const t = String(searchParams.get("tab") || "").toUpperCase();
    // Card requests no longer have their own tab: old ?tab=CARDS links open To verify, where they are listed.
    if (t === "CARDS") return "PENDING";
    return ["ALL", "PENDING", "ADVANCES", "QUERIED", "VERIFIED"].includes(t) ? t : "ALL";
  });
  const [pageByTab, setPageByTab] = useState({});
  const pageSize = DEFAULT_PAGE_SIZE;
  const [reviewingReport, setReviewingReport] = useState(null);
  // ?q= pre-fills the search (the corporate cards report links a trip's expense report here).
  const [searchTerm, setSearchTerm] = useState(() => searchParams.get("q") || "");
  // ?payment=APPROVED_FOR_PAYMENT / PAYMENT_COMPLETED opens Verified on that payment stage (the dashboard links here).
  const [paymentFilter, setPaymentFilter] = useState(() => {
    const p = String(searchParams.get("payment") || "").toUpperCase();
    return ["APPROVED_FOR_PAYMENT", "PAYMENT_COMPLETED"].includes(p) ? p : "";
  });
  // Column filters, the same bar as My Expenses and My Approvals. The cards above choose the stage.
  const EMPTY_COLUMNS = { type: "", status: "", employee: "", tax: "", amount: { min: "", max: "" }, date: { from: "", to: "" } };
  // ?tax=review (the dashboard's "Review now") opens only the reports with lines that need a tax check.
  const [columnFilters, setColumnFilters] = useState(() => ({
    ...EMPTY_COLUMNS,
    // ?type=SUPPLEMENTARY (or another request type) opens the list on that type.
    type: TYPE_FILTER_OPTIONS.some((o) => o.value && o.value === String(searchParams.get("type") || "").toUpperCase())
      ? String(searchParams.get("type")).toUpperCase()
      : "",
    tax: String(searchParams.get("tax") || "").toLowerCase() === "review" ? "REVIEW" : "",
  }));

  const pageFor = (tab) => pageByTab[tab] ?? 0;
  const setPageFor = (tab, next) => setPageByTab((prev) => ({ ...prev, [tab]: next }));

  // "All" needs every row of each status, so it reads each status in one larger page and pages the merged list itself.
  const allView = activeTab === "ALL";
  const sourceSize = allView ? ALL_FETCH_SIZE : pageSize;
  const sourcePage = (tab) => (allView ? 0 : pageFor(tab));
  // Live approval pushes refresh the lists, as on My Approvals and the report page.
  useApprovalLiveSync();
  const queryClient = useQueryClient();
  const pendingQuery = useFinanceQueue(sourcePage("PENDING"), sourceSize);
  const queriedQuery = useFinanceHistory("QUERIED", sourcePage("QUERIED"), sourceSize);
  const verifiedQuery = useFinanceHistory("VERIFIED", sourcePage("VERIFIED"), sourceSize);
  const { data: paymentSummary } = useFinancePaymentSummary();
  const { data: directory } = useEmployeeDirectory();

  // Cash advances for Finance sit in the same table as expense reports. One status choice drives both.
  // my-approvals with no status returns only advances still waiting, so a decided advance would drop off the list.
  // The APPROVED / REJECTED reads return the ones this user decided (at whatever stage they are now), so they stay.
  const advancesQuery = useQuery({
    queryKey: ["financeCashAdvances"],
    queryFn: async () => {
      const read = async (status) => {
        const res = await cashAdvanceApi.getMyApprovals({ ...(status ? { status } : {}), size: 100 });
        const data = res.data?.data || res.data || [];
        return Array.isArray(data) ? data : data.content || data.items || [];
      };
      const [pending, approved, rejected] = await Promise.all([read(), read("APPROVED"), read("REJECTED")]);
      const byId = new Map();
      [...approved, ...rejected].forEach((adv) => byId.set(adv.advanceId || adv.id, { ...adv, __decided: true }));
      // A waiting advance is listed as waiting, even if this user approved an earlier level of it.
      pending.forEach((adv) => byId.set(adv.advanceId || adv.id, adv));
      return [...byId.values()];
    },
    staleTime: 30_000,
  });
  const allAdvances = advancesQuery.data || [];
  const advanceIsPending = (adv) => (adv.status || "").toUpperCase().includes("FINANCE");
  const advanceIsRejected = (adv) => (adv.status || "").toUpperCase() === "REJECTED";
  // Decided by this user and past Finance's approval: approved, paid out, being settled or closed.
  const advanceIsDone = (adv) =>
    adv.__decided
      ? !advanceIsPending(adv) && !advanceIsRejected(adv) && (adv.status || "").toUpperCase() !== "CANCELLED"
      : ["APPROVED", "DISBURSED", "SETTLED"].includes((adv.status || "").toUpperCase());
  const advanceRef = (adv) => adv.advanceNumber || `ADV-${String(adv.advanceId || adv.id || "").slice(0, 8).toUpperCase()}`;

  // Supplementary claims for Finance sit in the same table: waiting for Finance, and the ones this user decided.
  // Same queries as the Approvals page; refetched on opening, since Finance decides on the claim's own screen.
  const financeRole = { isFinance: true };
  const suppPendingQuery = useQuery({ ...supplementaryApprovalsQuery("pending", financeRole), refetchOnMount: "always" });
  const suppApprovedQuery = useQuery({ ...supplementaryApprovalsQuery("approved", financeRole), refetchOnMount: "always" });
  const suppRejectedQuery = useQuery({ ...supplementaryApprovalsQuery("rejected", financeRole), refetchOnMount: "always" });
  const suppPending = suppPendingQuery.data?.rows || [];
  const suppApproved = suppApprovedQuery.data?.rows || [];
  const suppRejected = suppRejectedQuery.data?.rows || [];

  // Company card requests the manager approved: those waiting for Finance to assign a card (or decline), and those
  // already given a card or declined, so they stay listed after assigning. Assigning happens on Corporate Cards (the
  // row's link opens the request's assign dialog there); declining happens here.
  const cardRequestsQuery = useQuery({
    queryKey: ["financeCardRequests"],
    queryFn: () => corporateCardApi.financeRequestHistory().then((d) => (Array.isArray(d) ? d : [])),
    staleTime: 30_000,
    refetchOnMount: "always",
  });
  const cardRequests = cardRequestsQuery.data || [];
  const isCardWaiting = (r) => !r.stage || r.stage === "PENDING_FINANCE";
  const waitingCardRequests = cardRequests.filter(isCardWaiting);
  const [decliningCard, setDecliningCard] = useState(null);
  // A card request opened with View: its details, with Assign and Decline.

  const queriesByTab = { PENDING: pendingQuery, QUERIED: queriedQuery, VERIFIED: verifiedQuery };
  const isAll = activeTab === "ALL";
  const isAdvancesTab = activeTab === "ADVANCES";
  // "All" and "Advances to approve" are paged on screen; the other statuses are paged by the server.
  const clientPaged = isAll || isAdvancesTab;
  const sourceQueries = [pendingQuery, queriedQuery, verifiedQuery];
  // "All" reads the first page of each expense status and merges them.
  const activeQuery = isAll
    ? {
        data: undefined,
        isLoading: sourceQueries.some((q) => q.isLoading),
        isError: sourceQueries.some((q) => q.isError),
        error: sourceQueries.find((q) => q.error)?.error,
        refetch: () => sourceQueries.forEach((q) => q.refetch()),
      }
    : isAdvancesTab
    ? {
        data: undefined,
        isLoading: advancesQuery.isLoading,
        isError: advancesQuery.isError,
        error: advancesQuery.error,
        refetch: advancesQuery.refetch,
      }
    : queriesByTab[activeTab];
  const { data, isLoading, isError, error, refetch } = activeQuery;

  // Each expense row remembers its own status (__tab) so its badge, action and review step match that status.
  const items = useMemo(() => {
    if (!isAll) return (data?.content || []).map((item) => ({ ...item, __tab: activeTab }));
    const tag = (q, tab) => (q.data?.content || []).map((item) => ({ ...item, __tab: tab }));
    return [
      ...tag(pendingQuery, "PENDING"),
      ...tag(queriedQuery, "QUERIED"),
      ...tag(verifiedQuery, "VERIFIED"),
    ].sort((a, b) =>
      String(b.submittedAt || b.actionedAt || "").localeCompare(String(a.submittedAt || a.actionedAt || ""))
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAll, activeTab, data, pendingQuery.data, queriedQuery.data, verifiedQuery.data]);

  const tabOf = (item) => item.__tab || activeTab;

  const switchTab = (tab, payment = "") => {
    setActiveTab(tab);
    setPaymentFilter(tab === "VERIFIED" ? payment : "");
  };

  // One check for every row (expense reports and cash advances): type, status, employee, amount, date.
  const matchesColumns = (row) => {
    const { type, status, employee, tax, amount, date } = columnFilters;
    if (type && row.type !== type) return false;
    if (tax === "REVIEW" && !row.taxReview) return false;
    if (status && row.status !== status) return false;
    const emp = employee.trim().toLowerCase();
    if (emp && !`${row.employeeId || ""} ${row.employeeName || ""}`.toLowerCase().includes(emp)) return false;
    const n = Number(row.amount) || 0;
    if (amount.min !== "" && n < Number(amount.min)) return false;
    if (amount.max !== "" && n > Number(amount.max)) return false;
    if (date.from || date.to) {
      if (!row.date) return false;
      const d = new Date(row.date);
      const day = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
      if (date.from && day < new Date(`${date.from}T00:00:00`).getTime()) return false;
      if (date.to && day > new Date(`${date.to}T00:00:00`).getTime()) return false;
    }
    return true;
  };
  const nameOf = (employeeId) => directory?.get(employeeId)?.name || directory?.get(String(employeeId))?.name || "";

  // Search / payment filter work on the loaded page only - these endpoints take no such parameter.
  const filteredItems = useMemo(() => {
    const query = searchTerm.toLowerCase();
    return items.filter((item) => {
      const empName = (directory?.get(item.employeeId)?.name || item.employeeId || "").toLowerCase();
      const matchesSearch =
        !query ||
        (item.reportNumber || "").toLowerCase().includes(query) ||
        merchantSummary(item.pendingLineItems).toLowerCase().includes(query) ||
        empName.includes(query) ||
        (item.title || "").toLowerCase().includes(query);
      const matchesPayment = tabOf(item) !== "VERIFIED" || !paymentFilter || item.paymentRoutingStatus === paymentFilter;
      const matchesCols = matchesColumns({
        type: reportTypeOf(item), status: financeStatusKey({ ...item, __tab: tabOf(item) }), employeeId: item.employeeId,
        employeeName: nameOf(item.employeeId), amount: item.totalAmount, date: item.submittedAt || item.actionedAt,
        taxReview: needsTaxReview(item.pendingLineItems),
      });
      return matchesSearch && matchesPayment && matchesCols;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, searchTerm, paymentFilter, directory, activeTab, columnFilters]);

  const navigate = useNavigate();

  // A pulsing dot marks rows that are waiting for this user.
  const WaitingDot = () => (
    <span className="relative mr-1.5 inline-flex h-2 w-2 shrink-0 align-middle" title="Waiting for you" aria-label="Waiting for you">
      <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-amber-400 opacity-75" />
      <span className="relative inline-flex h-2 w-2 rounded-full bg-amber-500" />
    </span>
  );


  // Pending shows what Finance must act on; Verified shows what is done. Queried has only expense reports.
  const query = searchTerm.toLowerCase();
  const advanceList = isAll
    ? allAdvances.filter((adv) => advanceIsPending(adv) || advanceIsDone(adv) || advanceIsRejected(adv))
    : isAdvancesTab
    ? allAdvances.filter(advanceIsPending)
    : activeTab === "VERIFIED"
    ? allAdvances.filter(advanceIsDone)
    : [];
  const advanceTabOf = (adv) => (advanceIsPending(adv) ? "PENDING" : "VERIFIED");
  const pendingAdvanceCount = allAdvances.filter(advanceIsPending).length;
  const doneAdvanceCount = allAdvances.filter(advanceIsDone).length;
  const rejectedAdvanceCount = allAdvances.filter(advanceIsRejected).length;
  // Everything waiting for Finance's check ("To verify"): expense reports, supplementary claims and the company card
  // requests waiting for a card.
  const pendingSuppCount = suppPending.length;
  const pendingCardCount = waitingCardRequests.length;
  const allCardCount = cardRequests.length;
  const pendingReportCount = (pendingQuery.data?.totalElements ?? 0) + pendingSuppCount + pendingCardCount;
  const waitingCount = pendingReportCount + pendingAdvanceCount;
  const countFor = (tab) => {
    switch (tab) {
      case "ALL":
        return sourceQueries.reduce((sum, q) => sum + (q.data?.totalElements ?? 0), 0) + pendingAdvanceCount + doneAdvanceCount + rejectedAdvanceCount
          + pendingSuppCount + suppApproved.length + suppRejected.length + allCardCount;
      case "PENDING":
        return pendingReportCount;
      case "ADVANCES":
        return pendingAdvanceCount;
      case "VERIFIED":
        return (verifiedQuery.data?.totalElements ?? 0) + doneAdvanceCount + suppApproved.length;
      default:
        return queriesByTab[tab]?.data?.totalElements ?? 0;
    }
  };
  // Tabs with something waiting for this user get a dot.
  const tabNeedsYou = (tab) =>
    tab === "PENDING" ? pendingReportCount > 0
      : tab === "ADVANCES" ? pendingAdvanceCount > 0
      : tab === "ALL" && waitingCount > 0;
  const visibleAdvances = advanceList.filter(
    (adv) =>
      (!query ||
        [adv.title, adv.purpose, adv.employeeId, adv.employeeName, advanceRef(adv)].some((v) => (v || "").toLowerCase().includes(query))) &&
      matchesColumns({
        type: "ADVANCE", status: cashStatusKey(adv.status), employeeId: adv.employeeId || adv.employee_id,
        employeeName: adv.employeeName || nameOf(adv.employeeId || adv.employee_id), amount: payoutOf(adv, null).cash, date: adv.neededByDate || adv.createdAt,
      })
  );

  // Pending supplementary claims on All and To verify; decided ones on All, approved ones also on Verified.
  const suppList = isAll
    ? [...suppPending.map((c) => ({ ...c, __waiting: true })), ...suppApproved, ...suppRejected]
    : pageFor(activeTab) > 0
    ? [] // Server-paged tabs: the claims are listed once, on the first page.
    : activeTab === "PENDING"
    ? suppPending.map((c) => ({ ...c, __waiting: true }))
    : activeTab === "VERIFIED" && !paymentFilter
    ? suppApproved
    : [];
  const visibleSupp = [...new Map(suppList.map((c) => [c.claimId, c])).values()].filter(
    (c) =>
      (!query || [c.claimNumber, c.reportNumber, c.employeeId, nameOf(c.employeeId)].some((v) => String(v || "").toLowerCase().includes(query))) &&
      matchesColumns({
        type: "SUPPLEMENTARY", status: suppStatusKey(c.status), employeeId: c.employeeId,
        employeeName: nameOf(c.employeeId), amount: c.totalAmount, date: c.submittedAt || c.createdAt,
      })
  );
  const openSupp = (c) => navigate(`/expense-management/finance/supplementary-claims/${c.claimId}`);

  // Card requests: on All every one (waiting first, then those given a card or declined); on To verify the waiting
  // ones, listed once on the first page like the supplementary claims.
  const cardList = isAll
    ? [...waitingCardRequests, ...cardRequests.filter((r) => !isCardWaiting(r))]
    : activeTab === "PENDING" && pageFor(activeTab) === 0
    ? waitingCardRequests
    : [];
  const visibleCards = cardList.filter(
    (r) =>
      (!query || [r.title, r.employeeId, r.employeeName, r.note, r.assignedCard].some((v) => String(v || "").toLowerCase().includes(query))) &&
      matchesColumns({
        type: "CARD_REQUEST", status: cardRequestStatus(r).key, employeeId: r.employeeId,
        employeeName: r.employeeName || nameOf(r.employeeId), amount: r.amountNeeded, date: r.requestedAt,
      })
  );

  // Type column: the request type only. A row waiting for this user gets a small pulsing dot.
  const typeCell = (kind, waiting) => (
    <span className="inline-flex items-center whitespace-nowrap">
      {waiting && <WaitingDot />}
      <RequestTypeBadge type={kind} />
    </span>
  );

  const unsortedRows = [
    ...filteredItems.map((item) => ({
      key: `exp-${item.reportId || item.id || item.reportNumber}`,
      at: item.submittedAt || item.actionedAt,
      waiting: tabOf(item) === "PENDING",
      type: typeCell(reportTypeOf(item), tabOf(item) === "PENDING"),
      employee: <EmployeeCell employeeId={item.employeeId} directory={directory} />,
      request: (
        <RequestCell
          title={item.title || merchantSummary(item.pendingLineItems)}
          reference={item.reportNumber}
          chips={[
            tabOf(item) === "PENDING" && needsTaxReview(item.pendingLineItems) && { label: "Tax review", tone: "amber", title: "A line's tax needs Finance's check" },
            tabOf(item) === "PENDING" && hasIneligibleLines(item.pendingLineItems) && { label: "Needs attention", tone: "rose", title: "A line cannot be verified as it is" },
            item.lateSubmissionReason && { label: "Late", tone: "amber", title: `Submitted after the deadline: ${item.lateSubmissionReason}` },
          ].filter(Boolean)}
        />
      ),
      costCenter: <span className="block truncate text-[13px] text-slate-600" title={item.costCenterName || "—"}>{item.costCenterName || "—"}</span>,
      total: <ReportFigure item={item} />,
      status: (
        <ApprovalStatusBadge
          statusKey={financeStatusKey({ ...item, __tab: tabOf(item) })}
          detail={item.paymentRoutingStatus === "HANDOFF_FAILED" ? "Handoff to AP failed" : null}
          detailTone="text-amber-700"
        />
      ),
      date: <SubmittedCell value={item.submittedAt || item.actionedAt} waiting={tabOf(item) === "PENDING"} />,
      action: (() => {
        // Finance verifies line by line, so each decision opens the review. Done reports can only be viewed.
        const pending = tabOf(item) === "PENDING";
        const done = pending ? null : tabOf(item) === "QUERIED" ? "Returned for correction; pending employee response" : "Already verified";
        return (
          <RowActions>
            <RowActionButton tone="view" icon={Eye} label={`View ${item.reportNumber || "report"}`} title="View the report" onClick={() => setReviewingReport(item)} />
            <RowActionButton tone="approve" icon={CheckCircle2} label="Verify" title={done || "Open the review to verify the lines"} disabled={!pending} onClick={() => setReviewingReport(item)} />
            <RowActionButton tone="clarify" icon={MessageSquareWarning} label="Send back" title={done || "Open the review to query a line"} disabled={!pending} onClick={() => setReviewingReport(item)} />
            <RowActionButton tone="reject" icon={XCircle} label="Reject" title={done || "Open the review to reject"} disabled={!pending} onClick={() => setReviewingReport(item)} />
          </RowActions>
        );
      })(),
    })),
    ...visibleAdvances.map((adv) => ({
      key: `adv-${adv.advanceId || adv.id}`,
      at: adv.submittedAt || adv.createdAt,
      waiting: advanceTabOf(adv) === "PENDING",
      type: typeCell("ADVANCE", advanceTabOf(adv) === "PENDING"),
      employee: <EmployeeCell employeeId={adv.employeeId || adv.employee_id} directory={directory} />,
      request: (
        <RequestCell
          title={adv.title || adv.purpose || "Cash advance"}
          reference={advanceRef(adv)}
          chips={[
            String(adv.managerTreatment || "").toUpperCase() === "SET_OFF" && { label: "Set-off", tone: "sky", title: "The manager set off an earlier balance against this advance" },
            adv.requestType === "CORPORATE_CARD" && { label: "Company card", tone: "amber", title: "Asked as a company card amount: assign a card on Corporate Cards rather than paying cash" },
            adv.neededByDate && { label: `Needed by ${formatDate(adv.neededByDate)}`, tone: "amber", title: "When the employee needs the cash" },
          ].filter(Boolean)}
        />
      ),
      costCenter: <span className="block truncate text-[13px] text-slate-600" title={adv.costCenterName || adv.costCenter?.costCenterName || "—"}>{adv.costCenterName || adv.costCenter?.costCenterName || "—"}</span>,
      // Total: the approved advance; the info icon splits it into what is set off and the cash Finance pays.
      total: (() => {
        const p = payoutOf(adv, null);
        const paidOut = adv.disbursedAmount != null ? Number(adv.disbursedAmount) : null;
        // A company card given for the trip is the disbursement: no cash is left to pay.
        const onCard = isCardDisbursed(adv);
        const parts = onCard ? [
          p.carriedIn > 0 && { key: "carried", label: "Set off from earlier advance", amount: p.carriedIn, dot: "advance" },
          p.cash > 0 && { key: "paid", label: "Given on company card", amount: p.cash, dot: "paid" },
        ].filter(Boolean) : [
          p.carriedIn > 0 && { key: "carried", label: "Set off from earlier advance", amount: p.carriedIn, dot: "advance" },
          paidOut != null && paidOut > 0 && { key: "paid", label: "Paid out", amount: paidOut, dot: "paid" },
          (paidOut == null ? p.cash : Math.max(p.cash - paidOut, 0)) > 0 && {
            key: "due", label: "Cash to pay", amount: paidOut == null ? p.cash : Math.max(p.cash - paidOut, 0), dot: "due",
          },
        ].filter(Boolean);
        const hint = p.carriedIn > 0 || paidOut != null || onCard ? <SplitHint parts={parts} label="Where the money goes" total={p.approved} /> : null;
        return <WithHint hint={hint}>{money(p.approved, adv.currencyCode)}</WithHint>;
      })(),
      // The cash this advance pays: the amount less the manager's set-off (or a balance already carried in).
      status: <ApprovalStatusBadge statusKey={cashStatusKey(adv.status)} />,
      date: <SubmittedCell value={adv.submittedAt || adv.createdAt} waiting={advanceTabOf(adv) === "PENDING"} />,
      action: (() => {
        const pending = advanceTabOf(adv) === "PENDING";
        return (
          <RowActions>
            <RowActionButton tone="view" icon={Eye} label={`View cash advance ${advanceRef(adv)}`} title="View the advance" onClick={() => navigate(`/expense-management/approvals/cash-advance/${adv.advanceId || adv.id}`)} />
            {/* Decisions are taken on the advance's own page, after checking it; the table only opens it. */}
            <RowActionButton tone="approve" icon={CheckCircle2} label={`Approve cash advance ${advanceRef(adv)}`} title={pending ? "Open the advance to approve" : "Already decided"} disabled={!pending} onClick={() => navigate(`/expense-management/approvals/cash-advance/${adv.advanceId || adv.id}`)} />
            <RowActionButton tone="clarify" icon={MessageSquareWarning} label="Send back" title="Cash advances are approved or rejected; give the reason when rejecting" disabled />
            <RowActionButton tone="reject" icon={XCircle} label={`Reject cash advance ${advanceRef(adv)}`} title={pending ? "Open the advance to reject" : "Already decided"} disabled={!pending} onClick={() => navigate(`/expense-management/approvals/cash-advance/${adv.advanceId || adv.id}`)} />
          </RowActions>
        );
      })(),
    })),
    // Finance decides a supplementary claim on its own review screen (it settles against the advance or goes to AP),
    // so each action opens that screen. Decided claims can only be viewed.
    ...visibleSupp.map((c) => {
      const pending = Boolean(c.__waiting);
      const done = pending ? null : "Already decided";
      return {
        key: `supp-${c.claimId}`,
        at: c.submittedAt || c.createdAt,
        waiting: pending,
        type: typeCell("SUPPLEMENTARY", pending),
        employee: <EmployeeCell employeeId={c.employeeId} directory={directory} />,
        request: (
          <RequestCell
            title={c.reportNumber ? `Missed expenses for ${c.reportNumber}` : "Supplementary claim"}
            reference={c.claimNumber}
          />
        ),
        costCenter: <span className="block truncate text-[13px] text-slate-600" title={c.costCenterName || "—"}>{c.costCenterName || "—"}</span>,
        total: (() => {
          const offset = Number(c.advanceOffsetAmount) || 0;
          const toPay = Math.max(0, Math.round(((Number(c.totalAmount) || 0) - offset) * 100) / 100);
          const paid = String(c.paymentStatus || "").toUpperCase() === "PAID";
          const parts = [
            offset > 0 && { key: "advance", label: "Covered by cash advance", amount: offset, dot: "advance" },
            toPay > 0 && { key: paid ? "paid" : "due", label: paid ? "Paid by AP" : "Still to pay (AP)", amount: toPay, dot: paid ? "paid" : "due" },
          ].filter(Boolean);
          const hint = offset > 0 || paid ? <SplitHint parts={parts} label="Where the money goes" total={Number(c.totalAmount) || 0} /> : null;
          return <WithHint hint={hint}>{money(c.totalAmount, c.currencyCode)}</WithHint>;
        })(),
        status: <ApprovalStatusBadge statusKey={suppStatusKey(c.status)} />,
        date: <SubmittedCell value={c.submittedAt || c.createdAt} waiting={pending} />,
        action: (
          <RowActions>
            <RowActionButton tone="view" icon={Eye} label={`View ${c.claimNumber}`} title="View the claim" onClick={() => openSupp(c)} />
            <RowActionButton tone="approve" icon={CheckCircle2} label={`Approve ${c.claimNumber}`} title={done || "Open the claim to approve"} disabled={!pending} onClick={() => openSupp(c)} />
            <RowActionButton tone="clarify" icon={MessageSquareWarning} label={`Ask for clarification on ${c.claimNumber}`} title={done || "Open the claim to ask for clarification"} disabled={!pending} onClick={() => openSupp(c)} />
            <RowActionButton tone="reject" icon={XCircle} label={`Reject ${c.claimNumber}`} title={done || "Open the claim to reject"} disabled={!pending} onClick={() => openSupp(c)} />
          </RowActions>
        ),
      };
    }),
    // Company card requests approved by the manager. Assign opens the request's assign dialog on Corporate Cards (card,
    // trip link, spending limit and return date in one place); Decline asks for a reason here.
    ...visibleCards.map((r) => {
      const waiting = isCardWaiting(r);
      const cardStatus = cardRequestStatus(r);
      return {
      key: `card-${r.kind}-${r.requestId}`,
      at: r.requestedAt,
      waiting,
      type: typeCell("CARD_REQUEST", waiting),
      employee: <EmployeeCell employeeId={r.employeeId} directory={directory} />,
      request: (
        <RequestCell
          title={withoutReference(r.title) || "Company card"}
          subtitle={`${CARD_REQUEST_KIND[r.kind] || r.kind} · ${formatCardDate(r.startDate)} – ${formatCardDate(r.endDate)}`}
          chips={[
            r.neededByDate && { label: `Needed by ${formatCardDate(r.neededByDate)}`, tone: "amber", title: "When the card must reach the employee" },
            r.settlementDueDate && { label: `Expenses by ${formatCardDate(r.settlementDueDate)}`, tone: "sky", title: "When the employee will submit the trip's expenses" },
            r.note && { label: "Note", tone: "sky", title: r.note },
          ].filter(Boolean)}
        />
      ),
      costCenter: <span className="block truncate text-[13px] text-slate-400">—</span>,
      total: r.amountNeeded != null
        ? <span title="Amount the employee needs on the card; the spending limit is pre-filled with it."><WithHint>{money(r.amountNeeded, "INR")}</WithHint></span>
        : <span className="text-[12px] text-slate-400">No amount given</span>,
      // Status only: the card given is shown on the request's View page.
      status: <ApprovalStatusBadge statusKey={cardStatus.key} />,
      date: <SubmittedCell value={r.requestedAt} waiting={waiting} />,
      action: (
        <RowActions>
          <RowActionButton tone="view" icon={Eye} label={`View card request from ${r.employeeName || r.employeeId}`} title="Open the request" onClick={() => navigate(`/expense-management/approvals/corporate-card/${r.requestId}?from=finance`)} />
          <RowActionButton tone="approve" icon={UserCheck} label={`Assign a card to ${r.employeeName || r.employeeId}`}
            title={waiting ? "Assign a card (opens Corporate Cards with this request filled in)" : "Already decided"}
            disabled={!waiting} onClick={() => navigate(cardRequestAssignLink(r))} />
          <RowActionButton tone="clarify" icon={MessageSquareWarning} label="Send back" title="Card requests are assigned or declined; give the reason when declining" disabled />
          <RowActionButton tone="reject" icon={XCircle} label={`Decline card request from ${r.employeeName || r.employeeId}`}
            title={waiting ? "Decline with a reason; the employee is told" : "Already decided"}
            disabled={!waiting} onClick={() => setDecliningCard(r)} />
        </RowActions>
      ),
      };
    }),
  ];
  // "All" mixes reports, advances, claims and card requests: what waits for Finance first, then newest first, so no
  // type is pushed onto the last pages. The other tabs keep their own order.
  const allRows = isAll
    ? [...unsortedRows].sort((a, b) =>
        Number(b.waiting) - Number(a.waiting) || String(b.at || "").localeCompare(String(a.at || "")))
    : unsortedRows;

  const pagerTab = activeTab;
  const listPage = pageFor(pagerTab);
  const rows = clientPaged ? allRows.slice(listPage * pageSize, (listPage + 1) * pageSize) : allRows;
  const listTotalPages = clientPaged ? Math.ceil(allRows.length / pageSize) : data?.totalPages ?? 0;

  const errorStatus = error?.response?.status;
  const isAuthError = errorStatus === 401 || errorStatus === 403;
  const [emptyTitle, emptyDescription] = EMPTY_TEXT[activeTab];

  return (
    <div className="space-y-3">
      <Breadcrumb items={[{ label: "Expense Management", to: "/expense-management/dashboard" }, { label: "Finance" }]} />

      {/* Page header: the same frame as My Expenses. */}
      <div className="flex flex-col gap-3 rounded-xl border border-gray-200 bg-white p-3.5 shadow-sm sm:p-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0">
          <h1 className="text-lg font-bold text-[#0a174e]">Finance</h1>
          <p className="mt-0.5 text-xs text-gray-500">Verify expense reports, approve cash advances, assign company cards and track AP payments.</p>
        </div>
        <PageViewToggle view={showGuide ? PAGE_VIEWS.GUIDE : PAGE_VIEWS.DATA} onChange={setView} dataLabel="Review queue" />
      </div>

      {showGuide ? (
        <FinanceGuide onOpenQueue={() => setView(PAGE_VIEWS.DATA)} />
      ) : (
      <>
      {/* Banner: what is waiting for Finance right now, and the quick actions. */}
      <section className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#0A0082] via-[#18208f] to-[#2f3f9e] px-5 py-4 text-white shadow-[0_18px_40px_-24px_rgba(10,0,130,0.7)] sm:px-6">
        <span aria-hidden="true" className="pointer-events-none absolute -right-16 -top-20 h-64 w-64 rounded-full bg-white/[0.06]" />
        <span aria-hidden="true" className="pointer-events-none absolute -bottom-24 right-48 h-56 w-56 rounded-full bg-[#ff3d72]/[0.12] blur-2xl" />
        <div className="relative flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex min-w-0 items-start gap-4">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-white/10 ring-1 ring-white/15">
              <ClipboardCheck size={20} aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <p className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-xs font-medium ring-1 ring-white/15">
                {waitingCount > 0 ? (
                  <>
                    <span className="h-2 w-2 animate-pulse rounded-full bg-amber-300" aria-hidden="true" />
                    {pendingReportCount} to verify · {pendingAdvanceCount} advance{pendingAdvanceCount === 1 ? "" : "s"} to approve
                  </>
                ) : (
                  <>
                    <BadgeCheck size={14} className="text-emerald-300" aria-hidden="true" />
                    You&apos;re all caught up
                  </>
                )}
              </p>
            </div>
          </div>
        </div>
        {/* Quick actions, as on the dashboard and My Approvals. */}
        <HeroQuickActions actions={FINANCE_QUICK_ACTIONS} />
      </section>

      {/* Stage bar: one compact row instead of six cards. Each stage filters the list below; the caption is its
          tooltip. Stages are grouped by who has the next move: Finance, someone else, or nobody. */}
      {(() => {
        const stages = [
          { key: "ALL", group: "all", label: "All", caption: "Every report, advance and card request", icon: Layers, value: countFor("ALL"), tone: "bg-[#0A0082]/10 text-[#0A0082]", text: "text-[#0a174e]", active: "border-indigo-300 bg-indigo-50/40", isActive: activeTab === "ALL", onClick: () => switchTab("ALL") },
          { key: "PENDING", group: "act", label: "To verify", caption: "Reports and card requests waiting on you", icon: ClipboardCheck, value: pendingReportCount, tone: "bg-amber-50 text-amber-600", text: "text-amber-600", active: "border-amber-300 bg-amber-50/40", isActive: activeTab === "PENDING", onClick: () => switchTab("PENDING"), dot: pendingReportCount > 0 },
          { key: "ADVANCES", group: "act", label: "Advances", caption: "Cash advances to approve", icon: Wallet, value: pendingAdvanceCount, tone: "bg-[#ff3d72]/10 text-[#e0245e]", text: "text-[#e0245e]", active: "border-[#ff3d72]/40 bg-[#ff3d72]/[0.04]", isActive: isAdvancesTab, onClick: () => switchTab("ADVANCES"), dot: pendingAdvanceCount > 0 },
          { key: "QUERIED", group: "flow", label: "Queried", caption: "Back with the employee", icon: MessageSquareWarning, value: queriedQuery.data?.totalElements ?? 0, tone: "bg-rose-50 text-rose-600", text: "text-rose-600", active: "border-rose-300 bg-rose-50/40", isActive: activeTab === "QUERIED", onClick: () => switchTab("QUERIED") },
          { key: "WITH_AP", group: "flow", label: "With AP", caption: "Verified, not yet paid", icon: Hourglass, value: paymentSummary?.awaitingPaymentCount ?? 0, tone: "bg-indigo-50 text-indigo-600", text: "text-indigo-600", active: "border-indigo-300 bg-indigo-50/40", isActive: activeTab === "VERIFIED" && paymentFilter === "APPROVED_FOR_PAYMENT", onClick: () => switchTab("VERIFIED", "APPROVED_FOR_PAYMENT") },
          { key: "PAID", group: "done", label: "Paid", caption: "Employee reimbursed", icon: BadgeCheck, value: paymentSummary?.paidCount ?? 0, tone: "bg-emerald-50 text-emerald-600", text: "text-emerald-600", active: "border-emerald-300 bg-emerald-50/40", isActive: activeTab === "VERIFIED" && paymentFilter === "PAYMENT_COMPLETED", onClick: () => switchTab("VERIFIED", "PAYMENT_COMPLETED") },
        ];
        const GROUPS = [
          { id: "all", label: null },
          { id: "act", label: "Needs you" },
          { id: "flow", label: "In progress" },
          { id: "done", label: "Done" },
        ];
        return (
          <nav aria-label="Stages" className="overflow-x-auto rounded-xl border border-slate-200 bg-white p-1.5 shadow-sm">
            <div className="flex min-w-max items-center gap-1">
              {GROUPS.map((g, gi) => (
                <React.Fragment key={g.id}>
                  {gi > 0 && <span className="mx-1.5 h-8 w-px shrink-0 bg-slate-200" aria-hidden="true" />}
                  {g.label && (
                    <span className="px-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-400">{g.label}</span>
                  )}
                  {stages.filter((st) => st.group === g.id).map((card) => {
                    const Icon = card.icon;
                    const urgent = card.dot && !card.isActive;
                    return (
                      <button
                        key={card.key}
                        type="button"
                        aria-pressed={card.isActive}
                        onClick={card.onClick}
                        title={card.caption}
                        className={`inline-flex items-center gap-2 whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium transition focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0A0082]/40 ${
                          card.isActive ? "bg-[#0A0082] text-white shadow-sm" : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                        }`}
                      >
                        <Icon size={15} className={card.isActive ? "text-white" : card.text} aria-hidden="true" />
                        {card.label}
                        <span
                          className={`min-w-[1.5rem] rounded-full px-1.5 py-0.5 text-center text-xs font-semibold tabular-nums ${
                            card.isActive
                              ? "bg-white/20 text-white"
                              : urgent
                                ? "bg-amber-100 text-amber-800 ring-1 ring-amber-300"
                                : "bg-slate-100 text-slate-600"
                          }`}
                        >
                          {card.value}
                        </span>
                        {urgent && <span className="sr-only">, needs your action</span>}
                      </button>
                    );
                  })}
                </React.Fragment>
              ))}
            </div>
          </nav>
        );
      })()}

      {/* Filters: the same bar as My Expenses and My Approvals. The cards above choose the stage. */}
      <TableFilterBar
        filters={[
          { key: "search", label: "Search", type: "search", placeholder: "Report number, title, employee or merchant" },
          { key: "type", label: "Type", type: "select", options: TYPE_FILTER_OPTIONS },
          { key: "status", label: "Status", type: "select", options: APPROVAL_STATUS_OPTIONS },
          { key: "employee", label: "Employee", type: "search", placeholder: "Name or employee ID" },
          { key: "tax", label: "Tax", type: "select", options: TAX_FILTER_OPTIONS },
          { key: "amount", label: "Amount", type: "amountRange" },
          { key: "date", label: "Date", type: "dateRange" },
        ]}
        values={{ search: searchTerm, ...columnFilters }}
        onChange={(v) => {
          // A new filter can shrink the list below the current page, so start again from page 1.
          setPageByTab({});
          setSearchTerm(v.search ?? "");
          setColumnFilters({ type: v.type ?? "", status: v.status ?? "", employee: v.employee ?? "", tax: v.tax ?? "", amount: v.amount, date: v.date });
        }}
        onReset={() => {
          setPageByTab({});
          setSearchTerm("");
          setColumnFilters(EMPTY_COLUMNS);
        }}
        resultCount={allRows.length}
        totalCount={countFor(activeTab)}
        noun="items"
      />

      <section className="overflow-hidden rounded-2xl border border-slate-100 bg-white shadow-sm">
      {isError ? (
        <div className="m-3 flex flex-col items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 py-10 text-center px-4">
          {isAuthError ? <Lock className="h-6 w-6 text-rose-500" /> : <AlertTriangle className="h-6 w-6 text-rose-500" />}
          <p className="text-sm font-semibold text-rose-700">
            {errorStatus === 401
              ? "Your session has expired. Please log in again."
              : errorStatus === 403
              ? "Access denied. This page needs the Finance Executive role."
              : "Couldn't load this list."}
          </p>
          <p className="text-xs text-rose-500 max-w-md">
            {error?.response?.data?.message || error?.message || "Please check your connection and try again."}
          </p>
          {!isAuthError && (
            <Button size="small" variant="outline" className="mt-2" onClick={() => refetch()}>
              Retry
            </Button>
          )}
        </div>
      ) : isLoading ? (
        <div className="flex items-center justify-center py-16">
          <LoadingSpinner text="Loading…" />
        </div>
      ) : (
        <div className="p-3">
          {rows.length === 0 ? (
            <PolicyEmptyState icon={<Inbox className="h-10 w-10" />} title={emptyTitle} description={emptyDescription} />
          ) : (
            <div className="w-full overflow-x-auto">
              <FinanceTable rows={rows} />
            </div>
          )}
          <div className="mt-4 flex justify-center">
            <Pagination
              currentPage={listPage + 1}
              totalPages={listTotalPages}
              onPrevious={() => setPageFor(pagerTab, Math.max(listPage - 1, 0))}
              onNext={() => setPageFor(pagerTab, Math.min(listPage + 1, listTotalPages - 1))}
            />
          </div>
        </div>
      )}
      </section>
      </>
      )}

      {decliningCard && (
        <DeclineCardRequestModal
          request={decliningCard}
          onClose={() => setDecliningCard(null)}
          onDeclined={() => { setDecliningCard(null); cardRequestsQuery.refetch(); }}
        />
      )}

      {reviewingReport && (
        <FinanceReviewPanel
          isOpen={reviewingReport != null}
          onClose={() => {
            setReviewingReport(null);
            // The report may have been verified, queried or decided (here or by another Finance user while the list
            // was open): reload the lists so a done report no longer shows Verify / Reject.
            queryClient.invalidateQueries({ queryKey: ["financeQueue"] });
            queryClient.invalidateQueries({ queryKey: ["financeHistory"] });
            queryClient.invalidateQueries({ queryKey: ["financePaymentSummary"] });
          }}
          reportId={reviewingReport.reportId}
          queueItem={reviewingReport}
        />
      )}
    </div>
  );
}

import React, { useState, useEffect, useMemo } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  Plus,
  Eye,
  Edit2,
  Trash2,
  Send,
  Receipt,
  XCircle,
  Clock,
  CheckCircle2,
  DollarSign,
  Calendar,
  FileText,
  RefreshCw,
  AlertCircle,
  CheckCircle,
  ChevronRight,
  ChevronDown,
  ArrowUpDown,
} from "lucide-react";
import { formatMoney, formatDate, formatTripDates, getCostCenterValue, getStatusBadge, activeLinkedReport, linkedExpensesPath } from "@/pages/expense-management/pages/cash-advance/cashAdvanceDisplay";
import Breadcrumb from "@/components/Breadcrumb/Breadcrumb";
import Button from "@/components/Button/Button";
import FormInput from "@/components/forms/FormInput";
import FormTextArea from "@/components/forms/FormTextArea";
import LoadingSpinner from "@/components/LoadingSpinner";
import Pagination from "@/components/Pagination/pagination";
import ConfirmationModal from "@/components/confirmation_modal/ConfirmationModal";
import { showStatusToast } from "@/components/toastfy/toast";
import { cashAdvanceApi } from "@/pages/expense-management/api/cashAdvanceApi";
import { useAdvanceFigures, isPaidOut } from "@/pages/expense-management/pages/cash-advance/useAdvanceFigures";
import AdvanceMoneyTracker from "@/pages/expense-management/pages/cash-advance/components/AdvanceMoneyTracker";
import { carryForwardRequest } from "@/pages/expense-management/pages/cash-advance/carryForwardRequest";
import { expenseReportService } from "@/pages/expense-management/api/expenseReportsApi";
import { advanceMoney, advanceMovementLines } from "@/pages/expense-management/pages/cash-advance/advanceMovement";
import TableFilterBar, {
  KpiCards,
  applyTableFilters,
  distinctOptions,
  emptyFilterValues,
  inAmountRange,
  inDateRange,
} from "@/pages/expense-management/components/common/TableFilterBar";
import { ADVANCE_ROUND_BLOCK } from "./RequestAdvancePage";
// Re-exported so existing imports from this page keep working.
export { advanceMoney, advanceMovementLines };

// Statuses in which an expense report can be linked to the advance (same list as the detail page).
const LINKABLE_EXPENSE_STATUSES = [
  "DISBURSED",
  "IN_PROGRESS",
  "EXPENSE_SUBMITTED",
  "EXPENSE_VERIFIED",
  "SETTLEMENT_PENDING",
  "PARTIALLY_ADJUSTED",
  "PARTIALLY_SETTLED",
  // Overdue: late bills may still settle it (the report shows a late note). Same list as the backend.
  "OVERDUE",
];

const PAGE_SIZE = 10;

// Only a disbursed advance takes expenses: the status alone (e.g. a wrongly marked OVERDUE) is not enough.
const canSubmitLinkedExpenses = (adv) =>
  isPaidOut(adv) &&
  LINKABLE_EXPENSE_STATUSES.includes((adv.status || "").toUpperCase()) &&
  Number(adv.outstandingBalance ?? 0) > 0;

/**
 * One row action icon. Every row shows the same icons in the same place; one that does not apply is greyed out and its
 * tooltip says why (on a wrapper, because a disabled button gets no hover events). Same as My Expenses.
 */
function RowIconAction({ icon: Icon, label, onClick, disabled = false, tone }) {
  return (
    <span title={label} className="inline-flex">
      <button
        type="button"
        aria-label={label}
        disabled={disabled}
        onClick={(e) => {
          e.stopPropagation();
          if (!disabled) onClick();
        }}
        className={`inline-flex h-7 w-7 items-center justify-center rounded-md transition ${disabled ? "cursor-not-allowed text-gray-300" : tone}`}
      >
        <Icon size={14} />
      </button>
    </span>
  );
}

const shortAdvanceId = (id) => (id && id !== "N/A" ? `ADV-${String(id).slice(0, 8).toUpperCase()}` : "—");

const getNeededByDateValue = (adv) => {
  if (!adv) return null;
  return (
    adv.neededByDate ||
    adv.neededBy ||
    adv.needed_by_date ||
    adv.needed_by ||
    adv.requiredDate ||
    adv.targetDate ||
    adv.expectedDate ||
    adv.settlementDueDate ||
    adv.createdDate ||
    adv.createdAt ||
    adv.created_at
  );
};

const getSettlementDueDate = (adv) =>
  adv?.settlementDueDate || adv?.settlement_due_date || null;

const isOverdue = (adv) => {
  const status = String(adv?.status || "").toUpperCase();
  if (["SETTLED", "CLOSED", "CANCELLED", "REJECTED"].includes(status)) return false;
  const balance = Number(adv?.outstandingBalance ?? adv?.outstanding_balance ?? 0) || 0;
  const dueValue = getSettlementDueDate(adv);
  if (balance <= 0 || !dueValue) return false;
  const due = new Date(String(dueValue).slice(0, 10) + "T00:00:00");
  if (Number.isNaN(due.getTime())) return false;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return due < today;
};

const getAgingDays = (adv) => {
  if (!isOverdue(adv)) return 0;
  const due = new Date(String(getSettlementDueDate(adv)).slice(0, 10) + "T00:00:00");
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.max(0, Math.floor((today - due) / 86400000));
};

// Any date shape the API sends (ISO string, "yyyy-mm-dd", or [y, m, d]) as a day timestamp; null when absent/invalid.
const toDayTime = (value) => {
  if (!value) return null;
  let d;
  if (Array.isArray(value)) {
    const [y, m, day] = value;
    if (!y || !m) return null;
    d = new Date(y, m - 1, day || 1);
  } else {
    d = new Date(String(value).slice(0, 10) + "T00:00:00");
  }
  return Number.isNaN(d.getTime()) ? null : d.getTime();
};

const tripStartTime = (adv) => toDayTime(adv?.expectedTripStartDate) ?? toDayTime(adv?.expectedTripEndDate);
const tripEndTime = (adv) => toDayTime(adv?.expectedTripEndDate) ?? toDayTime(adv?.expectedTripStartDate);
const createdTime = (adv) => {
  const time = new Date(adv.createdAt || adv.createdDate || adv.created_at).getTime();
  return Number.isNaN(time) ? 0 : time;
};

// Sort options. Advances without a trip date always go to the end for the trip-date sorts.
const SORTERS = {
  CREATED_DESC: (a, b) => createdTime(b) - createdTime(a),
  CREATED_ASC: (a, b) => createdTime(a) - createdTime(b),
  TRIP_ASC: (a, b) => (tripStartTime(a) ?? Infinity) - (tripStartTime(b) ?? Infinity),
  TRIP_DESC: (a, b) => (tripStartTime(b) ?? -Infinity) - (tripStartTime(a) ?? -Infinity),
  AMOUNT_DESC: (a, b) => (Number(b.amount) || 0) - (Number(a.amount) || 0),
  AMOUNT_ASC: (a, b) => (Number(a.amount) || 0) - (Number(b.amount) || 0),
  OUTSTANDING_DESC: (a, b) => (Number(b.outstandingBalance) || 0) - (Number(a.outstandingBalance) || 0),
};

const SORT_OPTIONS = [
  { label: "Newest first", value: "CREATED_DESC" },
  { label: "Oldest first", value: "CREATED_ASC" },
  { label: "Trip date: soonest", value: "TRIP_ASC" },
  { label: "Trip date: latest", value: "TRIP_DESC" },
  { label: "Amount: high to low", value: "AMOUNT_DESC" },
  { label: "Amount: low to high", value: "AMOUNT_ASC" },
  { label: "Outstanding: high to low", value: "OUTSTANDING_DESC" },
];

// Native select styled like the filter inputs (h-10, same border/shadow), so the sort control lines up with them.
const SelectControl = ({ value, onChange, options, icon: Icon, ariaLabel, className = "" }) => (
  <div className={`relative w-full ${className}`}>
    {Icon && <Icon size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />}
    <select
      aria-label={ariaLabel}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className={`h-10 w-full cursor-pointer appearance-none truncate rounded-lg border border-gray-300 bg-white ${Icon ? "pl-9" : "pl-3"} pr-9 text-sm text-gray-700 shadow-sm outline-none transition hover:border-gray-400 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20`}
    >
      {options.map((o) => (
        <option key={o.value} value={o.value}>{o.label}</option>
      ))}
    </select>
    <ChevronDown size={15} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-gray-400" />
  </div>
);

// Only paid-out advances are owed. Drafts and requests awaiting approval are not, and the server does not count them.
const OWED_STATUSES = ["DISBURSED", "IN_PROGRESS", "EXPENSE_SUBMITTED", "EXPENSE_VERIFIED", "SETTLEMENT_PENDING",
  "PARTIALLY_SETTLED", "PARTIALLY_ADJUSTED", "ADJUSTED", "AWAITING_REIMBURSEMENT", "OVERDUE"];

// ---------------------------------------------------------------- figures, filters and KPI cards (from the real records)

const PENDING_STATUSES = ["SUBMITTED", "PENDING", "PENDING_APPROVAL", "PENDING_MANAGER_APPROVAL", "PENDING_COST_CENTER_APPROVAL", "PENDING_FINANCE_APPROVAL"];
const CLOSED_STATUSES = ["CLOSED", "CANCELLED"];
const OPEN_ONLY = "__OPEN__";
const statusOf = (adv) => (isOverdue(adv) ? "OVERDUE" : String(adv.status || "").toUpperCase());
const prettyStatus = (s) => s.replace(/_/g, " ").toLowerCase().replace(/^./, (c) => c.toUpperCase());
const daysUntilDue = (adv) => {
  const due = getSettlementDueDate(adv);
  if (!due) return null;
  const d = new Date(String(due).slice(0, 10) + "T00:00:00");
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.round((d - today) / 86400000);
};

const ADVANCE_MONEY_STATES = [
  { value: "OUTSTANDING", label: "Outstanding to settle", match: (m) => m && m.outstanding > 0 },
  { value: "SETTLED", label: "Fully settled", match: (m) => m && m.outstanding <= 0 },
  { value: "NOT_PAID", label: "Pending disbursement", match: (m) => !m },
];

/** One filter per table column. Status defaults to open advances, as the page always did (closed ones on request). */
export function advanceFilters(rows) {
  const statuses = [...new Set(rows.map(statusOf))].filter(Boolean).sort();
  return [
    {
      key: "search", label: "Search", type: "search", placeholder: "Title, purpose or advance ID",
      match: (a, q) => `${a.title || ""} ${a.purpose || ""} ${a.advanceId || a.id || ""}`.toLowerCase().includes(q.trim().toLowerCase()),
    },
    {
      key: "status", label: "Status", type: "select",
      options: [
        { label: "Open (hide closed & cancelled)", value: OPEN_ONLY },
        { label: "All statuses", value: "" },
        ...statuses.map((s) => ({ label: prettyStatus(s), value: s })),
      ],
      match: (a, v) => (v === OPEN_ONLY ? !CLOSED_STATUSES.includes(String(a.status || "").toUpperCase()) : statusOf(a) === v),
    },
    {
      key: "money", label: "Balance", type: "select",
      options: [{ label: "Any", value: "" }, ...ADVANCE_MONEY_STATES.map(({ value, label }) => ({ value, label }))],
      match: (a, v) => Boolean(ADVANCE_MONEY_STATES.find((m) => m.value === v)?.match(advanceMoney(a))),
    },
    {
      key: "costCenter", label: "Cost center", type: "select",
      options: distinctOptions(rows, (a) => (getCostCenterValue(a) === "—" ? null : getCostCenterValue(a)), "All cost centers"),
      match: (a, v) => getCostCenterValue(a) === v,
    },
    {
      key: "currency", label: "Currency", type: "select",
      options: distinctOptions(rows, (a) => a.currencyCode, "All currencies"),
      match: (a, v) => a.currencyCode === v,
    },
    { key: "amount", label: "Amount", type: "amountRange", match: (a, v) => inAmountRange(a.approvedAmount ?? a.amount, v) },
    {
      // Keeps advances whose trip overlaps the chosen range. Advances without trip dates drop out.
      key: "trip", label: "Trip dates", type: "dateRange",
      match: (a, { from, to }) => {
        const start = tripStartTime(a);
        const end = tripEndTime(a);
        const f = toDayTime(from);
        const t = toDayTime(to);
        return start != null && (t == null || start <= t) && (f == null || end >= f);
      },
    },
    { key: "neededBy", label: "Needed by", type: "dateRange", match: (a, v) => inDateRange(getNeededByDateValue(a), v) },
    { key: "settleBy", label: "Settle by", type: "dateRange", match: (a, v) => inDateRange(getSettlementDueDate(a), v) },
  ];
}

const ADVANCE_FILTERS_SHAPE = advanceFilters([]);
const initialAdvanceFilters = () => ({ ...emptyFilterValues(ADVANCE_FILTERS_SHAPE), status: OPEN_ONLY });

/**
 * The cards a General employee needs on their advances, from the filtered rows: requests waiting for approval, cash
 * received, how much of what they held is settled, what is still with them (and overdue), and what is due within 7 days.
 */
export function advanceKpiCards(rows) {
  const currencies = [...new Set(rows.map((a) => a.currencyCode).filter(Boolean))];
  const cur = currencies.length === 1 ? currencies[0] : "INR";
  const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;
  const money = rows.map(advanceMoney).filter(Boolean);
  const sum = (list, f) => list.reduce((acc, x) => acc + f(x), 0);
  const pending = rows.filter((a) => PENDING_STATUSES.includes(String(a.status || "").toUpperCase()));
  const carried = sum(money, (m) => m.carriedIn);
  const owing = rows.filter((a) => (advanceMoney(a)?.outstanding || 0) > 0);
  const overdue = owing.filter(isOverdue).length;
  const dueSoon = owing.filter((a) => {
    const d = daysUntilDue(a);
    return d !== null && d >= 0 && d <= 7;
  });
  const held = sum(money, (m) => m.held);
  const settled = sum(money, (m) => m.settled);

  // Cash asked for on live requests: not drafts, rejected or cancelled ones (the same rule as the dashboard).
  const live = rows.filter((a) => !["DRAFT", "REJECTED", "CANCELLED"].includes(String(a.status || "").toUpperCase()));

  return [
    { key: "requested", label: "Total requested", value: formatMoney(sum(live, (a) => Number(a.requestedAmount ?? a.amount) || 0), cur), hint: `${plural(live.length, "live request")}`, icon: FileText, tone: "bg-[#0A0082]/10 text-[#0A0082]" },
    { key: "pending", label: "Awaiting approval", value: formatMoney(sum(pending, (a) => Number(a.requestedAmount ?? a.amount) || 0), cur), hint: plural(pending.length, "request"), icon: Clock, tone: "bg-amber-50 text-amber-600" },
    { key: "received", label: "Received", value: formatMoney(sum(money, (m) => m.cash), cur), hint: carried > 0 ? `+ ${formatMoney(carried, cur)} brought forward` : `${plural(money.length, "advance")} disbursed`, icon: DollarSign, tone: "bg-indigo-50 text-indigo-600" },
    { key: "settled", label: "Settled", value: formatMoney(settled, cur), hint: held > 0 ? `${Math.round((settled / held) * 100)}% of what you held` : "Nothing held yet", icon: CheckCircle2, tone: "bg-emerald-50 text-emerald-600" },
    { key: "outstanding", label: "Outstanding", value: formatMoney(sum(owing, (a) => advanceMoney(a).outstanding), cur), hint: overdue > 0 ? `${overdue} overdue` : `${plural(owing.length, "advance")} to settle`, icon: AlertCircle, tone: overdue > 0 ? "bg-rose-50 text-rose-600" : "bg-orange-50 text-orange-600" },
    { key: "dueSoon", label: "Due in 7 days", value: formatMoney(sum(dueSoon, (a) => advanceMoney(a).outstanding), cur), hint: dueSoon.length ? plural(dueSoon.length, "advance") : "No dues this week", icon: Calendar, tone: "bg-sky-50 text-sky-600" },
  ];
}

function AdvanceMovementCell({ f, cur, loading, overdue, serverOutstanding }) {
  if (loading) return <span className="text-gray-300">…</span>;
  const lines = advanceMovementLines(f, serverOutstanding);
  if (!lines) return <span className="text-[11px] text-gray-400" title="Pending disbursement, so there are no transactions">—</span>;
  return (
    <div className="flex flex-col items-end gap-0.5" data-advance-movement>
      {lines.map((l) => (
        <span
          key={l.key}
          title={l.note}
          className={`text-[11px] leading-tight ${l.key === "remaining" || l.key === "owedToYou" ? "mt-0.5 border-t border-dashed border-gray-200 pt-0.5" : ""}`}
        >
          <span className="text-gray-500">{l.label} </span>
          <span className={`font-semibold ${l.key === "remaining" && overdue ? "text-rose-600" : l.tone}`}>{formatMoney(l.value, cur)}</span>
          {l.key === "remaining" && overdue && <span className="ml-1 text-[10px] font-semibold text-rose-600">overdue</span>}
        </span>
      ))}
    </div>
  );
}

export default function MyAdvancesPage() {
  const navigate = useNavigate();

  const [advances, setAdvances] = useState([]);
  const [loading, setLoading] = useState(true);
  // Column filters. Status starts at "Open", so closed and cancelled advances are hidden until asked for.
  const [searchParams] = useSearchParams();
  const focusAdvanceId = searchParams.get("advance");
  const [filterValues, setFilterValues] = useState(() =>
    focusAdvanceId
      // Opened for one advance (from My Expenses): show just that one, whatever its status.
      ? { ...initialAdvanceFilters(), status: "", search: focusAdvanceId }
      : initialAdvanceFilters()
  );
  const [currentPage, setCurrentPage] = useState(1);
  // Which row's detail panel is open (one at a time).
  const [expandedId, setExpandedId] = useState(null);
  const [sortBy, setSortBy] = useState("CREATED_DESC");

  // Modals state
  const [editingAdvance, setEditingAdvance] = useState(null); // Edit modal
  const [confirmModal, setConfirmModal] = useState({ open: false, title: "", message: "", action: null });
  const [submittingAction, setSubmittingAction] = useState(false);

  const breadcrumbs = [
    { label: "Expense Management", to: "/expense-management/dashboard" },
    { label: "Cash Advance", to: "/expense-management/cash-advance/my" },
    { label: "My Advances" },
  ];

  const fetchMyAdvances = async () => {
    setLoading(true);
    try {
      // Fetch my advances and expense reports concurrently
      let res, reportsRes;
      try {
        [res, reportsRes] = await Promise.all([
          cashAdvanceApi.getMyAdvances(),
          expenseReportService.getAll({ limit: 1000, page: 1 }).catch(() => ({ data: [] }))
        ]);
      } catch {
        [res, reportsRes] = await Promise.all([
          cashAdvanceApi.getAll(),
          expenseReportService.getAll({ limit: 1000, page: 1 }).catch(() => ({ data: [] }))
        ]);
      }
      const data = res.data?.data || res.data || [];
      const list = Array.isArray(data) ? data : data.content || data.items || [];

      const rawReports = reportsRes?.data?.data || reportsRes?.data || [];
      const reportsList = Array.isArray(rawReports)
        ? rawReports
        : rawReports.reports || rawReports.expenseReports || rawReports.content || rawReports.items || [];

      const enrichedAdvances = list.map((adv) => {
        const advIdStr = String(adv.advanceId || adv.id || adv.cashAdvanceId || "");
        const linkedReports = reportsList.filter((r) => {
          const reportAdvId = String(r.cashAdvanceId || r.advanceId || "");
          return reportAdvId && reportAdvId === advIdStr;
        });

        const verifiedExpSum = linkedReports
          .filter((r) => {
            const statusUpper = (r.status || "").toUpperCase();
            return [
              "APPROVED",
              "EXPENSE_VERIFIED",
              "EXPENSE VERIFIED",
              "VERIFIED",
              "SETTLED",
              "CLOSED",
            ].includes(statusUpper);
          })
          .reduce((sum, r) => {
            const amt = Number(r.totalAmount ?? r.amount ?? r.totalApprovedAmount ?? r.approvedAmount ?? r.verifiedAmount ?? 0);
            return sum + amt;
          }, 0);

        const verifiedExpenseAmount =
          adv.verifiedExpenseAmount != null && Number(adv.verifiedExpenseAmount) > 0
            ? Number(adv.verifiedExpenseAmount)
            : adv.expenseAmount != null && Number(adv.expenseAmount) > 0
            ? Number(adv.expenseAmount)
            : adv.totalExpenses != null && Number(adv.totalExpenses) > 0
            ? Number(adv.totalExpenses)
            : verifiedExpSum;

        const advAmt = Number(adv.amount) || 0;
        const authoritativeOutstanding =
          adv.outstandingBalance ?? adv.outstanding_balance ?? adv.balance;
        const owedNow = OWED_STATUSES.includes((adv.status || "").toUpperCase());
        const outstandingBalance = !owedNow
          ? 0
          : authoritativeOutstanding != null
            ? Math.max(0, Number(authoritativeOutstanding) || 0)
            : Math.max(0, advAmt - verifiedExpenseAmount);

        return {
          ...adv,
          verifiedExpenseAmount,
          outstandingBalance,
          linkedExpenseReport: linkedReports[0] || adv.linkedExpenseReport || null,
          linkedExpenseReports: linkedReports,
        };
      });

      setAdvances(enrichedAdvances);
    } catch (err) {
      console.error("Failed to fetch cash advances:", err);
      showStatusToast("Failed to load cash advances", "error");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchMyAdvances();
  }, []);

  // Filtered Advances
  // Filter definitions take their select options from the advances the user actually has.
  const filterDefs = useMemo(() => advanceFilters(advances), [advances]);
  const filteredAdvances = useMemo(
    () => applyTableFilters(advances, filterDefs, filterValues),
    [advances, filterDefs, filterValues]
  );

  const sortedAdvances = useMemo(
    () => [...filteredAdvances].sort(SORTERS[sortBy] || SORTERS.CREATED_DESC),
    [filteredAdvances, sortBy]
  );

  const totalPages = Math.max(1, Math.ceil(sortedAdvances.length / PAGE_SIZE));
  const safeCurrentPage = Math.min(currentPage, totalPages);
  const pagedAdvances = useMemo(
    () => sortedAdvances.slice((safeCurrentPage - 1) * PAGE_SIZE, safeCurrentPage * PAGE_SIZE),
    [sortedAdvances, safeCurrentPage]
  );
  // Money figures for the rows on this page, from the server (expenses added, salary deducted). See settlementFigures.js.
  const { figuresOf, isLoaded } = useAdvanceFigures(pagedAdvances);

  // Go back to page 1 whenever a filter changes
  useEffect(() => {
    setCurrentPage(1);
  }, [filterValues, sortBy]);

  // KPI cards: the same filtered advances the table shows.
  const kpiCards = useMemo(() => advanceKpiCards(filteredAdvances), [filteredAdvances]);

  // Handle Actions
  const handleSubmit = (advance) => {
    const advanceId = advance.advanceId || advance.id;
    setConfirmModal({
      open: true,
      title: "Submit Cash Advance",
      message: `Are you sure you want to submit request "${advance.title || advanceId}" for approval?`,
      action: async () => {
        setSubmittingAction(true);
        try {
          await cashAdvanceApi.submit(advanceId);
          showStatusToast("Cash advance submitted for approval!", "success");
          fetchMyAdvances();
        } catch (err) {
          showStatusToast(err.response?.data?.message || "Failed to submit cash advance", "error");
        } finally {
          setSubmittingAction(false);
          setConfirmModal({ open: false, title: "", message: "", action: null });
        }
      },
    });
  };

  const handleDelete = (advance) => {
    const advanceId = advance.advanceId || advance.id;
    setConfirmModal({
      open: true,
      title: "Delete Cash Advance Draft",
      message: `Are you sure you want to delete draft "${advance.title || advanceId}"? This action cannot be undone.`,
      action: async () => {
        setSubmittingAction(true);
        try {
          await cashAdvanceApi.delete(advanceId);
          showStatusToast("Cash advance draft deleted successfully.", "success");
          fetchMyAdvances();
        } catch (err) {
          showStatusToast(err.response?.data?.message || "Failed to delete cash advance", "error");
        } finally {
          setSubmittingAction(false);
          setConfirmModal({ open: false, title: "", message: "", action: null });
        }
      },
    });
  };

  const handleCancel = (advance) => {
    const advanceId = advance.advanceId || advance.id;
    setConfirmModal({
      open: true,
      title: "Cancel Cash Advance Request",
      message: `Are you sure you want to cancel cash advance request "${advance.title || advanceId}"?`,
      action: async () => {
        setSubmittingAction(true);
        try {
          await cashAdvanceApi.cancel(advanceId);
          showStatusToast("Cash advance request cancelled.", "success");
          fetchMyAdvances();
        } catch (err) {
          showStatusToast(err.response?.data?.message || "Failed to cancel cash advance", "error");
        } finally {
          setSubmittingAction(false);
          setConfirmModal({ open: false, title: "", message: "", action: null });
        }
      },
    });
  };

  const handleUpdateEdit = async (e) => {
    e.preventDefault();
    if (!editingAdvance) return;
    const advanceId = editingAdvance.advanceId || editingAdvance.id;
    // Same amount and date rules as the request form, so a draft can't be saved in a state it couldn't be created in.
    const amount = Number(editingAdvance.amount);
    if (!(amount > 0) || amount % ADVANCE_ROUND_BLOCK !== 0) {
      showStatusToast(`The advance amount must be a positive multiple of ${ADVANCE_ROUND_BLOCK}.`, "error");
      return;
    }
    const neededBy = (editingAdvance.neededByDate || "").split("T")[0];
    const settlementDue = (editingAdvance.settlementDueDate || "").split("T")[0];
    if (neededBy && settlementDue && settlementDue < neededBy) {
      showStatusToast(`Needed by date cannot be after the settlement expected date (${settlementDue}).`, "error");
      return;
    }
    setSubmittingAction(true);
    try {
      await cashAdvanceApi.update(advanceId, editingAdvance);
      showStatusToast("Cash advance updated successfully!", "success");
      setEditingAdvance(null);
      fetchMyAdvances();
    } catch (err) {
      showStatusToast(err.response?.data?.message || "Failed to update cash advance", "error");
    } finally {
      setSubmittingAction(false);
    }
  };

  return (
    <div className="space-y-4 p-4 sm:p-6">
      <Breadcrumb items={breadcrumbs} />

      {/* Page Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#0a174e]">My Advances</h1>
          <p className="mt-1 text-sm text-gray-500">Track your cash advance requests and manage drafts.</p>
        </div>

        <div className="flex items-center gap-2">
          <SelectControl
            ariaLabel="Sort advances"
            icon={ArrowUpDown}
            value={sortBy}
            onChange={setSortBy}
            options={SORT_OPTIONS}
            className="sm:w-52"
          />
          <button
            onClick={fetchMyAdvances}
            title="Refresh list"
            aria-label="Refresh list"
            className="flex h-10 w-10 items-center justify-center rounded-lg border border-gray-200 bg-white text-gray-500 shadow-sm transition hover:border-[#0a0082]/30 hover:text-[#0a0082]"
          >
            <RefreshCw size={16} className={loading ? "animate-spin" : ""} />
          </button>

          <Button
            variant="primary"
            onClick={() => navigate("/expense-management/cash-advance/request")}
            className="h-10 text-sm"
          >
            <Plus className="mr-1.5 h-4 w-4" /> Request Advance
          </Button>
        </div>
      </div>

      <KpiCards cards={kpiCards} />

      <TableFilterBar
        filters={filterDefs}
        values={filterValues}
        onChange={setFilterValues}
        onReset={() => setFilterValues(initialAdvanceFilters())}
        resultCount={filteredAdvances.length}
        totalCount={advances.length}
        noun="advances"
      />

      {/* Table card with the filter toolbar on top */}
      <div className="rounded-xl border border-gray-200 bg-white shadow-sm overflow-hidden">
        {loading ? (
          <div className="p-12 flex flex-col items-center justify-center text-gray-500">
            <LoadingSpinner size="lg" className="mb-2" />
            <p className="text-xs">Loading your cash advances...</p>
          </div>
        ) : filteredAdvances.length === 0 ? (
          <div className="p-12 text-center text-gray-500">
            <DollarSign className="mx-auto h-10 w-10 text-gray-300 mb-2" />
            <p className="text-sm font-semibold text-gray-700">No cash advances found</p>
            <p className="text-xs text-gray-400 mt-1">
              {advances.length > 0
                ? "Try adjusting or clearing the filters."
                : "You haven't requested any cash advances yet."}
            </p>
            {advances.length === 0 && (
              <Button
                variant="primary"
                onClick={() => navigate("/expense-management/cash-advance/request")}
                className="mt-4 text-xs bg-blue-600 hover:bg-blue-700 text-white inline-flex items-center"
              >
                <Plus className="mr-1.5 h-3.5 w-3.5" /> Request Cash Advance Now
              </Button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[68rem] text-left text-xs text-gray-700">
              <thead className="bg-gradient-to-r from-blue-900 to-indigo-900 text-[11px] font-semibold uppercase tracking-wider text-white [&_th]:whitespace-nowrap">
                <tr>
                  <th className="w-10 py-3 pl-4 pr-0" aria-label="Expand" />
                  <th className="py-3 px-3">Advance</th>
                  <th className="py-3 px-3">Cost center</th>
                  <th className="py-3 px-3">Trip dates</th>
                  <th className="py-3 px-3">Settle by</th>
                  <th className="py-3 px-3 text-right" title="Approved amount, or the requested amount until it is approved">Amount</th>
                  <th className="py-3 px-3 text-right" title="Disbursed amount still to be accounted for">Outstanding</th>
                  <th className="py-3 px-3">Status</th>
                  <th className="py-3 px-3 text-center">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {pagedAdvances.map((adv) => {
                  const advId = adv.advanceId || adv.id || "N/A";
                  const statusUpper = (adv.status || "").toUpperCase();
                  const isDraft = statusUpper === "DRAFT";
                  const isSubmitted = ["SUBMITTED", "PENDING", "PENDING_APPROVAL"].includes(statusUpper);
                  const f = figuresOf(adv);
                  const cur = adv.currencyCode || "INR";
                  const loading = !isLoaded(adv);

                  const amountLabel = f.approvedKnown ? "Approved" : "Requested";
                  // A Carry Forward request covers new cash + the carried-forward balance. Show the total, and how it is made.
                  const cf = carryForwardRequest(adv);
                  // A draft is left out of the live totals (requested = 0), but its own row still shows what it asks for.
                  const draftAmount = Number(adv.requestedAmount ?? adv.amount) || 0;
                  const shownAmount = cf && !f.approvedKnown ? cf.total : f.approvedKnown ? f.approved : isDraft ? draftAmount : f.requested;

                  const isExpanded = expandedId === advId;
                  const overdue = isOverdue(adv);
                  const toggle = () => setExpandedId(isExpanded ? null : advId);
                  const canCancel = isDraft || isSubmitted;
                  const canAddExpenses = canSubmitLinkedExpenses(adv);
                  const addReason = canAddExpenses
                    ? activeLinkedReport(adv, f.reports) ? "Add expenses to the linked expense report" : "Add expenses for this advance"
                    : !f.paidOut
                      ? "Available once the advance is disbursed"
                      : "Nothing left to account for on this advance";
                  const settleBy = getSettlementDueDate(adv);

                  return (
                    <React.Fragment key={advId}>
                    <tr
                      onClick={toggle}
                      className={`cursor-pointer transition ${isExpanded ? "bg-[#F8F9FE]" : "hover:bg-gray-50/80"}`}
                    >
                      <td className="py-3 pl-4 pr-0 align-middle">
                        <button
                          type="button"
                          onClick={(e) => { e.stopPropagation(); toggle(); }}
                          aria-expanded={isExpanded}
                          aria-label={isExpanded ? "Hide details" : "Show details"}
                          className="flex h-6 w-6 items-center justify-center rounded text-gray-400 transition hover:bg-gray-100 hover:text-[#0a0082]"
                        >
                          <ChevronRight size={16} className={`transition-transform ${isExpanded ? "rotate-90 text-[#0a0082]" : ""}`} />
                        </button>
                      </td>
                      <td className="max-w-[16rem] py-3 px-3">
                        <p className="truncate text-[13px] font-semibold text-gray-900" title={adv.title || undefined}>{adv.title || "Cash Advance"}</p>
                        <p className="mt-0.5 font-mono text-[10.5px] text-gray-400" title={String(advId)}>{shortAdvanceId(advId)}</p>
                      </td>
                      <td className="max-w-[10rem] py-3 px-3">
                        <span className="block truncate text-xs text-gray-700" title={getCostCenterValue(adv) || undefined}>{getCostCenterValue(adv) || "—"}</span>
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap text-xs text-gray-700">{formatTripDates(adv)}</td>
                      <td className="py-3 px-3 whitespace-nowrap text-xs">
                        <span className={overdue ? "font-semibold text-rose-600" : "text-gray-700"}>{settleBy ? formatDate(settleBy) : "—"}</span>
                        {overdue && <p className="mt-0.5 text-[10px] font-medium text-rose-600">{getAgingDays(adv)} day(s) overdue</p>}
                      </td>
                      <td className="py-3 px-3 text-right whitespace-nowrap tabular-nums">
                        <p className="text-[13px] font-semibold text-gray-900">{formatMoney(shownAmount, cur)}</p>
                        <p className="mt-0.5 text-[11px] text-gray-400">{amountLabel}</p>
                      </td>
                      <td className="py-3 px-3 text-right whitespace-nowrap tabular-nums">
                        {loading ? (
                          <span className="text-gray-300">…</span>
                        ) : !f.paidOut ? (
                          <span className="text-[11px] text-gray-400" title="Nothing is outstanding until the advance is disbursed">Not disbursed</span>
                        ) : (
                          <p className={`text-[13px] font-semibold ${overdue ? "text-rose-600" : f.outstanding > 0 ? "text-amber-600" : "text-gray-400"}`}>
                            {formatMoney(f.outstanding, cur)}
                          </p>
                        )}
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        {overdue ? getStatusBadge("OVERDUE") : getStatusBadge(adv.status)}
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                        <div className="flex items-center justify-center gap-0.5">
                          <RowIconAction
                            icon={Eye}
                            label="View details"
                            tone="text-gray-600 hover:bg-gray-100 hover:text-gray-900"
                            onClick={() => navigate(`/expense-management/cash-advance/${adv.advanceId || adv.id}`)}
                          />
                          <RowIconAction
                            icon={Receipt}
                            label={addReason}
                            disabled={!canAddExpenses}
                            tone="text-indigo-600 hover:bg-indigo-50 hover:text-indigo-800"
                            onClick={() => navigate(linkedExpensesPath(adv, f.reports))}
                          />
                          <RowIconAction
                            icon={Send}
                            label={isDraft ? "Submit for approval" : "Only a draft can be submitted"}
                            disabled={!isDraft}
                            tone="text-emerald-600 hover:bg-emerald-50 hover:text-emerald-800"
                            onClick={() => handleSubmit(adv)}
                          />
                          <RowIconAction
                            icon={Edit2}
                            label={isDraft ? "Edit draft" : "Only a draft can be edited"}
                            disabled={!isDraft}
                            tone="text-blue-600 hover:bg-blue-50 hover:text-blue-800"
                            onClick={() => setEditingAdvance(adv)}
                          />
                          <RowIconAction
                            icon={Trash2}
                            label={isDraft ? "Delete draft" : "Only a draft can be deleted"}
                            disabled={!isDraft}
                            tone="text-red-600 hover:bg-red-50 hover:text-red-800"
                            onClick={() => handleDelete(adv)}
                          />
                          <RowIconAction
                            icon={XCircle}
                            label={canCancel ? "Cancel request" : "Only a draft or a request awaiting approval can be cancelled"}
                            disabled={!canCancel}
                            tone="text-slate-500 hover:bg-rose-50 hover:text-rose-600"
                            onClick={() => handleCancel(adv)}
                          />
                        </div>
                      </td>
                    </tr>
                    {isExpanded && (
                      <tr className="bg-[#F8F9FE]">
                        <td />
                        <td colSpan={8} className="px-4 pb-4 pt-0">
                          <div className="grid grid-cols-2 gap-x-6 gap-y-3 rounded-lg border border-gray-200 bg-white p-4 sm:grid-cols-3 lg:grid-cols-4">
                            {/* Where the money went, as steps, above the details */}
                            <div className="col-span-full border-b border-gray-100 pb-3" data-advance-detail-tracker>
                              <p className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-gray-400">Where the money went</p>
                              {["DRAFT", "REJECTED", "CANCELLED"].includes(statusUpper) ? (
                                <p className="text-xs text-slate-500">
                                  {statusUpper === "DRAFT"
                                    ? `Draft for ${formatMoney(Number(adv.requestedAmount ?? adv.amount) || 0, cur)}, not submitted yet, so no money has moved.`
                                    : `${statusUpper === "REJECTED" ? "Rejected" : "Cancelled"}: ${formatMoney(Number(adv.requestedAmount ?? adv.amount) || 0, cur)} was requested, nothing was disbursed.`}
                                </p>
                              ) : (
                                <AdvanceMoneyTracker withRequest figures={f} serverOutstanding={adv.outstandingBalance != null ? Number(adv.outstandingBalance) : undefined} currency={cur} loading={loading} />
                              )}
                              {/* The way to settle with bills, where the employee reads that money is still with them. */}
                              {canSubmitLinkedExpenses(adv) && (
                                <button
                                  type="button"
                                  data-add-line-items
                                  onClick={(e) => { e.stopPropagation(); navigate(linkedExpensesPath(adv, f.reports)); }}
                                  className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-[#0A0082] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#08006a]"
                                >
                                  <Receipt size={14} />
                                  {activeLinkedReport(adv, f.reports) ? "Add line items to the expense report" : "Add expenses for this advance"}
                                </button>
                              )}
                            </div>
                            {[
                              { label: "Advance ID", value: advId },
                              { label: "Cost Center", value: getCostCenterValue(adv) },
                              { label: "Currency", value: cur },
                              { label: "Needed By", value: formatDate(getNeededByDateValue(adv)) },
                              { label: "Trip Dates", value: formatTripDates(adv) },
                              { label: "Settlement Due", value: formatDate(getSettlementDueDate(adv)), tone: overdue ? "text-rose-600" : "" },
                              // The money (requested, approved, paid out, carried in, used, remaining) is in the steps above.
                              cf && cf.carry > 0 && !cf.moved && {
                                label: "Carry Forward",
                                value: `${formatMoney(cf.carry, cur)} credited on approval`,
                                tone: "text-violet-700",
                              },
                            ]
                              .filter(Boolean)
                              .map(({ label, value, tone }) => (
                                <div key={label} className="min-w-0">
                                  <p className="text-[10px] font-semibold uppercase tracking-wider text-gray-400">{label}</p>
                                  <p className={`mt-0.5 text-xs font-medium text-gray-800 break-words tabular-nums ${tone || ""}`}>{value}</p>
                                </div>
                              ))}
                            {adv.purpose && (
                              <div className="col-span-full border-t border-gray-100 pt-3">
                                <p className="text-[10px] font-semibold uppercase tracking-wider text-gray-400">Purpose</p>
                                <p className="mt-0.5 text-xs text-gray-700 whitespace-pre-line">{adv.purpose}</p>
                              </div>
                            )}
                          </div>
                        </td>
                      </tr>
                    )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
            <Pagination
              currentPage={safeCurrentPage}
              totalPages={totalPages}
              onPrevious={() => setCurrentPage(Math.max(1, safeCurrentPage - 1))}
              onNext={() => setCurrentPage(Math.min(totalPages, safeCurrentPage + 1))}
              className="border-t border-gray-100"
            />
          </div>
        )}
      </div>

      {/* Edit Draft Modal */}
      {editingAdvance && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-md overflow-hidden animate-in fade-in zoom-in-95">
            <div className="flex items-center justify-between p-4 border-b border-gray-100 bg-gray-50">
              <h3 className="font-bold text-gray-900 text-sm">Edit Cash Advance Draft</h3>
              <button
                onClick={() => setEditingAdvance(null)}
                className="text-gray-400 hover:text-gray-600 p-1 rounded-md"
              >
                <XCircle size={18} />
              </button>
            </div>

            <form onSubmit={handleUpdateEdit} className="p-5 space-y-4">
              <FormInput
                label="Title"
                name="title"
                value={editingAdvance.title || ""}
                onChange={(e) => setEditingAdvance({ ...editingAdvance, title: e.target.value })}
                required
              />

              <FormInput
                label="Amount"
                name="amount"
                type="number"
                min={ADVANCE_ROUND_BLOCK}
                step={ADVANCE_ROUND_BLOCK}
                value={editingAdvance.amount || ""}
                onChange={(e) => setEditingAdvance({ ...editingAdvance, amount: e.target.value })}
                required
              />

              <FormTextArea
                label="Purpose"
                name="purpose"
                value={editingAdvance.purpose || ""}
                onChange={(e) => setEditingAdvance({ ...editingAdvance, purpose: e.target.value })}
                rows={3}
                required
              />

              <FormInput
                label="Needed By Date"
                name="neededByDate"
                type="date"
                value={editingAdvance.neededByDate ? editingAdvance.neededByDate.split("T")[0] : ""}
                onChange={(e) => setEditingAdvance({ ...editingAdvance, neededByDate: e.target.value })}
              />

              <div className="flex justify-end gap-2 pt-3 border-t border-gray-100">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setEditingAdvance(null)}
                  className="text-xs"
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  variant="primary"
                  disabled={submittingAction}
                  className="text-xs bg-blue-600 hover:bg-blue-700 text-white"
                >
                  {submittingAction ? <LoadingSpinner size="sm" className="mr-1.5" /> : "Save Changes"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Confirmation Modal */}
      <ConfirmationModal
        isOpen={confirmModal.open}
        onClose={() => setConfirmModal({ open: false, title: "", message: "", action: null })}
        onConfirm={confirmModal.action}
        title={confirmModal.title}
        message={confirmModal.message}
        isLoading={submittingAction}
      />
    </div>
  );
}

import React, { useState, useEffect, useMemo, useRef } from "react";
import { createPortal } from "react-dom";
import CashAdvanceApprovalPanel from "@/pages/expense-management/pages/cash-advance/components/CashAdvanceApprovalPanel";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, XCircle, Eye, DollarSign, Calendar, Send, AlertCircle, ChevronRight, MessageSquareWarning, CreditCard } from "lucide-react";
import { ApprovalStatusBadge, cashStatusKey } from "@/pages/expense-management/approval-engine/components/approvalStatus";
import Button from "@/components/Button/Button";
import LoadingSpinner from "@/components/LoadingSpinner";
import { showStatusToast } from "@/components/toastfy/toast";
import { cashAdvanceApi } from "@/pages/expense-management/api/cashAdvanceApi";
import { corporateCardApi, errorMessage as cardErrorMessage, formatCardDate, formatCardMoney, MANAGER_CARD_REQUESTS_KEY, managerCardRequestsQuery } from "@/pages/expense-management/api/corporateCardApi";
import { lookupService } from "@/pages/expense-management/api/expenseReportsApi";
import { useAuth } from "@/contexts/AuthContext";
import EmployeeLabel from "@/pages/expense-management/approval-engine/components/EmployeeLabel";
import RowActionButton, { RowActions } from "@/pages/expense-management/approval-engine/components/RowActionButton";
import { WithHint } from "@/pages/expense-management/approval-engine/components/ReportMoneyCells";
import SplitHint from "@/pages/expense-management/components/common/SplitHint";
import { formatTripDates } from "@/pages/expense-management/pages/cash-advance/cashAdvanceDisplay";
import { carryForwardRequest } from "@/pages/expense-management/pages/cash-advance/carryForwardRequest";
import { useApprovalWebSocket } from "@/pages/expense-management/approval-engine/websocket/ApprovalWebSocketProvider";
import CardRequestDecisionModal from "@/pages/expense-management/approval-engine/components/CardRequestDecisionModal";

const EMPTY_LIST = [];
const EMPTY_MAP = new Map();

/** Root key of every /my-approvals cash advance query; invalidate it to reload the lists and the page cards. */
export const CASH_ADVANCE_APPROVALS_KEY = ["cashAdvanceMyApprovals"];

/** Pending is the server's default (everything awaiting this user); Approved/Rejected ask for that status. */
export const tabToCashStatus = (tab) => (tab === "approved" ? "APPROVED" : tab === "rejected" ? "REJECTED" : undefined);

/**
 * Cash advances on /my-approvals for one status, as { list, total }. Used by both the list and the Approvals page
 * cards, so each status is fetched once. The server builds the whole list whatever the page size, so asking for one
 * row for a count saved nothing.
 */
export const cashAdvanceApprovalsQuery = (status) => ({
  queryKey: [...CASH_ADVANCE_APPROVALS_KEY, status ?? "PENDING"],
  queryFn: async () => {
    const res = await cashAdvanceApi.getMyApprovals({ status, size: 100 });
    const data = res.data?.data || res.data || [];
    const list = Array.isArray(data) ? data : data.content || data.items || [];
    return { list, total: Array.isArray(data) ? list.length : data.totalElements ?? list.length };
  },
  staleTime: 30_000,
  refetchInterval: 60_000,
});

const ACTIVE_COST_CENTERS_QUERY = {
  queryKey: ["activeCostCentersMap"],
  queryFn: async () => {
    const list = await lookupService.getActiveCostCenters();
    const map = new Map();
    (Array.isArray(list) ? list : []).forEach((cc) => {
      const id = cc.costCenterId || cc.id || cc.uuid;
      if (id) map.set(String(id), cc);
    });
    return map;
  },
  staleTime: 5 * 60_000,
};

const formatMoney = (amount, currencyCode = "INR") => {
  const num = Number(amount) || 0;
  return `${currencyCode} ${num.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
};

const formatAdvanceNumber = (adv) => {
  if (!adv) return "ADV-—";
  const raw = adv.advanceNumber || adv.reportNumber || adv.referenceNumber || adv.advance_number || adv.reference_number;
  if (raw && typeof raw === "string" && raw.toUpperCase().startsWith("ADV-")) {
    return raw.toUpperCase();
  }
  const idVal = raw || adv.advanceId || adv.id || "";
  const str = String(idVal).toUpperCase();
  if (!str) return "ADV-—";
  return str.startsWith("ADV-") ? str : `ADV-${str}`;
};

// Only a real needed-by date (the server already falls back to the settlement due date). The creation date used to be
// shown here as "Needed by", which was wrong; it is now shown as "Requested on" instead.
const getNeededByDateValue = (adv) => (adv ? adv.neededByDate || adv.needed_by_date || adv.settlementDueDate || null : null);

const PENDING_STATUSES = [
  "SUBMITTED",
  "PENDING",
  "PENDING_APPROVAL",
  "PENDING_MANAGER_APPROVAL",
  "PENDING_COST_CENTER_APPROVAL",
  "PENDING_COST_CENTER",
  "PENDING_FINANCE_APPROVAL",
  "PENDING_FINANCE",
];

/**
 * Requested vs approved for one advance. Requested is what the employee asked for. Approved is the frozen
 * approvedAmount after Finance's final approval, or the manager's approved amount while later stages are pending.
 */
export const advanceAmounts = (adv) => {
  // Cash Advance + Carry Forward: the request covers new cash + the carried-forward balance. Before Finance's final
  // approval the carry-forward is not in `amount` yet, so it is added here; after, approvedAmount already includes it.
  const cf = carryForwardRequest(adv);
  const pendingCarry = cf && !cf.moved ? cf.carry : 0;
  const amount = (Number(adv?.amount) || 0) + pendingCarry;
  const requested = adv?.requestedAmount != null ? Number(adv.requestedAmount) + (cf ? cf.carry : 0) : amount;
  const status = String(adv?.status || "").toUpperCase();
  const treatment = String(adv?.managerTreatment || "").toUpperCase();
  let approved = null;
  let approvedLabel = null;
  if (adv?.approvedAmount != null) {
    approved = Number(adv.approvedAmount) + pendingCarry;
    approvedLabel = "Approved";
  } else if (status === "REJECTED") {
    approvedLabel = "Rejected";
  } else if (treatment && treatment !== "DEFERRED") {
    approved = amount;
    approvedLabel = "Approved by manager";
  }
  const paid = adv?.disbursedAmount != null ? Number(adv.disbursedAmount) : null;
  return {
    requested, approved, approvedLabel, cut: approved != null ? Math.max(requested - approved, 0) : 0, paid,
    carryForward: cf ? cf.carry : 0, carryForwardMoved: cf ? cf.moved : false,
  };
};

// Three table cells: Requested, Approved, Total. Each holds one figure, so the columns can be read down the table.
function AmountCells({ adv }) {
  const cur = adv.currencyCode || "INR";
  const { requested, approved, approvedLabel, cut, paid, carryForward, carryForwardMoved } = advanceAmounts(adv);
  const cell = "px-2.5 py-1.5 text-right align-middle whitespace-nowrap text-xs";
  return (
    <>
      <td
        className={cell}
        title={carryForward > 0
          ? `Cash Advance + Carry Forward: ${formatMoney(requested - carryForward, cur)} new cash + ${formatMoney(carryForward, cur)} carried forward${carryForwardMoved ? " (moved in)" : " (moves in on Finance's final approval)"}. Only the new cash is paid out.`
          : undefined}
      >
        <span className="font-semibold tabular-nums text-gray-900">{formatMoney(requested, cur)}</span>
        {carryForward > 0 && (
          // Two short lines: on one line this ran past the column into "Approved".
          <span className="mt-0.5 block text-[10px] leading-tight text-violet-700">
            <span className="block">incl. {formatMoney(carryForward, cur)}</span>
            <span className="block">carry forward</span>
          </span>
        )}
      </td>
      <td
        className={cell}
        // Who approved it is shown on hover, so the cell keeps to the amount and the cut.
        title={
          approved == null
            ? undefined
            : approvedLabel === "Approved by manager"
              ? `Approved by the manager. Waiting for Finance's final approval.${cut > 0 ? ` Requested ${formatMoney(requested, cur)}, cut by ${formatMoney(cut, cur)}.` : ""}`
              : `Final amount approved by Finance.${cut > 0 ? ` Requested ${formatMoney(requested, cur)}, cut by ${formatMoney(cut, cur)}.` : ""}`
        }
      >
        {approved != null ? (
          <span className="cursor-help">
            <span className={`block font-semibold tabular-nums ${cut > 0 ? "text-amber-700" : "text-emerald-700"}`}>{formatMoney(approved, cur)}</span>
            {/* Only a cut needs a second line; an amount approved in full says it by itself. */}
            {cut > 0 && <span className="block text-[10px] text-gray-500">Cut by {formatMoney(cut, cur)}</span>}
          </span>
        ) : (
          <span className={`text-[11px] ${approvedLabel === "Rejected" ? "text-rose-600" : "text-gray-400"}`}>
            {approvedLabel === "Rejected" ? "Rejected" : "Not yet"}
          </span>
        )}
      </td>
      <td className={cell}>
        {/* Total: the advance's whole amount, with the split (carried in, paid out, still to pay) behind the info icon,
            the same as the expense rows. */}
        {(() => {
          if (approvedLabel === "Rejected") return <WithHint><span className="text-[11px] text-gray-400">—</span></WithHint>;
          const total = approved ?? requested;
          const toPay = Math.max(Math.round((total - carryForward - (paid || 0)) * 100) / 100, 0);
          const parts = [
            carryForward > 0 && { key: "carried", label: "Carried forward in", amount: carryForward, dot: "advance" },
            paid != null && paid > 0 && { key: "paid", label: "Paid out", amount: paid, dot: "paid" },
            toPay > 0 && { key: "due", label: "Still to pay out", amount: toPay, dot: "due" },
          ].filter(Boolean);
          const hint = carryForward > 0 || paid != null ? <SplitHint parts={parts} label="Where the money goes" total={total} /> : null;
          return (
            <WithHint hint={hint}>
              <span className="font-semibold tabular-nums text-gray-900">{formatMoney(total, cur)}</span>
            </WithHint>
          );
        })()}
      </td>
    </>
  );
}

const formatDate = (dateValue) => {
  if (!dateValue) return "—";

  if (Array.isArray(dateValue)) {
    const [y, m, d] = dateValue;
    if (y && m) {
      const dt = new Date(y, m - 1, d || 1);
      return dt.toLocaleDateString("en-IN", { year: "numeric", month: "short", day: "2-digit" });
    }
  }

  if (typeof dateValue === "object" && dateValue !== null) {
    const y = dateValue.year;
    const m = dateValue.monthValue || dateValue.month;
    const d = dateValue.dayOfMonth || dateValue.day;
    if (y && m) {
      const dt = new Date(y, m - 1, d || 1);
      return dt.toLocaleDateString("en-IN", { year: "numeric", month: "short", day: "2-digit" });
    }
  }

  const d = new Date(dateValue);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("en-IN", { year: "numeric", month: "short", day: "2-digit" });
};

const getCostCenterValue = (adv, costCentersMap) => {
  if (!adv) return "—";

  if (typeof adv.costCenterName === "string" && adv.costCenterName.trim()) {
    return adv.costCenterName;
  }
  if (typeof adv.costCenterCode === "string" && adv.costCenterCode.trim()) {
    return adv.costCenterCode;
  }
  if (typeof adv.costCenter === "string" && adv.costCenter.trim()) {
    return adv.costCenter;
  }
  if (typeof adv.cost_center_name === "string" && adv.cost_center_name.trim()) {
    return adv.cost_center_name;
  }
  if (typeof adv.cost_center_code === "string" && adv.cost_center_code.trim()) {
    return adv.cost_center_code;
  }

  if (typeof adv.costCenter === "object" && adv.costCenter !== null) {
    const name = adv.costCenter.costCenterName || adv.costCenter.name || adv.costCenter.title || adv.costCenter.costCenterCode || adv.costCenter.code;
    if (name) return name;
  }

  if (typeof adv.cost_center === "object" && adv.cost_center !== null) {
    const name = adv.cost_center.costCenterName || adv.cost_center.name || adv.cost_center.title || adv.cost_center.code;
    if (name) return name;
  }

  const ccId = adv.costCenterId || adv.cost_center_id;
  if (ccId && costCentersMap?.has(String(ccId))) {
    const cc = costCentersMap.get(String(ccId));
    const name = cc?.costCenterName || cc?.name || cc?.costCenterCode || cc?.code;
    if (name) return name;
  }

  if (adv.departmentName) return adv.departmentName;
  if (typeof adv.department === "string") return adv.department;
  if (adv.department && adv.department.name) return adv.department.name;

  if (adv.projectName) return adv.projectName;
  if (typeof adv.project === "string") return adv.project;
  if (adv.project && adv.project.name) return adv.project.name;

  if (ccId) {
    return `CC-${ccId}`;
  }

  return "—";
};

const getStatusBadge = (status) => {
  const upper = (status || "").toUpperCase();
  switch (upper) {
    case "DRAFT":
      return (
        <span className="px-2.5 py-1 text-[11px] font-semibold rounded-full bg-gray-100 text-gray-700 border border-gray-300">
          DRAFT
        </span>
      );
    case "SUBMITTED":
    case "PENDING":
    case "PENDING_APPROVAL":
    case "PENDING_MANAGER_APPROVAL":
      return (
        <span className="px-2.5 py-1 text-[11px] font-semibold rounded-full bg-amber-50 text-amber-700 border border-amber-200">
          PENDING MANAGER
        </span>
      );
    case "PENDING_COST_CENTER_APPROVAL":
    case "PENDING_COST_CENTER":
      return (
        <span className="px-2.5 py-1 text-[11px] font-semibold rounded-full bg-purple-50 text-purple-700 border border-purple-200">
          PENDING COST CENTER
        </span>
      );
    case "PENDING_FINANCE_APPROVAL":
    case "PENDING_FINANCE":
      return (
        <span className="px-2.5 py-1 text-[11px] font-semibold rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200">
          PENDING FINANCE
        </span>
      );
    case "APPROVED":
      return (
        <span className="px-2.5 py-1 text-[11px] font-semibold rounded-full bg-blue-50 text-blue-700 border border-blue-200">
          APPROVED
        </span>
      );
    case "DISBURSED":
      return (
        <span className="px-2.5 py-1 text-[11px] font-semibold rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200">
          DISBURSED
        </span>
      );
    case "SETTLED":
      return (
        <span className="px-2.5 py-1 text-[11px] font-semibold rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
          SETTLED
        </span>
      );
    case "REJECTED":
      return (
        <span className="px-2.5 py-1 text-[11px] font-semibold rounded-full bg-rose-50 text-rose-700 border border-rose-200">
          REJECTED
        </span>
      );
    case "CANCELLED":
      return (
        <span className="px-2.5 py-1 text-[11px] font-semibold rounded-full bg-slate-100 text-slate-600 border border-slate-300">
          CANCELLED
        </span>
      );
    default:
      return (
        <span className="px-2.5 py-1 text-[11px] font-semibold rounded-full bg-gray-100 text-gray-600 border border-gray-200">
          {(upper || "PENDING").replace(/_/g, " ")}
        </span>
      );
  }
};

export const canApproveAdvance = (adv, user, hasRole) => {
  if (!adv) return false;

  const statusUpper = (adv.status || "").toUpperCase();

  // Non-actionable statuses must never show Approve/Reject
  const nonActionableStatuses = [
    "APPROVED",
    "REJECTED",
    "CANCELLED",
    "DISBURSED",
    "SETTLED",
    "CLOSED",
    "DRAFT"
  ];
  if (nonActionableStatuses.includes(statusUpper)) {
    return false;
  }

  // Manager roles approve at manager stage; Finance roles approve at finance stage. Employees (General)
  // and Admin are not approvers. The stage checks below decide which of the two applies to each advance.
  const isAuthorizedRole = hasRole
    ? hasRole([
        "Manager",
        "MANAGER",
        "Reporting_Manager",
        "Project_Manager",
        "Delivery_Manager",
        "Resource_Manager",
        "Finance",
        "FINANCE",
        "Finance_Executive",
        "FINANCE_EXECUTIVE",
      ])
    : false;

  if (!isAuthorizedRole) {
    return false;
  }

  // Employee cannot approve their own request
  if (user) {
    const userIds = [
      user.employeeId,
      user.employee_id,
      user.id,
      user.user_id,
      user.sub
    ]
      .filter(Boolean)
      .map((id) => String(id).toLowerCase());

    const requesterIds = [
      adv.employeeId,
      adv.employee_id,
      adv.userId,
      adv.createdById,
      adv.createdBy
    ]
      .filter(Boolean)
      .map((id) => String(id).toLowerCase());

    if (userIds.length > 0 && requesterIds.length > 0) {
      const isSelfRequest = userIds.some((uid) => requesterIds.includes(uid));
      if (isSelfRequest) {
        return false;
      }
    }
  }

  // Manager stage: only the assigned manager can approve or reject. Finance (and other roles,
  // including Admin) can still see the request, but Approve stays disabled until the manager has acted.
  const isManagerStage = ["SUBMITTED", "PENDING", "PENDING_APPROVAL", "PENDING_MANAGER_APPROVAL"].includes(statusUpper);
  if (isManagerStage) {
    const managerId = adv.managerId ? String(adv.managerId).toLowerCase() : null;
    const userIds = user
      ? [user.employeeId, user.employee_id, user.id, user.user_id, user.sub]
          .filter(Boolean)
          .map((id) => String(id).toLowerCase())
      : [];
    if (!managerId || !userIds.includes(managerId)) {
      return false;
    }
  }

  // Explicit backend boolean flag checks if provided (and explicitly true/false boolean)
  if (typeof adv.canApprove === "boolean") return adv.canApprove;
  if (typeof adv.actionable === "boolean") return adv.actionable;

  // Status must be one of the pending statuses
  const pendingStatuses = [
    "SUBMITTED",
    "PENDING",
    "PENDING_APPROVAL",
    "PENDING_MANAGER_APPROVAL",
    "PENDING_COST_CENTER_APPROVAL",
    "PENDING_COST_CENTER",
    "PENDING_FINANCE_APPROVAL",
    "PENDING_FINANCE"
  ];

  return pendingStatuses.includes(statusUpper);
};

/**
 * Cash advance approvals. `stage` decides which pending advances this list acts on:
 * "MANAGER" (the Approvals tab) shows advances waiting for the manager, "FINANCE" (the Finance tab)
 * shows advances waiting for Finance. Approved and rejected history is not split by stage.
 */
// `rowFilter` (optional): the Approvals page's column filters. Called with { employeeId, employeeName, costCenter, amount, date }.
// Statuses where the reporting manager decides. Later stages approve in the stage dialog.
export const MANAGER_STAGE = ["SUBMITTED", "PENDING", "PENDING_APPROVAL", "PENDING_MANAGER_APPROVAL"];
const FINANCE_STAGE = ["PENDING_FINANCE_APPROVAL", "PENDING_FINANCE"];

export default function CashAdvanceApprovalsList({ rowFilter = null, activeTab = "pending", searchTerm = "", amountFilter = "ALL", embedded = false, onRowCount, onDecided, windowStart = 0, windowEnd }) {
  const { user, hasRole } = useAuth();
  const ws = useApprovalWebSocket();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  // A cost-center or Finance stage approval, shown in its own dialog (see handleApprove).
  const [stageApproving, setStageApproving] = useState(null);

  // Approve Confirmation Modal
  const [approvingAdvance, setApprovingAdvance] = useState(null);
  const [approvalRemarks, setApprovalRemarks] = useState("");
  // Manager decision on the open request (full, reduced, set-off recommendation).
  const [decision, setDecision] = useState("FULL");
  const [reducedAmount, setReducedAmount] = useState("");
  const [setOffSourceId, setSetOffSourceId] = useState("");
  const [setOffAmount, setSetOffAmount] = useState("");
  // A company card asked for with this advance is decided in the same dialog (see cardRequestByAdvance).
  const [approveCard, setApproveCard] = useState(true);

  // Reject Modal
  const [rejectingAdvance, setRejectingAdvance] = useState(null);
  const [rejectionReason, setRejectionReason] = useState("");
  const [actionLoading, setActionLoading] = useState(false);

  // One cached cost center lookup shared by every list on the page (it used to be fetched once per list).
  const { data: costCentersMap = EMPTY_MAP } = useQuery(ACTIVE_COST_CENTERS_QUERY);

  // The backend already limits /my-approvals to the caller's roles and approval scope, so the
  // list shows whatever it returns (the same rows the card counts are based on). The query is shared
  // with the Approvals page cards, so the cards and the list cost one request per status, not two.
  const advancesQuery = useQuery(cashAdvanceApprovalsQuery(tabToCashStatus(activeTab)));
  const advances = advancesQuery.data?.list ?? EMPTY_LIST;

  // Approve / Reject chosen at the bottom of an advance's page (after checking it) come back here as
  // ?decide=<id>&action=approve|reject and open the same decision dialog, with all its checks.
  const [searchParams, setSearchParams] = useSearchParams();
  const decideId = searchParams.get("decide");
  const decideAction = searchParams.get("action");
  useEffect(() => {
    if (!decideId || !advances.length) return;
    const adv = advances.find((a) => String(a.advanceId || a.id) === decideId);
    if (!adv) return;
    if (decideAction === "reject") setRejectingAdvance(adv);
    else handleApprove(adv);
    const next = new URLSearchParams(searchParams);
    next.delete("decide");
    next.delete("action");
    setSearchParams(next, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [decideId, decideAction, advances]);
  const loading = advancesQuery.isPending;
  // A failed load (with nothing cached to show) is an error, not an empty queue.
  const loadFailed = advancesQuery.isError && !advancesQuery.data;
  const fetchAdvances = () => queryClient.invalidateQueries({ queryKey: CASH_ADVANCE_APPROVALS_KEY });

  // Company card requests asked for with an advance in this list are shown on the advance's row, not repeated as a
  // separate "Corporate card" row (CardRequestApprovals leaves out every advance the table shows). An advance
  // still waiting for the manager decides its card in the same dialog; on any other row the chip opens the card's own
  // decision (cardDeciding).
  const cardRequestsQuery = useQuery(managerCardRequestsQuery);
  const [cardDeciding, setCardDeciding] = useState(null);
  const cardRequestByAdvance = useMemo(() => {
    const map = new Map();
    (cardRequestsQuery.data || []).forEach((r) => {
      if (r.kind === "CASH_ADVANCE" && r.tripId) map.set(String(r.tripId), r);
    });
    return map;
  }, [cardRequestsQuery.data]);
  const cardRequestOnRow = (adv) => (adv ? cardRequestByAdvance.get(String(adv.advanceId || adv.id)) || null : null);
  // Decided together with the advance: only while the advance itself is waiting for the manager's decision.
  const cardRequestFor = (adv) =>
    activeTab === "pending" && MANAGER_STAGE.includes(String(adv?.status || "").toUpperCase()) ? cardRequestOnRow(adv) : null;

  // Keep the pending list current while the approver is on the page: reload on any approval queue
  // or notification push (the query also polls every minute in case a push is missed).
  useEffect(() => {
    if (!ws) return undefined;
    const refresh = () => queryClient.invalidateQueries({ queryKey: CASH_ADVANCE_APPROVALS_KEY });
    const unsubscribeQueue = ws.subscribe("queue-update", refresh);
    const unsubscribeNotification = ws.subscribe("notification", refresh);
    return () => {
      unsubscribeQueue();
      unsubscribeNotification();
    };
  }, [ws, queryClient]);

  const filteredAdvances = useMemo(() => {
    return advances.filter((adv) => {
      const statusUpper = (adv.status || "").toUpperCase();

      // Pending: only rows still awaiting a decision. Approved / Rejected: the server returns exactly what this user
      // decided, whatever stage the advance has reached since (e.g. still waiting for Finance), so nothing is dropped
      // here and the list matches the count on the card.
      const matchTab = activeTab === "pending" ? PENDING_STATUSES.includes(statusUpper) : true;

      let matchAmount = true;
      if (amountFilter !== "ALL") {
        const { cut, approved } = advanceAmounts(adv);
        matchAmount = amountFilter === "REDUCED" ? cut > 0 : amountFilter === "FULL" ? approved != null && cut === 0 : true;
      }

      const matchSearch =
        !searchTerm ||
        (adv.title || "").toLowerCase().includes(searchTerm.toLowerCase()) ||
        (adv.purpose || "").toLowerCase().includes(searchTerm.toLowerCase()) ||
        (adv.employeeId || adv.employee_id || "").toLowerCase().includes(searchTerm.toLowerCase()) ||
        (adv.employeeName || adv.employee_name || "").toLowerCase().includes(searchTerm.toLowerCase()) ||
        formatAdvanceNumber(adv).toLowerCase().includes(searchTerm.toLowerCase());

      // The backend already scopes /my-approvals to what this user is part of. Rows the user cannot act on yet
      // stay visible with disabled actions, as the card counts above do.
      const matchColumns = !rowFilter || rowFilter({
        employeeId: adv.employeeId || adv.employee_id, employeeName: adv.employeeName || adv.employee_name,
        costCenter: adv.costCenterName || adv.costCenterCode, amount: adv.approvedAmount ?? adv.requestedAmount ?? adv.amount,
        date: adv.submittedAt || adv.createdAt, status: cashStatusKey(adv.status),
      });

      return matchTab && matchAmount && matchSearch && matchColumns;
    });
  }, [advances, activeTab, searchTerm, amountFilter, rowFilter]);

  // Balance the approver sees before deciding: the employee's other open advances, loaded when the modal opens.
  const [approvalBalance, setApprovalBalance] = useState(null);
  useEffect(() => {
    if (!approvingAdvance) {
      setApprovalBalance(null);
      return undefined;
    }
    let cancelled = false;
    Promise.resolve()
      .then(() => cashAdvanceApi.approvalBalance(approvingAdvance.advanceId || approvingAdvance.id))
      .then((data) => {
        if (!cancelled) setApprovalBalance(data);
      })
      .catch(() => {
        if (!cancelled) setApprovalBalance({ error: true });
      });
    return () => {
      cancelled = true;
    };
  }, [approvingAdvance]);

  const handleApprove = (adv) => {
    // The decision dialog is the manager's (approve in full, lower, set off, defer). Once the manager has decided, the
    // cost-center owner and Finance approve in the stage dialog: the progress, the manager's decision and the payout.
    if (!MANAGER_STAGE.includes(String(adv.status || "").toUpperCase())) {
      setStageApproving(adv);
      return;
    }
    setApprovingAdvance(adv);
    setApprovalRemarks("");
    setDecision("FULL");
    setReducedAmount("");
    setSetOffSourceId("");
    setSetOffAmount("");
    setApproveCard(true);
  };

  // Client-side checks mirror the server. The server re-checks everything and is the source of truth.
  // Any amount with at most 2 decimals, the same rule as the request itself.
  const twoDecimals = (v) => /^\d+(\.\d{1,2})?$/.test(String(v ?? "").trim());
  const decisionError = () => {
    if (!approvingAdvance) return "No request selected.";
    const requested = Number(approvingAdvance.amount) || 0;
    const needsJustification = decision !== "FULL" || !!approvalBalance?.exceedsLimit;
    if (needsJustification && !approvalRemarks.trim()) {
      return approvalBalance?.exceedsLimit && decision === "FULL"
        ? "This takes the employee above the exposure limit. Enter a justification to approve."
        : "Enter a justification for this decision.";
    }
    if (decision === "REDUCED") {
      const amt = Number(reducedAmount);
      if (!(amt > 0)) return "Enter the reduced amount.";
      if (amt >= requested) return `A reduced amount must be less than the requested ${formatMoney(requested, approvingAdvance.currencyCode || "INR")}.`;
      if (!twoDecimals(reducedAmount)) return "Use at most 2 decimals.";
    }
    if (decision === "SET_OFF") {
      const source = (approvalBalance?.otherOpenAdvances || []).find((o) => o.advanceId === setOffSourceId);
      if (!source) return "Choose the earlier advance to set off.";
      const amt = Number(setOffAmount);
      if (!(amt > 0)) return "Enter the amount to set off.";
      if (amt > Number(source.outstandingBalance)) return "The set-off is more than that advance's outstanding balance.";
      if (amt > requested) return "The set-off cannot be more than the advance being approved.";
    }
    return null;
  };

  const submitDecision = async (decisionCode) => {
    const advanceId = approvingAdvance.advanceId || approvingAdvance.id;
    const body = { decision: decisionCode, justification: approvalRemarks.trim() || null };
    if (decisionCode === "APPROVE_REDUCED") body.approvedAmount = Number(reducedAmount);
    if (decisionCode === "SET_OFF") {
      body.setOffSourceAdvanceId = setOffSourceId;
      body.setOffAmount = Number(setOffAmount);
    }
    // Deferring leaves the card request waiting with the advance; any approval can approve the card with it.
    const cardRequest = decisionCode !== "DEFER" && approveCard ? cardRequestFor(approvingAdvance) : null;
    setActionLoading(true);
    try {
      await cashAdvanceApi.managerDecision(advanceId, body);
      const verb = { APPROVE_FULL: "approved", APPROVE_REDUCED: "approved at a reduced amount", SET_OFF: "approved with a set-off recommended", DEFER: "deferred" }[decisionCode];
      let cardNote = "";
      if (cardRequest) {
        try {
          await corporateCardApi.approveRequest(cardRequest.requestId, approvalRemarks.trim() || null);
          cardNote = " Company card approved; Finance will assign one.";
        } catch (cardErr) {
          // The advance decision stands. The card request stays in the approvals table to decide on its own.
          showStatusToast(cardErrorMessage(cardErr, "The company card request could not be approved. It stays in your approvals to decide on its own."), "error", 8000);
        }
      }
      queryClient.invalidateQueries({ queryKey: MANAGER_CARD_REQUESTS_KEY });
      showStatusToast(`Cash advance ${formatAdvanceNumber(approvingAdvance)} ${verb}.${cardNote}`, "success");
      setApprovingAdvance(null);
      setApprovalRemarks("");
      fetchAdvances();
      onDecided?.();
    } catch (err) {
      showStatusToast(err.response?.data?.message || "Could not record the decision", "error");
    } finally {
      setActionLoading(false);
    }
  };

  const handleConfirmApprove = async (e) => {
    e.preventDefault();
    const problem = decisionError();
    if (problem) {
      showStatusToast(problem, "error");
      return;
    }
    const code = { FULL: "APPROVE_FULL", REDUCED: "APPROVE_REDUCED", SET_OFF: "SET_OFF" }[decision];
    await submitDecision(code);
  };

  const handleDefer = async () => {
    if (!approvalRemarks.trim()) {
      showStatusToast("Give the reason for deferring this request.", "error");
      return;
    }
    await submitDecision("DEFER");
  };

  const handleConfirmReject = async (e) => {
    e.preventDefault();
    if (!rejectingAdvance) return;
    if (!rejectionReason.trim()) {
      showStatusToast("Rejection reason is mandatory when rejecting a request.", "error");
      return;
    }
    const advanceId = rejectingAdvance.advanceId || rejectingAdvance.id;
    setActionLoading(true);
    try {
      await cashAdvanceApi.reject(advanceId, rejectionReason.trim());
      showStatusToast(`Cash advance ${formatAdvanceNumber(rejectingAdvance)} rejected.`, "success");
      setRejectingAdvance(null);
      setRejectionReason("");
      fetchAdvances();
      // A rejected advance closes its trip, so the server drops any card request made with it.
      queryClient.invalidateQueries({ queryKey: MANAGER_CARD_REQUESTS_KEY });
      onDecided?.();
    } catch (err) {
      showStatusToast(err.response?.data?.message || "Failed to reject cash advance", "error");
    } finally {
      setActionLoading(false);
    }
  };

  // Only the advances inside this page's window; the parent counts every row across both lists.
  const windowAdvances = windowEnd === undefined ? filteredAdvances : filteredAdvances.slice(windowStart, windowEnd);
  const rowNodes = windowAdvances.map((adv) => {
                  const advId = adv.advanceId || adv.id;
                  const isActionable = canApproveAdvance(adv, user, hasRole);
                  // Show the buttons on every awaiting-approval row; disable them when this user can't act yet
                  // Approve/Reject only on the Pending tab: on Approved, a row still waiting for Finance is already decided by this user.
                  const showActions =
                    activeTab === "pending" && (isActionable || PENDING_STATUSES.includes((adv.status || "").toUpperCase()));
                  const neededBy = getNeededByDateValue(adv);
                  const empId = adv.employeeId || adv.employee_id || adv.userId || adv.createdById || adv.createdBy;
                  const cardRequest = cardRequestOnRow(adv);
                  const cardWithAdvance = !!cardRequestFor(adv);

                  return (
                    <tr key={advId} className="hover:bg-gray-50/80 transition">
                      <td className="px-2.5 py-1.5 text-left">
                        <span className="inline-flex items-center whitespace-nowrap rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">Cash advance</span>
                      </td>
                      <td className="px-2.5 py-1.5 text-left text-xs font-medium text-gray-900 whitespace-nowrap">
                        <EmployeeLabel employeeId={empId} />
                      </td>
                      <td className="px-2.5 py-1.5 text-left max-w-[220px]">
                        <p className="font-semibold text-gray-900 truncate text-xs">{adv.title || "Cash Advance"}</p>
                        {adv.requestType === "CORPORATE_CARD" && (
                          <span className="mt-1 mr-1 inline-flex items-center rounded-full bg-violet-50 px-2 py-0.5 text-[10.5px] font-semibold text-violet-700 ring-1 ring-inset ring-violet-600/20">
                            Corporate card request
                          </span>
                        )}
                        <p className="text-[11px] text-gray-500 truncate mt-0.5">
                          {neededBy ? `Needed by ${formatDate(neededBy)}` : `Requested on ${formatDate(adv.createdAt)}`}
                        </p>
                        {cardRequest && cardWithAdvance && (
                          <span
                            data-card-request-chip
                            title="A company card was asked for with this advance. You decide it when you approve the advance."
                            className="mt-1 inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-semibold text-indigo-700 ring-1 ring-inset ring-indigo-600/20"
                          >
                            <CreditCard size={11} aria-hidden="true" /> Company card requested
                            {cardRequest.amountNeeded != null && <> · {formatCardMoney(cardRequest.amountNeeded)}</>}
                          </span>
                        )}
                        {cardRequest && !cardWithAdvance && (
                          <button
                            type="button"
                            data-card-request-chip
                            onClick={() => setCardDeciding(cardRequest)}
                            title="A company card was asked for this trip and is waiting for you. Click to approve or reject it."
                            className="mt-1 inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-800 ring-1 ring-inset ring-amber-600/30 transition hover:bg-amber-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-500"
                          >
                            <CreditCard size={11} aria-hidden="true" /> Company card waiting · Decide
                          </button>
                        )}
                      </td>
                      <td className="px-2.5 py-1.5 text-left text-xs text-gray-600 truncate">{getCostCenterValue(adv, costCentersMap)}</td>
                      <td className="px-2.5 py-1.5 text-left whitespace-nowrap">
                        <ApprovalStatusBadge statusKey={cashStatusKey(adv.status)} />
                      </td>
                      <AmountCells adv={adv} />
                      <td className="px-2.5 py-1.5 text-right whitespace-nowrap">
                        <RowActions>
                          <RowActionButton
                            tone="view"
                            icon={Eye}
                            label="View details"
                            onClick={() => navigate(`/expense-management/approvals/cash-advance/${adv.advanceId || adv.id}`)}
                          />
                          {/* Every row shows the same actions; one that does not apply is disabled and says why. */}
                          <RowActionButton
                            tone="approve"
                            icon={CheckCircle2}
                            label={`Approve ${adv.title || "cash advance"}`}
                            title={!showActions ? "Already decided" : isActionable ? "Approve" : "Not yet your turn to approve"}
                            disabled={actionLoading || !showActions || !isActionable}
                            onClick={() => navigate(`/expense-management/approvals/cash-advance/${advId}`)}
                          />
                          <RowActionButton
                            tone="clarify"
                            icon={MessageSquareWarning}
                            label="Send back"
                            title="Cash advances are approved or rejected; give the reason when rejecting"
                            disabled
                          />
                          <RowActionButton
                            tone="reject"
                            icon={XCircle}
                            label={`Reject ${adv.title || "cash advance"}`}
                            title={!showActions ? "Already decided" : isActionable ? "Reject" : "Not yet your turn to reject"}
                            disabled={actionLoading || !showActions || !isActionable}
                            onClick={() => navigate(`/expense-management/approvals/cash-advance/${advId}`)}
                          />
                        </RowActions>
                      </td>
                    </tr>
                  );
                });

  const modals = createPortal(
    <>
      {/* Approve / decision modal */}
      {approvingAdvance && (() => {
        // The request's own currency labels its amounts. Other advances carry their own (see heldByCurrency).
        const cur = approvingAdvance.currencyCode || approvalBalance?.currencyCode || "INR";
        const money = (v) => formatMoney(Number(v) || 0, cur);
        // One line of the ledger: sign (+, −, =) in its own column so every figure lines up and the sum reads top to bottom.
        const Row = ({ sign, label, help, value, strong, tone, valueTone }) => (
          <div className={`flex items-start gap-2 py-1.5 ${strong ? "border-t-2 border-gray-300 mt-1 pt-2.5" : ""} ${tone || ""}`}>
            <span className="w-4 shrink-0 text-center font-mono font-semibold text-gray-400">{sign}</span>
            <span className="min-w-0 flex-1">
              <span className={`block ${strong ? "font-semibold text-gray-900 text-[13px]" : "text-gray-800"}`}>{label}</span>
              {help && <span className="block text-[11px] leading-snug text-gray-500">{help}</span>}
            </span>
            <span className={`shrink-0 whitespace-nowrap font-mono tabular-nums text-right ${strong ? "font-bold text-gray-900 text-[13px]" : "text-gray-800"} ${valueTone || ""}`}>
              {money(value)}
            </span>
          </div>
        );
        const sources = approvalBalance?.otherOpenAdvances || [];
        const pickedSource = sources.find((o) => o.advanceId === setOffSourceId) || null;
        const setOffCap = pickedSource
          ? Math.min(Number(pickedSource.outstandingBalance) || 0, Number(approvingAdvance.amount) || 0)
          : null;

        // Live figures for the "if you confirm" breakdown. Display only: the server re-checks and decides.
        const requested = Number(approvingAdvance.amount) || 0;
        const totalExposure = Number(approvalBalance?.potentialExposure) || 0;
        const limit = approvalBalance?.exposureLimit != null ? Number(approvalBalance.exposureLimit) : null;
        const reducedNum = Number(reducedAmount);
        const reducedValid = reducedAmount !== "" && reducedNum > 0 && reducedNum < requested && twoDecimals(reducedAmount);
        const reducedProblem = reducedAmount === "" ? null
          : !(reducedNum > 0) ? "Enter an amount above zero."
          : reducedNum >= requested ? `Must be less than the requested ${money(requested)}.`
          : !twoDecimals(reducedAmount) ? "Use at most 2 decimals."
          : null;
        // A Cash Advance + Outstanding request carries the employee's balance into this one; a new request is just its cash.
        const includesCarryForward = approvingAdvance.requestType === "ADVANCE_PLUS_CARRY_FORWARD";
        const includesOutstanding = approvingAdvance.requestType === "ADVANCE_PLUS_OUTSTANDING" || includesCarryForward;
        const cfFigures = carryForwardRequest(approvingAdvance);
        const newCash = cfFigures ? cfFigures.newCash : Number(approvingAdvance.additionalAmountRequested ?? approvingAdvance.amount) || 0;
        const broughtIn = cfFigures ? cfFigures.carry : Math.max(0, (Number(approvingAdvance.totalAdvanceAllocation) || 0) - newCash);
        // Money the employee already holds or is due on other advances; shown only when there is some.
        const alreadyHeld = approvalBalance && !approvalBalance.error
          ? (Number(approvalBalance.pendingBalanceTotal) || 0) + (Number(approvalBalance.committedAmount) || 0)
          : 0;
        // Other advances can be in other currencies; each total keeps its own currency instead of borrowing this request's.
        const heldByCurrency = Object.entries(
          sources.reduce((acc, o) => {
            const code = o.currencyCode || cur;
            acc[code] = (acc[code] || 0) + (Number(o.outstandingBalance) || 0);
            return acc;
          }, {})
        ).filter(([, total]) => total > 0);
        const setOffNum = Number(setOffAmount);
        const sourceOwed = Number(pickedSource?.outstandingBalance) || 0;
        const setOffValid = !!pickedSource && setOffAmount !== "" && setOffNum > 0 && setOffNum <= sourceOwed && setOffNum <= requested;
        const setOffProblem = !pickedSource || setOffAmount === "" ? null
          : !(setOffNum > 0) ? "Enter an amount above zero."
          : setOffNum > sourceOwed ? `More than the ${money(sourceOwed)} still owed on that advance.`
          : setOffNum > requested ? `More than this request of ${money(requested)}.`
          : null;
        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
            <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto">
              <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100 bg-white sticky top-0 z-10">
                <h3 className="font-bold text-gray-900 text-base">Decide on Cash Advance Request</h3>
                <button onClick={() => setApprovingAdvance(null)} className="text-gray-400 hover:text-gray-600 p-1">
                  <XCircle size={18} />
                </button>
              </div>
              <form onSubmit={handleConfirmApprove} className="p-5 space-y-4">
                {/* 1. What is being asked: one glance. */}
                <div className="rounded-xl border border-gray-200 bg-white p-4 text-xs text-gray-700">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-gray-900" title={approvingAdvance.title || undefined}>
                        {approvingAdvance.title || "Cash advance"}
                      </p>
                      <p className="mt-0.5 font-mono text-[11px] text-gray-400">{formatAdvanceNumber(approvingAdvance)}</p>
                    </div>
                    <p className="text-right text-[11px] text-gray-500">
                      Trip {formatTripDates(approvingAdvance)}
                    </p>
                  </div>
                  {approvingAdvance.purpose && (
                    <p className="mt-2 line-clamp-2 leading-relaxed text-gray-600" title={approvingAdvance.purpose}>
                      {approvingAdvance.purpose}
                    </p>
                  )}
                  {approvingAdvance.employeeJustification && (
                    <p className="mt-2 rounded-md bg-amber-50 px-2.5 py-1.5 text-amber-900">
                      <span className="font-semibold">Why a separate advance: </span>
                      {approvingAdvance.employeeJustification}
                    </p>
                  )}
                </div>

                {/* 2. The money. A new request is one figure; a request with outstanding shows how the total is made. */}
                <div className="rounded-xl border border-gray-200 bg-gray-50/70 px-4 py-2 text-xs">
                  {includesCarryForward ? (
                    // The employee entered the total they need; the carry forward is taken off it, the rest is new cash.
                    <>
                      <Row sign="" label="Total amount needed" value={newCash + broughtIn} />
                      <Row sign="−" label="Carry forward applied" help="Balance brought forward by Finance; credited on final approval, not disbursed" value={broughtIn} />
                      <Row sign="=" label="New cash to be paid" value={newCash} strong />
                    </>
                  ) : includesOutstanding ? (
                    <>
                      <Row sign="" label="New cash requested" value={newCash} />
                      {includesCarryForward ? (
                        <Row sign="+" label="Carry forward brought in" help="Balance brought forward by Finance; credited on final approval, not disbursed" value={broughtIn} />
                      ) : (
                        <Row sign="+" label="Outstanding brought in" help="Balance the employee still holds, rolled into this advance" value={broughtIn} />
                      )}
                      <Row sign="=" label="Total advance" value={newCash + broughtIn} strong />
                    </>
                  ) : (
                    <Row sign="" label="Requested" help="New cash advance" value={requested} strong />
                  )}

                  {!approvalBalance && <p className="pb-1.5 text-[11px] text-gray-500">Checking the employee's other advances…</p>}
                  {approvalBalance?.error && (
                    <p className="pb-1.5 text-[11px] text-rose-700">Could not load the employee's other advances. Check them before deciding.</p>
                  )}
                  {alreadyHeld > 0 && (
                    <details className="border-t border-gray-200 py-1.5 text-[11px] text-gray-600">
                      <summary className="cursor-pointer">
                        Employee already holds{" "}
                        <span className="font-semibold text-gray-900">
                          {heldByCurrency.length > 0
                            ? heldByCurrency.map(([code, total]) => formatMoney(total, code)).join(" + ")
                            : money(alreadyHeld)}
                        </span>{" "}
                        on other advances
                        <span className="ml-1 text-blue-700 underline">show</span>
                      </summary>
                      <ul className="mt-1 space-y-0.5 pl-3">
                        {sources.map((o) => (
                          <li key={o.advanceId} className="flex justify-between gap-3">
                            <span className="truncate">{o.title || "Cash advance"}</span>
                            <span className="shrink-0 font-mono">{formatMoney(Number(o.outstandingBalance) || 0, o.currencyCode || cur)} owed</span>
                          </li>
                        ))}
                        {Number(approvalBalance?.committedAmount) > 0 && (
                          <li className="flex justify-between gap-3">
                            <span>Approved or pending, not paid yet</span>
                            <span className="shrink-0 font-mono">{money(approvalBalance.committedAmount)}</span>
                          </li>
                        )}
                      </ul>
                    </details>
                  )}
                  {approvalBalance?.exceedsLimit && (
                    <p className="mb-1.5 rounded bg-rose-50 px-2 py-1.5 text-[11px] font-semibold text-rose-700">
                      Approving in full is {money(approvalBalance.excessOverLimit)} over the company limit of {money(limit)}. A justification is required.
                    </p>
                  )}
                </div>

                {/* 3. The decision. Set-off is offered only when there is an earlier balance to set off. */}
                <fieldset>
                  <legend className="mb-2 text-xs font-semibold text-gray-800">Your decision</legend>
                  <div className={`grid gap-2 ${sources.length > 0 ? "sm:grid-cols-3" : "sm:grid-cols-2"}`}>
                    {[
                      ["FULL", "Approve full amount"],
                      ["REDUCED", "Approve a lower amount"],
                      // A Carry Forward request already brings the carried balance in; a set-off on top would double it.
                      ...(sources.length > 0 && !includesCarryForward ? [["SET_OFF", "Set off earlier balance"]] : []),
                    ].map(([code, label]) => (
                      <label
                        key={code}
                        className={`flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2.5 text-xs font-semibold transition-colors ${decision === code ? "border-blue-500 bg-blue-50 text-blue-900 ring-1 ring-blue-500" : "border-gray-200 text-gray-800 hover:border-gray-300"}`}
                      >
                        <input type="radio" name="decision" checked={decision === code} onChange={() => setDecision(code)} className="shrink-0" />
                        {label}
                      </label>
                    ))}
                  </div>
                </fieldset>

                {decision === "REDUCED" && (
                  <div>
                    <label className="mb-1 block text-xs font-medium text-gray-700" htmlFor="reduced-amount">Amount to approve ({cur})</label>
                    <input
                      id="reduced-amount"
                      type="number"
                      min="0"
                      step="0.01"
                      value={reducedAmount}
                      onChange={(e) => setReducedAmount(e.target.value)}
                      className={`w-full rounded-md border p-2 text-xs ${reducedProblem ? "border-rose-400" : "border-gray-300"}`}
                    />
                    <p className={`mt-1 text-[11px] ${reducedProblem ? "text-rose-600" : "text-gray-500"}`}>
                      {reducedProblem || `Any amount less than ${money(requested)}.`}
                    </p>
                  </div>
                )}

                {decision === "SET_OFF" && (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs font-medium text-gray-700" htmlFor="set-off-source">Earlier advance</label>
                      <select
                        id="set-off-source"
                        value={setOffSourceId}
                        onChange={(e) => {
                          const picked = sources.find((o) => o.advanceId === e.target.value);
                          setSetOffSourceId(e.target.value);
                          if (picked) {
                            setSetOffAmount(String(Math.min(Number(picked.outstandingBalance) || 0, Number(approvingAdvance.amount) || 0)));
                          }
                        }}
                        className="w-full rounded-md border border-gray-300 p-2 text-xs"
                      >
                        <option value="">Choose an earlier advance…</option>
                        {sources.map((o) => (
                          <option key={o.advanceId} value={o.advanceId}>
                            {`${o.title || "Cash advance"} · ${formatMoney(o.outstandingBalance, cur)} owed`}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-gray-700" htmlFor="set-off-amount">Amount to set off ({cur})</label>
                      <input
                        id="set-off-amount"
                        type="number"
                        min="0"
                        max={setOffCap ?? undefined}
                        step="0.01"
                        value={setOffAmount}
                        onChange={(e) => setSetOffAmount(e.target.value)}
                        className={`w-full rounded-md border p-2 text-xs ${setOffProblem ? "border-rose-400" : "border-gray-300"}`}
                      />
                      {setOffProblem && <p className="mt-1 text-[11px] text-rose-600">{setOffProblem}</p>}
                    </div>
                  </div>
                )}

                {/* The company card asked for with this advance: decided here, so it is not a second item to approve. */}
                {cardRequestFor(approvingAdvance) && (() => {
                  const cardRequest = cardRequestFor(approvingAdvance);
                  const cardDates = cardRequest.startDate || cardRequest.endDate
                    ? `${formatCardDate(cardRequest.startDate)} – ${formatCardDate(cardRequest.endDate)}`
                    : null;
                  const cardFacts = [
                    cardRequest.amountNeeded != null && `${formatCardMoney(cardRequest.amountNeeded)} needed on card`,
                    cardRequest.title,
                    cardDates && `Trip ${cardDates}`,
                    cardRequest.requestedAt && `Asked ${formatCardDate(String(cardRequest.requestedAt).slice(0, 10))}`,
                  ].filter(Boolean);
                  return (
                    <label data-card-request-option className="flex cursor-pointer items-start gap-3 rounded-xl border border-indigo-200 bg-indigo-50/60 px-4 py-3 text-xs">
                      <input
                        type="checkbox"
                        checked={approveCard}
                        onChange={(e) => setApproveCard(e.target.checked)}
                        className="mt-0.5 shrink-0"
                      />
                      <span className="min-w-0">
                        <span className="flex items-center gap-1.5 font-semibold text-indigo-900">
                          <CreditCard size={14} aria-hidden="true" /> Also approve the company card requested for this trip
                        </span>
                        {cardFacts.length > 0 && (
                          <span data-card-request-facts className="mt-0.5 block text-[11px] font-medium text-indigo-900/80">
                            {cardFacts.join(" · ")}
                          </span>
                        )}
                        <span className="mt-0.5 block text-[11px] leading-snug text-gray-600">
                          {approveCard
                            ? "Finance will assign a card once you confirm. Untick to decide the card separately later."
                            : "The card request stays in your approvals for you to decide separately."}
                        </span>
                        {cardRequest.note && (
                          <span className="mt-1 block truncate text-[11px] text-gray-600" title={cardRequest.note}>Employee's note: {cardRequest.note}</span>
                        )}
                      </span>
                    </label>
                  );
                })()}

                {/* 4. The outcome, in one line, recalculated as the approver types. */}
                <div className="flex flex-wrap items-baseline justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50/60 px-4 py-3 text-xs">
                  <span className="text-gray-700">
                    {decision === "FULL" && (includesCarryForward ? "Finance will pay the employee (new cash)" : "Finance will pay the employee")}
                    {decision === "REDUCED" && (reducedValid ? `Finance will pay the employee (cut by ${money(requested - reducedNum)})` : "Enter a valid amount to see what Finance pays")}
                    {decision === "SET_OFF" && (setOffValid ? `Finance will pay in cash (${money(setOffNum)} set off from the earlier advance)` : "Choose the earlier advance and amount to see the cash paid")}
                  </span>
                  <span className="font-mono text-base font-bold tabular-nums text-emerald-800">
                    {decision === "FULL" && money(requested)}
                    {decision === "REDUCED" && reducedValid && money(reducedNum)}
                    {decision === "SET_OFF" && setOffValid && money(requested - setOffNum)}
                  </span>
                  {/* Carry Forward: the payout is only the new cash, so say why it is lower than the total. */}
                  {includesCarryForward && broughtIn > 0 && (decision === "FULL" || (decision === "REDUCED" && reducedValid)) && (
                    <p data-testid="carry-forward-payout-note" className="basis-full text-[11px] leading-relaxed text-gray-600">
                      Only the new cash is paid. The employee accounts for{" "}
                      <span className="font-semibold text-gray-900">
                        {money((decision === "REDUCED" ? reducedNum : requested) + broughtIn)}
                      </span>{" "}
                      in total, including {money(broughtIn)} carried forward that they already hold.
                    </p>
                  )}
                  {/* Everything "Confirm decision" does, including the card asked for with this advance. */}
                  {cardRequestFor(approvingAdvance) && (
                    <div data-card-request-summary className="flex basis-full items-baseline justify-between gap-2 border-t border-emerald-200 pt-2">
                      <span className="flex items-center gap-1.5 text-gray-700">
                        <CreditCard size={12} aria-hidden="true" /> Company card
                      </span>
                      <span className={`text-xs font-semibold ${approveCard ? "text-emerald-800" : "text-gray-500"}`}>
                        {approveCard ? "Approved · Finance assigns a card" : "Not decided here"}
                      </span>
                    </div>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">
                    Justification{" "}
                    {(decision !== "FULL" || approvalBalance?.exceedsLimit)
                      ? <span className="text-red-500">* (required)</span>
                      : <span className="text-gray-400 text-[11px]">(optional)</span>}
                  </label>
                  <textarea
                    value={approvalRemarks}
                    onChange={(e) => setApprovalRemarks(e.target.value)}
                    placeholder="Explain the decision, for Finance and the employee"
                    rows={2}
                    className="w-full rounded-md border border-gray-300 p-2.5 text-xs focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
                  />
                </div>

                {cardRequestFor(approvingAdvance) && (
                  <p data-card-request-buttons-note className="text-right text-[11px] leading-snug text-gray-500">
                    Reject also withdraws the company card request. Defer leaves the card waiting with the advance.
                  </p>
                )}

                <div className="flex flex-wrap justify-end gap-2 pt-2 border-t border-gray-100">
                  <Button type="button" variant="outline" onClick={() => setApprovingAdvance(null)} disabled={actionLoading} className="text-xs">
                    Cancel
                  </Button>
                  <Button
                    type="button"
                    variant="danger"
                    disabled={actionLoading}
                    onClick={() => {
                      setRejectingAdvance(approvingAdvance);
                      setApprovingAdvance(null);
                    }}
                    className="text-xs"
                  >
                    Reject
                  </Button>
                  <Button type="button" variant="outline" disabled={actionLoading} onClick={handleDefer} className="text-xs">
                    Defer
                  </Button>
                  <Button type="submit" variant="primary" disabled={actionLoading} className="text-xs bg-emerald-600 hover:bg-emerald-700">
                    {actionLoading ? <LoadingSpinner size="sm" className="mr-1.5" /> : "Confirm decision"}
                  </Button>
                </div>
              </form>
            </div>
          </div>
        );
      })()}

      {stageApproving && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" data-stage-approval>
          <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl bg-white shadow-2xl">
            <div className="sticky top-0 z-10 flex items-center justify-between border-b border-gray-100 bg-white px-6 py-4">
              <h3 className="text-base font-bold text-gray-900">
                {FINANCE_STAGE.includes(String(stageApproving.status || "").toUpperCase()) ? "Finance Approval" : "Cost Center Approval"}
              </h3>
              <button onClick={() => setStageApproving(null)} aria-label="Close" className="p-1 text-gray-400 hover:text-gray-600">
                <XCircle size={18} />
              </button>
            </div>
            <div className="space-y-4 p-5">
              <div className="rounded-xl border border-gray-200 bg-white p-4 text-xs text-gray-700">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-gray-900">{stageApproving.title || "Cash advance"}</p>
                    <p className="mt-0.5 font-mono text-[11px] text-gray-400">{formatAdvanceNumber(stageApproving)}</p>
                  </div>
                  <div className="text-right">
                    <p className="font-mono text-sm font-bold tabular-nums text-gray-900">
                      {formatMoney(Number(stageApproving.amount) || 0, stageApproving.currencyCode || "INR")}
                    </p>
                    <p className="text-[11px] text-gray-500">Trip {formatTripDates(stageApproving)}</p>
                  </div>
                </div>
                {stageApproving.purpose && <p className="mt-2 line-clamp-2 text-gray-600">{stageApproving.purpose}</p>}
              </div>
              <CashAdvanceApprovalPanel
                advance={stageApproving}
                canAct
                onChanged={() => {
                  setStageApproving(null);
                  fetchAdvances();
                  onDecided?.();
                }}
              />
            </div>
          </div>
        </div>
      )}

      {cardDeciding && <CardRequestDecisionModal request={cardDeciding} onClose={() => setCardDeciding(null)} />}

      {/* Reject Reason Modal */}
      {rejectingAdvance && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-md overflow-hidden animate-in fade-in zoom-in-95">
            <div className="flex items-center justify-between p-4 border-b border-gray-100 bg-gray-50">
              <h3 className="font-bold text-gray-900 text-sm">Reject Cash Advance Request</h3>
              <button onClick={() => setRejectingAdvance(null)} className="text-gray-400 hover:text-gray-600 p-1">
                <XCircle size={18} />
              </button>
            </div>
            <form onSubmit={handleConfirmReject} className="p-5 space-y-4">
              <p className="text-xs text-gray-600">
                You are about to reject cash advance request <strong className="text-gray-900">{formatAdvanceNumber(rejectingAdvance)}</strong> ({formatMoney(rejectingAdvance.amount, rejectingAdvance.currencyCode)}).
              </p>
              {cardRequestFor(rejectingAdvance) && (
                <p data-card-request-reject-note className="flex items-start gap-1.5 rounded-md bg-indigo-50 px-2.5 py-1.5 text-[11px] text-indigo-900">
                  <CreditCard size={13} className="mt-px shrink-0" aria-hidden="true" />
                  The company card asked for with this advance is withdrawn with it.
                </p>
              )}
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">
                  Reason for Rejection <span className="text-red-500">* (Mandatory)</span>
                </label>
                <textarea
                  value={rejectionReason}
                  onChange={(e) => setRejectionReason(e.target.value)}
                  placeholder="Mandatory: Provide clear reason for rejecting this cash advance request..."
                  rows={3}
                  required
                  className="w-full rounded-md border border-gray-300 p-2.5 text-xs focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-gray-100">
                <Button type="button" variant="outline" onClick={() => setRejectingAdvance(null)} className="text-xs">
                  Cancel
                </Button>
                <Button type="submit" variant="danger" disabled={actionLoading} className="text-xs">
                  {actionLoading ? <LoadingSpinner size="sm" className="mr-1.5" /> : "Confirm Reject"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>,
    document.body,
  );

  // Tell the parent how many rows this list has, so the page can show one empty message for the whole table.
  useEffect(() => {
    // On a failed load, don't report a count: the parent would read 0 as "You're all caught up".
    if (!loading && !loadFailed && onRowCount) onRowCount(filteredAdvances.length);
  }, [loading, loadFailed, filteredAdvances.length, onRowCount]);

  const loadErrorContent = (
    <>
      <p className="text-xs text-rose-700">Could not load cash advance approval requests.</p>
      <button
        type="button"
        onClick={() => advancesQuery.refetch()}
        className="mt-2 rounded-md border border-rose-300 bg-white px-3 py-1 text-xs font-medium text-rose-700 hover:bg-rose-50"
      >
        Retry
      </button>
    </>
  );

  if (embedded) {
    return (
      <>
        {loading && (
          <tbody>
            <tr>
              <td colSpan={9} className="py-10 text-center text-xs text-gray-500">Loading cash advance approval requests…</td>
            </tr>
          </tbody>
        )}
        {!loading && loadFailed && (
          <tbody>
            <tr>
              <td colSpan={9} className="py-6 text-center">{loadErrorContent}</td>
            </tr>
          </tbody>
        )}
        {!loading && !loadFailed && filteredAdvances.length > 0 && (
          <tbody className="divide-y divide-gray-100">{rowNodes}</tbody>
        )}
        {modals}
      </>
    );
  }

  return (
    <div className="space-y-3">
      <div className="rounded-xl border border-gray-200 bg-white shadow-sm overflow-hidden">
        {loading ? (
          <div className="p-12 flex flex-col items-center justify-center text-gray-500">
            <LoadingSpinner size="lg" className="mb-2" />
            <p className="text-xs">Loading cash advance approval requests...</p>
          </div>
        ) : loadFailed ? (
          <div className="p-12 text-center">{loadErrorContent}</div>
        ) : filteredAdvances.length === 0 ? (
          <div className="p-12 text-center text-gray-500">
            <CheckCircle2 className="mx-auto h-10 w-10 text-gray-300 mb-2" />
            <p className="text-sm font-semibold text-gray-700">No cash advance requests found</p>
            <p className="text-xs text-gray-400 mt-1">There are no {activeTab} cash advance requests matching your filter.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs text-gray-700">
              <thead className="bg-gradient-to-r from-blue-900 to-indigo-900 text-left text-xs font-semibold text-white uppercase">
                <tr>
                  <th className="w-8 px-2.5 py-2" />
                  <th className="px-2.5 py-2 text-left">Employee</th>
                  <th className="px-2.5 py-2 text-left">Title</th>
                  <th className="px-2.5 py-2 text-left">Level / Status</th>
                  <th className="px-2.5 py-2 text-right">Requested</th>
                  <th className="px-2.5 py-2 text-right">Approved</th>
                  <th className="px-2.5 py-2 text-right">Paid</th>
                  <th className="px-2.5 py-2 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {rowNodes}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {modals}
    </div>
  );
}

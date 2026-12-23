import React from "react";
import { Clock, CheckCircle2, XCircle, AlertCircle } from "lucide-react";

// Display helpers shared by the Cash Advance pages. Kept out of the page components so that Vite's Fast Refresh
// can hot-update those pages without a full reload.

export const formatMoney = (amount, currencyCode = "INR") => {
  const num = Number(amount) || 0;
  return `${currencyCode} ${num.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
};


/**
 * The expected trip (event) dates as one range, e.g. "17 Oct 2026 → 21 Oct 2026". Either date may be missing, since
 * both are optional on the request; "—" when neither was given.
 */
export const formatTripDates = (advance) => {
  const start = advance?.expectedTripStartDate;
  const end = advance?.expectedTripEndDate;
  if (!start && !end) return "—";
  if (start && end) return `${formatDate(start)} → ${formatDate(end)}`;
  return start ? `From ${formatDate(start)}` : `Until ${formatDate(end)}`;
};

export const formatDate = (dateValue) => {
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


export const getCostCenterValue = (adv) => {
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

  if (adv.departmentName) return adv.departmentName;
  if (typeof adv.department === "string") return adv.department;
  if (adv.department && adv.department.name) return adv.department.name;

  if (adv.projectName) return adv.projectName;
  if (typeof adv.project === "string") return adv.project;
  if (adv.project && adv.project.name) return adv.project.name;

  if (adv.costCenterId || adv.cost_center_id) {
    return `CC-${adv.costCenterId || adv.cost_center_id}`;
  }

  return "—";
};


// Reports in these statuses are dead and do not block a new report for the advance.
const DEAD_REPORT_STATUSES = ["REJECTED", "CANCELLED"];

/**
 * True when an expense report already exists for this advance (draft or submitted). Used to disable
 * "create expense report" on the advance, so the same advance does not get a second report.
 */
export const hasSubmittedLinkedReport = (adv) => {
  const reports = adv?.linkedExpenseReports || (adv?.linkedExpenseReport ? [adv.linkedExpenseReport] : []);
  return reports.some((r) => !DEAD_REPORT_STATUSES.includes(String(r.status || r.reportStatus || "").toUpperCase()));
};

const reportStatusOf = (r) => String(r?.status || r?.reportStatus || "").toUpperCase();

/**
 * The live expense report already linked to this advance (a draft first, since that is where expenses get added), or
 * null. Looks at the reports the server lists for the advance (utilization.linkedReports) and any the page attached.
 */
export const activeLinkedReport = (adv, serverReports = []) => {
  const attached = adv?.linkedExpenseReports || (adv?.linkedExpenseReport ? [adv.linkedExpenseReport] : []);
  const live = [...(serverReports || []), ...attached].filter(
    (r) => (r?.reportId || r?.id) && !DEAD_REPORT_STATUSES.includes(reportStatusOf(r))
  );
  return live.find((r) => reportStatusOf(r) === "DRAFT") || live[0] || null;
};

/** Where "submit linked expenses" goes: the advance's existing report if it has one, otherwise a new report for it. */
export const linkedExpensesPath = (adv, serverReports = []) => {
  const report = activeLinkedReport(adv, serverReports);
  return report
    ? `/expense-management/expenses/reports/${report.reportId || report.id}`
    : `/expense-management/expenses/create?cashAdvanceId=${adv?.advanceId || adv?.id}`;
};

export const getStatusBadge = (status) => {
  const upper = (status || "").toUpperCase();
  switch (upper) {
    case "DRAFT":
      return <span className="inline-flex items-center justify-center whitespace-nowrap px-2.5 py-1 text-[11px] font-semibold leading-none rounded-full bg-gray-100 text-gray-700 border border-gray-300">Draft</span>;
    case "SUBMITTED":
    case "PENDING":
    case "PENDING_APPROVAL":
    case "PENDING_MANAGER_APPROVAL":
    case "PENDING_COST_CENTER_APPROVAL":
    case "PENDING_FINANCE_APPROVAL":
      return <span className="inline-flex items-center justify-center whitespace-nowrap px-2.5 py-1 text-[11px] font-semibold leading-none rounded-full bg-amber-50 text-amber-700 border border-amber-200">Pending Approval</span>;
    case "APPROVED":
    case "EXPENSE_VERIFIED":
    case "EXPENSE VERIFIED":
      return <span className="inline-flex items-center justify-center whitespace-nowrap px-2.5 py-1 text-[11px] font-semibold leading-none rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">Approved</span>;
    case "DISBURSED":
    case "IN_PROGRESS":
    case "IN PROGRESS":
      return <span className="inline-flex items-center justify-center whitespace-nowrap px-2.5 py-1 text-[11px] font-semibold leading-none rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200">In Progress</span>;
    case "RECONCILIATION_PENDING":
    case "RECONCILIATION PENDING":
      return <span className="inline-flex items-center justify-center whitespace-nowrap px-2.5 py-1 text-[11px] font-semibold leading-none rounded-full bg-orange-50 text-orange-700 border border-orange-200">Reconciliation Pending</span>;
    case "SUBMITTED_FOR_REVIEW":
    case "SUBMITTED FOR REVIEW":
    case "EXPENSE_SUBMITTED":
    case "EXPENSE SUBMITTED":
      return <span className="inline-flex items-center justify-center whitespace-nowrap px-2.5 py-1 text-[11px] font-semibold leading-none rounded-full bg-blue-50 text-blue-700 border border-blue-200">Submitted for Review</span>;
    case "UNDER_REVIEW":
    case "UNDER REVIEW":
      return <span className="inline-flex items-center justify-center whitespace-nowrap px-2.5 py-1 text-[11px] font-semibold leading-none rounded-full bg-purple-50 text-purple-700 border border-purple-200">Under Review</span>;
    case "SETTLEMENT_PENDING":
    case "SETTLEMENT PENDING":
    case "PARTIALLY_SETTLED":
    case "PARTIALLY_ADJUSTED":
    case "PARTIALLY ADJUSTED":
    case "ADJUSTED":
      return <span className="inline-flex items-center justify-center whitespace-nowrap px-2.5 py-1 text-[11px] font-semibold leading-none rounded-full bg-amber-50 text-amber-700 border border-amber-200">Settlement Pending</span>;
    case "AWAITING_REIMBURSEMENT":
    case "AWAITING REIMBURSEMENT":
      return <span className="inline-flex items-center justify-center whitespace-nowrap px-2.5 py-1 text-[11px] font-semibold leading-none rounded-full bg-sky-50 text-sky-700 border border-sky-200">Awaiting Reimbursement</span>;
    case "CLOSED":
    case "SETTLED":
      return <span className="inline-flex items-center justify-center whitespace-nowrap px-2.5 py-1 text-[11px] font-semibold leading-none rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">Closed</span>;
    case "REJECTED":
      return <span className="inline-flex items-center justify-center whitespace-nowrap px-2.5 py-1 text-[11px] font-semibold leading-none rounded-full bg-rose-50 text-rose-700 border border-rose-200">Rejected</span>;
    case "DEFERRED":
      return <span className="inline-flex items-center justify-center whitespace-nowrap px-2.5 py-1 text-[11px] font-semibold leading-none rounded-full bg-amber-50 text-amber-800 border border-amber-200">Deferred</span>;
    case "OVERDUE":
      return <span className="inline-flex items-center justify-center whitespace-nowrap px-2.5 py-1 text-[11px] font-semibold leading-none rounded-full bg-rose-50 text-rose-700 border border-rose-200">Overdue</span>;
    case "CANCELLED":
      return <span className="inline-flex items-center justify-center whitespace-nowrap px-2.5 py-1 text-[11px] font-semibold leading-none rounded-full bg-slate-100 text-slate-600 border border-slate-300">Cancelled</span>;
    // Corporate card requests (a cash advance of type Corporate Card: a card is issued instead of money).
    case "CARD_REQUESTED":
      return <span className="inline-flex items-center justify-center whitespace-nowrap px-2.5 py-1 text-[11px] font-semibold leading-none rounded-full bg-amber-50 text-amber-700 border border-amber-200">Card Requested</span>;
    case "CARD_ISSUED":
      return <span className="inline-flex items-center justify-center whitespace-nowrap px-2.5 py-1 text-[11px] font-semibold leading-none rounded-full bg-violet-50 text-violet-700 border border-violet-200">Card Issued</span>;
    default:
      return <span className="inline-flex items-center justify-center whitespace-nowrap px-2.5 py-1 text-[11px] font-semibold leading-none rounded-full bg-gray-100 text-gray-600">{status || "Unknown"}</span>;
  }
};


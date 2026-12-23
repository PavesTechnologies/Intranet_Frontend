import api from "@/api/axiosInstance";
import { XMS_BASE_URL } from "@/pages/expense-management/api/xmsBaseUrl";

/**
 * Service layer for the Approval Engine's action/read endpoints (/xms/approvals/*),
 * mirroring policyApi.js's shape (per-call baseURL override + explicit auth header —
 * the request interceptor on `api` already attaches the bearer token globally, this
 * is just belt-and-suspenders consistent with the rest of this module).
 *
 * Field names below are taken verbatim from the backend DTOs — do not rename without
 * the backend contract itself changing.
 *
 * getMyQueue/getMyHistory return a PageResponse envelope:
 *   { content: [...], page, size, totalElements, totalPages, first, last }
 */

const EXPENSE_API_BASE = XMS_BASE_URL;

const authHeaders = () => ({
  Authorization: `Bearer ${localStorage.getItem("token")}`,
});

const withBase = (extra) => ({ baseURL: EXPENSE_API_BASE, headers: authHeaders(), ...extra });

export const approvalWorkflowApi = {
  // ApprovalQueueItemResponse: reportId, reportNumber, employeeId, totalAmount, currencyCode,
  // costCenterName, reportStatus, submittedAt, levelOrder, pendingLineItems[], pendingSplits[],
  // eligibleForBulkApprove.
  // pendingLineItems[]: lineItemId, reviewId, categoryName, merchantName, description,
  // expenseDate, amount, currencyCode, policyViolations[].
  // pendingSplits[] (the caller's OWN split allocations only — see approvalAmounts.js):
  // splitId, reviewId, lineItemId, costCenterId, costCenterCode, costCenterName, allocatedAmount.
  getMyQueue: (page = 0, size = 20) =>
    api.get("/xms/approvals/my-queue", withBase({ params: { page, size } })),

  // ExpenseReportResponse rows. outcome: "APPROVED" | "REJECTED" | undefined (both).
  getMyHistory: (outcome, page = 0, size = 20) =>
    api.get("/xms/approvals/my-history", withBase({ params: { outcome, page, size } })),

  // ApprovalStatusResponse: currentLevelOrder, currentLevelName, currentLevelDisplayName,
  // totalLevels, canRecall, canCancel.
  getApprovalStatus: (reportId) =>
    api.get(`/xms/approvals/${reportId}/status`, withBase()),

  // LineItemReviewResponse[]: lineItemId, reviewId, status, comment, actedBy, actionedAt,
  // levelOrder, levelName, displayName.
  getLineItemReviews: (reportId) =>
    api.get(`/xms/approvals/${reportId}/line-item-reviews`, withBase()),

  // lateSubmissionReason: only for a report past its submission deadline - the employee's reason for the delay.
  // overLimitReason: only when the report's company card spend is over the trip's spending limit.
  // overBudgetReason: only when the report's company card spend takes a cost center over its budget.
  submit: (reportId, lateSubmissionReason, overLimitReason, overBudgetReason) =>
    api.post(
      `/xms/approvals/${reportId}/submit`,
      {
        ...(lateSubmissionReason ? { lateSubmissionReason } : {}),
        ...(overLimitReason ? { overLimitReason } : {}),
        ...(overBudgetReason ? { overBudgetReason } : {}),
      },
      withBase()
    ),

  // Owner only, while the report is not yet decided: change the reason for the extra company card spend.
  updateOverLimitReason: (reportId, overLimitReason) =>
    api.put(`/xms/approvals/${reportId}/over-limit-reason`, { overLimitReason }, withBase()),

  recall: (reportId) => api.post(`/xms/approvals/${reportId}/recall`, {}, withBase()),

  cancel: (reportId) => api.post(`/xms/approvals/${reportId}/cancel`, {}, withBase()),

  // decision: "APPROVED" | "NEEDS_CORRECTION"; comment required for NEEDS_CORRECTION.
  reviewLineItem: (reportId, lineItemId, decision, comment) =>
    api.post(`/xms/approvals/${reportId}/line-items/${lineItemId}/review`, { decision, comment }, withBase()),

  // Split-aware sibling of reviewLineItem — the only way a Cost Center Owner can act on their own
  // ExpenseSplit allocation (ApprovalQueueItemResponse.pendingSplits[].reviewId/splitId). Same
  // request shape: decision "APPROVED" | "NEEDS_CORRECTION", comment required for the latter.
  reviewSplit: (reportId, splitId, decision, comment) =>
    api.post(`/xms/approvals/${reportId}/splits/${splitId}/review`, { decision, comment }, withBase()),

  rejectReport: (reportId, comment) =>
    api.post(`/xms/approvals/${reportId}/reject`, { comment }, withBase()),

  // A SEPARATE, approver-side authorization of a policy exception — distinct from the employee's
  // own justify() on policyApi.js. Returns the updated PolicyWarningResponse (approverJustification,
  // approverJustifiedBy, approverJustifiedAt now set). Rejects if this violation was already
  // authorized once, or if the caller isn't an active approver/delegate at the report's current level.
  approveException: (reportId, lineItemId, violationId, justification) =>
    api.post(
      `/xms/approvals/${reportId}/line-items/${lineItemId}/policy-warnings/${violationId}/approve-exception`,
      { justification },
      withBase()
    ),

  // `justification` is needed only when lines have policy violations: it authorizes each of them, then all are approved.
  bulkApprove: (reportId, justification) =>
    api.post(`/xms/approvals/${reportId}/bulk-approve`, justification ? { justification } : {}, withBase()),
};

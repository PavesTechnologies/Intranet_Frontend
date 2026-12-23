import React, { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  X,
  Check,
  MessageSquareWarning,
  Landmark,
  FileText,
  Wallet,
  User,
  Layers,
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import Button from "@/components/Button/Button";
import { showStatusToast } from "@/components/toastfy/toast";
import { expenseReportService, lineItemService } from "@/pages/expense-management/api/expenseReportsApi";
import { cashAdvanceApi } from "@/pages/expense-management/api/cashAdvanceApi";
import { PolicyResultBanner } from "@/pages/expense-management/components/expense-reports/PolicyStatusBadge";
import ApprovalStatusPill from "../../../approval-engine/components/ApprovalStatusPill";
import EmployeeLabel from "../../../approval-engine/components/EmployeeLabel";
import LineReviewStatusBadge, { deriveLineReviewState } from "../../../approval-engine/components/LineReviewStatusBadge";
import FinanceApprovalLevelTimeline from "./FinanceApprovalLevelTimeline";
import ReceiptViewer from "../../../approval-engine/components/ReceiptViewer";
import CommentPromptModal from "../../../approval-engine/components/CommentPromptModal";
import { useFinanceStatus, useFinanceReviews, useVerifyLineItem, useQueryLineItem, useAdjustLineTax } from "../hooks/useFinanceVerification";
import CashAdvanceOffsetSection from "./CashAdvanceOffsetSection";
import FinanceTaxPanel, { AdjustTaxModal, needsTaxConfirmation } from "./FinanceTaxPanel";
import LineAllocationDetails from "@/pages/expense-management/components/expense-reports/LineAllocationDetails";
import { useAuth } from "@/contexts/AuthContext";
import { formatMoney, formatDate } from "../../../approval-engine/constants/approvalLabels";
import { paymentMethodText } from "@/pages/expense-management/components/expense-reports/CorporateCardField";
import CardLimitBanner from "@/pages/expense-management/components/expense-reports/CardLimitBanner";

const isLineEligible = (line) => {
  if (!line) return false;
  if (line.eligibleForVerify === false || line.eligible === false || line.isEligible === false) return false;
  if (line.ineligibleReason && String(line.ineligibleReason).trim().length > 0) return false;
  return true;
};

// FinancePendingLineItemResponse (the queue's own line shape) carries no policy detail at all —
// only ExpenseLineItemResponse (this panel's separately-fetched fullLineItems, needed anyway to
// show every line, not just still-pending ones) has policyWarnings. mergedLineItems below already
// spreads fullLineItems first, so selectedLine.policyWarnings is available with no extra API call.
const normalizeViolations = (line) => {
  if (Array.isArray(line?.policyWarnings)) return line.policyWarnings;
  if (Array.isArray(line?.policyViolations)) return line.policyViolations.map((v) => ({ ...v, enforcementType: v.enforcementType || "WARN" }));
  return [];
};

const Section = ({ icon, title, children }) => (
  <div className="rounded-xl border border-gray-200 bg-white p-4">
    <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-gray-800">
      {icon}
      {title}
    </div>
    {children}
  </div>
);

const Field = ({ label, value }) => (
  <div>
    <p className="text-xs font-medium uppercase tracking-wide text-gray-400">{label}</p>
    <p className="mt-0.5 text-sm font-medium text-gray-800 break-words">{value ?? "—"}</p>
  </div>
);

const glLabel = (code, name) => [code, name].filter(Boolean).join(" — ");

/**
 * Pre-filled text for a tax correction: what the receipt says vs. what the expense says, so the
 * employee knows exactly what to fix. Finance can edit it before sending. Kept short on purpose.
 */
const taxCorrectionText = (line) => {
  const tax = line?.tax || {};
  const ccy = line?.currencyCode || "";
  const entered = `${formatMoney(line?.taxAmount ?? tax.taxAmount, ccy)}${tax.taxCode ? ` (${tax.taxCode})` : ""}`;
  const split = (tax.components || [])
    .map((c) => `${c.componentCode || c.code} ${formatMoney(c.taxAmount ?? c.amount, ccy)}`)
    .join(" + ");
  const parts = [];
  if (tax.ocrTaxAmount != null) {
    parts.push(`Tax mismatch: the receipt shows ${formatMoney(tax.ocrTaxAmount, ccy)} of GST but the expense has ${entered}${split ? ` = ${split}` : ""}.`);
  } else {
    parts.push(`Tax mismatch: the expense has ${entered}${split ? ` = ${split}` : ""}, which doesn't match the receipt.`);
  }
  if ((tax.validationReasons || []).includes("SUPPLY_TYPE_MISMATCH")) {
    parts.push(
      tax.taxType === "IGST"
        ? "The supplier is in our state, so the bill should be CGST + SGST, not IGST."
        : "The supplier is in another state, so the bill should be IGST, not CGST + SGST."
    );
  }
  parts.push("Please correct the tax to match the receipt and resubmit.");
  return parts.join(" ");
};

// GL detail for the selected line. Pending lines carry the full account and the posting split
// (FinancePendingLineItemResponse.glAccount); a line already reviewed only has the GL code that
// was recorded when Finance verified it.
const GlAccountDetails = ({ line, review }) => {
  const gl = line?.glAccount;
  const recordedCode = review?.glAccountCodeSnapshot;

  if (!gl) {
    const code = recordedCode || line?.glAccountCode;
    return code ? (
      <div className="space-y-1">
        <span className="inline-flex items-center gap-1 rounded bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-800">
          <Landmark className="h-3 w-3" /> {code}
        </span>
        {recordedCode && <p className="text-xs text-gray-500">Recorded when this line was verified.</p>}
      </div>
    ) : (
      <p className="text-sm text-gray-400">No GL account is mapped to this line's category.</p>
    );
  }

  const active = String(gl.status || "").toUpperCase() === "ACTIVE";
  const hasInputTax = Number(gl.inputTaxAmount) > 0;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="inline-flex items-center gap-1 rounded bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-800">
          <Landmark className="h-3 w-3" /> {gl.glAccountCode}
        </span>
        <span className="text-sm font-medium text-gray-800">{gl.glAccountName}</span>
        <span
          className={`rounded px-2 py-0.5 text-xs font-semibold ${
            active ? "bg-emerald-100 text-emerald-800" : "bg-rose-100 text-rose-800"
          }`}
        >
          {active ? "Active" : gl.status || "Inactive"}
        </span>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label="Account Type" value={gl.accountType} />
        {recordedCode && recordedCode !== gl.glAccountCode && <Field label="Recorded at Verification" value={recordedCode} />}
      </div>
      {gl.description && <Field label="Description" value={gl.description} />}

      <div className="border-t border-gray-100 pt-3">
        <p className="mb-1.5 text-xs font-medium uppercase tracking-wide text-gray-400">Posting on verification</p>
        <div className="divide-y divide-gray-100 rounded-lg border border-gray-200 text-sm">
          <div className="flex items-start justify-between gap-3 px-3 py-2">
            <div className="min-w-0">
              <p className="font-medium text-gray-800 break-words">{glLabel(gl.glAccountCode, gl.glAccountName)}</p>
              <p className="text-xs text-gray-500">Expense, incl. non-recoverable tax</p>
            </div>
            <span className="shrink-0 font-semibold text-gray-900">{formatMoney(gl.expenseAmount, gl.currencyCode)}</span>
          </div>
          {hasInputTax && (
            <div className="flex items-start justify-between gap-3 px-3 py-2">
              <div className="min-w-0">
                <p className="font-medium text-gray-800 break-words">
                  {gl.inputTaxGlAccountCode ? glLabel(gl.inputTaxGlAccountCode, gl.inputTaxGlAccountName) : "Input tax GL not mapped"}
                </p>
                <p className="text-xs text-gray-500">Recoverable input tax (ITC)</p>
              </div>
              <span className="shrink-0 font-semibold text-gray-900">{formatMoney(gl.inputTaxAmount, gl.currencyCode)}</span>
            </div>
          )}
        </div>
        {hasInputTax && !gl.inputTaxGlAccountCode && (
          <p className="mt-2 flex items-start gap-1.5 text-xs text-amber-700">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            This line's tax code has no input tax GL account, so its recoverable tax will post as unmapped. Map one in Tax Configuration.
          </p>
        )}
      </div>
    </div>
  );
};

const STEP_TONE = {
  verified: "border-emerald-500 bg-emerald-500 text-white",
  returned: "border-amber-400 bg-amber-400 text-white",
  selected: "border-emerald-500 bg-emerald-50 text-emerald-700",
  viewed: "border-gray-300 bg-white text-gray-700",
  new: "border-dashed border-gray-300 bg-gray-50 text-gray-400",
};
const STEP_TEXT = { verified: "Verified", returned: "Returned", selected: "Checked, selected", viewed: "Opened", new: "Not opened" };

/**
 * The report's lines as numbered steps (1 2 3 ...) instead of a long list: the open line's merchant and amount, its
 * neighbours by arrow, and each line's state by colour. Keeps the review screen compact for long reports.
 */
function LineStepper({ lines, currentIndex, onOpen, stateOf, selectedCount, pendingCount }) {
  const current = lines[currentIndex];
  return (
    <section className="rounded-xl border border-gray-200 bg-white px-4 py-3" data-line-stepper>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <Layers className="h-4 w-4 shrink-0 text-gray-400" aria-hidden="true" />
          <span className="text-sm font-semibold text-gray-900">Line {currentIndex + 1} of {lines.length}</span>
          {current && (
            <span className="min-w-0 truncate text-sm text-gray-600">
              · {current.merchantName || current.categoryName || "Line item"} · {formatMoney(current.amount, current.currencyCode)}
            </span>
          )}
        </div>
        {pendingCount > 0 && (
          <span className="text-xs text-gray-500">
            Selected <strong className="text-gray-900">{selectedCount}</strong> of {pendingCount} to verify
          </span>
        )}
      </div>
      <div className="mt-2.5 flex items-center gap-1.5">
        <button
          type="button"
          aria-label="Previous line"
          disabled={currentIndex <= 0}
          onClick={() => onOpen(currentIndex - 1)}
          className="rounded-md p-1 text-gray-500 hover:bg-gray-100 disabled:opacity-30"
        >
          <ChevronLeft className="h-4 w-4" />
        </button>
        <div className="flex min-w-0 flex-1 flex-wrap gap-1.5">
          {lines.map((line, i) => {
            const state = stateOf(line);
            const isCurrent = i === currentIndex;
            return (
              <button
                key={line.lineItemId}
                type="button"
                onClick={() => onOpen(i)}
                title={`${i + 1}. ${line.merchantName || "Line item"} · ${formatMoney(line.amount, line.currencyCode)} · ${STEP_TEXT[state]}`}
                aria-label={`Line ${i + 1}: ${line.merchantName || "Line item"}, ${STEP_TEXT[state]}`}
                aria-current={isCurrent ? "step" : undefined}
                className={`inline-flex h-7 min-w-[1.75rem] items-center justify-center rounded-full border px-1.5 text-xs font-semibold tabular-nums transition ${STEP_TONE[state]} ${
                  isCurrent ? "ring-2 ring-[#0A0082] ring-offset-1" : "hover:brightness-95"
                }`}
              >
                {state === "verified" || state === "selected" ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : i + 1}
              </button>
            );
          })}
        </div>
        <button
          type="button"
          aria-label="Next line"
          disabled={currentIndex >= lines.length - 1}
          onClick={() => onOpen(currentIndex + 1)}
          className="rounded-md p-1 text-gray-500 hover:bg-gray-100 disabled:opacity-30"
        >
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>
      <p className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-gray-500">
        <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-emerald-500" /> Verified</span>
        <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full border border-emerald-500 bg-emerald-50" /> Selected</span>
        <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-amber-400" /> Returned</span>
        <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full border border-dashed border-gray-400" /> Not opened</span>
      </p>
    </section>
  );
}

export default function FinanceReviewPanel({ isOpen, onClose, reportId, queueItem }) {
  const [selectedLineItemId, setSelectedLineItemId] = useState(null);
  const [queryingLine, setQueryingLine] = useState(null);

  const { data: approvalStatus } = useFinanceStatus(isOpen ? reportId : null);
  const { data: lineItemReviews } = useFinanceReviews(isOpen ? reportId : null);
  
  const verifyLineItem = useVerifyLineItem();
  const queryLineItem = useQueryLineItem();
  const adjustLineTax = useAdjustLineTax();
  const { hasRole } = useAuth();
  // Per-line tax adjustment is FINANCE_EXECUTIVE only; global tax configuration stays with Admin.
  const canAdjustTax = hasRole(["Finance_Executive"]);
  const [adjustingLine, setAdjustingLine] = useState(null);
  // Line ids whose flagged tax Finance has confirmed checking (required to verify them).
  const [taxCheckedIds, setTaxCheckedIds] = useState(() => new Set());
  // Bulk verify: a line can be ticked only after Finance has opened it (and confirmed its tax when flagged), so
  // every line is still checked one by one; the ticked ones are then verified together.
  const [viewedIds, setViewedIds] = useState(() => new Set());
  const [pickedIds, setPickedIds] = useState(() => new Set());
  const [bulkVerifying, setBulkVerifying] = useState(false);

  const { data: fullReport } = useQuery({
    queryKey: ["expenseReviewReport", reportId],
    queryFn: () => expenseReportService.getById(reportId).then((res) => res.data?.data),
    enabled: isOpen && !!reportId,
    retry: 0,
    staleTime: 60_000,
  });

  const { data: fullLineItems } = useQuery({
    queryKey: ["expenseReviewLineItems", reportId],
    queryFn: async () => {
      const res = await lineItemService.getAll(reportId);
      const payload = res.data?.data;
      return Array.isArray(payload) ? payload : payload?.lineItems || payload?.content || payload?.data || [];
    },
    enabled: isOpen && !!reportId,
    retry: 0,
    staleTime: 30_000,
  });

  const reportStatus = fullReport?.reportStatus || "PENDING_FINANCE_VERIFICATION";
  const lineItems = queueItem?.pendingLineItems || [];

  // Match queue items or full items
  const mergedLineItems = useMemo(() => {
    const baseItems = fullLineItems?.length ? fullLineItems : lineItems;
    if (!baseItems.length) return [];
    return baseItems.map(item => {
      const qi = lineItems.find(li => li.lineItemId === item.lineItemId) || {};
      return { ...item, ...qi };
    });
  }, [lineItems, fullLineItems]);

  useEffect(() => {
    if (!isOpen) return;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = "";
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) {
      setSelectedLineItemId(null);
      return;
    }
    if (mergedLineItems.length && !mergedLineItems.some((l) => l.lineItemId === selectedLineItemId)) {
      setSelectedLineItemId(mergedLineItems[0].lineItemId);
    }
  }, [isOpen, reportId, mergedLineItems]);

  useEffect(() => {
    if (selectedLineItemId) setViewedIds((prev) => (prev.has(selectedLineItemId) ? prev : new Set(prev).add(selectedLineItemId)));
  }, [selectedLineItemId]);

  useEffect(() => {
    // A new report starts with nothing opened or ticked.
    setViewedIds(new Set());
    setPickedIds(new Set());
  }, [reportId]);

  useEffect(() => {
    if (!isOpen) return undefined;
    const onKeyDown = (e) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, onClose]);

  const reviewsByLineItem = useMemo(() => {
    const map = new Map();
    (lineItemReviews || []).forEach((r) => map.set(r.lineItemId, r));
    return map;
  }, [lineItemReviews]);

  const selectedLine = mergedLineItems.find((l) => l.lineItemId === selectedLineItemId) || null;
  const selectedReview = selectedLine ? reviewsByLineItem.get(selectedLine.lineItemId) : null;
  const selectedViolations = normalizeViolations(selectedLine);
  const hasPolicyWarnings = selectedViolations.length > 0;

  const employeeId = queueItem?.employeeId || fullReport?.employeeId;
  const reportNumber = queueItem?.reportNumber || fullReport?.reportNumber;
  const title = fullReport?.title;
  const businessPurpose = fullReport?.businessPurpose;
  const costCenterName = queueItem?.costCenterName || queueItem?.costCenter || queueItem?.costCenterCode || queueItem?.departmentName || fullReport?.costCenterName || fullReport?.costCenter;
  const submittedAt = queueItem?.submittedAt || queueItem?.createdAt || queueItem?.submittedDate || fullReport?.submittedAt || fullReport?.createdAt;
  const totalAmount = queueItem?.totalAmount ?? fullReport?.totalAmount;
  // Report totals are in the base currency (queue items and report.baseCurrencyCode say so).
  const currencyCode = queueItem?.currencyCode || fullReport?.baseCurrencyCode || fullReport?.currencyCode;

  const isMutating = verifyLineItem.isPending || queryLineItem.isPending || adjustLineTax.isPending || bulkVerifying;
  const taxNeedsConfirmation = needsTaxConfirmation(selectedLine);
  const taxChecked = !!selectedLine && taxCheckedIds.has(selectedLine.lineItemId);
  const canAct = reportStatus === "PENDING_FINANCE_VERIFICATION";

  const DECIDED = ["VERIFIED", "APPROVED", "QUERIED", "NEEDS_CORRECTION"];
  const isDecided = (line) => DECIDED.includes(reviewsByLineItem.get(line.lineItemId)?.status);
  /** Why a line can't be ticked yet, or null when it can. */
  const pickBlocker = (line) => {
    if (!canAct || isDecided(line)) return "Already decided";
    if (!isLineEligible(line)) return "This line cannot be verified as it is";
    const open = line.lineItemId === selectedLineItemId;
    if (!open && !viewedIds.has(line.lineItemId)) return "Open this line and check it against the receipt first";
    // A flagged tax is confirmed by ticking the line while it is open (same as "I checked this line's tax").
    if (!open && needsTaxConfirmation(line) && !taxCheckedIds.has(line.lineItemId)) return "Open this line and check its tax first";
    return null;
  };
  const pickedLines = mergedLineItems.filter((l) => pickedIds.has(l.lineItemId) && !pickBlocker(l));
  const pendingLines = mergedLineItems.filter((l) => canAct && !isDecided(l) && isLineEligible(l));
  const currentIndex = mergedLineItems.findIndex((l) => l.lineItemId === selectedLineItemId);
  const togglePick = (line) => {
    const id = line.lineItemId;
    const adding = !pickedIds.has(id);
    setPickedIds((prev) => {
      const next = new Set(prev);
      if (adding) next.add(id);
      else next.delete(id);
      return next;
    });
    if (adding && needsTaxConfirmation(line)) setTaxCheckedIds((prev) => new Set(prev).add(id));
  };
  const openAt = (index) => {
    const line = mergedLineItems[index];
    if (line) setSelectedLineItemId(line.lineItemId);
  };
  /** The next line after the open one still waiting for a decision and not yet ticked (wraps round). */
  const nextToCheck = (afterId, picked = pickedIds) => {
    const from = mergedLineItems.findIndex((l) => l.lineItemId === afterId);
    const ordered = [...mergedLineItems.slice(from + 1), ...mergedLineItems.slice(0, Math.max(from, 0))];
    return ordered.find((l) => pendingLines.includes(l) && !picked.has(l.lineItemId)) || null;
  };
  // "Check & Next": the open line has been checked against its receipt, so tick it and open the next one.
  const checkAndNext = () => {
    if (!selectedLine) return;
    const id = selectedLine.lineItemId;
    const picked = new Set(pickedIds).add(id);
    setPickedIds(picked);
    if (taxNeedsConfirmation) setTaxCheckedIds((prev) => new Set(prev).add(id));
    const next = nextToCheck(id, picked);
    if (next) setSelectedLineItemId(next.lineItemId);
  };
  const canCheckOpenLine = !!selectedLine && !pickBlocker(selectedLine) && (!taxNeedsConfirmation || taxChecked);
  const openLinePicked = !!selectedLine && pickedIds.has(selectedLine.lineItemId);

  if (!isOpen) return null;

  const handleBulkVerify = async () => {
    setBulkVerifying(true);
    let done = 0;
    try {
      // One at a time, so a failure stops the rest and says which line failed.
      for (const line of pickedLines) {
        await verifyLineItem.mutateAsync({ reportId, lineItemId: line.lineItemId, taxChecked: taxCheckedIds.has(line.lineItemId) });
        done += 1;
      }
      showStatusToast(`${done} line item${done === 1 ? "" : "s"} verified`, "success");
      setPickedIds(new Set());
    } catch (err) {
      const failed = pickedLines[done];
      showStatusToast(
        `${done} verified. ${failed?.merchantName || "A line"} could not be verified: ${err.response?.data?.message || "please try again"}`,
        "error",
      );
    } finally {
      setBulkVerifying(false);
    }
  };

  const handleVerify = () => {
    if (!selectedLine) return;
    verifyLineItem.mutate(
      { reportId, lineItemId: selectedLine.lineItemId, taxChecked },
      {
        onSuccess: async () => {
          showStatusToast("Line item verified successfully", "success");
        },
        onError: (err) => showStatusToast(err.response?.data?.message || "Failed to verify line item", "error"),
      }
    );
  };

  const handleAdjustTax = (payload) => {
    if (!adjustingLine) return;
    adjustLineTax.mutate(
      { reportId, lineItemId: adjustingLine.lineItemId, payload },
      {
        onSuccess: () => {
          showStatusToast("Tax adjusted", "success");
          setAdjustingLine(null);
        },
        onError: (err) => showStatusToast(err.response?.data?.message || "Failed to adjust tax", "error"),
      }
    );
  };

  return (
    <div className="fixed inset-0 z-[65] flex flex-col bg-white">
      <header className="flex shrink-0 items-center justify-between border-b border-gray-200 px-4 py-3 sm:px-6">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="truncate text-base font-semibold text-gray-900">{reportNumber || "Expense Report"}</h2>
            {reportStatus && <ApprovalStatusPill status={reportStatus} label={approvalStatus?.currentLevelDisplayName ? `Pending ${approvalStatus.currentLevelDisplayName}` : undefined} />}
          </div>
          {title && <p className="mt-0.5 truncate text-sm text-gray-500">{title}</p>}
        </div>
        <button type="button" onClick={onClose} className="shrink-0 rounded-full p-2 text-gray-400 hover:bg-gray-100 hover:text-gray-600">
          <X className="h-5 w-5" />
        </button>
      </header>

      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto md:flex-row md:overflow-hidden">
        <div className="h-[42vh] shrink-0 border-b border-gray-200 p-3 md:h-auto md:w-[42%] md:border-b-0 md:border-r md:p-4">
          <ReceiptViewer lineItemId={selectedLine?.lineItemId} />
        </div>

        <div className="flex min-h-0 flex-1 flex-col md:w-[58%]">
          <div className="flex-1 space-y-4 overflow-y-auto p-4 sm:p-6">
            {mergedLineItems.length > 1 && (
              <LineStepper
                lines={mergedLineItems}
                currentIndex={currentIndex}
                onOpen={openAt}
                stateOf={(line) => {
                  const status = reviewsByLineItem.get(line.lineItemId)?.status;
                  if (status === "VERIFIED" || status === "APPROVED") return "verified";
                  if (status === "QUERIED" || status === "NEEDS_CORRECTION") return "returned";
                  if (pickedIds.has(line.lineItemId) && !pickBlocker(line)) return "selected";
                  if (viewedIds.has(line.lineItemId)) return "viewed";
                  return "new";
                }}
                selectedCount={pickedLines.length}
                pendingCount={pendingLines.length}
              />
            )}

            <Section icon={<User className="h-4 w-4 text-gray-400" />} title="Employee Information">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Field label="Employee" value={<EmployeeLabel employeeId={employeeId} />} />
                <Field label="Report ID" value={reportNumber} />
                <Field label="Submitted" value={formatDate(submittedAt)} />
                <Field label="Cost Center" value={costCenterName} />
              </div>
              {businessPurpose && (
                <div className="mt-3 border-t border-gray-100 pt-3">
                  <Field label="Business Purpose" value={businessPurpose} />
                </div>
              )}
              {fullReport?.lateSubmissionReason && (
                <p className="mt-3 rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-900">
                  <span className="font-semibold">Submitted after the deadline.</span> Employee&apos;s reason: {fullReport.lateSubmissionReason}
                </p>
              )}
              <CardLimitBanner reportId={reportId} enabled={isOpen} className="mt-3" />
            </Section>

            {selectedLine ? (
              <>
                <Section icon={<FileText className="h-4 w-4 text-gray-400" />} title="Expense Information">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <Field label="Merchant" value={selectedLine.merchantName} />
                    <Field label="Category" value={selectedLine.categoryName} />
                    <Field label="Paid with" value={paymentMethodText(selectedLine)} />
                    <Field label="Date" value={formatDate(selectedLine.expenseDate)} />
                    <Field
                      label="Verification Status"
                      value={<LineReviewStatusBadge state={deriveLineReviewState(selectedReview, hasPolicyWarnings)} />}
                    />

                    {selectedLine.clientBillable && (
                      <Field
                        label="Client Billable"
                        value={
                          <span className="inline-flex items-center rounded bg-indigo-100 px-2 py-0.5 text-xs font-semibold text-indigo-800">
                            Billable
                          </span>
                        }
                      />
                    )}
                  </div>
                  {selectedLine.description && (
                    <div className="mt-3 border-t border-gray-100 pt-3">
                      <Field label="Description" value={selectedLine.description} />
                    </div>
                  )}

                  <LineAllocationDetails
                    lineItemId={selectedLine.lineItemId}
                    allocationReason={selectedLine.allocationReason}
                    baseCurrencyCode={selectedLine.baseCurrencyCode || selectedLine.currencyCode}
                  />

                  {!isLineEligible(selectedLine) && selectedLine.ineligibleReason && (
                    <div className="mt-3 border-t border-gray-100 pt-3 flex items-start gap-2 text-sm text-rose-700 font-medium bg-rose-50 p-2.5 rounded-lg border border-rose-200">
                      <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />
                      <div>
                        <p className="text-xs uppercase text-rose-500 font-semibold tracking-wider">Ineligibility Reason</p>
                        <p className="mt-0.5">{selectedLine.ineligibleReason}</p>
                      </div>
                    </div>
                  )}
                </Section>

                <Section icon={<Landmark className="h-4 w-4 text-gray-400" />} title="GL Account">
                  <GlAccountDetails line={selectedLine} review={selectedReview} />
                </Section>

                <Section icon={<Wallet className="h-4 w-4 text-gray-400" />} title="Amount">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <Field label="Gross Amount" value={formatMoney(selectedLine.amount, selectedLine.currencyCode)} />
                    <Field label="Report Total" value={formatMoney(totalAmount, currencyCode)} />
                  </div>
                </Section>

                <Section icon={<Wallet className="h-4 w-4 text-gray-400" />} title="Tax">
                  <FinanceTaxPanel
                    line={selectedLine}
                    reportId={reportId}
                    canAdjust={canAct && canAdjustTax && !!selectedLine.tax}
                    onAdjust={() => setAdjustingLine(selectedLine)}
                  />
                </Section>

                {selectedViolations.length > 0 && (
                  <PolicyResultBanner lineStatus={selectedLine.lineStatus} policyWarnings={selectedViolations} audience="reviewer" />
                )}
              </>
            ) : (
              <Section icon={<FileText className="h-4 w-4 text-gray-400" />} title="Expense Information">
                <p className="text-sm text-gray-400">No line item details available for this report.</p>
              </Section>
            )}

            {/* A report raised against a cash advance settles that one advance automatically on approval - shown read-only. */}
            {fullReport?.cashAdvanceId && (
              <Section icon={<Wallet className="h-4 w-4 text-gray-400" />} title="Cash advance offset">
                <CashAdvanceOffsetSection
                  cashAdvanceId={fullReport.cashAdvanceId}
                  reportTotal={fullReport?.totalAmount}
                  currencyCode={fullReport?.currencyCode}
                />
              </Section>
            )}

            <Section icon={<Landmark className="h-4 w-4 text-gray-400" />} title="Approval Progress">
              <FinanceApprovalLevelTimeline reportId={reportId} reportStatus={reportStatus} />
            </Section>
          </div>

          {canAct && (
            <div className="sticky bottom-0 shrink-0 space-y-2 border-t border-gray-200 bg-white p-3 sm:p-4 sm:pr-24">
              {taxNeedsConfirmation && (
                <label className="flex items-center gap-2 text-xs text-gray-700">
                  <input
                    type="checkbox"
                    className="h-4 w-4 accent-emerald-600"
                    checked={taxChecked}
                    onChange={(e) => {
                      const id = selectedLine.lineItemId;
                      setTaxCheckedIds((prev) => {
                        const next = new Set(prev);
                        if (e.target.checked) next.add(id);
                        else next.delete(id);
                        return next;
                      });
                      // An unconfirmed tax can't stay in the bulk selection.
                      if (!e.target.checked) setPickedIds((prev) => { const next = new Set(prev); next.delete(id); return next; });
                    }}
                  />
                  I checked this line&apos;s tax against the receipt
                </label>
              )}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <Button variant="outline" size="small" disabled={isMutating || !selectedLine} onClick={() => setQueryingLine(selectedLine)}>
                    <MessageSquareWarning className="h-4 w-4" /> Request Correction
                  </Button>
                  {selectedLine?.tax && (
                    <Button
                      variant="outline"
                      size="small"
                      disabled={isMutating}
                      onClick={() => setQueryingLine({ ...selectedLine, correctionCategory: "TAX_MISMATCH" })}
                    >
                      <MessageSquareWarning className="h-4 w-4" /> Request Tax Correction
                    </Button>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {mergedLineItems.length > 1 ? (
                    openLinePicked ? (
                      <Button variant="outline" size="small" disabled={isMutating} onClick={() => togglePick(selectedLine)} title="Take this line out of the selection">
                        Unselect line
                      </Button>
                    ) : (
                      <Button
                        variant="outline"
                        size="small"
                        disabled={isMutating || !canCheckOpenLine}
                        onClick={checkAndNext}
                        title={taxNeedsConfirmation && !taxChecked ? "Confirm you checked this line's tax first" : "Mark this line as checked and open the next one"}
                        data-check-next
                      >
                        <Check className="h-4 w-4" /> Check &amp; Next
                      </Button>
                    )
                  ) : (
                    <Button
                      variant="success"
                      size="small"
                      disabled={isMutating || !selectedLine || !isLineEligible(selectedLine) || (taxNeedsConfirmation && !taxChecked)}
                      loading={verifyLineItem.isPending && !bulkVerifying}
                      onClick={handleVerify}
                    >
                      <Check className="h-4 w-4" /> Verify Line
                    </Button>
                  )}
                  {mergedLineItems.length > 1 && (
                    <Button
                      variant="success"
                      size="small"
                      disabled={isMutating || pickedLines.length === 0}
                      loading={bulkVerifying}
                      loadingText="Verifying..."
                      onClick={handleBulkVerify}
                      title={pickedLines.length === 0 ? "Tick the lines you have checked to verify them together" : undefined}
                      data-bulk-verify
                    >
                      <Check className="h-4 w-4" /> Verify Selected ({pickedLines.length})
                    </Button>
                  )}
                </div>
              </div>
            </div>
          )}

        </div>
      </div>

      <AdjustTaxModal
        isOpen={!!adjustingLine}
        onClose={() => setAdjustingLine(null)}
        line={adjustingLine}
        onSubmit={handleAdjustTax}
        submitting={adjustLineTax.isPending}
      />

      <CommentPromptModal
        // Remount per request so a tax correction's pre-filled text never carries over.
        key={queryingLine ? `${queryingLine.lineItemId}-${queryingLine.correctionCategory || "OTHER"}` : "closed"}
        isOpen={!!queryingLine}
        title={queryingLine?.correctionCategory === "TAX_MISMATCH" ? "Request tax correction" : "Request correction"}
        description="The employee will see this comment and can fix the line item details, then resubmit the report."
        contextLabel={queryingLine ? `Correcting: ${queryingLine.merchantName || queryingLine.categoryName || "Line item"} — ${formatMoney(queryingLine.amount, queryingLine.currencyCode)}` : ""}
        initialValue={queryingLine?.correctionCategory === "TAX_MISMATCH" ? taxCorrectionText(queryingLine) : ""}
        confirmLabel="Request Correction"
        confirmVariant="danger"
        isLoading={queryLineItem.isPending}
        onCancel={() => setQueryingLine(null)}
        onConfirm={(reason) => {
          queryLineItem.mutate(
            { reportId, lineItemId: queryingLine.lineItemId, reason, category: queryingLine.correctionCategory || "OTHER" },
            {
              onSuccess: () => {
                showStatusToast("Correction requested — the report has been returned to the employee.", "success");
                setQueryingLine(null);
                onClose();
              },
              onError: (err) => showStatusToast(err.response?.data?.message || "Failed to request correction", "error"),
            }
          );
        }}
      />
    </div>
  );
}

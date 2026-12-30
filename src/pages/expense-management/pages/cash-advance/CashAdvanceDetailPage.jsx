import React, { useCallback, useEffect, useRef, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { AlertTriangle, ArrowLeft, CheckCircle2, DollarSign, Send, XCircle } from "lucide-react";
import Breadcrumb from "@/components/Breadcrumb/Breadcrumb";
import Button from "@/components/Button/Button";
import LoadingSpinner from "@/components/LoadingSpinner";
import { showStatusToast } from "@/components/toastfy/toast";
import { cashAdvanceApi } from "@/pages/expense-management/api/cashAdvanceApi";
import { recoveryApi } from "@/pages/expense-management/api/recoveryApi";
import EmployeeLabel from "@/pages/expense-management/approval-engine/components/EmployeeLabel";
import { useAuth } from "@/contexts/AuthContext";
import SettleBalancePanel from "@/pages/expense-management/pages/cash-advance/components/SettleBalancePanel";
import MoneyMovements from "@/pages/expense-management/pages/cash-advance/components/MoneyMovements";
import { SETTLEMENT_LOCK, useSettlementLock } from "@/pages/expense-management/pages/cash-advance/components/settlementLock";
import CashAdvanceWorkflowStepper from "@/pages/expense-management/pages/cash-advance/components/CashAdvanceWorkflowStepper";
import RequestCardForTrip from "@/pages/expense-management/components/expense-reports/RequestCardForTrip";
import TripCardRequestPanel from "@/pages/expense-management/components/expense-reports/TripCardRequestPanel";
import AdvanceCardSummary from "@/pages/expense-management/pages/cash-advance/components/AdvanceCardSummary";
import { corporateCardApi } from "@/pages/expense-management/api/corporateCardApi";
import CashAdvanceAdjustmentCard from "@/pages/expense-management/pages/cash-advance/components/CashAdvanceAdjustmentCard";
import CashAdvanceApprovalPanel from "@/pages/expense-management/pages/cash-advance/components/CashAdvanceApprovalPanel";
import DecisionNotice from "@/pages/expense-management/pages/cash-advance/components/DecisionNotice";
import { openLinkedReports } from "@/pages/expense-management/pages/cash-advance/settlementFigures";
import AdvanceMoneySummary from "@/pages/expense-management/pages/cash-advance/components/AdvanceMoneySummary";
import { figuresForAdvance, isPaidOut } from "@/pages/expense-management/pages/cash-advance/useAdvanceFigures";
import { cardFigures } from "@/pages/expense-management/pages/cash-advance/cardSettlement";
import MyDeductionSchedule from "@/pages/expense-management/pages/cash-advance/components/MyDeductionSchedule";
import { canApproveAdvance } from "@/pages/expense-management/approval-engine/components/CashAdvanceApprovalsList";
import {
  formatDate,
  formatMoney,
  formatTripDates,
  getCostCenterValue,
  getStatusBadge,
  activeLinkedReport,
  linkedExpensesPath,
} from "@/pages/expense-management/pages/cash-advance/cashAdvanceDisplay";

const APPROVALS_PATH = "/expense-management/approvals";
const MY_ADVANCES_PATH = "/expense-management/cash-advance/my";
const SETTLEMENT_PATH = "/expense-management/cash-advance/settlement";

// Same report number format the approvals list shows (ADV-<advance id>)
const formatAdvanceNumber = (adv) => {
  const raw = adv?.advanceId || adv?.id || "";
  const str = String(raw).toUpperCase();
  if (!str) return "ADV-—";
  return str.startsWith("ADV-") ? str : `ADV-${str}`;
};

// One page serves three views, chosen by the URL:
//   employee   /cash-advance/my/...          (My Advances)
//   approver   /approvals/cash-advance/...   (Approvals)
//   settlement /cash-advance/settlement/...  (Settlement)
export default function CashAdvanceDetailPage() {
  const { advanceId } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const { user, hasRole } = useAuth();

  const isApprovalView = location.pathname.startsWith(APPROVALS_PATH);
  const isSettlementView = location.pathname.startsWith(SETTLEMENT_PATH);

  const backPath = isApprovalView ? APPROVALS_PATH : isSettlementView ? SETTLEMENT_PATH : MY_ADVANCES_PATH;
  const backLabel = isApprovalView
    ? "Back to Approvals"
    : isSettlementView
      ? "Back to Settlement"
      : "Back to My Advances";

  const parentCrumb = isApprovalView
    ? { label: "Approvals", to: APPROVALS_PATH }
    : isSettlementView
      ? { label: "Settlement", to: SETTLEMENT_PATH }
      : { label: "Cash Advance", to: MY_ADVANCES_PATH };

  const breadcrumbs = [
    {
      label: "Expense Management",
      to: "/expense-management/dashboard",
    },
    parentCrumb,
    { label: "Details" },
  ];

  const [advance, setAdvance] = useState(null);
  // Company-card request status for this advance, reported by the header's RequestCardForTrip.
  const [cardStatus, setCardStatus] = useState(null);
  // The same card story, read-only, for everyone who can open the advance (manager and Finance too). Null when no
  // card was asked for or given, so the card sections stay hidden.
  const [cardHistory, setCardHistory] = useState(null);
  const [loadError, setLoadError] = useState("");
  const [settlement, setSettlement] = useState(null);
  // A carry-forward the employee has chosen: shown in Money Movement at once, before it moves to the next advance.
  const carryLock = useSettlementLock(advanceId);
  const carryForwardReady = carryLock.kind === SETTLEMENT_LOCK.CARRY_FORWARD ? carryLock.amount : 0;
  const [utilization, setUtilization] = useState(null);
  // Amount Payroll has actually deducted for this advance, summed for the money-movement cards.
  const [salaryDeducted, setSalaryDeducted] = useState(0);

  useEffect(() => {
    const id = advance?.advanceId || advanceId;
    if (!id) return undefined;
    let cancelled = false;
    Promise.resolve()
      .then(() => recoveryApi.listSalaryDeductions(id))
      .then((list) => {
        const rows = Array.isArray(list) ? list : list?.content ?? [];
        // Only what Payroll confirmed has been deducted. A request that is still waiting for Payroll is not a deduction yet.
        const total = rows
          .filter((r) => r.status === "PAYROLL_CONFIRMED")
          .reduce((sum, r) => sum + Number(r.actualAmountDeducted || 0), 0);
        if (!cancelled) setSalaryDeducted(total);
      })
      .catch(() => {
        if (!cancelled) setSalaryDeducted(0);
      });
    return () => {
      cancelled = true;
    };
  }, [advance?.advanceId, advanceId]);
  useEffect(() => {
    const id = advance?.advanceId || advanceId;
    if (!id) return undefined;
    let cancelled = false;
    corporateCardApi
      .advanceCardHistory(id)
      .then((data) => !cancelled && setCardHistory(data?.progress ? data : null))
      .catch(() => !cancelled && setCardHistory(null));
    return () => {
      cancelled = true;
    };
  }, [advance?.advanceId, advanceId]);

  const [loading, setLoading] = useState(true);
  // Set once the advance has loaded. After that, a refresh (e.g. after an action) runs in the background:
  // the page stays on screen, so open panels keep their state and a failed refresh doesn't turn into "not found".
  const loadedIdRef = useRef(null);

  const fetchAdvance = useCallback(async () => {
    const isRefresh = loadedIdRef.current === advanceId;
    if (!isRefresh) setLoading(true);

    // Only a failure to load the advance itself means "not found". A failed settlement or utilization call keeps the
    // page open and shows the server's message, so the real cause is visible.
    let response;
    try {
      response = await cashAdvanceApi.getById(advanceId);
    } catch (error) {
      console.error("Failed to load cash advance:", error);
      if (isRefresh) {
        showStatusToast(error.response?.data?.message || "Could not refresh the cash advance", "error", 8000);
        return;
      }
      // Show the server's reason (for example, a permission message) instead of implying the record is missing.
      setLoadError(error.response?.data?.message || "Cash advance not found.");
      setAdvance(null);
      setLoading(false);
      return;
    }
    loadedIdRef.current = advanceId;

    setLoadError("");
    setAdvance(response?.data?.data ?? response?.data ?? null);

    // Figures load on both the employee and the settlement routes, so the same balance is shown in each.
    {
      try {
        const [settlementResponse, utilizationResponse] = await Promise.all([
          cashAdvanceApi.getSettlement(advanceId),
          cashAdvanceApi.getUtilization(advanceId),
        ]);
        setSettlement(settlementResponse?.data?.data ?? settlementResponse?.data ?? null);
        setUtilization(utilizationResponse?.data?.data ?? utilizationResponse?.data ?? null);
      } catch (error) {
        console.error("Failed to load settlement figures:", error);
        showStatusToast(error.response?.data?.message || "Could not load the settlement figures", "error", 8000);
      }
    }

    setLoading(false);
  }, [advanceId, isSettlementView]);

  useEffect(() => {
    fetchAdvance();
  }, [fetchAdvance]);

  if (loading) {
    return (
      <div className="flex justify-center py-16">
        <LoadingSpinner />
      </div>
    );
  }

  if (!advance) {
    return (
      <div className="space-y-4">
        <Breadcrumb items={breadcrumbs} />

        <div className="rounded-xl border border-gray-200 bg-white p-6 text-center shadow-sm">
          <p className="text-sm text-gray-700">{loadError || "Cash advance not found."}</p>

          <Button variant="outline" onClick={() => navigate(backPath)} className="mt-4 text-xs">
            {backLabel}
          </Button>
        </div>
      </div>
    );
  }

  const status = (advance.status || "").toUpperCase();

  // Settlement figures: prefer the settlement endpoint, fall back to the advance itself
  const verifiedExpenses = settlement?.totalAdjustedAmount ?? advance.verifiedExpenseAmount ?? 0;
  const outstanding = settlement?.outstandingBalance ?? advance.outstandingBalance ?? 0;
  // A company card request: no cash was paid, so it is settled on its card spend above the limit, not a cash balance.
  const isCardRequest = String(advance.requestType || "").toUpperCase() === "CORPORATE_CARD";
  const cardMoney = isCardRequest ? cardFigures(advance, utilization) : null;
  const closedWithBalance = status === "CLOSED" && Number(isCardRequest ? cardMoney.outstanding : outstanding) > 0;
  // Where a card trip really is: the card's status stays CARD_ISSUED while its expense report moves on, so the stage is
  // read from the linked report and the amount still to recover.
  const stepperStatus = (() => {
    if (!isCardRequest || ["CLOSED", "SETTLED", "REJECTED", "CANCELLED"].includes(status)) return advance.status;
    const reports = utilization?.linkedReports || [];
    if (reports.length === 0) return advance.status;
    if (reports.some((r) => String(r.reportStatus).toUpperCase() === "DRAFT")) return "RECONCILIATION_PENDING";
    if (cardMoney.inApproval > 0) return "UNDER_REVIEW";
    return cardMoney.outstanding > 0 ? "SETTLEMENT_PENDING" : advance.status;
  })();
  // The employee's own view of their advance (the card panel then speaks to them).
  const isOwnView = !isApprovalView && !isSettlementView && !!user?.employeeId && user.employeeId === advance.employeeId;
  // The owner's live request status (updated when they send a request) wins; otherwise the read-only history.
  const shownCardStatus = isOwnView && cardStatus?.progress ? cardStatus : cardHistory;

  // Statuses in which the backend accepts a repayment (matches CashAdvanceServiceImpl.repay)
  const repayableStatuses = [
    "DISBURSED", "IN_PROGRESS", "RECONCILIATION_PENDING", "SUBMITTED_FOR_REVIEW", "UNDER_REVIEW", "APPROVED",
    "SETTLEMENT_PENDING", "EXPENSE_SUBMITTED", "EXPENSE_VERIFIED", "ADJUSTED", "PARTIALLY_SETTLED",
    "PARTIALLY_ADJUSTED", "OVERDUE",
  ];
  // Repayments are recorded by Finance (the backend enforces the same rule)
  const canRecordRepayment = hasRole(["Finance", "FINANCE", "FINANCE_EXECUTIVE", "Admin", "ADMIN"]);
  const canRepay =
    isSettlementView && canRecordRepayment && repayableStatuses.includes(status) && Number(outstanding) > 0;
  const currencyCode = advance.currencyCode || "INR";

  // Checked before the request is sent. The backend checks again and is the authority.

  const Fact = ({ label, children, wide = false }) => (
    <div className={`min-w-0 ${wide ? "sm:col-span-2" : ""}`}>
      <dt className="text-[11px] font-medium text-gray-400">{label}</dt>
      <dd className="mt-0.5 text-sm text-gray-800">{children}</dd>
    </div>
  );

  return (
    <div className="space-y-4">
      <Breadcrumb items={breadcrumbs} />

      {/* Header: what this advance is and where it stands */}
      <div className="flex flex-col gap-3 rounded-xl border border-gray-200 bg-white p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-start gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#0A0082]/10 text-[#0A0082]">
            <DollarSign size={20} />
          </span>
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-gray-400">
              {isSettlementView ? "Settlement & Lifecycle" : "Cash Advance"}
            </p>
            <h1 className="truncate text-lg font-bold text-[#0a174e]">{advance.title || "Cash Advance"}</h1>
            <div className="mt-1 flex flex-wrap items-center gap-2">
              {getStatusBadge(advance.status)}
              <span className="font-mono text-[11px] text-gray-400">{formatAdvanceNumber(advance)}</span>
            </div>
          </div>
        </div>

        <div className="flex shrink-0 flex-wrap gap-2">
          {/* Only on the owner's own view; the server also refuses anyone else */}
          {!isApprovalView && !isSettlementView && !!user?.employeeId && user.employeeId === advance.employeeId && (
            <RequestCardForTrip tripType="CASH_ADVANCE" tripId={advance.advanceId || advanceId} onStatus={setCardStatus} />
          )}
          <Button variant="outline" onClick={() => navigate(backPath)} className="shrink-0 text-xs">
            <ArrowLeft size={13} className="mr-1.5" /> {backLabel}
          </Button>
        </div>
      </div>

      {closedWithBalance && (
        <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
          <AlertTriangle size={16} className="mt-0.5 shrink-0" />
          <p>
            This advance is marked Closed, but {formatMoney(outstanding, currencyCode)} is still
            outstanding. A closed advance should have a zero balance. Check the audit trail before relying on this status.
          </p>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {/* Left: details, progress and the actions for this stage */}
        <div className="min-w-0 space-y-4 text-xs lg:col-span-2">
          <section className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
            <h3 className="mb-3 text-sm font-bold text-[#0a174e]">Details</h3>
            <dl className="grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2">
              <Fact label="Employee">
                <span className="font-semibold"><EmployeeLabel employeeId={advance.employeeId || advance.employee_id} showIdSubtext /></span>
              </Fact>
              <Fact label="Cost center"><span className="font-semibold">{getCostCenterValue(advance)}</span></Fact>
              <Fact label="Trip dates">{formatTripDates(advance)}</Fact>
              <Fact label="Needed by">{formatDate(advance.neededByDate)}</Fact>
              <Fact label="Settlement due">{formatDate(advance.settlementDueDate)}</Fact>
              <Fact label="Report #"><span className="font-mono text-xs text-[#0A0082] break-all">{formatAdvanceNumber(advance)}</span></Fact>
              <Fact label="Purpose / business justification" wide>
                <span className="whitespace-pre-line leading-relaxed">{advance.purpose || "No justification provided."}</span>
              </Fact>
              {advance.notes && (
                <Fact label="Notes & remarks" wide>
                  <span className="text-gray-700">{advance.notes}</span>
                </Fact>
              )}
            </dl>
          </section>

          <TripCardRequestPanel status={shownCardStatus} viewer={isOwnView ? "owner" : "reviewer"} />

          {/* 7-Stage Workflow Lifecycle Stepper */}
          <CashAdvanceWorkflowStepper
            currentStatus={stepperStatus}
            paidOut={isPaidOut(advance)}
            linkedExpenseReport={advance.linkedExpenseReport}
          />

          {!isSettlementView && (
            <DecisionNotice
              advance={advance}
              isOwner={!!user?.employeeId && user.employeeId === advance.employeeId}
              onChanged={fetchAdvance}
            />
          )}

          {/* Server-calculated utilization from the linked expense reports (settlement view only; figures are not recalculated here) */}
          {isSettlementView && utilization && (
            <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm space-y-4">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-bold uppercase tracking-wider text-[#0a174e]">Utilization from expense reports</h4>
                <span className="text-[11px] font-semibold text-gray-600">Closure: {utilization.closureStatus?.replace(/_/g, " ")}</span>
              </div>

              {Number(utilization.reimbursementOwedAmount) > 0 && (
                <p className="text-xs font-semibold text-amber-700">
                  Awaiting employee reimbursement:{" "}
                  {formatMoney(utilization.reimbursementOwedAmount, utilization.currencyCode || currencyCode)}.
                  This advance closes once it is paid.
                </p>
              )}

              {!utilization.balanceConsistent && !isCardRequest && (
                <p className="text-xs font-semibold text-rose-700">
                  Stored outstanding balance does not match the ledger. Check the adjustments and repayments before closing.
                </p>
              )}

              {utilization.linkedReports?.length > 0 && (
                <div className="overflow-x-auto">
                  <table className="min-w-full text-xs">
                    <thead>
                      <tr className="text-left text-gray-500">
                        <th className="py-1.5 pr-4 font-semibold">Report</th>
                        <th className="py-1.5 pr-4 font-semibold">Status</th>
                        <th className="py-1.5 pr-4 font-semibold text-right">Claimed</th>
                        <th className="py-1.5 font-semibold text-right">Reserved</th>
                      </tr>
                    </thead>
                    <tbody>
                      {utilization.linkedReports.map((r) => (
                        <tr key={r.reportId} className="border-t border-gray-100">
                          <td className="py-1.5 pr-4 font-mono">{r.reportNumber}</td>
                          <td className="py-1.5 pr-4">{r.reportStatus?.replace(/_/g, " ")}</td>
                          <td className="py-1.5 pr-4 text-right">{formatMoney(r.claimedAmount ?? 0, utilization.currencyCode || "INR")}</td>
                          <td className="py-1.5 text-right">{formatMoney(r.reservedAmount ?? 0, utilization.currencyCode || "INR")}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {utilization.categories?.length > 0 && (
                <div className="overflow-x-auto">
                  <table className="min-w-full text-xs">
                    <thead>
                      <tr className="text-left text-gray-500">
                        <th className="py-1.5 pr-4 font-semibold">Category</th>
                        <th className="py-1.5 pr-4 font-semibold text-right">Lines</th>
                        <th className="py-1.5 pr-4 font-semibold text-right">Claimed</th>
                        <th className="py-1.5 pr-4 font-semibold text-right">Approved</th>
                        <th className="py-1.5 pr-4 font-semibold text-right">Returned</th>
                        <th className="py-1.5 font-semibold text-right">Missing receipts</th>
                      </tr>
                    </thead>
                    <tbody>
                      {utilization.categories.map((c) => (
                        <tr key={c.categoryId ?? c.categoryName} className="border-t border-gray-100">
                          <td className="py-1.5 pr-4">{c.categoryName}</td>
                          <td className="py-1.5 pr-4 text-right">{c.lineCount}</td>
                          <td className="py-1.5 pr-4 text-right">{formatMoney(c.claimedAmount ?? 0, utilization.currencyCode || "INR")}</td>
                          <td className="py-1.5 pr-4 text-right">{formatMoney(c.approvedAmount ?? 0, utilization.currencyCode || "INR")}</td>
                          <td className="py-1.5 pr-4 text-right">{formatMoney(c.returnedAmount ?? 0, utilization.currencyCode || "INR")}</td>
                          <td className={`py-1.5 text-right ${c.missingReceiptCount > 0 ? "font-semibold text-rose-700" : ""}`}>{c.missingReceiptCount}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* Stage 6 Adjustment Card */}
          {isCardRequest && utilization && (
            <CashAdvanceAdjustmentCard
              card={cardMoney}
              currencyCode={currencyCode}
              status={advance.status}
            />
          )}

          {!isCardRequest && ["DISBURSED", "EXPENSE_SUBMITTED", "EXPENSE_VERIFIED", "PARTIALLY_ADJUSTED", "ADJUSTED", "SETTLED", "SETTLEMENT_PENDING", "CLOSED"].includes(status) && (
            <CashAdvanceAdjustmentCard
              advanceAmount={advance.amount}
              verifiedExpenseAmount={verifiedExpenses}
              currencyCode={currencyCode}
              status={advance.status}
              outstandingBalance={outstanding}
              carriedOutAmount={advance.carriedOutAmount ?? 0}
              carryForwardReady={carryForwardReady}
              salaryDeductedAmount={salaryDeducted}
              expenseReport={advance.linkedExpenseReport}
            />
          )}

          {isSettlementView && settlement && !isCardRequest && (
            <section className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
              <h4 className="mb-3 text-xs font-bold uppercase tracking-wider text-[#0a174e]">Transaction history</h4>
              <MoneyMovements
                settlement={settlement}
                currencyCode={currencyCode}
                advanceId={advance.advanceId || advance.id || advanceId}
                carriedOut={advance.carriedOutAmount ?? 0}
                carryForwardReady={carryForwardReady}
                salaryDeducted={salaryDeducted}
                expensesApproved={verifiedExpenses}
                expensesInApproval={openLinkedReports(utilization?.linkedReports).reduce((t, r) => t + Number(r.claimedAmount || 0), 0)}
                stillOutstanding={utilization?.settleableAmount}
              />
            </section>
          )}

          {!!user?.employeeId && user.employeeId === advance.employeeId && (
            <MyDeductionSchedule advanceId={advance.advanceId || advance.id || advanceId} />
          )}

          {isSettlementView && isCardRequest && canRecordRepayment && status !== "CLOSED" && cardMoney.outstanding > 0 && (
            <SettleBalancePanel
              advanceId={advance.advanceId || advance.id || advanceId}
              advanceNumber={formatAdvanceNumber(advance)}
              outstanding={cardMoney.outstanding}
              settleable={utilization?.settleableAmount}
              currencyCode={currencyCode}
              onSettled={() => {
                fetchAdvance();
                carryLock.reload();
              }}
              linkedReports={utilization?.linkedReports}
              card={cardMoney}
            />
          )}

          {canRepay && !isCardRequest && (
            <SettleBalancePanel
              advanceId={advance.advanceId || advance.id || advanceId}
              advanceNumber={formatAdvanceNumber(advance)}
              outstanding={outstanding}
              settleable={utilization?.settleableAmount}
              currencyCode={currencyCode}
              onSettled={() => {
                fetchAdvance();
                carryLock.reload();
              }}
              linkedReports={utilization?.linkedReports}
              salaryOnly={Boolean(cardHistory)}
            />
          )}

          {!isApprovalView && !isSettlementView && ["DISBURSED", "IN_PROGRESS", "EXPENSE_SUBMITTED", "EXPENSE_VERIFIED", "SETTLEMENT_PENDING", "PARTIALLY_ADJUSTED", "PARTIALLY_SETTLED", "OVERDUE"].includes(status) && isPaidOut(advance) && Number(outstanding) > 0 && (
            <div>
              {/* An advance gets one expense report: open it to add expenses, or create it the first time. */}
              <Button
                variant="primary"
                onClick={() => navigate(linkedExpensesPath(advance, utilization?.linkedReports))}
                title={
                  activeLinkedReport(advance, utilization?.linkedReports)
                    ? "Open the expense report linked to this advance to add expenses"
                    : "Create an expense report for this advance"
                }
                className="text-xs bg-indigo-600 hover:bg-indigo-700 text-white"
              >
                <Send size={13} className="mr-1.5" />
                {activeLinkedReport(advance, utilization?.linkedReports)
                  ? "Stage 4: Add Expenses to Linked Report"
                  : "Stage 4: Submit Linked Expenses"}
              </Button>
            </div>
          )}
          {/* Approver: decide here, after checking the request above. The decision dialog (with its balance checks)
              opens on the approvals list. */}
          {isApprovalView && canApproveAdvance(advance, user, hasRole) && (
            <div className="sticky bottom-0 z-10 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-gray-200 bg-white px-4 py-3 shadow-sm">
              <p className="text-xs text-gray-500">Checked the request? Decide it here.</p>
              <div className="flex items-center gap-2">
                <Button
                  variant="danger"
                  size="small"
                  className="whitespace-nowrap"
                  onClick={() => navigate(`${APPROVALS_PATH}?decide=${encodeURIComponent(advance.advanceId || advance.id || advanceId)}&action=reject`)}
                >
                  <XCircle size={14} className="mr-1" /> Reject
                </Button>
                <Button
                  variant="success"
                  size="small"
                  className="whitespace-nowrap"
                  onClick={() => navigate(`${APPROVALS_PATH}?decide=${encodeURIComponent(advance.advanceId || advance.id || advanceId)}&action=approve`)}
                >
                  <CheckCircle2 size={14} className="mr-1" /> Approve
                </Button>
              </div>
            </div>
          )}
        </div>

        {/* Right: the money, as a short statement */}
        <div className="lg:sticky lg:top-4 lg:self-start">
          <AdvanceMoneySummary advance={advance} figures={figuresForAdvance(advance, utilization, salaryDeducted)} />
          <AdvanceCardSummary status={shownCardStatus} />
        </div>
      </div>
    </div>
  );
}

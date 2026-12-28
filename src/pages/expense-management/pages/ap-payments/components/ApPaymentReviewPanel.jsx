import React, { useState } from "react";
import { X, Wallet, FileText, Layers, CheckCircle2, ShieldCheck, Calendar, Receipt, User } from "lucide-react";
import Button from "@/components/Button/Button";
import StatusBadge from "@/components/status/statusbadge";
import InvoiceHandoffBadge from "@/pages/expense-management/components/expense-reports/InvoiceHandoffBadge";
import PolicyStatusBadge, { activePolicyWarnings } from "@/pages/expense-management/components/expense-reports/PolicyStatusBadge";
import LineAllocationDetails from "@/pages/expense-management/components/expense-reports/LineAllocationDetails";
import ConfirmPaymentModal from "./ConfirmPaymentModal";
import { showStatusToast } from "@/components/toastfy/toast";
import EmployeeLabel from "../../../approval-engine/components/EmployeeLabel";
import ApprovalStatusPill from "../../../approval-engine/components/ApprovalStatusPill";
import ApprovalProgressLevels from "../../../approval-engine/components/ApprovalProgressLevels";
import { formatMoney, formatDate } from "../../../approval-engine/constants/approvalLabels";
import { useApPaymentDetails, useCompletePayment } from "../hooks/useApPayments";
import { isCompanyCard, paidByLabel, paymentBreakdown } from "../paymentBreakdown";
import { useAdvanceFlow } from "@/pages/expense-management/pages/cash-advance/useAdvanceFlow";
import { isPaidOut } from "@/pages/expense-management/pages/cash-advance/useAdvanceFigures";

const Section = ({ icon: Icon, title, aside, children, className = "" }) => (
  <section className={`rounded-xl border border-gray-200 bg-white ${className}`}>
    <div className="flex items-center justify-between gap-2 border-b border-gray-100 px-4 py-3">
      <h3 className="flex items-center gap-2 text-sm font-semibold text-gray-800">
        <Icon className="h-4 w-4 text-gray-400" />
        {title}
      </h3>
      {aside}
    </div>
    <div className="p-4">{children}</div>
  </section>
);

const Field = ({ label, children }) => (
  <div className="min-w-0">
    <dt className="text-[11px] font-medium uppercase tracking-wide text-gray-400">{label}</dt>
    <dd className="mt-0.5 break-words text-sm font-medium text-gray-800">{children ?? "—"}</dd>
  </div>
);

/** One column of the summary strip: the label (with a small icon) on top and the value under it, like the amount column. */
const SummaryColumn = ({ icon: Icon, label, children }) => (
  <div className="min-w-0">
    <p className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wide text-gray-400">
      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
      {label}
    </p>
    <div className="mt-1.5 truncate text-base font-semibold text-gray-900">{children}</div>
  </div>
);

/** How the employee paid a line. Company-card lines are marked as not reimbursed: the company already paid them. */
const PaidByBadge = ({ line }) =>
  isCompanyCard(line) ? (
    <span className="inline-flex flex-col rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
      Company card
      <span className="text-[10px] font-normal text-slate-500">Not paid to employee</span>
    </span>
  ) : (
    <span className="inline-flex rounded-md border border-gray-200 bg-gray-50 px-2 py-0.5 text-[11px] font-medium text-gray-700">
      {paidByLabel(line)}
    </span>
  );

const BreakdownRow = ({ label, value, hint, strong, negative }) => (
  <div className={`flex items-baseline justify-between gap-3 py-1.5 ${strong ? "border-t border-gray-200 pt-2.5" : ""}`}>
    <div className="min-w-0">
      <p className={`text-sm ${strong ? "font-semibold text-gray-900" : "text-gray-600"}`}>{label}</p>
      {hint && <p className="text-[11px] text-gray-400">{hint}</p>}
    </div>
    <p
      className={`shrink-0 text-sm tabular-nums ${
        strong ? "text-base font-bold text-gray-900" : negative ? "text-rose-600" : "font-medium text-gray-800"
      }`}
    >
      {value}
    </p>
  </div>
);

const showForeign = (line) => line.currencyCode && line.baseCurrencyCode && line.currencyCode !== line.baseCurrencyCode;

/**
 * The AP Executive's "open a report" detail/action view - same full-screen-overlay shape as
 * ExpenseReviewPanel/FinanceReviewPanel (header + scrollable body + sticky action bar). Sourced
 * from a single GET /xms/ap-payments/{reportId} call - ApPaymentDetailsResponse composes the
 * report, its line items, and the approval-status read model (including the per-level approval
 * progress) in one response.
 * <p>
 * Layout: what is being paid and to whom up top; the line items and report details in the main
 * column; how the amount was reached and who approved it alongside; the payment action pinned to
 * the bottom with the amount repeated, so the AP Executive confirms exactly what they read.
 */
export default function ApPaymentReviewPanel({ isOpen, onClose, reportId, queueItem }) {
  const [confirming, setConfirming] = useState(false);
  const { data: details, isLoading } = useApPaymentDetails(isOpen ? reportId : null);
  const completePayment = useCompletePayment();

  // A linked cash advance only reduces the payment once its cash was actually paid out to the employee.
  const advanceId = details?.report?.cashAdvanceId || queueItem?.cashAdvanceId;
  const advanceFlow = useAdvanceFlow(advanceId, Boolean(isOpen && advanceId));
  const advanceNeverPaidOut = Boolean(advanceFlow?.advance) && !isPaidOut(advanceFlow.advance);

  if (!isOpen) return null;

  const report = details?.report || queueItem;
  const lineItems = details?.lineItems || queueItem?.lineItems || queueItem?.pendingLineItems || [];
  const approvalStatus = details?.approvalStatus;

  const reportNumber = queueItem?.reportNumber || report?.reportNumber || report?.reportId;
  const employeeId = queueItem?.employeeId || report?.employeeId;
  const title = report?.title || queueItem?.title;
  const businessPurpose = report?.businessPurpose || queueItem?.businessPurpose;
  const costCenterName = queueItem?.costCenterName || queueItem?.costCenter || report?.costCenterName || report?.costCenter;
  const totalAmount = queueItem?.totalAmount ?? queueItem?.amount ?? report?.totalAmount ?? report?.amount;
  // Report totals are in the base currency (queue items and report.baseCurrencyCode say so).
  const currencyCode = queueItem?.currencyCode || report?.baseCurrencyCode || report?.currencyCode || "INR";
  // Tax breakdown in base currency. The employee is paid the gross less cash advance adjustments;
  // recoverable tax is claimed back by the company and never reduces reimbursement.
  const sumLines = (pick) => lineItems.reduce((sum, l) => sum + (Number(pick(l)) || 0), 0);
  const taxTotal = queueItem?.taxAmount ?? sumLines((l) => l.tax?.baseTaxAmount);
  const recoverableTotal = queueItem?.recoverableTaxAmount ?? sumLines((l) => l.tax?.baseRecoverableTaxAmount);
  const reimbursableAmount = queueItem?.reimbursableAmount ?? report?.reimbursableAmount ?? totalAmount;
  // Why the employee is paid less than the total claimed: company card, cash advance, write-off (see paymentBreakdown.js).
  const breakdown = paymentBreakdown({ ...queueItem, grossAmount: totalAmount, reimbursableAmount }, lineItems);
  const approvedAt = queueItem?.approvedAt || report?.approvedAt || queueItem?.createdAt || queueItem?.submittedAt || report?.createdAt;
  const reportStatus = approvalStatus?.reportStatus || queueItem?.reportStatus || report?.reportStatus || "APPROVED";
  // Real PaymentRoutingStatus values: NONE, APPROVED_FOR_PAYMENT, PAYMENT_COMPLETED,
  // INVOICE_HANDOFF_PENDING, INVOICE_HANDOFF_COMPLETED, HANDOFF_FAILED - "PENDING" is not one of
  // them and must never be treated as a stand-in for "payable".
  const paymentRoutingStatus = queueItem?.paymentRoutingStatus || report?.paymentRoutingStatus || "NONE";
  const invoiceHandoffStatus = queueItem?.invoiceHandoffStatus || report?.invoiceHandoffStatus;
  const policyFlagged = lineItems.filter((l) => activePolicyWarnings(l.policyWarnings).length > 0).length;

  const canComplete = paymentRoutingStatus === "APPROVED_FOR_PAYMENT";
  const isPaid = paymentRoutingStatus === "PAYMENT_COMPLETED";

  // The report only moves to PAYMENT_COMPLETED once the server accepts the recorded payment.
  // Nothing here marks it paid optimistically.
  const handleConfirmPayment = (payment) => {
    completePayment.mutate({ reportId, payment }, {
      onSuccess: () => {
        showStatusToast("Payment confirmed - the employee now sees this report as paid", "success");
        setConfirming(false);
        onClose();
      },
      onError: (err) => {
        // Keep the form open so AP can correct the amount/date and retry.
        showStatusToast(err.response?.data?.message || "Failed to confirm payment", "error");
      },
    });
  };

  // What AP recorded, once paid (ExpenseReportResponse.paymentConfirmation, or the queue row's fields).
  const confirmation = report?.paymentConfirmation || (queueItem?.paymentReference
    ? {
        paymentReference: queueItem.paymentReference,
        paymentMethod: queueItem.paymentMethod,
        paymentDate: queueItem.paymentDate,
        amountPaid: queueItem.paidAmount,
        confirmedAt: queueItem.paymentCompletedAt,
        confirmedBy: queueItem.paymentCompletedBy,
      }
    : null);

  return (
    <div className="fixed inset-0 z-[65] flex flex-col bg-gray-50">
      {/* Header */}
      <header className="flex shrink-0 items-start justify-between gap-3 border-b border-gray-200 bg-white px-4 py-3 sm:px-6">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="truncate text-base font-semibold text-gray-900">{reportNumber || "Expense Report"}</h2>
            <ApprovalStatusPill status={reportStatus} />
            {paymentRoutingStatus && paymentRoutingStatus !== "NONE" && <StatusBadge label={paymentRoutingStatus} size="sm" />}
          </div>
          {title && <p className="mt-0.5 truncate text-sm text-gray-500">{title}</p>}
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="shrink-0 rounded-full p-2 text-gray-400 hover:bg-gray-100 hover:text-gray-600"
        >
          <X className="h-5 w-5" />
        </button>
      </header>

      {isPaid && (
        <div className="shrink-0 border-b border-emerald-200 bg-emerald-50 px-4 py-2.5 sm:px-6">
          <p className="flex items-center gap-1.5 text-sm font-semibold text-emerald-800">
            <CheckCircle2 className="h-4 w-4" /> Payment completed for this report. No further action is needed.
          </p>
          {confirmation && (
            <p className="mt-0.5 text-xs text-emerald-800">
              {formatMoney(confirmation.amountPaid, currencyCode)} paid on {formatDate(confirmation.paymentDate)}
              {confirmation.paymentMethod ? ` by ${confirmation.paymentMethod.replace("_", " ").toLowerCase()}` : ""}
              {confirmation.paymentReference ? ` · Ref ${confirmation.paymentReference}` : ""}
              {confirmation.confirmedBy && (
                <>
                  {" "}· confirmed by <EmployeeLabel employeeId={confirmation.confirmedBy} />
                </>
              )}
            </p>
          )}
        </div>
      )}

      <div className="flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-7xl space-y-4 p-4 sm:p-6">
          {/* Summary: what is being paid, to whom */}
          {/* Four equal columns, read left to right: the amount first, then who, when, and what. Same label/value rhythm in each. */}
          <div className="rounded-xl border border-gray-200 bg-white" data-ap-summary>
            <div className="grid grid-cols-2 divide-gray-100 lg:grid-cols-4 lg:divide-x [&>div]:px-5 [&>div]:py-4">
              <SummaryColumn icon={User} label="Employee">
                <EmployeeLabel employeeId={employeeId} />
              </SummaryColumn>
              <SummaryColumn icon={Calendar} label="Approved on">
                {formatDate(approvedAt)}
              </SummaryColumn>
              <SummaryColumn icon={Layers} label="Line items">
                {lineItems.length || report?.lineItemCount || "—"}
                {policyFlagged > 0 && <span className="ml-1.5 text-xs font-medium text-amber-700">· {policyFlagged} policy-flagged</span>}
              </SummaryColumn>
              <div className="col-span-2 border-t border-gray-100 text-right lg:col-span-1 lg:border-t-0" data-ap-summary-amount>
                <p className="text-[11px] font-medium uppercase tracking-wide text-gray-400">
                  {isPaid ? "Paid to employee" : "Amount to pay employee"}
                </p>
                <p className="mt-1 text-2xl font-bold tabular-nums text-gray-900">{formatMoney(reimbursableAmount, currencyCode)}</p>
                {breakdown.deductions.length > 0 && (
                  <p className="mt-0.5 text-xs text-gray-500" data-ap-summary-why>
                    {formatMoney(totalAmount, currencyCode)} claimed
                    {breakdown.deductions.map((d) => (
                      <span key={d.key}>
                        {" "}
                        {d.plus ? "+" : "−"} {formatMoney(d.amount, currencyCode)} {d.label.toLowerCase()}
                      </span>
                    ))}
                    . See the payment breakdown.
                  </p>
                )}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            {/* Main column */}
            <div className="space-y-4 lg:col-span-2">
              <Section icon={Layers} title={`Line Items (${lineItems.length})`}>
                {isLoading && lineItems.length === 0 ? (
                  <div className="space-y-2">
                    {[0, 1].map((i) => (
                      <div key={i} className="h-12 animate-pulse rounded-lg bg-gray-100" />
                    ))}
                  </div>
                ) : lineItems.length === 0 ? (
                  <p className="text-sm text-gray-400">No line items.</p>
                ) : (
                  <>
                    {/* Desktop table */}
                    <div className="hidden overflow-hidden rounded-lg border border-gray-100 md:block">
                      <table className="w-full text-left text-sm">
                        <thead className="bg-gradient-to-r from-blue-900 to-indigo-900 text-[11px] font-semibold uppercase tracking-wider text-white">
                          <tr>
                            <th className="px-4 py-3">Date</th>
                            <th className="px-4 py-3">Expense</th>
                            <th className="px-4 py-3">Paid by</th>
                            <th className="px-4 py-3 text-right">Amount</th>
                            <th className="px-4 py-3 text-right">Tax</th>
                            <th className="px-4 py-3">Policy</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-100">
                          {lineItems.map((line) => (
                            <tr key={line.lineItemId} className="align-top">
                              <td className="whitespace-nowrap px-4 py-3 text-gray-600">{formatDate(line.expenseDate)}</td>
                              <td className="px-4 py-3">
                                <p className="font-medium text-gray-900">{line.merchantName || "—"}</p>
                                <p className="text-xs text-gray-500">
                                  {line.categoryName || "Uncategorised"}
                                  {line.costCenterName && line.costCenterName !== costCenterName ? ` · ${line.costCenterName}` : ""}
                                </p>
                                {line.description && <p className="mt-0.5 line-clamp-2 text-xs text-gray-400">{line.description}</p>}
                                <LineAllocationDetails
                                  lineItemId={line.lineItemId}
                                  allocationReason={line.allocationReason}
                                  baseCurrencyCode={line.baseCurrencyCode || line.currencyCode}
                                />
                                {line.clientBillable && (
                                  <span className="mt-1 inline-flex rounded border border-violet-200 bg-violet-50 px-1.5 py-0.5 text-[10px] font-semibold text-violet-700">
                                    Billable{line.resolvedClientName || line.projectName ? ` · ${line.resolvedClientName || line.projectName}` : ""}
                                  </span>
                                )}
                              </td>
                              <td className="whitespace-nowrap px-4 py-3" data-line-paid-by>
                                <PaidByBadge line={line} />
                              </td>
                              <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums">
                                <p className={`font-semibold ${isCompanyCard(line) ? "text-gray-400 line-through" : "text-gray-900"}`}>
                                  {formatMoney(line.baseAmount ?? line.amount, line.baseCurrencyCode || line.currencyCode)}
                                </p>
                                {showForeign(line) && <p className="text-[11px] text-gray-400">{formatMoney(line.amount, line.currencyCode)}</p>}
                              </td>
                              <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums text-gray-700">
                                {line.taxAmount != null && Number(line.taxAmount) > 0 ? (
                                  <>
                                    <p>{formatMoney(line.taxAmount, line.currencyCode)}</p>
                                    {line.tax?.taxCode && <p className="text-[11px] text-gray-400">{line.tax.taxCode}</p>}
                                  </>
                                ) : (
                                  <span className="text-gray-400">—</span>
                                )}
                              </td>
                              <td className="px-4 py-3">
                                <PolicyStatusBadge lineStatus={line.lineStatus} policyWarnings={line.policyWarnings} audience="reviewer" />
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    {/* Mobile cards */}
                    <div className="space-y-2 md:hidden">
                      {lineItems.map((line) => (
                        <div key={line.lineItemId} className="rounded-lg border border-gray-200 p-3">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="truncate font-medium text-gray-900">{line.merchantName || "—"}</p>
                              <p className="text-xs text-gray-500">
                                {line.categoryName || "Uncategorised"} · {formatDate(line.expenseDate)}
                              </p>
                            </div>
                            <p className="shrink-0 text-sm font-semibold tabular-nums text-gray-900">
                              {formatMoney(line.baseAmount ?? line.amount, line.baseCurrencyCode || line.currencyCode)}
                            </p>
                          </div>
                          <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-gray-500">
                            <PaidByBadge line={line} />
                            {line.taxAmount != null && Number(line.taxAmount) > 0 && (
                              <span>
                                Tax {formatMoney(line.taxAmount, line.currencyCode)}
                                {line.tax?.taxCode ? ` · ${line.tax.taxCode}` : ""}
                              </span>
                            )}
                            <PolicyStatusBadge lineStatus={line.lineStatus} policyWarnings={line.policyWarnings} audience="reviewer" />
                          </div>
                          <LineAllocationDetails
                            lineItemId={line.lineItemId}
                            allocationReason={line.allocationReason}
                            baseCurrencyCode={line.baseCurrencyCode || line.currencyCode}
                          />
                        </div>
                      ))}
                    </div>
                  </>
                )}
              </Section>

              <Section icon={FileText} title="Report Details">
                <dl className="grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2 lg:grid-cols-3">
                  <Field label="Employee">
                    <EmployeeLabel employeeId={employeeId} showIdSubtext />
                  </Field>
                  <Field label="Report number">{reportNumber}</Field>
                  <Field label="Cost center">{costCenterName}</Field>
                  <Field label="Submitted on">{formatDate(report?.submittedAt)}</Field>
                  <Field label="Approved on">{formatDate(approvedAt)}</Field>
                  {/* The April-March financial year the report was created in; its cost-center budget is charged for that year. */}
                  <Field label="Financial year (budget)">
                    {(() => {
                      const m = /^(\d{4})-(\d{4})$/.exec(report?.fiscalYear || "");
                      return m ? `FY ${m[1]}-${m[2].slice(2)} (Apr ${m[1]} – Mar ${m[2]})` : report?.fiscalYear;
                    })()}
                  </Field>
                  {businessPurpose && (
                    <div className="sm:col-span-2 lg:col-span-3">
                      <Field label="Business purpose">{businessPurpose}</Field>
                    </div>
                  )}
                </dl>
              </Section>
            </div>

            {/* Side column */}
            <div className="space-y-4">
              <Section icon={Wallet} title="Payment Breakdown">
                <div data-ap-breakdown>
                  <BreakdownRow
                    label="Total claimed"
                    hint={lineItems.length ? `All ${lineItems.length} line${lineItems.length === 1 ? "" : "s"} on the report, including tax` : "Every line on the report, including tax"}
                    value={formatMoney(totalAmount, currencyCode)}
                  />
                  {breakdown.deductions.map((d) => (
                    <BreakdownRow
                      key={d.key}
                      label={`${d.plus ? "Plus" : "Less"}: ${d.label}`}
                      hint={d.hint}
                      value={`${d.plus ? "+" : "−"} ${formatMoney(d.amount, currencyCode)}`}
                      negative={!d.plus}
                    />
                  ))}
                  <BreakdownRow
                    label={isPaid ? "Paid to employee" : "Amount to pay employee"}
                    hint={
                      breakdown.deductions.length
                        ? "Total claimed less the items above"
                        : advanceNeverPaidOut
                          ? "No deduction: the linked cash advance was approved but never disbursed, so nothing is recovered"
                          : "No deductions: the full claim is payable"
                    }
                    value={formatMoney(reimbursableAmount, currencyCode)}
                    strong
                  />
                  {breakdown.paidSoFar > 0.004 && !isPaid && (
                    <>
                      <BreakdownRow label="Already paid (batch payments)" value={`− ${formatMoney(breakdown.paidSoFar, currencyCode)}`} negative />
                      <BreakdownRow label="Still to pay" value={formatMoney(breakdown.remaining, currencyCode)} strong />
                    </>
                  )}
                </div>
                <div className="mt-3 rounded-lg bg-gray-50 px-3 py-2">
                  <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-gray-400">Tax (included above)</p>
                  <BreakdownRow label="Total tax" value={formatMoney(taxTotal, currencyCode)} />
                  <BreakdownRow label="Recoverable (ITC)" hint="Claimed back by the company" value={formatMoney(recoverableTotal, currencyCode)} />
                </div>
                <dl className="mt-3 grid grid-cols-2 gap-3 border-t border-gray-100 pt-3">
                  <Field label="Currency">{currencyCode}</Field>
                  <Field label="Payment status">
                    <StatusBadge label={paymentRoutingStatus} size="sm" />
                  </Field>
                  {invoiceHandoffStatus && invoiceHandoffStatus !== "NOT_APPLICABLE" && (
                    <div className="col-span-2">
                      <Field label="Client invoice">
                        <InvoiceHandoffBadge status={invoiceHandoffStatus} />
                      </Field>
                    </div>
                  )}
                </dl>
              </Section>

              <Section
                icon={ShieldCheck}
                title="Approval Progress"
                aside={
                  approvalStatus?.levels?.length ? (
                    <span className="text-xs text-gray-400">
                      {approvalStatus.levels.length} level{approvalStatus.levels.length > 1 ? "s" : ""}
                    </span>
                  ) : null
                }
              >
                {approvalStatus?.levels?.length ? (
                  <ApprovalProgressLevels levels={approvalStatus.levels} reportStatus={reportStatus} />
                ) : isLoading ? (
                  <div className="space-y-3">
                    {[0, 1, 2].map((i) => (
                      <div key={i} className="h-10 animate-pulse rounded-lg bg-gray-100" />
                    ))}
                  </div>
                ) : (
                  <p className="text-sm text-gray-500">
                    {approvalStatus?.totalLevels ? `${approvalStatus.totalLevels} approval levels completed.` : "No approval details available."}
                  </p>
                )}
              </Section>
            </div>
          </div>
        </div>
      </div>

      {/* Action bar */}
      {canComplete && (
        <div className="sticky bottom-0 shrink-0 border-t border-gray-200 bg-white px-4 py-3 sm:px-6 sm:pr-24">
          <div className="mx-auto flex w-full max-w-7xl flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <p className="flex items-center gap-1.5 text-sm text-gray-600">
              <Receipt className="h-4 w-4 shrink-0 text-gray-400" />
              <span>
                Pay <span className="font-semibold text-gray-900">{formatMoney(reimbursableAmount, currencyCode)}</span> to{" "}
                <EmployeeLabel employeeId={employeeId} className="font-semibold text-gray-900" />
              </span>
            </p>
            <Button variant="success" disabled={completePayment.isPending} onClick={() => setConfirming(true)}>
              <CheckCircle2 className="h-4 w-4" /> Complete Payment
            </Button>
          </div>
        </div>
      )}

      <ConfirmPaymentModal
        isOpen={confirming}
        onClose={() => setConfirming(false)}
        onConfirm={handleConfirmPayment}
        isSaving={completePayment.isPending}
        reportNumber={reportNumber}
        amountOwed={reimbursableAmount}
        currencyCode={currencyCode}
        employeeId={employeeId}
        employeeName={queueItem?.employeeName || report?.employeeName}
        claimedAmount={totalAmount}
        deductions={breakdown.deductions}
      />
    </div>
  );
}

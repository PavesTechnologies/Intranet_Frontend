import React, { useEffect, useState } from "react";
import { X, Wallet, FileText, Layers, CheckCircle2, ShieldCheck, Calendar, Receipt, User } from "lucide-react";
import Button from "@/components/Button/Button";
import { formatMoney, formatDate, formatDateTime } from "../../../approval-engine/constants/approvalLabels";
import { lookupService } from "@/pages/expense-management/api/expenseReportsApi";
import { errorMessage, supplementaryPaymentService, unwrap } from "@/pages/expense-management/api/supplementaryClaimApi";

const Section = ({ icon: Icon, title, aside, children }) => (
  <section className="rounded-xl border border-gray-200 bg-white">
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
    <dd className="mt-0.5 break-words text-sm font-medium text-gray-800">{children || "—"}</dd>
  </div>
);

const SummaryStat = ({ icon: Icon, label, children }) => (
  <div className="flex min-w-0 items-start gap-2.5">
    <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-gray-50 text-gray-500 ring-1 ring-gray-200">
      <Icon className="h-4 w-4" />
    </span>
    <div className="min-w-0">
      <p className="text-[11px] font-medium uppercase tracking-wide text-gray-400">{label}</p>
      <div className="truncate text-sm font-semibold text-gray-900">{children}</div>
    </div>
  </div>
);

const BreakdownRow = ({ label, value, hint, strong, negative }) => (
  <div className={`flex items-baseline justify-between gap-3 py-1.5 ${strong ? "border-t border-gray-200 pt-2.5" : ""}`}>
    <div className="min-w-0">
      <p className={`text-sm ${strong ? "font-semibold text-gray-900" : "text-gray-600"}`}>{label}</p>
      {hint && <p className="text-[11px] text-gray-400">{hint}</p>}
    </div>
    <p className={`shrink-0 text-sm tabular-nums ${strong ? "text-base font-bold text-gray-900" : negative ? "text-rose-600" : "font-medium text-gray-800"}`}>
      {value}
    </p>
  </div>
);

const words = (v) => (v ? v.replaceAll("_", " ").toLowerCase().replace(/^\w/, (c) => c.toUpperCase()) : "");

/**
 * AP's full-screen view of a supplementary claim payment, the same layout as the expense report view: what is paid and
 * to whom, the claim's expenses and details, how the amount was reached, and the claim's history. Pending payments
 * get the Record payment action at the bottom. `payment` is the AP queue/history row; the claim is read from
 * GET /xms/ap/supplementary-payments/claims/{claimId}.
 */
export default function SupplementaryPaymentPanel({ payment, onClose, onRecordPayment }) {
  const [claim, setClaim] = useState(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [categories, setCategories] = useState([]);

  useEffect(() => {
    if (!payment?.claimId) return undefined;
    let live = true;
    setLoading(true);
    setLoadError("");
    supplementaryPaymentService
      .claim(payment.claimId)
      .then((res) => live && setClaim(unwrap(res)))
      .catch((err) => live && setLoadError(errorMessage(err, "Could not load the claim's expenses.")))
      .finally(() => live && setLoading(false));
    lookupService
      .getActiveCategories()
      .then((list) => live && setCategories(Array.isArray(list) ? list : []))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [payment?.claimId]);

  if (!payment) return null;

  const cur = payment.currencyCode || claim?.currencyCode || "INR";
  const isPaid = payment.status === "PAID" || Boolean(payment.paidAt);
  const items = claim?.items || [];
  const claimed = payment.claimTotal ?? claim?.totalAmount ?? payment.amount;
  const offset = Number(payment.advanceOffsetAmount ?? claim?.advanceOffsetAmount) || 0;
  const taxTotal = items.reduce((t, i) => t + (Number(i.taxAmount) || 0), 0);
  const itcTotal = items.reduce((t, i) => t + (Number(i.recoverableTaxAmount) || 0), 0);
  const categoryName = (id) => categories.find((c) => c.categoryId === id)?.categoryName;
  const employee = payment.employeeName || payment.employeeId;
  const history = claim?.history || [];

  return (
    <div className="fixed inset-0 z-[65] flex flex-col bg-gray-50" data-supp-payment-panel>
      <header className="flex shrink-0 items-start justify-between gap-3 border-b border-gray-200 bg-white px-4 py-3 sm:px-6">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="truncate text-base font-semibold text-gray-900">{payment.claimNumber}</h2>
            <span className="rounded-full bg-violet-100 px-2 py-0.5 text-[11px] font-semibold text-violet-800">Supplementary</span>
            <span
              className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${
                isPaid ? "bg-emerald-50 text-emerald-700 ring-emerald-200" : "bg-amber-50 text-amber-800 ring-amber-200"
              }`}
            >
              {isPaid ? "Payment Completed" : "Pending Payment"}
            </span>
          </div>
          {payment.reportNumber && <p className="mt-0.5 truncate text-sm text-gray-500">Supplementary claim for {payment.reportNumber}</p>}
        </div>
        <button type="button" onClick={onClose} aria-label="Close" className="shrink-0 rounded-full p-2 text-gray-400 hover:bg-gray-100 hover:text-gray-600">
          <X className="h-5 w-5" />
        </button>
      </header>

      {isPaid && (
        <div className="shrink-0 border-b border-emerald-200 bg-emerald-50 px-4 py-2.5 sm:px-6">
          <p className="flex items-center gap-1.5 text-sm font-semibold text-emerald-800">
            <CheckCircle2 className="h-4 w-4" /> Payment completed for this claim. No further action is needed.
          </p>
          <p className="mt-0.5 text-xs text-emerald-800">
            {formatMoney(payment.amount, cur)} paid on {formatDate(payment.paymentDate || payment.paidAt)}
            {payment.paymentMethod ? ` by ${payment.paymentMethod.replaceAll("_", " ").toLowerCase()}` : ""}
            {payment.bankReference ? ` · Ref ${payment.bankReference}` : ""}
          </p>
        </div>
      )}

      <div className="flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-7xl space-y-4 p-4 sm:p-6">
          {/* Summary */}
          <div className="rounded-xl border border-gray-200 bg-white p-4 sm:p-5">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
              <div>
                <p className="text-[11px] font-medium uppercase tracking-wide text-gray-400">{isPaid ? "Paid to employee" : "Amount to pay employee"}</p>
                <p className="mt-1 text-2xl font-bold tabular-nums text-gray-900 sm:text-3xl">{formatMoney(payment.amount, cur)}</p>
                {offset > 0 && (
                  <p className="mt-0.5 text-xs text-gray-500">
                    {formatMoney(claimed, cur)} claimed − {formatMoney(offset, cur)} covered by cash advance. See the payment breakdown.
                  </p>
                )}
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 lg:min-w-[560px]">
                <SummaryStat icon={User} label="Employee">{employee}</SummaryStat>
                <SummaryStat icon={Calendar} label="Approved on">{formatDate(payment.requestedAt)}</SummaryStat>
                <SummaryStat icon={Layers} label="Line items">{claim ? items.length : "—"}</SummaryStat>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            <div className="space-y-4 lg:col-span-2">
              <Section icon={Layers} title={`Line Items (${items.length})`}>
                {loading ? (
                  <div className="space-y-2">
                    {[0, 1].map((i) => <div key={i} className="h-12 animate-pulse rounded-lg bg-gray-100" />)}
                  </div>
                ) : loadError ? (
                  <p className="text-sm text-rose-600">{loadError}</p>
                ) : items.length === 0 ? (
                  <p className="text-sm text-gray-400">No line items.</p>
                ) : (
                  <div className="overflow-x-auto rounded-lg border border-gray-100">
                    <table className="w-full text-left text-sm">
                      <thead className="bg-gradient-to-r from-blue-900 to-indigo-900 text-[11px] font-semibold uppercase tracking-wider text-white">
                        <tr>
                          <th className="px-4 py-3">Date</th>
                          <th className="px-4 py-3">Expense</th>
                          <th className="px-4 py-3">Paid by</th>
                          <th className="px-4 py-3 text-right">Amount</th>
                          <th className="px-4 py-3 text-right">Tax</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-100">
                        {items.map((it) => (
                          <tr key={it.claimItemId} className="align-top">
                            <td className="whitespace-nowrap px-4 py-3 text-gray-600">{formatDate(it.expenseDate)}</td>
                            <td className="px-4 py-3">
                              <p className="font-medium text-gray-900">{it.merchantName || "—"}</p>
                              <p className="text-xs text-gray-500">{categoryName(it.categoryId) || "Uncategorised"}</p>
                              {it.description && <p className="mt-0.5 line-clamp-2 text-xs text-gray-400">{it.description}</p>}
                              {it.clientBillable && (
                                <span className="mt-1 inline-flex rounded border border-violet-200 bg-violet-50 px-1.5 py-0.5 text-[10px] font-semibold text-violet-700">
                                  Billable{it.clientName ? ` · ${it.clientName}` : ""}
                                </span>
                              )}
                            </td>
                            <td className="whitespace-nowrap px-4 py-3">
                              <span className="inline-flex rounded-md border border-gray-200 bg-gray-50 px-2 py-0.5 text-[11px] font-medium text-gray-700">
                                {words(it.employeePaymentMethod) || "—"}
                              </span>
                            </td>
                            <td className="whitespace-nowrap px-4 py-3 text-right font-semibold tabular-nums text-gray-900">
                              {formatMoney(it.amount, it.currencyCode || cur)}
                            </td>
                            <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums text-gray-700">
                              {Number(it.taxAmount) > 0 ? (
                                <>
                                  <p>{formatMoney(it.taxAmount, it.currencyCode || cur)}</p>
                                  {it.taxCode && <p className="text-[11px] text-gray-400">{it.taxCode}</p>}
                                </>
                              ) : (
                                <span className="text-gray-400">—</span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </Section>

              <Section icon={FileText} title="Claim Details">
                <dl className="grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2 lg:grid-cols-3">
                  <Field label="Employee">
                    {employee}
                    {payment.employeeName && <span className="block text-xs font-normal text-gray-400">{payment.employeeId}</span>}
                  </Field>
                  <Field label="Claim number">{payment.claimNumber}</Field>
                  <Field label="Original report">{payment.reportNumber || claim?.reportNumber}</Field>
                  <Field label="Cost center">{claim?.costCenterName}</Field>
                  <Field label="Submitted on">{formatDate(payment.claimSubmittedAt || claim?.submittedAt)}</Field>
                  <Field label="Approved on">{formatDate(payment.requestedAt)}</Field>
                  {claim?.reportTripStart && (
                    <Field label="Trip period">
                      {formatDate(claim.reportTripStart)} – {formatDate(claim.reportTripEnd)}
                    </Field>
                  )}
                  {claim?.createdOnBehalf && <Field label="Raised by">Finance, on the employee&apos;s behalf</Field>}
                  {(claim?.lateReasonText || claim?.lateReasonCode) && (
                    <div className="sm:col-span-2 lg:col-span-3">
                      <Field label="Reason for late claim">{claim.lateReasonText || words(claim.lateReasonCode)}</Field>
                    </div>
                  )}
                </dl>
              </Section>
            </div>

            <div className="space-y-4">
              <Section icon={Wallet} title="Payment Breakdown">
                <BreakdownRow
                  label="Total claimed"
                  hint={claim ? `All ${items.length} line${items.length === 1 ? "" : "s"} on the claim, including tax` : "Every line on the claim, including tax"}
                  value={formatMoney(claimed, cur)}
                />
                {offset > 0 && (
                  <BreakdownRow
                    label="Less: Covered by cash advance"
                    hint="Set against the advance balance carried forward"
                    value={`− ${formatMoney(offset, cur)}`}
                    negative
                  />
                )}
                <BreakdownRow
                  label={isPaid ? "Paid to employee" : "Amount to pay employee"}
                  hint={offset > 0 ? "Total claimed less the items above" : "No deductions: the full claim is payable"}
                  value={formatMoney(payment.amount, cur)}
                  strong
                />
                <div className="mt-3 rounded-lg bg-gray-50 px-3 py-2">
                  <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-gray-400">Tax (included above)</p>
                  <BreakdownRow label="Total tax" value={formatMoney(taxTotal, cur)} />
                  <BreakdownRow label="Recoverable (ITC)" hint="Claimed back by the company" value={formatMoney(itcTotal, cur)} />
                </div>
                <dl className="mt-3 grid grid-cols-2 gap-3 border-t border-gray-100 pt-3">
                  <Field label="Currency">{cur}</Field>
                  <Field label="Payment status">
                    <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${isPaid ? "bg-emerald-50 text-emerald-700 ring-emerald-200" : "bg-amber-50 text-amber-800 ring-amber-200"}`}>
                      {isPaid ? "Payment Completed" : "Pending Payment"}
                    </span>
                  </Field>
                  {isPaid && (
                    <>
                      <Field label="Payment mode">{words(payment.paymentMethod)}</Field>
                      <Field label="Bank reference">{payment.bankReference}</Field>
                    </>
                  )}
                </dl>
              </Section>

              <Section icon={ShieldCheck} title="Approval History" aside={history.length ? <span className="text-xs text-gray-400">{history.length} steps</span> : null}>
                {loading ? (
                  <div className="space-y-3">{[0, 1, 2].map((i) => <div key={i} className="h-10 animate-pulse rounded-lg bg-gray-100" />)}</div>
                ) : history.length === 0 ? (
                  <p className="text-sm text-gray-500">No history available.</p>
                ) : (
                  <ol className="relative space-y-4">
                    {history.map((h, idx) => (
                      <li key={`${h.createdAt}-${idx}`} className="relative flex gap-3">
                        {idx < history.length - 1 && <span className="absolute left-[11px] top-6 h-[calc(100%_-_4px)] w-px bg-emerald-200" aria-hidden="true" />}
                        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-emerald-50 text-emerald-600 ring-1 ring-emerald-200">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                        </span>
                        <div className="min-w-0 text-xs">
                          <p className="text-sm font-semibold text-emerald-700">{words(h.action)}</p>
                          <p className="text-gray-500">
                            {words(h.actorRole) || "User"} · {formatDateTime(h.createdAt)}
                          </p>
                          {h.comment && <p className="mt-0.5 text-gray-700">{h.comment}</p>}
                        </div>
                      </li>
                    ))}
                  </ol>
                )}
              </Section>
            </div>
          </div>
        </div>
      </div>

      {!isPaid && onRecordPayment && (
        <div className="sticky bottom-0 shrink-0 border-t border-gray-200 bg-white px-4 py-3 sm:px-6 sm:pr-24">
          <div className="mx-auto flex w-full max-w-7xl flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <p className="flex items-center gap-1.5 text-sm text-gray-600">
              <Receipt className="h-4 w-4 shrink-0 text-gray-400" />
              <span>
                Pay <span className="font-semibold text-gray-900">{formatMoney(payment.amount, cur)}</span> to{" "}
                <span className="font-semibold text-gray-900">{employee}</span>
              </span>
            </p>
            <Button variant="success" onClick={() => onRecordPayment(payment)}>
              <CheckCircle2 className="h-4 w-4" /> Record Payment
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

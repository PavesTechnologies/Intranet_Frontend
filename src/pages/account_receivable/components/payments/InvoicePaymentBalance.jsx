import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Wallet, RefreshCw } from "lucide-react";

import { ErrorBanner, SkeletonRows } from "../inbox/InboxUI";
import useInboxRoles from "../inbox/useInboxRoles";
import { Money, PaymentPill, PAYMENT_PATHS, shortId } from "./PaymentUI";
import { formatDisplayDateTime } from "../../utils/format";
import { getErrorMessage } from "../../services/incomingEmailService";
import { getInvoiceBalance } from "../../services/paymentTrackingService";

/**
 * Invoice payment position from GET /api/v1/payments/invoices/{id}/balance:
 * total, posted allocations, outstanding balance, payment status (kept apart
 * from the invoice's approval/delivery status) and the allocation history.
 * Shown to finance roles only (the endpoint is @AnyFinanceRole).
 */
export default function InvoicePaymentBalance({ invoiceId, reloadKey = 0 }) {
  const { isFinance } = useInboxRoles();
  const [state, setState] = useState({ data: null, loading: true, error: null });

  const load = useCallback(async () => {
    if (!invoiceId) return;
    setState((s) => ({ ...s, loading: true, error: null }));
    try {
      setState({ data: await getInvoiceBalance(invoiceId), loading: false, error: null });
    } catch (err) {
      setState({ data: null, loading: false, error: getErrorMessage(err, "The invoice balance could not be loaded.") });
    }
  }, [invoiceId]);

  useEffect(() => {
    if (isFinance) load();
  }, [isFinance, load, reloadKey]);

  if (!isFinance || !invoiceId) return null;
  const b = state.data;

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm" aria-label="Invoice payments">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900">
          <Wallet className="h-4 w-4 text-blue-600" /> Payments &amp; Outstanding Balance
        </h3>
        <button type="button" onClick={load} className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:underline" disabled={state.loading}>
          <RefreshCw className={`h-3.5 w-3.5 ${state.loading ? "animate-spin" : ""}`} /> Refresh
        </button>
      </div>
      {state.loading && !b ? (
        <SkeletonRows rows={3} />
      ) : state.error ? (
        <ErrorBanner message={state.error} onRetry={load} />
      ) : b ? (
        <>
          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            <div>
              <dt className="text-[11px] uppercase tracking-wide text-slate-400">Customer</dt>
              <dd className="text-sm text-slate-800">{b.clientName || "—"}</dd>
            </div>
            <div>
              <dt className="text-[11px] uppercase tracking-wide text-slate-400">Invoice total</dt>
              <dd className="text-sm font-semibold"><Money amount={b.invoiceAmount} currency={b.currencyCode} /></dd>
            </div>
            <div>
              <dt className="text-[11px] uppercase tracking-wide text-slate-400">Posted payments allocated</dt>
              <dd className="text-sm font-semibold"><Money amount={b.postedAllocatedAmount} currency={b.currencyCode} /></dd>
            </div>
            <div>
              <dt className="text-[11px] uppercase tracking-wide text-slate-400">Outstanding balance</dt>
              <dd className="text-sm font-bold text-slate-900"><Money amount={b.outstandingBalance} currency={b.currencyCode} /></dd>
            </div>
            <div>
              <dt className="text-[11px] uppercase tracking-wide text-slate-400">Payment status</dt>
              <dd><PaymentPill value={b.paymentStatus} /></dd>
            </div>
          </dl>
          <div className="mt-4">
            <h4 className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-500">Payment transactions</h4>
            {b.allocations.length === 0 ? (
              <p className="text-sm text-slate-500">No payment has been allocated to this invoice.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="min-w-full text-sm" aria-label="Invoice allocation history">
                  <thead className="text-left text-[11px] uppercase tracking-wide text-slate-500">
                    <tr>
                      <th className="py-1 pr-3">Payment</th>
                      <th className="py-1 pr-3 text-right">Amount</th>
                      <th className="py-1 pr-3">Status</th>
                      <th className="py-1 pr-3">Allocated</th>
                      <th className="py-1">Undone / reason</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {b.allocations.map((a) => (
                      <tr key={a.allocationId}>
                        <td className="py-1.5 pr-3">
                          <Link to={PAYMENT_PATHS.detail(a.paymentId)} className="font-mono text-xs font-semibold text-blue-700 hover:underline">
                            {shortId(a.paymentId)}
                          </Link>
                        </td>
                        <td className="py-1.5 pr-3 text-right"><Money amount={a.amount} currency={b.currencyCode} /></td>
                        <td className="py-1.5 pr-3"><PaymentPill value={a.status} /></td>
                        <td className="py-1.5 pr-3 text-xs text-slate-600">
                          {a.allocatedBy || "—"} · {formatDisplayDateTime(a.allocatedAt)}
                        </td>
                        <td className="py-1.5 text-xs text-slate-600">
                          {a.unallocatedAt ? `${a.unallocatedBy || "—"} · ${formatDisplayDateTime(a.unallocatedAt)} — ${a.unallocationReason || ""}` : "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      ) : null}
    </section>
  );
}

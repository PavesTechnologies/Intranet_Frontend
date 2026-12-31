import { useNavigate } from "react-router-dom";

import ARTable from "../common/ARTable";
import { ErrorBanner } from "../inbox/InboxUI";
import { ServerPagination } from "../reporting/ReportingUI";
import { useReportQuery } from "../reporting/useReporting";
import { PaymentPill, Money, PAYMENT_PATHS, shortId } from "./PaymentUI";
import { formatDisplayDate } from "../../utils/format";
import { getUnappliedPaymentsPage, formatMoney } from "../../services/paymentTrackingService";

const HEADERS = ["Payment", "Customer", "Payment Date", "Payment Reference", "Amount", "Allocated", "Unapplied", "Application State"];
const COLUMNS = ["payment", "customer", "paymentDate", "reference", "amount", "allocated", "unapplied", "state"];

/**
 * Posted payments with unapplied (on-account) cash — GET /payments/unapplied
 * paged: every customer, or one (clientId). Oldest payment first, as the
 * backend orders them. Totals per currency are the backend's, over all
 * matching payments (not only this page), and are never added together.
 */
export default function UnappliedPaymentsRegister({ clientId, page, size, onPage, onSize }) {
  const navigate = useNavigate();
  const key = JSON.stringify({ clientId, page, size });
  const query = useReportQuery((opts) => getUnappliedPaymentsPage({ clientId: clientId || undefined, page, size }, opts), key);
  const pageData = query.data?.payments || null;
  const totals = query.data?.totalsByCurrency || [];

  const rows = (pageData?.content || []).map((r) => ({
    onRowClick: () => navigate(PAYMENT_PATHS.detail(r.paymentId)),
    payment: <span className="font-mono text-xs font-semibold text-slate-800" title={r.paymentId}>{shortId(r.paymentId)}</span>,
    customer: r.clientName || "—",
    paymentDate: r.paymentDate ? formatDisplayDate(r.paymentDate) : "—",
    reference: r.transactionReference ? <span className="font-mono text-xs">{r.transactionReference}</span> : <span className="text-slate-400">—</span>,
    amount: <Money amount={r.amount} currency={r.currencyCode} />,
    allocated: <Money amount={r.allocatedAmount} currency={r.currencyCode} />,
    unapplied: <Money amount={r.unappliedAmount} currency={r.currencyCode} className="font-semibold" />,
    state: r.applicationState ? <PaymentPill value={r.applicationState} /> : <span className="text-slate-400">—</span>,
  }));

  if (query.error) return <ErrorBanner message={query.error} onRetry={query.reload} />;

  return (
    <div className="space-y-3">
      {!query.loading && totals.length > 0 && (
        <div className="overflow-x-auto rounded-lg border border-slate-200">
          <table className="w-full min-w-[420px] text-[12px]" aria-label="Unapplied totals by currency">
            <caption className="bg-slate-50 px-3 py-1.5 text-left text-[11px] font-medium text-slate-500">
              Unapplied cash for all matching payments (all pages), per currency
            </caption>
            <thead>
              <tr className="border-y border-slate-200 bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500">
                <th className="px-3 py-1.5 text-left">Currency</th>
                <th className="px-3 py-1.5 text-right">Payments</th>
                <th className="px-3 py-1.5 text-right">Unapplied Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {totals.map((t) => (
                <tr key={t.currency}>
                  <td className="px-3 py-1.5 font-semibold text-slate-800">{t.currency}</td>
                  <td className="px-3 py-1.5 text-right tabular-nums">{t.paymentCount ?? "—"}</td>
                  <td className="px-3 py-1.5 text-right font-semibold tabular-nums">
                    {t.unappliedAmount == null ? "—" : formatMoney(t.unappliedAmount, t.currency)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <ARTable
        headers={HEADERS}
        columns={COLUMNS}
        rows={rows}
        loading={query.loading}
        bare
        emptyMessage={clientId ? "This customer has no unapplied cash." : "No posted payment has unapplied cash."}
      />
      <ServerPagination pageData={pageData} size={size} onPage={onPage} onSize={onSize} />
    </div>
  );
}

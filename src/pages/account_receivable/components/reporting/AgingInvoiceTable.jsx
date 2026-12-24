import { Link } from "react-router-dom";
import { ExternalLink, BookOpen } from "lucide-react";

import ARTable from "../common/ARTable";
import StatusBadge from "../../../../components/status/statusbadge";
import { Dialog } from "../payments/PaymentUI";
import { formatDisplayDate } from "../../utils/format";
import { Money, AgingBucketBadge, PaymentStatusBadge, REPORTING_PATHS } from "./ReportingUI";
import { formatLongDate } from "../../services/receivablesReportingService";

const ALL = {
  invoice: "Invoice Number",
  customer: "Customer",
  invoiceDate: "Invoice Date",
  dueDate: "Due Date",
  invoiceAmount: "Invoice Amount",
  allocated: "Allocated Payments",
  tds: "TDS Settled",
  adjustments: "Adjustments",
  outstanding: "Outstanding",
  lastPayment: "Last Payment Date",
  daysOverdue: "Days Overdue",
  bucket: "Aging Bucket",
  paymentStatus: "Payment Status",
  currency: "Currency",
};

/**
 * Invoice-wise aging rows (AgingInvoice DTO). Every value is the backend's on
 * the reporting date; nothing is recalculated here.
 */
export function AgingInvoiceTable({ rows, loading, emptyMessage, onOpen, asOfDate, columns = Object.keys(ALL) }) {
  const ledgerHref = (customerId) => `${REPORTING_PATHS.ledger(customerId)}${asOfDate ? `?asOfDate=${asOfDate}` : ""}`;
  const tableRows = (rows || []).map((r) => ({
    onRowClick: () => onOpen?.(r),
    invoice: r.invoiceId ? (
      <Link to={REPORTING_PATHS.invoice(r.invoiceId)} onClick={(e) => e.stopPropagation()} className="font-mono font-semibold text-indigo-700 hover:underline">
        {r.invoiceNumber || "—"}
      </Link>
    ) : (
      <span className="font-mono">{r.invoiceNumber || "—"}</span>
    ),
    customer: r.customerId ? (
      <Link to={ledgerHref(r.customerId)} onClick={(e) => e.stopPropagation()} className="font-medium text-slate-800 hover:text-blue-700 hover:underline">
        {r.customerName || "—"}
      </Link>
    ) : (
      r.customerName || "—"
    ),
    invoiceDate: formatDisplayDate(r.invoiceDate),
    dueDate: r.dueDateMissing ? <span className="text-xs font-medium text-amber-700">No due date</span> : formatDisplayDate(r.dueDate),
    invoiceAmount: <Money amount={r.invoiceAmount} currency={r.currency} />,
    allocated: <Money amount={r.allocatedAmount} currency={r.currency} />,
    tds: <Money amount={r.tdsSettledAmount} currency={r.currency} />,
    adjustments: <Money amount={r.adjustmentAmount} currency={r.currency} />,
    outstanding: <Money amount={r.outstandingAmount} currency={r.currency} className="font-semibold text-slate-900" />,
    lastPayment: <LastPaymentDate value={r.lastPaymentDate} />,
    daysOverdue: (
      <span className={`tabular-nums ${r.daysOverdue > 0 ? "font-semibold text-rose-700" : "text-slate-500"}`}>{r.daysOverdue ?? "—"}</span>
    ),
    bucket: <AgingBucketBadge bucket={r.agingBucket} />,
    paymentStatus: <PaymentStatusBadge status={r.paymentStatus} />,
    currency: <span className="font-semibold">{r.currency || "—"}</span>,
  }));
  return (
    <ARTable
      headers={columns.map((c) => ALL[c])}
      columns={columns}
      rows={tableRows}
      loading={loading}
      emptyMessage={emptyMessage}
    />
  );
}

/** lastPaymentDate (Phase 7): null when no payment is applied on the reporting date — never a made-up date. */
function LastPaymentDate({ value }) {
  return value ? <span className="whitespace-nowrap">{formatDisplayDate(value)}</span> : <span className="text-xs text-slate-400">No payment applied</span>;
}

/** Read-only aging detail of one invoice on the reporting date. */
export function AgingInvoiceDialog({ invoice, asOfDate, onClose }) {
  if (!invoice) return null;
  const r = invoice;
  const item = (label, value) => (
    <div className="flex items-start justify-between gap-4 border-b border-slate-100 py-2 text-sm last:border-0">
      <dt className="text-slate-500">{label}</dt>
      <dd className="text-right font-medium text-slate-900">{value}</dd>
    </div>
  );
  return (
    <Dialog
      open
      title={`Invoice ${r.invoiceNumber || ""} — aging`}
      onClose={onClose}
      footer={
        <>
          {r.customerId && (
            <Link to={`${REPORTING_PATHS.ledger(r.customerId)}${asOfDate ? `?asOfDate=${asOfDate}` : ""}`} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-semibold text-slate-700 hover:bg-slate-50">
              <BookOpen className="h-4 w-4" /> Customer ledger
            </Link>
          )}
          {r.invoiceId && (
            <Link to={REPORTING_PATHS.invoice(r.invoiceId)} className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-blue-700">
              <ExternalLink className="h-4 w-4" /> Open invoice
            </Link>
          )}
        </>
      }
    >
      <p className="mb-3 rounded-md bg-slate-50 px-3 py-2 text-xs text-slate-600">
        Position on the reporting date <strong>{formatLongDate(asOfDate)}</strong>, as calculated by the backend. The invoice page shows today&apos;s balance.
      </p>
      <dl>
        {item("Customer", r.customerName || "—")}
        {item("Invoice date", formatDisplayDate(r.invoiceDate))}
        {item("Due date", r.dueDateMissing ? "Not set (never counted as overdue)" : formatDisplayDate(r.dueDate))}
        {item("Invoice amount", <Money amount={r.invoiceAmount} currency={r.currency} />)}
        {item("Allocated payments (bank / cash)", <Money amount={r.allocatedAmount} currency={r.currency} />)}
        {item("Accepted TDS (settled)", <Money amount={r.tdsSettledAmount} currency={r.currency} />)}
        {r.tdsPendingVerificationAmount != null && item("— TDS awaiting confirmation", <Money amount={r.tdsPendingVerificationAmount} currency={r.currency} />)}
        {r.tdsReconciledAmount != null && item("— TDS reconciled", <Money amount={r.tdsReconciledAmount} currency={r.currency} />)}
        {item("Approved adjustments", <Money amount={r.adjustmentAmount} currency={r.currency} />)}
        {item("Outstanding", <Money amount={r.outstandingAmount} currency={r.currency} className="text-base font-bold" />)}
        {item("Last payment date", <LastPaymentDate value={r.lastPaymentDate} />)}
        {item("Days overdue", r.daysOverdue ?? "—")}
        {item("Aging bucket", <AgingBucketBadge bucket={r.agingBucket} />)}
        {item("Payment status", <PaymentStatusBadge status={r.paymentStatus} />)}
        {item("Invoice status", r.invoiceStatus ? <StatusBadge label={r.invoiceStatus} size="sm" /> : "—")}
        {item("Currency", r.currency || "—")}
      </dl>
    </Dialog>
  );
}

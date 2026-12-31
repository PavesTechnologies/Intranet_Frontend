import InvoiceAgingReport from "./InvoiceAgingReport";

/** /account-receivable/outstanding-receivables/overdue — GET /api/v1/receivables/overdue */
export default function OverdueInvoices() {
  return <InvoiceAgingReport mode="overdue" />;
}

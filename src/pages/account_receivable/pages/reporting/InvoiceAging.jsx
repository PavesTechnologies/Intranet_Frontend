import InvoiceAgingReport from "./InvoiceAgingReport";

/** /account-receivable/outstanding-receivables/invoices — GET /api/v1/receivables/aging/invoices */
export default function InvoiceAging() {
  return <InvoiceAgingReport mode="invoices" />;
}

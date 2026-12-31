import { useState } from "react";
import { RefreshCw, Info } from "lucide-react";

import Button from "../../../../components/Button/Button";
import ARClearFiltersButton from "../../components/common/ARClearFiltersButton";
import { ConsoleHeader, RegisterCard } from "../../components/receivables/ConsoleUI";
import { FilterSelect } from "../../components/receivables/ReceivablesWidgets";
import { ErrorBanner } from "../../components/inbox/InboxUI";
import useInboxRoles from "../../components/inbox/useInboxRoles";
import { useReportQuery, useUrlFilters, useReportingLookups } from "../../components/reporting/useReporting";
import { AgingInvoiceTable, AgingInvoiceDialog } from "../../components/reporting/AgingInvoiceTable";
import {
  ReportingNav,
  ReportingDateField,
  TextFilter,
  DateFilter,
  SortControl,
  ServerPagination,
  CurrencyTotalsTable,
  ReadOnlyNote,
  allOption,
  bucketOptions,
  currencyOptions,
} from "../../components/reporting/ReportingUI";
import {
  DEFAULT_PAGE_SIZE,
  INVOICE_SORTS,
  INVOICE_STATUSES,
  OUTSTANDING_PAYMENT_STATUSES,
  OVERDUE_BUCKETS,
  paymentStatusLabel,
  validateDateRange,
  getInvoiceAging,
  getOverdueInvoices,
} from "../../services/receivablesReportingService";

const INVOICE_DEFAULTS = {
  asOfDate: "",
  customerId: "",
  invoiceNumber: "",
  currency: "",
  invoiceStatus: "",
  paymentStatus: "",
  agingBucket: "",
  fromDate: "",
  toDate: "",
  search: "",
  sortBy: "dueDate",
  sortDirection: "ASC",
  page: 0,
  size: DEFAULT_PAGE_SIZE,
};

/** GET /receivables/overdue accepts no invoice/payment status or invoice-date filters. */
const OVERDUE_DEFAULTS = {
  asOfDate: "",
  customerId: "",
  invoiceNumber: "",
  currency: "",
  agingBucket: "",
  search: "",
  sortBy: "daysOverdue",
  sortDirection: "DESC",
  page: 0,
  size: DEFAULT_PAGE_SIZE,
};

const MODES = {
  invoices: {
    nav: "invoices",
    title: "Invoice Aging",
    subtitle: "Outstanding balance and aging position of each invoice on the selected reporting date.",
    register: "Invoice-wise aging",
    defaults: INVOICE_DEFAULTS,
    fetch: getInvoiceAging,
    empty: "No outstanding invoices match these filters on the selected reporting date.",
  },
  overdue: {
    nav: "overdue",
    title: "Overdue Invoices",
    subtitle: "Invoices past their due date with an outstanding balance on the selected reporting date — most overdue first.",
    register: "Overdue invoices",
    defaults: OVERDUE_DEFAULTS,
    fetch: getOverdueInvoices,
    empty: "No invoices are overdue for these filters on the selected reporting date.",
  },
};

export default function InvoiceAgingReport({ mode = "invoices" }) {
  const cfg = MODES[mode] || MODES.invoices;
  const overdue = mode === "overdue";
  const { isExecutive } = useInboxRoles();
  const [filters, setFilters, resetFilters] = useUrlFilters(cfg.defaults);
  const { currencies, customers } = useReportingLookups({ isExecutive });
  const [selected, setSelected] = useState(null);

  const rangeError = overdue ? null : validateDateRange(filters.fromDate, filters.toDate, "Invoice date from");
  const key = JSON.stringify(filters);
  const query = useReportQuery((opts) => cfg.fetch(filters, opts), key, { enabled: !rangeError });
  const pageData = query.data?.page || null;
  const reportedDate = query.data?.asOfDate || filters.asOfDate || null;

  const customerOptions = [
    allOption("All customers"),
    ...customers.options.map((c) => ({ value: String(c.customerId), label: c.customerName })),
    ...(filters.customerId && !customers.options.some((c) => String(c.customerId) === filters.customerId)
      ? [{ value: filters.customerId, label: filters.customerId }]
      : []),
  ];

  return (
    <div className="space-y-5">
      <ConsoleHeader
        eyebrow="Accounts Receivable"
        tagline="Due-date aging"
        title={cfg.title}
        subtitle={cfg.subtitle}
        actions={
          <Button variant="outline" size="small" onClick={query.reload} disabled={query.loading} className="flex items-center gap-1.5">
            <RefreshCw className={`h-4 w-4 ${query.loading ? "animate-spin" : ""}`} /> Refresh
          </Button>
        }
      />
      <ReportingNav active={cfg.nav} />

      <RegisterCard
        title={cfg.register}
        subtitle="Select a row for its aging detail; the invoice number opens the invoice, the customer opens their ledger."
        wideToolbar
        toolbar={<ARClearFiltersButton onClick={resetFilters} />}
        footer={
          <ServerPagination pageData={pageData} size={filters.size} onPage={(page) => setFilters({ page })} onSize={(size) => setFilters({ size })} />
        }
      >
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
          <ReportingDateField value={filters.asOfDate} reportedDate={query.data?.asOfDate} onChange={(v) => setFilters({ asOfDate: v })} />
          <TextFilter label="Search" value={filters.search} placeholder="Invoice or customer" onChange={(v) => setFilters({ search: v })} />
          <TextFilter label="Invoice number" value={filters.invoiceNumber} onChange={(v) => setFilters({ invoiceNumber: v })} />
          <FilterSelect label="Customer" value={filters.customerId} onChange={(v) => setFilters({ customerId: v })} options={customerOptions} />
          <FilterSelect label="Currency" value={filters.currency} onChange={(v) => setFilters({ currency: v })} options={currencyOptions(currencies, filters.currency)} />
          <FilterSelect
            label="Aging bucket"
            value={filters.agingBucket}
            onChange={(v) => setFilters({ agingBucket: v })}
            options={overdue ? bucketOptions(OVERDUE_BUCKETS, "All overdue buckets") : bucketOptions()}
          />
          {!overdue && (
            <>
              <FilterSelect
                label="Invoice status"
                value={filters.invoiceStatus}
                onChange={(v) => setFilters({ invoiceStatus: v })}
                options={[allOption("All invoice statuses"), ...INVOICE_STATUSES.map((s) => ({ value: s, label: s.replace(/_/g, " ") }))]}
              />
              <FilterSelect
                label="Payment status"
                value={filters.paymentStatus}
                onChange={(v) => setFilters({ paymentStatus: v })}
                options={[allOption("All payment statuses"), ...OUTSTANDING_PAYMENT_STATUSES.map((s) => ({ value: s, label: paymentStatusLabel(s) }))]}
              />
              <DateFilter label="Invoice date from" value={filters.fromDate} max={filters.toDate} onChange={(v) => setFilters({ fromDate: v })} />
              <DateFilter label="Invoice date to" value={filters.toDate} min={filters.fromDate} onChange={(v) => setFilters({ toDate: v })} />
            </>
          )}
          <SortControl options={INVOICE_SORTS} sortBy={filters.sortBy} sortDirection={filters.sortDirection} onChange={setFilters} />
        </div>

        {customers.error && <p className="text-xs text-amber-700">{customers.error} The customer filter is unavailable.</p>}
        {overdue && (
          <p className="flex items-center gap-1.5 text-xs text-slate-500">
            <Info className="h-3.5 w-3.5" /> Only invoices with an outstanding balance and a due date before the reporting date are listed. Fully paid invoices and invoices without a due date are never overdue.
          </p>
        )}
        {rangeError && <p role="alert" className="text-sm text-rose-600">{rangeError}</p>}

        <ErrorBanner message={query.error} onRetry={query.reload} />
        {!query.error && !rangeError && (
          <>
            {!query.loading && <CurrencyTotalsTable totals={query.data?.totalsByCurrency} />}
            <AgingInvoiceTable rows={pageData?.content} loading={query.loading} emptyMessage={cfg.empty} onOpen={setSelected} asOfDate={reportedDate} />
          </>
        )}
      </RegisterCard>

      <AgingInvoiceDialog invoice={selected} asOfDate={reportedDate} onClose={() => setSelected(null)} />
      <ReadOnlyNote />
    </div>
  );
}

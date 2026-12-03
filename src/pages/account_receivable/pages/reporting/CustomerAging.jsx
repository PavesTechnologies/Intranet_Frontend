import { useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { RefreshCw, BookOpen } from "lucide-react";

import Button from "../../../../components/Button/Button";
import ARTable from "../../components/common/ARTable";
import ARClearFiltersButton from "../../components/common/ARClearFiltersButton";
import { ConsoleHeader, RegisterCard } from "../../components/receivables/ConsoleUI";
import { FilterSelect } from "../../components/receivables/ReceivablesWidgets";
import { ErrorBanner } from "../../components/inbox/InboxUI";
import useInboxRoles from "../../components/inbox/useInboxRoles";
import { useReportQuery, useUrlFilters, useReportingLookups } from "../../components/reporting/useReporting";
import {
  ReportingNav,
  ReportingDateField,
  TextFilter,
  SortControl,
  ServerPagination,
  Money,
  CurrencyTotalsTable,
  ReadOnlyNote,
  REPORTING_PATHS,
  allOption,
  bucketOptions,
  currencyOptions,
} from "../../components/reporting/ReportingUI";
import {
  AGING_BUCKETS,
  CUSTOMER_SORTS,
  DEFAULT_PAGE_SIZE,
  OUTSTANDING_PAYMENT_STATUSES,
  paymentStatusLabel,
  getCustomerAging,
} from "../../services/receivablesReportingService";

const DEFAULTS = {
  asOfDate: "",
  currency: "",
  search: "",
  agingBucket: "",
  paymentStatus: "",
  sortBy: "customerName",
  sortDirection: "ASC",
  page: 0,
  size: DEFAULT_PAGE_SIZE,
};

const HEADERS = ["Customer", "Currency", "Total Outstanding", ...AGING_BUCKETS.map((b) => b.label), "Total Overdue", "Max Days Overdue", "Overdue Invoices", "Actions"];
const COLUMNS = ["customer", "currency", "outstanding", ...AGING_BUCKETS.map((b) => b.key), "overdue", "maxDays", "overdueInvoices", "actions"];

export default function CustomerAging() {
  const navigate = useNavigate();
  const { isExecutive } = useInboxRoles();
  const [filters, setFilters, resetFilters] = useUrlFilters(DEFAULTS);
  const { currencies } = useReportingLookups({ isExecutive, needCustomers: false });

  const key = JSON.stringify(filters);
  const query = useReportQuery((opts) => getCustomerAging(filters, opts), key);
  const pageData = query.data?.page || null;

  const openLedger = (customerId) => {
    const q = filters.asOfDate ? `?asOfDate=${filters.asOfDate}` : "";
    navigate(`${REPORTING_PATHS.ledger(customerId)}${q}`);
  };

  const rows = useMemo(
    () =>
      (pageData?.content || []).map((c) => ({
        onRowClick: c.customerId ? () => openLedger(c.customerId) : undefined,
        customer: (
          <div className="min-w-[10rem]">
            <div className="font-semibold text-slate-800">{c.customerName || "—"}</div>
            {c.customerId && <div className="font-mono text-[10px] text-slate-400" title={String(c.customerId)}>{String(c.customerId)}</div>}
          </div>
        ),
        currency: <span className="font-semibold">{c.currency || "—"}</span>,
        outstanding: <Money amount={c.totalOutstanding} currency={c.currency} className="font-semibold" />,
        ...Object.fromEntries(AGING_BUCKETS.map((b) => [b.key, <Money key={b.key} amount={c[b.field]} currency={c.currency} />])),
        overdue: <Money amount={c.totalOverdue} currency={c.currency} className="font-semibold text-rose-700" />,
        maxDays: <span className="tabular-nums">{c.maxDaysOverdue ?? "—"}</span>,
        overdueInvoices: (
          <span className="tabular-nums">
            {c.overdueInvoiceCount ?? "—"}
            {c.invoiceCount != null && <span className="text-slate-400"> / {c.invoiceCount}</span>}
          </span>
        ),
        actions: c.customerId ? (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              openLedger(c.customerId);
            }}
            className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:underline"
          >
            <BookOpen className="h-3.5 w-3.5" /> Ledger
          </button>
        ) : null,
      })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [pageData, filters.asOfDate]
  );

  return (
    <div className="space-y-5">
      <ConsoleHeader
        eyebrow="Accounts Receivable"
        tagline="Due-date aging"
        title="Customer Aging"
        subtitle="Outstanding and overdue balance of each customer, per currency, on the selected reporting date."
        actions={
          <Button variant="outline" size="small" onClick={query.reload} disabled={query.loading} className="flex items-center gap-1.5">
            <RefreshCw className={`h-4 w-4 ${query.loading ? "animate-spin" : ""}`} /> Refresh
          </Button>
        }
      />
      <ReportingNav active="customers" />

      <RegisterCard
        title="Customer-wise aging"
        subtitle="One row per customer and currency. Select a customer to open their ledger."
        wideToolbar
        toolbar={<ARClearFiltersButton onClick={resetFilters} />}
        footer={
          <ServerPagination
            pageData={pageData}
            size={filters.size}
            onPage={(page) => setFilters({ page })}
            onSize={(size) => setFilters({ size })}
          />
        }
      >
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
          <ReportingDateField value={filters.asOfDate} reportedDate={query.data?.asOfDate} onChange={(v) => setFilters({ asOfDate: v })} />
          <TextFilter label="Search customer" value={filters.search} placeholder="Customer or invoice" onChange={(v) => setFilters({ search: v })} />
          <FilterSelect label="Currency" value={filters.currency} onChange={(v) => setFilters({ currency: v })} options={currencyOptions(currencies, filters.currency)} />
          <FilterSelect label="Aging bucket" value={filters.agingBucket} onChange={(v) => setFilters({ agingBucket: v })} options={bucketOptions()} />
          <FilterSelect
            label="Payment status"
            value={filters.paymentStatus}
            onChange={(v) => setFilters({ paymentStatus: v })}
            options={[allOption("All payment statuses"), ...OUTSTANDING_PAYMENT_STATUSES.map((s) => ({ value: s, label: paymentStatusLabel(s) }))]}
          />
          <SortControl options={CUSTOMER_SORTS} sortBy={filters.sortBy} sortDirection={filters.sortDirection} onChange={setFilters} />
        </div>

        <ErrorBanner message={query.error} onRetry={query.reload} />
        {!query.error && (
          <>
            {!query.loading && <CurrencyTotalsTable totals={query.data?.totalsByCurrency} />}
            <ARTable
              headers={HEADERS}
              columns={COLUMNS}
              rows={rows}
              loading={query.loading}
              emptyMessage="No customer has an outstanding balance for these filters on the selected reporting date."
            />
          </>
        )}
      </RegisterCard>

      <ReadOnlyNote />
    </div>
  );
}

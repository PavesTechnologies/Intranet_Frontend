import { useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { RefreshCw, BookOpen, CalendarRange, Wallet, Info } from "lucide-react";

import Button from "../../../../components/Button/Button";
import LoadingSpinner from "../../../../components/LoadingSpinner";
import BackIconButton from "../../components/common/BackIconButton";
import ARTable from "../../components/common/ARTable";
import ARClearFiltersButton from "../../components/common/ARClearFiltersButton";
import { ConsoleHeader, SectionCard } from "../../components/receivables/ConsoleUI";
import { FilterSelect } from "../../components/receivables/ReceivablesWidgets";
import { ErrorBanner } from "../../components/inbox/InboxUI";
import { useReportQuery, useUrlFilters } from "../../components/reporting/useReporting";
import { AgingInvoiceTable, AgingInvoiceDialog } from "../../components/reporting/AgingInvoiceTable";
import {
  ReportingDateField,
  TextFilter,
  DateFilter,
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
import { formatDisplayDate, formatDisplayDateTime } from "../../utils/format";
import {
  DEFAULT_PAGE_SIZE,
  INVOICE_SORTS,
  LEDGER_TRANSACTION_TYPES,
  ledgerTypeLabel,
  formatLongDate,
  todayIso,
  validateDateRange,
  getCustomerLedgerSummary,
  getCustomerAgingDetails,
  getCustomerLedger,
} from "../../services/receivablesReportingService";

/** Customer invoice aging (API 3) — keys prefixed so its filters and page are independent of the ledger's. */
const AGING_DEFAULTS = { asOfDate: "", agingCurrency: "", agingBucket: "", agingSortBy: "dueDate", agingSortDirection: "ASC", agingPage: 0, agingSize: 10 };
/** Ledger transactions (API 6). */
const LEDGER_DEFAULTS = {
  fromDate: "",
  toDate: "",
  currency: "",
  transactionType: "",
  invoiceNumber: "",
  paymentReference: "",
  sortDirection: "ASC",
  page: 0,
  size: DEFAULT_PAGE_SIZE,
};

const LEDGER_HEADERS = ["Date", "Type", "Description", "Invoice", "Payment Ref", "Debit", "Credit", "Running Balance", "Currency", "Status"];
const LEDGER_COLUMNS = ["date", "type", "description", "invoice", "payment", "debit", "credit", "balance", "currency", "txnStatus"];

/** A debit/credit cell: the backend's value as returned — a zero side is shown as "—", never moved to the other column. */
const sideAmount = (amount, currency, cls) =>
  amount === null || amount === undefined || Number(amount) === 0 ? <span className="text-slate-300">—</span> : <Money amount={amount} currency={currency} className={cls} />;

export default function CustomerLedgerDetail() {
  const { customerId } = useParams();
  const navigate = useNavigate();
  const [aging, setAging, resetAging] = useUrlFilters(AGING_DEFAULTS, { pageKey: "agingPage" });
  const [ledgerFilters, setLedger, resetLedger] = useUrlFilters(LEDGER_DEFAULTS);
  const [selected, setSelected] = useState(null);

  const summary = useReportQuery((opts) => getCustomerLedgerSummary(customerId, opts), customerId);

  const agingParams = useMemo(
    () => ({
      asOfDate: aging.asOfDate,
      currency: aging.agingCurrency,
      agingBucket: aging.agingBucket,
      sortBy: aging.agingSortBy,
      sortDirection: aging.agingSortDirection,
      page: aging.agingPage,
      size: aging.agingSize,
    }),
    [aging]
  );
  const agingQuery = useReportQuery((opts) => getCustomerAgingDetails(customerId, agingParams, opts), `${customerId}|${JSON.stringify(agingParams)}`);

  const rangeError = validateDateRange(ledgerFilters.fromDate, ledgerFilters.toDate);
  const ledgerQuery = useReportQuery(
    (opts) => getCustomerLedger(customerId, ledgerFilters, opts),
    `${customerId}|${JSON.stringify(ledgerFilters)}`,
    { enabled: !rangeError }
  );

  const s = summary.data;
  const customerName = s?.customerName || ledgerQuery.data?.customerName || null;
  const summaryCurrencies = (s?.currencies || []).map((c) => c.currency);
  const reportedDate = agingQuery.data?.asOfDate || aging.asOfDate || null;
  const transactions = ledgerQuery.data?.transactions || null;
  const opening = ledgerQuery.data?.openingBalanceByCurrency || [];
  // The summary API has no reporting date: it is always today's position. Aging (API 3) follows asOfDate.
  const summaryDate = s?.asOfDate || todayIso();
  const agingIsHistorical = Boolean(reportedDate) && reportedDate < todayIso();

  const refreshAll = () => {
    summary.reload();
    agingQuery.reload();
    ledgerQuery.reload();
  };

  const ledgerRows = (transactions?.content || []).map((e) => ({
    date: <span className="whitespace-nowrap">{formatDisplayDateTime(e.transactionDate)}</span>,
    type: <span className="whitespace-nowrap font-medium text-slate-800">{ledgerTypeLabel(e.transactionType)}</span>,
    description: (
      <div className="min-w-[12rem]">
        <div>{e.description || "—"}</div>
        {(e.createdBy || e.approvedBy) && (
          <div className="text-[10px] text-slate-400">
            {e.createdBy && <>By {e.createdBy}</>}
            {e.approvedBy && <> · Approved by {e.approvedBy}</>}
          </div>
        )}
      </div>
    ),
    invoice: e.invoiceId ? (
      <Link to={REPORTING_PATHS.invoice(e.invoiceId)} className="font-mono text-indigo-700 hover:underline">{e.invoiceNumber || "Invoice"}</Link>
    ) : (
      <span className="font-mono">{e.invoiceNumber || "—"}</span>
    ),
    payment: e.paymentId ? (
      <Link to={REPORTING_PATHS.payment(e.paymentId)} className="font-mono text-indigo-700 hover:underline">{e.paymentReference || "Payment"}</Link>
    ) : (
      <span className="font-mono">{e.paymentReference || "—"}</span>
    ),
    debit: sideAmount(e.debit, e.currency, "text-slate-900"),
    credit: sideAmount(e.credit, e.currency, "text-emerald-700"),
    balance: <Money amount={e.runningBalance} currency={e.currency} className="font-semibold text-slate-900" />,
    currency: <span className="font-semibold">{e.currency || "—"}</span>,
    txnStatus: e.transactionStatus ? <span className="text-[11px] font-semibold uppercase text-slate-500">{e.transactionStatus.replace(/_/g, " ")}</span> : "—",
  }));

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-3">
        <BackIconButton onClick={() => navigate(REPORTING_PATHS.ledgerPicker)} label="Back to customer ledger" />
        <div className="min-w-0 flex-1">
          <ConsoleHeader
            eyebrow="Customer Ledger"
            tagline="Read-only"
            title={customerName || (summary.loading ? "Loading customer…" : "Customer")}
            subtitle={
              <span className="flex flex-wrap gap-x-4 gap-y-1">
                <span>Customer ID: <span className="font-mono">{customerId}</span></span>
                {s?.customerGstin && <span>GSTIN: <span className="font-mono">{s.customerGstin}</span></span>}
                {s?.customerEmail && <span>Email: {s.customerEmail}</span>}
              </span>
            }
            actions={
              <Button variant="outline" size="small" onClick={refreshAll} className="flex items-center gap-1.5">
                <RefreshCw className="h-4 w-4" /> Refresh
              </Button>
            }
          />
        </div>
      </div>

      {/* API 7 — financial summary per currency. Always the current position (the API takes no reporting date). */}
      <SectionCard
        icon={Wallet}
        title="Current financial position"
        subtitle={`As of today, ${formatLongDate(summaryDate)}. Each currency is reported separately. The reporting date below does not change these figures.`}
        right={<PeriodBadge kind="current" label={`Current · ${formatLongDate(summaryDate)}`} />}
      >
        {agingIsHistorical && (
          <p className="mb-3 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800" data-testid="summary-current-notice">
            You are viewing invoice aging as of {formatLongDate(reportedDate)}. This summary is today&apos;s position, not the position on that date.
          </p>
        )}
        <ErrorBanner message={summary.error} onRetry={summary.reload} />
        {summary.loading ? (
          <LoadingSpinner text="Loading summary..." />
        ) : summary.error ? null : !s?.currencies.length ? (
          <p className="text-sm text-slate-500">This customer has no invoices or payments yet.</p>
        ) : (
          <div className="grid gap-4 lg:grid-cols-2" data-testid="ledger-summary">
            {s.currencies.map((c) => (
              <div key={c.currency} className="rounded-lg border border-slate-200 p-4" aria-label={`Summary ${c.currency}`}>
                <div className="mb-3 flex items-center justify-between">
                  <span className="text-sm font-bold text-slate-900">{c.currency}</span>
                  {c.lastTransactionDate && <span className="text-[11px] text-slate-400">Last transaction {formatDisplayDateTime(c.lastTransactionDate)}</span>}
                </div>
                <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
                  <SummaryLine label="Total invoiced" value={<Money amount={c.totalInvoiced} currency={c.currency} />} />
                  <SummaryLine label="Allocated payments (posted)" value={<Money amount={c.totalPostedAllocated} currency={c.currency} />} />
                  <SummaryLine label="Accepted TDS" hint="Settles invoices; evidence reconciled separately" value={<Money amount={c.totalTdsSettled} currency={c.currency} />} />
                  {c.totalTdsPendingVerification != null && (
                    <SummaryLine label="TDS awaiting confirmation" hint="Accepted; certificate / tax credit not yet matched" value={<Money amount={c.totalTdsPendingVerification} currency={c.currency} />} />
                  )}
                  {c.totalTdsReconciled != null && <SummaryLine label="TDS reconciled" value={<Money amount={c.totalTdsReconciled} currency={c.currency} />} />}
                  {c.totalTdsPendingAcceptance != null && (
                    <SummaryLine label="TDS pending acceptance" hint="Customer claims not yet accepted — still in total outstanding" value={<Money amount={c.totalTdsPendingAcceptance} currency={c.currency} />} />
                  )}
                  <SummaryLine label="Approved adjustments" hint="Credit notes and write-offs less debit notes" value={<Money amount={c.totalAdjustments} currency={c.currency} />} />
                  <SummaryLine label="Total outstanding" value={<Money amount={c.totalOutstanding} currency={c.currency} className="font-bold" />} />
                  <SummaryLine label="Unapplied cash" hint="Not allocated to any invoice" value={<Money amount={c.totalUnappliedCash} currency={c.currency} />} />
                  <SummaryLine label="Open invoices" value={c.openInvoices ?? "—"} />
                  <SummaryLine label="Partially paid invoices" value={c.partiallyPaidInvoices ?? "—"} />
                  <SummaryLine label="Paid invoices" value={c.fullyPaidInvoices ?? "—"} />
                  <SummaryLine label="Overdue invoices" value={c.overdueInvoices ?? "—"} />
                </dl>
              </div>
            ))}
          </div>
        )}
      </SectionCard>

      {/* API 3 — this customer's invoice aging on the reporting date */}
      <SectionCard
        icon={CalendarRange}
        title={`Invoice aging as of ${formatLongDate(reportedDate || todayIso())}`}
        subtitle="This customer's outstanding invoices on the selected reporting date, as calculated by the backend."
        right={
          <PeriodBadge
            kind={agingIsHistorical ? "historical" : "current"}
            label={agingIsHistorical ? `Historical · ${formatLongDate(reportedDate)}` : "Current · today"}
          />
        }
      >
        <div className="mb-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <ReportingDateField value={aging.asOfDate} reportedDate={agingQuery.data?.asOfDate} onChange={(v) => setAging({ asOfDate: v })} />
          <FilterSelect label="Currency" value={aging.agingCurrency} onChange={(v) => setAging({ agingCurrency: v })} options={currencyOptions(summaryCurrencies, aging.agingCurrency)} />
          <FilterSelect label="Aging bucket" value={aging.agingBucket} onChange={(v) => setAging({ agingBucket: v })} options={bucketOptions()} />
          <SortControl
            options={INVOICE_SORTS.filter((o) => o.value !== "customerName")}
            sortBy={aging.agingSortBy}
            sortDirection={aging.agingSortDirection}
            onChange={({ sortBy, sortDirection }) => setAging({ agingSortBy: sortBy, agingSortDirection: sortDirection })}
          />
          <div className="flex items-end">
            <ARClearFiltersButton onClick={resetAging} />
          </div>
        </div>
        <ErrorBanner message={agingQuery.error} onRetry={agingQuery.reload} />
        {!agingQuery.error && (
          <div className="space-y-3">
            {!agingQuery.loading && <CurrencyTotalsTable totals={agingQuery.data?.totalsByCurrency} caption="This customer's totals for all matching invoices, per currency" />}
            <AgingInvoiceTable
              rows={agingQuery.data?.page.content}
              loading={agingQuery.loading}
              asOfDate={reportedDate}
              onOpen={setSelected}
              columns={["invoice", "invoiceDate", "dueDate", "invoiceAmount", "allocated", "tds", "adjustments", "outstanding", "lastPayment", "daysOverdue", "bucket", "paymentStatus", "currency"]}
              emptyMessage="This customer has no outstanding invoices on the selected reporting date."
            />
            <ServerPagination
              pageData={agingQuery.data?.page}
              size={aging.agingSize}
              onPage={(p) => setAging({ agingPage: p })}
              onSize={(n) => setAging({ agingSize: n })}
            />
          </div>
        )}
      </SectionCard>

      {/* API 6 — transactions */}
      <SectionCard icon={BookOpen} title="Transactions" subtitle="Debit increases the amount owed (invoice issued, allocation undone or reversed); credit reduces it (posted payment allocated).">
        <div className="mb-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <DateFilter label="From date" value={ledgerFilters.fromDate} max={ledgerFilters.toDate} onChange={(v) => setLedger({ fromDate: v })} />
          <DateFilter label="To date" value={ledgerFilters.toDate} min={ledgerFilters.fromDate} onChange={(v) => setLedger({ toDate: v })} />
          <FilterSelect label="Currency" value={ledgerFilters.currency} onChange={(v) => setLedger({ currency: v })} options={currencyOptions(summaryCurrencies, ledgerFilters.currency)} />
          <FilterSelect
            label="Transaction type"
            value={ledgerFilters.transactionType}
            onChange={(v) => setLedger({ transactionType: v })}
            options={[allOption("All types"), ...Object.entries(LEDGER_TRANSACTION_TYPES).map(([value, label]) => ({ value, label }))]}
          />
          <TextFilter label="Invoice number" value={ledgerFilters.invoiceNumber} onChange={(v) => setLedger({ invoiceNumber: v })} />
          <TextFilter label="Payment reference" value={ledgerFilters.paymentReference} onChange={(v) => setLedger({ paymentReference: v })} />
          <FilterSelect
            label="Order"
            value={ledgerFilters.sortDirection}
            onChange={(v) => setLedger({ sortDirection: v })}
            options={[{ value: "ASC", label: "Oldest first" }, { value: "DESC", label: "Newest first" }]}
          />
          <div className="flex items-end">
            <ARClearFiltersButton onClick={resetLedger} />
          </div>
        </div>

        {rangeError && <p role="alert" className="mb-2 text-sm text-rose-600">{rangeError}</p>}
        <ErrorBanner message={ledgerQuery.error} onRetry={ledgerQuery.reload} />

        {!rangeError && !ledgerQuery.error && (
          <div className="space-y-3">
            {ledgerFilters.fromDate && !ledgerQuery.loading && (
              <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm" data-testid="opening-balances">
                <span className="font-semibold text-slate-700">Opening balance before {formatDisplayDate(ledgerFilters.fromDate)}: </span>
                {opening.length === 0 ? (
                  <span className="text-slate-500">no earlier transactions.</span>
                ) : (
                  opening.map((o, i) => (
                    <span key={o.currency}>
                      {i > 0 && <span className="text-slate-300"> · </span>}
                      <Money amount={o.amount} currency={o.currency} className="font-semibold" />
                    </span>
                  ))
                )}
              </div>
            )}
            <p className="flex items-center gap-1.5 text-xs text-slate-500">
              <Info className="h-3.5 w-3.5" /> The running balance is the backend&apos;s, per currency over the customer&apos;s full history — filters hide lines but never change it.
            </p>
            <ARTable
              headers={LEDGER_HEADERS}
              columns={LEDGER_COLUMNS}
              rows={ledgerRows}
              loading={ledgerQuery.loading}
              emptyMessage="No transactions match these filters."
            />
            <ServerPagination pageData={transactions} size={ledgerFilters.size} onPage={(p) => setLedger({ page: p })} onSize={(n) => setLedger({ size: n })} />
          </div>
        )}
      </SectionCard>

      <AgingInvoiceDialog invoice={selected} asOfDate={reportedDate} onClose={() => setSelected(null)} />
      <ReadOnlyNote>
        Read-only ledger. Unapplied cash, draft or unapproved payments and emailed payment confirmations are not invoice payments and do not appear as credits. Customer issues are not linked here: the ledger response carries no issue reference.
      </ReadOnlyNote>
    </div>
  );
}

/** Marks a section as today's position or a historical (reporting-date) position. */
function PeriodBadge({ kind, label }) {
  const tone = kind === "historical" ? "bg-violet-50 text-violet-700 ring-violet-600/20" : "bg-emerald-50 text-emerald-700 ring-emerald-600/20";
  return (
    <span data-testid={`period-${kind}`} className={`inline-flex shrink-0 items-center whitespace-nowrap rounded-md px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${tone}`}>
      {label}
    </span>
  );
}

function SummaryLine({ label, value, hint }) {
  return (
    <div className="flex flex-col">
      <dt className="text-[11px] font-medium uppercase tracking-wide text-slate-500">{label}</dt>
      <dd className="font-semibold tabular-nums text-slate-900">{value}</dd>
      {hint && <dd className="text-[10px] text-slate-400">{hint}</dd>}
    </div>
  );
}

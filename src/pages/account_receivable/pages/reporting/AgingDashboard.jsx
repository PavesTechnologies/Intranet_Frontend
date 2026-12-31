import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ResponsiveContainer, BarChart, Bar, Cell, XAxis, YAxis, CartesianGrid, Tooltip } from "recharts";
import { RefreshCw, Wallet, AlertTriangle, Clock, CalendarRange, FileWarning, Users, BarChart3 } from "lucide-react";

import Button from "../../../../components/Button/Button";
import LoadingSpinner from "../../../../components/LoadingSpinner";
import ARTable from "../../components/common/ARTable";
import ARClearFiltersButton from "../../components/common/ARClearFiltersButton";
import { ConsoleHeader, StatTile, SectionCard, Segmented } from "../../components/receivables/ConsoleUI";
import { FilterSelect } from "../../components/receivables/ReceivablesWidgets";
import { ErrorBanner } from "../../components/inbox/InboxUI";
import useInboxRoles from "../../components/inbox/useInboxRoles";
import { useReportQuery, useUrlFilters, useReportingLookups } from "../../components/reporting/useReporting";
import {
  ReportingNav,
  ReportingDateField,
  TextFilter,
  Money,
  moneyText,
  CurrencyTotalsTable,
  ReadOnlyNote,
  REPORTING_PATHS,
  allOption,
  bucketOptions,
  currencyOptions,
} from "../../components/reporting/ReportingUI";
import {
  AGING_BUCKETS,
  INVOICE_STATUSES,
  OUTSTANDING_PAYMENT_STATUSES,
  paymentStatusLabel,
  getAgingSummary,
  getCustomerAging,
} from "../../services/receivablesReportingService";

const DEFAULTS = { asOfDate: "", currency: "", search: "", invoiceStatus: "", paymentStatus: "", agingBucket: "" };
const TOP_CUSTOMERS = 5;

/** The aging buckets of one currency's BucketTotals, for the chart and the bucket list. */
const bucketRows = (totals) =>
  AGING_BUCKETS.map((b) => ({ key: b.key, label: b.label, color: b.color, overdue: b.overdue, amount: totals?.[b.field] ?? null }));

export default function AgingDashboard() {
  const navigate = useNavigate();
  const { isExecutive } = useInboxRoles();
  const [filters, setFilters, resetFilters] = useUrlFilters(DEFAULTS);
  const { currencies } = useReportingLookups({ isExecutive, needCustomers: false });
  const [pickedCurrency, setPickedCurrency] = useState("");

  const apiFilters = useMemo(
    () => ({
      asOfDate: filters.asOfDate,
      currency: filters.currency,
      search: filters.search,
      invoiceStatus: filters.invoiceStatus,
      paymentStatus: filters.paymentStatus,
      agingBucket: filters.agingBucket,
    }),
    [filters]
  );
  const key = JSON.stringify(apiFilters);

  // Independent widgets: a failure in one does not hide the other.
  const summary = useReportQuery((opts) => getAgingSummary(apiFilters, opts), key);
  const customers = useReportQuery(
    (opts) => getCustomerAging({ ...apiFilters, sortBy: "totalOverdue", sortDirection: "DESC", page: 0, size: TOP_CUSTOMERS }, opts),
    key
  );

  const totals = summary.data?.totalsByCurrency || [];
  const reportCurrencies = totals.map((t) => t.currency);
  const currency = reportCurrencies.includes(pickedCurrency) ? pickedCurrency : reportCurrencies[0] || "";
  const current = totals.find((t) => t.currency === currency) || null;
  const reportedDate = summary.data?.asOfDate || customers.data?.asOfDate || null;

  const refresh = () => {
    summary.reload();
    customers.reload();
  };

  const openBucket = (bucketKey) => {
    const bucket = AGING_BUCKETS.find((b) => b.key === bucketKey);
    const q = new URLSearchParams();
    if (filters.asOfDate) q.set("asOfDate", filters.asOfDate);
    if (currency) q.set("currency", currency);
    q.set("agingBucket", bucketKey);
    navigate(`${bucket?.overdue ? REPORTING_PATHS.overdue : REPORTING_PATHS.invoices}?${q.toString()}`);
  };

  const customerRows = (customers.data?.page.content || []).map((c) => ({
    onRowClick: c.customerId ? () => navigate(REPORTING_PATHS.ledger(c.customerId)) : undefined,
    customer: <span className="font-semibold text-slate-800">{c.customerName || "—"}</span>,
    currency: c.currency || "—",
    outstanding: <Money amount={c.totalOutstanding} currency={c.currency} />,
    overdue: <Money amount={c.totalOverdue} currency={c.currency} className="font-semibold text-rose-700" />,
    maxDays: c.maxDaysOverdue ?? "—",
    overdueInvoices: c.overdueInvoiceCount ?? "—",
  }));

  return (
    <div className="space-y-5">
      <ConsoleHeader
        eyebrow="Accounts Receivable"
        tagline="Due-date aging"
        title="Outstanding Receivables"
        subtitle="Outstanding customer balances by aging bucket on the selected reporting date."
        actions={
          <Button variant="outline" size="small" onClick={refresh} disabled={summary.loading} className="flex items-center gap-1.5">
            <RefreshCw className={`h-4 w-4 ${summary.loading ? "animate-spin" : ""}`} /> Refresh
          </Button>
        }
      />
      <ReportingNav active="dashboard" />

      <div className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7">
        <ReportingDateField value={filters.asOfDate} reportedDate={reportedDate} onChange={(v) => setFilters({ asOfDate: v })} />
        <FilterSelect label="Currency" value={filters.currency} onChange={(v) => setFilters({ currency: v })} options={currencyOptions(currencies, filters.currency)} />
        <TextFilter label="Search customer" value={filters.search} placeholder="Customer or invoice" onChange={(v) => setFilters({ search: v })} />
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
        <FilterSelect label="Aging bucket" value={filters.agingBucket} onChange={(v) => setFilters({ agingBucket: v })} options={bucketOptions()} />
        <div className="flex items-end">
          <ARClearFiltersButton onClick={resetFilters} />
        </div>
      </div>

      <ErrorBanner message={summary.error} onRetry={summary.reload} />

      {summary.loading ? (
        <LoadingSpinner text="Loading aging summary..." />
      ) : summary.error ? null : totals.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          No outstanding receivables match these filters on the selected reporting date.
        </div>
      ) : (
        <>
          {totals.length > 1 && (
            <div className="flex flex-wrap items-center gap-3">
              <Segmented
                label="Currency shown"
                value={currency}
                onChange={setPickedCurrency}
                options={reportCurrencies.map((c) => ({ value: c, label: c }))}
              />
              <span className="text-xs text-slate-500">
                Amounts are reported per currency and never added together. Showing {currency}.
              </span>
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4" data-testid="aging-kpis">
            <StatTile label={`Total Outstanding (${currency})`} value={moneyText(current?.totalOutstanding, currency)} icon={Wallet} />
            <StatTile label={`Total Overdue (${currency})`} value={moneyText(current?.totalOverdue, currency)} icon={AlertTriangle} variant="danger" iconClass="bg-rose-100 text-rose-700" />
            <StatTile label="Not Yet Due" value={moneyText(current?.notDue, currency)} icon={Clock} iconClass="bg-emerald-50 text-emerald-700" />
            <StatTile
              label="Overdue Invoices"
              value={current?.overdueInvoiceCount ?? "—"}
              hint={current?.invoiceCount != null ? `of ${current.invoiceCount} outstanding invoice${current.invoiceCount === 1 ? "" : "s"}` : null}
              icon={FileWarning}
              variant="warning"
              iconClass="bg-amber-100 text-amber-700"
            />
            {AGING_BUCKETS.filter((b) => b.overdue).map((b) => (
              <StatTile key={b.key} label={b.label} value={moneyText(current?.[b.field], currency)} icon={CalendarRange} iconClass="bg-slate-100 text-slate-700" />
            ))}
          </div>

          <div className="grid gap-4 lg:grid-cols-5">
            <SectionCard icon={BarChart3} title={`Aging distribution (${currency})`} subtitle="Select a bucket to open its invoices." className="lg:col-span-3">
              <AgingDistribution rows={bucketRows(current)} total={current?.totalOutstanding} currency={currency} onSelect={openBucket} />
            </SectionCard>

            <SectionCard icon={Users} title={`Summary (${currency})`} className="lg:col-span-2">
              <dl className="grid grid-cols-2 gap-3 text-sm" data-testid="dashboard-summary">
                {/* No API returns a distinct customer count; this is the customer aging row count
                    (one row per customer and currency), labelled as such. */}
                <SummaryItem
                  label="Customer-Currency Records"
                  hint="One per customer and currency — not a count of unique customers"
                  value={customers.loading ? "…" : customers.error ? "—" : customers.data?.page.totalElements ?? "—"}
                />
                <SummaryItem label="Outstanding invoices" value={current?.invoiceCount ?? "—"} />
                <SummaryItem label="Overdue invoices" value={current?.overdueInvoiceCount ?? "—"} />
                <SummaryItem label="Total overdue" value={moneyText(current?.totalOverdue, currency)} />
              </dl>
            </SectionCard>
          </div>

          {totals.length > 1 && <CurrencyTotalsTable totals={totals} caption="All currencies — reported separately" />}
        </>
      )}

      <SectionCard
        icon={AlertTriangle}
        iconClass="text-rose-600"
        title="Customers with the highest overdue balance"
        subtitle="Per customer and currency, from the customer aging report."
        right={
          <Button variant="outline" size="small" onClick={() => navigate(`${REPORTING_PATHS.customers}?sortBy=totalOverdue&sortDirection=DESC${filters.asOfDate ? `&asOfDate=${filters.asOfDate}` : ""}`)}>
            View all customers
          </Button>
        }
      >
        <ErrorBanner message={customers.error} onRetry={customers.reload} />
        {!customers.error && (
          <ARTable
            headers={["Customer", "Currency", "Total Outstanding", "Total Overdue", "Max Days Overdue", "Overdue Invoices"]}
            columns={["customer", "currency", "outstanding", "overdue", "maxDays", "overdueInvoices"]}
            rows={customerRows}
            loading={customers.loading}
            emptyMessage="No customers have an outstanding balance for these filters."
          />
        )}
      </SectionCard>

      <ReadOnlyNote />
    </div>
  );
}

function SummaryItem({ label, value, hint }) {
  return (
    <div className="rounded-lg border border-slate-100 bg-slate-50 p-3">
      <dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{label}</dt>
      <dd className="mt-1 text-lg font-bold tabular-nums text-slate-900">{value}</dd>
      {hint && <dd className="text-[10px] text-slate-400">{hint}</dd>}
    </div>
  );
}

/** Backend bucket amounts of one currency: a bar chart plus a clickable list (same values). */
function AgingDistribution({ rows, total, currency, onSelect }) {
  const max = Math.max(0, ...rows.map((r) => Number(r.amount) || 0));
  return (
    <div className="space-y-4">
      <div className="h-48 w-full" aria-hidden="true">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={rows} margin={{ top: 8, right: 8, left: 8, bottom: 4 }}>
            <CartesianGrid vertical={false} stroke="#f1f5f9" />
            <XAxis dataKey="label" tickLine={false} axisLine={{ stroke: "#e2e8f0" }} tick={{ fontSize: 11, fill: "#475569" }} interval={0} />
            <YAxis hide />
            <Tooltip
              cursor={{ fill: "rgba(148,163,184,0.12)" }}
              formatter={(value) => [moneyText(value, currency), currency]}
              contentStyle={{ borderRadius: 8, border: "1px solid #e2e8f0", fontSize: 12 }}
            />
            <Bar dataKey="amount" radius={[4, 4, 0, 0]} maxBarSize={56} onClick={(d) => d?.key && onSelect(d.key)} className="cursor-pointer">
              {rows.map((r) => (
                <Cell key={r.key} fill={r.color} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
      <ul className="space-y-1.5" aria-label="Aging buckets">
        {rows.map((r) => {
          const pct = total > 0 && r.amount != null ? Math.round((r.amount / total) * 100) : 0;
          const width = max > 0 && r.amount != null ? Math.max(2, Math.round((r.amount / max) * 100)) : 0;
          return (
            <li key={r.key}>
              <button
                type="button"
                onClick={() => onSelect(r.key)}
                aria-label={`${r.label}: ${moneyText(r.amount, currency)} — view invoices`}
                className="block w-full rounded-md px-1.5 py-1 text-left hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
              >
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-medium text-slate-700">{r.label}</span>
                  <span className="flex items-center gap-2">
                    <span className="font-semibold tabular-nums text-slate-900">{moneyText(r.amount, currency)}</span>
                    <span className="w-9 text-right text-[11px] tabular-nums text-slate-400">{pct}%</span>
                  </span>
                </div>
                <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                  <div className="h-full rounded-full" style={{ width: `${width}%`, backgroundColor: r.color }} />
                </div>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

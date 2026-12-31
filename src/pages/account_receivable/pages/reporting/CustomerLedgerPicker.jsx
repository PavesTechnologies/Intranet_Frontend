import { useNavigate, useLocation } from "react-router-dom";
import { BookOpen, Info } from "lucide-react";

import LoadingSpinner from "../../../../components/LoadingSpinner";
import SearchableSelect from "../../components/common/SearchableSelect";
import { ConsoleHeader, SectionCard } from "../../components/receivables/ConsoleUI";
import { ErrorBanner } from "../../components/inbox/InboxUI";
import useInboxRoles from "../../components/inbox/useInboxRoles";
import { useReportingLookups } from "../../components/reporting/useReporting";
import { ReportingNav, ReadOnlyNote, REPORTING_PATHS } from "../../components/reporting/ReportingUI";

/** /account-receivable/outstanding-receivables/ledger — choose the customer whose ledger to open. */
export default function CustomerLedgerPicker() {
  const navigate = useNavigate();
  const location = useLocation();
  const { isExecutive } = useInboxRoles();
  const { customers } = useReportingLookups({ isExecutive });
  const loading = !customers.loaded;
  const asOf = new URLSearchParams(location.search).get("asOfDate");
  const open = (customerId) => customerId && navigate(`${REPORTING_PATHS.ledger(customerId)}${asOf ? `?asOfDate=${asOf}` : ""}`);

  return (
    <div className="space-y-5">
      <ConsoleHeader
        eyebrow="Accounts Receivable"
        tagline="Customer ledger"
        title="Customer Ledger"
        subtitle="Invoices, payment allocations, unallocations and reversals of one customer, with running balances."
      />
      <ReportingNav active="ledgerPicker" />

      <SectionCard icon={BookOpen} title="Open a customer ledger">
        <ErrorBanner message={customers.error} />
        {loading ? (
          <LoadingSpinner text="Loading customers..." />
        ) : (
          <div className="space-y-3">
            <div className="max-w-md">
              <SearchableSelect
                label="Customer"
                placeholder="Search customer..."
                options={customers.options.map((c) => ({ value: String(c.customerId), label: c.customerName }))}
                value=""
                onChange={open}
                noMatchesMessage="No customer matches."
              />
            </div>
            {customers.partial && (
              <p className="flex items-center gap-1.5 text-xs text-slate-500">
                <Info className="h-3.5 w-3.5" /> The list shows customers with an outstanding balance (the full customer list is available to Finance Executives only). Any customer can also be opened from the aging reports.
              </p>
            )}
            {customers.options.length > 0 ? (
              <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3" aria-label="Customers">
                {customers.options.map((c) => (
                  <li key={c.customerId}>
                    <button
                      type="button"
                      onClick={() => open(String(c.customerId))}
                      className="flex w-full items-center justify-between gap-2 rounded-lg border border-slate-200 px-3 py-2 text-left text-sm hover:border-blue-400 hover:bg-blue-50/30"
                    >
                      <span className="truncate font-medium text-slate-800">{c.customerName}</span>
                      <BookOpen className="h-4 w-4 shrink-0 text-slate-400" />
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              !customers.error && <p className="text-sm text-slate-500">No customers are available.</p>
            )}
          </div>
        )}
      </SectionCard>
      <ReadOnlyNote />
    </div>
  );
}

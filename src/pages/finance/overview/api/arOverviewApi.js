import api from "@/api/axiosInstance";
import { AR_BASE_URL } from "@/pages/account_receivable/utils/apiAvailability";

/**
 * Accounts Receivable calls for the Financial Overview dashboard.
 *
 * AR owns the receivables slice of this page: what was invoiced and collected
 * in the period, what customers still owe and how far past due it is, the
 * per-customer breakdown, and the live overdue / approval queues. Both
 * endpoints take the dashboard's own period and customer filters, so the page
 * never aggregates raw invoices itself.
 *
 * Balances (outstanding, overdue, ageing) are a snapshot as at `to`, rebuilt
 * from the payments and adjustments applied by that date; `invoiced` and
 * `collected` sum the documents dated inside [from, to]. Pass the comparison
 * period to get the period-on-period deltas back with it.
 *
 * The host comes from the AR module's own AR_BASE_URL resolver, the same one
 * every other AR screen uses, so this page cannot drift onto a different
 * backend from the rest of Accounts Receivable. It is the AR_BASE_URL key of
 * window.__APP_CONFIG__ (public/config.js). AP and XMS resolve their hosts the
 * same way from AP_BASE_URL and XMS_BASE_URL.
 *
 * AR endpoints carry their own "/api/v1" prefix in the request path, so the
 * configured value must be the bare host - unlike AP_BASE_URL, which ends in
 * "/apm".
 */
export const arOverviewService = {
  /** Every AR figure the page shows, for one period and filter state. */
  getArOverview: ({ from, to, prevFrom, prevTo, customerId, trendMinMonths }, config = {}) =>
    api.get(`${AR_BASE_URL}/api/v1/finance-overview/ar`, {
      params: {
        from,
        to,
        ...(prevFrom && prevTo ? { compareFrom: prevFrom, compareTo: prevTo } : {}),
        ...(customerId ? { customerId } : {}),
        ...(trendMinMonths ? { trendMinMonths } : {}),
      },
      ...config,
    }),

  /** Customers that appear on an AR invoice - the filter's options. */
  getOptions: (config = {}) =>
    api.get(`${AR_BASE_URL}/api/v1/finance-overview/ar/customers`, config),
};

export default arOverviewService;

import api from "@/api/axiosInstance";

const AP_BASE_URL = window.__APP_CONFIG__.AP_BASE_URL;

/**
 * Accounts Payable calls for the Financial Overview dashboard.
 *
 * AP owns the payables slice of this page: what we were billed and paid in the
 * period, what we still owe and how far past due it is, the per-vendor and
 * per-category breakdowns, and the live approval / overdue / upcoming queues.
 * Both endpoints take the dashboard's own period and vendor filters, so the
 * page never aggregates raw invoices itself.
 *
 * Balances (outstanding, overdue, ageing) are a snapshot as at `to`; `billed`
 * and `paid` sum the records dated inside [from, to]. Pass the comparison
 * period to get the period-on-period deltas back with it.
 */
export const apOverviewService = {
  /** Every AP figure the page shows, for one period and filter state. */
  getApOverview: ({ from, to, prevFrom, prevTo, vendorId, departmentId, trendMinMonths }, config = {}) =>
    api.get(`${AP_BASE_URL}/dashboard/finance-overview/ap`, {
      params: {
        from_date: from,
        to_date: to,
        ...(prevFrom && prevTo ? { prev_from_date: prevFrom, prev_to_date: prevTo } : {}),
        ...(vendorId ? { vendor_id: vendorId } : {}),
        ...(departmentId ? { department_id: departmentId } : {}),
        ...(trendMinMonths ? { trend_min_months: trendMinMonths } : {}),
      },
      ...config,
    }),

  /** Vendors and departments that appear on an AP invoice - the filter's options. */
  getOptions: (config = {}) =>
    api.get(`${AP_BASE_URL}/dashboard/finance-overview/options`, config),
};

export default apOverviewService;

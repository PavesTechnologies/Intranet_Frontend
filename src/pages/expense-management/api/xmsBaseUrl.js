/**
 * Base URL for every Expense Management Service (XMS) request.
 *
 * Mirrors how the other finance modules resolve their host: AP reads
 * AP_BASE_URL and AR reads AR_BASE_URL from window.__APP_CONFIG__, so XMS
 * reads XMS_BASE_URL. EXPENSE_MANAGEMENT_URL is the older key for the same
 * value and is still honoured, so a config.js that has not been updated keeps
 * working.
 *
 * XMS endpoints carry their own "/xms" prefix in the request path
 * (e.g. `/xms/dashboard/manager`), so the base must be the bare host. A value
 * configured with a trailing "/xms" (like PMS_BASE_URL ends in "/pms") is
 * stripped so requests don't become `/xms/xms/...`.
 */
const configured =
  window.__APP_CONFIG__?.XMS_BASE_URL ||
  window.__APP_CONFIG__?.EXPENSE_MANAGEMENT_URL ||
  "";

export const XMS_BASE_URL = configured.replace(/\/+$/, "").replace(/\/xms$/i, "");

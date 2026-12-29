import api from "../../../api/axiosInstance";
import { AR_BASE_URL, unwrap, arr, getErrorMessage } from "./incomingEmailService";

/**
 * Receivables aging and customer ledger — the seven read-only reporting APIs
 * (backend: ReceivableAgingController, CustomerLedgerController; DTOs in
 * ReceivableReportingDtos). Every figure shown on the reporting screens comes
 * from these responses: outstanding balances, aging buckets, days overdue,
 * totals per currency and ledger running balances are calculated by the
 * backend and only displayed here. Amounts in different currencies are never
 * added together.
 */

const AGING_URL = `${AR_BASE_URL}/api/v1/receivables`;
const LEDGER_URL = `${AR_BASE_URL}/api/v1/customer-ledger`;

/** Backend page-size limit (ReceivableReportingService.MAX_PAGE_SIZE). */
export const MAX_PAGE_SIZE = 200;
export const PAGE_SIZE_OPTIONS = [10, 20, 50, 100];
export const DEFAULT_PAGE_SIZE = 20;

/* ------------------------------------------------------------------ */
/* Enums and labels (backend enums)                                    */
/* ------------------------------------------------------------------ */

/** ReceivableAging.Bucket, with the BucketTotals field holding its amount. */
export const AGING_BUCKETS = [
  { key: "NOT_DUE", label: "Not Yet Due", field: "notDue", color: "#10b981", overdue: false },
  { key: "DAYS_1_TO_30", label: "1-30 Days", field: "days1To30", color: "#3b82f6", overdue: true },
  { key: "DAYS_31_TO_60", label: "31-60 Days", field: "days31To60", color: "#f59e0b", overdue: true },
  { key: "DAYS_61_TO_90", label: "61-90 Days", field: "days61To90", color: "#f97316", overdue: true },
  { key: "DAYS_ABOVE_90", label: "Above 90 Days", field: "daysAbove90", color: "#ef4444", overdue: true },
];
export const OVERDUE_BUCKETS = AGING_BUCKETS.filter((b) => b.overdue);
const BUCKET_BY_KEY = Object.fromEntries(AGING_BUCKETS.map((b) => [b.key, b]));
export const agingBucketLabel = (key) => BUCKET_BY_KEY[key]?.label || (key ? String(key) : "—");

/** PaymentDtos.InvoicePaymentStatus. */
export const PAYMENT_STATUS_LABELS = { OPEN: "Open", PARTIALLY_PAID: "Partially Paid", PAID: "Paid" };
export const paymentStatusLabel = (s) => PAYMENT_STATUS_LABELS[s] || (s ? String(s) : "—");
/**
 * The aging lists hold only invoices with an outstanding balance, so PAID never
 * matches there; only these two are offered as filters.
 */
export const OUTSTANDING_PAYMENT_STATUSES = ["OPEN", "PARTIALLY_PAID"];

/** InvoiceStatus. Receivables exist from dispatch, so SENT is the usual value. */
export const INVOICE_STATUSES = ["SENT", "READY_TO_SEND", "APPROVED"];

/** ReceivableReportingDtos.LedgerTransactionType. */
export const LEDGER_TRANSACTION_TYPES = {
  INVOICE_GENERATED: "Invoice Issued",
  PAYMENT_ALLOCATED: "Payment Allocated",
  PAYMENT_UNALLOCATED: "Payment Unallocated",
  PAYMENT_REVERSED: "Payment Reversed",
  // GST / TDS compliance: customer TDS and receivable adjustments, each its own ledger line.
  TDS_DEDUCTED: "TDS Deducted",
  TDS_REVERSED: "TDS Reversed",
  CREDIT_NOTE: "Credit Note",
  DEBIT_NOTE: "Debit Note",
  WRITE_OFF: "Write-off",
  ADJUSTMENT_CANCELLED: "Adjustment Cancelled",
};
export const ledgerTypeLabel = (t) => LEDGER_TRANSACTION_TYPES[t] || (t ? String(t) : "—");

/** sortBy values the backend accepts (anything else is a 400). */
export const CUSTOMER_SORTS = [
  { value: "customerName", label: "Customer name" },
  { value: "totalOutstanding", label: "Total outstanding" },
  { value: "totalOverdue", label: "Total overdue" },
  { value: "maxDaysOverdue", label: "Max days overdue" },
];
export const INVOICE_SORTS = [
  { value: "dueDate", label: "Due date" },
  { value: "invoiceDate", label: "Invoice date" },
  { value: "outstandingAmount", label: "Outstanding amount" },
  { value: "daysOverdue", label: "Days overdue" },
  { value: "invoiceNumber", label: "Invoice number" },
  { value: "customerName", label: "Customer name" },
];

/* ------------------------------------------------------------------ */
/* Dates and validation                                                */
/* ------------------------------------------------------------------ */

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Today as a local yyyy-mm-dd (the reporting date default). */
export const todayIso = () => {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

export const isValidIsoDate = (value) => {
  if (!ISO_DATE.test(String(value || ""))) return false;
  const [y, m, d] = value.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
};

/** Error text for a reporting date, or null. The backend refuses future dates. */
export const validateAsOfDate = (value) => {
  if (!value) return null;
  if (!isValidIsoDate(value)) return "Enter a valid reporting date.";
  if (value > todayIso()) return "The reporting date cannot be in the future.";
  return null;
};

/** Error text for a from/to range, or null (the backend rejects from > to). */
export const validateDateRange = (fromDate, toDate, label = "From date") => {
  if (fromDate && !isValidIsoDate(fromDate)) return `${label} is not a valid date.`;
  if (toDate && !isValidIsoDate(toDate)) return "To date is not a valid date.";
  if (fromDate && toDate && fromDate > toDate) return `${label} must be on or before the to date.`;
  return null;
};

/** "15 January 2027" for the reporting-date caption. */
export const formatLongDate = (value) => {
  if (!isValidIsoDate(value)) return value || "—";
  const [y, m, d] = value.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-GB", {
    day: "numeric", month: "long", year: "numeric", timeZone: "UTC",
  });
};

/** A Java LocalDate (ISO string or [y, m, d]) as yyyy-mm-dd. */
export const toIsoDate = (value) => {
  if (!value) return null;
  if (Array.isArray(value)) {
    const [y, m, d] = value;
    return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  }
  return String(value).slice(0, 10);
};

/* ------------------------------------------------------------------ */
/* Request helpers                                                     */
/* ------------------------------------------------------------------ */

/**
 * Query parameters without empty optional values. null, undefined and blank
 * strings are dropped; 0 and false are kept. Strings are trimmed.
 */
export const buildParams = (input = {}) => {
  const params = {};
  for (const [key, raw] of Object.entries(input)) {
    if (raw === null || raw === undefined) continue;
    const value = typeof raw === "string" ? raw.trim() : raw;
    if (value === "") continue;
    params[key] = value;
  }
  return params;
};

/** Page index and size inside the backend's limits (page ≥ 0, 1 ≤ size ≤ 200). */
const pageParams = ({ page, size } = {}) => {
  const p = Number.isInteger(Number(page)) && Number(page) >= 0 ? Number(page) : 0;
  const s = Math.min(MAX_PAGE_SIZE, Math.max(1, Number(size) || DEFAULT_PAGE_SIZE));
  return { page: p, size: s };
};

const get = async (url, params, signal) => {
  const response = await api.get(url, { params, ...(signal ? { signal } : {}) });
  return unwrap(response);
};

/** True for a request cancelled because a newer one replaced it. */
export const isCancelled = (err) =>
  err?.name === "CanceledError" || err?.name === "AbortError" || err?.code === "ERR_CANCELED";

export const getReportingErrorMessage = (err, fallback = "The report could not be loaded.") =>
  getErrorMessage(err, fallback);

/* ------------------------------------------------------------------ */
/* Normalizers (field names are the backend DTOs')                      */
/* ------------------------------------------------------------------ */

/** A BigDecimal as a number, keeping null (missing ≠ zero). */
const money = (v) => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};
const count = (v) => (v === null || v === undefined ? null : Number(v));

export const normalizePage = (p, mapRow = (x) => x) => ({
  content: arr(p?.content).map(mapRow),
  page: Number(p?.page) || 0,
  size: Number(p?.size) || 0,
  totalElements: Number(p?.totalElements) || 0,
  totalPages: Number(p?.totalPages) || 0,
  first: p?.first !== false,
  last: p?.last !== false,
});

/** BucketTotals. */
export const normalizeBucketTotals = (t = {}) => ({
  currency: t.currency ? String(t.currency).toUpperCase() : null,
  totalOutstanding: money(t.totalOutstanding),
  notDue: money(t.notDue),
  days1To30: money(t.days1To30),
  days31To60: money(t.days31To60),
  days61To90: money(t.days61To90),
  daysAbove90: money(t.daysAbove90),
  totalOverdue: money(t.totalOverdue),
  invoiceCount: count(t.invoiceCount),
  overdueInvoiceCount: count(t.overdueInvoiceCount),
});

/** AgingInvoice. */
export const normalizeAgingInvoice = (r = {}) => ({
  invoiceId: r.invoiceId || null,
  invoiceNumber: r.invoiceNumber || null,
  customerId: r.customerId || null,
  customerName: r.customerName || null,
  invoiceDate: toIsoDate(r.invoiceDate),
  dueDate: toIsoDate(r.dueDate),
  dueDateMissing: Boolean(r.dueDateMissing),
  invoiceAmount: money(r.invoiceAmount),
  allocatedAmount: money(r.allocatedAmount),
  outstandingAmount: money(r.outstandingAmount),
  daysOverdue: count(r.daysOverdue),
  agingBucket: r.agingBucket || null,
  currency: r.currency ? String(r.currency).toUpperCase() : null,
  invoiceStatus: r.invoiceStatus || null,
  paymentStatus: r.paymentStatus || null,
  // Phase 7: latest customer payment date among the allocations in effect; null when nothing is applied.
  lastPaymentDate: toIsoDate(r.lastPaymentDate),
  // Customer TDS and approved adjustments in effect on the reporting date (allocatedAmount is bank/cash only).
  tdsSettledAmount: money(r.tdsSettledAmount),
  adjustmentAmount: money(r.adjustmentAmount),
  // Accepted TDS split by tax-evidence state (additive; null when absent). Never part of outstandingAmount.
  tdsPendingVerificationAmount: money(r.tdsPendingVerificationAmount),
  tdsReconciledAmount: money(r.tdsReconciledAmount),
});

/** CustomerAging. */
export const normalizeCustomerAging = (r = {}) => ({
  ...normalizeBucketTotals(r),
  customerId: r.customerId || null,
  customerName: r.customerName || null,
  oldestOverdueDueDate: toIsoDate(r.oldestOverdueDueDate),
  maxDaysOverdue: count(r.maxDaysOverdue),
});

/** AgingPage<T>: { asOfDate, page, totalsByCurrency }. */
const normalizeAgingPage = (data, mapRow) => ({
  asOfDate: toIsoDate(data?.asOfDate),
  page: normalizePage(data?.page, mapRow),
  totalsByCurrency: arr(data?.totalsByCurrency).map(normalizeBucketTotals),
});

/** LedgerEntry. */
export const normalizeLedgerEntry = (e = {}) => ({
  transactionId: e.transactionId || null,
  transactionDate: e.transactionDate || null,
  transactionType: e.transactionType || null,
  invoiceId: e.invoiceId || null,
  invoiceNumber: e.invoiceNumber || null,
  invoiceDate: toIsoDate(e.invoiceDate),
  paymentId: e.paymentId || null,
  paymentReference: e.paymentReference || null,
  description: e.description || null,
  debit: money(e.debit),
  credit: money(e.credit),
  currency: e.currency ? String(e.currency).toUpperCase() : null,
  runningBalance: money(e.runningBalance),
  transactionStatus: e.transactionStatus || null,
  createdBy: e.createdBy || null,
  approvedBy: e.approvedBy || null,
  relatedTransactionId: e.relatedTransactionId || null,
});

/** LedgerCurrencySummary. */
export const normalizeLedgerCurrencySummary = (c = {}) => ({
  currency: c.currency ? String(c.currency).toUpperCase() : null,
  totalInvoiced: money(c.totalInvoiced),
  totalPostedAllocated: money(c.totalPostedAllocated),
  totalOutstanding: money(c.totalOutstanding),
  totalUnappliedCash: money(c.totalUnappliedCash),
  openInvoices: count(c.openInvoices),
  partiallyPaidInvoices: count(c.partiallyPaidInvoices),
  fullyPaidInvoices: count(c.fullyPaidInvoices),
  overdueInvoices: count(c.overdueInvoices),
  lastTransactionDate: c.lastTransactionDate || null,
  totalTdsSettled: money(c.totalTdsSettled),
  totalAdjustments: money(c.totalAdjustments),
  // Additive TDS split: accepted = pending verification + reconciled; pending acceptance is still inside totalOutstanding.
  totalTdsPendingVerification: money(c.totalTdsPendingVerification),
  totalTdsReconciled: money(c.totalTdsReconciled),
  totalTdsPendingAcceptance: money(c.totalTdsPendingAcceptance),
});

/* ------------------------------------------------------------------ */
/* API 1-5: aging                                                       */
/* ------------------------------------------------------------------ */

/** API 1 — GET /api/v1/receivables/aging/summary */
export const getAgingSummary = async (filters = {}, { signal } = {}) => {
  const data = await get(`${AGING_URL}/aging/summary`, buildParams({
    asOfDate: filters.asOfDate,
    customerId: filters.customerId,
    currency: filters.currency,
    invoiceStatus: filters.invoiceStatus,
    paymentStatus: filters.paymentStatus,
    agingBucket: filters.agingBucket,
    fromDate: filters.fromDate,
    toDate: filters.toDate,
    search: filters.search,
  }), signal);
  return {
    asOfDate: toIsoDate(data?.asOfDate),
    totalsByCurrency: arr(data?.totalsByCurrency).map(normalizeBucketTotals),
  };
};

/** API 2 — GET /api/v1/receivables/aging/customers (one row per customer and currency) */
export const getCustomerAging = async (filters = {}, { signal } = {}) => {
  const data = await get(`${AGING_URL}/aging/customers`, buildParams({
    asOfDate: filters.asOfDate,
    customerId: filters.customerId,
    currency: filters.currency,
    invoiceStatus: filters.invoiceStatus,
    paymentStatus: filters.paymentStatus,
    agingBucket: filters.agingBucket,
    fromDate: filters.fromDate,
    toDate: filters.toDate,
    search: filters.search,
    sortBy: filters.sortBy,
    sortDirection: filters.sortDirection,
    ...pageParams(filters),
  }), signal);
  return normalizeAgingPage(data, normalizeCustomerAging);
};

/** API 3 — GET /api/v1/receivables/aging/customers/{customerId} */
export const getCustomerAgingDetails = async (customerId, filters = {}, { signal } = {}) => {
  if (!customerId) throw new Error("A customer is required.");
  const data = await get(`${AGING_URL}/aging/customers/${encodeURIComponent(customerId)}`, buildParams({
    asOfDate: filters.asOfDate,
    currency: filters.currency,
    agingBucket: filters.agingBucket,
    sortBy: filters.sortBy,
    sortDirection: filters.sortDirection,
    ...pageParams(filters),
  }), signal);
  return normalizeAgingPage(data, normalizeAgingInvoice);
};

/** API 4 — GET /api/v1/receivables/aging/invoices */
export const getInvoiceAging = async (filters = {}, { signal } = {}) => {
  const data = await get(`${AGING_URL}/aging/invoices`, buildParams({
    asOfDate: filters.asOfDate,
    customerId: filters.customerId,
    invoiceNumber: filters.invoiceNumber,
    currency: filters.currency,
    invoiceStatus: filters.invoiceStatus,
    paymentStatus: filters.paymentStatus,
    agingBucket: filters.agingBucket,
    fromDate: filters.fromDate,
    toDate: filters.toDate,
    search: filters.search,
    sortBy: filters.sortBy,
    sortDirection: filters.sortDirection,
    ...pageParams(filters),
  }), signal);
  return normalizeAgingPage(data, normalizeAgingInvoice);
};

/**
 * API 5 — GET /api/v1/receivables/overdue. The backend accepts only these
 * filters here (no invoice/payment status or invoice-date range); it defaults
 * to most overdue first.
 */
export const getOverdueInvoices = async (filters = {}, { signal } = {}) => {
  const data = await get(`${AGING_URL}/overdue`, buildParams({
    asOfDate: filters.asOfDate,
    customerId: filters.customerId,
    invoiceNumber: filters.invoiceNumber,
    currency: filters.currency,
    agingBucket: filters.agingBucket,
    search: filters.search,
    sortBy: filters.sortBy,
    sortDirection: filters.sortDirection,
    ...pageParams(filters),
  }), signal);
  return normalizeAgingPage(data, normalizeAgingInvoice);
};

/* ------------------------------------------------------------------ */
/* API 6-7: customer ledger                                             */
/* ------------------------------------------------------------------ */

/** API 6 — GET /api/v1/customer-ledger/{customerId} */
export const getCustomerLedger = async (customerId, filters = {}, { signal } = {}) => {
  if (!customerId) throw new Error("A customer is required.");
  const data = await get(`${LEDGER_URL}/${encodeURIComponent(customerId)}`, buildParams({
    fromDate: filters.fromDate,
    toDate: filters.toDate,
    transactionType: filters.transactionType,
    currency: filters.currency,
    invoiceNumber: filters.invoiceNumber,
    paymentReference: filters.paymentReference,
    sortDirection: filters.sortDirection,
    ...pageParams(filters),
  }), signal);
  const opening = data?.openingBalanceByCurrency && typeof data.openingBalanceByCurrency === "object"
    ? data.openingBalanceByCurrency
    : {};
  return {
    customerId: data?.customerId || customerId,
    customerName: data?.customerName || null,
    openingBalanceByCurrency: Object.entries(opening)
      .map(([currency, amount]) => ({ currency: String(currency).toUpperCase(), amount: money(amount) }))
      .sort((a, b) => a.currency.localeCompare(b.currency)),
    transactions: normalizePage(data?.transactions, normalizeLedgerEntry),
  };
};

/** API 7 — GET /api/v1/customer-ledger/{customerId}/summary (as of today) */
export const getCustomerLedgerSummary = async (customerId, { signal } = {}) => {
  if (!customerId) throw new Error("A customer is required.");
  const data = await get(`${LEDGER_URL}/${encodeURIComponent(customerId)}/summary`, {}, signal);
  return {
    customerId: data?.customerId || customerId,
    customerName: data?.customerName || null,
    customerGstin: data?.customerGstin || null,
    customerEmail: data?.customerEmail || null,
    asOfDate: toIsoDate(data?.asOfDate),
    currencies: arr(data?.currencies).map(normalizeLedgerCurrencySummary),
  };
};

/* ------------------------------------------------------------------ */
/* Collection performance (Phase 7)                                     */
/* ------------------------------------------------------------------ */

/** A ratio or day value: null stays null (the backend sends null when the denominator is 0). */
const metric = (v) => money(v);

/** ReceivableReportingDtos.CurrencyCollectionPerformance — one currency, never combined with another. */
export const normalizeCurrencyPerformance = (c = {}) => ({
  currency: c.currency ? String(c.currency).toUpperCase() : null,
  openingReceivables: money(c.openingReceivables),
  invoiced: money(c.invoiced),
  cashCollected: money(c.cashCollected),
  paymentsCollected: count(c.paymentsCollected),
  cashApplied: money(c.cashApplied),
  closingReceivables: money(c.closingReceivables),
  collectionRatePercent: metric(c.collectionRatePercent),
  dsoDays: metric(c.dsoDays),
  invoicesSettled: count(c.invoicesSettled),
  averageDaysToPay: metric(c.averageDaysToPay),
  medianDaysToPay: metric(c.medianDaysToPay),
  invoicesDue: count(c.invoicesDue),
  invoicesPaidByDueDate: count(c.invoicesPaidByDueDate),
  paidByDueDatePercent: metric(c.paidByDueDatePercent),
});

/** Error text for a collection-performance period, or null (the backend refuses a future to date and from > to). */
export const validatePerformanceRange = (from, to) => {
  const problem = validateDateRange(from, to, "From date");
  if (problem) return problem;
  if (to && to > todayIso()) return "The to date cannot be in the future.";
  if (!to && from && from > todayIso()) return "The from date cannot be in the future.";
  return null;
};

/**
 * GET /api/v1/receivables/collections/performance — per currency over [from, to].
 * Both dates are optional: the backend defaults to month to date and returns
 * the period it actually reported (fromDate, toDate).
 */
export const getCollectionPerformance = async (filters = {}, { signal } = {}) => {
  const data = await get(`${AGING_URL}/collections/performance`, buildParams({
    from: filters.from,
    to: filters.to,
    customerId: filters.customerId,
    currency: filters.currency,
  }), signal);
  return {
    fromDate: toIsoDate(data?.fromDate),
    toDate: toIsoDate(data?.toDate),
    daysInPeriod: count(data?.daysInPeriod),
    customerId: data?.customerId || null,
    currency: data?.currency || null,
    currencies: arr(data?.currencies).map(normalizeCurrencyPerformance),
  };
};

/* ------------------------------------------------------------------ */
/* Lookups                                                              */
/* ------------------------------------------------------------------ */

/**
 * Customers for the customer filters and the ledger picker: every customer
 * with an outstanding balance (customer aging, both finance roles), plus the
 * billing-configured clients for Finance Executives (that list is
 * Executive-only on the backend). Returns { options, partial }.
 */
export const loadReportingCustomers = async ({ isExecutive } = {}, { signal } = {}) => {
  const byId = new Map();
  let failures = 0;
  const attempts = isExecutive ? 2 : 1;
  try {
    const aging = await getCustomerAging({ size: MAX_PAGE_SIZE, sortBy: "customerName" }, { signal });
    for (const r of aging.page.content) {
      if (r.customerId && !byId.has(String(r.customerId))) {
        byId.set(String(r.customerId), { customerId: r.customerId, customerName: r.customerName || String(r.customerId) });
      }
    }
  } catch (err) {
    if (isCancelled(err)) throw err;
    failures += 1;
  }
  if (isExecutive) {
    try {
      const res = await api.get(`${AR_BASE_URL}/api/billing-configurations/clients`, signal ? { signal } : undefined);
      for (const c of arr(unwrap(res))) {
        const id = c?.clientId ?? c?.id;
        if (id && !byId.has(String(id))) byId.set(String(id), { customerId: id, customerName: c.clientName || c.name || String(id) });
      }
    } catch (err) {
      if (isCancelled(err)) throw err;
      failures += 1;
    }
  }
  if (failures === attempts) throw new Error("The customer list could not be loaded.");
  return {
    options: Array.from(byId.values()).sort((a, b) => a.customerName.localeCompare(b.customerName)),
    partial: !isExecutive,
  };
};

/** The amount of one aging bucket in a BucketTotals / CustomerAging row. */
export const bucketAmount = (totals, bucketKey) => {
  const field = BUCKET_BY_KEY[bucketKey]?.field;
  return field && totals ? totals[field] : null;
};

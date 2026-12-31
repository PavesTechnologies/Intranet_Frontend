import api from "../../../api/axiosInstance";
import { toIsoDate } from "./receivablesReportingService";

const BASE_URL = window.__APP_CONFIG__?.AR_BASE_URL || "http://localhost:8080";
export const EXCHANGE_RATES_URL = `${BASE_URL}/api/v1/exchange-rates`;

/**
 * Exchange-rate master with maker-checker approval — /api/v1/exchange-rates
 * (backend ExchangeRateController, ExchangeRateResponseDto,
 * ExchangeRateWorkflowDtos; docs/EXCHANGE_RATE_MANAGEMENT.md).
 *
 * - Direction: 1 unit of the base (source) currency = `rate` units of the
 *   target currency. INR → INR is always 1 without a stored row.
 * - Lifecycle: DRAFT → PENDING_APPROVAL → APPROVED → INACTIVE → (reopen,
 *   revision + 1) → DRAFT; REJECTED → (update) → DRAFT. Only APPROVED rates
 *   are ever used, and the backend selects them — the frontend never picks or
 *   computes a rate.
 * - Validity period: every rate is valid from effectiveFrom to effectiveTo,
 *   both inclusive (a one-day rate has From == To). effectiveDate is still
 *   returned (always == effectiveFrom) for backward compatibility only.
 *   Overlaps between approved periods of a pair are checked by the backend at
 *   submit and at approve; the browser never checks them.
 * - Create / update / submit / reopen: Finance Executive. Approve / reject /
 *   deactivate: Finance Manager, who must not be the creator or submitter.
 */

export const RATE_STATUSES = ["DRAFT", "PENDING_APPROVAL", "APPROVED", "REJECTED", "INACTIVE"];
export const RATE_STATUS_LABELS = {
  DRAFT: "Draft",
  PENDING_APPROVAL: "Pending Approval",
  APPROVED: "Approved",
  REJECTED: "Rejected",
  INACTIVE: "Inactive",
};
export const RATE_STATUS_TONE = { DRAFT: "neutral", PENDING_APPROVAL: "warning", APPROVED: "success", REJECTED: "danger", INACTIVE: "neutral" };
/** ExchangeRateSourceType. AUTHORIZED_EXTERNAL_SOURCE needs a source reference. */
export const RATE_SOURCE_TYPES = ["MANUAL", "AUTHORIZED_EXTERNAL_SOURCE"];
export const RATE_SOURCE_TYPE_LABELS = { MANUAL: "Manual", AUTHORIZED_EXTERNAL_SOURCE: "Authorized external source" };
/** The backend's precision for a rate (BigDecimal, > 0, at most 8 decimals). */
export const RATE_MAX_DECIMALS = 8;
const RATE_PATTERN = /^\d+(\.\d{1,8})?$/;

const unwrapData = (response) => {
  const payload = response?.data;
  if (payload && typeof payload === "object" && "success" in payload && payload.success === false) {
    const err = new Error(payload.message || "The request was not completed.");
    err.envelope = payload;
    throw err;
  }
  if (Array.isArray(payload)) return payload;
  if (payload && typeof payload === "object" && "data" in payload) return payload.data;
  return payload ?? null;
};
const asArray = (value) => (Array.isArray(value) ? value : Array.isArray(value?.content) ? value.content : []);
const clean = (params) => Object.fromEntries(Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== ""));
const text = (v) => {
  const s = v === undefined || v === null ? "" : String(v).trim();
  return s === "" ? null : s;
};

/**
 * True only when the exchange-rate API itself is absent (501, or a 404 without
 * the backend's JSON envelope). A 404 with a message — "no approved rate for
 * the date", "unknown id" — is a business answer, not a missing endpoint.
 */
export const isMissingEndpointError = (error) => {
  const status = error?.response?.status;
  if (status === 501) return true;
  if (status !== 404) return false;
  const data = error?.response?.data;
  return !(data && typeof data === "object" && (data.message || "success" in data));
};

export const getApiErrorMessage = (error, fallback = "Something went wrong. Please try again.") => {
  if (error?.envelope?.message) return error.envelope.message;
  const resData = error?.response?.data;
  if (Array.isArray(resData?.errors) && resData.errors.length > 0) {
    const firstErr = resData.errors[0];
    if (typeof firstErr === "string") return firstErr;
    if (firstErr?.defaultMessage) return firstErr.defaultMessage;
    if (firstErr?.message) return firstErr.message;
  }
  const rawMsg = resData?.message || resData?.detail;
  if (rawMsg) return rawMsg;
  if (error?.response?.status === 401) return "Your session has expired. Please sign in again.";
  if (error?.response?.status === 403) return "You do not have permission for this exchange-rate action.";
  if (isMissingEndpointError(error)) return "The exchange-rate API is not available on the AR service.";
  if (error?.response === undefined && error?.request !== undefined) return "The AR service could not be reached. Check your connection and try again.";
  return error?.message || fallback;
};

/** ExchangeRateResponseDto as returned; legacy alias fields read, nothing invented when absent. */
export const normalizeExchangeRate = (item = {}) => {
  if (!item || typeof item !== "object") return {};
  const id = item.id || item.exchangeRateId || "";
  const sourceCurrency = String(item.sourceCurrency || item.baseCurrency || item.fromCurrency || "").trim().toUpperCase();
  const targetCurrency = String(item.targetCurrency || item.toCurrency || "").trim().toUpperCase();
  const rawRate = item.exchangeRate ?? item.rate;
  const n = rawRate === null || rawRate === undefined || rawRate === "" ? null : Number(rawRate);
  const status = item.status ? String(item.status).toUpperCase() : item.approvalStatus ? String(item.approvalStatus).toUpperCase() : null;
  const effectiveFrom = toIsoDate(item.effectiveFrom || item.effectiveDate || item.rateDate) || null;
  // A record from before validity periods carries one date: the backend treats it as a one-day period.
  const effectiveTo = toIsoDate(item.effectiveTo) || effectiveFrom;
  return {
    ...item,
    id,
    exchangeRateId: id,
    sourceCurrency,
    baseCurrency: sourceCurrency,
    targetCurrency,
    exchangeRate: Number.isFinite(n) ? n : null,
    // Exact decimal text for display (no float rounding of up-to-8-decimal rates).
    exchangeRateText: rawRate === null || rawRate === undefined ? null : String(rawRate),
    effectiveFrom,
    effectiveTo,
    effectiveDate: effectiveFrom,
    rateSource: item.rateSource || item.source || null,
    rateSourceType: item.rateSourceType || null,
    sourceReference: item.sourceReference || null,
    remarks: item.remarks || item.notes || null,
    notes: item.notes || item.remarks || item.description || "",
    status,
    approvalStatus: item.approvalStatus || status,
    isActive: status === "APPROVED",
    revision: item.revision ?? null,
    createdBy: item.createdBy || null,
    submittedBy: item.submittedBy || null,
    approvedBy: item.approvedBy || null,
    rejectedBy: item.rejectedBy || null,
    rejectionReason: item.rejectionReason || null,
    deactivatedBy: item.deactivatedBy || null,
    deactivationReason: item.deactivationReason || null,
    frozenDocumentCount: item.frozenDocumentCount ?? null,
    createdAt: item.createdAt || null,
    updatedAt: item.updatedAt || null,
  };
};

/**
 * "01 Dec 2026 – 31 Dec 2026", or a single date for a one-day rate. `format`
 * turns an ISO date into display text (the page passes formatDisplayDate).
 */
export const ratePeriodText = (r, format = (d) => d) => {
  const from = r?.effectiveFrom || r?.effectiveDate || null;
  const to = r?.effectiveTo || from;
  if (!from) return "—";
  return from === to ? format(from) : `${format(from)} – ${format(to)}`;
};

/** Period checks shared by the single and batch forms: both dates, To on or after From (same day allowed). */
export const validateRatePeriod = (f = {}) => {
  const errors = {};
  if (!f.effectiveFrom) errors.effectiveFrom = "Select the Effective From date.";
  if (!f.effectiveTo) errors.effectiveTo = "Select the Effective To date.";
  // ISO YYYY-MM-DD strings compare in date order.
  if (f.effectiveFrom && f.effectiveTo && f.effectiveTo < f.effectiveFrom) {
    errors.effectiveTo = "Effective To must be on or after Effective From.";
  }
  return errors;
};

/** Field checks before sending (the backend validates again and its message is shown). */
export const validateRateForm = (f = {}) => {
  const errors = {};
  const base = String(f.sourceCurrency || "").trim().toUpperCase();
  const target = String(f.targetCurrency || "").trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(base)) errors.sourceCurrency = "Select the base currency.";
  if (!/^[A-Z]{3}$/.test(target)) errors.targetCurrency = "Select the target currency.";
  if (base && target && base === target) errors.targetCurrency = "Base and target currency must differ.";
  const rate = String(f.exchangeRate ?? "").trim();
  if (!rate) errors.exchangeRate = "Enter the exchange rate.";
  else if (!RATE_PATTERN.test(rate)) errors.exchangeRate = `Enter a positive number with at most ${RATE_MAX_DECIMALS} decimals.`;
  else if (Number(rate) <= 0) errors.exchangeRate = "The exchange rate must be greater than zero.";
  Object.assign(errors, validateRatePeriod(f));
  if (!text(f.rateSource)) errors.rateSource = "Enter the rate source (e.g. the bank or circular).";
  if (f.rateSourceType === "AUTHORIZED_EXTERNAL_SOURCE" && !text(f.sourceReference)) {
    errors.sourceReference = "An authorized external source needs its reference.";
  }
  return errors;
};

/** The rate as entered (string → number only when it is a valid decimal; the backend keeps up to 8 decimals). */
const rateValue = (v) => {
  const s = String(v ?? "").trim();
  return RATE_PATTERN.test(s) ? Number(s) : s;
};

/** ExchangeRateSingleRequestDto. */
export const singleRatePayload = (f) => ({
  sourceCurrency: String(f.sourceCurrency || "").trim().toUpperCase(),
  targetCurrency: String(f.targetCurrency || "").trim().toUpperCase(),
  exchangeRate: rateValue(f.exchangeRate),
  effectiveFrom: f.effectiveFrom,
  effectiveTo: f.effectiveTo,
  rateSource: text(f.rateSource),
  rateSourceType: f.rateSourceType || "MANUAL",
  sourceReference: text(f.sourceReference),
  remarks: text(f.remarks),
});

/**
 * ExchangeRateWorkflowDtos.UpdateRequest. Currencies are fixed once created.
 * The backend changes the period only when both dates are sent, so they are
 * sent together, and only when they differ from `original` (when given).
 */
export const updateRatePayload = (f, original = null) => {
  const body = {
    exchangeRate: rateValue(f.exchangeRate),
    rateSource: text(f.rateSource),
    rateSourceType: f.rateSourceType || "MANUAL",
    sourceReference: text(f.sourceReference),
    remarks: text(f.remarks),
  };
  const changed = !original || f.effectiveFrom !== original.effectiveFrom || f.effectiveTo !== original.effectiveTo;
  if (changed) {
    body.effectiveFrom = f.effectiveFrom;
    body.effectiveTo = f.effectiveTo;
  }
  return body;
};

/**
 * GET /api/v1/exchange-rates — filters baseCurrency, targetCurrency, status;
 * fromDate / toDate return rates whose period overlaps that window (either may
 * be omitted); effectiveDate returns rates whose period contains that date.
 */
export const getExchangeRates = async (params = {}, { signal } = {}) => {
  try {
    const response = await api.get(EXCHANGE_RATES_URL, { params: clean(params), ...(signal ? { signal } : {}) });
    return { success: true, data: asArray(unwrapData(response)).map(normalizeExchangeRate), isApiMissing: false };
  } catch (error) {
    if (isMissingEndpointError(error)) {
      return { success: false, data: [], isApiMissing: true, error: "The exchange-rate API is not available on the AR service." };
    }
    throw error;
  }
};

export const getExchangeRateById = async (id) => normalizeExchangeRate(unwrapData(await api.get(`${EXCHANGE_RATES_URL}/${id}`)));

/** POST /api/v1/exchange-rates — always saved as DRAFT (revision 1). */
export const createExchangeRate = async (payload) => normalizeExchangeRate(unwrapData(await api.post(EXCHANGE_RATES_URL, payload)));

/**
 * POST /api/v1/exchange-rates/batch — one base currency, several targets, one
 * validity period for every row; all-or-nothing; every row is saved as DRAFT.
 * { sourceCurrency, effectiveFrom, effectiveTo, rateSource, rateSourceType?, sourceReference?, remarks?, rates: [{ targetCurrency, exchangeRate }] }
 */
export const createDailyRatesBatch = async (batchPayload) =>
  asArray(unwrapData(await api.post(`${EXCHANGE_RATES_URL}/batch`, batchPayload))).map(normalizeExchangeRate);

/** PUT /api/v1/exchange-rates/{id} — DRAFT, PENDING_APPROVAL or REJECTED only; returns to DRAFT. */
export const updateExchangeRate = async (id, payload) =>
  normalizeExchangeRate(unwrapData(await api.put(`${EXCHANGE_RATES_URL}/${id}`, payload)));

export const submitExchangeRate = async (id) => normalizeExchangeRate(unwrapData(await api.post(`${EXCHANGE_RATES_URL}/${id}/submit`)));
export const approveExchangeRate = async (id, comment) =>
  normalizeExchangeRate(unwrapData(await api.post(`${EXCHANGE_RATES_URL}/${id}/approve`, { comment: text(comment) })));
export const rejectExchangeRate = async (id, reason) =>
  normalizeExchangeRate(unwrapData(await api.post(`${EXCHANGE_RATES_URL}/${id}/reject`, { reason })));
export const deactivateExchangeRate = async (id, reason) =>
  normalizeExchangeRate(unwrapData(await api.post(`${EXCHANGE_RATES_URL}/${id}/deactivate`, { reason })));
/** INACTIVE → DRAFT with revision + 1 (a new approval is required). */
export const reopenExchangeRate = async (id, reason) =>
  normalizeExchangeRate(unwrapData(await api.post(`${EXCHANGE_RATES_URL}/${id}/reopen`, { reason })));

/** GET /api/v1/exchange-rates/{id}/history — AuditEventView list. */
export const getExchangeRateHistory = async (id) => asArray(unwrapData(await api.get(`${EXCHANGE_RATES_URL}/${id}/history`)));

/**
 * GET /api/v1/exchange-rates/lookup — the APPROVED rate of exactly that pair
 * whose validity period contains the date (404 with the backend's message when none).
 */
export const lookupExchangeRate = async ({ sourceCurrency, baseCurrency, targetCurrency, asOfDate, effectiveDate }) =>
  normalizeExchangeRate(
    unwrapData(
      await api.get(`${EXCHANGE_RATES_URL}/lookup`, {
        params: clean({ baseCurrency: baseCurrency || sourceCurrency, targetCurrency, effectiveDate: effectiveDate || asOfDate }),
      })
    )
  );

/** Actions open to the user for a rate, from its status and the user's roles (the backend re-checks). */
export const rateActions = (r, roles = {}) => {
  const s = r?.status;
  const own = (who) => Boolean(who) && roles.isCurrentActor?.(who);
  const checkerBlocked = own(r?.createdBy) || own(r?.submittedBy);
  return {
    edit: Boolean(roles.isExecutive) && ["DRAFT", "PENDING_APPROVAL", "REJECTED"].includes(s),
    submit: Boolean(roles.isExecutive) && s === "DRAFT",
    reopen: Boolean(roles.isExecutive) && s === "INACTIVE",
    approve: Boolean(roles.isManager) && s === "PENDING_APPROVAL",
    reject: Boolean(roles.isManager) && s === "PENDING_APPROVAL",
    deactivate: Boolean(roles.isManager) && s === "APPROVED",
    checkerBlocked,
  };
};

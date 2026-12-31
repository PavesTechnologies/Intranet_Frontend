import api from "../../../api/axiosInstance";
import { AR_BASE_URL, unwrap, arr, clean, fetchFile } from "./incomingEmailService";
import { toIsoDate } from "./receivablesReportingService";

/**
 * GST, customer TDS and LUT compliance — the backend's tax_compliance APIs
 * (TaxComplianceConfigurationController /api/v1/tax, TdsController
 * /api/v1/tds, GstComplianceController /api/v1/gst; DTOs in
 * TaxComplianceDtos; reference docs/GST_TDS_LUT_COMPLIANCE.md).
 *
 * Every rate, threshold, section, SAC, GST amount, expected TDS, settlement
 * and reconciliation status shown in the UI comes from these responses. The
 * frontend never determines GST treatment, never calculates TDS and never
 * matches 26AS entries: it sends what the user entered and shows what the
 * backend returns. Approvals are maker-checker on the backend (Finance
 * Manager, not the maker); the UI only hides actions a user cannot take.
 */

const TAX_URL = `${AR_BASE_URL}/api/v1/tax`;
const TDS_URL = `${AR_BASE_URL}/api/v1/tds`;
const GST_URL = `${AR_BASE_URL}/api/v1/gst`;

/* ------------------------------------------------------------------ */
/* Enums and labels (backend enums)                                     */
/* ------------------------------------------------------------------ */

const words = (v) =>
  v ? String(v).toLowerCase().split("_").map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(" ") : "—";

export const APPROVAL_STATUSES = ["DRAFT", "PENDING_APPROVAL", "APPROVED", "REJECTED"];
export const APPROVAL_TONE = { DRAFT: "neutral", PENDING_APPROVAL: "warning", APPROVED: "success", REJECTED: "danger" };

export const GST_REGISTRATION_TYPES = ["REGULAR", "COMPOSITION", "UNREGISTERED", "SEZ_UNIT", "SEZ_DEVELOPER", "OVERSEAS", "UIN_HOLDER"];
export const TDS_THRESHOLD_TYPES = ["NONE", "PER_TRANSACTION", "FINANCIAL_YEAR_AGGREGATE"];
export const TDS_CALCULATION_BASES = ["TAXABLE_VALUE_EXCLUDING_GST", "INVOICE_VALUE_INCLUDING_GST"];
export const LUT_VERIFICATION_STATUSES = ["UNVERIFIED", "VERIFIED", "REJECTED"];
export const TDS_RECONCILIATION_STATUSES = [
  "DEDUCTED_BY_CUSTOMER",
  "CERTIFICATE_PENDING",
  "CERTIFICATE_RECEIVED",
  "REFLECTED_IN_26AS",
  "RECONCILED",
  "MISMATCHED",
  "NOT_REFLECTED",
  "REVERSED",
  "REJECTED",
];
/** Statuses Finance may set by hand (POST /deductions/{id}/reconciliation); REVERSED only comes from a reversal. */
export const MANUAL_RECONCILIATION_STATUSES = TDS_RECONCILIATION_STATUSES.filter((s) => s !== "REVERSED" && s !== "REJECTED");
/** TdsDeductionStatus. Only ACTIVE (accepted) settles the invoice; PENDING_ACCEPTANCE is a claim still owed. */
export const TDS_DEDUCTION_STATUSES = ["PENDING_ACCEPTANCE", "ACTIVE", "REJECTED", "REVERSED"];
/** TdsVerificationStage — derived by the backend on every deduction view. */
export const TDS_VERIFICATION_STAGES = [
  "CUSTOMER_CONFIRMED",
  "PENDING_VERIFICATION",
  "CERTIFICATE_PENDING",
  "CREDIT_PENDING",
  "RECONCILED",
  "DISCREPANCY",
  "REJECTED",
  "REVERSED",
];
/** FollowUpCategory values of TDS follow-ups (GET /tds/follow-ups). TDS_ACCEPTANCE_REVIEW is an internal Finance task. */
export const TDS_FOLLOW_UP_CATEGORIES = ["TDS_ACCEPTANCE_REVIEW", "TDS_CERTIFICATE", "TDS_TAX_CREDIT", "TDS_DISCREPANCY"];
export const QUARTERS = ["Q1", "Q2", "Q3", "Q4"];
export const FORM26AS_SOURCE_TYPES = ["FORM_26AS", "AIS"];
export const GST_RETURN_STATUSES = ["OPEN", "PREPARED", "VALIDATED", "FILED"];

const LABELS = {
  DRAFT: "Draft",
  PENDING_APPROVAL: "Pending Approval",
  APPROVED: "Approved",
  REJECTED: "Rejected",
  NONE: "No threshold",
  PER_TRANSACTION: "Per transaction",
  FINANCIAL_YEAR_AGGREGATE: "Financial-year aggregate",
  TAXABLE_VALUE_EXCLUDING_GST: "Taxable value (excluding GST)",
  INVOICE_VALUE_INCLUDING_GST: "Invoice value (including GST)",
  SEZ_UNIT: "SEZ Unit",
  SEZ_DEVELOPER: "SEZ Developer",
  UIN_HOLDER: "UIN Holder",
  INTRA_STATE: "Intra-state (CGST + SGST)",
  INTER_STATE: "Inter-state (IGST)",
  EXPORT_WITH_IGST: "Export with IGST",
  EXPORT_UNDER_LUT: "Export under LUT (zero-rated)",
  SEZ_WITH_IGST: "SEZ with IGST",
  SEZ_UNDER_LUT: "SEZ under LUT (zero-rated)",
  NON_TAXABLE: "Non-taxable",
  DEDUCTED_BY_CUSTOMER: "Deducted by Customer",
  CERTIFICATE_PENDING: "Certificate Pending",
  CERTIFICATE_RECEIVED: "Certificate Received",
  REFLECTED_IN_26AS: "Reflected in 26AS",
  NOT_REFLECTED: "Not Reflected",
  FORM_26AS: "Form 26AS",
  AIS: "AIS",
  NIL_EXEMPT: "Nil / Exempt",
  EXPWP: "Export with payment",
  EXPWOP: "Export without payment",
  SEZWP: "SEZ with payment",
  SEZWOP: "SEZ without payment",
  EXPIRING_SOON: "Expiring Soon",
  NOT_YET_VALID: "Not Yet Valid",
  NOT_USABLE: "Not Usable",
  FULLY_SETTLED: "Fully Settled",
  SECTION_RATE: "Section rate",
  NO_PAN_HIGHER_RATE: "Higher rate — no valid PAN",
  LOWER_DEDUCTION_CERTIFICATE: "Lower / nil deduction certificate",
  AUTHORIZED_OVERRIDE: "Authorised rate override",
  FOREIGN_CURRENCY_NOT_CONVERTED: "Not computed for a foreign-currency invoice",
  EXACT_DATE: "Exact date",
  LATEST_ON_OR_BEFORE: "Latest on or before the document date",
  MANUAL: "Manual",
  AUTHORIZED_EXTERNAL_SOURCE: "Authorized external source",
  PARTIALLY_SETTLED: "Partially Settled",
  PENDING_ACCEPTANCE: "Awaiting Finance Acceptance",
  CUSTOMER_CONFIRMED: "Customer-confirmed claim",
  PENDING_VERIFICATION: "Accepted — tax credit pending",
  CREDIT_PENDING: "Tax Credit Pending",
  DISCREPANCY: "Discrepancy",
  EXPECTED: "Expected (informational)",
  TDS_ACCEPTANCE_REVIEW: "TDS acceptance review",
  TDS_CERTIFICATE: "TDS certificate follow-up",
  TDS_TAX_CREDIT: "TDS tax-credit follow-up",
  TDS_DISCREPANCY: "TDS discrepancy follow-up",
};
export const taxLabel = (v) => (v ? LABELS[v] || words(v) : "—");

const TONE = {
  APPROVED: "success",
  VERIFIED: "success",
  VALID: "success",
  RECONCILED: "success",
  MATCHED: "success",
  FILED: "success",
  CONFIRMED: "success",
  ACTIVE: "success",
  FULLY_SETTLED: "success",
  PENDING_APPROVAL: "warning",
  UNVERIFIED: "warning",
  EXPIRING_SOON: "warning",
  DEDUCTED_BY_CUSTOMER: "warning",
  CERTIFICATE_PENDING: "warning",
  PREVIEWED: "warning",
  PREPARED: "info",
  VALIDATED: "info",
  CERTIFICATE_RECEIVED: "info",
  REFLECTED_IN_26AS: "info",
  PARTIALLY_SETTLED: "warning",
  OPEN: "neutral",
  REJECTED: "danger",
  EXPIRED: "danger",
  NOT_USABLE: "danger",
  MISMATCHED: "danger",
  NOT_REFLECTED: "danger",
  INVALID: "danger",
  REVERSED: "neutral",
  DISCARDED: "neutral",
  IGNORED: "neutral",
  UNMATCHED: "warning",
  PENDING_ACCEPTANCE: "warning",
  CUSTOMER_CONFIRMED: "warning",
  PENDING_VERIFICATION: "warning",
  CREDIT_PENDING: "info",
  DISCREPANCY: "danger",
  EXPECTED: "neutral",
};
export const taxTone = (v) => TONE[v] || "neutral";

/* ------------------------------------------------------------------ */
/* Helpers                                                              */
/* ------------------------------------------------------------------ */

const LOCAL_DATE_KEYS = [
  "effectiveFrom", "effectiveTo", "validFrom", "validTo", "certificateValidFrom", "certificateValidTo", "documentDate",
  "deductionDate", "certificateDate", "transactionDate", "periodStart", "periodEnd", "dueDate", "filedOn", "fromDate", "toDate",
  "rateEffectiveDate", "exchangeRateEffectiveDate", "scheduledDate",
];

/** LocalDate fields (sent as [y, m, d] by this backend) as yyyy-mm-dd; LocalDateTime values are left for formatDisplayDateTime. */
export const withIsoDates = (obj) => {
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) return obj;
  const out = { ...obj };
  for (const k of LOCAL_DATE_KEYS) if (k in out) out[k] = toIsoDate(out[k]);
  return out;
};

/** A BigDecimal as a number, null kept (missing ≠ zero). */
export const num = (v) => (v === null || v === undefined || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));

/** A form value for a BigDecimal/LocalDate/String field: trimmed, blank → null. */
const val = (v) => {
  if (v === undefined || v === null) return null;
  const s = typeof v === "string" ? v.trim() : v;
  return s === "" ? null : s;
};
const decimal = (v) => {
  const s = val(v);
  if (s === null) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : s; // a non-number is sent as typed so the backend's validation message is shown
};
const bool = (v) => (v === undefined || v === null || v === "" ? null : v === true || v === "true");
const upper = (v) => {
  const s = val(v);
  return s === null ? null : String(s).toUpperCase();
};

const get = async (url, params, signal) => unwrap(await api.get(url, { params: params ? clean(params) : undefined, ...(signal ? { signal } : {}) }));
const post = async (url, body) => unwrap(await api.post(url, body ?? {}));
const put = async (url, body) => unwrap(await api.put(url, body));
const upload = async (url, file, extra = {}) => {
  const form = new FormData();
  form.append("file", file);
  return unwrap(await api.post(url, form, { headers: { "Content-Type": "multipart/form-data" }, params: clean(extra) }));
};

/** Record with approval (ApprovalView) and history flattened for the tables. */
// Own id first: a LUT view also carries its registration's gstRegistrationId, so that key is checked last.
const ID_KEYS = ["lutId", "customerTaxProfileId", "gstRateId", "tdsSectionId", "sacCodeId", "gstRegistrationId"];
const withApproval = (r) => {
  const x = withIsoDates(r || {});
  const id = ID_KEYS.map((k) => x[k]).find(Boolean) || null;
  return { ...x, id, approval: x.approval || null, history: arr(x.history), documents: arr(x.documents) };
};

/** Indian financial year of an ISO date ("2026-27"). */
export const financialYearOf = (iso) => {
  const [y, m] = String(iso || "").split("-").map(Number);
  if (!y || !m) return "";
  const start = m >= 4 ? y : y - 1;
  return `${start}-${String((start + 1) % 100).padStart(2, "0")}`;
};

/** Recent financial years for filters (current first). */
export const recentFinancialYears = (today = new Date(), count = 4) => {
  const iso = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-01`;
  const start = Number(financialYearOf(iso).slice(0, 4));
  return Array.from({ length: count }, (_, i) => `${start - i}-${String((start - i + 1) % 100).padStart(2, "0")}`);
};

/** Formats-only check before sending (the backend is authoritative and validates again). */
export const PATTERNS = {
  gstin: /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/,
  pan: /^[A-Z]{5}[0-9]{4}[A-Z]$/,
  tan: /^[A-Z]{4}[0-9]{5}[A-Z]$/,
  stateCode: /^[0-9]{2}$/,
  financialYear: /^[0-9]{4}-[0-9]{2}$/,
  periodCode: /^(0[1-9]|1[0-2])[0-9]{4}$/,
};
export const formatProblem = (field, value) => {
  if (!value) return null;
  const v = String(value).trim().toUpperCase();
  const messages = {
    gstin: "GSTIN must be 15 characters, e.g. 29ABCDE1234F1Z5.",
    pan: "PAN must be 10 characters, e.g. ABCDE1234F.",
    tan: "TAN must be 10 characters, e.g. BLRA12345B.",
    stateCode: "State code must be 2 digits.",
    financialYear: "Financial year must look like 2026-27.",
    periodCode: "Return period must be MMYYYY, e.g. 122026.",
  };
  return PATTERNS[field] && !PATTERNS[field].test(v) ? messages[field] : null;
};

/* ------------------------------------------------------------------ */
/* Documents                                                            */
/* ------------------------------------------------------------------ */

export const fetchTaxDocument = (doc) => fetchFile(`${TAX_URL}/documents/${doc.documentId}`, doc.fileName, doc.contentType);

/* ------------------------------------------------------------------ */
/* Approvals (shared by every configuration record)                     */
/* ------------------------------------------------------------------ */

/** Resource paths under /api/v1/tax with approve / reject / deactivate. */
export const TAX_RESOURCES = {
  tdsSection: "tds-sections",
  gstRegistration: "gst-registrations",
  sacCode: "sac-codes",
  gstRate: "gst-rates",
  lut: "luts",
  customerProfile: "customer-profiles",
};

/** SAC codes have no deactivate endpoint on the backend. */
export const canDeactivate = (resource) => resource !== TAX_RESOURCES.sacCode;

export const approveTaxRecord = async (resource, id, comment) =>
  withApproval(await post(`${TAX_URL}/${resource}/${id}/approve`, { comment: val(comment) }));
export const rejectTaxRecord = async (resource, id, reason) => withApproval(await post(`${TAX_URL}/${resource}/${id}/reject`, { reason }));
export const deactivateTaxRecord = async (resource, id, reason) =>
  withApproval(await post(`${TAX_URL}/${resource}/${id}/deactivate`, { reason }));

/* ------------------------------------------------------------------ */
/* TDS sections                                                         */
/* ------------------------------------------------------------------ */

export const tdsSectionPayload = (f) => ({
  sectionCode: upper(f.sectionCode),
  sectionName: val(f.sectionName),
  oldSection: upper(f.oldSection),
  natureOfPayment: val(f.natureOfPayment),
  description: val(f.description),
  tdsRate: decimal(f.tdsRate),
  rateWithoutPan: decimal(f.rateWithoutPan),
  panRequired: bool(f.panRequired),
  thresholdAmount: decimal(f.thresholdAmount),
  thresholdType: val(f.thresholdType),
  calculationBasis: val(f.calculationBasis),
  lowerDeductionAllowed: bool(f.lowerDeductionAllowed),
  deductionConditions: val(f.deductionConditions),
  effectiveFrom: val(f.effectiveFrom),
  effectiveTo: val(f.effectiveTo),
});
export const listTdsSections = async (opts = {}) => arr(await get(`${TAX_URL}/tds-sections`, null, opts.signal)).map(withApproval);
export const getTdsSection = async (id) => withApproval(await get(`${TAX_URL}/tds-sections/${id}`));
export const createTdsSection = async (form) => withApproval(await post(`${TAX_URL}/tds-sections`, tdsSectionPayload(form)));
export const updateTdsSection = async (id, form) => withApproval(await put(`${TAX_URL}/tds-sections/${id}`, tdsSectionPayload(form)));

/** Bulk import of the TDS section master: rows read from Excel / CSV in the browser ({ rowNumber, values }). */
const tdsImportBody = (fileName, rows) => ({
  fileName: val(fileName),
  rows: rows.map((r) => ({ rowNumber: r.rowNumber, section: tdsSectionPayload(r.values) })),
});
/** Validates the file; nothing is saved. Every row comes back NEW, DUPLICATE or ERROR with its messages. */
export const previewTdsSectionImport = async (fileName, rows) => post(`${TAX_URL}/tds-sections/import/preview`, tdsImportBody(fileName, rows));
/** Creates the NEW rows PENDING_APPROVAL (duplicates skipped); refused as a whole when any row has an error. */
export const importTdsSections = async (fileName, rows) => post(`${TAX_URL}/tds-sections/import`, tdsImportBody(fileName, rows));

/* ------------------------------------------------------------------ */
/* GST registrations, SAC codes, GST rates                              */
/* ------------------------------------------------------------------ */

export const gstRegistrationPayload = (f) => ({
  gstin: upper(f.gstin),
  legalName: val(f.legalName),
  tradeName: val(f.tradeName),
  stateName: val(f.stateName),
  stateCode: val(f.stateCode),
  registrationType: val(f.registrationType),
  defaultSacCode: val(f.defaultSacCode),
  isDefault: bool(f.isDefault),
  effectiveFrom: val(f.effectiveFrom),
  effectiveTo: val(f.effectiveTo),
});
export const listGstRegistrations = async (opts = {}) => arr(await get(`${TAX_URL}/gst-registrations`, null, opts.signal)).map(withApproval);
export const createGstRegistration = async (form) => withApproval(await post(`${TAX_URL}/gst-registrations`, gstRegistrationPayload(form)));
export const updateGstRegistration = async (id, form) =>
  withApproval(await put(`${TAX_URL}/gst-registrations/${id}`, gstRegistrationPayload(form)));

export const listSacCodes = async (opts = {}) => arr(await get(`${TAX_URL}/sac-codes`, null, opts.signal)).map(withApproval);
export const createSacCode = async (form) =>
  withApproval(await post(`${TAX_URL}/sac-codes`, { sacCode: val(form.sacCode), description: val(form.description) }));

export const gstRatePayload = (f) => ({
  sacCode: val(f.sacCode),
  gstRate: decimal(f.gstRate),
  cgstRate: decimal(f.cgstRate),
  sgstRate: decimal(f.sgstRate),
  igstRate: decimal(f.igstRate),
  cessRate: decimal(f.cessRate),
  effectiveFrom: val(f.effectiveFrom),
  effectiveTo: val(f.effectiveTo),
});
export const listGstRates = async (opts = {}) => arr(await get(`${TAX_URL}/gst-rates`, null, opts.signal)).map(withApproval);
export const createGstRate = async (form) => withApproval(await post(`${TAX_URL}/gst-rates`, gstRatePayload(form)));
export const updateGstRate = async (id, form) => withApproval(await put(`${TAX_URL}/gst-rates/${id}`, gstRatePayload(form)));

/** Approved, active SAC codes — the only ones the backend accepts on a billing configuration or profile. */
export const usableSacCodes = (codes) => codes.filter((c) => c.approval?.approvalStatus === "APPROVED" && c.approval?.active !== false);

/* ------------------------------------------------------------------ */
/* LUT                                                                  */
/* ------------------------------------------------------------------ */

export const lutPayload = (f) => ({
  lutReferenceNumber: val(f.lutReferenceNumber),
  gstRegistrationId: val(f.gstRegistrationId),
  financialYear: val(f.financialYear),
  validFrom: val(f.validFrom),
  validTo: val(f.validTo),
  documentReference: val(f.documentReference),
  remarks: val(f.remarks),
});
const normalizeLut = (l) => ({ ...withApproval(l), daysToExpiry: num(l?.daysToExpiry) });
export const listLuts = async (opts = {}) => arr(await get(`${TAX_URL}/luts`, null, opts.signal)).map(normalizeLut);
export const getLut = async (id) => normalizeLut(await get(`${TAX_URL}/luts/${id}`));
export const createLut = async (form) => normalizeLut(await post(`${TAX_URL}/luts`, lutPayload(form)));
export const updateLut = async (id, form) => normalizeLut(await put(`${TAX_URL}/luts/${id}`, lutPayload(form)));
export const uploadLutDocument = async (id, file) => normalizeLut(await upload(`${TAX_URL}/luts/${id}/documents`, file));
export const verifyLut = async (id, verificationStatus, remarks) =>
  normalizeLut(await post(`${TAX_URL}/luts/${id}/verification`, { verificationStatus, remarks: val(remarks) }));

/* ------------------------------------------------------------------ */
/* Customer tax profiles                                                */
/* ------------------------------------------------------------------ */

export const customerProfilePayload = (f) => ({
  clientId: val(f.clientId),
  registrationType: val(f.registrationType),
  gstin: upper(f.gstin),
  pan: upper(f.pan),
  tan: upper(f.tan),
  stateName: val(f.stateName),
  stateCode: val(f.stateCode),
  countryCode: upper(f.countryCode),
  gstApplicable: bool(f.gstApplicable),
  defaultSacCode: val(f.defaultSacCode),
  tdsApplicable: bool(f.tdsApplicable),
  tdsSectionCode: val(f.tdsSectionCode),
  tdsRateOverride: decimal(f.tdsRateOverride),
  tdsRateOverrideReason: val(f.tdsRateOverrideReason),
  lowerDeductionCertificateNumber: val(f.lowerDeductionCertificateNumber),
  lowerDeductionRate: decimal(f.lowerDeductionRate),
  certificateValidFrom: val(f.certificateValidFrom),
  certificateValidTo: val(f.certificateValidTo),
  certificateAmountLimit: decimal(f.certificateAmountLimit),
  supportingDocumentReference: val(f.supportingDocumentReference),
  effectiveFrom: val(f.effectiveFrom),
  effectiveTo: val(f.effectiveTo),
});
export const listCustomerProfiles = async ({ clientId } = {}, opts = {}) =>
  arr(await get(`${TAX_URL}/customer-profiles`, { clientId }, opts.signal)).map(withApproval);
export const getCustomerProfile = async (id) => withApproval(await get(`${TAX_URL}/customer-profiles/${id}`));
export const createCustomerProfile = async (form) => withApproval(await post(`${TAX_URL}/customer-profiles`, customerProfilePayload(form)));
export const updateCustomerProfile = async (id, form) =>
  withApproval(await put(`${TAX_URL}/customer-profiles/${id}`, customerProfilePayload(form)));
export const uploadCustomerProfileDocument = async (id, file) => withApproval(await upload(`${TAX_URL}/customer-profiles/${id}/documents`, file));

/** Days until an ISO date (negative when past); null without a date. */
export const daysUntil = (iso, today = new Date()) => {
  if (!iso) return null;
  const [y, m, d] = String(iso).split("-").map(Number);
  if (!y || !m || !d) return null;
  const t = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
  return Math.round((Date.UTC(y, m - 1, d) - t) / 86400000);
};

/* ------------------------------------------------------------------ */
/* GST determination, invoice review                                    */
/* ------------------------------------------------------------------ */

const normalizeGst = (g) => (g ? withIsoDates(g) : null);
/**
 * ExpectedTdsView. baseAmount / expectedAmount / netReceivableIfDeducted / expectedNetBankPayment are in the invoice
 * currency (currencyCode); baseAmountInr / expectedAmountInr are the statutory INR side (reportingCurrency). For a
 * foreign-currency invoice the backend converts at the invoice's frozen rate (exchangeRate, INR per unit); the rate is
 * kept exactly as sent. Nothing is converted or calculated here.
 */
const normalizeExpectedTds = (t) =>
  t
    ? {
        ...withIsoDates(t),
        baseAmount: num(t.baseAmount),
        appliedRate: num(t.appliedRate),
        expectedAmount: num(t.expectedAmount),
        netReceivableIfDeducted: num(t.netReceivableIfDeducted),
        baseAmountInr: num(t.baseAmountInr),
        expectedAmountInr: num(t.expectedAmountInr),
        expectedNetBankPayment: num(t.expectedNetBankPayment),
      }
    : null;

/** The currency customer TDS is deducted and reported in, as the backend sent it (INR before it sent the field). */
export const tdsReportingCurrency = (x) => (x?.reportingCurrency ? String(x.reportingCurrency).toUpperCase() : "INR");

/** True when an invoice's currency differs from the TDS reporting currency: TDS is then entered in INR (tdsAmountInr). */
export const isForeignCurrencyTds = (currencyCode, reportingCurrency) =>
  Boolean(currencyCode) && String(currencyCode).toUpperCase() !== String(reportingCurrency || "INR").toUpperCase();

/**
 * A deduction's statutory (INR) amount: deductedAmountInr; for a row the backend sent without it, deductedAmount only
 * when the invoice itself is in the reporting currency (the backend's own rule) — otherwise null (unknown).
 */
export const tdsInrAmount = (d) => {
  if (!d) return null;
  if (d.deductedAmountInr !== null && d.deductedAmountInr !== undefined) return d.deductedAmountInr;
  return isForeignCurrencyTds(d.currencyCode, d.reportingCurrency) ? null : d.deductedAmount ?? null;
};

/**
 * CurrencyConversionView: the approved rate the backend selected (record, revision, source, effective date, lookup
 * policy), the document-currency amounts and the INR amounts (taxable converted once, GST on the INR value).
 * Frozen at approval; `convertedAt` is null in a preview.
 */
const normalizeConversion = (c) => (c ? withIsoDates(c) : null);

/**
 * POST /gst/preview — nothing is saved. `currencyCode` (optional) is the document currency (default INR).
 * `gst` is null when the backend cannot determine GST (no approved customer tax profile or company default
 * registration for the date). Pass `signal` to cancel a request that is no longer wanted.
 */
export const previewTax = async ({ clientId, taxableAmount, documentDate, sacCode, currencyCode }, { signal } = {}) => {
  // Blank optional fields are left out (the backend then uses today, the profile / company SAC and INR).
  const body = clean({
    clientId: val(clientId),
    taxableAmount: decimal(taxableAmount),
    documentDate: val(documentDate),
    sacCode: val(sacCode),
    currencyCode: upper(currencyCode),
  });
  const d = unwrap(await api.post(`${GST_URL}/preview`, body, signal ? { signal } : undefined));
  const data = d && typeof d === "object" ? d : {};
  return { ...withIsoDates(data), gst: normalizeGst(data.gst), expectedTds: normalizeExpectedTds(data.expectedTds), conversion: normalizeConversion(data.conversion) };
};

const normalizeReview = (d) =>
  d
    ? {
        ...withIsoDates(d),
        gst: normalizeGst(d.gst),
        expectedTds: normalizeExpectedTds(d.expectedTds),
        validationMessages: arr(d.validationMessages),
        conversion: normalizeConversion(d.conversion),
        // true / false / null — null only for a review stored before the backend split the reasons.
        taxMatchesDetermination: typeof d.taxMatchesDetermination === "boolean" ? d.taxMatchesDetermination : null,
        taxIssues: arr(d.taxIssues),
        prerequisiteIssues: arr(d.prerequisiteIssues),
      }
    : null;

/**
 * Why a review blocks approval, as the backend reports it:
 * - taxMismatch / taxIssues: the invoice's GST differs from the determination (recalculate the tax);
 * - prerequisiteIssues: something the tax does not depend on is missing, e.g. no approved exchange rate;
 * - unknownIssues: an inconsistent review stored before the split (cause unknown) — its validationMessages;
 * - otherMessages: messages on a consistent review (informational).
 */
export const reviewIssues = (r) => {
  if (!r) return { taxMismatch: false, taxIssues: [], prerequisiteIssues: [], unknownIssues: [], otherMessages: [] };
  const known = r.taxMatchesDetermination !== null && r.taxMatchesDetermination !== undefined;
  const messages = arr(r.validationMessages);
  const taxMismatch = r.taxMatchesDetermination === false;
  return {
    taxMismatch,
    taxIssues: taxMismatch ? (arr(r.taxIssues).length ? arr(r.taxIssues) : messages) : [],
    prerequisiteIssues: known ? arr(r.prerequisiteIssues) : [],
    unknownIssues: !known && !r.consistent ? messages : [],
    otherMessages: r.consistent ? messages : [],
  };
};

/** GET /gst/invoices/{id}/review — the stored review (404 when none was run yet). */
export const getInvoiceTaxReview = async (invoiceId, opts = {}) => normalizeReview(await get(`${GST_URL}/invoices/${invoiceId}/review`, null, opts.signal));
/** POST /gst/invoices/{id}/review — runs GST determination and expected TDS for the invoice. */
export const runInvoiceTaxReview = async (invoiceId) => normalizeReview(await post(`${GST_URL}/invoices/${invoiceId}/review`));

/* ------------------------------------------------------------------ */
/* TDS settlement                                                       */
/* ------------------------------------------------------------------ */

/** TdsLine from form text. Section and TAN may be left empty: the backend defaults them from the approved profile. */
/*
 * A line marked foreignCurrency (a foreign-currency invoice) sends the entered amount as tdsAmountInr — the INR the
 * customer deducted — and no tdsAmount: the backend converts it at the invoice's frozen rate. An INR line is sent
 * exactly as before (tdsAmount). baseAmount is always in the invoice currency.
 */
export const tdsLinePayload = (f) => ({
  ...(f.foreignCurrency ? { tdsAmountInr: decimal(f.tdsAmount) } : { tdsAmount: decimal(f.tdsAmount) }),
  baseAmount: decimal(f.baseAmount),
  sectionCode: upper(f.sectionCode),
  customerTan: upper(f.customerTan),
  deductionDate: val(f.deductionDate),
  certificateNumber: val(f.certificateNumber),
  supportingDocumentReference: val(f.supportingDocumentReference),
  remarks: val(f.remarks),
});
/** True when the user entered a TDS amount on a line. */
export const hasTds = (f) => Boolean(f && val(f.tdsAmount) !== null);

const normalizeDeduction = (d) =>
  d
    ? {
        ...withIsoDates(d),
        baseAmount: num(d.baseAmount),
        deductedAmount: num(d.deductedAmount),
        tdsRate: num(d.tdsRate),
        expectedRate: num(d.expectedRate),
        rateVarianceAmount: num(d.rateVarianceAmount),
        // INR side (statutory). exchangeRate is kept exactly as sent; rate fields are null on an INR invoice.
        deductedAmountInr: num(d.deductedAmountInr),
        baseAmountInr: num(d.baseAmountInr),
        rateVarianceAmountInr: num(d.rateVarianceAmountInr),
      }
    : null;
export { normalizeDeduction as normalizeTdsDeduction };

/** POST /tds/deductions — TDS without (or after) the bank receipt. */
export const recordTdsDeduction = async ({ invoiceId, paymentId, tds, idempotencyKey }) =>
  normalizeDeduction(await post(`${TDS_URL}/deductions`, { invoiceId, paymentId: val(paymentId), tds: tdsLinePayload(tds), idempotencyKey }));
export const listTdsDeductions = async (filters = {}, opts = {}) =>
  arr(
    await get(
      `${TDS_URL}/deductions`,
      {
        clientId: filters.clientId,
        financialYear: filters.financialYear,
        quarter: filters.quarter,
        sectionCode: filters.sectionCode,
        status: filters.status,
        reconciliationStatus: filters.reconciliationStatus,
      },
      opts.signal
    )
  ).map(normalizeDeduction);
export const getTdsDeduction = async (id) => normalizeDeduction(await get(`${TDS_URL}/deductions/${id}`));
export const getTdsDeductionHistory = async (id) => arr(await get(`${TDS_URL}/deductions/${id}/history`));
export const reverseTdsDeduction = async (id, reason) => normalizeDeduction(await post(`${TDS_URL}/deductions/${id}/reversal`, { reason }));
export const uploadTdsDocument = async (id, file) => normalizeDeduction(await upload(`${TDS_URL}/deductions/${id}/documents`, file));
export const reconcileTdsDeduction = async (id, reconciliationStatus, note) =>
  normalizeDeduction(await post(`${TDS_URL}/deductions/${id}/reconciliation`, { reconciliationStatus, note }));

/** POST /tds/deductions/{id}/acceptance — Finance Manager accepts a customer TDS claim (maker-checker; note optional). */
export const acceptTdsClaim = async (id, note) => normalizeDeduction(await post(`${TDS_URL}/deductions/${id}/acceptance`, { note: val(note) }));
/** POST /tds/deductions/{id}/rejection — Finance Manager rejects a claim; the reason is required. */
export const rejectTdsClaim = async (id, reason) => normalizeDeduction(await post(`${TDS_URL}/deductions/${id}/rejection`, { reason }));

const normalizeTdsFollowUp = (f) => (f ? withIsoDates(f) : null);
/** GET /tds/follow-ups — TDS follow-ups (certificate, tax credit, discrepancy, acceptance review); open ones unless includeClosed. */
export const listTdsFollowUps = async ({ clientId, includeClosed } = {}, opts = {}) =>
  arr(await get(`${TDS_URL}/follow-ups`, { clientId, includeClosed: includeClosed ? true : undefined }, opts.signal)).map(normalizeTdsFollowUp);
/** GET /tds/deductions/{id}/follow-ups. */
export const listDeductionFollowUps = async (id, opts = {}) => arr(await get(`${TDS_URL}/deductions/${id}/follow-ups`, null, opts.signal)).map(normalizeTdsFollowUp);
/** POST /tds/follow-ups/sync — idempotent sweep (also escalates overdue reviews). */
export const syncTdsFollowUps = async () => post(`${TDS_URL}/follow-ups/sync`);

/** Evidence the backend accepts for a claim: a supporting document, its reference, or a certificate number. */
export const hasTdsEvidence = (d) => Boolean(d && (d.supportingDocumentId || d.supportingDocumentReference || d.certificateId || d.certificateNumber));

/**
 * Actions on a TDS deduction for the current user. The backend authorises (TDS_ACCEPTANCE = Finance Manager,
 * never the recorder); this only hides what the user cannot do. `roles` = useInboxRoles().
 */
export const tdsClaimActions = (d, roles = {}) => {
  const pending = d?.status === "PENDING_ACCEPTANCE";
  const ownClaim = Boolean(d?.recordedBy && roles.isCurrentActor?.(d.recordedBy));
  return {
    canDecide: Boolean(pending && roles.isManager && !ownClaim),
    ownClaim: Boolean(pending && roles.isManager && ownClaim),
    canWithdraw: Boolean(pending && roles.isFinance),
    canReverse: d?.status === "ACTIVE" && Boolean(roles.isFinance),
    canUploadEvidence: (d?.status === "ACTIVE" || pending) && Boolean(roles.isFinance),
  };
};

/**
 * Statutory form names by tax year, mirroring the backend's TdsForms (Income-tax Act, 2025): deductions from
 * 1 April 2026 use Form 131 / 140 / 168, earlier ones Form 16A / 26Q / 26AS. Unknown date: the current forms.
 * Labels only — API values (FORM_26AS, REFLECTED_IN_26AS, /form26as) keep their names.
 */
export const TDS_FORMS_RENUMBERED_FROM = "2026-04-01";
export const tdsForms = ({ deductionDate, financialYear } = {}) => {
  let renumbered = true;
  if (deductionDate) renumbered = toIsoDate(deductionDate) >= TDS_FORMS_RENUMBERED_FROM;
  else if (financialYear && /^\d{4}-\d{2}$/.test(String(financialYear).trim())) renumbered = Number(String(financialYear).slice(0, 4)) >= 2026;
  return renumbered
    ? { certificate: "Form 131", statement: "Form 140", taxCredit: "Form 168", earlier: { certificate: "Form 16A", statement: "Form 26Q", taxCredit: "Form 26AS" } }
    : { certificate: "Form 16A", statement: "Form 26Q", taxCredit: "Form 26AS", earlier: null };
};

export const getTdsReceivableSummary = async ({ clientId, financialYear } = {}, opts = {}) =>
  arr(await get(`${TDS_URL}/receivable-summary`, { clientId, financialYear }, opts.signal)).map((s) => ({
    ...s,
    deductedAmount: num(s.deductedAmount),
    byReconciliationStatus: s.byReconciliationStatus && typeof s.byReconciliationStatus === "object" ? s.byReconciliationStatus : {},
  }));

/** GET /tds/invoices/{id}/settlement — invoice total, bank, TDS, other adjustments, total settled, outstanding (backend). */
export const getInvoiceSettlement = async (invoiceId, opts = {}) => {
  const d = await get(`${TDS_URL}/invoices/${invoiceId}/settlement`, null, opts.signal);
  return {
    ...d,
    invoiceTotal: num(d?.invoiceTotal),
    bankReceived: num(d?.bankReceived),
    tdsSettled: num(d?.tdsSettled),
    otherAdjustments: num(d?.otherAdjustments),
    totalSettled: num(d?.totalSettled),
    outstanding: num(d?.outstanding),
    expectedTds: normalizeExpectedTds(d?.expectedTds),
    tdsDeductions: arr(d?.tdsDeductions).map(normalizeDeduction),
    // Additive TDS split (null when the backend predates it): tdsSettled = accepted TDS = pending verification +
    // reconciled; tdsPendingAcceptance is claimed but NOT settled (still owed); expectedNetBankPayment is informational.
    tdsPendingAcceptance: num(d?.tdsPendingAcceptance),
    tdsPendingVerification: num(d?.tdsPendingVerification),
    tdsReconciled: num(d?.tdsReconciled),
    expectedNetBankPayment: num(d?.expectedNetBankPayment),
  };
};

/* ------------------------------------------------------------------ */
/* Form 16A and 26AS / AIS                                              */
/* ------------------------------------------------------------------ */

export const tdsCertificatePayload = (f) => ({
  clientId: val(f.clientId),
  certificateNumber: val(f.certificateNumber),
  customerTan: upper(f.customerTan),
  sectionCode: upper(f.sectionCode),
  financialYear: val(f.financialYear),
  quarter: val(f.quarter),
  certificateDate: val(f.certificateDate),
  certifiedAmount: decimal(f.certifiedAmount),
  tdsDeductionIds: Array.isArray(f.tdsDeductionIds) && f.tdsDeductionIds.length ? f.tdsDeductionIds : null,
  remarks: val(f.remarks),
});
const normalizeCertificate = (c) => ({
  ...withIsoDates(c || {}),
  certifiedAmount: num(c?.certifiedAmount),
  linkedAmount: num(c?.linkedAmount),
  differenceAmount: num(c?.differenceAmount),
  tdsDeductionIds: arr(c?.tdsDeductionIds),
});
export const listTdsCertificates = async ({ clientId } = {}, opts = {}) =>
  arr(await get(`${TDS_URL}/certificates`, { clientId }, opts.signal)).map(normalizeCertificate);
export const createTdsCertificate = async (form) => normalizeCertificate(await post(`${TDS_URL}/certificates`, tdsCertificatePayload(form)));
export const linkCertificateDeductions = async (id, tdsDeductionIds) =>
  normalizeCertificate(await post(`${TDS_URL}/certificates/${id}/deductions`, { tdsDeductionIds }));
export const uploadCertificateDocument = async (id, file) => normalizeCertificate(await upload(`${TDS_URL}/certificates/${id}/documents`, file));

// pendingLines / deducteePanStatus (CONFIGURED | NOT_CONFIGURED | INVALID) and per-line deducteePan / panVerified /
// finalBooking: the backend's tax-credit verification (a line verifies only with booking F and the company's PAN).
const normalizeImport = (i) => ({
  ...withIsoDates(i || {}),
  pendingLines: num(i?.pendingLines),
  entries: arr(i?.entries).map((e) => ({ ...withIsoDates(e), amountPaid: num(e.amountPaid), tdsAmount: num(e.tdsAmount), arTdsAmount: num(e.arTdsAmount), differenceAmount: num(e.differenceAmount) })),
});
/** Multipart file + financialYear (+ sourceType): a preview only — nothing is matched until confirm. */
export const importForm26as = async ({ file, financialYear, sourceType }) =>
  normalizeImport(await upload(`${TDS_URL}/form26as/imports`, file, { financialYear, sourceType }));
export const listForm26asImports = async (opts = {}) => arr(await get(`${TDS_URL}/form26as/imports`, null, opts.signal)).map(normalizeImport);
export const getForm26asImport = async (id) => normalizeImport(await get(`${TDS_URL}/form26as/imports/${id}`));
export const confirmForm26asImport = async (id) => normalizeImport(await post(`${TDS_URL}/form26as/imports/${id}/confirm`));
export const discardForm26asImport = async (id, reason) => normalizeImport(await post(`${TDS_URL}/form26as/imports/${id}/discard`, { reason }));
export const listUnmatchedForm26as = async (opts = {}) =>
  arr(await get(`${TDS_URL}/form26as/unmatched`, null, opts.signal)).map((e) => ({ ...withIsoDates(e), tdsAmount: num(e.tdsAmount), amountPaid: num(e.amountPaid), arTdsAmount: num(e.arTdsAmount), differenceAmount: num(e.differenceAmount) }));

/** The CSV header the backend's 26AS / AIS importer expects. */
/** Older 7-column format: still accepted, but it carries no deductee PAN, so it never verifies a tax credit. */
export const FORM26AS_CSV_HEADER_LEGACY = "deductor_name,deductor_tan,section,transaction_date,amount_paid,tds_deposited,booking_status";
export const FORM26AS_CSV_HEADER = `${FORM26AS_CSV_HEADER_LEGACY},deductee_pan`;
/** Form 168 / 26AS booking status of a verified tax credit (F = Final; P, U and O are not verified). */
export const FINAL_BOOKING_STATUS = "F";

/* ------------------------------------------------------------------ */
/* GST reporting and returns                                            */
/* ------------------------------------------------------------------ */

const outputLine = (l) => withIsoDates(l || {});
const totals = (t) => ({ ...t, documents: num(t?.documents), taxableAmount: num(t?.taxableAmount), cgstAmount: num(t?.cgstAmount), sgstAmount: num(t?.sgstAmount), igstAmount: num(t?.igstAmount), cessAmount: num(t?.cessAmount), totalGst: num(t?.totalGst) });

export const getOutputGstRegister = async ({ fromDate, toDate, gstin, clientId }, opts = {}) => {
  const d = await get(`${GST_URL}/output-register`, { fromDate, toDate, gstin, clientId }, opts.signal);
  return { ...withIsoDates(d || {}), lines: arr(d?.lines).map(outputLine), totalsInr: arr(d?.totalsInr).map(totals), warnings: arr(d?.warnings) };
};
export const getGstCustomerSummary = async ({ fromDate, toDate, gstin }, opts = {}) =>
  arr(await get(`${GST_URL}/summary/customers`, { fromDate, toDate, gstin }, opts.signal)).map(totals);
export const getGstSacSummary = async ({ fromDate, toDate, gstin }, opts = {}) =>
  arr(await get(`${GST_URL}/summary/sac`, { fromDate, toDate, gstin }, opts.signal)).map(totals);
export const getExportChecks = async ({ fromDate, toDate }, opts = {}) =>
  arr(await get(`${GST_URL}/export-checks`, { fromDate, toDate }, opts.signal)).map((c) => ({ ...withIsoDates(c), problems: arr(c.problems) }));

const normalizeReturn = (r) => {
  const x = withIsoDates(r || {});
  const data = x.data
    ? {
        ...x.data,
        sections: Object.fromEntries(Object.entries(x.data.sections || {}).map(([k, v]) => [k, arr(v).map(outputLine)])),
        sectionTotals: arr(x.data.sectionTotals).map(totals),
        sacSummary: arr(x.data.sacSummary).map(totals),
        warnings: arr(x.data.warnings),
      }
    : null;
  return { ...x, taxableValue: num(x.taxableValue), totalTax: num(x.totalTax), validationMessages: arr(x.validationMessages), history: arr(x.history), data };
};
export const listGstReturns = async (opts = {}) => arr(await get(`${GST_URL}/returns`, null, opts.signal)).map(normalizeReturn);
export const getGstReturn = async (id) => normalizeReturn(await get(`${GST_URL}/returns/${id}`));
export const openGstReturn = async ({ gstRegistrationId, periodCode }) =>
  normalizeReturn(await post(`${GST_URL}/returns`, { gstRegistrationId: val(gstRegistrationId), periodCode: val(periodCode) }));
export const prepareGstReturn = async (id) => normalizeReturn(await post(`${GST_URL}/returns/${id}/prepare`));
export const validateGstReturn = async (id) => normalizeReturn(await post(`${GST_URL}/returns/${id}/validate`));
/** Records a filing done on the GST portal (ARN + date). The application itself never files. */
export const recordGstReturnFiling = async (id, { arn, filedOn }) =>
  normalizeReturn(await post(`${GST_URL}/returns/${id}/filing`, { arn: val(arn), filedOn: val(filedOn) }));

/** GSTR-1 section codes as the backend prepares them, in display order. */
export const GSTR1_SECTIONS = ["B2B", "SEZ", "B2CL", "B2CS", "EXP", "CDNR", "CDNUR", "NIL"];

/* ------------------------------------------------------------------ */
/* Tax-data readiness of an invoice (presence checks, not tax rules)    */
/* ------------------------------------------------------------------ */

const inForce = (r, date) =>
  r?.approval?.approvalStatus === "APPROVED" &&
  r?.approval?.active !== false &&
  (!r.effectiveFrom || r.effectiveFrom <= date) &&
  (!r.effectiveTo || date <= r.effectiveTo);

/**
 * Which records GST determination and expected TDS need for this customer on
 * this date, and whether they exist — mirroring the backend's lookups
 * (GstDeterminationService: approved default company registration + approved
 * customer profile in force; otherwise no determination). RMS / PMS hold no
 * GSTIN, PAN, TAN or state for a customer (RMS client master: name, type,
 * country, email, phone; PMS project: dates, budget, location), so these come
 * from AR's tax records. The backend stays authoritative: SAC, rate, LUT and
 * TDS outcomes are shown from its review, never decided here.
 *
 * Returns [{ key, label, status: ok|missing|pending|warning|info, detail, source, fixPath }].
 */
export const checkInvoiceTaxReadiness = async ({ clientId, date }, opts = {}) => {
  const [regs, profiles] = await Promise.all([
    listGstRegistrations(opts),
    clientId ? listCustomerProfiles({ clientId }, opts) : Promise.resolve([]),
  ]);
  const items = [];

  const defaultReg = regs.find((r) => r.isDefault && inForce(r, date));
  const pendingReg = regs.find((r) => r.isDefault && r.approval?.approvalStatus === "PENDING_APPROVAL");
  items.push({
    key: "registration",
    label: "Company GST registration (default)",
    status: defaultReg ? "ok" : pendingReg ? "pending" : "missing",
    detail: defaultReg
      ? `${defaultReg.gstin} — ${defaultReg.legalName}`
      : pendingReg
        ? `${pendingReg.gstin} is waiting for Finance Manager approval.`
        : `No approved default registration is in force on ${date}.`,
    source: "AR Tax Management → GST Configuration",
    fixPath: "/account-receivable/tax/gst-configuration",
  });

  const own = profiles.filter((p) => String(p.clientId) === String(clientId));
  const profile = own.find((p) => inForce(p, date));
  const pendingProfile = own.find((p) => p.approval?.approvalStatus === "PENDING_APPROVAL");
  items.push({
    key: "profile",
    label: "Customer tax profile",
    status: profile ? "ok" : pendingProfile ? "pending" : "missing",
    detail: profile
      ? `${taxLabel(profile.registrationType)}${profile.gstin ? ` · GSTIN ${profile.gstin}` : ""}${profile.stateCode ? ` · state ${profile.stateCode}` : profile.countryCode ? ` · ${profile.countryCode}` : ""}`
      : pendingProfile
        ? "A profile is waiting for Finance Manager approval."
        : `No approved tax profile is in force on ${date}. RMS / PMS hold no GSTIN, PAN, TAN or state for customers.`,
    source: "AR Tax Management → Customer Tax Profile",
    fixPath: "/account-receivable/tax/customer-profiles",
  });

  if (profile?.tdsApplicable && !profile.pan) {
    items.push({
      key: "pan",
      label: "Customer PAN",
      status: "warning",
      detail: "Not on the profile: if the TDS section requires PAN, the backend uses the section's higher no-PAN rate.",
      source: "AR Tax Management → Customer Tax Profile",
      fixPath: "/account-receivable/tax/customer-profiles",
    });
  }
  if (profile?.lowerDeductionCertificateNumber) {
    const valid = (!profile.certificateValidFrom || profile.certificateValidFrom <= date) && (!profile.certificateValidTo || date <= profile.certificateValidTo);
    items.push({
      key: "certificate",
      label: "Lower / nil deduction certificate",
      status: valid ? "info" : "warning",
      detail: `${profile.lowerDeductionCertificateNumber} ${valid ? "is valid" : "is not valid"} on ${date}${valid ? "" : " — the section rate applies"}.`,
      source: "AR Tax Management → Customer Tax Profile",
      fixPath: "/account-receivable/tax/customer-profiles",
    });
  }
  return items;
};

import api from "../../../api/axiosInstance";

const AR_BASE_URL = window.__APP_CONFIG__?.AR_BASE_URL || import.meta.env?.VITE_AR_API_BASE_URL || "http://localhost:8080";

const unwrapData = (response) => {
  const payload = response?.data;
  if (payload && typeof payload === "object") {
    if (payload.data && typeof payload.data === "object" && !Array.isArray(payload.data)) {
      return payload.data;
    }
  }
  return payload?.data ?? payload ?? null;
};

export const getTaxCalculationErrorMessage = (error, fallback = "Tax calculation could not be completed. Please try again.") => {
  const status = error?.response?.status;
  const detail =
    error?.response?.data?.message ||
    error?.response?.data?.detail ||
    error?.response?.data?.error ||
    error?.message ||
    "";

  if (status === 404) {
    return "Billing snapshot could not be found.";
  }
  if (status === 400 || status === 422) {
    if (detail.toLowerCase().includes("not ready")) {
      return "Tax calculation cannot be started because this billing snapshot is not ready for tax calculation.";
    }
    if (detail.toLowerCase().includes("region")) {
      return "Tax calculation cannot proceed because no tax region is configured for this billing snapshot.";
    }
    if (detail.toLowerCase().includes("active tax configuration") || detail.toLowerCase().includes("config")) {
      return "No active tax configuration is available for the selected tax region and billing period.";
    }
    if (detail.toLowerCase().includes("already") || detail.toLowerCase().includes("completed")) {
      return "Tax calculation has already been completed for this billing snapshot.";
    }
  }
  if (status === 409) {
    return "Tax calculation has already been completed for this billing snapshot.";
  }
  if (status === 403) {
    return "You do not have permission to execute tax calculation.";
  }

  return detail || fallback;
};

/**
 * @typedef {Object} TaxCalculationComponent
 * @property {string} id
 * @property {string} taxTypeId
 * @property {string} taxTypeCode
 * @property {string} taxTypeName
 * @property {number|null} appliedRate
 * @property {number} taxAmount
 * @property {string} applicabilityType
 */

/**
 * Normalizes a single tax component returned by the backend tax engine.
 * The backend is the source of truth for which components exist, their
 * rate, amount and applicability — this only guards against missing
 * fields, it never derives or recalculates a value.
 * @returns {TaxCalculationComponent}
 */
const normalizeTaxComponent = (component = {}, index = 0) => {
  const source = component && typeof component === "object" ? component : {};
  return {
    id:
      source.taxCalculationComponentId ||
      source.tax_calculation_component_id ||
      source.id ||
      `${source.taxTypeCode || source.taxTypeId || "component"}-${index}`,
    taxTypeId: source.taxTypeId || source.tax_type_id || "",
    taxTypeCode: source.taxTypeCode || source.tax_type_code || "",
    taxTypeName: source.taxTypeName || source.tax_type_name || "",
    appliedRate:
      source.appliedRate !== undefined && source.appliedRate !== null
        ? Number(source.appliedRate)
        : null,
    taxAmount: source.taxAmount !== undefined && source.taxAmount !== null ? Number(source.taxAmount) : 0,
    applicabilityType: source.applicabilityType || source.applicability_type || "",
  };
};

/**
 * Normalizes backend TaxCalculation response. Component composition
 * (which tax types apply, how many, their rates and amounts) is entirely
 * driven by `item.components` as returned by the backend — nothing here
 * assumes a specific tax regime, count, or set of tax type codes.
 */
export const normalizeTaxCalculation = (item = {}) => {
  if (!item || typeof item !== "object") return null;

  const rawComponents = Array.isArray(item.components) ? item.components : [];

  return {
    ...item,
    taxCalculationId: item.taxCalculationId || item.tax_calculation_id || item.id || "",
    billingSnapshotId: item.billingSnapshotId || item.billing_snapshot_id || item.snapshotId || "",
    snapshotNumber: item.snapshotNumber || item.snapshot_number || "",
    // Project Duration — project lifecycle dates only, never the billing period.
    projectStartDate: item.projectStartDate || item.project_start_date || "",
    projectEndDate: item.projectEndDate || item.project_end_date || "",
    taxRegionId: item.taxRegionId || item.tax_region_id || "",
    taxRegionCode: item.taxRegionCode || item.tax_region_code || "",
    taxConfigurationId: item.taxConfigurationId || item.tax_configuration_id || "",
    taxRateConfigurationId: item.taxRateConfigurationId || item.tax_rate_configuration_id || "",
    taxableAmount: item.taxableAmount !== undefined && item.taxableAmount !== null ? Number(item.taxableAmount) : null,
    components: rawComponents.map(normalizeTaxComponent),
    totalTaxAmount: item.totalTaxAmount !== undefined && item.totalTaxAmount !== null ? Number(item.totalTaxAmount) : null,
    grandTotal: item.grandTotal !== undefined && item.grandTotal !== null ? Number(item.grandTotal) : null,
    status:
      (item.snapshotStatus || "").toUpperCase() === "TAX_COMPLETED" ||
      (item.status || "").toUpperCase() === "CALCULATED" ||
      (item.status || "").toUpperCase() === "TAX_COMPLETED" ||
      (item.status || "").toUpperCase() === "COMPLETED"
        ? "TAX_COMPLETED"
        : item.status || "TAX_COMPLETED",
    calculationStatus: item.status || "CALCULATED",
    calculatedAt: item.calculatedAt || item.calculated_at || "",
  };
};

/**
 * POST /api/v1/billing-snapshots/{snapshotId}/tax-calculation
 * Calculates tax on backend and saves result. No request body.
 */
export const calculateTax = async (snapshotId) => {
  if (!snapshotId) {
    throw new Error("Billing snapshot ID is required for tax calculation.");
  }
  const url = `${AR_BASE_URL}/api/v1/billing-snapshots/${snapshotId}/tax-calculation`;
  const response = await api.post(url);
  return normalizeTaxCalculation(unwrapData(response));
};

/**
 * GET /api/v1/billing-snapshots/{snapshotId}/tax-calculation
 * Retrieves saved TaxCalculation result from backend.
 */
export const getTaxCalculation = async (snapshotId) => {
  if (!snapshotId) {
    throw new Error("Billing snapshot ID is required.");
  }
  const url = `${AR_BASE_URL}/api/v1/billing-snapshots/${snapshotId}/tax-calculation`;
  const response = await api.get(url);
  return normalizeTaxCalculation(unwrapData(response));
};

/**
 * GET /api/v1/tax-calculations/snapshot-pipeline
 *
 * Every Time & Material billing snapshot in the tax workspace, each already
 * carrying its tax calculation and its invoice.
 *
 * This replaces the console's per-configuration fan-out: it used to fetch the
 * active configurations (two requests, one of them the full billing
 * configuration list), the active tax regions, and then — for every T&M
 * configuration — the snapshot, its tax calculation and its invoice, the last
 * of which costs two requests whenever no invoice exists yet. A workspace of
 * N configurations meant roughly 3 + 4N requests before a row could be drawn;
 * it is now one.
 *
 * Rows come back in the console's own row shape, so the pipeline mapping
 * (toSnapshotPipelineRecord) is unchanged.
 *
 * Pass `{ snapshotId }` for one snapshot's row — the detail view's hydration.
 * A snapshot outside the tax pipeline yields an empty list, not an error.
 */
export const getSnapshotTaxPipeline = async ({ snapshotId } = {}) => {
  const url = `${AR_BASE_URL}/api/v1/tax-calculations/snapshot-pipeline`;
  const response = await api.get(url, { params: snapshotId ? { snapshotId } : undefined });
  const payload = unwrapData(response);
  const rows = Array.isArray(payload) ? payload : Array.isArray(payload?.content) ? payload.content : [];

  return rows.map((row) => {
    const snapshotId = row?.snapshotId || null;
    // An invoice the backend actually persisted is the only proof of INVOICED;
    // a stored status of "INVOICED" is not (see hasGeneratedInvoice).
    const invoiceId = row?.invoiceId || null;
    const status = invoiceId ? "INVOICED" : normalizeSnapshotTaxStatus(row);

    return {
      id: snapshotId || `snapshot-${row?.snapshotNumber || ""}`,
      snapshotId,
      snapshotNumber: row?.snapshotNumber || null,
      billingConfigurationId: row?.billingConfigurationId || null,
      projectId: row?.projectId ?? null,
      projectName: row?.projectName || "—",
      projectCode: row?.projectCode || (row?.projectId ? `PRJ-${row.projectId}` : "—"),
      clientId: row?.clientId || null,
      client: row?.clientName || "—",
      periodStart: row?.billingPeriodStart || null,
      periodEnd: row?.billingPeriodEnd || null,
      billingPeriod: formatTaxPipelinePeriod(row?.billingPeriodStart, row?.billingPeriodEnd),
      // A snapshot carries no separate billing date; its period end is the date
      // it was billed up to (the same rule the pipeline list applies).
      billingDate: row?.billingPeriodEnd || null,
      taxRegion: row?.taxRegionName || "India",
      currency: row?.currencyCode || "USD",
      // Before tax is calculated the snapshot's own total is what will be taxed.
      taxableAmount: toNumberOrNull(row?.taxableAmount ?? row?.totalAmount),
      totalTaxAmount: toNumberOrNull(row?.totalTaxAmount),
      grandTotal: toNumberOrNull(row?.grandTotal),
      status,
      invoiceId,
      invoiceNumber: row?.invoiceNumber || null,
      // What the detail route is opened with — the same keys the console used
      // to assemble from the billing configuration.
      config: {
        snapshotId,
        snapshotNumber: row?.snapshotNumber || null,
        billingConfigurationId: row?.billingConfigurationId || null,
        projectId: row?.projectId ?? null,
        projectName: row?.projectName || "",
        projectCode: row?.projectCode || "",
        clientId: row?.clientId || null,
        client: row?.clientName || "",
        clientName: row?.clientName || "",
        currency: row?.currencyCode || "USD",
        taxRegion: row?.taxRegionName || "",
        taxRegionName: row?.taxRegionName || "",
        subtotal: toNumberOrNull(row?.subtotal),
        totalAmount: toNumberOrNull(row?.totalAmount),
        billingPeriod: formatTaxPipelinePeriod(row?.billingPeriodStart, row?.billingPeriodEnd),
        billingPeriodStart: row?.billingPeriodStart || null,
        billingPeriodEnd: row?.billingPeriodEnd || null,
        snapshotPeriodStart: row?.billingPeriodStart || null,
        snapshotPeriodEnd: row?.billingPeriodEnd || null,
        billingStatus: status,
      },
    };
  });
};

/** An "ALL" or empty dropdown value means the filter is not applied. */
const pipelineParam = (value) =>
  value === undefined || value === null || value === "" || value === "ALL" ? undefined : value;

const EMPTY_PIPELINE_SUMMARY = {
  stageCounts: {},
  stageAmounts: {},
  totalValue: [],
  totalTax: [],
  grandTotal: [],
  effectiveRate: null,
  primaryCurrency: "USD",
  billingTypeCount: 0,
  taxRegionCount: 0,
  months: [],
  waiting: null,
};

const EMPTY_PIPELINE_OPTIONS = { clients: [], billingTypes: [], taxRegions: [], months: [] };

/**
 * GET /api/v1/tax-calculations/pipeline
 *
 * One page of the Tax Calculation workspace, for both billing types at once:
 * the rows the table draws, the counts behind its stage tabs, the values its
 * dropdowns offer and the summary above it.
 *
 * The workspace used to download the whole pipeline and do all of that in the
 * browser. Every occurrence of every active configuration came down — a weekly
 * recurring configuration alone is dozens of rows, each carrying its tax
 * components — so the first paint waited on the lot. Now the stage tab, the
 * toolbar's filters, the sort column and the page are all applied before the
 * answer is written, and ten rows come back.
 *
 * @param {object} params page (1-based, as the UI counts), size, stage, search,
 *   client, billingType, taxRegion, month (yyyy-MM), sortKey, direction.
 */
export const getTaxPipelinePage = async ({
  page = 1,
  size = 10,
  stage,
  search,
  client,
  billingType,
  taxRegion,
  month,
  sortKey,
  direction = "asc",
} = {}) => {
  const url = `${AR_BASE_URL}/api/v1/tax-calculations/pipeline`;
  const response = await api.get(url, {
    params: {
      // The API counts pages from zero; the UI counts from one.
      page: Math.max(Number(page) || 1, 1) - 1,
      size,
      stage: pipelineParam(stage),
      search: pipelineParam(search),
      client: pipelineParam(client),
      billingType: pipelineParam(billingType),
      taxRegion: pipelineParam(taxRegion),
      month: pipelineParam(month),
      sort: pipelineParam(sortKey),
      direction: sortKey ? direction : undefined,
    },
  });

  const payload = unwrapData(response) || {};
  const pageData = payload.page || {};
  const rows = Array.isArray(pageData.content) ? pageData.content : [];

  return {
    rows,
    pagination: {
      page: (pageData.page ?? 0) + 1,
      size: pageData.size ?? size,
      totalElements: pageData.totalElements ?? 0,
      totalPages: pageData.totalPages ?? 0,
    },
    filteredStageCounts: payload.filteredStageCounts || {},
    filteredTotal: payload.filteredTotal ?? 0,
    summary: { ...EMPTY_PIPELINE_SUMMARY, ...(payload.summary || {}) },
    options: { ...EMPTY_PIPELINE_OPTIONS, ...(payload.options || {}) },
  };
};

export const EMPTY_TAX_PIPELINE_SUMMARY = EMPTY_PIPELINE_SUMMARY;
export const EMPTY_TAX_PIPELINE_OPTIONS = EMPTY_PIPELINE_OPTIONS;

const toNumberOrNull = (value) => {
  if (value === null || value === undefined || value === "") return null;
  const num = Number(value);
  return Number.isNaN(num) ? null : num;
};

/**
 * The row status the pipeline stages read. A snapshot the backend has already
 * marked TAX_COMPLETED stays so even if its tax record is missing; otherwise a
 * CALCULATED tax record is what makes a row "tax calculated".
 */
const normalizeSnapshotTaxStatus = (row) => {
  const snapshotStatus = String(row?.snapshotStatus || "").toUpperCase();
  const taxStatus = String(row?.taxCalculationStatus || "").toUpperCase();

  if (snapshotStatus === "TAX_COMPLETED" || taxStatus === "CALCULATED") return "TAX_COMPLETED";
  if (snapshotStatus === "IN_TAX") return "IN_TAX";
  return snapshotStatus || "READY_FOR_TAX";
};

/** "2026-06-01" + "2026-06-30" -> "2026-06-01 to 2026-06-30"; "" when either is missing. */
const formatTaxPipelinePeriod = (start, end) => (start && end ? `${start} to ${end}` : "");

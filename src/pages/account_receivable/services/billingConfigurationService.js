import api from "../../../api/axiosInstance";
import { formatDisplayDateTime } from "../utils/format";
import { fetchActiveBillingConfigurations } from "./billingDataAcquisitionService";
export { fetchActiveBillingConfigurations };
import { getActiveBillingFrequencies, normalizeBillingFrequency } from "./billingFrequencyService";
import { getActivePaymentTerms, normalizePaymentTerm } from "./paymentTermsService";
import { getActiveTaxRegions, normalizeTaxRegion } from "./taxRegionService";

const BASE_URL = window.__APP_CONFIG__.AR_BASE_URL;

const BILLING_CONFIGURATIONS_URL = `${BASE_URL}/api/billing-configurations`;
const BILLING_RECURRING_URL = `${BASE_URL}/api/billing-recurring`;
const TM_RATE_CARDS_URL = `${BASE_URL}/api/billing-tm-rate-card`;
const BILLING_FIXED_PRICE_URL = `${BASE_URL}/api/billing-fixed-price`;
const BILLING_MILESTONE_PLAN_URL = `${BASE_URL}/api/billing-milestone-plan`;

export const unwrapData = (response) => {
  const payload = response?.data;

  if (Array.isArray(payload)) return payload;
  if (payload && typeof payload === "object") {
    if (Array.isArray(payload.data)) return payload.data;
    if (Array.isArray(payload.data?.data)) return payload.data.data;
    if (Array.isArray(payload.content)) return payload.content;
    if (Array.isArray(payload.content?.data)) return payload.content.data;
  }

  return payload?.data ?? payload ?? null;
};

export const asArray = (value) => {
  if (Array.isArray(value)) return value;
  if (value && typeof value === "object") {
    if (Array.isArray(value.data)) return value.data;
    if (Array.isArray(value.data?.data)) return value.data.data;
    if (Array.isArray(value.content)) return value.content;
    if (Array.isArray(value.content?.data)) return value.content.data;
  }

  return [];
};

const labelize = (value) => {
  if (!value) return "";
  return String(value)
    .toLowerCase()
    .split("_")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
};

const normalizeBillingTypeValue = (value) => {
  if (!value) return "";

  const normalized = String(value).trim().toUpperCase().replace(/\s+/g, "_");

  if (["TIME_MATERIAL", "TIMESHEET_BASED", "TIMESHEET", "TIME_AND_MATERIAL"].includes(normalized)) return "TIME_MATERIAL";
  if (["FIXED_PRICE", "FIXED"].includes(normalized)) return "FIXED_PRICE";
  // No separate "Milestone Plan" master-data record exists — the billing_type_master
  // row is still literally named "Milestone Based" (normalizes to MILESTONE_BASED
  // here), and it now drives the Milestone Plan flow (Full Payment / Installments
  // today, Milestones via PMS later). Must be checked before the bare "MILESTONE"
  // fallback below, which is otherwise unreachable via live master data.
  if (["MILESTONE_PLAN", "MILESTONE_BASED"].includes(normalized)) return "MILESTONE_PLAN";
  if (["MILESTONE"].includes(normalized)) return "MILESTONE";
  if (["RECURRING", "RECURRING_BILLING", "SUBSCRIPTION", "SUBSCRIPTION_BASED"].includes(normalized)) return "RECURRING";

  return normalized;
};

// The API sends LocalDateTime as an array ([2026, 12, 24, 14, 51, 26, 601525000]); new Date() cannot read
// that, and the old local formatter handed the array back, which React printed as "20261224145126601525000".
// formatDisplayDateTime reads arrays and ISO strings alike: "24 Dec 2026, 14:51". Empty stays empty.
const formatLastUpdated = (value) => (value === null || value === undefined || value === "" ? "" : formatDisplayDateTime(value));

// The backend's BillingConfigurationResponseDto carries two independent
// statuses (see billingApprovalService.js, which is built the same way for
// the Checker's queue): approvalStatus (DRAFT / PENDING_APPROVAL / APPROVED /
// REJECTED) tracks the Maker-Checker workflow; billingStatus (INACTIVE /
// ACTIVE / EXPIRED) is derived by the backend from effectiveFrom/effectiveTo
// and is never set by the frontend. The old single "status" + "isActive"
// fields no longer exist on the response and must never be read.
const normalizeApprovalStatusValue = (value) => String(value || "").trim().toUpperCase() || "DRAFT";
const normalizeBillingStatusValue = (value) => String(value || "").trim().toUpperCase() || "INACTIVE";

const getConfigId = (config) =>
  config?.billingConfigurationId ||
  config?.configurationId ||
  config?.configId ||
  config?.id;

export const extractBillingConfigurationId = (value, depth = 3) => {
  if (value === null || value === undefined) return null;
  if (typeof value === "string" || typeof value === "number") return String(value);

  const candidate = getConfigId(value);
  if (candidate || candidate === 0) return String(candidate);

  if (depth <= 0 || typeof value !== "object") return null;

  const nestedKeys = ["data", "response", "payload", "result", "body"];
  for (const key of nestedKeys) {
    if (Object.prototype.hasOwnProperty.call(value, key)) {
      const nested = extractBillingConfigurationId(value[key], depth - 1);
      if (nested) return nested;
    }
  }

  if (Array.isArray(value)) {
    for (const item of value) {
      const nested = extractBillingConfigurationId(item, depth - 1);
      if (nested) return nested;
    }
  }

  for (const key of Object.keys(value)) {
    if (typeof value[key] === "object") {
      const nested = extractBillingConfigurationId(value[key], depth - 1);
      if (nested) return nested;
    }
  }

  return null;
};

const getProjectInfo = (config) => config?.projectInfo || config?.project || {};

const getBillingConfig = (config) =>
  config?.billingConfig || config?.billingConfiguration || config?.billingDetails || {};

const getToolBilling = (config) => config?.toolBilling || config?.toolBillingConfig || {};

const getControls = (config = {}) => config.controls || config.financialControls || config;

const firstPresent = (...values) =>
  values.find((value) => value !== null && value !== undefined && value !== "");

const getObjectValue = (value, keys = []) => {
  if (!value || typeof value !== "object") return "";
  return firstPresent(...keys.map((key) => value[key])) || "";
};

// A business Project Code must never be the project's own internal id — if a
// resolved "code" turns out to literally equal the projectId, that's not a
// real code (either a stale value persisted before this mapping was fixed,
// or a fallback that leaked the id through), so treat it as missing rather
// than display the wrong value. Applied at every point a projectCode is
// finally assigned, so the invariant holds regardless of which source it
// came from.
const sanitizeProjectCode = (code, projectId) => {
  const codeStr = code === null || code === undefined ? "" : String(code).trim();
  if (!codeStr) return "";
  if (projectId === null || projectId === undefined || projectId === "") return codeStr;
  return codeStr === String(projectId).trim() ? "" : codeStr;
};

const normalizePricingModelValue = (value) => {
  const rawValue =
    value && typeof value === "object"
      ? firstPresent(value.pricingModel, value.billingMode, value.code, value.value, value.name, value.label)
      : value;
  const normalized = normalizeBillingFrequencyValue(rawValue);

  if (["STANDARD", "STANDARD_RATE", "STANDARD_RATE_CARD"].includes(normalized)) return "STANDARD";
  if (["ROLE_BASED", "ROLE_BASED_RATES", "ROLE_BASED_RATE_CARD"].includes(normalized)) return "ROLE_BASED";

  return normalized;
};

export const mapUiDiscountTypeToApi = (uiType) => {
  if (!uiType) return "PERCENTAGE";
  const normalized = String(uiType).trim().toUpperCase();
  if (normalized === "PERCENTAGE") return "PERCENTAGE";
  if (normalized === "FIXED_AMOUNT" || normalized === "FIXED") return "FIXED";
  throw new Error(`Unsupported discount type "${uiType}". Expected "PERCENTAGE" or "FIXED_AMOUNT".`);
};

export const mapApiDiscountTypeToUi = (apiType) => {
  if (!apiType) return "PERCENTAGE";
  const normalized = String(apiType).trim().toUpperCase();
  // normalizeTmRateCard uses "NONE" for a card without discounts; fall back to the UI default.
  if (normalized === "NONE" || normalized === "PERCENTAGE") return "PERCENTAGE";
  if (normalized === "FIXED" || normalized === "FIXED_AMOUNT") return "FIXED_AMOUNT";
  throw new Error(`Unsupported API discount type "${apiType}". Expected "PERCENTAGE" or "FIXED".`);
};

export const calculateDiscountedRate = (rate, discountType, discountValue) => {
  const numRate = Number(rate);
  const numDiscount = Number(discountValue);
  if (!numRate || numRate <= 0 || !numDiscount || numDiscount <= 0) {
    return numRate || 0;
  }
  if (discountType === "PERCENTAGE") {
    const discounted = numRate * (1 - numDiscount / 100);
    return Math.max(0, Math.round(discounted * 100) / 100);
  }
  if (discountType === "FIXED_AMOUNT" || discountType === "FIXED") {
    const discounted = numRate - numDiscount;
    return Math.max(0, Math.round(discounted * 100) / 100);
  }
  return numRate;
};

export const normalizeTmRateDiscount = (period = {}) => {
  const discountId = firstPresent(period.discountId, period.id) || null;
  const rateCardId = firstPresent(period.rateCardId, period.tmRateCardId) || null;
  const periodName = period.periodName || period.name || "";
  const rawType = period.discountType;
  const discountType = rawType ? mapApiDiscountTypeToUi(rawType) : "PERCENTAGE";
  const discountValue = period.discountValue !== undefined && period.discountValue !== null ? period.discountValue : "";
  const effectiveFrom = toLocalDateString(firstPresent(period.effectiveFrom, period.startDate, period.discountStartDate)) || "";
  const effectiveTo = toLocalDateString(firstPresent(period.effectiveTo, period.endDate, period.discountEndDate)) || "";
  const notes = firstPresent(period.notes, period.remarks) || "";
  const includeInInvoice = period.includeInInvoice !== false;
  const currencyCode = period.currencyCode || "";
  const baseRate = period.baseRate !== undefined && period.baseRate !== null ? period.baseRate : null;
  const discountAmount = period.discountAmount !== undefined && period.discountAmount !== null ? period.discountAmount : null;
  const netRate = period.netRate !== undefined && period.netRate !== null ? period.netRate : null;

  return {
    ...period,
    discountId,
    id: discountId,
    rateCardId,
    periodName,
    discountType,
    discountValue,
    effectiveFrom,
    effectiveTo,
    notes,
    remarks: notes,
    includeInInvoice,
    currencyCode,
    baseRate,
    discountAmount,
    netRate,
  };
};

export const buildTmRateDiscountRequestPayload = (period = {}, currencyCode) => ({
  periodName: String(period.periodName || period.discountName || period.name || "").trim(),
  discountType: mapUiDiscountTypeToApi(period.discountType),
  discountValue: Number(period.discountValue),
  effectiveFrom: toLocalDateString(period.effectiveFrom || period.startDate || period.discountStartDate) || null,
  effectiveTo: toLocalDateString(period.effectiveTo || period.endDate || period.discountEndDate) || null,
  notes: period.notes || period.remarks || null,
  includeInInvoice: period.includeInInvoice !== false,
  currencyCode: String(currencyCode || period.currencyCode || "").trim().toUpperCase() || null,
});

export const calculateRateDiscountPreview = ({
  baseRate,
  discountType = "PERCENTAGE",
  discountValue,
  ratePeriod = "HOURLY",
}) => {
  const numBase = Number(baseRate);
  const numDisc = Number(discountValue);

  if (
    baseRate === null ||
    baseRate === undefined ||
    baseRate === "" ||
    Number.isNaN(numBase) ||
    numBase <= 0
  ) {
    return {
      isValid: false,
      isComplete: false,
      baseRate: 0,
      discountAmount: null,
      netRate: null,
      error: "Base rate must be greater than zero.",
    };
  }

  if (
    discountValue === null ||
    discountValue === undefined ||
    discountValue === "" ||
    Number.isNaN(numDisc) ||
    numDisc <= 0
  ) {
    return {
      isValid: false,
      isComplete: false,
      baseRate: numBase,
      discountAmount: null,
      netRate: null,
      error: null,
    };
  }

  if (discountType === "PERCENTAGE") {
    if (numDisc >= 100) {
      return {
        isValid: false,
        isComplete: true,
        baseRate: numBase,
        discountAmount: null,
        netRate: null,
        error: "Discount percentage must be less than 100%.",
      };
    }
    const discountAmount = Math.round((numBase * numDisc / 100) * 100) / 100;
    const netRate = Math.round((numBase - discountAmount) * 100) / 100;
    if (netRate <= 0) {
      return {
        isValid: false,
        isComplete: true,
        baseRate: numBase,
        discountAmount: null,
        netRate: null,
        error: "Discount must leave a net rate greater than zero.",
      };
    }
    return {
      isValid: true,
      isComplete: true,
      baseRate: numBase,
      discountAmount,
      netRate,
      error: null,
    };
  }

  if (discountType === "FIXED_AMOUNT" || discountType === "FIXED") {
    const discountAmount = Math.round(numDisc * 100) / 100;
    const netRate = Math.round((numBase - discountAmount) * 100) / 100;
    if (netRate <= 0) {
      return {
        isValid: false,
        isComplete: true,
        baseRate: numBase,
        discountAmount,
        netRate: 0,
        error: "Fixed discount amount must be less than base rate.",
      };
    }
    return {
      isValid: true,
      isComplete: true,
      baseRate: numBase,
      discountAmount,
      netRate,
      error: null,
    };
  }

  return {
    isValid: false,
    isComplete: false,
    baseRate: numBase,
    discountAmount: null,
    netRate: null,
    error: null,
  };
};

export const resolveTimeMaterialWorkEligibility = ({
  workDate,
  baseRate = 0,
  baseRatePeriod = "HOURLY",
  baseRateIncludeInInvoice = true,
  discountPeriods = [],
  currencyCode = null,
} = {}) => {
  const numBase = Number(baseRate) || 0;
  const targetDateStr = toLocalDateString(workDate);

  let activePeriod = null;
  if (targetDateStr && Array.isArray(discountPeriods)) {
    activePeriod = discountPeriods.find((period) => {
      const from = toLocalDateString(period.effectiveFrom);
      const to = toLocalDateString(period.effectiveTo);
      if (from && targetDateStr < from) return false;
      if (to && targetDateStr > to) return false;
      return true;
    }) || null;
  }

  if (activePeriod) {
    const preview = calculateRateDiscountPreview({
      baseRate: numBase,
      discountType: activePeriod.discountType,
      discountValue: activePeriod.discountValue,
      ratePeriod: baseRatePeriod,
    });
    const effectiveRate = preview.isValid && preview.netRate !== null ? preview.netRate : numBase;
    const isIncluded = activePeriod.includeInInvoice !== false;

    return {
      appliedRule: "DISCOUNT_PERIOD",
      activePeriod,
      rate: effectiveRate,
      baseRate: numBase,
      discountAmount: preview.discountAmount,
      discountType: activePeriod.discountType,
      discountValue: activePeriod.discountValue,
      ratePeriod: baseRatePeriod,
      currencyCode: currencyCode || activePeriod.currencyCode || null,
      isIncludedInInvoice: isIncluded,
      billingStatus: isIncluded ? "BILLABLE" : "EXCLUDED_FROM_INVOICE",
      auditDetails: {
        reason: isIncluded
          ? "Covered by active discount period and included in invoice"
          : "Covered by active discount period but excluded from invoice by period setting",
        workDate: targetDateStr,
        periodName: activePeriod.periodName || null,
        periodId: activePeriod.discountId || activePeriod._uid || null,
      },
    };
  }

  const isIncluded = baseRateIncludeInInvoice !== false;
  return {
    appliedRule: "BASE_RATE",
    activePeriod: null,
    rate: numBase,
    baseRate: numBase,
    discountAmount: 0,
    discountType: "NONE",
    discountValue: 0,
    ratePeriod: baseRatePeriod,
    currencyCode,
    isIncludedInInvoice: isIncluded,
    billingStatus: isIncluded ? "BILLABLE" : "EXCLUDED_FROM_INVOICE",
    auditDetails: {
      reason: isIncluded
        ? "No active discount period; included in invoice at standard base rate"
        : "No active discount period; excluded from invoice by base rate setting",
      workDate: targetDateStr,
    },
  };
};


export const normalizeTmRateCard = (card = {}) => {
  const rate = firstPresent(card.rate, card.amount) || "";
  const rawPeriods = asArray(card.discountPeriods || card.discounts);
  const discountPeriods = rawPeriods.map(normalizeTmRateDiscount);
  const hasDiscount = card.hasDiscount === false
    ? false
    : Boolean(
        card.hasDiscount ?? (discountPeriods.length > 0 || (card.discountType && card.discountType !== "NONE" && Number(card.discountValue) > 0))
      );
  const discountType = card.discountType || (card.discountValue ? "PERCENTAGE" : "NONE");
  const discountValue = card.discountValue !== undefined && card.discountValue !== null ? card.discountValue : "";
  const calculatedDiscounted = hasDiscount && rate && discountValue
    ? calculateDiscountedRate(rate, discountType, discountValue)
    : "";
  const discountedRate = card.discountedRate !== undefined && card.discountedRate !== null && card.discountedRate !== ""
    ? card.discountedRate
    : calculatedDiscounted;

  return {
    ...card,
    roleName:
      firstPresent(
        card.roleName,
        card.role,
        card.resourceRole,
        card.designation,
        card.name,
        card.label,
      ) || "",
    role:
      firstPresent(
        card.role,
        card.roleName,
        card.resourceRole,
        card.designation,
        card.name,
        card.label,
      ) || "",
    rate,
    ratePeriod: normalizeBillingFrequencyValue(firstPresent(card.ratePeriod, card.period)) || "HOURLY",
    effectiveFrom: toLocalDateString(firstPresent(card.effectiveFrom, card.validFrom)) || "",
    effectiveTo: toLocalDateString(firstPresent(card.effectiveTo, card.validTo)) || "",
    rateCardId: firstPresent(card.rateCardId, card.tmRateCardId, card.id) || null,
    remarks: card.remarks || card.notes || "",
    hasDiscount,
    discountType: hasDiscount ? discountType : "NONE",
    discountValue: hasDiscount ? discountValue : "",
    discountedRate: hasDiscount ? discountedRate : (rate || ""),
    discountStartDate: toLocalDateString(card.discountStartDate) || "",
    discountEndDate: toLocalDateString(card.discountEndDate) || "",
    includeBaseRateInInvoice: card.includeBaseRateInInvoice !== undefined ? card.includeBaseRateInInvoice !== false : card.includeInInvoice !== false,
    includeInInvoice: card.includeBaseRateInInvoice !== undefined ? card.includeBaseRateInInvoice !== false : card.includeInInvoice !== false,
    discountPeriods,
  };
};

const getTmRateCardId = (card = {}) => firstPresent(card.rateCardId, card.tmRateCardId, card.id) || null;

// The UI only ever works with "PMS" (Project Budget) / "MANUAL" for the contract
// value source badge and internal state — those labels stay unchanged. The backend
// ContractValueSource enum accepts only PMS_BUDGET / MANUAL, so requests must map
// "PMS" -> "PMS_BUDGET" (never send "PMS"), and responses must map it back.
const CONTRACT_VALUE_SOURCE_TO_API = { PMS: "PMS_BUDGET", MANUAL: "MANUAL" };
const CONTRACT_VALUE_SOURCE_FROM_API = { PMS_BUDGET: "PMS", MANUAL: "MANUAL" };

export const toApiContractValueSource = (value) => {
  if (!value) return null;
  return CONTRACT_VALUE_SOURCE_TO_API[value] || value;
};

const fromApiContractValueSource = (value) => {
  if (!value) return "";
  return CONTRACT_VALUE_SOURCE_FROM_API[value] || value;
};

const normalizeFixedPriceConfig = (record = {}) => ({
  fixedPriceConfigurationId: firstPresent(record.fixedPriceConfigurationId, record.id) || null,
  totalContractValue:
    firstPresent(record.totalContractValue, record.contractValue, record.manualContractValue, record.pmsBudget) ?? "",
  contractValueSource: fromApiContractValueSource(record.contractValueSource),
  pmsProjectBudget: firstPresent(record.pmsProjectBudget, record.pmsBudget) ?? "",
  // retentionPercentage is the canonical backend field name (RetentionPercentDto);
  // retentionPercent is only kept as a fallback for any older response shape.
  retentionPercent: firstPresent(record.retentionPercentage, record.retentionPercent) ?? "",
  advanceReceived: firstPresent(record.advanceReceived, record.advanceAmount) ?? "",
  effectiveFrom: toLocalDateString(firstPresent(record.effectiveFrom, record.validFrom)) || "",
  effectiveTo: toLocalDateString(firstPresent(record.effectiveTo, record.validTo)) || "",
  remarks: record.remarks || "",
  retentionAmount: firstPresent(record.retentionAmount, record.retentionAmt) ?? "",
  billableAmount: firstPresent(record.billableAmount, record.billableAmt) ?? "",
  // remainingReceivable is the canonical backend field name; remainingAmount/remainingAmt
  // are only kept as fallbacks for older response shapes.
  remainingAmount: firstPresent(record.remainingReceivable, record.remainingAmount, record.remainingAmt) ?? "",
});

const normalizeBoolean = (value, fallback = false) => {
  if (value === null || value === undefined || value === "") return fallback;
  if (typeof value === "boolean") return value;
  const normalized = String(value).trim().toUpperCase();
  if (["TRUE", "YES", "Y", "1", "AUTOMATIC", "AUTO"].includes(normalized)) return true;
  if (["FALSE", "NO", "N", "0", "MANUAL"].includes(normalized)) return false;
  return fallback;
};

const parseProjectDuration = (value) => {
  if (!value || typeof value !== "string") return { startDate: "", endDate: "" };

  const normalizedValue = value.trim();
  if (!normalizedValue) return { startDate: "", endDate: "" };

  const parts = normalizedValue
    .split(/\s+to\s+/i)
    .map((part) => part.trim())
    .filter(Boolean);

  if (parts.length >= 2) {
    return {
      startDate: parts[0],
      endDate: parts[1],
    };
  }

  return { startDate: "", endDate: "" };
};

export const normalizeBillingConfiguration = (config = {}) => {
  const projectInfo = getProjectInfo(config);
  const billingConfig = getBillingConfig(config);
  const toolBilling = getToolBilling(config);
  const controls = getControls(config);
  const setupMode = config.setupMode || projectInfo.setupMode || (config.source === "Standalone" ? "STANDALONE" : "EXISTING");
  const approvalStatus = normalizeApprovalStatusValue(config.approvalStatus);
  const billingStatus = normalizeBillingStatusValue(config.billingStatus);
  const billingTypeObject =
    config.billingType && typeof config.billingType === "object"
      ? config.billingType
      : billingConfig.billingType && typeof billingConfig.billingType === "object"
      ? billingConfig.billingType
      : null;
  const billingTypeName = firstPresent(
    config.billingTypeLabel,
    config.billingTypeName,
    billingConfig.billingTypeLabel,
    billingConfig.billingTypeName,
    getObjectValue(billingTypeObject, ["billingTypeName", "name", "label", "displayName"]),
    typeof config.billingType === "string" ? config.billingType : "",
    typeof billingConfig.billingType === "string" ? billingConfig.billingType : "",
  );
  const billingFrequencyObject =
    config.billingFrequency && typeof config.billingFrequency === "object"
      ? config.billingFrequency
      : billingConfig.billingFrequency && typeof billingConfig.billingFrequency === "object"
      ? billingConfig.billingFrequency
      : null;
  const billingFrequencyName = firstPresent(
    config.billingFrequencyName,
    billingConfig.billingFrequencyName,
    getObjectValue(billingFrequencyObject, ["billingFrequencyName", "name", "label", "displayName"]),
    typeof config.billingFrequency === "string" ? config.billingFrequency : "",
    typeof billingConfig.billingFrequency === "string" ? billingConfig.billingFrequency : "",
  );

  const resolvedProjectId = config.projectId || projectInfo.projectId || projectInfo.id || "";

  return {
    ...config,
    id: getConfigId(config),
    billingConfigurationId: getConfigId(config),
    // Deliberately NOT falling back to the generic projectInfo.code/.name keys —
    // on a BillingConfiguration record those are ambiguous (e.g. could collide
    // with an unrelated status code, or a record title that defaults to the
    // client's name) and have been seen to leak client/unrelated data into the
    // Project Code/Project Name display. Only unambiguous, explicitly
    // project-prefixed keys are used here. sanitizeProjectCode additionally
    // strips the value if it turns out to literally equal the projectId.
    projectCode: sanitizeProjectCode(
      config.projectCode ||
        projectInfo.projectCode ||
        projectInfo.project_code ||
        config.project_code ||
        "",
      resolvedProjectId,
    ),
    projectName: config.projectName || projectInfo.projectName || "",
    projectId: resolvedProjectId,
    pmsProjectId: (config.pmsProjectId !== undefined && config.pmsProjectId !== null && !isNaN(Number(config.pmsProjectId)))
      ? Number(config.pmsProjectId)
      : (projectInfo.pmsProjectId !== undefined && projectInfo.pmsProjectId !== null && !isNaN(Number(projectInfo.pmsProjectId)))
      ? Number(projectInfo.pmsProjectId)
      : null,
    clientId:
      config.clientId ||
      projectInfo.clientId ||
      projectInfo.client?.clientId ||
      projectInfo.client?.id ||
      "",
    client:
      config.client ||
      config.clientName ||
      projectInfo.clientName ||
      projectInfo.client?.clientName ||
      projectInfo.client?.name ||
      "",
    billingType: billingTypeName || "",
    billingTypeName: billingTypeName || "",
    billingFrequency: billingFrequencyName || "",
    billingFrequencyName: billingFrequencyName || "",
    source: config.source || (setupMode === "STANDALONE" ? "Standalone" : "Enterprise"),
    setupMode,
    approvalStatus,
    approvalStatusLabel: labelize(approvalStatus),
    // Re-approval change tracking (backend change snapshot) — preserved as-is.
    changes: Array.isArray(config.changes) ? config.changes : [],
    previousApprovalStatus: String(config.previousApprovalStatus || "").trim().toUpperCase(),
    previousBillingStatus: String(config.previousBillingStatus || "").trim().toUpperCase(),
    billingStatus,
    billingStatusLabel: labelize(billingStatus),
    toolBillingEnabled:
      config.toolBillingEnabled ??
      toolBilling.enableToolBilling ??
      toolBilling.enabled ??
      false,
    expenseBillingEligible: normalizeBoolean(
      firstPresent(
        config.expenseBillingEligible,
        controls.expenseBillingEligible,
      ),
      false,
    ),
    lastUpdated: formatLastUpdated(config.lastUpdated || config.updatedAt || config.modifiedAt || config.createdAt),
    // Raw timestamp behind lastUpdated (which is a display string) — used for sorting.
    lastUpdatedAt: config.lastUpdated || config.updatedAt || config.modifiedAt || config.createdAt || null,
    updatedBy: config.updatedBy || config.modifiedBy || config.createdBy || "",
    currentStep: config.currentStep || (approvalStatus === "DRAFT" ? 1 : 6),
  };
};

export const normalizeClient = (client = {}) => {
  const id = client.clientId || client.id || client.value;
  const name = client.clientName || client.name || client.label || client.companyName || "";

  return {
    ...client,
    id,
    clientId: id,
    clientName: name,
    value: id,
    label: name,
  };
};

export const normalizeBillingFrequencyValue = (value) => {
  if (!value) return "";
  return String(value).trim().toUpperCase().replace(/[-\s]+/g, "_");
};

// Billing Type list/active normalization and fetching now live in
// billingTypeService.js (single source of truth for the real
// BillingTypeResponseDto shape) — re-exported below for existing consumers.

// Billing Frequency is dynamic (durationValue + durationUnit is the source of
// truth, never a hardcoded MONTHLY/QUARTERLY/ANNUALLY check) — this only ever
// generates a *fallback* label. Whenever the backend already supplies a
// billingFrequencyName ("Monthly", "Quarterly", ...), that name wins.
const MONTH_FREQUENCY_LABELS = { 1: "Monthly", 3: "Quarterly", 6: "Half-Yearly", 12: "Annual" };

export const formatBillingFrequencyLabel = ({ durationValue, durationUnit, billingFrequencyName } = {}) => {
  if (billingFrequencyName) return billingFrequencyName;

  const count = Number(durationValue);
  const unit = String(durationUnit || "").trim().toUpperCase();
  if (!count || count <= 0 || !unit) return "";

  if (unit === "MONTHS") {
    if (MONTH_FREQUENCY_LABELS[count]) return MONTH_FREQUENCY_LABELS[count];
    if (count % 6 === 0) {
      const years = count / 12;
      return `Every ${years} Year${years === 1 ? "" : "s"}`;
    }
    return `Every ${count} Month${count === 1 ? "" : "s"}`;
  }

  if (unit === "YEARS") return count === 1 ? "Annual" : `Every ${count} Years`;
  if (unit === "DAYS") return `Every ${count} Day${count === 1 ? "" : "s"}`;

  return `Every ${count} ${labelize(unit)}`;
};

// Billing Frequency / Payment Term / Tax Region list & active-list
// normalization and fetching now live in their own dedicated services
// (billingFrequencyService.js, paymentTermsService.js, taxRegionService.js —
// single source of truth for each real DTO shape), imported above and
// re-exported below for existing consumers (BillingControlsStep.jsx,
// BillingConfigurationStep.jsx, normalizeControls/normalizeWizardDetail
// in this file).

export const normalizeControls = (controls = {}) => {
  const paymentTerm = controls.paymentTerm && typeof controls.paymentTerm === "object" ? controls.paymentTerm : null;
  const taxRegion = controls.taxRegion && typeof controls.taxRegion === "object" ? controls.taxRegion : null;
  const normalizedPaymentTerm = paymentTerm ? normalizePaymentTerm(paymentTerm) : {};
  const normalizedTaxRegion = taxRegion ? normalizeTaxRegion(taxRegion) : {};
  const paymentTermName =
    controls.paymentTermName ||
    controls.payment_term_name ||
    controls.paymentTerms ||
    normalizedPaymentTerm.paymentTermName ||
    "";
  const taxRegionName =
    controls.taxRegionName ||
    controls.tax_region_name ||
    normalizedTaxRegion.taxRegionName ||
    "";

  return {
    ...controls,
    paymentTermId:
      controls.paymentTermId ||
      controls.payment_term_id ||
      normalizedPaymentTerm.paymentTermId ||
      "",
    paymentTermName,
    paymentTerms: controls.paymentTerms || normalizeBillingFrequencyValue(paymentTermName),
    taxRegionId:
      controls.taxRegionId ||
      controls.tax_region_id ||
      normalizedTaxRegion.taxRegionId ||
      "",
    taxRegionName,
    expenseBillingEligible: normalizeBoolean(controls.expenseBillingEligible, false),
  };
};

const normalizeWizardDetail = (config = {}, normalized = normalizeBillingConfiguration(config)) => {
  const rawProjectInfo = getProjectInfo(config);
  const rawBillingConfig = getBillingConfig(config);
  const rawControls = getControls(config);
  const billingTypeObject =
    config.billingType && typeof config.billingType === "object"
      ? config.billingType
      : rawBillingConfig.billingType && typeof rawBillingConfig.billingType === "object"
      ? rawBillingConfig.billingType
      : null;
  const billingFrequencyObject =
    config.billingFrequency && typeof config.billingFrequency === "object"
      ? config.billingFrequency
      : rawBillingConfig.billingFrequency && typeof rawBillingConfig.billingFrequency === "object"
      ? rawBillingConfig.billingFrequency
      : null;
  const paymentTermObject =
    rawControls.paymentTerm && typeof rawControls.paymentTerm === "object"
      ? rawControls.paymentTerm
      : config.paymentTerm && typeof config.paymentTerm === "object"
      ? config.paymentTerm
      : null;
  const taxRegionObject =
    rawControls.taxRegion && typeof rawControls.taxRegion === "object"
      ? rawControls.taxRegion
      : config.taxRegion && typeof config.taxRegion === "object"
      ? config.taxRegion
      : null;

  const billingTypeId = firstPresent(
    rawBillingConfig.billingTypeId,
    config.billingTypeId,
    getObjectValue(billingTypeObject, ["billingTypeId", "id", "typeId"]),
  );
  const billingTypeValue = normalizeBillingTypeValue(
    firstPresent(
      rawBillingConfig.billingTypeCode,
      config.billingTypeCode,
      rawBillingConfig.billingTypeValue,
      getObjectValue(billingTypeObject, [
        "billingTypeCode",
        "code",
        "value",
        "typeCode",
        "type",
        "billingTypeValue",
        "billingTypeName",
        "name",
        "label",
      ]),
      typeof rawBillingConfig.billingType === "string" ? rawBillingConfig.billingType : "",
      typeof config.billingType === "string" ? config.billingType : "",
      config.billingTypeName,
      rawBillingConfig.billingTypeName,
      normalized.billingType,
    ),
  );
  const billingTypeLabel =
    firstPresent(
      config.billingTypeLabel,
      config.billingTypeName,
      rawBillingConfig.billingTypeLabel,
      rawBillingConfig.billingTypeName,
      getObjectValue(billingTypeObject, ["billingTypeName", "name", "label", "displayName"]),
      normalized.billingType,
    ) || "";
  const billingTypeName = billingTypeLabel;

  const billingFrequencyId = firstPresent(
    rawBillingConfig.billingFrequencyId,
    config.billingFrequencyId,
    getObjectValue(billingFrequencyObject, ["billingFrequencyId", "id"]),
  );
  // billingFrequency has no separate code of its own here — the frequency
  // picker's onChange (BillingConfigurationStep.jsx) sets it to the exact
  // same billingFrequencyId UUID it stores (normalizeBillingFrequency's
  // `value: id`), not a MONTHLY/QUARTERLY-style code. The backend's flat
  // config response only carries billingFrequencyId/billingFrequencyName, so
  // none of the code-ish candidates below are ever actually present on a
  // loaded draft — falling back to billingFrequencyId keeps this field in
  // sync with what the button selection and schedule lookup already use.
  const billingFrequencyValue =
    normalizeBillingFrequencyValue(
      firstPresent(
        rawBillingConfig.billingFrequencyCode,
        config.billingFrequencyCode,
        rawBillingConfig.billingFrequencyValue,
        getObjectValue(billingFrequencyObject, ["billingFrequencyName", "name", "label", "code", "value"]),
        typeof rawBillingConfig.billingFrequency === "string" ? rawBillingConfig.billingFrequency : "",
        typeof config.billingFrequency === "string" ? config.billingFrequency : "",
      ),
    ) || billingFrequencyId || "";
  const billingFrequencyName =
    firstPresent(
      config.billingFrequencyName,
      rawBillingConfig.billingFrequencyName,
      getObjectValue(billingFrequencyObject, ["billingFrequencyName", "name", "label", "displayName"]),
      typeof rawBillingConfig.billingFrequency === "string" ? rawBillingConfig.billingFrequency : "",
      typeof config.billingFrequency === "string" ? config.billingFrequency : "",
    ) || "";
  const pricingModel = normalizePricingModelValue(
    firstPresent(
      rawBillingConfig.billingMode,
      rawBillingConfig.pricingModel,
      rawBillingConfig.selectedPricingModel,
      rawBillingConfig.rateModel,
      config.pricingModel,
      config.billingMode,
      config.selectedPricingModel,
      config.rateModel,
    ),
  );
  // The GET .../{id} response is a flat BillingConfigurationResponseDto — the
  // currency lives at the top level as projectBudgetCurrency/currencyCode, not
  // nested under a projectInfo/billingConfig object (those only exist once this
  // function's own output round-trips back through here) — config.currency
  // itself is frequently null on that DTO. Without these two fallbacks, a
  // freshly created/viewed configuration would show no currency at all even
  // though projectBudgetCurrency was populated by the backend.
  const currency = normalizeCurrencyCode(
    rawProjectInfo.projectBudgetCurrency,
    rawProjectInfo.currency,
    config.currency,
    rawBillingConfig.currency,
    config.projectBudgetCurrency,
    config.currencyCode,
  );
  const effectiveFrom = toLocalDateString(
    firstPresent(rawBillingConfig.effectiveFrom, config.effectiveFrom, rawProjectInfo.startDate),
  );
  const effectiveTo = toLocalDateString(
    firstPresent(rawBillingConfig.effectiveTo, config.effectiveTo, rawProjectInfo.endDate),
  );
  const normalizedPaymentTerm = paymentTermObject ? normalizePaymentTerm(paymentTermObject) : {};
  const normalizedTaxRegion = taxRegionObject ? normalizeTaxRegion(taxRegionObject) : {};
  const invoiceGenerationType = normalizeBillingFrequencyValue(
    firstPresent(rawControls.invoiceGenerationType, config.invoiceGenerationType),
  ) || (normalizeBoolean(firstPresent(rawControls.autoInvoiceGeneration, config.autoInvoiceGeneration), false) ? "AUTOMATIC" : "MANUAL");
  const autoInvoiceGeneration = normalizeBoolean(
    firstPresent(rawControls.autoInvoiceGeneration, config.autoInvoiceGeneration, invoiceGenerationType),
    invoiceGenerationType === "AUTOMATIC",
  );

  const resolvedProjectId = firstPresent(rawProjectInfo.projectId, config.projectId, rawProjectInfo.id) || "";
  // The flat GET .../{id} DTO is itself project-shaped (projectId,
  // projectName, projectBudget, primaryLocation, countryCode, ...), so it goes
  // through the same canonical normalizeProject as /available-projects — never
  // a separate hand-written mapping that can drift. A nested projectInfo (this
  // function's own output round-tripping) takes precedence over the flat
  // fields. getBillingConfigurationById then merges in the master project
  // record for this projectId — see resolveConfigurationProject.
  const detailProject = toProjectInfoFields(
    // id/value cleared: on a configuration DTO those are the configuration's
    // own identifiers, never a project id (Product/Service has no project).
    normalizeProject({ ...config, ...rawProjectInfo, id: undefined, value: undefined, projectId: resolvedProjectId }),
  );

  return {
    ...config,
    billingConfigurationId: normalized.billingConfigurationId,
    pmsProjectId: detailProject.pmsProjectId || null,
    setupMode: normalized.setupMode,
    projectInfo: {
      ...rawProjectInfo,
      projectSource: normalized.setupMode === "STANDALONE" ? "STANDALONE" : "ENTERPRISE",
      clientId: firstPresent(rawProjectInfo.clientId, config.clientId, rawProjectInfo.client?.clientId, rawProjectInfo.client?.id) || "",
      clientName: firstPresent(
        rawProjectInfo.clientName,
        config.clientName,
        config.client,
        rawProjectInfo.client?.clientName,
        rawProjectInfo.client?.name,
        normalized.client,
      ) || "",
      ...detailProject,
      // Billing Currency is the project's budget currency; `currency` (which
      // also checks the DTO's billing currencyCode) is only the fallback.
      projectBudgetCurrency: normalizeCurrencyCode(detailProject.projectBudgetCurrency, currency),
      currency: normalizeCurrencyCode(detailProject.projectBudgetCurrency, currency),
      // startDate/endDate come from detailProject above — project dates only.
      // Billing effectiveFrom/effectiveTo are a different concept and must
      // never stand in for the project period (Project Duration, and the
      // "within project duration" checks in BillingConfigurationStep).
    },
    billingConfig: {
      ...rawBillingConfig,
      billingConfigurationId: normalized.billingConfigurationId,
      id: normalized.billingConfigurationId,
      billingType: billingTypeValue,
      billingTypeId: billingTypeId || "",
      billingTypeLabel,
      billingTypeName,
      billingFrequency: billingFrequencyValue,
      billingFrequencyId: billingFrequencyId || "",
      billingFrequencyLabel: billingFrequencyName,
      billingFrequencyName,
      billingMode: pricingModel,
      pricingModel,
      currency,
      effectiveFrom,
      effectiveTo,
      timeAndMaterial: {
        ...(rawBillingConfig.timeAndMaterial || {}),
        rate:
          firstPresent(
            rawBillingConfig.timeAndMaterial?.rate,
            rawBillingConfig.rate,
            config.rate,
          ) || "",
        ratePeriod:
          normalizeBillingFrequencyValue(
            firstPresent(
              rawBillingConfig.timeAndMaterial?.ratePeriod,
              rawBillingConfig.ratePeriod,
              config.ratePeriod,
            ),
          ) || "HOURLY",
        roles: (rawBillingConfig.timeAndMaterial?.roles || rawBillingConfig.roles || rawBillingConfig.rateCards || []).map(normalizeTmRateCard),
      },
      fixedPrice: {
        ...(rawBillingConfig.fixedPrice || {}),
        fixedPriceConfigurationId:
          firstPresent(rawBillingConfig.fixedPrice?.fixedPriceConfigurationId, rawBillingConfig.fixedPriceConfigurationId) || null,
        totalContractValue:
          firstPresent(
            rawBillingConfig.fixedPrice?.totalContractValue,
            rawBillingConfig.totalContractValue,
            config.totalContractValue,
            config.contractValue,
          ) || "",
        advanceReceived:
          firstPresent(rawBillingConfig.fixedPrice?.advanceReceived, rawBillingConfig.advanceReceived, config.advanceReceived) || "",
        // retentionPercentage is the canonical backend field name — it was missing
        // here entirely, so editing an existing Fixed Price config silently dropped
        // the retention value (fell through to "" even though the API returned it).
        retentionPercent:
          firstPresent(
            rawBillingConfig.fixedPrice?.retentionPercentage,
            rawBillingConfig.fixedPrice?.retentionPercent,
            rawBillingConfig.retentionPercentage,
            rawBillingConfig.retentionPercent,
            config.retentionPercentage,
            config.retentionPercent,
          ) ?? "",
        effectiveFrom: toLocalDateString(firstPresent(rawBillingConfig.fixedPrice?.effectiveFrom, rawBillingConfig.fixedPriceEffectiveFrom)) || "",
        effectiveTo: toLocalDateString(firstPresent(rawBillingConfig.fixedPrice?.effectiveTo, rawBillingConfig.fixedPriceEffectiveTo)) || "",
        remarks: firstPresent(rawBillingConfig.fixedPrice?.remarks, rawBillingConfig.fixedPriceRemarks) || "",
        pmsProjectBudget: firstPresent(rawBillingConfig.fixedPrice?.pmsProjectBudget) ?? "",
        retentionAmount: firstPresent(rawBillingConfig.fixedPrice?.retentionAmount) ?? "",
        billableAmount: firstPresent(rawBillingConfig.fixedPrice?.billableAmount) ?? "",
        // Backend field is "remainingReceivable", not "remainingAmount" — without this
        // fallback, editing an existing Fixed Price config always showed a blank
        // Remaining Receivable even though the API returned the correct value.
        remainingAmount:
          firstPresent(rawBillingConfig.fixedPrice?.remainingReceivable, rawBillingConfig.fixedPrice?.remainingAmount) ?? "",
      },
      milestones: rawBillingConfig.milestones || config.milestones || [],
      milestoneSettings: rawBillingConfig.milestoneSettings || config.milestoneSettings || {},
      // Milestone Plan (Full Payment / Installments) — distinct from the legacy
      // milestones/milestoneSettings above. Populated below in
      // getBillingConfigurationById once billingType === "MILESTONE_PLAN" is known.
      milestonePlan: (() => {
        const rawMilestonePlan = firstPresent(
          rawBillingConfig.milestonePlan,
          rawBillingConfig.milestonePlanDetails,
          rawBillingConfig.billingMilestonePlan,
          rawBillingConfig.milestonePlanConfiguration,
          config.milestonePlan,
          config.milestonePlanDetails,
          config.billingMilestonePlan,
          config.billingMilestonePlanConfiguration,
        );
        const parsedPlan =
          rawMilestonePlan && typeof rawMilestonePlan === "object"
            ? normalizeMilestonePlanConfig(rawMilestonePlan)
            : normalizeMilestonePlanConfig({
                totalContractValue: firstPresent(
                  config.totalContractValue,
                  rawBillingConfig.totalContractValue,
                  rawProjectInfo.projectBudget,
                  config.projectBudget,
                ),
                paymentStructure: firstPresent(
                  config.paymentStructure,
                  rawBillingConfig.paymentStructure,
                ),
                entries: firstPresent(
                  config.entries,
                  config.paymentEntries,
                  rawBillingConfig.entries,
                  rawBillingConfig.paymentEntries,
                ),
                remarks: firstPresent(
                  config.milestonePlanRemarks,
                  rawBillingConfig.milestonePlanRemarks,
                ),
              });

        return {
          ...parsedPlan,
          totalContractValue:
            firstPresent(
              parsedPlan.totalContractValue,
              rawProjectInfo.projectBudget,
              config.projectBudget,
            ) ?? "",
        };
      })(),
      monthlyRetainer: rawBillingConfig.monthlyRetainer || {},
      recurring: rawBillingConfig.recurring || {},
    },
    controls: normalizeControls({
      ...rawControls,
      paymentTermId:
        firstPresent(rawControls.paymentTermId, config.paymentTermId, normalizedPaymentTerm.paymentTermId) || "",
      paymentTermName:
        firstPresent(rawControls.paymentTermName, config.paymentTermName, normalizedPaymentTerm.paymentTermName) || "",
      taxRegionId:
        firstPresent(rawControls.taxRegionId, config.taxRegionId, normalizedTaxRegion.taxRegionId) || "",
      taxRegionName:
        firstPresent(rawControls.taxRegionName, config.taxRegionName, normalizedTaxRegion.taxRegionName) || "",
      sacCode: firstPresent(rawControls.sacCode, config.sacCode) || "",
      invoiceGenerationType,
      autoInvoiceGeneration,
      invoiceGenerationDay:
        firstPresent(rawControls.invoiceGenerationDay, config.invoiceGenerationDay, config.generationDay) || "",
      expenseBillingEligible: normalizeBoolean(
        firstPresent(rawControls.expenseBillingEligible, config.expenseBillingEligible),
        false,
      ),
    }),
  };
};

// --- Canonical project model --------------------------------------------
//
// normalizeProject is the ONE mapping from any backend project-shaped payload
// (/available-projects, /projects/{clientId}, or the flat
// GET /billing-configurations/{id} DTO) to the canonical project:
//   { projectId, projectName, projectCode, projectDuration, projectBudget,
//     projectBudgetCurrency, primaryLocation, countryCode, email, phoneNumber,
//     startDate, endDate }
// New and Edit both produce the selected project through it, and
// toProjectInfoFields copies exactly those fields onto wizard projectInfo, so
// Step 1 renders identically regardless of where the project came from.
//
// TEMPORARY migration compatibility — the ONLY place these aliases are read:
// the billing-configuration detail DTO currently names two fields
// differently from every other project API ("projectcode", "phone"). Remove
// these two aliases once the backend returns projectCode/phoneNumber there.
const DETAIL_DTO_PROJECT_CODE_ALIAS = "projectcode";
const DETAIL_DTO_PHONE_ALIAS = "phone";

const CANONICAL_PROJECT_FIELDS = [
  "projectId",
  // The PMS project id (a number) — the only id the PMS milestone API accepts.
  // Distinct from projectId, which is the AR project master id.
  "pmsProjectId",
  "projectName",
  "projectCode",
  "projectDuration",
  "projectBudget",
  "projectBudgetCurrency",
  "primaryLocation",
  "countryCode",
  "email",
  "phoneNumber",
  "startDate",
  "endDate",
];

// Combines several canonical project objects for the SAME projectId,
// field-by-field in priority order (first non-blank wins) — e.g. the
// /available-projects record, then /projects/{clientId}, then the
// configuration's own detail DTO. Blank sources (null) are skipped.
export const mergeProjectSources = (...sources) => {
  const present = sources.filter(Boolean);
  return CANONICAL_PROJECT_FIELDS.reduce((merged, field) => {
    merged[field] = firstPresent(...present.map((source) => source[field])) ?? "";
    return merged;
  }, {});
};

// Canonical project -> the project fields stored on wizard projectInfo.
// Billing Currency (projectInfo.currency) is always the project's budget
// currency.
export const toProjectInfoFields = (project = {}) => {
  const fields = mergeProjectSources(project);
  return {
    ...fields,
    projectCode: sanitizeProjectCode(fields.projectCode, fields.projectId),
    currency: fields.projectBudgetCurrency,
  };
};

export const normalizeProject = (project = {}) => {
  const id = project.projectId || project.id || project.value;
  const projectDuration = project.projectDuration || project.duration || "";
  const parsedDuration = parseProjectDuration(projectDuration);
  const currencyObject = project.currency && typeof project.currency === "object" ? project.currency : null;
  const currencyCode =
    project.currencyCode ||
    project.currency_code ||
    currencyObject?.currencyCode ||
    currencyObject?.currency_code ||
    currencyObject?.code ||
    (typeof project.currency === "string" ? project.currency : "") ||
    project.budgetCurrency ||
    "";
  const projectBudgetCurrency = project.projectBudgetCurrency || currencyCode || "";
  const projectBudget = project.projectBudget ?? project.budget ?? project.budgetAmount ?? "";

  const rawPmsId = project.pmsProjectId ?? project.pms_project_id ?? null;
  const pmsProjectId = (rawPmsId !== null && rawPmsId !== undefined && !isNaN(Number(rawPmsId))) ? Number(rawPmsId) : null;

  return {
    ...project,
    id,
    projectId: id,
    pmsProjectId,
    clientId: project.clientId || project.client?.clientId || project.client?.id,
    clientName: project.clientName || project.client?.clientName || project.client?.name || "",
    // Deliberately NOT falling back to the generic project.name/.code/.label
    // keys — those collide with unrelated fields on some project DTOs (e.g.
    // a legacy numeric "code" that isn't the project code at all) and have
    // been seen to leak a wrong value into Project Name/Project Code. Only
    // unambiguous, explicitly project-prefixed keys are used here.
    projectName: project.projectName || "",
    projectCode: sanitizeProjectCode(
      firstPresent(project.projectCode, project[DETAIL_DTO_PROJECT_CODE_ALIAS], project.projectKey, project.project_code) || "",
      id,
    ),
    contractNumber: project.contractNumber || project.contractReference || "",
    currency: currencyCode || projectBudgetCurrency || "",
    billingType: project.billingType || "",
    billingMode: project.billingMode || "",
    billingFrequency: project.billingFrequency || "",
    projectDuration,
    projectBudget,
    projectBudgetCurrency,
    // RMS-sourced contact fields carried straight through from the backend
    // project payload — never re-derived, hardcoded, or taken from the client.
    primaryLocation: project.primaryLocation || "",
    countryCode: project.countryCode || "",
    email: project.email || "",
    phoneNumber: firstPresent(project.phoneNumber, project[DETAIL_DTO_PHONE_ALIAS]) || "",
    // Normalized to a plain yyyy-mm-dd (never a raw datetime/timestamp string) —
    // every date-range check downstream (Recurring's Billing Start/End Date
    // validation, Fixed Price's Effective From/To) does lexical string
    // comparison against these, so a stray time component here would make an
    // exact boundary date (e.g. the project's own start date) look "outside
    // the project duration" even though it isn't.
    startDate: toLocalDateString(project.startDate || project.projectStartDate || parsedDuration.startDate) || "",
    endDate: toLocalDateString(project.endDate || project.projectEndDate || parsedDuration.endDate) || "",
  };
};

export const getApiErrorMessage = (error, fallback = "Something went wrong. Please try again.") => {
  const rawMsg =
    error?.response?.data?.message ||
    error?.response?.data?.detail ||
    error?.response?.data?.error ||
    error?.message ||
    "";

  if (typeof rawMsg === "string" && rawMsg.includes("paymentTerm") && rawMsg.includes("is null")) {
    return "Backend error: A billing configuration record in database has a null Payment Term reference. Please assign payment terms in backend or re-save billing setup.";
  }

  return rawMsg || fallback;
};

// Returns every configuration the Finance Executive (Maker) can see —
// Draft, Pending Approval, Approved, and Rejected alike — so they can track
// a submission through the whole approval workflow from their own Overview,
// not just the ones already approved. (Previously this filtered out anything
// that wasn't Draft or Approved+isActive; the old "isActive" gate no longer
// applies since billingStatus is now a computed, date-derived field rather
// than a manual visibility flag.)
export const getBillingConfigurations = async () => {
  try {
    const response = await api.get(BILLING_CONFIGURATIONS_URL);
    return asArray(unwrapData(response)).map(normalizeBillingConfiguration);
  } catch (error) {
    console.warn("[billingConfigurationService] GET /api/billing-configurations failed, attempting active fallback:", error);
    try {
      const activeConfigs = await fetchActiveBillingConfigurations();
      if (Array.isArray(activeConfigs) && activeConfigs.length > 0) {
        return activeConfigs.map((cfg) => normalizeBillingConfiguration(cfg));
      }
    } catch (fallbackErr) {
      console.warn("[billingConfigurationService] Active configurations fallback failed:", fallbackErr);
    }
    throw error;
  }
};

// =====================================================================
// Project Billing Setup overview — server-side paging
// =====================================================================
//
// getBillingConfigurations above returns EVERY configuration as a full
// BillingConfigurationResponseDto, each carrying its fixed price / recurring /
// rate card / milestone detail. That payload grows with the table and is the
// reason the Overview took so long to load. The two functions below back the
// Overview instead:
//
//   GET /api/billing-configurations/overview        → one page of rows
//   GET /api/billing-configurations/overview/stats  → KPI counts + filter options
//
// Rows are a lightweight projection with the same field names as the full DTO,
// so normalizeBillingConfiguration maps them unchanged.

const BILLING_CONFIGURATIONS_OVERVIEW_URL = `${BILLING_CONFIGURATIONS_URL}/overview`;

/** A filter the user left on "All" must not reach the API as a value. */
const overviewFilterParam = (value) =>
  value && value !== "ALL" ? String(value) : undefined;

/**
 * One page of the Project Billing Setup overview.
 *
 * Page indexing: the API is 0-based, the UI counts from 1. This function is the
 * only place the two conventions meet — callers pass and receive 1-based pages.
 *
 * Throws on failure (unlike the acquisition console's equivalent): the Overview
 * already has a toast-and-empty-state path of its own in loadConfigurations.
 */
export const getBillingConfigurationsPage = async ({
  page = 1,
  size = 10,
  approvalStatus = "ALL",
  billingStatus = "ALL",
  clientId = "ALL",
  billingTypeId = "ALL",
  search = "",
  sortKey = "",
  direction = "desc",
} = {}) => {
  const response = await api.get(BILLING_CONFIGURATIONS_OVERVIEW_URL, {
    params: {
      // Math.max guards a caller passing 0 or a negative page, which would
      // otherwise request page=-1.
      page: Math.max(Number(page) || 1, 1) - 1,
      size,
      approvalStatus: overviewFilterParam(approvalStatus),
      billingStatus: overviewFilterParam(billingStatus),
      clientId: overviewFilterParam(clientId),
      billingTypeId: overviewFilterParam(billingTypeId),
      search: search?.trim() ? search.trim() : undefined,
      sort: sortKey || undefined,
      direction: direction === "asc" ? "asc" : "desc",
    },
  });

  // Tolerates the documented envelope ({ success, data: { content } }) and a
  // bare page object, the same way the acquisition console's page loader does.
  const body = response?.data ?? {};
  const pageData = body?.data ?? body ?? {};
  const content = Array.isArray(pageData?.content) ? pageData.content : [];

  const size0 = Number(pageData?.size) || size;
  const totalElements = Number(pageData?.totalElements) || 0;
  const totalPages =
    Number(pageData?.totalPages) || (size0 > 0 ? Math.ceil(totalElements / size0) : 0);

  return {
    configurations: content.map(normalizeBillingConfiguration),
    pagination: {
      // Normalised to 1-based regardless of which convention the server reports.
      page: Number.isFinite(Number(pageData?.page)) ? Number(pageData.page) + 1 : page,
      size: size0,
      totalElements,
      // At least one page, so the pager never renders "Page 1 of 0".
      totalPages: Math.max(totalPages, 1),
    },
  };
};

const EMPTY_OVERVIEW_STATS = {
  total: 0,
  DRAFT: 0,
  PENDING_APPROVAL: 0,
  APPROVED: 0,
  REJECTED: 0,
  ACTIVE: 0,
  INACTIVE: 0,
  EXPIRED: 0,
  enterprise: 0,
  standalone: 0,
  expenseBilling: 0,
  clients: 0,
  billingTypes: [],
  clientOptions: [],
  billingTypeOptions: [],
};

/**
 * The Overview's KPI counts and filter options over every configuration — the
 * numbers a single page can no longer supply. Keyed by the same status names the
 * page's tiles and tabs already use, so the UI reads stats[key] as before.
 */
export const getBillingConfigurationOverviewStats = async () => {
  const response = await api.get(`${BILLING_CONFIGURATIONS_OVERVIEW_URL}/stats`);
  const stats = unwrapData(response);
  if (!stats || typeof stats !== "object") return { ...EMPTY_OVERVIEW_STATS };

  const count = (value) => Number(value) || 0;
  const billingTypes = Array.isArray(stats.billingTypes) ? stats.billingTypes : [];
  const clientOptions = Array.isArray(stats.clientOptions) ? stats.clientOptions : [];

  return {
    total: count(stats.total),
    DRAFT: count(stats.draft),
    PENDING_APPROVAL: count(stats.pendingApproval),
    APPROVED: count(stats.approved),
    REJECTED: count(stats.rejected),
    ACTIVE: count(stats.active),
    INACTIVE: count(stats.inactive),
    EXPIRED: count(stats.expired),
    enterprise: count(stats.projectBased),
    standalone: count(stats.standalone),
    expenseBilling: count(stats.expenseBillingEligible),
    clients: count(stats.clients),
    // Billing mix, highest first — the backend already orders it.
    billingTypes: billingTypes
      .filter((type) => type?.billingTypeName)
      .map((type) => ({ name: type.billingTypeName, count: count(type.count) })),
    // Dropdown options, as { value, label } for ARFilterSelect. These are ids,
    // not names: the API filters on billingTypeId / clientId.
    clientOptions: clientOptions
      .filter((client) => client?.clientId)
      .map((client) => ({ value: String(client.clientId), label: client.clientName || "—" })),
    billingTypeOptions: billingTypes
      .filter((type) => type?.billingTypeId)
      .map((type) => ({ value: String(type.billingTypeId), label: type.billingTypeName }))
      .sort((a, b) => a.label.localeCompare(b.label, undefined, { sensitivity: "base", numeric: true })),
  };
};

// Flat BillingConfigurationResponseDto -> its canonical project (plus
// clientId for resolution). id/value are cleared: on this DTO they are the
// configuration's own identifiers, never a project id.
export const getConfigurationDetailProject = (record = {}) => ({
  ...toProjectInfoFields(normalizeProject({ ...record, id: undefined, value: undefined, projectId: record.projectId || "" })),
  clientId: record.clientId || "",
});

// Resolves the canonical project for a saved configuration's projectId —
// the /available-projects record first (same source New uses), then
// /projects/{clientId}, then the configuration's own detail project
// (`detailProject`, already normalized) for anything neither master record
// provides (e.g. a project excluded from /available-projects by
// new-configuration eligibility rules). Shared by the wizard's edit/view
// hydration and the Finance approval review, so both show the same project.
export const resolveConfigurationProject = async (detailProject = {}) => {
  const { clientId, projectId } = detailProject;
  // No project to resolve (e.g. Product/Service billing) — leave as-is.
  if (!clientId || !projectId) return {};

  const findMatch = (list) => (list || []).find((p) => String(p.projectId || p.id) === String(projectId));
  const [availableProjects, clientProjects] = await Promise.all([
    getAvailableProjectsForBillingConfiguration(clientId).catch((err) => {
      console.warn("Unable to resolve project master data from available projects", err);
      return [];
    }),
    getBillingConfigurationProjectsByClient(clientId).catch((err) => {
      console.warn("Unable to resolve project master data from client project list", err);
      return [];
    }),
  ]);

  const selectedProject = mergeProjectSources(findMatch(availableProjects), findMatch(clientProjects), detailProject);
  return toProjectInfoFields({ ...selectedProject, projectId });
};

export const getBillingConfigurationById = async (billingConfigurationId) => {
  const response = await api.get(`${BILLING_CONFIGURATIONS_URL}/${billingConfigurationId}`);
  const config = unwrapData(response);
  const normalized = normalizeBillingConfiguration(config);
  const detail = normalizeWizardDetail(config, normalized);
  const configId = detail.billingConfigurationId || normalized.billingConfigurationId || billingConfigurationId;

  if (detail.billingConfig?.billingType === "FIXED_PRICE" && configId) {
    try {
      const fixedPriceRecord = await getFixedPriceByBillingConfiguration(configId);
      if (fixedPriceRecord) {
        detail.billingConfig.fixedPrice = {
          ...detail.billingConfig.fixedPrice,
          ...normalizeFixedPriceConfig(fixedPriceRecord),
        };
      }
    } catch (error) {
      console.warn("Unable to load fixed price configuration", error);
    }
  }

  const isMilestonePlanType =
    detail.billingConfig?.billingType === "MILESTONE_PLAN" ||
    detail.billingConfig?.billingType === "MILESTONE" ||
    detail.billingConfig?.billingType === "MILESTONE_BASED" ||
    String(detail.billingConfig?.billingTypeName || "").toUpperCase().includes("MILESTONE");

  if (isMilestonePlanType && configId) {
    try {
      const milestonePlanRecord = await getMilestonePlanByBillingConfiguration(configId);
      if (milestonePlanRecord) {
        const normalizedPlan = normalizeMilestonePlanConfig(milestonePlanRecord);
        detail.billingConfig.milestonePlan = {
          ...detail.billingConfig.milestonePlan,
          ...normalizedPlan,
          totalContractValue: firstPresent(
            normalizedPlan.totalContractValue,
            detail.billingConfig.milestonePlan?.totalContractValue,
            detail.projectInfo?.projectBudget,
          ) ?? "",
        };
      }
    } catch (error) {
      console.warn("Unable to load milestone plan configuration", error);
    }
  }

  // Resolve the canonical project master data for the saved projectId —
  // never inferred from the client object. See resolveConfigurationProject.
  detail.projectInfo = {
    ...detail.projectInfo,
    ...(await resolveConfigurationProject(detail.projectInfo)),
  };

  if (detail.billingConfig?.billingType === "RECURRING" && configId) {
    try {
      const recurringRecord = await getBillingRecurringByBillingConfigurationId(configId);
      if (recurringRecord) {
        const normalizedRecurring = normalizeRecurringConfig(recurringRecord);
        detail.billingConfig.recurring = {
          ...detail.billingConfig.recurring,
          ...normalizedRecurring,
        };
        // billingContext/productName/productDescription live on the Recurring
        // sub-record (see buildRecurringRequestPayload), but ProjectStep (and
        // the parent BillingConfigurationRequestDto) key off projectInfo — so
        // a PRODUCT_SERVICE configuration must mirror them back onto
        // projectInfo here, otherwise re-opening it for edit would show empty
        // project fields with no indication of why (see ProjectStep).
        detail.projectInfo = {
          ...detail.projectInfo,
          billingContext: normalizedRecurring.billingContext,
          productName: normalizedRecurring.productName,
          productDescription: normalizedRecurring.productDescription,
        };
      }
    } catch (error) {
      // Not "no recurring details" (a 404 returns null above): the lookup itself failed, so the view must
      // not claim the details are missing.
      detail.billingConfig.recurringLoadFailed = true;
      console.warn("Unable to load recurring billing configuration", error);
    }
  }

  if (["STANDARD", "ROLE_BASED"].includes(detail.billingConfig?.pricingModel) && configId) {
    const rateCards = await getTmRateCardsByBillingConfiguration(configId);
    const normalizedRateCards = rateCards.map(normalizeTmRateCard);

    if (detail.billingConfig.pricingModel === "STANDARD") {
      const standardRate = normalizedRateCards.find((card) => !card.roleName) || normalizedRateCards[0];
      if (standardRate) {
        let discountPeriods = asArray(standardRate.discountPeriods);
        if (discountPeriods.length === 0 && standardRate.rateCardId) {
          try {
            const apiDiscounts = await getTmRateDiscounts(standardRate.rateCardId);
            discountPeriods = asArray(apiDiscounts).map(normalizeTmRateDiscount);
          } catch (err) {
            console.warn("Unable to load discount periods for standard rate card", err);
          }
        }
        if (discountPeriods.length === 0 && standardRate.hasDiscount && (standardRate.discountValue || standardRate.discountStartDate)) {
          discountPeriods = [
            normalizeTmRateDiscount({
              periodName: "Standard Discount",
              discountType: standardRate.discountType,
              discountValue: standardRate.discountValue,
              effectiveFrom: standardRate.discountStartDate,
              effectiveTo: standardRate.discountEndDate,
              notes: standardRate.remarks,
              includeInInvoice: standardRate.includeInInvoice !== false,
              baseRate: standardRate.rate,
              netRate: standardRate.discountedRate,
            }),
          ];
        }

        detail.billingConfig.timeAndMaterial = {
          ...(detail.billingConfig.timeAndMaterial || {}),
          rate: standardRate.rate,
          ratePeriod: standardRate.ratePeriod,
          effectiveFrom: standardRate.effectiveFrom,
          effectiveTo: standardRate.effectiveTo,
          rateCardId: standardRate.rateCardId,
          remarks: standardRate.remarks,
          hasDiscount: standardRate.hasDiscount || discountPeriods.length > 0,
          discountType: standardRate.discountType,
          discountValue: standardRate.discountValue,
          discountedRate: standardRate.discountedRate,
          discountStartDate: standardRate.discountStartDate,
          discountEndDate: standardRate.discountEndDate,
          includeInInvoice: standardRate.includeInInvoice !== false,
          discountPeriods,
          roles: [],
        };
      }
    } else {
      const roleCards = normalizedRateCards.filter((card) => card.roleName);
      const rolesWithDiscounts = await Promise.all(
        roleCards.map(async (roleCard) => {
          let discountPeriods = asArray(roleCard.discountPeriods);
          if (discountPeriods.length === 0 && roleCard.rateCardId) {
            try {
              const apiDiscounts = await getTmRateDiscounts(roleCard.rateCardId);
              discountPeriods = asArray(apiDiscounts).map(normalizeTmRateDiscount);
            } catch (err) {
              console.warn("Unable to load discount periods for role rate card", roleCard.roleName, err);
            }
          }
          if (discountPeriods.length === 0 && roleCard.hasDiscount && (roleCard.discountValue || roleCard.discountStartDate)) {
            discountPeriods = [
              normalizeTmRateDiscount({
                periodName: `${roleCard.roleName} Discount`,
                discountType: roleCard.discountType,
                discountValue: roleCard.discountValue,
                effectiveFrom: roleCard.discountStartDate,
                effectiveTo: roleCard.discountEndDate,
                notes: roleCard.remarks,
                includeInInvoice: roleCard.includeInInvoice !== false,
                baseRate: roleCard.rate,
                netRate: roleCard.discountedRate,
              }),
            ];
          }
          return {
            ...roleCard,
            includeBaseRateInInvoice: roleCard.includeBaseRateInInvoice !== undefined ? roleCard.includeBaseRateInInvoice !== false : (roleCard.includeInInvoice !== false),
            discountPeriods,
          };
        })
      );
      detail.billingConfig.timeAndMaterial = {
        ...(detail.billingConfig.timeAndMaterial || {}),
        roles: rolesWithDiscounts,
      };
    }
  }

  return {
    summary: normalized,
    detail,
  };
};

export const getApprovedConfigurationByProject = async (projectId) => {
  const response = await api.get(`${BILLING_CONFIGURATIONS_URL}/project/${projectId}`);
  return normalizeBillingConfiguration(unwrapData(response));
};

// Creating the parent Billing Configuration always goes through the /draft
// endpoint — the backend only ever creates configurations in Draft status.
// Updating an existing one splits by intent: a Save Draft is a PUT to
// /api/billing-configurations/{id}/draft (see updateBillingConfigurationDraft),
// while persisting a non-draft record's own fields is a PUT to
// /api/billing-configurations/{id} (see updateBillingConfiguration) — never a
// second POST. Neither of these ever changes approvalStatus — see
// submitBillingConfigurationForApproval below for the DRAFT -> PENDING_APPROVAL
// transition, which is the only thing that does.
export const createBillingConfiguration = async (payload) => {
  // [2] Immediately before POST /api/billing-configurations/draft.
  console.log("[billingConfigurationService] POST .../draft payload:", payload);
  const response = await api.post(`${BILLING_CONFIGURATIONS_URL}/draft`, payload);
  // [3] Complete draft API response.
  console.log("[billingConfigurationService] POST .../draft response:", response?.data);
  return unwrapData(response);
};

export const updateBillingConfiguration = async (billingConfigurationId, payload) => {
  const response = await api.put(`${BILLING_CONFIGURATIONS_URL}/${billingConfigurationId}`, payload);
  return unwrapData(response);
};

// Used to persist a Save Draft update on an existing billing configuration —
// persisting a non-draft record's own fields still goes through
// updateBillingConfiguration's plain PUT (see saveBillingConfiguration/
// saveBillingConfigurationRecord).
export const updateBillingConfigurationDraft = async (billingConfigurationId, payload) => {
  const response = await api.put(`${BILLING_CONFIGURATIONS_URL}/${billingConfigurationId}/draft`, payload);
  return unwrapData(response);
};

// PUT /api/billing-configurations/{id}/submit — the only action that moves a
// configuration from DRAFT to PENDING_APPROVAL. This is the Maker's "Submit
// for Approval" step; it never activates anything and never touches
// billingStatus. Approve/Reject (PENDING_APPROVAL -> APPROVED/REJECTED) are
// Finance Manager (Checker) actions and live in billingApprovalService.js —
// this Maker-side service must never call /approve, /reject, or the removed
// /activate endpoint.
export const submitBillingConfigurationForApproval = async (billingConfigurationId) => {
  const id = extractBillingConfigurationId(billingConfigurationId);
  if (!id) {
    return Promise.reject(new Error("Missing billingConfigurationId — unable to resolve an id from the provided value."));
  }

  const response = await api.put(`${BILLING_CONFIGURATIONS_URL}/${id}/submit`);
  return unwrapData(response);
};

export const rejectBillingConfiguration = async (billingConfigurationId, rejectionReason) => {
  const response = await api.put(`${BILLING_CONFIGURATIONS_URL}/${billingConfigurationId}/reject`, {
    rejectionReason,
  });
  return unwrapData(response);
};

// Deactivation is date-independent — it does not delete the record or touch
// approvalStatus, it just forces billingStatus back to INACTIVE (e.g. to stop
// billing on a still-approved, still-in-effective-period configuration).
export const deactivateBillingConfiguration = async (billingConfigurationId) => {
  const response = await api.patch(`${BILLING_CONFIGURATIONS_URL}/${billingConfigurationId}/deactivate`);
  return unwrapData(response);
};

export const deleteBillingConfiguration = async (billingConfigurationId) => {
  const response = await api.delete(`${BILLING_CONFIGURATIONS_URL}/${billingConfigurationId}`);
  return unwrapData(response);
};

export const getBillingConfigurationClients = async () => {
  const response = await api.get(`${BILLING_CONFIGURATIONS_URL}/clients`);
  return asArray(unwrapData(response)).map(normalizeClient);
};

export { getActiveBillingTypes, normalizeBillingType } from "./billingTypeService";
export { getActiveBillingFrequencies, normalizeBillingFrequency };
export { getActivePaymentTerms, normalizePaymentTerm };
export { getActiveTaxRegions, normalizeTaxRegion };

// A billing configuration only gets a recurring configuration record once one
// has been saved — selecting Recurring on a brand-new (or not-yet-saved)
// configuration means the backend has nothing to return yet, and answers with
// a 404 / "Recurring Configuration not found" rather than an empty body. That
// is an expected "nothing saved yet" signal, not a real failure, so callers
// must treat it as such (return null/[] silently) instead of surfacing it as
// an error toast and blocking the UI.
const isRecurringNotFoundError = (error) => {
  if (error?.response?.status === 404) return true;
  const message = String(
    error?.response?.data?.message || error?.response?.data?.detail || error?.response?.data?.error || "",
  );
  return /not found/i.test(message);
};

export const getBillingRecurringById = async (recurringConfigurationId) => {
  if (!recurringConfigurationId) return null;
  try {
    const response = await api.get(`${BILLING_RECURRING_URL}/${recurringConfigurationId}`);
    return unwrapData(response);
  } catch (error) {
    if (isRecurringNotFoundError(error)) return null;
    throw error;
  }
};

// GET .../billing-configuration/{billingConfigurationId} returns a list
// ("success": true, "data": [...]) even though only one recurring record is
// ever expected per billing configuration — same shape as
// getFixedPriceByBillingConfiguration above. Assuming a single-object
// response here silently discarded every array reply as an empty-looking
// record (normalizeRecurringConfig read undefined off the array itself),
// which is why Continue Draft never prefilled contract value/source or dates.
export const getBillingRecurringByBillingConfigurationId = async (billingConfigurationId) => {
  if (!billingConfigurationId) return null;
  try {
    const response = await api.get(`${BILLING_RECURRING_URL}/billing-configuration/${billingConfigurationId}`);
    const payload = unwrapData(response);
    const records = asArray(payload);

    if (records.length > 0) return records[0];

    return payload && typeof payload === "object" && !Array.isArray(payload) ? payload : null;
  } catch (error) {
    if (isRecurringNotFoundError(error)) return null;
    throw error;
  }
};

export const createBillingRecurring = async (billingConfigurationId, payload) => {
  const response = await api.post(`${BILLING_RECURRING_URL}/${billingConfigurationId}`, payload);
  return unwrapData(response);
};

export const updateBillingRecurring = async (recurringConfigurationId, payload) => {
  const response = await api.put(`${BILLING_RECURRING_URL}/${recurringConfigurationId}`, payload);
  return unwrapData(response);
};

export const deleteBillingRecurring = async (recurringConfigurationId) => {
  if (!recurringConfigurationId) throw new Error("Missing recurringConfigurationId");
  const response = await api.delete(`${BILLING_RECURRING_URL}/${recurringConfigurationId}`);
  return unwrapData(response);
};

// POST /api/billing-recurring/{recurringConfigurationId}/renew — records a
// manual renewal of an existing Recurring configuration. renewalMode is
// SAME_AS_PREVIOUS (reuse the current amount/frequency, just extend the
// effective period) or CUSTOM (override amount/frequency/effective period).
// There is no automatic renewal — this is always a deliberate Maker action.
export const renewBillingRecurring = async (recurringConfigurationId, payload) => {
  if (!recurringConfigurationId) throw new Error("Missing recurringConfigurationId");
  const response = await api.post(`${BILLING_RECURRING_URL}/${recurringConfigurationId}/renew`, payload);
  return unwrapData(response);
};

// GET /api/billing-recurring/{recurringConfigurationId}/renewal-history —
// the audit trail of every renewal recorded against this configuration.
export const getBillingRecurringRenewalHistory = async (recurringConfigurationId) => {
  if (!recurringConfigurationId) return [];
  try {
    const response = await api.get(`${BILLING_RECURRING_URL}/${recurringConfigurationId}/renewal-history`);
    return asArray(unwrapData(response)).map(normalizeRenewalHistoryEntry);
  } catch (error) {
    if (isRecurringNotFoundError(error)) return [];
    throw error;
  }
};

// The backend-generated BillingSchedule is the sole source of truth for
// recurring billing periods and amounts — the frontend never computes these
// itself (see normalizeBillingSchedulePeriod below).
export const getBillingRecurringSchedule = async (recurringConfigurationId) => {
  if (!recurringConfigurationId) return [];
  try {
    const response = await api.get(`${BILLING_RECURRING_URL}/${recurringConfigurationId}/schedule`);
    return asArray(unwrapData(response)).map(normalizeBillingSchedulePeriod);
  } catch (error) {
    if (isRecurringNotFoundError(error)) return [];
    throw error;
  }
};

export const getBillingRecurringScheduleByBillingConfigurationId = async (billingConfigurationId) => {
  if (!billingConfigurationId) return [];
  try {
    const response = await api.get(
      `${BILLING_RECURRING_URL}/billing-configuration/${billingConfigurationId}/schedule`,
    );
    return asArray(unwrapData(response)).map(normalizeBillingSchedulePeriod);
  } catch (error) {
    if (isRecurringNotFoundError(error)) return [];
    throw error;
  }
};

// Maps a BillingSchedule API record onto the shape the "Billing Schedule
// (Preview)" table renders — a straight relabeling, nothing computed.
export const normalizeBillingSchedulePeriod = (record = {}) => ({
  periodNumber: firstPresent(record.periodNumber, record.index) ?? "",
  periodStartDate: toLocalDateString(firstPresent(record.periodStartDate, record.startDate)) || "",
  periodEndDate: toLocalDateString(firstPresent(record.periodEndDate, record.endDate)) || "",
  billingAmount: firstPresent(record.billingAmount, record.amount) ?? "",
  scheduleType: record.scheduleType || "",
  isPartialPeriod: Boolean(firstPresent(record.isPartialPeriod, record.partialPeriod, false)),
  periodStatus: record.periodStatus || "",
  isInvoiced: Boolean(firstPresent(record.isInvoiced, record.invoiced, false)),
  invoiceDate: toLocalDateString(record.invoiceDate) || "",
  remarks: record.remarks || "",
});

export const previewBillingSchedule = async (payload) => {
  const response = await api.post(`${BILLING_CONFIGURATIONS_URL}/preview-schedule`, payload);
  return asArray(unwrapData(response)).map(normalizeBillingSchedulePeriod);
};

// Maps a BillingRecurringConfiguration API record (GET /api/billing-recurring/...)
// onto the wizard's internal Recurring Billing form-state shape (mirrors
// normalizeFixedPriceConfig above).
//
// Field names mirror the backend's RecurringBillingRequestDto exactly
// (recurringConfigurationId/recurringStartDate/recurringEndDate) — the legacy
// subscriptionConfigurationId/subscriptionStartDate/subscriptionEndDate names
// are kept only as a fallback in case a record hasn't been migrated yet.
//
// contractValue now holds the TOTAL recurring budget (never a per-occurrence
// amount) — see buildRecurringRequestPayload. billingContext/productName/
// productDescription and the renewal fields are read back here (never
// dropped) so editing an existing configuration always reflects what was
// actually saved.
export const normalizeRecurringConfig = (record = {}) => ({
  recurringConfigurationId:
    firstPresent(record.recurringConfigurationId, record.subscriptionConfigurationId, record.id) || null,
  billingContext: record.billingContext || "PROJECT",
  productName: record.productName || "",
  productDescription: record.productDescription || "",
  contractValueSource: fromApiContractValueSource(record.contractValueSource),
  contractValue: firstPresent(record.contractValue, record.pmsProjectBudget) ?? "",
  pmsProjectBudget: firstPresent(record.pmsProjectBudget) ?? "",
  recurringStartDate:
    toLocalDateString(firstPresent(record.recurringStartDate, record.subscriptionStartDate, record.startDate)) || "",
  recurringEndDate:
    toLocalDateString(firstPresent(record.recurringEndDate, record.subscriptionEndDate, record.endDate)) || "",
  remarks: record.remarks || "",
  renewalType: record.renewalType || "",
  renewalMode: firstPresent(
    record.renewalMode,
    record.renewalDurationType === "SAME_DURATION" && record.renewalPricingType === "SAME_PRICE"
      ? "SAME_AS_PREVIOUS"
      : record.renewalDurationType || record.renewalPricingType
      ? "CUSTOM"
      : null,
  ) || "",
  renewalDurationType: record.renewalDurationType || "",
  renewalDurationValue: record.renewalDurationValue ?? "",
  renewalDurationUnit: record.renewalDurationUnit || "",
  renewalPricingType: record.renewalPricingType || "",
  renewalContractValue: record.renewalContractValue ?? "",
  renewalBillingFrequencyId: record.renewalBillingFrequencyId || "",
  renewalEffectiveFrom: toLocalDateString(record.renewalEffectiveFrom) || "",
});

// Normalizes one entry of GET /api/billing-recurring/{id}/renewal-history.
// Field names are a best-effort mapping (see renewBillingRecurring/
// getBillingRecurringRenewalHistory) — pending confirmation against the
// actual backend response shape.
export const normalizeRenewalHistoryEntry = (record = {}) => ({
  renewalId: firstPresent(record.renewalId, record.id) || null,
  renewalMode: record.renewalMode || (record.renewalDurationType === "CUSTOM" ? "CUSTOM" : "SAME_AS_PREVIOUS"),
  previousEffectiveFrom: toLocalDateString(firstPresent(record.previousEffectiveFrom, record.previousRecurringStartDate)) || "",
  previousEffectiveTo: toLocalDateString(firstPresent(record.previousEffectiveTo, record.previousRecurringEndDate)) || "",
  newEffectiveFrom: toLocalDateString(firstPresent(record.newEffectiveFrom, record.recurringStartDate, record.effectiveFrom)) || "",
  newEffectiveTo: toLocalDateString(firstPresent(record.newEffectiveTo, record.recurringEndDate, record.effectiveTo)) || "",
  contractValue: firstPresent(record.contractValue, record.renewalContractValue) ?? "",
  billingFrequencyName: record.billingFrequencyName || record.renewalBillingFrequencyName || "",
  remarks: record.remarks || "",
  renewedAt: firstPresent(record.renewedAt, record.createdAt) || "",
  renewedBy: record.renewedBy || record.createdBy || "",
});

export const getBillingConfigurationProjectsByClient = async (clientId) => {
  const response = await api.get(`${BILLING_CONFIGURATIONS_URL}/projects/${clientId}`);
  return asArray(unwrapData(response)).map(normalizeProject);
};

// Returns only the projects eligible for a NEW billing configuration for this
// client — the backend already excludes projects that are Draft, Pending
// Approval, or Active (Approved + billingStatus ACTIVE), and includes
// Rejected/Expired/never-configured projects. The frontend must not
// re-implement or layer any of that eligibility logic on top of this list.
export const getAvailableProjectsForBillingConfiguration = async (clientId) => {
  if (!clientId) return [];
  const response = await api.get(`${BILLING_CONFIGURATIONS_URL}/available-projects`, {
    params: { clientId },
  });
  return asArray(unwrapData(response)).map(normalizeProject);
};

// --- Time & Material Rate Card APIs ---
export const getTmRateCardsByBillingConfiguration = async (billingConfigurationId) => {
  if (!billingConfigurationId) return [];
  const response = await api.get(`${TM_RATE_CARDS_URL}/${billingConfigurationId}/tm-rate-cards`);
  return asArray(unwrapData(response));
};

export const getTmRateCardById = async (rateCardId) => {
  if (!rateCardId) return null;
  const response = await api.get(`${TM_RATE_CARDS_URL}/tm-rate-cards/${rateCardId}`);
  return unwrapData(response);
};

export const createTmRateCard = async (billingConfigurationId, payload) => {
  if (!billingConfigurationId) throw new Error("Missing billingConfigurationId");
  const response = await api.post(`${TM_RATE_CARDS_URL}/${billingConfigurationId}/tm-rate-cards`, payload);
  return unwrapData(response);
};

export const updateTmRateCard = async (rateCardId, payload) => {
  if (!rateCardId) throw new Error("Missing rateCardId");
  const response = await api.put(`${TM_RATE_CARDS_URL}/tm-rate-cards/${rateCardId}`, payload);
  return unwrapData(response);
};

export const saveTmRateCard = async (billingConfigurationId, payload) => {
  if (!billingConfigurationId) throw new Error("Missing billingConfigurationId");
  const response = await api.post(`${TM_RATE_CARDS_URL}/${billingConfigurationId}/tm-rate-cards/save`, payload);
  return unwrapData(response);
};

export const deleteTmRateCard = async (rateCardId) => {
  if (!rateCardId) throw new Error("Missing rateCardId");
  const response = await api.delete(`${TM_RATE_CARDS_URL}/tm-rate-cards/${rateCardId}`);
  return unwrapData(response);
};

// --- Time & Material Rate Discount APIs ---
const TM_RATE_DISCOUNTS_URL = `${TM_RATE_CARDS_URL}/tm-rate-discounts`;

export const getTmRateDiscounts = async (rateCardId) => {
  if (!rateCardId) return [];
  const response = await api.get(`${TM_RATE_CARDS_URL}/tm-rate-cards/${rateCardId}/discounts`);
  return asArray(unwrapData(response));
};

export const getTmRateDiscountById = async (discountId) => {
  if (!discountId) return null;
  const response = await api.get(`${TM_RATE_DISCOUNTS_URL}/${discountId}`);
  return unwrapData(response);
};

export const createTmRateDiscount = async (rateCardId, payload) => {
  if (!rateCardId) throw new Error("Missing rateCardId");
  const response = await api.post(`${TM_RATE_CARDS_URL}/tm-rate-cards/${rateCardId}/discounts`, payload);
  return unwrapData(response);
};

export const updateTmRateDiscount = async (discountId, payload) => {
  if (!discountId) throw new Error("Missing discountId");
  const response = await api.put(`${TM_RATE_DISCOUNTS_URL}/${discountId}`, payload);
  return unwrapData(response);
};

export const deleteTmRateDiscount = async (discountId) => {
  if (!discountId) throw new Error("Missing discountId");
  const response = await api.delete(`${TM_RATE_DISCOUNTS_URL}/${discountId}`);
  return unwrapData(response);
};

export class PartialDiscountSyncError extends Error {
  constructor(message, { roleName, periodName, periodIndex, cause, savedPeriods, rateCardId }) {
    super(message);
    this.name = "PartialDiscountSyncError";
    this.roleName = roleName;
    this.periodName = periodName;
    this.periodIndex = periodIndex;
    this.cause = cause;
    this.savedPeriods = savedPeriods || [];
    this.rateCardId = rateCardId;
  }
}

export const syncStandardRateDiscounts = async (rateCardId, discountPeriods = [], currencyCode, meta = {}) => {
  if (!rateCardId) return [];
  const roleName = meta.roleName || meta.role || "";
  let existingDiscounts = [];
  try {
    existingDiscounts = (await getTmRateDiscounts(rateCardId)).map(normalizeTmRateDiscount);
  } catch (err) {
    console.warn("Unable to fetch existing discount periods", err);
    existingDiscounts = [];
  }

  const touchedIds = new Set();
  const savedPeriods = [];
  const periodsArray = asArray(discountPeriods);

  for (let idx = 0; idx < periodsArray.length; idx++) {
    const period = periodsArray[idx];
    const payload = buildTmRateDiscountRequestPayload(period, currencyCode);
    const existing = period.discountId
      ? existingDiscounts.find((d) => String(d.discountId) === String(period.discountId))
      : null;

    let saved = null;
    try {
      if (existing?.discountId) {
        saved = await updateTmRateDiscount(existing.discountId, payload);
        touchedIds.add(String(existing.discountId));
      } else {
        saved = await createTmRateDiscount(rateCardId, payload);
        const newId = saved?.discountId || saved?.id;
        if (newId) touchedIds.add(String(newId));
      }
    } catch (saveErr) {
      const pName = period.periodName || `Period ${idx + 1}`;
      const msg = roleName
        ? `Role "${roleName}": Failed to save discount period "${pName}".`
        : `Failed to save discount period "${pName}".`;
      throw new PartialDiscountSyncError(msg, {
        roleName,
        periodName: pName,
        periodIndex: idx,
        cause: saveErr,
        savedPeriods,
        rateCardId,
      });
    }

    if (saved) {
      const normalized = normalizeTmRateDiscount(saved);
      if (period._uid) normalized._uid = period._uid;
      savedPeriods.push(normalized);
    }
  }

  const incomingIds = new Set(periodsArray.map((p) => p.discountId).filter(Boolean));
  for (const existing of existingDiscounts) {
    if (existing.discountId && !touchedIds.has(String(existing.discountId)) && !incomingIds.has(String(existing.discountId))) {
      try {
        await deleteTmRateDiscount(existing.discountId);
      } catch (err) {
        console.warn("Unable to delete removed discount period", existing.discountId, err);
      }
    }
  }

  return savedPeriods;
};

export const syncRateCardDiscounts = syncStandardRateDiscounts;


// --- Fixed Price Configuration APIs ---
// GET .../{billingConfigurationId}/fixed-price returns a list ("Fixed Price
// configurations fetched successfully.", data: [...]) even though only one
// active record is ever expected per billing configuration — a single-object
// response was assumed here, so every array reply was discarded as null. That
// silently hid the existing fixedPriceConfigurationId from callers (the wizard's
// edit-draft load and the Fixed Price form's own fetch), which made Save fall
// back to creating a duplicate record and made View Details show nothing.
export const getFixedPriceByBillingConfiguration = async (billingConfigurationId) => {
  if (!billingConfigurationId) return null;
  const response = await api.get(`${BILLING_FIXED_PRICE_URL}/${billingConfigurationId}/fixed-price`);
  const payload = unwrapData(response);
  const records = asArray(payload);

  if (records.length > 0) {
    return records.find((record) => record?.isActive !== false) || records[0];
  }

  return payload && typeof payload === "object" && !Array.isArray(payload) ? payload : null;
};

export const getFixedPriceById = async (fixedPriceConfigurationId) => {
  if (!fixedPriceConfigurationId) return null;
  const response = await api.get(`${BILLING_FIXED_PRICE_URL}/fixed-price/${fixedPriceConfigurationId}`);
  return unwrapData(response);
};

export const createFixedPriceConfiguration = async (billingConfigurationId, payload) => {
  if (!billingConfigurationId) throw new Error("Missing billingConfigurationId");
  // [7] Immediately before POST /api/billing-fixed-price/{billingConfigurationId}/fixed-price.
  console.log("[billingConfigurationService] POST .../fixed-price:", billingConfigurationId, payload);
  const response = await api.post(`${BILLING_FIXED_PRICE_URL}/${billingConfigurationId}/fixed-price`, payload);
  return unwrapData(response);
};

export const updateFixedPriceConfiguration = async (fixedPriceConfigurationId, payload) => {
  if (!fixedPriceConfigurationId) throw new Error("Missing fixedPriceConfigurationId");
  const response = await api.put(`${BILLING_FIXED_PRICE_URL}/fixed-price/${fixedPriceConfigurationId}`, payload);
  return unwrapData(response);
};

export const deleteFixedPriceConfiguration = async (fixedPriceConfigurationId) => {
  if (!fixedPriceConfigurationId) throw new Error("Missing fixedPriceConfigurationId");
  const response = await api.delete(`${BILLING_FIXED_PRICE_URL}/fixed-price/${fixedPriceConfigurationId}`);
  return unwrapData(response);
};

export const isMilestonePlanNotFoundError = (error) => {
  if (!error) return false;
  if (error.response?.status === 404) return true;
  const rawMsg =
    error.response?.data?.message ||
    error.response?.data?.detail ||
    error.response?.data?.error ||
    (typeof error.response?.data === "string" ? error.response.data : "") ||
    error.message ||
    "";
  const normalized = String(rawMsg).toLowerCase();
  return (
    normalized.includes("milestone plan configuration not found") ||
    normalized.includes("not found for this billing configuration")
  );
};

// --- Milestone Plan Configuration APIs (BillingMilestonePlanRequestDto/ResponseDto) ---
// Supports PaymentStructure FULL_PAYMENT / INSTALLMENTS / MILESTONES (entries linked to
// PMS milestones through pmsMilestoneId). Mirrors the Fixed Price API shape above: GET-by-billing-config
// returns a list even though only one active record is ever expected per configuration.
export const getMilestonePlanByBillingConfiguration = async (billingConfigurationId) => {
  if (!billingConfigurationId) return null;
  try {
    const response = await api.get(`${BILLING_MILESTONE_PLAN_URL}/${billingConfigurationId}/milestone-plan`);
    const payload = unwrapData(response);
    const records = asArray(payload);

    if (records.length > 0) {
      return records.find((record) => record?.isActive !== false) || records[0];
    }

    return payload && typeof payload === "object" && !Array.isArray(payload) ? payload : null;
  } catch (error) {
    if (isMilestonePlanNotFoundError(error)) {
      return null;
    }
    throw error;
  }
};

export const getMilestonePlanById = async (milestonePlanId) => {
  if (!milestonePlanId) return null;
  try {
    const response = await api.get(`${BILLING_MILESTONE_PLAN_URL}/milestone-plan/${milestonePlanId}`);
    return unwrapData(response);
  } catch (error) {
    if (isMilestonePlanNotFoundError(error)) {
      return null;
    }
    throw error;
  }
};

export const createMilestonePlanConfiguration = async (billingConfigurationId, payload) => {
  if (!billingConfigurationId) throw new Error("Missing billingConfigurationId");
  const response = await api.post(`${BILLING_MILESTONE_PLAN_URL}/${billingConfigurationId}/milestone-plan`, payload);
  return unwrapData(response);
};

export const updateMilestonePlanConfiguration = async (milestonePlanId, payload) => {
  if (!milestonePlanId) throw new Error("Missing milestonePlanId");
  const response = await api.put(`${BILLING_MILESTONE_PLAN_URL}/milestone-plan/${milestonePlanId}`, payload);
  return unwrapData(response);
};

export const deleteMilestonePlanConfiguration = async (milestonePlanId) => {
  if (!milestonePlanId) throw new Error("Missing milestonePlanId");
  try {
    const response = await api.delete(`${BILLING_MILESTONE_PLAN_URL}/milestone-plan/${milestonePlanId}`);
    return unwrapData(response);
  } catch (error) {
    if (isMilestonePlanNotFoundError(error)) {
      return null;
    }
    throw error;
  }
};

const toPmsMilestoneIdOrNull = (value) => {
  if (value === null || value === undefined || value === "") return null;
  const numeric = Number(value);
  return Number.isSafeInteger(numeric) && numeric > 0 ? numeric : null;
};

export const normalizeMilestonePaymentEntry = (entry = {}) => ({
  paymentEntryId: firstPresent(entry.paymentEntryId, entry.billingPaymentEntryId, entry.id) || null,
  sequence: entry.sequence ?? null,
  percentage: entry.percentage ?? "",
  amount: entry.amount ?? "",
  billingDate: toLocalDateString(firstPresent(entry.billingDate, entry.paymentDate, entry.date)) || "",
  remarks: entry.remarks || "",
  // PMS milestone this entry bills (MILESTONES plans only; null otherwise). Always
  // a number, never a string/mock id, so it survives edit, save and hydration.
  pmsMilestoneId: toPmsMilestoneIdOrNull(entry.pmsMilestoneId),
  // Backend-authoritative state of this saved entry (MILESTONES plans). Only real booleans are kept: a missing or null
  // value stays undefined ("unknown"), it is never turned into false.
  frozen: typeof entry.frozen === "boolean" ? entry.frozen : undefined,
  invoiced: typeof entry.invoiced === "boolean" ? entry.invoiced : undefined,
  occurrenceStatus: entry.occurrenceStatus || undefined,
});

// BillingMilestonePlanResponseDto -> wizard's internal Milestone Plan form-state
// shape (mirrors normalizeFixedPriceConfig above).
export const normalizeMilestonePlanConfig = (record = {}) => {
  const rawEntries = firstPresent(
    record.entries,
    record.paymentEntries,
    record.milestonePlanEntries,
    record.installmentEntries,
    record.milestoneEntries,
  );
  const entries = Array.isArray(rawEntries)
    ? rawEntries.map(normalizeMilestonePaymentEntry)
    : [];

  return {
    milestonePlanId: firstPresent(record.milestonePlanId, record.billingMilestonePlanId, record.id) || null,
    totalContractValue:
      firstPresent(
        record.totalContractValue,
        record.contractValue,
        record.manualContractValue,
        record.totalAmount,
        record.amount,
        record.pmsProjectBudget,
        record.projectBudget,
      ) ?? "",
    paymentStructure:
      firstPresent(record.paymentStructure, record.structure, record.paymentPlan) ||
      (entries.length > 1 ? "INSTALLMENTS" : "FULL_PAYMENT"),
    entries,
    remarks: record.remarks || "",
    previouslyBilledAmount:
      firstPresent(
        record.previouslyBilledAmount,
        record.priorBilledAmount,
        record.billedAmount,
        record.totalBilledAmount,
      ) ?? null,
    remainingContractBalance:
      firstPresent(
        record.remainingContractBalance,
        record.remainingBalance,
        record.remainingContractValue,
      ) ?? null,
  };
};

// Builds the POST/PUT /api/billing-milestone-plan request body
// (BillingMilestonePlanRequestDto). Each entry's "amount" is dropped — that field
// doesn't exist on BillingPaymentEntryRequestDto, the backend alone calculates and
// persists it. Sequence is always re-derived from row order (1-indexed), never
// trusted from stale form state, so reordering/removing installments can never
// leave a gap or duplicate.
// For paymentStructure MILESTONES every entry also carries its numeric
// pmsMilestoneId (the backend requires it there and rejects it for any other
// structure, so FULL_PAYMENT / INSTALLMENTS entries keep their exact old shape).
export const buildMilestonePlanRequestPayload = (milestonePlan = {}) => {
  const isMilestonesStructure = milestonePlan.paymentStructure === "MILESTONES";
  const cleanTotal =
    milestonePlan.totalContractValue === null ||
    milestonePlan.totalContractValue === undefined ||
    milestonePlan.totalContractValue === ""
      ? null
      : typeof milestonePlan.totalContractValue === "number"
      ? milestonePlan.totalContractValue
      : Number(String(milestonePlan.totalContractValue).replace(/,/g, "").trim());

  return {
    totalContractValue: cleanTotal !== null && !Number.isNaN(cleanTotal) ? cleanTotal : null,
    paymentStructure: milestonePlan.paymentStructure || null,
    entries: (milestonePlan.entries || []).map((entry, index) => {
      const cleanPercent =
        entry.percentage === null || entry.percentage === undefined || entry.percentage === ""
          ? null
          : typeof entry.percentage === "number"
          ? entry.percentage
          : Number(String(entry.percentage).replace(/,/g, "").trim());

      const payloadEntry = {
        sequence: typeof entry.sequence === "number" && entry.sequence > 0 ? entry.sequence : index + 1,
        percentage: cleanPercent !== null && !Number.isNaN(cleanPercent) ? cleanPercent : null,
        billingDate: toLocalDateString(firstPresent(entry.billingDate, entry.paymentDate, entry.date)) || null,
        remarks: entry.remarks || "",
      };
      if (entry.paymentEntryId) {
        payloadEntry.paymentEntryId = entry.paymentEntryId;
      }
      if (isMilestonesStructure) {
        // null (not dropped) when missing, so the backend reports "a PMS milestone must be selected".
        payloadEntry.pmsMilestoneId = toPmsMilestoneIdOrNull(entry.pmsMilestoneId);
      }
      return payloadEntry;
    }),
    remarks: milestonePlan.remarks || "",
  };
};

// Builds the POST/PUT /api/billing-recurring request body — field names match
// the backend's RecurringBillingRequestDto exactly (recurringName/
// recurringStartDate/recurringEndDate, not the legacy subscription* names).
//
// billingFrequencyId is a required field on RecurringBillingRequestDto itself
// (backend: "Billing Frequency is required for recurring billing.") — the
// caller must pass the UUID of the Billing Frequency Master record the user
// selected (Monthly/Quarterly/Half-Yearly/Annual/custom), never a hardcoded
// value. It is also separately required on the parent BillingConfiguration
// record (see REQUIRED_BILLING_CONFIGURATION_FIELDS), but that does not make
// it optional here — both records need it.
//
// The normal Recurring Billing flow has no subscription/renewal concept — it
// is fully described by contract value/source, billing frequency, and
// effective dates, so recurringName and every renewal field are sent as null
// (optional/unset) rather than a value nothing in the UI ever collects.
// Maps the renewal mode presented in the UI (SAME_AS_PREVIOUS / CUSTOM — see
// RECURRING_RENEWAL_MODE_OPTIONS) onto the backend's finer-grained
// RenewalDurationType/RenewalPricingType enums. There is no automatic
// renewal, so renewalType is always MANUAL once any renewal mode is chosen.
const RENEWAL_MODE_TO_API = {
  SAME_AS_PREVIOUS: { renewalType: "MANUAL", renewalDurationType: "SAME_DURATION", renewalPricingType: "SAME_PRICE" },
  CUSTOM: { renewalType: "MANUAL", renewalDurationType: "CUSTOM", renewalPricingType: "REVISED_PRICE" },
};

// contractValue is the TOTAL recurring budget for the effective period (never
// a per-occurrence amount, never split by the frontend). When
// contractValueSource is PMS_BUDGET the backend resolves the project budget
// itself, so contractValue is always sent as null in that case — the
// frontend only sends a numeric contractValue when the source is MANUAL.
export const buildRecurringRequestPayload = (recurring = {}, billingFrequencyId) => {
  const isProductService = recurring.billingContext === "PRODUCT_SERVICE";
  const renewalDefaults = RENEWAL_MODE_TO_API[recurring.renewalMode] || {};
  const apiContractValueSource = toApiContractValueSource(recurring.contractValueSource) || "MANUAL";

  return {
    // BillingContext/ProductName/ProductDescription are the Recurring-specific
    // fields added by the Billing Context redesign — a PROJECT-context
    // configuration never sends product fields.
    billingContext: recurring.billingContext || "PROJECT",
    productName: isProductService ? recurring.productName || null : null,
    productDescription: isProductService ? recurring.productDescription || null : null,
    contractValueSource: apiContractValueSource,
    contractValue:
      apiContractValueSource === "PMS_BUDGET"
        ? null
        : isBlank(recurring.contractValue)
        ? null
        : Number(recurring.contractValue),
    billingFrequencyId: billingFrequencyId || null,
    recurringName: null,
    recurringStartDate: toLocalDateString(recurring.recurringStartDate) || "",
    recurringEndDate: toLocalDateString(recurring.recurringEndDate) || "",
    renewalType: recurring.renewalMode ? renewalDefaults.renewalType : recurring.renewalType || null,
    renewalDurationType: recurring.renewalMode ? renewalDefaults.renewalDurationType : recurring.renewalDurationType || null,
    renewalDurationValue: isBlank(recurring.renewalDurationValue) ? null : Number(recurring.renewalDurationValue),
    renewalDurationUnit: recurring.renewalDurationUnit || null,
    renewalPricingType: recurring.renewalMode ? renewalDefaults.renewalPricingType : recurring.renewalPricingType || null,
    renewalContractValue: isBlank(recurring.renewalContractValue) ? null : Number(recurring.renewalContractValue),
    renewalBillingFrequencyId: recurring.renewalBillingFrequencyId || null,
    renewalEffectiveFrom: recurring.renewalEffectiveFrom ? toLocalDateString(recurring.renewalEffectiveFrom) : null,
    remarks: recurring.remarks || "",
  };
};

const buildFixedPriceRequestPayload = (fixedPrice = {}) => ({
  // The backend field is "contractValue", not "totalContractValue" (that's only the
  // internal wizard state/form field name) — sending the wrong key left the backend
  // reading contractValue as null and rejecting with "Contract Value is required."
  contractValue: isBlank(fixedPrice.totalContractValue) ? null : Number(fixedPrice.totalContractValue),
  // contractValueSource is an optional enum — map the UI's "PMS"/"MANUAL" to the
  // backend's PMS_BUDGET/MANUAL values, sending null (not "" and not "PMS") when unset.
  contractValueSource: toApiContractValueSource(fixedPrice.contractValueSource),
  // Backend field is "retentionPercentage" (RetentionPercentDto), not
  // "retentionPercent" — that's only the internal form/state field name.
  retentionPercentage: isBlank(fixedPrice.retentionPercent) ? null : Number(fixedPrice.retentionPercent),
  advanceReceived: isBlank(fixedPrice.advanceReceived) ? null : Number(fixedPrice.advanceReceived),
  effectiveFrom: toLocalDateString(fixedPrice.effectiveFrom) || "",
  effectiveTo: toLocalDateString(fixedPrice.effectiveTo) || "",
  remarks: fixedPrice.remarks || "",
});

const REQUIRED_BILLING_CONFIGURATION_FIELDS = [
  "clientId",
  "projectId",
  "billingTypeId",
  "billingFrequencyId",
  "paymentTermId",
  "currency",
  "invoiceGenerationType",
  "pricingModel",
  "expenseBillingEligible",
  "effectiveFrom",
];

const isBlank = (value) => value === null || value === undefined || value === "";

const MONTH_INDEX_BY_SHORT_NAME = {
  jan: 0,
  feb: 1,
  mar: 2,
  apr: 3,
  may: 4,
  jun: 5,
  jul: 6,
  aug: 7,
  sep: 8,
  oct: 9,
  nov: 10,
  dec: 11,
};

const toLocalDateString = (value) => {
  if (!value) return "";
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return "";
    const year = value.getFullYear();
    const month = String(value.getMonth() + 1).padStart(2, "0");
    const day = String(value.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
  }

  // Jackson serializes java.time.LocalDate/LocalDateTime as a plain
  // [year, month, day, ...] array rather than an ISO string unless
  // WRITE_DATES_AS_TIMESTAMPS is disabled — seen live on effectiveFrom/
  // effectiveTo and recurringStartDate/recurringEndDate. Java's month here
  // is already 1-indexed, so it's used as-is (unlike JS Date.getMonth()).
  if (Array.isArray(value)) {
    const [year, month, day] = value;
    if (!year || !month || !day) return "";
    return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  }

  const rawValue = String(value).trim();
  if (!rawValue) return "";

  if (rawValue.includes(",")) {
    const parts = rawValue.split(",").map((p) => parseInt(p.trim(), 10)).filter((p) => !isNaN(p));
    if (parts.length >= 3) {
      const [year, month, day] = parts;
      return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    }
  }

  const isoMatch = rawValue.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (isoMatch) return `${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}`;

  const displayMatch = rawValue.match(/^(\d{1,2})[-\s/]([A-Za-z]{3,})[-\s/](\d{4})$/);
  if (displayMatch) {
    const [, dayPart, monthPart, yearPart] = displayMatch;
    const monthIndex = MONTH_INDEX_BY_SHORT_NAME[monthPart.slice(0, 3).toLowerCase()];
    if (monthIndex !== undefined) {
      return `${yearPart}-${String(monthIndex + 1).padStart(2, "0")}-${String(Number(dayPart)).padStart(2, "0")}`;
    }
  }

  const parsed = new Date(rawValue);
  if (Number.isNaN(parsed.getTime())) return "";

  const year = parsed.getFullYear();
  const month = String(parsed.getMonth() + 1).padStart(2, "0");
  const day = String(parsed.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

const normalizeCurrencyCode = (...values) => {
  for (const value of values) {
    if (!value) continue;

    const code =
      typeof value === "object"
        ? value.projectBudgetCurrency || value.currencyCode || value.currency_code || value.code || value.value
        : value;
    const normalized = String(code || "").trim().toUpperCase();
    if (normalized) return normalized;
  }

  return "";
};

// Builds the plain BillingConfigurationRequestDto body — no status-transition
// fields belong here. Draft creation, Save Draft, the final "Create Billing
// Setup" save, TM rate-card saves, and Fixed Price saves all call this
// identically; the DRAFT -> PENDING_APPROVAL transition is a separate call to
// submitBillingConfigurationForApproval (PUT .../submit), never a flag on this
// payload.
export const buildBillingConfigurationRequestPayload = (wizardPayload = {}) => {
  const projectInfo = wizardPayload.projectInfo || {};
  const billingConfig = wizardPayload.billingConfig || {};
  const controls = wizardPayload.controls || {};
  const currency = normalizeCurrencyCode(
    projectInfo.projectBudgetCurrency,
    projectInfo.currency,
    billingConfig.currency,
    wizardPayload.currency,
  );
  // CurrencyMaster.currencyId is a UUID on the backend — this must be the real id
  // resolved against the currency master list (see NewConfigurationWizard's
  // currency-master effect, which stamps it onto projectInfo.currencyId), never a
  // fabricated number. If it isn't resolved yet, omit it rather than guess.
  const currencyId =
    wizardPayload.currencyId || projectInfo.currencyId || billingConfig.currencyId || null;

  // For RECURRING the recurring window IS the configuration's effective window —
  // the user only ever edits recurringStartDate/recurringEndDate (those are the
  // fields labelled "Effective From"/"Effective To" in the Recurring form), and
  // they are the same dates loadSchedulePreview sends to preview-schedule.
  // billingConfig.effectiveFrom/To are not touched by that form, so without this
  // the parent record keeps a stale window while the recurring child holds the
  // real one — and the backend rejects the parent PUT with "Effective To date
  // cannot be after Project End Date" for a window the user never set.
  const recurringConfig =
    (billingConfig.billingType || wizardPayload.billingType) === "RECURRING"
      ? billingConfig.recurring || {}
      : {};

  const effectiveFrom = toLocalDateString(
    recurringConfig.recurringStartDate ||
      billingConfig.effectiveFrom ||
      wizardPayload.effectiveFrom ||
      projectInfo.startDate,
  );
  const effectiveTo = toLocalDateString(
    recurringConfig.recurringEndDate ||
      billingConfig.effectiveTo ||
      wizardPayload.effectiveTo ||
      projectInfo.endDate,
  );

  // pricingModel on /api/billing-configurations maps to the backend PricingModel
  // enum (STANDARD / ROLE_BASED), which is only meaningful for Time & Material
  // billing. Fixed Price (and every other billing type) must never send it —
  // Recurring's own mode is a separate concept (recurringMode) submitted to the
  // billing-recurring endpoint via buildRecurringRequestPayload, not this field.
  const billingType = billingConfig.billingType || wizardPayload.billingType || "";
  const pricingModel =
    billingType === "TIME_MATERIAL"
      ? billingConfig.billingMode || billingConfig.pricingModel || wizardPayload.pricingModel || ""
      : "";

  // BillingContext is only ever PRODUCT_SERVICE for a standalone Recurring
  // configuration (see ProjectStep) — in that case there is no project at
  // all, so projectId/projectCode must never be sent, even if a stale value
  // is still sitting in wizard state from a previous PROJECT-context choice.
  const billingContext = projectInfo.billingContext || wizardPayload.billingContext || "PROJECT";
  const isProductService = billingContext === "PRODUCT_SERVICE";

  const requestPayload = {
    clientId: projectInfo.clientId || wizardPayload.clientId || "",
    projectId: isProductService ? null : projectInfo.projectId || wizardPayload.projectId || "",
    projectCode: isProductService ? null : projectInfo.projectCode || wizardPayload.projectCode || "",
    billingTypeId: billingConfig.billingTypeId || wizardPayload.billingTypeId || "",
    billingFrequencyId: billingConfig.billingFrequencyId || wizardPayload.billingFrequencyId || "",
    paymentTermId: controls.paymentTermId || wizardPayload.paymentTermId || "",
    currency,
    currencyId,
    currencyCode: currency,
    // Always null: the backend assigns the tax region (Telangana by default) on create, edit and draft.
    // The applied region comes back as taxRegionName and is shown read-only.
    taxRegionId: null,
    // Optional project-level SAC (approved SAC master code); null lets the backend fall back to the customer / company default.
    sacCode: String(controls.sacCode || wizardPayload.sacCode || "").trim() || null,
    invoiceGenerationType:
      controls.invoiceGenerationType ||
      wizardPayload.invoiceGenerationType ||
      (controls.autoInvoiceGeneration === true ? "AUTOMATIC" : "MANUAL"),
    pricingModel: pricingModel || null,
    expenseBillingEligible:
      controls.expenseBillingEligible ?? wizardPayload.expenseBillingEligible ?? false,
    effectiveFrom,
  };

  if (effectiveTo) {
    requestPayload.effectiveTo = effectiveTo;
  }

  return requestPayload;
};

const assertBillingConfigurationPayload = (_payload) => {
  // Validation temporarily disabled
};

// Creates the parent billing configuration only, without saveBillingConfiguration's
// full-draft side effects (e.g. saveTmRateCards, which bulk-syncs and deletes any TM
// rate cards absent from the current wizard state). Used when a rate-card save needs
// a billingConfigurationId to exist but must not touch other rate card rows.
export const ensureBillingConfigurationDraft = async (payload) => {
  const requestPayload = buildBillingConfigurationRequestPayload(payload);
  assertBillingConfigurationPayload(requestPayload);
  const configResponse = await createBillingConfiguration(requestPayload);
  const extractedId = extractBillingConfigurationId(configResponse);
  // [4] Extracted billingConfigurationId from the (already unwrapped) ApiResponse data.
  console.log("[billingConfigurationService] extracted billingConfigurationId:", extractedId);
  return extractedId;
};

// Re-syncs the parent billing configuration's own fields (billingTypeId,
// billingFrequencyId, etc.) onto a DRAFT record that already exists, via PUT
// .../draft. The initial draft is created (ensureBillingConfigurationDraft,
// above) as soon as billingTypeId alone is known — typically before the user
// has picked a Billing Frequency — so billingFrequencyId can still be empty
// on the parent record afterward. Sub-configuration create calls (Fixed
// Price, Recurring) require billingFrequencyId to already be set on the
// parent, so callers should await this immediately before them to push the
// current wizard selection first.
export const syncBillingConfigurationDraft = async (payload, billingConfigurationId) => {
  const requestPayload = buildBillingConfigurationRequestPayload(payload);
  assertBillingConfigurationPayload(requestPayload);
  const configResponse = await updateBillingConfigurationDraft(billingConfigurationId, requestPayload);
  return extractBillingConfigurationId(configResponse) || billingConfigurationId;
};

export const buildTmRateCardRequestPayload = (arg1 = {}, arg2, arg3) => {
  let card = {};
  let pricingModel = null;
  let billingConfigurationId = null;

  if (typeof arg1 === "string" || typeof arg1 === "number") {
    billingConfigurationId = arg1;
    card = arg2 || {};
    pricingModel = arg3 || (card.roleName || card.role ? "ROLE_BASED" : "STANDARD");
  } else {
    card = arg1 || {};
    pricingModel = arg2 || (card.roleName || card.role ? "ROLE_BASED" : "STANDARD");
    billingConfigurationId = arg3;
  }

  const periods = Array.isArray(card.discountPeriods) ? card.discountPeriods : [];
  const firstPeriod = periods[0] || {};
  const hasDiscount = card.hasDiscount === false
    ? false
    : Boolean(
        periods.length > 0 ||
        card.hasDiscount ||
        (card.discountType && card.discountType !== "NONE" && Number(card.discountValue) > 0)
      );
  const discountType = hasDiscount
    ? (firstPeriod.discountType || card.discountType || "PERCENTAGE")
    : null;
  const discountValue = hasDiscount
    ? (firstPeriod.discountValue !== undefined && firstPeriod.discountValue !== null && firstPeriod.discountValue !== ""
        ? Number(firstPeriod.discountValue)
        : (card.discountValue !== "" && card.discountValue !== null && card.discountValue !== undefined ? Number(card.discountValue) : null))
    : null;
  const numRate = Number(card.rate);
  const discountedRate = hasDiscount && numRate > 0 && discountValue !== null
    ? calculateDiscountedRate(numRate, discountType, discountValue)
    : null;

  const includeBaseRateInInvoice = card.includeBaseRateInInvoice !== undefined
    ? card.includeBaseRateInInvoice !== false
    : card.includeInInvoice !== false;

  return {
    billingConfigurationId,
    roleName: pricingModel === "STANDARD" && !card.roleName && !card.role ? null : String(card.roleName || card.role || "").trim() || null,
    rate: card.rate ?? "",
    ratePeriod: normalizeBillingFrequencyValue(card.ratePeriod) || "HOURLY",
    effectiveFrom: toLocalDateString(card.effectiveFrom) || "",
    effectiveTo: toLocalDateString(card.effectiveTo) || "",
    remarks: card.remarks || card.notes || "",
    hasDiscount,
    discountType,
    discountValue,
    discountedRate,
    discountStartDate: hasDiscount ? (toLocalDateString(firstPeriod.effectiveFrom || card.discountStartDate) || "") : null,
    discountEndDate: hasDiscount ? (toLocalDateString(firstPeriod.effectiveTo || card.discountEndDate) || "") : null,
    includeBaseRateInInvoice,
    includeInInvoice: includeBaseRateInInvoice,
    discountPeriods: periods,
  };
};

const buildTmRateCardRequests = (payload = {}, billingConfigurationId) => {
  const billingConfig = payload.billingConfig || {};
  const pricingModel = normalizePricingModelValue(billingConfig.billingMode || billingConfig.pricingModel);
  const timeAndMaterial = billingConfig.timeAndMaterial || {};

  if (billingConfig.billingType !== "TIME_MATERIAL" || !["STANDARD", "ROLE_BASED"].includes(pricingModel)) {
    return [];
  }

  if (pricingModel === "STANDARD") {
    return [
      {
        rateCardId: timeAndMaterial.rateCardId || null,
        discountPeriods: timeAndMaterial.discountPeriods || timeAndMaterial.discounts || [],
        payload: buildTmRateCardRequestPayload(timeAndMaterial, pricingModel, billingConfigurationId),
      },
    ];
  }

  const seenRoleNames = new Set();
  return (timeAndMaterial.roles || []).map((card) => {
    const roleName = String(card.roleName || card.role || "").trim();
    if (!roleName) throw new Error("Role name is required for role-based TM rate cards.");

    const uniqueKey = roleName.toLowerCase();
    if (seenRoleNames.has(uniqueKey)) {
      throw new Error(`Duplicate role name in TM rate cards: ${roleName}`);
    }
    seenRoleNames.add(uniqueKey);

    return {
      rateCardId: card.rateCardId || card.tmRateCardId || card.id || null,
      roleName,
      discountPeriods: card.discountPeriods || card.discounts || [],
      payload: buildTmRateCardRequestPayload({ ...card, roleName }, pricingModel, billingConfigurationId),
    };
  });
};

const saveTmRateCards = async (payload, billingConfigurationId) => {
  const requests = buildTmRateCardRequests(payload, billingConfigurationId);
  if (requests.length === 0) return;

  const billingConfig = payload.billingConfig || {};
  const pricingModel = normalizePricingModelValue(billingConfig.billingMode || billingConfig.pricingModel);
  const timeAndMaterial = billingConfig.timeAndMaterial || {};
  const existingCards = (await getTmRateCardsByBillingConfiguration(billingConfigurationId)).map(normalizeTmRateCard);
  const touchedIds = new Set();
  const configCurrency = normalizeCurrencyCode(payload?.currency, payload?.projectInfo?.currency, billingConfig.currency);

  for (const request of requests) {
    const matchingExisting =
      existingCards.find((card) => request.rateCardId && String(card.rateCardId) === String(request.rateCardId)) ||
      (pricingModel === "STANDARD"
        ? existingCards[0]
        : existingCards.find((card) => card.roleName.toLowerCase() === request.roleName.toLowerCase()));

    const saved = matchingExisting?.rateCardId
      ? await updateTmRateCard(matchingExisting.rateCardId, request.payload)
      : await createTmRateCard(billingConfigurationId, request.payload);
    const savedId = getTmRateCardId(saved) || matchingExisting?.rateCardId;
    if (savedId) touchedIds.add(String(savedId));
    // Editing a rate card is a close-and-replace on the server: the row we just updated is retired and
    // the response carries a NEW rateCardId. The retired id is still in existingCards, so without this
    // it looks "untouched" and the cleanup below deletes it — which used to take the replacement with
    // it and leave the configuration with no rate card at all.
    if (matchingExisting?.rateCardId) touchedIds.add(String(matchingExisting.rateCardId));

    if (pricingModel === "STANDARD" && savedId && Array.isArray(timeAndMaterial.discountPeriods)) {
      await syncStandardRateDiscounts(savedId, timeAndMaterial.discountPeriods, configCurrency, { roleName: "Standard Rate" });
    } else if (pricingModel === "ROLE_BASED" && savedId && Array.isArray(request.discountPeriods)) {
      await syncStandardRateDiscounts(savedId, request.discountPeriods, configCurrency, { roleName: request.roleName });
    }
  }

  await Promise.all(
    existingCards
      .filter((card) => card.rateCardId && !touchedIds.has(String(card.rateCardId)))
      .map((card) => deleteTmRateCard(card.rateCardId)),
  );
};

// options.isDraftSave (default true) picks which endpoint persists the
// record: true -> PUT .../draft (Save Draft, still a work-in-progress DRAFT
// record), false -> plain PUT .../{id} (persisting a record that is being
// finalized or that is already past DRAFT). This never changes approvalStatus
// itself — call submitBillingConfigurationForApproval separately for that.
export const saveBillingConfiguration = async (payload, billingConfigurationId, options = {}) => {
  const requestPayload = buildBillingConfigurationRequestPayload(payload);
  assertBillingConfigurationPayload(requestPayload);

  const configResponse = billingConfigurationId
    ? options.isDraftSave === false
      ? await updateBillingConfiguration(billingConfigurationId, requestPayload)
      : await updateBillingConfigurationDraft(billingConfigurationId, requestPayload)
    : await createBillingConfiguration(requestPayload);

  const configId =
    extractBillingConfigurationId(billingConfigurationId) ||
    extractBillingConfigurationId(configResponse);
  const billingType = payload?.billingConfig?.billingType || configResponse?.billingType || "";

  if (configId && billingType === "TIME_MATERIAL") {
    await saveTmRateCards(payload, configId);
  }

  if (configId && billingType === "RECURRING") {
    try {
      const existingRecurring = await getBillingRecurringByBillingConfigurationId(configId);
      const recurringPayload = buildRecurringRequestPayload(
        payload?.billingConfig?.recurring,
        payload?.billingConfig?.billingFrequencyId,
      );
      if (existingRecurring) {
        await updateBillingRecurring(
          existingRecurring.recurringConfigurationId || existingRecurring.subscriptionConfigurationId || existingRecurring.id,
          recurringPayload,
        );
      } else {
        await createBillingRecurring(configId, recurringPayload);
      }
    } catch (error) {
      // On the final save (isDraftSave: false) a Recurring configuration must not
      // go on to Submit without its recurring details: that is how configurations
      // were approved with nothing to bill. Rethrow so the wizard stops here and
      // shows the backend's own message. A plain Save Draft may still be
      // incomplete, so it only logs the failure.
      if (options.isDraftSave === false) throw error;
      console.warn("Unable to save recurring billing configuration", error);
    }
  }

  if (configId && billingType === "FIXED_PRICE") {
    try {
      const existingFixedPrice = await getFixedPriceByBillingConfiguration(configId);
      const fixedPricePayload = buildFixedPriceRequestPayload(payload?.billingConfig?.fixedPrice);
      if (existingFixedPrice) {
        const existingId = existingFixedPrice.fixedPriceConfigurationId || existingFixedPrice.id;
        await updateFixedPriceConfiguration(existingId, fixedPricePayload);
      } else {
        await createFixedPriceConfiguration(configId, fixedPricePayload);
      }
    } catch (error) {
      console.warn("Unable to save fixed price configuration", error);
    }
  }

  if (configId && billingType === "MILESTONE_PLAN") {
    try {
      const existingMilestonePlan = await getMilestonePlanByBillingConfiguration(configId);
      const milestonePlanPayload = buildMilestonePlanRequestPayload(payload?.billingConfig?.milestonePlan);
      const existingId =
        existingMilestonePlan?.milestonePlanId ||
        existingMilestonePlan?.id ||
        payload?.billingConfig?.milestonePlan?.milestonePlanId ||
        null;
      if (existingId) {
        await updateMilestonePlanConfiguration(existingId, milestonePlanPayload);
      } else {
        await createMilestonePlanConfiguration(configId, milestonePlanPayload);
      }
    } catch (error) {
      console.warn("Unable to save milestone plan configuration", error);
    }
  }

  return configResponse;
};

// Persists only the Billing Configuration record itself (POST when creating, PUT
// when updating) — no Fixed Price / TM rate card / subscription side effects and
// no submit/approve call. Fixed Price details are saved independently and
// immediately by the "Save Fixed Price Details" button (see
// FixedPriceForm.saveFixedPriceConfig), so the Fixed Price create flow's final
// submit only needs to persist this record (the caller submits for approval
// separately — see submitBillingConfigurationForApproval). See
// saveBillingConfiguration above for what options.isDraftSave selects.
export const saveBillingConfigurationRecord = async (wizardPayload, billingConfigurationId, options = {}) => {
  const requestPayload = buildBillingConfigurationRequestPayload(wizardPayload);
  const configResponse = billingConfigurationId
    ? options.isDraftSave === false
      ? await updateBillingConfiguration(billingConfigurationId, requestPayload)
      : await updateBillingConfigurationDraft(billingConfigurationId, requestPayload)
    : await createBillingConfiguration(requestPayload);

  const configId =
    extractBillingConfigurationId(billingConfigurationId) ||
    extractBillingConfigurationId(configResponse);

  return { configResponse, configId };
};

export const getBillingConfigurationStats = async () => {
  const configurations = await getBillingConfigurations();

  return {
    total: configurations.length,
    active: configurations.filter(
      (config) => config.billingStatus === "ACTIVE",
    ).length,
    inactive: configurations.filter(
      (config) => config.billingStatus === "INACTIVE",
    ).length,
    approved: configurations.filter((config) => config.approvalStatus === "APPROVED").length,
    draft: configurations.filter((config) => config.approvalStatus === "DRAFT").length,
    pending: configurations.filter((config) => config.approvalStatus === "PENDING_APPROVAL").length,
    rejected: configurations.filter((config) => config.approvalStatus === "REJECTED").length,
    integrated: configurations.filter((config) => config.setupMode === "EXISTING").length,
    manual: configurations.filter((config) => config.setupMode === "STANDALONE").length,
    toolBillingEnabled: configurations.filter((config) => config.toolBillingEnabled).length,
  };
};

export const getBillingConfigurationActivity = async () => {
  const configurations = await getBillingConfigurations();

  return configurations
    .filter((config) => config.lastUpdated)
    .slice(0, 6)
    .map((config) => ({
      configId: config.id,
      action: `${config.approvalStatusLabel} Configuration`,
      user: config.updatedBy || "System",
      time: config.lastUpdated,
    }));
};

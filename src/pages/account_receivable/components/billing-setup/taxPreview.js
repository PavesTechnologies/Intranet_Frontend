import { toIsoDate } from "../../services/receivablesReportingService";

/**
 * What the Billing Configuration screens send to POST /api/v1/gst/preview. Only reads the form; nothing here
 * decides the GST treatment or calculates tax.
 */

/** Taxable amount sent when the billing amount is not known yet: the panel then shows rates only. */
export const RATES_ONLY_AMOUNT = 100;

const positive = (v) => {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : Number(String(v).replace(/,/g, "").trim());
  return Number.isFinite(n) && n > 0 ? n : null;
};
const iso = (v) => toIsoDate(v) || null;
const firstDate = (...values) => values.map(iso).find(Boolean) || null;
const bySequence = (entries = []) => [...entries].sort((a, b) => (Number(a?.sequence) || 0) - (Number(b?.sequence) || 0));

const isMilestonePlan = (type) => type === "MILESTONE_PLAN" || type === "MILESTONE_BASED";

/**
 * Where the backend's recurring schedule (the per-period amounts) can be read from, or null when the configuration
 * is not Recurring or has not been saved yet.
 */
export function recurringScheduleSource(wizardData = {}) {
  const cfg = wizardData?.billingConfig || {};
  if (cfg.billingType !== "RECURRING") return null;
  const recurringConfigurationId = cfg.recurring?.recurringConfigurationId || null;
  const billingConfigurationId = cfg.billingConfigurationId || wizardData.billingConfigurationId || null;
  return recurringConfigurationId || billingConfigurationId ? { recurringConfigurationId, billingConfigurationId } : null;
}

/** The first full period of the backend schedule (a partial first period is not the "amount per period"). */
const firstPeriod = (schedule) => {
  const periods = Array.isArray(schedule) ? schedule : [];
  return periods.find((p) => !p?.isPartialPeriod && positive(p?.billingAmount)) || periods.find((p) => positive(p?.billingAmount)) || null;
};

/** Billing amount and first billing date for the configuration's billing type. */
function billingAmountAndDate(cfg, recurringSchedule) {
  const type = cfg.billingType;
  if (type === "FIXED_PRICE") {
    return { amount: positive(cfg.fixedPrice?.totalContractValue), firstBillingDate: null };
  }
  if (type === "RECURRING") {
    const period = firstPeriod(recurringSchedule);
    return { amount: positive(period?.billingAmount), firstBillingDate: firstDate(period?.invoiceDate, period?.periodStartDate) };
  }
  if (isMilestonePlan(type)) {
    // Entry amounts are calculated by the backend when the plan is saved.
    const entry = bySequence(cfg.milestonePlan?.entries)[0];
    return { amount: positive(entry?.amount), firstBillingDate: firstDate(entry?.billingDate) };
  }
  if (type === "MILESTONE") {
    const m = (cfg.milestones || [])[0];
    return { amount: positive(m?.amount), firstBillingDate: firstDate(m?.billingDate, m?.dueDate, m?.date) };
  }
  // Time & Material (billed from timesheets) or unknown: no amount up front.
  return { amount: null, firstBillingDate: null };
}

/** The effective-from date of the section that belongs to the billing type (other sections may hold stale values). */
function effectiveFrom(cfg) {
  const type = cfg.billingType;
  if (type === "FIXED_PRICE") return firstDate(cfg.fixedPrice?.effectiveFrom, cfg.effectiveFrom);
  if (type === "RECURRING") return firstDate(cfg.recurring?.recurringStartDate, cfg.effectiveFrom);
  if (type === "TIME_MATERIAL") {
    const tm = cfg.timeAndMaterial || {};
    const roleStart = (tm.roles || []).map((r) => iso(r?.effectiveFrom)).filter(Boolean).sort()[0];
    return firstDate(tm.effectiveFrom, roleStart, cfg.effectiveFrom);
  }
  return firstDate(cfg.effectiveFrom);
}

/**
 * The preview request for the form, or null until a customer is selected.
 * @returns {{ clientId, sacCode, currencyCode, documentDate, taxableAmount, ratesOnly } | null}
 */
export function buildTaxPreviewRequest(wizardData = {}, { recurringSchedule = null } = {}) {
  const project = wizardData?.projectInfo || wizardData?.project || {};
  const cfg = wizardData?.billingConfig || {};
  const controls = wizardData?.controls || {};
  const clientId = String(project.clientId || "").trim();
  if (!clientId) return null;

  const { amount, firstBillingDate } = billingAmountAndDate(cfg, recurringSchedule);
  const sacCode = String(controls.sacCode || "").trim() || null;
  const currencyCode = String(project.projectBudgetCurrency || project.currency || "").trim().toUpperCase() || null;
  const documentDate = firstBillingDate || effectiveFrom(cfg) || firstDate(project.startDate, project.projectStartDate);

  return {
    clientId,
    sacCode,
    currencyCode,
    documentDate,
    taxableAmount: amount ?? RATES_ONLY_AMOUNT,
    ratesOnly: amount === null,
  };
}

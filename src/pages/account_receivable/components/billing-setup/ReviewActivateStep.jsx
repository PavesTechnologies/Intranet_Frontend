import { useContext, useEffect, useMemo, useState } from "react";
import { Wallet, Receipt, Pencil, ChevronRight, Building2, Calendar, Clock, Info, Lock } from "lucide-react";

import { PageCard } from "../../../../components/Cards/PageCard";
import SearchInput from "../../../../components/filter/Searchbar";
import Modal from "../../../../components/Modal/modal";
import { BILLING_MODE_LABELS } from "../../data/wizardOptions";
import { getBillingTypeDisplayName } from "../../utils/billingType";
import { formatCurrency, formatDisplayDate, formatProjectDuration } from "../../utils/format";
import ConfigurationChanges, { ChangedFieldsContext, ChangedIndicator, getChangedFieldLabels, useIsFieldChanged } from "./ConfigurationChanges";
import TaxAutomaticPanel from "./TaxAutomaticPanel";
import {
  calculateDiscountedRate,
  getApiErrorMessage,
  getBillingRecurringSchedule,
  getBillingRecurringScheduleByBillingConfigurationId,
} from "../../services/billingConfigurationService";
import { getMilestoneIneligibilityReason, isMilestoneEntryFrozen } from "../../services/projectMilestoneService";
import { useProjectMilestones } from "./useProjectMilestones";

// Display-time safety net: a Project Code must never be the project's own
// internal id — see the matching guard in ProjectStep.jsx / billingConfigurationService.js.
const sanitizeProjectCode = (code, projectId) => {
  const codeStr = code === null || code === undefined ? "" : String(code).trim();
  if (!codeStr) return "";
  if (projectId === null || projectId === undefined || projectId === "") return codeStr;
  return codeStr === String(projectId).trim() ? "" : codeStr;
};

const FREQUENCY_LABEL_MAP = {
  ONE_TIME: "One-Time",
  MONTHLY: "Monthly",
  QUARTERLY: "Quarterly",
  ANNUALLY: "Annually",
  BI_WEEKLY: "Bi-Weekly",
  WEEKLY: "Weekly",
  SEMI_ANNUALLY: "Semi-Annually",
};

export function formatFrequencyLabel(freqVal, freqName, freqLabel, isOneTimeHint = false) {
  const nameCandidate = freqName || freqLabel || "";
  if (nameCandidate && !/^[0-9a-fA-F-]{20,}$/.test(nameCandidate)) {
    const candidateUpper = String(nameCandidate).trim().toUpperCase();
    if (FREQUENCY_LABEL_MAP[candidateUpper]) return FREQUENCY_LABEL_MAP[candidateUpper];
    return nameCandidate;
  }
  if (!freqVal) return isOneTimeHint ? "One-Time" : "—";
  const upper = String(freqVal).trim().toUpperCase();
  if (upper.includes("ONE") || upper.includes("SINGLE") || isOneTimeHint) {
    return "One-Time";
  }
  if (FREQUENCY_LABEL_MAP[upper]) return FREQUENCY_LABEL_MAP[upper];
  return isOneTimeHint ? "One-Time" : "Monthly";
}

const RATE_DISPLAY_LIMIT = 5;
const RATE_PREVIEW_COUNT = 4;

const RATE_PERIOD_SUFFIX = { HOURLY: "/ hr", DAILY: "/ day", WEEKLY: "/ wk" };
const RATE_PERIOD_LABEL = { HOURLY: "Hourly", DAILY: "Daily", WEEKLY: "Weekly" };


function formatMoney(value, currency) {
  if (value === "" || value === null || value === undefined) return null;
  if (Number.isNaN(Number(value))) return String(value);
  return formatCurrency(value, currency);
}

function parseNumericValue(value) {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value === "number") return Number.isNaN(value) ? null : value;
  const str = String(value).replace(/,/g, "").replace(/[^0-9.-]+/g, "").trim();
  if (!str) return null;
  const num = Number(str);
  return Number.isNaN(num) ? null : num;
}

function resolveMilestonePlanContractValue(milestonePlan, projectInfo, wizardData = {}) {
  const candidates = [
    milestonePlan?.totalContractValue,
    milestonePlan?.contractValue,
    milestonePlan?.totalAmount,
    milestonePlan?.amount,
    wizardData?.billingConfig?.milestonePlan?.totalContractValue,
    wizardData?.billingConfig?.milestonePlanDetails?.totalContractValue,
    wizardData?.billingConfig?.milestonePlanDetails?.contractValue,
    wizardData?.billingConfig?.totalContractValue,
    wizardData?.billingConfig?.contractValue,
    wizardData?.milestonePlanDetails?.totalContractValue,
    wizardData?.totalContractValue,
    projectInfo?.projectBudget,
    projectInfo?.budget,
    projectInfo?.budgetAmount,
  ];

  for (const candidate of candidates) {
    const parsed = parseNumericValue(candidate);
    if (parsed !== null && parsed > 0) {
      return parsed;
    }
  }

  return 0;
}

function resolvePaymentEntryAmount(entry, totalContractValue) {
  const explicitAmount = parseNumericValue(entry?.amount);
  if (explicitAmount !== null && explicitAmount > 0) {
    return explicitAmount;
  }
  const percentage = parseNumericValue(entry?.percentage);
  if (percentage !== null && percentage > 0 && totalContractValue > 0) {
    return (percentage / 100) * totalContractValue;
  }
  return explicitAmount !== null ? explicitAmount : 0;
}

function ratePeriodSuffix(period) {
  if (!period) return "";
  return RATE_PERIOD_SUFFIX[period] || `/ ${String(period).toLowerCase()}`;
}

function ratePeriodLabel(period) {
  if (!period) return "—";
  return RATE_PERIOD_LABEL[period] || period;
}

function rateDateRange(role) {
  if (!role.effectiveFrom && !role.effectiveTo) return null;
  return `${role.effectiveFrom ? formatDisplayDate(role.effectiveFrom) : "—"} – ${role.effectiveTo ? formatDisplayDate(role.effectiveTo) : "Ongoing"
    }`;
}

function getCommercialEffectiveDates(billingConfig) {
  const { billingType, billingMode } = billingConfig;

  if (billingType === "TIME_MATERIAL" && billingMode === "ROLE_BASED") {
    const roles = billingConfig.timeAndMaterial?.roles || [];
    const fromDates = roles.map((role) => role.effectiveFrom).filter(Boolean).sort();
    const toDates = roles.map((role) => role.effectiveTo).filter(Boolean).sort();
    return {
      from: fromDates[0] || null,
      to: toDates.length ? toDates[toDates.length - 1] : null,
    };
  }
  if (billingType === "TIME_MATERIAL" && (billingMode === "STANDARD" || !billingMode)) {
    return {
      from: billingConfig.timeAndMaterial?.effectiveFrom || null,
      to: billingConfig.timeAndMaterial?.effectiveTo || null,
    };
  }
  if (billingType === "RECURRING") {
    return {
      from: billingConfig.recurring?.recurringStartDate || billingConfig.recurring?.effectiveFrom || null,
      to: billingConfig.recurring?.recurringEndDate || billingConfig.recurring?.effectiveTo || null,
    };
  }
  if (billingType === "FIXED_PRICE") {
    return {
      from: billingConfig.fixedPrice?.effectiveFrom || billingConfig.fixedPrice?.startDate || null,
      to: billingConfig.fixedPrice?.effectiveTo || billingConfig.fixedPrice?.endDate || null,
    };
  }
  if (
    billingType === "MILESTONE_PLAN" ||
    billingType === "MILESTONE_BASED" ||
    billingType === "MILESTONE" ||
    String(billingType || "").toUpperCase().includes("MILESTONE")
  ) {
    return { from: null, to: null };
  }
  return { from: null, to: null };
}

// --- Presentation primitives ----------------------------------------------
// Compact, data-dense type scale: section titles 15px semibold, labels 12px
// regular slate-500, values 13px medium; only money, status and the project
// name are semibold/bold.

// One review section: header (icon + title, plus the wizard's per-step
// "Edit" link when reviewing inside the wizard) and a tight body.
function ReviewSection({ icon, title, stepId, onEdit, children }) {
  const Icon = icon;
  return (
    // Body is rendered directly in PageCard — PageCardContent always adds p-4,
    // which would double the section padding.
    <PageCard className="overflow-hidden">
      <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-5 py-2.5">
        <div className="flex items-center gap-2">
          <Icon className="h-4 w-4 text-[#0A0082]" />
          <h3 className="text-[15px] font-semibold text-slate-900">{title}</h3>
        </div>
        {onEdit && stepId && (
          <button
            type="button"
            onClick={() => onEdit(stepId)}
            className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-medium text-[#0A0082] transition-colors hover:bg-[#0A0082]/5"
          >
            <Pencil className="h-3 w-3" /> Edit
          </button>
        )}
      </div>
      <div className="px-5 py-3">{children}</div>
    </PageCard>
  );
}

const VALUE_TONES = {
  default: "text-slate-800",
  money: "text-slate-900",
  brand: "text-[#0A0082]",
  success: "text-emerald-700",
  warning: "text-amber-700",
};

// Label/value row. Values are right-aligned with tabular figures so amounts
// line up; `money` makes the value semibold, `tone` colours it.
function ReviewField({ label, value, money = false, tone, divider = true }) {
  const isChanged = useIsFieldChanged(label);
  return (
    <div className={`flex items-baseline justify-between gap-4 py-2 ${divider ? "border-b border-slate-100 last:border-0" : ""}`}>
      <span className="flex shrink-0 items-center gap-1.5 text-xs text-slate-500">
        {label}
        {isChanged && <ChangedIndicator />}
      </span>
      <span
        className={`min-w-0 break-words text-right text-[13px] tabular-nums ${money ? "font-semibold" : "font-medium"} ${VALUE_TONES[tone || (money ? "money" : "default")]
          }`}
      >
        {value ?? "—"}
      </span>
    </div>
  );
}

const fieldKey = (field, index) => `${typeof field.label === "string" ? field.label : "field"}-${index}`;

// Single-column list of fields.
function FieldList({ fields }) {
  return (
    <div>
      {fields.map((field, index) => (
        <ReviewField key={fieldKey(field, index)} {...field} />
      ))}
    </div>
  );
}

// Two-column field grid on desktop (stacks on mobile) — for short settings.
// Rows are separated by spacing rather than rules so odd counts stay tidy.
function FieldGrid({ fields }) {
  return (
    <div className="grid grid-cols-1 gap-x-10 sm:grid-cols-2">
      {fields.map((field, index) => (
        <ReviewField key={fieldKey(field, index)} {...field} divider={false} />
      ))}
    </div>
  );
}

// Compact boxed metadata cells (label over value) — 2 columns on mobile, up
// to 4 on desktop. Used by the overview summary and schedule metadata.
function MetaGrid({ items }) {
  const changed = useContext(ChangedFieldsContext);
  return (
    <div className={`grid grid-cols-2 gap-2 ${items.length >= 4 ? "lg:grid-cols-4" : items.length === 3 ? "sm:grid-cols-3" : ""}`}>
      {items.map((item) => (
        <div key={item.label} className="min-w-0 rounded-lg border border-slate-200/70 bg-slate-50/70 px-3 py-2">
          <p className="flex items-center gap-1.5 text-[11px] text-slate-500">
            {item.label}
            {changed.has(String(item.label).toLowerCase()) && <ChangedIndicator />}
          </p>
          <p
            className={`mt-0.5 break-words text-[13px] tabular-nums ${item.emphasize ? "font-semibold text-[#0A0082]" : item.strong ? "font-semibold text-slate-900" : "font-medium text-slate-800"
              }`}
          >
            {item.value || "—"}
          </p>
        </div>
      ))}
    </div>
  );
}

function RoleRatesTable({ roles, currency }) {
  return (
    <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
      <table className="w-full text-xs">
        <thead>
          <tr className="border-b border-slate-200 bg-slate-50 text-left text-[11px] font-semibold text-slate-600">
            <th className="px-3 py-2.5">Role</th>
            <th className="px-3 py-2.5">Base Rate</th>
            <th className="px-3 py-2.5">Frequency</th>
            <th className="px-3 py-2.5">Effective Period</th>
            <th className="px-3 py-2.5 text-center">Base Rate Inv.</th>
            <th className="px-3 py-2.5">Discount Schedule & Net Rates</th>
            <th className="px-3 py-2.5">Commercial Notes</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100 text-[13px]">
          {roles.map((role, index) => {
            const roleName = role.role || role.roleName || "—";
            const isBaseIncluded = role.includeBaseRateInInvoice !== undefined
              ? role.includeBaseRateInInvoice !== false
              : role.includeInInvoice !== false;
            const discountPeriods = Array.isArray(role.discountPeriods) ? role.discountPeriods : [];
            const hasLegacyDiscount = Boolean(role.hasDiscount && role.discountValue);
            const notes = role.remarks || role.notes || "";

            return (
              <tr key={`${roleName}-${index}`} className="align-top hover:bg-slate-50/60 transition-colors">
                <td className="px-3 py-2.5 font-semibold text-slate-900">{roleName}</td>
                <td className="px-3 py-2.5 font-semibold tabular-nums text-slate-900">
                  {formatMoney(role.rate, currency) || "—"}
                </td>
                <td className="px-3 py-2.5 text-slate-600">{ratePeriodLabel(role.ratePeriod)}</td>
                <td className="whitespace-nowrap px-3 py-2.5 text-slate-600">{rateDateRange(role) || "—"}</td>
                <td className="px-3 py-2.5 text-center">
                  <span
                    className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium ${
                      isBaseIncluded
                        ? "bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-600/20"
                        : "bg-slate-100 text-slate-600 ring-1 ring-inset ring-slate-200"
                    }`}
                  >
                    {isBaseIncluded ? "Included" : "Excluded"}
                  </span>
                </td>
                <td className="px-3 py-2.5 min-w-[240px]">
                  {discountPeriods.length > 0 ? (
                    <div className="space-y-1.5">
                      {discountPeriods.map((period, pIdx) => {
                        const discType = period.discountType || "PERCENTAGE";
                        const discVal = period.discountValue;
                        const numBase = Number(role.rate);
                        const dv = Number(discVal);
                        const isPersistedNet = period.netRate !== null && period.netRate !== undefined && period.netRate !== "";
                        let netRateVal = period.netRate;
                        if (!isPersistedNet) {
                          if (numBase > 0 && dv > 0) {
                            const discAmount = discType === "PERCENTAGE" ? (numBase * dv / 100) : dv;
                            netRateVal = Math.max(0, numBase - discAmount);
                          }
                        }
                        const discLabel = discType === "PERCENTAGE" ? `${discVal}% off` : `${formatMoney(discVal, currency)} off`;
                        const isPeriodIncluded = period.includeInInvoice !== false;

                        return (
                          <div
                            key={period.discountId || period._uid || pIdx}
                            className="flex flex-col gap-0.5 rounded-md border border-slate-200 bg-slate-50/70 p-2 text-xs"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-semibold text-slate-800">
                                {period.periodName || `Period ${pIdx + 1}`}
                              </span>
                              <span
                                className={`inline-flex items-center rounded-full px-1.5 py-0.2 text-[10px] font-medium ${
                                  isPeriodIncluded
                                    ? "bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-600/20"
                                    : "bg-amber-50 text-amber-700 ring-1 ring-inset ring-amber-600/20"
                                }`}
                              >
                                {isPeriodIncluded ? "Included" : "Excluded"}
                              </span>
                            </div>
                            <div className="flex items-center gap-1.5 text-slate-600">
                              <span className="font-semibold text-indigo-700 tabular-nums">
                                {netRateVal !== null && netRateVal !== undefined ? formatMoney(netRateVal, currency) : "—"}
                                {!isPersistedNet && netRateVal !== null && netRateVal !== undefined && (
                                  <span className="ml-1 text-[10px] font-normal text-slate-400">(preview)</span>
                                )}
                              </span>
                              <span className="text-[11px] text-slate-500">({discLabel})</span>
                            </div>
                            {period.effectiveFrom && period.effectiveTo && (
                              <div className="text-[10px] text-slate-500 tabular-nums">
                                {period.effectiveFrom} to {period.effectiveTo}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  ) : hasLegacyDiscount ? (
                    (() => {
                      const discType = role.discountType || "PERCENTAGE";
                      const discVal = role.discountValue;
                      const netRate = role.discountedRate || calculateDiscountedRate(role.rate, discType, discVal);
                      const discLabel = discType === "PERCENTAGE" ? `${discVal}% off` : `${formatMoney(discVal, currency)} off`;
                      return (
                        <div className="text-xs">
                          <span className="font-semibold text-indigo-700 tabular-nums">{formatMoney(netRate, currency)}</span>
                          <span className="ml-1 text-[11px] text-slate-500">({discLabel})</span>
                          {role.discountStartDate && role.discountEndDate && (
                            <div className="text-[10px] text-slate-500">{role.discountStartDate} to {role.discountEndDate}</div>
                          )}
                        </div>
                      );
                    })()
                  ) : (
                    <span className="text-xs text-slate-400 italic">No discounts (Base rate only)</span>
                  )}
                </td>
                <td className="px-3 py-2.5 text-slate-600 max-w-[150px] truncate" title={notes}>
                  {notes || "—"}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

// Recurring billing occurrences — read-only view of the backend-generated
// BillingSchedule (the same API and DTO mapping as the Recurring form's
// "Billing Schedule (Preview)"). Periods, partial final period and amounts
// all come from the backend; nothing is calculated here.
function RecurringOccurrences({ recurringConfigurationId, billingConfigurationId, currency }) {
  const [periods, setPeriods] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!recurringConfigurationId && !billingConfigurationId) {
      setPeriods([]);
      return undefined;
    }

    let cancelled = false;
    setLoading(true);
    setError("");
    const request = recurringConfigurationId
      ? getBillingRecurringSchedule(recurringConfigurationId)
      : getBillingRecurringScheduleByBillingConfigurationId(billingConfigurationId);

    request
      .then((result) => {
        if (!cancelled) setPeriods(Array.isArray(result) ? result : []);
      })
      .catch((err) => {
        if (cancelled) return;
        setPeriods([]);
        setError(getApiErrorMessage(err, "Unable to load billing occurrences."));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [recurringConfigurationId, billingConfigurationId]);

  return (
    <div className="space-y-2 pt-2">
      <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500">
        Billing Occurrences{periods.length > 0 ? ` (${periods.length})` : ""}
      </p>
      {loading ? (
        <p className="py-1.5 text-xs text-slate-500">Loading billing occurrences…</p>
      ) : error ? (
        <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-600">{error}</p>
      ) : periods.length === 0 ? (
        <p className="rounded-lg border border-dashed border-slate-200 px-3 py-3 text-center text-xs text-slate-500">
          No billing occurrences have been generated yet.
        </p>
      ) : (
        <div className="max-h-80 overflow-auto rounded-lg border border-slate-100">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-slate-100 bg-slate-50/60 text-left text-[11px] font-medium text-slate-500">
                <th className="px-3 py-2 font-medium">#</th>
                <th className="px-3 py-2 font-medium">Billing Period</th>
                <th className="px-3 py-2 text-left font-medium">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-[13px]">
              {periods.map((period, index) => (
                <tr key={period.periodNumber || index}>
                  <td className="px-3 py-2 tabular-nums text-slate-500">{period.periodNumber || index + 1}</td>
                  <td className="whitespace-nowrap px-3 py-2 text-slate-700">
                    {formatDisplayDate(period.periodStartDate) || "—"} – {formatDisplayDate(period.periodEndDate) || "—"}
                    {period.isPartialPeriod && <span className="ml-2 text-[11px] text-slate-400">(Partial)</span>}
                  </td>
                  <td className="px-3 py-2 text-left font-semibold tabular-nums text-slate-900">
                    {formatMoney(period.billingAmount, currency) || "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function RoleRatesDrawer({ isOpen, onClose, roles, currency }) {
  const [query, setQuery] = useState("");

  const filtered = useMemo(() => {
    if (!query.trim()) return roles;
    const q = query.trim().toLowerCase();
    return roles.filter((role) => (role.role || role.roleName || "").toLowerCase().includes(q));
  }, [roles, query]);

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={`All Rate Cards (${roles.length})`}
      bodyClassName="p-0"
      maxHeight="max-h-[82vh]"
      panelStyle={{ width: "78vw", maxWidth: "1400px" }}
    >
      <div className="border-b border-slate-100 p-4">
        <div className="relative max-w-md">
          <SearchInput
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search role..."
          />
        </div>
      </div>
      <div className="max-h-[62vh] overflow-y-auto p-4">
        {filtered.length === 0 ? (
          <p className="py-8 text-center text-xs text-slate-500">No roles match &quot;{query}&quot;.</p>
        ) : (
          <RoleRatesTable roles={filtered} currency={currency} />
        )}
      </div>
    </Modal>
  );
}

function RoleRatesList({ roles, currency }) {
  const [drawerOpen, setDrawerOpen] = useState(false);

  if (roles.length === 0) {
    return <ReviewField label="Roles Configured" value="—" />;
  }

  if (roles.length <= RATE_DISPLAY_LIMIT) {
    return <RoleRatesTable roles={roles} currency={currency} />;
  }

  return (
    <div className="space-y-2">
      <RoleRatesTable roles={roles.slice(0, RATE_PREVIEW_COUNT)} currency={currency} />
      <button
        type="button"
        onClick={() => setDrawerOpen(true)}
        className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-dashed border-slate-300 py-1.5 text-xs font-medium text-[#0A0082] transition-colors hover:bg-[#0A0082]/5"
      >
        View all {roles.length} rates <ChevronRight className="h-3.5 w-3.5" />
      </button>
      <RoleRatesDrawer isOpen={drawerOpen} onClose={() => setDrawerOpen(false)} roles={roles} currency={currency} />
    </div>
  );
}

// Two amounts are the same business value when they're equal to the cent —
// e.g. a Milestone Plan's Total Value that is sourced from the Project Budget.
const isSameAmount = (a, b) => a !== null && b !== null && Math.abs(a - b) < 0.005;

// Milestone Plan figures, computed once for both Billing & Pricing (summary)
// and Payment Schedule (detail) so the two sections can never disagree.
// `milestones` are the PMS milestones of this project (GET /api/projects/{pmsProjectId}/milestones).
// The saved plan's entries only carry pmsMilestoneId, so the milestone's own
// planned due date and actual completion date are joined on in here.
function buildMilestonePlanReview(wizardData, projectInfo, milestones = []) {
  const { billingConfig = {} } = wizardData;
  const milestonePlan =
    billingConfig.milestonePlan ||
    billingConfig.milestonePlanDetails ||
    wizardData.milestonePlanDetails ||
    wizardData.milestonePlan ||
    {};
  const totalValue = resolveMilestonePlanContractValue(milestonePlan, projectInfo, wizardData);
  const rawEntries =
    milestonePlan.entries ||
    milestonePlan.paymentEntries ||
    milestonePlan.installmentEntries ||
    milestonePlan.milestonePlanEntries ||
    wizardData.paymentEntries ||
    [];
  const paymentStructure =
    milestonePlan.paymentStructure || (rawEntries.length > 1 ? "INSTALLMENTS" : "FULL_PAYMENT");
  const isFullPayment = paymentStructure === "FULL_PAYMENT";
  const isMilestones = paymentStructure === "MILESTONES";

  // Full Payment is always one 100% payment, even before an entry is saved.
  // Milestones and Installments show exactly what's configured — possibly
  // nothing yet, or a partial allocation such as 55%. Milestone entries are the
  // saved plan's entries (each carries its PMS milestone id).
  const sourceEntries =
    isFullPayment && rawEntries.length === 0
      ? [{ sequence: 1, percentage: 100, billingDate: "", remarks: "" }]
      : rawEntries;
  const milestoneById = new Map(
    milestones.filter((m) => m.pmsMilestoneId !== null && m.pmsMilestoneId !== undefined).map((m) => [m.pmsMilestoneId, m]),
  );
  const payments = [...sourceEntries]
    .map((entry, index) => ({ ...entry, sequence: entry.sequence ?? index + 1 }))
    .sort((a, b) => a.sequence - b.sequence)
    .map((entry) => {
      const milestone = milestoneById.get(entry.pmsMilestoneId);
      return {
        ...entry,
        percentage: parseNumericValue(entry.percentage) || 0,
        amount: resolvePaymentEntryAmount(entry, totalValue),
        // "" whenever PMS has no such date: a milestone that is not finished yet has no
        // actualCompletionDate, and it is shown as "—" rather than guessed at.
        milestoneDueDate: milestone?.plannedCompletionDate || "",
        milestoneCompletionDate: milestone?.actualCompletionDate || "",
      };
    });

  // PMS milestones this plan does NOT bill — typically still NOT_READY, so the
  // Milestones step could not add them. They are shown in the review for the full
  // picture of the project, and deliberately kept out of every total below: they
  // are not part of this schedule and no occurrence will be opened for them.
  const plannedMilestoneIds = new Set(
    sourceEntries.map((entry) => entry.pmsMilestoneId).filter((id) => id !== null && id !== undefined),
  );
  const pendingMilestones = !isMilestones
    ? []
    : milestones
      .filter((m) => !plannedMilestoneIds.has(m.pmsMilestoneId))
      .map((m) => {
        const percentage = parseNumericValue(m.pmsAllocationPercentage) || 0;
        return {
          pmsMilestoneId: m.pmsMilestoneId,
          code: m.code || "",
          name: m.name || "",
          percentage,
          amount: (percentage / 100) * totalValue,
          billingDate: m.plannedCompletionDate || "",
          executionStatus: m.executionStatus || "",
          billingReadiness: m.billingReadiness || "",
          reason: getMilestoneIneligibilityReason(m) || "",
        };
      });

  const allocationPercentage = Math.round(payments.reduce((sum, p) => sum + p.percentage, 0) * 100) / 100;
  const scheduledTotal = payments.reduce((sum, p) => sum + p.amount, 0);
  const remainingAmount = Math.max(0, totalValue - scheduledTotal);
  const billingDates = payments.map((p) => p.billingDate).filter(Boolean).sort();
  // The plan's own due / completion dates: the last milestone's, i.e. when the whole
  // plan is due and when the last of its milestones was actually completed. Both are
  // "yyyy-mm-dd" (see toDateOnly in projectMilestoneService), so they sort as strings.
  const milestoneDueDates = payments.map((p) => p.milestoneDueDate).filter(Boolean).sort();
  const milestoneCompletionDates = payments.map((p) => p.milestoneCompletionDate).filter(Boolean).sort();

  return {
    milestonePlan,
    totalValue,
    isFullPayment,
    isMilestones,
    paymentStructureLabel: isFullPayment
      ? "Full Payment"
      : isMilestones
      ? "Milestones (Managed by PMS)"
      : "Installments",
    payments,
    pendingMilestones,
    allocationPercentage,
    scheduledTotal,
    remainingAmount,
    previouslyBilledAmount: milestonePlan.previouslyBilledAmount,
    remainingContractBalance: milestonePlan.remainingContractBalance,
    isFullyAllocated: Math.abs(allocationPercentage - 100) < 0.01,
    firstPaymentDate: billingDates[0] || null,
    lastPaymentDate: billingDates[billingDates.length - 1] || null,
    milestoneDueDate: milestoneDueDates[milestoneDueDates.length - 1] || null,
    milestoneCompletionDate: milestoneCompletionDates[milestoneCompletionDates.length - 1] || null,
    // Every milestone in the plan has been completed in PMS (so the date above covers all of them).
    allMilestonesCompleted: payments.length > 0 && milestoneCompletionDates.length === payments.length,
  };
}

// --- Page-level blocks -----------------------------------------------------

// Primary card: project identity (Project Name/Code, Primary Location,
// Project Duration) + status + actions, then the boxed billing summary. The
// only place these, Billing Type/Frequency, Currency and Project Budget
// appear. Shared with the Finance approval review (BillingApprovals.jsx) so
// all screens present the project identically.
export function ReviewHeader({ projectInfo, isProductService, leading, actions, summary }) {
  const projectCode = sanitizeProjectCode(projectInfo.projectCode, projectInfo.projectId);
  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3 px-5 py-4">
        <div className="flex min-w-0 items-center gap-3">
          {leading && <span className="flex shrink-0 items-center">{leading}</span>}
          <span className="hidden h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#0A0082]/10 text-[#0A0082] sm:flex">
            <Building2 className="h-[18px] w-[18px]" />
          </span>
          <div className="min-w-0">
            <p className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
              {projectInfo.clientName || "Client Unspecified"}
            </p>
            <h2 className="text-xl font-bold leading-tight text-slate-900 sm:text-2xl">
              {isProductService ? projectInfo.productName || "Billing Setup" : projectInfo.projectName || "Billing Setup"}
            </h2>
            {isProductService ? (
              <p className="mt-1 text-xs text-slate-500">
                Product / Service Description: <span className="font-medium text-slate-700">{projectInfo.productDescription || "—"}</span>
              </p>
            ) : (
              <div className="mt-1 flex flex-wrap gap-x-4 gap-y-0.5 text-xs text-slate-500">
                <span>
                  Project Code: <span className="font-medium text-slate-700">{projectCode || "—"}</span>
                </span>
                <span>
                  Primary Location: <span className="font-medium text-slate-700">{projectInfo.primaryLocation || "—"}</span>
                </span>
                <span>
                  Project Duration: <span className="font-medium text-slate-700">{formatProjectDuration(projectInfo) || "—"}</span>
                </span>
              </div>
            )}
          </div>
        </div>

        <div className="flex w-full flex-wrap items-center justify-between gap-2 sm:w-auto sm:flex-col sm:items-end">
          {actions}
        </div>
      </div>

      <div className="border-t border-slate-100 px-5 py-3">
        <MetaGrid items={summary} />
      </div>
    </div>
  );
}

function PaymentCard({ payment, index, currency }) {
  const isFrozen = isMilestoneEntryFrozen(payment);
  return (
    <div className="rounded-lg border border-slate-200 bg-white px-3.5 py-2.5">
      <div className="flex items-center justify-between gap-3">
        <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-600">
          <span>Payment {index + 1}</span>
          {payment.pmsMilestoneId ? <span>· PMS milestone {payment.pmsMilestoneId}</span> : ""}
          {isFrozen && (
            <span
              className="inline-flex items-center gap-1 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-700"
              title="This milestone is already in billing or invoiced and cannot be modified or removed."
            >
              <Lock className="h-2.5 w-2.5 text-slate-500" /> Locked
            </span>
          )}
        </span>
        <span className="rounded bg-[#0A0082]/10 px-1.5 py-0.5 text-xs font-semibold tabular-nums text-[#0A0082]">
          {payment.percentage}%
        </span>
      </div>
      <div className="mt-1.5 grid grid-cols-2 gap-3">
        <div className="min-w-0">
          <p className="text-[11px] text-slate-500">Payment Amount</p>
          <p className="text-sm font-semibold tabular-nums text-slate-900">{formatMoney(payment.amount, currency) || "—"}</p>
        </div>
        <div className="min-w-0 text-right">
          <p className="text-[11px] text-slate-500">Billing Date</p>
          <p className="text-[13px] font-medium text-slate-800">{formatDisplayDate(payment.billingDate)}</p>
        </div>
      </div>
      {payment.remarks && (
        <p className="mt-2 border-t border-slate-100 pt-1.5 text-xs text-slate-600">
          <span className="text-slate-500">Remarks: </span>
          {payment.remarks}
        </p>
      )}
    </div>
  );
}

// A PMS milestone that this plan does not bill. Deliberately quieter than a
// PaymentCard (dashed, no payment number) so it cannot be mistaken for a
// scheduled payment, and it carries PMS's own reason for leaving it out.
function PendingMilestoneCard({ milestone, currency }) {
  const readinessLabel =
    milestone.billingReadiness === "NOT_READY"
      ? "Not ready"
      : milestone.billingReadiness === "NOT_BILLABLE"
        ? "Not billable"
        : milestone.billingReadiness
          ? milestone.billingReadiness.replace(/_/g, " ").toLowerCase()
          : "Not billed";
  return (
    <div
      className="rounded-lg border border-dashed border-amber-300 bg-amber-50/40 px-3.5 py-2.5"
      data-testid={`pending-milestone-${milestone.code || milestone.pmsMilestoneId}`}
    >
      <div className="flex items-center justify-between gap-3">
        <span className="flex min-w-0 items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-600">
          <span className="truncate">{milestone.code || `PMS milestone ${milestone.pmsMilestoneId}`}</span>
          <span className="inline-flex shrink-0 items-center gap-1 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-medium normal-case text-amber-800">
            {readinessLabel}
          </span>
        </span>
        <span className="rounded bg-slate-200/70 px-1.5 py-0.5 text-xs font-semibold tabular-nums text-slate-700">
          {milestone.percentage}%
        </span>
      </div>
      {milestone.name && <p className="mt-0.5 truncate text-xs font-medium text-slate-800">{milestone.name}</p>}
      <div className="mt-1.5 grid grid-cols-2 gap-3">
        <div className="min-w-0">
          <p className="text-[11px] text-slate-500">Estimated Amount</p>
          <p className="text-sm font-semibold tabular-nums text-slate-700">
            {formatMoney(milestone.amount, currency) || "—"}
          </p>
        </div>
        <div className="min-w-0 text-right">
          <p className="text-[11px] text-slate-500">Planned Due</p>
          <p className="text-[13px] font-medium text-slate-800">{formatDisplayDate(milestone.billingDate)}</p>
        </div>
      </div>
      {milestone.reason && (
        <p className="mt-2 border-t border-amber-200/70 pt-1.5 text-[11px] text-amber-800">{milestone.reason}</p>
      )}
    </div>
  );
}

function PaymentSchedule({ review, currency }) {
  const meta = review.isFullPayment
    ? [{ label: "Schedule Type", value: "One-Time Payment" }]
    : [
      { label: "Schedule Type", value: review.isMilestones ? "PMS Milestones" : "Custom Payment Dates" },
      { label: "Number of Payments", value: String(review.payments.length) },
      // A Milestone Plan is described by its milestones' own dates; Installments have no
      // milestones behind them, so they keep the first/last billing date of the schedule.
      ...(review.isMilestones
        ? [
          { label: "Milestone Due Date", value: formatDisplayDate(review.milestoneDueDate) },
          {
            label: "Milestone Completion Date",
            value: review.milestoneCompletionDate
              ? `${formatDisplayDate(review.milestoneCompletionDate)}${review.allMilestonesCompleted ? "" : " (partial)"}`
              : "",
          },
        ]
        : [
          { label: "First Billing Date", value: formatDisplayDate(review.firstPaymentDate) },
          { label: "Last Billing Date", value: formatDisplayDate(review.lastPaymentDate) },
        ]),
    ];
  return (
    <div className="space-y-3 py-1">
      <MetaGrid items={meta} />
      {review.payments.length > 0 ? (
        <div className={`grid grid-cols-1 gap-2.5 sm:grid-cols-2 ${review.payments.length > 4 ? "xl:grid-cols-3" : ""}`}>
          {review.payments.map((payment, index) => (
            <PaymentCard key={payment.paymentEntryId || index} payment={payment} index={index} currency={currency} />
          ))}
        </div>
      ) : (
        <p className="rounded-lg border border-dashed border-slate-200 bg-slate-50/60 px-4 py-3 text-center text-xs text-slate-500">
          {review.isMilestones ? "No milestones selected yet." : "No payments configured yet."}
        </p>
      )}

      {review.pendingMilestones?.length > 0 && (
        <div className="space-y-2 pt-1">
          <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-amber-700">
            <Clock className="h-3.5 w-3.5" />
            Not billed by this plan ({review.pendingMilestones.length})
            <span className="font-medium normal-case tracking-normal text-slate-500">
              · PMS milestones that are not ready for billing yet
            </span>
          </p>
          <div
            className={`grid grid-cols-1 gap-2.5 sm:grid-cols-2 ${review.pendingMilestones.length > 4 ? "xl:grid-cols-3" : ""}`}
          >
            {review.pendingMilestones.map((milestone) => (
              <PendingMilestoneCard key={milestone.pmsMilestoneId} milestone={milestone} currency={currency} />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

// --- Billing-type-specific content ---------------------------------------
// Each returns the body of Billing & Pricing for its type; the shell
// (header, sections, invoice settings) is shared by every billing type.

function FixedPricePricing({ billingConfig, currency, projectBudgetValue }) {
  const fixedPrice = billingConfig.fixedPrice || {};
  const totalContractValue = Number(fixedPrice.totalContractValue) || 0;
  const retentionPercent = Number(fixedPrice.retentionPercent) || 0;
  const retentionAmountInput = Number(fixedPrice.retentionAmount) || 0;

  const retentionAmount =
    retentionAmountInput > 0
      ? retentionAmountInput
      : retentionPercent > 0 && totalContractValue > 0
        ? (totalContractValue * retentionPercent) / 100
        : 0;

  const hasRetention = retentionAmount > 0 || retentionPercent > 0;

  const billableAmount =
    fixedPrice.billableAmount !== "" && fixedPrice.billableAmount !== null && fixedPrice.billableAmount !== undefined && Number(fixedPrice.billableAmount) > 0
      ? Number(fixedPrice.billableAmount)
      : totalContractValue - retentionAmount;

  const advanceReceived = Number(fixedPrice.advanceReceived) || 0;
  const hasAdvance = advanceReceived > 0;

  const remainingAmount =
    fixedPrice.remainingAmount !== "" && fixedPrice.remainingAmount !== null && fixedPrice.remainingAmount !== undefined && Number(fixedPrice.remainingAmount) > 0
      ? Number(fixedPrice.remainingAmount)
      : billableAmount - advanceReceived;

  const pmsBudgetVal = parseNumericValue(fixedPrice.pmsProjectBudget) ?? projectBudgetValue;
  // Contract Value is shown only when it is a different amount from the
  // Project Budget already shown in the overview.
  const isDifferentAmount = pmsBudgetVal !== null && pmsBudgetVal > 0 && !isSameAmount(totalContractValue, pmsBudgetVal);

  return (
    <div className="space-y-2.5 py-1">
      <div className="flex flex-wrap items-center gap-1.5 rounded-lg bg-indigo-50/60 px-3 py-2 text-xs text-slate-700">
        <span className="mr-1 text-[11px] text-slate-500">Financial Calculation Formula</span>
        <span className="rounded border border-slate-200 bg-white px-1.5 py-0.5">Billable Amount</span>
        <span className="text-slate-400">−</span>
        <span className="rounded border border-slate-200 bg-white px-1.5 py-0.5">Retention Amount</span>
        <span className="text-slate-400">−</span>
        <span className="rounded border border-slate-200 bg-white px-1.5 py-0.5">Advance Received</span>
        <span className="font-semibold text-indigo-600">=</span>
        <span className="rounded bg-[#0A0082] px-1.5 py-0.5 font-medium text-white">Remaining Receivable</span>
      </div>

      {isDifferentAmount && (
        <div className="flex items-start gap-2 rounded-lg border border-amber-200/80 bg-amber-50/70 px-3 py-2 text-xs text-amber-900">
          <Info className="mt-px h-3.5 w-3.5 shrink-0 text-amber-600" />
          <span>Contract Value is used for billing calculation because it differs from the Project Budget.</span>
        </div>
      )}

      <FieldList
        fields={[
          ...(isDifferentAmount
            ? [
              {
                label: (
                  <span className="flex flex-wrap items-center gap-1.5">
                    <span>Contract Value</span>
                    <span className="rounded bg-indigo-50 px-1.5 py-px text-[10px] font-medium text-indigo-700 ring-1 ring-inset ring-indigo-200">
                      Billing Amount Used
                    </span>
                  </span>
                ),
                value: totalContractValue ? formatMoney(totalContractValue, currency) : "—",
                money: true,
              },
            ]
            : []),
          { label: "Retention %", value: hasRetention ? `${retentionPercent}%` : "0%" },
          {
            label: "Retention Amount",
            value: hasRetention ? `-${formatMoney(retentionAmount, currency)}` : formatMoney(0, currency),
            money: true,
          },
          { label: "Billable Amount", value: formatMoney(billableAmount, currency), money: true },
          {
            label: "Advance Received",
            value: hasAdvance ? `-${formatMoney(advanceReceived, currency)}` : formatMoney(0, currency),
            money: true,
          },
          ...(fixedPrice.remarks ? [{ label: "Remarks", value: fixedPrice.remarks }] : []),
        ]}
      />

      {/* Remaining Receivable — the final financial result */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50/70 px-3.5 py-2">
        <span className="text-[13px] font-medium text-emerald-900">
          Remaining Receivable <span className="text-xs font-normal text-emerald-700">· Net outstanding balance to collect</span>
        </span>
        <span className="text-base font-semibold tabular-nums text-emerald-900">{formatMoney(remainingAmount, currency) || "—"}</span>
      </div>
    </div>
  );
}

function TimeMaterialPricing({ billingConfig, currency }) {
  const pricingModel = billingConfig.pricingModel || billingConfig.billingMode || "";
  const roleRateRows = (billingConfig.timeAndMaterial?.roles || []).filter((roleRate) => roleRate.role || roleRate.roleName || roleRate.rate);
  const standardRate = billingConfig.timeAndMaterial || {};
  const discountPeriods = Array.isArray(standardRate.discountPeriods) ? standardRate.discountPeriods : [];

  const hasDiscount = Boolean(standardRate.hasDiscount || discountPeriods.length > 0);
  const discountType = standardRate.discountType || "PERCENTAGE";
  const discountValue = standardRate.discountValue;
  const netDiscountedRate = hasDiscount && standardRate.rate && discountValue
    ? (standardRate.discountedRate || calculateDiscountedRate(standardRate.rate, discountType, discountValue))
    : null;

  const discountFormatted = hasDiscount && discountValue
    ? (discountType === "PERCENTAGE" ? `${discountValue}%` : formatMoney(discountValue, currency))
    : null;

  const discountPeriod = (standardRate.discountStartDate || standardRate.discountEndDate)
    ? `${standardRate.discountStartDate || "—"} to ${standardRate.discountEndDate || "—"}`
    : null;

  const isIncluded = standardRate.includeInInvoice !== false;

  return (
    <div className="space-y-3">
      <FieldList
        fields={[
          ...(pricingModel ? [{ label: "Pricing Mode", value: BILLING_MODE_LABELS[pricingModel] || pricingModel, tone: "brand" }] : []),
          ...(pricingModel === "STANDARD" || !pricingModel
            ? [
              {
                label: "Standard Rate",
                value: `${formatMoney(standardRate.rate, currency) || "—"} ${ratePeriodSuffix(standardRate.ratePeriod)}`.trim(),
                money: true,
              },
              ...(discountPeriods.length === 0 && hasDiscount ? [
                {
                  label: "Client Discount",
                  value: discountFormatted ? `${discountFormatted} (${discountType === "PERCENTAGE" ? "Percentage" : "Fixed"})` : "—",
                },
                ...(discountPeriod ? [{ label: "Discount Period", value: discountPeriod }] : []),
                {
                  label: "Net Discounted Rate",
                  value: netDiscountedRate ? `${formatMoney(netDiscountedRate, currency)} ${ratePeriodSuffix(standardRate.ratePeriod)}`.trim() : "—",
                  emphasize: true,
                },
              ] : []),
              {
                label: discountPeriods.length > 0 ? "Include Base Rate in Invoice" : "Invoice Inclusion",
                value: isIncluded ? "Included in Invoice" : "Excluded from Invoice",
                tone: isIncluded ? "brand" : "neutral",
              },
              ...(standardRate.remarks ? [{ label: "Commercial Notes", value: standardRate.remarks }] : []),
            ]
            : []),
        ]}
      />

      {/* Multi-Period Standard Rate Schedule */}
      {(pricingModel === "STANDARD" || !pricingModel) && discountPeriods.length > 0 && (
        <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-700">
              Standard Rate Schedule ({discountPeriods.length} {discountPeriods.length === 1 ? "Period" : "Periods"})
            </h4>
            <span className="text-xs text-slate-500">Currency: <strong className="text-slate-800">{currency || "—"}</strong></span>
          </div>

          <div className="overflow-x-auto rounded-lg border border-slate-200">
            <table className="w-full table-fixed divide-y divide-slate-200 text-xs">
              <thead className="bg-slate-50 text-slate-600 font-semibold">
                <tr>
                  <th className="w-[18%] px-3.5 py-2.5 text-left align-middle">Period Name</th>
                  <th className="w-[26%] px-3.5 py-2.5 text-left align-middle">Date Range</th>
                  <th className="w-[16%] px-3.5 py-2.5 text-left align-middle">Discount</th>
                  <th className="w-[16%] px-3.5 py-2.5 text-left align-middle">Net Rate</th>
                  <th className="w-[11%] px-3.5 py-2.5 text-center align-middle">Invoice</th>
                  <th className="w-[13%] px-3.5 py-2.5 text-left align-middle">Commercial Notes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {discountPeriods.map((p, idx) => {
                  const numBase = Number(standardRate.rate);
                  const dv = Number(p.discountValue);
                  const discType = p.discountType || "PERCENTAGE";
                  let netRateVal = p.netRate;
                  if (netRateVal === null || netRateVal === undefined || netRateVal === "") {
                    if (numBase > 0 && dv > 0) {
                      const discAmount = discType === "PERCENTAGE" ? (numBase * dv / 100) : dv;
                      netRateVal = Math.max(0, numBase - discAmount);
                    }
                  }
                  const isPercentage = discType === "PERCENTAGE";
                  const discLabel = isPercentage ? `${p.discountValue}%` : `-${formatMoney(p.discountValue, currency)}`;
                  const discTypeLabel = isPercentage ? "Percentage" : "Fixed";
                  const isPeriodIncluded = p.includeInInvoice !== false;

                  return (
                    <tr key={p.discountId || idx} className="hover:bg-slate-50/80 transition-colors">
                      <td className="px-3.5 py-2.5 align-middle font-medium text-slate-900 truncate" title={p.periodName || `Period ${idx + 1}`}>
                        {p.periodName || `Period ${idx + 1}`}
                      </td>
                      <td className="px-3.5 py-2.5 align-middle tabular-nums text-slate-600 whitespace-nowrap">
                        {p.effectiveFrom || "—"} to {p.effectiveTo || "—"}
                      </td>
                      <td className="px-3.5 py-2.5 align-middle text-slate-700">
                        <span className="inline-flex items-center rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">
                          {discLabel} ({discTypeLabel})
                        </span>
                      </td>
                      <td className="px-3.5 py-2.5 align-middle font-semibold text-indigo-900 tabular-nums whitespace-nowrap">
                        {netRateVal !== null && netRateVal !== undefined
                          ? `${formatMoney(netRateVal, currency)} ${ratePeriodSuffix(standardRate.ratePeriod)}`.trim()
                          : "—"}
                      </td>
                      <td className="px-3.5 py-2.5 align-middle text-center">
                        {isPeriodIncluded ? (
                          <span className="inline-flex items-center rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-medium text-emerald-700 ring-1 ring-inset ring-emerald-600/20">
                            Included
                          </span>
                        ) : (
                          <span className="inline-flex items-center rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-medium text-amber-700 ring-1 ring-inset ring-amber-600/20">
                            Excluded
                          </span>
                        )}
                      </td>
                      <td className="px-3.5 py-2.5 align-middle text-slate-500 truncate" title={p.notes || ""}>
                        {p.notes || "—"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="rounded-lg bg-slate-50 p-2.5 text-xs text-slate-600 flex items-start gap-1.5">
            <Info className="h-4 w-4 shrink-0 text-slate-500 mt-0.5" />
            <span>
              <strong>Base-Rate Fallback:</strong> Outside configured discount periods, billing falls back automatically to the standard base rate of{" "}
              <strong>{formatMoney(standardRate.rate, currency)} {ratePeriodSuffix(standardRate.ratePeriod)}</strong>.
            </span>
          </div>
        </div>
      )}

      {pricingModel === "ROLE_BASED" && (
        <div className="pb-1">
          <RoleRatesList roles={roleRateRows} currency={currency} />
        </div>
      )}
    </div>
  );
}

function RecurringPricing({ billingConfig, currency, projectBudgetValue, isProductService }) {
  const recurring = billingConfig.recurring || {};
  const amount = parseNumericValue(recurring.contractValue);
  const isPmsSource = recurring.contractValueSource === "PMS";
  const budgetSourceLabel = isProductService ? "Manual" : isPmsSource ? "Project Budget" : "Manual";
  const renewalModeLabel =
    recurring.renewalMode === "CUSTOM" ? "Custom" : recurring.renewalMode === "SAME_AS_PREVIOUS" ? "Same as Previous" : "Not configured";
  // Billing Frequency is already in the overview; Total Budget is shown only
  // when it differs from the Project Budget shown there.
  const showTotalBudget = !isSameAmount(amount, projectBudgetValue);

  return (
    <FieldList
      fields={[
        { label: "Billing Context", value: isProductService ? "Product / Service" : "Project" },
        { label: "Budget Source", value: budgetSourceLabel },
        ...(showTotalBudget ? [{ label: "Total Budget", value: amount ? formatMoney(amount, currency) : "—", money: true }] : []),
        // Renewal is a Subscription (Product/Service) concept only — a
        // project-based Recurring configuration is never renewed.
        ...(isProductService ? [{ label: "Renewal", value: renewalModeLabel }] : []),
        ...(recurring.remarks ? [{ label: "Remarks", value: recurring.remarks }] : []),
      ]}
    />
  );
}

function MilestonePlanPricing({ review, currency, projectBudgetValue }) {
  const isMilestones = review.isMilestones;
  const hasAuthoritativePriorBilling =
    review.previouslyBilledAmount !== undefined &&
    review.previouslyBilledAmount !== null &&
    !Number.isNaN(Number(review.previouslyBilledAmount));
  const hasAuthoritativeRemaining =
    review.remainingContractBalance !== undefined &&
    review.remainingContractBalance !== null &&
    !Number.isNaN(Number(review.remainingContractBalance));

  return (
    <FieldList
      fields={[
        { label: "Payment Structure", value: review.paymentStructureLabel },
        // Total Value is normally the Project Budget itself — shown only when
        // it is a different amount.
        ...(isSameAmount(review.totalValue, projectBudgetValue)
          ? []
          : [{ label: "Total Value", value: formatMoney(review.totalValue, currency), money: true }]),
        ...(isMilestones
          ? [
              {
                label: "Current Cycle Allocation",
                value: `${review.allocationPercentage}%`,
              },
              {
                label: "Scheduled (Current Cycle)",
                value: formatMoney(review.scheduledTotal, currency),
                money: true,
              },
              ...(hasAuthoritativePriorBilling
                ? [
                    {
                      label: "Previously Billed",
                      value: formatMoney(Number(review.previouslyBilledAmount), currency),
                      money: true,
                    },
                  ]
                : []),
              ...(hasAuthoritativeRemaining
                ? [
                    {
                      label: "Remaining Contract Balance",
                      value: formatMoney(Number(review.remainingContractBalance), currency),
                      money: true,
                    },
                  ]
                : []),
            ]
          : [
              {
                label: "Allocation Percentage",
                value: `${review.allocationPercentage}%`,
                tone: review.isFullyAllocated ? undefined : "warning",
              },
              {
                label: "Remaining Amount",
                value: formatMoney(review.remainingAmount, currency),
                money: true,
                tone: review.remainingAmount > 0 ? "warning" : "success",
              },
            ]),
        ...(review.milestonePlan.remarks ? [{ label: "Remarks", value: review.milestonePlan.remarks }] : []),
      ]}
    />
  );
}

// Read-only review of a billing configuration — used as the wizard's final
// step (onEditStep enables per-section "Edit" links) and as the standalone
// Billing Configuration view (leading/headerActions place the Back button and
// "Edit Configuration" inside the overview card).
//
// One business value -> one primary display: Currency and Project Budget
// live only in the overview; lower sections show a total only when it is a
// genuinely different amount, and individual payment amounts appear only in
// Payment Schedule.
export default function ReviewActivateStep({ wizardData, data, onEditStep, leading, headerActions, pendingChanges, onTaxStatusChange }) {
  const resolvedWizardData = wizardData || data || {};
  const { billingConfig = {}, controls = {}, approvalStatus, billingStatus } = resolvedWizardData;
  const projectInfo = resolvedWizardData.projectInfo || resolvedWizardData.project || {};

  const billingContext = projectInfo.billingContext || "PROJECT";
  const isProductService = billingContext === "PRODUCT_SERVICE";

  const currency = projectInfo.projectBudgetCurrency || projectInfo.currency || "";
  const projectBudgetValue = isProductService ? null : parseNumericValue(projectInfo.projectBudget);

  const frequencyNameCode = String(
    billingConfig.billingFrequencyName || billingConfig.billingFrequencyLabel || ""
  )
    .trim()
    .toUpperCase()
    .replace(/[\s-]+/g, "_");
  const isOneTime = frequencyNameCode === "ONE_TIME";

  const isMilestonePlan =
    billingConfig.billingType === "MILESTONE_PLAN" ||
    billingConfig.billingType === "MILESTONE_BASED" ||
    billingConfig.billingType === "MILESTONE" ||
    String(billingConfig.billingTypeName || "").toUpperCase().includes("MILESTONE") ||
    String(billingConfig.billingTypeLabel || "").toUpperCase().includes("MILESTONE");

  const billingTypeLabel = getBillingTypeDisplayName(
    billingConfig.billingTypeName ||
    billingConfig.billingTypeLabel ||
    billingConfig.billingType ||
    "—",
  );

  const billingFrequencyLabel = isMilestonePlan
    ? "One-Time"
    : formatFrequencyLabel(
      billingConfig.billingFrequency,
      billingConfig.billingFrequencyName,
      billingConfig.billingFrequencyLabel,
      isOneTime,
    );

  const commercialEffectiveDates = getCommercialEffectiveDates(billingConfig);
  // Billing dates only — never the project's own start/end (that is Project
  // Duration, shown in the primary summary).
  const hasSchedule = Boolean(commercialEffectiveDates.from || commercialEffectiveDates.to);

  // The milestone plan's entries carry only pmsMilestoneId, so the PMS milestones are
  // loaded here too (the same source Step 3 uses) to show each plan's due and completion date.
  const { milestones: pmsMilestones } = useProjectMilestones(projectInfo.pmsProjectId, { enabled: isMilestonePlan });
  const milestoneReview = isMilestonePlan
    ? buildMilestonePlanReview(resolvedWizardData, projectInfo, pmsMilestones)
    : null;
  // Labels of fields the backend reports as changed — drives the subtle
  // "Changed" chips on matching review rows. Empty outside the view page.
  const changedFieldLabels = useMemo(() => getChangedFieldLabels(pendingChanges), [pendingChanges]);

  const pricingProps = { billingConfig, currency, projectBudgetValue, isProductService };
  let pricingContent = null;
  if (milestoneReview) {
    pricingContent = <MilestonePlanPricing review={milestoneReview} currency={currency} projectBudgetValue={projectBudgetValue} />;
  } else if (billingConfig.billingType === "FIXED_PRICE") {
    pricingContent = <FixedPricePricing {...pricingProps} />;
  } else if (billingConfig.billingType === "TIME_MATERIAL") {
    pricingContent = <TimeMaterialPricing {...pricingProps} />;
  } else if (billingConfig.billingType === "RECURRING") {
    pricingContent = <RecurringPricing {...pricingProps} />;
  } else if (billingConfig.billingType === "MILESTONE") {
    pricingContent = <FieldList fields={[{ label: "Milestones", value: `${(billingConfig.milestones || []).length} defined` }]} />;
  }

  const effectivePeriod = `${commercialEffectiveDates.from ? formatDisplayDate(commercialEffectiveDates.from) : "—"} – ${commercialEffectiveDates.to ? formatDisplayDate(commercialEffectiveDates.to) : "Ongoing"
    }`;

  return (
    <ChangedFieldsContext.Provider value={changedFieldLabels}>
      <div className="space-y-4">
        {/* 1. Project / Configuration */}
        <ReviewHeader
          projectInfo={projectInfo}
          isProductService={isProductService}
          leading={leading}
          actions={
            (headerActions || onEditStep) && (
              <div className="flex items-center gap-2">
                {headerActions}
                {onEditStep && (
                  <button
                    type="button"
                    onClick={() => onEditStep(1)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
                  >
                    <Pencil className="h-3.5 w-3.5 text-slate-500" /> Edit Setup
                  </button>
                )}
              </div>
            )
          }
          summary={[
            { label: "Billing Type", value: billingTypeLabel, strong: true },
            { label: "Billing Frequency", value: billingFrequencyLabel },
            { label: "Currency", value: currency },
            { label: "Project Budget", value: isProductService ? "—" : formatMoney(projectInfo.projectBudget, currency), emphasize: true },
          ]}
        />

        {/* Changes Pending Approval — backend change snapshot (previous approved
            -> new proposed), shown before the details it affects. */}
        {pendingChanges !== undefined && (
          <ConfigurationChanges changes={pendingChanges} currency={currency} />
        )}

        {/* 2. Billing & Pricing — billing-type-specific commercial details */}
        <ReviewSection icon={Wallet} title="Billing & Pricing" stepId={2} onEdit={onEditStep}>
          {pricingContent || <FieldList fields={[{ label: "Billing Type", value: "—" }]} />}
        </ReviewSection>

        {/* 3. Payment / Billing Schedule — billing-type aware */}
        {milestoneReview ? (
          <ReviewSection icon={Calendar} title="Payment Schedule" stepId={2} onEdit={onEditStep}>
            <PaymentSchedule review={milestoneReview} currency={currency} />
          </ReviewSection>
        ) : (
          <ReviewSection icon={Calendar} title="Billing Schedule" stepId={2} onEdit={onEditStep}>
            {/* Billing dates only — Project Duration (the PMS project period)
                lives in the primary summary. */}
            {hasSchedule ? (
              <>
                <FieldList fields={[{ label: "Effective Period", value: effectivePeriod }]} />
                {billingConfig.billingType === "RECURRING" && (
                  <RecurringOccurrences
                    recurringConfigurationId={billingConfig.recurring?.recurringConfigurationId}
                    billingConfigurationId={billingConfig.billingConfigurationId || resolvedWizardData.billingConfigurationId}
                    currency={currency}
                  />
                )}
              </>
            ) : (
              <p className="flex items-center gap-2 py-1.5 text-xs text-slate-500">
                <Calendar className="h-4 w-4 text-slate-300" />
                Billing schedule not applicable — this billing configuration type does not require a recurring schedule.
              </p>
            )}
          </ReviewSection>
        )}

        {/* 4. Invoice & Control Settings */}
        <ReviewSection icon={Receipt} title="Invoice & Control Settings" stepId={3} onEdit={onEditStep}>
          <FieldGrid
            fields={[
              {
                label: "Invoice Generation",
                value:
                  controls.autoInvoiceGeneration === true
                    ? "Automatic"
                    : controls.autoInvoiceGeneration === false
                      ? "Manual"
                      : "—",
              },
              ...(controls.autoInvoiceGeneration === true
                ? [{ label: "Generation Day", value: controls.invoiceGenerationDay ? `Day ${controls.invoiceGenerationDay}` : "—" }]
                : []),
              { label: "Payment Terms", value: controls.paymentTermName || controls.paymentTerms || controls.paymentTermId || "—" },
              { label: "Tax Region", value: controls.taxRegionName || "Telangana (default)" },
              { label: "Project SAC", value: controls.sacCode || "Customer / company default" },
              { label: "Expense Billing Eligibility", value: controls.expenseBillingEligible ? "Eligible" : "Not Eligible" },
            ]}
          />
        </ReviewSection>

        {/* 5. Tax (automatic) — the backend's GST determination for this customer; read-only. */}
        <TaxAutomaticPanel wizardData={resolvedWizardData} onStatusChange={onTaxStatusChange} />
      </div>
    </ChangedFieldsContext.Provider>
  );
}

import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { Pencil, FolderKanban, Coins, Receipt, ShieldCheck, Info, AlertTriangle, Plus } from "lucide-react";

import PageHeader from "../../../components/ui/PageHeader";
import { PageCard, PageCardContent } from "../../../components/Cards/PageCard";
import Button from "../../../components/Button/Button";
import Loader from "../../../components/ui/Loader";
import ConfirmDialog from "../../../components/patterns/ConfirmDialog";
import { showStatusToast } from "../../../components/toastfy/toast";
import WizardStepper from "../components/common/WizardStepper";
import WizardNavigation from "../components/common/WizardNavigation";
import BackIconButton from "../components/common/BackIconButton";
import ProjectStep from "../components/billing-setup/ProjectStep";
import BillingConfigurationStep from "../components/billing-setup/BillingConfigurationStep";
import BillingControlsStep from "../components/billing-setup/BillingControlsStep";
import ReviewActivateStep from "../components/billing-setup/ReviewActivateStep";
import { TAX_PREVIEW_INCOMPLETE } from "../components/billing-setup/TaxAutomaticPanel";
import { isValidCurrency } from "../utils/format";
import {
  extractBillingConfigurationId,
  fetchBillingConfigurationById,
  getApiErrorMessage,
  saveDraftConfiguration,
  submitConfigurationForApproval,
  ensureBillingConfigurationDraft,
  syncBillingConfigurationDraft,
  saveBillingConfigurationRecord,
} from "../services/billingConfigService";
import { getActiveCurrencies } from "../services/toolPricingService";
import { RECORD_LOCK_ACTION, RECORD_LOCK_RESOURCE } from "../services/recordLockService";
import useRecordLock from "../hooks/useRecordLock";
import { RecordLockOwnIndicator } from "../components/common/RecordLockNotice";

const INITIAL_WIZARD_DATA = {
  setupMode: "EXISTING",
  projectInfo: {
    projectSource: "ENTERPRISE",
    // PROJECT (default) vs PRODUCT_SERVICE (Recurring-only — a standalone
    // product/application/service with no project at all). See ProjectStep.
    billingContext: "PROJECT",
    productName: "",
    productDescription: "",
  },
  billingConfig: {
    billingType: "",
    billingMode: "",
    billingFrequency: "",
    billingFrequencyId: "",
    billingFrequencyName: "",
    timeAndMaterial: {
      rateCard: "",
      rate: "",
      ratePeriod: "HOURLY",
      effectiveFrom: "",
      effectiveTo: "",
      rateCardId: null,
      roles: [],
      hasDiscount: false,
      discountType: "PERCENTAGE",
      discountValue: "",
      discountedRate: "",
      discountStartDate: "",
      discountEndDate: "",
      remarks: "",
      includeInInvoice: true,
      discountPeriods: [],
      overtimeRule: "NONE",
      minimumBillingHours: "",
      maximumBillableHoursPerDay: "",
      roundingRule: "NONE",
      billApprovedTimesheetsOnly: true,
      includeOvertime: false,
      includeLeaveHours: false,
      billingCutoffDay: "",
    },
    fixedPrice: {
      // Actual client-agreed commercial value — seeded from the PMS Project Budget
      // once, then freely editable by Finance. contractValueSource tracks whether
      // it still reflects that PMS seed ("PMS") or has been overridden ("MANUAL").
      fixedPriceConfigurationId: null,
      totalContractValue: "",
      contractValueSource: "",
      advanceReceived: "",
      retentionPercent: "",
      effectiveFrom: "",
      effectiveTo: "",
      remarks: "",
      // Backend-calculated, populated after save/fetch.
      retentionAmount: "",
      billableAmount: "",
      remainingAmount: "",
    },
    milestones: [],
    milestoneSettings: { billOnlyCompletedMilestones: false, allowPartialMilestoneBilling: false },
    // Milestone Plan billing (BillingMilestonePlanConfiguration, via
    // /api/billing-milestone-plan) — distinct from the legacy milestones/
    // milestoneSettings above. Supports FULL_PAYMENT / INSTALLMENTS today;
    // MILESTONES (PMS-driven) will be added later without changing this shape.
    // Amounts on each entry are backend-calculated, populated after save/fetch.
    milestonePlan: {
      milestonePlanId: null,
      totalContractValue: "",
      paymentStructure: "FULL_PAYMENT",
      entries: [{ sequence: 1, percentage: 100, billingDate: "" }],
      remarks: "",
    },
    // Recurring billing (BillingRecurringConfiguration, via
    // /api/billing-recurring) — Billing Frequency itself (chosen above via
    // billingFrequency/billingFrequencyId) determines the recurring period;
    // there is no separate Pricing Model. The normal Recurring flow has no
    // subscription/renewal concept — it's fully described by contract
    // value/source and effective dates.
    recurring: {
      recurringConfigurationId: null,
      // Mirrors projectInfo.billingContext (kept in sync by RecurringBillingForm)
      // so the payload builder always has it alongside the rest of this record.
      billingContext: "PROJECT",
      productName: "",
      productDescription: "",
      contractValueSource: "",
      contractValue: "",
      pmsProjectBudget: "",
      recurringStartDate: "",
      recurringEndDate: "",
      remarks: "",
      renewalMode: "",
      renewalEffectiveFrom: "",
      renewalContractValue: "",
      renewalBillingFrequencyId: "",
    },
  },
  controls: {
    paymentTerms: "",
    paymentTermId: "",
    taxRegionId: "",
    sacCode: "",
    invoiceGenerationType: "MANUAL",
    autoInvoiceGeneration: null,
    invoiceGenerationDay: "",
    expenseBillingEligible: false,
  },
};

const STEPS = [
  { id: 1, label: "Project Selection", shortLabel: "Project", desc: "Select project and basic info", icon: <FolderKanban className="h-5 w-5" /> },
  { id: 2, label: "Commercial Configuration", shortLabel: "Commercial", desc: "Define pricing and rate details", icon: <Coins className="h-5 w-5" /> },
  { id: 3, label: "Invoice Preferences", shortLabel: "Invoice", desc: "Configure billing rules and terms", icon: <Receipt className="h-5 w-5" /> },
  { id: 4, label: "Review & Submit", shortLabel: "Review", desc: "Verify setup before submitting for approval", icon: <ShieldCheck className="h-5 w-5" /> },
];

const CONFIGURATIONS_PATH = "/account-receivable/project-billing-setup/configurations";

// eslint-disable-next-line no-unused-vars
function isStepValid(_step, _data) {
  return true;
}

// Mirrors isStepValid but reports which required fields are still missing,
// so the Next button can explain itself via toast instead of just sitting disabled.
function getMissingFields(step, data) {
  const missing = [];
  switch (step) {
    case 1: {
      const project = data.projectInfo || {};
      const billingContext = project.billingContext || "PROJECT";

      if (billingContext === "PRODUCT_SERVICE") {
        // Standalone Product/Application/Service billing — no project at
        // all, but a client is still required (see ProjectStep).
        if (!project.clientId && !project.clientName) missing.push("Client Name");
        if (!project.productName) missing.push("Product / Application / Service Name");
        if (!project.productDescription) missing.push("Product / Service Description");
        break;
      }

      const source = project.projectSource || "ENTERPRISE";
      if (source === "ENTERPRISE") {
        if (!project.clientId) missing.push("Client Name");
        if (!project.projectId) missing.push("Project Name");
        if (!project.projectCode) missing.push("Project Code");
        if (!project.startDate) missing.push("Project Start Date");
        if (!project.endDate) missing.push("Project End Date");
      } else {
        if (!project.clientName) missing.push("Client Name");
        if (!project.projectName) missing.push("Project Name");
        if (!project.projectCode) missing.push("Project Code");
        if (!project.startDate) missing.push("Project Start Date");
        if (!project.endDate) missing.push("Project End Date");
        if (project.startDate && project.endDate && project.endDate < project.startDate) {
          missing.push("Project End Date must be on or after the Start Date");
        }
      }
      break;
    }
    case 2: {
      const config = data.billingConfig || {};
      const project = data.projectInfo || {};
      const currency = project.projectBudgetCurrency || project.currency;
      if (!currency) {
        missing.push("Billing Currency");
      } else if (!isValidCurrency(currency)) {
        missing.push("Valid ISO 4217 Billing Currency");
      }
      if (!config.billingType) missing.push("Billing Type");
      // billingFrequencyId is the value the frequency PillSelectGroup actually
      // selects on (BillingConfigurationStep.jsx) and what RecurringBillingForm
      // resolves its schedule/label from — validating against it here keeps
      // Next in sync with what's visibly selected instead of the separate
      // billingFrequency field, which a loaded draft doesn't always populate.
      if (!config.billingFrequencyId) {
        // Milestone Plan never shows the frequency picker — it is auto-set to
        // the One-Time master-data record. If it is still empty here the user
        // has nothing to click, so say what is actually wrong instead of
        // pointing at a field they cannot fill in.
        missing.push(
          config.billingType === "MILESTONE_PLAN"
            ? "Billing Frequency (Milestone Plan needs a One-Time billing frequency in master data)"
            : "Billing Frequency",
        );
      }

      if (config.billingType === "TIME_MATERIAL") {
        if (!config.billingMode) missing.push("Pricing Model");
        else if (config.billingMode === "STANDARD") {
          const tm = config.timeAndMaterial || {};
          if (!tm.rate) missing.push("Rate");
          else if (Number(tm.rate) <= 0) missing.push("Rate must be greater than 0");
          if (!tm.ratePeriod) missing.push("Rate Period");

          const periods = Array.isArray(tm.discountPeriods) ? tm.discountPeriods : [];
          if (periods.length > 0) {
            for (let i = 0; i < periods.length; i++) {
              const p = periods[i];
              const pLabel = p.periodName?.trim() || `Discount Period #${i + 1}`;
              if (!p.periodName?.trim()) missing.push(`Period Name for discount period #${i + 1}`);
              const dv = Number(p.discountValue);
              if (p.discountValue === "" || p.discountValue === null || p.discountValue === undefined || Number.isNaN(dv) || dv <= 0) {
                missing.push(`Valid positive discount value for ${pLabel}`);
              } else if (p.discountType === "PERCENTAGE" && dv >= 100) {
                missing.push(`Discount percentage must be less than 100% for ${pLabel}`);
              } else if ((p.discountType === "FIXED_AMOUNT" || p.discountType === "FIXED") && tm.rate && dv >= Number(tm.rate)) {
                missing.push(`Fixed discount must be less than standard rate for ${pLabel}`);
              }
              if (!p.effectiveFrom) missing.push(`Start date for ${pLabel}`);
              if (!p.effectiveTo) missing.push(`End date for ${pLabel}`);
              if (p.effectiveFrom && p.effectiveTo && p.effectiveFrom > p.effectiveTo) {
                missing.push(`Start date cannot be after end date for ${pLabel}`);
              }
            }

            for (let i = 0; i < periods.length; i++) {
              for (let j = i + 1; j < periods.length; j++) {
                const a = periods[i];
                const b = periods[j];
                if (a.effectiveFrom && a.effectiveTo && b.effectiveFrom && b.effectiveTo) {
                  if (a.effectiveFrom <= b.effectiveTo && a.effectiveTo >= b.effectiveFrom) {
                    missing.push(`Discount periods "${a.periodName || `#${i + 1}`}" and "${b.periodName || `#${j + 1}`}" overlap`);
                  }
                }
              }
            }
          } else if (tm.hasDiscount) {
            const dv = Number(tm.discountValue);
            if (!tm.discountValue || Number.isNaN(dv) || dv <= 0) {
              missing.push("Valid positive discount value");
            } else if (tm.discountType === "PERCENTAGE" && dv >= 100) {
              missing.push("Discount percentage must be less than 100%");
            } else if ((tm.discountType === "FIXED_AMOUNT" || tm.discountType === "FIXED") && dv >= Number(tm.rate)) {
              missing.push("Fixed discount must be less than standard rate");
            }
            if (tm.discountStartDate && tm.discountEndDate && tm.discountStartDate > tm.discountEndDate) {
              missing.push("Discount Start Date cannot be after Discount End Date");
            }
          }
        } else if (config.billingMode === "ROLE_BASED") {
          const roles = config.timeAndMaterial?.roles || [];
          if (roles.length === 0) missing.push("At least one role-based rate");
          else {
            if (!roles.every((r) => Boolean((r.role || r.roleName) && r.rate && r.ratePeriod))) {
              missing.push("Role, Rate, and Rate Period for every role row");
            }
            const invalidRate = roles.some((r) => Number(r.rate) <= 0);
            if (invalidRate) missing.push("Rate must be greater than 0 for all roles");

            const roleNames = roles.map((r) => String(r.roleName || r.role || "").trim().toLowerCase()).filter(Boolean);
            if (new Set(roleNames).size !== roleNames.length) {
              missing.push("Role names must be unique for all roles");
            }

            for (const r of roles) {
              const roleTitle = r.roleName || r.role || "role";
              const periods = Array.isArray(r.discountPeriods) ? r.discountPeriods : [];
              if (periods.length > 0) {
                for (let pi = 0; pi < periods.length; pi++) {
                  const p = periods[pi];
                  if (!p.periodName?.trim()) {
                    missing.push(`Period name for ${roleTitle} period #${pi + 1}`);
                  }
                  const dv = Number(p.discountValue);
                  if (p.discountValue === "" || p.discountValue === null || Number.isNaN(dv) || dv <= 0) {
                    missing.push(`Valid positive discount value for ${roleTitle} "${p.periodName || `#${pi + 1}`}"`);
                  } else if (p.discountType === "PERCENTAGE" && dv >= 100) {
                    missing.push(`Discount percentage must be less than 100% for ${roleTitle} "${p.periodName || `#${pi + 1}`}"`);
                  } else if ((p.discountType === "FIXED_AMOUNT" || p.discountType === "FIXED") && dv >= Number(r.rate)) {
                    missing.push(`Fixed discount must be less than base rate for ${roleTitle} "${p.periodName || `#${pi + 1}`}"`);
                  }
                  if (!p.effectiveFrom || !p.effectiveTo) {
                    missing.push(`Start and End dates for ${roleTitle} "${p.periodName || `#${pi + 1}`}"`);
                  } else if (p.effectiveFrom > p.effectiveTo) {
                    missing.push(`Start date cannot be after end date for ${roleTitle} "${p.periodName || `#${pi + 1}`}"`);
                  }
                }
                for (let i = 0; i < periods.length; i++) {
                  for (let j = i + 1; j < periods.length; j++) {
                    const a = periods[i];
                    const b = periods[j];
                    if (a.effectiveFrom && a.effectiveTo && b.effectiveFrom && b.effectiveTo) {
                      if (a.effectiveFrom <= b.effectiveTo && a.effectiveTo >= b.effectiveFrom) {
                        missing.push(`Discount periods overlap for ${roleTitle} ("${a.periodName || `#${i + 1}`}" and "${b.periodName || `#${j + 1}`}")`);
                      }
                    }
                  }
                }
              } else if (r.hasDiscount || (r.discountType && r.discountType !== "NONE" && r.discountValue)) {
                const dv = Number(r.discountValue);
                if (Number.isNaN(dv) || dv <= 0) {
                  missing.push(`Valid discount value for role ${roleTitle}`);
                } else if (r.discountType === "PERCENTAGE" && dv >= 100) {
                  missing.push(`Discount percentage must be less than 100% for role ${roleTitle}`);
                } else if ((r.discountType === "FIXED_AMOUNT" || r.discountType === "FIXED") && dv >= Number(r.rate)) {
                  missing.push(`Fixed discount must be less than rate for role ${roleTitle}`);
                }
                if (r.discountStartDate && r.discountEndDate && r.discountStartDate > r.discountEndDate) {
                  missing.push(`Discount Start Date cannot be after End Date for role ${roleTitle}`);
                }
              }
            }
          }
        }
      } else if (config.billingType === "RECURRING") {
        const recurring = config.recurring || {};
        const billingContext = project.billingContext || "PROJECT";
        const isProductService = billingContext === "PRODUCT_SERVICE";
        const projectStartDate = isProductService ? null : project.startDate;
        const projectEndDate = isProductService ? null : project.endDate;

        const contractValueSource = recurring.contractValueSource || (isProductService ? "MANUAL" : "PMS");
        const isPmsSource = contractValueSource === "PMS";

        if (isPmsSource) {
          const projectBudgetNum = Number(project.projectBudget);
          const projectBudgetIsBlank =
            project.projectBudget === "" ||
            project.projectBudget === null ||
            project.projectBudget === undefined ||
            Number.isNaN(projectBudgetNum) ||
            projectBudgetNum <= 0;
          if (projectBudgetIsBlank) {
            missing.push("Project Budget is not available for the selected project");
          }
        } else {
          const contractValue = Number(recurring.contractValue);
          if (recurring.contractValue === "" || recurring.contractValue === null || recurring.contractValue === undefined) {
            missing.push("Manual Budget");
          } else if (Number.isNaN(contractValue) || contractValue <= 0) {
            missing.push("Manual Budget must be greater than 0");
          }
        }

        if (!recurring.recurringStartDate) missing.push("Effective From");
        if (!recurring.recurringEndDate) missing.push("Effective To");
        if (
          recurring.recurringStartDate &&
          projectStartDate &&
          recurring.recurringStartDate < projectStartDate
        ) {
          missing.push("Effective From must be on or after the Project Start Date");
        }
        if (
          recurring.recurringEndDate &&
          projectEndDate &&
          recurring.recurringEndDate > projectEndDate
        ) {
          missing.push("Effective To must be on or before the Project End Date");
        }
        if (
          recurring.recurringStartDate &&
          recurring.recurringEndDate &&
          recurring.recurringEndDate < recurring.recurringStartDate
        ) {
          missing.push("Effective To must be on or after Effective From");
        }
      } else if (config.billingType === "FIXED_PRICE") {
        const fixedPrice = config.fixedPrice || {};
        if (!fixedPrice.totalContractValue) missing.push("Contract Value");
        // Fixed Price details are persisted immediately by their own "Save Fixed
        // Price Details" button, not by the final Create/Submit — so the user must
        // have successfully saved before this step lets them continue.
        else if (!fixedPrice.fixedPriceConfigurationId) missing.push("Save Fixed Price Details before continuing");

        const contractValue = Number(fixedPrice.totalContractValue) || 0;
        const retentionPercent = Number(fixedPrice.retentionPercent);
        const hasRetention =
          fixedPrice.retentionPercent !== "" &&
          fixedPrice.retentionPercent !== null &&
          fixedPrice.retentionPercent !== undefined;
        if (hasRetention && (Number.isNaN(retentionPercent) || retentionPercent < 0 || retentionPercent > 100)) {
          missing.push("Retention % must be between 0 and 100");
        }

        const advanceReceived = Number(fixedPrice.advanceReceived);
        const hasAdvance =
          fixedPrice.advanceReceived !== "" &&
          fixedPrice.advanceReceived !== null &&
          fixedPrice.advanceReceived !== undefined;
        if (hasAdvance) {
          if (Number.isNaN(advanceReceived) || advanceReceived < 0) {
            missing.push("Advance Received cannot be negative");
          } else {
            const retentionAmount =
              hasRetention && retentionPercent > 0 ? contractValue * (retentionPercent / 100) : 0;
            const billableAmount = contractValue - retentionAmount;
            if (advanceReceived > billableAmount) {
              missing.push("Advance Received cannot exceed the Billable Amount");
            }
          }
        }
      } else if (config.billingType === "MILESTONE") {
        if ((config.milestones || []).length === 0) missing.push("At least one Milestone");
      } else if (config.billingType === "MILESTONE_PLAN") {
        const milestonePlan = config.milestonePlan || {};
        const paymentStructure = milestonePlan.paymentStructure || "FULL_PAYMENT";
        const entries = milestonePlan.entries || [];

        // Milestone Plan has no separate Total Contract Value input — Project
        // Budget (already shown in Project Financials, same `project` object
        // used by the Recurring/PMS check above) is the single source of
        // truth for the contract amount. Validate that instead of
        // milestonePlan.totalContractValue, which is just a derived mirror of
        // it (see MilestonePlanForm's totalContractValueNum) and must never
        // gate Next on its own.
        const projectBudgetNum = Number(project.projectBudget);
        const projectBudgetIsBlank =
          project.projectBudget === "" ||
          project.projectBudget === null ||
          project.projectBudget === undefined ||
          Number.isNaN(projectBudgetNum) ||
          projectBudgetNum <= 0;
        if (projectBudgetIsBlank) {
          missing.push("Project Budget is not available for the selected project");
        }
        // Milestone Plan details are persisted immediately by their own "Save
        // Milestone Plan Details" button, not by the final Create/Submit — so
        // the user must have successfully saved before this step lets them
        // continue (mirrors Fixed Price's fixedPriceConfigurationId check).
        else if (!milestonePlan.milestonePlanId) missing.push("Save Milestone Plan Details before continuing");

        if (paymentStructure === "FULL_PAYMENT") {
          if (!entries[0]?.billingDate) missing.push("Billing Date");
        } else if (paymentStructure === "MILESTONES") {
          if (entries.length === 0) {
            missing.push("At least one Milestone");
          } else {
            const hasInvalidPercentage = entries.some((entry) => {
              const percentNum = Number(entry.percentage);
              const decimalPlaces = (entry.percentage?.toString().split(".")[1] || "").length;
              return (
                entry.percentage === "" ||
                entry.percentage === null ||
                entry.percentage === undefined ||
                Number.isNaN(percentNum) ||
                percentNum <= 0 ||
                percentNum > 100 ||
                decimalPlaces > 2
              );
            });
            if (hasInvalidPercentage) missing.push("Percentage (greater than 0 and up to 100 with at most 2 decimal places) for every milestone");

            const hasMissingDate = entries.some((entry) => !entry.billingDate);
            if (hasMissingDate) missing.push("Billing Date for every milestone");

            const dates = entries.map((e) => e.billingDate).filter(Boolean);
            const hasDuplicateDates = new Set(dates).size !== dates.length;
            if (hasDuplicateDates) missing.push("Each milestone must have a unique billing date");

            const totalPercentage = entries.reduce((sum, entry) => sum + (Number(entry.percentage) || 0), 0);
            if (!hasInvalidPercentage && totalPercentage > 100.001) {
              missing.push("Total milestone percentage cannot exceed 100%");
            }
          }
        } else if (entries.length === 0) {
          missing.push("At least one Installment");
        } else {
          const hasInvalidPercentage = entries.some((entry) => {
            const percentNum = Number(entry.percentage);
            return (
              entry.percentage === "" ||
              entry.percentage === null ||
              entry.percentage === undefined ||
              Number.isNaN(percentNum) ||
              percentNum <= 0 ||
              percentNum > 100
            );
          });
          if (hasInvalidPercentage) missing.push("Percentage (greater than 0 and up to 100) for every installment");

          const hasMissingDate = entries.some((entry) => !entry.billingDate);
          if (hasMissingDate) missing.push("Billing Date for every installment");

          const totalPercentage = entries.reduce((sum, entry) => sum + (Number(entry.percentage) || 0), 0);
          if (!hasInvalidPercentage && Math.abs(totalPercentage - 100) > 0.01) {
            missing.push("Total installment percentage must equal 100%");
          }
        }
      }
      break;
    }
    case 3: {
      const controls = data.controls || {};
      if (controls.autoInvoiceGeneration === undefined || controls.autoInvoiceGeneration === null) {
        missing.push("Invoice Generation Mode");
      }
      // Tax Region is no longer asked for: the backend assigns it (Telangana by default).
      if (controls.autoInvoiceGeneration === true) {
        const day = parseInt(controls.invoiceGenerationDay, 10);
        if (Number.isNaN(day) || day < 1 || day > 31) missing.push("Generation Day (1-31)");
      }
      if (!controls.paymentTermId) missing.push("Payment Terms");
      break;
    }
    default:
      break;
  }
  return missing;
}

function getStepValidationMessage(step, data) {
  const missing = getMissingFields(step, data);
  if (missing.length === 0) return null;
  return `Please complete the following before continuing: ${missing.join(", ")}.`;
}

// The backend's minimum requirement for POST .../draft — clientId, projectId, and
// billingTypeId. Called before every draft-creation attempt so a wizard with empty
// or partially-filled data never reaches the API (see the empty-payload bug this
// guards against).
function getDraftGuardMessage(wizardData) {
  const projectInfo = wizardData.projectInfo || {};
  const billingConfig = wizardData.billingConfig || {};
  const isProductService = projectInfo.billingContext === "PRODUCT_SERVICE";
  if (!projectInfo.clientId && !projectInfo.clientName) return "Please select a Client before continuing.";
  if (!isProductService && !projectInfo.projectId) return "Please select a Project before continuing.";
  if (!billingConfig.billingTypeId) return "Please select a Billing Type before continuing.";
  return null;
}

export default function NewConfigurationWizard() {
  const navigate = useNavigate();
  const { configId } = useParams();
  const [searchParams] = useSearchParams();
  const initialMode = searchParams.get("mode");

  const [currentStep, setCurrentStep] = useState(1);
  const [wizardData, setWizardData] = useState(INITIAL_WIZARD_DATA);
  const [loadingExisting, setLoadingExisting] = useState(Boolean(configId));
  const [viewOnly, setViewOnly] = useState(initialMode === "view");
  const [saving, setSaving] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  // Latest status of the review step's "Tax (automatic)" panel; informational, it never blocks a draft save.
  const taxStatusRef = useRef(null);
  const handleTaxStatusChange = useCallback((status) => {
    taxStatusRef.current = status;
  }, []);
  const [confirmIncompleteTax, setConfirmIncompleteTax] = useState(false);
  const [savedConfigId, setSavedConfigId] = useState(extractBillingConfigurationId(configId));
  const [approvalStatus, setApprovalStatus] = useState(null);
  const [billingStatus, setBillingStatus] = useState(null);
  const [creatingDraft, setCreatingDraft] = useState(false);
  // Currency master list (real UUID currencyId per currency code) — the only
  // currency master source in this codebase, see toolPricingService.getActiveCurrencies.
  const [currencyMasterList, setCurrencyMasterList] = useState([]);

  // Editing an already-submitted (non-Draft) configuration should only ever
  // update that record, never re-run the create/submit-for-approval flow.
  const isEditingExisting = Boolean(configId) && Boolean(approvalStatus) && approvalStatus !== "DRAFT";
  // Re-approval workflow: saving an APPROVED configuration makes the backend
  // snapshot the approved version and move it to PENDING_APPROVAL. The
  // frontend keeps no versioning of its own — it only avoids the Draft-only
  // endpoints for such a record (see ensureBillingConfigurationId) and tells
  // the user the save starts a re-approval cycle.
  const isEditingApproved = isEditingExisting && approvalStatus === "APPROVED";
  // A PENDING_APPROVAL configuration is edited in place, like an APPROVED one:
  // it is no longer a draft, so it must also stay off the Draft-only endpoints
  // (PUT .../draft via Save Draft or ensureBillingConfigurationId).
  const isEditingPendingApproval = isEditingExisting && approvalStatus === "PENDING_APPROVAL";
  const isEditingSubmitted = isEditingApproved || isEditingPendingApproval;

  // Editing an existing configuration needs the backend EDIT lock before the
  // form is shown; a refused lock (409 or any failure) keeps the user on the
  // read-only view. Viewing never takes a lock — it only reads lock status
  // (GET) so Edit can be disabled while someone else holds it. The heartbeat
  // lives here, in the parent session, so changing steps or saving a child
  // section (rate card, fixed price, recurring, milestone, schedule) never
  // touches the lock. It is released only on unmount, i.e. when final save,
  // save draft, cancel or back leave the workflow. A brand-new configuration
  // (no configId) never takes a lock.
  const [editLockReady, setEditLockReady] = useState(false);
  const recordLock = useRecordLock(RECORD_LOCK_RESOURCE.BILLING_CONFIGURATION, {
    watchResourceId: viewOnly && configId ? configId : null,
  });
  const { acquire: acquireRecordLock } = recordLock;
  const editLockLost = Boolean(configId) && !viewOnly && recordLock.lockLost;

  // A protected mutation answered 409: the backend message is already in the
  // toast; re-read the lock so the banner/disabled state catches up. Unsaved
  // form state is left as it is.
  const handleLockConflict = (error) => {
    if (error?.response?.status === 409 && configId) recordLock.handleMutationConflict(configId);
  };

  useEffect(() => {
    if (!configId || viewOnly) return undefined;
    let cancelled = false;
    acquireRecordLock(configId, RECORD_LOCK_ACTION.EDIT).then((result) => {
      if (cancelled) return;
      if (result.acquired) setEditLockReady(true);
      else if (!result.cancelled) setViewOnly(true);
    });
    return () => {
      cancelled = true;
    };
  }, [configId, viewOnly, acquireRecordLock]);

  const handleStartEdit = async () => {
    const result = await acquireRecordLock(configId, RECORD_LOCK_ACTION.EDIT);
    if (result.acquired) {
      setEditLockReady(true);
      setViewOnly(false);
    }
    return result;
  };

  // A Recurring configuration with no recurring term has nothing to bill (how AIRS and ALTO ended up
  // approved with no occurrences). Whatever its status, the view offers "Add recurring details", which
  // opens the edit flow on the Billing step. Once the details are saved on a configuration that is past
  // Draft, the backend sends it back to Pending Approval, and the user is told so.
  const [addingRecurringDetails, setAddingRecurringDetails] = useState(false);
  const recurringConfigurationId = wizardData.billingConfig?.recurring?.recurringConfigurationId || null;
  const isMissingRecurringDetails =
    Boolean(configId) &&
    wizardData.billingConfig?.billingType === "RECURRING" &&
    !recurringConfigurationId &&
    !wizardData.billingConfig?.recurringLoadFailed;
  const needsReapprovalAfterRecurringSave = Boolean(approvalStatus) && approvalStatus !== "DRAFT";
  const RECURRING_REAPPROVAL_MESSAGE =
    "Recurring details saved. This configuration is back in Pending Approval and must be approved again before its billing occurrences are created.";

  const handleAddRecurringDetails = async () => {
    setAddingRecurringDetails(true);
    const result = await handleStartEdit();
    if (result?.acquired) setCurrentStep(2);
    else setAddingRecurringDetails(false);
  };

  // The recurring term is saved from the Billing step itself ("Save recurring details"); tell the user
  // about re-approval as soon as it exists, not only when they finish the wizard.
  const recurringNoticeShown = useRef(false);
  useEffect(() => {
    if (!addingRecurringDetails || !recurringConfigurationId || recurringNoticeShown.current) return;
    recurringNoticeShown.current = true;
    if (needsReapprovalAfterRecurringSave) showStatusToast(RECURRING_REAPPROVAL_MESSAGE, "info");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [addingRecurringDetails, recurringConfigurationId]);

  useEffect(() => {
    if (!configId) return;

    let isMounted = true;
    const loadConfiguration = async () => {
      try {
        const result = await fetchBillingConfigurationById(configId);
        if (!isMounted || !result) return;

        const { summary, detail } = result;
        if (detail) {
          // detail.projectInfo already carries the canonical selected project
          // for the saved projectId (getBillingConfigurationById resolves it
          // through normalizeProject/mergeProjectSources — the same pipeline
          // ProjectStep uses for a NEW configuration), so it is applied once
          // here and nothing later re-initializes it.
          setWizardData((prev) => ({
            ...prev,
            ...detail,
          }));
        }
        setSavedConfigId(summary.id || configId);
        setApprovalStatus(summary.approvalStatus || null);
        setBillingStatus(summary.billingStatus || null);
        setCurrentStep(summary.approvalStatus === "DRAFT" ? Math.min(summary.currentStep || 1, STEPS.length) : STEPS.length);
      } catch (error) {
        if (!isMounted) return;
        showStatusToast(getApiErrorMessage(error, "Failed to load billing configuration."), "error");
        navigate(CONFIGURATIONS_PATH);
      } finally {
        if (isMounted) setLoadingExisting(false);
      }
    };

    loadConfiguration();

    return () => {
      isMounted = false;
    };
  }, [configId, navigate]);

  // Background polling for latest Billing Configuration data while viewing (every 12 seconds)
  useEffect(() => {
    if (!configId || !viewOnly) return undefined;

    const refreshData = async () => {
      if (document.visibilityState === "hidden" || saving || submitting) return;
      try {
        const result = await fetchBillingConfigurationById(configId);
        if (result?.detail) {
          setWizardData((prev) => ({
            ...prev,
            ...result.detail,
          }));
        }
        if (result?.summary) {
          setApprovalStatus(result.summary.approvalStatus || null);
          setBillingStatus(result.summary.billingStatus || null);
        }
      } catch {
        // Silent background polling
      }
    };

    const interval = setInterval(refreshData, 12_000);
    return () => clearInterval(interval);
  }, [configId, viewOnly, saving, submitting]);

  useEffect(() => {
    let isMounted = true;
    getActiveCurrencies()
      .then((currencies) => {
        if (isMounted) setCurrencyMasterList(Array.isArray(currencies) ? currencies : []);
      })
      .catch(() => {
        if (isMounted) setCurrencyMasterList([]);
      });
    return () => {
      isMounted = false;
    };
  }, []);

  // The backend's CurrencyMaster.currencyId is a UUID, not the small integer this
  // wizard used to fabricate from the currency code. Once the currency master list
  // has loaded and the project's/user's currency code is known, resolve it to the
  // real currencyId and stamp it onto projectInfo so buildBillingConfigurationRequestPayload
  // can send it verbatim instead of guessing.
  useEffect(() => {
    if (currencyMasterList.length === 0) return;

    const code = String(
      wizardData.projectInfo?.projectBudgetCurrency || wizardData.projectInfo?.currency || ""
    )
      .trim()
      .toUpperCase();
    if (!code) return;

    const match = currencyMasterList.find(
      (currency) => String(currency.currencyCode || "").trim().toUpperCase() === code
    );
    const matchedId = match?.currencyId || null;
    if (!matchedId || matchedId === wizardData.projectInfo?.currencyId) return;

    setWizardData((prev) => ({
      ...prev,
      projectInfo: {
        ...prev.projectInfo,
        currencyId: matchedId,
      },
    }));
  }, [
    currencyMasterList,
    wizardData.projectInfo?.projectBudgetCurrency,
    wizardData.projectInfo?.currency,
    wizardData.projectInfo?.currencyId,
  ]);

  const handleBack = () => setCurrentStep((step) => Math.max(step - 1, 1));

  // Safety net: if for some reason the automatic draft creation effect (below,
  // near ensureBillingConfigurationId) hasn't produced a billingConfigurationId by
  // the time the user leaves Step 2 — where billing type and frequency are chosen —
  // make one more attempt before letting them reach Fixed Price Save, since that
  // button never creates the draft itself.
  const ensureDraftBeforeLeavingStep2 = async () => {
    if (savedConfigId) return true;
    setCreatingDraft(true);
    try {
      const newId = await ensureBillingConfigurationId();
      return Boolean(newId);
    } catch (error) {
      showStatusToast(getApiErrorMessage(error, "Failed to create billing configuration draft."), "error");
      return false;
    } finally {
      setCreatingDraft(false);
    }
  };

  const handleNext = async () => {
    const validationMessage = getStepValidationMessage(currentStep, wizardData);
    if (validationMessage) {
      if (currentStep === 2) {
        setWizardData((prev) => ({
          ...prev,
          billingConfig: {
            ...prev.billingConfig,
            _validateTrigger: Date.now(),
            timeAndMaterial: {
              ...(prev.billingConfig?.timeAndMaterial || {}),
              _validateTrigger: Date.now(),
            },
          },
        }));
      }
      showStatusToast(validationMessage, "warning");
      return;
    }
    if (currentStep === 2 && !(await ensureDraftBeforeLeavingStep2())) return;
    setCurrentStep((step) => Math.min(step + 1, STEPS.length));
  };

  const handleStepClick = async (stepId) => {
    if (stepId < currentStep) {
      setCurrentStep(stepId);
      return;
    }
    const validationMessage = getStepValidationMessage(currentStep, wizardData);
    if (validationMessage) {
      if (currentStep === 2) {
        setWizardData((prev) => ({
          ...prev,
          billingConfig: {
            ...prev.billingConfig,
            _validateTrigger: Date.now(),
            timeAndMaterial: {
              ...(prev.billingConfig?.timeAndMaterial || {}),
              _validateTrigger: Date.now(),
            },
          },
        }));
      }
      showStatusToast(validationMessage, "warning");
      return;
    }
    if (currentStep === 2 && stepId > 2 && !(await ensureDraftBeforeLeavingStep2())) return;
    setCurrentStep(stepId);
  };

  const handleProjectInfoChange = (projectInfo) => {
    setWizardData((prev) => {
      const setupMode = projectInfo.projectSource === "ENTERPRISE" ? "EXISTING" : "STANDALONE";
      const nextBillingType = projectInfo.billingType || prev.billingConfig.billingType;
      const projectChanged =
        String(projectInfo.projectId || "") !== String(prev.projectInfo.projectId || "");
      const resetRecurringFrequency =
        nextBillingType === "RECURRING" &&
        (prev.billingConfig.billingType !== "RECURRING" || projectChanged);

      // We do not preselect any billingMode. Let the user explicitly choose it on Step 2.
      let billingMode = prev.billingConfig.billingMode;
      if (projectInfo.billingType !== prev.projectInfo.billingType) {
        billingMode = "";
      }

      return {
        ...prev,
        setupMode,
        projectInfo,
        billingConfig: {
          ...prev.billingConfig,
          billingType: nextBillingType,
          billingFrequency:
            nextBillingType === "RECURRING"
              ? resetRecurringFrequency
                ? ""
                : prev.billingConfig.billingFrequency || ""
              : projectInfo.billingFrequency || prev.billingConfig.billingFrequency,
          ...(resetRecurringFrequency
            ? { billingFrequencyId: "", billingFrequencyName: "" }
            : {}),
          billingMode,
        },
      };
    });
  };

  const handleBillingConfigChange = (billingConfig) => setWizardData((prev) => ({ ...prev, billingConfig }));
  const handleControlsChange = (controls) => setWizardData((prev) => ({ ...prev, controls }));

  // Merges a newly-assigned billingConfigurationId into wizard state and returns it.
  const applyBillingConfigurationId = (nextId) => {
    if (!nextId) return nextId;
    setSavedConfigId(nextId);
    setWizardData((prev) => ({
      ...prev,
      billingConfigurationId: nextId,
      billingConfig: {
        ...prev.billingConfig,
        billingConfigurationId: nextId,
        id: nextId,
      },
    }));
    // [5] Stored in savedConfigId + wizardData.billingConfigurationId +
    // wizardData.billingConfig.{billingConfigurationId,id}.
    console.log("[NewConfigurationWizard] billingConfigurationId stored in wizard state:", nextId);
    return nextId;
  };

  const persistDraft = async () => {
    const result = await saveDraftConfiguration(wizardData, savedConfigId);
    const nextId =
      extractBillingConfigurationId(result) ||
      extractBillingConfigurationId(wizardData.billingConfigurationId) ||
      savedConfigId;
    return applyBillingConfigurationId(nextId);
  };

  // Returns the existing billingConfigurationId immediately, or creates just the
  // parent billing configuration record (not a full draft save) and returns the
  // id it's assigned. Used by the TM rate card save buttons so they never have to
  // block on a separate "Save Draft" click when the parent config doesn't exist yet.
  // Deliberately avoids saveDraftConfiguration here: that also bulk-syncs every TM
  // rate card row (and deletes any absent from wizard state), which would race with
  // the single-row create/update the rate card button is about to perform itself.
  const ensureBillingConfigurationId = async () => {
    // An APPROVED or PENDING_APPROVAL configuration is not a draft — never
    // re-push it through PUT .../draft. Its parent record already exists with
    // valid ids; its field changes are persisted (and, for APPROVED,
    // snapshotted by the backend) by the final Update Billing Setup save.
    if (savedConfigId && isEditingSubmitted) return savedConfigId;
    if (savedConfigId) {
      // The draft may have been created (below) before billingFrequencyId —
      // or a later billingTypeId change — was known; re-push the current
      // wizard selection onto the already-created parent record so it's
      // never stale by the time a sub-configuration (Fixed Price, Recurring,
      // TM rate card) is created against it.
      const syncedId = await syncBillingConfigurationDraft(wizardData, savedConfigId);
      return applyBillingConfigurationId(syncedId) || savedConfigId;
    }
    const guardMessage = getDraftGuardMessage(wizardData);
    if (guardMessage) {
      showStatusToast(guardMessage, "warning");
      return null;
    }
    const nextId = await ensureBillingConfigurationDraft(wizardData);
    return applyBillingConfigurationId(nextId);
  };

  // BillingConfigurationDraftRequestDto only actually requires clientId, projectId,
  // and billingTypeId (see getDraftGuardMessage) — billingFrequencyId/currency/
  // currencyId are NOT required by the draft endpoint. Gating draft creation on
  // currencyId in particular was wrong: that UUID comes from a cross-service lookup
  // (Expense Management's /xms/admin/currencies, a different backend entirely — see
  // the currency-master effect above) which can fail or never resolve for reasons
  // unrelated to this wizard, and doing so silently blocked the draft POST forever,
  // which is why billingConfigurationId was never created and FixedPriceForm's
  // "billing configuration id is missing" guard tripped. Fire as soon as the three
  // DTO-required fields are present; currencyId/billingFrequencyId ride along in the
  // payload if already resolved by then, and reach the backend later via Save Draft/
  // Next otherwise.
  const draftCreationInFlightRef = useRef(false);

  useEffect(() => {
    if (configId || savedConfigId || draftCreationInFlightRef.current) return;

    const projectInfo = wizardData.projectInfo || {};
    const billingConfig = wizardData.billingConfig || {};
    const clientId = projectInfo.clientId || projectInfo.clientName;
    const projectId = projectInfo.projectId;
    const billingTypeId = billingConfig.billingTypeId;
    // PRODUCT_SERVICE never has a projectId (see getDraftGuardMessage) — only
    // clientId/billingTypeId gate draft creation in that case.
    const isProductService = projectInfo.billingContext === "PRODUCT_SERVICE";

    if (!clientId || (!isProductService && !projectId) || !billingTypeId) return;

    // [1] clientId/projectId/billingTypeId available — draft creation can proceed.
    console.log("[NewConfigurationWizard] draft-required fields ready:", {
      clientId,
      projectId,
      billingTypeId,
      billingFrequencyId: billingConfig.billingFrequencyId,
      currency: projectInfo.projectBudgetCurrency || projectInfo.currency,
      currencyId: projectInfo.currencyId,
    });

    let cancelled = false;
    draftCreationInFlightRef.current = true;
    setCreatingDraft(true);

    ensureBillingConfigurationId()
      .catch((error) => {
        if (!cancelled) {
          showStatusToast(getApiErrorMessage(error, "Failed to create billing configuration draft."), "error");
        }
      })
      .finally(() => {
        draftCreationInFlightRef.current = false;
        if (!cancelled) setCreatingDraft(false);
      });

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    configId,
    savedConfigId,
    wizardData.projectInfo?.clientId,
    wizardData.projectInfo?.clientName,
    wizardData.projectInfo?.projectId,
    wizardData.projectInfo?.billingContext,
    wizardData.billingConfig?.billingTypeId,
  ]);

  const handleSaveDraft = async () => {
    setSaving(true);
    try {
      await persistDraft();
      showStatusToast("Draft saved successfully.", "success");
      navigate(CONFIGURATIONS_PATH);
    } catch (error) {
      showStatusToast(getApiErrorMessage(error, "Failed to save draft."), "error");
      handleLockConflict(error);
    } finally {
      setSaving(false);
    }
  };

  const handleCancel = () => navigate(CONFIGURATIONS_PATH);

  // The message follows the status the backend actually returned — e.g. an
  // edited APPROVED configuration comes back PENDING_APPROVAL — rather than a
  // status transition assumed here.
  const getFinalSaveMessage = (response) => {
    if (!isEditingExisting) return "Billing setup submitted for approval successfully.";
    if (addingRecurringDetails && needsReapprovalAfterRecurringSave) return RECURRING_REAPPROVAL_MESSAGE;
    const resultingStatus = String(response?.approvalStatus || response?.data?.approvalStatus || "").trim().toUpperCase();
    return resultingStatus === "PENDING_APPROVAL" && approvalStatus !== "PENDING_APPROVAL"
      ? "Changes submitted for approval. Billing stays inactive until Finance approves them."
      : "Billing setup updated successfully.";
  };

  // An edited PENDING_APPROVAL configuration normally stays PENDING_APPROVAL,
  // so the Checker reviews the updated values. If the backend instead reverts
  // it to DRAFT, re-submit it through the existing submit action so it never
  // sits outside the approval queue.
  const resubmitIfRevertedToDraft = async (response, billingConfigurationId) => {
    if (!isEditingPendingApproval) return;
    const resultingStatus = String(response?.approvalStatus || response?.data?.approvalStatus || "").trim().toUpperCase();
    if (resultingStatus === "DRAFT") {
      await submitConfigurationForApproval(billingConfigurationId);
    }
  };

  // Submitting with an incomplete tax setup is allowed, after the user confirms it.
  const handleSubmitClick = () => {
    if (TAX_PREVIEW_INCOMPLETE.includes(taxStatusRef.current)) {
      setConfirmIncompleteTax(true);
      return;
    }
    handleFinalSubmit();
  };

  const handleFinalSubmit = async () => {
    // Fixed Price creation is its own flow: the Fixed Price record itself is already
    // saved (immediately, via the "Save Fixed Price Details" button on the Fixed
    // Price screen) before the user can even reach this step — see the
    // fixedPriceConfigurationId check in getMissingFields. So final submit here only
    // persists the Billing Configuration record; it never calls the Fixed Price API.
    // Editing an already-submitted config (isEditingExisting) just persists the
    // update in place — it never re-submits for approval.
    const isFixedPriceCreate = wizardData.billingConfig?.billingType === "FIXED_PRICE" && !isEditingExisting;
    // Same story for Milestone Plan: its record is already saved immediately via
    // the "Save Milestone Plan Details" button — see the milestonePlanId check
    // in getMissingFields. Final submit here must never call the Milestone Plan
    // API a second time.
    const isMilestonePlanCreate = wizardData.billingConfig?.billingType === "MILESTONE_PLAN" && !isEditingExisting;

    setSubmitting(true);
    try {
      if (isFixedPriceCreate || isMilestonePlanCreate) {
        // isDraftSave: false persists via the plain PUT .../{id} (not
        // .../draft) — this is the final save before submitting for approval.
        const { configResponse, configId } = await saveBillingConfigurationRecord(wizardData, savedConfigId, {
          isDraftSave: false,
        });
        const billingConfigurationId =
          configId ||
          extractBillingConfigurationId(configResponse) ||
          extractBillingConfigurationId(wizardData.billingConfigurationId) ||
          savedConfigId;

        if (!billingConfigurationId) {
          throw new Error("Billing configuration was saved, but the response did not include a configuration id.");
        }

        setSavedConfigId(billingConfigurationId);
        setWizardData((prev) => ({
          ...prev,
          billingConfigurationId,
          billingConfig: {
            ...prev.billingConfig,
            billingConfigurationId,
            id: billingConfigurationId,
          },
        }));

        // A brand-new configuration still starts in DRAFT — submit it for
        // Finance Manager approval. Editing an already-submitted/approved one
        // only persists the update and does not re-trigger the workflow.
        if (!isEditingExisting) {
          await submitConfigurationForApproval(billingConfigurationId);
        } else {
          await resubmitIfRevertedToDraft(configResponse, billingConfigurationId);
        }

        showStatusToast(getFinalSaveMessage(configResponse), "success");
        navigate(CONFIGURATIONS_PATH);
        return;
      }

      // Let a real save failure (e.g. a backend validation error) surface as-is via
      // the outer catch below — swallowing it here and falling through to the
      // "missing configuration id" message would hide the actual error from the user.
      // isDraftSave: false persists via the plain PUT .../{id} (not .../draft) —
      // this is the final save before submitting for approval.
      const saveResult = await saveDraftConfiguration(wizardData, savedConfigId, { isDraftSave: false });
      const billingConfigurationId =
        extractBillingConfigurationId(saveResult) ||
        extractBillingConfigurationId(wizardData.billingConfigurationId) ||
        savedConfigId;

      if (!billingConfigurationId) {
        throw new Error("Billing configuration was saved, but the response did not include a configuration id.");
      }

      setSavedConfigId(billingConfigurationId);
      setWizardData((prev) => ({
        ...prev,
        billingConfigurationId,
        billingConfig: {
          ...prev.billingConfig,
          billingConfigurationId,
          id: billingConfigurationId,
        },
      }));

      // A brand-new configuration still starts in DRAFT — submit it for
      // Finance Manager approval (PUT .../submit). There is no activation step
      // on the frontend: the backend alone decides billingStatus once a
      // Finance Manager approves. Editing an already-submitted/approved config
      // only persists the update and does not re-trigger the workflow.
      if (!isEditingExisting) {
        await submitConfigurationForApproval(billingConfigurationId);
      } else {
        await resubmitIfRevertedToDraft(saveResult, billingConfigurationId);
      }

      showStatusToast(getFinalSaveMessage(saveResult), "success");
      navigate(CONFIGURATIONS_PATH);
    } catch (error) {
      const fallbackMessage = isFixedPriceCreate
        ? "Failed to create billing configuration."
        : `Failed to ${isEditingExisting ? "update" : "submit"} billing configuration.`;
      showStatusToast(getApiErrorMessage(error, fallbackMessage), "error");
      handleLockConflict(error);
    } finally {
      setSubmitting(false);
    }
  };

  const isLastStep = currentStep === STEPS.length;
  // Native `disabled` only reflects an in-flight request — a step with missing
  // fields stays clickable so onNext can explain what's missing via toast.
  const nextDisabled = (isLastStep && (submitting || editLockLost)) || creatingDraft;
  const nextIncomplete = !isLastStep && !isStepValid(currentStep, wizardData);

  if (loadingExisting) {
    return (
      <div className="flex h-80 items-center justify-center">
        <Loader size="lg" />
      </div>
    );
  }

  if (configId && !viewOnly && !editLockReady) {
    return (
      <div className="flex h-80 flex-col items-center justify-center">
        <Loader />
        <p className="text-center text-sm text-slate-500">Acquiring lock...</p>
      </div>
    );
  }

  if (viewOnly) {
    // The review's own overview card is the page header — Back and Edit
    // Configuration live inside it rather than in a separate header card.
    return (
      <div className="mx-auto w-full max-w-6xl">
        <RecordLockOwnIndicator actionType={recordLock.ownLockAction(configId)} className="mb-3" />
        {isMissingRecurringDetails && (
          <div
            className="mb-3 flex flex-col gap-3 rounded-lg border border-amber-200 bg-amber-50/70 px-4 py-3 text-sm text-amber-900 sm:flex-row sm:items-center"
            role="alert"
            data-testid="missing-recurring-details"
          >
            <AlertTriangle className="h-5 w-5 shrink-0 text-amber-600" aria-hidden="true" />
            <p className="min-w-0 flex-1">
              This Recurring configuration has no recurring details, so nothing will be billed.
              {needsReapprovalAfterRecurringSave && " After you add them it goes back to Pending Approval and must be approved again before its occurrences are created."}
            </p>
            <Button variant="primary" size="small" onClick={handleAddRecurringDetails}>
              <Plus className="h-4 w-4" aria-hidden="true" /> Add recurring details
            </Button>
          </div>
        )}
        <ReviewActivateStep
          wizardData={wizardData}
          // Backend-reported changes awaiting approval (empty unless pending).
          pendingChanges={wizardData.changes}
          leading={<BackIconButton onClick={() => navigate(CONFIGURATIONS_PATH)} label="Back to Overview" showTooltip={false} />}
        />
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-6xl space-y-6 pb-8">
  {/* Header */}
  <div className="space-y-2">
    <div className="flex items-center gap-3">
      <BackIconButton onClick={handleCancel} label="Back to Billing Setups" />
      <div className="min-w-0 flex-1">
        <PageHeader
          title={configId ? "Edit Billing Configuration" : "Create Billing Configuration"}
          subtitle="Configure billing details for a project"
        />
      </div>
    </div>
    {configId && !editLockLost && (
      <RecordLockOwnIndicator actionType={recordLock.ownLockAction(configId)} />
    )}
  </div>

  {editLockLost && !recordLock.conflict && (
    <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50/70 px-4 py-2.5 text-xs text-amber-900" role="status">
      <Info className="mt-px h-4 w-4 shrink-0 text-amber-600" />
      <span>Your edit lock on this billing configuration has expired. Reload the page to continue editing.</span>
    </div>
  )}

  {/* Wizard Stepper */}
  <PageCard className="px-4 py-4 sm:px-6">
    <WizardStepper
      steps={STEPS}
      currentStep={currentStep}
      onStepClick={handleStepClick}
    />
  </PageCard>

  {/* Active Form Step Container */}
  <PageCard>
    <PageCardContent className="space-y-6 p-5 sm:p-6 lg:p-8">
      {/* Without the EDIT lock every section's controls (incl. child saves) are
          disabled, but what the user entered stays on screen. */}
      <fieldset disabled={editLockLost} className="m-0 min-w-0 space-y-6 border-0 p-0">
      {currentStep === 1 && (
        <ProjectStep
          value={wizardData.projectInfo}
          onChange={handleProjectInfoChange}
        />
      )}

      {currentStep === 2 && (
        <BillingConfigurationStep
          value={wizardData.billingConfig}
          onChange={handleBillingConfigChange}
          setupMode={wizardData.setupMode}
          projectInfo={wizardData.projectInfo}
          onProjectInfoChange={handleProjectInfoChange}
          ensureBillingConfigurationId={ensureBillingConfigurationId}
          // Billing Type is fixed once a configuration leaves Draft. It decides
          // which child record the configuration owns (rate card, fixed price,
          // recurring, milestone plan); switching it on a saved record would
          // orphan that record and invalidate what was already approved or sent
          // for approval. A Draft is still free to change type.
          billingTypeLocked={isEditingExisting}
        />
      )}

      {currentStep === 3 && (
        <BillingControlsStep
          value={wizardData.controls}
          onChange={handleControlsChange}
          wizardData={wizardData}
          clientId={wizardData.projectInfo?.clientId || ""}
          currencyCode={wizardData.projectInfo?.projectBudgetCurrency || wizardData.projectInfo?.currency || ""}
        />
      )}

      {currentStep === 4 && (
        <div className="space-y-3">
          {isEditingApproved && (
            <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50/70 px-4 py-2.5 text-xs text-amber-900" role="note">
              <Info className="mt-px h-4 w-4 shrink-0 text-amber-600" />
              <span>
                This configuration is <strong className="font-semibold">Approved</strong>
                {billingStatus ? ` and ${String(billingStatus).charAt(0)}${String(billingStatus).slice(1).toLowerCase()}` : ""}. Saving these
                changes sends them to Finance for re-approval — the configuration moves to Pending Approval and billing is
                inactive until the changes are approved.
              </span>
            </div>
          )}
          <ReviewActivateStep
            wizardData={wizardData}
            onEditStep={handleStepClick}
            onTaxStatusChange={handleTaxStatusChange}
          />
        </div>
      )}

      </fieldset>

      {/* Navigation — existing component and props unchanged */}
      <div className="mt-2 border-t border-slate-200 pt-5">
        <WizardNavigation
          isFirstStep={currentStep === 1}
          isLastStep={isLastStep}
          nextDisabled={nextDisabled}
          nextIncomplete={nextIncomplete}
          finalLabel={isEditingExisting ? "Update Billing Setup" : "Create Billing Setup"}
          finalLoadingText={isEditingExisting ? "Updating..." : "Submitting..."}
          // Save Draft uses the Draft-only endpoint; an APPROVED or
          // PENDING_APPROVAL configuration is saved once, via Update Billing Setup.
          showSaveDraft={currentStep > 1 && !isEditingSubmitted && !editLockLost}
          saving={saving}
          activating={submitting || creatingDraft}
          onBack={handleBack}
          onExit={handleCancel}
          onNext={isLastStep ? handleSubmitClick : handleNext}
          onSaveDraft={handleSaveDraft}
        />
      </div>
    </PageCardContent>
  </PageCard>

  <ConfirmDialog
    isOpen={confirmIncompleteTax}
    onClose={() => setConfirmIncompleteTax(false)}
    onConfirm={() => {
      setConfirmIncompleteTax(false);
      handleFinalSubmit();
    }}
    title="Tax setup is incomplete"
    description="Tax setup is incomplete; tax calculation will fail for this configuration until it is fixed. Submit anyway?"
    confirmText="Submit anyway"
  />
</div>
  );
}

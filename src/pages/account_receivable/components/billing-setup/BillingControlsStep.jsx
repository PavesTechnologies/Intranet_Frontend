// eslint-disable-next-line no-unused-vars -- used by the commented-out Expense Billing Eligible toggle
import { Receipt } from "lucide-react";
import FormInput from "../../../../components/forms/FormInput";
import FormSelect from "../../../../components/forms/FormSelect";
import { Fonts } from "../../../../components/Fonts/Fonts";
import { showStatusToast } from "../../../../components/toastfy/toast";
import { getActivePaymentTerms, getApiErrorMessage } from "../../services/billingConfigurationService";
import RadioCardGroup from "../common/RadioCardGroup";
import ProjectSacPanel from "./ProjectSacPanel";
import TaxAutomaticPanel from "./TaxAutomaticPanel";
// eslint-disable-next-line no-unused-vars -- used by the commented-out Expense Billing Eligible toggle
import ToggleSwitch from "../common/ToggleSwitch";
import { useEffect, useState } from "react";

// The backend now assigns the tax region itself (Telangana by default) whenever a configuration is
// created, edited or saved as a draft without one, so the form no longer asks for it. A configuration
// that already has a region shows the name the backend returned, so the user sees what was applied.
const DEFAULT_TAX_REGION_LABEL = "Telangana (default)";

const INVOICE_GENERATION_OPTIONS = [
  {
    value: "MANUAL",
    label: "Manual",
    description: "Invoices must be generated manually by finance administrators.",
  },
  {
    value: "AUTOMATIC",
    label: "Automatic",
    description: "System automatically generates draft invoices at the end of each billing cycle.",
  },
];

function getOrdinalSuffix(i) {
  const j = i % 10, k = i % 100;
  if (j === 1 && k !== 11) return "st";
  if (j === 2 && k !== 12) return "nd";
  if (j === 3 && k !== 13) return "rd";
  return "th";
}

function getDuePreviewText(genDayStr, term) {
  const day = parseInt(genDayStr, 10);
  if (Number.isNaN(day) || day < 1 || day > 31) return "";
  
  let daysToAdd = 0;
  if (term === "NET_15") daysToAdd = 15;
  else if (term === "NET_30") daysToAdd = 30;
  else if (term === "NET_45") daysToAdd = 45;
  else if (term === "NET_60") daysToAdd = 60;
  else if (term === "IMMEDIATE") daysToAdd = 0;
  else return "";

  const baseDate = new Date(2026, 9, day);
  const dueDate = new Date(2026, 9, day + daysToAdd);

  const baseFormat = `Invoice generated on ${day}${getOrdinalSuffix(day)}`;
  
  const diffMonth = dueDate.getMonth() - baseDate.getMonth() + (12 * (dueDate.getFullYear() - baseDate.getFullYear()));
  let monthText = "the same month";
  if (diffMonth === 1) monthText = "next month";
  else if (diffMonth > 1) monthText = `${diffMonth} months later`;

  const dueDay = dueDate.getDate();
  const dueFormat = `Payment due: ${dueDay}${getOrdinalSuffix(dueDay)} of ${monthText}`;
  
  return `${baseFormat} ➔ ${dueFormat}`;
}

/**
 * `wizardData` (the whole form) feeds the "Tax (automatic)" panel; without it the panel uses the customer and
 * currency passed here and this step's own controls.
 */
export default function BillingControlsStep({ value = {}, onChange, clientId = "", currencyCode = "", wizardData = null }) {
  const taxPreviewData = wizardData
    ? { ...wizardData, controls: value }
    : { projectInfo: { clientId, currency: currencyCode }, controls: value };
  const update = (patch) => onChange({ ...value, ...patch });

  const [paymentTermOptions, setPaymentTermOptions] = useState([]);
  const [loadingPaymentTerms, setLoadingPaymentTerms] = useState(true);
  const [paymentTermsError, setPaymentTermsError] = useState("");

  useEffect(() => {
    let mounted = true;

    const loadPaymentTerms = async () => {
      setLoadingPaymentTerms(true);
      setPaymentTermsError("");
      try {
        const terms = await getActivePaymentTerms();
        if (!mounted) return;
        setPaymentTermOptions(
          terms.map((term) => ({
            value: term.paymentTermId,
            label: term.paymentTermName,
            paymentTerms: term.value,
          })),
        );
      } catch (error) {
        if (!mounted) return;
        setPaymentTermsError(getApiErrorMessage(error, "Unable to load payment terms."));
        setPaymentTermOptions([]);
        showStatusToast(getApiErrorMessage(error, "Unable to load payment terms."), "error");
      } finally {
        if (mounted) setLoadingPaymentTerms(false);
      }
    };

    loadPaymentTerms();

    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    const selected = paymentTermOptions.find((option) => String(option.value) === String(value.paymentTermId));
    if (!selected) return;
    if (value.paymentTermName === selected.label && value.paymentTerms === selected.paymentTerms) return;
    update({ paymentTermName: selected.label, paymentTerms: selected.paymentTerms });
  }, [paymentTermOptions, value.paymentTermId, value.paymentTermName, value.paymentTerms]);

  const previewText = getDuePreviewText(value.invoiceGenerationDay, value.paymentTerms);

  return (
    <div className="space-y-5">
      {/* Section 1: Invoice generation */}
      <div className="space-y-5">
        <div>
          <h3 className={Fonts.subheading}>
            Invoice generation
          </h3>
          <p className="mt-1 text-xs text-slate-500">
            Define how invoice drafts are created for this project.
          </p>
        </div>

        <div className="space-y-3">
          <label className="block text-sm font-medium text-slate-700">
            Invoice Generation Mode <span className="text-red-500">*</span>
          </label>

          <RadioCardGroup
            name="invoiceGenerationMode"
            options={INVOICE_GENERATION_OPTIONS}
            value={
              value.autoInvoiceGeneration === true
                ? "AUTOMATIC"
                : value.autoInvoiceGeneration === false
                ? "MANUAL"
                : ""
            }
            onChange={(next) => {
              if (next === "MANUAL") {
                update({ autoInvoiceGeneration: false, invoiceGenerationType: "MANUAL", invoiceGenerationDay: "" });
              } else {
                update({ autoInvoiceGeneration: true, invoiceGenerationType: "AUTOMATIC" });
              }
            }}
            columns={2}
          />
        </div>

        {/* Dynamic field for Automatic Generation */}
        {value.autoInvoiceGeneration === true && (
          <div className="pt-4 border-t border-slate-100 max-w-md animate-fade-in">
            <FormInput
              label="Generation Day *"
              name="invoiceGenerationDay"
              type="number"
              min="1"
              max="31"
              value={value.invoiceGenerationDay || ""}
              onChange={(event) => update({ invoiceGenerationDay: event.target.value })}
              placeholder="e.g. 25"
            />
            <p className="mt-1 text-xs text-slate-400">
              Specifies on which day invoices should automatically be generated within the billing cycle.
            </p>
          </div>
        )}
      </div>

      {/* Section 2: Billing & Tax Settings (Payment Terms, Tax Region, Expense Billing Eligible) */}
      <div className="space-y-6 pt-6 border-t border-slate-100">
        <div>
          <h3 className={Fonts.subheading}>
            Billing &amp; Tax Settings
          </h3>
          <p className="mt-1 text-xs text-slate-500">
            Configure invoice payment and tax settings for this project.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-5">
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
          <div className="space-y-4">
            <label className="block text-sm font-medium text-slate-700">
              Payment Terms <span className="text-red-500">*</span>
            </label>
            {loadingPaymentTerms ? (
              <p className="text-sm text-slate-500">Loading payment terms…</p>
            ) : (
              <FormSelect
                anchorOptions
                name="paymentTermId"
                value={value.paymentTermId || ""}
                onChange={(event) => {
                  const selected = paymentTermOptions.find((opt) => String(opt.value) === String(event.target.value));
                  update({
                    paymentTermId: event.target.value,
                    paymentTermName: selected?.label || "",
                    paymentTerms: selected?.paymentTerms || "",
                  });
                }}
                options={[{ value: "", label: paymentTermsError ? "Payment terms unavailable" : "Select payment terms" }, ...paymentTermOptions]}
              />
            )}
            {paymentTermsError && <p className="text-xs text-red-600">{paymentTermsError}</p>}
          </div>

          <div className="space-y-4">
            <span className="block text-sm font-medium text-slate-700">Tax Region</span>
            <p
              className="flex h-10 items-center rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm text-slate-700"
              data-testid="tax-region-readonly"
            >
              {value.taxRegionName || DEFAULT_TAX_REGION_LABEL}
            </p>
            <p className="text-xs text-slate-500">Assigned by the system when the setup is saved.</p>
          </div>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {/* Expense Billing Eligible — hidden for now. The flag itself is untouched:
                it keeps whatever value the configuration already holds (default false)
                and the rest of the wizard still reads it.
            <div className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50/70 px-3.5 py-2.5">
              <div className="flex items-center gap-2.5 min-w-0">
                <Receipt className="h-4 w-4 shrink-0 text-slate-500" />
                <div className="min-w-0">
                  <span className="text-xs font-semibold text-slate-800">Expense Billing Eligible</span>
                  <span className="ml-2 hidden text-[11px] text-slate-500 sm:inline">
                    (Include project expenses on invoices)
                  </span>
                </div>
              </div>
              <ToggleSwitch
                checked={Boolean(value.expenseBillingEligible)}
                onChange={(checked) => update({ expenseBillingEligible: checked })}
              />
            </div>
            */}

            <ProjectSacPanel sacCode={value.sacCode || ""} onChange={(sacCode) => update({ sacCode })} />

            {/* Payment preview summary block */}
            {previewText && (
              <div className="rounded-xl border-l-4 border-l-indigo-500 border-y border-r border-slate-200 bg-slate-50 p-4 text-sm text-slate-700">
                <span className="mb-1 block font-semibold text-slate-900">Invoice timeline preview</span>
                <span className="font-medium">{previewText}</span>
              </div>
            )}
          </div>

          <TaxAutomaticPanel wizardData={taxPreviewData} />
        </div>
      </div>
    </div>
  );
}

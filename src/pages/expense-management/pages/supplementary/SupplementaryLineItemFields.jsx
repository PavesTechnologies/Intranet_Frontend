import React, { useEffect, useMemo, useState } from "react";
import Select from "react-select";
import { lookupService } from "@/pages/expense-management/api/expenseReportsApi";
import { compactSelectStyles } from "@/pages/expense-management/components/expense-reports/compactSelectStyles";
import TaxBreakdownPanel, {
  emptyTaxValue,
  taxRequestFields,
  validateTaxValue,
} from "@/pages/expense-management/components/expense-reports/TaxBreakdownPanel";
import {
  BillableClientFields,
  projectIdForClient,
  projectOptionsForClient,
  useActiveClients,
} from "@/pages/expense-management/components/expense-reports/BillableClientFields";
import LivePolicyWarnings, { usePolicyPreview } from "@/pages/expense-management/components/expense-reports/LivePolicyWarnings";

/**
 * The fields of one supplementary claim expense: the same fields, in the same order, with the same components as a
 * line item on an expense report (LineItemEntryFlow). Used by the receipt scan review, manual entry and the edit drawer.
 * Cost center and currency are the original report's and are shown read-only: a claim expense is charged where the
 * report was, so the amount paid and the budget charged never change.
 */

// Same choices, in the same order, as an expense report line.
export const LINE_ITEM_PAYMENT_METHODS = [
  { value: "PERSONAL_CARD", label: "Personal card" },
  { value: "CASH", label: "Cash" },
  { value: "UPI", label: "UPI" },
  { value: "COMPANY_CARD", label: "Company card" },
  { value: "OTHER", label: "Other" },
];

/** An empty expense. supplierGstin / invoiceNumber are read off a scanned bill and saved with it, as OCR does on a line. */
export const EMPTY_LINE_ITEM = {
  expenseDate: "", categoryId: "", merchantName: "", description: "", amount: "", employeePaymentMethod: "",
  tax: emptyTaxValue, taxPreview: null, ocrTaxAmount: null,
  clientBillable: false, clientId: "", projectId: "",
  supplierGstin: "", invoiceNumber: "", notes: "",
};

/** The form for a saved claim expense. */
export function formFromItem(item = {}) {
  const overridden = item.taxSource === "EMPLOYEE_OVERRIDE";
  return {
    ...EMPTY_LINE_ITEM,
    expenseDate: item.expenseDate || "",
    categoryId: item.categoryId || "",
    merchantName: item.merchantName || "",
    description: item.description || "",
    amount: item.amount != null ? String(item.amount) : "",
    employeePaymentMethod: item.employeePaymentMethod || "",
    tax: {
      taxCodeId: item.taxCodeId ?? null,
      override: overridden,
      enteredTax: overridden && item.taxAmount != null ? String(item.taxAmount) : "",
      overrideReason: item.taxOverrideReason || "",
    },
    clientBillable: Boolean(item.clientBillable),
    clientId: item.clientId || "",
    projectId: item.projectId || "",
    supplierGstin: item.supplierGstin || "",
    invoiceNumber: item.invoiceNumber || "",
    notes: item.notes || "",
  };
}

/** The request body for the claim's item endpoints. */
export function itemPayload(form) {
  return {
    expenseDate: form.expenseDate,
    categoryId: form.categoryId,
    merchantName: String(form.merchantName || "").trim() || null,
    description: String(form.description || "").trim() || null,
    amount: Number(form.amount),
    employeePaymentMethod: form.employeePaymentMethod || null,
    notes: String(form.notes || "").trim() || null,
    ...taxRequestFields(form.tax || emptyTaxValue, form.taxPreview),
    supplierGstin: String(form.supplierGstin || "").trim() || null,
    invoiceNumber: String(form.invoiceNumber || "").trim() || null,
    clientBillable: Boolean(form.clientBillable),
    clientId: form.clientBillable ? form.clientId || null : null,
    projectId: form.projectId || null,
  };
}

const fmtDate = (d) => (d ? new Date(`${d}T00:00:00`).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }) : "");

/** Field errors, in the order the form shows them. Empty object when it can be saved. Same rules as a report line. */
export function lineItemErrors(form, { periodStart, periodEnd } = {}) {
  const errors = {};
  if (!form.categoryId) errors.categoryId = "Choose a category.";
  if (!String(form.merchantName || "").trim()) errors.merchantName = "Enter the merchant.";
  if (!form.expenseDate) errors.expenseDate = "Enter the date of the expense.";
  else if ((periodStart && form.expenseDate < periodStart) || (periodEnd && form.expenseDate > periodEnd)) {
    errors.expenseDate = `Choose a date between ${fmtDate(periodStart)} and ${fmtDate(periodEnd)}.`;
  }
  if (!form.employeePaymentMethod) errors.employeePaymentMethod = "Choose how you paid.";
  if (!(Number(form.amount) > 0)) errors.amount = "Enter an amount greater than zero.";
  const taxError = validateTaxValue(form.tax || emptyTaxValue, form.taxPreview, form.amount);
  if (taxError) errors.tax = taxError;
  if (form.clientBillable && !form.clientId) errors.clientId = "Client is required when billable.";
  // Set from the live policy check: the expense policy requires a description.
  if (form.descriptionRequired && !String(form.description || "").trim()) errors.description = "Description is required.";
  return errors;
}

const inputClass = (error) =>
  `w-full px-2.5 py-1.5 rounded-md border text-xs transition focus:outline-none focus:ring-2 disabled:bg-gray-100 ${
    error ? "border-red-300 focus:border-red-500 focus:ring-red-500/20" : "border-gray-300 focus:border-indigo-500 focus:ring-indigo-500/20"
  }`;
const readOnlyClass = "w-full px-2.5 py-1.5 rounded-md border border-gray-200 bg-gray-50 text-xs text-gray-600";

function Field({ label, htmlFor, required, error, hint, className = "", children }) {
  return (
    <div className={`space-y-1 ${className}`}>
      <label htmlFor={htmlFor} className="block text-xs font-semibold text-gray-600">
        {label} {required && <span className="text-red-500">*</span>}
      </label>
      {children}
      {error ? (
        <span role="alert" className="mt-0.5 block text-[11px] text-red-600">{error}</span>
      ) : hint ? (
        <span className="mt-0.5 block text-[11px] text-gray-500">{hint}</span>
      ) : null}
    </div>
  );
}

export default function SupplementaryLineItemFields({
  form,
  onChange,
  errors = {},
  categories = [],
  periodStart,
  periodEnd,
  currencyCode = "INR",
  costCenterName,
  reportId,
  dateHint,
  receiptAttached = false,
  disabled = false,
  idPrefix = "supp-line",
}) {
  const set = (key) => (e) => onChange(key, e.target.value);
  const id = (key) => `${idPrefix}-${key}`;
  const categoryOptions = categories.map((c) => ({
    value: c.categoryId,
    label: c.categoryCode ? `${c.categoryCode} - ${c.categoryName}` : c.categoryName,
  }));
  const permitted = periodStart || periodEnd ? `Permitted dates: ${fmtDate(periodStart)} to ${fmtDate(periodEnd)} (the report's trip dates).` : "";

  // The claim's currency id, for the tax calculation and the policy check (the claim carries only its code).
  const [currencyId, setCurrencyId] = useState(null);
  useEffect(() => {
    let cancelled = false;
    Promise.resolve()
      .then(() => lookupService.getActiveCurrencies())
      .then((list) => {
        const match = (Array.isArray(list) ? list : []).find((c) => c.currencyCode === currencyCode);
        if (!cancelled) setCurrencyId(match?.currencyId || null);
      })
      .catch(() => {
        if (!cancelled) setCurrencyId(null);
      });
    return () => {
      cancelled = true;
    };
  }, [currencyCode]);

  // Client billable: the same client list and assigned projects as a report line.
  const clients = useActiveClients();
  const [projects, setProjects] = useState([]);
  const [projectsLoading, setProjectsLoading] = useState(false);
  const [projectsError, setProjectsError] = useState("");
  const billable = Boolean(form.clientBillable);
  useEffect(() => {
    if (!billable) return undefined;
    let cancelled = false;
    if (!clients.clients.length && !clients.loading && !clients.error) clients.reload();
    setProjectsLoading(true);
    setProjectsError("");
    Promise.resolve()
      .then(() => lookupService.getAssignedProjects())
      .then((list) => {
        if (!cancelled) setProjects(Array.isArray(list) ? list : []);
      })
      .catch((err) => {
        if (!cancelled) setProjectsError(err?.response?.data?.message || "Could not load your assigned projects.");
      })
      .finally(() => {
        if (!cancelled) setProjectsLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [billable]);
  const clientOptions = useMemo(
    () => clients.clients.map((c) => ({ value: c.clientId, label: c.clientName })),
    [clients.clients],
  );
  const projectOptions = useMemo(() => projectOptionsForClient(projects, form.clientId), [projects, form.clientId]);

  // Live policy warnings, checked against the original report as for any of its lines.
  const policy = usePolicyPreview({
    reportId,
    enabled: Boolean(reportId) && !disabled,
    form: { ...form, currencyId },
    lineItemId: null,
    receiptAttached,
  });
  // Kept on the form, like taxPreview, so lineItemErrors can require a description when the policy does.
  useEffect(() => {
    if (Boolean(form.descriptionRequired) !== policy.descriptionRequired) {
      onChange("descriptionRequired", policy.descriptionRequired);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [policy.descriptionRequired, form.descriptionRequired]);

  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2" data-line-item-fields>
      <Field label="Category" htmlFor={id("category")} required error={errors.categoryId}>
        <Select
          inputId={id("category")}
          aria-label="Category"
          options={categoryOptions}
          value={categoryOptions.find((o) => o.value === form.categoryId) || null}
          onChange={(opt) => onChange("categoryId", opt ? opt.value : "")}
          placeholder="Select expense category..."
          isSearchable
          styles={compactSelectStyles}
          isDisabled={disabled}
          menuPortalTarget={typeof document !== "undefined" ? document.body : undefined}
        />
      </Field>

      <Field label="Merchant" htmlFor={id("merchant")} required error={errors.merchantName}>
        <input id={id("merchant")} type="text" placeholder="e.g. REDBUS" maxLength={255} value={form.merchantName}
          onChange={set("merchantName")} disabled={disabled} className={inputClass(errors.merchantName)} />
      </Field>

      <Field label="Expense Date" htmlFor={id("date")} required error={errors.expenseDate} hint={dateHint || permitted}>
        <input id={id("date")} type="date" value={form.expenseDate} min={periodStart || undefined} max={periodEnd || undefined}
          onChange={set("expenseDate")} disabled={disabled} className={inputClass(errors.expenseDate)} />
      </Field>

      <Field label="How did you pay?" htmlFor={id("paid")} required error={errors.employeePaymentMethod}>
        <select id={id("paid")} value={form.employeePaymentMethod || ""} onChange={set("employeePaymentMethod")}
          disabled={disabled} className={inputClass(errors.employeePaymentMethod)}>
          <option value="">Select how you paid</option>
          {LINE_ITEM_PAYMENT_METHODS.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
        </select>
      </Field>

      <Field label="Cost Center" htmlFor={id("cost-center")} className="sm:col-span-2" hint="Charged to the original report's cost center.">
        <input id={id("cost-center")} value={costCenterName || "Same as the original report"} readOnly className={readOnlyClass} />
      </Field>

      <Field label="Amount" htmlFor={id("amount")} required error={errors.amount}>
        <input id={id("amount")} type="number" step="0.01" min="0" placeholder="0.00" value={form.amount}
          onChange={set("amount")} disabled={disabled} className={inputClass(errors.amount)}
          onWheel={(e) => e.currentTarget.blur()} />
      </Field>

      <Field label="Currency" htmlFor={id("currency")} hint="The claim's currency, the same as the original report.">
        <input id={id("currency")} value={currencyCode} readOnly className={readOnlyClass} />
      </Field>

      <LivePolicyWarnings warnings={policy.warnings} loading={policy.loading} className="sm:col-span-2" />

      <div className="space-y-1 sm:col-span-2" data-receipt-tax>
        <TaxBreakdownPanel
          amount={form.amount}
          currencyId={currencyId}
          currencyCode={currencyCode}
          expenseDate={form.expenseDate}
          categoryId={form.categoryId}
          value={form.tax || emptyTaxValue}
          onChange={(tax) => onChange("tax", tax)}
          onPreview={(preview) => onChange("taxPreview", preview)}
          error={errors.tax}
          disabled={disabled}
          ocrTaxAmount={form.ocrTaxAmount}
        />
      </div>

      <BillableClientFields
        clientBillable={form.clientBillable}
        clientId={form.clientId}
        projectId={form.projectId}
        onBillableChange={(value) => onChange("clientBillable", value)}
        onClientChange={(value) => {
          onChange("clientId", value);
          onChange("projectId", projectIdForClient(projects, form.projectId, value));
        }}
        onProjectChange={(value) => onChange("projectId", value)}
        clientOptions={clientOptions}
        projectOptions={projectOptions}
        clientsLoading={clients.loading}
        clientsError={clients.error}
        onRetryClients={clients.reload}
        projectsLoading={projectsLoading}
        projectsError={projectsError}
        errors={errors}
        selectStyles={compactSelectStyles}
        disabled={disabled}
      />

      <Field label="Description" htmlFor={id("description")} className="sm:col-span-2"
        required={policy.descriptionRequired} error={errors.description}>
        <input id={id("description")} type="text" maxLength={500}
          placeholder={policy.descriptionRequired ? "What this expense was for, e.g. hotel stay for client visit" : "Optional notes about this expense..."}
          value={form.description} onChange={set("description")} disabled={disabled} className={inputClass(errors.description)} />
      </Field>
    </div>
  );
}

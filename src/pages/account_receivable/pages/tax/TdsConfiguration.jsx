import { useState } from "react";
import { FileSpreadsheet } from "lucide-react";

import Button from "../../../../components/Button/Button";
import { ConsoleHeader } from "../../components/receivables/ConsoleUI";
import useInboxRoles from "../../components/inbox/useInboxRoles";
import ConfigRegister from "../../components/tax/ConfigRegister";
import TdsSectionImportDialog from "../../components/tax/TdsSectionImportDialog";
import { TaxPill, rateText, moneyOrDash, dateRange, enumOptions } from "../../components/tax/TaxUI";
import {
  TAX_RESOURCES,
  TDS_THRESHOLD_TYPES,
  TDS_CALCULATION_BASES,
  taxLabel,
  listTdsSections,
  createTdsSection,
  updateTdsSection,
} from "../../services/taxComplianceService";

const pct = (v) => {
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 && n <= 100 ? null : "Enter a percentage between 0 and 100.";
};
const amount = (v) => {
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? null : "Enter an amount of 0 or more.";
};
const after = (to, all) => (all?.effectiveFrom && to && to < all.effectiveFrom ? "Effective to must be on or after effective from." : null);

const FIELDS = () => [
  { name: "sectionCode", label: "Section code", required: true, upper: true, maxLength: 20, hint: "As notified, e.g. the Income-tax Act section" },
  { name: "oldSection", label: "Old section (1961 Act)", upper: true, maxLength: 20, hint: "Reference only, e.g. 194J" },
  { name: "sectionName", label: "Section name", required: true, maxLength: 150 },
  { name: "natureOfPayment", label: "Nature of payment", maxLength: 255, span: 2 },
  { name: "description", label: "Description", type: "textarea", maxLength: 1000 },
  { name: "tdsRate", label: "TDS rate (%)", type: "number", required: true, check: pct },
  { name: "panRequired", label: "PAN required", type: "checkbox" },
  { name: "rateWithoutPan", label: "Rate without PAN (%)", type: "number", check: pct, hint: "Higher rate when the customer has no valid PAN" },
  { name: "thresholdType", label: "Threshold type", type: "select", required: true, options: enumOptions(TDS_THRESHOLD_TYPES) },
  {
    name: "thresholdAmount",
    label: "Threshold amount (INR)",
    type: "number",
    check: amount,
    show: (v) => v.thresholdType && v.thresholdType !== "NONE",
    hint: "Per transaction, or aggregate per financial year",
  },
  { name: "calculationBasis", label: "Calculation basis", type: "select", required: true, options: enumOptions(TDS_CALCULATION_BASES) },
  { name: "lowerDeductionAllowed", label: "Lower / nil deduction certificates allowed", type: "checkbox", span: 2 },
  { name: "deductionConditions", label: "Deduction conditions", type: "textarea", maxLength: 2000 },
  { name: "effectiveFrom", label: "Effective from", type: "date", required: true },
  { name: "effectiveTo", label: "Effective to", type: "date", check: after },
];

const toForm = (r) => ({
  sectionCode: r.sectionCode || "",
  oldSection: r.oldSection || "",
  sectionName: r.sectionName || "",
  natureOfPayment: r.natureOfPayment || "",
  description: r.description || "",
  tdsRate: r.tdsRate ?? "",
  rateWithoutPan: r.rateWithoutPan ?? "",
  panRequired: Boolean(r.panRequired),
  thresholdAmount: r.thresholdAmount ?? "",
  thresholdType: r.thresholdType || "",
  calculationBasis: r.calculationBasis || "",
  lowerDeductionAllowed: Boolean(r.lowerDeductionAllowed),
  deductionConditions: r.deductionConditions || "",
  effectiveFrom: r.effectiveFrom || "",
  effectiveTo: r.effectiveTo || "",
});

const threshold = (r) => (r.thresholdType === "NONE" || !r.thresholdType ? "No threshold" : moneyOrDash(r.thresholdAmount));

export const TDS_SECTION_CONFIG = {
  resource: TAX_RESOURCES.tdsSection,
  noun: "TDS section",
  title: "TDS Sections",
  subtitle: "Effective-dated sections, rates and thresholds. Expected TDS on invoices uses the approved section in force on the invoice date.",
  searchPlaceholder: "Section code or name",
  load: listTdsSections,
  create: createTdsSection,
  update: updateTdsSection,
  fields: FIELDS,
  toForm,
  newVersion: (r) => ({ ...toForm(r), effectiveFrom: "", effectiveTo: "" }),
  initialForm: () => ({ thresholdType: "", calculationBasis: "", panRequired: true }),
  searchText: (r) => `${r.sectionCode} ${r.oldSection || ""} ${r.sectionName} ${r.natureOfPayment || ""}`,
  columns: [
    { key: "code", header: "Section", render: (r) => <span className="font-mono font-semibold text-slate-800">{r.sectionCode}</span> },
    { key: "old", header: "Old Section", render: (r) => <span className="font-mono text-xs">{r.oldSection || "—"}</span> },
    { key: "name", header: "Section Name", render: (r) => r.sectionName || "—" },
    { key: "nature", header: "Nature of Payment", render: (r) => <span className="line-clamp-2 text-xs">{r.natureOfPayment || "—"}</span> },
    { key: "rate", header: "Rate", render: (r) => <span className="tabular-nums">{rateText(r.tdsRate)}</span> },
    { key: "threshold", header: "Threshold", render: (r) => <span className="tabular-nums">{threshold(r)}</span> },
    { key: "thresholdType", header: "Threshold Type", render: (r) => taxLabel(r.thresholdType) },
    { key: "basis", header: "Basis", render: (r) => <span className="text-xs">{taxLabel(r.calculationBasis)}</span> },
    { key: "effective", header: "Effective", render: (r) => <span className="whitespace-nowrap text-xs">{dateRange(r.effectiveFrom, r.effectiveTo)}</span> },
  ],
  panelTitle: (r) => `Section ${r.sectionCode}`,
  panelSubtitle: (r) => r.sectionName,
  details: (r) => [
    ["Section code", r.sectionCode],
    ["Old section (1961 Act)", r.oldSection],
    ["Section name", r.sectionName],
    ["Nature of payment", r.natureOfPayment],
    ["TDS rate", rateText(r.tdsRate)],
    ["PAN required", r.panRequired ? "Yes" : "No"],
    ["Rate without PAN", rateText(r.rateWithoutPan)],
    ["Threshold type", taxLabel(r.thresholdType)],
    ["Threshold", threshold(r)],
    ["Calculation basis", taxLabel(r.calculationBasis)],
    ["Lower / nil certificates", r.lowerDeductionAllowed ? "Allowed" : "Not allowed"],
    ["Effective", dateRange(r.effectiveFrom, r.effectiveTo)],
    ["Description", r.description],
    ["Deduction conditions", r.deductionConditions],
  ],
};

/** TDS Section Configuration — maker-checker, every value from /api/v1/tax/tds-sections. */
export default function TdsConfiguration() {
  const roles = useInboxRoles();
  const [importOpen, setImportOpen] = useState(false);
  const [registerKey, setRegisterKey] = useState(0); // remount = reload the list after an import
  return (
    <div className="space-y-5">
      <ConsoleHeader
        eyebrow="Tax Management"
        tagline="Customer TDS"
        title="TDS Configuration"
        subtitle="TDS sections your customers deduct under: rates, PAN rules, thresholds and calculation basis. Nothing here is hardcoded — every value is configured and approved."
      />
      <ConfigRegister
        key={registerKey}
        config={TDS_SECTION_CONFIG}
        roles={roles}
        toolbarExtra={
          <Button variant="outline" size="small" onClick={() => setImportOpen(true)}>
            <FileSpreadsheet className="h-3.5 w-3.5" /> Upload Excel
          </Button>
        }
        headerExtra={
          <p className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <TaxPill value="PENDING_APPROVAL" /> New and edited sections wait for a Finance Manager other than the maker. Approved sections are never
            edited; create a new version with new effective dates.
          </p>
        }
      />
      <TdsSectionImportDialog open={importOpen} onClose={() => setImportOpen(false)} onImported={() => setRegisterKey((k) => k + 1)} />
    </div>
  );
}

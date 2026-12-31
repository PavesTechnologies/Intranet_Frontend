import { useSearchParams } from "react-router-dom";
import { Building2, Hash, Percent } from "lucide-react";

import ARTabs from "../../components/common/ARTabs";
import { ConsoleHeader } from "../../components/receivables/ConsoleUI";
import useInboxRoles from "../../components/inbox/useInboxRoles";
import { useReportQuery } from "../../components/reporting/useReporting";
import ConfigRegister from "../../components/tax/ConfigRegister";
import { rateText, dateRange, enumOptions, PendingIntegration } from "../../components/tax/TaxUI";
import {
  TAX_RESOURCES,
  GST_REGISTRATION_TYPES,
  taxLabel,
  formatProblem,
  usableSacCodes,
  listGstRegistrations,
  createGstRegistration,
  updateGstRegistration,
  listSacCodes,
  createSacCode,
  listGstRates,
  createGstRate,
  updateGstRate,
} from "../../services/taxComplianceService";

const TABS = [
  { key: "registrations", label: "Company GST Registrations", icon: Building2 },
  { key: "sac", label: "SAC Codes", icon: Hash },
  { key: "rates", label: "GST Rates", icon: Percent },
];

const pct = (v) => {
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 && n <= 100 ? null : "Enter a percentage between 0 and 100.";
};
const after = (to, all) => (all?.effectiveFrom && to && to < all.effectiveFrom ? "Effective to must be on or after effective from." : null);
const sacOptions = (codes) => usableSacCodes(codes).map((c) => ({ value: c.sacCode, label: `${c.sacCode} — ${c.description}` }));

/* ------------------------------ Registrations ------------------------------ */

const registrationConfig = (sacCodes) => {
  const toForm = (r) => ({
    gstin: r.gstin || "",
    legalName: r.legalName || "",
    tradeName: r.tradeName || "",
    stateName: r.stateName || "",
    stateCode: r.stateCode || "",
    registrationType: r.registrationType || "",
    defaultSacCode: r.defaultSacCode || "",
    isDefault: Boolean(r.isDefault),
    effectiveFrom: r.effectiveFrom || "",
    effectiveTo: r.effectiveTo || "",
  });
  return {
    resource: TAX_RESOURCES.gstRegistration,
    noun: "GST registration",
    title: "Company GST Registrations",
    subtitle: "The supplier GSTINs AR invoices from. GST determination uses the approved default registration in force on the document date.",
    searchPlaceholder: "GSTIN, legal name or state",
    load: listGstRegistrations,
    create: createGstRegistration,
    update: updateGstRegistration,
    fields: () => [
      { name: "legalName", label: "Legal entity name", required: true, maxLength: 255 },
      { name: "tradeName", label: "Trade name", maxLength: 255 },
      { name: "gstin", label: "GSTIN", required: true, upper: true, maxLength: 15, check: (x) => formatProblem("gstin", x) },
      { name: "registrationType", label: "Registration type", type: "select", required: true, options: enumOptions(GST_REGISTRATION_TYPES) },
      { name: "stateName", label: "State", required: true, maxLength: 100 },
      { name: "stateCode", label: "State code", required: true, maxLength: 2, check: (x) => formatProblem("stateCode", x), hint: "First two digits of the GSTIN" },
      { name: "defaultSacCode", label: "Default SAC", type: "select", options: sacOptions(sacCodes), placeholder: "None", hint: "Used when neither the project nor the customer sets a SAC" },
      { name: "isDefault", label: "Default registration for invoicing", type: "checkbox" },
      { name: "effectiveFrom", label: "Effective from", type: "date", required: true },
      { name: "effectiveTo", label: "Effective to", type: "date", check: after },
    ],
    toForm,
    newVersion: (r) => ({ ...toForm(r), effectiveFrom: "", effectiveTo: "" }),
    searchText: (r) => `${r.gstin} ${r.legalName} ${r.tradeName || ""} ${r.stateName}`,
    columns: [
      { key: "legal", header: "Legal Entity", render: (r) => <span className="font-semibold text-slate-800">{r.legalName}{r.isDefault ? <span className="ml-1.5 rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700">Default</span> : null}</span> },
      { key: "gstin", header: "GSTIN", render: (r) => <span className="font-mono text-xs">{r.gstin}</span> },
      { key: "state", header: "State", render: (r) => `${r.stateName || "—"}${r.stateCode ? ` (${r.stateCode})` : ""}` },
      { key: "type", header: "Registration Type", render: (r) => taxLabel(r.registrationType) },
      { key: "sac", header: "Default SAC", render: (r) => r.defaultSacCode || "—" },
      { key: "effective", header: "Effective", render: (r) => <span className="whitespace-nowrap text-xs">{dateRange(r.effectiveFrom, r.effectiveTo)}</span> },
    ],
    panelTitle: (r) => r.legalName,
    panelSubtitle: (r) => r.gstin,
    details: (r) => [
      ["Legal entity name", r.legalName],
      ["Trade name", r.tradeName],
      ["GSTIN", r.gstin],
      ["Registration type", taxLabel(r.registrationType)],
      ["State", r.stateName],
      ["State code", r.stateCode],
      ["Default SAC", r.defaultSacCode],
      ["Default registration", r.isDefault ? "Yes" : "No"],
      ["Effective", dateRange(r.effectiveFrom, r.effectiveTo)],
      ["Active", r.approval?.active === false ? "No (deactivated)" : "Yes"],
    ],
  };
};

/* ------------------------------ SAC codes ------------------------------ */

const SAC_CONFIG = {
  resource: TAX_RESOURCES.sacCode,
  noun: "SAC code",
  title: "SAC Codes",
  subtitle: "Services Accounting Codes. Only approved, active codes can be used on billing setups, customer profiles and GST rates.",
  searchPlaceholder: "SAC code or description",
  load: listSacCodes,
  create: createSacCode,
  // The backend has no SAC update or deactivate endpoint: a wrong code is rejected and re-created.
  canEdit: false,
  fields: [
    { name: "sacCode", label: "SAC code", required: true, maxLength: 10, check: (x) => (/^[0-9]{4,8}$/.test(String(x).trim()) ? null : "A SAC is 4 to 8 digits.") },
    { name: "description", label: "Description", required: true, type: "textarea", maxLength: 500 },
  ],
  toForm: (r) => ({ sacCode: r.sacCode, description: r.description }),
  searchText: (r) => `${r.sacCode} ${r.description}`,
  columns: [
    { key: "code", header: "SAC Code", render: (r) => <span className="font-mono font-semibold text-slate-800">{r.sacCode}</span> },
    { key: "desc", header: "Description", render: (r) => <span className="line-clamp-2">{r.description}</span> },
  ],
  panelTitle: (r) => `SAC ${r.sacCode}`,
  details: (r) => [
    ["SAC code", r.sacCode],
    ["Description", r.description],
    ["Active", r.approval?.active === false ? "No" : "Yes"],
  ],
};

/* ------------------------------ GST rates ------------------------------ */

const rateConfig = (sacCodes) => {
  const toForm = (r) => ({
    sacCode: r.sacCode || "",
    gstRate: r.gstRate ?? "",
    cgstRate: r.cgstRate ?? "",
    sgstRate: r.sgstRate ?? "",
    igstRate: r.igstRate ?? "",
    cessRate: r.cessRate ?? "",
    effectiveFrom: r.effectiveFrom || "",
    effectiveTo: r.effectiveTo || "",
  });
  const codes = Array.from(new Set(sacCodes.map((c) => c.sacCode))).sort();
  return {
    resource: TAX_RESOURCES.gstRate,
    noun: "GST rate",
    title: "GST Rates",
    subtitle: "Effective-dated rates per SAC. Invoices use the approved rate of their SAC in force on the document date — never a hardcoded rate.",
    searchPlaceholder: "SAC code",
    load: listGstRates,
    create: createGstRate,
    update: updateGstRate,
    fields: () => [
      { name: "sacCode", label: "SAC code", type: "select", required: true, options: sacOptions(sacCodes), span: 2 },
      { name: "gstRate", label: "GST rate (%)", type: "number", required: true, check: pct },
      { name: "cessRate", label: "Cess rate (%)", type: "number", check: pct },
      { name: "cgstRate", label: "CGST rate (%)", type: "number", required: true, check: pct, hint: "Intra-state" },
      { name: "sgstRate", label: "SGST rate (%)", type: "number", required: true, check: pct, hint: "Intra-state" },
      { name: "igstRate", label: "IGST rate (%)", type: "number", required: true, check: pct, hint: "Inter-state and export" },
      { name: "effectiveFrom", label: "Effective from", type: "date", required: true },
      { name: "effectiveTo", label: "Effective to", type: "date", check: after },
    ],
    toForm,
    newVersion: (r) => ({ ...toForm(r), effectiveFrom: "", effectiveTo: "" }),
    searchText: (r) => r.sacCode,
    extraFilter: {
      label: "Rate history of SAC",
      options: [{ value: "", label: "All SAC codes" }, ...codes.map((c) => ({ value: c, label: c }))],
      test: (r, v) => r.sacCode === v,
    },
    columns: [
      { key: "sac", header: "SAC", render: (r) => <span className="font-mono font-semibold">{r.sacCode}</span> },
      { key: "gst", header: "GST", render: (r) => <span className="tabular-nums font-semibold">{rateText(r.gstRate)}</span> },
      { key: "cgst", header: "CGST", render: (r) => rateText(r.cgstRate) },
      { key: "sgst", header: "SGST", render: (r) => rateText(r.sgstRate) },
      { key: "igst", header: "IGST", render: (r) => rateText(r.igstRate) },
      { key: "cess", header: "Cess", render: (r) => rateText(r.cessRate) },
      { key: "effective", header: "Effective", render: (r) => <span className="whitespace-nowrap text-xs">{dateRange(r.effectiveFrom, r.effectiveTo)}</span> },
    ],
    panelTitle: (r) => `GST rate — SAC ${r.sacCode}`,
    panelSubtitle: (r) => dateRange(r.effectiveFrom, r.effectiveTo),
    details: (r) => [
      ["SAC code", r.sacCode],
      ["GST rate", rateText(r.gstRate)],
      ["CGST rate", rateText(r.cgstRate)],
      ["SGST rate", rateText(r.sgstRate)],
      ["IGST rate", rateText(r.igstRate)],
      ["Cess rate", rateText(r.cessRate)],
      ["Effective", dateRange(r.effectiveFrom, r.effectiveTo)],
    ],
  };
};

/** GST Configuration — company registrations, SAC master and effective-dated GST rates (maker-checker). */
export default function GstConfiguration() {
  const roles = useInboxRoles();
  const [params, setParams] = useSearchParams();
  const tab = TABS.some((t) => t.key === params.get("tab")) ? params.get("tab") : "registrations";
  // SAC codes feed the SAC dropdowns of the registration and rate forms (approved, active codes only).
  const sac = useReportQuery((opts) => listSacCodes(opts), "sac-lookup");
  const codes = sac.data || [];

  return (
    <div className="space-y-5">
      <ConsoleHeader
        eyebrow="Tax Management"
        tagline="Output GST"
        title="GST Configuration"
        subtitle="Company GST registrations, SAC codes and GST rates. Every record is approved by a Finance Manager other than its maker before GST determination uses it."
      />
      <ARTabs label="GST configuration sections" tabs={TABS} activeKey={tab} onChange={(k) => setParams(k === "registrations" ? {} : { tab: k }, { replace: true })} />
      {sac.error && tab !== "sac" && <p className="text-xs text-amber-700">SAC codes could not be loaded ({sac.error}); the SAC lists are empty.</p>}
      {tab === "registrations" && <ConfigRegister key="reg" config={registrationConfig(codes)} roles={roles} />}
      {tab === "sac" && (
        <ConfigRegister
          key="sac"
          config={SAC_CONFIG}
          roles={roles}
          headerExtra={
            <PendingIntegration>
              the backend's SAC master holds a code and description only. Tax category, effective dates, editing and deactivation of SAC codes are not
              supported by the API yet; reject a wrong code and create a new one.
            </PendingIntegration>
          }
        />
      )}
      {tab === "rates" && <ConfigRegister key="rates" config={rateConfig(codes)} roles={roles} />}
    </div>
  );
}

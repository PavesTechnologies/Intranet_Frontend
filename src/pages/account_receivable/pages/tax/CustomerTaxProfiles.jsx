import { useEffect, useState } from "react";
import { UserPlus } from "lucide-react";
import { Info } from "lucide-react";

import { showStatusToast } from "../../../../components/toastfy/toast";
import Button from "../../../../components/Button/Button";
import { ConsoleHeader, SectionCard } from "../../components/receivables/ConsoleUI";
import useInboxRoles from "../../components/inbox/useInboxRoles";
import { useReportQuery } from "../../components/reporting/useReporting";
import ConfigRegister from "../../components/tax/ConfigRegister";
import { TaxPill, rateText, moneyOrDash, dateRange, enumOptions, DocumentList, UploadButton } from "../../components/tax/TaxUI";
import { formatDisplayDate } from "../../utils/format";
import { getErrorMessage } from "../../services/incomingEmailService";
import { loadClientOptions } from "../../services/paymentTrackingService";
import {
  TAX_RESOURCES,
  GST_REGISTRATION_TYPES,
  formatProblem,
  usableSacCodes,
  daysUntil,
  taxLabel,
  listCustomerProfiles,
  createCustomerProfile,
  updateCustomerProfile,
  uploadCustomerProfileDocument,
  listTdsSections,
  listSacCodes,
} from "../../services/taxComplianceService";

const pct = (v) => {
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 && n <= 100 ? null : "Enter a percentage between 0 and 100.";
};
const EXPIRY_WARNING_DAYS = 30;

/** Lower/nil deduction certificate validity: expired, expiring soon, or fine. */
export function CertificateValidity({ profile }) {
  if (!profile.lowerDeductionCertificateNumber) return <span className="text-slate-400">—</span>;
  const days = daysUntil(profile.certificateValidTo);
  if (days === null) return <span className="text-xs">{profile.lowerDeductionCertificateNumber}</span>;
  if (days < 0) return <TaxPill value="EXPIRED" text={`Certificate expired ${formatDisplayDate(profile.certificateValidTo)}`} />;
  if (days <= EXPIRY_WARNING_DAYS) return <TaxPill value="EXPIRING_SOON" text={`Certificate expires in ${days} day${days === 1 ? "" : "s"}`} />;
  return <TaxPill value="VALID" text={`Certificate valid to ${formatDisplayDate(profile.certificateValidTo)}`} />;
}

/** Customer Tax Profile — GST and TDS details per customer (maker-checker; GST determination and expected TDS use the approved profile). */
export default function CustomerTaxProfiles() {
  const roles = useInboxRoles();
  const { isExecutive, isManager } = roles;
  const [clients, setClients] = useState({ options: [], error: null });
  const [createRequest, setCreateRequest] = useState(null);
  const [profilesLoaded, setProfilesLoaded] = useState(null);
  const sections = useReportQuery((opts) => listTdsSections(opts), "profile-sections");
  const sac = useReportQuery((opts) => listSacCodes(opts), "profile-sac");

  useEffect(() => {
    let alive = true;
    loadClientOptions({ isExecutive, isManager })
      .then((r) => alive && setClients({ options: r.options || [], error: null }))
      .catch((err) => alive && setClients({ options: [], error: getErrorMessage(err, "Customers could not be loaded.") }));
    return () => {
      alive = false;
    };
  }, [isExecutive, isManager]);

  // Approved, active sections only: the backend refuses any other section on a profile.
  const sectionOptions = Array.from(
    new Map(
      (sections.data || [])
        .filter((s) => s.approval?.approvalStatus === "APPROVED" && s.approval?.active !== false)
        .map((s) => [s.sectionCode, { value: s.sectionCode, label: `${s.sectionCode} — ${s.sectionName} (${rateText(s.tdsRate)})` }])
    ).values()
  );
  const sectionByCode = Object.fromEntries((sections.data || []).filter((s) => s.approval?.approvalStatus === "APPROVED").map((s) => [s.sectionCode, s]));
  const sacOptions = usableSacCodes(sac.data || []).map((c) => ({ value: c.sacCode, label: `${c.sacCode} — ${c.description}` }));
  const clientOptions = clients.options.map((c) => ({ value: String(c.clientId), label: c.clientName }));

  const toForm = (r) => ({
    clientId: r.clientId ? String(r.clientId) : "",
    registrationType: r.registrationType || "",
    gstin: r.gstin || "",
    pan: r.pan || "",
    tan: r.tan || "",
    stateName: r.stateName || "",
    stateCode: r.stateCode || "",
    countryCode: r.countryCode || "",
    gstApplicable: r.gstApplicable !== false,
    defaultSacCode: r.defaultSacCode || "",
    tdsApplicable: Boolean(r.tdsApplicable),
    tdsSectionCode: r.tdsSectionCode || "",
    tdsRateOverride: r.tdsRateOverride ?? "",
    tdsRateOverrideReason: r.tdsRateOverrideReason || "",
    lowerDeductionCertificateNumber: r.lowerDeductionCertificateNumber || "",
    lowerDeductionRate: r.lowerDeductionRate ?? "",
    certificateValidFrom: r.certificateValidFrom || "",
    certificateValidTo: r.certificateValidTo || "",
    certificateAmountLimit: r.certificateAmountLimit ?? "",
    supportingDocumentReference: r.supportingDocumentReference || "",
    effectiveFrom: r.effectiveFrom || "",
    effectiveTo: r.effectiveTo || "",
  });

  const config = {
    resource: TAX_RESOURCES.customerProfile,
    noun: "tax profile",
    intro: "The customer comes from the RMS client master (name, country, email, phone). RMS and PMS hold no GSTIN, PAN, TAN or state for customers — enter them here once; the backend validates them and a Finance Manager approves the profile.",
    title: "Customer Tax Profiles",
    subtitle: "GST registration and TDS details of each customer. A profile is used only once approved; one approved version is in force on any date.",
    searchPlaceholder: "Customer, GSTIN, PAN or TAN",
    load: (opts) => listCustomerProfiles({}, opts),
    // Hidden fields keep what was typed before the registration type changed; send them empty as the backend requires.
    create: (values) => createCustomerProfile(forRegistrationType(values)),
    update: (id, values) => updateCustomerProfile(id, forRegistrationType(values)),
    fields: (_values, form) => [
      {
        name: "clientId",
        label: "Customer",
        type: "select",
        required: true,
        options: clientOptions,
        span: 2,
        disabled: form?.mode === "edit",
        hint: form?.mode === "edit" ? "The customer of a profile cannot be changed." : undefined,
      },
      { name: "registrationType", label: "GST registration type", type: "select", required: true, options: enumOptions(GST_REGISTRATION_TYPES) },
      { name: "gstApplicable", label: "GST applicable", type: "checkbox" },
      // Backend rules (CustomerTaxProfile validation): GSTIN only for registered types; an Indian state code for domestic
      // customers only; an overseas customer has no Indian state and needs its country.
      { name: "gstin", label: "Customer GSTIN", required: true, upper: true, maxLength: 15, check: (x) => formatProblem("gstin", x), show: (x) => needsGstin(x.registrationType) },
      { name: "stateName", label: "Customer state", required: true, maxLength: 100, show: (x) => !isOverseas(x.registrationType) },
      { name: "stateCode", label: "State code (place of supply)", required: true, maxLength: 2, check: (x) => formatProblem("stateCode", x), show: (x) => !isOverseas(x.registrationType) },
      { name: "countryCode", label: "Country code", required: true, upper: true, maxLength: 3, hint: "ISO code, e.g. US", show: (x) => isOverseas(x.registrationType), check: (x) => (/^[A-Za-z]{2,3}$/.test(String(x).trim()) ? null : "Enter the 2- or 3-letter country code.") },
      { name: "stateName", label: "State / province (optional)", maxLength: 100, show: (x) => isOverseas(x.registrationType), hint: "Foreign state or province; no Indian GST state code applies" },
      { name: "defaultSacCode", label: "Default SAC", type: "select", options: sacOptions, placeholder: "None" },
      { name: "pan", label: "PAN", upper: true, maxLength: 10, check: (x) => formatProblem("pan", x) },
      { name: "tdsApplicable", label: "Customer deducts TDS", type: "checkbox" },
      { name: "tan", label: "Customer TAN", upper: true, maxLength: 10, check: (x) => formatProblem("tan", x), show: (x) => x.tdsApplicable === true },
      { name: "tdsSectionCode", label: "TDS section", type: "select", options: sectionOptions, show: (x) => x.tdsApplicable === true, hint: "Approved sections only" },
      { name: "tdsRateOverride", label: "Rate override (%)", type: "number", check: pct, show: (x) => x.tdsApplicable === true, hint: "Leave empty to use the section rate" },
      { name: "tdsRateOverrideReason", label: "Override reason", maxLength: 500, show: (x) => x.tdsApplicable === true && x.tdsRateOverride !== "" && x.tdsRateOverride != null },
      { name: "lowerDeductionCertificateNumber", label: "Lower / nil deduction certificate no.", maxLength: 50, show: (x) => x.tdsApplicable === true },
      { name: "lowerDeductionRate", label: "Certificate rate (%)", type: "number", check: pct, show: (x) => x.tdsApplicable === true && Boolean(x.lowerDeductionCertificateNumber) },
      { name: "certificateValidFrom", label: "Certificate valid from", type: "date", show: (x) => x.tdsApplicable === true && Boolean(x.lowerDeductionCertificateNumber) },
      { name: "certificateValidTo", label: "Certificate valid to", type: "date", show: (x) => x.tdsApplicable === true && Boolean(x.lowerDeductionCertificateNumber) },
      { name: "certificateAmountLimit", label: "Certificate amount limit (INR)", type: "number", show: (x) => x.tdsApplicable === true && Boolean(x.lowerDeductionCertificateNumber) },
      { name: "supportingDocumentReference", label: "Supporting document reference", maxLength: 500, span: 2, hint: "Upload the file from the detail panel after saving" },
      { name: "effectiveFrom", label: "Effective from", type: "date", required: true },
      { name: "effectiveTo", label: "Effective to", type: "date", check: (x, all) => (all.effectiveFrom && x < all.effectiveFrom ? "Effective to must be on or after effective from." : null) },
    ],
    toForm,
    newVersion: (r) => ({ ...toForm(r), effectiveFrom: "", effectiveTo: "" }),
    initialForm: () => ({ gstApplicable: true, tdsApplicable: false }),
    searchText: (r) => `${r.clientName} ${r.gstin || ""} ${r.pan || ""} ${r.tan || ""}`,
    extraFilter: {
      label: "TDS",
      options: [
        { value: "", label: "All customers" },
        { value: "TDS", label: "Deducts TDS" },
        { value: "CERT", label: "Certificate expiring / expired" },
      ],
      test: (r, f) => (f === "TDS" ? r.tdsApplicable : r.lowerDeductionCertificateNumber && daysUntil(r.certificateValidTo) !== null && daysUntil(r.certificateValidTo) <= EXPIRY_WARNING_DAYS),
    },
    columns: [
      { key: "client", header: "Customer", render: (r) => <span className="font-semibold text-slate-800">{r.clientName || "—"}</span> },
      { key: "gst", header: "GST", render: (r) => (
        <span className="flex flex-col text-xs">
          <span>{taxLabel(r.registrationType)}{r.gstApplicable ? "" : " · GST not applicable"}</span>
          <span className="font-mono">{r.gstin || "—"}</span>
        </span>
      ) },
      { key: "state", header: "State", render: (r) => (r.stateName ? `${r.stateName}${r.stateCode ? ` (${r.stateCode})` : ""}` : r.countryCode || "—") },
      { key: "pan", header: "PAN / TAN", render: (r) => <span className="font-mono text-xs">{r.pan || "—"} / {r.tan || "—"}</span> },
      { key: "tds", header: "TDS", render: (r) => (r.tdsApplicable ? `${r.tdsSectionCode || "Section not set"}${r.tdsRateOverride != null ? ` · ${rateText(r.tdsRateOverride)}` : ""}` : "Not applicable") },
      { key: "cert", header: "Lower/Nil Certificate", render: (r) => <CertificateValidity profile={r} /> },
      { key: "effective", header: "Effective", render: (r) => <span className="whitespace-nowrap text-xs">{dateRange(r.effectiveFrom, r.effectiveTo)}</span> },
    ],
    panelTitle: (r) => r.clientName || "Tax profile",
    panelSubtitle: (r) => dateRange(r.effectiveFrom, r.effectiveTo),
    details: (r) => {
      const section = sectionByCode[r.tdsSectionCode];
      return [
        ["GST registration type", taxLabel(r.registrationType)],
        ["GST applicable", r.gstApplicable ? "Yes" : "No"],
        ["Customer GSTIN", r.gstin],
        ["State", r.stateName ? `${r.stateName}${r.stateCode ? ` (${r.stateCode})` : ""}` : null],
        ["Country", r.countryCode],
        ["Default SAC", r.defaultSacCode],
        ["PAN", r.pan],
        ["TAN", r.tan],
        ["TDS applicable", r.tdsApplicable ? "Yes" : "No"],
        ["TDS section", r.tdsSectionCode ? `${r.tdsSectionCode}${section ? ` — ${section.sectionName}` : ""}` : null],
        ["Section rate", section ? rateText(section.tdsRate) : null],
        ["Section threshold", section ? (section.thresholdType === "NONE" ? "No threshold" : `${moneyOrDash(section.thresholdAmount)} (${taxLabel(section.thresholdType)})`) : null],
        ["Rate override", r.tdsRateOverride != null ? `${rateText(r.tdsRateOverride)}${r.tdsRateOverrideReason ? ` — ${r.tdsRateOverrideReason}` : ""}` : null],
        ["Lower / nil certificate", r.lowerDeductionCertificateNumber],
        ["Certificate rate", r.lowerDeductionCertificateNumber ? rateText(r.lowerDeductionRate) : null],
        ["Certificate validity", r.lowerDeductionCertificateNumber ? <CertificateValidity key="c" profile={r} /> : null],
        ["Certificate limit", r.lowerDeductionCertificateNumber ? moneyOrDash(r.certificateAmountLimit) : null],
        ["Supporting document reference", r.supportingDocumentReference],
      ];
    },
    panelActions: (r, { remember }) => (
      <UploadButton
        label="Upload certificate / document"
        accept=".pdf,.png,.jpg,.jpeg"
        onUpload={async (file) => {
          try {
            remember(await uploadCustomerProfileDocument(r.id, file));
            showStatusToast("Document uploaded.", "success");
          } catch (err) {
            showStatusToast(getErrorMessage(err, "The document could not be uploaded."), "error");
          }
        }}
      />
    ),
    documents: (r) => <DocumentList documents={r.documents} />,
  };

  return (
    <div className="space-y-5">
      <ConsoleHeader
        eyebrow="Tax Management"
        tagline="Customers"
        title="Customer Tax Profile"
        subtitle="GSTIN, place of supply, PAN, TAN and the TDS section each customer deducts under. GST treatment and expected TDS on invoices come from the approved profile."
      />
      {clients.error && <p className="text-xs text-amber-700">{clients.error} The customer list is empty.</p>}
      {(sections.error || sac.error) && <p className="text-xs text-amber-700">TDS sections or SAC codes could not be loaded; those lists are empty.</p>}
      <MissingProfiles
        clients={clients.options}
        profiles={profilesLoaded}
        onCreate={(c) => setCreateRequest({ nonce: Date.now(), initial: { clientId: String(c.clientId) } })}
      />
      <ConfigRegister
        config={config}
        roles={roles}
        createRequest={createRequest}
        onRecordsChange={setProfilesLoaded}
        headerExtra={
          <p className="flex items-start gap-1.5 text-xs text-slate-500">
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" /> GSTIN, PAN and TAN are checked for format here and validated again by the backend on save.
            Certificate warnings start {EXPIRY_WARNING_DAYS} days before the certificate ends.
          </p>
        }
      />
    </div>
  );
}

/**
 * Customers (RMS client master, via AR) without an approved, active tax profile. RMS holds a customer's name,
 * country, email and phone but no GSTIN, PAN, TAN or state, so those are entered once here — only for the
 * customers that lack them. A pending profile is shown as such, not as missing.
 */
function MissingProfiles({ clients, profiles, onCreate }) {
  if (!profiles || !clients.length) return null;
  const status = (c) => {
    const own = profiles.filter((p) => String(p.clientId) === String(c.clientId));
    if (own.some((p) => p.approval?.approvalStatus === "APPROVED" && p.approval?.active !== false)) return "ok";
    if (own.some((p) => p.approval?.approvalStatus === "PENDING_APPROVAL")) return "pending";
    return "missing";
  };
  const rows = clients.map((c) => ({ c, s: status(c) })).filter((x) => x.s !== "ok");
  if (!rows.length) return null;
  return (
    <SectionCard
      icon={UserPlus}
      iconClass="text-amber-600"
      title={`Customers without an approved tax profile (${rows.length})`}
      subtitle="GST determination and expected TDS need an approved profile. The customer comes from the RMS client master; complete only the tax details RMS does not hold."
    >
      <ul className="divide-y divide-slate-100" data-testid="missing-profiles">
        {rows.map(({ c, s }) => (
          <li key={c.clientId} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
            <span className="font-medium text-slate-800">{c.clientName}</span>
            {s === "pending" ? (
              <span className="text-xs font-semibold text-amber-700">Profile pending approval</span>
            ) : (
              <Button variant="outline" size="small" onClick={() => onCreate(c)} aria-label={`Create tax profile for ${c.clientName}`}>
                Create profile
              </Button>
            )}
          </li>
        ))}
      </ul>
    </SectionCard>
  );
}

const isOverseas = (type) => type === "OVERSEAS";
const needsGstin = (type) => Boolean(type) && type !== "OVERSEAS" && type !== "UNREGISTERED";

/** Values to send for the registration type: fields the backend requires empty for it are cleared. */
export const forRegistrationType = (values) => ({
  ...values,
  gstin: needsGstin(values.registrationType) ? values.gstin : "",
  stateCode: isOverseas(values.registrationType) ? "" : values.stateCode,
  countryCode: isOverseas(values.registrationType) ? values.countryCode : values.countryCode || "",
});

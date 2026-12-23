import { useMemo, useState } from "react";
import { AlertTriangle, ShieldCheck } from "lucide-react";

import Button from "../../../../components/Button/Button";
import { showStatusToast } from "../../../../components/toastfy/toast";
import { ConsoleHeader, SectionCard } from "../../components/receivables/ConsoleUI";
import { ErrorBanner } from "../../components/inbox/InboxUI";
import useInboxRoles from "../../components/inbox/useInboxRoles";
import { useReportQuery } from "../../components/reporting/useReporting";
import { Dialog, inputClass } from "../../components/payments/PaymentUI";
import ARTable from "../../components/common/ARTable";
import ConfigRegister from "../../components/tax/ConfigRegister";
import { TaxPill, dateRange, DocumentList, UploadButton } from "../../components/tax/TaxUI";
import { formatDisplayDate, formatDisplayDateTime } from "../../utils/format";
import { getErrorMessage } from "../../services/incomingEmailService";
import { todayIso } from "../../services/receivablesReportingService";
import {
  TAX_RESOURCES,
  formatProblem,
  financialYearOf,
  recentFinancialYears,
  taxLabel,
  listLuts,
  createLut,
  updateLut,
  uploadLutDocument,
  verifyLut,
  listGstRegistrations,
  getExportChecks,
} from "../../services/taxComplianceService";

const fyStart = (fy) => `${fy.slice(0, 4)}-04-01`;

/** validityState from the backend (VALID, EXPIRING_SOON, EXPIRED, NOT_YET_VALID, NOT_USABLE). */
function Validity({ lut }) {
  return (
    <span className="inline-flex flex-col gap-0.5">
      <TaxPill value={lut.validityState} />
      {lut.daysToExpiry != null && lut.validityState !== "EXPIRED" && lut.daysToExpiry >= 0 && (
        <span className="text-[10px] text-slate-500">{lut.daysToExpiry} days to expiry</span>
      )}
    </span>
  );
}

function VerifyDialog({ lut, onClose, onDone }) {
  const [status, setStatus] = useState("VERIFIED");
  const [remarks, setRemarks] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  if (!lut) return null;
  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      const updated = await verifyLut(lut.id, status, remarks);
      showStatusToast("LUT verification recorded.", "success");
      onDone(updated);
    } catch (err) {
      setError(getErrorMessage(err, "The verification could not be recorded."));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog
      open
      title={`Verify LUT ${lut.lutReferenceNumber}`}
      onClose={onClose}
      busy={busy}
      footer={
        <>
          <Button variant="outline" size="small" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button variant="primary" size="small" onClick={submit} loading={busy} loadingText="Saving…">
            Record verification
          </Button>
        </>
      }
    >
      <p className="mb-3 text-sm text-slate-600">Record the result of checking the LUT on the GST portal. Zero-rated supply needs an LUT that is approved, verified and valid on the invoice date.</p>
      <label className="block text-xs font-semibold text-slate-600">
        Verification result
        <select className={inputClass(false)} value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="VERIFIED">Verified</option>
          <option value="REJECTED">Rejected</option>
          <option value="UNVERIFIED">Unverified</option>
        </select>
      </label>
      <label className="mt-3 block text-xs font-semibold text-slate-600">
        Remarks
        <textarea className={inputClass(false)} rows={3} maxLength={1000} value={remarks} onChange={(e) => setRemarks(e.target.value)} />
      </label>
      {error && (
        <div className="mt-3">
          <ErrorBanner message={error} />
        </div>
      )}
    </Dialog>
  );
}

/** Export / SEZ invoices of the current financial year whose LUT treatment the backend found invalid. */
function ExportChecks() {
  const fy = financialYearOf(todayIso());
  const range = { fromDate: fyStart(fy), toDate: todayIso() };
  const q = useReportQuery((opts) => getExportChecks(range, opts), JSON.stringify(range));
  const problems = (q.data || []).filter((c) => !c.valid);
  return (
    <SectionCard
      icon={AlertTriangle}
      iconClass="text-amber-600"
      title="Export invoices without an applicable valid LUT"
      subtitle={`Financial year ${fy} to date — checked by the backend (GET /gst/export-checks).`}
    >
      <ErrorBanner message={q.error} onRetry={q.reload} />
      {!q.error && (
        <ARTable
          headers={["Invoice", "Date", "GST Treatment", "LUT", "Problems"]}
          columns={["invoice", "date", "treatment", "lut", "problems"]}
          loading={q.loading}
          bare
          emptyMessage="Every export and SEZ invoice this year has a valid treatment."
          rows={problems.map((c) => ({
            invoice: <span className="font-mono text-xs font-semibold">{c.invoiceNumber || "—"}</span>,
            date: formatDisplayDate(c.documentDate),
            treatment: taxLabel(c.treatment),
            lut: c.lutReferenceNumber || "—",
            problems: (
              <ul className="list-disc pl-4 text-xs text-rose-700">
                {c.problems.map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ul>
            ),
          }))}
        />
      )}
    </SectionCard>
  );
}

/** LUT Management — Letters of Undertaking for zero-rated export / SEZ supply. */
export default function LutManagement() {
  const roles = useInboxRoles();
  const regs = useReportQuery((opts) => listGstRegistrations(opts), "lut-registrations");
  const lutsForAlerts = useReportQuery((opts) => listLuts(opts), "lut-alerts");
  const [verifying, setVerifying] = useState(null);
  const [rememberRef, setRememberRef] = useState(null);

  const registrations = regs.data || [];
  const regOptions = registrations.map((r) => ({ value: r.gstRegistrationId, label: `${r.gstin} — ${r.legalName}${r.approval?.approvalStatus !== "APPROVED" ? " (not approved)" : ""}` }));
  const years = recentFinancialYears();

  const alerts = useMemo(() => {
    const list = lutsForAlerts.data || [];
    return {
      expired: list.filter((l) => l.validityState === "EXPIRED" && l.approval?.active !== false),
      expiring: list.filter((l) => l.validityState === "EXPIRING_SOON"),
      pending: list.filter((l) => l.approval?.approvalStatus === "PENDING_APPROVAL"),
    };
  }, [lutsForAlerts.data]);

  const toForm = (r) => ({
    lutReferenceNumber: r.lutReferenceNumber || "",
    gstRegistrationId: r.gstRegistrationId || "",
    financialYear: r.financialYear || "",
    validFrom: r.validFrom || "",
    validTo: r.validTo || "",
    documentReference: r.documentReference || "",
    remarks: r.remarks || "",
  });

  const config = {
    resource: TAX_RESOURCES.lut,
    noun: "LUT",
    title: "Letters of Undertaking",
    subtitle: "An LUT applies only to export and SEZ supply. Domestic invoices never use it; the GST treatment shown on invoices is the backend's.",
    searchPlaceholder: "LUT reference or GSTIN",
    load: listLuts,
    create: createLut,
    update: updateLut,
    fields: () => [
      { name: "lutReferenceNumber", label: "LUT reference (ARN)", required: true, maxLength: 50 },
      { name: "gstRegistrationId", label: "Company GST registration", type: "select", required: true, options: regOptions },
      {
        name: "financialYear",
        label: "Financial year",
        required: true,
        maxLength: 7,
        placeholder: years[0],
        check: (x) => formatProblem("financialYear", x),
      },
      { name: "validFrom", label: "Valid from", type: "date", required: true },
      { name: "validTo", label: "Valid to", type: "date", required: true, check: (x, all) => (all.validFrom && x < all.validFrom ? "Valid to must be on or after valid from." : null) },
      { name: "documentReference", label: "Document reference", maxLength: 500, hint: "Upload the acknowledgement from the detail panel after saving" },
      { name: "remarks", label: "Remarks", type: "textarea", maxLength: 1000 },
    ],
    toForm,
    newVersion: (r) => ({ ...toForm(r), lutReferenceNumber: "", financialYear: "", validFrom: "", validTo: "", documentReference: "" }),
    initialForm: () => ({ financialYear: years[0] }),
    searchText: (r) => `${r.lutReferenceNumber} ${r.gstin || ""} ${r.financialYear}`,
    extraFilter: {
      label: "Financial year",
      options: [{ value: "", label: "All financial years" }, ...years.map((y) => ({ value: y, label: y }))],
      test: (r, v) => r.financialYear === v,
    },
    columns: [
      { key: "ref", header: "LUT Reference", render: (r) => <span className="font-mono text-xs font-semibold text-slate-800">{r.lutReferenceNumber}</span> },
      { key: "gstin", header: "Registration", render: (r) => <span className="font-mono text-xs">{r.gstin || "—"}</span> },
      { key: "fy", header: "FY", render: (r) => r.financialYear },
      { key: "valid", header: "Valid", render: (r) => <span className="whitespace-nowrap text-xs">{dateRange(r.validFrom, r.validTo)}</span> },
      { key: "validity", header: "Validity", render: (r) => <Validity lut={r} /> },
      { key: "verification", header: "Verification", render: (r) => <TaxPill value={r.verificationStatus} /> },
      { key: "doc", header: "Document", render: (r) => (r.documents.length ? `${r.documents.length} file${r.documents.length > 1 ? "s" : ""}` : <span className="text-amber-700">None</span>) },
      { key: "by", header: "Created / Approved by", render: (r) => <span className="text-xs">{r.approval?.createdBy || "—"} / {r.approval?.approvedBy || "—"}</span> },
    ],
    panelTitle: (r) => `LUT ${r.lutReferenceNumber}`,
    panelSubtitle: (r) => `${r.gstin || ""} · FY ${r.financialYear}`,
    details: (r) => [
      ["LUT reference", r.lutReferenceNumber],
      ["Company GSTIN", r.gstin],
      ["Financial year", r.financialYear],
      ["Valid", dateRange(r.validFrom, r.validTo)],
      ["Validity", <Validity key="v" lut={r} />],
      ["Verification", <TaxPill key="ver" value={r.verificationStatus} />],
      ["Verified by", r.verifiedBy ? `${r.verifiedBy}${r.verifiedAt ? ` · ${formatDisplayDateTime(r.verifiedAt)}` : ""}` : null],
      ["Document reference", r.documentReference],
      ["Remarks", r.remarks],
    ],
    panelActions: (r, { remember }) => (
      <>
        <UploadButton
          label="Upload LUT document"
          accept=".pdf,.png,.jpg,.jpeg"
          onUpload={async (file) => {
            try {
              remember(await uploadLutDocument(r.id, file));
              showStatusToast("Document uploaded.", "success");
            } catch (err) {
              showStatusToast(getErrorMessage(err, "The document could not be uploaded."), "error");
            }
          }}
        />
        {roles.isManager && r.approval?.active !== false && (
          <Button
            variant="outline"
            size="small"
            onClick={() => {
              setRememberRef(() => remember);
              setVerifying(r);
            }}
          >
            <ShieldCheck className="h-3.5 w-3.5" /> Verify
          </Button>
        )}
      </>
    ),
    documents: (r) => <DocumentList documents={r.documents} />,
  };

  return (
    <div className="space-y-5">
      <ConsoleHeader
        eyebrow="Tax Management"
        tagline="Zero-rated supply"
        title="LUT Management"
        subtitle="Letters of Undertaking for export and SEZ supply without IGST. Approval and portal verification are recorded by a Finance Manager."
      />

      {(alerts.expired.length > 0 || alerts.expiring.length > 0 || alerts.pending.length > 0) && (
        <div className="grid gap-2 md:grid-cols-3" data-testid="lut-alerts">
          {alerts.expired.length > 0 && (
            <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
              <strong>{alerts.expired.length} LUT expired:</strong> {alerts.expired.map((l) => l.lutReferenceNumber).join(", ")}. Exports under LUT are refused until a valid LUT is approved.
            </p>
          )}
          {alerts.expiring.length > 0 && (
            <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
              <strong>{alerts.expiring.length} expiring soon:</strong>{" "}
              {alerts.expiring.map((l) => `${l.lutReferenceNumber}${l.daysToExpiry != null ? ` (${l.daysToExpiry} days)` : ""}`).join(", ")}.
            </p>
          )}
          {alerts.pending.length > 0 && (
            <p className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-xs text-blue-800">
              <strong>{alerts.pending.length} pending approval:</strong> {alerts.pending.map((l) => l.lutReferenceNumber).join(", ")}.
            </p>
          )}
        </div>
      )}

      {regs.error && <p className="text-xs text-amber-700">GST registrations could not be loaded ({regs.error}); the registration list is empty.</p>}
      <ConfigRegister config={config} roles={roles} />
      <ExportChecks />

      <VerifyDialog
        lut={verifying}
        onClose={() => setVerifying(null)}
        onDone={(updated) => {
          rememberRef?.(updated);
          setVerifying(null);
          lutsForAlerts.reload();
        }}
      />
    </div>
  );
}

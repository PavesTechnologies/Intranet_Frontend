import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { FileSpreadsheet, SearchX, Upload, CheckCircle2, Trash2, RefreshCw, ListChecks } from "lucide-react";

import Button from "../../../../components/Button/Button";
import { showStatusToast } from "../../../../components/toastfy/toast";
import ARTabs from "../../components/common/ARTabs";
import ARTable from "../../components/common/ARTable";
import { ConsoleHeader, RegisterCard, SectionCard } from "../../components/receivables/ConsoleUI";
import { FilterSelect } from "../../components/receivables/ReceivablesWidgets";
import { ErrorBanner } from "../../components/inbox/InboxUI";
import useInboxRoles from "../../components/inbox/useInboxRoles";
import { useReportQuery } from "../../components/reporting/useReporting";
import { ReasonDialog } from "../../components/payments/PaymentUI";
import { TaxPill } from "../../components/tax/TaxUI";
import { formatCurrencyPrecise, formatDisplayDate, formatDisplayDateTime } from "../../utils/format";
import { getErrorMessage } from "../../services/incomingEmailService";
import { loadClientOptions } from "../../services/paymentTrackingService";
import {
  FORM26AS_SOURCE_TYPES,
  FORM26AS_CSV_HEADER,
  FORM26AS_CSV_HEADER_LEGACY,
  recentFinancialYears,
  taxLabel,
  hasTdsEvidence,
  listTdsDeductions,
  importForm26as,
  listForm26asImports,
  getForm26asImport,
  confirmForm26asImport,
  discardForm26asImport,
  listUnmatchedForm26as,
  tdsForms,
  TDS_VERIFICATION_STAGES,
  tdsInrAmount,
  tdsReportingCurrency,
  isForeignCurrencyTds,
} from "../../services/taxComplianceService";

// Form names by tax year (Form 131 / 168 from 1 April 2026, Form 16A / 26AS before); API values keep their names.
const TABS = [
  { key: "status", label: "Deduction Status", icon: ListChecks },
  { key: "imports", label: "Tax Credit Import (Form 168 / 26AS / AIS)", icon: FileSpreadsheet },
  { key: "unmatched", label: "Unmatched Tax-Credit Entries", icon: SearchX },
];

/** Certificate status of a deduction — separate from the tax-credit status (a certificate alone is not a matched credit). */
/*
 * Customer evidence (what the customer gave: a document, its reference, a Form 131 / 16A number) — tracked separately
 * from tax-credit verification (Form 168 / 26AS / AIS import). Neither implies the other.
 */
export const evidenceStatusOf = (d) => {
  // evidenceStatus (PROVIDED | NOT_PROVIDED) is the backend's; the local rule is only for a backend that predates it
  const provided = d.evidenceStatus ? d.evidenceStatus === "PROVIDED" : hasTdsEvidence(d);
  if (!provided) return { key: "EVIDENCE_PENDING", label: "Evidence Pending", tone: "warning" };
  const kind = d.supportingDocumentId ? "Document" : d.certificateNumber || d.certificateId ? "Certificate" : "Reference";
  return { key: "EVIDENCE_RECEIVED", label: `${kind} Received`, tone: "info" };
};
/** taxCreditStatus as the backend derives it (NOT_APPLICABLE | PENDING | VERIFIED | MISMATCHED | NOT_REFLECTED). */
const TAX_CREDIT = {
  NOT_APPLICABLE: { key: "NOT_APPLICABLE", label: "Not Applicable", tone: "neutral" },
  PENDING: { key: "CREDIT_PENDING", label: "Tax Credit Pending", tone: "warning" },
  VERIFIED: { key: "RECONCILED", label: "Credit Verified", tone: "success" },
  MISMATCHED: { key: "MISMATCHED", label: "Discrepancy", tone: "danger" },
  NOT_REFLECTED: { key: "NOT_REFLECTED", label: "Not Reflected", tone: "danger" },
};

/** Tax-credit (annual tax statement) status: the backend's taxCreditStatus; from the reconciliation status only for an older backend. */
export const taxCreditStatusOf = (d) =>
  TAX_CREDIT[d.taxCreditStatus] ||
  ({
    // REFLECTED_IN_26AS: set by imports before tax-credit verification (booking F + company PAN) existed
    REFLECTED_IN_26AS: { key: "REFLECTED", label: "Credit Reflected", tone: "info" },
    RECONCILED: { key: "RECONCILED", label: "Credit Verified", tone: "success" },
    NOT_REFLECTED: { key: "NOT_REFLECTED", label: "Not Reflected", tone: "danger" },
    MISMATCHED: { key: "MISMATCHED", label: "Discrepancy", tone: "danger" },
  })[d.reconciliationStatus] || { key: "CREDIT_PENDING", label: "Tax Credit Pending", tone: "warning" };

function DeductionStatus() {
  const clients = useClients();
  const years = recentFinancialYears();
  const [filters, setFilters] = useState({ clientId: "", financialYear: "", stage: "" });
  const q = useReportQuery((opts) => listTdsDeductions({ clientId: filters.clientId, financialYear: filters.financialYear }, opts), `${filters.clientId}|${filters.financialYear}`);
  const rows = (q.data || []).filter((d) => d.status !== "PENDING_ACCEPTANCE" && d.status !== "REJECTED" && (!filters.stage || d.verificationStage === filters.stage));
  const set = (patch) => setFilters((f) => ({ ...f, ...patch }));
  return (
    <RegisterCard
      title="Reconciliation status by deduction"
      subtitle="Accepted customer TDS: the certificate and the tax credit are tracked separately — receiving the certificate does not mean the credit has been matched."
      wideToolbar
      toolbar={
        <>
          <FilterSelect label="Customer" value={filters.clientId} onChange={(v) => set({ clientId: v })} options={[{ value: "", label: "All customers" }, ...clients.map((c) => ({ value: String(c.clientId), label: c.clientName }))]} />
          <FilterSelect label="Financial year" value={filters.financialYear} onChange={(v) => set({ financialYear: v })} options={[{ value: "", label: "All years" }, ...years.map((y) => ({ value: y, label: y }))]} />
          <FilterSelect
            label="Stage"
            value={filters.stage}
            onChange={(v) => set({ stage: v })}
            options={[{ value: "", label: "All stages" }, ...TDS_VERIFICATION_STAGES.filter((v) => v !== "CUSTOMER_CONFIRMED" && v !== "REJECTED").map((v) => ({ value: v, label: taxLabel(v) }))]}
          />
          <Button variant="outline" size="small" onClick={q.reload} disabled={q.loading} aria-label="Refresh deduction status">
            <RefreshCw className={`h-3.5 w-3.5 ${q.loading ? "animate-spin" : ""}`} />
          </Button>
        </>
      }
    >
      {q.error ? (
        <ErrorBanner message={q.error} onRetry={q.reload} />
      ) : (
        <ARTable
          headers={["Invoice", "Customer", "TDS (INR)", "TDS (Invoice Currency)", "Section", "Deduction Date", "TDS Deducted", "Customer Evidence", "Tax Credit Status", "Reconciliation Status"]}
          columns={["invoice", "client", "amount", "amountInvoice", "section", "date", "deducted", "evidence", "credit", "stage"]}
          loading={q.loading}
          bare
          emptyMessage="No accepted customer TDS for these filters."
          rows={rows.map((d) => {
            const forms = tdsForms(d);
            const evidence = evidenceStatusOf(d);
            const credit = taxCreditStatusOf(d);
            return {
              invoice: <span className="font-mono text-xs font-semibold">{d.invoiceNumber || "—"}</span>,
              client: d.clientName || "—",
              // Statutory figure: the INR deducted (deductedAmountInr), never the invoice-currency amount.
              amount: <span className="font-semibold tabular-nums">{inr(tdsInrAmount(d), tdsReportingCurrency(d))}</span>,
              amountInvoice: (
                <span className="tabular-nums text-slate-600">
                  {isForeignCurrencyTds(d.currencyCode, d.reportingCurrency) ? formatCurrencyPrecise(d.deductedAmount, d.currencyCode) : "—"}
                </span>
              ),
              deducted: <TaxPill value={d.status} />,
              section: <span className="font-mono">{d.sectionCode}</span>,
              date: formatDisplayDate(d.deductionDate),
              evidence: (
                <span className="flex flex-col gap-0.5">
                  <TaxPill value={evidence.key} text={evidence.label} tone={evidence.tone} />
                  {d.certificateNumber && <span className="font-mono text-[10px] text-slate-500">{forms.certificate} {d.certificateNumber}</span>}
                </span>
              ),
              credit: <TaxPill value={credit.key} text={`${credit.label} (${forms.taxCredit})`} tone={credit.tone} />,
              stage: <TaxPill value={d.verificationStage || d.reconciliationStatus} />,
            };
          })}
        />
      )}
    </RegisterCard>
  );
}
// Statutory TDS figures are INR. Certificate, Form 168 / 26AS and summary amounts come from the backend already in INR.
function inr(v, c = "INR") {
  return v === null || v === undefined ? "—" : formatCurrencyPrecise(v, c || "INR");
}

function useClients() {
  const { isExecutive, isManager } = useInboxRoles();
  const [clients, setClients] = useState([]);
  useEffect(() => {
    let alive = true;
    loadClientOptions({ isExecutive, isManager })
      .then((r) => alive && setClients(r.options || []))
      .catch(() => alive && setClients([]));
    return () => {
      alive = false;
    };
  }, [isExecutive, isManager]);
  return clients;
}

/* ------------------------------ 26AS / AIS ------------------------------ */

/** Booking status as the statement names it; only F (Final) verifies a tax credit. */
const BOOKING_LABELS = { F: "F (Final)", P: "P (Provisional)", U: "U (Unmatched)", O: "O (Overbooked)" };
const bookingText = (b) => (b ? BOOKING_LABELS[b] || b : "—");
const entryStatusText = (s) => (s === "PENDING_VERIFICATION" ? "Pending Verification" : taxLabel(s));
const panText = (e) => (e.panVerified === true ? "Verified" : e.panVerified === false ? "Other PAN" : e.deducteePan ? "Not verifiable" : "Not in file");

/** ar.tax-compliance.deductee-pan as the backend reports it: without it no tax credit is verified. */
function PanConfigNotice({ status }) {
  if (!status || status === "CONFIGURED") return null;
  return (
    <p role="alert" className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800" data-testid="pan-not-configured">
      {status === "INVALID" ? "The configured company PAN is not a valid PAN" : "The company PAN is not configured"} (ar.tax-compliance.deductee-pan). Files can be
      previewed and confirmed, but no tax credit is verified and no deduction is reconciled until it is set.
    </p>
  );
}

function ImportPreview({ imp, onConfirm, onDiscard, busy }) {
  const counts = useMemo(() => {
    const c = {};
    for (const e of imp.entries) c[e.status] = (c[e.status] || 0) + 1;
    return c;
  }, [imp.entries]);
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <TaxPill value={imp.status} />
        <span>{taxLabel(imp.sourceType)} · FY {imp.financialYear} · {imp.fileName}</span>
        <span>
          · {imp.totalLines} lines, {imp.invalidLines} invalid{imp.matchedLines != null ? `, ${imp.matchedLines} verified` : ""}
          {imp.pendingLines ? `, ${imp.pendingLines} pending verification` : ""}
        </span>
        {Object.entries(counts).map(([k, n]) => (
          <TaxPill key={k} value={k} text={`${entryStatusText(k)}: ${n}`} />
        ))}
      </div>
      <PanConfigNotice status={imp.deducteePanStatus} />
      {imp.status === "PREVIEWED" && (
        <p className="rounded-md border border-blue-200 bg-blue-50 px-3 py-2 text-xs text-blue-800">
          Preview only — nothing is matched yet. Confirm to let the backend match the entries to AR&apos;s TDS (TAN + section + financial year + quarter, totals within tolerance).
          A deduction is reconciled only when every line of its group has booking status F (Final) and the company&apos;s PAN; otherwise it stays pending.
        </p>
      )}
      <ARTable
        headers={["Line", "Deductor", "TAN", "Section", "Date", "FY / Q", "Amount Paid", "TDS Deposited", "Booking", "Deductee PAN", "AR TDS", "Difference", "Status", "Message"]}
        columns={["line", "name", "tan", "section", "date", "period", "paid", "tds", "booking", "pan", "ar", "diff", "status", "msg"]}
        bare
        emptyMessage="The file has no lines."
        rows={imp.entries.map((e) => ({
          line: e.lineNumber,
          name: e.deductorName || "—",
          tan: <span className="font-mono text-xs">{e.deductorTan || "—"}</span>,
          section: e.sectionCode || "—",
          date: formatDisplayDate(e.transactionDate),
          period: `${e.financialYear || "—"} ${e.quarter || ""}`,
          paid: <span className="tabular-nums">{inr(e.amountPaid)}</span>,
          tds: <span className="tabular-nums">{inr(e.tdsAmount)}</span>,
          booking: <span className={e.finalBooking ? "" : "text-amber-700"}>{bookingText(e.bookingStatus)}</span>,
          pan: (
            <span className="flex flex-col text-xs">
              <span className="font-mono">{e.deducteePan || "—"}</span>
              <span className={e.panVerified ? "text-emerald-700" : "text-amber-700"}>{panText(e)}</span>
            </span>
          ),
          ar: <span className="tabular-nums">{inr(e.arTdsAmount)}</span>,
          diff: <span className="tabular-nums">{inr(e.differenceAmount)}</span>,
          status: <TaxPill value={e.status} text={entryStatusText(e.status)} />,
          msg: <span className="text-xs text-slate-600">{e.message || ""}</span>,
        }))}
      />
      {imp.status === "PREVIEWED" && (
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="outline" size="small" onClick={onDiscard} disabled={busy}>
            <Trash2 className="h-3.5 w-3.5" /> Discard import
          </Button>
          <Button variant="primary" size="small" onClick={onConfirm} loading={busy} loadingText="Matching…">
            <CheckCircle2 className="h-3.5 w-3.5" /> Confirm and match
          </Button>
        </div>
      )}
    </div>
  );
}

function Imports() {
  const years = recentFinancialYears();
  const list = useReportQuery((opts) => listForm26asImports(opts), "imports");
  const [fy, setFy] = useState(years[0]);
  const [source, setSource] = useState("FORM_26AS");
  const [uploading, setUploading] = useState(false);
  const [current, setCurrent] = useState(null);
  const [busy, setBusy] = useState(false);
  const [discarding, setDiscarding] = useState(false);
  const [error, setError] = useState(null);
  const fileRef = useRef(null);

  const upload = async (file) => {
    setUploading(true);
    setError(null);
    try {
      const imp = await importForm26as({ file, financialYear: fy, sourceType: source });
      setCurrent(imp);
      list.reload();
      showStatusToast("File imported for preview.", "success");
    } catch (err) {
      setError(getErrorMessage(err, "The file could not be imported."));
    } finally {
      setUploading(false);
    }
  };
  const open = async (importId) => {
    setError(null);
    try {
      setCurrent(await getForm26asImport(importId));
    } catch (err) {
      setError(getErrorMessage(err, "The import could not be loaded."));
    }
  };
  const confirm = async () => {
    setBusy(true);
    try {
      setCurrent(await confirmForm26asImport(current.importId));
      list.reload();
      showStatusToast("Import confirmed; deductions with a verified tax credit are reconciled.", "success");
    } catch (err) {
      showStatusToast(getErrorMessage(err, "The import could not be confirmed."), "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <SectionCard
        icon={Upload}
        title="Import Form 168 / 26AS / AIS (CSV)"
        subtitle="Tax-credit verification. No portal integration: download the statement from TRACES / the income-tax portal and upload it here."
      >
        <div className="flex flex-wrap items-end gap-3">
          <FilterSelect label="Financial year" value={fy} onChange={setFy} options={years.map((y) => ({ value: y, label: y }))} />
          <FilterSelect label="Source" value={source} onChange={setSource} options={FORM26AS_SOURCE_TYPES.map((s) => ({ value: s, label: taxLabel(s) }))} />
          <input
            ref={fileRef}
            type="file"
            accept=".csv,text/csv"
            className="hidden"
            aria-label="26AS / AIS CSV file"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (file) upload(file);
            }}
          />
          <Button variant="primary" size="small" onClick={() => fileRef.current?.click()} loading={uploading} loadingText="Importing…">
            <Upload className="h-3.5 w-3.5" /> Upload CSV
          </Button>
        </div>
        <p className="mt-2 text-[11px] text-slate-500">
          Expected header: <code className="rounded bg-slate-100 px-1">{FORM26AS_CSV_HEADER}</code>. Dates as yyyy-MM-dd, dd-MMM-yyyy or dd/MM/yyyy. Only
          booking status F (Final) with the company&apos;s PAN verifies a tax credit. The older header without deductee_pan (
          <code className="rounded bg-slate-100 px-1">{FORM26AS_CSV_HEADER_LEGACY}</code>) is still accepted, but its lines stay pending verification.
        </p>
        <div className="mt-2">
          <PanConfigNotice status={(list.data || [])[0]?.deducteePanStatus} />
        </div>
        {error && (
          <div className="mt-3">
            <ErrorBanner message={error} />
          </div>
        )}
      </SectionCard>

      {current && (
        <SectionCard title={`Import ${current.fileName || ""}`} subtitle={`Imported by ${current.importedBy || "—"} · ${formatDisplayDateTime(current.createdAt)}`}>
          <ImportPreview imp={current} busy={busy} onConfirm={confirm} onDiscard={() => setDiscarding(true)} />
        </SectionCard>
      )}

      <RegisterCard title="Import history" subtitle="Previews stay unmatched until confirmed.">
        {list.error ? (
          <ErrorBanner message={list.error} onRetry={list.reload} />
        ) : (
          <ARTable
            headers={["File", "Source", "FY", "Lines", "Invalid", "Verified", "Pending", "Status", "Imported", "Confirmed"]}
            columns={["file", "source", "fy", "lines", "invalid", "matched", "pending", "status", "by", "confirmed"]}
            loading={list.loading}
            bare
            emptyMessage="No 26AS / AIS file has been imported."
            rows={(list.data || []).map((i) => ({
              onRowClick: () => open(i.importId),
              file: i.fileName || "—",
              source: taxLabel(i.sourceType),
              fy: i.financialYear,
              lines: i.totalLines,
              invalid: i.invalidLines,
              matched: i.matchedLines ?? "—",
              pending: i.pendingLines ?? "—",
              status: <TaxPill value={i.status} />,
              by: <span className="text-xs">{i.importedBy || "—"} · {formatDisplayDateTime(i.createdAt)}</span>,
              confirmed: <span className="text-xs">{i.confirmedBy ? `${i.confirmedBy} · ${formatDisplayDateTime(i.confirmedAt)}` : "—"}</span>,
            }))}
          />
        )}
      </RegisterCard>

      <ReasonDialog
        open={discarding}
        title="Discard import"
        message="The preview is discarded; nothing is matched."
        confirmText="Discard"
        onClose={() => setDiscarding(false)}
        onConfirm={async (reason) => {
          try {
            setCurrent(await discardForm26asImport(current.importId, reason));
          } catch (err) {
            throw new Error(getErrorMessage(err, "The import could not be discarded."));
          }
          setDiscarding(false);
          list.reload();
        }}
      />
    </div>
  );
}

function Unmatched() {
  const q = useReportQuery((opts) => listUnmatchedForm26as(opts), "unmatched");
  return (
    <RegisterCard
      title="Unmatched and unverified tax-credit entries"
      subtitle="Confirmed entries the backend could not match to AR's customer TDS (wrong TAN or section, no deduction, a different amount), and matching entries still pending verification (booking not F, or no company PAN)."
    >
      {q.error ? (
        <ErrorBanner message={q.error} onRetry={q.reload} />
      ) : (
        <ARTable
          headers={["Deductor", "TAN", "Section", "Date", "FY / Q", "TDS Deposited", "Booking", "Deductee PAN", "AR TDS", "Difference", "Status", "Message"]}
          columns={["name", "tan", "section", "date", "period", "tds", "booking", "pan", "ar", "diff", "status", "msg"]}
          loading={q.loading}
          bare
          emptyMessage="Every confirmed 26AS / AIS entry is matched."
          rows={(q.data || []).map((e) => ({
            name: e.deductorName || "—",
            tan: <span className="font-mono text-xs">{e.deductorTan || "—"}</span>,
            section: e.sectionCode || "—",
            date: formatDisplayDate(e.transactionDate),
            period: `${e.financialYear || "—"} ${e.quarter || ""}`,
            tds: <span className="tabular-nums">{inr(e.tdsAmount)}</span>,
            booking: bookingText(e.bookingStatus),
            pan: <span className="font-mono text-xs">{e.deducteePan || "—"}</span>,
            ar: <span className="tabular-nums">{inr(e.arTdsAmount)}</span>,
            diff: <span className="tabular-nums">{inr(e.differenceAmount)}</span>,
            status: <TaxPill value={e.status} text={entryStatusText(e.status)} />,
            msg: <span className="text-xs text-slate-600">{e.message || ""}</span>,
          }))}
        />
      )}
    </RegisterCard>
  );
}

/**
 * TDS Reconciliation — deduction status, tax-credit import (Form 168 / 26AS / AIS: preview → confirm) and unmatched or
 * unverified entries. Matching and verification are the backend's. Certificate registration is no longer a step of the
 * workflow (its API and records are kept; a Form 131 / 16A number recorded on a deduction is customer evidence).
 */
export default function TdsReconciliation() {
  const [params, setParams] = useSearchParams();
  const tab = TABS.some((t) => t.key === params.get("tab")) ? params.get("tab") : "status";
  return (
    <div className="space-y-5">
      <ConsoleHeader
        eyebrow="Tax Management"
        tagline="Customer TDS"
        title="TDS Reconciliation"
        subtitle="Verify the TDS customers deducted against the annual tax statement (Form 168, earlier Form 26AS) / AIS. The backend matches by TAN, section, financial year and quarter, and reconciles only final entries carrying the company's PAN."
      />
      <ARTabs label="TDS reconciliation sections" tabs={TABS} activeKey={tab} onChange={(k) => setParams(k === "status" ? {} : { tab: k }, { replace: true })} />
      {tab === "status" && <DeductionStatus />}
      {tab === "imports" && <Imports />}
      {tab === "unmatched" && <Unmatched />}
    </div>
  );
}

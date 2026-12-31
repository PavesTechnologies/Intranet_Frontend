import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { RefreshCw, Undo2, ClipboardCheck } from "lucide-react";

import Button from "../../../../components/Button/Button";
import { showStatusToast } from "../../../../components/toastfy/toast";
import ARTable from "../../components/common/ARTable";
import ARClearFiltersButton from "../../components/common/ARClearFiltersButton";
import { ConsoleHeader, RegisterCard, SectionCard, Segmented, StatTile, StatTileGrid } from "../../components/receivables/ConsoleUI";
import { FilterSelect, NumberedPagination } from "../../components/receivables/ReceivablesWidgets";
import { ErrorBanner, SidePanel } from "../../components/inbox/InboxUI";
import useInboxRoles from "../../components/inbox/useInboxRoles";
import { useReportQuery } from "../../components/reporting/useReporting";
import { Dialog, ReasonDialog, inputClass } from "../../components/payments/PaymentUI";
import { TaxPill, DetailList, HistoryList, DocumentList, UploadButton, rateText, TAX_PATHS } from "../../components/tax/TaxUI";
import { TdsDecisionDialogs, frozenRateText } from "../../components/tax/InvoiceTaxPanels";
import TdsAcceptanceReview from "../../components/tax/TdsAcceptanceReview";
import { formatCurrencyPrecise, formatExchangeRate, formatDisplayDate, formatDisplayDateTime } from "../../utils/format";
import { getErrorMessage } from "../../services/incomingEmailService";
import { loadClientOptions } from "../../services/paymentTrackingService";
import {
  QUARTERS,
  TDS_RECONCILIATION_STATUSES,
  TDS_DEDUCTION_STATUSES,
  tdsClaimActions,
  tdsForms,
  MANUAL_RECONCILIATION_STATUSES,
  taxLabel,
  recentFinancialYears,
  listTdsDeductions,
  getTdsReceivableSummary,
  getTdsDeductionHistory,
  reverseTdsDeduction,
  reconcileTdsDeduction,
  uploadTdsDocument,
  isForeignCurrencyTds,
  tdsReportingCurrency,
  tdsInrAmount,
} from "../../services/taxComplianceService";

const PAGE_SIZE = 15;
// Each currency in its own precision (display only). Receivable-summary totals are INR (the backend sums INR amounts).
const inr = (v, c = "INR") => (v === null || v === undefined ? "—" : formatCurrencyPrecise(v, c || "INR"));
const EMPTY = { clientId: "", financialYear: "", quarter: "", sectionCode: "", status: "", reconciliationStatus: "" };

/** Certificate (Form 16A) and 26AS columns, read from the backend's reconciliation status. */
const certificateState = (d) =>
  d.certificateNumber ? `Received (${d.certificateNumber})` : ["CERTIFICATE_RECEIVED", "RECONCILED"].includes(d.reconciliationStatus) ? "Received" : "Not received";
const form26asState = (d) =>
  ({ REFLECTED_IN_26AS: "Reflected", RECONCILED: "Reflected", NOT_REFLECTED: "Not reflected", MISMATCHED: "Mismatched" })[d.reconciliationStatus] || "Not checked";

function ReconcileDialog({ deduction, onClose, onDone }) {
  const [status, setStatus] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  useEffect(() => {
    if (deduction) {
      setStatus(deduction.reconciliationStatus === "REVERSED" ? "" : deduction.reconciliationStatus);
      setNote("");
      setError(null);
    }
  }, [deduction]);
  if (!deduction) return null;
  const submit = async () => {
    if (!status || !note.trim()) {
      setError("Choose a status and enter a note.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      onDone(await reconcileTdsDeduction(deduction.tdsDeductionId, status, note.trim()));
      showStatusToast("Reconciliation status recorded.", "success");
    } catch (err) {
      setError(getErrorMessage(err, "The reconciliation status could not be recorded."));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog
      open
      title="Manual reconciliation"
      onClose={onClose}
      busy={busy}
      footer={
        <>
          <Button variant="outline" size="small" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button variant="primary" size="small" onClick={submit} loading={busy} loadingText="Saving…">
            Record status
          </Button>
        </>
      }
    >
      <p className="mb-3 text-sm text-slate-600">
        Use this when evidence was checked outside the Form 16A / 26AS matching (for example a TRACES lookup). The note is kept in the history.
      </p>
      <label className="block text-xs font-semibold text-slate-600">
        Reconciliation status
        <select className={inputClass(false)} value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">Select…</option>
          {MANUAL_RECONCILIATION_STATUSES.map((s) => (
            <option key={s} value={s}>
              {taxLabel(s)}
            </option>
          ))}
        </select>
      </label>
      <label className="mt-3 block text-xs font-semibold text-slate-600">
        Note <span className="text-red-600">*</span>
        <textarea className={inputClass(false)} rows={3} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} />
      </label>
      {error && (
        <div className="mt-3">
          <ErrorBanner message={error} />
        </div>
      )}
    </Dialog>
  );
}

function DeductionPanel({ deduction: d, onClose, onChanged, roles }) {
  const history = useReportQuery((opts) => (d ? getTdsDeductionHistory(d.tdsDeductionId, opts) : Promise.resolve([])), d?.tdsDeductionId || "none");
  const [reversing, setReversing] = useState(false);
  const [reconciling, setReconciling] = useState(false);
  const [deciding, setDeciding] = useState(null);
  const active = d?.status === "ACTIVE";
  const pending = d?.status === "PENDING_ACCEPTANCE";
  const actions = tdsClaimActions(d, roles);
  const forms = tdsForms(d || {});
  const update = (next) => {
    onChanged(next);
    history.reload();
  };
  return (
    <SidePanel
      open={Boolean(d)}
      onClose={onClose}
      title={d ? `TDS ${d.sectionCode} — ${d.invoiceNumber}` : ""}
      subtitle={d ? `${d.clientName || ""} · FY ${d.financialYear} ${d.quarter}` : ""}
      badge={d ? <TaxPill value={d.verificationStage || d.reconciliationStatus} /> : null}
      footer={
        d ? (
          <div className="flex flex-wrap gap-2">
            <UploadButton
              label="Upload evidence"
              accept=".pdf,.png,.jpg,.jpeg"
              disabled={!active && !pending}
              onUpload={async (file) => {
                try {
                  update(await uploadTdsDocument(d.tdsDeductionId, file));
                  showStatusToast(pending ? "Evidence uploaded. The claim is now under Finance review." : "Evidence uploaded.", "success");
                } catch (err) {
                  showStatusToast(getErrorMessage(err, "The document could not be uploaded."), "error");
                }
              }}
            />
            {actions.canDecide && (
              <>
                <Button variant="primary" size="small" onClick={() => setDeciding({ kind: "accept", deduction: d })}>
                  Accept claim
                </Button>
                <Button variant="outline" size="small" onClick={() => setDeciding({ kind: "reject", deduction: d })}>
                  Reject claim
                </Button>
              </>
            )}
            {actions.ownClaim && <span className="self-center text-xs text-slate-500">Recorded by you — another Finance Manager decides.</span>}
            {active && (
              <Button variant="outline" size="small" onClick={() => setReconciling(true)}>
                <ClipboardCheck className="h-3.5 w-3.5" /> Manual reconciliation
              </Button>
            )}
            {active && (
              <Button variant="outline" size="small" onClick={() => setReversing(true)}>
                <Undo2 className="h-3.5 w-3.5" /> Reverse TDS
              </Button>
            )}
          </div>
        ) : null
      }
    >
      {d && (
        <div className="space-y-5">
          {d.evidencePending && active && (
            <p className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
              Tax credit not verified: the deduction settles the invoice, but no final {forms.taxCredit} / AIS entry with the company&apos;s PAN has confirmed it yet.
            </p>
          )}
          {pending && (
            <p className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
              Customer TDS claim awaiting Finance acceptance: it does not settle the invoice yet, so the amount is still outstanding.
            </p>
          )}
          <DetailList
            items={[
              ["Customer", d.clientName],
              ["Invoice", d.invoiceId ? <Link key="i" to={`/account-receivable/invoices/${d.invoiceId}`} className="text-blue-700 hover:underline">{d.invoiceNumber}</Link> : d.invoiceNumber],
              ["Payment", d.paymentId ? <Link key="p" to={`/account-receivable/payment-tracking/${d.paymentId}`} className="text-blue-700 hover:underline">With bank payment</Link> : "TDS-only (no bank payment)"],
              ["Section", d.sectionCode],
              ["Customer TAN", d.customerTan],
              ["TDS base", inr(d.baseAmount, d.currencyCode)],
              ["Rate applied / expected", `${rateText(d.tdsRate)} / ${rateText(d.expectedRate)}`],
              ["Rate variance", inr(d.rateVarianceAmount, d.currencyCode)],
              ...(isForeignCurrencyTds(d.currencyCode, d.reportingCurrency)
                ? [
                    [`TDS deducted (${tdsReportingCurrency(d)})`, inr(tdsInrAmount(d), tdsReportingCurrency(d))],
                    [`TDS deducted (${d.currencyCode})`, inr(d.deductedAmount, d.currencyCode)],
                    [`TDS base (${tdsReportingCurrency(d)})`, inr(d.baseAmountInr, tdsReportingCurrency(d))],
                    [`Rate variance (${tdsReportingCurrency(d)})`, inr(d.rateVarianceAmountInr, tdsReportingCurrency(d))],
                    ["Frozen exchange rate", frozenRateText(d)],
                    ["Rate effective date", d.exchangeRateEffectiveDate ? formatDisplayDate(d.exchangeRateEffectiveDate) : "—"],
                  ]
                : [["TDS deducted", inr(d.deductedAmount, d.currencyCode)]]),
              ["Deduction date", formatDisplayDate(d.deductionDate)],
              ["FY / quarter", `${d.financialYear} ${d.quarter}`],
              ["Status", <TaxPill key="s" value={d.status} />],
              ["Verification stage", <TaxPill key="v" value={d.verificationStage} />],
              [`Certificate (${forms.certificate})`, certificateState(d)],
              [`Tax credit (${forms.taxCredit} / AIS)`, form26asState(d)],
              ["Reconciliation note", d.reconciliationNote],
              ["Remarks", d.remarks],
              ["Recorded by", d.recordedBy ? `${d.recordedBy} · ${formatDisplayDateTime(d.recordedAt)}` : null],
              d.acceptedAt ? ["Accepted", `${d.acceptedBy || ""} · ${formatDisplayDateTime(d.acceptedAt)}${d.acceptanceNote ? ` — ${d.acceptanceNote}` : ""}`] : null,
              d.rejectedAt ? ["Rejected", `${d.rejectedBy || ""} · ${formatDisplayDateTime(d.rejectedAt)} — ${d.rejectionReason || ""}`] : null,
              d.reversedAt ? ["Reversed", `${d.reversedBy || ""} · ${formatDisplayDateTime(d.reversedAt)} — ${d.reversalReason || ""}`] : null,
            ]}
          />
          <section>
            <h4 className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-500">Evidence document</h4>
            <DocumentList documents={d.supportingDocumentId ? [{ documentId: d.supportingDocumentId, fileName: d.supportingDocumentReference || "TDS evidence" }] : []} emptyMessage="No evidence uploaded." />
          </section>
          <section>
            <h4 className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-500">History</h4>
            {history.error ? <ErrorBanner message={history.error} onRetry={history.reload} /> : <HistoryList history={history.data || []} />}
          </section>
        </div>
      )}
      <ReasonDialog
        open={reversing}
        title="Reverse TDS deduction"
        message="The deduction is reversed and kept in history; its amount becomes outstanding on the invoice again."
        confirmText="Reverse TDS"
        onClose={() => setReversing(false)}
        onConfirm={async (reason) => {
          try {
            update(await reverseTdsDeduction(d.tdsDeductionId, reason));
          } catch (err) {
            throw new Error(getErrorMessage(err, "The TDS could not be reversed."));
          }
          showStatusToast("TDS reversed.", "success");
          setReversing(false);
        }}
      />
      <TdsDecisionDialogs
        deciding={deciding}
        onClose={() => setDeciding(null)}
        onDone={async () => {
          setDeciding(null);
          onChanged(null, { reload: true });
          history.reload();
        }}
      />
      {reconciling && (
        <ReconcileDialog
          deduction={d}
          onClose={() => setReconciling(false)}
          onDone={(next) => {
            update(next);
            setReconciling(false);
          }}
        />
      )}
    </SidePanel>
  );
}

/** TDS Receivable — customer TDS deductions and their evidence / reconciliation status, from /api/v1/tds. */
export default function TdsReceivable() {
  const roles = useInboxRoles();
  const { isExecutive, isManager } = roles;
  const [params, setParams] = useSearchParams();
  const view = params.get("view") === "review" ? "review" : "deductions";
  const setView = (v) => {
    const next = new URLSearchParams(params);
    if (v === "review") next.set("view", "review");
    else next.delete("view");
    setParams(next, { replace: true });
  };
  const [filters, setFilters] = useState(EMPTY);
  const [page, setPage] = useState(1);
  const [clients, setClients] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [overrides, setOverrides] = useState({});
  const years = recentFinancialYears();

  useEffect(() => {
    let alive = true;
    loadClientOptions({ isExecutive, isManager })
      .then((r) => alive && setClients(r.options || []))
      .catch(() => alive && setClients([]));
    return () => {
      alive = false;
    };
  }, [isExecutive, isManager]);

  const key = JSON.stringify(filters);
  const list = useReportQuery((opts) => listTdsDeductions(filters, opts), key);
  const summary = useReportQuery((opts) => getTdsReceivableSummary({ clientId: filters.clientId, financialYear: filters.financialYear }, opts), `${filters.clientId}|${filters.financialYear}`);

  const rows = useMemo(() => (list.data || []).map((d) => overrides[d.tdsDeductionId] || d), [list.data, overrides]);
  const selected = rows.find((d) => d.tdsDeductionId === selectedId) || null;
  const set = (patch) => {
    setFilters((f) => ({ ...f, ...patch }));
    setPage(1);
  };
  const sections = Array.from(new Set((summary.data || []).map((s) => s.sectionCode).filter(Boolean))).sort();

  // Totals per reconciliation status from the backend summary (INR — customer TDS is recorded in INR only).
  const byStatus = useMemo(() => {
    const out = {};
    for (const s of summary.data || []) {
      for (const [k, v] of Object.entries(s.byReconciliationStatus || {})) out[k] = (out[k] || 0) + (Number(v) || 0);
    }
    return out;
  }, [summary.data]);
  const totalDeducted = (summary.data || []).reduce((n, s) => n + (Number(s.deductedAmount) || 0), 0);
  const pendingEvidence = rows.filter((d) => d.status === "ACTIVE" && d.evidencePending).length;
  const tile = (v) => (summary.loading ? "…" : summary.error ? "—" : v);

  const pageRows = rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  return (
    <div className="space-y-5">
      <ConsoleHeader
        eyebrow="Tax Management"
        tagline="Customer TDS"
        title="TDS Receivable"
        subtitle="TDS your customers deducted from invoices: it settles the invoice once accepted, and stays pending until the certificate (Form 131 / 16A) and tax credit (Form 168 / 26AS) confirm it."
        actions={
          <Button variant="outline" size="small" onClick={() => { list.reload(); summary.reload(); }} disabled={list.loading}>
            <RefreshCw className={`h-3.5 w-3.5 ${list.loading ? "animate-spin" : ""}`} /> Refresh
          </Button>
        }
      />

      <Segmented
        label="TDS receivable view"
        value={view}
        onChange={setView}
        options={[
          { value: "deductions", label: "Deductions" },
          { value: "review", label: "TDS Acceptance Review" },
        ]}
      />

      {view === "review" ? (
        <TdsAcceptanceReview clientId={filters.clientId} onChanged={() => { list.reload(); summary.reload(); }} />
      ) : (
      <>
      <StatTileGrid columns={4}>
        <StatTile label="TDS deducted (INR)" value={tile(inr(totalDeducted))} hint="Active deductions in the summary" />
        <StatTile label="Tax credit not yet verified" value={tile(inr((byStatus.DEDUCTED_BY_CUSTOMER || 0) + (byStatus.CERTIFICATE_PENDING || 0)))} variant="warning" />
        <StatTile label="Reconciled" value={tile(inr(byStatus.RECONCILED || 0))} />
        <StatTile label="Mismatched / not reflected" value={tile(inr((byStatus.MISMATCHED || 0) + (byStatus.NOT_REFLECTED || 0)))} variant="danger" />
      </StatTileGrid>

      <SectionCard title="Summary by financial year, quarter, section and customer" subtitle="GET /api/v1/tds/receivable-summary — amounts by reconciliation status.">
        <ErrorBanner message={summary.error} onRetry={summary.reload} />
        {!summary.error && (
          <ARTable
            headers={["FY", "Quarter", "Section", "Customer", "TAN", "Deductions", "Deducted", "By status"]}
            columns={["fy", "q", "section", "client", "tan", "count", "amount", "status"]}
            loading={summary.loading}
            bare
            emptyMessage="No customer TDS has been recorded for these filters."
            rows={(summary.data || []).map((s) => ({
              fy: s.financialYear,
              q: s.quarter,
              section: <span className="font-mono">{s.sectionCode}</span>,
              client: s.clientName || "—",
              tan: <span className="font-mono text-xs">{s.customerTan || "—"}</span>,
              count: s.deductions,
              amount: <span className="font-semibold tabular-nums">{inr(s.deductedAmount)}</span>,
              status: (
                <span className="flex flex-wrap gap-1">
                  {Object.entries(s.byReconciliationStatus).map(([k, v]) => (
                    <TaxPill key={k} value={k} text={`${taxLabel(k)}: ${inr(v)}`} />
                  ))}
                </span>
              ),
            }))}
          />
        )}
      </SectionCard>

      <RegisterCard
        title="TDS deductions"
        subtitle={`${pendingEvidence} pending evidence in this list. Select a deduction for its history, evidence and reconciliation.`}
        wideToolbar
        toolbar={
          <>
            <FilterSelect label="Customer" value={filters.clientId} onChange={(v) => set({ clientId: v })} options={[{ value: "", label: "All customers" }, ...clients.map((c) => ({ value: String(c.clientId), label: c.clientName }))]} />
            <FilterSelect label="Financial year" value={filters.financialYear} onChange={(v) => set({ financialYear: v })} options={[{ value: "", label: "All years" }, ...years.map((y) => ({ value: y, label: y }))]} />
            <FilterSelect label="Quarter" value={filters.quarter} onChange={(v) => set({ quarter: v })} options={[{ value: "", label: "All quarters" }, ...QUARTERS.map((q) => ({ value: q, label: q }))]} />
            <FilterSelect label="Section" value={filters.sectionCode} onChange={(v) => set({ sectionCode: v })} options={[{ value: "", label: "All sections" }, ...sections.map((s) => ({ value: s, label: s }))]} />
            <FilterSelect label="Reconciliation" value={filters.reconciliationStatus} onChange={(v) => set({ reconciliationStatus: v })} options={[{ value: "", label: "All statuses" }, ...TDS_RECONCILIATION_STATUSES.map((s) => ({ value: s, label: taxLabel(s) }))]} />
            <FilterSelect label="Deduction" value={filters.status} onChange={(v) => set({ status: v })} options={[{ value: "", label: "All statuses" }, ...TDS_DEDUCTION_STATUSES.map((v) => ({ value: v, label: taxLabel(v) }))]} />
            {Object.values(filters).some(Boolean) && <ARClearFiltersButton onClick={() => set(EMPTY)} />}
          </>
        }
        footer={rows.length > PAGE_SIZE ? <NumberedPagination page={page} pageSize={PAGE_SIZE} total={rows.length} onPageChange={setPage} /> : null}
      >
        {list.error ? (
          <ErrorBanner message={list.error} onRetry={list.reload} />
        ) : (
          <ARTable
            headers={["Customer", "Invoice", "Section", "TDS Base", "Invoice-Currency TDS", "INR TDS", "Exchange Rate", "Rate Revision", "Rate Effective Date", "Deduction Date", "Certificate", "Tax Credit", "Verification Stage", "Reconciliation Status"]}
            columns={["client", "invoice", "section", "base", "deducted", "deductedInr", "rate", "revision", "rateDate", "date", "cert", "f26", "recon", "reconStatus"]}
            loading={list.loading}
            bare
            emptyMessage="No TDS deductions match these filters."
            rows={pageRows.map((d) => ({
              onRowClick: () => setSelectedId(d.tdsDeductionId),
              client: d.clientName || "—",
              invoice: <span className="font-mono text-xs font-semibold">{d.invoiceNumber || "—"}</span>,
              section: <span className="font-mono">{d.sectionCode}</span>,
              base: <span className="tabular-nums">{inr(d.baseAmount, d.currencyCode)}</span>,
              deducted: <span className="font-semibold tabular-nums">{inr(d.deductedAmount, d.currencyCode)}</span>,
              deductedInr: <span className="tabular-nums">{inr(tdsInrAmount(d), tdsReportingCurrency(d))}</span>,
              rate: <span className="tabular-nums">{isForeignCurrencyTds(d.currencyCode, d.reportingCurrency) ? formatExchangeRate(d.exchangeRate) : "—"}</span>,
              revision: d.exchangeRateRevision ?? "—",
              rateDate: d.exchangeRateEffectiveDate ? formatDisplayDate(d.exchangeRateEffectiveDate) : "—",
              date: formatDisplayDate(d.deductionDate),
              cert: <span className="text-xs">{certificateState(d)}</span>,
              f26: <span className="text-xs">{form26asState(d)}</span>,
              recon: (
                <span className="flex flex-col gap-0.5">
                  <TaxPill value={d.verificationStage || (d.status === "REVERSED" ? "REVERSED" : d.reconciliationStatus)} />
                  {d.evidencePending && d.status === "ACTIVE" && <span className="text-[10px] text-amber-700">Tax credit not verified</span>}
                </span>
              ),
              reconStatus: d.reconciliationStatus ? <TaxPill value={d.reconciliationStatus} /> : "—",
            }))}
          />
        )}
      </RegisterCard>

      </>
      )}

      <p className="text-xs text-slate-500">
        Record TDS from an invoice&apos;s settlement panel (TDS-only) or with a bank payment in Payment Tracking. Verify the tax credit (Form 168 / 26AS / AIS) in{" "}
        <Link to={TAX_PATHS.tdsReconciliation} className="font-semibold text-blue-700 hover:underline">TDS Reconciliation</Link>.
      </p>

      <DeductionPanel
        deduction={selected}
        roles={roles}
        onClose={() => setSelectedId(null)}
        onChanged={(next, opts) => {
          if (next?.tdsDeductionId) setOverrides((o) => ({ ...o, [next.tdsDeductionId]: next }));
          if (opts?.reload) {
            setOverrides({});
            list.reload();
            summary.reload();
          }
        }}
      />
    </div>
  );
}

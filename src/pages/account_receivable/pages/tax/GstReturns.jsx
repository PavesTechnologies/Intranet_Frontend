import { useMemo, useState } from "react";
import { Plus, RefreshCw, ClipboardList, ShieldCheck, Send, Download, AlertTriangle } from "lucide-react";

import Button from "../../../../components/Button/Button";
import { showStatusToast } from "../../../../components/toastfy/toast";
import ARTable from "../../components/common/ARTable";
import { ConsoleHeader, RegisterCard, Segmented } from "../../components/receivables/ConsoleUI";
import { ErrorBanner, SidePanel } from "../../components/inbox/InboxUI";
import useInboxRoles from "../../components/inbox/useInboxRoles";
import { useReportQuery } from "../../components/reporting/useReporting";
import { TaxPill, TaxFormDialog, DetailList, HistoryList, saveBlob } from "../../components/tax/TaxUI";
import { formatCurrency, formatDisplayDate, formatDisplayDateTime } from "../../utils/format";
import { todayIso } from "../../services/receivablesReportingService";
import { getErrorMessage } from "../../services/incomingEmailService";
import {
  GSTR1_SECTIONS,
  formatProblem,
  taxLabel,
  listGstReturns,
  openGstReturn,
  prepareGstReturn,
  validateGstReturn,
  recordGstReturnFiling,
  listGstRegistrations,
} from "../../services/taxComplianceService";

const inr = (v) => (v === null || v === undefined ? "—" : formatCurrency(Number(v), "INR"));

/** Totals table (GstTotals) exactly as the backend returns them. */
export function GstTotalsTable({ totals, label = "Totals", emptyMessage = "No documents." }) {
  return (
    <ARTable
      headers={[label, "Documents", "Taxable (INR)", "CGST", "SGST", "IGST", "Cess", "Total GST"]}
      columns={["label", "docs", "taxable", "cgst", "sgst", "igst", "cess", "gst"]}
      bare
      emptyMessage={emptyMessage}
      rows={(totals || []).map((t) => ({
        label: <span className="font-semibold text-slate-800">{t.label || t.key}</span>,
        docs: t.documents ?? "—",
        taxable: <span className="tabular-nums">{inr(t.taxableAmount)}</span>,
        cgst: <span className="tabular-nums">{inr(t.cgstAmount)}</span>,
        sgst: <span className="tabular-nums">{inr(t.sgstAmount)}</span>,
        igst: <span className="tabular-nums">{inr(t.igstAmount)}</span>,
        cess: <span className="tabular-nums">{inr(t.cessAmount)}</span>,
        gst: <span className="font-semibold tabular-nums">{inr(t.totalGst)}</span>,
      }))}
    />
  );
}

/** OutputGstLine rows (document currency, with INR values for reporting). */
export function OutputLinesTable({ lines, emptyMessage = "No documents." }) {
  return (
    <ARTable
      headers={["Document", "Type", "Date", "Customer", "GSTIN", "POS", "Treatment", "SAC", "Rate", "Taxable", "Total GST", "Grand Total", "FX Rate", "Taxable (INR)", "GST (INR)"]}
      columns={["no", "type", "date", "client", "gstin", "pos", "treatment", "sac", "rate", "taxable", "gst", "total", "fx", "taxableInr", "gstInr"]}
      bare
      emptyMessage={emptyMessage}
      rows={(lines || []).map((l) => ({
        no: <span className="font-mono text-xs font-semibold">{l.invoiceNumber || "—"}</span>,
        type: taxLabel(l.documentType),
        date: formatDisplayDate(l.documentDate),
        client: l.clientName || "—",
        gstin: <span className="font-mono text-xs">{l.customerGstin || "—"}</span>,
        pos: l.placeOfSupplyStateCode || "—",
        treatment: <span className="text-xs">{taxLabel(l.treatment)}</span>,
        sac: l.sacCode || "—",
        rate: l.gstRate != null ? `${l.gstRate}%` : "—",
        taxable: <span className="tabular-nums">{l.taxableAmount == null ? "—" : formatCurrency(Number(l.taxableAmount), l.currencyCode || "INR")}</span>,
        gst: <span className="tabular-nums">{l.totalGst == null ? "—" : formatCurrency(Number(l.totalGst), l.currencyCode || "INR")}</span>,
        total: <span className="tabular-nums">{l.grandTotal == null ? "—" : formatCurrency(Number(l.grandTotal), l.currencyCode || "INR")}</span>,
        // Frozen rate of a foreign-currency document (none for INR documents).
        fx:
          l.currencyCode && l.currencyCode !== "INR" && l.exchangeRate != null ? (
            <span className="whitespace-nowrap text-xs" title={l.exchangeRateId || undefined}>
              {l.exchangeRate} · {formatDisplayDate(l.exchangeRateEffectiveDate)}
              {l.exchangeRateSource ? ` · ${l.exchangeRateSource}` : ""}
            </span>
          ) : (
            "—"
          ),
        taxableInr: <span className="tabular-nums">{inr(l.taxableAmountInr)}</span>,
        gstInr: <span className="tabular-nums">{inr(l.totalGstInr)}</span>,
      }))}
    />
  );
}

/** Prepared GSTR-1 data: sections, section totals, SAC summary and warnings — internal preparation format. */
function Gstr1Data({ data, period }) {
  const available = GSTR1_SECTIONS.filter((s) => (data.sections?.[s] || []).length > 0);
  const [section, setSection] = useState(available[0] || "B2B");
  const lines = data.sections?.[section] || [];
  const download = () => {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    saveBlob({ blob, fileName: `GSTR1-preparation-${period.gstin}-${period.periodCode}-internal.json` });
  };
  return (
    <div className="space-y-4">
      <p className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">
        Internal GSTR-1 preparation data generated by AR. It is <strong>not</strong> a GSTN upload file: the GST portal / offline tool format is not
        implemented yet. Use it to prepare and check the return.
      </p>
      {data.warnings?.length > 0 && (
        <ul role="alert" className="list-disc rounded-md border border-amber-200 bg-amber-50 px-6 py-2 text-xs text-amber-800">
          {data.warnings.map((w) => (
            <li key={w}>{w}</li>
          ))}
        </ul>
      )}
      <section>
        <h4 className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-500">Section totals (INR)</h4>
        <GstTotalsTable totals={data.sectionTotals} label="Section" emptyMessage="No documents in this period." />
      </section>
      <section>
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-xs font-bold uppercase tracking-wide text-slate-500">Documents by section</h4>
          <Segmented
            label="GSTR-1 section"
            value={section}
            onChange={setSection}
            options={GSTR1_SECTIONS.map((s) => ({ value: s, label: `${s} (${(data.sections?.[s] || []).length})` }))}
          />
        </div>
        <OutputLinesTable lines={lines} emptyMessage={`No ${section} documents.`} />
      </section>
      <section>
        <h4 className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-500">HSN / SAC summary</h4>
        <GstTotalsTable totals={data.sacSummary} label="SAC" />
      </section>
      <Button variant="outline" size="small" onClick={download}>
        <Download className="h-3.5 w-3.5" /> Download preparation data (internal JSON)
      </Button>
    </div>
  );
}

/** GST Returns — GSTR-1 return periods: open, prepare, validate, record filing (ARN). */
export default function GstReturns() {
  const roles = useInboxRoles();
  const q = useReportQuery((opts) => listGstReturns(opts), "returns");
  const regs = useReportQuery((opts) => listGstRegistrations(opts), "return-registrations");
  const [opening, setOpening] = useState(false);
  const [filing, setFiling] = useState(null);
  const [selectedId, setSelectedId] = useState(null);
  const [overrides, setOverrides] = useState({});
  const [busy, setBusy] = useState(null);

  const rows = useMemo(() => {
    const list = (q.data || []).map((r) => overrides[r.gstReturnPeriodId] || r);
    const added = Object.values(overrides).filter((r) => !list.some((x) => x.gstReturnPeriodId === r.gstReturnPeriodId));
    return [...added, ...list];
  }, [q.data, overrides]);
  const selected = rows.find((r) => r.gstReturnPeriodId === selectedId) || null;
  const remember = (r) => r?.gstReturnPeriodId && setOverrides((o) => ({ ...o, [r.gstReturnPeriodId]: r }));
  const approvedRegs = (regs.data || []).filter((r) => r.approval?.approvalStatus === "APPROVED" && r.approval?.active !== false);

  const act = async (name, fn, ok) => {
    setBusy(name);
    try {
      remember(await fn());
      showStatusToast(ok, "success");
    } catch (err) {
      showStatusToast(getErrorMessage(err, "The return could not be updated."), "error");
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-5">
      <ConsoleHeader
        eyebrow="Tax Management"
        tagline="Output GST"
        title="GST Returns"
        subtitle="GSTR-1 preparation from approved invoices and credit / debit notes. Filing happens on the GST portal; AR only records the ARN and date afterwards."
      />
      <RegisterCard
        title="GSTR-1 return periods"
        subtitle="Open → Prepared → Validated → Filed. A return is validated only when the prepared data is unchanged and has no warnings."
        wideToolbar
        toolbar={
          <>
            <Button variant="outline" size="small" onClick={q.reload} aria-label="Refresh returns">
              <RefreshCw className={`h-3.5 w-3.5 ${q.loading ? "animate-spin" : ""}`} />
            </Button>
            <Button variant="primary" size="small" onClick={() => setOpening(true)}>
              <Plus className="h-3.5 w-3.5" /> Open return period
            </Button>
          </>
        }
      >
        {q.error ? (
          <ErrorBanner message={q.error} onRetry={q.reload} />
        ) : (
          <ARTable
            headers={["GSTIN", "Period", "Return", "Due Date", "Documents", "Taxable Value", "Total Tax", "Status", "ARN / Filed On"]}
            columns={["gstin", "period", "type", "due", "docs", "taxable", "tax", "status", "arn"]}
            loading={q.loading}
            bare
            emptyMessage="No return period has been opened."
            rows={rows.map((r) => {
              const overdue = r.status !== "FILED" && r.dueDate && r.dueDate < todayIso();
              return {
                onRowClick: () => setSelectedId(r.gstReturnPeriodId),
                gstin: <span className="font-mono text-xs">{r.gstin}</span>,
                period: `${formatDisplayDate(r.periodStart)} – ${formatDisplayDate(r.periodEnd)}`,
                type: r.returnType || "GSTR-1",
                due: <span className={overdue ? "font-semibold text-rose-700" : ""}>{formatDisplayDate(r.dueDate)}{overdue ? " (overdue)" : ""}</span>,
                docs: r.documentCount ?? "—",
                taxable: <span className="tabular-nums">{inr(r.taxableValue)}</span>,
                tax: <span className="tabular-nums">{inr(r.totalTax)}</span>,
                status: <TaxPill value={r.status} />,
                arn: r.arn ? <span className="text-xs">{r.arn} · {formatDisplayDate(r.filedOn)}</span> : "—",
              };
            })}
          />
        )}
      </RegisterCard>

      <TaxFormDialog
        open={opening}
        title="Open GSTR-1 return period"
        fields={[
          {
            name: "gstRegistrationId",
            label: "Company GST registration",
            type: "select",
            required: true,
            span: 2,
            options: approvedRegs.map((r) => ({ value: r.gstRegistrationId, label: `${r.gstin} — ${r.legalName}` })),
          },
          { name: "periodCode", label: "Return period (MMYYYY)", required: true, maxLength: 6, placeholder: "122026", check: (x) => formatProblem("periodCode", x) },
        ]}
        initial={{}}
        submitText="Open period"
        onClose={() => setOpening(false)}
        onSubmit={async (values) => {
          const saved = await openGstReturn(values);
          remember(saved);
          showStatusToast("Return period opened.", "success");
          setOpening(false);
          setSelectedId(saved.gstReturnPeriodId);
        }}
      />

      <TaxFormDialog
        open={Boolean(filing)}
        title={filing ? `Record filing — ${filing.gstin} ${filing.periodCode}` : ""}
        intro="Record the acknowledgement of a return already filed on the GST portal. AR does not file returns itself."
        fields={[
          { name: "arn", label: "ARN", required: true, maxLength: 50 },
          { name: "filedOn", label: "Filed on", type: "date", required: true, check: (x) => (x > todayIso() ? "The filing date cannot be in the future." : null) },
        ]}
        initial={{ filedOn: todayIso() }}
        submitText="Record filing"
        onClose={() => setFiling(null)}
        onSubmit={async (values) => {
          remember(await recordGstReturnFiling(filing.gstReturnPeriodId, values));
          showStatusToast("Filing recorded.", "success");
          setFiling(null);
        }}
      />

      <SidePanel
        open={Boolean(selected)}
        onClose={() => setSelectedId(null)}
        title={selected ? `GSTR-1 ${selected.periodCode}` : ""}
        subtitle={selected ? selected.gstin : ""}
        badge={selected ? <TaxPill value={selected.status} /> : null}
        footer={
          selected && selected.status !== "FILED" ? (
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" size="small" loading={busy === "prepare"} loadingText="Preparing…" onClick={() => act("prepare", () => prepareGstReturn(selected.gstReturnPeriodId), "Return prepared.")}>
                <ClipboardList className="h-3.5 w-3.5" /> {selected.status === "OPEN" ? "Prepare GSTR-1" : "Prepare again"}
              </Button>
              {selected.status === "PREPARED" && (
                <Button variant="outline" size="small" loading={busy === "validate"} loadingText="Validating…" onClick={() => act("validate", () => validateGstReturn(selected.gstReturnPeriodId), "Return validated.")}>
                  <ShieldCheck className="h-3.5 w-3.5" /> Validate
                </Button>
              )}
              {selected.status === "VALIDATED" && roles.isManager && (
                <Button variant="primary" size="small" onClick={() => setFiling(selected)}>
                  <Send className="h-3.5 w-3.5" /> Record filing (ARN)
                </Button>
              )}
              {selected.status === "VALIDATED" && !roles.isManager && <span className="text-xs text-slate-500">A Finance Manager records the filing.</span>}
            </div>
          ) : null
        }
      >
        {selected && (
          <div className="space-y-5">
            <DetailList
              items={[
                ["GSTIN", selected.gstin],
                ["Period", `${formatDisplayDate(selected.periodStart)} – ${formatDisplayDate(selected.periodEnd)}`],
                ["Due date", formatDisplayDate(selected.dueDate)],
                ["Documents", selected.documentCount],
                ["Taxable value (INR)", inr(selected.taxableValue)],
                ["Total tax (INR)", inr(selected.totalTax)],
                ["Prepared", selected.preparedBy ? `${selected.preparedBy} · ${formatDisplayDateTime(selected.preparedAt)}` : null],
                ["Validated", selected.validatedBy ? `${selected.validatedBy} · ${formatDisplayDateTime(selected.validatedAt)}` : null],
                ["Filing", selected.arn ? `ARN ${selected.arn} · filed ${formatDisplayDate(selected.filedOn)} · recorded by ${selected.filedBy || "—"}` : "Not filed — no filing confirmation recorded"],
              ]}
            />
            {selected.validationMessages.length > 0 && (
              <ul role="alert" className="list-disc rounded-md border border-rose-200 bg-rose-50 px-6 py-2 text-xs text-rose-800">
                {selected.validationMessages.map((m) => (
                  <li key={m}>{m}</li>
                ))}
              </ul>
            )}
            {selected.data ? (
              <Gstr1Data data={selected.data} period={selected} />
            ) : (
              <p className="flex items-center gap-1.5 text-sm text-slate-500">
                <AlertTriangle className="h-4 w-4 text-amber-600" /> Not prepared yet — prepare the return to build its sections from approved documents.
              </p>
            )}
            <section>
              <h4 className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-500">History</h4>
              <HistoryList history={selected.history} />
            </section>
          </div>
        )}
      </SidePanel>
    </div>
  );
}

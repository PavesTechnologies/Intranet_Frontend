import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { BookOpenCheck, Users, Hash, Globe2 } from "lucide-react";

import ARTabs from "../../components/common/ARTabs";
import ARTable from "../../components/common/ARTable";
import { ConsoleHeader, RegisterCard } from "../../components/receivables/ConsoleUI";
import { FilterSelect } from "../../components/receivables/ReceivablesWidgets";
import { ErrorBanner } from "../../components/inbox/InboxUI";
import { useReportQuery } from "../../components/reporting/useReporting";
import { DateFilter, TextFilter } from "../../components/reporting/ReportingUI";
import { TaxPill } from "../../components/tax/TaxUI";
import { GstTotalsTable, OutputLinesTable } from "./GstReturns";
import { formatDisplayDate } from "../../utils/format";
import { todayIso, validateDateRange } from "../../services/receivablesReportingService";
import { taxLabel, getOutputGstRegister, getGstCustomerSummary, getGstSacSummary, getExportChecks } from "../../services/taxComplianceService";

const TABS = [
  { key: "register", label: "Output GST Register", icon: BookOpenCheck },
  { key: "customers", label: "Customer-wise GST", icon: Users },
  { key: "sac", label: "SAC-wise GST", icon: Hash },
  { key: "exports", label: "Export / SEZ Checks", icon: Globe2 },
];

/** Register views: filters over the backend's lines (categories as the backend classified them). */
const VIEWS = [
  { value: "", label: "All documents (invoice-wise)" },
  { value: "B2B", label: "B2B" },
  { value: "B2C", label: "B2C (B2CL + B2CS)" },
  { value: "EXPORT_SEZ", label: "Export / SEZ" },
  { value: "NIL", label: "Nil / exempt" },
  { value: "CREDIT_NOTE", label: "Credit notes" },
  { value: "DEBIT_NOTE", label: "Debit notes" },
];
const inView = (l, v) => {
  if (!v) return true;
  if (v === "CREDIT_NOTE" || v === "DEBIT_NOTE") return l.documentType === v;
  if (l.documentType !== "INVOICE") return false;
  if (v === "B2C") return l.category === "B2CL" || l.category === "B2CS";
  if (v === "EXPORT_SEZ") return ["EXPWP", "EXPWOP", "SEZWP", "SEZWOP"].includes(l.category);
  if (v === "NIL") return l.category === "NIL_EXEMPT";
  return l.category === v;
};

const monthStart = () => `${todayIso().slice(0, 7)}-01`;

/** GST reports — output register, customer / SAC summaries and export checks, all from /api/v1/gst (amounts in INR where reported). */
export default function TaxReports() {
  const [params, setParams] = useSearchParams();
  const tab = TABS.some((t) => t.key === params.get("tab")) ? params.get("tab") : "register";
  const [range, setRange] = useState({ fromDate: monthStart(), toDate: todayIso(), gstin: "" });
  const [view, setView] = useState("");
  const rangeError = validateDateRange(range.fromDate, range.toDate, "From date") || (!range.fromDate || !range.toDate ? "Select a from and to date." : null);
  const key = `${tab}|${JSON.stringify(range)}`;

  const fetcher = {
    register: (opts) => getOutputGstRegister(range, opts),
    customers: (opts) => getGstCustomerSummary(range, opts),
    sac: (opts) => getGstSacSummary(range, opts),
    exports: (opts) => getExportChecks(range, opts),
  }[tab];
  const q = useReportQuery(fetcher, key, { enabled: !rangeError });

  return (
    <div className="space-y-5">
      <ConsoleHeader
        eyebrow="Tax Management"
        tagline="Output GST"
        title="Tax Reports"
        subtitle="Output GST from approved invoices and credit / debit notes with a GST snapshot. GST is reported in INR; foreign-currency documents carry INR values at the invoice-date rate."
      />
      <ARTabs label="Tax report" tabs={TABS} activeKey={tab} onChange={(k) => setParams(k === "register" ? {} : { tab: k }, { replace: true })} />

      <div className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:grid-cols-2 lg:grid-cols-4">
        <DateFilter label="From date" value={range.fromDate} max={range.toDate} onChange={(v) => setRange((r) => ({ ...r, fromDate: v }))} />
        <DateFilter label="To date" value={range.toDate} min={range.fromDate} onChange={(v) => setRange((r) => ({ ...r, toDate: v }))} />
        {tab !== "exports" && <TextFilter label="Supplier GSTIN" value={range.gstin} placeholder="All registrations" onChange={(v) => setRange((r) => ({ ...r, gstin: v.toUpperCase() }))} />}
        {tab === "register" && <FilterSelect label="Report view" value={view} onChange={setView} options={VIEWS} />}
      </div>
      {rangeError && <p role="alert" className="text-sm text-rose-600">{rangeError}</p>}
      <ErrorBanner message={q.error} onRetry={q.reload} />

      {!rangeError && !q.error && tab === "register" && (
        <RegisterCard title="Output GST register" subtitle={`${formatDisplayDate(range.fromDate)} – ${formatDisplayDate(range.toDate)}${q.data?.supplierGstin ? ` · ${q.data.supplierGstin}` : ""}`}>
          {q.data?.warnings?.length > 0 && (
            <ul role="alert" className="list-disc rounded-md border border-amber-200 bg-amber-50 px-6 py-2 text-xs text-amber-800">
              {q.data.warnings.map((w) => (
                <li key={w}>{w}</li>
              ))}
            </ul>
          )}
          {!q.loading && <GstTotalsTable totals={q.data?.totalsInr} label="Period total (credit notes subtracted)" emptyMessage="No documents in this period." />}
          <OutputLinesTable lines={(q.data?.lines || []).filter((l) => inView(l, view))} emptyMessage={q.loading ? "Loading…" : "No documents for this view."} />
          {view && <p className="text-xs text-slate-500">Category totals are in the prepared GSTR-1 of the period (GST Returns), calculated by the backend.</p>}
        </RegisterCard>
      )}

      {!rangeError && !q.error && tab === "customers" && (
        <RegisterCard title="Customer-wise GST" subtitle="Per customer and document currency.">
          {q.loading ? <p className="text-sm text-slate-500">Loading…</p> : <GstTotalsTable totals={q.data} label="Customer" emptyMessage="No documents in this period." />}
        </RegisterCard>
      )}

      {!rangeError && !q.error && tab === "sac" && (
        <RegisterCard title="SAC-wise GST" subtitle="Per SAC and rate (HSN / SAC summary).">
          {q.loading ? <p className="text-sm text-slate-500">Loading…</p> : <GstTotalsTable totals={q.data} label="SAC" emptyMessage="No documents in this period." />}
        </RegisterCard>
      )}

      {!rangeError && !q.error && tab === "exports" && (
        <RegisterCard title="Export and SEZ invoices" subtitle="LUT and IGST treatment of every export / SEZ invoice, checked by the backend.">
          <ARTable
            headers={["Invoice", "Date", "Treatment", "LUT", "Result", "Problems"]}
            columns={["no", "date", "treatment", "lut", "valid", "problems"]}
            loading={q.loading}
            bare
            emptyMessage="No export or SEZ invoices in this period."
            rows={(q.data || []).map((c) => ({
              no: <span className="font-mono text-xs font-semibold">{c.invoiceNumber}</span>,
              date: formatDisplayDate(c.documentDate),
              treatment: taxLabel(c.treatment),
              lut: c.lutReferenceNumber || "—",
              valid: c.valid ? <TaxPill value="VALID" text="Valid" /> : <TaxPill value="INVALID" text="Problem" />,
              problems: c.problems.length ? (
                <ul className="list-disc pl-4 text-xs text-rose-700">
                  {c.problems.map((p) => (
                    <li key={p}>{p}</li>
                  ))}
                </ul>
              ) : (
                "—"
              ),
            }))}
          />
        </RegisterCard>
      )}
    </div>
  );
}

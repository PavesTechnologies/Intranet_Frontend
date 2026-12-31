import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { RefreshCw, ShieldCheck, FileClock, Receipt, Scale, AlertTriangle, CalendarClock } from "lucide-react";

import Button from "../../../../components/Button/Button";
import { ConsoleHeader, SectionCard, StatTile, StatTileGrid } from "../../components/receivables/ConsoleUI";
import useInboxRoles from "../../components/inbox/useInboxRoles";
import { TAX_PATHS, PendingIntegration } from "../../components/tax/TaxUI";
import { formatCurrency, formatDisplayDate } from "../../utils/format";
import { todayIso } from "../../services/receivablesReportingService";
import {
  daysUntil,
  listTdsSections,
  listGstRegistrations,
  listSacCodes,
  listGstRates,
  listLuts,
  listCustomerProfiles,
  getTdsReceivableSummary,
  listTdsDeductions,
  listGstReturns,
} from "../../services/taxComplianceService";
import { listAdjustments } from "../../services/receivableAdjustmentService";

const SOURCES = {
  sections: listTdsSections,
  registrations: listGstRegistrations,
  sac: listSacCodes,
  rates: listGstRates,
  luts: listLuts,
  profiles: () => listCustomerProfiles(),
  summary: () => getTdsReceivableSummary(),
  // The backend's evidencePending flag (no Form 16A / 26AS confirmation yet), on active deductions.
  pendingEvidence: async () => (await listTdsDeductions({ status: "ACTIVE" })).filter((d) => d.evidencePending),
  mismatched: () => listTdsDeductions({ reconciliationStatus: "MISMATCHED" }),
  returns: listGstReturns,
  adjustments: () => listAdjustments({ status: "PENDING_APPROVAL" }),
};

/** Every source loads on its own: a failure shows "—" for that figure only. */
function useDashboard() {
  const [state, setState] = useState({ loading: true, data: {} });
  const load = useCallback(async () => {
    setState((s) => ({ ...s, loading: true }));
    const keys = Object.keys(SOURCES);
    const results = await Promise.allSettled(keys.map((k) => SOURCES[k]()));
    const data = {};
    keys.forEach((k, i) => {
      data[k] = results[i].status === "fulfilled" ? results[i].value : null;
    });
    setState({ loading: false, data });
  }, []);
  useEffect(() => {
    load();
  }, [load]);
  return { ...state, reload: load };
}

const pending = (list) => (list ? list.filter((r) => r.approval?.approvalStatus === "PENDING_APPROVAL").length : null);

/** Tax Dashboard — what needs attention across GST, customer TDS and LUT. */
export default function TaxDashboard() {
  const { isManager } = useInboxRoles();
  const { loading, data, reload } = useDashboard();
  const v = (x) => (loading ? "…" : x === null || x === undefined ? "—" : x);

  const approvals = [
    ["TDS sections", pending(data.sections), TAX_PATHS.tds],
    ["GST registrations", pending(data.registrations), TAX_PATHS.gst],
    ["SAC codes", pending(data.sac), `${TAX_PATHS.gst}?tab=sac`],
    ["GST rates", pending(data.rates), `${TAX_PATHS.gst}?tab=rates`],
    ["LUTs", pending(data.luts), TAX_PATHS.luts],
    ["Customer tax profiles", pending(data.profiles), TAX_PATHS.profiles],
    ["Credit / debit notes & write-offs", data.adjustments ? data.adjustments.length : null, "/account-receivable/adjustment-notes"],
  ];
  const totalPending = approvals.reduce((n, [, c]) => n + (c || 0), 0);

  const luts = data.luts || [];
  const expired = luts.filter((l) => l.validityState === "EXPIRED" && l.approval?.active !== false);
  const expiring = luts.filter((l) => l.validityState === "EXPIRING_SOON");
  const certs = (data.profiles || []).filter((p) => p.lowerDeductionCertificateNumber && daysUntil(p.certificateValidTo) !== null && daysUntil(p.certificateValidTo) <= 30);
  const openReturns = (data.returns || []).filter((r) => r.status !== "FILED");
  const overdueReturns = openReturns.filter((r) => r.dueDate && r.dueDate < todayIso());
  const tdsTotal = data.summary ? data.summary.reduce((n, s) => n + (Number(s.deductedAmount) || 0), 0) : null;

  return (
    <div className="space-y-5">
      <ConsoleHeader
        eyebrow="Tax Management"
        tagline="GST · TDS · LUT"
        title="Tax Dashboard"
        subtitle="Approvals waiting, expiring LUTs and certificates, customer TDS evidence and GST returns — from the backend's compliance records."
        actions={
          <Button variant="outline" size="small" onClick={reload} disabled={loading}>
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} /> Refresh
          </Button>
        }
      />

      <StatTileGrid columns={4}>
        <Link to={TAX_PATHS.tdsReceivable} className="block">
          <StatTile label="Customer TDS (INR)" value={v(tdsTotal === null ? null : formatCurrency(tdsTotal, "INR"))} icon={Receipt} hint="Active deductions recorded" />
        </Link>
        <Link to={`${TAX_PATHS.tdsReceivable}`} className="block">
          <StatTile label="TDS pending evidence" value={v(data.pendingEvidence ? data.pendingEvidence.length : null)} icon={FileClock} variant="warning" hint="Deducted by customer, no Form 16A / 26AS yet" />
        </Link>
        <Link to={TAX_PATHS.tdsReconciliation} className="block">
          <StatTile label="TDS mismatched" value={v(data.mismatched ? data.mismatched.length : null)} icon={Scale} variant={data.mismatched?.length ? "danger" : "default"} />
        </Link>
        <Link to={TAX_PATHS.gstReturns} className="block">
          <StatTile label="GST returns not filed" value={v(data.returns ? openReturns.length : null)} icon={CalendarClock} variant={overdueReturns.length ? "danger" : "default"} hint={overdueReturns.length ? `${overdueReturns.length} past due date` : "GSTR-1"} />
        </Link>
      </StatTileGrid>

      <div className="grid gap-4 lg:grid-cols-2">
        <SectionCard icon={ShieldCheck} title={`Waiting for approval (${loading ? "…" : totalPending})`} subtitle={isManager ? "A Finance Manager other than the maker approves each record." : "Approved by a Finance Manager other than the maker."}>
          <ul className="divide-y divide-slate-100">
            {approvals.map(([label, count, to]) => (
              <li key={label} className="flex items-center justify-between py-2 text-sm">
                <Link to={to} className="text-slate-700 hover:text-blue-700 hover:underline">{label}</Link>
                <span className={`font-semibold tabular-nums ${count ? "text-amber-700" : "text-slate-400"}`}>{v(count)}</span>
              </li>
            ))}
          </ul>
        </SectionCard>

        <SectionCard icon={AlertTriangle} iconClass="text-amber-600" title="Expiring and expired" subtitle="LUTs (backend validity) and customers' lower / nil deduction certificates (30 days).">
          {loading ? (
            <p className="text-sm text-slate-500">Loading…</p>
          ) : expired.length + expiring.length + certs.length === 0 ? (
            <p className="text-sm text-slate-500">Nothing is expiring.</p>
          ) : (
            <ul className="space-y-1.5 text-sm">
              {expired.map((l) => (
                <li key={l.id} className="text-rose-700">LUT {l.lutReferenceNumber} expired {formatDisplayDate(l.validTo)}</li>
              ))}
              {expiring.map((l) => (
                <li key={l.id} className="text-amber-700">LUT {l.lutReferenceNumber} expires {formatDisplayDate(l.validTo)}{l.daysToExpiry != null ? ` (${l.daysToExpiry} days)` : ""}</li>
              ))}
              {certs.map((p) => (
                <li key={p.id} className={daysUntil(p.certificateValidTo) < 0 ? "text-rose-700" : "text-amber-700"}>
                  {p.clientName}: certificate {p.lowerDeductionCertificateNumber} {daysUntil(p.certificateValidTo) < 0 ? "expired" : "expires"} {formatDisplayDate(p.certificateValidTo)}
                </li>
              ))}
            </ul>
          )}
        </SectionCard>
      </div>

      <PendingIntegration>
        e-invoicing (IRN and signed QR code) is not implemented in the AR backend; invoices carry no IRN. Refunds and customer credit balances are not
        supported either — a credit note can never exceed the outstanding balance.
      </PendingIntegration>
    </div>
  );
}

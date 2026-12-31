import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { RefreshCw, ShieldAlert, ListChecks, AlertOctagon, AlertTriangle, AlertCircle, Info, CheckCircle2, Wallet, Lock, ExternalLink, Clock } from "lucide-react";

import Button from "../../../../components/Button/Button";
import ARTable from "../../components/common/ARTable";
import ARClearFiltersButton from "../../components/common/ARClearFiltersButton";
import { ConsoleHeader, StatTile, StatTileGrid, SectionCard, RegisterCard } from "../../components/receivables/ConsoleUI";
import { FilterSelect, NumberedPagination } from "../../components/receivables/ReceivablesWidgets";
import { ErrorBanner, SidePanel } from "../../components/inbox/InboxUI";
import { formatDisplayDateTime } from "../../utils/format";
import { getErrorMessage } from "../../services/incomingEmailService";
import {
  SEVERITIES,
  RECORD_TYPE_LABELS,
  checkLabel,
  findingRecordLink,
  getReconciliationReport,
  isAccessDenied,
  isPaymentCheck,
  ownerLabel,
  recordTypeLabel,
  severityLabel,
  severityRank,
} from "../../services/operationsReportService";

const PAGE_SIZE = 20;
const GROUPS = [
  { value: "", label: "All checks" },
  { value: "PAYMENT", label: "Payment checks" },
  { value: "BILLING", label: "Billing checks" },
];
const EMPTY_FILTERS = { group: "", severity: "", recordType: "", check: "" };

const SEVERITY_STYLE = {
  CRITICAL: { cls: "border-red-300 bg-red-50 text-red-800", icon: AlertOctagon },
  HIGH: { cls: "border-orange-300 bg-orange-50 text-orange-800", icon: AlertTriangle },
  MEDIUM: { cls: "border-amber-200 bg-amber-50 text-amber-800", icon: AlertCircle },
  LOW: { cls: "border-slate-200 bg-slate-50 text-slate-700", icon: Info },
};

/** Severity with an icon and its label — never colour alone. */
export function SeverityBadge({ severity }) {
  if (!severity) return <span className="text-slate-400">—</span>;
  const s = SEVERITY_STYLE[severity] || SEVERITY_STYLE.LOW;
  const Icon = s.icon;
  return (
    <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-semibold ${s.cls}`} data-severity={severity}>
      <Icon className="h-3 w-3" aria-hidden="true" />
      {severityLabel(severity)}
    </span>
  );
}

function useReconciliation() {
  const [state, setState] = useState({ data: null, loading: true, error: null, denied: false });
  const [nonce, setNonce] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    setState((s) => ({ ...s, loading: true, error: null }));
    getReconciliationReport({ signal: controller.signal })
      .then((data) => active && setState({ data, loading: false, error: null, denied: false }))
      .catch((err) => {
        if (!active || err?.name === "CanceledError" || err?.code === "ERR_CANCELED") return;
        if (isAccessDenied(err)) {
          setState({ data: null, loading: false, error: null, denied: err.response.status });
          return;
        }
        // A failed refresh never shows the earlier report as if it were current.
        setState({ data: null, loading: false, error: getErrorMessage(err, "The reconciliation report could not be generated."), denied: false });
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [nonce]);
  const reload = useCallback(() => setNonce((n) => n + 1), []);
  return { ...state, reload };
}

/**
 * Operations reconciliation — GET /api/v1/operations/reconciliation. Shows
 * every check the backend ran: the billing-chain checks and the Phase 7
 * payment checks. Read-only: nothing is corrected or dismissed here; a finding
 * disappears once fixed through the authorized process.
 */
export default function Reconciliation() {
  const report = useReconciliation();
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState(null);

  const setFilter = (patch) => {
    setFilters((f) => ({ ...f, ...patch }));
    setPage(1);
  };

  const checks = useMemo(() => report.data?.checks || [], [report.data]);
  const findings = useMemo(
    () =>
      checks
        .flatMap((c) => c.findings)
        .sort((a, b) => severityRank(a.severity) - severityRank(b.severity) || String(a.check).localeCompare(String(b.check))),
    [checks]
  );
  const filtered = findings.filter(
    (f) =>
      (!filters.group || (filters.group === "PAYMENT") === isPaymentCheck(f.check)) &&
      (!filters.severity || f.severity === filters.severity) &&
      (!filters.recordType || f.recordType === filters.recordType) &&
      (!filters.check || f.check === filters.check)
  );
  const pageRows = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const paymentFindings = checks.filter((c) => isPaymentCheck(c.check)).reduce((n, c) => n + c.findingCount, 0);
  const truncated = checks.filter((c) => c.truncated);
  const shownChecks = checks.filter((c) => !filters.group || (filters.group === "PAYMENT") === isPaymentCheck(c.check));

  const header = (
    <ConsoleHeader
      eyebrow="Accounts Receivable"
      tagline="Operations"
      title="Reconciliation"
      subtitle="Financial reconciliation of the billing chain and Payment Tracking — findings for investigation, never corrected automatically."
      actions={
        !report.denied && (
          <Button variant="outline" size="small" onClick={report.reload} disabled={report.loading} className="flex items-center gap-1.5">
            <RefreshCw className={`h-4 w-4 ${report.loading ? "animate-spin" : ""}`} /> Refresh
          </Button>
        )
      }
    />
  );

  if (report.denied) {
    return (
      <div className="space-y-5">
        {header}
        <div role="alert" className="flex flex-col items-center gap-2 rounded-xl border border-slate-200 bg-white px-6 py-14 text-center">
          <Lock className="h-7 w-7 text-slate-400" aria-hidden="true" />
          <p className="text-sm font-semibold text-slate-800">
            {report.denied === 401 ? "Your session has expired. Please sign in again." : "You do not have access to the operations reports."}
          </p>
          {report.denied === 403 && <p className="max-w-md text-xs text-slate-500">The reconciliation report is limited to the Finance Manager (or the roles your administrator configured).</p>}
        </div>
      </div>
    );
  }

  const tile = (v) => (report.loading ? "…" : report.data ? v ?? "—" : "—");
  const tableRows = pageRows.map((f, i) => ({
    key: `${f.check}-${f.recordId}-${i}`,
    onRowClick: () => setSelected(f),
    check: (
      <div className="min-w-[180px]">
        <span className="font-semibold text-slate-800">{checkLabel(f.check)}</span>
        <span className="block text-[10px] uppercase tracking-wide text-slate-400">{isPaymentCheck(f.check) ? "Payment check" : "Billing check"}</span>
      </div>
    ),
    recordType: recordTypeLabel(f.recordType),
    reference: <span className="font-mono text-xs">{f.reference || "—"}</span>,
    severity: <SeverityBadge severity={f.severity} />,
    owner: ownerLabel(f.owner),
    impact: <p className="line-clamp-2 min-w-[220px] text-xs text-slate-600" title={f.businessImpact || undefined}>{f.businessImpact || "—"}</p>,
    action: <p className="line-clamp-2 min-w-[220px] text-xs text-slate-600" title={f.correctiveAction || undefined}>{f.correctiveAction || "—"}</p>,
    status: <span className="inline-flex rounded-full border border-rose-200 bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-700">Open</span>,
  }));

  const checkOptions = [
    { value: "", label: "All check names" },
    ...checks
      .filter((c) => !filters.group || (filters.group === "PAYMENT") === isPaymentCheck(c.check))
      .map((c) => ({ value: c.check, label: checkLabel(c.check) })),
  ];

  return (
    <div className="space-y-5">
      {header}

      <ErrorBanner message={report.error} onRetry={report.reload} />

      <StatTileGrid columns={5}>
        <StatTile label="Checks Executed" value={tile(report.data?.checksExecuted)} icon={ListChecks} />
        <StatTile label="Total Findings" value={tile(report.data?.totalFindings)} icon={ShieldAlert} variant={report.data?.totalFindings ? "warning" : "default"} iconClass="bg-amber-100 text-amber-700" />
        <StatTile label="High or Critical" value={tile(report.data?.highOrCriticalFindings)} icon={AlertOctagon} variant={report.data?.highOrCriticalFindings ? "danger" : "default"} iconClass="bg-rose-100 text-rose-700" />
        <StatTile label="Payment Findings" value={tile(report.data ? paymentFindings : null)} icon={Wallet} iconClass="bg-blue-50 text-blue-700" hint="Payment Tracking checks" />
        <StatTile
          label="Generated"
          value={<span className="text-base">{tile(report.data ? formatDisplayDateTime(report.data.generatedAt) : null)}</span>}
          icon={Clock}
          iconClass="bg-slate-100 text-slate-700"
          hint="Derived on every request"
        />
      </StatTileGrid>

      {truncated.length > 0 && (
        <p className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800" data-testid="truncated-notice">
          Some checks list only their first findings ({truncated.map((c) => checkLabel(c.check)).join(", ")}). Counts are complete; the lists are not.
        </p>
      )}

      {report.data && (
        <SectionCard icon={ListChecks} title="Checks" subtitle="Every check the backend ran. Select one to list its findings.">
          <div className="overflow-x-auto rounded-lg border border-slate-200">
            <table className="w-full min-w-[760px] text-[12px]" aria-label="Reconciliation checks">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500">
                  <th className="px-3 py-1.5 text-left">Check</th>
                  <th className="px-3 py-1.5 text-left">Group</th>
                  <th className="px-3 py-1.5 text-left">Default severity</th>
                  <th className="px-3 py-1.5 text-left">Owner</th>
                  <th className="px-3 py-1.5 text-right">Findings</th>
                  <th className="px-3 py-1.5 text-right">High / Critical</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {shownChecks.map((c) => (
                  <tr key={c.check} data-check={c.check}>
                    <td className="px-3 py-1.5">
                      <button
                        type="button"
                        onClick={() => setFilter({ check: c.check })}
                        className="text-left font-semibold text-slate-800 hover:text-blue-700 hover:underline"
                      >
                        {checkLabel(c.check)}
                      </button>
                    </td>
                    <td className="px-3 py-1.5 text-slate-600">{isPaymentCheck(c.check) ? "Payment" : "Billing"}</td>
                    <td className="px-3 py-1.5"><SeverityBadge severity={c.severity} /></td>
                    <td className="px-3 py-1.5 text-slate-600">{ownerLabel(c.owner)}</td>
                    <td className="px-3 py-1.5 text-right tabular-nums">
                      {c.findingCount === 0 ? (
                        <span className="inline-flex items-center gap-1 text-emerald-700"><CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" /> None</span>
                      ) : (
                        <span className="font-semibold text-slate-900">{c.findingCount}{c.truncated ? " (list truncated)" : ""}</span>
                      )}
                    </td>
                    <td className="px-3 py-1.5 text-right tabular-nums">{c.highOrCriticalCount}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </SectionCard>
      )}

      <RegisterCard
        title="Findings"
        subtitle="Most severe first. Select a finding for its detail and corrective action."
        wideToolbar
        toolbar={
          <>
            <FilterSelect label="Check group" value={filters.group} onChange={(v) => setFilter({ group: v, check: "" })} options={GROUPS} />
            <FilterSelect
              label="Severity"
              value={filters.severity}
              onChange={(v) => setFilter({ severity: v })}
              options={[{ value: "", label: "All severities" }, ...SEVERITIES.map((s) => ({ value: s, label: severityLabel(s) }))]}
            />
            <FilterSelect
              label="Record type"
              value={filters.recordType}
              onChange={(v) => setFilter({ recordType: v })}
              options={[{ value: "", label: "All record types" }, ...Object.keys(RECORD_TYPE_LABELS).map((t) => ({ value: t, label: recordTypeLabel(t) }))]}
            />
            <FilterSelect label="Check name" value={filters.check} onChange={(v) => setFilter({ check: v })} options={checkOptions} />
            <div className="flex items-end">
              <ARClearFiltersButton onClick={() => setFilter(EMPTY_FILTERS)} />
            </div>
          </>
        }
        footer={
          filtered.length > PAGE_SIZE ? <NumberedPagination page={page} pageSize={PAGE_SIZE} total={filtered.length} onPageChange={setPage} /> : null
        }
      >
        {!report.error && (
          <ARTable
            headers={["Check Name", "Record Type", "Record Reference", "Severity", "Owner", "Business Impact", "Corrective Action", "Status"]}
            columns={["check", "recordType", "reference", "severity", "owner", "impact", "action", "status"]}
            rows={tableRows}
            loading={report.loading}
            bare
            emptyMessage={findings.length === 0 ? "No reconciliation findings — every check passed." : "No findings match these filters."}
          />
        )}
      </RegisterCard>

      <p className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">
        Read-only report. Findings are derived from the stored records on every request and are not saved. Correct a discrepancy through its
        authorized process (for payments, Payment Tracking); it disappears from this report once fixed. Track investigations in the incident
        tracker by check name and record.
      </p>

      <FindingPanel finding={selected} onClose={() => setSelected(null)} />
    </div>
  );
}

function FindingPanel({ finding: f, onClose }) {
  const link = findingRecordLink(f);
  const row = (label, value) => (
    <div className="border-b border-slate-100 py-2 text-sm last:border-0">
      <dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">{label}</dt>
      <dd className="mt-0.5 break-words text-slate-800">{value ?? "—"}</dd>
    </div>
  );
  return (
    <SidePanel
      open={Boolean(f)}
      onClose={onClose}
      title={f ? checkLabel(f.check) : ""}
      subtitle={f ? `${recordTypeLabel(f.recordType)}${f.reference ? ` · ${f.reference}` : ""}` : ""}
      badge={f ? <SeverityBadge severity={f.severity} /> : null}
      footer={
        link ? (
          <Link to={link.to} className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-blue-700">
            <ExternalLink className="h-4 w-4" /> {link.label}
          </Link>
        ) : null
      }
    >
      {f && (
        <dl>
          {row("Status", "Open — disappears once corrected")}
          {row("Owner", ownerLabel(f.owner))}
          {f.checkSeverity && f.checkSeverity !== f.severity && row("Check default severity", severityLabel(f.checkSeverity))}
          {row("Expected", f.expected)}
          {row("Actual", f.actual)}
          {f.detail && row("Detail", f.detail)}
          {row("Business impact", f.businessImpact)}
          {row("Corrective action", f.correctiveAction)}
          {row("Record ID", <span className="font-mono text-xs">{f.recordId || "—"}</span>)}
          {f.relatedId && row("Related ID", <span className="font-mono text-xs">{f.relatedId}</span>)}
          {!link && row("Affected record", "No detail page exists for this record type.")}
        </dl>
      )}
    </SidePanel>
  );
}

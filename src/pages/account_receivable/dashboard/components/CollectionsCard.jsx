import { Link } from "react-router-dom";
import { Banknote, Info } from "lucide-react";

import DashboardCard from "./DashboardCard";
import { formatMoney } from "../utils/dashboardFormatters";
import { formatDisplayDate } from "../../utils/format";
import { NA, daysText, percentText } from "../../components/reporting/collectionMetrics";
import { normalizeCurrencyPerformance } from "../../services/receivablesReportingService";

const num = (v) => (v === null || v === undefined || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));

/**
 * kpis.collections of GET /api/v1/dashboard/summary (CollectionsDto), as the
 * backend sends it: collected per currency; collectionRate and dsoDays only
 * when the period has a single currency; byCurrency carries them per
 * currency. Nothing is recalculated or added across currencies.
 */
export function normalizeCollections(c) {
  if (!c) return null;
  return {
    tracked: Boolean(c.tracked),
    reason: c.reason || null,
    collected: (Array.isArray(c.collected) ? c.collected : []).map((a) => ({ currencyCode: a?.currencyCode, amount: num(a?.amount) })),
    collectionRate: num(c.collectionRate),
    dsoDays: num(c.dsoDays),
    periodStart: c.periodStart || null,
    periodEnd: c.periodEnd || null,
    byCurrency: (Array.isArray(c.byCurrency) ? c.byCurrency : []).map(normalizeCurrencyPerformance),
  };
}

function Metric({ label, value, hint, testId }) {
  return (
    <div className="min-w-0 rounded-lg border border-slate-100 bg-slate-50 p-3" data-testid={testId}>
      <dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{label}</dt>
      <dd className={`mt-1 text-lg font-bold tabular-nums ${value === NA ? "text-slate-400" : "text-slate-900"}`}>{value}</dd>
      {hint ? <dd className="text-[11px] text-slate-500">{hint}</dd> : null}
    </div>
  );
}

/** The dashboard's collections section. `canOpenReport`: the user may open Collection Performance (Finance roles). */
export default function CollectionsCard({ collections, canOpenReport = false, reportPath }) {
  const c = normalizeCollections(collections);
  if (!c) return null;

  const period =
    c.periodStart || c.periodEnd ? `${formatDisplayDate(c.periodStart)} – ${formatDisplayDate(c.periodEnd)}` : null;

  if (!c.tracked) {
    return (
      <div
        role="note"
        className="flex items-start gap-2.5 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs leading-relaxed text-slate-700"
        data-testid="collections-not-tracked"
      >
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-indigo-600" aria-hidden="true" />
        <p>
          Collected cash, DSO and collection rate are not available{period ? ` for ${period}` : ""}.
          {c.reason ? <> {c.reason}</> : " Amounts are shown per currency."}
        </p>
      </div>
    );
  }

  const multi = c.byCurrency.length > 1;
  return (
    <DashboardCard
      title="Collections"
      icon={Banknote}
      description={period ? `Reporting period: ${period}` : "Cash collected in the reporting period"}
      actions={
        canOpenReport && reportPath ? (
          <Link to={reportPath} className="text-xs font-semibold text-indigo-700 hover:underline">
            View collection performance
          </Link>
        ) : null
      }
      footer={c.reason ? <span>{c.reason}</span> : null}
    >
      <dl className="grid grid-cols-1 gap-3 sm:grid-cols-3" data-testid="collections-summary">
        <Metric
          label="Cash collected"
          testId="collections-collected"
          value={
            c.collected.length === 0 ? (
              "None"
            ) : (
              <span className="flex flex-col">
                {c.collected.map((a) => (
                  <span key={a.currencyCode}>{a.amount == null ? NA : formatMoney(a.amount, a.currencyCode)}</span>
                ))}
              </span>
            )
          }
        />
        {/* Single values only exist for one currency; with several, they are in the table below. */}
        <Metric
          label="Collection rate"
          testId="collections-rate"
          value={multi ? "Per currency" : percentText(c.collectionRate)}
          hint={!multi && c.collectionRate == null ? "Nothing open or invoiced in the period" : null}
        />
        <Metric
          label="DSO"
          testId="collections-dso"
          value={multi ? "Per currency" : daysText(c.dsoDays)}
          hint={!multi && c.dsoDays == null ? "Nothing invoiced in the period" : "Period-end"}
        />
      </dl>

      {multi && (
        <div className="mt-4 overflow-x-auto rounded-lg border border-slate-200">
          <table className="w-full min-w-[560px] text-xs" aria-label="Collections by currency">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500">
                <th className="px-3 py-1.5 text-left">Currency</th>
                <th className="px-3 py-1.5 text-right">Cash collected</th>
                <th className="px-3 py-1.5 text-right">Cash applied</th>
                <th className="px-3 py-1.5 text-right">Collection rate</th>
                <th className="px-3 py-1.5 text-right">DSO</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {c.byCurrency.map((r) => (
                <tr key={r.currency}>
                  <td className="px-3 py-1.5 font-semibold text-slate-800">{r.currency}</td>
                  <td className="px-3 py-1.5 text-right tabular-nums">{r.cashCollected == null ? NA : formatMoney(r.cashCollected, r.currency)}</td>
                  <td className="px-3 py-1.5 text-right tabular-nums">{r.cashApplied == null ? NA : formatMoney(r.cashApplied, r.currency)}</td>
                  <td className="px-3 py-1.5 text-right tabular-nums">{percentText(r.collectionRatePercent)}</td>
                  <td className="px-3 py-1.5 text-right tabular-nums">{daysText(r.dsoDays)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </DashboardCard>
  );
}

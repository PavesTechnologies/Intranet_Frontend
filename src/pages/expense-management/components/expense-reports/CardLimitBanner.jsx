import React from "react";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, Gauge } from "lucide-react";
import { corporateCardApi, formatCardMoney, tripLabel } from "@/pages/expense-management/api/corporateCardApi";

/**
 * Company card spending limits for one expense report: one line per card holding the report charges or was given for.
 * Shown to the report owner, the manager / approvers and Finance. Over the limit never blocks anything (the bank has
 * already paid); this is where reviewers see it. Renders nothing when no card on the report has a limit, or when the
 * caller may not see the cards (the request then fails quietly: the banner is extra, not part of the review).
 */
export const cardLimitsQuery = (reportId, version = null) => ({
  queryKey: ["corporateCardLimits", reportId, version],
  queryFn: () => corporateCardApi.limitsForReport(reportId).then((d) => (Array.isArray(d) ? d : [])).catch(() => []),
  enabled: !!reportId,
  staleTime: 30_000,
});

/** `version` (e.g. the report total) re-reads the limits when the report's lines change. */
export default function CardLimitBanner({ reportId, version = null, enabled = true, className = "" }) {
  const { data: rows = [] } = useQuery({ ...cardLimitsQuery(reportId, version), enabled: enabled && !!reportId });
  const limited = rows.filter((r) => r.spendLimit !== null && r.spendLimit !== undefined);
  if (limited.length === 0) return null;
  const anyOver = limited.some((r) => r.overLimit);
  const overLimitReason = rows.find((r) => r.overLimitReason)?.overLimitReason;

  return (
    <div
      data-card-limit-banner
      role={anyOver ? "alert" : undefined}
      className={`rounded-lg border px-3 py-2 text-xs ${
        anyOver ? "border-red-200 bg-red-50 text-red-800" : "border-emerald-200 bg-emerald-50 text-emerald-900"
      } ${className}`}
    >
      <p className="flex items-center gap-1.5 font-semibold">
        {anyOver ? <AlertTriangle size={14} aria-hidden /> : <Gauge size={14} aria-hidden />}
        {anyOver ? "Company card spend is over the trip limit" : "Company card spend is within the trip limit"}
      </p>
      <ul className="mt-1 space-y-0.5">
        {limited.map((r) => (
          <li key={r.assignmentId} className="flex flex-wrap items-baseline gap-x-1.5">
            <span className="font-medium">{r.cardLabel}</span>
            {r.trip && <span className="opacity-80">· {tripLabel(r.trip)}</span>}
            <span className="tabular-nums">
              · {formatCardMoney(r.spent, r.currencyCode)} spent of {formatCardMoney(r.spendLimit, r.currencyCode)}
            </span>
            {r.overLimit ? (
              <span className="font-semibold">· over by {formatCardMoney(r.overBy, r.currencyCode)}</span>
            ) : (
              <span className="opacity-80">· {formatCardMoney(r.remaining, r.currencyCode)} left</span>
            )}
          </li>
        ))}
      </ul>
      {anyOver && overLimitReason && (
        <p className="mt-1.5 rounded border border-red-200 bg-white/70 px-2 py-1 text-xs text-red-900">
          <span className="font-semibold">Employee&apos;s reason:</span> {overLimitReason}
        </p>
      )}
      {anyOver && (
        <p className="mt-1 text-[11px] opacity-90">
          The expenses were saved because the card was already charged.{" "}
          {overLimitReason ? "Check the reason above before approving." : "Check the reason with the employee before approving."}
          Spend counts every expense on the card during the trip, on any of the employee&apos;s reports.
        </p>
      )}
    </div>
  );
}

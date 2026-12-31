import React, { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Gauge, Pencil } from "lucide-react";
import { corporateCardApi, formatCardMoney } from "@/pages/expense-management/api/corporateCardApi";
import { approvalWorkflowApi } from "@/pages/expense-management/approval-engine/api/approvalWorkflowApi";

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

const MIN_REASON_LENGTH = 10;

/**
 * `version` (e.g. the report total) re-reads the limits when the report's lines change. `canEditReason` (the report's
 * owner, while the report is not yet decided) shows an Edit link next to the employee's reason.
 */
export default function CardLimitBanner({ reportId, version = null, enabled = true, canEditReason = false, className = "" }) {
  const queryClient = useQueryClient();
  const { data: rows = [] } = useQuery({ ...cardLimitsQuery(reportId, version), enabled: enabled && !!reportId });
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");
  const saveReason = useMutation({
    mutationFn: (reason) => approvalWorkflowApi.updateOverLimitReason(reportId, reason),
    onSuccess: () => {
      setEditing(false);
      setError("");
      queryClient.invalidateQueries({ queryKey: ["corporateCardLimits", reportId] });
    },
    onError: (e) => setError(e?.response?.data?.message || e?.message || "Could not save the reason."),
  });

  const limited = rows.filter((r) => r.spendLimit !== null && r.spendLimit !== undefined);
  if (limited.length === 0) return null;
  const anyOver = limited.some((r) => r.overLimit);
  const overLimitReason = rows.find((r) => r.overLimitReason)?.overLimitReason;
  const trimmed = draft.trim();
  const startEdit = () => {
    setDraft(overLimitReason || "");
    setError("");
    setEditing(true);
  };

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
        {anyOver ? "Company card over its trip limit" : "Company card within its trip limit"}
      </p>
      <ul className="mt-1 space-y-0.5">
        {limited.map((r) => (
          <li key={r.assignmentId} className="flex flex-wrap items-baseline gap-x-1.5">
            <span className="font-medium">{r.cardLabel}</span>
            <span className="tabular-nums">
              · {formatCardMoney(r.spent, r.currencyCode)} of {formatCardMoney(r.spendLimit, r.currencyCode)} used
            </span>
            {r.overLimit ? (
              <span className="font-semibold">· over by {formatCardMoney(r.overBy, r.currencyCode)}</span>
            ) : (
              <span className="opacity-80">· {formatCardMoney(r.remaining, r.currencyCode)} left</span>
            )}
          </li>
        ))}
      </ul>
      {anyOver && editing && (
        <div className="mt-1.5 rounded border border-red-200 bg-white/70 px-2 py-1.5 text-xs text-red-900">
          <label htmlFor={`over-limit-reason-${reportId}`} className="font-semibold">
            Reason for the extra spend
          </label>
          <textarea
            id={`over-limit-reason-${reportId}`}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            maxLength={2000}
            rows={3}
            autoFocus
            className="mt-1 w-full rounded border border-red-200 bg-white px-2 py-1 text-xs text-gray-900 focus:outline-none focus:ring-1 focus:ring-red-300"
          />
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <span className="opacity-80">
              {trimmed.length < MIN_REASON_LENGTH ? `At least ${MIN_REASON_LENGTH} characters.` : `${trimmed.length}/2000`}
            </span>
            {error && <span role="alert" className="font-medium">{error}</span>}
            <span className="ml-auto flex gap-2">
              <button
                type="button"
                onClick={() => setEditing(false)}
                disabled={saveReason.isPending}
                className="rounded border border-red-200 bg-white px-2 py-0.5 font-medium hover:bg-red-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => saveReason.mutate(trimmed)}
                disabled={saveReason.isPending || trimmed.length < MIN_REASON_LENGTH || trimmed === overLimitReason}
                className="rounded bg-red-700 px-2 py-0.5 font-medium text-white hover:bg-red-800 disabled:opacity-50"
              >
                {saveReason.isPending ? "Saving..." : "Save"}
              </button>
            </span>
          </div>
        </div>
      )}
      {anyOver && !editing && overLimitReason && (
        <p className="mt-1.5 flex items-start gap-2 rounded border border-red-200 bg-white/70 px-2 py-1 text-xs text-red-900">
          <span className="flex-1">
            <span className="font-semibold">Employee&apos;s reason:</span> {overLimitReason}
          </span>
          {canEditReason && (
            <button
              type="button"
              onClick={startEdit}
              className="inline-flex shrink-0 items-center gap-1 font-semibold text-red-800 underline-offset-2 hover:underline"
              aria-label="Edit the reason for the extra spend"
            >
              <Pencil size={12} aria-hidden /> Edit
            </button>
          )}
        </p>
      )}
      {anyOver && !editing && !overLimitReason && canEditReason && (
        <button
          type="button"
          onClick={startEdit}
          className="mt-1.5 inline-flex items-center gap-1 text-xs font-semibold text-red-800 hover:underline"
        >
          <Pencil size={12} aria-hidden /> Add a reason for the extra spend
        </button>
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

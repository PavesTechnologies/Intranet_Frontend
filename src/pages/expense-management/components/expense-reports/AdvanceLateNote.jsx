import React, { useEffect, useState } from "react";
import { Clock3 } from "lucide-react";
import { cashAdvanceApi } from "@/pages/expense-management/api/cashAdvanceApi";

const dayOf = (value) => (value ? String(value).slice(0, 10) : null);
const shown = (day) =>
  new Date(`${day}T00:00:00`).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });

/**
 * Whether a report's bills reached its cash advance after the advance's settle-by date. A submitted report is judged by
 * when it was submitted; a draft by today, so the employee sees it before submitting. Returns null when not late.
 */
export function lateAgainstAdvance(report, advance, today = new Date()) {
  const settleBy = dayOf(advance?.settlementDueDate || advance?.settlement_due_date);
  if (!report?.cashAdvanceId || !settleBy) return null;
  const todayDay = dayOf(today.toISOString?.() ?? today);
  const submittedDay = dayOf(report.submittedAt);
  const on = submittedDay || todayDay;
  if (on <= settleBy) return null;
  return { settleBy, submittedDay, days: Math.round((new Date(`${on}T00:00:00`) - new Date(`${settleBy}T00:00:00`)) / 86400000) };
}

/**
 * The late note: shown on the employee's report and to the approver when the bills settle an advance past its
 * settle-by date. Nothing is shown when they are on time or the advance cannot be read.
 */
export default function AdvanceLateNote({ report, className = "" }) {
  const advanceId = report?.cashAdvanceId;
  const [advance, setAdvance] = useState(null);

  useEffect(() => {
    if (!advanceId) return undefined;
    let cancelled = false;
    cashAdvanceApi
      .getById(advanceId)
      .then((res) => {
        if (!cancelled) setAdvance(res?.data?.data ?? res?.data ?? null);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [advanceId]);

  const late = lateAgainstAdvance(report, advance);
  if (!late) return null;
  return (
    <p data-advance-late-note className={`flex items-start gap-1.5 rounded-md bg-amber-50 px-2.5 py-1.5 text-xs text-amber-900 ${className}`}>
      <Clock3 className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>
        <span className="font-semibold">Late bills against an overdue advance.</span>{" "}
        {late.submittedDay ? "Submitted" : "Being added"} {late.days} day{late.days === 1 ? "" : "s"} after the advance&apos;s
        settle-by date ({shown(late.settleBy)}).
      </span>
    </p>
  );
}

import React, { useEffect, useState } from "react";
import { AlertTriangle, Info } from "lucide-react";
import { cashAdvanceApi } from "@/pages/expense-management/api/cashAdvanceApi";
import { formatMoney } from "@/pages/expense-management/approval-engine/constants/approvalLabels";
import EmployeeLabel from "@/pages/expense-management/approval-engine/components/EmployeeLabel";

const dateOf = (value) => (value ? new Date(value).toLocaleDateString("en-IN") : "");

/**
 * What Finance reads before approving: the manager's recommendation, the live exposure (checked now, not when the
 * request was made), any exposure exception waiting for Finance's authorisation, and the manager's set-off. A set-off is
 * the manager's decision: approving carries it in automatically and pays only the difference. Finance cannot change it.
 * {@code onPayout(cash)} reports the cash this approval releases, so the Approve button can name it.
 */
export default function ManagerDecisionSummary({ advance, onPayout }) {
  const cur = advance.currencyCode || "INR";
  const [balance, setBalance] = useState(null);
  const [loadError, setLoadError] = useState(false);

  useEffect(() => {
    let cancelled = false;
    cashAdvanceApi
      .approvalBalance(advance.advanceId)
      .then((b) => {
        if (!cancelled) setBalance(b);
      })
      .catch(() => {
        if (!cancelled) setLoadError(true);
      });
    return () => {
      cancelled = true;
    };
  }, [advance.advanceId]);

  const decision = balance?.managerDecision ?? null;
  const setOff = decision?.treatment === "SET_OFF" ? decision : null;
  const sourceId = setOff?.setOffSourceAdvanceId ?? null;
  const source = sourceId ? (balance?.otherOpenAdvances || []).find((o) => o.advanceId === sourceId) : null;
  const pay = balance ? payoutOf(advance, balance) : null;

  useEffect(() => {
    if (pay) onPayout?.(pay.cash);
  }, [pay?.cash, onPayout]); // eslint-disable-line react-hooks/exhaustive-deps

  if (loadError) {
    return (
      <Notice tone="amber" icon={AlertTriangle}>
        Could not load the manager's recommendation or the live balance. Check them before approving.
      </Notice>
    );
  }

  if (!balance) {
    return <p className="text-xs text-gray-500">Checking the manager's recommendation and the live balance…</p>;
  }

  const decisionText = {
    FULL_ADVANCE: "Approved in full",
    REDUCED: `Reduced to ${formatMoney(pay.approved, cur)}`,
    SET_OFF: `Set off ${formatMoney(pay.setOffSet, cur)} from ${source?.title || "an earlier advance"}`,
    DEFERRED: "Deferred",
  }[decision?.treatment];

  return (
    <div className="space-y-3 rounded-xl border border-gray-200 bg-white p-4 text-xs text-gray-700">
      <p className="text-sm font-semibold text-gray-900">Before you approve</p>

      {/* The money: requested, what the manager changed, and the cash this approval releases. */}
      <section aria-label="Amount on approval" className="rounded-lg border border-indigo-100 bg-indigo-50/60 p-3">
        <dl className="space-y-1.5">
          <Line label="Requested" value={formatMoney(pay.requested, cur)} />
          {pay.reduction > 0 && (
            <Line label="Reduced by the manager" value={`− ${formatMoney(pay.reduction, cur)}`} tone="text-amber-700" />
          )}
          {pay.carriedIn > 0 && (
            <Line
              label={setOff ? `Set off from ${source?.title || "earlier advance"}` : "Carried in from an earlier advance"}
              value={`− ${formatMoney(pay.carriedIn, cur)}`}
              tone="text-amber-700"
            />
          )}
        </dl>
        <div className="mt-2 flex items-center justify-between gap-2 border-t border-indigo-100 pt-2">
          <p className="text-sm font-semibold text-gray-900">{pay.plusOutstanding ? "Cash requested now" : "Cash to send"}</p>
          <p data-testid="cash-on-approval" className="text-xl font-bold tabular-nums text-indigo-900">
            {formatMoney(pay.cash, cur)}
          </p>
        </div>
      </section>

      {/* Only what needs Finance's attention. */}
      {setOff && pay.setOffNow < pay.setOffSet && (
        <Notice tone="amber" icon={Info}>
          Only {formatMoney(pay.setOffNow, cur)} of the manager's {formatMoney(pay.setOffSet, cur)} set-off is still owed on that advance.
        </Notice>
      )}
      {setOff?.setOffBlockedReason && (
        <Notice tone="rose" icon={AlertTriangle}>Can't approve yet: {setOff.setOffBlockedReason}</Notice>
      )}
      {balance.exceedsLimit && (
        <Notice tone="rose" icon={AlertTriangle}>
          Above the exposure limit by {formatMoney(balance.excessOverLimit, cur)}.
          {decision?.exposureExceptionJustification
            ? ` Manager's reason: “${decision.exposureExceptionJustification}”. Approving authorises it.`
            : " No exception reason was given."}
        </Notice>
      )}

      {/* Manager's decision, in one line. */}
      <section className="space-y-0.5 border-t border-gray-100 pt-3">
        <p className="font-medium text-gray-800">Manager's decision</p>
        {decision ? (
          <p>
            {decisionText || decision.treatment}
            {decision.justification && <span className="text-gray-500"> · “{decision.justification}”</span>}
            <span className="text-gray-400">
              {decision.decidedBy && (
                <>
                  {" "}· <EmployeeLabel employeeId={decision.decidedBy} />
                </>
              )}
              {decision.decidedAt ? `, ${dateOf(decision.decidedAt)}` : ""}
            </span>
          </p>
        ) : (
          <p className="text-gray-500">None recorded.</p>
        )}
      </section>

    </div>
  );
}

const num = (value) => (value === null || value === undefined || value === "" ? null : Number(value));

/**
 * The figures Finance approves. {@code amount} is what approval freezes; a carried-in balance is part of it, so the cash
 * paid is amount minus that balance. {@code requestedAmount} is what the employee asked for before any reduction.
 */
export function payoutOf(advance, balance) {
  const approved = num(advance?.amount) ?? num(balance?.requestedAmount) ?? 0;
  const requested = Math.max(num(advance?.requestedAmount) ?? approved, approved);
  const alreadyIn = Math.max(0, num(advance?.carriedInAmount) ?? 0);
  // A manager's set-off is carried in by approving: what the server says would move now (the balance still owed on the
  // earlier advance, up to the manager's figure). Already-moved balance counts once, never twice.
  // Without the live balance (lists, buttons), the advance itself carries the manager's set-off.
  const decision = balance?.managerDecision
    ?? (advance?.managerTreatment ? { treatment: advance.managerTreatment, setOffAmount: advance.recommendedSetOffAmount } : null);
  const isSetOff = decision?.treatment === "SET_OFF";
  const setOffSet = isSetOff ? Math.max(0, num(decision.setOffAmount) ?? 0) : 0;
  const setOffNow = isSetOff ? Math.max(0, num(decision.setOffNow) ?? setOffSet) : 0;
  const carriedIn = Math.min(approved, Math.max(alreadyIn, setOffNow));
  return {
    requested,
    approved,
    reduction: requested - approved,
    carriedIn,
    setOffSet,
    setOffNow,
    cash: Math.max(0, approved - carriedIn),
    plusOutstanding: advance?.requestType === "ADVANCE_PLUS_OUTSTANDING",
  };
}

function Line({ label, value, hint, strong = false, tone }) {
  return (
    <div className="flex items-baseline justify-between gap-4">
      <dt className={strong ? "font-semibold text-gray-900" : "text-gray-600"}>
        {label}
        {hint && <span className="ml-1.5 text-[11px] text-gray-400">· {hint}</span>}
      </dt>
      <dd className={`tabular-nums ${strong ? "font-semibold text-gray-900" : tone || "text-gray-700"}`}>{value}</dd>
    </div>
  );
}

const TONE = {
  amber: "border-amber-200 bg-amber-50 text-amber-900",
  rose: "border-rose-200 bg-rose-50 text-rose-900",
};

function Notice({ tone, icon: Icon, children }) {
  return (
    <div className={`flex gap-2 rounded-lg border px-3 py-2 ${TONE[tone]}`}>
      <Icon className="mt-0.5 h-3.5 w-3.5 shrink-0" />
      <p className="min-w-0 flex-1">{children}</p>
    </div>
  );
}

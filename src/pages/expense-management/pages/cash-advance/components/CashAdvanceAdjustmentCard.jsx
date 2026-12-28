import React from "react";
import { Calculator } from "lucide-react";

const formatMoney = (amount, currencyCode = "INR") => {
  const num = Number(amount) || 0;
  return `${currencyCode} ${num.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
};

/**
 * Stage 6 - Cash Advance Adjustment Card
 * Calculates:
 * - Advance Disbursed Amount (A)
 * - Verified / Eligible Expense Amount (E)
 * - Outstanding Balance to return by employee (B = max(0, A - E))
 * - Additional Reimbursement Payout due to employee (R = max(0, E - A))
 * - Adjustment Status: PARTIALLY ADJUSTED vs ADJUSTED / FULLY ADJUSTED
 */
export default function CashAdvanceAdjustmentCard({
  advanceAmount = 0,
  verifiedExpenseAmount = 0,
  currencyCode = "INR",
  status = "",
  outstandingBalance = null,
  carriedOutAmount = 0,
  // Balance the employee chose to carry forward; it moves when their next advance is approved.
  carryForwardReady = 0,
  salaryDeductedAmount = 0,
  expenseReport = null,
  className = "",
  // A company card trip (figures from cardFigures()): no cash was paid, so the employee owes only what was charged above
  // the card limit. Shown in the same layout as a cash advance, with the card's calculation.
  card = null,
}) {
  if (card) return <CardAdjustment card={card} currencyCode={currencyCode} status={status} className={className} />;
  const A = Number(advanceAmount) || 0;
  const E = Number(verifiedExpenseAmount) || 0;
  const ready = Number(carryForwardReady) || 0;
  const C = (Number(carriedOutAmount) || 0) + ready;
  const D = Number(salaryDeductedAmount) || 0;
  const persistedOutstanding = outstandingBalance != null ? Math.max(0, Number(outstandingBalance) || 0) : null;
  const netBalance = Math.max(0, (persistedOutstanding != null ? persistedOutstanding : Math.max(0, A - E)) - ready);
  const excessReimbursement = Math.max(0, E - A);
  const upperStatus = (status || "").toUpperCase();
  const isSettled = upperStatus === "SETTLED" || upperStatus === "CLOSED";
  const isFullyAdjusted = (E >= A && A > 0) || upperStatus === "ADJUSTED" || upperStatus === "FULLY_ADJUSTED";
  const isPartiallyAdjusted = E > 0 && E < A;

  let adjustmentBadge = (
    <span className="px-2.5 py-1 text-xs font-bold rounded-full bg-amber-50 text-amber-700 border border-amber-200">
      Pending Adjustment
    </span>
  );

  if (isSettled) {
    adjustmentBadge = (
      <span className="px-2.5 py-1 text-xs font-bold rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
        Settled & Closed
      </span>
    );
  } else if (E === A && A > 0) {
    adjustmentBadge = (
      <span className="px-2.5 py-1 text-xs font-bold rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
        Fully Settled
      </span>
    );
  } else if (excessReimbursement > 0) {
    adjustmentBadge = (
      <span className="px-2.5 py-1 text-xs font-bold rounded-full bg-purple-50 text-purple-700 border border-purple-200">
        Additional Reimbursement Due
      </span>
    );
  } else if (isPartiallyAdjusted) {
    adjustmentBadge = (
      <span className="px-2.5 py-1 text-xs font-bold rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200">
        Partially Adjusted
      </span>
    );
  }

  return (
    <div className={`rounded-xl border border-gray-200 bg-white p-4 shadow-sm space-y-4 ${className}`}>
      <div className="flex items-center justify-between border-b border-gray-100 pb-3">
        <div className="flex items-center gap-2">
          <div className="p-2 bg-indigo-50 text-indigo-700 rounded-lg">
            <Calculator size={18} />
          </div>
          <div>
            <h4 className="text-xs font-bold text-[#0a174e] uppercase tracking-wider">
              Stage 6 – Advance Adjustment Details
            </h4>
            <p className="text-[11px] text-gray-500">
              Verified expense adjustment calculation & remaining balance breakdown
            </p>
          </div>
        </div>
        {adjustmentBadge}
      </div>

      {/* One result line: the calculation once, then what happens next. The amounts themselves are shown above. */}
      <div className={`flex flex-col gap-2 rounded-lg border p-3 sm:flex-row sm:items-center sm:justify-between ${
        netBalance > 0 ? "bg-amber-50/60 border-amber-200" : excessReimbursement > 0 ? "bg-purple-50/60 border-purple-200" : ready > 0 ? "bg-indigo-50/60 border-indigo-200" : "bg-emerald-50/40 border-emerald-200"
      }`}>
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-wider text-gray-500">Settlement result</p>
          <p className={`text-sm font-bold mt-0.5 ${netBalance > 0 ? "text-amber-700" : excessReimbursement > 0 ? "text-purple-700" : ready > 0 ? "text-indigo-700" : "text-emerald-700"}`}>
            {netBalance > 0
              ? `Employee returns ${formatMoney(netBalance, currencyCode)}`
              : excessReimbursement > 0
                ? `Company reimburses ${formatMoney(excessReimbursement, currencyCode)}`
                : ready > 0
                  ? `${formatMoney(ready, currencyCode)} carried forward to the next advance`
                  : "Fully settled, no cash to return"}
          </p>
        </div>
        <p className="text-[11px] text-gray-500">
          {formatMoney(A, currencyCode)} advance
          {C > 0 ? <> − {formatMoney(C, currencyCode)} carried forward</> : null} − {formatMoney(E, currencyCode)} approved
          {D > 0 ? <> − {formatMoney(D, currencyCode)} salary deducted</> : null} ={" "}
          {A - C - E - D >= 0
            ? formatMoney(A - C - E - D, currencyCode)
            : `${formatMoney(Math.abs(A - C - E - D), currencyCode)} payable to employee`}
        </p>
      </div>

    </div>
  );
}

function Badge({ tone, children }) {
  const tones = {
    amber: "bg-amber-50 text-amber-700 border-amber-200",
    emerald: "bg-emerald-50 text-emerald-700 border-emerald-200",
    sky: "bg-sky-50 text-sky-700 border-sky-200",
  };
  return <span className={`px-2.5 py-1 text-xs font-bold rounded-full border ${tones[tone]}`}>{children}</span>;
}

/** Stage 6 for a company card trip: card limit − spend, and the part over the limit the employee pays back. */
function CardAdjustment({ card: f, currencyCode, status, className }) {
  const money = (v) => formatMoney(v, currencyCode);
  const closed = ["SETTLED", "CLOSED"].includes(String(status || "").toUpperCase());
  const cleared = f.recovered + f.bypassed;
  const owes = f.outstanding > 0;
  const badge = closed ? (
    <Badge tone="emerald">Settled & Closed</Badge>
  ) : f.excess <= 0 ? (
    <Badge tone="emerald">Within card limit</Badge>
  ) : !owes ? (
    <Badge tone="emerald">Fully Recovered</Badge>
  ) : f.inApproval > 0 ? (
    <Badge tone="sky">Expenses in approval</Badge>
  ) : (
    <Badge tone="amber">Pending Recovery</Badge>
  );

  return (
    <div className={`rounded-xl border border-gray-200 bg-white p-4 shadow-sm space-y-4 ${className}`}>
      <div className="flex items-center justify-between border-b border-gray-100 pb-3">
        <div className="flex items-center gap-2">
          <div className="p-2 bg-indigo-50 text-indigo-700 rounded-lg">
            <Calculator size={18} />
          </div>
          <div>
            <h4 className="text-xs font-bold text-[#0a174e] uppercase tracking-wider">Stage 6 – Advance Adjustment Details</h4>
            <p className="text-[11px] text-gray-500">Company card spend set against the card limit & amount to recover</p>
          </div>
        </div>
        {badge}
      </div>

      <div className={`flex flex-col gap-2 rounded-lg border p-3 sm:flex-row sm:items-center sm:justify-between ${owes ? "bg-amber-50/60 border-amber-200" : "bg-emerald-50/40 border-emerald-200"}`}>
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-wider text-gray-500">Settlement result</p>
          <p className={`text-sm font-bold mt-0.5 ${owes ? "text-amber-700" : "text-emerald-700"}`}>
            {owes
              ? `Employee returns ${money(f.outstanding)} (spent over the card limit)`
              : f.excess > 0
                ? "Amount over the card limit fully recovered"
                : "Spend within the card limit, nothing to return"}
          </p>
        </div>
        <p className="text-[11px] text-gray-500">
          {money(f.spent)} spent − {money(f.accepted)} card limit
          {cleared > 0 ? <> − {money(cleared)} recovered</> : null} ={" "}
          {money(Math.max(0, f.spent - f.accepted - cleared))}
          {f.spent < f.accepted ? <> ({money(f.accepted - f.spent)} of the limit unused, not charged)</> : null}
        </p>
      </div>
    </div>
  );
}

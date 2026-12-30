import React, { useState } from "react";
// import PaymentRequestPanel from "@/pages/expense-management/pages/cash-advance/components/PaymentRequestPanel";
import SalaryDeductionPanel from "@/pages/expense-management/pages/cash-advance/components/SalaryDeductionPanel";
import CardDeductionBypassPanel from "@/pages/expense-management/pages/cash-advance/components/CardDeductionBypassPanel";
import CarryForwardPanel from "@/pages/expense-management/pages/cash-advance/components/CarryForwardPanel";
import { SETTLEMENT_LOCK, useSettlementLock } from "@/pages/expense-management/pages/cash-advance/components/settlementLock";
import { openLinkedReports } from "@/pages/expense-management/pages/cash-advance/settlementFigures";

/**
 * The two ways to clear an outstanding balance after the employee has been asked to pay:
 * - Salary deduction: Finance requests the recovery through payroll (see SalaryDeductionPanel).
 * - Carry forward to the next approved advance: marked ready here, added automatically when that advance is approved (see CarryForwardPanel).
 *
 * The employee's own payment is not a separate option. It is recorded against the payment request.
 */
export const SETTLE_OPTION = {
  SALARY: "SALARY",
  DEFER: "DEFER",
  BYPASS: "BYPASS",
};

const OPTIONS = [
  { value: SETTLE_OPTION.SALARY, label: "Salary deduction", hint: "Recovered from salary in a payroll month Finance chooses." },
  { value: SETTLE_OPTION.DEFER, label: "Carry forward to next expense", hint: "The balance moves to another approved advance for this employee, once Finance approves it." },
];

// A company card trip: what was charged over the card limit is deducted from salary, or Finance waives it with a reason.
const CARD_OPTIONS = [
  { value: SETTLE_OPTION.SALARY, label: "Salary deduction", hint: "The amount spent over the card limit is recovered from salary in a payroll month Finance chooses." },
  { value: SETTLE_OPTION.BYPASS, label: "Bypass deduction", hint: "Finance waives the amount over the limit, with a reason kept on record." },
];

/**
 * {@code settleable} is the part of the balance that can be settled now: the outstanding balance less what is held for
 * expenses still in approval (server: utilization.settleableAmount). Those expenses are set against the advance when
 * approved, so only the rest is deducted from salary or carried forward. Defaults to {@code outstanding}.
 */
export default function SettleBalancePanel({
  advanceId,
  outstanding,
  settleable,
  currencyCode,
  advanceNumber,
  onSettled,
  linkedReports = [],
  // A trip that has a company card is cleared only by salary deduction: carry-forward is not offered.
  salaryOnly = false,
  // A company card trip (figures from cardFigures()): settled by salary deduction or a Finance bypass, never carried forward.
  card = null,
}) {
  const openReports = openLinkedReports(linkedReports);
  const heldForExpenses = openReports.reduce((t, r) => t + Number(r.claimedAmount || 0), 0);
  const [option, setOption] = useState(SETTLE_OPTION.SALARY);
  const total = Number(outstanding) || 0;
  const balance = settleable === undefined || settleable === null ? total : Math.max(0, Number(settleable) || 0);
  // A card trip settles only once its expense reports are final and the card is back with Finance (the server checks both).
  const cardWaiting = Boolean(card) && (heldForExpenses > 0 || !card.cardReturned);
  const nothingToSettleYet = (balance <= 0 && heldForExpenses > 0) || cardWaiting;
  // Once carry-forward or a salary request is set, the options stay locked until it is cancelled.
  const lock = useSettlementLock(advanceId);
  const handleChanged = () => {
    lock.reload();
    onSettled?.();
  };
  const effectiveOption =
    lock.kind === SETTLEMENT_LOCK.CARRY_FORWARD
      ? SETTLE_OPTION.DEFER
      : lock.kind === SETTLEMENT_LOCK.SALARY
        ? SETTLE_OPTION.SALARY
        : salaryOnly
          ? SETTLE_OPTION.SALARY
          : option;
  const options = card ? CARD_OPTIONS : salaryOnly ? OPTIONS.filter((o) => o.value === SETTLE_OPTION.SALARY) : OPTIONS;

  const formatMoney = (amount) =>
    `${currencyCode || "INR"} ${Number(amount || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  return (
    <div className="space-y-4">
      <div className="rounded-lg border border-emerald-200 bg-emerald-50/40 p-4 space-y-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-emerald-800">Settle remaining balance</p>
          <p className="text-xs text-gray-600">
            {lock.kind === SETTLEMENT_LOCK.SALARY && lock.awaitingPayroll ? (
              <>
                <span className="font-semibold text-gray-900">{formatMoney(lock.amount)}</span> requested from payroll,
                waiting for confirmation{" "}
              </>
            ) : (
              <>
                To settle now: <span className="font-semibold text-gray-900">{formatMoney(balance)}</span>{" "}
              </>
            )}
            {advanceNumber ? `· ${advanceNumber}` : ""}
          </p>
        </div>

        {card && cardWaiting && (
          <div role="note" className="rounded-md border border-sky-200 bg-sky-50 px-3 py-2 text-xs text-sky-900">
            <p>
              {formatMoney(total)} was spent over the company card limit ({formatMoney(card.spent)} spent on a{" "}
              {formatMoney(card.accepted)} limit). It can be deducted from salary or bypassed once:
            </p>
            <ul className="mt-1 list-disc pl-5">
              <li>
                {heldForExpenses > 0
                  ? `the trip's expense report is approved (${openReports.map((r) => r.reportNumber).join(", ")}: ${formatMoney(heldForExpenses)} still in approval, so the amount may change)`
                  : "the trip's expense report is approved: done"}
              </li>
              <li>{card.cardReturned ? "the company card is returned to Finance: done" : "the company card is recorded as returned to Finance"}</li>
            </ul>
          </div>
        )}

        {heldForExpenses > 0 && !card && (
          <div role="note" className="rounded-md border border-sky-200 bg-sky-50 px-3 py-2 text-xs text-sky-900">
            <p>
              Outstanding on the advance is {formatMoney(total)}. Of that, {formatMoney(heldForExpenses)} is held for
              expenses still in approval, and is set against the advance when they are approved:
            </p>
            <ul className="mt-1 list-disc pl-5">
              {openReports.map((r) => (
                <li key={r.reportId || r.reportNumber}>
                  <span className="font-mono">{r.reportNumber}</span>: {r.statusLabel}, {formatMoney(r.claimedAmount)}
                </li>
              ))}
            </ul>
            <p className="mt-1">
              {nothingToSettleYet
                ? "The expenses cover the whole balance, so there is nothing to settle now."
                : `Only the remaining ${formatMoney(balance)} is deducted from salary or carried forward.`}
            </p>
          </div>
        )}

        {/* Repayment by the employee is not part of the current flows. Only salary deduction and carry-forward remain.
        <div className="space-y-2">
          <p className="text-xs font-semibold text-gray-800">Step 1 · Ask the employee to pay</p>
          <PaymentRequestPanel
            advanceId={advanceId}
            outstanding={balance}
            currencyCode={currencyCode}
            onChanged={handleChanged}
          />
        </div>
        */}

        {!lock.kind && (!nothingToSettleYet || cardWaiting) && (
        <div className="space-y-2">
          <p className="text-xs font-semibold text-gray-800">
            Choose how it is cleared{cardWaiting ? <span className="font-normal text-gray-500"> · available once the steps above are done</span> : null}
          </p>
          <div className="grid grid-cols-1 gap-2 md:grid-cols-2" role="radiogroup" aria-label="Settlement option">
            {options.map((opt) => {
              const selected = effectiveOption === opt.value;
              return (
                <label
                  key={opt.value}
                  aria-disabled={cardWaiting || undefined}
                  className={`rounded-lg border p-3 ${cardWaiting ? "cursor-not-allowed border-gray-200 bg-gray-50 opacity-60" : selected ? "cursor-pointer border-emerald-600 bg-white ring-2 ring-emerald-500/30" : "cursor-pointer border-gray-200 bg-white hover:border-gray-300"}`}
                >
                  <input
                    type="radio"
                    name="settle-option"
                    value={opt.value}
                    disabled={cardWaiting}
                    checked={selected}
                    onChange={() => setOption(opt.value)}
                    className="sr-only"
                  />
                  <span className="block text-sm font-semibold text-gray-900">{opt.label}</span>
                  <span className="mt-0.5 block text-xs text-gray-500">{opt.hint}</span>
                </label>
              );
            })}
          </div>
        </div>
        )}

        {lock.kind && (
          <div className="rounded-md border border-emerald-200 bg-white px-3 py-2 text-xs text-emerald-900">
            {lock.kind === SETTLEMENT_LOCK.CARRY_FORWARD
              ? `Carry-forward is set: ${formatMoney(lock.amount)} is ready for the next approved advance. Settlement options are locked; cancel the carry-forward below to change it.`
              : "A salary deduction is already requested for this advance. Settlement options are locked; cancel the request below to change it."}
          </div>
        )}

        {(lock.kind || !nothingToSettleYet) && effectiveOption === SETTLE_OPTION.SALARY && (
          <SalaryDeductionPanel
            advanceId={advanceId}
            outstanding={balance}
            currencyCode={currencyCode}
            onChanged={handleChanged}
          />
        )}

        {!lock.kind && !nothingToSettleYet && effectiveOption === SETTLE_OPTION.BYPASS && (
          <CardDeductionBypassPanel
            advanceId={advanceId}
            outstanding={balance}
            currencyCode={currencyCode}
            onChanged={handleChanged}
          />
        )}

        {(lock.kind || !nothingToSettleYet) && effectiveOption === SETTLE_OPTION.DEFER && (
          <CarryForwardPanel
            advanceId={advanceId}
            currencyCode={currencyCode}
            outstanding={balance}
            onChanged={handleChanged}
          />
        )}
      </div>
    </div>
  );
}

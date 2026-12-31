import React from "react";
import { formatMoney } from "../../approval-engine/constants/approvalLabels";

/**
 * The amount AP pays for a supplementary claim, with how it was worked out when part of the claim was set against the
 * cash advance's carried-forward balance: "4,200.00 claimed − 2,500.00 set against the cash advance".
 */
export default function SupplementaryPaymentAmount({ payment, large = false }) {
  const offset = Number(payment.advanceOffsetAmount) || 0;
  return (
    <div className="leading-tight">
      <span className={`font-mono font-semibold text-gray-900 ${large ? "text-xl" : "text-sm"}`}>
        {formatMoney(payment.amount, payment.currencyCode)}
      </span>
      {offset > 0 && payment.claimTotal != null && (
        <span className="mt-0.5 block text-[11px] text-slate-500">
          {formatMoney(payment.claimTotal, payment.currencyCode)} claimed − {formatMoney(offset, payment.currencyCode)} set against the cash advance
        </span>
      )}
    </div>
  );
}

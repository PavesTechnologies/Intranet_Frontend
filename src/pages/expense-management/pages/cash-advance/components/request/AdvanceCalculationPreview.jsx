import React from "react";
import { AlertTriangle } from "lucide-react";
import { formatMoney } from "@/pages/expense-management/approval-engine/constants/approvalLabels";
import { ADVANCE_TYPE, addsBalance } from "./AdvanceTypeSelector";

// Shows the server's calculation. Nothing here is recalculated in the browser.
export default function AdvanceCalculationPreview({ preview }) {
  if (!preview) return null;
  const cur = preview.currencyCode || "INR";
  const isPlus = addsBalance(preview.requestType);
  const isCard = preview.requestType === ADVANCE_TYPE.CORPORATE_CARD;

  return (
    <section className="space-y-3 rounded-lg border border-blue-100 bg-blue-50/40 p-4" aria-label="Calculation preview">
      <p className="text-xs font-semibold uppercase tracking-wide text-blue-700">Calculation preview</p>
      <dl className="space-y-1.5 text-xs">
<<<<<<< HEAD
        {isPlus && <Row label="Carried-forward balance" value={formatMoney(preview.eligibleOutstanding, cur)} />}
        {isCard ? (
          <Row label="Corporate card amount" value={formatMoney(preview.cashRequested, cur)} strong />
        ) : (
          <>
            <Row label={isPlus ? "Additional cash needed now" : "Amount required"} value={formatMoney(preview.cashRequested, cur)} />
=======
        {isPlus ? (
          // Same order the employee entered it: the total, less the carry forward, is the new cash paid.
          <>
            <Row label="Total amount needed" value={formatMoney(preview.totalAdvanceAllocation, cur)} />
            <Row label="− Carry forward applied" value={formatMoney(preview.eligibleOutstanding, cur)} />
            <Row label="New cash to be paid to you" value={formatMoney(preview.cashRequested, cur)} strong />
          </>
        ) : (
          <>
            <Row label="Amount required" value={formatMoney(preview.cashRequested, cur)} />
>>>>>>> cb13e4a70b3330b712aa907fafde2b2166d3d8c5
            <Row label="Total advance amount" value={formatMoney(preview.totalAdvanceAllocation, cur)} strong />
          </>
        )}
      </dl>

      {isPlus && (
        <p className="text-[11px] leading-relaxed text-gray-600">
          The carried-forward balance is credited to this advance when it is approved. Only the additional cash is disbursed.
        </p>
      )}

      {!isPlus && !isCard && preview.existingOutstanding > 0 && (
        <p className="text-[11px] leading-relaxed text-gray-600">
          Your existing {formatMoney(preview.existingOutstanding, cur)} stays on its own advance.
        </p>
      )}

      {preview.exceedsLimit && (
        <div className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 p-2.5 text-[11px] text-amber-900">
          <AlertTriangle size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
          <p>
            Your total exposure would be {formatMoney(preview.potentialExposure, cur)}, above the company limit of{" "}
            {formatMoney(preview.exposureLimit, cur)}. Your manager and Finance will need to approve an exception.
          </p>
        </div>
      )}
    </section>
  );
}

function Row({ label, value, strong = false }) {
  return (
    <div className="flex items-baseline justify-between gap-4">
      <dt className={strong ? "font-semibold text-gray-900" : "text-gray-600"}>{label}</dt>
      <dd className={`tabular-nums ${strong ? "text-sm font-bold text-gray-900" : "text-gray-800"}`}>{value}</dd>
    </div>
  );
}

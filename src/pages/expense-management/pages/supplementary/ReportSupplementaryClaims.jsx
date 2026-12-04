import React, { useState } from "react";
import { Link } from "react-router-dom";
import { FilePlus2, History } from "lucide-react";
import Button from "@/components/Button/Button";
import ConfirmationModal from "@/components/confirmation_modal/ConfirmationModal";
import { showStatusToast } from "@/components/toastfy/toast";
import { SUPP_STATUS, SUPP_STATUS_LABEL, errorMessage, supplementaryClaimService } from "@/pages/expense-management/api/supplementaryClaimApi";
import { claimActions } from "./supplementaryClaimActions";

const fmt = (v, cur) => `${cur || ""} ${(Number(v) || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`.trim();

const TONE = {
  [SUPP_STATUS.DRAFT]: "bg-slate-100 text-slate-700",
  [SUPP_STATUS.CLARIFICATION_REQUIRED]: "bg-orange-50 text-orange-700",
  [SUPP_STATUS.MANAGER_REJECTED]: "bg-rose-50 text-rose-700",
  [SUPP_STATUS.FINANCE_REJECTED]: "bg-rose-50 text-rose-700",
  [SUPP_STATUS.SETTLED]: "bg-emerald-50 text-emerald-700",
  [SUPP_STATUS.APPROVED]: "bg-emerald-50 text-emerald-700",
  [SUPP_STATUS.PAYMENT_PENDING]: "bg-sky-50 text-sky-700",
};

/**
 * The supplementary claims of one report, shown above its expense table: each claim's status and amount, and the
 * actions the employee can take on it (acknowledge, submit, resubmit, cancel) without leaving the report. Its expenses
 * are listed in the table below with Type "Supplementary".
 */
export default function ReportSupplementaryClaims({ claims = [], onChanged, onAdd, canAdd }) {
  const [busyId, setBusyId] = useState(null);
  const [cancelling, setCancelling] = useState(null);
  const shown = claims.filter((c) => c.status !== SUPP_STATUS.CANCELLED);
  if (shown.length === 0 && !canAdd) return null;

  const run = async (claim, fn, message) => {
    setBusyId(claim.claimId);
    try {
      await fn();
      showStatusToast(message, "success");
      onChanged?.();
    } catch (err) {
      showStatusToast(errorMessage(err, "The action could not be completed."), "error");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="mb-4 space-y-2" data-supplementary-claims>
      {shown.length === 0 && canAdd && (
        <div className="flex flex-col gap-2 rounded-xl border border-dashed border-indigo-200 bg-indigo-50/40 px-4 py-3 text-xs text-indigo-900 sm:flex-row sm:items-center sm:justify-between">
          <span>Missed an expense on this paid report? Add it here as a supplementary expense; it is approved and paid separately.</span>
          <Button variant="outline" size="small" onClick={onAdd} className="shrink-0">
            <FilePlus2 size={14} aria-hidden="true" /> Add Supplementary Expense
          </Button>
        </div>
      )}
      {shown.map((claim) => {
        const a = claimActions(claim, "employee");
        const items = claim.items || [];
        const missingReceipts = items.filter((i) => !(i.receipts || []).length).length;
        const busy = busyId === claim.claimId;
        return (
          <div key={claim.claimId} className="flex flex-col gap-2 rounded-xl border border-violet-100 bg-violet-50/40 px-4 py-3 sm:flex-row sm:items-center sm:justify-between" data-supplementary-claim>
            <div className="min-w-0">
              <p className="flex flex-wrap items-center gap-2 text-sm font-semibold text-[#0a174e]">
                <span className="rounded-md bg-violet-100 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-violet-700">Supplementary</span>
                {claim.claimNumber}
                <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${TONE[claim.status] || "bg-amber-50 text-amber-700"}`}>
                  {SUPP_STATUS_LABEL[claim.status] || claim.status}
                </span>
              </p>
              <p className="mt-0.5 text-xs text-slate-600">
                {items.length} expense{items.length === 1 ? "" : "s"} · {fmt(claim.totalAmount, claim.currencyCode)}
                {Number(claim.advanceOffsetAmount) > 0 && ` · ${fmt(claim.advanceOffsetAmount, claim.currencyCode)} adjusted against advance`}
                {a.canEditItems && missingReceipts > 0 && (
                  <span className="text-amber-700"> · {missingReceipts} without a receipt</span>
                )}
                {a.canEditItems && items.length === 0 && <span className="text-amber-700"> · add an expense to submit</span>}
              </p>
            </div>
            <div className="flex shrink-0 flex-wrap items-center gap-2">
              {a.canAcknowledge && (
                <Button variant="outline" size="small" disabled={busy}
                  onClick={() => run(claim, () => supplementaryClaimService.acknowledge(claim.claimId), "Acknowledged. This does not approve the claim.")}>
                  Acknowledge
                </Button>
              )}
              {claim.status === SUPP_STATUS.DRAFT && (
                <Button variant="primary" size="small" disabled={busy || !a.canSubmit} loading={busy}
                  title={a.canSubmit ? undefined : "Every expense needs a receipt before the claim is submitted."}
                  onClick={() => run(claim, () => supplementaryClaimService.submit(claim.claimId), `${claim.claimNumber} submitted for approval.`)}>
                  Submit claim
                </Button>
              )}
              {claim.status === SUPP_STATUS.CLARIFICATION_REQUIRED && (
                <Button variant="primary" size="small" disabled={busy || !a.canResubmit} loading={busy}
                  onClick={() => run(claim, () => supplementaryClaimService.resubmit(claim.claimId), `${claim.claimNumber} resubmitted.`)}>
                  Resubmit
                </Button>
              )}
              {a.canCancel && (
                <Button variant="outline" size="small" disabled={busy} onClick={() => setCancelling(claim)}>Cancel claim</Button>
              )}
              <Link
                to={`/expense-management/expenses/supplementary/${claim.claimId}`}
                title="Approval history"
                aria-label={`History of ${claim.claimNumber}`}
                className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-[#0A0082] hover:bg-indigo-50"
              >
                <History size={14} aria-hidden="true" /> History
              </Link>
            </div>
          </div>
        );
      })}

      <ConfirmationModal
        isOpen={!!cancelling}
        title="Cancel supplementary claim"
        message={`Cancel ${cancelling?.claimNumber || "this claim"}? Its expenses will no longer be claimed. This cannot be undone.`}
        confirmText="Cancel claim"
        cancelText="Back"
        variant="danger"
        isLoading={busyId === cancelling?.claimId}
        onCancel={() => setCancelling(null)}
        onConfirm={async () => {
          const c = cancelling;
          await run(c, () => supplementaryClaimService.cancel(c.claimId), `${c.claimNumber} cancelled.`);
          setCancelling(null);
        }}
      />
    </div>
  );
}

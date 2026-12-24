import React, { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { CheckCircle2, Eye, MessageSquareWarning, XCircle } from "lucide-react";
import Button from "@/components/Button/Button";
import Modal from "@/components/Modal/modal";
import { showStatusToast } from "@/components/toastfy/toast";
import EmployeeLabel from "./EmployeeLabel";
import RowActionButton, { RowActions } from "./RowActionButton";
import { ApprovalStatusBadge, suppStatusKey } from "./approvalStatus";
import { formatMoney } from "../constants/approvalLabels";
import SplitHint from "@/pages/expense-management/components/common/SplitHint";
import { WithHint } from "./ReportMoneyCells";
import {
  SUPP_STATUS,
  SUPP_STATUS_LABEL,
  errorMessage,
  financeClaimService,
  managerClaimService,
  unwrapList,
} from "@/pages/expense-management/api/supplementaryClaimApi";

const MIN_REASON = 5;

const APPROVED_STATUSES = ["APPROVED", "PAYMENT_PENDING", "SETTLED"];
const REJECTED_STATUSES = ["MANAGER_REJECTED", "FINANCE_REJECTED"];
const num = (v) => Number(v) || 0;

const claimSplit = (c) => {
  const total = num(c.totalAmount);
  const offset = num(c.advanceOffsetAmount);
  return { total, offset, toPay: Math.max(0, Math.round((total - offset) * 100) / 100) };
};

/** Requested column: what the claim asks for (its total). */
export const claimRequestedCell = (c) => (
  <span className="font-semibold tabular-nums text-gray-900">{formatMoney(c.totalAmount, c.currencyCode)}</span>
);

/** Approved column: that amount once approved (claims are approved in full), otherwise where the decision stands. */
export const claimApprovedCell = (c) => {
  const status = String(c.status || "").toUpperCase();
  if (APPROVED_STATUSES.includes(status)) {
    return <span className="font-semibold tabular-nums text-emerald-700">{formatMoney(c.totalAmount, c.currencyCode)}</span>;
  }
  if (REJECTED_STATUSES.includes(status)) return <span className="text-[11px] text-rose-600">Rejected</span>;
  if (status === "CANCELLED") return <span className="text-[11px] text-gray-400">Cancelled</span>;
  return <span className="text-[11px] text-gray-400">Not yet</span>;
};

/**
 * Total column: the whole claim, with the split behind the info icon (set against the advance, paid to you, with AP or
 * still to pay), the same as the expense rows.
 */
export const claimTotalCell = (c) => {
  const { total, offset, toPay } = claimSplit(c);
  const payment = String(c.paymentStatus || "").toUpperCase();
  const parts = [
    offset > 0 && { key: "advance", label: "Covered by cash advance", amount: offset, dot: "advance" },
    payment === "PAID" && toPay > 0 && { key: "paid", label: "Paid by AP", amount: toPay, dot: "paid" },
    payment === "REQUESTED" && toPay > 0 && { key: "ap", label: "With AP", amount: toPay, dot: "due" },
    !["PAID", "REQUESTED"].includes(payment) && toPay > 0 && { key: "due", label: "Still to pay (AP)", amount: toPay, dot: "due" },
  ].filter(Boolean);
  const hint = offset > 0 || payment === "PAID" || payment === "REQUESTED" ? <SplitHint parts={parts} label="Where the money goes" total={total} /> : null;
  return (
    <WithHint hint={hint}>
      <span className="font-semibold tabular-nums text-gray-900">{formatMoney(total, c.currencyCode)}</span>
    </WithHint>
  );
};

/** Says why a review queue could not load. A 403 names the missing permission, so the cause is clear to the user. */
function queueFailureMessage({ err, role }) {
  const status = err?.response?.status;
  if (status === 401) return "Your session has expired. Please log in again.";
  if (status === 403) {
    return role === "finance"
      ? "Supplementary claims waiting for Finance can't be shown: your account does not have the Finance Executive role for them. Ask your administrator."
      : "Supplementary claims waiting for your review can't be shown: your account does not have manager review access for them. Ask your administrator.";
  }
  return errorMessage(err, `Could not load supplementary claims waiting for ${role === "finance" ? "Finance" : "your review"}.`);
}

// Shared by this list and the Approvals page's counts, so both read one cached request per status.
export const SUPP_APPROVALS_KEY = ["supplementary-approvals"];
const OUTCOME_FOR_TAB = { approved: "APPROVE", rejected: "REJECT" };

/**
 * Supplementary rows for one status ("pending", "approved" or "rejected"): the review queues, or the claims this user
 * already decided. Resolves to { rows, failure }; a failed queue is reported, not shown as "nothing to do".
 */
export function supplementaryApprovalsQuery(status, { isManager = false, isFinance = false } = {}) {
  const isPending = status === "pending";
  const outcome = OUTCOME_FOR_TAB[status];
  return {
    queryKey: [...SUPP_APPROVALS_KEY, status, isManager, isFinance],
    enabled: (isPending || Boolean(outcome)) && (isManager || isFinance),
    staleTime: 30_000,
    queryFn: async () => {
      let failure = null;
      // Decided rows remember which role decided them, so View opens the matching review screen.
      const load = (service, role) =>
        (isPending ? service.queue() : service.decided(outcome))
          .then(unwrapList)
          .then((list) => list.map((c) => ({ ...c, decidedAs: isPending ? null : role })))
          .catch((err) => {
            failure = failure || { err, role };
            return [];
          });
      const lists = await Promise.all([
        isManager ? load(managerClaimService, "manager") : [],
        isFinance ? load(financeClaimService, "finance") : [],
      ]);
      // A claim can appear in both lists only if one person is both; keep one row per claim.
      const rows = [...new Map(lists.flat().map((c) => [c.claimId, c])).values()];
      return { rows, failure };
    },
  };
}

/**
 * Supplementary claims waiting for this approver, shown in the same table as expense reports and cash advances.
 * Managers see claims waiting for the manager; Finance sees claims waiting for Finance. The backend decides which
 * claims each user may act on, and every action here calls the same endpoint as the claim's own review screen.
 */
// `rowFilter` (optional): the Approvals page's column filters. Called with { employeeId, employeeName, costCenter, amount, date }.
export default function SupplementaryApprovalsList({
  rowFilter = null,
  activeTab = "pending",
  searchTerm = "",
  isManager = false,
  isFinance = false,
  onRowCount,
  onDecided,
  windowStart = 0,
  windowEnd,
}) {
  const navigate = useNavigate();
  const [pending, setPending] = useState(null); // { claim, decision: "reject" | "clarify" }
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);

  // Pending shows the review queues; approved and rejected show claims this user already decided (view only).
  const isPending = activeTab === "pending";
  const query = useQuery(supplementaryApprovalsQuery(activeTab, { isManager, isFinance }));
  const loading = query.isPending;
  const rows = query.data?.rows || [];
  const loadError = query.data?.failure ? queueFailureMessage(query.data.failure) : "";
  const refresh = () => query.refetch();

  const matches = (c) => {
    if (rowFilter && !rowFilter({
      employeeId: c.employeeId, employeeName: c.employeeName, costCenter: c.costCenterName,
      amount: c.totalAmount, date: c.submittedAt || c.createdAt, status: suppStatusKey(c.status),
    })) return false;
    if (!searchTerm) return true;
    const q = searchTerm.toLowerCase();
    return [c.claimNumber, c.employeeId, c.reportNumber].some((v) => String(v || "").toLowerCase().includes(q));
  };
  const filtered = rows.filter(matches);

  useEffect(() => {
    if (!loading && onRowCount) onRowCount(filtered.length);
  }, [loading, filtered.length, onRowCount]);

  const visible = windowEnd === undefined ? filtered : filtered.slice(windowStart, windowEnd);

  const reviewFor = (claim) =>
    claim.status === SUPP_STATUS.PENDING_FINANCE
      ? financeClaimService
      : managerClaimService;

  const approve = async (claim) => {
    setBusy(true);
    try {
      await reviewFor(claim).approve(claim.claimId);
      showStatusToast(`Approved ${claim.claimNumber}.`, "success");
      refresh();
      onDecided?.();
    } catch (err) {
      showStatusToast(errorMessage(err, "Could not approve this claim."), "error");
    } finally {
      setBusy(false);
    }
  };

  const submitReason = async () => {
    if (!pending) return;
    if (reason.trim().length < MIN_REASON) {
      showStatusToast(`Give a reason (at least ${MIN_REASON} characters).`, "error");
      return;
    }
    setBusy(true);
    try {
      const service = reviewFor(pending.claim);
      if (pending.decision === "reject") await service.reject(pending.claim.claimId, reason.trim());
      else await service.clarify(pending.claim.claimId, reason.trim());
      showStatusToast(pending.decision === "reject" ? "Claim rejected." : "Clarification requested.", "success");
      setPending(null);
      setReason("");
      refresh();
      onDecided?.();
    } catch (err) {
      showStatusToast(errorMessage(err, "Could not record the decision."), "error");
    } finally {
      setBusy(false);
    }
  };

  const openClaim = (claim) => {
    const asFinance = claim.decidedAs ? claim.decidedAs === "finance" : claim.status === SUPP_STATUS.PENDING_FINANCE;
    const base = asFinance
      ? "/expense-management/finance/supplementary-claims"
      : "/expense-management/manager/supplementary-claims";
    navigate(`${base}/${claim.claimId}`);
  };

  if (loading) return null;

  return (
    <>
      <tbody className="divide-y divide-gray-100">
        {loadError && (
          <tr>
            <td colSpan={9} role="alert" className="bg-amber-50 px-4 py-3 text-sm text-amber-900">
              {loadError}
            </td>
          </tr>
        )}
        {visible.map((c) => (
          <tr key={c.claimId} className="transition hover:bg-gray-50/80">
            <td className="px-2.5 py-1.5 text-left">
              <span className="inline-flex items-center whitespace-nowrap rounded-full bg-violet-100 px-2 py-0.5 text-[11px] font-semibold text-violet-800">
                Supplementary
              </span>
            </td>
            <td className="px-2.5 py-1.5 text-left text-xs font-medium text-gray-900 whitespace-nowrap">
              <EmployeeLabel employeeId={c.employeeId} />
            </td>
            <td className="px-2.5 py-1.5 text-left max-w-[220px]">
              <p className="font-semibold text-gray-900 truncate text-xs">{c.reportNumber ? `For ${c.reportNumber}` : "Supplementary claim"}</p>
              <p className="text-[11px] text-gray-500 truncate mt-0.5">{c.lateReasonText || c.creationReason || "Missed expenses"}</p>
            </td>
            <td className="px-2.5 py-1.5 text-left text-xs text-gray-600 truncate" title="Cost center of the original report">
              {c.costCenterName || "—"}
            </td>
            <td className="px-2.5 py-1.5 text-left whitespace-nowrap">
              <ApprovalStatusBadge statusKey={suppStatusKey(c.status)} />
            </td>
            <td className="px-2.5 py-1.5 text-right whitespace-nowrap text-xs" data-supp-requested>
              {claimRequestedCell(c)}
            </td>
            <td className="px-2.5 py-1.5 text-right whitespace-nowrap text-xs" data-supp-approved>
              {claimApprovedCell(c)}
            </td>
            <td className="px-2.5 py-1.5 text-right whitespace-nowrap text-xs" data-supp-total>
              {claimTotalCell(c)}
            </td>
            <td className="px-2.5 py-1.5 text-right whitespace-nowrap">
              <RowActions>
                <RowActionButton tone="view" icon={Eye} label={`View ${c.claimNumber}`} title="View the claim" onClick={() => openClaim(c)} />
                {/* The same four icons on every row; once decided they stay, greyed out, like the other approval rows. */}
                {/* Each decision opens the claim first: it is checked there and decided with the buttons at its bottom. */}
                <RowActionButton tone="approve" icon={CheckCircle2} label={`Approve ${c.claimNumber}`} title={isPending ? "Open the claim to check and approve it" : "Already decided"}
                  disabled={!isPending || busy} onClick={() => openClaim(c)} />
                <RowActionButton tone="clarify" icon={MessageSquareWarning} label={`Ask for clarification on ${c.claimNumber}`} title={isPending ? "Open the claim to ask for clarification" : "Already decided"}
                  disabled={!isPending || busy} onClick={() => openClaim(c)} />
                <RowActionButton tone="reject" icon={XCircle} label={`Reject ${c.claimNumber}`} title={isPending ? "Open the claim to check and reject it" : "Already decided"}
                  disabled={!isPending || busy} onClick={() => openClaim(c)} />
              </RowActions>
            </td>
          </tr>
        ))}
      </tbody>

      <Modal
        isOpen={!!pending}
        onClose={() => !busy && setPending(null)}
        title={pending?.decision === "reject" ? "Reject supplementary claim" : "Ask for clarification"}
        subtitle={pending ? `${pending.claim.claimNumber} · ${pending.claim.employeeId}` : ""}
        size="md"
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setPending(null)} disabled={busy}>Cancel</Button>
            <Button variant={pending?.decision === "reject" ? "danger" : "primary"} onClick={submitReason} loading={busy}>
              {pending?.decision === "reject" ? "Reject claim" : "Send request"}
            </Button>
          </div>
        }
      >
        <textarea
          rows={4}
          maxLength={2000}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="Give the reason (at least 5 characters)"
          className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
        />
      </Modal>
    </>
  );
}

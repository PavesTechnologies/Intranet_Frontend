import React, { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, CreditCard, Eye, MessageSquareWarning, XCircle } from "lucide-react";
import Button from "@/components/Button/Button";
import Modal from "@/components/Modal/modal";
import FormTextArea from "@/components/forms/FormTextArea";
import { showStatusToast } from "@/components/toastfy/toast";
import { cardRequestOutcome, corporateCardApi, errorMessage, formatCardDate, formatCardMoney, MANAGER_CARD_HISTORY_KEY, MANAGER_CARD_REQUESTS_KEY, managerCardHistoryQuery, managerCardRequestsQuery } from "@/pages/expense-management/api/corporateCardApi";
import { cashAdvanceApprovalsQuery, tabToCashStatus } from "@/pages/expense-management/approval-engine/components/CashAdvanceApprovalsList";
import RowActionButton, { RowActions } from "./RowActionButton";
import { ApprovalStatusBadge, cardRequestStatus } from "./approvalStatus";
import { CARD_REQUEST_KIND_LABELS, cardTripDates } from "./CardRequestDetailsModal";

const EMPTY = [];

const KIND_LABELS = CARD_REQUEST_KIND_LABELS;

// A card request waits for the reporting manager until they decide, so every row here is "Pending manager".
const STATUS_KEY = "PENDING_MANAGER";

const tripDates = cardTripDates;

/** "Needed by 17 Dec 2026 · Expenses by 09 Jan 2027", or null when neither date was given. */
const keyDates = (r) =>
  [r.neededByDate && `Needed by ${formatCardDate(r.neededByDate)}`, r.settlementDueDate && `Expenses by ${formatCardDate(r.settlementDueDate)}`]
    .filter(Boolean)
    .join(" · ") || null;

/**
 * Company card requests from the caller's direct reports, waiting for the caller as their reporting manager, as rows of
 * the My Approvals table (a <tbody> with the table's nine columns). Approving sends the request to Finance (who choose
 * and assign a card); rejecting needs a reason, which the employee sees. Opened from the manager's notification with
 * ?cardRequests=1, which scrolls the rows into view.
 *
 * advanceOutcomes names the cash advance lists the table shows ("pending", "approved", "rejected"). A card asked for
 * with an advance in one of them is left out here: that advance's row shows it and decides it, so the same trip is not
 * listed twice. A card whose advance is not in the table stays here, so nothing waiting is hidden.
 *
 * Like the other lists in the table it reports its row count (onRowCount) and renders only the slice of rows the
 * page's pager gives it (windowStart / windowEnd), filtered by the page's search and column filters.
 */
export default function CardRequestApprovals({
  outcome = "pending",
  reloadKey,
  advanceOutcomes = [],
  searchTerm = "",
  rowFilter = null,
  onRowCount,
  onDecided,
  windowStart = 0,
  windowEnd,
}) {
  const queryClient = useQueryClient();
  const [busyId, setBusyId] = useState(null);
  const navigate = useNavigate();
  const [rejecting, setRejecting] = useState(null);
  const [reason, setReason] = useState("");
  const [reasonError, setReasonError] = useState("");
  const [searchParams] = useSearchParams();
  const bodyRef = useRef(null);
  const focusRequested = searchParams.get("cardRequests") === "1";

  // Pending: the requests waiting for this manager (they decide here). Approved / Rejected: the decided ones from the
  // history, which keeps them listed after Finance assigns the card or declines.
  const isPendingView = outcome === "pending";
  const pendingQuery = useQuery({ ...managerCardRequestsQuery, enabled: isPendingView });
  const historyQuery = useQuery({ ...managerCardHistoryQuery, enabled: !isPendingView });
  const allRequests = useMemo(
    () => (isPendingView
      ? pendingQuery.data || EMPTY
      : (historyQuery.data || EMPTY).filter((r) => cardRequestOutcome(r.stage) === outcome)),
    [isPendingView, outcome, pendingQuery.data, historyQuery.data]
  );
  const requestsLoading = isPendingView ? pendingQuery.isPending : historyQuery.isPending;
  // The same queries the cash advance lists use, so this costs no extra request. Only the pending view moves a card
  // asked for with an advance onto that advance's row (it is decided there).
  const advanceLists = useQueries({
    queries: (isPendingView ? advanceOutcomes : []).map((o) => cashAdvanceApprovalsQuery(tabToCashStatus(o))),
  });
  const load = () => {
    queryClient.invalidateQueries({ queryKey: MANAGER_CARD_REQUESTS_KEY });
    queryClient.invalidateQueries({ queryKey: MANAGER_CARD_HISTORY_KEY });
  };

  const isFirstLoad = useRef(true);
  useEffect(() => {
    if (isFirstLoad.current) {
      isFirstLoad.current = false;
      return;
    }
    queryClient.invalidateQueries({ queryKey: MANAGER_CARD_REQUESTS_KEY });
    queryClient.invalidateQueries({ queryKey: MANAGER_CARD_HISTORY_KEY });
  }, [reloadKey, queryClient]);

  const advanceIdsKey = advanceLists
    .flatMap((q) => (q.data?.list || []).map((adv) => String(adv.advanceId || adv.id)))
    .sort()
    .join(",");
  const requests = useMemo(() => {
    if (!advanceIdsKey) return allRequests;
    const onAdvanceRows = new Set(advanceIdsKey.split(","));
    return allRequests.filter((r) => !(r.kind === "CASH_ADVANCE" && r.tripId && onAdvanceRows.has(String(r.tripId))));
  }, [allRequests, advanceIdsKey]);

  const filtered = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return requests.filter((r) => {
      if (rowFilter && !rowFilter({
        employeeId: r.employeeId, employeeName: r.employeeName, costCenter: "",
        amount: r.amountNeeded, date: r.requestedAt, status: isPendingView ? STATUS_KEY : cardRequestStatus(r).key,
      })) return false;
      if (!q) return true;
      return [r.title, r.employeeName, r.employeeId, r.note, r.assignedCard, "corporate card", "company card"]
        .some((v) => String(v || "").toLowerCase().includes(q));
    });
  }, [requests, searchTerm, rowFilter, isPendingView]);

  // Until the table's advance lists have loaded we cannot tell which cards belong on their rows; showing them here first
  // would list them and then move them onto the advance rows. A list that failed does not hold the rows back (its cards
  // stay here, so nothing waiting is hidden).
  const advancesLoading = advanceLists.some((q) => q.data === undefined && !q.isError);
  const ready = !requestsLoading && !advancesLoading;

  useEffect(() => {
    if (ready && onRowCount) onRowCount(filtered.length);
  }, [ready, filtered.length, onRowCount]);

  const visible = windowEnd === undefined ? filtered : filtered.slice(windowStart, windowEnd);

  useEffect(() => {
    if (focusRequested && isPendingView && ready && visible.length > 0) {
      bodyRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }, [focusRequested, ready, visible.length]);

  if (!ready || visible.length === 0) return null;

  const decided = () => {
    load();
    onDecided?.();
  };

  const approve = async (r) => {
    try {
      setBusyId(r.requestId);
      await corporateCardApi.approveRequest(r.requestId);
      showStatusToast(`Approved. Finance has been asked to assign a card to ${r.employeeName}.`, "success");
      decided();
    } catch (err) {
      showStatusToast(errorMessage(err, "Could not approve the request."), "error", 8000);
      load();
    } finally {
      setBusyId(null);
    }
  };

  const startReject = (r) => {
    setRejecting(r);
    setReason("");
    setReasonError("");
  };

  const reject = async (ev) => {
    ev.preventDefault();
    if (!reason.trim()) {
      setReasonError("Say why, so the employee knows what to do next.");
      return;
    }
    try {
      setBusyId(rejecting.requestId);
      await corporateCardApi.rejectRequest(rejecting.requestId, reason.trim());
      showStatusToast(`Request rejected. ${rejecting.employeeName} has been told why.`, "success");
      setRejecting(null);
      setReason("");
      decided();
    } catch (err) {
      showStatusToast(errorMessage(err, "Could not reject the request."), "error", 8000);
    } finally {
      setBusyId(null);
    }
  };

  const amount = (r) => (r.amountNeeded != null ? formatCardMoney(r.amountNeeded) : <span className="text-gray-400">—</span>);

  return (
    <>
      <tbody ref={bodyRef} className="divide-y divide-gray-100" data-card-requests>
        {visible.map((r) => {
          const dates = tripDates(r);
          const due = keyDates(r);
          const sub = [KIND_LABELS[r.kind] || "Trip", dates].filter(Boolean).join(" · ");
          const status = isPendingView ? { key: STATUS_KEY, detail: null } : cardRequestStatus(r);
          return (
            <tr key={`${outcome}-${r.requestId}`} className="transition hover:bg-gray-50/80" data-card-request={r.requestId}>
              <td className="px-2.5 py-1.5 text-left">
                <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-indigo-100 px-2 py-0.5 text-[11px] font-semibold text-indigo-800">
                  <CreditCard size={11} aria-hidden="true" /> Corporate card
                </span>
              </td>
              <td className="px-2.5 py-1.5 text-left text-xs font-medium text-gray-900 truncate" title={r.employeeId}>
                {r.employeeName || r.employeeId}
              </td>
              <td className="px-2.5 py-1.5 text-left">
                <p className="truncate text-xs font-semibold text-gray-900" title={r.title}>{r.title || "Corporate card"}</p>
                <p className="mt-0.5 truncate text-[11px] text-gray-500" title={sub}>{sub}</p>
                {due && <p className="truncate text-[11px] text-gray-500" title={due}>{due}</p>}
              </td>
              <td className="px-2.5 py-1.5 text-left text-xs text-gray-400">—</td>
              <td className="px-2.5 py-1.5 text-left whitespace-nowrap">
                {/* Status only: the card given is shown on the request's View page. */}
                <ApprovalStatusBadge statusKey={status.key} />
              </td>
              <td className="px-2.5 py-1.5 text-right whitespace-nowrap text-xs font-semibold text-gray-900" title="Amount needed on the card">
                {amount(r)}
              </td>
              <td className="px-2.5 py-1.5 text-right whitespace-nowrap text-xs text-gray-400">
                {r.stage === "CARD_ASSIGNED" ? <span className="text-emerald-700" title={r.assignedCard || "Card assigned"}>Card given</span> : "Not yet"}
              </td>
              <td className="px-2.5 py-1.5 text-right whitespace-nowrap text-xs font-semibold text-gray-900">{amount(r)}</td>
              <td className="px-2.5 py-1.5 text-right whitespace-nowrap">
                <RowActions>
                  <RowActionButton tone="view" icon={Eye} label={`View card request from ${r.employeeName}`} title="Open the request" onClick={() => navigate(`/expense-management/approvals/corporate-card/${r.requestId}`)} />
                  <RowActionButton tone="approve" icon={CheckCircle2} label={`Approve card request from ${r.employeeName}`} title={isPendingView ? "Open the request to check and approve it" : "Already decided"}
                    disabled={!isPendingView || busyId !== null} onClick={() => navigate(`/expense-management/approvals/corporate-card/${r.requestId}`)} />
                  <RowActionButton tone="clarify" icon={MessageSquareWarning} label="Ask for clarification" title="Not available for card requests: reject with a reason instead"
                    disabled onClick={() => {}} />
                  <RowActionButton tone="reject" icon={XCircle} label={`Reject card request from ${r.employeeName}`} title={isPendingView ? "Open the request to check and reject it" : "Already decided"}
                    disabled={!isPendingView || busyId !== null} onClick={() => navigate(`/expense-management/approvals/corporate-card/${r.requestId}`)} />
                </RowActions>
              </td>
            </tr>
          );
        })}
      </tbody>

      {rejecting && (
        <Modal
          isOpen
          onClose={() => busyId === null && setRejecting(null)}
          title="Reject company card request"
          subtitle={`${rejecting.employeeName} · ${rejecting.title}`}
          size="md"
          fullScreenMobile
          closeOnBackdrop={false}
          footer={
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button type="button" variant="outline" onClick={() => setRejecting(null)} disabled={busyId !== null} className="w-full sm:w-auto">Cancel</Button>
              <Button type="submit" form="reject-card-request-form" variant="primary" loading={busyId !== null} loadingText="Rejecting..." disabled={busyId !== null} className="w-full sm:w-auto">
                Reject request
              </Button>
            </div>
          }
        >
          <form id="reject-card-request-form" onSubmit={reject} className="space-y-3 py-2 text-sm text-gray-600">
            <p>The request will not go to Finance. {rejecting.employeeName} will see your reason and can ask again.</p>
            <FormTextArea
              label="Reason"
              name="reason"
              value={reason}
              onChange={(e) => { setReason(e.target.value); setReasonError(""); }}
              maxLength={500}
              requiredMark
              error={reasonError}
              disabled={busyId !== null}
              placeholder="e.g. Trip dates are not confirmed yet"
            />
          </form>
        </Modal>
      )}
    </>
  );
}

import React, { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, CreditCard, XCircle } from "lucide-react";
import Button from "@/components/Button/Button";
import Modal from "@/components/Modal/modal";
import FormTextArea from "@/components/forms/FormTextArea";
import { showStatusToast } from "@/components/toastfy/toast";
import { corporateCardApi, errorMessage, formatCardDate, formatCardMoney, MANAGER_CARD_REQUESTS_KEY, managerCardRequestsQuery } from "@/pages/expense-management/api/corporateCardApi";
import { cashAdvanceApprovalsQuery, tabToCashStatus } from "@/pages/expense-management/approval-engine/components/CashAdvanceApprovalsList";

const EMPTY = [];

const KIND_LABELS = { UPCOMING_TRIP: "Upcoming trip", CASH_ADVANCE: "Cash advance", EXPENSE_REPORT: "Expense report" };

/**
 * Company card requests from the caller's direct reports, waiting for the caller as their reporting manager.
 * Approving sends the request to Finance (who choose and assign a card); rejecting needs a reason, which the
 * employee sees. Renders nothing when there is nothing waiting (or the caller manages nobody).
 * Opened from the manager's notification with ?cardRequests=1, which scrolls it into view.
 *
 * advanceOutcomes names the cash advance lists the table below shows ("pending", "approved", "rejected"). A card asked
 * for with an advance in one of them is left out here: that row shows it and decides it (with the advance while the
 * advance waits for the manager, otherwise on its own), so the same trip is not listed twice. A card whose advance is
 * not in the table stays here, so nothing waiting is hidden.
 */
export default function CardRequestApprovals({ reloadKey, advanceOutcomes = [] }) {
  const queryClient = useQueryClient();
  const [busyId, setBusyId] = useState(null);
  const [rejecting, setRejecting] = useState(null);
  const [reason, setReason] = useState("");
  const [reasonError, setReasonError] = useState("");
  const [searchParams] = useSearchParams();
  const sectionRef = useRef(null);
  const focusRequested = searchParams.get("cardRequests") === "1";

  const { data: allRequests = EMPTY } = useQuery(managerCardRequestsQuery);
  // The same queries the cash advance lists use, so this costs no extra request.
  const advanceLists = useQueries({
    queries: advanceOutcomes.map((outcome) => cashAdvanceApprovalsQuery(tabToCashStatus(outcome))),
  });
  const load = () => queryClient.invalidateQueries({ queryKey: MANAGER_CARD_REQUESTS_KEY });

  const isFirstLoad = useRef(true);
  useEffect(() => {
    if (isFirstLoad.current) {
      isFirstLoad.current = false;
      return;
    }
    queryClient.invalidateQueries({ queryKey: MANAGER_CARD_REQUESTS_KEY });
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

  useEffect(() => {
    if (focusRequested && requests.length > 0) {
      sectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, [focusRequested, requests.length]);

  // Until the table's advance lists have loaded we cannot tell which cards belong on its rows; showing them here
  // first would list them in this panel and then move them into the table. A list that failed does not hold the
  // panel back (its cards stay here, so nothing waiting is hidden).
  const advancesLoading = advanceLists.some((q) => q.data === undefined && !q.isError);
  if (advancesLoading || requests.length === 0) return null;

  const approve = async (r) => {
    try {
      setBusyId(r.requestId);
      await corporateCardApi.approveRequest(r.requestId);
      showStatusToast(`Approved. Finance has been asked to assign a card to ${r.employeeName}.`, "success");
      load();
    } catch (err) {
      showStatusToast(errorMessage(err, "Could not approve the request."), "error", 8000);
      load();
    } finally {
      setBusyId(null);
    }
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
      load();
    } catch (err) {
      showStatusToast(errorMessage(err, "Could not reject the request."), "error", 8000);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <section ref={sectionRef} className="overflow-hidden rounded-2xl border border-slate-100 bg-white shadow-sm" data-card-requests>
      <div className="flex items-center gap-3 border-b border-slate-100 px-4 py-3 sm:px-5">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-indigo-50 text-indigo-700">
          <CreditCard size={18} aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <h2 className="text-sm font-bold text-[#0a174e]">
            Company card requests <span className="ml-1 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-700 ring-1 ring-inset ring-amber-600/20">{requests.length} waiting</span>
          </h2>
          <p className="text-xs text-slate-500">Approve to send the request to Finance, who will assign a card. Reject with a reason to send it back.</p>
        </div>
      </div>

      <ul className="divide-y divide-slate-100">
        {requests.map((r) => (
          <li key={r.requestId} className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5">
            <div className="min-w-0 space-y-0.5">
              <p className="truncate text-sm font-semibold text-gray-900" title={r.title}>
                {r.employeeName} <span className="font-normal text-gray-500">·</span> {r.title}
              </p>
              <p className="text-xs text-gray-500">
                {KIND_LABELS[r.kind] || "Trip"}
                {(r.startDate || r.endDate) && <> · {formatCardDate(r.startDate)} – {formatCardDate(r.endDate)}</>}
                {r.requestedAt && <> · asked {formatCardDate(r.requestedAt.slice(0, 10))}</>}
              </p>
              {r.amountNeeded != null && (
                <p className="text-xs font-medium text-gray-800">Needed on card: {formatCardMoney(r.amountNeeded)}</p>
              )}
              {r.note && <p className="truncate text-xs text-gray-600" title={r.note}>Note: {r.note}</p>}
            </div>
            <div className="flex shrink-0 gap-2">
              <Button
                type="button"
                variant="outline"
                size="small"
                disabled={busyId !== null}
                onClick={() => { setRejecting(r); setReason(""); setReasonError(""); }}
                className="flex-1 sm:flex-none"
              >
                <XCircle size={14} className="mr-1.5 text-rose-600" aria-hidden="true" /> Reject
              </Button>
              <Button
                type="button"
                variant="primary"
                size="small"
                loading={busyId === r.requestId && !rejecting}
                loadingText="Approving..."
                disabled={busyId !== null}
                onClick={() => approve(r)}
                className="flex-1 sm:flex-none"
              >
                <CheckCircle2 size={14} className="mr-1.5" aria-hidden="true" /> Approve
              </Button>
            </div>
          </li>
        ))}
      </ul>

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
    </section>
  );
}

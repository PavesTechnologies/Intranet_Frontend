import React, { Fragment, useState } from "react";
import { ChevronDown, ChevronRight, CreditCard } from "lucide-react";
import Button from "@/components/Button/Button";
import ConfirmationModal from "@/components/confirmation_modal/ConfirmationModal";
import { showStatusToast } from "@/components/toastfy/toast";
import { cardRequestApi, errorMessage } from "@/pages/expense-management/api/corporateCardApi";
import { CardRequestBreakdown, CardRequestStatusChip, intranetThead, Money, td, th, tripRange, zebra } from "./CardRequestBits";

/**
 * The employee's own company card requests (CCR-YYYY-NNNN), from GET /xms/employee/card-requests: status, approved
 * limit, spend, overspend and what Finance has recovered. A request still waiting for approval can be withdrawn.
 * {@code requests} is loaded by the parent (it also shows the count on its tab); {@code onChanged} reloads it.
 */
export default function MyCardRequests({ requests = [], loading = false, error = "", onChanged, onRequestCard }) {
  const [open, setOpen] = useState(() => new Set());
  const [withdrawing, setWithdrawing] = useState(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);

  const toggle = (id) =>
    setOpen((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const withdraw = async () => {
    if (!withdrawing) return;
    setBusy(true);
    try {
      await cardRequestApi.cancel(withdrawing.requestId, reason.trim());
      showStatusToast(`Card request ${withdrawing.requestNumber || ""} withdrawn.`, "success");
      setWithdrawing(null);
      setReason("");
      onChanged?.();
    } catch (err) {
      showStatusToast(errorMessage(err, "Could not withdraw the card request."), "error", { autoClose: 8000 });
    } finally {
      setBusy(false);
    }
  };

  if (loading && requests.length === 0) {
    return <p className="py-6 text-center text-sm text-gray-500">Loading your card requests…</p>;
  }
  if (error && requests.length === 0) {
    return <p className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">{error}</p>;
  }
  if (requests.length === 0) {
    return (
      <div className="flex flex-col items-center rounded-xl border border-dashed border-gray-300 bg-gray-50/60 px-4 py-8 text-center">
        <CreditCard className="mb-2 h-9 w-9 text-gray-300" aria-hidden="true" />
        <p className="max-w-md text-sm text-gray-600">
          You have no company card requests. Going on a business trip? Use <b>Request a card</b>.
        </p>
        {onRequestCard && (
          <Button type="button" variant="outline" size="small" onClick={onRequestCard} className="mt-3">
            Request a card
          </Button>
        )}
      </div>
    );
  }

  return (
    <>
      <div className="overflow-x-auto rounded-lg border border-gray-200" data-my-card-requests>
        <table className="w-full text-left text-xs text-gray-700">
          <thead className={intranetThead}>
            <tr>
              <th className="w-8 px-2 py-2" aria-label="Expand" />
              <th className={th}>Request</th>
              <th className={th}>Trip dates</th>
              <th className={th}>Status</th>
              <th className={`${th} text-right`}>Approved limit</th>
              <th className={`${th} text-right`}>Spent</th>
              <th className={`${th} text-right`}>Overspend</th>
              <th className={`${th} text-right`}>Recovered</th>
              <th className={`${th} text-right`}>Outstanding</th>
              <th className={`${th} text-right`}>Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {requests.map((r, i) => {
              const expanded = open.has(r.requestId);
              const cur = r.currencyCode || "INR";
              return (
                <Fragment key={r.requestId}>
                  <tr className={`${zebra(i)} hover:bg-indigo-50/40`}>
                    <td className="px-2 py-2 align-top">
                      <button
                        type="button"
                        onClick={() => toggle(r.requestId)}
                        aria-expanded={expanded}
                        aria-label={`${expanded ? "Hide" : "Show"} details of ${r.requestNumber || "request"}`}
                        className="rounded p-0.5 text-gray-500 hover:bg-gray-100 hover:text-gray-800"
                      >
                        {expanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                      </button>
                    </td>
                    <td className={td}>
                      <p className="font-mono text-[11px] font-semibold text-[#0A0082]">{r.requestNumber || "—"}</p>
                      <p className="max-w-[260px] truncate text-gray-800" title={r.purpose}>{r.purpose || "—"}</p>
                    </td>
                    <td className={`${td} whitespace-nowrap`}>{tripRange(r)}</td>
                    <td className={td}>
                      <CardRequestStatusChip status={r.status} stage={r.stage} />
                      {r.cardWithEmployee && <p className="mt-0.5 text-[10px] text-amber-700">Card with you</p>}
                    </td>
                    <td className={`${td} text-right`}>
                      <Money value={r.approvedLimit ?? null} currency={cur} />
                      {r.approvedLimit == null && r.amountRequested != null && (
                        <p className="text-[10px] text-gray-400">asked <Money value={r.amountRequested} currency={cur} muted /></p>
                      )}
                    </td>
                    <td className={`${td} text-right`}><Money value={r.spent} currency={cur} /></td>
                    <td className={`${td} text-right`}><Money value={r.overspend} currency={cur} warn /></td>
                    <td className={`${td} text-right`}><Money value={r.recovered} currency={cur} /></td>
                    <td className={`${td} text-right`}><Money value={r.outstanding} currency={cur} warn /></td>
                    <td className={`${td} text-right`}>
                      {r.status === "REQUESTED" ? (
                        <Button type="button" variant="outline" size="small" onClick={() => { setReason(""); setWithdrawing(r); }}>
                          Withdraw
                        </Button>
                      ) : (
                        <span className="text-gray-400">—</span>
                      )}
                    </td>
                  </tr>
                  {expanded && (
                    <tr className="bg-indigo-50/30">
                      <td />
                      <td colSpan={9} className="px-2.5 py-3">
                        <CardRequestBreakdown request={r} />
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>

      <ConfirmationModal
        isOpen={!!withdrawing}
        title="Withdraw card request?"
        message={`${withdrawing?.requestNumber || "This request"} will be withdrawn and no card will be issued for it.`}
        confirmText="Withdraw request"
        cancelText="Keep it"
        onConfirm={withdraw}
        onCancel={() => setWithdrawing(null)}
        isLoading={busy}
      >
        <label htmlFor="withdraw-reason" className="block text-xs font-medium text-gray-700">
          Reason <span className="font-normal text-gray-400">(Optional)</span>
        </label>
        <textarea
          id="withdraw-reason"
          rows={2}
          maxLength={500}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          className="mt-1 w-full rounded-md border border-gray-300 p-2 text-sm focus:border-[#0A0082] focus:outline-none"
        />
      </ConfirmationModal>
    </>
  );
}

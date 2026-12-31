import React, { useState } from "react";
import { CheckCircle2, ListChecks, Undo2 } from "lucide-react";
import Button from "@/components/Button/Button";
import Modal from "@/components/Modal/modal";
import FormTextArea from "@/components/forms/FormTextArea";
import { showStatusToast } from "@/components/toastfy/toast";
import { approvalWorkflowApi } from "@/pages/expense-management/approval-engine/api/approvalWorkflowApi";
import { errorMessage, formatCardDate, formatCardMoney } from "@/pages/expense-management/api/corporateCardApi";
import { IN_REVIEW_REPORTS, VERIFIED_REPORTS } from "../cardRequestFigures";

const human = (s) => (s ? String(s).replace(/_/g, " ").toLowerCase().replace(/^\w/, (c) => c.toUpperCase()) : "—");

/** Colour of a line's state: verified, sent back, in review, or not submitted yet. */
function lineState(l) {
  const line = String(l.lineStatus || "").toUpperCase();
  const report = String(l.reportStatus || "").toUpperCase();
  if (line === "APPROVED" || VERIFIED_REPORTS.includes(report)) return { text: "Approved", cls: "bg-emerald-50 text-emerald-700 ring-emerald-600/20" };
  if (line === "NEEDS_CORRECTION" || line === "REJECTED" || report === "AWAITING_CORRECTION" || report === "QUERY_RAISED")
    return { text: line === "REJECTED" ? "Rejected" : "Sent back", cls: "bg-rose-50 text-rose-700 ring-rose-600/20" };
  if (report === "REJECTED" || report === "CANCELLED") return { text: human(report), cls: "bg-gray-100 text-gray-600 ring-gray-500/20" };
  if (IN_REVIEW_REPORTS.includes(report)) return { text: "Pending approval", cls: "bg-amber-50 text-amber-700 ring-amber-600/30" };
  return { text: "Draft", cls: "bg-gray-100 text-gray-600 ring-gray-500/20" };
}

/** A line the report's approver can still decide: its report waits for approval and the line itself is not decided. */
const isOpenForReview = (l) =>
  String(l.reportStatus || "").toUpperCase() === "PENDING_APPROVAL" &&
  !["APPROVED", "NEEDS_CORRECTION", "REJECTED"].includes(String(l.lineStatus || "").toUpperCase());

/**
 * Every expense charged on the card Finance assigned for this request, with a per-line Approve / Send back like the
 * expense report review. The decision goes through the report's approval workflow, so only the report's current
 * approver can act: the server refuses anyone else and its reason is shown.
 */
export default function CardLineItems({ details, figures, canReview, onChanged }) {
  const [busy, setBusy] = useState(null);
  const [sendingBack, setSendingBack] = useState(null);
  const [comment, setComment] = useState("");
  const [commentError, setCommentError] = useState("");
  const lines = figures.lines;
  const currency = figures.currency;

  const review = async (line, decision, note) => {
    try {
      setBusy(line.lineItemId);
      await approvalWorkflowApi.reviewLineItem(line.reportId, line.lineItemId, decision, note || null);
      showStatusToast(decision === "APPROVED" ? "Line item approved." : "Line item sent back to the employee.", "success");
      setSendingBack(null);
      onChanged?.();
    } catch (err) {
      showStatusToast(errorMessage(err, "Could not record your decision on this line."), "error", 8000);
    } finally {
      setBusy(null);
    }
  };

  const submitSendBack = (ev) => {
    ev.preventDefault();
    if (!comment.trim()) {
      setCommentError("Say what needs fixing; the employee will see it.");
      return;
    }
    review(sendingBack, "NEEDS_CORRECTION", comment.trim());
  };

  return (
    <section className="rounded-xl border border-gray-200 bg-white shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 px-4 py-3">
        <div>
          <h3 className="flex items-center gap-2 text-sm font-bold text-[#0a174e]">
            <ListChecks size={16} className="text-[#0A0082]" /> Card line items
          </h3>
          <p className="mt-0.5 text-[11px] text-gray-500">
            Every expense paid with this card. Each line is approved or sent back on its own, as in expense report review.
          </p>
        </div>
        {figures.assigned && (
          <span className="text-xs font-semibold text-gray-700">
            {lines.length} line{lines.length === 1 ? "" : "s"} · {formatCardMoney(figures.used, currency)}
          </span>
        )}
      </div>

      {!figures.assigned ? (
        <p className="px-4 py-6 text-center text-xs text-gray-500">
          Line items appear here once Finance assigns a card and the employee charges expenses to it.
        </p>
      ) : lines.length === 0 ? (
        <p className="px-4 py-6 text-center text-xs text-gray-500">No expenses have been charged on this card yet.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="min-w-full text-xs">
            <thead className="bg-gray-50 text-left text-[11px] uppercase tracking-wide text-gray-500">
              <tr>
                <th className="px-4 py-2 font-semibold">Date</th>
                <th className="px-4 py-2 font-semibold">Merchant / category</th>
                <th className="px-4 py-2 font-semibold">Report</th>
                <th className="px-4 py-2 text-right font-semibold">Amount</th>
                <th className="px-4 py-2 font-semibold">Status</th>
                {canReview && <th className="px-4 py-2 text-right font-semibold">Action</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {lines.map((l) => {
                const state = lineState(l);
                const open = canReview && isOpenForReview(l);
                const foreign = l.currencyCode && l.currencyCode !== currency;
                return (
                  <tr key={l.lineItemId} className="align-top hover:bg-gray-50/70">
                    <td className="whitespace-nowrap px-4 py-2.5 text-gray-700">{formatCardDate(l.expenseDate)}</td>
                    <td className="px-4 py-2.5">
                      <p className="font-semibold text-gray-900">{l.merchantName || "—"}</p>
                      <p className="text-[11px] text-gray-500">{[l.categoryName, l.description].filter(Boolean).join(" · ") || "—"}</p>
                    </td>
                    <td className="px-4 py-2.5">
                      <p className="font-mono text-[11px] text-[#0A0082]">{l.reportNumber || "—"}</p>
                      <p className="text-[11px] text-gray-500">{human(l.reportStatus)}</p>
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-right">
                      <p className="font-semibold text-gray-900">{formatCardMoney(l.baseAmount ?? l.amount, currency)}</p>
                      {foreign && <p className="text-[11px] text-gray-500">{formatCardMoney(l.amount, l.currencyCode)}</p>}
                    </td>
                    <td className="px-4 py-2.5">
                      <span className={`whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${state.cls}`}>{state.text}</span>
                    </td>
                    {canReview && (
                      <td className="whitespace-nowrap px-4 py-2.5 text-right">
                        {open ? (
                          <div className="inline-flex gap-1.5">
                            <Button type="button" variant="success" size="small" disabled={busy !== null}
                              loading={busy === l.lineItemId && !sendingBack} loadingText="..."
                              onClick={() => review(l, "APPROVED")}>
                              <CheckCircle2 size={13} className="mr-1" /> Approve
                            </Button>
                            <Button type="button" variant="outline" size="small" disabled={busy !== null}
                              onClick={() => { setSendingBack(l); setComment(""); setCommentError(""); }}>
                              <Undo2 size={13} className="mr-1 text-rose-600" /> Send back
                            </Button>
                          </div>
                        ) : (
                          <span className="text-[11px] text-gray-400"
                            title={String(l.reportStatus || "").toUpperCase() === "DRAFT" ? "Not submitted yet" : "Nothing to decide on this line"}>
                            —
                          </span>
                        )}
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {sendingBack && (
        <Modal
          isOpen
          onClose={() => busy === null && setSendingBack(null)}
          title="Send line item back"
          subtitle={`${sendingBack.merchantName || "Expense"} · ${formatCardMoney(sendingBack.baseAmount ?? sendingBack.amount, currency)}`}
          size="md"
          fullScreenMobile
          closeOnBackdrop={false}
          footer={
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button type="button" variant="outline" onClick={() => setSendingBack(null)} disabled={busy !== null} className="w-full sm:w-auto">Cancel</Button>
              <Button type="submit" form="card-line-send-back" variant="danger" loading={busy !== null} loadingText="Sending..." className="w-full sm:w-auto">
                Send back
              </Button>
            </div>
          }
        >
          <form id="card-line-send-back" onSubmit={submitSendBack} className="space-y-3 py-2 text-sm text-gray-600">
            <p>{details.employeeName || "The employee"} will be asked to correct this line on report {sendingBack.reportNumber}.</p>
            <FormTextArea
              label="What needs fixing"
              name="comment"
              value={comment}
              onChange={(e) => { setComment(e.target.value); setCommentError(""); }}
              maxLength={500}
              requiredMark
              error={commentError}
              disabled={busy !== null}
              placeholder="e.g. Attach the hotel invoice"
            />
          </form>
        </Modal>
      )}
    </section>
  );
}

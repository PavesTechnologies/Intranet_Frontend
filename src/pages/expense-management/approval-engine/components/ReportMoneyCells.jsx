import React from "react";
import { formatMoney } from "../constants/approvalLabels";
import SplitHint from "@/pages/expense-management/components/common/SplitHint";
import { useAdvanceFlow } from "@/pages/expense-management/pages/cash-advance/useAdvanceFlow";
import { isPaidOut } from "@/pages/expense-management/pages/cash-advance/useAdvanceFigures";

/** What the advance can cover: its live balance, but only once the cash was paid out (never-disbursed advances owe nothing). */
const coverableBalance = (advance) => (advance && isPaidOut(advance) ? advance.outstandingBalance ?? null : advance ? 0 : null);

const APPROVED = ["APPROVED", "CLOSED", "REIMBURSED"];
const REJECTED = ["REJECTED", "CANCELLED"];
const cents = (v) => Math.round((Number(v) || 0) * 100) / 100;

/**
 * The three money columns of an expense or advance-settlement row:
 *   Requested: what the employee claimed (the report total).
 *   Approved:  that amount once the report is fully approved; "Not yet" while any level is pending.
 *   Total:     the whole report, with the split (covered by the advance, paid to you, still to pay) behind the icon.
 * {@code toPay} is the part the company pays (the total less what the cash advance covers); before approval the
 * advance is not set off yet, so {@code advanceBalance} (its live outstanding balance) gives the advance's part.
 */
export function reportMoney(report, advanceBalance = null) {
  const status = String(report?.reportStatus || "").toUpperCase();
  const total = cents(report?.totalAmount);
  const approved = APPROVED.includes(status) || Boolean(report?.approvedAt);
  const reimbursable = report?.reimbursableAmount == null ? total : cents(report.reimbursableAmount);
  let fromAdvance = 0;
  if (report?.cashAdvanceId) {
    fromAdvance = approved || reimbursable < total
      ? cents(Math.max(total - reimbursable, 0))
      : cents(Math.min(total, Math.max(Number(advanceBalance) || 0, 0)));
  }
  const toPay = cents(Math.max(total - fromAdvance, 0));
  const paidRaw = report?.paymentConfirmation?.amountPaid ?? report?.paidAmount;
  const paid = paidRaw == null ? null : cents(paidRaw);
  const state = REJECTED.includes(status) ? "rejected" : approved ? "approved" : "pending";
  return { state, total, requested: total, approved: state === "approved" ? total : null, toPay, fromAdvance, paid };
}

/**
 * Live balance of the advance a pending settlement draws on, so the part the advance will cover is known before
 * approval. Read from the advance's cached figures (one read per advance).
 */
export function useAdvanceBalance(report) {
  const status = String(report?.reportStatus || "").toUpperCase();
  const needed = Boolean(report?.cashAdvanceId) && !APPROVED.includes(status) && !REJECTED.includes(status) && !report?.approvedAt;
  const flow = useAdvanceFlow(report?.cashAdvanceId, Boolean(report?.cashAdvanceId));
  return needed ? coverableBalance(flow?.advance) : null;
}

// The advance's own movements, named as on the "Cash advance behind this report" panel.
const FLOW_PART = {
  used: { label: "Utilised against claims", dot: "advance" },
  pending: { label: "In reports not approved yet", dot: "none" },
  salary: { label: "Salary deduction", dot: "salary" },
  refund: { label: "Refunded by employee", dot: "refund" },
  carriedOut: { label: "Carried forward", dot: "carried" },
  remaining: { label: "Remaining", dot: "due" },
  owedToYou: { label: "Payable to employee", dot: "paid" },
};

/**
 * A settlement row's three columns, following the advance's flow:
 *   Requested: the advance (cash disbursed plus anything brought forward).
 *   Approved:  this report's bills once approved (what is utilised against the advance).
 *   Total:     everything that settles the advance. When the bills reach or pass the advance, that is the report total,
 *              split into what the advance covered and what AP pays. When they are less, it is the advance, split into
 *              utilised against claims, salary deduction, refund, carried forward and remaining.
 * {@code flow} is useAdvanceFlow's result; null while it loads.
 */
export function settlementColumns(m, flow) {
  const f = flow?.figures;
  const held = f?.paidOut ? cents((f.disbursed || 0) + (f.carriedIn || 0)) : cents(flow?.advance?.approvedAmount ?? flow?.advance?.amount);
  const requested = flow ? held : null;
  if (!flow?.lines || m.total >= held) {
    return { requested, total: m.total, parts: reportSplitParts(m) };
  }
  const parts = flow.lines
    .filter((l) => FLOW_PART[l.key] && (l.value > 0 || l.key === "remaining"))
    .map((l) => ({ key: l.key, amount: l.value, ...FLOW_PART[l.key] }));
  return { requested, total: held, parts };
}

/** The lines behind a report's info icon: what the advance covered, what reached the bank, what is still to pay. */
export function reportSplitParts(m) {
  const stillDue = m.state === "rejected" ? 0 : cents(m.toPay - (m.paid || 0));
  return [
    m.fromAdvance > 0 && { key: "advance", label: "Covered by cash advance", amount: m.fromAdvance, dot: "advance" },
    m.paid != null && m.paid > 0 && { key: "paid", label: "Paid by AP", amount: m.paid, dot: "paid" },
    stillDue > 0 && { key: "due", label: "Still to pay (AP)", amount: stillDue, dot: "due" },
  ].filter(Boolean);
}

const CELL = "px-2.5 py-1.5 whitespace-nowrap text-right text-xs align-middle";
const muted = (text, tone = "text-gray-400") => <span className={`text-[11px] ${tone}`}>{text}</span>;

/** A figure with a fixed slot for the info icon, so every figure in the Total column lines up on the right. */
export function WithHint({ children, hint = null }) {
  return (
    <span className="inline-flex items-center justify-end gap-0.5">
      {children}
      <span className="inline-flex w-[18px] justify-center">{hint}</span>
    </span>
  );
}

/**
 * Total and Requested for any expense or settlement row. A plain expense: Requested is what was claimed and Total is
 * the claim, split into what AP paid and what is still to pay. A settlement follows its advance (settlementColumns).
 */
export function useReportColumns(report) {
  const settlement = Boolean(report?.cashAdvanceId);
  const flow = useAdvanceFlow(report?.cashAdvanceId, settlement);
  const status = String(report?.reportStatus || "").toUpperCase();
  const pendingSettlement = settlement && !APPROVED.includes(status) && !REJECTED.includes(status) && !report?.approvedAt;
  const m = reportMoney(report, pendingSettlement ? coverableBalance(flow?.advance) : null);
  if (!settlement) {
    return { m, requested: m.requested, total: m.total, parts: reportSplitParts(m), showHint: m.paid != null };
  }
  const cols = settlementColumns(m, flow);
  return { m, ...cols, showHint: cols.parts.length > 0 };
}

export default function ReportMoneyCells({ report }) {
  const cur = report?.currencyCode;
  const { m, requested, total, parts, showHint } = useReportColumns(report);
  const amount = (v, tone = "text-gray-900") => <span className={`font-semibold tabular-nums ${tone}`}>{formatMoney(v, cur)}</span>;
  const hint = showHint ? <SplitHint parts={parts} label="Where the money goes" total={total} /> : null;

  return (
    <>
      <td className={CELL} data-report-requested>
        {requested == null ? muted("…") : amount(requested)}
      </td>
      <td className={CELL} data-report-approved>
        {m.state === "rejected"
          ? muted("Rejected", "text-rose-600")
          : m.state === "pending"
            ? muted("Not yet")
            : amount(m.approved, "text-emerald-700")}
      </td>
      <td className={CELL} data-report-total>
        <WithHint hint={hint}>{amount(total)}</WithHint>
      </td>
    </>
  );
}

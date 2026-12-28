import { useEffect, useState } from "react";
import { cashAdvanceApi } from "@/pages/expense-management/api/cashAdvanceApi";
import { recoveryApi } from "@/pages/expense-management/api/recoveryApi";
import { settlementFiguresFor } from "@/pages/expense-management/pages/cash-advance/settlementFigures";

// Before these statuses no cash has been paid, so there are no expenses or recoveries to load.
const NOT_PAID_OUT = [
  "DRAFT", "SUBMITTED", "PENDING", "PENDING_APPROVAL", "PENDING_MANAGER_APPROVAL", "PENDING_COST_CENTER_APPROVAL",
  "PENDING_COST_CENTER", "PENDING_FINANCE_APPROVAL", "PENDING_FINANCE", "APPROVED", "REJECTED", "DEFERRED", "CANCELLED",
  // Corporate card requests: a card is issued instead of cash, so no cash is ever paid out on them.
  "CARD_REQUESTED", "CARD_ISSUED",
];

const NOT_LIVE = ["DRAFT", "REJECTED", "CANCELLED"];

/**
 * A company card request (a cash advance of type CORPORATE_CARD) whose card Finance has issued. No cash is paid on it,
 * yet it takes the trip's expense report: that report is what the issued card is charged on.
 */
export const isIssuedCardAdvance = (advance) =>
  String(advance?.requestType || "").toUpperCase() === "CORPORATE_CARD" &&
  String(advance?.status || "").toUpperCase() === "CARD_ISSUED";

/**
 * The company card Finance gave for this advance's trip ({@code companyCard} on the advance, from the server), or null.
 */
export const companyCardOf = (advance) => advance?.companyCard || null;

/**
 * True when the advance's money went out on a company card instead of cash: Finance gave a card for its trip, or it is a
 * company card request whose card was issued. Giving the card is the disbursement, so such an advance is never shown as
 * "Not disbursed" and is not paid again in cash. No cash is owed back on it (card spend is settled on the card).
 */
export const isCardDisbursed = (advance) => {
  if (!advance || isPaidOut(advance)) return false;
  if (companyCardOf(advance)) return true;
  const type = String(advance.requestType || "").toUpperCase();
  const status = String(advance.status || "").toUpperCase();
  return type === "CORPORATE_CARD" && ["CARD_ISSUED", "SETTLEMENT_PENDING", "PARTIALLY_SETTLED", "OVERDUE", "CLOSED", "SETTLED"].includes(status);
};

/** A company card request (type CORPORATE_CARD) whose card was given: it is settled like a cash advance. */
export const isSettlingCardRequest = (advance) =>
  String(advance?.requestType || "").toUpperCase() === "CORPORATE_CARD" && isCardDisbursed(advance);

/** True when the server's settlement figures should be loaded for the advance: cash paid out, or a card request given. */
export const hasSettlementFigures = (advance) => isPaidOut(advance) || isSettlingCardRequest(advance);

/**
 * The settlement of a company card request, from the server's utilization ({@code utilization.card}): the card limit
 * (accepted), what was charged, the excess over the limit (owed back), what was recovered (salary deduction or repaid),
 * what Finance bypassed, and what is still owed. Null for anything else, or before the figures are loaded.
 */
export const cardSettlementOf = (advance, utilization) => {
  const c = utilization?.card;
  if (!c || String(advance?.requestType || "").toUpperCase() !== "CORPORATE_CARD") return null;
  const n = (v) => Number(v) || 0;
  return {
    accepted: n(c.acceptedAmount),
    spent: n(c.spentAmount),
    excess: n(c.excessAmount),
    recovered: n(c.recoveredAmount),
    bypassed: n(c.bypassedAmount),
    bypasses: Array.isArray(c.bypasses) ? c.bypasses : [],
    cardGiven: Boolean(c.cardGiven),
    cardReturned: Boolean(c.cardReturned),
    outstanding: n(utilization.outstandingBalance),
    settleable: n(utilization.settleableAmount),
    inApproval: n(utilization.inApprovalAmount),
  };
};

/** True when the advance's money went out at all: cash paid, or a company card given for it. */
export const isDisbursedAnyWay = (advance) => isPaidOut(advance) || isCardDisbursed(advance);

/**
 * True once cash has gone out on the advance, so disbursed, owed, consumed and the rest have a value. The disbursement
 * record decides when the advance carries it: a status alone (e.g. OVERDUE on an advance that was never disbursed) does
 * not mean the employee received any cash. Rows without disbursement fields fall back to the status.
 */
export const isPaidOut = (advance) => {
  if (!advance) return false;
  if (Number(advance.disbursedAmount) > 0 || advance.disbursedAt) return true;
  if ("disbursedAt" in advance || "disbursedAmount" in advance) return false;
  return !NOT_PAID_OUT.includes(String(advance.status || "").toUpperCase());
};

/**
 * The money of one advance for display. Before cash is paid out, only the requested amount, and the approved amount
 * once Finance has approved, are real figures; the rest are zero and shown as "—" ({@code paidOut} false).
 */
export function figuresForAdvance(advance, utilization, salaryDeducted = 0) {
  const base = settlementFiguresFor(advance, utilization, salaryDeducted);
  // A rejected, cancelled or draft request is not a live request: it adds nothing to Requested (as on the dashboard).
  const live = !NOT_LIVE.includes(String(advance?.status || "").toUpperCase());
  const f = live ? base : { ...base, requested: 0 };
  // Cut by the approvers: asked for minus approved, once the approved amount is known.
  const cutOf = (approved) => Math.max(0, Math.round((f.requested - approved) * 100) / 100);
  if (isPaidOut(advance)) {
    // A company card request is still settled on its card spend, even when a payout date is on record.
    const paidCard = cardSettlementOf(advance, utilization);
    return { ...f, paidOut: true, cardDisbursed: false, card: companyCardOf(advance), approvedKnown: true, cut: cutOf(f.approved), awaitingDisbursement: 0, ...(paidCard && { cardSettlement: paidCard }) };
  }
  const approvedKnown =
    advance?.approvedAmount != null || String(advance?.status || "").toUpperCase() === "APPROVED";
  const cardDisbursed = isCardDisbursed(advance);
  // A company card request is settled like a cash advance: what it owes is its card spend above the limit.
  const cardSettlement = cardDisbursed || companyCardOf(advance) ? cardSettlementOf(advance, utilization) : null;
  return {
    ...f,
    paidOut: false,
    // Disbursed by company card: nothing is waiting for a cash payout, and nothing is owed back in cash.
    cardDisbursed,
    card: cardDisbursed ? companyCardOf(advance) : null,
    // The amount given on the company card (its trip's approved amount, else what was asked).
    onCard: cardDisbursed ? (approvedKnown && f.approved > 0 ? f.approved : f.requested) : 0,
    approvedKnown,
    approved: approvedKnown ? f.approved : 0,
    cut: approvedKnown ? cutOf(f.approved) : 0,
    // Approved but not paid out yet: money the company still has to pay.
    awaitingDisbursement: approvedKnown && !cardDisbursed ? f.approved : 0,
    disbursed: 0, carriedIn: 0, owed: 0, consumed: 0, approvedConsumed: null, remaining: 0, owedToEmployee: 0,
    carriedForward: 0, held: 0, moved: 0, salaryDeducted: 0, otherRepaid: 0, outstanding: 0, reports: [],
    cardSettlement,
    ...(cardSettlement && {
      outstanding: cardSettlement.outstanding,
      salaryDeducted: cardSettlement.recovered,
      reports: f.reports || [],
    }),
  };
}

/**
 * Loads the server's figures for each paid-out advance on a list: the expenses on its linked reports (utilization) and
 * what Payroll has confirmed deducting. Returns {@code figuresOf(advance)}, the money in the order it moves (see
 * settlementFigures.js), and {@code isLoaded(advance)}. Advances not paid out yet are not fetched.
 */
export function useAdvanceFigures(advances) {
  const [usageById, setUsageById] = useState({});

  useEffect(() => {
    let cancelled = false;
    const ids = advances.filter(hasSettlementFigures).map((a) => a.advanceId || a.id).filter(Boolean);
    Promise.all(
      ids.map((id) =>
        Promise.all([
          Promise.resolve()
            .then(() => cashAdvanceApi.getUtilization(id))
            .then((r) => r?.data?.data ?? r?.data ?? null)
            .catch(() => null),
          Promise.resolve()
            .then(() => recoveryApi.listSalaryDeductions(id))
            .then((list) => (Array.isArray(list) ? list : list?.content ?? []))
            // Only what Payroll confirmed is a deduction; a request still waiting for Payroll is not.
            .then((rows) =>
              rows
                .filter((r) => r.status === "PAYROLL_CONFIRMED")
                .reduce((sum, r) => sum + Number(r.actualAmountDeducted || 0), 0)
            )
            .catch(() => 0),
          // A payroll deduction can also be posted straight as a repayment with method PAYROLL (not through the
          // recovery workflow). Those repayments are salary deductions too, not money the employee refunded.
          Promise.resolve()
            .then(() => cashAdvanceApi.getSettlement(id))
            .then((r) => r?.data?.data ?? r?.data ?? null)
            .then((s) =>
              (s?.repayments || [])
                .filter((p) => [p.paymentMethod, p.paymentMode].some((m) => String(m || "").toUpperCase() === "PAYROLL"))
                .reduce((sum, p) => sum + Number(p.amount || 0), 0)
            )
            .catch(() => 0),
        ]).then(([utilization, confirmedRecovery, payrollRepayments]) => [
          id,
          // The two sources describe the same deductions when both exist, so take the larger, never the sum.
          { utilization, salaryDeducted: Math.max(confirmedRecovery, payrollRepayments) },
        ])
      )
    ).then((pairs) => {
      if (!cancelled) setUsageById(Object.fromEntries(pairs));
    });
    return () => {
      cancelled = true;
    };
  }, [advances]);

  const figuresOf = (advance) => {
    const usage = usageById[advance.advanceId || advance.id];
    return figuresForAdvance(advance, usage?.utilization ?? null, usage?.salaryDeducted ?? 0);
  };
  const isLoaded = (advance) => !hasSettlementFigures(advance) || Boolean(usageById[advance.advanceId || advance.id]);

  return { figuresOf, isLoaded, usageById };
}

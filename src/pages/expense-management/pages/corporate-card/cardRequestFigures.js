/**
 * Figures and stage of one company card request, read from the details the server returns
 * (GET /xms/employee/corporate-cards/requests/{id}/details). Nothing here is stored: it is worked out from the
 * request's stage, the card Finance assigned and the expenses charged on that card.
 */

// Expense report statuses after which a card expense counts as verified.
export const VERIFIED_REPORTS = ["APPROVED", "REIMBURSED", "CLOSED"];
// Still being checked by the manager or Finance (or sent back to the employee to fix).
export const IN_REVIEW_REPORTS = [
  "SUBMITTED", "PENDING_APPROVAL", "PENDING_FINANCE_VERIFICATION", "QUERY_RAISED", "AWAITING_CORRECTION", "POLICY_REJECTED",
];
// Lines that no longer count against the card.
const DROPPED_REPORTS = ["REJECTED", "CANCELLED"];

const amountOf = (l) => Number(l.baseAmount ?? l.amount ?? 0);
const sum = (lines) => lines.reduce((t, l) => t + amountOf(l), 0);

export function cardFigures(details) {
  const p = details?.progress || null;
  const lines = details?.transactions?.lines || [];
  const counted = lines.filter((l) => !DROPPED_REPORTS.includes(l.reportStatus));
  const drafts = counted.filter((l) => !l.reportStatus || l.reportStatus === "DRAFT");
  const inReview = counted.filter((l) => IN_REVIEW_REPORTS.includes(l.reportStatus));
  const verified = counted.filter((l) => VERIFIED_REPORTS.includes(l.reportStatus));
  const limit = p?.spendLimit != null ? Number(p.spendLimit) : null;
  const used = details?.transactions?.usedAmount != null ? Number(details.transactions.usedAmount) : sum(counted);
  return {
    currency: details?.transactions?.currencyCode || p?.currencyCode || "INR",
    requested: details?.amountNeeded != null ? Number(details.amountNeeded) : null,
    limit,
    assigned: !!p?.cardLabel,
    returned: !!p?.returnedOn,
    lines,
    used,
    drafted: sum(drafts),
    inReview: sum(inReview),
    verified: sum(verified),
    left: limit != null ? Math.max(limit - used, 0) : null,
    overLimit: limit != null && used > limit ? used - limit : 0,
    submittedCount: inReview.length + verified.length,
    inReviewCount: inReview.length,
    draftCount: drafts.length,
  };
}

/**
 * Where the request is on the 7-stage card lifecycle: 1 requested, 2 manager approval, 3 Finance assigns a card,
 * 4 card in use, 5 expenses submitted, 6 expenses verified, 7 card returned and settled.
 * {@code closed} once the card is back and every expense is verified; {@code rejected} when the manager or Finance said no.
 */
export function cardStage(details, f = cardFigures(details)) {
  const stage = details?.stage;
  if (!f.assigned) {
    if (stage === "MANAGER_REJECTED") return { index: 2, rejected: "Rejected by manager" };
    if (stage === "FINANCE_DECLINED") return { index: 3, rejected: "Declined by Finance" };
    return { index: stage === "PENDING_FINANCE" ? 3 : 2 };
  }
  if (f.submittedCount === 0) return { index: f.draftCount > 0 ? 5 : 4 };
  if (f.inReviewCount > 0 || f.draftCount > 0) return { index: f.inReviewCount > 0 ? 6 : 5 };
  return { index: 7, closed: f.returned };
}

/** The header's status text and colours. */
export function cardStatusPill(details, f = cardFigures(details)) {
  if (f.returned) return { text: "Card returned", cls: "bg-gray-100 text-gray-700 ring-gray-500/20" };
  if (f.assigned) return { text: "Card assigned", cls: "bg-emerald-50 text-emerald-700 ring-emerald-600/20" };
  switch (details?.stage) {
    case "MANAGER_REJECTED":
      return { text: "Rejected by manager", cls: "bg-rose-50 text-rose-700 ring-rose-600/20" };
    case "FINANCE_DECLINED":
      return { text: "Declined by Finance", cls: "bg-rose-50 text-rose-700 ring-rose-600/20" };
    case "PENDING_FINANCE":
      return { text: "Pending finance", cls: "bg-indigo-50 text-indigo-700 ring-indigo-600/20" };
    default:
      return { text: "Pending approval", cls: "bg-amber-50 text-amber-700 ring-amber-600/30" };
  }
}

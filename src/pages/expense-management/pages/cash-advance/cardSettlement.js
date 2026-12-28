import { openLinkedReports } from "@/pages/expense-management/pages/cash-advance/settlementFigures";

const n = (v) => Number(v) || 0;

/**
 * The money of a company card request: the card limit, what was charged, the part over the limit (owed back by the
 * employee) and how much of it is still to recover. Uses the server's {@code utilization.card} when it is there; an
 * older server without it falls back to the trip's claimed total against the approved amount.
 */
export function cardFigures(advance, utilization) {
  const c = utilization?.card;
  const accepted = c ? n(c.acceptedAmount) : n(advance?.approvedAmount ?? advance?.amount);
  const spent = c ? n(c.spentAmount) : n(utilization?.claimedAmount);
  const excess = c ? n(c.excessAmount) : Math.max(0, spent - accepted);
  const recovered = c ? n(c.recoveredAmount) : n(utilization?.totalRepaidAmount);
  const bypassed = c ? n(c.bypassedAmount) : 0;
  const outstanding = c ? n(utilization?.outstandingBalance) : Math.max(0, excess - recovered - bypassed);
  const openReports = openLinkedReports(utilization?.linkedReports);
  return {
    accepted,
    spent,
    excess,
    recovered,
    bypassed,
    bypasses: Array.isArray(c?.bypasses) ? c.bypasses : [],
    outstanding,
    settleable: n(utilization?.settleableAmount),
    cardGiven: c ? Boolean(c.cardGiven) : true,
    cardReturned: Boolean(c?.cardReturned),
    reportsFinal: openReports.length === 0 && (utilization?.linkedReports?.length ?? 0) > 0,
    inApproval: openReports.reduce((t, r) => t + n(r.claimedAmount), 0),
    leftOnLimit: Math.max(0, accepted - spent),
  };
}

/**
 * Assigning a card from an employee's card request (Corporate Cards → Card requests → Assign card).
 *
 * Which cards can serve the request:
 *  - AVAILABLE  an active card with Finance.
 *  - TAKE_BACK  an active card someone still holds but no longer needs for a trip: the requester themselves (left over
 *               from an earlier trip), or a holder whose due-back date has come (or who is overdue). Finance records
 *               it as returned today and assigns it in the same step.
 *  - BUSY       an active card a holder still needs (due back later, or no due date). Shown, but cannot be chosen.
 * Blocked and closed cards are not offered, and neither are named cards: a named card stays with its one holder, so
 * only pooled cards are issued trip by trip. A pooled card always goes out with a return due date.
 */
import { corporateCardApi, errorMessage, parseCardAmount } from "@/pages/expense-management/api/corporateCardApi";

export const CHOICE = { AVAILABLE: "AVAILABLE", TAKE_BACK: "TAKE_BACK", BUSY: "BUSY" };

/** A named card is issued to one cardholder who keeps it: no trip link, no return date. */
export const isNamedCard = (card) => card?.cardType === "INDIVIDUAL";
const ORDER = { AVAILABLE: 0, TAKE_BACK: 1, BUSY: 2 };

/**
 * How well a card fits the request (the "Available cards" shortlist):
 *  - MATCH              its credit limit covers the amount asked for, and it belongs to the requester's cost center
 *                       (or one of the two cost centers is not known, so nothing speaks against it).
 *  - OTHER_COST_CENTER  the limit covers the amount, but the card belongs to another cost center's cards budget.
 *  - LOW_LIMIT          its credit limit is below the amount asked for.
 * Only the card's own cost center counts (source CARD): a pooled card's trip cost center says nothing about the next trip.
 */
export const FIT = { MATCH: "MATCH", OTHER_COST_CENTER: "OTHER_COST_CENTER", LOW_LIMIT: "LOW_LIMIT" };
const FIT_ORDER = { MATCH: 0, OTHER_COST_CENTER: 1, LOW_LIMIT: 2 };

const amountOrNull = (v) => (v === null || v === undefined || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));

/** The card's own cost center, or null when it has none (any cost center may use it). */
export const cardCostCenter = (card) => {
  const cc = card?.costCenter;
  return cc?.costCenterId && (!cc.source || cc.source === "CARD") ? cc : null;
};

/** @returns {{ fit: string, sameCostCenter: boolean, creditLimit: number|null, amountNeeded: number|null }} */
export function cardFit(card, request) {
  const creditLimit = amountOrNull(card?.creditLimit);
  const amountNeeded = amountOrNull(request?.amountNeeded);
  const own = cardCostCenter(card);
  const wanted = request?.costCenterId || null;
  const sameCostCenter = !!own && !!wanted && own.costCenterId === wanted;
  let fit = FIT.MATCH;
  if (creditLimit !== null && amountNeeded !== null && creditLimit < amountNeeded) fit = FIT.LOW_LIMIT;
  else if (own && wanted && !sameCostCenter) fit = FIT.OTHER_COST_CENTER;
  return { fit, sameCostCenter, creditLimit, amountNeeded };
}

/**
 * Within one kind: matches first, then other cost centers, then too-low limits. Among matches, the requester's own cost
 * center first, then the smallest limit that still covers the amount, so bigger cards stay free for bigger trips.
 */
const byFit = (a, b) => {
  const f = FIT_ORDER[a.fit.fit] - FIT_ORDER[b.fit.fit];
  if (f) return f;
  if (a.fit.sameCostCenter !== b.fit.sameCostCenter) return a.fit.sameCostCenter ? -1 : 1;
  if (a.fit.amountNeeded !== null && a.fit.creditLimit !== null && b.fit.creditLimit !== null) {
    return a.fit.fit === FIT.LOW_LIMIT ? b.fit.creditLimit - a.fit.creditLimit : a.fit.creditLimit - b.fit.creditLimit;
  }
  return 0;
};

/** @returns {{ card: object, kind: string, fit: object }[]} available first, then take-back, then busy; best fit first within each */
export function cardChoices(cards, request, today) {
  return (cards || [])
    .filter((card) => card.status === "ACTIVE" && !isNamedCard(card))
    .map((card) => {
      const fit = cardFit(card, request);
      const holder = card.currentHolder;
      if (!holder) return { card, kind: CHOICE.AVAILABLE, fit };
      const sameEmployee = holder.employeeId === request.employeeId;
      const due = holder.expectedReturnDate;
      const doneWithIt = holder.overdue || (!!due && due <= today);
      return { card, kind: sameEmployee || doneWithIt ? CHOICE.TAKE_BACK : CHOICE.BUSY, fit };
    })
    .sort((a, b) => ORDER[a.kind] - ORDER[b.kind] || byFit(a, b));
}

/** The shortlist's "Best match": the first available card that fits; null when none fits (Finance then decides). */
export function bestMatchId(choices) {
  return choices.find((c) => c.kind === CHOICE.AVAILABLE && c.fit?.fit === FIT.MATCH)?.card.cardId || null;
}

/** Counts for the shortlist summary: available cards that fit, and all available ones. */
export function shortlistSummary(choices) {
  const available = choices.filter((c) => c.kind === CHOICE.AVAILABLE);
  return { fitting: available.filter((c) => c.fit?.fit === FIT.MATCH).length, available: available.length };
}

/**
 * Pooled, active cards the requester already holds (from an earlier trip). Such a card can simply move to the requested
 * trip: its current holding is closed today and it is issued again to the same person for this trip.
 */
export function cardsHeldByRequester(cards, request) {
  return (cards || []).filter((card) =>
    card.status === "ACTIVE" && !isNamedCard(card) && card.currentHolder?.employeeId === request.employeeId);
}

/** True when the choice is a card the requester already holds (moving it to this trip, not recalling it from someone). */
export const isRequestersOwnCard = (choice, request) =>
  choice?.kind === CHOICE.TAKE_BACK && choice.card.currentHolder?.employeeId === request.employeeId;

/**
 * The card picked when the dialog opens: the one asked for ({@code preferCardId}, e.g. "Move card to this trip"),
 * else the best match, else the first available one, else none (recalling a card from someone else is never automatic).
 */
export function defaultCardId(choices, preferCardId = null) {
  if (preferCardId && choices.some((c) => c.card.cardId === preferCardId && c.kind !== CHOICE.BUSY)) return preferCardId;
  return bestMatchId(choices) || choices.find((c) => c.kind === CHOICE.AVAILABLE)?.card.cardId || null;
}

/**
 * Hand-over on the trip start (never before today). A card the requester already holds moves today, so it never sits
 * unissued between the two holdings. The return-by date is never prefilled: Finance chooses it within the return window.
 */
export function defaultDates(request, today, movingOwnCard = false) {
  const assignedFrom = !movingOwnCard && request.startDate && request.startDate > today ? request.startDate : today;
  return { assignedFrom, expectedReturnDate: "" };
}

/** A pooled card must be returned within this many days after the trip ends. */
export const RETURN_WINDOW_DAYS = 30;

/** "2026-12-19" plus {@code days}, as an ISO date. */
export function addDays(iso, days) {
  const [y, m, d] = iso.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d + days));
  return date.toISOString().slice(0, 10);
}

/**
 * The dates the return-by date may take: from the trip end (or the issue date, if later) to {@link RETURN_WINDOW_DAYS}
 * days after the trip end, and never after the settlement date. Without a trip end only the issue date bounds it.
 */
export function returnByRange({ issueDate = null, tripEnd = null, settlementDueDate = null } = {}) {
  const min = [issueDate, tripEnd].filter(Boolean).sort().pop() || null;
  const max = [tripEnd ? addDays(tripEnd, RETURN_WINDOW_DAYS) : null, settlementDueDate].filter(Boolean).sort()[0] || null;
  return { min, max };
}

/** Why a return-by date is not allowed, or "" when it is. */
export function returnByError(date, { issueDate = null, tripEnd = null, settlementDueDate = null } = {}) {
  if (!date) return "Choose the date the card must be returned to Finance by.";
  if (issueDate && date < issueDate) return "The return-by date can't be before the issue date.";
  if (tripEnd && date < tripEnd) return "The return-by date can't be before the trip ends.";
  if (settlementDueDate && date > settlementDueDate) {
    return "The card must be back before the expenses are due. Choose a date on or before the settlement date.";
  }
  if (tripEnd && date > addDays(tripEnd, RETURN_WINDOW_DAYS)) {
    return `The card must be returned within ${RETURN_WINDOW_DAYS} days after the trip ends.`;
  }
  return "";
}

/**
 * The spending limit the dialog opens with: the amount the employee asked for (and the manager approved), as text for
 * the input. Finance only changes it when there is a reason, e.g. not enough credit left on the card.
 */
export const defaultSpendLimit = (request) =>
  request?.amountNeeded === null || request?.amountNeeded === undefined ? "" : String(request.amountNeeded);

/** True for a company card request (CCR-...), the card flow of its own. */
export const isCardRequestKind = (request) => request?.kind === "CARD_REQUEST";

/** The card request id of a CARD_REQUEST row (its trip id; the request id when the row has no trip). */
export const cardRequestIdOf = (request) => (isCardRequestKind(request) ? request.tripId || request.requestId : null);

/**
 * The assign request body: the requester, what the card is for and the limit. A company card request sends its
 * {@code cardRequestId}; a legacy expense-report request its report. A card is never linked to a cash advance (cards
 * and cash advances are separate flows), so {@code tripCashAdvanceId} is never sent.
 */
export function assignPayload(request, { assignedFrom, expectedReturnDate, notes, spendLimit }) {
  const limit = parseCardAmount(spendLimit);
  const payload = {
    employeeId: request.employeeId,
    assignedFrom,
    notes: notes?.trim() || null,
    tripReportId: request.kind === "EXPENSE_REPORT" ? request.tripId : null,
    expectedReturnDate: expectedReturnDate || null,
    spendLimit: Number.isFinite(limit) ? limit : null,
  };
  if (isCardRequestKind(request)) payload.cardRequestId = cardRequestIdOf(request);
  return payload;
}

/**
 * Client checks before anything is sent; empty when the form can be submitted.
 * The card return date and the settlement date track different things (card back to Finance at the trip end, expenses
 * settled later), but the card must never be due back after the request's settlement date ({@code settlementDueDate}).
 * It must also be returned between the trip end ({@code tripEnd}) and 30 days after it.
 */
export function validate(choice, { assignedFrom, expectedReturnDate, spendLimit }, today, settlementDueDate = null, tripEnd = null) {
  const errors = {};
  if (!choice) errors.card = "Choose a card.";
  else if (choice.kind === CHOICE.BUSY) errors.card = "This card is still issued to someone who needs it. Choose another card.";
  if (!assignedFrom) errors.assignedFrom = "Choose the issue date.";
  else if (choice?.kind === CHOICE.TAKE_BACK && assignedFrom < today) {
    // The card is recorded as returned today, so the new holding cannot start earlier.
    errors.assignedFrom = "A card recalled today can only be issued from today.";
  }
  const returnError = returnByError(expectedReturnDate, { issueDate: assignedFrom, tripEnd, settlementDueDate });
  if (returnError) errors.expectedReturnDate = returnError;
  if (Number.isNaN(parseCardAmount(spendLimit))) {
    errors.spendLimit = "Enter a valid amount above zero with at most 2 decimals, or leave it empty for no limit.";
  }
  return errors;
}

/**
 * Links the requester's current, unlinked holding to the request's trip (and sets the requested spending limit).
 * Returns false when the server refuses the link (e.g. the card was already charged on a report outside this trip), so
 * the caller can fall back to returning the card and issuing it again for this trip.
 */
async function linkHeldCard({ card, request, form, api }) {
  const payload = assignPayload(request, form);
  try {
    await api.linkTrip(card.cardId, {
      tripReportId: payload.tripReportId,
      expectedReturnDate: payload.expectedReturnDate,
    });
  } catch {
    return false;
  }
  const before = card.currentHolder?.spendLimit;
  const same = before == null ? payload.spendLimit == null : payload.spendLimit != null && Number(before) === payload.spendLimit;
  if (!same) {
    await api.changeSpendLimit(card.cardId, payload.spendLimit,
      `Card request: ${request.title || "trip"}`.slice(0, 500));
  }
  return true;
}

/** Thrown when a card was taken back but the assignment that followed failed: the card is now with Finance. */
export class TakenBackNotAssignedError extends Error {
  constructor(message) {
    super(message);
    this.name = "TakenBackNotAssignedError";
  }
}

/**
 * Takes the card back first when needed, then assigns it. If the take-back fails nothing has changed. If the assign
 * fails after a take-back, the card stays with Finance and the error says so, so it is never left unassigned silently.
 */
export async function assignForRequest({ choice, request, form, today, api = corporateCardApi }) {
  const { card } = choice;
  // The requester holds this card without a trip (e.g. issued for an upcoming trip): link that same holding to the
  // requested trip instead of returning it and issuing it again, so the history shows one issue, not two.
  // A company card request is not a trip that can be linked: its card is always issued against the request itself.
  if (!isCardRequestKind(request) && isRequestersOwnCard(choice, request) && !card.currentHolder?.trip
      && await linkHeldCard({ card, request, form, api })) {
    return;
  }
  let tookBackFrom = null;
  if (choice.kind === CHOICE.TAKE_BACK) {
    const holder = card.currentHolder;
    const ownCard = isRequestersOwnCard(choice, request);
    await api.unassign(card.cardId, {
      returnDate: today,
      reason: (ownCard
        ? `Moved to ${request.title || "a new trip"}, still with ${request.employeeName || request.employeeId}`
        : `Recalled to issue to ${request.employeeName || request.employeeId} for ${request.title || "a trip"}`).slice(0, 500),
    });
    tookBackFrom = holder?.employeeName || holder?.employeeId || "the previous holder";
  }
  try {
    // The assignment (its budgetWarning says when the card budget is exceeded: a warning only, the card is assigned).
    return await api.assign(card.cardId, assignPayload(request, form));
  } catch (err) {
    if (tookBackFrom) {
      throw new TakenBackNotAssignedError(
        `${card.nickname} was recalled from ${tookBackFrom}, but issuing it failed: `
          + `${errorMessage(err, "the server refused it.")} The card is now in Finance custody (unissued). Fix the problem and issue it again.`
      );
    }
    throw err;
  }
}

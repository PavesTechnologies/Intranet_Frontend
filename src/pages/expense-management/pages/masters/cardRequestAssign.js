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

/** @returns {{ card: object, kind: string }[]} available first, then take-back, then busy */
export function cardChoices(cards, request, today) {
  return (cards || [])
    .filter((card) => card.status === "ACTIVE" && !isNamedCard(card))
    .map((card) => {
      const holder = card.currentHolder;
      if (!holder) return { card, kind: CHOICE.AVAILABLE };
      const sameEmployee = holder.employeeId === request.employeeId;
      const due = holder.expectedReturnDate;
      const doneWithIt = holder.overdue || (!!due && due <= today);
      return { card, kind: sameEmployee || doneWithIt ? CHOICE.TAKE_BACK : CHOICE.BUSY };
    })
    .sort((a, b) => ORDER[a.kind] - ORDER[b.kind]);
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
 * else the first available one, else none (recalling a card from someone else is never automatic).
 */
export function defaultCardId(choices, preferCardId = null) {
  if (preferCardId && choices.some((c) => c.card.cardId === preferCardId && c.kind !== CHOICE.BUSY)) return preferCardId;
  return choices.find((c) => c.kind === CHOICE.AVAILABLE)?.card.cardId || null;
}

/**
 * Hand-over on the trip start (never before today); due back at the trip end. A card the requester already holds moves
 * today, so it never sits unissued between the two holdings.
 */
export function defaultDates(request, today, movingOwnCard = false) {
  const assignedFrom = !movingOwnCard && request.startDate && request.startDate > today ? request.startDate : today;
  const expectedReturnDate = request.endDate && request.endDate >= assignedFrom ? request.endDate : "";
  return { assignedFrom, expectedReturnDate };
}

/**
 * The spending limit the dialog opens with: the amount the employee asked for (and the manager approved), as text for
 * the input. Finance only changes it when there is a reason, e.g. not enough credit left on the card.
 */
export const defaultSpendLimit = (request) =>
  request?.amountNeeded === null || request?.amountNeeded === undefined ? "" : String(request.amountNeeded);

/** The assign request body: the requester, the request's trip (none for an upcoming-trip request) and the limit. */
export function assignPayload(request, { assignedFrom, expectedReturnDate, notes, spendLimit }) {
  const limit = parseCardAmount(spendLimit);
  return {
    employeeId: request.employeeId,
    assignedFrom,
    notes: notes?.trim() || null,
    tripReportId: request.kind === "EXPENSE_REPORT" ? request.tripId : null,
    tripCashAdvanceId: request.kind === "CASH_ADVANCE" ? request.tripId : null,
    expectedReturnDate: expectedReturnDate || null,
    spendLimit: Number.isFinite(limit) ? limit : null,
  };
}

/**
 * Client checks before anything is sent; empty when the form can be submitted.
 * The card return date and the settlement date track different things (card back to Finance at the trip end, expenses
 * settled later), but the card must never be due back after the request's settlement date ({@code settlementDueDate}).
 */
export function validate(choice, { assignedFrom, expectedReturnDate, spendLimit }, today, settlementDueDate = null) {
  const errors = {};
  if (!choice) errors.card = "Choose a card.";
  else if (choice.kind === CHOICE.BUSY) errors.card = "This card is still issued to someone who needs it. Choose another card.";
  if (!assignedFrom) errors.assignedFrom = "Choose the issue date.";
  else if (choice?.kind === CHOICE.TAKE_BACK && assignedFrom < today) {
    // The card is recorded as returned today, so the new holding cannot start earlier.
    errors.assignedFrom = "A card recalled today can only be issued from today.";
  }
  if (!expectedReturnDate) {
    errors.expectedReturnDate = "Choose when the card is due back to Finance.";
  } else if (assignedFrom && expectedReturnDate < assignedFrom) {
    errors.expectedReturnDate = "The return due date can't be before the issue date.";
  } else if (settlementDueDate && expectedReturnDate > settlementDueDate) {
    errors.expectedReturnDate = "The card must be back before the expenses are due. Choose a date on or before the settlement date.";
  }
  if (Number.isNaN(parseCardAmount(spendLimit))) {
    errors.spendLimit = "Enter a valid amount above zero with at most 2 decimals, or leave it empty for no limit.";
  }
  return errors;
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
    await api.assign(card.cardId, assignPayload(request, form));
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

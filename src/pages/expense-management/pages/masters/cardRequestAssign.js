/**
 * Assigning a card from an employee's card request (Corporate Cards → Card requests → Assign card).
 *
 * Which cards can serve the request:
 *  - AVAILABLE  an active card with Finance.
 *  - TAKE_BACK  an active card someone still holds but no longer needs for a trip: the requester themselves (left over
 *               from an earlier trip), or a holder whose due-back date has come (or who is overdue). Finance records
 *               it as returned today and assigns it in the same step.
 *  - BUSY       an active card a holder still needs (due back later, or no due date). Shown, but cannot be chosen.
 * Blocked and closed cards are not offered.
 */
import { corporateCardApi, errorMessage } from "@/pages/expense-management/api/corporateCardApi";

export const CHOICE = { AVAILABLE: "AVAILABLE", TAKE_BACK: "TAKE_BACK", BUSY: "BUSY" };
const ORDER = { AVAILABLE: 0, TAKE_BACK: 1, BUSY: 2 };

/** @returns {{ card: object, kind: string }[]} available first, then take-back, then busy */
export function cardChoices(cards, request, today) {
  return (cards || [])
    .filter((card) => card.status === "ACTIVE")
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

/** The card picked when the dialog opens: the first available one, else none (taking a card back is never automatic). */
export function defaultCardId(choices) {
  return choices.find((c) => c.kind === CHOICE.AVAILABLE)?.card.cardId || null;
}

/** Hand-over on the trip start (never before today); due back at the trip end. */
export function defaultDates(request, today) {
  const assignedFrom = request.startDate && request.startDate > today ? request.startDate : today;
  const expectedReturnDate = request.endDate && request.endDate >= assignedFrom ? request.endDate : "";
  return { assignedFrom, expectedReturnDate };
}

/** The assign request body: the requester, and the request's trip (none for an upcoming-trip request). */
export function assignPayload(request, { assignedFrom, expectedReturnDate, notes }) {
  return {
    employeeId: request.employeeId,
    assignedFrom,
    notes: notes?.trim() || null,
    tripReportId: request.kind === "EXPENSE_REPORT" ? request.tripId : null,
    tripCashAdvanceId: request.kind === "CASH_ADVANCE" ? request.tripId : null,
    expectedReturnDate: expectedReturnDate || null,
  };
}

/** Client checks before anything is sent; empty when the form can be submitted. */
export function validate(choice, { assignedFrom, expectedReturnDate }, today) {
  const errors = {};
  if (!choice) errors.card = "Choose a card.";
  else if (choice.kind === CHOICE.BUSY) errors.card = "This card is still with someone who needs it. Choose another card.";
  if (!assignedFrom) errors.assignedFrom = "Choose the hand-over date.";
  else if (choice?.kind === CHOICE.TAKE_BACK && assignedFrom < today) {
    // The card is recorded as returned today, so the new holding cannot start earlier.
    errors.assignedFrom = "A card taken back today can only be handed over from today.";
  }
  if (expectedReturnDate && assignedFrom && expectedReturnDate < assignedFrom) {
    errors.expectedReturnDate = "The return date can't be before the hand-over.";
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
    await api.unassign(card.cardId, {
      returnDate: today,
      reason: `Taken back to give to ${request.employeeName || request.employeeId} for ${request.title || "a trip"}`.slice(0, 500),
    });
    tookBackFrom = holder?.employeeName || holder?.employeeId || "the previous holder";
  }
  try {
    await api.assign(card.cardId, assignPayload(request, form));
  } catch (err) {
    if (tookBackFrom) {
      throw new TakenBackNotAssignedError(
        `${card.nickname} was taken back from ${tookBackFrom}, but assigning it failed: `
          + `${errorMessage(err, "the server refused it.")} The card is now with Finance (available). Fix the issue and assign it again.`
      );
    }
    throw err;
  }
}

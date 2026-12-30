/**
 * Rules of the standalone "Request a company card" form. A company card request is its own flow (CCR-YYYY-NNNN), not a
 * cash advance: no cash, no carry forward, no advance budget. These checks mirror the server's.
 */

// The trip's card expenses are settled within this many days after the trip ends.
export const CARD_SETTLEMENT_WINDOW_DAYS = 30;

export const toIsoDate = (date) => {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
};

export const todayIso = () => toIsoDate(new Date());

const addDays = (iso, days) => {
  const d = new Date(`${iso}T00:00:00`);
  d.setDate(d.getDate() + days);
  return toIsoDate(d);
};

/** Earliest and latest settlement dates for a trip end (yyyy-mm-dd): the day after, up to 30 days after. */
export const cardSettlementRange = (tripEnd) =>
  tripEnd ? { min: addDays(tripEnd, 1), max: addDays(tripEnd, CARD_SETTLEMENT_WINDOW_DAYS) } : null;

/** Any amount above zero with at most 2 decimals (paise). */
export const isValidCardAmount = (value) => {
  const text = String(value ?? "").replace(/,/g, "").trim();
  return /^\d+(\.\d{1,2})?$/.test(text) && Number(text) > 0;
};

export const EMPTY_CARD_REQUEST = {
  startDate: "",
  endDate: "",
  purpose: "",
  amountNeeded: "",
  neededByDate: "",
  settlementDueDate: "",
  note: "",
};

/** Field -> message for every problem in the form; empty when it can be sent. */
export const validateCardRequest = (form, today = todayIso()) => {
  const errors = {};
  const start = form.startDate;
  const end = form.endDate;

  if (!start) errors.startDate = "Trip start date is required.";
  if (!end) {
    errors.endDate = "Trip end date is required.";
  } else if (start && end < start) {
    errors.endDate = "Trip end date cannot be before the start date.";
  } else if (end < today) {
    errors.endDate = "This trip has already ended. A card is requested before the trip.";
  }

  if (!String(form.purpose || "").trim()) errors.purpose = "Purpose of the trip is required.";
  else if (String(form.purpose).trim().length > 200) errors.purpose = "Keep the purpose under 200 characters.";

  if (!String(form.amountNeeded ?? "").trim()) errors.amountNeeded = "Enter the amount you need on the card.";
  else if (!isValidCardAmount(form.amountNeeded)) errors.amountNeeded = "Enter an amount above zero, with at most 2 decimals.";

  // The physical card must reach the employee by the trip start.
  const neededBy = form.neededByDate;
  if (!neededBy) errors.neededByDate = "Needed-by date is required: when the card must reach you.";
  else if (neededBy < today) errors.neededByDate = "Needed-by date cannot be in the past.";
  else if (start && neededBy > start) errors.neededByDate = "The card must reach you by the trip start, so the needed-by date cannot be after it.";

  // Card expenses are submitted after the trip, within the settlement window.
  const settlement = form.settlementDueDate;
  const range = cardSettlementRange(end);
  if (!settlement) errors.settlementDueDate = "Settlement expected date is required: when you will submit the trip's card expenses.";
  else if (range && settlement < range.min) errors.settlementDueDate = "Settlement expected date must be after the trip ends.";
  else if (range && settlement > range.max) errors.settlementDueDate = `Settlement expected date must be within ${CARD_SETTLEMENT_WINDOW_DAYS} days of the trip end.`;

  if (String(form.note || "").length > 500) errors.note = "Keep the note under 500 characters.";
  return errors;
};

/** The body for POST /xms/employee/corporate-cards/requests/planned. */
export const cardRequestPayload = (form) => ({
  startDate: form.startDate,
  endDate: form.endDate,
  purpose: String(form.purpose).trim(),
  note: String(form.note || "").trim() || null,
  amountNeeded: Number(String(form.amountNeeded).replace(/,/g, "")),
  neededByDate: form.neededByDate,
  settlementDueDate: form.settlementDueDate,
});

/**
 * Display helpers for collection-performance metrics (backend
 * CurrencyCollectionPerformance). The backend sends null when a ratio has no
 * denominator or a population is empty; that is shown as "N/A" with the
 * reason, never as 0.
 */

export const NA = "N/A";

const twoDp = new Intl.NumberFormat("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const oneDp = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 1 });

/** 0-100 percentage with 2 decimals, as the backend rounds it. */
export const percentText = (v) => (v === null || v === undefined || !Number.isFinite(Number(v)) ? NA : `${twoDp.format(Number(v))}%`);

/** A day count (DSO, days to pay); fractional days keep one decimal. */
export const daysText = (v) => {
  if (v === null || v === undefined || !Number.isFinite(Number(v))) return NA;
  const n = Number(v);
  return `${oneDp.format(n)} ${n === 1 ? "day" : "days"}`;
};

/** Why each metric can be N/A (backend definitions in ReceivableReportingService#collectionPerformance). */
export const NULL_REASONS = {
  collectionRatePercent: "Nothing was open or invoiced in the period.",
  dsoDays: "Nothing was invoiced in the period.",
  averageDaysToPay: "No invoice was fully settled in the period.",
  medianDaysToPay: "No invoice was fully settled in the period.",
  paidByDueDatePercent: "No invoice fell due in the period.",
};

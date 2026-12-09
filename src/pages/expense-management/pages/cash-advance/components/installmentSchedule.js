// Installment recovery through salary: the schedule Finance sees before confirming, worked out here so it can be tested.
// Amounts are handled in minor units (paise) so the months always add up exactly to the balance.

export const DEFAULT_MAX_INSTALLMENTS = 6;

const toMinor = (v, decimals = 2) => Math.round((Number(v) || 0) * 10 ** decimals);
const fromMinor = (m, decimals = 2) => (m / 10 ** decimals).toFixed(decimals);

/** yyyy-MM for `count` consecutive months starting at `start` (yyyy-MM). */
export function monthsFrom(start, count) {
  if (!start || !(count > 0)) return [];
  const [y, m] = start.split("-").map(Number);
  return Array.from({ length: count }, (_, i) => {
    const d = new Date(Date.UTC(y, m - 1 + i, 1));
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
  });
}

/** "Jan 2027" for "2027-01". */
export function monthLabel(ym) {
  if (!ym) return "";
  const [y, m] = ym.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString("en-IN", { month: "short", year: "numeric", timeZone: "UTC" });
}

/**
 * Splits `total` evenly over `count` months; the last month takes the rounding difference, so 10,000 over 3 is
 * 3,333.33 + 3,333.33 + 3,333.34. Returns strings with `decimals` places.
 */
export function splitEvenly(total, count, decimals = 2) {
  const minor = toMinor(total, decimals);
  if (!(count > 0) || minor <= 0) return [];
  const each = Math.floor(minor / count);
  return Array.from({ length: count }, (_, i) => fromMinor(i === count - 1 ? minor - each * (count - 1) : each, decimals));
}

/** A new schedule: consecutive months from `startMonth`, split evenly. */
export function buildSchedule(total, count, startMonth, decimals = 2) {
  const amounts = splitEvenly(total, count, decimals);
  return monthsFrom(startMonth, amounts.length).map((payrollMonth, i) => ({ payrollMonth, amount: amounts[i] }));
}

/** Each row with the balance left after it, and the sum of all rows. */
export function withBalances(rows, total, decimals = 2) {
  let left = toMinor(total, decimals);
  let sum = 0;
  const out = rows.map((r) => {
    const a = toMinor(r.amount, decimals);
    sum += a;
    left -= a;
    return { ...r, balanceAfter: fromMinor(left, decimals) };
  });
  return { rows: out, sum: fromMinor(sum, decimals), difference: fromMinor(toMinor(total, decimals) - sum, decimals) };
}

/** What stops the plan being confirmed, or [] when it can be. Mirrors the server's checks. */
export function scheduleProblems(rows, total, { max = DEFAULT_MAX_INSTALLMENTS, decimals = 2 } = {}) {
  const problems = [];
  if (!rows.length) problems.push("Add at least one month.");
  if (rows.length > max) problems.push(`A plan can have at most ${max} months.`);
  rows.forEach((r, i) => {
    const n = Number(r.amount);
    if (!(n > 0)) problems.push(`Month ${i + 1}: enter an amount greater than zero.`);
    else if (!/^\d+(\.\d+)?$/.test(String(r.amount).trim()) || (String(r.amount).split(".")[1] || "").length > decimals) {
      problems.push(`Month ${i + 1}: use at most ${decimals} decimal places.`);
    }
  });
  const { difference } = withBalances(rows, total, decimals);
  if (Number(difference) !== 0) {
    problems.push(
      Number(difference) > 0
        ? `${difference} is not yet scheduled. The months must add up to the balance.`
        : `The months are ${Math.abs(Number(difference)).toFixed(decimals)} more than the balance.`,
    );
  }
  return problems;
}

/** Plain-language status of a month in a plan. */
export const INSTALLMENT_STATUS = {
  SCHEDULED: { label: "Scheduled", tone: "bg-slate-100 text-slate-700" },
  REQUESTED: { label: "Sent to Payroll", tone: "bg-sky-50 text-sky-700" },
  DEDUCTED: { label: "Deducted", tone: "bg-emerald-50 text-emerald-700" },
  SHORT: { label: "Partly deducted", tone: "bg-amber-50 text-amber-700" },
  FAILED: { label: "Not deducted", tone: "bg-rose-50 text-rose-700" },
  SKIPPED: { label: "Skipped", tone: "bg-slate-100 text-slate-500" },
  CANCELLED: { label: "Cancelled – not needed", tone: "bg-slate-100 text-slate-500" },
};

export const PLAN_STATUS = {
  ACTIVE: { label: "Active", tone: "bg-sky-50 text-sky-700" },
  COMPLETED: { label: "Completed", tone: "bg-emerald-50 text-emerald-700" },
  CANCELLED: { label: "Cancelled", tone: "bg-slate-100 text-slate-600" },
};

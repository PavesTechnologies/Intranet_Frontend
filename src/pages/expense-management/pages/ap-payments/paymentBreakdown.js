// Why AP pays less than the employee claimed, part by part, from the backend's figures (base currency):
//   claimed − company card − cash advance − written off − other = amount to pay.
// When an older backend sends no breakdown, company-card lines are summed from the line items and the rest of the
// difference is shown as "Other adjustments", so a difference is never hidden.

const num = (v) => Number(v) || 0;
const CENT = 0.005;

export const isCompanyCard = (line) => String(line?.employeePaymentMethod || "").toUpperCase() === "COMPANY_CARD";

const PAID_BY_LABEL = {
  CASH: "Cash",
  PERSONAL_CARD: "Credit / Debit card",
  UPI: "UPI",
  COMPANY_CARD: "Company card",
  OTHER: "Other",
};

/** How the employee paid for a line, in words ("Not given" when the line has no payment method). */
export const paidByLabel = (line) => PAID_BY_LABEL[String(line?.employeePaymentMethod || "").toUpperCase()] || "Not given";

/**
 * The parts of the payment for one report. `item` is the AP queue row; `lineItems` (optional) are the report's lines.
 * Returns { claimed, deductions: [{ key, label, hint, amount }], toPay, paidSoFar, remaining }.
 */
export function paymentBreakdown(item, lineItems = []) {
  const claimed = num(item?.grossAmount ?? item?.totalAmount);
  const toPay = num(item?.reimbursableAmount ?? claimed);
  const cardLines = lineItems.filter(isCompanyCard);
  const companyCard = item?.companyCardAmount != null ? num(item.companyCardAmount) : cardLines.reduce((s, l) => s + num(l.baseAmount ?? l.amount), 0);
  const cardCount = item?.companyCardLineCount != null ? num(item.companyCardLineCount) : cardLines.length;
  const advance = num(item?.advanceOffsetAmount);
  const writtenOff = num(item?.writtenOffAmount);
  // Whatever the named parts do not explain (older backend, or a later approval change), so the sum always holds.
  const other = item?.otherDeductionAmount != null
    ? num(item.otherDeductionAmount)
    : claimed - companyCard - advance - writtenOff - toPay;

  const deductions = [
    companyCard > CENT && {
      key: "companyCard",
      label: "Paid by company card",
      hint: `${cardCount} line${cardCount === 1 ? "" : "s"} the company paid directly, so not owed to the employee`,
      amount: companyCard,
    },
    advance > CENT && {
      key: "advance",
      label: "Covered by cash advance",
      hint: "The employee already received this as an advance",
      amount: advance,
    },
    writtenOff > CENT && {
      key: "writtenOff",
      label: "Written off",
      hint: "Too small to pay (under ₹1)",
      amount: writtenOff,
    },
    Math.abs(other) > CENT && {
      key: "other",
      label: other > 0 ? "Other adjustments" : "Other additions",
      hint: "Changes made at approval or verification",
      amount: Math.abs(other),
      plus: other < 0,
    },
  ].filter(Boolean);

  const paidSoFar = num(item?.paidAmount);
  return { claimed, deductions, toPay, paidSoFar, remaining: Math.max(0, toPay - paidSoFar) };
}

/** One short line for a table cell, e.g. "₹10,750 claimed − ₹8,000 company card". Null when nothing was taken off. */
export function breakdownSummary(item, formatMoney, currency) {
  const b = paymentBreakdown(item);
  if (!b.deductions.length) return null;
  const SHORT = { companyCard: "company card", advance: "cash advance", writtenOff: "written off", other: "adjustments" };
  return `${formatMoney(b.claimed, currency)} claimed ${b.deductions
    .map((d) => `${d.plus ? "+" : "−"} ${formatMoney(d.amount, currency)} ${SHORT[d.key]}`)
    .join(" ")}`;
}

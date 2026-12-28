/**
 * Rupee display formatters for the Financial Overview page. Amounts are stored in INR and shown as they are, in
 * the Indian numbering system, the same currency as the Expense and AP dashboards.
 */
export const CURRENCY_CODE = "INR";

const fullInr = new Intl.NumberFormat("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const wholeInr = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 });

function trim(n, digits) {
  return Number(n.toFixed(digits)).toString();
}

function signOf(value, signed) {
  return value < 0 ? "−" : signed && value > 0 ? "+" : "";
}

/** Full rupees with paise, Indian grouping, e.g. "₹1,21,93,786.00". */
export function formatInrFull(amount, { signed = false } = {}) {
  const value = Number(amount) || 0;
  return `${signOf(value, signed)}₹${fullInr.format(Math.abs(value))}`;
}

/**
 * Short rupees for charts, cards and tight spaces, in Indian units:
 * "₹850", "₹12.5K" (thousand), "₹45.6L" (lakh = 1,00,000), "₹3.2Cr" (crore = 1,00,00,000), "₹1,250Cr".
 */
export function formatInrCompact(amount, { signed = false } = {}) {
  const value = Number(amount) || 0;
  const abs = Math.abs(value);
  let body;
  if (abs >= 1e10) body = `${wholeInr.format(Math.round(abs / 1e7))}Cr`;
  else if (abs >= 1e7) body = `${trim(abs / 1e7, 2)}Cr`;
  else if (abs >= 1e5) body = `${trim(abs / 1e5, 1)}L`;
  else if (abs >= 1e3) body = `${trim(abs / 1e3, 1)}K`;
  else body = wholeInr.format(abs);
  return `${signOf(value, signed)}₹${body}`;
}

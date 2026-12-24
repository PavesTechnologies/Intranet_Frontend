/**
 * USD display formatters for the Financial Overview page.
 * The mock ledgers are stored in rupees; every amount is converted to US dollars
 * at a single reference rate before display.
 */
export const INR_PER_USD = 84;

const toUsd = (amount) => (Number(amount) || 0) / INR_PER_USD;

const fullUsd = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const wholeUsd = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });

function trim(n, digits) {
  return Number(n.toFixed(digits)).toString();
}

function signOf(value, signed) {
  return value < 0 ? "−" : signed && value > 0 ? "+" : "";
}

/** Full USD with cents, e.g. "$145,164.12". */
export function formatUsdFull(amount, { signed = false } = {}) {
  const value = toUsd(amount);
  return `${signOf(value, signed)}$${fullUsd.format(Math.abs(value))}`;
}

/** Short USD for charts, cards and tight spaces, e.g. "$145.2K", "$1.25M", "$3.4B", "$1.2T". */
export function formatUsdCompact(amount, { signed = false } = {}) {
  const value = toUsd(amount);
  const abs = Math.abs(value);
  let body;
  if (abs >= 1e12) body = `${trim(abs / 1e12, 2)}T`;
  else if (abs >= 1e9) body = `${trim(abs / 1e9, 2)}B`;
  else if (abs >= 1e6) body = `${trim(abs / 1e6, 2)}M`;
  else if (abs >= 1e3) body = `${trim(abs / 1e3, 1)}K`;
  else body = wholeUsd.format(abs);
  return `${signOf(value, signed)}$${body}`;
}

/**
 * Indian digit grouping (lakh/crore) with 2 decimal places, no currency
 * symbol — e.g. 145000 -> "1,45,000.00". Returns "" for blank/non-numeric
 * input so callers can fall back to their own placeholder.
 */
export function formatIndianNumber(amount) {
  if (amount === "" || amount === null || amount === undefined) return "";
  const value = Number(amount);
  if (Number.isNaN(value)) return "";
  return new Intl.NumberFormat("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}

export function isValidCurrency(currency) {
  if (!currency || typeof currency !== "string" || currency.trim().length !== 3) return false;
  try {
    new Intl.NumberFormat("en-US", { style: "currency", currency: currency.trim().toUpperCase() });
    return true;
  } catch {
    return false;
  }
}

export function formatCurrency(amount, currency = "INR") {
  const value = Number(amount) || 0;
  const normalizedCurrency = String(currency || "INR").trim().toUpperCase();
  try {
    const localeMap = {
      INR: "en-IN",
      USD: "en-US",
      EUR: "en-IE",
      GBP: "en-GB",
      AUD: "en-AU",
      CAD: "en-CA",
      SGD: "en-SG",
      JPY: "ja-JP",
      AED: "ar-AE",
    };
    const locale = localeMap[normalizedCurrency] || "en-US";
    return new Intl.NumberFormat(locale, {
      style: "currency",
      currency: normalizedCurrency,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(value);
  } catch {
    const symbol = normalizedCurrency === "INR" ? "₹" : `${normalizedCurrency} `;
    const locale = normalizedCurrency === "INR" ? "en-IN" : "en-US";
    return `${symbol}${new Intl.NumberFormat(locale, {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(value)}`;
  }
}

/**
 * Money in the currency's own precision (ISO 4217 minor units: JPY 0, INR / USD 2, KWD 3) — e.g. ₹8,325.00,
 * $100.00, ¥100, KWD 10.500. Display only: a value carrying more decimals than the currency's minor unit (up to 2,
 * the precision AR stores) is shown as is, never rounded away. formatCurrency (always 2 decimals) is unchanged.
 */
export function formatCurrencyPrecise(amount, currency = "INR") {
  if (amount === null || amount === undefined || amount === "") return "—";
  const value = Number(amount);
  if (!Number.isFinite(value)) return "—";
  const code = String(currency || "INR").trim().toUpperCase();
  try {
    const digits = new Intl.NumberFormat("en-US", { style: "currency", currency: code }).resolvedOptions().maximumFractionDigits;
    const locale = code === "INR" ? "en-IN" : "en-US";
    return new Intl.NumberFormat(locale, {
      style: "currency",
      currency: code,
      minimumFractionDigits: digits,
      maximumFractionDigits: Math.max(digits, 2),
    }).format(value);
  } catch {
    return formatCurrency(value, code);
  }
}

/** An exchange rate exactly as the backend sent it (no rounding or truncation). */
export const formatExchangeRate = (rate) => (rate === null || rate === undefined || rate === "" ? "—" : String(rate));

const SHORT_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/**
 * Accepts an ISO date string ("2026-10-01..."), a Java LocalDate
 * tuple ([year, month, day], 1-indexed month), a comma-separated
 * date string ("2026,10,1"), or a Date object.
 * Returns formatted string "DD MMM YYYY" (e.g. "01 Oct 2026")
 * without introducing any timezone shifts for local dates.
 */
export function formatDisplayDate(value) {
  if (value === null || value === undefined || value === "") return "—";

  let year;
  let month;
  let day;

  if (Array.isArray(value)) {
    [year, month, day] = value;
  } else if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return "—";
    year = value.getFullYear();
    month = value.getMonth() + 1;
    day = value.getDate();
  } else if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed) return "—";

    if (trimmed.includes(",")) {
      const parts = trimmed.split(",").map((p) => parseInt(p.trim(), 10)).filter((p) => !isNaN(p));
      if (parts.length >= 3) {
        [year, month, day] = parts;
      }
    } else {
      const isoMatch = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})/);
      if (isoMatch) {
        year = Number(isoMatch[1]);
        month = Number(isoMatch[2]);
        day = Number(isoMatch[3]);
      } else {
        const parsed = new Date(trimmed);
        if (Number.isNaN(parsed.getTime())) return trimmed;
        year = parsed.getFullYear();
        month = parsed.getMonth() + 1;
        day = parsed.getDate();
      }
    }
  } else {
    return String(value);
  }

  if (
    year == null ||
    month == null ||
    day == null ||
    Number.isNaN(Number(year)) ||
    Number.isNaN(Number(month)) ||
    Number.isNaN(Number(day))
  ) {
    return String(value);
  }

  const monthIdx = Number(month) - 1;
  const monthName = SHORT_MONTHS[monthIdx];
  if (!monthName) return String(value);

  const dayStr = String(day).padStart(2, "0");
  return `${dayStr} ${monthName} ${year}`;
}

/**
 * Formats a timestamp as "YYYY/MM/DD HH:mm" (24-hour clock), e.g. "2026/12/08 16:07".
 * Accepts a Java LocalDateTime tuple ([y, m, d, h, min, s, nanos], 1-indexed month),
 * a comma-separated string ("2026,12,8,16,7"), an ISO string, epoch millis, or a Date.
 * Returns "—" when the value is missing or cannot be parsed.
 */
export function formatDateTime24(value) {
  if (value === null || value === undefined || value === "") return "—";

  let date;
  if (Array.isArray(value)) {
    const [y, m, d, h = 0, min = 0, s = 0] = value.map(Number);
    date = new Date(y, m - 1, d, h, min, s);
  } else if (typeof value === "string" && value.includes(",")) {
    const [y, m, d, h = 0, min = 0, s = 0] = value.split(",").map((p) => Number(p.trim()));
    date = new Date(y, m - 1, d, h, min, s);
  } else if (value instanceof Date) {
    date = value;
  } else {
    date = new Date(value);
  }

  if (Number.isNaN(date.getTime())) return "—";

  const pad = (n) => String(n).padStart(2, "0");
  return `${date.getFullYear()}/${pad(date.getMonth() + 1)}/${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function formatDisplayDateTime(value) {
  if (value === null || value === undefined || value === "") return "—";

  let date;
  if (Array.isArray(value)) {
    const [year, month, day, hour = 0, minute = 0, second = 0] = value;
    if (year == null || month == null || day == null) return "—";
    date = new Date(year, month - 1, day, hour, minute, second);
  } else if (typeof value === "string") {
    const trimmed = value.trim();
    if (trimmed.includes(",")) {
      const parts = trimmed.split(",").map((p) => parseInt(p.trim(), 10)).filter((p) => !isNaN(p));
      if (parts.length >= 3) {
        const [y, m, d, h = 0, min = 0, s = 0] = parts;
        date = new Date(y, m - 1, d, h, min, s);
      } else {
        date = new Date(trimmed);
      }
    } else {
      date = new Date(trimmed);
    }
  } else if (value instanceof Date) {
    date = value;
  } else {
    return String(value);
  }

  if (!date || Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

// PMS formats project-duration dates as "09-Sep-2026" (see the
// /available-projects projectDuration string) — normalized to the
// application's "DD MMM YYYY"; anything else goes through formatDisplayDate.
const PMS_DURATION_DATE = /^(\d{1,2})[-\s/]([A-Za-z]{3})[A-Za-z]*[-\s/](\d{4})$/;

function formatDurationDate(value) {
  const match = String(value).trim().match(PMS_DURATION_DATE);
  if (!match) return formatDisplayDate(value);
  const [, day, month, year] = match;
  return `${day.padStart(2, "0")} ${month.charAt(0).toUpperCase()}${month.slice(1).toLowerCase()} ${year}`;
}

/**
 * Project Duration — the PMS project period (never billing/payment dates).
 * Prefers the project's own projectDuration string ("09-Sep-2026 to
 * 23-Dec-2026"), falling back to its startDate/endDate. Returns
 * "09 Sep 2026 – 23 Dec 2026", or "" when the project has no duration.
 */
export function formatProjectDuration(project = {}) {
  const { projectDuration, startDate, endDate } = project || {};
  if (typeof projectDuration === "string" && projectDuration.trim()) {
    const parts = projectDuration
      .split(/\s+to\s+|\s+[–-]\s+/i)
      .map((part) => part.trim())
      .filter(Boolean);
    return parts.length === 2
      ? `${formatDurationDate(parts[0])} – ${formatDurationDate(parts[1])}`
      : projectDuration.trim();
  }
  if (startDate || endDate) {
    return `${startDate ? formatDisplayDate(startDate) : "—"} – ${endDate ? formatDisplayDate(endDate) : "Ongoing"}`;
  }
  return "";
}

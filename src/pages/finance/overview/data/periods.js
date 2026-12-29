/**
 * Date and reporting-period helpers for the Financial Overview dashboard.
 *
 * All dates are ISO "YYYY-MM-DD" strings, compared lexicographically and
 * computed in UTC so results never depend on the viewer's time zone.
 * Financial years run April – March (Indian FY).
 */

/**
 * Today, as the dashboard reckons it: no period may run past it, and the
 * current month, quarter and year are all shown "to date".
 *
 * Read once, when the module loads. A session left open across midnight keeps
 * yesterday's date until it is reloaded, which is what the figures on screen
 * were fetched against anyway.
 */
export const AS_OF = new Date().toISOString().slice(0, 10);

/**
 * Earliest date that can be selected. Each module's service decides how far
 * its own history really goes and returns nothing for a period before that;
 * this only bounds the picker, so it is deliberately generous.
 */
export const SELECTABLE_START = `${Number(AS_OF.slice(0, 4)) - 3}-04-01`;

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const toDate = (iso) => new Date(`${iso}T00:00:00Z`);
const toIso = (d) => d.toISOString().slice(0, 10);

export function addDays(iso, days) {
  const d = toDate(iso);
  d.setUTCDate(d.getUTCDate() + days);
  return toIso(d);
}

export function diffDays(a, b) {
  return Math.round((toDate(a) - toDate(b)) / 86400000);
}

export function monthStart(iso) {
  return `${iso.slice(0, 7)}-01`;
}

export function addMonths(iso, months) {
  const d = toDate(monthStart(iso));
  d.setUTCMonth(d.getUTCMonth() + months);
  return toIso(d);
}

export function monthEnd(iso) {
  return addDays(addMonths(iso, 1), -1);
}

export const minIso = (a, b) => (a < b ? a : b);
export const maxIso = (a, b) => (a > b ? a : b);
export const inRange = (iso, range) => !!iso && iso >= range.start && iso <= range.end;

export function monthLabel(iso, withYear = true) {
  const m = MONTHS[Number(iso.slice(5, 7)) - 1];
  return withYear ? `${m} ${iso.slice(0, 4)}` : m;
}

/** "Oct 2026" style axis label, abbreviated year: "Oct '26". */
export function monthAxisLabel(iso) {
  return `${MONTHS[Number(iso.slice(5, 7)) - 1]} '${iso.slice(2, 4)}`;
}

/** FY start year for a date: 2026-02-10 → 2025 (FY 2025-26). */
export function fyStartYear(iso) {
  const y = Number(iso.slice(0, 4));
  return Number(iso.slice(5, 7)) >= 4 ? y : y - 1;
}

export function fyLabel(startYear) {
  return `FY ${startYear}-${String(startYear + 1).slice(2)}`;
}

/** Month starts covering [start, end]. */
export function monthsBetween(start, end) {
  const out = [];
  for (let m = monthStart(start); m <= end; m = addMonths(m, 1)) out.push(m);
  return out;
}

// ---------------------------------------------------------------------------
// Period options for the Month / Quarter / Year selector
// ---------------------------------------------------------------------------

function clip(period) {
  const end = minIso(period.naturalEnd, AS_OF);
  return { ...period, end, partial: end < period.naturalEnd };
}

// The first financial year that starts on or after SELECTABLE_START (FY 2026-27, not FY 2025-26).
// Quarters and years start here, so none of them carries a 2025 FY label.
const FIRST_FY = fyStartYear(SELECTABLE_START) + (`${fyStartYear(SELECTABLE_START)}-04-01` < SELECTABLE_START ? 1 : 0);
const FIRST_FY_START = `${FIRST_FY}-04-01`;

function buildMonthPeriods() {
  return monthsBetween(SELECTABLE_START, AS_OF)
    .map((start) => clip({ id: `m-${start.slice(0, 7)}`, label: monthLabel(start), start, naturalEnd: monthEnd(start) }))
    .reverse();
}

function buildQuarterPeriods() {
  const out = [];
  for (let start = FIRST_FY_START; start <= AS_OF; start = addMonths(start, 3)) {
    const fy = fyStartYear(start);
    const q = Math.floor(((Number(start.slice(5, 7)) + 8) % 12) / 3) + 1;
    out.push(
      clip({
        id: `q-${fy}-${q}`,
        label: `Q${q} ${fyLabel(fy)} (${monthLabel(start, false)} – ${monthLabel(addMonths(start, 2), false)})`,
        start,
        naturalEnd: addDays(addMonths(start, 3), -1),
      })
    );
  }
  return out.reverse();
}

function buildYearPeriods() {
  const out = [];
  for (let fy = FIRST_FY; fy <= fyStartYear(AS_OF); fy += 1) {
    out.push(clip({ id: `y-${fy}`, label: fyLabel(fy), start: `${fy}-04-01`, naturalEnd: `${fy + 1}-03-31` }));
  }
  return out.reverse();
}

export const GRANULARITIES = [
  { key: "month", label: "Monthly", shiftMonths: 1 },
  { key: "quarter", label: "Quarterly", shiftMonths: 3 },
  { key: "year", label: "Yearly", shiftMonths: 12 },
  { key: "custom", label: "Custom", shiftMonths: 0 },
];

export const PERIODS = {
  month: buildMonthPeriods(),
  quarter: buildQuarterPeriods(),
  year: buildYearPeriods(),
};

export const DEFAULT_GRANULARITY = "month";

export function findPeriod(granularity, id) {
  const list = PERIODS[granularity] ?? [];
  return list.find((p) => p.id === id) ?? list[0];
}

/**
 * Comparison period. For calendar periods it is the previous period of the same
 * type, trimmed to the same number of elapsed days (so a month-to-date is
 * compared like-for-like with the same days of the previous month). For a
 * custom range it is the equally long range immediately before it.
 */
export function previousRange(range, granularity) {
  const length = diffDays(range.end, range.start);
  const shift = GRANULARITIES.find((g) => g.key === granularity)?.shiftMonths ?? 0;
  if (!shift) {
    const end = addDays(range.start, -1);
    return { start: addDays(end, -length), end };
  }
  const start = addMonths(range.start, -shift);
  const naturalEnd = addDays(range.start, -1);
  return { start, end: minIso(addDays(start, length), naturalEnd) };
}

/**
 * Months drawn on trend charts: every month of the selected range, extended
 * back so a chart always shows at least six months of context. Months inside
 * the selected range are flagged `selected` (the chart highlights them).
 */
export function trendMonths(range, minMonths = 6) {
  const months = monthsBetween(range.start, range.end);
  const first = months.length >= minMonths ? months[0] : addMonths(monthStart(range.end), -(minMonths - 1));
  return monthsBetween(first, range.end).map((m) => ({
    key: m,
    label: monthAxisLabel(m),
    range: { start: maxIso(m, "0000-01-01"), end: minIso(monthEnd(m), AS_OF) },
    selected: m >= monthStart(range.start),
    partial: monthEnd(m) > AS_OF,
  }));
}

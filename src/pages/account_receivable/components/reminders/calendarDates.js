/**
 * Date arithmetic for the reminder calendar. Reminders carry a date only
 * (LocalDate scheduledDate, no time of day), so every value here is an ISO
 * "yyyy-MM-dd" string handled in local calendar terms — never through UTC,
 * which would shift dates across a day boundary.
 */

export const CALENDAR_VIEWS = Object.freeze({ MONTH: "month", WEEK: "week", DAY: "day" });

/** Weeks start on Monday (ISO 8601). */
export const WEEKDAY_LABELS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
export const MONTH_LABELS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

const ISO = /^(\d{4})-(\d{2})-(\d{2})$/;

export const isIsoDate = (v) => {
  const m = typeof v === "string" && v.match(ISO);
  if (!m) return false;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return d.getFullYear() === Number(m[1]) && d.getMonth() === Number(m[2]) - 1 && d.getDate() === Number(m[3]);
};

/** "yyyy-MM-dd" → local Date at midnight. */
export const fromIso = (iso) => {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d);
};

export const toIso = (date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

export const addDays = (iso, n) => {
  const d = fromIso(iso);
  d.setDate(d.getDate() + n);
  return toIso(d);
};

/** Same day-of-month n months later, clamped to the month's last day (31 Jan + 1 → 28/29 Feb). */
export const addMonths = (iso, n) => {
  const d = fromIso(iso);
  const day = d.getDate();
  const target = new Date(d.getFullYear(), d.getMonth() + n, 1);
  const last = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
  target.setDate(Math.min(day, last));
  return toIso(target);
};

/** Monday of the week containing iso. */
export const startOfWeek = (iso) => {
  const d = fromIso(iso);
  const offset = (d.getDay() + 6) % 7; // Mon=0 … Sun=6
  return addDays(iso, -offset);
};

export const startOfMonth = (iso) => `${iso.slice(0, 8)}01`;
export const endOfMonth = (iso) => {
  const d = fromIso(iso);
  return toIso(new Date(d.getFullYear(), d.getMonth() + 1, 0));
};

/** Inclusive list of ISO dates from start to end. */
export const daysBetween = (start, end) => {
  const out = [];
  for (let d = start; d <= end; d = addDays(d, 1)) out.push(d);
  return out;
};

/**
 * The dates a view shows for the anchor date — the whole grid, so the month
 * view includes the previous / next month's spillover days (always full weeks).
 * → { start, end, days }.
 */
export const visibleRange = (view, anchor) => {
  if (view === CALENDAR_VIEWS.DAY) return { start: anchor, end: anchor, days: [anchor] };
  if (view === CALENDAR_VIEWS.WEEK) {
    const start = startOfWeek(anchor);
    const end = addDays(start, 6);
    return { start, end, days: daysBetween(start, end) };
  }
  const start = startOfWeek(startOfMonth(anchor));
  const end = addDays(startOfWeek(endOfMonth(anchor)), 6);
  return { start, end, days: daysBetween(start, end) };
};

/** Anchor date one step back/forward in the view (month, week or day). */
export const stepAnchor = (view, anchor, dir) => {
  if (view === CALENDAR_VIEWS.MONTH) return addMonths(anchor, dir);
  if (view === CALENDAR_VIEWS.WEEK) return addDays(anchor, 7 * dir);
  return addDays(anchor, dir);
};

const SHORT_MONTHS = MONTH_LABELS.map((m) => m.slice(0, 3));

/** Heading for the visible period: "December 2026", "30 Nov – 06 Dec 2026", "Friday, 04 Dec 2026". */
export const periodLabel = (view, anchor) => {
  const d = fromIso(anchor);
  if (view === CALENDAR_VIEWS.MONTH) return `${MONTH_LABELS[d.getMonth()]} ${d.getFullYear()}`;
  const fmt = (iso, withYear) => {
    const x = fromIso(iso);
    return `${String(x.getDate()).padStart(2, "0")} ${SHORT_MONTHS[x.getMonth()]}${withYear ? ` ${x.getFullYear()}` : ""}`;
  };
  if (view === CALENDAR_VIEWS.WEEK) {
    const { start, end } = visibleRange(view, anchor);
    return `${fmt(start, start.slice(0, 4) !== end.slice(0, 4))} – ${fmt(end, true)}`;
  }
  return `${d.toLocaleDateString("en-GB", { weekday: "long" })}, ${fmt(anchor, true)}`;
};

/**
 * Intersects the visible grid with an optional user date range (either bound
 * may be empty). → { start, end } or null when they do not overlap.
 */
export const effectiveRange = ({ start, end }, from, to) => {
  const s = from && from > start ? from : start;
  const e = to && to < end ? to : end;
  return s <= e ? { start: s, end: e } : null;
};

/** Groups items by scheduledDate → Map(iso → items[]), keeping the backend's order. */
export const groupByDate = (items) => {
  const map = new Map();
  for (const item of items) {
    if (!item.scheduledDate) continue;
    if (!map.has(item.scheduledDate)) map.set(item.scheduledDate, []);
    map.get(item.scheduledDate).push(item);
  }
  return map;
};

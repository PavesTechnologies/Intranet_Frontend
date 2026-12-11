/**
 * Rule-based intent matching for the intranet assistant.
 *
 * Pure and synchronous so it can be unit-tested: `matchIntent(text)` returns
 * the first intent whose rule matches, or null. Rules are ordered from most to
 * least specific (e.g. "apply leave" must win over the generic "leave" page).
 */

const has = (t, ...words) => words.some((w) => t.includes(w));

export const INTENT_RULES = [
  { id: "tour", test: (t) => has(t, "tour", "walkthrough", "guide me", "show me around") },
  { id: "applyLeave", test: (t) => has(t, "leave", "time off", "day off") && has(t, "apply", "request", "take", "book", "submit", "how do i") },
  { id: "onLeaveToday", test: (t) => (has(t, "who", "anyone", "everyone", "team") && has(t, "leave", "off", "absent", "out")) || has(t, "on leave today", "out today", "absent today") },
  { id: "leaveBalance", test: (t) => has(t, "leave", "leaves") && has(t, "balance", "left", "remaining", "how many", "available", "have") },
  { id: "holidays", test: (t) => has(t, "holiday", "public holiday", "day off calendar") },
  { id: "celebrations", test: (t) => has(t, "birthday", "anniversar", "joinee", "new joiner", "celebrat") },
  { id: "hours", test: (t) => has(t, "hour", "timesheet", "time sheet") && has(t, "how many", "logged", "this month", "total", "my hours", "worked") },
  { id: "timesheet", test: (t) => has(t, "timesheet", "time sheet", "log hours", "log time", "fill hours", "enter hours") },
  { id: "tasks", test: (t) => has(t, "task", "my work", "to do", "todo") },
  { id: "projects", test: (t) => has(t, "project") },
  { id: "leavePage", test: (t) => has(t, "leave") },
  { id: "profile", test: (t) => has(t, "profile", "my details", "my info", "personal details") },
  { id: "thanks", test: (t) => has(t, "thank", "thx", "great", "awesome", "cool") && t.length < 40 },
  { id: "help", test: (t) => has(t, "help", "what can you do", "options", "menu") },
  { id: "greet", test: (t) => /^(hi|hello|hey|hii+|yo|good (morning|afternoon|evening))\b/.test(t) },
];

export function normalize(text) {
  return String(text || "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s']/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Intents that answer with the signed-in user's OWN data. The data always comes from the
 * login token, so a question about someone else must never reach these handlers: it would
 * show the user's own numbers under the other person's name.
 */
export const PERSONAL_INTENTS = new Set(["leaveBalance", "hours", "projects", "tasks", "profile"]);

// Words that look like "<word>'s" or "for <word>" but don't refer to another person.
const NOT_A_PERSON = new Set([
  "what", "who", "it", "that", "there", "here", "let", "how", "where", "when", "today", "tomorrow",
  "yesterday", "month", "week", "year", "company", "me", "my", "i", "this", "next", "last", "the",
  "a", "an", "current", "previous", "past", "all", "now", "leave", "leaves", "time", "work", "day",
  "days", "hours", "january", "february", "march", "april", "may", "june", "july", "august",
  "september", "october", "november", "december", "jan", "feb", "mar", "apr", "jun", "jul", "aug",
  "sep", "sept", "oct", "nov", "dec",
  // after "does/did/has/is": "has been logged", "is pending", "is there any"
  "been", "not", "still", "already", "any", "left", "remaining", "available", "approved", "pending",
  "rejected", "submitted", "logged", "your", "we", "you",
]);

/** True when a (normalized) question asks about someone other than the signed-in user. */
export function mentionsOtherPerson(t) {
  if (/\b(his|her|hers|their|him|them|he|she)\b/.test(t)) return true;
  if (/\b(employee|emp|user|id|staff)\s*#?\s*\d+/.test(t)) return true;
  if (/\b(colleague|colleagues|someone|somebody|teammate|teammates|my team|another employee|other employee|other employees|my manager|everyone's|team's)\b/.test(t)) return true;
  for (const [, word] of t.matchAll(/\b([\p{L}]+)'s\b/gu)) {
    if (!NOT_A_PERSON.has(word)) return true;
  }
  for (const [, word] of t.matchAll(/\b(?:of|for)\s+([\p{L}]+)/gu)) {
    if (!NOT_A_PERSON.has(word) && !/^\d/.test(word)) return true;
  }
  // "how many leaves does priya have", "how many hours has ravi logged"
  for (const [, word] of t.matchAll(/\b(?:does|did|has|had|is|was)\s+([\p{L}]+)/gu)) {
    if (!NOT_A_PERSON.has(word)) return true;
  }
  return false;
}

export function matchIntent(text) {
  const t = normalize(text);
  if (!t) return null;
  const rule = INTENT_RULES.find((r) => r.test(t));
  if (!rule) return null;
  if (PERSONAL_INTENTS.has(rule.id) && mentionsOtherPerson(t)) return "otherPerson";
  return rule.id;
}

/** Starter prompts shown as chips. */
export const SUGGESTIONS = [
  "What's my leave balance?",
  "Who's on leave today?",
  "Upcoming holidays",
  "How many hours this month?",
  "Upcoming birthdays",
  "Apply for leave",
];

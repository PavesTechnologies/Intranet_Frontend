import { useEffect, useState } from "react";
import api from "@/api/axiosInstance";
import { XMS_BASE_URL } from "@/pages/expense-management/api/xmsBaseUrl";

/**
 * Corporate cards (XMS CorporateCardController / EmployeeCorporateCardController).
 * Only the last 4 digits of a card ever travel through these calls.
 */
const config = (params) => ({
  baseURL: XMS_BASE_URL,
  params,
  headers: { Authorization: `Bearer ${localStorage.getItem("token")}` },
});

const unwrap = (res) => res?.data?.data ?? res?.data ?? null;

const ADMIN = "/xms/admin/corporate-cards";

export const corporateCardApi = {
  // Admin / Finance (Finance Executive: read only)
  list: () => api.get(ADMIN, config()).then(unwrap),
  create: (payload) => api.post(ADMIN, payload, config()).then(unwrap),
  update: (cardId, payload) => api.put(`${ADMIN}/${cardId}`, payload, config()).then(unwrap),
  remove: (cardId) => api.delete(`${ADMIN}/${cardId}`, config()),
  changeStatus: (cardId, status, reason) => api.put(`${ADMIN}/${cardId}/status`, { status, reason }, config()).then(unwrap),
  assign: (cardId, payload) => api.post(`${ADMIN}/${cardId}/assign`, payload, config()).then(unwrap),
  unassign: (cardId, payload) => api.post(`${ADMIN}/${cardId}/unassign`, payload, config()).then(unwrap),
  // Set, change or remove (both ids null) the trip of the card's current holder, without taking the card back.
  linkTrip: (cardId, payload) => api.put(`${ADMIN}/${cardId}/trip`, payload, config()).then(unwrap),
  history: (cardId) => api.get(`${ADMIN}/${cardId}/assignments`, config()).then(unwrap),
  // Change the spending limit of the card's current holder (spendLimit null removes it); reason is shown to them.
  changeSpendLimit: (cardId, spendLimit, reason) =>
    api.put(`${ADMIN}/${cardId}/spend-limit`, { spendLimit, reason }, config()).then(unwrap),
  // Finance: every expense charged on the card during one issue, with the trip's requested amount and the total used.
  transactions: (assignmentId) => api.get(`${ADMIN}/assignments/${assignmentId}/transactions`, config()).then(unwrap),
  // The employee's open trips a card can be given for (card requests and expense reports; never cash advances).
  tripOptions: (employeeId) => api.get(`${ADMIN}/trip-options`, config({ employeeId })).then(unwrap),

  // Employee: own cards, or the report owner's cards. With a date, each card says if it can be used that day.
  myCards: ({ reportId, date } = {}) =>
    api.get("/xms/employee/corporate-cards", config({ reportId: reportId || undefined, date: date || undefined })).then(unwrap),

  // Report owner, reviewers and Finance: how much of each company card's spending limit a report has used.
  limitsForReport: (reportId) =>
    api.get("/xms/employee/corporate-cards/limits", config({ reportId })).then(unwrap),

  // A card is never requested from a cash advance or an expense report: only from the standalone "Request a company
  // card" form. Employee: send a company card request (response requestId = the card request id, kind CARD_REQUEST);
  // and their recent requests.
  requestUpcomingTrip: (payload) => api.post("/xms/employee/corporate-cards/requests/planned", payload, config()).then(unwrap),
  // Employee: "I've handed this card back" - Finance is notified and confirms by unassigning.
  reportHandedBack: (assignmentId, note) =>
    api.post(`/xms/employee/corporate-cards/${assignmentId}/handed-back`, { note: note || null }, config()).then(unwrap),
  myUpcomingTripRequests:() => api.get("/xms/employee/corporate-cards/requests/planned", config()).then(unwrap),
  // Finance: employees' card requests still waiting for a card.
  pendingRequests: () => api.get(`${ADMIN}/requests`, config()).then(unwrap),
  // Finance: every request that reached Finance (last 60 days), waiting or not; stage CARD_ASSIGNED + assignedCard once given.
  financeRequestHistory: () => api.get(`${ADMIN}/requests/history`, config()).then(unwrap),
  // Finance: one upcoming-trip request, opened from the notification.
  cardRequest: (requestId) => api.get(`${ADMIN}/requests/${requestId}`, config()).then(unwrap),
  // Employee, their reporting manager, Finance: one request on its own page (stage, card story, card's line items).
  requestDetails: (requestId) =>
    api.get(`/xms/employee/corporate-cards/requests/${requestId}/details`, config()).then(unwrap),
  // Finance: requests still with the employees' reporting managers (read only: what is coming).
  awaitingManagerRequests: () => api.get(`${ADMIN}/requests/awaiting-manager`, config()).then(unwrap),
  // Finance: decline a request the manager approved; the reason is shown to the employee, who may ask again.
  declineRequest: (requestId, reason) =>
    api.post(`${ADMIN}/requests/${requestId}/decline`, { note: reason }, config()).then(unwrap),

  // Manager: cards their direct reports hold now.
  teamCards: () => api.get("/xms/manager/corporate-cards", config()).then(unwrap),
  // Reporting manager: card requests from direct reports waiting for their approval (approved ones go to Finance).
  managerRequests: () => api.get("/xms/manager/corporate-cards/requests", config()).then(unwrap),
  // Reporting manager: every request from direct reports (last 60 days), whatever its stage, incl. cards assigned.
  managerRequestHistory: () => api.get("/xms/manager/corporate-cards/requests/history", config()).then(unwrap),
  approveRequest: (requestId, note) =>
    api.post(`/xms/manager/corporate-cards/requests/${requestId}/approve`, { note: note || null }, config()).then(unwrap),
  rejectRequest: (requestId, reason) =>
    api.post(`/xms/manager/corporate-cards/requests/${requestId}/reject`, { note: reason }, config()).then(unwrap),
};

/**
 * Company card requests (CCR-YYYY-NNNN): the card flow on its own, separate from cash advances. Created by the
 * standalone "Request a company card" form (corporateCardApi.requestUpcomingTrip); each has its own status, approved
 * limit, spend, overspend and the overspend recoveries Finance records when the card comes back.
 */
const asList = (d) => (Array.isArray(d) ? d : []);
// Repeated ?status=A&status=B (no [] brackets), as the server expects.
const statusParams = (statuses) => {
  const list = (Array.isArray(statuses) ? statuses : [statuses]).filter(Boolean);
  if (!list.length) return undefined;
  const p = new URLSearchParams();
  list.forEach((s) => p.append("status", s));
  return p;
};
export const cardRequestApi = {
  // Employee: their own card requests.
  mine: () => api.get("/xms/employee/card-requests", config()).then(unwrap).then(asList),
  get: (id) => api.get(`/xms/employee/card-requests/${id}`, config()).then(unwrap),
  // Employee: withdraw a request still waiting for approval (status REQUESTED).
  cancel: (id, reason) => api.post(`/xms/employee/card-requests/${id}/cancel`, { reason: reason || null }, config()).then(unwrap),
  // Finance: every card request, optionally only some statuses.
  financeList: (statuses) =>
    api.get("/xms/finance/card-requests", config(statusParams(statuses))).then(unwrap).then(asList),
  // Finance: recover overspend on a request in SETTLEMENT_PENDING.
  recordRecovery: (id, payload) => api.post(`/xms/finance/card-requests/${id}/recoveries`, payload, config()).then(unwrap),
  // Finance: card KPIs for a period (yyyy-mm-dd), with a monthly spent / recovered series.
  summary: ({ from, to } = {}) =>
    api.get("/xms/finance/card-requests/summary", config({ from: from || undefined, to: to || undefined })).then(unwrap),
};

/**
 * Corporate Cards link that opens a waiting request's assign dialog (the same link as Finance's notification). A company
 * card request (kind CARD_REQUEST) carries tripType=CARD_REQUEST&tripId=<card request id>; older upcoming-trip requests
 * use ?cardRequestId=.
 */
export const cardRequestAssignLink = (r) => {
  const base = "/expense-management/corporate-cards";
  if (r?.kind === "CARD_REQUEST") {
    return `${base}?cardRequestFor=${encodeURIComponent(r.employeeId)}&tripType=CARD_REQUEST&tripId=${encodeURIComponent(r.tripId || r.requestId)}`;
  }
  return r?.kind === "UPCOMING_TRIP" || !r?.tripId
    ? `${base}?cardRequestId=${encodeURIComponent(r?.requestId)}`
    : `${base}?cardRequestFor=${encodeURIComponent(r.employeeId)}&tripType=${encodeURIComponent(r.kind)}&tripId=${encodeURIComponent(r.tripId)}`;
};

/** True for an advance that was really a company card request (legacy CORPORATE_CARD type, now a card request). */
export const isLegacyCardAdvance = (adv) => String(adv?.requestType || "").toUpperCase() === "CORPORATE_CARD";

export const CARD_REQUEST_STATUSES = ["REQUESTED", "REJECTED", "CANCELLED", "CARD_ASSIGNED", "SETTLEMENT_PENDING", "CLOSED"];

/** The employee-facing label of a card request's status (stage tells which approver it is waiting for). */
export const cardRequestStatusLabel = (status, stage) => {
  switch (status) {
    case "REQUESTED":
      return stage === "PENDING_FINANCE" ? "Waiting for Finance" : "Waiting for manager";
    case "CARD_ASSIGNED":
      return "Card assigned";
    case "SETTLEMENT_PENDING":
      return "Settlement pending";
    case "CLOSED":
      return "Closed";
    case "REJECTED":
      return "Rejected";
    case "CANCELLED":
      return "Withdrawn";
    default:
      return status ? String(status).replaceAll("_", " ").toLowerCase() : "—";
  }
};

export const CARD_REQUEST_STATUS_STYLE = {
  REQUESTED: "bg-amber-50 text-amber-700 ring-amber-600/20",
  CARD_ASSIGNED: "bg-blue-50 text-blue-700 ring-blue-600/20",
  SETTLEMENT_PENDING: "bg-violet-50 text-violet-700 ring-violet-600/20",
  CLOSED: "bg-emerald-50 text-emerald-700 ring-emerald-600/20",
  REJECTED: "bg-rose-50 text-rose-700 ring-rose-600/20",
  CANCELLED: "bg-gray-100 text-gray-600 ring-gray-500/20",
};

export const RECOVERY_METHODS = [
  { value: "SALARY_DEDUCTION", label: "Salary deduction" },
  { value: "EMPLOYEE_REPAYMENT", label: "Employee repayment" },
  { value: "OVERSPEND_APPROVED", label: "Overspend approved (written off)" },
];
export const recoveryMethodLabel = (m) => RECOVERY_METHODS.find((r) => r.value === m)?.label || m || "—";

/**
 * Card requests waiting for the caller as reporting manager. Shared by the "Company card requests" panel and the
 * cash advance approvals list, so a card asked for with an advance is fetched once and shown on that advance's row
 * instead of twice on the page. A failed load is an empty list: the card panel is extra, not the queue itself.
 */
/**
 * Card configurations (Masters > Card Configuration): the kinds of corporate card the company holds. Onboarding a card
 * from one fills its type, network, bank, currency, cost center and default limit.
 */
const PROFILES = "/xms/admin/corporate-card-profiles";
export const cardProfileApi = {
  list: ({ activeOnly = false } = {}) => api.get(PROFILES, config({ activeOnly })).then(unwrap),
  create: (payload) => api.post(PROFILES, payload, config()).then(unwrap),
  update: (profileId, payload) => api.put(`${PROFILES}/${profileId}`, payload, config()).then(unwrap),
  setActive: (profileId, value) => api.patch(`${PROFILES}/${profileId}/active`, null, config({ value })).then(unwrap),
  remove: (profileId) => api.delete(`${PROFILES}/${profileId}`, config()),
};

/** Bank master for corporate cards (Masters > Card Configuration > Banks). Forms pick the issuing bank from it. */
const BANKS = "/xms/admin/card-banks";
export const cardBankApi = {
  list: ({ activeOnly = false } = {}) => api.get(BANKS, config({ activeOnly })).then(unwrap),
  create: (payload) => api.post(BANKS, payload, config()).then(unwrap),
  update: (bankId, payload) => api.put(`${BANKS}/${bankId}`, payload, config()).then(unwrap),
  setActive: (bankId, value) => api.patch(`${BANKS}/${bankId}/active`, null, config({ value })).then(unwrap),
  remove: (bankId) => api.delete(`${BANKS}/${bankId}`, config()),
};

/**
 * Bank dropdown options from the bank master. A saved bank that is no longer active (or predates the master) stays
 * selectable so editing a record does not force a change.
 */
export const bankOptions = (banks = [], saved = "") => {
  const options = banks.map((b) => ({ value: b.bankName, label: b.bankCode ? `${b.bankName} (${b.bankCode})` : b.bankName }));
  if (saved && !options.some((o) => o.value.toLowerCase() === String(saved).toLowerCase())) {
    options.push({ value: saved, label: `${saved} (not in bank master)` });
  }
  return options;
};

export const MANAGER_CARD_REQUESTS_KEY = ["corporateCardManagerRequests"];
export const managerCardRequestsQuery = {
  queryKey: MANAGER_CARD_REQUESTS_KEY,
  queryFn: () => corporateCardApi.managerRequests().then((d) => (Array.isArray(d) ? d : [])).catch(() => []),
  staleTime: 30_000,
};

/**
 * Every card request from the caller's direct reports (any stage), for the Approved / Rejected views of My Approvals,
 * so a request stays listed after the manager decides and after Finance assigns the card.
 */
export const MANAGER_CARD_HISTORY_KEY = ["corporateCardManagerHistory"];
export const managerCardHistoryQuery = {
  queryKey: MANAGER_CARD_HISTORY_KEY,
  queryFn: () => corporateCardApi.managerRequestHistory().then((d) => (Array.isArray(d) ? d : [])).catch(() => []),
  staleTime: 30_000,
};

/** Which My Approvals outcome a card request's stage belongs to. */
export const cardRequestOutcome = (stage) =>
  stage === "PENDING_FINANCE" || stage === "CARD_ASSIGNED"
    ? "approved"
    : stage === "MANAGER_REJECTED" || stage === "FINANCE_DECLINED"
      ? "rejected"
      : "pending";

/**
 * What the employee is told once a card request is sent. It goes to the reporting manager first; with no manager on
 * record (or for a reminder after the manager approved) it goes straight to Finance.
 */
export const requestSentMessage = (stage, what = "this trip") =>
  stage === "PENDING_FINANCE"
    ? `Finance has been asked for a company card for ${what}.`
    : `Your reporting manager has been asked to approve a company card for ${what}. Once approved, it goes to Finance.`;

/** "₹40,000.00" (or "USD 40,000.00") for a card amount in the organization base currency. Empty for no amount. */
export const formatCardMoney = (amount, currencyCode = "INR") => {
  if (amount === null || amount === undefined || amount === "") return "";
  const n = Number(amount);
  if (Number.isNaN(n)) return "";
  const text = n.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return currencyCode === "INR" ? `₹${text}` : `${currencyCode} ${text}`;
};

/**
 * "₹11,500.00 left of ₹40,000.00" / "Over the limit by ₹3,500.00" for a holding with a spending limit; null without one.
 * Over the limit is a warning only: the expense is still saved and reviewers see it.
 */
export const limitStatus = ({ spendLimit, spent, currencyCode } = {}) => {
  if (spendLimit === null || spendLimit === undefined) return null;
  const limit = Number(spendLimit);
  const used = Number(spent || 0);
  const over = used - limit;
  return {
    limit,
    used,
    over: over > 0 ? over : 0,
    left: over > 0 ? 0 : -over,
    isOver: over > 0,
    text: over > 0
      ? `Over the limit by ${formatCardMoney(over, currencyCode)} (${formatCardMoney(used, currencyCode)} used of ${formatCardMoney(limit, currencyCode)})`
      : `${formatCardMoney(-over, currencyCode)} left of ${formatCardMoney(limit, currencyCode)} limit`,
  };
};

/** A positive amount typed by the user as a number, or null when blank. NaN when it is not a valid positive amount. */
export const parseCardAmount = (value) => {
  const t = String(value ?? "").replace(/,/g, "").trim();
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) && n > 0 && /^\d+(\.\d{1,2})?$/.test(t) ? n : NaN;
};

export const errorMessage = (err, fallback) =>
  err?.response?.data?.message || err?.response?.data?.detail || fallback;

/**
 * Card networks come from the network master (Masters > Card Configuration > Networks); cards store the network code.
 * One shared copy is loaded once and shared by every screen; loadCardNetworks(true) refreshes it after a change.
 */
const NETWORKS = "/xms/admin/card-networks";
export const cardNetworkApi = {
  list: ({ activeOnly = false } = {}) => api.get(NETWORKS, config({ activeOnly })).then(unwrap),
  create: (payload) => api.post(NETWORKS, payload, config()).then(unwrap),
  update: (networkId, payload) => api.put(`${NETWORKS}/${networkId}`, payload, config()).then(unwrap),
  setActive: (networkId, value) => api.patch(`${NETWORKS}/${networkId}/active`, null, config({ value })).then(unwrap),
  remove: (networkId) => api.delete(`${NETWORKS}/${networkId}`, config()),
};

let networkCache = null;
let networkRequest = null;
const networkListeners = new Set();

export const loadCardNetworks = (force = false) => {
  if (networkRequest && !force) return networkRequest;
  networkRequest = cardNetworkApi
    .list()
    .then((data) => {
      networkCache = Array.isArray(data) ? data : [];
      networkListeners.forEach((listener) => listener(networkCache));
      return networkCache;
    })
    .catch(() => {
      networkRequest = null; // try again next time
      return networkCache || [];
    });
  return networkRequest;
};

/** Every network in the master (active and inactive), loaded once; components re-render when it arrives. */
export function useCardNetworks() {
  const [networks, setNetworks] = useState(networkCache || []);
  useEffect(() => {
    networkListeners.add(setNetworks);
    loadCardNetworks();
    return () => {
      networkListeners.delete(setNetworks);
    };
  }, []);
  return networks;
}

/** A network code's display name from the master, e.g. VISA -> Visa; the code itself until the master has loaded. */
export const networkLabel = (code) => (networkCache || []).find((n) => n.networkCode === code)?.networkName || code || "";

/** Dropdown options: the active networks, plus the record's saved network so editing never forces a change. */
export const networkOptions = (networks = [], saved = "") => {
  const options = networks.filter((n) => n.active).map((n) => ({ value: n.networkCode, label: n.networkName }));
  if (saved && !options.some((o) => o.value === saved)) {
    const known = networks.find((n) => n.networkCode === saved);
    options.push({ value: saved, label: known ? `${known.networkName} (inactive)` : saved });
  }
  return options;
};

export const CARD_TYPES = [
  { value: "SHARED_POOL", label: "Pooled card", hint: "Kept in Finance custody and issued trip by trip." },
  {
    value: "INDIVIDUAL",
    label: "Named card",
    hint: "Permanently mapped to one employee (frequent travellers, managers, executives), who keeps it until they leave or their role changes. One named card per employee.",
  },
];

export const CARD_STATUS_STYLE = {
  ACTIVE: "bg-emerald-50 text-emerald-700 ring-emerald-600/20",
  BLOCKED: "bg-amber-50 text-amber-700 ring-amber-600/20",
  CLOSED: "bg-gray-100 text-gray-600 ring-gray-500/20",
};

export const formatCardDate = (iso) => {
  if (!iso) return "—";
  const d = new Date(`${iso}T00:00:00`);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
};

export const TRIP_TYPE_LABELS = {
  EXPENSE_REPORT: "Expense report",
  CASH_ADVANCE: "Cash advance",
  UPCOMING_TRIP: "Upcoming trip",
  CARD_REQUEST: "Card request",
};

/**
 * The trip to show for a card's holder: the linked report or advance, else the upcoming-trip request the card was
 * issued for ({@code plannedTrip}; such a trip has nothing to link, e.g. after "Move card to this trip"). Display only:
 * linking and issuing still use {@code holder.trip}.
 */
export const shownTrip = (holder) => holder?.trip || holder?.plannedTrip || null;

/** "ER-101 · Client visit Pune" for a trip; "Trip removed" when its report or advance was deleted. */
export const tripLabel = (trip) => {
  if (!trip) return "";
  if (trip.removed) return "Trip removed";
  return [trip.reference, trip.title].filter(Boolean).join(" · ") || TRIP_TYPE_LABELS[trip.type] || "Trip";
};

/** The trip's own title, without its reference number (e.g. "visit to hyderabad"); the reference only when there is no title. */
export const tripTitle = (trip) => {
  if (!trip) return "";
  if (trip.removed) return "Trip removed";
  return trip.title || trip.reference || TRIP_TYPE_LABELS[trip.type] || "Trip";
};

/** A request's label without the leading reference number: "ADV-2026-2027-BC0C533C (visit to kk)" becomes "visit to kk". */
export const withoutReference = (text) => {
  if (!text) return text;
  const match = String(text).match(/^[A-Z]{2,}-[\w-]*\d[\w-]*\s*[(·-]\s*(.+?)\)?\s*$/);
  return match ? match[1].trim() : text;
};

/** "05 Dec 2026 – 09 Dec 2026", or "" when the trip has no dates. */
export const tripDates = (trip) => {
  if (!trip?.startDate && !trip?.endDate) return "";
  return `${formatCardDate(trip.startDate)} – ${formatCardDate(trip.endDate)}`;
};

export const todayIso = () => {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

/**
 * An issue booked from a later date (e.g. issued today for a trip starting the 20th): until that day the card is still
 * with Finance, so it is "Scheduled", not with the cardholder.
 */
export const issueStartsLater = (issue) => !!issue?.assignedFrom && String(issue.assignedFrom).slice(0, 10) > todayIso();

/** The card is with an employee today (has a holder whose issue has started). */
export const isWithCardholder = (card) => !!card?.currentHolder && !issueStartsLater(card.currentHolder);

import api from "@/api/axiosInstance";
import { XMS_BASE_URL } from "@/pages/expense-management/api/xmsBaseUrl";

const config = (params) => ({
  baseURL: XMS_BASE_URL,
  params,
  headers: { Authorization: `Bearer ${localStorage.getItem("token")}` },
});
const unwrap = (res) => res?.data?.data ?? res?.data ?? null;
const BASE = "/xms/admin/budget-allocations";

/**
 * Cost center budgets divided into liquid cash (cash advances + direct, employee-paid expenses) and reserve.
 * Company cards are NOT part of it: they have their own card budget (cardBudgetApi below). Tracking only.
 */
export const budgetAllocationApi = {
  list: (fiscalYear) => api.get(BASE, config(fiscalYear ? { fiscalYear } : undefined)).then(unwrap),
  defaults: () => api.get(`${BASE}/defaults`, config()).then(unwrap),
  // { liquidCashPercent, reservePercent } - must add up to 100 (cardsPercent is legacy and always sent as 0).
  update: (budgetId, payload) => api.put(`${BASE}/${budgetId}`, { cardsPercent: 0, ...payload }, config()).then(unwrap),
};

const CARD_BASE = "/xms/admin/card-budgets";

/**
 * The separate corporate card budget, per cost center and fiscal year ("2026-2027"). Warn only: assigning a card over
 * it is allowed but flagged. Rows with status NO_BUDGET are cost centers with card activity but no card budget yet.
 */
export const cardBudgetApi = {
  list: (fiscalYear) => api.get(CARD_BASE, config(fiscalYear ? { fiscalYear } : undefined)).then(unwrap),
  // { costCenterId, fiscalYear, amount, warningPercent?, notes? }
  create: (payload) => api.post(CARD_BASE, payload, config()).then(unwrap),
  update: (budgetId, payload) => api.put(`${CARD_BASE}/${budgetId}`, payload, config()).then(unwrap),
  remove: (budgetId) => api.delete(`${CARD_BASE}/${budgetId}`, config()).then(unwrap),
};

/** The fiscal year (April-March) a date falls in, as the backend writes it: "2026-2027". */
export function fiscalYearOf(date = new Date()) {
  const y = date.getFullYear();
  const start = date.getMonth() >= 3 ? y : y - 1;
  return `${start}-${start + 1}`;
}

export const CARD_BUDGET_STATUS = {
  OK: { label: "On track", className: "bg-green-50 text-green-700 ring-green-600/20" },
  WARN: { label: "Near limit", className: "bg-amber-50 text-amber-800 ring-amber-600/20" },
  OVER: { label: "Over budget", className: "bg-red-50 text-red-700 ring-red-600/20" },
  NO_BUDGET: { label: "No card budget", className: "bg-gray-100 text-gray-700 ring-gray-500/20" },
};

/** Fixed colours per part (categorical, from the dashboard palette) - always shown with a label. */
export const PART_COLORS = { CARDS: "#2a78d6", LIQUID_CASH: "#eb6834", RESERVE: "#898781" };

export const STATUS_META = {
  OK: { label: "On track", className: "bg-green-50 text-green-700 ring-green-600/20" },
  WARN: { label: "80%+ used", className: "bg-amber-50 text-amber-800 ring-amber-600/20" },
  OVER: { label: "Over share", className: "bg-red-50 text-red-700 ring-red-600/20" },
};

/** Totals across budgets, per part: { key, label, allocated, used, committed }. */
export function totalsByPart(rows = []) {
  const byKey = {};
  rows.forEach((r) =>
    (r.buckets || []).forEach((b) => {
      const t = (byKey[b.key] ||= { key: b.key, label: b.label, allocated: 0, used: 0, committed: 0 });
      t.allocated += Number(b.allocated) || 0;
      t.used += Number(b.used) || 0;
      t.committed += Number(b.committed) || 0;
    })
  );
  return ["LIQUID_CASH", "RESERVE"].map((k) => byKey[k]).filter(Boolean);
}

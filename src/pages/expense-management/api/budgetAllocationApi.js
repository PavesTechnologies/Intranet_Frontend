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
 * Cost center budgets divided into company cards (handed out as the limits of the cost center's active cards),
 * liquid cash (cash advances + employee-paid expenses) and reserve. Tracking only: nothing is blocked.
 */
export const budgetAllocationApi = {
  list: (fiscalYear) => api.get(BASE, config(fiscalYear ? { fiscalYear } : undefined)).then(unwrap),
  defaults: () => api.get(`${BASE}/defaults`, config()).then(unwrap),
  // { cardsPercent, liquidCashPercent, reservePercent } - must add up to 100.
  update: (budgetId, payload) => api.put(`${BASE}/${budgetId}`, payload, config()).then(unwrap),
  // [{ cardId, creditLimit }] - the cost center's active cards; together within the cards share.
  allocateCardLimits: (budgetId, limits) => api.put(`${BASE}/${budgetId}/card-limits`, { limits }, config()).then(unwrap),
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
  return ["CARDS", "LIQUID_CASH", "RESERVE"].map((k) => byKey[k]).filter(Boolean);
}

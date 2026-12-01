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
  history: (cardId) => api.get(`${ADMIN}/${cardId}/assignments`, config()).then(unwrap),

  // Employee: own cards, or the report owner's cards. With a date, each card says if it can be used that day.
  myCards: ({ reportId, date } = {}) =>
    api.get("/xms/employee/corporate-cards", config({ reportId: reportId || undefined, date: date || undefined })).then(unwrap),

  // Manager: cards their direct reports hold now.
  teamCards: () => api.get("/xms/manager/corporate-cards", config()).then(unwrap),
};

export const errorMessage = (err, fallback) =>
  err?.response?.data?.message || err?.response?.data?.detail || fallback;

export const CARD_NETWORKS = [
  { value: "VISA", label: "Visa" },
  { value: "MASTERCARD", label: "Mastercard" },
  { value: "RUPAY", label: "RuPay" },
  { value: "AMEX", label: "American Express" },
  { value: "DINERS", label: "Diners Club" },
  { value: "OTHER", label: "Other" },
];

export const CARD_TYPES = [
  { value: "SHARED_POOL", label: "Shared (pool) card", hint: "Held by Finance and handed out trip by trip." },
  { value: "INDIVIDUAL", label: "Individual card", hint: "Issued to one employee, who keeps it." },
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

export const todayIso = () => {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

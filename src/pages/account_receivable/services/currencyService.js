import api from "../../../api/axiosInstance";

const BASE_URL = window.__APP_CONFIG__?.AR_BASE_URL || "http://localhost:8080";
const CURRENCY_URL = `${BASE_URL}/api/currency`;

const unwrapData = (response) => {
  const payload = response?.data;
  if (Array.isArray(payload)) return payload;
  if (payload && typeof payload === "object") {
    if (Array.isArray(payload.data)) return payload.data;
    if (Array.isArray(payload.content)) return payload.content;
  }
  return payload?.data ?? payload ?? null;
};

const asArray = (value) => {
  if (Array.isArray(value)) return value;
  if (value && typeof value === "object") {
    if (Array.isArray(value.data)) return value.data;
    if (Array.isArray(value.content)) return value.content;
  }
  return [];
};

export const normalizeCurrency = (item = {}) => {
  if (!item || typeof item !== "object") return null;
  const id = item.currencyId || item.id || "";
  const code = String(item.currencyCode || item.code || "").trim().toUpperCase();
  if (!code) return null;
  const name = String(item.currencyName || item.name || code).trim();
  const symbol = String(item.currencySymbol || item.symbol || "").trim();
  const isActive = Boolean(item.isActive ?? true);

  return {
    ...item,
    id,
    currencyId: id,
    currencyCode: code,
    currencyName: name,
    currencySymbol: symbol,
    description: item.description || "",
    isActive,
    status: isActive ? "ACTIVE" : "INACTIVE",
    value: code,
    label: `${code}${name && name !== code ? ` - ${name}` : ""}`,
  };
};

/**
 * Standard fallback currencies supported by default in multi-currency AR billing
 */
export const DEFAULT_SUPPORTED_CURRENCIES = [
  { currencyCode: "USD", currencyName: "US Dollar", currencySymbol: "$", isActive: true },
  { currencyCode: "INR", currencyName: "Indian Rupee", currencySymbol: "₹", isActive: true },
  { currencyCode: "EUR", currencyName: "Euro", currencySymbol: "€", isActive: true },
  { currencyCode: "GBP", currencyName: "British Pound", currencySymbol: "£", isActive: true },
  { currencyCode: "CAD", currencyName: "Canadian Dollar", currencySymbol: "C$", isActive: true },
  { currencyCode: "AUD", currencyName: "Australian Dollar", currencySymbol: "A$", isActive: true },
  { currencyCode: "SGD", currencyName: "Singapore Dollar", currencySymbol: "S$", isActive: true },
  { currencyCode: "JPY", currencyName: "Japanese Yen", currencySymbol: "¥", isActive: true },
].map(normalizeCurrency).filter(Boolean);

/**
 * GET /api/currency — the stored currency master only. Unlike getCurrencies it
 * never substitutes DEFAULT_SUPPORTED_CURRENCIES, and it rejects when the
 * request fails, so counts built from it reflect the database.
 */
export const getCurrencyMasterRecords = async () => {
  const response = await api.get(CURRENCY_URL);
  return asArray(unwrapData(response)).map(normalizeCurrency).filter(Boolean);
};

/**
 * GET /api/currency
 */
export const getCurrencies = async () => {
  try {
    const response = await api.get(CURRENCY_URL);
    const list = asArray(unwrapData(response)).map(normalizeCurrency).filter(Boolean);
    return list.length > 0 ? list : DEFAULT_SUPPORTED_CURRENCIES;
  } catch {
    return DEFAULT_SUPPORTED_CURRENCIES;
  }
};

/**
 * GET /api/currency/active
 */
export const getActiveCurrencies = async () => {
  try {
    const response = await api.get(`${CURRENCY_URL}/active`);
    const list = asArray(unwrapData(response)).map(normalizeCurrency).filter(Boolean);
    return list.length > 0 ? list.filter((c) => c.isActive) : DEFAULT_SUPPORTED_CURRENCIES;
  } catch {
    return DEFAULT_SUPPORTED_CURRENCIES;
  }
};

/* ------------------------------- Writes --------------------------------- */
// Every write is Finance Executive only (backend @ExecutiveOnly).
// Request body (CurrencyRequestDto): currencyCode (required, ≤10),
// currencyName (required, ≤100), currencySymbol (≤10), description (≤500).
// isActive is not part of the request: it changes only through
// DELETE (deactivate) and POST /{id}/reactivate.

export const CURRENCY_LIMITS = { code: 10, name: 100, symbol: 10, description: 500 };

export const currencyRequestBody = (form = {}) => ({
  currencyCode: String(form.currencyCode || "").trim().toUpperCase(),
  currencyName: String(form.currencyName || "").trim(),
  currencySymbol: String(form.currencySymbol || "").trim(),
  description: String(form.description || "").trim(),
});

/** POST /api/currency — responds 201 with ApiResponse<CurrencyResponseDto>. */
export const createCurrency = async (form) => {
  const response = await api.post(CURRENCY_URL, currencyRequestBody(form));
  return normalizeCurrency(unwrapData(response));
};

/** PUT /api/currency/{currencyId} — responds with a bare CurrencyResponseDto. */
export const updateCurrency = async (currencyId, form) => {
  const response = await api.put(`${CURRENCY_URL}/${currencyId}`, currencyRequestBody(form));
  return normalizeCurrency(unwrapData(response));
};

/** DELETE /api/currency/{currencyId} — deactivates; the record is kept and can be reactivated. */
export const deactivateCurrency = async (currencyId) => {
  await api.delete(`${CURRENCY_URL}/${currencyId}`);
};

/** POST /api/currency/{currencyId}/reactivate — 400 if already active, 404 if unknown. */
export const reactivateCurrency = async (currencyId) => {
  const response = await api.post(`${CURRENCY_URL}/${currencyId}/reactivate`);
  return normalizeCurrency(unwrapData(response));
};

/** The backend's own message for a refused currency request. */
export const getCurrencyApiErrorMessage = (error, fallback = "Something went wrong. Please try again.") => {
  const status = error?.response?.status;
  if (status === 403) return "Only a Finance Executive can manage currencies.";
  const data = error?.response?.data;
  if (Array.isArray(data?.errors) && data.errors.length > 0) {
    const first = data.errors[0];
    if (typeof first === "string") return first;
    if (first?.defaultMessage) return first.defaultMessage;
    if (first?.message) return first.message;
  }
  if (data?.fieldErrors && typeof data.fieldErrors === "object") {
    const first = Object.values(data.fieldErrors)[0];
    if (typeof first === "string") return first;
  }
  const raw = data?.message || data?.detail || data?.error;
  if (typeof raw === "string" && raw.includes("default message [")) {
    const matches = [...raw.matchAll(/default message \[([^\]]+)\]/g)];
    const last = matches.length ? matches[matches.length - 1][1] : null;
    if (last && !/requestdto/i.test(last)) return last;
  }
  return (typeof raw === "string" && raw) || error?.message || fallback;
};

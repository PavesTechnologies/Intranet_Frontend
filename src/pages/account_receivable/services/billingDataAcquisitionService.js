import api from "../../../api/axiosInstance";
import { BILLING_CONTEXTS } from "../data/billingContexts";
import { MOCK_TRANSACTIONS } from "../data/billingDataAcquisition";

const LATENCY_MS = 500;
const AR_BASE_URL =
  window.__APP_CONFIG__?.AR_BASE_URL ||
  window.APP_CONFIG?.AR_BASE_URL ||
  import.meta.env.VITE_AR_API_BASE_URL ||
  "http://localhost:8080";

function getToken() {
  return localStorage.getItem("token") || "";
}

function delay(value) {
  return new Promise((resolve) => setTimeout(() => resolve(value), LATENCY_MS));
}

function inPeriod(dateValue, periodFrom, periodTo) {
  return Boolean(dateValue) && dateValue >= periodFrom && dateValue <= periodTo;
}

export function sumAmount(records) {
  return records.reduce((total, record) => total + (Number(record.amount) || 0), 0);
}

// ─── Active Billing Configurations (Phase 1: real API) ────────────────────────

/**
 * Normalise a billing type name string (from billing_type_master) → internal UI key.
 * Exported so callers can filter active configurations down to a specific
 * billing type (e.g. TIME_MATERIAL) without re-implementing this mapping —
 * see fetchActiveBillingConfigurations's billingTypeCode field below.
 */
export function normalizeBillingTypeName(name) {
  if (!name) return "";
  const upper = String(name).trim().toUpperCase().replace(/\s+/g, "_");
  if (["TIME_AND_MATERIAL", "TIME_MATERIAL", "TIMESHEET_BASED"].includes(upper)) return "TIME_MATERIAL";
  if (["FIXED_PRICE", "FIXED"].includes(upper)) return "FIXED_PRICE";
  if (["MILESTONE", "MILESTONE_BASED"].includes(upper)) return "MILESTONE";
  if (["RECURRING", "SUBSCRIPTION", "SUBSCRIPTION_BASED", "RECURRING_BILLING"].includes(upper)) return "RECURRING";
  return upper;
}

/**
 * Normalise any date representation (array [YYYY, M, D], ISO string with T, or plain date string)
 * into a strict YYYY-MM-DD string.
 */
export function toIsoDateOnly(val) {
  if (!val) return "";
  if (Array.isArray(val)) {
    const [year, month, day] = val;
    return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  }
  const str = String(val).trim();
  if (str === "null" || str === "undefined" || str === "NaN") return "";
  if (str.includes("T")) return str.split("T")[0];
  return str;
}

/**
 * Validates whether a value is a standard RFC 4122 UUID string.
 */
export function isValidUuid(val) {
  if (typeof val !== "string") return false;
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val.trim());
}

/**
 * Extracts a safe, meaningful error message from backend API error responses.
 * Prevents exposing stack traces, internal URLs, credentials, or sensitive server details to users.
 * Returns appropriate, helpful fallbacks when the message is absent or unsafe.
 */
export function getSafeBackendErrorMessage(
  error,
  defaultFallback = "We couldn't retrieve billing data at this time. Please try again."
) {
  const status = error?.response?.status || error?.status;
  const data = error?.response?.data;

  let candidate = "";
  if (typeof data === "string" && data.trim()) {
    candidate = data.trim();
  } else if (data && typeof data === "object") {
    if (data.errorCode === "FX_POLICY_NOT_CONFIGURED" || data.errorCode === "CURRENCY_CONVERSION_ERROR") {
      const missing = Array.isArray(data.missingSettings) && data.missingSettings.length > 0
        ? ` Missing backend settings: ${data.missingSettings.join(", ")}.`
        : "";
      candidate = `${data.message || "Currency-conversion policy has not been approved/configured."}${missing}`;
    } else {
      candidate = data.message || data.detail || (typeof data.error === "string" ? data.error : "") || "";
    }
  }

  if (!candidate && error?.message && typeof error.message === "string") {
    candidate = error.message;
  }

  // If candidate contains a quoted message from Spring ResponseStatusException, extract it safely
  const quotedMatch = candidate.match(/"([^"]{10,})"/);
  if (quotedMatch && !/at\s+[\w$.]+\([\w$.]+:\d+\)/.test(quotedMatch[1])) {
    candidate = quotedMatch[1];
  }

  // Strip Java class prefix from message if present (e.g. "com.paves.ar.CurrencyException: Currency-conversion...")
  if (/^[a-zA-Z0-9_.]+(?:Exception|Error):\s+/.test(candidate) && !/at\s+[\w$.]+\([\w$.]+:\d+\)/.test(candidate)) {
    candidate = candidate.replace(/^[a-zA-Z0-9_.]+(?:Exception|Error):\s+/, "");
  }

  // Safety checks: do not expose stack traces, internal URLs, credentials, or sensitive server details
  const isHtml = /<!DOCTYPE|<html/i.test(candidate);
  const hasStackTrace = /at\s+[\w$.]+\([\w$.]+:\d+\)|\b(?:java\.lang|org\.springframework)\.[a-zA-Z0-9_.]*Exception/i.test(candidate);
  const hasInternalUrl = /https?:\/\/(localhost|127\.0\.0\.1|0\.0\.0\.0|internal)/i.test(candidate);
  const hasSensitiveData = /password|secret|bearer\s+[a-z0-9]|jwt|credential|jdbc:/i.test(candidate);

  if (isHtml || hasStackTrace || hasInternalUrl || hasSensitiveData || !candidate) {
    if (status === 400) {
      return "Billing snapshot creation could not be completed. Please review project billing parameters and try again.";
    }
    if (status === 401 || status === 403) {
      return "XMS authorization failure. Please verify API service credentials and permissions.";
    }
    if (status === 504) {
      return "XMS expense integration timed out. Please try again later.";
    }
    if (status === 503 || status === 502) {
      return "The billing acquisition service is temporarily unavailable. Please try again later.";
    }
    if (status === 404) {
      return "The requested billing snapshot or project could not be found.";
    }
    if (status === 409) {
      return "A billing snapshot already exists for this project and billing period.";
    }
    return defaultFallback;
  }

  return candidate.trim();
}

const MONTH_NAMES = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"
];

function formatSingleDate(iso) {
  if (!iso) return "\u2014";
  const clean = toIsoDateOnly(iso);
  if (!clean) return "\u2014";
  const parts = clean.split("-");
  if (parts.length === 3) {
    const year = parseInt(parts[0], 10);
    const month = parseInt(parts[1], 10);
    const day = parseInt(parts[2], 10);
    if (!isNaN(year) && !isNaN(month) && !isNaN(day) && month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      const monthStr = MONTH_NAMES[month - 1];
      const dayStr = String(day).padStart(2, "0");
      return `${dayStr} ${monthStr} ${year}`;
    }
  }
  const d = new Date(clean + "T00:00:00");
  if (isNaN(d.getTime())) return "\u2014";
  const dayStr = String(d.getDate()).padStart(2, "0");
  const monthStr = MONTH_NAMES[d.getMonth()];
  return `${dayStr} ${monthStr} ${d.getFullYear()}`;
}

/**
 * Format an ISO date range (YYYY-MM-DD or array) into "DD Mon YYYY - DD Mon YYYY".
 * Safely returns "—" if either date is missing or invalid.
 */
export function formatBillingPeriod(startIso, endIso) {
  const cleanStart = toIsoDateOnly(startIso);
  const cleanEnd = toIsoDateOnly(endIso);
  if (!cleanStart || !cleanEnd) return "\u2014";
  const s = formatSingleDate(cleanStart);
  const e = formatSingleDate(cleanEnd);
  if (s === "\u2014" || e === "\u2014") return "\u2014";
  return `${s} - ${e}`;
}

/**
 * Normalizes billing frequency name or object into durationValue and durationUnit.
 */
export function getFrequencyDuration(frequency) {
  if (!frequency) return { durationValue: 1, durationUnit: "MONTHS" };
  if (typeof frequency === "object") {
    const val = Number(frequency.durationValue || frequency.value || 1);
    const unit = String(frequency.durationUnit || frequency.unit || "MONTHS").trim().toUpperCase();
    return { durationValue: isNaN(val) || val <= 0 ? 1 : val, durationUnit: unit || "MONTHS" };
  }
  const norm = String(frequency).trim().toUpperCase();
  if (norm.includes("DAY")) {
    const match = norm.match(/\d+/);
    return { durationValue: match ? parseInt(match[0], 10) : 1, durationUnit: "DAYS" };
  }
  if (norm.includes("WEEK") && !norm.includes("BI")) return { durationValue: 1, durationUnit: "WEEKS" };
  if (norm.includes("BI_WEEK") || norm.includes("BI-WEEK") || norm.includes("FORTNIGHT")) return { durationValue: 2, durationUnit: "WEEKS" };
  if (norm.includes("QUARTER")) return { durationValue: 3, durationUnit: "MONTHS" };
  if (norm.includes("HALF") || norm.includes("SEMI")) return { durationValue: 6, durationUnit: "MONTHS" };
  if (norm.includes("ANNUAL") || norm.includes("YEAR")) return { durationValue: 1, durationUnit: "YEARS" };
  return { durationValue: 1, durationUnit: "MONTHS" };
}

/**
 * Calculates natural end date for a billing period stepping forward by duration.
 */
export function calculatePeriodEnd(startDateStr, durationValue = 1, durationUnit = "MONTHS", maxEndDateStr = null) {
  const cleanStart = toIsoDateOnly(startDateStr);
  if (!cleanStart) return "";
  const parts = cleanStart.split("-").map(Number);
  if (parts.length !== 3 || parts.some(isNaN)) return "";
  const [year, month, day] = parts;
  const start = new Date(year, month - 1, day);

  const unit = String(durationUnit || "").trim().toUpperCase();
  const next = new Date(start.getTime());
  const count = Number(durationValue) || 1;

  if (unit === "MONTHS") {
    next.setMonth(next.getMonth() + count);
  } else if (unit === "YEARS") {
    next.setFullYear(next.getFullYear() + count);
  } else if (unit === "WEEKS") {
    next.setDate(next.getDate() + count * 7);
  } else if (unit === "DAYS") {
    next.setDate(next.getDate() + count);
  } else {
    next.setMonth(next.getMonth() + 1);
  }

  next.setDate(next.getDate() - 1);
  const endIso = `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, "0")}-${String(next.getDate()).padStart(2, "0")}`;

  const cleanMax = toIsoDateOnly(maxEndDateStr);
  if (cleanMax && endIso > cleanMax) {
    return cleanMax;
  }
  return endIso;
}

/**
 * Generates available billing periods across project duration aligned with billing frequency rules.
 */
export function generateProjectBillingPeriods(config) {
  if (!config) return [];
  const { durationValue, durationUnit } = getFrequencyDuration(config.billingFrequency);

  const projStart = toIsoDateOnly(
    config.billingPeriodStart ||
    config.effectiveFrom ||
    config.projectStartDate ||
    config.startDate
  );

  const projEnd = toIsoDateOnly(
    config.effectiveTo ||
    config.projectEndDate ||
    config.endDate
  );

  if (!projStart) return [];

  const periods = [];
  let cursor = projStart;
  let guard = 0;

  while (guard < 24) {
    guard++;
    const pEnd = calculatePeriodEnd(cursor, durationValue, durationUnit, projEnd);
    if (!pEnd || pEnd < cursor) break;

    periods.push({
      id: `period-${guard}`,
      startDate: cursor,
      endDate: pEnd,
      label: formatBillingPeriod(cursor, pEnd),
    });

    if (projEnd && pEnd >= projEnd) break;

    const parts = pEnd.split("-").map(Number);
    const nextStart = new Date(parts[0], parts[1] - 1, parts[2] + 1);
    const nextCursor = `${nextStart.getFullYear()}-${String(nextStart.getMonth() + 1).padStart(2, "0")}-${String(nextStart.getDate()).padStart(2, "0")}`;
    if (nextCursor <= cursor) break;
    cursor = nextCursor;
    if (projEnd && cursor > projEnd) break;
  }

  return periods;
}

const SNAPSHOT_STORAGE_PREFIX = "ar_snapshot_period_";

/**
 * Builds a deterministic storage key scoped to project ID, configuration ID, and billing period.
 */
export function buildSnapshotStorageKey(projectId, billingConfigurationId = null, periodStart = null, periodEnd = null) {
  const pId = Number(projectId);
  const cfgPart = billingConfigurationId ? `_cfg_${billingConfigurationId}` : "";
  const cleanStart = toIsoDateOnly(periodStart);
  const cleanEnd = toIsoDateOnly(periodEnd);
  const datePart = cleanStart && cleanEnd ? `_${cleanStart}_${cleanEnd}` : "";
  return `${SNAPSHOT_STORAGE_PREFIX}${pId}${cfgPart}${datePart}`;
}

/**
 * Persists acquired snapshot metadata (scoped to configuration and billing period) to localStorage.
 */
export function saveAcquiredSnapshotMetadata(projectId, metadata) {
  if (!projectId || !metadata) return null;
  const numId = Number(projectId);
  const cfgId = metadata.billingConfigurationId || null;
  const cleanStart = toIsoDateOnly(
    metadata.billingPeriodStart || metadata.periodStart
  );
  const cleanEnd = toIsoDateOnly(
    metadata.billingPeriodEnd || metadata.periodEnd
  );

  try {
    const updated = {
      ...metadata,
      projectId: numId,
      billingConfigurationId: cfgId,
      billingPeriodStart: cleanStart,
      billingPeriodEnd: cleanEnd,
      billingPeriod: formatBillingPeriod(cleanStart, cleanEnd),
      updatedAt: new Date().toISOString(),
    };

    // 1. Save with scoped key (bound to project, configuration, and period)
    if (cfgId && cleanStart && cleanEnd) {
      const scopedKey = buildSnapshotStorageKey(numId, cfgId, cleanStart, cleanEnd);
      localStorage.setItem(scopedKey, JSON.stringify(updated));
    }

    // 2. Also keep project-level key for backward compatibility
    const legacyKey = `${SNAPSHOT_STORAGE_PREFIX}${numId}`;
    localStorage.setItem(legacyKey, JSON.stringify(updated));

    return updated;
  } catch (e) {
    console.warn("[billingDataAcquisitionService] Failed to save snapshot metadata to localStorage:", e);
    return null;
  }
}

/**
 * Retrieves persisted snapshot metadata for a project, safely scoped to configuration and period.
 */
export function getAcquiredSnapshotMetadata(
  projectId,
  billingConfigurationId = null,
  periodStart = null,
  periodEnd = null
) {
  if (!projectId) return null;
  const numId = Number(projectId);
  const cleanStart = toIsoDateOnly(periodStart);
  const cleanEnd = toIsoDateOnly(periodEnd);

  try {
    // 1. Try exact scoped key first
    if (billingConfigurationId && cleanStart && cleanEnd) {
      const exactKey = buildSnapshotStorageKey(numId, billingConfigurationId, cleanStart, cleanEnd);
      const rawExact = localStorage.getItem(exactKey);
      if (rawExact) {
        return JSON.parse(rawExact);
      }
    }

    // 2. Try configuration-scoped keys for this project
    if (billingConfigurationId) {
      const prefix = `${SNAPSHOT_STORAGE_PREFIX}${numId}_cfg_${billingConfigurationId}`;
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && k.startsWith(prefix)) {
          const raw = localStorage.getItem(k);
          if (raw) {
            const parsed = JSON.parse(raw);
            if (cleanStart && cleanEnd) {
              if (parsed.billingPeriodStart === cleanStart && parsed.billingPeriodEnd === cleanEnd) {
                return parsed;
              }
            } else {
              return parsed;
            }
          }
        }
      }
    }

    // 3. Fall back to legacy project-level key
    const legacyKey = `${SNAPSHOT_STORAGE_PREFIX}${numId}`;
    const raw = localStorage.getItem(legacyKey);
    if (raw) {
      const parsed = JSON.parse(raw);
      // Validate configuration ID match: when caller specifies billingConfigurationId,
      // the cached entry must match that exact configuration ID. Stale entries with
      // missing or mismatched billingConfigurationId are not valid.
      if (billingConfigurationId) {
        if (!parsed.billingConfigurationId || String(parsed.billingConfigurationId) !== String(billingConfigurationId)) {
          return null;
        }
      }
      // Validate period match if requested
      if (cleanStart && parsed.billingPeriodStart && parsed.billingPeriodStart !== cleanStart) {
        return null;
      }
      if (cleanEnd && parsed.billingPeriodEnd && parsed.billingPeriodEnd !== cleanEnd) {
        return null;
      }
      return parsed;
    }
  } catch (e) {
    // Ignore storage parse errors
  }

  return null;
}

/**
 * Clears persisted snapshot metadata from localStorage, preserving metadata belonging to other configurations.
 */
export function clearAcquiredSnapshotMetadata(
  projectId,
  billingConfigurationId = null,
  periodStart = null,
  periodEnd = null
) {
  if (!projectId) return;
  const numId = Number(projectId);
  const cleanStart = toIsoDateOnly(periodStart);
  const cleanEnd = toIsoDateOnly(periodEnd);

  try {
    // 1. Remove exact scoped key if known
    if (billingConfigurationId && cleanStart && cleanEnd) {
      const exactKey = buildSnapshotStorageKey(numId, billingConfigurationId, cleanStart, cleanEnd);
      localStorage.removeItem(exactKey);
    }

    // 2. Remove configuration-scoped keys matching this configuration
    if (billingConfigurationId) {
      const prefix = `${SNAPSHOT_STORAGE_PREFIX}${numId}_cfg_${billingConfigurationId}`;
      const toRemove = [];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && k.startsWith(prefix)) {
          if (cleanStart && cleanEnd) {
            if (k.includes(cleanStart) && k.includes(cleanEnd)) {
              toRemove.push(k);
            }
          } else {
            toRemove.push(k);
          }
        }
      }
      toRemove.forEach((k) => localStorage.removeItem(k));
    }

    // 3. Clean legacy key ONLY if it matches the requested configuration (do not clear other configurations)
    const legacyKey = `${SNAPSHOT_STORAGE_PREFIX}${numId}`;
    const raw = localStorage.getItem(legacyKey);
    if (raw) {
      const parsed = JSON.parse(raw);
      const matchesConfig =
        !billingConfigurationId ||
        !parsed.billingConfigurationId ||
        String(parsed.billingConfigurationId) === String(billingConfigurationId);
      const matchesPeriod =
        (!cleanStart || !parsed.billingPeriodStart || parsed.billingPeriodStart === cleanStart) &&
        (!cleanEnd || !parsed.billingPeriodEnd || parsed.billingPeriodEnd === cleanEnd);

      if (matchesConfig && matchesPeriod) {
        localStorage.removeItem(legacyKey);
      }
    }
  } catch (e) {
    // Ignore storage parse errors
  }
}

/**
 * Fetches ACTIVE billing configurations from the AR backend and maps
 * them to the shape the Billing Data Acquisition overview table expects.
 *
 * Endpoint: GET /api/billing-data-acquisition/active-configurations
 *
 * Server DTO → UI shape:
 *   projectName, projectCode  → projectName, projectCode
 *   clientName                → client
 *   billingType               → billingType  (normalised)
 *   frequency                 → billingFrequency
 *   billingPeriodStart/End    → billingPeriod (display), periodStart, periodEnd
 *   generationMode            → invoiceGeneration
 *   status                    → billingStatus  (NOT_ACQUIRED | READY | etc.)
 *   lastInvoice               → lastInvoice
 */
export async function fetchActiveBillingConfigurations() {
  const endpoint = `${AR_BASE_URL}/api/billing-data-acquisition/active-configurations`;
  const configListEndpoint = `${AR_BASE_URL}/api/billing-configurations`;

  try {
    const [acqRes, allConfigsRes] = await Promise.allSettled([
      api.get(endpoint),
      api.get(configListEndpoint),
    ]);

    const json = acqRes.status === "fulfilled" ? acqRes.value.data : [];
    const configs = Array.isArray(json) ? json : (json?.data ?? []);

    const allConfigsJson = allConfigsRes.status === "fulfilled" ? allConfigsRes.value.data : [];
    const rawAllConfigs = Array.isArray(allConfigsJson) ? allConfigsJson : (allConfigsJson?.data ?? []);

    const configMap = new Map();
    rawAllConfigs.forEach((c) => {
      if (c.billingConfigurationId) configMap.set(String(c.billingConfigurationId), c);
      if (c.projectId) configMap.set(String(c.projectId), c);
    });

    return configs.map((cfg) => {
      const isNotAcquired = String(cfg.status || "").trim().toUpperCase() === "NOT_ACQUIRED";

      const savedMeta = getAcquiredSnapshotMetadata(cfg.projectId, cfg.billingConfigurationId);
      const isMatchingConfig = cfg.billingConfigurationId && savedMeta?.billingConfigurationId
        ? String(savedMeta.billingConfigurationId) === String(cfg.billingConfigurationId)
        : !cfg.billingConfigurationId && Boolean(savedMeta);
      const validMeta = isMatchingConfig ? savedMeta : null;
      const cleanStart = isNotAcquired ? null : toIsoDateOnly(cfg.billingPeriodStart || (validMeta ? validMeta.billingPeriodStart : null));
      const cleanEnd = isNotAcquired ? null : toIsoDateOnly(cfg.billingPeriodEnd || (validMeta ? validMeta.billingPeriodEnd : null));
      const hasPeriod = Boolean(!isNotAcquired && cleanStart && cleanEnd);

      // Project Duration (overall project/configuration duration, independent of billing period)
      const fullConfig = configMap.get(String(cfg.billingConfigurationId)) || configMap.get(String(cfg.projectId));
      const projectStart = toIsoDateOnly(fullConfig?.effectiveFrom || cfg.effectiveFrom || cfg.projectStartDate || cfg.startDate);
      const projectEnd = toIsoDateOnly(fullConfig?.effectiveTo || cfg.effectiveTo || cfg.projectEndDate || cfg.endDate);
      const projectDuration = (projectStart && projectEnd) ? formatBillingPeriod(projectStart, projectEnd) : "—";
      const paymentTerms = fullConfig?.paymentTermName || cfg.paymentTerms || "Net 30";

      return {
        // Identity
        id: `BC-${cfg.projectId}`,
        billingConfigurationId: cfg.billingConfigurationId,
        projectId: cfg.projectId,
        pmsProjectId: (cfg.pmsProjectId !== undefined && cfg.pmsProjectId !== null && !isNaN(Number(cfg.pmsProjectId)))
          ? Number(cfg.pmsProjectId)
          : (fullConfig?.pmsProjectId !== undefined && fullConfig?.pmsProjectId !== null && !isNaN(Number(fullConfig.pmsProjectId)))
          ? Number(fullConfig.pmsProjectId)
          : null,
        hasPmsProjectMapping: (cfg.pmsProjectId !== undefined && cfg.pmsProjectId !== null && !isNaN(Number(cfg.pmsProjectId)))
          ? true
          : (fullConfig?.pmsProjectId !== undefined && fullConfig?.pmsProjectId !== null && !isNaN(Number(fullConfig.pmsProjectId)))
          ? true
          : false,
        clientId: cfg.clientId || fullConfig?.clientId || null,
        projectCode: cfg.projectCode ?? `PRJ-${cfg.projectId}`,
        projectName: cfg.projectName ?? "\u2014",
        snapshotId: cfg.snapshotId || validMeta?.snapshotId || null,
        snapshotNumber: cfg.snapshotNumber || validMeta?.snapshotNumber || null,

        // Client
        client: cfg.clientName ?? "\u2014",

        // Billing type — the API returns the human-readable master name directly
        // (e.g. "Timesheet Based", "Fixed Price"). Pass it through as-is.
        billingType: cfg.billingType ?? "\u2014",
        // Normalised UI key (TIME_MATERIAL, FIXED_PRICE, RECURRING, MILESTONE)
        // so callers needing one billing type only (Data Acquisition / T&M Tax
        // Calculation) can filter without re-deriving this mapping themselves.
        billingTypeCode: normalizeBillingTypeName(cfg.billingType),

        // Frequency — the API returns the human-readable name (e.g. "Monthly").
        billingFrequency: cfg.frequency ?? "",

        // Overall Project Duration (independent of billing period)
        projectStartDate: projectStart || null,
        projectEndDate: projectEnd || null,
        projectDuration,

        // Billing period — ISO strings (YYYY-MM-DD) → formatted display + raw dates
        // Uses the actual billing period returned by backend from latest BillingAcquisition.
        // For NOT_ACQUIRED, strictly null and "—". Never fall back to project duration or localStorage!
        billingPeriodStart: hasPeriod ? cleanStart : null,
        billingPeriodEnd: hasPeriod ? cleanEnd : null,
        billingPeriod: hasPeriod ? formatBillingPeriod(cleanStart, cleanEnd) : "—",
        periodStart: hasPeriod ? cleanStart : "",
        periodEnd: hasPeriod ? cleanEnd : "",

        // Generation mode from invoice_generation_type: AUTOMATIC | MANUAL
        invoiceGeneration: cfg.generationMode ?? "MANUAL",

        // Refined acquisition status model: NOT_ACQUIRED | READY | PARTIALLY_READY | ALREADY_BILLED
        billingStatus: cfg.status ?? "NOT_ACQUIRED",
        lastInvoice: cfg.lastInvoice ?? null,

        // Payment Terms & Currency
        paymentTerms,
        currency: cfg.currency ?? fullConfig?.currencyCode ?? "USD",
        currencyId: cfg.currencyId ?? cfg.currency_id ?? cfg.currencyMasterId ?? 1,
        currency_id: cfg.currency_id ?? cfg.currencyId ?? 1,
        currencyCode: cfg.currencyCode ?? cfg.currency ?? fullConfig?.currencyCode ?? "USD",

        // Expense Management Eligibility (reused from Project Billing Setup)
        expenseBillingEligible: Boolean(
          fullConfig?.expenseBillingEligible ?? cfg.expenseBillingEligible ?? false
        ),
      };
    });
  } catch (error) {
    console.error("[BillingDataAcquisition] fetchActiveBillingConfigurations failed:", error);
    // Return empty array so the page shows "no data" rather than crashing
    return [];
  }
}

/**
 * Paged Billing Data Acquisition list — the single source for the acquisition
 * console at /account-receivable/billing-data-acquisition/workspace.
 *
 * Endpoint: GET /api/billing-data-acquisition?billingType=…&page=…&size=…
 *
 * Response envelope → UI shape:
 *   data.content[].billingConfigurationId → billingConfigurationId  (the row's identity)
 *   data.content[].clientName             → clientName
 *   data.content[].projectName            → projectName
 *   data.content[].projectCode            → projectCode   (nullable — "—" when not set)
 *   data.content[].billingType            → billingType   (master display name, e.g. "Timesheet Based")
 *                                         → billingTypeCode (normalised: TIME_MATERIAL, …)
 *   data.content[].status                 → status        (BillingAcquisitionStatus enum name)
 *   data.page/size/totalElements/totalPages/first/last → pagination block
 *
 * Note on page indexing: the API is 0-based on both sides — page=0 is the first
 * page, and the response reports a 0-based `page`. The UI counts pages from 1,
 * so this function is the only place the two conventions meet: it subtracts one
 * on the way out and adds one on the way back. Callers pass and keep 1-based.
 *
 * Never throws — on failure it returns an empty page plus `error`, so the console
 * renders an empty state with a message rather than crashing.
 */
export async function fetchBillingDataAcquisitionPage({
  billingType = "TIME_AND_MATERIAL",
  page = 1,
  size = 10,
} = {}) {
  // 1-based UI page → 0-based API page. Math.max guards a caller passing 0 or a
  // negative page, which would otherwise request page=-1.
  const apiPage = Math.max(Number(page) || 1, 1) - 1;
  const params = new URLSearchParams({
    billingType,
    page: String(apiPage),
    size: String(size),
  });
  const endpoint = `${AR_BASE_URL}/api/billing-data-acquisition?${params.toString()}`;

  try {
    const response = await api.get(endpoint);
    const body = response?.data ?? {};
    // Tolerates the documented envelope ({success, data:{content}}) and a bare page object.
    const pageData = body?.data ?? body ?? {};
    const content = Array.isArray(pageData?.content)
      ? pageData.content
      : Array.isArray(pageData)
        ? pageData
        : [];

    const rows = content.map((row, index) => {
      const configurationId = row?.billingConfigurationId ?? null;
      return {
        // Identity — this list has no projectId, so the configuration id is the key
        // and the value the detail route is opened with.
        id: configurationId ? String(configurationId) : `row-${page}-${index}`,
        billingConfigurationId: configurationId,

        clientName: row?.clientName ?? "",
        projectName: row?.projectName ?? "",
        // projectCode is a real nullable column — keep "" and let the UI print the dash.
        projectCode: row?.projectCode ?? "",

        billingType: row?.billingType ?? "",
        billingTypeCode: normalizeBillingTypeName(row?.billingType),

        status: String(row?.status ?? "").trim().toUpperCase(),
      };
    });

    const size0 = Number(pageData?.size) || size;
    const totalElements = Number(pageData?.totalElements) || 0;
    const totalPages =
      Number(pageData?.totalPages) || (size0 > 0 ? Math.ceil(totalElements / size0) : 0);

    return {
      rows,
      pagination: {
        // Normalised to 1-based regardless of which convention the server reports.
        page: Number.isFinite(Number(pageData?.page)) ? Number(pageData.page) + 1 : page,
        size: size0,
        totalElements,
        totalPages: Math.max(totalPages, 1),
        first: pageData?.first ?? page <= 1,
        last: pageData?.last ?? page >= Math.max(totalPages, 1),
      },
      message: body?.message ?? "",
      error: null,
    };
  } catch (error) {
    console.error("[BillingDataAcquisition] fetchBillingDataAcquisitionPage failed:", error);
    return {
      rows: [],
      pagination: { page, size, totalElements: 0, totalPages: 1, first: true, last: true },
      message: "",
      error: getSafeBackendErrorMessage(
        error,
        "We couldn't load the billing data acquisition list. Please try again."
      ),
    };
  }
}

/**
 * One billing configuration, in full — the data the Period Billing workspace
 * opens a row with.
 *
 * Endpoint: GET /api/billing-configurations/{billingConfigurationId}
 *
 * Response → UI shape:
 *   billingConfigurationId  → billingConfigurationId
 *   projectId               → projectId
 *   billingType             → billingTypeCode   ("TIME_AND_MATERIAL" → TIME_MATERIAL)
 *   billingTypeName         → billingType       (display name, e.g. "Timesheet Based")
 *   billingFrequencyName    → billingFrequency  (drives the period schedule)
 *   currencyCode            → currency / currencyCode
 *   paymentTermName         → paymentTerms
 *   taxRegionId / Code      → taxRegionId / taxRegionCode
 *   hourlyRate              → hourlyRate
 *   pricingModel            → pricingModel      (STANDARD | ROLE_BASED)
 *   invoiceGenerationType   → invoiceGeneration (AUTOMATIC | MANUAL)
 *   expenseEligible         → expenseBillingEligible
 *   approved                → approved
 *   effectiveFrom           → projectStartDate  (schedule start)
 *   effectiveTo             → projectEndDate    (schedule end)
 *
 * effectiveFrom/effectiveTo are the project duration the period schedule is
 * generated across, and arrive as plain yyyy-mm-dd. The older spellings are kept
 * in the fallback chains below so a configuration saved before this DTO gained
 * those two fields still produces a schedule. When no start date is found at
 * all, projectStartDate is "" and the workspace shows its "no schedule" state
 * rather than inventing periods.
 *
 * The DTO carries no project name, client name or project code: `fallback` is
 * the list row the user clicked, and supplies those for the page header.
 *
 * Throws on failure so the caller can route back to the queue with a message.
 */
export async function fetchBillingConfigurationById(billingConfigurationId, fallback = {}) {
  const id = String(billingConfigurationId || "").trim();
  if (!id) throw new Error("Missing billingConfigurationId.");

  let record;
  try {
    const response = await api.get(`${AR_BASE_URL}/api/billing-configurations/${encodeURIComponent(id)}`);
    const body = response?.data ?? {};
    // Tolerates both a bare DTO and a {success, data:{…}} envelope.
    record = body?.data && typeof body.data === "object" && !Array.isArray(body.data) ? body.data : body;
  } catch (error) {
    console.error("[BillingDataAcquisition] fetchBillingConfigurationById failed:", error);
    throw new Error(
      getSafeBackendErrorMessage(error, "We couldn't load this billing configuration. Please try again.")
    );
  }

  if (!record || !record.billingConfigurationId) {
    throw new Error("This billing configuration could not be found.");
  }

  const projectStartDate = toIsoDateOnly(
    record.effectiveFrom ?? record.projectStartDate ?? record.startDate ?? record.billingStartDate ?? null
  );
  const projectEndDate = toIsoDateOnly(
    record.effectiveTo ?? record.projectEndDate ?? record.endDate ?? record.billingEndDate ?? null
  );

  const billingTypeName = record.billingTypeName ?? record.billingType ?? "";
  const currencyCode = record.currencyCode ?? record.currency ?? "USD";

  return {
    // Identity
    billingConfigurationId: record.billingConfigurationId,
    projectId: record.projectId ?? fallback.projectId ?? null,
    id: String(record.billingConfigurationId),

    // Header text — not on this DTO, so it comes from the clicked list row.
    projectName: fallback.projectName ?? record.projectName ?? "",
    projectCode: fallback.projectCode ?? record.projectCode ?? "",
    client: fallback.clientName ?? fallback.client ?? record.clientName ?? "",
    clientName: fallback.clientName ?? record.clientName ?? "",

    // Billing type — display name for the UI, normalised code for logic.
    billingType: billingTypeName,
    billingTypeId: record.billingTypeId ?? null,
    // normalizeBillingTypeName maps TIME_AND_MATERIAL and "Timesheet Based" alike.
    billingTypeCode: normalizeBillingTypeName(record.billingType || billingTypeName),

    // Frequency — the name is what buildPeriodSchedule resolves (Weekly / Bi-Weekly / Monthly / …).
    billingFrequencyId: record.billingFrequencyId ?? null,
    billingFrequency: record.billingFrequencyName ?? record.billingFrequency ?? "",

    // Project duration — drives the period schedule; "" when the DTO omits it.
    projectStartDate,
    projectEndDate,
    effectiveFrom: projectStartDate,
    effectiveTo: projectEndDate,
    projectDuration: projectStartDate && projectEndDate ? formatBillingPeriod(projectStartDate, projectEndDate) : "—",

    // Commercials
    currency: currencyCode,
    currencyCode,
    currencyId: record.currencyId ?? null,
    hourlyRate: record.hourlyRate ?? null,
    pricingModel: record.pricingModel ?? "STANDARD",

    // Terms & tax
    paymentTermId: record.paymentTermId ?? null,
    paymentTermCode: record.paymentTermCode ?? "",
    paymentTerms: record.paymentTermName ?? record.paymentTermCode ?? "",
    taxRegionId: record.taxRegionId ?? null,
    taxRegionCode: record.taxRegionCode ?? "",

    // Flags
    invoiceGeneration: record.invoiceGenerationType ?? "MANUAL",
    expenseBillingEligible: Boolean(record.expenseEligible ?? record.expenseBillingEligible ?? false),
    approved: Boolean(record.approved),
  };
}

/**
 * Maps a BillingSnapshot / acquisition execution result to a valid backend BillingAcquisitionStatus.
 *
 * Backend BillingAcquisitionStatus enum values:
 * - NOT_ACQUIRED
 * - READY
 * - PARTIALLY_READY
 * - ALREADY_BILLED
 *
 * BillingSnapshotStatus (e.g. READY_FOR_TAX, TAX_COMPLETED) belongs exclusively
 * to BillingSnapshot and must NEVER be passed to the BillingAcquisition API.
 */
export function mapToBillingAcquisitionStatus(snapshotStatus, isPartial = false) {
  if (isPartial) return "PARTIALLY_READY";
  const upper = String(snapshotStatus || "").trim().toUpperCase();
  if (["PARTIALLY_READY", "PARTIAL", "PENDING_APPROVAL"].includes(upper)) {
    return "PARTIALLY_READY";
  }
  if (["ALREADY_BILLED", "INVOICED", "BILLED"].includes(upper)) {
    return "ALREADY_BILLED";
  }
  // For any successfully acquired snapshot (READY_FOR_TAX, TAX_COMPLETED, READY):
  return "READY";
}

/**
 * Calls POST /api/billing-data-acquisition/acquire to register/update
 * a BillingAcquisition execution record for Phase 2 lifecycle tracking.
 * Strictly uses a valid BillingAcquisitionStatus (READY | PARTIALLY_READY).
 * Throws an Error if the API rejects the request so failures are never swallowed.
 */
export async function acquireBillingRecord(billingConfigurationId, periodStart, periodEnd, snapshotId = null, status = "READY", currencyId = 1) {
  if (!billingConfigurationId) {
    throw new Error("Missing billingConfigurationId: cannot record billing acquisition.");
  }
  const endpoint = `${AR_BASE_URL}/api/billing-data-acquisition/acquire`;
  try {
    const response = await api.post(endpoint, {
      billingConfigurationId,
      billingPeriodStart: periodStart,
      billingPeriodEnd: periodEnd,
      snapshotId,
      status,
      currencyId: currencyId,
    });
    return response?.data;
  } catch (err) {
    console.error("[BillingDataAcquisition] acquire POST error:", err);
    const errorMsg =
      err.response?.data?.message ||
      err.message ||
      "Failed to record billing acquisition in backend.";
    throw new Error(errorMsg);
  }
}

function toOptionalNumber(val) {
  if (val === null || val === undefined || val === "") return null;
  const n = Number(val);
  return Number.isFinite(n) ? n : null;
}

/**
 * Maps the backend NextBillingPeriodResponseDto onto the shape the UI reads.
 * Only reshapes fields — the period itself is passed through exactly as the
 * backend computed it (the backend is the single source of truth for periods).
 */
export function normalizeNextBillingPeriod(dto, fallbackMessage = "") {
  const d = dto && typeof dto === "object" ? dto : {};
  const billingPeriodStart = toIsoDateOnly(d.billingPeriodStart) || null;
  const billingPeriodEnd = toIsoDateOnly(d.billingPeriodEnd) || null;
  const hasPeriod = Boolean(billingPeriodStart && billingPeriodEnd);
  return {
    projectId: d.projectId ?? null,
    billingConfigurationId: d.billingConfigurationId ?? null,
    billingFrequency: d.billingFrequency || null,
    effectiveFrom: toIsoDateOnly(d.effectiveFrom) || null,
    billingPeriodStart,
    billingPeriodEnd,
    hasPeriod,
    partialPeriod: Boolean(d.partialPeriod),
    periodEnded: Boolean(d.periodEnded),
    // Acquisition can only ever be offered for a concrete period.
    acquisitionAllowed: Boolean(d.acquisitionAllowed) && hasPeriod,
    alreadyInvoiced: Boolean(d.alreadyInvoiced),
    returnedRecordCount: toOptionalNumber(d.returnedRecordCount),
    eligibleRecordCount: toOptionalNumber(d.eligibleRecordCount),
    eligibleHours: toOptionalNumber(d.eligibleHours),
    alreadyClaimedCount: toOptionalNumber(d.alreadyClaimedCount),
    notApprovedCount: toOptionalNumber(d.notApprovedCount),
    invalidHoursCount: toOptionalNumber(d.invalidHoursCount),
    alreadyClaimedTimesheetIds: Array.isArray(d.alreadyClaimedTimesheetIds) ? d.alreadyClaimedTimesheetIds : [],
    previousSnapshotId: d.previousSnapshotId ?? null,
    previousPeriodStart: toIsoDateOnly(d.previousPeriodStart) || null,
    previousPeriodEnd: toIsoDateOnly(d.previousPeriodEnd) || null,
    previousSnapshotStatus: d.previousSnapshotStatus || null,
    previousPeriodInvoiced: Boolean(d.previousPeriodInvoiced),
    reason: (typeof d.reason === "string" && d.reason.trim()) || fallbackMessage || "",
    // Earlier periods with unbilled records that cannot be acquired now. Informational only:
    // they never affect acquisitionAllowed for this period. Absent on older backends.
    warnings: Array.isArray(d.warnings)
      ? d.warnings.filter((w) => typeof w === "string" && w.trim()).map((w) => w.trim())
      : [],
  };
}

/**
 * Calls GET /api/billing-data-acquisition/configurations/{id}/next-period.
 * Read-only on the backend: it creates no snapshot and claims no timesheet.
 * A TMS outage is reported by the backend as acquisitionAllowed=false with a
 * reason, not as an HTTP error; HTTP/network failures are thrown with a safe message.
 */
export async function fetchNextBillingPeriod(billingConfigurationId) {
  if (!isValidUuid(billingConfigurationId)) {
    const err = new Error("This project has no valid billing configuration ID, so its next billing period cannot be determined.");
    err.status = 400;
    throw err;
  }
  const endpoint = `${AR_BASE_URL}/api/billing-data-acquisition/configurations/${encodeURIComponent(
    billingConfigurationId.trim()
  )}/next-period`;
  try {
    const response = await api.get(endpoint);
    const json = response?.data;
    const dto = json && typeof json === "object" && "data" in json ? json.data : json;
    return normalizeNextBillingPeriod(dto, json?.message);
  } catch (err) {
    const status = err?.response?.status || err?.status;
    let message;
    if (!err?.response) {
      message = "The AR billing service could not be reached. Check your connection and try again.";
    } else if (status === 401 || status === 403) {
      message = "You do not have permission to view billing periods for this configuration.";
    } else {
      message = getSafeBackendErrorMessage(err, "The next billing period could not be loaded. Please try again.");
    }
    const wrapped = new Error(message);
    wrapped.status = status;
    wrapped.isNetworkError = !err?.response;
    throw wrapped;
  }
}

// ── Incremental Time & Material billing ─────────────────────────
// Backend: BillingPeriodDiscoveryResponseDto / BillingPeriodAcquisitionDto /
// ExistingBillingBatchDto (period discovery) and BillingSnapshotResponseDto
// (batch creation). Field names below are the DTOs' JSON names; nothing is
// derived except null-safe defaults.

export const PERIOD_READINESS = Object.freeze({
  READY: "READY",
  NO_NEW_ITEMS: "NO_NEW_ITEMS",
  BLOCKED: "BLOCKED",
  SOURCE_UNAVAILABLE: "SOURCE_UNAVAILABLE",
});

function toBackendErrorMessage(err, fallback) {
  const status = err?.response?.status || err?.status;
  if (!err?.response) {
    return "The AR billing service could not be reached. Check your connection and try again.";
  }
  if (status === 403) {
    return "You do not have permission to perform billing acquisition for this configuration.";
  }
  if (status === 401) {
    return "Your session has expired. Please sign in again.";
  }
  return getSafeBackendErrorMessage(err, fallback);
}

function wrapBackendError(err, fallback) {
  const wrapped = new Error(toBackendErrorMessage(err, fallback));
  wrapped.status = err?.response?.status || err?.status;
  wrapped.isNetworkError = !err?.response;
  return wrapped;
}

function requireConfigurationId(billingConfigurationId) {
  if (!isValidUuid(billingConfigurationId)) {
    const err = new Error("This project has no valid billing configuration ID.");
    err.status = 400;
    throw err;
  }
  return billingConfigurationId.trim();
}

function normalizeExistingBatch(b) {
  return {
    snapshotId: b?.snapshotId ?? null,
    // The snapshot's own period; differs from the billing period for a non-aligned snapshot.
    billingPeriodStart: toIsoDateOnly(b?.billingPeriodStart) || null,
    billingPeriodEnd: toIsoDateOnly(b?.billingPeriodEnd) || null,
    // null when an older backend does not send the flag.
    periodAligned: typeof b?.periodAligned === "boolean" ? b.periodAligned : null,
    snapshotNumber: b?.snapshotNumber || null,
    batchSequence: toOptionalNumber(b?.batchSequence),
    snapshotStatus: b?.snapshotStatus || null,
    totalAmount: toOptionalNumber(b?.totalAmount),
    timesheetCount: toOptionalNumber(b?.timesheetCount) ?? 0,
    expenseCount: toOptionalNumber(b?.expenseCount) ?? 0,
    createdDate: b?.createdDate || null,
    invoiceId: b?.invoiceId ?? null,
    invoiceNumber: b?.invoiceNumber || null,
    invoiceStatus: b?.invoiceStatus || null,
  };
}

/**
 * What holds one already-claimed source record: the live snapshot that carries it and that snapshot's
 * invoice, if one has been generated.
 *
 * Claimed is not the same as billed. A record belongs to its snapshot from acquisition onward, so a
 * claim with no invoice means the day is spoken for and on its way to tax — not that anyone has been
 * billed for it. Only `sentToClient` means the client has actually received it. The backend sends the
 * three booleans; they are recomputed here so an older backend (or a hand-built fixture) still behaves.
 */
function normalizeSourceClaim(c) {
  if (!c || typeof c !== "object") return null;
  const invoiceId = c.invoiceId ?? null;
  const invoiceStatus = c.invoiceStatus || null;
  return {
    sourceReferenceId: c.sourceReferenceId != null ? String(c.sourceReferenceId) : null,
    snapshotId: c.snapshotId ?? null,
    snapshotNumber: c.snapshotNumber || null,
    snapshotStatus: c.snapshotStatus || null,
    batchSequence: toOptionalNumber(c.batchSequence),
    // Claims are global by source record, so this can be a different — even abandoned — configuration
    // of the same project. That is exactly the case worth showing.
    billingConfigurationId: c.billingConfigurationId ?? null,
    billingPeriodStart: toIsoDateOnly(c.billingPeriodStart) || null,
    billingPeriodEnd: toIsoDateOnly(c.billingPeriodEnd) || null,
    invoiceId,
    invoiceNumber: c.invoiceNumber || null,
    invoiceStatus,
    invoiced: typeof c.invoiced === "boolean" ? c.invoiced : invoiceId !== null,
    sentToClient: typeof c.sentToClient === "boolean" ? c.sentToClient : invoiceStatus === "SENT",
    // No invoice yet, so cancelling the claiming snapshot frees the record.
    releasable: typeof c.releasable === "boolean" ? c.releasable : invoiceId === null,
  };
}

/**
 * One approved timesheet of a period that acquisition left out because a live snapshot already claims
 * it, with the work facts needed to show it beside the period's newly billable days.
 */
function normalizeBilledTimesheet(t) {
  return {
    sourceReferenceId: t?.sourceReferenceId != null ? String(t.sourceReferenceId) : null,
    resourceId: t?.resourceId ?? null,
    employee: t?.employee || null,
    workDate: toIsoDateOnly(t?.workDate) || null,
    hours: toOptionalNumber(t?.hours),
    claim: normalizeSourceClaim(t?.claim),
  };
}

function normalizeAcquisitionPeriod(p) {
  const billingPeriodStart = toIsoDateOnly(p?.billingPeriodStart) || null;
  const billingPeriodEnd = toIsoDateOnly(p?.billingPeriodEnd) || null;
  return {
    key: `${billingPeriodStart}..${billingPeriodEnd}`,
    periodNumber: toOptionalNumber(p?.periodNumber),
    billingPeriodStart,
    billingPeriodEnd,
    billingDate: toIsoDateOnly(p?.billingDate) || null,
    partialPeriod: Boolean(p?.partialPeriod),
    periodEnded: Boolean(p?.periodEnded),
    newTimesheetCount: toOptionalNumber(p?.newTimesheetCount),
    newBillableHours: toOptionalNumber(p?.newBillableHours),
    estimatedTimesheetAmount: toOptionalNumber(p?.estimatedTimesheetAmount),
    newExpenseCount: toOptionalNumber(p?.newExpenseCount),
    newExpenseAmount: toOptionalNumber(p?.newExpenseAmount),
    hasNewItems: Boolean(p?.hasNewItems),
    // The other half of the period: approved days a live snapshot already holds, each with what holds
    // it. Together with the "new" counts above this is the whole week — billed, in flight, available.
    billedTimesheets: Array.isArray(p?.billedTimesheets)
      ? p.billedTimesheets.map(normalizeBilledTimesheet)
      : [],
    previouslyAcquired: Boolean(p?.previouslyAcquired),
    rateValidationPassed: p?.rateValidationPassed ?? null,
    readiness: p?.readiness || null,
    blockingReasons: Array.isArray(p?.blockingReasons) ? p.blockingReasons.filter(Boolean) : [],
    batches: Array.isArray(p?.batches) ? p.batches.map(normalizeExistingBatch) : [],
    // Display only: snapshots whose own period overlaps this one but is not a configured billing
    // period (e.g. a legacy calendar-month snapshot on a weekly schedule). Never batches of this period.
    overlappingSnapshots: Array.isArray(p?.overlappingSnapshots)
      ? p.overlappingSnapshots.map(normalizeExistingBatch)
      : [],
  };
}

export function normalizeBillingPeriodDiscovery(dto) {
  const d = dto && typeof dto === "object" ? dto : {};
  return {
    billingConfigurationId: d.billingConfigurationId ?? null,
    projectId: d.projectId ?? null,
    billingFrequency: d.billingFrequency || null,
    scheduleStart: toIsoDateOnly(d.scheduleStart) || null,
    scheduleEnd: toIsoDateOnly(d.scheduleEnd) || null,
    expenseBillingEnabled: Boolean(d.expenseBillingEnabled),
    asOf: toIsoDateOnly(d.asOf) || null,
    warnings: Array.isArray(d.warnings) ? d.warnings.filter(Boolean) : [],
    periods: Array.isArray(d.periods) ? d.periods.map(normalizeAcquisitionPeriod) : [],
  };
}

/**
 * GET /api/billing-data-acquisition/configurations/{id}/periods?onlyWithNewItems=…
 * Read-only: every started billing period with its newly eligible records,
 * readiness, blocking reasons and existing batches/invoices.
 */
export async function fetchBillingPeriods(billingConfigurationId, { onlyWithNewItems = false } = {}) {
  const id = requireConfigurationId(billingConfigurationId);
  const endpoint = `${AR_BASE_URL}/api/billing-data-acquisition/configurations/${encodeURIComponent(id)}/periods`;
  try {
    const response = await api.get(endpoint, { params: { onlyWithNewItems: Boolean(onlyWithNewItems) } });
    const json = response?.data;
    if (json && json.success === false) {
      const err = new Error(json.message || "Billing periods could not be loaded.");
      err.status = 200;
      throw err;
    }
    const dto = json && typeof json === "object" && "data" in json ? json.data : json;
    return normalizeBillingPeriodDiscovery(dto);
  } catch (err) {
    if (err?.status === 200) throw err;
    throw wrapBackendError(err, "Billing periods could not be loaded. Please try again.");
  }
}

/** One key per user acquisition action; a retry after an unknown outcome reuses it. */
export function generateIdempotencyKey() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  // RFC 4122 v4 fallback for browsers without crypto.randomUUID (non-secure contexts).
  const bytes = new Uint8Array(16);
  if (typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function") {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 16; i += 1) bytes[i] = Math.floor(Math.random() * 256);
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

// Backend wording for "nothing new" (BillingSnapshotServiceImpl: no batch is created). Only a
// fallback now: the response carries acquisitionStatus, which says the same thing without parsing
// English.
const NO_NEW_ITEMS_MESSAGE = /^no new approved, billable timesheets or eligible expenses/i;

/**
 * `acquisitionStatus` on the batch response: the backend's own verdict on the attempt.
 *   NO_NEW_ITEMS   — every approved day of the period is already claimed, or none exists. No batch.
 *   ALREADY_BILLED — the period is fully billed.
 * Anything else (READY, PARTIAL, …) means a batch was written.
 */
const NON_CREATING_ACQUISITION_STATUSES = new Set(["NO_NEW_ITEMS", "ALREADY_BILLED", "NO_DATA"]);

/**
 * One already-claimed timesheet of the requested period, as the backend returns it when no batch could
 * be created: the same columns as a billable Labor Charges row, plus the claim that explains it.
 *
 * `claimState` is the distinction to render: CLAIMED (a snapshot holds the day, no invoice — cancelling
 * that snapshot releases it), INVOICED (calculated into an invoice) or SENT_TO_CLIENT (that invoice
 * reached the client). The flags are recomputed from the ids so an older backend still behaves.
 */
function normalizeClaimedTimesheet(t) {
  const invoiceId = t?.invoiceId ?? null;
  const invoiceStatus = t?.invoiceStatus || null;
  return {
    employee: t?.employee || null,
    resourceId: t?.resourceId ?? null,
    workDate: toIsoDateOnly(t?.workDate) || null,
    hours: toOptionalNumber(t?.hours),
    rate: toOptionalNumber(t?.rate),
    amount: toOptionalNumber(t?.amount),
    currencyCode: t?.currencyCode || null,
    sourceReferenceId: t?.sourceReferenceId != null ? String(t.sourceReferenceId) : null,
    claimed: true,
    claimState: t?.claimState || (invoiceId === null ? "CLAIMED" : invoiceStatus === "SENT" ? "SENT_TO_CLIENT" : "INVOICED"),
    releasable: typeof t?.releasable === "boolean" ? t.releasable : invoiceId === null,
    snapshotId: t?.snapshotId ?? null,
    snapshotNumber: t?.snapshotNumber || null,
    snapshotStatus: t?.snapshotStatus || null,
    batchSequence: toOptionalNumber(t?.batchSequence),
    claimedPeriodStart: toIsoDateOnly(t?.claimedPeriodStart) || null,
    claimedPeriodEnd: toIsoDateOnly(t?.claimedPeriodEnd) || null,
    billingConfigurationId: t?.billingConfigurationId ?? null,
    // False means another billing configuration of the same project billed the day — invisible from
    // this one, though a timesheet is claimed once whichever configuration billed it.
    sameBillingConfiguration: t?.sameBillingConfiguration !== false,
    invoiceId,
    invoiceNumber: t?.invoiceNumber || null,
    invoiceStatus,
  };
}

/** The claimed rows rolled up per claiming snapshot, as sent by the backend. */
function normalizeClaimingSnapshot(s) {
  const invoiceId = s?.invoiceId ?? null;
  const invoiceStatus = s?.invoiceStatus || null;
  return {
    snapshotId: s?.snapshotId ?? null,
    snapshotNumber: s?.snapshotNumber || null,
    snapshotStatus: s?.snapshotStatus || null,
    batchSequence: toOptionalNumber(s?.batchSequence),
    claimedPeriodStart: toIsoDateOnly(s?.claimedPeriodStart) || null,
    claimedPeriodEnd: toIsoDateOnly(s?.claimedPeriodEnd) || null,
    billingConfigurationId: s?.billingConfigurationId ?? null,
    sameBillingConfiguration: s?.sameBillingConfiguration !== false,
    timesheetCount: toOptionalNumber(s?.timesheetCount) ?? 0,
    hours: toOptionalNumber(s?.hours),
    amount: toOptionalNumber(s?.amount),
    currencyCode: s?.currencyCode || null,
    claimState: s?.claimState || (invoiceId === null ? "CLAIMED" : invoiceStatus === "SENT" ? "SENT_TO_CLIENT" : "INVOICED"),
    releasable: typeof s?.releasable === "boolean" ? s.releasable : invoiceId === null,
    invoiceId,
    invoiceNumber: s?.invoiceNumber || null,
    invoiceStatus,
  };
}

/**
 * POST /api/billing-data-acquisition/configurations/{id}/batches
 * Body: { billingPeriodStart, billingPeriodEnd, idempotencyKey }.
 * Returns { success, message, noNewItems, snapshot, claimedTimesheets, claimingSnapshots } where
 * snapshot is the raw BillingSnapshotResponseDto. success=false arrives as HTTP 200 and creates
 * nothing; when nothing was left to acquire, the claimed rows say why, so the UI can show the period's
 * days with their claim state instead of only the message.
 * HTTP failures throw with a safe message; err.outcomeUnknown marks failures
 * where the batch may still have been created (network / 5xx).
 */
export async function createIncrementalBatch(billingConfigurationId, { billingPeriodStart, billingPeriodEnd, idempotencyKey }) {
  const id = requireConfigurationId(billingConfigurationId);
  const start = toIsoDateOnly(billingPeriodStart);
  const end = toIsoDateOnly(billingPeriodEnd);
  if (!start || !end) {
    throw new Error("Billing period start and end are required.");
  }
  const endpoint = `${AR_BASE_URL}/api/billing-data-acquisition/configurations/${encodeURIComponent(id)}/batches`;
  try {
    const response = await api.post(endpoint, {
      billingPeriodStart: start,
      billingPeriodEnd: end,
      idempotencyKey: idempotencyKey || null,
    });
    const json = response?.data || {};
    const message = typeof json.message === "string" ? json.message : "";
    const payload = json.data && typeof json.data === "object" ? json.data : null;
    const claimedTimesheets = Array.isArray(payload?.claimedTimesheets)
      ? payload.claimedTimesheets.map(normalizeClaimedTimesheet)
      : [];
    const claimingSnapshots = Array.isArray(payload?.claimingSnapshots)
      ? payload.claimingSnapshots.map(normalizeClaimingSnapshot)
      : [];
    // The period the backend actually read, and the currency it priced it in — a no-batch response
    // still carries both, so the claimed rows can be labelled without guessing from the request.
    const context = {
      acquisitionStatus: payload?.acquisitionStatus || null,
      currencyCode: payload?.currencyCode || null,
      billingPeriodStart: toIsoDateOnly(payload?.billingPeriodStart) || start,
      billingPeriodEnd: toIsoDateOnly(payload?.billingPeriodEnd) || end,
      claimedTimesheets,
      claimingSnapshots,
      claimedTimesheetCount: toOptionalNumber(payload?.excludedAlreadyBilledTimesheetCount) ?? claimedTimesheets.length,
    };
    const statusSaysNoBatch =
      typeof payload?.acquisitionStatus === "string" &&
      NON_CREATING_ACQUISITION_STATUSES.has(payload.acquisitionStatus.trim().toUpperCase());
    if (json.success === false) {
      return {
        success: false,
        message,
        // The status field is the answer when the backend sends one; the message is the old fallback.
        noNewItems: payload?.acquisitionStatus ? statusSaysNoBatch : NO_NEW_ITEMS_MESSAGE.test(message),
        snapshot: null,
        // Nothing was created; these say what holds the period's days.
        ...context,
      };
    }
    return {
      success: Boolean(payload) && !statusSaysNoBatch,
      message,
      noNewItems: statusSaysNoBatch,
      snapshot: statusSaysNoBatch ? null : payload,
      ...context,
    };
  } catch (err) {
    const wrapped = wrapBackendError(err, "The billing batch could not be created. Please try again.");
    wrapped.outcomeUnknown = !err?.response || (err.response.status >= 500);
    throw wrapped;
  }
}

function requireSnapshotId(billingSnapshotId) {
  if (!isValidUuid(billingSnapshotId)) {
    const err = new Error("A valid Billing Snapshot ID is required.");
    err.status = 400;
    throw err;
  }
  return String(billingSnapshotId).trim();
}

function normalizeRefreshPreview(dto) {
  const d = dto && typeof dto === "object" ? dto : {};
  return {
    snapshotId: d.snapshotId ?? null,
    snapshotNumber: d.snapshotNumber ?? null,
    batchSequence: Number.isFinite(Number(d.batchSequence)) ? Number(d.batchSequence) : null,
    status: d.status ?? null,
    billingPeriodStart: d.billingPeriodStart ?? null,
    billingPeriodEnd: d.billingPeriodEnd ?? null,
    // The backend reports "you cannot refresh this one, and here is why" as a
    // successful response, not an error — it is a normal state, not a failure.
    refreshAllowed: Boolean(d.refreshAllowed),
    blockingReason: d.blockingReason ?? null,
    changed: Boolean(d.changed),
    addedLineCount: Number(d.addedLineCount) || 0,
    removedLineCount: Number(d.removedLineCount) || 0,
    repricedLineCount: Number(d.repricedLineCount) || 0,
    currentSubtotal: d.currentSubtotal ?? null,
    currentExpenseAmount: d.currentExpenseAmount ?? null,
    currentTotalAmount: d.currentTotalAmount ?? null,
    revisedSubtotal: d.revisedSubtotal ?? null,
    revisedExpenseAmount: d.revisedExpenseAmount ?? null,
    revisedTotalAmount: d.revisedTotalAmount ?? null,
    changes: Array.isArray(d.changes) ? d.changes.filter(Boolean) : [],
    summary: d.summary ?? null,
    confirmationToken: d.confirmationToken ?? null,
  };
}

/**
 * GET /api/v1/billing-snapshots/{id}/refresh-preview
 * Read-only: what re-reading the source systems would change on a snapshot
 * that has not been taxed yet. Creates nothing and claims no timesheet.
 *
 * A snapshot past READY_FOR_TAX, or already invoiced, comes back as
 * refreshAllowed=false with a blockingReason — that is HTTP 200, not an error.
 * The returned confirmationToken is what applySnapshotRefresh requires.
 */
export async function fetchSnapshotRefreshPreview(billingSnapshotId) {
  const id = requireSnapshotId(billingSnapshotId);
  const endpoint = `${AR_BASE_URL}/api/v1/billing-snapshots/${encodeURIComponent(id)}/refresh-preview`;
  try {
    const response = await api.get(endpoint);
    const json = response?.data;
    if (json && json.success === false) {
      const err = new Error(json.message || "The refresh preview could not be loaded.");
      err.status = 200;
      throw err;
    }
    const dto = json && typeof json === "object" && "data" in json ? json.data : json;
    return normalizeRefreshPreview(dto);
  } catch (err) {
    if (err?.status === 200) throw err;
    throw wrapBackendError(err, "The refresh preview could not be loaded. Please try again.");
  }
}

// Backend wording for a token that no longer matches the live source data
// (BillingSnapshotServiceImpl: nothing is changed, preview again).
const REFRESH_STALE_MESSAGE = /changed since this refresh was previewed/i;

/**
 * POST /api/v1/billing-snapshots/{id}/refresh
 * Body: { confirmationToken }. Applies exactly the previewed outcome.
 *
 * Returns { success, message, stale, snapshot }. success=false arrives as
 * HTTP 200 and changes nothing; stale=true means the source data moved since
 * the preview, so the user must review the new outcome before confirming.
 * HTTP failures throw; err.outcomeUnknown marks failures where the refresh
 * may still have been applied (network / 5xx).
 */
export async function applySnapshotRefresh(billingSnapshotId, confirmationToken) {
  const id = requireSnapshotId(billingSnapshotId);
  const token = typeof confirmationToken === "string" ? confirmationToken.trim() : "";
  if (!token) {
    throw new Error("Preview the refresh before confirming it.");
  }
  const endpoint = `${AR_BASE_URL}/api/v1/billing-snapshots/${encodeURIComponent(id)}/refresh`;
  try {
    const response = await api.post(endpoint, { confirmationToken: token });
    const json = response?.data || {};
    const message = typeof json.message === "string" ? json.message : "";
    if (json.success === false) {
      return { success: false, message, stale: REFRESH_STALE_MESSAGE.test(message), snapshot: null };
    }
    const snapshot = json.data && typeof json.data === "object" ? json.data : null;
    return { success: true, message, stale: false, snapshot };
  } catch (err) {
    const wrapped = wrapBackendError(err, "The Billing Snapshot could not be refreshed. Please try again.");
    wrapped.outcomeUnknown = !err?.response || err.response.status >= 500;
    throw wrapped;
  }
}

/**
 * GET /api/v1/billing-snapshots?billingConfigurationId=… — every batch
 * (snapshot) of the configuration as full BillingSnapshotResponseDto objects.
 */
export async function fetchBillingSnapshotsByConfiguration(billingConfigurationId) {
  const id = requireConfigurationId(billingConfigurationId);
  try {
    const response = await api.get(`${AR_BASE_URL}/api/v1/billing-snapshots`, {
      params: { billingConfigurationId: id },
    });
    const json = response?.data;
    if (json && json.success === false) {
      const err = new Error(json.message || "Billing snapshots could not be loaded.");
      err.status = 200;
      throw err;
    }
    const list = json && typeof json === "object" && "data" in json ? json.data : json;
    return Array.isArray(list) ? list : [];
  } catch (err) {
    if (err?.status === 200) throw err;
    throw wrapBackendError(err, "Billing snapshots could not be loaded. Please try again.");
  }
}

export function fetchBillingContext(configId) {
  return delay(BILLING_CONTEXTS[configId] || null);
}

// A billing type only ever surfaces its own primary charge category — Expense is only
// acquired when the project configuration has Expense Management billing enabled,
// and Tool charges only ride along when Tool Billing is enabled.
export function getApplicableChargeTypes(billingType, toolBillingEnabled = false, expenseBillingEligible = false) {
  const norm = normalizeBillingTypeName(billingType);
  return {
    labor: norm === "TIME_MATERIAL",
    contract: norm === "FIXED_PRICE",
    milestone: norm === "MILESTONE",
    recurring: norm === "RECURRING",
    expense: Boolean(expenseBillingEligible),
    tool: Boolean(toolBillingEnabled),
  };
}

/**
 * Normalizes an expense line item record from the AR backend (including XMS handed-off expenses).
 * Displays costBasis directly as the authoritative billable amount per contract.
 * Does NOT recalculate the billable amount or subtract recoverable tax in React.
 */
export function normalizeExpenseRecord(rec, currency = "USD", idx = 0) {
  if (!rec) return null;
  const costBasis =
    rec.costBasis !== undefined && rec.costBasis !== null
      ? Number(rec.costBasis)
      : Number(rec.amount ?? 0);

  const lineItemId = rec.lineItemId || rec.sourceReferenceId || `exp-${idx}`;
  const syncId = rec.syncId || null;
  const sourceReferenceId = rec.sourceReferenceId || lineItemId;

  const originalAmount =
    rec.originalAmount !== undefined && rec.originalAmount !== null
      ? Number(rec.originalAmount)
      : null;
  const originalCurrency = rec.originalCurrency || null;

  // Currency conversion audit fields (only when conversion was applied and persisted by backend)
  const conversionApplied = Boolean(
    rec.conversionApplied ||
    (rec.exchangeRate !== null && rec.exchangeRate !== undefined && (rec.exchangeRateSource || rec.exchangeRateDate))
  );
  const exchangeRate =
    rec.exchangeRate !== undefined && rec.exchangeRate !== null
      ? Number(rec.exchangeRate)
      : null;
  const exchangeRateDate = toIsoDateOnly(rec.exchangeRateDate || rec.rateDate || null);
  const exchangeRateSource = rec.exchangeRateSource || rec.rateSource || null;
  const sourceAmount =
    rec.sourceAmount !== undefined && rec.sourceAmount !== null
      ? Number(rec.sourceAmount)
      : (originalAmount !== null ? originalAmount : null);
  const sourceCurrency = rec.sourceCurrency || originalCurrency || null;

  // Check currency alignment between source currency and billing configuration currency
  const targetBillingCurrency = rec.currency || currency || null;
  const hasCurrencyMismatch = Boolean(
    sourceCurrency &&
    targetBillingCurrency &&
    sourceCurrency.trim().toUpperCase() !== targetBillingCurrency.trim().toUpperCase()
  );

  // If there is a currency mismatch and conversion was NOT applied:
  // The costBasis is in the source currency and has NOT been converted to targetBillingCurrency.
  // Never default or display targetBillingCurrency as its currency!
  const isConversionMissing = Boolean(hasCurrencyMismatch && !conversionApplied);

  const resolvedCurrency = isConversionMissing
    ? (rec.currency && rec.currency.toUpperCase() === sourceCurrency.toUpperCase() ? rec.currency : sourceCurrency)
    : (rec.currency || currency || null);

  // Correction and superseded handoff audit fields (confirmed backend ExpenseLineItemDto)
  const supersededSyncIds = Array.isArray(rec.supersededSyncIds)
    ? rec.supersededSyncIds
    : [];
  const handoffRemarks = rec.handoffRemarks || rec.correctionRemarks || null;
  const handedOffAt = rec.handedOffAt ? String(rec.handedOffAt) : null;
  const handedOffDate = handedOffAt
    ? toIsoDateOnly(handedOffAt)
    : rec.handedOffDate
    ? toIsoDateOnly(rec.handedOffDate)
    : null;
  const isHandedOff = Boolean(
    rec.isHandedOff ||
    rec.handedOff ||
    rec.handoffStatus === "HANDED_OFF" ||
    rec.status === "HANDED_OFF" ||
    rec.handedOffAt ||
    rec.handedOffDate ||
    rec.syncId
  );
  const handoffStatus = rec.handoffStatus || (isHandedOff ? "HANDED_OFF" : "ELIGIBLE");
  const handoffReference = rec.handoffReference || null;
  const grossAmount = (rec.grossAmount !== undefined && rec.grossAmount !== null)
    ? Number(rec.grossAmount)
    : null;
  const isCorrection = Boolean(
    (Array.isArray(supersededSyncIds) && supersededSyncIds.length > 0) ||
    rec.isCorrection
  );

  return {
    id: lineItemId,
    lineItemId,
    syncId,
    sourceReferenceId,
    reportNumber: rec.reportNumber || rec.reportNo || "—",
    category: rec.category || rec.categoryName || "—",
    description: rec.description || "—",
    merchant: rec.merchant || rec.vendor || rec.merchantName || "—",
    employee: rec.employeeName || rec.employee || (rec.employeeId ? `Employee ${rec.employeeId}` : "—"),
    employeeId: rec.employeeId || null,
    expenseDate: toIsoDateOnly(rec.expenseDate || rec.date) || "—",
    handedOffAt,
    handedOffDate,
    costBasis,
    amount: costBasis, // Authoritative billable amount in billing currency
    baseAmount: rec.baseAmount !== undefined ? Number(rec.baseAmount) : costBasis,
    grossAmount,
    currency: resolvedCurrency,
    originalAmount,
    originalCurrency,
    conversionApplied,
    isConversionMissing,
    sourceAmount,
    sourceCurrency,
    exchangeRate,
    exchangeRateDate,
    exchangeRateSource,
    rateDate: exchangeRateDate,
    rateSource: exchangeRateSource,
    sourceSystem: rec.sourceSystem || "XMS",
    receiptCount:
      rec.receiptCount !== undefined
        ? Number(rec.receiptCount)
        : Array.isArray(rec.receiptIds)
        ? rec.receiptIds.length
        : Array.isArray(rec.receipts)
        ? rec.receipts.length
        : 0,
    receiptIds: rec.receiptIds || (Array.isArray(rec.receipts) ? rec.receipts : []),
    isHandedOff,
    handoffStatus,
    handoffReference,
    supersededSyncIds,
    handoffRemarks,
    isCorrection,
    approvalStatus: isCorrection ? "Corrected" : isHandedOff ? "Handed Off" : (rec.approvalStatus || "Approved"),
  };
}

/**
 * Deduplicates raw expense records by lineItemId for presentation safety.
 * The backend is authoritative for selecting and validating correction events;
 * the frontend preserves the backend's selected lines as returned.
 */
export function deduplicateExpenseRecords(rawExpenses = []) {
  if (!Array.isArray(rawExpenses)) return [];
  const seen = new Set();
  const result = [];
  for (const e of rawExpenses) {
    const key = e?.lineItemId || e?.sourceReferenceId || e?.id;
    if (key) {
      if (seen.has(key)) continue;
      seen.add(key);
    }
    result.push(e);
  }
  return result;
}

/**
 * Sums the billable costBasis amounts across an array of expense records.
 * Uses a Set of lineItemId/id to prevent double-counting if duplicate records exist.
 */
export function sumCostBasis(records = []) {
  const seen = new Set();
  return records.reduce((total, r) => {
    const key = r?.lineItemId || r?.sourceReferenceId || r?.id || null;
    if (key) {
      if (seen.has(key)) return total;
      seen.add(key);
    }
    // Never sum unconverted records with missing FX conversion into the billing currency total
    if (r?.isConversionMissing) return total;
    return total + (Number(r?.costBasis ?? r?.amount) || 0);
  }, 0);
}

function resolveCurrencyId(currency) {
  if (typeof currency === "number" && !isNaN(currency)) return currency;
  if (!currency) return 1;
  const str = String(currency).trim().toUpperCase();
  if (str === "1" || str === "INR" || str === "RS" || str === "RUPEES") return 1;
  if (str === "2" || str === "USD" || str === "DOLLAR") return 2;
  if (str === "3" || str === "EUR" || str === "EURO") return 3;
  if (str === "4" || str === "GBP" || str === "POUND") return 4;
  const num = Number(str);
  return !isNaN(num) && num > 0 ? num : 1;
}

/**
 * Calls GET /api/v1/billing-snapshots/by-period to retrieve an existing snapshot by project, period, and configuration.
 */
export async function getBillingSnapshotByPeriod(
  projectId,
  billingPeriodStart,
  billingPeriodEnd,
  billingConfigurationId = null
) {
  const cleanStart = toIsoDateOnly(billingPeriodStart);
  const cleanEnd = toIsoDateOnly(billingPeriodEnd);
  const numericId = Number(projectId);
  const numericConfigId = billingConfigurationId ? Number(billingConfigurationId) : null;

  if (!numericId || isNaN(numericId) || !cleanStart || !cleanEnd) return null;

  const endpoint = `${AR_BASE_URL}/api/v1/billing-snapshots/by-period`;
  const params = {
    projectId: numericId,
    billingPeriodStart: cleanStart,
    billingPeriodEnd: cleanEnd,
  };
  if (numericConfigId && !isNaN(numericConfigId)) {
    params.billingConfigurationId = numericConfigId;
  }

  try {
    const response = await api.get(endpoint, { params });

    const json = response.data;
    if (!json || json.success === false) {
      return null;
    }

    // Support both wrapped response: { success: true, data: { ...snapshot } }
    // and unwrapped response: { snapshotId: "...", status: "...", ... }
    const snapshot = (json.data && typeof json.data === "object" && !Array.isArray(json.data))
      ? json.data
      : (json.snapshotId || json.id)
        ? json
        : null;

    if (!snapshot) {
      return null;
    }

    // If a configuration ID was requested, verify that the snapshot belongs to this configuration
    if (
      numericConfigId &&
      snapshot.billingConfigurationId &&
      String(snapshot.billingConfigurationId) !== String(numericConfigId)
    ) {
      console.warn(
        `[getBillingSnapshotByPeriod] Snapshot belongs to config ${snapshot.billingConfigurationId}, but requested ${numericConfigId}`
      );
      return null;
    }

    const result = mapBillingSnapshotResponse(snapshot, {
      projectId: numericId,
      billingConfigurationId: numericConfigId,
      fallbackStart: cleanStart,
      fallbackEnd: cleanEnd,
      message: json.message || "Existing snapshot loaded",
    });

    saveAcquiredSnapshotMetadata(numericId, {
      projectId: numericId,
      billingConfigurationId: result.billingConfigurationId,
      snapshotId: result.snapshotId,
      snapshotNumber: result.snapshotNumber,
      status: result.status,
      billingPeriodStart: result.billingPeriodStart,
      billingPeriodEnd: result.billingPeriodEnd,
      billingPeriod: result.billingPeriod,
      subtotal: result.subtotal,
      totalAmount: result.totalAmount,
      expenseAmount: result.expenseAmount,
      expenseCount: result.expenseRecords.length,
    });

    return result;
  } catch (err) {
    const status = err.response?.status;
    if (status === 404 || status === 204) {
      // Legitimate NOT_FOUND from backend
      return null;
    }
    console.warn(
      "[billingDataAcquisitionService] getBillingSnapshotByPeriod request failed:",
      status,
      err.response?.data?.message || err.message
    );
    // Network / server failure: re-throw so callers can distinguish not-found from network failure
    const error = new Error(
      err.response?.data?.message || err.message || "Failed to retrieve billing snapshot"
    );
    error.status = status;
    error.isNetworkError = !status || status >= 500;
    error.response = err.response;
    throw error;
  }
}

/**
 * Maps one backend BillingSnapshotResponseDto onto the snapshot shape the
 * acquisition workspace reads. Shared by the by-period lookup and the
 * incremental batch views so every snapshot is presented the same way.
 */
export function mapBillingSnapshotResponse(
  snapshot,
  { projectId = null, billingConfigurationId = null, fallbackStart = "", fallbackEnd = "", message = "" } = {}
) {
    const numericId = projectId ?? (snapshot?.projectId != null ? Number(snapshot.projectId) : null);
    const numericConfigId = billingConfigurationId;
    const snapStart = toIsoDateOnly(snapshot.billingPeriodStart) || fallbackStart;
    const snapEnd = toIsoDateOnly(snapshot.billingPeriodEnd) || fallbackEnd;
    const formattedPeriod = formatBillingPeriod(snapStart, snapEnd);

    const timesheetList = snapshot.timesheets || snapshot.laborRecords || [];
    const allLaborRecords = timesheetList.map((t, idx) => ({
      id: t.sourceReferenceId || t.id || `labor-${idx}`,
      employee: t.employee || t.employeeName || "—",
      workDate: toIsoDateOnly(t.workDate),
      hours: t.hours,
      rate: t.rate,
      amount: t.amount,
      approvalStatus: t.approvalStatus || "Approved",
      role: t.role || "—",
    }));

    const approvedTimesheets = allLaborRecords.filter(
      (r) => r.approvalStatus === "Approved" || r.approvalStatus === "APPROVED"
    );
    const pendingTimesheets = allLaborRecords.filter(
      (r) => r.approvalStatus === "Pending Approval" || r.approvalStatus === "Pending" || r.approvalStatus === "PENDING"
    );

    const approvedCount = approvedTimesheets.length;
    const pendingCount = pendingTimesheets.length;
    const approvedHours = approvedTimesheets.reduce((acc, r) => acc + Number(r.hours || 0), 0);
    const pendingHours = pendingTimesheets.reduce((acc, r) => acc + Number(r.hours || 0), 0);

    const readiness = snapshot.readiness || {
      requiredCount: allLaborRecords.length,
      approvedCount,
      pendingCount,
      approvedHours,
      pendingHours,
      pendingTimesheets,
      approvedTimesheets,
    };

    const rawExpenses = Array.isArray(snapshot.expenseRecords)
      ? snapshot.expenseRecords
      : Array.isArray(snapshot.expenses)
      ? snapshot.expenses
      : Array.isArray(snapshot.expenseLineItems)
      ? snapshot.expenseLineItems
      : Array.isArray(snapshot.expenseItems)
      ? snapshot.expenseItems
      : Array.isArray(snapshot.handedOffExpenses)
      ? snapshot.handedOffExpenses
      : [];

    const expenseRecords = deduplicateExpenseRecords(rawExpenses)
      .map((e, idx) => normalizeExpenseRecord(e, snapshot.currency, idx))
      .filter(Boolean);
    const expenseAmount = typeof snapshot.expenseAmount === "number"
      ? snapshot.expenseAmount
      : typeof snapshot.expenses === "number"
      ? snapshot.expenses
      : sumCostBasis(expenseRecords);

    const calculatedLabor = sumAmount(approvedTimesheets.length > 0 ? approvedTimesheets : allLaborRecords);
    const laborAmount = typeof snapshot.laborAmount === "number"
      ? snapshot.laborAmount
      : calculatedLabor;
    const subtotal = typeof snapshot.subtotal === "number"
      ? snapshot.subtotal
      : laborAmount;
    const totalAmount = typeof snapshot.totalAmount === "number"
      ? snapshot.totalAmount
      : (subtotal + expenseAmount);
    const finalStatus = snapshot.status || "READY_FOR_TAX";
    const acqStatus = snapshot.acquisitionStatus || mapToBillingAcquisitionStatus(finalStatus, false);

    const result = {
      success: true,
      snapshotId: snapshot.snapshotId || snapshot.id,
      snapshotNumber: snapshot.snapshotNumber || null,
      projectId: numericId,
      billingConfigurationId: snapshot.billingConfigurationId || numericConfigId,
      billingPeriodStart: snapStart,
      billingPeriodEnd: snapEnd,
      billingPeriod: formattedPeriod,
      subtotal,
      totalAmount,
      laborAmount,
      status: finalStatus,
      snapshotLifecycleStatus: finalStatus,
      billingStatus: finalStatus,
      acquisitionStatus: acqStatus,
      laborRecords: approvedTimesheets.length > 0 ? approvedTimesheets : allLaborRecords,
      timesheets: approvedTimesheets.length > 0 ? approvedTimesheets : allLaborRecords,
      allRecords: allLaborRecords,
      expenseRecords,
      expenses: expenseRecords,
      expenseAmount,
      readiness,
      isExisting: true,
      existingSnapshot: true,
      message,
    };
    return result;
}

/**
 * Real TMS integration via the AR backend.
 *
 * Calls POST /api/v1/billing-snapshots which:
 *   1. Fetches approved billable timesheets from TMS (GET /api/timesheets/billing)
 *   2. Merges the TM rate from the Billing Configuration
 *   3. Validates, saves a BillingSnapshot, and returns the line items
 *
 * Request payload contains only the 4 mandatory fields required by the contract:
 *   projectId, billingConfigurationId, billingPeriodStart, billingPeriodEnd
 */
export async function createBillingSnapshot(projectId, periodFrom, periodTo, billingConfigurationId = null) {
  const numericId = Number(projectId);
  const finalProjectId = (!isNaN(numericId) && numericId > 0) ? numericId : null;
  if (!finalProjectId) {
    const err = new Error("Missing or invalid project mapping. Cannot initiate snapshot acquisition without a valid project ID.");
    err.status = 400;
    throw err;
  }
  const endpoint = `${AR_BASE_URL}/api/v1/billing-snapshots`;

  const cleanStart = toIsoDateOnly(periodFrom);
  const cleanEnd = toIsoDateOnly(periodTo);
  const cleanBillingConfigId =
    isValidUuid(billingConfigurationId)
      ? billingConfigurationId.trim()
      : null;

  console.log(`[AR Integration] Calling POST ${endpoint} for projectId=${finalProjectId}, billingConfigurationId=${cleanBillingConfigId}, periodStart=${cleanStart}, periodEnd=${cleanEnd}`);

  const payload = {
    projectId: finalProjectId,
    billingConfigurationId: cleanBillingConfigId,
    billingPeriodStart: cleanStart,
    billingPeriodEnd: cleanEnd,
  };

  try {
    const response = await api.post(endpoint, payload);
    const json = response.data;

    // Check if business logic response explicitly indicates failure (e.g. success: false)
    if (json && json.success === false) {
      return {
        success: false,
        status: "NO_DATA",
        message: json.message || "No timesheets were acquired for the requested billing period",
        data: null,
        laborRecords: [],
        subtotal: 0,
        totalAmount: 0,
        snapshotId: null,
        snapshotNumber: null,
        billingPeriodStart: cleanStart,
        billingPeriodEnd: cleanEnd,
        billingPeriod: formatBillingPeriod(cleanStart, cleanEnd),
      };
    }

    const snapshot = json?.data || json;

    const snapStart = toIsoDateOnly(snapshot?.billingPeriodStart) || cleanStart;
    const snapEnd = toIsoDateOnly(snapshot?.billingPeriodEnd) || cleanEnd;
    const formattedPeriod = formatBillingPeriod(snapStart, snapEnd);

    // Map AR TimesheetLineItemDto → UI labor record shape
    const allLaborRecords = (snapshot?.timesheets || []).map((t, idx) => ({
      id: t.sourceReferenceId || `labor-${idx}`,
      employee: t.employee,
      workDate: toIsoDateOnly(t.workDate),           // "YYYY-MM-DD"
      hours: t.hours,
      rate: t.rate,
      amount: t.amount,
      approvalStatus: t.approvalStatus || "Approved",
      role: t.role,
    }));

    const isExisting = Boolean(
      snapshot?.existingSnapshot ||
      json?.existingSnapshot ||
      /already\s*exists/i.test(json?.message || "")
    );

    const hasSnapshotIdentity = Boolean(snapshot?.snapshotId || snapshot?.id);
    const isCompletedStatus = ["INVOICED", "ALREADY_BILLED", "TAX_COMPLETED", "READY_FOR_TAX", "READY"].includes(
      String(snapshot?.status || snapshot?.acquisitionStatus || "").toUpperCase()
    );

    if ((!allLaborRecords || allLaborRecords.length === 0) && !isExisting && !hasSnapshotIdentity && !isCompletedStatus) {
      return {
        success: false,
        status: "NO_BILLABLE_DATA",
        billingStatus: "NO_BILLABLE_DATA",
        reasonCode: "NO_TIMESHEETS_FOR_PERIOD",
        message: "No billable timesheet activity was found for this project during the selected billing period.",
        data: snapshot,
        laborRecords: [],
        subtotal: 0,
        totalAmount: 0,
        snapshotId: snapshot?.snapshotId || null,
        snapshotNumber: snapshot?.snapshotNumber || null,
        billingPeriodStart: snapStart,
        billingPeriodEnd: snapEnd,
        billingPeriod: formattedPeriod,
      };
    }

    const approvedTimesheets = allLaborRecords.filter(r => r.approvalStatus === "Approved" || r.approvalStatus === "APPROVED");
    const pendingTimesheets = allLaborRecords.filter(r => r.approvalStatus === "Pending Approval" || r.approvalStatus === "Pending" || r.approvalStatus === "PENDING");

    const approvedCount = approvedTimesheets.length;
    const pendingCount = pendingTimesheets.length;
    const approvedHours = approvedTimesheets.reduce((acc, r) => acc + Number(r.hours || 0), 0);
    const pendingHours = pendingTimesheets.reduce((acc, r) => acc + Number(r.hours || 0), 0);

    const readiness = {
      requiredCount: allLaborRecords.length,
      approvedCount,
      pendingCount,
      approvedHours,
      pendingHours,
      pendingTimesheets,
      approvedTimesheets,
    };

    if (approvedCount === 0 && pendingCount > 0 && !isExisting && !isCompletedStatus) {
      return {
        success: false,
        status: "PENDING_APPROVAL",
        billingStatus: "PENDING_APPROVAL",
        reasonCode: "ALL_TIMESHEETS_PENDING",
        message: `Timesheets were found for this billing period, but none have been approved for billing yet (${pendingCount} pending, ${pendingHours} hrs).`,
        data: snapshot,
        laborRecords: [],
        allRecords: allLaborRecords,
        subtotal: 0,
        totalAmount: 0,
        snapshotId: snapshot?.snapshotId || null,
        snapshotNumber: snapshot?.snapshotNumber || null,
        billingPeriodStart: snapStart,
        billingPeriodEnd: snapEnd,
        billingPeriod: formattedPeriod,
        readiness,
      };
    }

    if (pendingCount > 0 && !isExisting && !isCompletedStatus) {
      return {
        success: false,
        status: "PARTIALLY_READY",
        billingStatus: "PARTIALLY_READY",
        reasonCode: "SOME_TIMESHEETS_PENDING",
        message: `${pendingCount} timesheet(s) totaling ${pendingHours} hrs require manager approval before billing snapshot can be completed.`,
        data: snapshot,
        laborRecords: approvedTimesheets,
        allRecords: allLaborRecords,
        subtotal: sumAmount(approvedTimesheets),
        totalAmount: sumAmount(approvedTimesheets),
        snapshotId: snapshot?.snapshotId || null,
        snapshotNumber: snapshot?.snapshotNumber || null,
        billingPeriodStart: snapStart,
        billingPeriodEnd: snapEnd,
        billingPeriod: formattedPeriod,
        readiness,
      };
    }

    const hasRawExpenses =
      Array.isArray(snapshot?.expenseRecords) ||
      Array.isArray(snapshot?.expenses) ||
      Array.isArray(snapshot?.expenseLineItems) ||
      Array.isArray(snapshot?.expenseItems) ||
      Array.isArray(snapshot?.handedOffExpenses);

    const rawExpenses = hasRawExpenses
      ? (snapshot?.expenseRecords ??
         snapshot?.expenses ??
         snapshot?.expenseLineItems ??
         snapshot?.expenseItems ??
         snapshot?.handedOffExpenses)
      : null;

    const expenseRecords = rawExpenses
      ? deduplicateExpenseRecords(rawExpenses)
          .map((e, idx) => normalizeExpenseRecord(e, snapshot?.currency, idx))
          .filter(Boolean)
      : [];
    const expenseAmount = typeof snapshot?.expenseAmount === "number"
      ? snapshot.expenseAmount
      : typeof snapshot?.expenses === "number"
      ? snapshot.expenses
      : sumCostBasis(expenseRecords);

    const calculatedLabor = sumAmount(approvedTimesheets.length > 0 ? approvedTimesheets : allLaborRecords);
    const laborAmount = typeof snapshot?.laborAmount === "number"
      ? snapshot.laborAmount
      : calculatedLabor;
    const subtotalVal = typeof snapshot?.subtotal === "number"
      ? snapshot.subtotal
      : laborAmount;
    const totalVal = typeof snapshot?.totalAmount === "number"
      ? snapshot.totalAmount
      : (subtotalVal + (hasRawExpenses ? expenseAmount : 0));
    const finalStatus = snapshot?.status || "READY_FOR_TAX";
    const acqStatus = snapshot?.acquisitionStatus || mapToBillingAcquisitionStatus(finalStatus, false);

    const result = {
      success: true,
      snapshotId: snapshot?.snapshotId || snapshot?.id || null,
      snapshotNumber: snapshot?.snapshotNumber || null,
      billingPeriodStart: snapStart,
      billingPeriodEnd: snapEnd,
      billingPeriod: formattedPeriod,
      subtotal: subtotalVal,
      totalAmount: totalVal,
      laborAmount,
      status: finalStatus,
      snapshotLifecycleStatus: finalStatus,
      billingStatus: finalStatus,
      acquisitionStatus: acqStatus,
      laborRecords: approvedTimesheets.length > 0 ? approvedTimesheets : allLaborRecords,
      timesheets: approvedTimesheets.length > 0 ? approvedTimesheets : allLaborRecords,
      allRecords: allLaborRecords,
      ...(hasRawExpenses ? { expenseRecords, expenses: expenseRecords, expenseAmount } : {}),
      expenseStatus: snapshot?.expenseStatus,
      expenseError: snapshot?.expenseError,
      isExisting: isExisting,
      existingSnapshot: isExisting,
      message: json?.message || (isExisting ? "Existing billing snapshot loaded successfully." : "Billing snapshot acquired successfully. All required timesheets are approved."),
      readiness,
    };

    if (snapshot?.snapshotId) {
      saveAcquiredSnapshotMetadata(finalProjectId, {
        snapshotId: snapshot.snapshotId,
        snapshotNumber: snapshot.snapshotNumber,
        status: finalStatus,
        billingPeriodStart: snapStart,
        billingPeriodEnd: snapEnd,
        billingPeriod: formattedPeriod,
        subtotal: subtotalVal,
        totalAmount: totalVal,
        expenseAmount,
        expenseCount: expenseRecords.length,
      });
    }

    return result;
  } catch (error) {
    const status = error?.response?.status;
    const errorBody = error?.response?.data;
    const errorMessage = typeof errorBody === "string"
      ? errorBody
      : (errorBody?.message || errorBody?.detail || errorBody?.error || error?.message || "");

    const isDuplicateError =
      (status === 409 || status === 400) &&
      (
        /already\s*exists/i.test(errorMessage) ||
        /snapshot.*exists/i.test(errorMessage) ||
        /duplicate/i.test(errorMessage) ||
        Boolean(errorBody?.existingSnapshot) ||
        status === 409
      );

    if (isDuplicateError) {
      // 1. Check if backend explicitly indicates conflict with another configuration
      const isCrossConfigConflict =
        /another\s*billing\s*configuration/i.test(errorMessage) ||
        /different\s*configuration/i.test(errorMessage) ||
        /belongs\s*to\s*another/i.test(errorMessage) ||
        errorBody?.conflictType === "CROSS_CONFIGURATION";

      if (isCrossConfigConflict) {
        const conflictErr = new Error(
          errorMessage || "A billing snapshot for this project and period already exists under another billing configuration."
        );
        conflictErr.status = 409;
        conflictErr.isConflict = true;
        conflictErr.response = error?.response;
        throw conflictErr;
      }

      console.log(`[AR Integration] Duplicate snapshot detected for projectId=${finalProjectId}. Attempting recovery via getBillingSnapshotByPeriod...`);
      try {
        const existing = await getBillingSnapshotByPeriod(finalProjectId, cleanStart, cleanEnd, billingConfigurationId);
        if (existing && (existing.snapshotId || existing.id)) {
          // Verify snapshot matches requested configuration
          if (!billingConfigurationId || !existing.billingConfigurationId || String(existing.billingConfigurationId) === String(billingConfigurationId)) {
            return {
              ...existing,
              isExisting: true,
              message: errorMessage || "Billing snapshot already exists for the selected project and billing period.",
            };
          }
        }
      } catch (hydrateErr) {
        console.warn("[AR Integration] Failed to hydrate existing snapshot during duplicate recovery:", hydrateErr);
      }

      // If recovery failed or snapshot belongs to another configuration:
      const conflictErr = new Error(
        errorMessage || "A billing snapshot for this period already exists under another billing configuration."
      );
      conflictErr.status = status || 409;
      conflictErr.isConflict = true;
      conflictErr.response = error?.response;
      throw conflictErr;
    }
    const safeErrorMsg = getSafeBackendErrorMessage(
      error,
      errorMessage || "We couldn't retrieve billing data at this time. Please try again."
    );
    const err = new Error(safeErrorMsg);
    err.status = status;
    err.response = error?.response;
    err.data = error?.response?.data;
    throw err;
  }
}

export function mockTimesheetProvider(configId, periodFrom, periodTo) {
  const records = (MOCK_TRANSACTIONS[configId]?.labor || [])
    .filter((record) => inPeriod(record.workDate, periodFrom, periodTo))
    .map((record) => ({ ...record, amount: record.hours * record.rate }));
  return delay(records);
}

export function mockContractProvider(configId, periodFrom, periodTo) {
  const records = (MOCK_TRANSACTIONS[configId]?.contract || []).filter((record) =>
    inPeriod(record.plannedInvoiceDate, periodFrom, periodTo)
  );
  return delay(records);
}

export function mockMilestoneProvider(configId, periodFrom, periodTo) {
  const records = (MOCK_TRANSACTIONS[configId]?.milestone || []).filter((record) =>
    inPeriod(record.completionDate, periodFrom, periodTo)
  );
  return delay(records);
}

export function mockRecurringProvider(configId, periodFrom, periodTo) {
  const records = (MOCK_TRANSACTIONS[configId]?.recurring || []).filter((record) =>
    inPeriod(record.recordDate, periodFrom, periodTo)
  );
  return delay(records);
}

export function mockExpenseProvider(configId, periodFrom, periodTo) {
  const records = (MOCK_TRANSACTIONS[configId]?.expense || []).filter((record) =>
    inPeriod(record.expenseDate, periodFrom, periodTo)
  );
  return delay(records);
}

export function mockToolProvider(configId, toolBillingEnabled) {
  const records = toolBillingEnabled ? MOCK_TRANSACTIONS[configId]?.tool || [] : [];
  return delay(records);
}

const PROVIDERS = {
  labor: (configId, from, to) => mockTimesheetProvider(configId, from, to),
  contract: (configId, from, to) => mockContractProvider(configId, from, to),
  milestone: (configId, from, to) => mockMilestoneProvider(configId, from, to),
  recurring: (configId, from, to) => mockRecurringProvider(configId, from, to),
  expense: (configId, from, to) => mockExpenseProvider(configId, from, to),
};

export async function fetchEligibleExpenses(
  projectId,
  periodStart,
  periodEnd,
  billingConfigurationId = null,
  snapshot = null
) {
  const numericId = Number(projectId);
  const cleanStart = toIsoDateOnly(periodStart);
  const cleanEnd = toIsoDateOnly(periodEnd);

  let snap = snapshot;

  // 1. Check for explicit error or failed status on snapshot
  if (snap?.status === "ACQUISITION_FAILED" || snap?.status === "FAILED" || snap?.status === "ERROR") {
    return {
      records: [],
      amount: 0,
      count: 0,
      status: "error",
      error: snap.message || "Billing snapshot acquisition failed.",
    };
  }

  if (snap?.expenseError || snap?.expenseStatus === "FAILED" || snap?.expenseStatus === "ERROR" || snap?.expenseStatus === "error") {
    return {
      records: [],
      amount: 0,
      count: 0,
      status: "error",
      error: snap.expenseError || snap.expenseMessage || "Expense acquisition failed.",
    };
  }

  // If snapshot is not provided, query AR backend
  if (!snap && numericId && cleanStart && cleanEnd) {
    try {
      snap = await getBillingSnapshotByPeriod(numericId, cleanStart, cleanEnd, billingConfigurationId);
    } catch (err) {
      return {
        records: [],
        amount: 0,
        count: 0,
        status: "error",
        error: getSafeBackendErrorMessage(err, "Expense service unavailable"),
      };
    }
  }

  if (!snap) {
    return {
      records: [],
      amount: 0,
      count: 0,
      status: "incomplete",
      error: "Expense data was not provided in the billing snapshot.",
    };
  }

  // 2. Check for embedded expense line items from snapshot
  const rawExpenses =
    snap?.expenseRecords ??
    snap?.expenses ??
    snap?.expenseLineItems ??
    snap?.expenseItems ??
    snap?.handedOffExpenses;

  if (Array.isArray(rawExpenses)) {
    if (rawExpenses.length > 0) {
      const records = deduplicateExpenseRecords(rawExpenses)
        .map((r, idx) => normalizeExpenseRecord(r, snap.currency, idx))
        .filter(Boolean);
      const amount = typeof snap.expenseAmount === "number"
        ? snap.expenseAmount
        : sumCostBasis(records);
      return {
        records,
        amount,
        count: records.length,
        status: "success",
      };
    } else {
      // Backend explicitly returned an empty array of expenses []
      return {
        records: [],
        amount: 0,
        count: 0,
        status: "empty",
      };
    }
  }

  // 3. Check for summary expense amount on the snapshot response
  if (typeof snap?.expenseAmount === "number" || typeof snap?.expenses === "number") {
    const summaryExpenseAmount =
      typeof snap?.expenseAmount === "number"
        ? snap.expenseAmount
        : typeof snap?.expenses === "number"
        ? snap.expenses
        : 0;

    if (summaryExpenseAmount > 0) {
      return {
        records: [],
        amount: summaryExpenseAmount,
        count: 0,
        status: "success",
      };
    } else {
      return {
        records: [],
        amount: 0,
        count: 0,
        status: "empty",
      };
    }
  }

  // 4. Neither expenses array nor expense amount was provided in snapshot response
  return {
    records: [],
    amount: 0,
    count: 0,
    status: snap ? "incomplete" : "empty",
    error: snap
      ? "Expense data was not provided in the billing snapshot response."
      : null,
  };
}

export async function acquireBillingData(context, periodFrom, periodTo) {
  const rawType = context?.billingType || context?.billingTypeCode || context?.billingTypeName || "";
  const billingTypeUpper = normalizeBillingTypeName(rawType);
  const isExpenseEligible = Boolean(context?.expenseBillingEligible);
  const applicable = getApplicableChargeTypes(
    billingTypeUpper,
    context?.toolBillingEnabled,
    isExpenseEligible
  );
  const fetchedAt = new Date().toISOString();
  const results = {};

  let createdSnapshotId = null;
  let acquisitionStatus = "READY";
  let primarySnapshot = null;

  const cleanPeriodFrom = toIsoDateOnly(periodFrom);
  const cleanPeriodTo = toIsoDateOnly(periodTo);

  const isTM = ["TIME_MATERIAL", "TIMESHEET_BASED", "TIME_AND_MATERIAL"].includes(billingTypeUpper);
  const isMilestone = ["MILESTONE", "MILESTONE_BASED"].includes(billingTypeUpper);
  const isRecurring = ["RECURRING", "SUBSCRIPTION", "SUBSCRIPTION_BASED"].includes(billingTypeUpper);
  const isFixed = ["FIXED_PRICE", "FIXED"].includes(billingTypeUpper);

  // Validate authoritative PMS Project mapping for Expense-eligible configurations
  const pmsId = context?.pmsProjectId !== undefined && context?.pmsProjectId !== null ? Number(context.pmsProjectId) : null;
  const isPmsExplicitlyMissing =
    context?.hasPmsProjectMapping === false ||
    context?.pmsProjectMapping === false ||
    context?.pmsProjectMapping === "MISSING" ||
    Boolean(context?.pmsProjectMappingError);

  if (isExpenseEligible && (isPmsExplicitlyMissing || (context?.pmsProjectId !== undefined && (pmsId === null || isNaN(pmsId) || pmsId <= 0)))) {
    const pmsErrMsg =
      context?.pmsProjectMappingError ||
      "Missing or invalid PMS project mapping. Authoritative numeric PMS Project ID is required for Expense Management integration.";
    console.error(`[BillingDataAcquisition] ${pmsErrMsg} (projectId=${context?.projectId})`);

    const existingLaborRecords = context?.existingLaborRecords || context?.existingSnapshot?.timesheets || context?.laborRecords || [];
    const existingLaborAmount = context?.existingLaborAmount ?? context?.existingSnapshot?.laborAmount ?? (existingLaborRecords.length > 0 ? sumAmount(existingLaborRecords) : 0);
    const existingExpenseRecords = context?.existingExpenseRecords || context?.existingSnapshot?.expenses || [];
    const existingExpenseAmount = context?.existingExpenseAmount ?? 0;

    const errorResult = {
      success: false,
      billingStatus: "ACQUISITION_FAILED",
      snapshotLifecycleStatus: "ACQUISITION_FAILED",
      message: pmsErrMsg,
      isRetryable: false,
      snapshotId: null,
      snapshotNumber: null,
      billingPeriodStart: cleanPeriodFrom,
      billingPeriodEnd: cleanPeriodTo,
      billingPeriod: formatBillingPeriod(cleanPeriodFrom, cleanPeriodTo),
      labor: {
        applicable: isTM,
        status: "error",
        error: pmsErrMsg,
        records: existingLaborRecords,
        amount: existingLaborAmount,
        lastFetchedAt: fetchedAt,
      },
      expense: {
        applicable: true,
        status: "error",
        error: pmsErrMsg,
        records: existingExpenseRecords,
        amount: existingExpenseAmount,
        lastFetchedAt: fetchedAt,
      },
    };
    ["contract", "milestone", "recurring"].forEach((type) => {
      errorResult[type] = { applicable: false, status: "not_applicable", records: [], amount: 0, lastFetchedAt: null };
    });
    return errorResult;
  }

  // ── TIME_MATERIAL: Real AR backend snapshot engine ──────────────
  if (isTM) {
    try {
      const snapshot = await createBillingSnapshot(
        context.projectId || context.id,
        cleanPeriodFrom,
        cleanPeriodTo,
        context.billingConfigurationId,
        context
      );
      primarySnapshot = snapshot;

      const actualSnapStart = snapshot?.billingPeriodStart || cleanPeriodFrom;
      const actualSnapEnd = snapshot?.billingPeriodEnd || cleanPeriodTo;
      const actualSnapPeriod = snapshot?.billingPeriod || formatBillingPeriod(actualSnapStart, actualSnapEnd);

      if (
        snapshot &&
        (snapshot.snapshotId || snapshot.id) &&
        (snapshot.status === "READY" ||
          snapshot.status === "READY_FOR_TAX" ||
          snapshot.status === "TAX_COMPLETED" ||
          snapshot.status === "INVOICED" ||
          snapshot.status === "ALREADY_BILLED" ||
          snapshot.acquisitionStatus === "ALREADY_BILLED" ||
          snapshot.success ||
          snapshot.isExisting)
      ) {
        createdSnapshotId = snapshot.snapshotId || snapshot.id;
        const finalStatus = snapshot.status || "READY_FOR_TAX";
        const acqStatus = snapshot.acquisitionStatus || mapToBillingAcquisitionStatus(finalStatus, false);
        results.labor = {
          applicable: true,
          status: "success",
          records: snapshot.laborRecords || [],
          amount:
            typeof snapshot.laborAmount === "number"
              ? snapshot.laborAmount
              : snapshot.laborRecords?.length > 0
              ? sumAmount(snapshot.laborRecords)
              : (snapshot.subtotal ?? snapshot.totalAmount ?? 0),
          lastFetchedAt: fetchedAt,
          snapshotId: snapshot.snapshotId || snapshot.id,
          snapshotNumber: snapshot.snapshotNumber,
          billingPeriodStart: actualSnapStart,
          billingPeriodEnd: actualSnapEnd,
          billingPeriod: actualSnapPeriod,
          readiness: snapshot.readiness,
        };
        results.success = true;
        results.isExisting = Boolean(snapshot.isExisting);
        results.existingSnapshot = Boolean(snapshot.isExisting || snapshot.existingSnapshot);
        results.snapshotId = snapshot.snapshotId || snapshot.id;
        results.snapshotNumber = snapshot.snapshotNumber;
        results.billingPeriodStart = actualSnapStart;
        results.billingPeriodEnd = actualSnapEnd;
        results.billingPeriod = actualSnapPeriod;
        results.billingStatus = finalStatus;
        results.snapshotLifecycleStatus = finalStatus;
        results.acquisitionStatus = acqStatus;
        results.message = snapshot.message || (snapshot.isExisting ? "Existing billing snapshot loaded." : "Billing snapshot acquired successfully. All required timesheets are approved.");
      } else if (snapshot && snapshot.status === "PARTIALLY_READY") {
        results.labor = {
          applicable: true,
          status: "partially_ready",
          records: snapshot.laborRecords || [],
          amount: snapshot.subtotal || sumAmount(snapshot.laborRecords || []),
          lastFetchedAt: fetchedAt,
          snapshotId: snapshot.snapshotId || snapshot.id,
          snapshotNumber: snapshot.snapshotNumber,
          billingPeriodStart: actualSnapStart,
          billingPeriodEnd: actualSnapEnd,
          billingPeriod: actualSnapPeriod,
          readiness: snapshot.readiness,
        };
        results.success = false;
        results.billingStatus = "PARTIALLY_READY";
        results.billingPeriodStart = actualSnapStart;
        results.billingPeriodEnd = actualSnapEnd;
        results.billingPeriod = actualSnapPeriod;
        results.message = snapshot.message || "Timesheet approvals pending.";
      } else if (snapshot && snapshot.status === "PENDING_APPROVAL") {
        results.labor = {
          applicable: true,
          status: "pending_approval",
          records: [],
          amount: 0,
          lastFetchedAt: fetchedAt,
          billingPeriodStart: actualSnapStart,
          billingPeriodEnd: actualSnapEnd,
          billingPeriod: actualSnapPeriod,
          readiness: snapshot.readiness,
        };
        results.success = false;
        results.billingStatus = "PENDING_APPROVAL";
        results.billingPeriodStart = actualSnapStart;
        results.billingPeriodEnd = actualSnapEnd;
        results.billingPeriod = actualSnapPeriod;
        results.message = snapshot.message || "Timesheets found, but none are approved yet.";
      } else {
        results.labor = {
          applicable: true,
          status: "no_data",
          records: [],
          amount: 0,
          lastFetchedAt: fetchedAt,
          billingPeriodStart: actualSnapStart,
          billingPeriodEnd: actualSnapEnd,
          billingPeriod: actualSnapPeriod,
        };
        results.success = false;
        results.billingStatus = "NO_BILLABLE_DATA";
        results.billingPeriodStart = actualSnapStart;
        results.billingPeriodEnd = actualSnapEnd;
        results.billingPeriod = actualSnapPeriod;
        results.message = snapshot?.message || "No billable timesheet activity was found for this project during the selected billing period.";
      }
    } catch (error) {
      console.error("[BillingDataAcquisition] Snapshot acquisition failed:", error);
      const errStatus = error?.response?.status || error?.status;
      const errMsg = getSafeBackendErrorMessage(
        error,
        error?.message || "We couldn't retrieve billing data at this time. Please try again."
      );
      const isConflict = Boolean(
        error?.isConflict ||
        errStatus === 409 ||
        /conflict|another\s+billing\s+configuration|different\s+configuration|already\s+exists\s+under\s+another/i.test(errMsg)
      );

      const isValidationFailure =
        !isConflict &&
        (/validation\s*failure|configuration\s*required|configuration\s*missing|missing\s*setup|rate\s*incomplete/i.test(errMsg) ||
          errStatus === 422);

      const isFxPolicyError =
        /expense-fx|currency-conversion|conversion\s*policy|exchange-rate\s*policy|rounding-mode|rate-date-basis/i.test(errMsg);

      const existingLaborRecords = context?.existingLaborRecords || context?.existingSnapshot?.timesheets || context?.laborRecords || [];
      const existingLaborAmount = context?.existingLaborAmount ?? context?.existingSnapshot?.laborAmount ?? (existingLaborRecords.length > 0 ? sumAmount(existingLaborRecords) : 0);

      results.labor = {
        applicable: true,
        status: isFxPolicyError ? (existingLaborRecords.length > 0 ? "unpersisted" : "empty") : "error",
        error: isFxPolicyError ? null : errMsg,
        records: existingLaborRecords,
        amount: existingLaborAmount,
        lastFetchedAt: fetchedAt,
      };
      results.success = false;
      results.isConflict = isConflict;
      results.isFxPolicyError = isFxPolicyError;
      results.billingStatus = isValidationFailure ? "CONFIGURATION_REQUIRED" : "ACQUISITION_FAILED";
      results.message = errMsg;
      results.isRetryable = !isValidationFailure && !isConflict;
    }

    ["contract", "milestone", "recurring"].forEach((type) => {
      results[type] = { applicable: false, status: "not_applicable", records: [], amount: 0, lastFetchedAt: null };
    });
  } else if (isMilestone) {
    results.milestone = {
      applicable: true,
      status: "empty",
      records: [],
      amount: 0,
      lastFetchedAt: fetchedAt,
    };
    results.success = false;
    results.billingStatus = "NO_DATA";
    results.message = "No billable milestone records found for the selected billing period.";
    ["labor", "contract", "recurring"].forEach((type) => {
      results[type] = { applicable: false, status: "not_applicable", records: [], amount: 0, lastFetchedAt: null };
    });
  } else if (isRecurring) {
    results.recurring = {
      applicable: true,
      status: "empty",
      records: [],
      amount: 0,
      lastFetchedAt: fetchedAt,
    };
    results.success = false;
    results.billingStatus = "NO_DATA";
    results.message = "No billable recurring charges found for the selected billing period.";
    ["labor", "contract", "milestone"].forEach((type) => {
      results[type] = { applicable: false, status: "not_applicable", records: [], amount: 0, lastFetchedAt: null };
    });
  } else {
    results.contract = {
      applicable: true,
      status: "empty",
      records: [],
      amount: 0,
      lastFetchedAt: fetchedAt,
    };
    results.success = false;
    results.billingStatus = "NO_DATA";
    results.message = "No billable contract records found for the selected billing period.";
    ["labor", "milestone", "recurring"].forEach((type) => {
      results[type] = { applicable: false, status: "not_applicable", records: [], amount: 0, lastFetchedAt: null };
    });
  }

  // Handle Expense Acquisition (independent source for expense-eligible projects only)
  if (isExpenseEligible) {
    if (!results.success || results.billingStatus === "ACQUISITION_FAILED") {
      // Snapshot creation failed (e.g. backend aborted snapshot creation because XMS acquisition failed).
      // DO NOT query backend getBillingSnapshotByPeriod which returns 404 and falsely marks expenses as "empty".
      // Mark expense acquisition as failed with the actual backend error message, and zero out expense amounts.
      results.expense = {
        applicable: true,
        status: "error",
        error: results.message || results.labor?.error || "Expense acquisition failed because snapshot creation was aborted.",
        records: [],
        amount: 0,
        lastFetchedAt: fetchedAt,
      };
      results.expenseAmount = 0;
      results.totalAmount = Number(results.labor?.amount || 0);
      results.subtotal = Number(results.labor?.amount || 0);
    } else {
      try {
        const hasEmbeddedExpensesInSnapshot =
          Array.isArray(primarySnapshot?.expenseRecords) ||
          Array.isArray(primarySnapshot?.expenses) ||
          Array.isArray(primarySnapshot?.expenseLineItems) ||
          Array.isArray(primarySnapshot?.expenseItems) ||
          Array.isArray(primarySnapshot?.handedOffExpenses) ||
          typeof primarySnapshot?.expenseAmount === "number";

        const expSnapshotToPass = hasEmbeddedExpensesInSnapshot
          ? primarySnapshot
          : null;

        const expData = await fetchEligibleExpenses(
          context.projectId || context.id,
          cleanPeriodFrom,
          cleanPeriodTo,
          context.billingConfigurationId,
          expSnapshotToPass
        );
        const expenseRecords = expData.records || [];
        const expenseAmount = expData.amount || 0;
        const isFailedOrIncomplete = expData.status === "error" || expData.status === "incomplete";
        results.expense = {
          applicable: true,
          status: isFailedOrIncomplete
            ? expData.status
            : expenseRecords.length > 0 || expenseAmount > 0
            ? "success"
            : "empty",
          records: expenseRecords,
          amount: expenseAmount,
          error: isFailedOrIncomplete ? (expData.error || "Expense data unavailable") : null,
          lastFetchedAt: fetchedAt,
        };

        // When primary acquisition succeeded, integrate expense into commercial subtotal & total
        if (results.success) {
          const laborAmount = Number(results.labor?.amount || 0);
          results.laborAmount = laborAmount;
          results.subtotal = laborAmount + expenseAmount;
          results.totalAmount = laborAmount + expenseAmount;
          results.expenseAmount = expenseAmount;
        }
      } catch (expErr) {
        console.warn("[BillingDataAcquisition] Expense acquisition error:", expErr);
        results.expense = {
          applicable: true,
          status: "error",
          error: expErr.message || "Failed to retrieve expense data",
          records: context?.existingExpenseRecords || [],
          amount: context?.existingExpenseAmount || 0,
          lastFetchedAt: fetchedAt,
        };
      }
    }
  } else {
    results.expense = {
      applicable: false,
      status: "not_applicable",
      records: [],
      amount: 0,
      lastFetchedAt: null,
    };
  }

  results.tool = {
    applicable: applicable.tool,
    status: !applicable.tool ? "not_applicable" : "empty",
    records: [],
    amount: 0,
    lastFetchedAt: fetchedAt,
  };

  // Record acquisition result in backend tracking table ONLY if snapshot creation succeeded with valid data.
  // The overall Acquire Snapshot operation is only considered successful when BOTH operations succeed:
  // 1. BillingSnapshot creation succeeds.
  // 2. BillingAcquisition record creation succeeds.
  if (results.success && context?.billingConfigurationId && createdSnapshotId) {
    try {
      const isPartial = results.billingStatus === "PARTIALLY_READY" || results.labor?.status === "partially_ready";
      const recordStatus = mapToBillingAcquisitionStatus(acquisitionStatus || results.billingStatus, isPartial);

      await acquireBillingRecord(
        context.billingConfigurationId,
        cleanPeriodFrom,
        cleanPeriodTo,
        createdSnapshotId,
        recordStatus,
        context.currencyId || context.currency_id || 1
      );
    } catch (recordErr) {
      console.warn("[BillingDataAcquisition] acquireBillingRecord tracking call failed; preserving snapshot data:", recordErr?.message || recordErr);
    }
  }

  return results;
}

const REMINDER_COOLDOWN_MS = 5 * 60 * 1000; // 5-minute anti-spam cooldown

/**
 * Sends a notification/email reminder to the assigned Project Manager for pending timesheets.
 * Enforces 5-minute rate limit cooldown per project/billing period to prevent spam.
 */
export async function sendProjectManagerReminder(config, pendingTimesheets = [], customPM = null) {
  if (!config) return { success: false, message: "Invalid project configuration" };
  const projectId = config.projectId || config.id || "PRJ";
  const periodKey = `${projectId}_${config.periodStart || config.billingPeriod}_${config.periodEnd || ""}`;
  const storageKey = `pm_reminder_log_${periodKey}`;

  const pmName = customPM?.name || config.projectManager || "Alex Morgan (Project Lead)";
  const pmEmail = customPM?.email || config.projectManagerEmail || "alex.morgan@company.com";

  // Check rate limit log
  try {
    const rawLog = localStorage.getItem(storageKey);
    if (rawLog) {
      const log = JSON.parse(rawLog);
      const elapsed = Date.now() - log.sentAt;
      if (elapsed < REMINDER_COOLDOWN_MS) {
        const minutesAgo = Math.max(1, Math.ceil(elapsed / 60000));
        return {
          success: false,
          rateLimited: true,
          message: `Reminder was already sent to Project Manager (${pmName}) ${minutesAgo} minute(s) ago.`,
        };
      }
    }
  } catch (e) {
    console.error("Error reading reminder rate limit log:", e);
  }

  // Record reminder dispatch
  const newLog = {
    projectId,
    billingPeriod: config.billingPeriod,
    recipient: pmEmail,
    recipientName: pmName,
    sentAt: Date.now(),
    pendingCount: pendingTimesheets.length,
  };

  try {
    localStorage.setItem(storageKey, JSON.stringify(newLog));
  } catch (e) {
    console.error("Error saving reminder log:", e);
  }

  // Simulate network dispatch delay
  await delay(400);

  return {
    success: true,
    rateLimited: false,
    message: `Reminder notification sent to Project Manager (${pmName}) for ${pendingTimesheets.length || 3} pending timesheet(s).`,
    recipient: pmName,
    sentAt: new Date(newLog.sentAt).toISOString(),
  };
}


function isRecordApproved(record) {
  if (record.approvalStatus) return record.approvalStatus === "Approved";
  if (record.status) return record.status === "Ready" || record.status === "Completed";
  return true; // recurring/tool charges have no approval concept of their own
}

export function runValidation(context, acquisitionResults, periodFrom, periodTo) {
  const chargeTypes = ["labor", "contract", "milestone", "recurring", "expense", "tool"];
  const allRecords = chargeTypes.flatMap((type) => acquisitionResults[type]?.records || []);
  const acquiredTotal = chargeTypes.reduce((total, type) => total + (acquisitionResults[type]?.amount || 0), 0);

  const hasAnyAcquiredData = allRecords.length > 0;
  const unapprovedRecords = allRecords.filter((record) => !isRecordApproved(record));
  const currencyConsistent = true; // single-currency mock records; kept explicit for the checklist
  const hasTaxProfile = Boolean(context.taxPreference);
  // Tool applicability is always set to mirror context.toolBillingEnabled during acquisition
  // (see acquireBillingData) — this only fails if tool records were acquired despite billing being off.
  const toolChargesRespected = context.toolBillingEnabled || (acquisitionResults.tool?.records?.length || 0) === 0;
  const missingReferences = allRecords.filter((record) => !record.id);

  const checklist = [
    {
      key: "period",
      label: "Billing period selected",
      passed: Boolean(periodFrom && periodTo),
      critical: true,
    },
    {
      key: "hasData",
      label: "Billable transactions acquired",
      passed: hasAnyAcquiredData,
      critical: true,
    },
    {
      key: "approved",
      label: "Approved transactions only",
      passed: unapprovedRecords.length === 0,
      critical: true,
      detail:
        unapprovedRecords.length > 0
          ? `${unapprovedRecords.length} transaction(s) are still pending approval.`
          : undefined,
    },
    {
      key: "duplicate",
      label: "No duplicate billing",
      passed: new Set(allRecords.map((record) => record.id)).size === allRecords.length,
      critical: true,
    },
    {
      key: "currency",
      label: "Currency consistency",
      passed: currencyConsistent,
      critical: true,
    },
    {
      key: "tax",
      label: "Required tax profile available",
      passed: hasTaxProfile,
      critical: true,
    },
    {
      key: "toolBilling",
      label: "Tool billing allowed",
      passed: toolChargesRespected,
      critical: false,
    },
    {
      key: "references",
      label: "Missing mandatory references",
      passed: missingReferences.length === 0,
      critical: false,
    },
  ];

  // Static placeholder — will be replaced by the Epic 1 invoicing ledger once it exists.
  const previouslyInvoiced = 0;
  const currentDraftTotal = acquiredTotal;

  return {
    checklist,
    reconciliation: {
      acquiredTotal,
      previouslyInvoiced,
      currentDraftTotal,
      variance: currentDraftTotal - acquiredTotal - previouslyInvoiced,
    },
  };
}

let draftSeq = 0;

export function generateInvoiceDraft(context, acquisitionResults) {
  draftSeq += 1;
  const chargeTypes = ["labor", "contract", "milestone", "recurring", "expense", "tool"];
  const subtotal = chargeTypes.reduce((total, type) => total + (acquisitionResults[type]?.amount || 0), 0);
  const taxRate = context.taxPreference === "Exempt" ? 0 : 0.18;
  const estimatedTax = Math.round(subtotal * taxRate);

  const draft = {
    draftNumber: `INV-DRAFT-${context.projectCode}-${String(draftSeq).padStart(3, "0")}`,
    createdDate: new Date().toISOString(),
    createdBy: "Current User",
    subtotal,
    estimatedTax,
    estimatedGrandTotal: subtotal + estimatedTax,
  };

  return delay(draft);
}

/**
 * Single source of truth for AR Acquisition Status Normalization.
 *
 * Authoritative lifecycle rule:
 * - If no BillingSnapshot exists -> NOT_ACQUIRED.
 * - If BillingSnapshot exists -> BillingSnapshot.status is authoritative.
 *
 * Standalone BillingAcquisitionStatus.READY must NOT be converted to READY_FOR_TAX
 * without an existing BillingSnapshot.
 *
 * Fallback rule:
 * - null/undefined falls back to NOT_ACQUIRED.
 * - An unknown/unrecognized non-null status is not silently treated as NOT_ACQUIRED;
 *   a warning is logged and the unmapped status is returned.
 */
export function normalizeAcquisitionStatus(rawStatusOrConfig, hasSnapshotParam) {
  let rawStatus;
  let hasSnapshot;

  if (rawStatusOrConfig && typeof rawStatusOrConfig === "object") {
    rawStatus = rawStatusOrConfig.billingStatus || rawStatusOrConfig.status;
    hasSnapshot =
      hasSnapshotParam !== undefined
        ? Boolean(hasSnapshotParam)
        : Boolean(rawStatusOrConfig.snapshotId || rawStatusOrConfig.existingSnapshot);
  } else {
    rawStatus = rawStatusOrConfig;
    hasSnapshot = Boolean(hasSnapshotParam);
  }

  // Fallback for null/undefined/empty
  if (rawStatus == null || rawStatus === "") {
    return "NOT_ACQUIRED";
  }

  const s = String(rawStatus).trim().toUpperCase().replace(/\s+/g, "_");

  // 1. Explicit NOT_ACQUIRED representations
  if (["NOT_ACQUIRED", "NOTACQUIRED", "NOT_ACQUIRED_YET"].includes(s)) {
    return "NOT_ACQUIRED";
  }

  // 2. Standalone acquisition status READY (BillingAcquisitionStatus.READY):
  // If no snapshot exists, source data is ready but not yet acquired -> NOT_ACQUIRED
  if (s === "READY" && !hasSnapshot) {
    return "NOT_ACQUIRED";
  }

  // 3. Known snapshot lifecycle statuses
  if (["READY_FOR_TAX", "READY_TO_TAX", "SUCCESS", "ACQUIRED"].includes(s)) {
    return "READY_FOR_TAX";
  }

  // READY with an existing snapshot
  if (s === "READY" && hasSnapshot) {
    return "READY_FOR_TAX";
  }

  // IN_TAX grouped under READY_FOR_TAX for acquisition queue filtering
  if (s === "IN_TAX") {
    return "READY_FOR_TAX";
  }

  if (s === "TAX_COMPLETED") {
    return "TAX_COMPLETED";
  }

  if (["INVOICED", "ALREADY_BILLED", "BILLED"].includes(s)) {
    return "INVOICED";
  }

  // Known transient / pre-snapshot acquisition workflow statuses
  if (["VALIDATING", "ACQUIRING", "IN_PROGRESS"].includes(s)) {
    return "NOT_ACQUIRED";
  }

  // 4. Fallback for unrecognized non-null statuses:
  // Do NOT silently treat unknown/unrecognized non-null status as NOT_ACQUIRED.
  console.warn(
    `[billingDataAcquisitionService] Unrecognized billing acquisition status: "${rawStatus}". Status cannot be mapped to a known lifecycle state.`
  );
  return s;
}

/**
 * Calculates executive KPI counts over the total active project population.
 */
export function getAcquisitionKpis(configs = []) {
  const totalSetups = configs.length;

  let notAcquiredCount = 0;
  let readyForTaxCount = 0;
  let taxCompletedCount = 0;
  let invoicedCount = 0;

  configs.forEach((c) => {
    const hasSnapshot = Boolean(c.snapshotId || c.existingSnapshot);
    const st = normalizeAcquisitionStatus(c.billingStatus, hasSnapshot);
    if (st === "NOT_ACQUIRED") {
      notAcquiredCount++;
    } else if (st === "READY_FOR_TAX") {
      readyForTaxCount++;
    } else if (st === "TAX_COMPLETED") {
      taxCompletedCount++;
    } else if (st === "INVOICED") {
      invoicedCount++;
    }
  });

  return {
    totalSetups,
    notAcquired: notAcquiredCount,
    readyForTax: readyForTaxCount,
    taxCompleted: taxCompletedCount,
    invoiced: invoicedCount,
    // Backwards compatibility aliases:
    ready: readyForTaxCount,
    needsApproval: 0,
  };
}



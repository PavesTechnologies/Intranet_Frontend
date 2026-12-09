import api from "../../../api/axiosInstance";
import { AR_BASE_URL, unwrap, arr } from "./incomingEmailService";

/**
 * Operations reconciliation report — GET /api/v1/operations/reconciliation
 * (backend: OperationsReportController, ReconciliationReportDto,
 * ReconciliationCheck). Read-only: findings are derived on every request and
 * disappear once corrected through the authorized process. There is no
 * resolve or dismiss API, so the frontend never changes anything here.
 *
 * Access: the backend grants /api/v1/operations/** to the authorities in
 * ar.operations.report-authorities (default ROLE_FINANCE_MANAGER). The
 * frontend hides the page from other roles, but the backend's 401/403 is
 * authoritative and is shown as such.
 */

const OPERATIONS_URL = `${AR_BASE_URL}/api/v1/operations`;

/** ReconciliationCheck.Severity, most severe first. */
export const SEVERITIES = ["CRITICAL", "HIGH", "MEDIUM", "LOW"];
const SEVERITY_RANK = Object.fromEntries(SEVERITIES.map((s, i) => [s, i]));
export const severityRank = (s) => SEVERITY_RANK[s] ?? SEVERITIES.length;

export const SEVERITY_LABELS = { CRITICAL: "Critical", HIGH: "High", MEDIUM: "Medium", LOW: "Low" };
export const severityLabel = (s) => SEVERITY_LABELS[s] || (s ? String(s) : "—");

/** ReconciliationCheck.RecordType. */
export const RECORD_TYPE_LABELS = {
  INVOICE: "Invoice",
  BILLING_OCCURRENCE: "Billing Occurrence",
  BILLING_SNAPSHOT: "Billing Snapshot",
  AUTOMATIC_BILLING_RUN: "Automatic Billing Run",
  RECEIVABLE: "Receivable",
  PAYMENT: "Payment",
};
export const recordTypeLabel = (t) => RECORD_TYPE_LABELS[t] || (t ? String(t).replace(/_/g, " ") : "—");

/** ReconciliationCheck.Owner. */
export const OWNER_LABELS = { FINANCE: "Finance", AR_SUPPORT: "AR Support", AR_ENGINEERING: "AR Engineering" };
export const ownerLabel = (o) => OWNER_LABELS[o] || (o ? String(o).replace(/_/g, " ") : "—");

/** The Payment Tracking checks added in Phase 7; every other check is a billing-chain check. */
export const PAYMENT_CHECKS = [
  "RECEIVABLE_BALANCE_VS_ALLOCATIONS",
  "RECEIVABLE_STATUS_INCONSISTENT",
  "PAYMENT_OVER_ALLOCATED",
  "ALLOCATION_ON_UNPOSTED_PAYMENT",
  "ALLOCATION_CURRENCY_MISMATCH",
  "UNAPPLIED_CASH_AGED",
  "REVERSAL_PENDING_TOO_LONG",
  "RECEIVABLE_BALANCE_UNEXPECTED",
];
const PAYMENT_CHECK_SET = new Set(PAYMENT_CHECKS);
export const isPaymentCheck = (check) => PAYMENT_CHECK_SET.has(check);

/** "RECEIVABLE_BALANCE_VS_ALLOCATIONS" → "Receivable Balance Vs Allocations" (the enum has no display name). */
export const checkLabel = (check) =>
  check
    ? String(check)
        .toLowerCase()
        .split("_")
        .map((w) => (w === "vs" ? "vs" : w.charAt(0).toUpperCase() + w.slice(1)))
        .join(" ")
    : "—";

const count = (v) => (v === null || v === undefined || v === "" ? null : Number(v));

const normalizeFinding = (f = {}, check = {}) => ({
  check: check.check,
  checkSeverity: check.severity,
  owner: check.owner,
  businessImpact: check.businessImpact,
  correctiveAction: check.correctiveAction,
  recordType: f.recordType || null,
  recordId: f.recordId || null,
  reference: f.reference || null,
  relatedId: f.relatedId || null,
  expected: f.expected ?? null,
  actual: f.actual ?? null,
  // A finding may be less severe than its check's default (e.g. a paisa-per-line rounding difference).
  severity: f.severity || check.severity || null,
  detail: f.detail || null,
});

/** ReconciliationReportDto.CheckResult, with its findings flattened to carry the check's metadata. */
export const normalizeCheck = (c = {}) => {
  const base = {
    check: c.check || null,
    severity: c.severity || null,
    owner: c.owner || null,
    businessImpact: c.businessImpact || null,
    correctiveAction: c.correctiveAction || null,
  };
  return {
    ...base,
    findingCount: count(c.findingCount) ?? 0,
    highOrCriticalCount: count(c.highOrCriticalCount) ?? 0,
    truncated: Boolean(c.truncated),
    findings: arr(c.findings).map((f) => normalizeFinding(f, base)),
  };
};

export const normalizeReconciliationReport = (d = {}) => ({
  generatedAt: d?.generatedAt ?? null,
  checksExecuted: count(d?.checksExecuted),
  totalFindings: count(d?.totalFindings),
  highOrCriticalFindings: count(d?.highOrCriticalFindings),
  checks: arr(d?.checks).map(normalizeCheck),
});

export const getReconciliationReport = async ({ signal } = {}) =>
  normalizeReconciliationReport(unwrap(await api.get(`${OPERATIONS_URL}/reconciliation`, signal ? { signal } : undefined)) || {});

/**
 * Where a finding's affected record can be opened, or null. From the backend
 * queries (OperationsReportRepository): INVOICE → recordId is the invoice;
 * RECEIVABLE → relatedId is the receivable's invoice; PAYMENT → recordId is
 * the payment. Occurrences, snapshots and billing runs have no detail page.
 */
export const findingRecordLink = (f) => {
  const AR = "/account-receivable";
  if (!f) return null;
  if (f.recordType === "INVOICE" && f.recordId) return { to: `${AR}/invoices/${encodeURIComponent(f.recordId)}`, label: "Open invoice" };
  if (f.recordType === "RECEIVABLE" && f.relatedId) return { to: `${AR}/invoices/${encodeURIComponent(f.relatedId)}`, label: "Open invoice" };
  if (f.recordType === "PAYMENT" && f.recordId) return { to: `${AR}/payment-tracking/${encodeURIComponent(f.recordId)}`, label: "Open payment" };
  return null;
};

/** True for 401/403: the user may not see the operations reports. */
export const isAccessDenied = (err) => [401, 403].includes(err?.response?.status);

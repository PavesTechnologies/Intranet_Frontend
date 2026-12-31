import api from "../../../api/axiosInstance";
import { AR_BASE_URL, unwrap, arr, clean } from "./incomingEmailService";
import { num, withIsoDates } from "./taxComplianceService";

/**
 * Credit notes, debit notes and write-offs — /api/v1/receivable-adjustments
 * (ReceivableAdjustmentController, ReceivableAdjustmentDtos). Raised by either
 * finance role as PENDING_APPROVAL (no effect on the balance); approved,
 * rejected or cancelled by a Finance Manager other than the maker. GST of a
 * note is split by the backend at the invoice's frozen rates; the outstanding
 * balance after approval is the backend's. Nothing is calculated here.
 */

const URL = `${AR_BASE_URL}/api/v1/receivable-adjustments`;

export const ADJUSTMENT_TYPES = ["CREDIT_NOTE", "DEBIT_NOTE", "WRITE_OFF"];
export const ADJUSTMENT_TYPE_LABELS = { CREDIT_NOTE: "Credit Note", DEBIT_NOTE: "Debit Note", WRITE_OFF: "Write-off" };
export const ADJUSTMENT_STATUSES = ["PENDING_APPROVAL", "APPROVED", "REJECTED", "CANCELLED"];
export const ADJUSTMENT_STATUS_LABELS = { PENDING_APPROVAL: "Pending Approval", APPROVED: "Approved", REJECTED: "Rejected", CANCELLED: "Cancelled" };
export const ADJUSTMENT_STATUS_TONE = { PENDING_APPROVAL: "warning", APPROVED: "success", REJECTED: "danger", CANCELLED: "neutral" };
export const GST_BASIS_LABELS = {
  INVOICE_TAX_SNAPSHOT: "Invoice's frozen GST rates",
  INVOICE_TAX_PROPORTION: "In proportion to the invoice's tax",
};
export const gstBasisLabel = (b) => GST_BASIS_LABELS[b] || (b ? String(b).replace(/_/g, " ").toLowerCase() : "—");

export const normalizeAdjustment = (a = {}) => ({
  ...withIsoDates(a),
  taxableAmount: num(a.taxableAmount),
  cgstAmount: num(a.cgstAmount),
  sgstAmount: num(a.sgstAmount),
  igstAmount: num(a.igstAmount),
  cessAmount: num(a.cessAmount),
  totalGst: num(a.totalGst),
  totalAmount: num(a.totalAmount),
  invoiceOutstandingAfter: num(a.invoiceOutstandingAfter),
});

export const listAdjustments = async ({ clientId, invoiceId, type, status } = {}, { signal } = {}) =>
  arr(unwrap(await api.get(URL, { params: clean({ clientId, invoiceId, type, status }), ...(signal ? { signal } : {}) }))).map(normalizeAdjustment);

export const getAdjustment = async (id) => normalizeAdjustment(unwrap(await api.get(`${URL}/${id}`)));

/** AdjustmentRequest. `amount` is the taxable value of a note (GST is added by the backend) or the amount written off. */
export const createAdjustment = async ({ adjustmentType, invoiceId, amount, reason, documentDate, idempotencyKey }) => {
  const n = Number(String(amount ?? "").trim());
  return normalizeAdjustment(
    unwrap(
      await api.post(URL, {
        adjustmentType,
        invoiceId,
        amount: Number.isFinite(n) ? n : amount,
        reason: String(reason || "").trim(),
        documentDate: documentDate || null,
        idempotencyKey: idempotencyKey || null,
      })
    )
  );
};

export const approveAdjustment = async (id, comment) =>
  normalizeAdjustment(unwrap(await api.post(`${URL}/${id}/approve`, { comment: comment ? String(comment).trim() : null })));
export const rejectAdjustment = async (id, reason) => normalizeAdjustment(unwrap(await api.post(`${URL}/${id}/reject`, { reason })));
export const cancelAdjustment = async (id, reason) => normalizeAdjustment(unwrap(await api.post(`${URL}/${id}/cancel`, { reason })));

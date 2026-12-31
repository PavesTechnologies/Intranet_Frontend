/**
 * Invoice delivery ("Send to Client") — every value here comes from the backend:
 *  - invoice list / detail: deliveryStatus, sentAt, sentByUserId, sentByName, recipientEmail,
 *    deliveryFailureReason, deliveryStatusReason (InvoiceDeliverySummaryResolver);
 *  - POST /invoices/{id}/send: the attempt's deliveryStatus (SENT | SIMULATED | FAILED | PENDING | UNCERTAIN)
 *    plus the invoice-level invoiceDeliveryStatus, sentByUserId, sentByName and failureReason;
 *  - GET /invoices/{id}/deliveries: every attempt, newest first.
 * Nothing is stored in the browser and no sender name is invented.
 */

/** Invoice-level delivery status, as the backend reports it. */
export const DELIVERY_STATUS = {
  NOT_SENT: "NOT_SENT",
  SENT_TO_CLIENT: "SENT_TO_CLIENT",
  // The workflow ran but no email left the server (local mail profile). Never shown as sent.
  SIMULATED: "SIMULATED",
  FAILED: "FAILED",
  // A send is in progress, or its result could not be recorded.
  PENDING: "PENDING",
  // The mail server may have accepted it; an operator must resolve it. Must not be re-sent.
  UNCERTAIN: "UNCERTAIN",
};

/** What a single Send to Client attempt returned. */
export const DELIVERY_OUTCOME = {
  SENT: "SENT",
  SIMULATED: "SIMULATED",
  FAILED: "FAILED",
  PENDING: "PENDING",
  UNCERTAIN: "UNCERTAIN",
  UNKNOWN: "UNKNOWN",
};

export const SIMULATED_LABEL = "Simulated — no email sent";

const upper = (v) => (typeof v === "string" ? v.trim().toUpperCase() : "");

/** Per-attempt status (SENT, …) → invoice-level status (SENT_TO_CLIENT, …). */
const ATTEMPT_TO_INVOICE = {
  SENT: DELIVERY_STATUS.SENT_TO_CLIENT,
  SIMULATED: DELIVERY_STATUS.SIMULATED,
  FAILED: DELIVERY_STATUS.FAILED,
  PENDING: DELIVERY_STATUS.PENDING,
  UNCERTAIN: DELIVERY_STATUS.UNCERTAIN,
};

/**
 * The delivery entry the invoice screens render, from an invoice list/detail row.
 * Returns null when the response carries no delivery fields (an older backend), so the
 * caller can fall back to the delivery history endpoint.
 */
export function deliveryFromInvoice(invoice) {
  const status = upper(invoice?.deliveryStatus);
  if (!status || !Object.values(DELIVERY_STATUS).includes(status)) return null;
  return {
    deliveryStatus: status,
    sentAt: invoice.sentAt ?? null,
    sentBy: invoice.sentByName ?? null,
    sentByUserId: invoice.sentByUserId ?? null,
    recipientEmail: invoice.recipientEmail ?? null,
    failureReason: invoice.deliveryFailureReason ?? null,
    statusReason: invoice.deliveryStatusReason ?? null,
  };
}

/**
 * What a "Send to Client" response means. The backend answers HTTP 200 for every attempt and reports the
 * outcome in `deliveryStatus` (and the invoice-level `invoiceDeliveryStatus`). Only SENT is a real delivery.
 * A response with no status at all (an older backend) keeps the legacy behaviour: treated as SENT.
 * The entry carries only the backend's values — sent time, sender and recipient are never filled in here.
 */
export function interpretSendResult(result) {
  const attempt = upper(result?.deliveryStatus);
  const invoiceLevel = upper(result?.invoiceDeliveryStatus);
  const status = invoiceLevel === DELIVERY_STATUS.UNCERTAIN ? "UNCERTAIN" : attempt;
  const backendEntry = (deliveryStatus) => ({
    deliveryStatus,
    sentAt: deliveryStatus === DELIVERY_STATUS.SENT_TO_CLIENT ? result?.sentAt ?? null : null,
    sentBy: deliveryStatus === DELIVERY_STATUS.SENT_TO_CLIENT ? result?.sentByName ?? null : null,
    sentByUserId: deliveryStatus === DELIVERY_STATUS.SENT_TO_CLIENT ? result?.sentByUserId ?? null : null,
    recipientEmail: result?.recipientEmail ?? null,
    failureReason: result?.failureReason ?? null,
  });

  if (!status || status === "SENT") {
    return { kind: DELIVERY_OUTCOME.SENT, entry: backendEntry(DELIVERY_STATUS.SENT_TO_CLIENT) };
  }
  if (status === "SIMULATED") {
    return {
      kind: DELIVERY_OUTCOME.SIMULATED,
      entry: backendEntry(DELIVERY_STATUS.SIMULATED),
      message: `${SIMULATED_LABEL}. The delivery was recorded as simulated; the client was not emailed.`,
      toastType: "info",
    };
  }
  if (status === "FAILED") {
    const reason = result?.failureReason ? `: ${result.failureReason}` : ".";
    return { kind: DELIVERY_OUTCOME.FAILED, entry: null, message: `Invoice delivery failed${reason}`, toastType: "error" };
  }
  if (status === "PENDING") {
    return {
      kind: DELIVERY_OUTCOME.PENDING,
      entry: null,
      message: "Invoice delivery is still pending; it has not been sent yet.",
      toastType: "info",
    };
  }
  if (status === "UNCERTAIN") {
    return {
      kind: DELIVERY_OUTCOME.UNCERTAIN,
      entry: backendEntry(DELIVERY_STATUS.UNCERTAIN),
      message:
        "The mail server may have accepted this invoice, but the outcome could not be confirmed. Do not send it again — an operator must resolve the delivery.",
      toastType: "error",
    };
  }
  return {
    kind: DELIVERY_OUTCOME.UNKNOWN,
    entry: null,
    message: `Invoice delivery returned an unrecognised status (${status}); it was not recorded as sent.`,
    toastType: "error",
  };
}

/**
 * Presentation of a delivery entry for the badge, banner and buttons.
 * `canSend` is false while a send is pending or its outcome is uncertain: sending again could email the client twice.
 */
export function describeDelivery(entry) {
  switch (entry?.deliveryStatus) {
    case DELIVERY_STATUS.SENT_TO_CLIENT:
      return { state: "SENT", badge: "Sent to Client", tone: "success", showSentDetails: true, caption: null,
        buttonLabel: "Sent to Client", rowActionLabel: "Resend to Client", canSend: true };
    case DELIVERY_STATUS.SIMULATED:
      return { state: "SIMULATED", badge: SIMULATED_LABEL, tone: "simulated", showSentDetails: false,
        caption: "Delivery simulated (local demo). The invoice was not emailed to the client.",
        buttonLabel: SIMULATED_LABEL, rowActionLabel: "Send to Client (simulated)", canSend: true };
    case DELIVERY_STATUS.FAILED:
      return { state: "FAILED", badge: "Delivery failed", tone: "danger", showSentDetails: false,
        caption: entry.failureReason ? `The last attempt failed: ${entry.failureReason}` : "The last attempt to email the client failed.",
        buttonLabel: "Retry Send to Client", rowActionLabel: "Retry Send to Client", canSend: true };
    case DELIVERY_STATUS.PENDING:
      return { state: "PENDING", badge: "Sending in progress", tone: "warning", showSentDetails: false,
        caption: entry.statusReason || "A send is in progress, or its result has not been recorded yet. Refresh in a moment.",
        buttonLabel: "Sending…", rowActionLabel: "Sending…", canSend: false };
    case DELIVERY_STATUS.UNCERTAIN:
      return { state: "UNCERTAIN", badge: "Delivery uncertain", tone: "danger", showSentDetails: false,
        caption: entry.failureReason
          ? `The mail server may have accepted it (${entry.failureReason}). Do not re-send — an operator must resolve it.`
          : "The mail server may have accepted it. Do not re-send — an operator must resolve it.",
        buttonLabel: "Delivery uncertain", rowActionLabel: "Delivery uncertain", canSend: false };
    default:
      return { state: "NOT_SENT", badge: "Not Sent", tone: "warning", showSentDetails: false, caption: null,
        buttonLabel: "Send to Client", rowActionLabel: "Send to Client", canSend: true };
  }
}

/** Per-attempt status → invoice-level status; used to read the delivery history. */
export const attemptToInvoiceStatus = (attempt) =>
  ATTEMPT_TO_INVOICE[upper(attempt?.invoiceDeliveryStatus) === "UNCERTAIN" ? "UNCERTAIN" : upper(attempt?.deliveryStatus)] || null;

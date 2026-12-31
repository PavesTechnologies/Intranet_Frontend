import { describe, it, expect } from "vitest";
import {
  interpretSendResult,
  describeDelivery,
  deliveryFromInvoice,
  DELIVERY_OUTCOME,
  DELIVERY_STATUS,
  SIMULATED_LABEL,
} from "../utils/invoiceDelivery";
import { toDeliveryState } from "../services/invoiceService";

// the unwrapped delivery DTO the backend returns inside { success, message, data }
const dto = (extra) => ({ deliveryId: "d1", invoiceId: "i1", recipientEmail: "client@example.invalid", ...extra });

describe("interpretSendResult - what a Send to Client response means", () => {
  it("SENT is recorded with the backend's sent time, sender and recipient — nothing invented", () => {
    const r = interpretSendResult(
      dto({ deliveryStatus: "SENT", invoiceDeliveryStatus: "SENT_TO_CLIENT", sentAt: [2026, 10, 23, 9, 0], sentByUserId: 5100020, sentByName: "finance.exec@example.com" })
    );
    expect(r.kind).toBe(DELIVERY_OUTCOME.SENT);
    expect(r.entry).toMatchObject({
      deliveryStatus: DELIVERY_STATUS.SENT_TO_CLIENT,
      sentAt: [2026, 10, 23, 9, 0],
      sentBy: "finance.exec@example.com",
      sentByUserId: 5100020,
      recipientEmail: "client@example.invalid",
    });
  });

  it("never fills in a sender the backend did not send", () => {
    const r = interpretSendResult(dto({ deliveryStatus: "SENT" }));
    expect(r.entry.sentBy).toBeNull();
    expect(r.entry.sentAt).toBeNull();
    expect(JSON.stringify(r)).not.toMatch(/Paves Admin/);
  });

  it("a response without deliveryStatus (older backend) keeps the legacy sent behaviour", () => {
    expect(interpretSendResult(dto({})).kind).toBe(DELIVERY_OUTCOME.SENT);
    expect(interpretSendResult(null).kind).toBe(DELIVERY_OUTCOME.SENT);
  });

  it("SIMULATED is never recorded as sent: no sent time, no sender, its own status and a clear label", () => {
    const r = interpretSendResult(dto({ deliveryStatus: "SIMULATED", sentAt: null, sentByName: "x@example.com" }));
    expect(r.kind).toBe(DELIVERY_OUTCOME.SIMULATED);
    expect(r.entry.deliveryStatus).toBe(DELIVERY_STATUS.SIMULATED);
    expect(r.entry.sentAt).toBeNull();
    expect(r.entry.sentBy).toBeNull();
    expect(r.message).toContain(SIMULATED_LABEL);
    expect(r.message.toLowerCase()).not.toMatch(/marked as sent|sent successfully/);
    expect(r.toastType).toBe("info");
  });

  it("is case/whitespace tolerant about the status", () => {
    expect(interpretSendResult(dto({ deliveryStatus: " simulated " })).kind).toBe(DELIVERY_OUTCOME.SIMULATED);
    expect(interpretSendResult(dto({ deliveryStatus: "sent" })).kind).toBe(DELIVERY_OUTCOME.SENT);
  });

  it("FAILED is not recorded and reports the failure reason as an error", () => {
    const r = interpretSendResult(dto({ deliveryStatus: "FAILED", failureReason: "SMTP authentication failed" }));
    expect(r.kind).toBe(DELIVERY_OUTCOME.FAILED);
    expect(r.entry).toBeNull();
    expect(r.toastType).toBe("error");
    expect(r.message).toContain("SMTP authentication failed");
  });

  it("PENDING is not recorded as sent", () => {
    const r = interpretSendResult(dto({ deliveryStatus: "PENDING" }));
    expect(r.kind).toBe(DELIVERY_OUTCOME.PENDING);
    expect(r.entry).toBeNull();
    expect(r.message).toMatch(/pending/i);
  });

  it("UNCERTAIN (from the invoice-level status) is recorded as uncertain and warns not to re-send", () => {
    const r = interpretSendResult(dto({ deliveryStatus: "PENDING", invoiceDeliveryStatus: "UNCERTAIN", failureReason: "SMTP timeout after DATA" }));
    expect(r.kind).toBe(DELIVERY_OUTCOME.UNCERTAIN);
    expect(r.entry.deliveryStatus).toBe(DELIVERY_STATUS.UNCERTAIN);
    expect(r.message).toMatch(/do not send it again/i);
  });

  it("an unrecognised status is never recorded as sent", () => {
    const r = interpretSendResult(dto({ deliveryStatus: "BOUNCED" }));
    expect(r.kind).toBe(DELIVERY_OUTCOME.UNKNOWN);
    expect(r.entry).toBeNull();
    expect(r.toastType).toBe("error");
  });
});

describe("deliveryFromInvoice - the invoice's own delivery fields", () => {
  it("maps the backend summary fields", () => {
    expect(
      deliveryFromInvoice({
        deliveryStatus: "SENT_TO_CLIENT", sentAt: [2026, 12, 28, 16, 25, 3], sentByUserId: 5100020, sentByName: "finance.exec@example.com",
        recipientEmail: "billing@client.example", deliveryFailureReason: null, deliveryStatusReason: null,
      })
    ).toEqual({
      deliveryStatus: "SENT_TO_CLIENT", sentAt: [2026, 12, 28, 16, 25, 3], sentBy: "finance.exec@example.com", sentByUserId: 5100020,
      recipientEmail: "billing@client.example", failureReason: null, statusReason: null,
    });
  });

  it("returns null when the response has no delivery fields (older backend)", () => {
    expect(deliveryFromInvoice({ invoiceId: "i1" })).toBeNull();
    expect(deliveryFromInvoice(null)).toBeNull();
  });
});

describe("toDeliveryState - delivery history, same rule as the backend summary", () => {
  it("uses the latest SENT attempt and its recorded sender", () => {
    const s = toDeliveryState([
      { deliveryStatus: "FAILED", failureReason: "x" },
      { deliveryStatus: "SENT", sentAt: [2026, 12, 1, 9, 0], sentByName: "fe@example.com", sentByUserId: 7, recipientEmail: "a@b.c" },
    ]);
    expect(s).toMatchObject({ deliveryStatus: "SENT_TO_CLIENT", sentBy: "fe@example.com", sentByUserId: 7, recipientEmail: "a@b.c", lastAttemptFailed: true });
  });

  it("without a SENT attempt, reports the latest attempt's status", () => {
    expect(toDeliveryState([{ deliveryStatus: "SIMULATED" }]).deliveryStatus).toBe("SIMULATED");
    expect(toDeliveryState([{ deliveryStatus: "FAILED" }]).deliveryStatus).toBe("FAILED");
    expect(toDeliveryState([{ deliveryStatus: "PENDING", invoiceDeliveryStatus: "UNCERTAIN" }]).deliveryStatus).toBe("UNCERTAIN");
    expect(toDeliveryState([]).deliveryStatus).toBe("NOT_SENT");
    expect(toDeliveryState([]).sentBy).toBeNull();
  });
});

describe("describeDelivery - badge, caption and action labels", () => {
  it("SENT_TO_CLIENT is the only state that reads as sent", () => {
    const d = describeDelivery({ deliveryStatus: DELIVERY_STATUS.SENT_TO_CLIENT });
    expect(d).toMatchObject({ state: "SENT", badge: "Sent to Client", showSentDetails: true, rowActionLabel: "Resend to Client" });
    expect(d.caption).toBeNull();
  });

  it("SIMULATED reads as simulated and never as sent", () => {
    const d = describeDelivery({ deliveryStatus: DELIVERY_STATUS.SIMULATED });
    expect(d.state).toBe("SIMULATED");
    expect(d.badge).toBe(SIMULATED_LABEL);
    expect(d.showSentDetails).toBe(false);
    expect(d.caption).toMatch(/not emailed/i);
    for (const label of [d.badge, d.buttonLabel, d.rowActionLabel]) {
      expect(label).not.toMatch(/^(sent to client|resend to client)$/i);
    }
  });

  it("PENDING and UNCERTAIN block another send; FAILED offers a retry", () => {
    expect(describeDelivery({ deliveryStatus: DELIVERY_STATUS.PENDING }).canSend).toBe(false);
    const uncertain = describeDelivery({ deliveryStatus: DELIVERY_STATUS.UNCERTAIN });
    expect(uncertain.canSend).toBe(false);
    expect(uncertain.caption).toMatch(/do not re-send/i);
    const failed = describeDelivery({ deliveryStatus: DELIVERY_STATUS.FAILED, failureReason: "SMTP down" });
    expect(failed).toMatchObject({ canSend: true, buttonLabel: "Retry Send to Client" });
    expect(failed.caption).toContain("SMTP down");
  });

  it("NOT_SENT and missing entries keep the existing labels", () => {
    for (const entry of [{ deliveryStatus: DELIVERY_STATUS.NOT_SENT }, undefined, null, {}]) {
      expect(describeDelivery(entry)).toMatchObject({
        state: "NOT_SENT",
        badge: "Not Sent",
        buttonLabel: "Send to Client",
        rowActionLabel: "Send to Client",
        showSentDetails: false,
        canSend: true,
      });
    }
  });
});

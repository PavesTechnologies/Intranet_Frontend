import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("../../../api/axiosInstance", () => ({
  default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn() },
}));

import api from "../../../api/axiosInstance";
import {
  sendInvoiceToClient,
  getInvoiceDeliveryErrorMessage,
  getInvoiceErrorMessage,
} from "../services/invoiceService";

const httpError = (status, message) => ({
  isAxiosError: true,
  message: `Request failed with status code ${status}`,
  response: { status, data: { success: false, message, data: null } },
});

const ALREADY_SENT = "This invoice has already been sent to the client; it is not sent again.";
const IN_PROGRESS =
  "A delivery of this invoice is in progress or its outcome is unknown; it must be resolved before the invoice can be sent again.";

describe("Send Invoice - endpoint", () => {
  beforeEach(() => vi.clearAllMocks());

  it("posts only to /invoices/{invoiceId}/send — never to an invoice-generation endpoint", async () => {
    api.post.mockResolvedValue({ data: { success: true, data: { deliveryStatus: "SENT", invoiceId: "inv-1" } } });
    await sendInvoiceToClient("inv-1");
    expect(api.post).toHaveBeenCalledTimes(1);
    expect(api.post.mock.calls[0][0]).toMatch(/\/api\/v1\/invoices\/inv-1\/send$/);
    expect(api.post.mock.calls[0][0]).not.toMatch(/generate|snapshot/i);
  });

  it("refuses to call the API without an invoice id", async () => {
    await expect(sendInvoiceToClient(undefined)).rejects.toThrow(/Invoice ID is required/);
    expect(api.post).not.toHaveBeenCalled();
  });
});

describe("Send Invoice - error messages", () => {
  it("root cause: the generation mapper turns the backend's 'already sent' refusal into 'already generated'", () => {
    expect(getInvoiceErrorMessage(httpError(400, ALREADY_SENT))).toBe(
      "Invoice already generated for this billing snapshot."
    );
  });

  it("shows the backend's own duplicate-send and pending/uncertain refusals", () => {
    expect(getInvoiceDeliveryErrorMessage(httpError(400, ALREADY_SENT))).toBe(ALREADY_SENT);
    expect(getInvoiceDeliveryErrorMessage(httpError(400, IN_PROGRESS))).toBe(IN_PROGRESS);
    expect(getInvoiceDeliveryErrorMessage(httpError(400, "Client email is not configured for this invoice."))).toBe(
      "Client email is not configured for this invoice."
    );
    expect(getInvoiceDeliveryErrorMessage(httpError(404, "Invoice could not be found."))).toBe(
      "Invoice could not be found."
    );
  });

  it("never says 'already generated' for a delivery error", () => {
    for (const status of [400, 409, 422]) {
      expect(getInvoiceDeliveryErrorMessage(httpError(status, ALREADY_SENT))).not.toMatch(/already generated/i);
    }
  });

  it("a request with no response warns that the email may have gone out", () => {
    const msg = getInvoiceDeliveryErrorMessage({ isAxiosError: true, message: "timeout of 30000ms exceeded" });
    expect(msg).toMatch(/may have been sent/i);
    expect(msg).toMatch(/refresh the delivery status/i);
  });

  it("keeps masking database, permission and server errors", () => {
    expect(getInvoiceDeliveryErrorMessage(httpError(400, "could not execute statement; SQL [n/a]"))).not.toMatch(/sql/i);
    expect(getInvoiceDeliveryErrorMessage(httpError(403, "Access denied"))).toBe(
      "You do not have permission to perform this invoice operation."
    );
    expect(getInvoiceDeliveryErrorMessage(httpError(500, "NullPointerException"))).toMatch(/internal error/i);
  });

  it("passes through a FAILED delivery outcome thrown by sendInvoiceToClient", () => {
    expect(getInvoiceDeliveryErrorMessage(new Error("Invoice delivery failed: SMTP auth rejected"))).toBe(
      "Invoice delivery failed: SMTP auth rejected"
    );
  });
});

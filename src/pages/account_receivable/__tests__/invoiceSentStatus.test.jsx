import { describe, it, expect, vi, beforeEach } from "vitest";
import React from "react";
import { render, screen, within, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

vi.mock("../../../api/axiosInstance", () => ({
  default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn() },
}));
vi.mock("../../../components/toastfy/toast", () => ({ showStatusToast: vi.fn() }));

import api from "../../../api/axiosInstance";
import InvoiceGeneration from "../pages/InvoiceGeneration";

const row = (invoiceId, invoiceNumber, workspaceStatus) => ({
  workspaceStatus,
  invoiceStatus: workspaceStatus,
  invoiceId,
  invoiceNumber,
  snapshotId: `snap-${invoiceId}`,
  clientName: "Client A",
  projectName: "Project A",
  currencyCode: "INR",
  grandTotal: 1000,
});

const ok = (data) => Promise.resolve({ data: { success: true, data } });

describe("Invoice Generation - an invoice already delivered shows as Sent", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    try { localStorage.clear(); } catch { /* ignore */ }
    api.get.mockImplementation((url) => {
      if (url.endsWith("/invoice-generation/workspace")) {
        return ok({
          rows: [row("inv-sent", "INV-001", "APPROVED"), row("inv-open", "INV-002", "APPROVED")],
          summary: null,
        });
      }
      if (url.endsWith("/invoices/inv-sent/deliveries")) {
        return ok([{ deliveryId: "d1", invoiceId: "inv-sent", deliveryStatus: "SENT", sentAt: "2026-11-20T10:00:00" }]);
      }
      if (url.endsWith("/invoices/inv-open/deliveries")) return ok([]);
      // Outstanding receivables are Manager-only: a Finance Executive gets 403.
      if (url.includes("/receivables")) return Promise.reject({ response: { status: 403 } });
      return ok(null);
    });
  });

  it("moves the delivered row to SENT, keeps the other APPROVED, and only checks rows awaiting send", async () => {
    render(
      <MemoryRouter>
        <InvoiceGeneration />
      </MemoryRouter>
    );

    const sentRow = (await screen.findByText("INV-001")).closest("tr");
    const openRow = screen.getByText("INV-002").closest("tr");

    await waitFor(() => expect(within(sentRow).getByText(/^sent$/i)).toBeInTheDocument());
    expect(within(sentRow).queryByText(/^approved$/i)).not.toBeInTheDocument();
    expect(within(openRow).getByText(/^approved$/i)).toBeInTheDocument();

    const deliveryCalls = api.get.mock.calls.map(([u]) => u).filter((u) => u.includes("/deliveries"));
    expect(deliveryCalls).toHaveLength(2);
    // Display only: nothing is written to the backend.
    expect(api.post).not.toHaveBeenCalled();
    expect(api.put).not.toHaveBeenCalled();
    expect(api.patch).not.toHaveBeenCalled();
  });
});

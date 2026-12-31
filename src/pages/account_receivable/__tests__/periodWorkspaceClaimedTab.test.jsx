/**
 * Period Billing Workspace — the "Already claimed" tab.
 *
 * Acquiring a period that is fully held elsewhere used to end in a toast and an unchanged screen, so
 * the user was told "nothing new" with no way to see what already had it. The backend now returns the
 * claimed days with the refusal; this test holds the path from that response to the tab on screen.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import React from "react";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";

vi.mock("../../../api/axiosInstance", () => ({
  default: { get: vi.fn(), post: vi.fn(), put: vi.fn() },
}));
vi.mock("../../../components/toastfy/toast", () => ({ showStatusToast: vi.fn() }));

import api from "../../../api/axiosInstance";
import PeriodBillingWorkspace from "../pages/PeriodBillingWorkspace";

const CONFIG_ID = "3f2b9c1e-8a4d-4c6e-9b1a-2d3e4f5a6b7c";
const SNAPSHOT_ID = "00000000-0000-4000-8000-0000000000a1";

/** A weekly configuration whose schedule covers one closed period. */
const configuration = {
  billingConfigurationId: CONFIG_ID,
  projectId: 23,
  billingFrequency: "Weekly",
  billingType: "TIME_AND_MATERIAL",
  billingTypeName: "Time and Material",
  currencyCode: "INR",
  effectiveFrom: "2026-12-01",
  effectiveTo: "2026-12-07",
  approvalStatus: "APPROVED",
};

/** The period's own batch, as GET /api/v1/billing-snapshots returns it. */
const snapshot = {
  snapshotId: SNAPSHOT_ID,
  snapshotNumber: "BS-20261209123948-107BE952",
  billingConfigurationId: CONFIG_ID,
  projectId: 23,
  billingPeriodStart: "2026-12-01",
  billingPeriodEnd: "2026-12-07",
  status: "READY_FOR_TAX",
  batchSequence: 1,
  subtotal: "12000.00",
  expenseAmount: "0.00",
  totalAmount: "12000.00",
  currencyCode: "INR",
  timesheets: [
    {
      employee: "Asha Rao",
      resourceId: 11,
      workDate: "2026-12-01",
      hours: "8.00",
      rate: "1500.00",
      amount: "12000.00",
      approvalStatus: "APPROVED",
      sourceReferenceId: "TS-1",
    },
  ],
  expenses: [],
};

/** The refusal: nothing new, and here is what holds the rest of the week. */
const refusedBatch = {
  success: false,
  message:
    "No new approved, billable timesheets or eligible expenses were found for billing period 2026-12-01 to 2026-12-07 (2 approved timesheet(s) are already claimed...); no billing batch was created.",
  data: {
    acquisitionStatus: "NO_NEW_ITEMS",
    billingPeriodStart: "2026-12-01",
    billingPeriodEnd: "2026-12-07",
    excludedAlreadyBilledTimesheetCount: 2,
    claimedTimesheets: [
      {
        employee: "Asha Rao", resourceId: 11, workDate: "2026-12-01", hours: 8, rate: 1500, amount: 12000,
        currencyCode: "INR", sourceReferenceId: "TS-1", claimed: true, claimState: "CLAIMED", releasable: true,
        snapshotId: SNAPSHOT_ID, snapshotNumber: "BS-20261209123948-107BE952", snapshotStatus: "READY_FOR_TAX",
        batchSequence: 1, billingConfigurationId: CONFIG_ID, sameBillingConfiguration: true,
      },
      {
        employee: "Ravi K", resourceId: 12, workDate: "2026-12-02", hours: 8, rate: 1500, amount: 12000,
        currencyCode: "INR", sourceReferenceId: "TS-2", claimed: true, claimState: "INVOICED", releasable: false,
        snapshotId: "00000000-0000-4000-8000-0000000000b2", snapshotNumber: "BS-20261209171536-3B9E54CA",
        snapshotStatus: "INVOICED", batchSequence: 1, billingConfigurationId: "other-config",
        sameBillingConfiguration: false, invoiceId: "i-1", invoiceNumber: "INV-20261210172813-7B4E2F",
        invoiceStatus: "GENERATED",
      },
    ],
    claimingSnapshots: [
      { snapshotId: SNAPSHOT_ID, snapshotNumber: "BS-20261209123948-107BE952", snapshotStatus: "READY_FOR_TAX", batchSequence: 1, timesheetCount: 1, hours: 8, amount: 12000, currencyCode: "INR", claimState: "CLAIMED", releasable: true, sameBillingConfiguration: true },
      { snapshotId: "00000000-0000-4000-8000-0000000000b2", snapshotNumber: "BS-20261209171536-3B9E54CA", snapshotStatus: "INVOICED", batchSequence: 1, timesheetCount: 1, hours: 8, amount: 12000, currencyCode: "INR", claimState: "INVOICED", releasable: false, sameBillingConfiguration: false, invoiceId: "i-1", invoiceNumber: "INV-20261210172813-7B4E2F", invoiceStatus: "GENERATED" },
    ],
  },
};

beforeEach(() => {
  vi.clearAllMocks();
  api.get.mockImplementation((url) => {
    if (String(url).includes("/api/billing-configurations/")) {
      return Promise.resolve({ data: { success: true, data: configuration } });
    }
    if (String(url).includes("/api/v1/billing-snapshots")) {
      return Promise.resolve({ data: { success: true, data: [snapshot] } });
    }
    return Promise.resolve({ data: { success: true, data: null } });
  });
});

const renderWorkspace = () =>
  render(
    <MemoryRouter initialEntries={[`/ar/acquisition/${CONFIG_ID}`]}>
      <Routes>
        <Route path="/ar/acquisition/:projectId" element={<PeriodBillingWorkspace />} />
      </Routes>
    </MemoryRouter>,
  );

describe("PeriodBillingWorkspace · already-claimed days", () => {
  it("opens the Already claimed tab when an acquisition finds everything already held", async () => {
    api.post.mockResolvedValueOnce({ data: refusedBatch });
    renderWorkspace();

    // The period's own batch is on screen first, on the Timesheets tab.
    const timesheetsTab = await screen.findByRole("tab", { name: /Timesheets/ });
    expect(timesheetsTab).toHaveAttribute("aria-selected", "true");
    expect(screen.queryByRole("tab", { name: /Already claimed/ })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: /Acquire again/i }));

    const claimedTab = await screen.findByRole("tab", { name: /Already claimed/ });
    await waitFor(() => expect(claimedTab).toHaveAttribute("aria-selected", "true"));

    // The days themselves, with the distinction the backend drew.
    const rows = within(screen.getByRole("table")).getAllByRole("row");
    expect(rows[1]).toHaveTextContent("Asha Rao");
    expect(rows[1]).toHaveTextContent("In flight");
    expect(rows[2]).toHaveTextContent("Invoiced");
    expect(rows[2]).toHaveTextContent("INV-20261210172813-7B4E2F");
    // A day billed under another configuration of the project is marked, not hidden.
    expect(screen.getByText(/different billing configuration of this project/i)).toBeInTheDocument();
  });

  it("leaves the tabs alone when the acquisition succeeds", async () => {
    api.post.mockResolvedValueOnce({
      data: { success: true, message: "created", data: { ...snapshot, snapshotId: "00000000-0000-4000-8000-0000000000c3", batchSequence: 2 } },
    });
    renderWorkspace();

    await screen.findByRole("tab", { name: /Timesheets/ });
    fireEvent.click(screen.getByRole("button", { name: /Acquire again/i }));

    await waitFor(() => expect(api.post).toHaveBeenCalled());
    expect(screen.queryByRole("tab", { name: /Already claimed/ })).toBeNull();
  });
});

import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("../../../api/axiosInstance", () => ({
  default: { get: vi.fn(), post: vi.fn(), put: vi.fn() },
}));

import api from "../../../api/axiosInstance";
import {
  fetchSnapshotRefreshPreview,
  applySnapshotRefresh,
} from "../services/billingDataAcquisitionService";

const SNAPSHOT_ID = "7c9e6679-7425-40de-944b-e07fc1f90ae7";
const TOKEN = "a1b2c3d4e5f60718293a4b5c6d7e8f90";

/** Shape of SnapshotRefreshPreviewDto for a snapshot that has newly approved work. */
const previewDto = (overrides = {}) => ({
  snapshotId: SNAPSHOT_ID,
  snapshotNumber: "BS-20261122120000-A1B2C3D4",
  batchSequence: 1,
  status: "READY_FOR_TAX",
  billingPeriodStart: "2026-11-16",
  billingPeriodEnd: "2026-11-22",
  refreshAllowed: true,
  blockingReason: null,
  changed: true,
  addedLineCount: 1,
  removedLineCount: 0,
  repricedLineCount: 0,
  currentSubtotal: "6400.00",
  currentExpenseAmount: "0.00",
  currentTotalAmount: "6400.00",
  revisedSubtotal: "9600.00",
  revisedExpenseAmount: "0.00",
  revisedTotalAmount: "9600.00",
  changes: ["TIME_ENTRY TMS-002 added, amount 3200.00"],
  summary: "Billing Snapshot refreshed: 0 line(s) re-priced, 1 added, 0 removed.",
  confirmationToken: TOKEN,
  ...overrides,
});

const ok = (data, message = "") => ({ data: { success: true, message, data } });

beforeEach(() => {
  vi.clearAllMocks();
});

describe("fetchSnapshotRefreshPreview", () => {
  it("calls the refresh-preview endpoint and normalizes the response", async () => {
    api.get.mockResolvedValueOnce(ok(previewDto()));

    const preview = await fetchSnapshotRefreshPreview(SNAPSHOT_ID);

    expect(api.get.mock.calls[0][0]).toContain(`/api/v1/billing-snapshots/${SNAPSHOT_ID}/refresh-preview`);
    expect(preview.refreshAllowed).toBe(true);
    expect(preview.changed).toBe(true);
    expect(preview.addedLineCount).toBe(1);
    expect(preview.revisedTotalAmount).toBe("9600.00");
    expect(preview.changes).toEqual(["TIME_ENTRY TMS-002 added, amount 3200.00"]);
    expect(preview.confirmationToken).toBe(TOKEN);
  });

  it("treats a blocked snapshot as a normal result, not an error", async () => {
    api.get.mockResolvedValueOnce(
      ok(
        previewDto({
          status: "TAX_COMPLETED",
          refreshAllowed: false,
          blockingReason: "Billing Snapshot BS-1 is TAX_COMPLETED; it can only be refreshed while it is READY_FOR_TAX.",
          changed: false,
          changes: [],
          confirmationToken: null,
        }),
        "This Billing Snapshot cannot be refreshed."
      )
    );

    const preview = await fetchSnapshotRefreshPreview(SNAPSHOT_ID);

    expect(preview.refreshAllowed).toBe(false);
    expect(preview.blockingReason).toContain("READY_FOR_TAX");
    expect(preview.confirmationToken).toBeNull();
  });

  it("reports an unchanged snapshot with a token but no changes", async () => {
    api.get.mockResolvedValueOnce(ok(previewDto({ changed: false, addedLineCount: 0, changes: [] })));

    const preview = await fetchSnapshotRefreshPreview(SNAPSHOT_ID);

    expect(preview.changed).toBe(false);
    expect(preview.changes).toEqual([]);
    expect(preview.confirmationToken).toBe(TOKEN);
  });

  it("rejects an invalid snapshot id without calling the API", async () => {
    await expect(fetchSnapshotRefreshPreview("not-a-uuid")).rejects.toThrow(/valid Billing Snapshot ID/i);
    expect(api.get).not.toHaveBeenCalled();
  });
});

describe("applySnapshotRefresh", () => {
  it("posts the confirmation token and returns the refreshed snapshot", async () => {
    api.post.mockResolvedValueOnce(ok({ snapshotId: SNAPSHOT_ID, totalAmount: 9600 }, "Billing Snapshot refreshed."));

    const result = await applySnapshotRefresh(SNAPSHOT_ID, TOKEN);

    const [url, body] = api.post.mock.calls[0];
    expect(url).toContain(`/api/v1/billing-snapshots/${SNAPSHOT_ID}/refresh`);
    expect(body).toEqual({ confirmationToken: TOKEN });
    expect(result.success).toBe(true);
    expect(result.stale).toBe(false);
    expect(result.snapshot.totalAmount).toBe(9600);
  });

  it("flags a stale token so the caller can re-preview instead of retrying blindly", async () => {
    api.post.mockResolvedValueOnce({
      data: {
        success: false,
        message:
          "The source data changed since this refresh was previewed; nothing was changed. Preview the refresh again and confirm the new result.",
        data: null,
      },
    });

    const result = await applySnapshotRefresh(SNAPSHOT_ID, TOKEN);

    expect(result.success).toBe(false);
    expect(result.stale).toBe(true);
    expect(result.snapshot).toBeNull();
  });

  it("returns a plain failure for a guard that is not staleness", async () => {
    api.post.mockResolvedValueOnce({
      data: {
        success: false,
        message: "Billing Snapshot BS-1 is TAX_COMPLETED; it can only be refreshed while it is READY_FOR_TAX.",
        data: null,
      },
    });

    const result = await applySnapshotRefresh(SNAPSHOT_ID, TOKEN);

    expect(result.success).toBe(false);
    expect(result.stale).toBe(false);
  });

  it("marks a 5xx as an unknown outcome, so a retry is not assumed safe", async () => {
    api.post.mockRejectedValueOnce({ response: { status: 500, data: {} } });

    await expect(applySnapshotRefresh(SNAPSHOT_ID, TOKEN)).rejects.toMatchObject({ outcomeUnknown: true });
  });

  it("marks a network failure as an unknown outcome", async () => {
    api.post.mockRejectedValueOnce(new Error("Network Error"));

    await expect(applySnapshotRefresh(SNAPSHOT_ID, TOKEN)).rejects.toMatchObject({ outcomeUnknown: true });
  });

  it("refuses to confirm without a token, without calling the API", async () => {
    await expect(applySnapshotRefresh(SNAPSHOT_ID, "   ")).rejects.toThrow(/Preview the refresh before confirming/i);
    expect(api.post).not.toHaveBeenCalled();
  });
});

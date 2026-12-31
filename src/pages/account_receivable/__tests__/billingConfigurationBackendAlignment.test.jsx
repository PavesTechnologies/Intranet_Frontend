import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";

vi.mock("../../../api/axiosInstance", () => ({
  default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn(), patch: vi.fn() },
}));
vi.mock("../../../components/toastfy/toast", () => ({ showStatusToast: vi.fn() }));

import api from "../../../api/axiosInstance";
import {
  buildBillingConfigurationRequestPayload,
  normalizeBillingConfiguration,
  saveBillingConfiguration,
} from "../services/billingConfigurationService";
import BillingControlsStep from "../components/billing-setup/BillingControlsStep";

const ok = (data) => ({ data: { success: true, message: "ok", data } });
const httpError = (status, message) => Object.assign(new Error(message), { response: { status, data: { success: false, message } } });

const wizardPayload = (billingType = "RECURRING") => ({
  projectInfo: { clientId: "c-1", projectId: "p-1", projectCode: "ALTO", currency: "INR" },
  billingConfig: {
    billingType,
    billingTypeId: "bt-1",
    billingFrequencyId: "bf-1",
    recurring: { contractValueSource: "MANUAL", contractValue: 1000, recurringStartDate: "2026-12-01", recurringEndDate: "2027-11-30" },
  },
  controls: { paymentTermId: "pt-1", taxRegionId: "tr-old", invoiceGenerationType: "MANUAL" },
  currency: "INR",
});

beforeEach(() => vi.clearAllMocks());

describe("Tax Region is assigned by the backend", () => {
  it("sends taxRegionId as null on create, edit and draft requests", () => {
    expect(buildBillingConfigurationRequestPayload(wizardPayload()).taxRegionId).toBeNull();
  });

  it("shows the field read-only: the default for a new setup, the applied region for a saved one", () => {
    vi.mocked(api.get).mockResolvedValue(ok([]));
    const { rerender } = render(<BillingControlsStep value={{}} onChange={() => {}} />);
    expect(screen.getByTestId("tax-region-readonly")).toHaveTextContent("Telangana (default)");
    expect(screen.queryByRole("combobox", { name: /tax region/i })).toBeNull();

    rerender(<BillingControlsStep value={{ taxRegionName: "Karnataka" }} onChange={() => {}} />);
    expect(screen.getByTestId("tax-region-readonly")).toHaveTextContent("Karnataka");
  });
});

describe("Billing configurations list: Last updated", () => {
  it("formats the API's date array instead of joining its parts", () => {
    const row = normalizeBillingConfiguration({ billingConfigurationId: "cfg-1", updatedAt: [2026, 12, 24, 14, 51, 26, 601525000] });
    expect(row.lastUpdated).toBe("24 Dec 2026, 14:51");
    expect(row.lastUpdated).not.toContain("2026122414");
  });

  it("formats ISO strings the same way, and leaves a missing date empty", () => {
    expect(normalizeBillingConfiguration({ updatedAt: "2026-12-24T14:51:26" }).lastUpdated).toBe("24 Dec 2026, 14:51");
    expect(normalizeBillingConfiguration({}).lastUpdated).toBe("");
  });
});

describe("Recurring setup: no Submit without recurring details", () => {
  const backendMessage = "Billing Frequency is required for recurring billing.";

  const arrangeRecurringSaveFailure = () => {
    vi.mocked(api.put).mockResolvedValue(ok({ billingConfigurationId: "cfg-1", billingType: "RECURRING" }));
    // No recurring record yet (404), then the create is refused.
    vi.mocked(api.get).mockRejectedValue(httpError(404, "Recurring configuration not found"));
    vi.mocked(api.post).mockRejectedValue(httpError(400, backendMessage));
  };

  it("stops the final save with the backend's message when the recurring details fail to save", async () => {
    arrangeRecurringSaveFailure();
    await expect(saveBillingConfiguration(wizardPayload(), "cfg-1", { isDraftSave: false })).rejects.toMatchObject({
      response: { data: { message: backendMessage } },
    });
    expect(api.post).toHaveBeenCalledWith(expect.stringContaining("/api/billing-recurring/cfg-1"), expect.any(Object));
  });

  it("still lets an incomplete draft be saved", async () => {
    arrangeRecurringSaveFailure();
    await expect(saveBillingConfiguration(wizardPayload(), "cfg-1")).resolves.toBeTruthy();
  });
});

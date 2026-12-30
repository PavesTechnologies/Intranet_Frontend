import { describe, it, expect, vi, beforeEach } from "vitest";
import React from "react";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

vi.mock("../../../api/axiosInstance", () => ({
  default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}));
vi.mock("../../../components/toastfy/toast", () => ({ showStatusToast: vi.fn() }));

import api from "../../../api/axiosInstance";
import { showStatusToast } from "../../../components/toastfy/toast";
import TaxAutomaticPanel from "../components/billing-setup/TaxAutomaticPanel";
import { buildTaxPreviewRequest, RATES_ONLY_AMOUNT } from "../components/billing-setup/taxPreview";
import ReviewActivateStep from "../components/billing-setup/ReviewActivateStep";
import BillingControlsStep from "../components/billing-setup/BillingControlsStep";
import { gstStateName } from "../utils/gstStates";

const ok = (data) => Promise.resolve({ data: { success: true, message: "Tax preview calculated.", data } });
const fail = (status, message) => Promise.reject({ response: { status, data: { success: false, message, data: null } } });
const previews = () => api.post.mock.calls.filter(([url]) => url.includes("/gst/preview"));
const lastBody = () => previews().at(-1)[1];

const CLIENT = "7b0c2f3e-1111-4111-8111-111111111111";

const breakdown = (over = {}) => ({
  treatment: "INTRA_STATE", supplyCategory: "B2B", supplierGstin: "36AABCP1234F1Z5", supplierStateCode: "36",
  customerGstin: "36AAACA1234A1Z5", customerStateCode: "36", placeOfSupplyStateCode: "36", placeOfSupply: "Telangana",
  sacCode: "998314", gstRate: 18, cgstRate: 9, sgstRate: 9, igstRate: 0, cessRate: 0,
  taxableAmount: 100000, cgstAmount: 9000, sgstAmount: 9000, igstAmount: 0, cessAmount: 0, totalGst: 18000, grandTotal: 118000,
  lutId: null, lutReferenceNumber: null, notes: [], ...over,
});
const preview = (gst, over = {}) => ({ clientId: CLIENT, documentDate: [2026, 12, 28], gst, expectedTds: null, conversion: null, ...over });

const KARNATAKA = { treatment: "INTER_STATE", customerGstin: "29AAACK1234A1Z5", customerStateCode: "29", placeOfSupplyStateCode: "29", placeOfSupply: "Karnataka", cgstRate: 0, sgstRate: 0, igstRate: 18, cgstAmount: 0, sgstAmount: 0, igstAmount: 18000 };
const EXPORT_LUT = {
  treatment: "EXPORT_UNDER_LUT", supplyCategory: "EXPORT", customerGstin: null, customerStateCode: null, placeOfSupplyStateCode: "96",
  placeOfSupply: "Other Countries (US)", gstRate: 0, cgstRate: 0, sgstRate: 0, igstRate: 0, cgstAmount: 0, sgstAmount: 0, igstAmount: 0,
  totalGst: 0, grandTotal: 100000, lutId: "l-1", lutReferenceNumber: "AD360326000123X", notes: ["Zero-rated export under LUT AD360326000123X."],
};
const EXPORT_IGST = { ...EXPORT_LUT, treatment: "EXPORT_WITH_IGST", gstRate: 18, igstRate: 18, igstAmount: 18000, totalGst: 18000, grandTotal: 118000, lutId: null, lutReferenceNumber: null, notes: [] };

/** A Fixed Price configuration for 1,00,000 INR. */
const form = (over = {}) => ({
  projectInfo: { clientId: CLIENT, projectBudgetCurrency: "INR", startDate: "2026-11-01", ...over.projectInfo },
  billingConfig: { billingType: "FIXED_PRICE", fixedPrice: { totalContractValue: "100000", effectiveFrom: "2026-12-28" }, ...over.billingConfig },
  controls: { sacCode: "998314", ...over.controls },
});

const renderPanel = (data, props = {}) =>
  render(
    <MemoryRouter>
      <TaxAutomaticPanel wizardData={data} {...props} />
    </MemoryRouter>
  );

beforeEach(() => {
  vi.clearAllMocks();
  api.get.mockImplementation(() => ok([]));
  api.post.mockImplementation(() => ok(preview(breakdown())));
});

describe("preview request from the billing configuration form", () => {
  it("is not built until a customer is selected", () => {
    expect(buildTaxPreviewRequest(form({ projectInfo: { clientId: "" } }))).toBeNull();
  });

  it("Fixed Price: the contract value, effective date, SAC and currency", () => {
    expect(buildTaxPreviewRequest(form())).toEqual({
      clientId: CLIENT, sacCode: "998314", currencyCode: "INR", documentDate: "2026-12-28", taxableAmount: 100000, ratesOnly: false,
    });
  });

  it("Recurring: the first full period of the backend schedule and its invoice date", () => {
    const data = form({ billingConfig: { billingType: "RECURRING", recurring: { recurringConfigurationId: "r-1", recurringStartDate: "2026-12-15" } } });
    const schedule = [
      { billingAmount: 4000, isPartialPeriod: true, invoiceDate: "2026-12-31", periodStartDate: "2026-12-15" },
      { billingAmount: 10000, isPartialPeriod: false, invoiceDate: "2027-01-31", periodStartDate: "2027-01-01" },
    ];
    expect(buildTaxPreviewRequest(data, { recurringSchedule: schedule })).toMatchObject({ taxableAmount: 10000, documentDate: "2027-01-31", ratesOnly: false });
    // Without the schedule: rates only, on the effective date.
    expect(buildTaxPreviewRequest(data)).toMatchObject({ taxableAmount: RATES_ONLY_AMOUNT, documentDate: "2026-12-15", ratesOnly: true });
  });

  it("Milestone plan: the first milestone's amount and billing date", () => {
    const data = form({
      billingConfig: {
        billingType: "MILESTONE_PLAN",
        milestonePlan: { entries: [{ sequence: 2, amount: 60000, billingDate: "2027-03-01" }, { sequence: 1, amount: 40000, billingDate: [2027, 1, 15] }] },
      },
    });
    expect(buildTaxPreviewRequest(data)).toMatchObject({ taxableAmount: 40000, documentDate: "2027-01-15", ratesOnly: false });
  });

  it("Time & Material: 100 and rates only; the project start date when there is no other date; blank SAC and currency left out", () => {
    const data = form({ billingConfig: { billingType: "TIME_MATERIAL", timeAndMaterial: {} }, controls: { sacCode: "  " }, projectInfo: { projectBudgetCurrency: "" } });
    expect(buildTaxPreviewRequest(data)).toEqual({
      clientId: CLIENT, sacCode: null, currencyCode: null, documentDate: "2026-11-01", taxableAmount: 100, ratesOnly: true,
    });
  });

  it("names GST state codes; 96 is outside India", () => {
    expect(gstStateName("36")).toBe("Telangana");
    expect(gstStateName(29)).toBe("Karnataka");
    expect(gstStateName("37")).toBe("Andhra Pradesh");
    expect(gstStateName("96")).toBe("Outside India");
    expect(gstStateName(null)).toBeNull();
  });
});

describe("Tax (automatic) panel", () => {
  it("asks for a customer first and calls nothing", async () => {
    renderPanel(form({ projectInfo: { clientId: "" } }));
    expect(screen.getByText(/select a customer/i)).toBeInTheDocument();
    await new Promise((r) => setTimeout(r, 500));
    expect(previews()).toHaveLength(0);
  });

  it("Telangana customer: same state, CGST 9% + SGST 9%, with the amounts", async () => {
    renderPanel(form());
    expect(screen.getByTestId("tax-preview-skeleton")).toBeInTheDocument();
    expect(await screen.findByTestId("tax-headline")).toHaveTextContent("Telangana → Telangana · Same state");
    expect(screen.getByTestId("tax-rates")).toHaveTextContent("CGST 9% + SGST 9%");
    expect(screen.getByText("Intra-state")).toBeInTheDocument();
    const table = screen.getByTestId("tax-amounts");
    expect(within(table).getByText("CGST")).toBeInTheDocument();
    expect(within(table).queryByText("IGST")).not.toBeInTheDocument(); // zero rows hidden
    expect(within(table).queryByText("Cess")).not.toBeInTheDocument();
    expect(within(table).getByText("₹1,18,000.00")).toBeInTheDocument();
    expect(screen.getByText("Our GSTIN 36AABCP1234F1Z5")).toBeInTheDocument();
    expect(screen.getByText("Customer GSTIN 36AAACA1234A1Z5")).toBeInTheDocument();
    expect(previews()).toHaveLength(1);
    expect(lastBody()).toEqual({ clientId: CLIENT, taxableAmount: 100000, documentDate: "2026-12-28", sacCode: "998314", currencyCode: "INR" });
  });

  it("Karnataka customer: different state, IGST 18%", async () => {
    api.post.mockImplementation(() => ok(preview(breakdown(KARNATAKA))));
    renderPanel(form());
    expect(await screen.findByTestId("tax-headline")).toHaveTextContent("Telangana → Karnataka · Different state");
    expect(screen.getByTestId("tax-rates")).toHaveTextContent("IGST 18%");
  });

  it("overseas customer: export under LUT at 0% with the LUT number; after the LUT expires, IGST 18%", async () => {
    api.post.mockImplementation((url, body) => ok(preview(breakdown(body.documentDate > "2027-03-31" ? EXPORT_IGST : EXPORT_LUT))));
    const { rerender } = renderPanel(form());
    expect(await screen.findByTestId("tax-headline")).toHaveTextContent("Export outside India under LUT");
    expect(screen.getByTestId("tax-rates")).toHaveTextContent("0% GST · LUT AD360326000123X");
    expect(screen.getByText("Export under LUT")).toBeInTheDocument();
    expect(screen.getByText("Place of supply Outside India")).toBeInTheDocument();
    expect(screen.getByText("Customer GSTIN Unregistered")).toBeInTheDocument();
    expect(screen.getByText("Zero-rated export under LUT AD360326000123X.")).toBeInTheDocument();

    rerender(
      <MemoryRouter>
        <TaxAutomaticPanel wizardData={form({ billingConfig: { fixedPrice: { totalContractValue: "100000", effectiveFrom: "2027-04-15" } } })} />
      </MemoryRouter>
    );
    await waitFor(() => expect(screen.getByTestId("tax-headline")).toHaveTextContent("Export outside India · no valid LUT"));
    expect(screen.getByTestId("tax-rates")).toHaveTextContent("IGST 18% (refundable)");
    expect(screen.getByText("Export with IGST")).toBeInTheDocument();
    expect(screen.getByText(/Upload\/renew the LUT to export without IGST/)).toBeInTheDocument();
    expect(lastBody().documentDate).toBe("2027-04-15");
  });

  it("no approved tax profile or default registration: amber warning with links, not an error toast", async () => {
    api.post.mockImplementation(() => ok(preview(null)));
    const onStatusChange = vi.fn();
    renderPanel(form(), { onStatusChange });
    const warning = await screen.findByTestId("tax-setup-missing");
    expect(warning).toHaveTextContent(/Tax can't be determined yet: the customer has no approved tax profile, or the company has no approved default GST registration, for 28 Dec 2026\./);
    expect(within(warning).getByRole("link", { name: "Customer Tax Profiles" })).toHaveAttribute("href", "/account-receivable/tax/customer-profiles");
    expect(within(warning).getByRole("link", { name: "GST Configuration" })).toHaveAttribute("href", "/account-receivable/tax/gst-configuration");
    expect(showStatusToast).not.toHaveBeenCalled();
    expect(onStatusChange).toHaveBeenLastCalledWith("missing");
  });

  it("shows the backend's 400 message exactly", async () => {
    const msg = "SAC 998314 has no approved GST rate in force on 2026-12-28.";
    api.post.mockImplementation(() => fail(400, msg));
    const onStatusChange = vi.fn();
    renderPanel(form(), { onStatusChange });
    expect(await screen.findByTestId("tax-preview-rejected")).toHaveTextContent(msg);
    expect(onStatusChange).toHaveBeenLastCalledWith("rejected");
  });

  it("403: no permission", async () => {
    api.post.mockImplementation(() => fail(403, "Forbidden"));
    renderPanel(form());
    expect(await screen.findByText("You don't have permission to view the tax preview.")).toBeInTheDocument();
  });

  it("500 or network: unavailable, and Retry calls again", async () => {
    api.post.mockImplementationOnce(() => fail(500, "boom"));
    renderPanel(form());
    expect(await screen.findByText("Tax preview unavailable")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /retry/i }));
    expect(await screen.findByTestId("tax-headline")).toHaveTextContent("Same state");
    expect(previews()).toHaveLength(2);
  });

  it("T&M: rates only — percentages, no amounts", async () => {
    renderPanel(form({ billingConfig: { billingType: "TIME_MATERIAL", timeAndMaterial: { effectiveFrom: "2026-12-28" } } }));
    expect(await screen.findByTestId("tax-rates")).toHaveTextContent("CGST 9% + SGST 9%");
    expect(screen.getByTestId("tax-rates-only")).toHaveTextContent("rates only");
    expect(screen.queryByTestId("tax-amounts")).not.toBeInTheDocument();
    expect(lastBody().taxableAmount).toBe(100);
  });

  it("non-INR: INR equivalent column and the rate footnote", async () => {
    api.post.mockImplementation(() =>
      ok(
        preview(breakdown({ ...KARNATAKA, taxableAmount: 1000, igstAmount: 180, totalGst: 180, grandTotal: 1180 }), {
          conversion: {
            baseCurrency: "USD", targetCurrency: "INR", exchangeRate: 85.25, rateEffectiveDate: [2026, 12, 27],
            taxableAmountInr: 85250, cgstAmountInr: 0, sgstAmountInr: 0, igstAmountInr: 15345, cessAmountInr: 0, totalGstInr: 15345, grandTotalInr: 100595,
          },
        })
      )
    );
    renderPanel(form({ projectInfo: { projectBudgetCurrency: "USD" }, billingConfig: { fixedPrice: { totalContractValue: "1000", effectiveFrom: "2026-12-28" } } }));
    const table = await screen.findByTestId("tax-amounts");
    expect(within(table).getByText("INR equivalent")).toBeInTheDocument();
    expect(within(table).getByText("₹1,00,595.00")).toBeInTheDocument();
    expect(screen.getByText("Rate 85.25 as of 27 Dec 2026")).toBeInTheDocument();
    expect(lastBody().currencyCode).toBe("USD");
  });

  it("debounces changes into one call", async () => {
    const { rerender } = renderPanel(form({ controls: { sacCode: "998311" } }));
    for (const sac of ["998312", "998313", "998314"]) {
      rerender(
        <MemoryRouter>
          <TaxAutomaticPanel wizardData={form({ controls: { sacCode: sac } })} />
        </MemoryRouter>
      );
    }
    await screen.findByTestId("tax-headline");
    expect(previews()).toHaveLength(1);
    expect(lastBody().sacCode).toBe("998314");
  });

  it("cancels the call in flight, and a late older response never overwrites the newer one", async () => {
    const pending = [];
    api.post.mockImplementation((url, body, config) => new Promise((resolve) => pending.push({ body, config, resolve })));
    const { rerender } = renderPanel(form());
    await waitFor(() => expect(pending).toHaveLength(1));
    rerender(
      <MemoryRouter>
        <TaxAutomaticPanel wizardData={form({ controls: { sacCode: "998315" } })} />
      </MemoryRouter>
    );
    await waitFor(() => expect(pending).toHaveLength(2));
    expect(pending[0].config.signal.aborted).toBe(true);
    pending[1].resolve({ data: { success: true, data: preview(breakdown(KARNATAKA)) } });
    expect(await screen.findByTestId("tax-headline")).toHaveTextContent("Different state");
    // The superseded request answers late (an adapter that ignored the abort): it is dropped.
    pending[0].resolve({ data: { success: true, data: preview(breakdown()) } });
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.getByTestId("tax-headline")).toHaveTextContent("Different state");
  });

  it("keeps the last result visible, dimmed, while it refreshes", async () => {
    const { rerender, container } = renderPanel(form());
    await screen.findByTestId("tax-headline");
    rerender(
      <MemoryRouter>
        <TaxAutomaticPanel wizardData={form({ controls: { sacCode: "998315" } })} />
      </MemoryRouter>
    );
    expect(screen.getByTestId("tax-headline")).toBeInTheDocument();
    expect(container.querySelector(".opacity-50")).not.toBeNull();
    expect(screen.getByTestId("tax-automatic-panel")).toHaveAttribute("aria-busy", "true");
    await waitFor(() => expect(previews()).toHaveLength(2));
  });

  it("Recurring: waits for the backend schedule and sends the per-period amount", async () => {
    api.get.mockImplementation((url) =>
      url.includes("/billing-recurring/") ? ok([{ periodNumber: 1, billingAmount: 25000, isPartialPeriod: false, invoiceDate: [2027, 1, 31] }]) : ok([])
    );
    renderPanel(form({ billingConfig: { billingType: "RECURRING", recurring: { recurringConfigurationId: "r-1", recurringStartDate: "2027-01-01" } } }));
    await screen.findByTestId("tax-headline");
    expect(previews()).toHaveLength(1);
    expect(lastBody()).toMatchObject({ taxableAmount: 25000, documentDate: "2027-01-31" });
  });
});

describe("Billing Configuration screens", () => {
  it("Invoice Preferences step shows the panel; Tax Region is read-only and the SAC change re-calls the preview", async () => {
    const data = form();
    const { rerender } = render(
      <MemoryRouter>
        <BillingControlsStep value={data.controls} onChange={() => {}} wizardData={data} />
      </MemoryRouter>
    );
    expect(screen.getByTestId("tax-region-readonly")).toHaveTextContent("Telangana (default)");
    expect(await screen.findByTestId("tax-headline")).toHaveTextContent("Same state");
    rerender(
      <MemoryRouter>
        <BillingControlsStep value={{ ...data.controls, sacCode: "998315" }} onChange={() => {}} wizardData={data} />
      </MemoryRouter>
    );
    await waitFor(() => expect(previews()).toHaveLength(2));
    expect(lastBody().sacCode).toBe("998315");
    // No manual CGST/SGST/IGST choice anywhere.
    expect(screen.queryByRole("combobox", { name: /cgst|sgst|igst|treatment/i })).not.toBeInTheDocument();
  });

  it("review / view shows the panel and reports an incomplete setup to the wizard", async () => {
    api.post.mockImplementation(() => fail(400, "No SAC is selected for this supply: set a default SAC on the customer's tax profile or on the company GST registration."));
    const onTaxStatusChange = vi.fn();
    render(
      <MemoryRouter>
        <ReviewActivateStep wizardData={form({ controls: { sacCode: "" } })} onTaxStatusChange={onTaxStatusChange} />
      </MemoryRouter>
    );
    expect(await screen.findByTestId("tax-preview-rejected")).toHaveTextContent(/^No SAC is selected for this supply/);
    expect(onTaxStatusChange).toHaveBeenLastCalledWith("rejected");
    expect(lastBody()).not.toHaveProperty("sacCode");
  });
});

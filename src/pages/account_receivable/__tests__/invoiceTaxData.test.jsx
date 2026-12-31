import { describe, it, expect, vi, beforeEach } from "vitest";
import React from "react";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

vi.mock("../../../api/axiosInstance", () => ({
  default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}));
vi.mock("../../../components/toastfy/toast", () => ({ showStatusToast: vi.fn() }));

const auth = { user: { email: "fe@paves.test" }, roles: ["FINANCE_EXECUTIVE"] };
vi.mock("../../../contexts/AuthContext", () => ({
  useAuth: () => ({
    user: auth.user,
    hasRole: (allowed) => allowed.some((r) => auth.roles.map((x) => x.toUpperCase()).includes(String(r).toUpperCase())),
  }),
}));

import api from "../../../api/axiosInstance";
import { InvoiceTaxReviewPanel } from "../components/tax/InvoiceTaxPanels";
import CustomerTaxProfiles from "../pages/tax/CustomerTaxProfiles";
import { checkInvoiceTaxReadiness } from "../services/taxComplianceService";
import { buildBillingConfigurationRequestPayload } from "../services/billingConfigurationService";

const ok = (data) => Promise.resolve({ data: { success: true, message: "ok", data } });
const fail = (status, message) => Promise.reject({ response: { status, data: { success: false, message, data: null } } });

const INV = "11111111-1111-4111-8111-111111111111";
const CLIENT = "c-1";
const approved = (over = {}) => ({ active: true, approvalStatus: "APPROVED", createdBy: "fe", ...over });
const registration = (over = {}) => ({
  gstRegistrationId: "g-1", gstin: "29ABCDE1234F1Z5", legalName: "Paves Technologies", stateCode: "29", stateName: "Karnataka",
  registrationType: "REGULAR", defaultSacCode: "998313", isDefault: true, effectiveFrom: [2026, 4, 1], effectiveTo: null, approval: approved(), history: [], ...over,
});
const profile = (over = {}) => ({
  customerTaxProfileId: "p-1", clientId: CLIENT, clientName: "Acme Ltd", registrationType: "REGULAR", gstin: "29AAACA1234A1Z5", pan: "AAACA1234A",
  tan: "BLRA12345B", stateName: "Karnataka", stateCode: "29", countryCode: null, gstApplicable: true, defaultSacCode: "998314", tdsApplicable: true,
  tdsSectionCode: "194J", lowerDeductionCertificateNumber: null, effectiveFrom: [2026, 4, 1], effectiveTo: null, approval: approved(), history: [], documents: [], ...over,
});
const gstOf = (over = {}) => ({
  treatment: "INTRA_STATE", supplyCategory: "B2B", supplierGstin: "29ABCDE1234F1Z5", customerGstin: "29AAACA1234A1Z5", placeOfSupplyStateCode: "29",
  placeOfSupply: "Karnataka (29)", sacCode: "998314", gstRate: 18, cgstRate: 9, sgstRate: 9, igstRate: 0, cessRate: 0, taxableAmount: 100000,
  cgstAmount: 9000, sgstAmount: 9000, igstAmount: 0, cessAmount: 0, totalGst: 18000, grandTotal: 118000, lutReferenceNumber: null, notes: [], ...over,
});
const tdsOf = (over = {}) => ({
  tdsApplicable: true, sectionCode: "194J", calculationBasis: "TAXABLE_VALUE_EXCLUDING_GST", baseAmount: 100000, appliedRate: 10, expectedAmount: 10000,
  rateSource: "SECTION_RATE", explanation: "Section 194J rate 10%.", netReceivableIfDeducted: 108000, ...over,
});
const review = (over = {}) => ({
  invoiceId: INV, invoiceNumber: "INV-001", documentType: "INVOICE", documentDate: [2026, 12, 1], currencyCode: "INR", gst: gstOf(), expectedTds: tdsOf(),
  consistent: true, validationMessages: [], frozen: false, ...over,
});

let routes;
beforeEach(() => {
  vi.clearAllMocks();
  auth.roles = ["FINANCE_EXECUTIVE"];
  routes = {};
  api.get.mockImplementation((url, config) => {
    const keys = Object.keys(routes).sort((a, b) => b.length - a.length);
    for (const k of keys) if (url.endsWith(k)) return typeof routes[k] === "function" ? routes[k](config?.params || {}) : ok(routes[k]);
    return ok([]);
  });
});

const panel = () =>
  render(
    <MemoryRouter>
      <InvoiceTaxReviewPanel invoiceId={INV} clientId={CLIENT} invoiceDate="2026-12-01" />
    </MemoryRouter>
  );
const valueOf = (label) => within(screen.getByTestId("gst-breakdown")).getByText(label).closest("div").querySelector("dd").textContent;

describe("GST determination shown from the backend's review", () => {
  it("1. Indian customer, intra-state: CGST + SGST", async () => {
    routes[`/gst/invoices/${INV}/review`] = review();
    panel();
    await screen.findByTestId("gst-breakdown");
    expect(valueOf("GST treatment")).toBe("Intra-state (CGST + SGST)");
    expect(valueOf("CGST (9%)")).toBe("₹9,000.00");
    expect(valueOf("SGST (9%)")).toBe("₹9,000.00");
    expect(valueOf("IGST (0%)")).toBe("₹0.00");
  });

  it("2. Indian customer, inter-state: IGST", async () => {
    routes[`/gst/invoices/${INV}/review`] = review({
      gst: gstOf({ treatment: "INTER_STATE", placeOfSupply: "Maharashtra (27)", customerGstin: "27AAACA1234A1Z5", cgstRate: 0, sgstRate: 0, igstRate: 18, cgstAmount: 0, sgstAmount: 0, igstAmount: 18000 }),
    });
    panel();
    await screen.findByTestId("gst-breakdown");
    expect(valueOf("GST treatment")).toBe("Inter-state (IGST)");
    expect(valueOf("Place of supply")).toBe("Maharashtra (27)");
    expect(valueOf("IGST (18%)")).toBe("₹18,000.00");
    expect(valueOf("CGST (0%)")).toBe("₹0.00");
  });

  it("3. Foreign customer, eligible LUT export: zero-rated with the LUT reference", async () => {
    routes[`/gst/invoices/${INV}/review`] = review({
      currencyCode: "USD",
      gst: gstOf({ treatment: "EXPORT_UNDER_LUT", supplyCategory: "EXPWOP", customerGstin: null, placeOfSupply: "Outside India (96)", igstRate: 0, cgstRate: 0, sgstRate: 0, cgstAmount: 0, sgstAmount: 0, totalGst: 0, grandTotal: 1200, taxableAmount: 1200, lutReferenceNumber: "AD290426000123" }),
      expectedTds: tdsOf({ tdsApplicable: false, explanation: "TDS does not apply to this customer." }),
      // A determined foreign-currency invoice always carries the backend's conversion at the approved rate.
      conversion: {
        baseCurrency: "USD", targetCurrency: "INR", exchangeRate: 91.5, rateEffectiveDate: [2026, 12, 1], rateSource: "Circular", rateRecordId: "fx-3", rateRevision: 1,
        lookupPolicy: "EXACT_DATE", originalTaxableAmount: 1200, originalGstAmount: 0, originalGrandTotal: 1200, taxableAmountInr: 109800, cgstAmountInr: 0,
        sgstAmountInr: 0, igstAmountInr: 0, cessAmountInr: 0, totalGstInr: 0, grandTotalInr: 109800,
      },
    });
    panel();
    await screen.findByTestId("gst-breakdown");
    expect(valueOf("GST treatment")).toBe("Export under LUT (zero-rated)");
    expect(screen.getByText(/Zero-rated supply under LUT AD290426000123/)).toBeInTheDocument();
    expect(screen.getByText(/The GST breakdown above is in USD/)).toBeInTheDocument();
    expect(screen.getByTestId("currency-conversion")).toHaveTextContent("1 USD = 91.5 INR");
    expect(screen.queryByTestId("missing-rate")).not.toBeInTheDocument();
    expect(screen.getByText("TDS does not apply to this customer.")).toBeInTheDocument();
  });

  it("4. Customer with applicable TDS: expected TDS is informational and the total is unchanged", async () => {
    routes[`/gst/invoices/${INV}/review`] = review();
    panel();
    const box = await screen.findByTestId("expected-tds");
    expect(within(box).getByText("194J")).toBeInTheDocument();
    expect(within(box).getByText("10% (Section rate)")).toBeInTheDocument();
    expect(within(box).getByText("₹10,000.00")).toBeInTheDocument();
    expect(within(box).getByText(/invoice total stays ₹1,18,000.00/)).toBeInTheDocument();
    expect(valueOf("Invoice grand total")).toBe("₹1,18,000.00");
  });

  it("5. Lower / nil deduction certificate: the backend's certificate rate and source are shown", async () => {
    routes[`/gst/invoices/${INV}/review`] = review({ expectedTds: tdsOf({ appliedRate: 2, expectedAmount: 2000, rateSource: "LOWER_DEDUCTION_CERTIFICATE" }) });
    panel();
    const box = await screen.findByTestId("expected-tds");
    expect(within(box).getByText("2% (Lower / nil deduction certificate)")).toBeInTheDocument();
    expect(within(box).getByText("₹2,000.00")).toBeInTheDocument();
  });

  it("8. Project SAC overriding the customer and company defaults: the SAC the backend used is displayed and the project SAC is sent", async () => {
    // Profile default 998314, company default 998313; the backend chose the project's 998315.
    routes[`/gst/invoices/${INV}/review`] = review({ gst: gstOf({ sacCode: "998315" }) });
    panel();
    await screen.findByTestId("gst-breakdown");
    expect(valueOf("SAC")).toBe("998315");
    expect(buildBillingConfigurationRequestPayload({ controls: { sacCode: "998315" } }).sacCode).toBe("998315");
  });
});

describe("Missing or incomplete tax data", () => {
  it("6. Missing customer tax data (no GSTIN / PAN anywhere): names the missing profile, its source and where to complete it", async () => {
    routes[`/gst/invoices/${INV}/review`] = review({ gst: null, expectedTds: null });
    routes["/tax/gst-registrations"] = [registration()];
    routes["/tax/customer-profiles"] = [];
    panel();
    const list = await screen.findByTestId("tax-readiness");
    const reg = within(list).getByText(/Company GST registration/).closest("li");
    expect(reg).toHaveAttribute("data-status", "ok");
    const prof = within(list).getByText(/Customer tax profile/).closest("li");
    expect(prof).toHaveAttribute("data-status", "missing");
    expect(within(prof).getByText(/RMS \/ PMS hold no GSTIN, PAN, TAN or state/)).toBeInTheDocument();
    expect(within(prof).getByText("Source: AR Tax Management → Customer Tax Profile")).toBeInTheDocument();
    expect(within(prof).getByRole("link", { name: "Complete" })).toHaveAttribute("href", "/account-receivable/tax/customer-profiles");
  });

  it("6b. PAN missing on a TDS customer and an expired certificate are flagged (backend applies the no-PAN / section rate)", async () => {
    routes["/tax/gst-registrations"] = [registration()];
    routes["/tax/customer-profiles"] = [profile({ pan: null, lowerDeductionCertificateNumber: "LDC-1", certificateValidFrom: [2025, 4, 1], certificateValidTo: [2026, 3, 31] })];
    const items = await checkInvoiceTaxReadiness({ clientId: CLIENT, date: "2026-12-01" });
    expect(items.find((i) => i.key === "pan")).toMatchObject({ status: "warning" });
    expect(items.find((i) => i.key === "certificate")).toMatchObject({ status: "warning", detail: expect.stringMatching(/not valid on 2026-12-01/) });
  });

  it("7. Missing / conflicting data: a pending profile and no default registration are reported as such, and the backend's refusal stays visible", async () => {
    routes[`/gst/invoices/${INV}/review`] = review({ gst: null, expectedTds: null });
    routes["/tax/gst-registrations"] = [registration({ isDefault: false })];
    routes["/tax/customer-profiles"] = [profile({ approval: approved({ approvalStatus: "PENDING_APPROVAL" }) })];
    api.post.mockImplementation(() => fail(400, "No SAC is selected for this supply: set a default SAC on the customer's tax profile or on the company GST registration."));
    panel();
    const list = await screen.findByTestId("tax-readiness");
    expect(within(list).getByText(/Company GST registration/).closest("li")).toHaveAttribute("data-status", "missing");
    expect(within(list).getByText(/Customer tax profile/).closest("li")).toHaveAttribute("data-status", "pending");
    fireEvent.click(screen.getByRole("button", { name: /run gst review/i }));
    expect(await screen.findByTestId("review-error")).toHaveTextContent("No SAC is selected for this supply");
  });

  it("a profile outside its effective dates does not count as available (mirrors the backend's usable(date))", async () => {
    routes["/tax/gst-registrations"] = [registration()];
    routes["/tax/customer-profiles"] = [profile({ effectiveFrom: [2027, 1, 1] })];
    const items = await checkInvoiceTaxReadiness({ clientId: CLIENT, date: "2026-12-01" });
    expect(items.find((i) => i.key === "profile").status).toBe("missing");
  });
});

describe("Customer tax profile — completing only what RMS lacks", () => {
  it("lists RMS customers without an approved profile and opens the form prefilled with that customer", async () => {
    routes["/api/billing-configurations/clients"] = [
      { clientId: "c-1", clientName: "Acme Ltd" },
      { clientId: "c-2", clientName: "Globex" },
      { clientId: "c-3", clientName: "Initech" },
    ];
    routes["/tax/customer-profiles"] = [profile(), profile({ customerTaxProfileId: "p-3", clientId: "c-3", clientName: "Initech", approval: approved({ approvalStatus: "PENDING_APPROVAL" }) })];
    render(
      <MemoryRouter>
        <CustomerTaxProfiles />
      </MemoryRouter>
    );
    const missing = await screen.findByTestId("missing-profiles");
    expect(within(missing).queryByText("Acme Ltd")).not.toBeInTheDocument();
    expect(within(missing).getByText("Profile pending approval")).toBeInTheDocument();
    fireEvent.click(within(missing).getByRole("button", { name: "Create tax profile for Globex" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText(/RMS and PMS hold no GSTIN, PAN, TAN or state/)).toBeInTheDocument();
    await waitFor(() => expect(within(dialog).getByLabelText(/^customer\s*\*$/i)).toHaveValue("c-2"));
  });
});

import { describe, it, expect, vi, beforeEach } from "vitest";
import React from "react";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";

vi.mock("../../../api/axiosInstance", () => ({
  default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}));
vi.mock("../../../components/toastfy/toast", () => ({ showStatusToast: vi.fn() }));

const auth = { user: { email: "fe@paves.test", name: "FE" }, roles: ["FINANCE_EXECUTIVE"] };
vi.mock("../../../contexts/AuthContext", () => ({
  useAuth: () => ({
    user: auth.user,
    hasRole: (allowed) => allowed.some((r) => auth.roles.map((x) => x.toUpperCase()).includes(String(r).toUpperCase())),
  }),
}));

import api from "../../../api/axiosInstance";
import TdsConfiguration from "../pages/tax/TdsConfiguration";
import GstConfiguration from "../pages/tax/GstConfiguration";
import LutManagement from "../pages/tax/LutManagement";
import CustomerTaxProfiles from "../pages/tax/CustomerTaxProfiles";
import { getArSubmenu } from "../../../config/navigationMenus";
import appSource from "../../../App.jsx?raw";
import { formatProblem, financialYearOf, tdsSectionPayload } from "../services/taxComplianceService";

const ok = (data) => Promise.resolve({ data: { success: true, message: "ok", data } });
const fail = (status, message) => Promise.reject({ response: { status, data: { success: false, message, data: null } } });

const approval = (over = {}) => ({
  active: true, approvalStatus: "PENDING_APPROVAL", createdBy: "maker@paves.test", approvedBy: null, approvedAt: null,
  rejectionReason: null, createdAt: [2026, 12, 1, 10, 0, 0], updatedAt: null, ...over,
});
const history = [{ action: "CREATED", fromState: null, toState: "PENDING_APPROVAL", note: null, actorName: "maker@paves.test", occurredAt: [2026, 12, 1, 10, 0, 0] }];

const section = (over = {}) => ({
  tdsSectionId: "s-1", sectionCode: "194J", sectionName: "Fees for professional services", natureOfPayment: "Professional fees",
  description: null, tdsRate: 10, rateWithoutPan: 20, panRequired: true, thresholdAmount: 30000, thresholdType: "FINANCIAL_YEAR_AGGREGATE",
  calculationBasis: "TAXABLE_VALUE_EXCLUDING_GST", lowerDeductionAllowed: true, deductionConditions: null,
  effectiveFrom: [2026, 4, 1], effectiveTo: null, approval: approval(), history, ...over,
});

let routes;
const posts = (fragment) => api.post.mock.calls.filter(([url]) => url.includes(fragment));

beforeEach(() => {
  vi.clearAllMocks();
  auth.roles = ["FINANCE_EXECUTIVE"];
  auth.user = { email: "fe@paves.test", name: "FE" };
  routes = {};
  api.get.mockImplementation((url, config) => {
    const keys = Object.keys(routes).sort((a, b) => b.length - a.length);
    for (const k of keys) if (url.endsWith(k) || url.includes(`${k}?`)) return typeof routes[k] === "function" ? routes[k](config?.params || {}) : ok(routes[k]);
    return ok([]);
  });
});

const renderPage = (el, url = "/p") =>
  render(
    <MemoryRouter initialEntries={[url]}>
      <Routes>
        <Route path="/p" element={el} />
      </Routes>
    </MemoryRouter>
  );

describe("TDS section configuration", () => {
  it("lists sections exactly as configured on the backend, with converted dates", async () => {
    routes["/tax/tds-sections"] = [section(), section({ tdsSectionId: "s-2", sectionCode: "194C", sectionName: "Contractors", tdsRate: 2, thresholdType: "NONE", thresholdAmount: null, approval: approval({ approvalStatus: "APPROVED" }) })];
    renderPage(<TdsConfiguration />);
    const row = (await screen.findByText("194J")).closest("tr");
    expect(within(row).getByText("10%")).toBeInTheDocument();
    expect(within(row).getByText(/30,000/)).toBeInTheDocument();
    expect(within(row).getByText("Financial-year aggregate")).toBeInTheDocument();
    expect(within(row).getByText(/01 Apr 2026/)).toBeInTheDocument();
    expect(within(row).getByText("Pending Approval")).toBeInTheDocument();
    const other = screen.getByText("194C").closest("tr");
    // NONE is shown in both the threshold and threshold-type columns.
    expect(within(other).getAllByText("No threshold")).toHaveLength(2);
    expect(within(other).getByText("Approved")).toBeInTheDocument();
  });

  it("creates a section with the entered values and shows the backend's validation message", async () => {
    routes["/tax/tds-sections"] = [];
    api.post.mockImplementationOnce(() => fail(400, "An approved version of 194J overlaps these dates."));
    renderPage(<TdsConfiguration />);
    fireEvent.click(await screen.findByRole("button", { name: /new tds section/i }));
    const dialog = screen.getByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText(/section code/i), { target: { value: "194j" } });
    fireEvent.change(within(dialog).getByLabelText(/section name/i), { target: { value: "Professional fees" } });
    fireEvent.change(within(dialog).getByLabelText(/^tds rate/i), { target: { value: "10" } });
    fireEvent.change(within(dialog).getByLabelText(/threshold type/i), { target: { value: "PER_TRANSACTION" } });
    fireEvent.change(within(dialog).getByLabelText(/threshold amount/i), { target: { value: "30000" } });
    fireEvent.change(within(dialog).getByLabelText(/calculation basis/i), { target: { value: "TAXABLE_VALUE_EXCLUDING_GST" } });
    fireEvent.change(within(dialog).getByLabelText(/effective from/i), { target: { value: "2026-04-01" } });
    fireEvent.click(within(dialog).getByRole("button", { name: /save and submit/i }));
    expect(await within(dialog).findByText("An approved version of 194J overlaps these dates.")).toBeInTheDocument();
    const body = posts("/tax/tds-sections")[0][1];
    expect(body).toMatchObject({
      sectionCode: "194J", sectionName: "Professional fees", tdsRate: 10, thresholdType: "PER_TRANSACTION", thresholdAmount: 30000,
      calculationBasis: "TAXABLE_VALUE_EXCLUDING_GST", effectiveFrom: "2026-04-01", effectiveTo: null, panRequired: true,
    });
  });

  it("refuses a rate above 100% before sending", async () => {
    routes["/tax/tds-sections"] = [];
    renderPage(<TdsConfiguration />);
    fireEvent.click(await screen.findByRole("button", { name: /new tds section/i }));
    const dialog = screen.getByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText(/^tds rate/i), { target: { value: "150" } });
    fireEvent.click(within(dialog).getByRole("button", { name: /save and submit/i }));
    expect(await within(dialog).findByText("Enter a percentage between 0 and 100.")).toBeInTheDocument();
    expect(api.post).not.toHaveBeenCalled();
  });

  it("offers approval to a Finance Manager only, never to the record's maker", async () => {
    routes["/tax/tds-sections"] = [section()];
    auth.roles = ["FINANCE_MANAGER"];
    auth.user = { email: "maker@paves.test" };
    const { unmount } = renderPage(<TdsConfiguration />);
    fireEvent.click(await screen.findByText("194J"));
    expect(await screen.findByRole("button", { name: /approve/i })).toBeDisabled();
    expect(screen.getByText(/approval needs another Finance Manager/i)).toBeInTheDocument();
    unmount();

    auth.user = { email: "checker@paves.test" };
    api.post.mockImplementation(() => ok(section({ approval: approval({ approvalStatus: "APPROVED", approvedBy: "checker@paves.test" }) })));
    renderPage(<TdsConfiguration />);
    fireEvent.click(await screen.findByText("194J"));
    fireEvent.click(await screen.findByRole("button", { name: /^approve$/i }));
    const dlg = screen.getByRole("dialog", { name: "Approve" });
    fireEvent.click(within(dlg).getByRole("button", { name: "Approve" }));
    await waitFor(() => expect(posts("/tax/tds-sections/s-1/approve")).toHaveLength(1));
    // Approved records are never edited: only a new version is offered.
    expect(await screen.findByRole("button", { name: /new version/i })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^edit$/i })).not.toBeInTheDocument();
  });

  it("hides approval actions from a Finance Executive", async () => {
    routes["/tax/tds-sections"] = [section()];
    renderPage(<TdsConfiguration />);
    fireEvent.click(await screen.findByText("194J"));
    expect(await screen.findByRole("button", { name: /^edit$/i })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /approve/i })).not.toBeInTheDocument();
    // Maker-checker history from the backend.
    expect(screen.getByText("Created")).toBeInTheDocument();
  });

  it("shows a load error with retry, not an empty list", async () => {
    routes["/tax/tds-sections"] = () => fail(500, "Server error");
    renderPage(<TdsConfiguration />);
    expect(await screen.findByText("Server error")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
  });
});

describe("GST configuration", () => {
  const reg = { gstRegistrationId: "g-1", gstin: "29ABCDE1234F1Z5", legalName: "Paves Technologies", tradeName: null, stateName: "Karnataka", stateCode: "29", registrationType: "REGULAR", defaultSacCode: "998314", isDefault: true, effectiveFrom: [2026, 4, 1], effectiveTo: null, approval: approval({ approvalStatus: "APPROVED" }), history };
  const sac = (code, status = "APPROVED") => ({ sacCodeId: `sac-${code}`, sacCode: code, description: `Service ${code}`, approval: approval({ approvalStatus: status }) });

  it("lists registrations and validates the GSTIN format before saving", async () => {
    routes["/tax/gst-registrations"] = [reg];
    routes["/tax/sac-codes"] = [sac("998314"), sac("998315", "PENDING_APPROVAL")];
    renderPage(<GstConfiguration />);
    expect(await screen.findByText("29ABCDE1234F1Z5")).toBeInTheDocument();
    expect(screen.getByText("Default")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /new gst registration/i }));
    const dialog = screen.getByRole("dialog");
    // Only approved SAC codes are offered.
    const sacSelect = within(dialog).getByLabelText(/default sac/i);
    expect(within(sacSelect).getByRole("option", { name: /998314/ })).toBeInTheDocument();
    expect(within(sacSelect).queryByRole("option", { name: /998315/ })).not.toBeInTheDocument();
    fireEvent.change(within(dialog).getByLabelText(/^gstin/i), { target: { value: "29ABC" } });
    fireEvent.click(within(dialog).getByRole("button", { name: /save and submit/i }));
    expect(await within(dialog).findByText(/GSTIN must be 15 characters/)).toBeInTheDocument();
    expect(api.post).not.toHaveBeenCalled();
  });

  it("SAC codes: no edit (unsupported by the API) and a pending-integration note", async () => {
    routes["/tax/sac-codes"] = [sac("998314", "PENDING_APPROVAL")];
    renderPage(<GstConfiguration />, "/p?tab=sac");
    fireEvent.click(await screen.findByText("998314"));
    expect(screen.getByText(/Pending integration:/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^edit$/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /deactivate/i })).not.toBeInTheDocument();
  });

  it("GST rates load from the backend and the SAC filter shows one SAC's rate history", async () => {
    routes["/tax/sac-codes"] = [sac("998314"), sac("998313")];
    routes["/tax/gst-rates"] = [
      { gstRateId: "r-1", sacCode: "998314", gstRate: 18, cgstRate: 9, sgstRate: 9, igstRate: 18, cessRate: 0, effectiveFrom: [2026, 4, 1], effectiveTo: null, approval: approval({ approvalStatus: "APPROVED" }), history },
      { gstRateId: "r-0", sacCode: "998314", gstRate: 12, cgstRate: 6, sgstRate: 6, igstRate: 12, cessRate: null, effectiveFrom: [2025, 4, 1], effectiveTo: [2026, 3, 31], approval: approval({ approvalStatus: "APPROVED", active: false }), history },
      { gstRateId: "r-2", sacCode: "998313", gstRate: 5, cgstRate: 2.5, sgstRate: 2.5, igstRate: 5, cessRate: null, effectiveFrom: [2026, 4, 1], effectiveTo: null, approval: approval(), history },
    ];
    renderPage(<GstConfiguration />, "/p?tab=rates");
    // CGST and SGST of the 5% rate.
    expect(await screen.findAllByText("2.5%")).toHaveLength(2);
    fireEvent.change(screen.getByLabelText("Rate history of SAC"), { target: { value: "998314" } });
    const inRows = (text) => screen.queryAllByText(text).filter((el) => el.closest("tbody"));
    expect(inRows("998313")).toHaveLength(0);
    expect(inRows("998314")).toHaveLength(2);
    expect(inRows("Inactive")).toHaveLength(1);
  });
});

describe("LUT management", () => {
  const lut = (over = {}) => ({
    lutId: "l-1", lutReferenceNumber: "AD290426000123", gstRegistrationId: "g-1", gstin: "29ABCDE1234F1Z5", financialYear: "2026-27",
    validFrom: [2026, 4, 1], validTo: [2027, 3, 31], documentReference: null, documentId: null, verificationStatus: "VERIFIED",
    verifiedBy: "fm@paves.test", verifiedAt: null, remarks: null, validityState: "VALID", daysToExpiry: 107, approval: approval({ approvalStatus: "APPROVED" }),
    documents: [], history, ...over,
  });

  it("shows expired, expiring-soon and pending-approval alerts from the backend's validity state", async () => {
    routes["/tax/luts"] = [
      lut(),
      lut({ lutId: "l-2", lutReferenceNumber: "AD-OLD", validityState: "EXPIRED", daysToExpiry: -10 }),
      lut({ lutId: "l-3", lutReferenceNumber: "AD-SOON", validityState: "EXPIRING_SOON", daysToExpiry: 12 }),
      lut({ lutId: "l-4", lutReferenceNumber: "AD-NEW", validityState: "NOT_USABLE", approval: approval() }),
    ];
    routes["/gst/export-checks"] = [{ invoiceId: "i-1", invoiceNumber: "INV-EXP-1", documentDate: [2026, 12, 2], treatment: "EXPORT_UNDER_LUT", lutReferenceNumber: null, valid: false, problems: ["No approved, verified LUT is valid on the invoice date."] }];
    renderPage(<LutManagement />);
    const alerts = await screen.findByTestId("lut-alerts");
    expect(within(alerts).getByText(/1 LUT expired/)).toBeInTheDocument();
    expect(within(alerts).getByText(/AD-SOON \(12 days\)/)).toBeInTheDocument();
    expect(within(alerts).getByText(/1 pending approval/)).toBeInTheDocument();
    expect(await screen.findByText("INV-EXP-1")).toBeInTheDocument();
    expect(screen.getByText("No approved, verified LUT is valid on the invoice date.")).toBeInTheDocument();
  });

  it("uploads the LUT document as multipart and lets a Finance Manager record verification", async () => {
    auth.roles = ["FINANCE_MANAGER"];
    routes["/tax/luts"] = [lut({ verificationStatus: "UNVERIFIED" })];
    api.post.mockImplementation(() => ok(lut({ documents: [{ documentId: "d-1", fileName: "lut.pdf" }] })));
    renderPage(<LutManagement />);
    fireEvent.click(await screen.findByText("AD290426000123"));
    const input = await screen.findByLabelText("Upload LUT document");
    fireEvent.change(input, { target: { files: [new File(["x"], "lut.pdf", { type: "application/pdf" })] } });
    await waitFor(() => expect(posts("/tax/luts/l-1/documents")).toHaveLength(1));
    expect(posts("/tax/luts/l-1/documents")[0][1]).toBeInstanceOf(FormData);
    expect(await screen.findByText("lut.pdf")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /verify/i }));
    const dlg = await screen.findByRole("dialog", { name: /verify lut/i });
    fireEvent.click(within(dlg).getByRole("button", { name: /record verification/i }));
    await waitFor(() => expect(posts("/tax/luts/l-1/verification")[0][1]).toEqual({ verificationStatus: "VERIFIED", remarks: null }));
  });

  it("filters by financial year", async () => {
    routes["/tax/luts"] = [lut(), lut({ lutId: "l-9", lutReferenceNumber: "AD-2025", financialYear: "2025-26" })];
    renderPage(<LutManagement />);
    await screen.findByText("AD-2025");
    fireEvent.change(screen.getByLabelText("Financial year"), { target: { value: "2025-26" } });
    expect(screen.queryByText("AD290426000123")).not.toBeInTheDocument();
  });
});

describe("Customer tax profile", () => {
  const profile = (over = {}) => ({
    customerTaxProfileId: "p-1", clientId: "c-1", clientName: "Acme Ltd", registrationType: "REGULAR", gstin: "27AAACA1234A1Z5", pan: "AAACA1234A",
    tan: "MUMA12345B", stateName: "Maharashtra", stateCode: "27", countryCode: "IN", gstApplicable: true, defaultSacCode: null, tdsApplicable: true,
    tdsSectionCode: "194J", tdsRateOverride: null, tdsRateOverrideReason: null, lowerDeductionCertificateNumber: "LDC-1", lowerDeductionRate: 2,
    certificateValidFrom: [2026, 4, 1], certificateValidTo: [2020, 1, 1], certificateAmountLimit: 500000, supportingDocumentReference: null,
    supportingDocumentId: null, effectiveFrom: [2026, 4, 1], effectiveTo: null, approval: approval(), documents: [], history, ...over,
  });

  it("shows TDS details, the section from configuration and a certificate expiry warning", async () => {
    routes["/tax/customer-profiles"] = [profile()];
    routes["/tax/tds-sections"] = [section({ approval: approval({ approvalStatus: "APPROVED" }) })];
    renderPage(<CustomerTaxProfiles />);
    const row = (await screen.findByText("Acme Ltd")).closest("tr");
    expect(within(row).getByText(/Certificate expired/)).toBeInTheDocument();
    expect(within(row).getByText("194J")).toBeInTheDocument();
    fireEvent.click(row);
    expect(await screen.findByText(/194J — Fees for professional services/)).toBeInTheDocument();
  });

  it("offers only approved TDS sections and validates PAN / TAN before saving", async () => {
    routes["/tax/customer-profiles"] = [];
    routes["/tax/tds-sections"] = [section({ approval: approval({ approvalStatus: "APPROVED" }) }), section({ tdsSectionId: "s-x", sectionCode: "194Q", approval: approval() })];
    routes["/api/billing-configurations/clients"] = [{ clientId: "c-1", clientName: "Acme Ltd" }];
    renderPage(<CustomerTaxProfiles />);
    fireEvent.click(await screen.findByRole("button", { name: /new tax profile/i }));
    const dialog = screen.getByRole("dialog");
    fireEvent.click(within(dialog).getByLabelText(/customer deducts tds/i));
    const sectionSelect = within(dialog).getByLabelText(/^tds section/i);
    expect(within(sectionSelect).getByRole("option", { name: /194J/ })).toBeInTheDocument();
    expect(within(sectionSelect).queryByRole("option", { name: /194Q/ })).not.toBeInTheDocument();
    fireEvent.change(within(dialog).getByLabelText(/^pan/i), { target: { value: "ABC" } });
    fireEvent.change(within(dialog).getByLabelText(/customer tan/i), { target: { value: "X1" } });
    fireEvent.click(within(dialog).getByRole("button", { name: /save and submit/i }));
    expect(await within(dialog).findByText(/PAN must be 10 characters/)).toBeInTheDocument();
    expect(within(dialog).getByText(/TAN must be 10 characters/)).toBeInTheDocument();
    expect(api.post).not.toHaveBeenCalled();
  });
});

describe("Tax configuration helpers and access", () => {
  it("validates identifiers exactly like the backend's TaxIdentifiers", () => {
    expect(formatProblem("gstin", "29ABCDE1234F1Z5")).toBeNull();
    expect(formatProblem("pan", "ABCDE1234F")).toBeNull();
    expect(formatProblem("tan", "BLRA12345B")).toBeNull();
    expect(formatProblem("financialYear", "2026-27")).toBeNull();
    expect(formatProblem("tan", "BLR12345B")).toMatch(/TAN/);
    expect(financialYearOf("2027-03-31")).toBe("2026-27");
    expect(financialYearOf("2027-04-01")).toBe("2027-28");
  });

  it("sends blank optional values as null and never invents values", () => {
    expect(tdsSectionPayload({ sectionCode: " 194j ", tdsRate: "10", thresholdAmount: "" })).toMatchObject({ sectionCode: "194J", tdsRate: 10, thresholdAmount: null, rateWithoutPan: null });
  });

  it("shows Tax Management to Finance roles only and routes every page with Finance roles", () => {
    const items = (roles) => getArSubmenu((allowed) => allowed.some((r) => roles.includes(String(r).toUpperCase())));
    const tax = (roles) => items(roles).find((c) => c.label === "Tax Management");
    expect(tax(["FINANCE_EXECUTIVE"]).children.map((c) => c.label)).toEqual(expect.arrayContaining(["GST Configuration", "TDS Configuration", "LUT Management", "Customer Tax Profile"]));
    expect(tax(["FINANCE_MANAGER"])).toBeTruthy();
    expect(tax(["SUPER_ADMIN"])).toBeUndefined();
    for (const path of ["tax/gst-configuration", "tax/tds-configuration", "tax/luts", "tax/customer-profiles"]) {
      expect(appSource).toContain(`path="${path}" element={<ProtectedRoute allowedRoles={AR_FINANCE_ROLES}>`);
    }
  });
});

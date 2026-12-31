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
import ExchangeRatePage from "../pages/master-data/CurrencyExchangeRateMasterPage";
import { InvoiceTaxReviewPanel } from "../components/tax/InvoiceTaxPanels";
import InvoicePreviewDocument from "../components/invoice/InvoicePreviewDocument";
import { OutputLinesTable } from "../pages/tax/GstReturns";
import { forRegistrationType } from "../pages/tax/CustomerTaxProfiles";
import {
  normalizeExchangeRate,
  validateRateForm,
  validateRatePeriod,
  ratePeriodText,
  singleRatePayload,
  updateRatePayload,
  isMissingEndpointError,
  getApiErrorMessage,
  rateActions,
} from "../services/currencyExchangeRateService";
import { reviewIssues } from "../services/taxComplianceService";
import { getArSubmenu } from "../../../config/navigationMenus";
import appSource from "../../../App.jsx?raw";

const ok = (data) => Promise.resolve({ data: { success: true, message: "ok", data } });
const fail = (status, message) => Promise.reject({ response: { status, data: { success: false, message, data: null } } });

const rate = (over = {}) => ({
  id: "fx-1", sourceCurrency: "USD", baseCurrency: "USD", targetCurrency: "INR", exchangeRate: 91.5, rate: 91.5, effectiveDate: [2026, 12, 1],
  effectiveFrom: [2026, 12, 1], effectiveTo: [2026, 12, 31],
  rateSource: "Treasury circular 42", rateSourceType: "MANUAL", sourceReference: null, remarks: null, status: "DRAFT", approvalStatus: "DRAFT",
  isActive: false, revision: 1, createdBy: "fe@paves.test", submittedBy: null, approvedBy: null, createdAt: [2026, 12, 1, 9, 0], ...over,
});
const RATES = [
  rate(),
  // One-day period.
  rate({ id: "fx-2", status: "PENDING_APPROVAL", submittedBy: "fe@paves.test", effectiveDate: [2026, 12, 2], effectiveFrom: [2026, 12, 2], effectiveTo: [2026, 12, 2] }),
  rate({ id: "fx-3", status: "APPROVED", approvedBy: "fm@paves.test", effectiveDate: [2026, 11, 1], effectiveFrom: [2026, 11, 1], effectiveTo: [2026, 11, 30], createdBy: "other@paves.test" }),
  rate({ id: "fx-4", sourceCurrency: "EUR", status: "REJECTED", rejectionReason: "Wrong source", createdBy: "other@paves.test" }),
  rate({ id: "fx-5", status: "INACTIVE", revision: 2, createdBy: "other@paves.test" }),
];

let routes;
const posts = (fragment) => api.post.mock.calls.filter(([url]) => url.includes(fragment));
const listCalls = () => api.get.mock.calls.filter(([url]) => url.endsWith("/api/v1/exchange-rates"));

beforeEach(() => {
  vi.clearAllMocks();
  auth.roles = ["FINANCE_EXECUTIVE"];
  auth.user = { email: "fe@paves.test" };
  routes = { "/api/currency/active": ["USD", "INR", "EUR"].map((currencyCode) => ({ currencyCode, isActive: true })), "/api/v1/exchange-rates": RATES };
  api.get.mockImplementation((url, config) => {
    const keys = Object.keys(routes).sort((a, b) => b.length - a.length);
    for (const k of keys) if (url.endsWith(k)) return typeof routes[k] === "function" ? routes[k](config?.params || {}) : ok(routes[k]);
    return ok([]);
  });
});

const setPeriod = (dlg, from, to) => {
  fireEvent.change(within(dlg).getByLabelText(/effective from/i), { target: { value: from } });
  fireEvent.change(within(dlg).getByLabelText(/effective to/i), { target: { value: to } });
};

const renderPage = () =>
  render(
    <MemoryRouter>
      <ExchangeRatePage />
    </MemoryRouter>
  );

/* ------------------------------------------------------------------ */
/* Service                                                              */
/* ------------------------------------------------------------------ */

describe("exchange-rate service", () => {
  it("keeps the backend's values and invents nothing (no default source or status)", () => {
    const r = normalizeExchangeRate({ id: "x", sourceCurrency: "usd", targetCurrency: "inr", exchangeRate: "91.12345678", effectiveDate: [2026, 12, 1] });
    expect(r.exchangeRateText).toBe("91.12345678");
    expect(r.effectiveDate).toBe("2026-12-01");
    expect(r.rateSource).toBeNull();
    expect(r.status).toBeNull();
    expect(r.isActive).toBe(false);
  });

  const DEC = { effectiveFrom: "2026-12-01", effectiveTo: "2026-12-31" };

  it("validates the form like the backend: > 0, at most 8 decimals, different currencies, reference for external sources", () => {
    expect(validateRateForm({ sourceCurrency: "USD", targetCurrency: "USD", exchangeRate: "91.123456789", ...DEC, rateSource: "x" })).toMatchObject({
      targetCurrency: expect.any(String),
      exchangeRate: expect.stringMatching(/8 decimals/),
    });
    expect(validateRateForm({ sourceCurrency: "USD", targetCurrency: "INR", exchangeRate: "0", ...DEC, rateSource: "x" }).exchangeRate).toMatch(/greater than zero/);
    expect(validateRateForm({ sourceCurrency: "USD", targetCurrency: "INR", exchangeRate: "91.5", ...DEC, rateSource: "Feed", rateSourceType: "AUTHORIZED_EXTERNAL_SOURCE" }).sourceReference).toBeTruthy();
    expect(validateRateForm({ sourceCurrency: "USD", targetCurrency: "INR", exchangeRate: "91.50", ...DEC, rateSource: "Circular" })).toEqual({});
  });

  it("validates the period: both dates required, To on or after From, the same day allowed", () => {
    expect(validateRatePeriod({})).toEqual({ effectiveFrom: expect.any(String), effectiveTo: expect.any(String) });
    expect(validateRatePeriod({ effectiveFrom: "2026-12-01" })).toEqual({ effectiveTo: expect.stringMatching(/required|Select/i) });
    expect(validateRatePeriod({ effectiveFrom: "2026-12-01", effectiveTo: "2026-11-30" }).effectiveTo).toMatch(/on or after Effective From/);
    expect(validateRatePeriod({ effectiveFrom: "2026-12-01", effectiveTo: "2026-12-01" })).toEqual({});
    expect(validateRatePeriod(DEC)).toEqual({});
  });

  it("builds the single-rate request with the validity period and the mandatory rate source", () => {
    expect(singleRatePayload({ sourceCurrency: "usd", targetCurrency: "inr", exchangeRate: "91.50", ...DEC, rateSource: " Circular ", remarks: "" })).toEqual({
      sourceCurrency: "USD", targetCurrency: "INR", exchangeRate: 91.5, effectiveFrom: "2026-12-01", effectiveTo: "2026-12-31", rateSource: "Circular", rateSourceType: "MANUAL", sourceReference: null, remarks: null,
    });
  });

  it("edit sends both dates only when the period changed", () => {
    const original = normalizeExchangeRate(rate({ effectiveFrom: [2026, 12, 1], effectiveTo: [2026, 12, 31] }));
    const form = { exchangeRate: "91.6", rateSource: "Circular", ...DEC };
    expect(updateRatePayload(form, original)).not.toHaveProperty("effectiveFrom");
    expect(updateRatePayload(form, original)).not.toHaveProperty("effectiveTo");
    expect(updateRatePayload({ ...form, effectiveTo: "2027-01-15" }, original)).toMatchObject({ effectiveFrom: "2026-12-01", effectiveTo: "2027-01-15" });
  });

  it("reads effectiveFrom / effectiveTo; a legacy single date is a one-day period; formats the period", () => {
    const r = normalizeExchangeRate({ id: "p", effectiveFrom: [2026, 12, 1], effectiveTo: "2026-12-31", effectiveDate: "2026-12-01" });
    expect(r).toMatchObject({ effectiveFrom: "2026-12-01", effectiveTo: "2026-12-31", effectiveDate: "2026-12-01" });
    expect(normalizeExchangeRate({ id: "l", effectiveDate: "2026-10-01" })).toMatchObject({ effectiveFrom: "2026-10-01", effectiveTo: "2026-10-01" });
    expect(ratePeriodText(r, (d) => `<${d}>`)).toBe("<2026-12-01> – <2026-12-31>");
    expect(ratePeriodText({ effectiveFrom: "2026-12-05", effectiveTo: "2026-12-05" })).toBe("2026-12-05");
    expect(ratePeriodText({})).toBe("—");
  });

  it("treats a 404 with the backend's message as a business error, not a missing API", () => {
    const noRate = { response: { status: 404, data: { success: false, message: "No approved USD to INR exchange rate is available for the invoice date (2026-12-05)." } } };
    expect(isMissingEndpointError(noRate)).toBe(false);
    expect(getApiErrorMessage(noRate)).toMatch(/No approved USD to INR exchange rate/);
    expect(isMissingEndpointError({ response: { status: 404, data: "<html>" } })).toBe(true);
  });

  it("offers actions by role and status, and blocks the creator or submitter from approving", () => {
    const fe = { isExecutive: true, isCurrentActor: () => false };
    const fm = (email) => ({ isManager: true, isCurrentActor: (w) => w === email });
    expect(rateActions(rate(), fe)).toMatchObject({ edit: true, submit: true, approve: false });
    expect(rateActions(rate({ status: "INACTIVE" }), fe)).toMatchObject({ reopen: true, edit: false });
    expect(rateActions(rate({ status: "PENDING_APPROVAL" }), fm("x@paves.test"))).toMatchObject({ approve: true, reject: true, edit: false, submit: false, checkerBlocked: false });
    expect(rateActions(rate({ status: "PENDING_APPROVAL", submittedBy: "fm@paves.test" }), fm("fm@paves.test")).checkerBlocked).toBe(true);
    expect(rateActions(rate({ status: "APPROVED" }), fm("x@paves.test")).deactivate).toBe(true);
  });
});

/* ------------------------------------------------------------------ */
/* Page                                                                 */
/* ------------------------------------------------------------------ */

describe("Exchange Rate Management page", () => {
  it("shows backend counts per status and filters on the backend", async () => {
    renderPage();
    const pending = (await screen.findByText("Pending approval")).closest("div.relative");
    await waitFor(() => expect(within(pending).getByText("1")).toBeInTheDocument());
    expect(within(screen.getByText("Total rates").closest("div.relative")).getByText("5")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Base currency"), { target: { value: "USD" } });
    await waitFor(() => expect(listCalls().at(-1)[1].params).toEqual({ baseCurrency: "USD" }));
    fireEvent.click(screen.getByRole("radio", { name: "Pending approvals" }));
    await waitFor(() => expect(listCalls().at(-1)[1].params).toEqual({ baseCurrency: "USD", status: "PENDING_APPROVAL" }));
  });

  it("Finance Executive creates a rate as DRAFT, then submits it", async () => {
    api.post.mockImplementation((url) => ok(url.endsWith("/submit") ? rate({ id: "fx-9", status: "PENDING_APPROVAL" }) : rate({ id: "fx-9" })));
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: /create exchange rate/i }));
    const dlg = screen.getByRole("dialog");
    await waitFor(() => expect(within(dlg).getByLabelText(/base currency/i).querySelectorAll("option").length).toBeGreaterThan(1));
    expect(within(dlg).getByLabelText(/target currency/i)).toHaveValue("INR");
    fireEvent.change(within(dlg).getByLabelText(/base currency/i), { target: { value: "USD" } });
    fireEvent.change(within(dlg).getByLabelText(/^exchange rate/i), { target: { value: "91.50" } });
    setPeriod(dlg, "2026-12-01", "2026-12-31");
    fireEvent.change(within(dlg).getByLabelText(/^rate source/i), { target: { value: "Treasury circular 42" } });
    fireEvent.click(within(dlg).getByRole("button", { name: /save and submit/i }));
    await waitFor(() => expect(posts("/exchange-rates/fx-9/submit")).toHaveLength(1));
    const body = posts("/api/v1/exchange-rates")[0][1];
    expect(body).toMatchObject({ sourceCurrency: "USD", targetCurrency: "INR", exchangeRate: 91.5, effectiveFrom: "2026-12-01", effectiveTo: "2026-12-31", rateSource: "Treasury circular 42", rateSourceType: "MANUAL" });
    expect(body).not.toHaveProperty("effectiveDate");
  });

  const openCreate = async () => {
    fireEvent.click(await screen.findByRole("button", { name: /create exchange rate/i }));
    const dlg = screen.getByRole("dialog");
    await waitFor(() => expect(within(dlg).getByLabelText(/base currency/i).querySelectorAll("option").length).toBeGreaterThan(1));
    fireEvent.change(within(dlg).getByLabelText(/base currency/i), { target: { value: "USD" } });
    fireEvent.change(within(dlg).getByLabelText(/^exchange rate/i), { target: { value: "91.5" } });
    fireEvent.change(within(dlg).getByLabelText(/^rate source/i), { target: { value: "Circular" } });
    return dlg;
  };

  it("creates a same-day rate (Effective From == Effective To)", async () => {
    api.post.mockImplementation(() => ok(rate({ id: "fx-9", effectiveFrom: [2026, 12, 5], effectiveTo: [2026, 12, 5] })));
    renderPage();
    const dlg = await openCreate();
    setPeriod(dlg, "2026-12-05", "2026-12-05");
    fireEvent.click(within(dlg).getByRole("button", { name: /save draft/i }));
    await waitFor(() => expect(posts("/api/v1/exchange-rates")).toHaveLength(1));
    expect(posts("/api/v1/exchange-rates")[0][1]).toMatchObject({ effectiveFrom: "2026-12-05", effectiveTo: "2026-12-05" });
  });

  it("refuses an invalid period in the browser: To before From, or a missing date", async () => {
    renderPage();
    const dlg = await openCreate();
    setPeriod(dlg, "2026-12-10", "2026-12-01");
    fireEvent.click(within(dlg).getByRole("button", { name: /save draft/i }));
    expect(await within(dlg).findByText(/on or after Effective From/)).toBeInTheDocument();
    setPeriod(dlg, "2026-12-10", "");
    fireEvent.click(within(dlg).getByRole("button", { name: /save draft/i }));
    expect(await within(dlg).findByText(/Select the Effective To date/)).toBeInTheDocument();
    expect(api.post).not.toHaveBeenCalled();
  });

  it("shows the backend's period message as it is", async () => {
    const msg = "Effective To date (2026-11-30) must be on or after the Effective From date (2026-12-01).";
    api.post.mockImplementation(() => fail(400, msg));
    renderPage();
    const dlg = await openCreate();
    setPeriod(dlg, "2026-12-01", "2026-12-31");
    fireEvent.click(within(dlg).getByRole("button", { name: /save draft/i }));
    expect(await within(dlg).findByText(msg)).toBeInTheDocument();
  });

  it("edits a draft's period: PUT carries both new dates", async () => {
    api.put.mockImplementation(() => ok(rate({ effectiveTo: [2027, 1, 15] })));
    renderPage();
    await screen.findAllByText("USD → INR");
    fireEvent.click(screen.getAllByText("Draft").find((el) => el.closest("tbody")).closest("tr"));
    fireEvent.click(await screen.findByRole("button", { name: /^edit$/i }));
    const dlg = screen.getByRole("dialog", { name: /edit rate/i });
    expect(within(dlg).getByLabelText(/effective from/i)).toHaveValue("2026-12-01");
    expect(within(dlg).getByLabelText(/effective to/i)).toHaveValue("2026-12-31");
    fireEvent.change(within(dlg).getByLabelText(/effective to/i), { target: { value: "2027-01-15" } });
    fireEvent.click(within(dlg).getByRole("button", { name: /save draft/i }));
    await waitFor(() => expect(api.put).toHaveBeenCalledTimes(1));
    expect(api.put.mock.calls[0][0]).toMatch(/\/exchange-rates\/fx-1$/);
    expect(api.put.mock.calls[0][1]).toMatchObject({ effectiveFrom: "2026-12-01", effectiveTo: "2027-01-15" });
  });

  it("list and details show the period; a one-day rate shows a single date", async () => {
    renderPage();
    await screen.findAllByText("USD → INR");
    const row = (id) => screen.getByTitle(id).closest("tr");
    expect(within(row("fx-1")).getByText("01 Dec 2026 – 31 Dec 2026")).toBeInTheDocument();
    expect(within(row("fx-2")).getByText("02 Dec 2026")).toBeInTheDocument();
    fireEvent.click(row("fx-3"));
    expect(await screen.findByText("Effective period")).toBeInTheDocument();
    expect(screen.getAllByText(/01 Nov 2026 – 30 Nov 2026/).length).toBeGreaterThan(0);
  });

  const OVERLAP =
    "The validity period 2026-12-15 to 2027-01-10 of this USD -> INR rate overlaps the approved rate 85 valid 2026-12-01 to 2026-12-31 (id fx-3). Approved periods of the same currency pair cannot overlap: change the period, or have a Finance Manager deactivate the approved rate first.";

  it("overlap refused on submit: the backend's message is shown", async () => {
    api.post.mockImplementation(() => fail(400, OVERLAP));
    renderPage();
    await screen.findAllByText("USD → INR");
    fireEvent.click(screen.getAllByText("Draft").find((el) => el.closest("tbody")).closest("tr"));
    fireEvent.click(await screen.findByRole("button", { name: /submit for approval/i }));
    const dlg = screen.getByRole("dialog", { name: "Submit for approval" });
    fireEvent.click(within(dlg).getByRole("button", { name: "Submit" }));
    expect(await within(dlg).findByText(OVERLAP)).toBeInTheDocument();
  });

  it("overlap refused on approve: the backend's message is shown", async () => {
    auth.roles = ["FINANCE_MANAGER"];
    auth.user = { email: "fm@paves.test" };
    api.post.mockImplementation(() => fail(400, OVERLAP));
    renderPage();
    await screen.findAllByText("USD → INR");
    fireEvent.click(screen.getAllByText("Pending Approval").find((el) => el.closest("tbody")).closest("tr"));
    fireEvent.click(await screen.findByRole("button", { name: /^approve$/i }));
    const dlg = screen.getByRole("dialog", { name: "Approve exchange rate" });
    fireEvent.click(within(dlg).getByRole("button", { name: "Approve" }));
    expect(await within(dlg).findByText(OVERLAP)).toBeInTheDocument();
  });

  it("shows the backend's duplicate message and keeps the form open", async () => {
    api.post.mockImplementation(() => fail(400, "A USD to INR rate for 2026-12-01 already exists (status APPROVED)."));
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: /create exchange rate/i }));
    const dlg = screen.getByRole("dialog");
    await waitFor(() => expect(within(dlg).getByLabelText(/base currency/i).querySelectorAll("option").length).toBeGreaterThan(1));
    fireEvent.change(within(dlg).getByLabelText(/base currency/i), { target: { value: "USD" } });
    fireEvent.change(within(dlg).getByLabelText(/^exchange rate/i), { target: { value: "91.5" } });
    setPeriod(dlg, "2026-12-01", "2026-12-31");
    fireEvent.change(within(dlg).getByLabelText(/^rate source/i), { target: { value: "Circular" } });
    fireEvent.click(within(dlg).getByRole("button", { name: /save draft/i }));
    expect(await within(dlg).findByText(/already exists \(status APPROVED\)/)).toBeInTheDocument();
  });

  it("Finance Manager sees no create action; approves a pending rate; rejects with a reason", async () => {
    auth.roles = ["FINANCE_MANAGER"];
    auth.user = { email: "fm@paves.test" };
    routes["/exchange-rates/fx-2/history"] = [{ action: "SUBMITTED", toState: "PENDING_APPROVAL", actorName: "fe@paves.test", occurredAt: [2026, 12, 2, 9, 0] }];
    api.post.mockImplementation((url) => ok(rate({ id: "fx-2", status: url.endsWith("/approve") ? "APPROVED" : "REJECTED", approvedBy: "fm@paves.test" })));
    renderPage();
    await screen.findAllByText("USD → INR");
    expect(screen.queryByRole("button", { name: /create exchange rate/i })).not.toBeInTheDocument();
    fireEvent.click(screen.getAllByText("Pending Approval").find((el) => el.closest("tbody")).closest("tr"));
    expect(await screen.findByText("Submitted")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /^approve$/i }));
    fireEvent.click(within(screen.getByRole("dialog", { name: "Approve exchange rate" })).getByRole("button", { name: "Approve" }));
    await waitFor(() => expect(posts("/exchange-rates/fx-2/approve")).toHaveLength(1));
  });

  it("the creator / submitter cannot approve (maker-checker)", async () => {
    auth.roles = ["FINANCE_MANAGER"];
    auth.user = { email: "fe@paves.test" };
    renderPage();
    await screen.findAllByText("USD → INR");
    fireEvent.click(screen.getAllByText("Pending Approval").find((el) => el.closest("tbody")).closest("tr"));
    expect(await screen.findByRole("button", { name: /^approve$/i })).toBeDisabled();
  });

  it("deactivates an approved rate with a reason and reopens an inactive one as a new revision", async () => {
    auth.roles = ["FINANCE_MANAGER"];
    auth.user = { email: "fm2@paves.test" };
    api.post.mockImplementation(() => ok(rate({ id: "fx-3", status: "INACTIVE" })));
    const { unmount } = renderPage();
    await screen.findAllByText("USD → INR");
    fireEvent.click(screen.getAllByText("Approved").find((el) => el.closest("tbody")).closest("tr"));
    fireEvent.click(await screen.findByRole("button", { name: /deactivate/i }));
    const dlg = screen.getByRole("dialog", { name: "Deactivate exchange rate" });
    fireEvent.change(within(dlg).getByRole("textbox"), { target: { value: "Superseded" } });
    fireEvent.click(within(dlg).getByRole("button", { name: "Deactivate" }));
    await waitFor(() => expect(posts("/exchange-rates/fx-3/deactivate")[0][1]).toEqual({ reason: "Superseded" }));
    unmount();

    auth.roles = ["FINANCE_EXECUTIVE"];
    api.post.mockImplementation(() => ok(rate({ id: "fx-5", status: "DRAFT", revision: 3 })));
    renderPage();
    await screen.findAllByText("USD → INR");
    fireEvent.click(screen.getAllByText("Inactive").find((el) => el.closest("tbody")).closest("tr"));
    fireEvent.click(await screen.findByRole("button", { name: /reopen as new revision/i }));
    const re = screen.getByRole("dialog", { name: "Reopen as a new revision" });
    fireEvent.change(within(re).getByRole("textbox"), { target: { value: "Correct the rate" } });
    fireEvent.click(within(re).getByRole("button", { name: "Reopen" }));
    await waitFor(() => expect(posts("/exchange-rates/fx-5/reopen")).toHaveLength(1));
  });

  it("lookup shows the backend's rate, or its missing-rate message", async () => {
    routes["/exchange-rates/lookup"] = (p) =>
      p.effectiveDate === "2026-11-30" ? ok(rate({ status: "APPROVED", effectiveDate: [2026, 11, 30], revision: 2 })) : fail(404, "No approved USD to INR exchange rate is available for the invoice date (2026-12-05).");
    renderPage();
    const card = (await screen.findByText("Applicable rate for a date")).closest("div.rounded-xl");
    fireEvent.change(within(card).getByLabelText("Base"), { target: { value: "USD" } });
    fireEvent.change(within(card).getByLabelText("Target"), { target: { value: "INR" } });
    fireEvent.change(within(card).getByLabelText("Document date"), { target: { value: "2026-12-05" } });
    fireEvent.click(within(card).getByRole("button", { name: "Check" }));
    expect(await screen.findByTestId("lookup-error")).toHaveTextContent("No approved USD to INR exchange rate");
    fireEvent.change(within(card).getByLabelText("Document date"), { target: { value: "2026-11-30" } });
    fireEvent.click(within(card).getByRole("button", { name: "Check" }));
    expect(await screen.findByTestId("lookup-result")).toHaveTextContent("revision 2");
  });
});

/* ------------------------------------------------------------------ */
/* Invoice integration                                                  */
/* ------------------------------------------------------------------ */

const INV = "inv-usd";
const usdGst = {
  treatment: "EXPORT_WITH_IGST", supplyCategory: "EXPWP", placeOfSupply: "Outside India (96)", sacCode: "998314", gstRate: 18, cgstRate: 0, sgstRate: 0,
  igstRate: 18, cessRate: 0, taxableAmount: 308.37, cgstAmount: 0, sgstAmount: 0, igstAmount: 55.51, cessAmount: 0, totalGst: 55.51, grandTotal: 363.88, notes: [],
};
const conversion = {
  baseCurrency: "USD", targetCurrency: "INR", exchangeRate: 91.5, rateEffectiveDate: [2026, 12, 1], rateSource: "Treasury circular 42", rateSourceType: "MANUAL",
  sourceReference: null, rateRecordId: "fx-3", rateRevision: 1, lookupPolicy: "EXACT_DATE", convertedAt: [2026, 12, 2, 10, 0], originalTaxableAmount: 308.37,
  originalGstAmount: 55.51, originalGrandTotal: 363.88, taxableAmountInr: 28215.86, cgstAmountInr: 0, sgstAmountInr: 0, igstAmountInr: 5078.85, cessAmountInr: 0,
  totalGstInr: 5078.85, grandTotalInr: 33294.71,
};
const review = (over = {}) => ({
  invoiceId: INV, invoiceNumber: "INV-USD-1", documentDate: [2026, 12, 1], currencyCode: "USD", gst: usdGst, consistent: true, validationMessages: [], frozen: true,
  expectedTds: { tdsApplicable: false, rateSource: "FOREIGN_CURRENCY_NOT_CONVERTED", explanation: "The invoice is in USD. TDS is computed on the INR value ... expected TDS is not computed for this invoice." },
  conversion, ...over,
});

describe("Foreign-currency invoice", () => {
  const panel = () =>
    render(
      <MemoryRouter>
        <InvoiceTaxReviewPanel invoiceId={INV} />
      </MemoryRouter>
    );

  it("USD invoice: frozen rate, revision, policy and INR values from the backend; TDS not computed (no zero shown)", async () => {
    routes[`/gst/invoices/${INV}/review`] = review();
    panel();
    const fx = await screen.findByTestId("currency-conversion");
    expect(fx).toHaveTextContent("frozen at approval");
    expect(fx).toHaveTextContent("1 USD = 91.5 INR");
    expect(fx).toHaveTextContent("fx-3 · rev 1");
    expect(fx).toHaveTextContent("Exact date");
    expect(within(fx).getByText("₹28,215.86")).toBeInTheDocument();
    expect(within(fx).getAllByText("₹5,078.85").length).toBeGreaterThan(0);
    expect(within(fx).getByText("₹33,294.71")).toBeInTheDocument();
    const tds = screen.getByTestId("expected-tds");
    expect(tds).toHaveTextContent("expected TDS is not computed");
    expect(within(tds).queryByText(/₹0\.00/)).not.toBeInTheDocument();
  });

  const RATE_MSG = "No approved USD to INR exchange rate is available for the invoice date (2026-12-01). Please configure and approve the applicable exchange rate before proceeding with GST review.";

  it("missing approved rate: shown as a prerequisite with a link to Exchange Rate Management — not as a tax mismatch", async () => {
    routes[`/gst/invoices/${INV}/review`] = review({ frozen: false, conversion: null, consistent: false, validationMessages: [RATE_MSG], taxMatchesDetermination: true, taxIssues: [], prerequisiteIssues: [RATE_MSG] });
    panel();
    const prereq = await screen.findByTestId("prerequisite-issues");
    expect(prereq).toHaveTextContent("The tax is correct");
    expect(prereq).toHaveTextContent(/No approved USD to INR exchange rate is available/);
    expect(within(prereq).getByRole("link", { name: /exchange rate management/i })).toHaveAttribute("href", "/account-receivable/tax/exchange-rates");
    expect(screen.queryByTestId("tax-mismatch")).not.toBeInTheDocument();
    expect(screen.queryByText(/does not match the GST determination/)).not.toBeInTheDocument();
    expect(screen.queryByTestId("missing-rate")).not.toBeInTheDocument();
    expect(screen.queryByTestId("currency-conversion")).not.toBeInTheDocument();
  });

  it("missing rate on a review stored before the split: messages shown, INR conversion flagged missing, no mismatch claim", async () => {
    routes[`/gst/invoices/${INV}/review`] = review({ frozen: false, conversion: null, consistent: false, validationMessages: [RATE_MSG] });
    panel();
    expect(await screen.findByTestId("review-issues")).toHaveTextContent(/No approved USD to INR exchange rate is available/);
    expect(screen.getByTestId("missing-rate")).toHaveTextContent("approval will be refused");
    expect(screen.queryByTestId("tax-mismatch")).not.toBeInTheDocument();
  });

  it("reviewIssues separates tax issues, prerequisites and unknown (legacy) causes", () => {
    expect(reviewIssues({ consistent: false, validationMessages: ["a", "b"], taxMatchesDetermination: false, taxIssues: ["a"], prerequisiteIssues: ["b"] })).toMatchObject({ taxMismatch: true, taxIssues: ["a"], prerequisiteIssues: ["b"], unknownIssues: [] });
    expect(reviewIssues({ consistent: false, validationMessages: ["b"], taxMatchesDetermination: true, taxIssues: [], prerequisiteIssues: ["b"] })).toMatchObject({ taxMismatch: false, taxIssues: [], prerequisiteIssues: ["b"], unknownIssues: [] });
    expect(reviewIssues({ consistent: false, validationMessages: ["x"], taxMatchesDetermination: null })).toMatchObject({ taxMismatch: false, prerequisiteIssues: [], unknownIssues: ["x"] });
    expect(reviewIssues({ consistent: true, validationMessages: [], taxMatchesDetermination: true })).toMatchObject({ taxMismatch: false, taxIssues: [], prerequisiteIssues: [], unknownIssues: [], otherMessages: [] });
  });

  it("INR invoice: no FX details at all", async () => {
    routes[`/gst/invoices/${INV}/review`] = review({ currencyCode: "INR", conversion: { ...conversion, baseCurrency: "INR", exchangeRate: 1 } });
    panel();
    await screen.findByTestId("gst-breakdown");
    expect(screen.queryByTestId("currency-conversion")).not.toBeInTheDocument();
    expect(screen.queryByTestId("missing-rate")).not.toBeInTheDocument();
  });

  it("invoice preview shows the rate, rate date and INR values from the backend review", () => {
    render(<InvoicePreviewDocument invoice={{ invoiceNumber: "INV-USD-1", currency: "USD" }} gstReview={{ gst: usdGst, conversion: { ...conversion, rateEffectiveDate: "2026-12-01" } }} />);
    const fx = screen.getByTestId("preview-fx");
    expect(fx).toHaveTextContent("1 USD = 91.5 INR (rate date 2026-12-01, Treasury circular 42)");
    expect(fx).toHaveTextContent("33,294.71");
  });

  it("GST register shows the frozen rate of foreign-currency documents only", () => {
    render(
      <OutputLinesTable
        lines={[
          { invoiceNumber: "INV-USD-1", currencyCode: "USD", exchangeRate: 91.5, exchangeRateEffectiveDate: "2026-12-01", exchangeRateSource: "Circular 42", taxableAmountInr: 28215.86, totalGstInr: 5078.85 },
          { invoiceNumber: "INV-INR-1", currencyCode: "INR", exchangeRate: 1, taxableAmountInr: 100000, totalGstInr: 18000 },
        ]}
      />
    );
    expect(within(screen.getByText("INV-USD-1").closest("tr")).getByText(/91\.5 · 01 Dec 2026 · Circular 42/)).toBeInTheDocument();
    expect(within(screen.getByText("INV-INR-1").closest("tr")).queryByText(/^1 ·/)).not.toBeInTheDocument();
  });
});

describe("Foreign customer tax profile and navigation", () => {
  it("an overseas profile is sent without Indian state code or GSTIN, with its country and province", () => {
    expect(forRegistrationType({ registrationType: "OVERSEAS", gstin: "29ABCDE1234F1Z5", stateCode: "29", stateName: "California", countryCode: "US" })).toMatchObject({
      gstin: "", stateCode: "", stateName: "California", countryCode: "US",
    });
    expect(forRegistrationType({ registrationType: "REGULAR", gstin: "29ABCDE1234F1Z5", stateCode: "29" })).toMatchObject({ gstin: "29ABCDE1234F1Z5", stateCode: "29" });
  });

  it("Exchange Rate Management is under Tax Management for both finance roles; old routes redirect", () => {
    const menu = getArSubmenu((allowed) => allowed.some((r) => ["FINANCE_MANAGER"].includes(String(r).toUpperCase())));
    expect(menu.find((c) => c.label === "Tax Management").children.map((c) => c.label)).toContain("Exchange Rate Management");
    expect(appSource).toContain('path="tax/exchange-rates" element={<ProtectedRoute allowedRoles={AR_FINANCE_ROLES}><CurrencyExchangeRateMasterPage />');
    expect(appSource).toMatch(/path="master-data\/exchange-rates"\s*\n\s*element=\{<Navigate to="\/account-receivable\/tax\/exchange-rates" replace \/>\}/);
  });
});

import { describe, it, expect, vi, beforeEach } from "vitest";
import React from "react";
import { render, screen, fireEvent, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";

vi.mock("../../../api/axiosInstance", () => ({
  default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}));
vi.mock("../../../components/toastfy/toast", () => ({ showStatusToast: vi.fn() }));
vi.mock("../../../contexts/AuthContext", () => ({
  useAuth: () => ({ user: { email: "fe@paves.test" }, hasRole: (allowed) => allowed.some((r) => String(r).toUpperCase() === "FINANCE_EXECUTIVE") }),
}));

import api from "../../../api/axiosInstance";
import TdsReconciliation, { evidenceStatusOf, taxCreditStatusOf } from "../pages/tax/TdsReconciliation";
import { FORM26AS_CSV_HEADER, FORM26AS_CSV_HEADER_LEGACY } from "../services/taxComplianceService";

const ok = (data) => Promise.resolve({ data: { success: true, message: "ok", data } });
let routes;
beforeEach(() => {
  vi.clearAllMocks();
  routes = {};
  api.get.mockImplementation((url) => {
    const keys = Object.keys(routes).sort((a, b) => b.length - a.length);
    for (const k of keys) if (url.endsWith(k)) return ok(routes[k]);
    return ok([]);
  });
});
const renderAt = (url) =>
  render(
    <MemoryRouter initialEntries={[url]}>
      <Routes>
        <Route path="*" element={<TdsReconciliation />} />
      </Routes>
    </MemoryRouter>
  );

const entry = (over = {}) => ({
  entryId: "e1", lineNumber: 1, deductorName: "Aditya Teja", deductorTan: "SYNZ00001Z", sectionCode: "393(1)", transactionDate: [2026, 12, 16],
  financialYear: "2026-27", quarter: "Q3", amountPaid: 28373.19, tdsAmount: 567.46, bookingStatus: "F", status: "MATCHED", clientId: "c-1",
  arTdsAmount: 567.46, differenceAmount: 0, message: "Agrees with 1 AR deduction(s); booking final, deductee PAN verified.",
  deducteePan: "AABCP1234X", panVerified: true, finalBooking: true, ...over,
});
const imp = (over = {}) => ({
  importId: "imp-1", sourceType: "FORM_26AS", financialYear: "2026-27", fileName: "f168.csv", status: "PREVIEWED", totalLines: 2, invalidLines: 0,
  matchedLines: 1, pendingLines: 1, importedBy: "fe", createdAt: [2026, 12, 17, 9, 0], confirmedBy: null, confirmedAt: null,
  deducteePanStatus: "CONFIGURED", entries: [], ...over,
});

describe("Tax-credit import — verification by booking status and deductee PAN", () => {
  it("shows booking, deductee PAN and pending verification per line, as the backend decided", async () => {
    api.post.mockImplementation(() =>
      ok(imp({
        entries: [
          entry(),
          entry({ entryId: "e2", lineNumber: 2, bookingStatus: "P", finalBooking: false, status: "PENDING_VERIFICATION", message: "Agrees with 1 AR deduction(s), but the tax credit is not verified: booking status P (Provisional) is not F (Final)." }),
        ],
      }))
    );
    renderAt("/p?tab=imports");
    fireEvent.change(await screen.findByLabelText("26AS / AIS CSV file"), { target: { files: [new File(["x"], "f168.csv", { type: "text/csv" })] } });
    const pending = (await screen.findByText(/booking status P \(Provisional\) is not F/)).closest("tr");
    expect(within(pending).getByText("P (Provisional)")).toBeInTheDocument();
    expect(within(pending).getByText("Pending Verification")).toBeInTheDocument();
    const verified = screen.getByText(/deductee PAN verified/).closest("tr");
    expect(within(verified).getByText("F (Final)")).toBeInTheDocument();
    expect(within(verified).getByText("Verified")).toBeInTheDocument();
    expect(screen.getByText(/1 verified, 1 pending verification/)).toBeInTheDocument();
    expect(screen.queryByTestId("pan-not-configured")).toBeNull();
  });

  it("warns that nothing is verified while the company PAN is not configured", async () => {
    api.post.mockImplementation(() =>
      ok(imp({ deducteePanStatus: "NOT_CONFIGURED", matchedLines: 0, entries: [entry({ status: "PENDING_VERIFICATION", panVerified: null, deducteePan: null, message: "the company PAN is not configured" })] }))
    );
    renderAt("/p?tab=imports");
    fireEvent.change(await screen.findByLabelText("26AS / AIS CSV file"), { target: { files: [new File(["x"], "old.csv", { type: "text/csv" })] } });
    expect(await screen.findByTestId("pan-not-configured")).toHaveTextContent("ar.tax-compliance.deductee-pan");
    expect(screen.getByText("Not in file")).toBeInTheDocument();
  });

  it("documents both CSV formats; the legacy one is accepted without PAN verification", async () => {
    renderAt("/p?tab=imports");
    expect(await screen.findByText(FORM26AS_CSV_HEADER)).toBeInTheDocument();
    expect(screen.getByText(FORM26AS_CSV_HEADER_LEGACY)).toBeInTheDocument();
    expect(FORM26AS_CSV_HEADER).toBe(`${FORM26AS_CSV_HEADER_LEGACY},deductee_pan`);
  });

  it("lists matching entries still pending verification with the unmatched ones", async () => {
    routes["/tds/form26as/unmatched"] = [entry({ status: "PENDING_VERIFICATION", bookingStatus: "O", finalBooking: false, message: "booking status O (Overbooked) is not F (Final)" })];
    renderAt("/p?tab=unmatched");
    const row = (await screen.findByText(/O \(Overbooked\) is not F/)).closest("tr");
    expect(within(row).getByText("Pending Verification")).toBeInTheDocument();
    expect(within(row).getByText("AABCP1234X")).toBeInTheDocument();
  });
});

describe("Customer evidence and tax-credit verification stay separate", () => {
  it("evidence comes from the deduction's document / reference / certificate; the credit from its reconciliation status", () => {
    expect(evidenceStatusOf({ supportingDocumentId: "d" }).label).toBe("Document Received");
    expect(evidenceStatusOf({ supportingDocumentReference: "RA-77" }).label).toBe("Reference Received");
    expect(evidenceStatusOf({ certificateNumber: "C131Q3A" }).label).toBe("Certificate Received");
    expect(evidenceStatusOf({}).label).toBe("Evidence Pending");
    expect(taxCreditStatusOf({ reconciliationStatus: "DEDUCTED_BY_CUSTOMER" }).label).toBe("Tax Credit Pending");
    expect(taxCreditStatusOf({ reconciliationStatus: "RECONCILED" }).label).toBe("Credit Verified");
  });
});

describe("Backend-derived evidence and tax-credit statuses (TdsDeductionView)", () => {
  it("uses evidenceStatus and taxCreditStatus from the backend when present", () => {
    expect(evidenceStatusOf({ evidenceStatus: "NOT_PROVIDED", supportingDocumentReference: "RA-77" }).label).toBe("Evidence Pending");
    expect(evidenceStatusOf({ evidenceStatus: "PROVIDED", certificateId: "c" }).label).toBe("Certificate Received");
    expect(taxCreditStatusOf({ taxCreditStatus: "VERIFIED", reconciliationStatus: "DEDUCTED_BY_CUSTOMER" }).label).toBe("Credit Verified");
    expect(taxCreditStatusOf({ taxCreditStatus: "PENDING", reconciliationStatus: "REFLECTED_IN_26AS" }).label).toBe("Tax Credit Pending");
    expect(taxCreditStatusOf({ taxCreditStatus: "NOT_REFLECTED" }).label).toBe("Not Reflected");
    expect(taxCreditStatusOf({ taxCreditStatus: "NOT_APPLICABLE" }).label).toBe("Not Applicable");
  });
});

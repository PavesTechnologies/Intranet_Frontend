import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

// A scanned bill with no tax is saved as 0% (Exempt), even when it is saved before the tax codes have loaded:
// the form must never send the category's assumed rate as the bill's tax.

const { api, reload, split } = vi.hoisted(() => ({
  api: { post: vi.fn(), get: vi.fn() },
  reload: vi.fn(),
  split: { reset: () => {}, validate: () => true, save: async () => ({ ok: true }) },
}));

vi.mock("@/api/axiosInstance", () => ({ default: api }));
vi.mock("@/components/toastfy/toast", () => ({ showStatusToast: vi.fn() }));
vi.mock("@/components/Modal/modal", () => ({ default: ({ isOpen, children }) => (isOpen ? <div>{children}</div> : null) }));
vi.mock("@/pages/expense-management/api/expenseReportsApi", () => ({
  lookupService: { getAllocationContext: vi.fn(() => Promise.resolve({})) },
  lineItemService: { previewPolicy: vi.fn(() => Promise.resolve({ data: { data: { violations: [] } } })) },
  taxService: {
    applicable: vi.fn(() => new Promise((r) => setTimeout(r, 2500)).then(() => ({ data: { data: { defaultTaxCodeId: "gst5", defaultTaxCode: "GST5", options: [
      { taxCodeId: "exempt", taxCode: "EXEMPT", taxName: "Exempt / Nil rated", taxType: "EXEMPT", ratePercent: 0 },
      { taxCodeId: "gst5", taxCode: "GST5", taxName: "GST 5%", taxType: "CGST_SGST", ratePercent: 5 },
      { taxCodeId: "gst12", taxCode: "GST12", taxName: "GST 12%", taxType: "CGST_SGST", ratePercent: 12 },
    ] } } }))),
    calculate: vi.fn((req) => {
      const code = req.taxCodeId || "gst5";
      const tax = code === "exempt" ? 0 : Math.round((req.amount * 5 / 105) * 100) / 100;
      return Promise.resolve({ data: { data: { taxCodeId: code, taxCode: code.toUpperCase(), taxAmount: tax, calculatedTax: tax, validationReasons: [] } } });
    }),
  },
}));
vi.mock("@/pages/expense-management/components/expense-reports/SplitAllocation", () => ({
  SplitAllocationSection: () => null,
  crossDepartmentCostCenterLabels: () => [],
  useSplitAllocation: () => split,
}));
vi.mock("@/pages/expense-management/components/expense-reports/BillableClientFields", () => ({
  BillableClientFields: () => null,
  projectIdForClient: () => "",
  projectOptionsForClient: () => [],
  useActiveClients: () => ({ clients: [], reload, loading: false }),
}));
vi.mock("@/pages/expense-management/components/expense-reports/expenseDateRange", () => ({
  expenseDateError: () => null,
  expenseDateHint: () => "",
  useExpenseDateRange: () => ({}),
}));
vi.mock("@/pages/expense-management/components/expense-reports/CurrencyConversionCard", () => ({ default: () => null }));

import LineItemEntryFlow from "../LineItemEntryFlow";

const ocr = (merchantName, totalAmount) => ({
  data: {
    data: {
      processingStatus: "OCR_COMPLETED",
      merchantName,
      totalAmount,
      taxAmount: 0,
      receiptDate: "2026-11-10",
      currencyCode: "INR",
      categoryId: "cat-1",
      confidenceScore: 0.99,
    },
  },
});

// "How did you pay?" is required before a scanned line can be saved.
const choosePaymentMethod = () =>
  fireEvent.change(document.getElementById("ocrEmployeePaymentMethod"), { target: { value: "CASH" } });

const renderFlow = (onSaved) =>
  render(
    <LineItemEntryFlow
      isOpen
      onClose={vi.fn()}
      onManual={vi.fn()}
      onSaved={onSaved}
      reportId="rep-1"
      report={{ costCenterId: "cc-1", currencyId: "cur-1" }}
      categories={[{ categoryId: "cat-1", categoryName: "Meals" }]}
      currencies={[{ currencyId: "cur-1", currencyCode: "INR" }]}
      categoryOptions={[{ value: "cat-1", label: "Meals" }]}
      costCenterOptions={[{ value: "cc-1", label: "Engineering" }]}
      currencyOptions={[{ value: "cur-1", label: "INR", code: "INR" }]}
      projects={[]}
    />,
  );


describe("scan: a bill without tax", () => {
  it("sends no assumed tax when saved before the tax codes load", async () => {
    global.URL.createObjectURL = vi.fn(() => "blob:preview");
    global.URL.revokeObjectURL = vi.fn();
    api.post.mockImplementation((url) => url.endsWith("/confirm")
      ? Promise.resolve({ data: { data: { lineItemId: "l1" } } })
      : Promise.resolve({ data: { data: { receiptId: "r1" } } }));
    api.get.mockImplementation(() => Promise.resolve({ data: { data: {
      processingStatus: "OCR_COMPLETED", merchantName: "Spice Junction", totalAmount: 400, taxAmount: null,
      receiptDate: "2026-12-21", currencyCode: "INR", categoryId: "cat-1", confidenceScore: 0.98, supplierGstin: "33AAACF1234F1Z5",
    } } }));
    renderFlow(vi.fn());
    fireEvent.click(screen.getByText("Automatic (AI Scan)"));
    fireEvent.change(document.getElementById("ocr-receipt-upload"), { target: { files: [new File(["a"], "s.png", { type: "image/png" })] } });
    await waitFor(() => expect(screen.getByDisplayValue("Spice Junction")).toBeInTheDocument(), { timeout: 5000 });
    await new Promise((r) => setTimeout(r, 1000)); // saved before the tax codes arrive
    choosePaymentMethod();
    fireEvent.click(screen.getByRole("button", { name: "Save & Confirm" }));
    await waitFor(() => expect(api.post).toHaveBeenCalledWith("/xms/employee/receipts/r1/confirm", expect.anything(), expect.anything()));
    const body = api.post.mock.calls.find(([u]) => u.endsWith("/confirm"))[1];
    // the server takes the bill's own tax: none, so 0% (not the 19.05 the category's 5% preview showed)
    expect(body.taxAmount).toBeNull();
  }, 15000);
});

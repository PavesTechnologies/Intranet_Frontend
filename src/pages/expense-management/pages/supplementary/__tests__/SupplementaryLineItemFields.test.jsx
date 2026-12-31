import React from "react";
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

vi.mock("@/pages/expense-management/api/expenseReportsApi", () => ({
  lookupService: {
    getActiveCurrencies: vi.fn().mockResolvedValue([{ currencyId: "inr-id", currencyCode: "INR" }]),
    getAssignedProjects: vi.fn().mockResolvedValue([]),
    getActiveClients: vi.fn().mockResolvedValue([]),
  },
  taxService: {
    applicable: vi.fn().mockResolvedValue({ data: { data: { defaultTaxCodeId: null, codes: [] } } }),
    calculate: vi.fn().mockResolvedValue({ data: { data: null } }),
  },
  lineItemService: { previewPolicy: vi.fn().mockResolvedValue({ data: { data: [] } }) },
}));

import SupplementaryLineItemFields, { EMPTY_LINE_ITEM, formFromItem, itemPayload, lineItemErrors } from "../SupplementaryLineItemFields";
import { lookupService } from "@/pages/expense-management/api/expenseReportsApi";

const form = {
  ...EMPTY_LINE_ITEM,
  expenseDate: "2026-11-27", categoryId: "c1", merchantName: "SPICE ROUTE KITCHEN", amount: "483.00", employeePaymentMethod: "UPI",
};
const categories = [{ categoryId: "c1", categoryCode: "200004", categoryName: "Meals" }];

describe("supplementary line item fields (same fields as an expense report line)", () => {
  it("shows the expense report's fields in its order, with cost center and currency from the original report", async () => {
    const { container } = render(
      <SupplementaryLineItemFields form={form} onChange={() => {}} categories={categories} currencyCode="INR"
        costCenterName="Engineering" periodStart="2026-11-25" periodEnd="2026-11-27" />,
    );
    const labels = [...container.querySelectorAll("label")].map((l) => l.textContent.replace("*", "").trim());
    expect(labels.slice(0, 7)).toEqual(["Category", "Merchant", "Expense Date", "How did you pay?", "Cost Center", "Amount", "Currency"]);
    expect(labels).toContain("Client Billable?");
    expect(labels[labels.length - 1]).toBe("Description");
    expect(screen.getByLabelText(/Cost Center/)).toHaveValue("Engineering");
    expect(screen.getByLabelText(/Cost Center/)).toHaveAttribute("readonly");
    expect(screen.getByLabelText(/Currency/)).toHaveValue("INR");
    expect(screen.getByText("200004 - Meals")).toBeInTheDocument();
    expect(screen.getByText(/Permitted dates: 25 Nov 2026 to 27 Nov 2026/)).toBeInTheDocument();
    expect(container.querySelector("[data-receipt-tax]")).not.toBeNull();
    await waitFor(() => expect(lookupService.getActiveCurrencies).toHaveBeenCalled());
  });

  it("reports each change by field", () => {
    const onChange = vi.fn();
    render(<SupplementaryLineItemFields form={form} onChange={onChange} categories={categories} />);
    fireEvent.change(screen.getByLabelText(/How did you pay/), { target: { value: "CASH" } });
    expect(onChange).toHaveBeenCalledWith("employeePaymentMethod", "CASH");
  });

  it("requires the same fields as an expense report line, keeps the date inside the trip, and a billable expense needs a client", () => {
    expect(lineItemErrors(form, { periodStart: "2026-11-25", periodEnd: "2026-11-27" })).toEqual({});
    const errors = lineItemErrors(
      { ...form, categoryId: "", merchantName: " ", employeePaymentMethod: "", amount: "0", expenseDate: "2026-11-30", clientBillable: true },
      { periodStart: "2026-11-25", periodEnd: "2026-11-27" },
    );
    expect(Object.keys(errors)).toEqual(["categoryId", "merchantName", "expenseDate", "employeePaymentMethod", "amount", "clientId"]);
    expect(lineItemErrors({ ...form, tax: { taxCodeId: null, override: true, enteredTax: "500", overrideReason: "" } }).tax)
      .toMatch(/Tax cannot exceed/);
  });

  it("sends the tax and client fields the backend checks, and reads them back from a saved expense", () => {
    const body = itemPayload({ ...form, tax: { taxCodeId: "gst5", override: true, enteredTax: "23", overrideReason: "as billed" },
      clientBillable: true, clientId: "client-1", projectId: "p-1", supplierGstin: "29ABCDE1234F1Z5", invoiceNumber: "SRK-1" });
    expect(body).toMatchObject({
      amount: 483, taxAmount: 23, taxCodeId: "gst5", taxOverrideReason: "as billed",
      clientBillable: true, clientId: "client-1", projectId: "p-1", supplierGstin: "29ABCDE1234F1Z5", invoiceNumber: "SRK-1",
    });
    expect(itemPayload(form)).toMatchObject({ taxAmount: null, clientBillable: false, clientId: null });

    const back = formFromItem({ amount: 483, taxSource: "EMPLOYEE_OVERRIDE", taxAmount: 23, taxCodeId: "gst5", taxOverrideReason: "as billed",
      clientBillable: true, clientId: "client-1", projectId: "p-1", notes: "kept" });
    expect(back.tax).toEqual({ taxCodeId: "gst5", override: true, enteredTax: "23", overrideReason: "as billed" });
    expect(back).toMatchObject({ clientBillable: true, clientId: "client-1", projectId: "p-1", notes: "kept", amount: "483" });
  });
});

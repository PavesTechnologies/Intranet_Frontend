import React from "react";
import { render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const myCards = vi.fn();
vi.mock("@/pages/expense-management/api/corporateCardApi", async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, corporateCardApi: { myCards: (...args) => myCards(...args) } };
});

import CorporateCardField, { companyCardChip, paymentMethodText } from "../CorporateCardField";

const card = (overrides = {}) => ({
  cardId: "c1",
  assignmentId: "a1",
  nickname: "Travel Pool 1",
  maskedNumber: "•••• 4321",
  network: "VISA",
  issuingBank: "HDFC Bank",
  cardStatus: "ACTIVE",
  assignedFrom: "2026-12-01",
  assignedTo: null,
  current: true,
  selectable: true,
  ...overrides,
});

describe("CorporateCardField", () => {
  beforeEach(() => myCards.mockReset());

  it("asks for the expense date before listing cards", () => {
    render(<CorporateCardField reportId="r1" expenseDate="" value="" onChange={vi.fn()} />);
    expect(screen.getByText(/Enter the expense date first/)).toBeTruthy();
    expect(myCards).not.toHaveBeenCalled();
  });

  it("selects the only card held that day automatically", async () => {
    myCards.mockResolvedValue([card()]);
    const onChange = vi.fn();
    render(<CorporateCardField reportId="r1" expenseDate="2026-12-05" value="" onChange={onChange} />);
    await waitFor(() => expect(onChange).toHaveBeenCalledWith("c1"));
    expect(myCards).toHaveBeenCalledWith({ reportId: "r1", date: "2026-12-05" });
    expect(screen.getByText(/Selected automatically/)).toBeTruthy();
  });

  it("lets the employee choose when several cards were held", async () => {
    myCards.mockResolvedValue([card(), card({ cardId: "c2", assignmentId: "a2", nickname: "My card", maskedNumber: "•••• 1111" })]);
    render(<CorporateCardField reportId="r1" expenseDate="2026-12-05" value="" onChange={vi.fn()} />);
    await waitFor(() => expect(screen.getByRole("combobox")).toBeTruthy());
    expect(screen.getAllByRole("option")).toHaveLength(3); // placeholder + 2 cards
  });

  it("explains what to do when no card was held that day, and clears a stale choice", async () => {
    myCards.mockResolvedValue([card({ selectable: false })]);
    const onChange = vi.fn();
    render(<CorporateCardField reportId="r1" expenseDate="2026-11-20" value="c1" onChange={onChange} />);
    await waitFor(() => expect(screen.getByText(/No company card was assigned to you/)).toBeTruthy());
    expect(onChange).toHaveBeenCalledWith("");
  });
});

describe("payment method labels", () => {
  it("shows the masked card on company-card lines", () => {
    const line = { employeePaymentMethod: "COMPANY_CARD", corporateCardLabel: "HDFC Bank VISA •••• 4321 (Travel Pool 1)" };
    expect(companyCardChip(line)).toBe("Company card •••• 4321");
    expect(paymentMethodText(line)).toBe("Company card · HDFC Bank VISA •••• 4321 (Travel Pool 1)");
    expect(paymentMethodText({ employeePaymentMethod: "CASH" })).toBe("Cash");
    expect(paymentMethodText({})).toBe("—");
  });
});

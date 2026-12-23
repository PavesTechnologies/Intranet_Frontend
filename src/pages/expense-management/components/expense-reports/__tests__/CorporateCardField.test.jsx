import React, { useState } from "react";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const myCards = vi.fn();
vi.mock("@/pages/expense-management/api/corporateCardApi", async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, corporateCardApi: { myCards: (...args) => myCards(...args) } };
});

import PaymentMethodField, { companyCardChip, paymentMethodText, splitCardSkipReason, withCardSkipReason } from "../CorporateCardField";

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

/** The field with its value kept in state, like the expense forms do. `spy` sees every change. */
function Harness({ expenseDate, initial = { method: "", cardId: "" }, spy = () => {}, keepCardId, onNeeds }) {
  const [value, setValue] = useState(initial);
  const [reason, setReason] = useState("");
  return (
    <PaymentMethodField
      reportId="r1"
      expenseDate={expenseDate}
      method={value.method}
      cardId={value.cardId}
      keepCardId={keepCardId}
      onChange={(v) => { spy(v); setValue(v); }}
      skipReason={reason}
      onSkipReasonChange={setReason}
      onNeedsSkipReasonChange={onNeeds}
    />
  );
}

const select = () => screen.getByRole("combobox", { name: /How did you pay/ });

describe("PaymentMethodField", () => {
  beforeEach(() => myCards.mockReset());

  it("waits for the expense date before looking up cards", () => {
    render(<Harness expenseDate="" />);
    expect(screen.getByText(/Enter the expense date to see the company cards/)).toBeTruthy();
    expect(myCards).not.toHaveBeenCalled();
  });

  it("prefills the only card issued that day on a new line", async () => {
    myCards.mockResolvedValue([card()]);
    const spy = vi.fn();
    render(<Harness expenseDate="2026-12-05" spy={spy} />);
    await waitFor(() => expect(spy).toHaveBeenCalledWith(expect.objectContaining({ method: "COMPANY_CARD", cardId: "c1" })));
    expect(myCards).toHaveBeenCalledWith({ reportId: "r1", date: "2026-12-05" });
    expect(select().value).toBe("CARD:c1");
    expect(screen.getByText(/Prefilled with your company card\./)).toBeTruthy();
    expect(screen.queryByText(/Given for trip/)).toBeNull();
  });

  it("does not override a method the line already has", async () => {
    myCards.mockResolvedValue([card()]);
    const spy = vi.fn();
    render(<Harness expenseDate="2026-12-05" initial={{ method: "CASH", cardId: "" }} spy={spy} />);
    await waitFor(() => expect(screen.getByRole("option", { name: /Company card · HDFC Bank VISA/ })).toBeTruthy());
    expect(spy).not.toHaveBeenCalled();
    expect(select().value).toBe("CASH");
  });

  it("lists each card as its own option when several were issued, prefilling the named card", async () => {
    myCards.mockResolvedValue([
      card(),
      card({ cardId: "c2", assignmentId: "a2", nickname: "My card", maskedNumber: "•••• 1111", cardType: "INDIVIDUAL" }),
    ]);
    const spy = vi.fn();
    render(<Harness expenseDate="2026-12-05" spy={spy} />);
    await waitFor(() => expect(screen.getAllByRole("option", { name: /^Company card ·/ })).toHaveLength(2));
    await waitFor(() => expect(select().value).toBe("CARD:c2"));
    expect(screen.getByText(/Pick another one above if you used it/)).toBeTruthy();

    await userEvent.selectOptions(select(), "CARD:c1");
    expect(spy).toHaveBeenLastCalledWith(expect.objectContaining({ method: "COMPANY_CARD", cardId: "c1" }));

    await userEvent.selectOptions(select(), "CARD:c2");
    expect(spy).toHaveBeenLastCalledWith(expect.objectContaining({ method: "COMPANY_CARD", cardId: "c2" }));
  });

  it("asks why the card was not used when the employee pays another way", async () => {
    myCards.mockResolvedValue([card()]);
    const onNeeds = vi.fn();
    render(<Harness expenseDate="2026-12-05" onNeeds={onNeeds} />);
    await waitFor(() => expect(select().value).toBe("CARD:c1"));
    expect(screen.queryByLabelText(/Why didn't you use your company card/)).toBeNull();

    await userEvent.selectOptions(select(), "CASH");
    const box = await screen.findByLabelText(/Why didn't you use your company card/);
    expect(onNeeds).toHaveBeenLastCalledWith(true);
    await userEvent.type(box, "Card declined");
    expect(box.value).toBe("Card declined");

    await userEvent.selectOptions(select(), "CARD:c1");
    expect(screen.queryByLabelText(/Why didn't you use your company card/)).toBeNull();
    expect(onNeeds).toHaveBeenLastCalledWith(false);
  });

  it("does not ask for a reason when no card was usable that day", async () => {
    myCards.mockResolvedValue([]);
    render(<Harness expenseDate="2026-12-05" initial={{ method: "CASH", cardId: "" }} />);
    await waitFor(() => expect(myCards).toHaveBeenCalled());
    expect(screen.queryByLabelText(/Why didn't you use your company card/)).toBeNull();
  });

  it("keeps the reason on the first line of the description and reads it back", () => {
    expect(withCardSkipReason("Team lunch", "Card declined")).toBe("Company card not used: Card declined\nTeam lunch");
    expect(withCardSkipReason("", "Card declined")).toBe("Company card not used: Card declined");
    expect(withCardSkipReason("Company card not used: old\nTeam lunch", "")).toBe("Team lunch");
    expect(splitCardSkipReason("Company card not used: Card declined\nTeam lunch")).toEqual({ reason: "Card declined", description: "Team lunch" });
    expect(splitCardSkipReason("Team lunch")).toEqual({ reason: "", description: "Team lunch" });
  });

  it("lets the employee switch away from the prefilled card", async () => {
    myCards.mockResolvedValue([card()]);
    const spy = vi.fn();
    render(<Harness expenseDate="2026-12-05" spy={spy} />);
    await waitFor(() => expect(select().value).toBe("CARD:c1"));
    await userEvent.selectOptions(select(), "UPI");
    expect(spy).toHaveBeenLastCalledWith({ method: "UPI", cardId: "", card: null });
    expect(select().value).toBe("UPI");
  });

  it("passes the chosen card with its default cost center, and says where it bills", async () => {
    const named = card({
      cardType: "INDIVIDUAL",
      defaultCostCenter: { costCenterId: "cc-eng", costCenterCode: "ENG-01", costCenterName: "Engineering", source: "HOME" },
    });
    myCards.mockResolvedValue([named]);
    const spy = vi.fn();
    render(<Harness expenseDate="2026-12-05" spy={spy} />);
    await waitFor(() => expect(spy).toHaveBeenCalledWith({ method: "COMPANY_CARD", cardId: "c1", card: named }));
    expect(screen.getByText(/Billed to ENG-01 · Engineering\./)).toBeTruthy();
  });

  it("explains what to do when Company card is chosen but no card was issued that day", async () => {
    myCards.mockResolvedValue([card({ selectable: false })]);
    const spy = vi.fn();
    render(<Harness expenseDate="2026-11-20" initial={{ method: "COMPANY_CARD", cardId: "c1" }} spy={spy} />);
    await waitFor(() => expect(screen.getByText(/No company card was issued to you/)).toBeTruthy());
    expect(spy).toHaveBeenCalledWith({ method: "COMPANY_CARD", cardId: "", card: null });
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

describe("PaymentMethodField spending limit", () => {
  beforeEach(() => myCards.mockReset());

  const limited = card({ spendLimit: 40000, spent: 28500, limitCurrencyCode: "INR" });
  const renderWith = (props) =>
    render(
      <PaymentMethodField
        reportId="r1"
        expenseDate="2026-12-05"
        method="COMPANY_CARD"
        cardId="c1"
        onChange={() => {}}
        {...props}
      />
    );

  it("shows what is left of the trip limit under the chosen card", async () => {
    myCards.mockResolvedValue([limited]);
    renderWith({ amount: "5000", amountCurrencyCode: "INR" });
    expect(await screen.findByText(/₹11,500.00 left of ₹40,000.00 limit/)).toBeTruthy();
  });

  it("warns, without blocking, when this expense goes over the limit", async () => {
    myCards.mockResolvedValue([limited]);
    renderWith({ amount: "15000", amountCurrencyCode: "INR" });
    expect(await screen.findByText(/₹3,500.00/)).toBeTruthy();
    expect(screen.getByText(/You can still save it/)).toBeTruthy();
  });

  it("does not count an edited line twice", async () => {
    myCards.mockResolvedValue([limited]);
    // 28,500 already includes this line's saved 10,000: changing it to 20,000 adds 10,000 -> 38,500, within the limit.
    renderWith({ amount: "20000", amountCurrencyCode: "INR", keepCardId: "c1", savedAmount: 10000 });
    expect(await screen.findByText(/left of ₹40,000.00 limit/)).toBeTruthy();
    expect(screen.queryByText(/You can still save it/)).toBeNull();
  });

  it("skips the warning for a line in another currency", async () => {
    myCards.mockResolvedValue([limited]);
    renderWith({ amount: "15000", amountCurrencyCode: "USD" });
    expect(await screen.findByText(/left of ₹40,000.00 limit/)).toBeTruthy();
    expect(screen.queryByText(/You can still save it/)).toBeNull();
  });
});


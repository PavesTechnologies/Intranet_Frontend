import React from "react";
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import CardOverBudgetReasonModal, { cardOverBudgetMessage } from "../CardOverBudgetReasonModal";

const MESSAGE = "Company card spend takes cost center Eng over its budget by 6,000.00 (only 5,000.00 is available). "
  + "The card has already been charged, so you can still submit: give a reason for going over the budget (at least 10 characters).";

describe("CardOverBudgetReasonModal", () => {
  it("recognises only the backend's card-over-budget error", () => {
    expect(cardOverBudgetMessage({ response: { data: { message: MESSAGE } } })).toBe(MESSAGE);
    expect(cardOverBudgetMessage({ response: { data: { message: "Insufficient budget for Cost Center Eng" } } })).toBeNull();
    expect(cardOverBudgetMessage(undefined)).toBeNull();
  });

  it("shows which cost center went over and submits only a reason of 10+ characters", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    render(<CardOverBudgetReasonModal isOpen message={MESSAGE} onCancel={vi.fn()} onSubmit={onSubmit} />);

    expect(screen.getByText(/takes cost center Eng over its budget by 6,000.00/)).toBeInTheDocument();
    await user.type(screen.getByRole("textbox"), "too short");
    await user.click(screen.getByRole("button", { name: "Submit with reason" }));
    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.getByText(/at least 10 characters/)).toBeInTheDocument();

    await user.type(screen.getByRole("textbox"), " - client visit ran long");
    await user.click(screen.getByRole("button", { name: "Submit with reason" }));
    expect(onSubmit).toHaveBeenCalledWith("too short - client visit ran long");
  });
});

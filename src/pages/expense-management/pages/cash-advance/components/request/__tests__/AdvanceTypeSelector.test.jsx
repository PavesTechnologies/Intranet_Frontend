import React from "react";
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import AdvanceTypeSelector, { ADVANCE_TYPE } from "../AdvanceTypeSelector";

const carryOption = () => document.querySelector(`[data-advance-type="${ADVANCE_TYPE.ADVANCE_PLUS_CARRY_FORWARD}"]`);

describe("AdvanceTypeSelector", () => {
  it("always shows the carry-forward option, greyed out when there is no carried balance", () => {
    render(<AdvanceTypeSelector value={ADVANCE_TYPE.COMPLETE_NEW} onChange={vi.fn()} hasCarryForward={false} />);
    expect(screen.getByText("Cash Advance + Carry Forward")).toBeTruthy();
    expect(carryOption().getAttribute("aria-disabled")).toBe("true");
    expect(screen.getByText("Not available")).toBeTruthy();
  });

  it("says there is no carried-forward amount when it is clicked, and does not select it", () => {
    const onChange = vi.fn();
    render(<AdvanceTypeSelector value={ADVANCE_TYPE.COMPLETE_NEW} onChange={onChange} hasCarryForward={false} />);
    fireEvent.click(carryOption());
    expect(screen.getByRole("status").textContent).toMatch(/no carried-forward amount/);
    expect(onChange).not.toHaveBeenCalled();
  });

  it("gives the page's own reason when the balance is already in another request", () => {
    render(
      <AdvanceTypeSelector value={ADVANCE_TYPE.COMPLETE_NEW} onChange={vi.fn()} hasCarryForward={false}
        noCarryForwardReason="Your carried-forward balance is already in another request." />
    );
    fireEvent.click(carryOption());
    expect(screen.getByRole("status").textContent).toMatch(/already in another request/);
  });

  it("is selectable when a balance was carried forward", () => {
    const onChange = vi.fn();
    render(<AdvanceTypeSelector value={ADVANCE_TYPE.COMPLETE_NEW} onChange={onChange} hasCarryForward />);
    fireEvent.click(screen.getByDisplayValue(ADVANCE_TYPE.ADVANCE_PLUS_CARRY_FORWARD));
    expect(onChange).toHaveBeenCalledWith(ADVANCE_TYPE.ADVANCE_PLUS_CARRY_FORWARD);
    expect(screen.queryByText("Not available")).toBeNull();
  });
});

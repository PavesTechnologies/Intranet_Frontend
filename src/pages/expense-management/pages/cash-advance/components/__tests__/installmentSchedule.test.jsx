import React from "react";
import { describe, expect, it, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

vi.mock("@/pages/expense-management/api/recoveryApi", () => ({
  recoveryApi: { createPlan: vi.fn(), cancelPlan: vi.fn() },
}));
vi.mock("@/components/toastfy/toast", () => ({ showStatusToast: vi.fn() }));

import { recoveryApi } from "@/pages/expense-management/api/recoveryApi";
import { buildSchedule, monthsFrom, scheduleProblems, splitEvenly, withBalances } from "../installmentSchedule";
import { InstallmentPlanForm, InstallmentSchedule } from "../InstallmentPlan";

const MONTHS = [
  { value: "2026-12", label: "December 2026" },
  { value: "2027-01", label: "January 2027" },
];

describe("installment schedule maths", () => {
  it("splits evenly with the last month taking the rounding difference, so it always adds up", () => {
    expect(splitEvenly(9000, 3)).toEqual(["3000.00", "3000.00", "3000.00"]);
    expect(splitEvenly(10000, 3)).toEqual(["3333.33", "3333.33", "3333.34"]);
    expect(withBalances(buildSchedule(10000, 3, "2026-12"), 10000).sum).toBe("10000.00");
  });

  it("runs the months on across the year end", () => {
    expect(monthsFrom("2026-11", 4)).toEqual(["2026-11", "2026-12", "2027-01", "2027-02"]);
  });

  it("shows the balance left after each month", () => {
    const { rows } = withBalances(buildSchedule(9000, 3, "2026-12"), 9000);
    expect(rows.map((r) => r.balanceAfter)).toEqual(["6000.00", "3000.00", "0.00"]);
  });

  it("can be confirmed only when the months match the balance, each positive, within the limit", () => {
    expect(scheduleProblems(buildSchedule(9000, 3, "2026-12"), 9000)).toEqual([]);
    expect(scheduleProblems([{ payrollMonth: "2026-12", amount: "8000" }], 9000)[0]).toMatch(/1000.00 is not yet scheduled/);
    expect(scheduleProblems([{ payrollMonth: "2026-12", amount: "9500" }], 9000)[0]).toMatch(/500.00 more than the balance/);
    expect(scheduleProblems([{ payrollMonth: "2026-12", amount: "0" }, { payrollMonth: "2027-01", amount: "9000" }], 9000)[0])
      .toMatch(/greater than zero/);
    expect(scheduleProblems(buildSchedule(7000, 7, "2026-12"), 7000, { max: 6 })[0]).toMatch(/at most 6/);
  });
});

describe("installment plan form", () => {
  beforeEach(() => vi.clearAllMocks());

  it("shows each month, its deduction and the balance after, and sends exactly those months", async () => {
    recoveryApi.createPlan.mockResolvedValue({ planId: "p1" });
    const onCreated = vi.fn();
    render(<InstallmentPlanForm advanceId="a1" outstanding={9000} currencyCode="INR" payrollMonths={MONTHS} maxInstallments={6} onCreated={onCreated} />);

    expect(screen.getByLabelText(/Deduction for Dec 2026/)).toHaveValue(3000);
    expect(screen.getByText(/Matches the balance/)).toBeInTheDocument();
    expect(screen.getByText("Sent to Payroll on confirm")).toBeInTheDocument();

    // Editing a month that breaks the total blocks confirming.
    fireEvent.change(screen.getByLabelText(/Deduction for Jan 2027/), { target: { value: "2000" } });
    expect(screen.getByRole("button", { name: /Confirm plan/ })).toBeDisabled();
    fireEvent.change(screen.getByLabelText(/Deduction for Feb 2027/), { target: { value: "4000" } });
    expect(screen.getByRole("button", { name: /Confirm plan/ })).toBeEnabled();

    fireEvent.click(screen.getByRole("button", { name: /Confirm plan/ }));
    await waitFor(() => expect(onCreated).toHaveBeenCalled());
    expect(recoveryApi.createPlan).toHaveBeenCalledWith("a1", [
      { payrollMonth: "2026-12", amount: 3000 },
      { payrollMonth: "2027-01", amount: 2000 },
      { payrollMonth: "2027-02", amount: 4000 },
    ]);
  });

  it("the running plan shows each month's status, what Payroll deducted, and shortfalls carried in", () => {
    const plan = {
      planId: "p1", status: "ACTIVE", totalAmount: 9000, recoveredAmount: 2000, scheduledAmount: 7000, currencyCode: "INR",
      installments: [
        { installmentId: "i1", sequence: 1, payrollMonth: "2026-12", plannedAmount: 3000, status: "SHORT", requestedAmount: 3000, actualAmount: 2000 },
        { installmentId: "i2", sequence: 2, payrollMonth: "2027-01", plannedAmount: 4000, carriedInAmount: 1000, status: "SCHEDULED" },
        { installmentId: "i3", sequence: 3, payrollMonth: "2027-02", plannedAmount: 3000, status: "SCHEDULED" },
      ],
    };
    render(<InstallmentSchedule plan={plan} canCancel />);
    expect(screen.getByText("Partly deducted")).toBeInTheDocument();
    expect(screen.getByText(/incl. 1,000.00 carried in/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Cancel plan" })).toBeInTheDocument();
  });
});

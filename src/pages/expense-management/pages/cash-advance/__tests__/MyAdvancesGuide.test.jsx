import React from "react";
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import MyAdvancesGuide from "../MyAdvancesGuide";

const renderGuide = (props = {}) =>
  render(
    <MemoryRouter>
      <MyAdvancesGuide onRequestAdvance={() => {}} {...props} />
    </MemoryRouter>
  );

describe("My Advances guide", () => {
  it("shows the four sections and the advance's possible results", () => {
    renderGuide();
    for (const heading of ["Get started with Cash Advances", "Requesting and settling an advance", "How It Works", "See what's more"]) {
      expect(screen.getByRole("heading", { name: heading })).toBeTruthy();
    }
    expect(screen.getByText("Fully used, closed")).toBeTruthy();
    expect(screen.getByText("Balance repaid, deducted or carried forward")).toBeTruthy();
    expect(screen.getByText("Spent more: extra paid to you")).toBeTruthy();
    expect(screen.getByText("Deferred back to you")).toBeTruthy();
  });

  it("explains the three ways to clear a balance", () => {
    renderGuide();
    fireEvent.click(screen.getByRole("tab", { name: /Clear what's left/ }));
    expect(screen.getByText(/Repay it:/)).toBeTruthy();
    expect(screen.getByText(/Salary deduction:/)).toBeTruthy();
    expect(screen.getByText(/Carry forward: it moves to your next advance/)).toBeTruthy();
  });

  it("pages to the settlement example, whose figures add up", () => {
    renderGuide();
    fireEvent.click(screen.getByRole("button", { name: "Next example" }));
    expect(screen.getByText("₹10,000.00")).toBeTruthy();
    expect(screen.getByText("− ₹8,200.00")).toBeTruthy();
    expect(screen.getByText("− ₹1,800.00")).toBeTruthy();
    expect(screen.getByText("₹0.00")).toBeTruthy();
  });

  it("starts a request from the guide", () => {
    const onRequestAdvance = vi.fn();
    renderGuide({ onRequestAdvance });
    fireEvent.click(screen.getAllByRole("button", { name: /Request Advance/ })[0]);
    expect(onRequestAdvance).toHaveBeenCalledTimes(1);
  });
});

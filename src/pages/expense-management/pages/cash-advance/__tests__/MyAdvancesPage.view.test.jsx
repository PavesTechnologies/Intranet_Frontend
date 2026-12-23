import React from "react";
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

vi.mock("@/pages/expense-management/api/cashAdvanceApi", () => ({
  cashAdvanceApi: {
    getMyAdvances: vi.fn().mockResolvedValue({ data: { data: [] } }),
    getAll: vi.fn().mockResolvedValue({ data: { data: [] } }),
  },
}));
vi.mock("@/pages/expense-management/api/expenseReportsApi", () => ({
  expenseReportService: { getAll: vi.fn().mockResolvedValue({ data: [] }) },
}));
vi.mock("@/pages/expense-management/api/corporateCardApi", () => ({
  corporateCardApi: { myCards: vi.fn().mockResolvedValue([]) },
  formatCardDate: (d) => String(d ?? ""),
  formatCardMoney: (n) => String(n ?? ""),
}));
vi.mock("@/pages/expense-management/pages/cash-advance/useAdvanceFigures", () => ({
  useAdvanceFigures: () => ({}),
  isPaidOut: () => false,
}));

import MyAdvancesPage from "../MyAdvancesPage";

const renderPage = (entry) =>
  render(
    <MemoryRouter initialEntries={[entry]}>
      <MyAdvancesPage />
    </MemoryRouter>
  );

const guideVisible = () => screen.queryByRole("heading", { name: "Get started with Cash Advances" });

describe("My Advances: How it works toggle", () => {
  it("opens on How it works, and switches to the data and back", async () => {
    renderPage("/expense-management/cash-advance/my");
    expect(guideVisible()).toBeTruthy();
    fireEvent.click(screen.getByRole("tab", { name: /My advances/ }));
    await waitFor(() => expect(guideVisible()).toBeNull());
    fireEvent.click(screen.getByRole("tab", { name: /How it works/ }));
    await waitFor(() => expect(guideVisible()).toBeTruthy());
  });

  it("shows the guide when How it works is clicked on a page opened for one advance", async () => {
    renderPage("/expense-management/cash-advance/my?advance=abc");
    expect(guideVisible()).toBeNull();
    fireEvent.click(screen.getByRole("tab", { name: /How it works/ }));
    await waitFor(() => expect(guideVisible()).toBeTruthy());
  });

  it("shows the guide when How it works is clicked after ?view=data", async () => {
    renderPage("/expense-management/cash-advance/my?view=data");
    expect(guideVisible()).toBeNull();
    fireEvent.click(screen.getByRole("tab", { name: /How it works/ }));
    await waitFor(() => expect(guideVisible()).toBeTruthy());
  });
});

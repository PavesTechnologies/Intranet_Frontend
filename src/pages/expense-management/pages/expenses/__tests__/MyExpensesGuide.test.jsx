import React from "react";
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import PageViewToggle, { usePageView } from "@/pages/expense-management/components/page-guide/PageViewToggle";
import MyExpensesGuide from "../MyExpensesGuide";

function Harness() {
  const [view, setView] = usePageView();
  const location = useLocation();
  return (
    <>
      <PageViewToggle view={view} onChange={setView} dataLabel="My reports" />
      <p data-testid="view">{view}</p>
      <p data-testid="search">{location.search}</p>
    </>
  );
}

describe("Page view toggle", () => {
  it("starts on How it works and keeps the data choice in the URL", () => {
    render(
      <MemoryRouter initialEntries={["/expense-management/expenses/my?status=DRAFT"]}>
        <Harness />
      </MemoryRouter>
    );
    expect(screen.getByTestId("view").textContent).toBe("guide");
    expect(screen.getByRole("tab", { name: /How it works/ }).getAttribute("aria-selected")).toBe("true");

    fireEvent.click(screen.getByRole("tab", { name: /My reports/ }));
    expect(screen.getByTestId("view").textContent).toBe("data");
    expect(screen.getByTestId("search").textContent).toBe("?status=DRAFT&view=data");

    fireEvent.click(screen.getByRole("tab", { name: /How it works/ }));
    expect(screen.getByTestId("view").textContent).toBe("guide");
    expect(screen.getByTestId("search").textContent).toBe("?status=DRAFT");
  });

  it("opens the data straight from a ?view=data link", () => {
    render(
      <MemoryRouter initialEntries={["/expense-management/expenses/my?view=data"]}>
        <Harness />
      </MemoryRouter>
    );
    expect(screen.getByTestId("view").textContent).toBe("data");
  });
});

describe("My Expenses guide", () => {
  const renderGuide = (props = {}) =>
    render(
      <MemoryRouter>
        <MyExpensesGuide canManage onCreateReport={() => {}} {...props} />
      </MemoryRouter>
    );

  it("shows every section of the flow, and nothing else", () => {
    renderGuide();
    for (const heading of ["Get started with Expenses", "Ways to add your expenses", "How It Works", "See what's more"]) {
      expect(screen.getByRole("heading", { name: heading })).toBeTruthy();
    }
    expect(screen.getByText("Sent back to you")).toBeTruthy();
    expect(screen.getByText("Paid to your bank")).toBeTruthy();
    // The approval order, with the steps that can be skipped and exactly when.
    for (const step of ["Reporting manager", "Cost center owner", "Finance Executive"]) {
      expect(screen.getAllByText(step).length).toBeGreaterThan(0);
    }
    const skips = document.querySelector("[data-guide-skips]");
    expect(skips.textContent).toMatch(/The owner is your reporting manager/);
    expect(skips.textContent).toMatch(/can't be submitted/);
    // Only the cost center owner can be skipped; Finance Executive is mandatory before AP.
    expect(document.querySelectorAll("[data-skippable]").length).toBe(1);
    expect(skips.textContent).not.toMatch(/The Finance Executive already approved/);
    expect(screen.queryByText("Adjusted against advance")).toBeNull();
    for (const removed of ["Rules to know", "Understanding this page", "Statuses you will see"]) {
      expect(screen.queryByRole("heading", { name: removed })).toBeNull();
    }
  });

  it("pages through the example cards", () => {
    renderGuide();
    expect(screen.getByText("1 of 2")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Next example" }));
    expect(screen.getByText("2 of 2")).toBeTruthy();
    expect(screen.getByText("Example: an expense read from a scanned receipt")).toBeTruthy();
  });

  it("switches the ways-to-add tabs", () => {
    renderGuide();
    expect(screen.getByRole("heading", { name: "Scan a receipt (automatic)" })).toBeTruthy();
    fireEvent.click(screen.getByRole("tab", { name: /Paid by company card/ }));
    expect(screen.getByRole("heading", { name: "Expenses paid with a company card" })).toBeTruthy();
  });

  it("creates a report from the guide, and disables it for someone who can't", () => {
    const onCreateReport = vi.fn();
    const { unmount } = renderGuide({ onCreateReport });
    fireEvent.click(screen.getAllByRole("button", { name: /Create Expense Report/ })[0]);
    expect(onCreateReport).toHaveBeenCalledTimes(1);
    unmount();

    renderGuide({ canManage: false });
    expect(screen.getAllByRole("button", { name: /Create Expense Report/ })[0].disabled).toBe(true);
  });
});

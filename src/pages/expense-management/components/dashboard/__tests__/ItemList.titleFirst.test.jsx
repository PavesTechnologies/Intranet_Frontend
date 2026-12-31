import React from "react";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { MemoryRouter } from "react-router-dom";
import { ItemList } from "@/pages/expense-management/components/dashboard/DashboardWidgets";

const items = [
  { reportId: "r1", reportNumber: "EXP-2026-2027-221C3742", title: "Late-November client trip", status: "DRAFT", amount: 0, at: "2026-12-08T10:00:00", note: "Not submitted yet" },
  { reportId: "a1", reportNumber: "#3A9B7257", title: "Client visit Hyderabad", kind: "Cash advance settlement", status: "Due soon", amount: 500, at: null, note: "Due in 3 days" },
];

const renderList = (props) =>
  render(
    <MemoryRouter>
      <ItemList items={items} currency="INR" {...props} />
    </MemoryRouter>,
  );

describe("ItemList titleFirst", () => {
  it("leads with the title and type, and hides the reference number", () => {
    renderList({ titleFirst: true });
    expect(screen.getByText("Late-November client trip")).toBeInTheDocument();
    expect(screen.getByText(/Expense report/)).toBeInTheDocument();
    expect(screen.getByText("Client visit Hyderabad")).toBeInTheDocument();
    expect(screen.getByText(/Cash advance settlement/)).toBeInTheDocument();
    expect(screen.queryByText("EXP-2026-2027-221C3742")).toBeNull();
    expect(screen.queryByText("#3A9B7257")).toBeNull();
  });

  it("keeps the reference number by default, for the approver lists", () => {
    renderList({});
    expect(screen.getByText("EXP-2026-2027-221C3742")).toBeInTheDocument();
  });
});

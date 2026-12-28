import { describe, it, expect } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import SortHeader, { sortExpenses, useColumnSort } from "../SortHeader";

const rows = [
  { merchantName: "Taxi", expenseDate: "2026-12-02", amount: 250 },
  { merchantName: "Cafe", expenseDate: "2026-12-05", amount: 90 },
  { merchantName: "Hotel", expenseDate: "2026-12-01", amount: 4000 },
];

function Harness() {
  const [sort, toggle] = useColumnSort();
  return (
    <>
      <SortHeader label="Expense" sortKey="merchant" sort={sort} onSort={toggle} />
      <SortHeader label="Date" sortKey="date" sort={sort} onSort={toggle} />
      <SortHeader label="Total" sortKey="amount" sort={sort} onSort={toggle} />
      <ol>{sortExpenses(rows, sort).map((r) => <li key={r.merchantName}>{r.merchantName}</li>)}</ol>
    </>
  );
}

const order = () => screen.getAllByRole("listitem").map((li) => li.textContent);

describe("Expense table: sort by clicking a column header", () => {
  it("starts newest first and each header sorts its column, a second click reverses it", () => {
    render(<Harness />);
    expect(order()).toEqual(["Cafe", "Taxi", "Hotel"]);
    expect(screen.getByRole("button", { name: /Sort by Date, now newest first/ })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /^Sort by Total/ }));
    expect(order()).toEqual(["Hotel", "Taxi", "Cafe"]);
    fireEvent.click(screen.getByRole("button", { name: /^Sort by Total/ }));
    expect(order()).toEqual(["Cafe", "Taxi", "Hotel"]);

    fireEvent.click(screen.getByRole("button", { name: /^Sort by Expense/ }));
    expect(order()).toEqual(["Cafe", "Hotel", "Taxi"]);
  });
});

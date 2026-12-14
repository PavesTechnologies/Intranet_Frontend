import React from "react";
import { MemoryRouter } from "react-router-dom";
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import MyLedgerPage, { employeeTotals, ledgerFilters, linkFor, pageNumbers, whoseMoney } from "@/pages/expense-management/pages/ledger/MyLedgerPage";
import { applyTableFilters, emptyFilterValues } from "@/pages/expense-management/components/common/TableFilterBar";
import { ledgerApi } from "@/pages/expense-management/api/ledgerApi";

vi.mock("@/pages/expense-management/api/ledgerApi", () => ({ ledgerApi: { getMyLedger: vi.fn(), getTeamLedger: vi.fn() } }));
// Signed in as F9, a Finance user who also has expenses of their own.
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { employeeId: "F9" } }) }));

const ENTRIES = [
  { date: "2026-03-01T10:00:00", type: "ADVANCE_DISBURSED", direction: "IN", reference: "CA-001", description: "Cash advance paid to you", amountIn: 10000, runningBalance: 10000, linkType: "ADVANCE", linkId: "a1" },
  { date: "2026-03-03T10:00:00", type: "SETTLED_FROM_ADVANCE", direction: "MEMO", reference: "ER-009", description: "Bills settled from advance CA-001", memoAmount: 6000, runningBalance: 10000, linkType: "REPORT", linkId: "r9" },
  { date: "2026-03-05T10:00:00", type: "ADVANCE_RETURNED", direction: "OUT", reference: "CA-001", description: "Advance cash returned by you", amountOut: 2000, runningBalance: 8000, linkType: "ADVANCE", linkId: "a1" },
  { date: "2026-03-10T10:00:00", type: "REIMBURSEMENT_PAID", direction: "IN", reference: "ER-010", description: "Reimbursement paid to your bank", amountIn: 500, runningBalance: 8500, linkType: "REPORT", linkId: "r10" },
];
const ledger = (entries) => ({
  currencyCode: "INR", from: null, to: null, openingBalance: 0, totalIn: 10500, totalOut: 2000,
  totalSettledFromAdvance: 6000, closingBalance: 8500, entries,
});

// The table rows only (the mobile card list repeats each entry as an <li>).
const tableRows = (container) => [...container.querySelectorAll("tr[data-direction]")];
// The page opens on "How it works"; these tests are about the ledger, so they open the data view.
const renderPage = (entry = "/expense-management/ledger/my?view=data") => render(<MemoryRouter initialEntries={[entry]}><MyLedgerPage /></MemoryRouter>);

describe("MyLedgerPage", () => {
  beforeEach(() => {
    ledgerApi.getMyLedger.mockReset();
    ledgerApi.getMyLedger.mockResolvedValue({ data: { data: ledger(ENTRIES) } });
  });

  it("lists every entry with links and the opening and closing balance", async () => {
    const { container } = renderPage();
    await screen.findAllByText("Advance received");
    expect(tableRows(container)).toHaveLength(4);
    expect(screen.getAllByRole("link", { name: "ER-010" })[0].getAttribute("href")).toBe("/expense-management/expenses/reports/r10");
    expect(screen.getAllByText("Opening balance").length).toBeGreaterThan(0);
    expect(screen.getAllByText("INR 8,500.00").length).toBeGreaterThan(0);
  });

  it("sorts newest first and hides the opening and closing rows then", async () => {
    const { container } = renderPage();
    await screen.findAllByText("Advance received");
    fireEvent.change(screen.getByLabelText("Sort entries"), { target: { value: "DATE_DESC" } });
    expect(tableRows(container).map((r) => r.dataset.direction)).toEqual(["IN", "OUT", "MEMO", "IN"]);
    expect(tableRows(container)[0].textContent).toContain("ER-010");
    expect(container.querySelector("table").textContent).not.toContain("Closing balance");
  });

  it("sorts by amount", async () => {
    const { container } = renderPage();
    await screen.findAllByText("Advance received");
    fireEvent.change(screen.getByLabelText("Sort entries"), { target: { value: "AMOUNT_ASC" } });
    expect(tableRows(container)[0].textContent).toContain("ER-010");
  });

  it("pages through entries and changes the page size", async () => {
    const many = Array.from({ length: 12 }, (_, i) => ({
      ...ENTRIES[0], date: `2026-03-${String(i + 1).padStart(2, "0")}T10:00:00`, reference: `CA-${100 + i}`, linkId: `a${i}`,
    }));
    ledgerApi.getMyLedger.mockResolvedValue({ data: { data: ledger(many) } });
    const { container } = renderPage();
    await screen.findAllByText("Advance received");
    expect(tableRows(container)).toHaveLength(10);
    expect(container.querySelector("[data-page-summary]").textContent).toContain("1–10 of 12");

    fireEvent.click(screen.getByRole("button", { name: "Next page" }));
    expect(tableRows(container)).toHaveLength(2);
    expect(screen.getByRole("button", { name: "Page 2" }).getAttribute("aria-current")).toBe("page");

    fireEvent.change(screen.getByLabelText("Rows per page"), { target: { value: "25" } });
    expect(tableRows(container)).toHaveLength(12);
  });

  it("sends the chosen period to the API", async () => {
    renderPage();
    await screen.findAllByText("Advance received");
    fireEvent.change(screen.getByLabelText("From date"), { target: { value: "2026-03-01" } });
    await screen.findAllByText("Advance received");
    expect(ledgerApi.getMyLedger).toHaveBeenLastCalledWith({ from: "2026-03-01" });
  });
});

describe("ledger filters", () => {
  const defs = ledgerFilters(ENTRIES);
  const run = (values) => applyTableFilters(ENTRIES, defs, { ...emptyFilterValues(defs), ...values });

  it("filters by direction, type, search and amount", () => {
    expect(run({ direction: "OUT" }).map((e) => e.type)).toEqual(["ADVANCE_RETURNED"]);
    expect(run({ type: "REIMBURSEMENT_PAID" })).toHaveLength(1);
    expect(run({ search: "ca-001" })).toHaveLength(3);
    expect(run({ amount: { min: "1000", max: "6000" } }).map((e) => e.type)).toEqual(["SETTLED_FROM_ADVANCE", "ADVANCE_RETURNED"]);
  });

  it("offers only the types the ledger has", () => {
    const typeOptions = defs.find((f) => f.key === "type").options.map((o) => o.value);
    expect(typeOptions).not.toContain("SALARY_DEDUCTION");
    expect(typeOptions).toContain("ADVANCE_DISBURSED");
  });
});

describe("helpers", () => {
  it("maps each link type to its page", () => {
    expect(linkFor({ linkType: "ADVANCE", linkId: "x" })).toBe("/expense-management/cash-advance/x");
    expect(linkFor({ linkType: "CLAIM", linkId: "y" })).toBe("/expense-management/expenses/supplementary/y");
    expect(linkFor({ linkType: "REPORT" })).toBeNull();
  });

  it("shortens long page lists with gaps", () => {
    expect(pageNumbers(1, 3)).toEqual([1, 2, 3]);
    expect(pageNumbers(5, 10)).toEqual([1, "…", 4, 5, 6, "…", 10]);
  });
});

const TEAM = [
  { date: "2026-03-01T10:00:00", type: "ADVANCE_DISBURSED", direction: "IN", reference: "CA-001", description: "Cash advance paid out", amountIn: 10000, runningBalance: 10000, linkType: "ADVANCE", linkId: "a1", employeeId: "E1", employeeName: "Asha Rao", processedBy: "Sindhu Yanala", processedById: "F9" },
  { date: "2026-03-02T10:00:00", type: "REIMBURSEMENT_PAID", direction: "IN", reference: "ER-020", description: "Reimbursement paid to bank", amountIn: 3000, runningBalance: 13000, linkType: "REPORT", linkId: "r20", employeeId: "E2", employeeName: "Ravi Kumar", processedBy: "AP User", processedById: "AP1" },
  { date: "2026-03-04T10:00:00", type: "REIMBURSEMENT_PAID", direction: "IN", reference: "ER-030", description: "Reimbursement paid to bank", amountIn: 700, runningBalance: 13700, linkType: "REPORT", linkId: "r30", employeeId: "F9", employeeName: "Sindhu Yanala", processedBy: "AP User", processedById: "AP1" },
  { date: "2026-03-05T10:00:00", type: "SALARY_DEDUCTION", direction: "OUT", reference: "CA-001", description: "Deducted from salary", amountOut: 1500, runningBalance: 12200, linkType: "ADVANCE", linkId: "a1", employeeId: "E1", employeeName: "Asha Rao" },
];

describe("Team Ledger (Finance)", () => {
  beforeEach(() => {
    ledgerApi.getTeamLedger.mockReset();
    ledgerApi.getMyLedger.mockReset();
    ledgerApi.getTeamLedger.mockResolvedValue({ data: { data: { ...ledger(TEAM), totalIn: 13700, totalOut: 1500, closingBalance: 12200 } } });
  });

  const renderTeam = (entry = "/expense-management/ledger/team?view=data") => render(<MemoryRouter initialEntries={[entry]}><MyLedgerPage mode="team" /></MemoryRouter>);
  const whose = (container) => [...container.querySelectorAll("tr [data-whose]")].map((n) => n.textContent);

  it("says in words whose money each line is, and who processed it", async () => {
    const { container } = renderTeam();
    await screen.findAllByText("Advance paid to Asha Rao");
    expect(ledgerApi.getTeamLedger).toHaveBeenCalled();
    expect(ledgerApi.getMyLedger).not.toHaveBeenCalled();
    expect(screen.getByRole("heading", { name: "Team Ledger" })).toBeTruthy();
    expect(container.querySelector("thead").textContent).toContain("Paid out");
    expect(whose(container)).toEqual(["Advance paid to Asha Rao", "Reimbursed to Ravi Kumar", "Reimbursed to you", "Deducted from Asha Rao's salary"]);
    expect(tableRows(container)[1].textContent).toContain("Processed by AP User");
    // Advance opens the settlement page Finance can see; a report reference is plain text.
    expect(screen.getAllByRole("link", { name: "CA-001" })[0].getAttribute("href")).toBe("/expense-management/cash-advance/settlement/a1");
    expect(screen.queryByRole("link", { name: "ER-020" })).toBeNull();
  });

  it("tags the user's own money and the payments they processed", async () => {
    const { container } = renderTeam();
    await screen.findAllByText("Advance paid to Asha Rao");
    const rows = tableRows(container);
    expect(rows[0].textContent).toContain("Processed by you");
    expect(rows[2].textContent).toContain("You");
    expect(rows[1].textContent).not.toContain("Processed by you");
  });

  it("switches between whole team, processed by me and my own money", async () => {
    const { container } = renderTeam();
    await screen.findAllByText("Advance paid to Asha Rao");
    expect(screen.getByRole("tab", { name: /Whole team/ }).textContent).toContain("4");

    fireEvent.click(screen.getByRole("tab", { name: /Processed by me/ }));
    expect(whose(container)).toEqual(["Advance paid to Asha Rao"]);

    fireEvent.click(screen.getByRole("tab", { name: /My own money/ }));
    expect(whose(container)).toEqual(["Reimbursed to you"]);
    expect(container.querySelector("[data-scope-hint]").textContent).toContain("Open My Ledger");
  });

  it("shows totals per employee and filters the table by clicking a name", async () => {
    const { container } = renderTeam();
    await screen.findAllByText("Advance paid to Asha Rao");
    const card = container.querySelector("[data-employee-totals]");
    expect(card.textContent).toContain("Asha Rao");
    expect(card.textContent).toContain("INR 8,500.00");

    fireEvent.click(screen.getByRole("button", { name: /Ravi Kumar/ }));
    expect(whose(container)).toEqual(["Reimbursed to Ravi Kumar"]);
  });
});

describe("employeeTotals", () => {
  it("sums paid out, received back and net per employee, most paid out first", () => {
    const rows = employeeTotals(TEAM);
    expect(rows.map((r) => r.name)).toEqual(["Asha Rao", "Ravi Kumar", "Sindhu Yanala"]);
    expect(rows[0]).toMatchObject({ paidOut: 10000, received: 1500, net: 8500, count: 2 });
  });

  it("team filters include employee and who processed the payment", () => {
    const defs = ledgerFilters(TEAM, "team");
    const run = (values) => applyTableFilters(TEAM, defs, { ...emptyFilterValues(defs), ...values });
    expect(run({ employee: "Asha Rao" })).toHaveLength(2);
    expect(run({ processedBy: "Sindhu Yanala" }).map((e) => e.reference)).toEqual(["CA-001"]);
    expect(run({ search: "ravi" })).toHaveLength(1);
  });
});

describe("whoseMoney", () => {
  it("names the employee, or says you / your for the signed-in user", () => {
    expect(whoseMoney(TEAM[3])).toBe("Deducted from Asha Rao's salary");
    expect(whoseMoney(TEAM[3], true)).toBe("Deducted from your salary");
    expect(whoseMoney({ type: "SETTLED_FROM_ADVANCE", employeeName: "Ravi Kumar" })).toBe("Ravi Kumar's bills settled from advance");
    expect(whoseMoney({ type: "ADVANCE_RETURNED" }, true)).toBe("Advance returned by you");
  });
});

describe("Ledger: How it works view", () => {
  beforeEach(() => {
    ledgerApi.getMyLedger.mockReset();
    ledgerApi.getMyLedger.mockResolvedValue({ data: { data: ledger(ENTRIES) } });
    ledgerApi.getTeamLedger.mockReset();
    ledgerApi.getTeamLedger.mockResolvedValue({ data: { data: ledger(ENTRIES) } });
  });

  it("opens on the guide, hides the period picker, and switches to the ledger", async () => {
    render(<MemoryRouter initialEntries={["/expense-management/ledger/my"]}><MyLedgerPage /></MemoryRouter>);

    expect(screen.getByRole("heading", { name: "Get started with your Ledger" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "How It Works" })).toBeInTheDocument();
    expect(screen.queryByLabelText("From date")).toBeNull();

    fireEvent.click(screen.getByRole("tab", { name: /My Ledger/ }));
    expect(await screen.findByLabelText("From date")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Get started with your Ledger" })).toBeNull();
  });

  it("explains the team views to Finance", () => {
    render(<MemoryRouter initialEntries={["/expense-management/ledger/team"]}><MyLedgerPage mode="team" /></MemoryRouter>);

    expect(screen.getByRole("heading", { name: "Get started with the Team Ledger" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /Team views/ })).toBeInTheDocument();
  });
});

import React from "react";
import { MemoryRouter } from "react-router-dom";
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import MyLedgerPage, { billsByAdvance, pendingOf, periodPresets, ledgerFilters, ledgerLinks, ledgerRecords, mergeReportSettlements, sourceOf, linkFor, pageNumbers, relatedOf, whoseMoney } from "@/pages/expense-management/pages/ledger/MyLedgerPage";
import { applyTableFilters, emptyFilterValues } from "@/pages/expense-management/components/common/TableFilterBar";
import { ledgerApi } from "@/pages/expense-management/api/ledgerApi";

vi.mock("@/pages/expense-management/api/ledgerApi", () => ({ ledgerApi: { getMyLedger: vi.fn(), getTeamLedger: vi.fn() } }));
// Signed in as F9, a Finance user who also has expenses of their own.
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { employeeId: "F9" } }) }));

const ENTRIES = [
  { date: "2026-03-01T10:00:00", type: "ADVANCE_DISBURSED", direction: "IN", reference: "CA-001", description: "Cash advance paid to you", amountIn: 10000, runningBalance: 10000, linkType: "ADVANCE", linkId: "a1" },
  { date: "2026-03-03T10:00:00", type: "SETTLED_FROM_ADVANCE", direction: "MEMO", reference: "ER-009", description: "Bills settled from advance CA-001", memoAmount: 6000, runningBalance: 4000, linkType: "REPORT", linkId: "r9", relatedReference: "CA-001", relatedLinkType: "ADVANCE", relatedLinkId: "a1" },
  { date: "2026-03-05T10:00:00", type: "ADVANCE_RETURNED", direction: "OUT", reference: "CA-001", description: "Advance cash returned by you", amountOut: 2000, runningBalance: 2000, linkType: "ADVANCE", linkId: "a1" },
  { date: "2026-03-10T10:00:00", type: "REIMBURSEMENT_PAID", direction: "IN", reference: "ER-010", description: "Reimbursement paid to your bank", amountIn: 500, runningBalance: 2000, linkType: "REPORT", linkId: "r10" },
];
const ledger = (entries) => ({
  currencyCode: "INR", from: null, to: null, openingBalance: 0, totalIn: 10500, totalOut: 2000,
  totalSettledFromAdvance: 6000, closingBalance: 2000, entries,
  totalAdvanceReceived: 10000, totalReimbursed: 500,
});

// The table rows only (the mobile card list repeats each entry as an <li>).
const tableRows = (container) => [...container.querySelectorAll("tr[data-direction]")];
<<<<<<< HEAD
const renderPage = () => render(<MemoryRouter><MyLedgerPage initialView="date" /></MemoryRouter>);
=======
// The page opens on "How it works"; these tests are about the ledger, so they open the data view.
const renderPage = (entry = "/expense-management/ledger/my?view=data") => render(<MemoryRouter initialEntries={[entry]}><MyLedgerPage /></MemoryRouter>);
>>>>>>> cb13e4a70b3330b712aa907fafde2b2166d3d8c5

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
    expect(screen.getAllByText("INR 2,000.00").length).toBeGreaterThan(0);
  });

  it("shows Debit, Credit, Settled and Outstanding columns, with the settled amount in its own column", async () => {
    const { container } = renderPage();
    await screen.findAllByText("Advance received");
    const head = container.querySelector("thead").textContent;
    ["Debit", "Credit", "Settled", "Balance"].forEach((h) => expect(head).toContain(h));
    const memoRow = tableRows(container).find((r) => r.dataset.direction === "MEMO");
    expect(memoRow.querySelector("[data-settled]").textContent).toBe("INR 6,000.00");
    expect(tableRows(container)[0].querySelector("[data-settled]").textContent).toBe("");
  });

  it("shows only the title and type under each entry: no reference line, no related line", async () => {
    const { container } = renderPage();
    await screen.findAllByText("Advance received");
    const titleCell = tableRows(container)[0].querySelectorAll("td")[1];
    expect(titleCell.querySelector("[data-related]")).toBeNull();
    expect(titleCell.querySelector(".font-mono")).toBeNull();
    // The linked column carries the relations instead.
    const linked = (i) => tableRows(container)[i].querySelector("[data-linked]")?.textContent || "";
    expect(linked(0)).toContain("Settled by bills");
    expect(linked(1)).toContain("Advance received");
    expect(linked(3)).toBe("");
  });

  it("has no summary card; the table uses the full width", async () => {
    renderPage();
    await screen.findAllByText("Advance received");
    expect(screen.queryByRole("heading", { name: "Summary" })).toBeNull();
  });

  it("shows a report that cost more than its advance as one settled line: whole report settled, extra as debit", async () => {
    // ER-009 cost 6,090.65: 6,000 from advance CA-001, the extra 90.65 reimbursed to the bank.
    const excess = { date: "2026-03-04T10:00:00", type: "REIMBURSEMENT_PAID", direction: "IN", reference: "ER-009", description: "Reimbursement paid to your bank", amountIn: 90.65, runningBalance: 4000, linkType: "REPORT", linkId: "r9", relatedReference: "CA-001", relatedLinkType: "ADVANCE", relatedLinkId: "a1" };
    ledgerApi.getMyLedger.mockResolvedValue({ data: { data: ledger([...ENTRIES.slice(0, 2), excess, ...ENTRIES.slice(2)]) } });
    const { container } = renderPage();
    await screen.findAllByText("Advance received");
    expect(tableRows(container)).toHaveLength(4);
    const row = tableRows(container)[1];
    const cells = [...row.querySelectorAll("td")].map((td) => td.textContent);
    expect(row.querySelector("[data-settled]").textContent).toBe("INR 6,090.65");
    expect(cells[4]).toBe("INR 90.65"); // Credit: the extra the company refunded
    expect(cells[6]).toBe("INR 4,000.00 Dr"); // Balance: still to settle drops by the advance part only
    expect(row.textContent).toContain("INR 6,000.00 from advance + INR 90.65 your own money, refunded to bank");
    expect(row.querySelector("[data-outstanding-unchanged]")).toBeNull();
    expect(row.querySelector("[data-linked]").textContent).toContain("Advance received");
    // The advance links to the one settled line, carrying the whole report.
    expect(tableRows(container)[0].querySelector("[data-linked]").textContent).toContain("INR 6,090.65");
    // A direct reimbursement is left as it is.
    expect(tableRows(container)[3].querySelector("[data-outstanding-unchanged]")).not.toBeNull();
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
    fireEvent.click(screen.getByRole("button", { name: /Filters/ }));
    fireEvent.change(screen.getByLabelText("From date"), { target: { value: "2026-03-01" } });
    await screen.findAllByText("Advance received");
    expect(ledgerApi.getMyLedger).toHaveBeenLastCalledWith({ from: "2026-03-01" });
    // The period shows as a removable chip; removing it loads the whole ledger again.
    fireEvent.click(await screen.findByRole("button", { name: /Remove Period/ }));
    await screen.findAllByText("Advance received");
    expect(ledgerApi.getMyLedger).toHaveBeenLastCalledWith({});
  });

  it("lists active filters as chips and clears them all", async () => {
    renderPage();
    await screen.findAllByText("Advance received");
    fireEvent.click(screen.getByRole("button", { name: /Filters/ }));
    fireEvent.click(screen.getByRole("button", { name: "This month" }));
    await screen.findAllByRole("button", { name: /Remove Period: This month/ });
    fireEvent.click(screen.getByRole("button", { name: "Clear all" }));
    await screen.findAllByText("Advance received");
    expect(screen.queryByRole("button", { name: /Remove Period/ })).toBeNull();
    expect(ledgerApi.getMyLedger).toHaveBeenLastCalledWith({});
  });
});

describe("period presets", () => {
  it("covers this month, the last three months and the April-March financial year", () => {
    const [month, three, fy] = periodPresets(new Date(2026, 11, 14));
    expect(month).toMatchObject({ from: "2026-12-01", to: "2026-12-14" });
    expect(three).toMatchObject({ from: "2026-10-01", to: "2026-12-14" });
    expect(fy).toMatchObject({ from: "2026-04-01", to: "2026-12-14" });
    expect(periodPresets(new Date(2027, 1, 5))[2].from).toBe("2026-04-01");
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

<<<<<<< HEAD
  const renderTeam = () => render(<MemoryRouter><MyLedgerPage mode="team" initialView="date" /></MemoryRouter>);
=======
  const renderTeam = (entry = "/expense-management/ledger/team?view=data") => render(<MemoryRouter initialEntries={[entry]}><MyLedgerPage mode="team" /></MemoryRouter>);
>>>>>>> cb13e4a70b3330b712aa907fafde2b2166d3d8c5
  const whose = (container) => [...container.querySelectorAll("tr [data-whose]")].map((n) => n.textContent);

  it("says in words whose money each line is, and who processed it", async () => {
    const { container } = renderTeam();
    await screen.findAllByText("Advance paid to Asha Rao");
    expect(ledgerApi.getTeamLedger).toHaveBeenCalled();
    expect(ledgerApi.getMyLedger).not.toHaveBeenCalled();
    expect(screen.getByRole("heading", { name: "Team Ledger" })).toBeTruthy();
    expect(container.querySelector("thead").textContent).toContain("Debit");
    expect(container.querySelector("thead").textContent).toContain("Company paid employee");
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

  it("has no whose-entries tabs and no By employee panel", async () => {
    const { container } = renderTeam();
    await screen.findAllByText("Advance paid to Asha Rao");
    expect(screen.queryByRole("tab")).toBeNull();
    expect(screen.queryByText("Processed by me")).toBeNull();
    expect(container.querySelector("[data-employee-totals]")).toBeNull();
    expect(whose(container)).toHaveLength(4);
  });
});

describe("team filters", () => {
  it("team filters include employee and who processed the payment", () => {
    const defs = ledgerFilters(TEAM, "team");
    const run = (values) => applyTableFilters(TEAM, defs, { ...emptyFilterValues(defs), ...values });
    expect(run({ employee: "Asha Rao" })).toHaveLength(2);
    expect(run({ processedBy: "Sindhu Yanala" }).map((e) => e.reference)).toEqual(["CA-001"]);
    expect(run({ search: "ravi" })).toHaveLength(1);
  });
});

describe("related records", () => {
  it("names the advance for an excess reimbursement and the report for a late bill", () => {
    expect(relatedOf({ type: "REIMBURSEMENT_PAID", relatedReference: "CA-001", relatedTitle: "Client visit" }))
      .toEqual({ text: "Excess over advance", ref: "CA-001", name: "Client visit" });
    // No title: the ID is shown instead.
    expect(relatedOf({ type: "LATE_BILL_PAID", relatedReference: "ER-005" })).toEqual({ text: "Late bill for report", ref: "ER-005", name: "ER-005" });
    expect(relatedOf({ type: "ADVANCE_DISBURSED" })).toBeNull();
  });

  it("leaves the record name out of linked items", async () => {
    const titled = ENTRIES.map((e) =>
      e.type === "SETTLED_FROM_ADVANCE" ? { ...e, title: "Client visit bills", relatedTitle: "Client visit" } : e);
    ledgerApi.getMyLedger.mockResolvedValue({ data: { data: ledger(titled) } });
    const { container } = render(<MemoryRouter><MyLedgerPage initialView="date" /></MemoryRouter>);
    await screen.findAllByText("Advance received");
    expect(tableRows(container)[0].querySelector("[data-linked]").textContent).not.toContain("Client visit bills");
  });

  it("groups the bills settled from each advance, one per report", () => {
    const settle = (ref, amount) => ({ type: "SETTLED_FROM_ADVANCE", reference: ref, memoAmount: amount, relatedReference: "CA-001", relatedLinkType: "ADVANCE" });
    expect(billsByAdvance([settle("ER-1", 100), settle("ER-1", 50), settle("ER-2", 20)]).get("CA-001"))
      .toMatchObject([{ reference: "ER-1", amount: 150 }, { reference: "ER-2", amount: 20 }]);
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

<<<<<<< HEAD
describe("linked items", () => {
  beforeEach(() => {
    ledgerApi.getMyLedger.mockReset();
    ledgerApi.getMyLedger.mockResolvedValue({ data: { data: ledger(ENTRIES) } });
  });

  it("links an advance to its settled bills and returns, and each of those back to the advance", () => {
    const links = ledgerLinks(ENTRIES.map((e, seq) => ({ ...e, seq })));
    expect(links.get(0)).toEqual([{ seq: 1, label: "Settled by bills" }, { seq: 2, label: "Advance returned" }]);
    expect(links.get(1)).toEqual([{ seq: 0, label: "Advance received" }]);
    expect(links.get(2)).toEqual([{ seq: 0, label: "Advance received" }]);
    expect(links.get(3)).toBeUndefined();
  });

  it("links an excess reimbursement to its advance and to the settled part of the same report", () => {
    const excess = { type: "REIMBURSEMENT_PAID", reference: "ER-009", relatedReference: "CA-001" };
    const links = ledgerLinks([...ENTRIES.slice(0, 2), excess].map((e, seq) => ({ ...e, seq })));
    expect(links.get(2)).toEqual([{ seq: 0, label: "Advance received" }, { seq: 1, label: "Settled from advance" }]);
    expect(links.get(1)).toContainEqual({ seq: 2, label: "Excess reimbursed" });
  });

  it("jumps to the linked row in the table, opening its page, instead of navigating away", async () => {
    // 12 filler reimbursements push the settled bills onto page 2 (10 rows a page).
    const filler = Array.from({ length: 12 }, (_, i) => ({ date: "2026-03-02T10:00:00", type: "REIMBURSEMENT_PAID", direction: "IN", reference: `ER-1${i}`, amountIn: 1, runningBalance: 10000 }));
    ledgerApi.getMyLedger.mockResolvedValue({ data: { data: ledger([ENTRIES[0], ...filler, ...ENTRIES.slice(1)]) } });
    const { container } = renderPage();
    await screen.findAllByText("Advance received");
    const advanceRow = tableRows(container)[0];
    expect(container.querySelector("thead").textContent).toContain("Linked item");
    fireEvent.click(advanceRow.querySelector("[data-linked] button"));
    const target = await screen.findAllByText("ER-009");
    expect(target.length).toBeGreaterThan(0);
    const row = container.querySelector('tr[data-seq="13"]');
    expect(row).not.toBeNull();
    expect(row.className).toContain("ring-amber-400");
    expect(screen.getByRole("button", { name: "Page 2" }).getAttribute("aria-current")).toBe("page");
  });
});

describe("mergeReportSettlements", () => {
  it("merges only a report that has both settled bills and an excess reimbursement", () => {
    const rows = [
      { seq: 0, type: "SETTLED_FROM_ADVANCE", reference: "ER-1", linkId: "r1", memoAmount: 2000, relatedReference: "CA-1", relatedLinkType: "ADVANCE", runningBalance: 0 },
      { seq: 1, type: "REIMBURSEMENT_PAID", reference: "ER-1", linkId: "r1", amountIn: 90.65, relatedReference: "CA-1", runningBalance: 0 },
      { seq: 2, type: "SETTLED_FROM_ADVANCE", reference: "ER-2", linkId: "r2", memoAmount: 500, relatedReference: "CA-2", relatedLinkType: "ADVANCE", runningBalance: 0 },
      { seq: 3, type: "REIMBURSEMENT_PAID", reference: "ER-3", linkId: "r3", amountIn: 40, runningBalance: 0 },
    ];
    const out = mergeReportSettlements(rows);
    expect(out.map((e) => e.seq)).toEqual([0, 2, 3]);
    expect(out[0]).toMatchObject({ merged: true, memoAmount: 2090.65, amountIn: 90.65, fromAdvance: 2000, excessAmount: 90.65 });
    expect(out[1].merged).toBeUndefined();
  });
});

describe("cash advance or direct expense", () => {
  beforeEach(() => {
    ledgerApi.getMyLedger.mockReset();
    ledgerApi.getMyLedger.mockResolvedValue({ data: { data: ledger(ENTRIES) } });
  });

  it("classifies each line", () => {
    expect(sourceOf({ type: "ADVANCE_DISBURSED" })).toBe("ADVANCE");
    expect(sourceOf({ type: "SETTLED_FROM_ADVANCE" })).toBe("ADVANCE");
    expect(sourceOf({ type: "SALARY_DEDUCTION" })).toBe("ADVANCE");
    expect(sourceOf({ type: "REIMBURSEMENT_PAID", relatedReference: "CA-1" })).toBe("ADVANCE");
    expect(sourceOf({ type: "REIMBURSEMENT_PAID" })).toBe("DIRECT");
    expect(sourceOf({ type: "LATE_BILL_PAID" })).toBeNull();
  });

  it("tags every row and says a direct expense has no advance to link to", async () => {
    const { container } = renderPage();
    await screen.findAllByText("Advance received");
    const tag = (i) => tableRows(container)[i].querySelector("[data-source]")?.textContent;
    expect([0, 1, 2, 3].map(tag)).toEqual(["Cash advance", "Cash advance", "Cash advance", "Direct expense"]);
    expect(tableRows(container)[3].querySelector("[data-linked-none]").textContent).toBe("Direct expenseNot linked to any cash advance");
  });
});

describe("record view", () => {
  // CA-001: 10,000 advance; ER-009 cost 6,090.65 (6,000 from the advance + 90.65 extra); 2,000 returned.
  // ER-010: a direct expense.
  const excess = { date: "2026-03-04T10:00:00", type: "REIMBURSEMENT_PAID", direction: "IN", reference: "ER-009", amountIn: 90.65, runningBalance: 4000, linkType: "REPORT", linkId: "r9", relatedReference: "CA-001", relatedLinkType: "ADVANCE", relatedLinkId: "a1" };
  const withExcess = [...ENTRIES.slice(0, 2), excess, ...ENTRIES.slice(2)];
  const recordRows = (container) => [...container.querySelectorAll("tr[data-record]")];

  beforeEach(() => {
    localStorage.clear();
    ledgerApi.getMyLedger.mockReset();
    ledgerApi.getMyLedger.mockResolvedValue({ data: { data: ledger(withExcess) } });
  });

  it("groups lines into one record per cash advance and per direct expense, with totals", () => {
    const recs = ledgerRecords(mergeReportSettlements(withExcess.map((e, seq) => ({ ...e, seq }))));
    expect(recs).toHaveLength(2);
    expect(recs[0]).toMatchObject({ kind: "ADVANCE", reference: "CA-001", received: 10000, settled: 6090.65, reimbursed: 90.65, returned: 2000, outstanding: 2000, status: "Partly settled" });
    expect(recs[0].steps.map((s) => s.type)).toEqual(["ADVANCE_DISBURSED", "SETTLED_FROM_ADVANCE", "ADVANCE_RETURNED"]);
    // Credit: the company paid 10,000 + 90.65. Debit: 6,090.65 of trip bills + 2,000 cash back. 2,000 still to settle.
    expect(recs[0]).toMatchObject({ debit: 8090.65, credit: 10090.65, balance: 2000 });
    expect(recs[0].lines.map((l) => [l.particulars, l.debit, l.credit, l.balance])).toEqual([
      ["Advance received", null, 10000, 10000],
      ["Trip bills settled", 6090.65, null, 3909.35],
      ["Extra reimbursed to bank", null, 90.65, 4000],
      ["Cash returned", 2000, null, 2000],
    ]);
    // A direct expense: trip bills spent (Dr) and paid to the bank (Cr) square off.
    expect(recs[1]).toMatchObject({ debit: 500, credit: 500, balance: 0, cols: { advance: 0, reimbursed: 500, bills: 500, returned: 0 } });
    expect(recs[0].cols).toEqual({ advance: 10000, reimbursed: 90.65, bills: 6090.65, returned: 2000 });
    expect(recs[1]).toMatchObject({ kind: "DIRECT", reference: "ER-010", reimbursed: 500, outstanding: null, status: "Reimbursed" });
  });

  it("calls an advance cleared once bills and returns cover it", () => {
    const rows = [
      { seq: 0, date: "2026-11-03", type: "ADVANCE_DISBURSED", direction: "IN", reference: "ADV-2", amountIn: 2000 },
      { seq: 1, date: "2026-12-01", type: "SETTLED_FROM_ADVANCE", direction: "MEMO", reference: "EXP-2", memoAmount: 1785.3, relatedReference: "ADV-2", relatedLinkType: "ADVANCE" },
      { seq: 2, date: "2026-12-01", type: "SALARY_DEDUCTION", direction: "OUT", reference: "ADV-2", amountOut: 214.7 },
    ];
    expect(ledgerRecords(rows)[0]).toMatchObject({ outstanding: 0, status: "Cleared", returned: 214.7 });
  });

  it("opens by record, shows the steps with their dates on click, and switches to the date view", async () => {
    const { container } = render(<MemoryRouter><MyLedgerPage /></MemoryRouter>);
    await screen.findByRole("button", { name: "By record" });
    await screen.findAllByText("Cash advance");
    expect(recordRows(container)).toHaveLength(2);
    const adv = recordRows(container)[0];
    // Short headings; the meaning is on hover.
    expect(container.querySelector('[data-group="debit"]').textContent).toBe("Debit");
    expect(container.querySelector('[data-group="debit"]').getAttribute("title")).toBe("You spent / paid back");
    expect(container.querySelector('[data-group="credit"]').getAttribute("title")).toBe("Company paid you");
    const col = (k) => adv.querySelector(`[data-col="${k}"]`).textContent;
    expect([col("advance"), col("reimbursed"), col("bills"), col("returned")]).toEqual(["INR 10,000.00", "INR 90.65", "INR 6,090.65", "INR 2,000.00"]);
    expect(adv.querySelector("[data-balance]").textContent).toBe("INR 2,000.00 Dr");
    expect(adv.querySelector("[data-status]").textContent).toBe("Partly settled");
    expect(container.querySelector("tr[data-record-line]")).toBeNull();
    fireEvent.click(adv);
    const lines = [...container.querySelectorAll("tr[data-record-line]")].map((tr) => [...tr.querySelectorAll("td")].map((td) => td.textContent));
    expect(lines[0]).toEqual([expect.stringContaining("01 Mar 2026"), "", "INR 10,000.00", "", "", "", "INR 10,000.00 Dr", ""]);
    expect(lines[0][0]).toContain("By Advance received");
    expect(lines[1][0]).toContain("To Trip bills settled");
    expect(lines[1][4]).toBe("INR 6,090.65");
    expect(lines[2][3]).toBe("INR 90.65"); // extra reimbursed, in the Reimbursed column
    expect(lines[3]).toEqual([expect.stringContaining("To Cash returned"), "", "", "", "", "INR 2,000.00", "INR 2,000.00 Dr", ""]);
    expect(recordRows(container)[1].querySelector("[data-source]").textContent).toBe("Direct expense");
    fireEvent.click(screen.getByRole("button", { name: "By date" }));
    expect(container.querySelectorAll("tr[data-direction]").length).toBe(4);
    expect(localStorage.getItem("xms.ledger.view.employee")).toBe("date");
  });
});

describe("what is done with the remaining balance", () => {
  const adv = (ref, amount, seq, date = "2026-11-21T10:00:00") => ({ seq, date, type: "ADVANCE_DISBURSED", direction: "IN", reference: ref, amountIn: amount, linkType: "ADVANCE", linkId: ref });
  const bills = (ref, amount, seq) => ({ seq, date: "2026-12-01T10:00:00", type: "SETTLED_FROM_ADVANCE", direction: "MEMO", reference: `EXP-${seq}`, memoAmount: amount, relatedReference: ref, relatedLinkType: "ADVANCE" });

  it("carries a balance forward: Dr on the advance it left, Cr on the advance that took it in", () => {
    const recs = ledgerRecords(
      [adv("ADV-1", 2000, 0), bills("ADV-1", 1500, 1), adv("ADV-2", 1000, 2, "2026-12-10T10:00:00")],
      [
        { reference: "ADV-1", advanceId: "a1", carriedIn: 0, carriedOut: 500, carryForwardHeld: 0, deductions: [] },
        { reference: "ADV-2", advanceId: "a2", carriedIn: 500, carriedOut: 0, carryForwardHeld: 0, deductions: [] },
      ],
    );
    const [one, two] = recs;
    expect(one).toMatchObject({ balance: 0, outstanding: 0, status: "Cleared", cols: { bills: 1500, returned: 500, advance: 2000, reimbursed: 0 } });
    expect(one.lines.at(-1)).toMatchObject({ particulars: "Balance carried forward", debit: 500 });
    expect(two).toMatchObject({ balance: 1500, cols: { advance: 1500 } });
    expect(two.lines.find((l) => l.step.type === "BROUGHT_FORWARD")).toMatchObject({ particulars: "Balance brought forward from an earlier advance", credit: 500 });
  });

  it("keeps a held carry-forward on the balance until the next advance takes it, and says so in a note", () => {
    const [r] = ledgerRecords([adv("ADV-1", 2000, 0), bills("ADV-1", 1500, 1)],
      [{ reference: "ADV-1", carriedIn: 0, carriedOut: 500, carryForwardHeld: 500, deductions: [] }]);
    expect(r).toMatchObject({ balance: 500, status: "Partly settled" });
    expect(r.lines.some((l) => l.particulars === "Balance carried forward")).toBe(false);
    expect(pendingOf(r)).toEqual([{ key: "held", when: "Pending", label: "To Carry forward (held for next advance)", amount: 500 }]);
  });

  it("lists salary deductions still to come", () => {
    const [r] = ledgerRecords([adv("ADV-1", 2000, 0), bills("ADV-1", 1500, 1)],
      [{ reference: "ADV-1", carriedIn: 0, carriedOut: 0, carryForwardHeld: 0, deductions: [{ payrollMonth: "2027-01", amount: 300, status: "SCHEDULED" }, { payrollMonth: "2027-02", amount: 200, status: "REQUESTED" }] }]);
    expect(r).toMatchObject({ balance: 500, status: "Partly settled" });
    expect(pendingOf(r).map((x) => [x.when, x.label, x.amount])).toEqual([
      ["Jan 2027", "To Salary deduction (scheduled)", 300],
      ["Feb 2027", "To Salary deduction (sent to payroll)", 200],
    ]);
  });

  it("shows the note on the record row and the scheduled deductions when opened", async () => {
    ledgerApi.getMyLedger.mockReset();
    ledgerApi.getMyLedger.mockResolvedValue({ data: { data: {
      ...ledger([adv("ADV-1", 2000, 0), bills("ADV-1", 1500, 1)].map(({ seq, ...e }) => e)),
      advances: [{ reference: "ADV-1", carriedIn: 0, carriedOut: 0, carryForwardHeld: 0, deductions: [{ payrollMonth: "2027-01", amount: 500, status: "SCHEDULED" }] }],
    } } });
    localStorage.clear();
    const { container } = render(<MemoryRouter><MyLedgerPage /></MemoryRouter>);
    await screen.findAllByText("Cash advance");
    const row = container.querySelector("tr[data-record]");
    expect(row.querySelector("[data-balance-notes]")).toBeNull(); // no extra text on the row
    expect(row.querySelector("[data-type]").textContent).toBe("Cash advance");
    expect(row.querySelector("[data-status]").textContent).toBe("Partly settled");
    expect(row.querySelector("[data-balance]").textContent).toBe("INR 500.00 Dr");
    fireEvent.click(row);
    expect(container.querySelector("tr[data-scheduled]").textContent).toContain("Jan 2027");
=======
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
>>>>>>> cb13e4a70b3330b712aa907fafde2b2166d3d8c5
  });
});

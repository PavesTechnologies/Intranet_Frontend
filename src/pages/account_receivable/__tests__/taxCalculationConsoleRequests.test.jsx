import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

vi.mock("../services/taxCalculationService", () => ({
  getTaxPipelinePage: vi.fn(),
  EMPTY_TAX_PIPELINE_SUMMARY: {
    stageCounts: {},
    stageAmounts: {},
    totalValue: [],
    totalTax: [],
    grandTotal: [],
    effectiveRate: null,
    primaryCurrency: "USD",
    billingTypeCount: 0,
    taxRegionCount: 0,
    months: [],
    waiting: null,
  },
  EMPTY_TAX_PIPELINE_OPTIONS: { clients: [], billingTypes: [], taxRegions: [], months: [] },
}));

vi.mock("../../../components/toastfy/toast", () => ({
  showStatusToast: vi.fn(),
}));

import TaxCalculationConsole from "../components/tax_calculation/TaxCalculationConsole";
import { getTaxPipelinePage } from "../services/taxCalculationService";

const occurrenceRow = {
  source: "OCCURRENCE",
  key: "occurrence-sch-1",
  billingScheduleId: "sch-1",
  billingConfigurationId: "cfg-1",
  periodNumber: 3,
  projectName: "Helios Rollout",
  projectCode: "HEL",
  clientName: "Contoso Pvt",
  billingType: "Recurring",
  periodStartDate: "2026-11-01",
  periodEndDate: "2026-11-30",
  billingDate: "2026-11-30",
  amount: 50000,
  currencyCode: "INR",
  taxRegionName: "India (Standard)",
  periodStatus: "TAX_PENDING",
  stage: "TAXABLE",
  invoiced: false,
};

const snapshotRow = {
  source: "SNAPSHOT",
  key: "snapshot-snap-1",
  snapshotId: "snap-1",
  snapshotNumber: "BS-0001",
  projectName: "Apollo Platform",
  projectCode: "APL-1",
  clientName: "Northwind Ltd",
  billingType: "Time & Material",
  periodStartDate: "2026-10-01",
  periodEndDate: "2026-10-31",
  billingDate: "2026-10-31",
  amount: 120000,
  totalTaxAmount: 21600,
  grandTotal: 141600,
  currencyCode: "INR",
  taxRegionName: "India (Standard)",
  snapshotStatus: "TAX_COMPLETED",
  stage: "TAX_CALCULATED",
};

const answer = (overrides = {}) => ({
  rows: [occurrenceRow, snapshotRow],
  pagination: { page: 1, size: 10, totalElements: 24, totalPages: 3 },
  filteredStageCounts: { ALL: 24, UPCOMING: 10, TAXABLE: 8, TAX_CALCULATED: 4, INVOICED: 2 },
  filteredTotal: 24,
  summary: {
    stageCounts: { ALL: 24, UPCOMING: 10, TAXABLE: 8, TAX_CALCULATED: 4, INVOICED: 2 },
    stageAmounts: {},
    totalValue: [{ currency: "INR", total: 170000 }],
    totalTax: [{ currency: "INR", total: 21600 }],
    grandTotal: [{ currency: "INR", total: 191600 }],
    effectiveRate: 18,
    primaryCurrency: "INR",
    billingTypeCount: 2,
    taxRegionCount: 1,
    months: [],
    waiting: null,
  },
  options: {
    clients: ["Contoso Pvt", "Northwind Ltd"],
    billingTypes: ["Recurring", "Time & Material"],
    taxRegions: ["India (Standard)"],
    months: ["2026-11", "2026-10"],
  },
  ...overrides,
});

const renderConsole = () =>
  render(
    <MemoryRouter>
      <TaxCalculationConsole />
    </MemoryRouter>
  );

const lastCall = () => getTaxPipelinePage.mock.calls.at(-1)[0];

describe("TaxCalculationConsole", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getTaxPipelinePage.mockResolvedValue(answer());
  });

  it("loads the whole workspace with one request", async () => {
    renderConsole();

    await waitFor(() => expect(getTaxPipelinePage).toHaveBeenCalledTimes(1));
    expect(lastCall()).toMatchObject({ page: 1, size: 10, stage: "ALL" });
  });

  it("does not keep refetching while the page sits idle", async () => {
    renderConsole();

    await waitFor(() => expect(getTaxPipelinePage).toHaveBeenCalledTimes(1));
    // Longer than the search debounce (SearchInput 300 ms, console 350 ms)
    // several times over: an idle page must stay at one request.
    await new Promise((resolve) => setTimeout(resolve, 1500));
    expect(getTaxPipelinePage).toHaveBeenCalledTimes(1);
  });

  it("typing in search sends one request after the pause, not one per key", async () => {
    renderConsole();
    await waitFor(() => expect(getTaxPipelinePage).toHaveBeenCalledTimes(1));

    const box = screen.getByPlaceholderText(/Search project, client/i);
    fireEvent.change(box, { target: { value: "H" } });
    fireEvent.change(box, { target: { value: "He" } });
    fireEvent.change(box, { target: { value: "Hel" } });

    await waitFor(() => expect(getTaxPipelinePage).toHaveBeenCalledTimes(2));
    expect(lastCall()).toMatchObject({ search: "Hel", page: 1 });
    await new Promise((resolve) => setTimeout(resolve, 1000));
    expect(getTaxPipelinePage).toHaveBeenCalledTimes(2);
  });

  it("renders the page the server returned, for both billing types", async () => {
    renderConsole();

    expect((await screen.findAllByText(/Helios Rollout/i)).length).toBeGreaterThan(0);
    expect((await screen.findAllByText(/Apollo Platform/i)).length).toBeGreaterThan(0);
  });

  it("reports the server's total rather than the page length", async () => {
    renderConsole();

    // 2 rows on this page, 24 in the filtered pipeline.
    expect(await screen.findByText(/2 of 24 records/i)).toBeInTheDocument();
  });

  it("asks the server for the next page instead of slicing locally", async () => {
    renderConsole();
    await waitFor(() => expect(getTaxPipelinePage).toHaveBeenCalledTimes(1));

    fireEvent.click(screen.getByRole("button", { name: /next/i }));

    await waitFor(() => expect(getTaxPipelinePage).toHaveBeenCalledTimes(2));
    expect(lastCall()).toMatchObject({ page: 2 });
  });

  it("sends the stage tab to the server and returns to the first page", async () => {
    renderConsole();
    await waitFor(() => expect(getTaxPipelinePage).toHaveBeenCalledTimes(1));

    fireEvent.change(screen.getByTitle("Stage"), { target: { value: "TAXABLE" } });

    await waitFor(() => expect(lastCall()).toMatchObject({ stage: "TAXABLE", page: 1 }));
  });

  it("sends a dropdown filter to the server", async () => {
    renderConsole();
    await waitFor(() => expect(getTaxPipelinePage).toHaveBeenCalledTimes(1));

    fireEvent.change(screen.getByTitle("Client"), { target: { value: "Contoso Pvt" } });

    await waitFor(() => expect(lastCall()).toMatchObject({ client: "Contoso Pvt", page: 1 }));
  });

  it("fills the dropdowns from the server's options, not from the page of rows", async () => {
    renderConsole();
    await waitFor(() => expect(getTaxPipelinePage).toHaveBeenCalledTimes(1));

    const clientSelect = await screen.findByTitle("Client");
    expect([...clientSelect.options].map((o) => o.value))
      .toEqual(["ALL", "Contoso Pvt", "Northwind Ltd"]);
  });

  it("sends the sort column to the server", async () => {
    renderConsole();
    await waitFor(() => expect(getTaxPipelinePage).toHaveBeenCalledTimes(1));

    fireEvent.click(screen.getByTitle(/sort by amount/i));

    await waitFor(() => expect(lastCall()).toMatchObject({ sortKey: "amount", direction: "asc" }));
  });

  it("shows the server's pipeline counts above the table", async () => {
    renderConsole();

    // "Billing in pipeline" reads the summary's ALL count, not the page length.
    expect((await screen.findAllByText("24")).length).toBeGreaterThan(0);
  });

  it("still renders when the request fails", async () => {
    getTaxPipelinePage.mockRejectedValue(new Error("boom"));
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});

    renderConsole();

    await waitFor(() => expect(getTaxPipelinePage).toHaveBeenCalledTimes(1));
    expect(await screen.findByText(/No billing records/i)).toBeInTheDocument();
    consoleError.mockRestore();
  });
});

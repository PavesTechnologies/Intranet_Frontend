import React from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { configure, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import Overview from "../pages/Overview";
import {
  getBillingConfigurationsPage,
  getBillingConfigurationOverviewStats,
} from "../services/billingConfigService";

configure({ asyncUtilTimeout: 4000 });

vi.mock("../services/billingConfigService", async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    getBillingConfigurationsPage: vi.fn(),
    getBillingConfigurationOverviewStats: vi.fn(),
    deactivateBillingConfiguration: vi.fn(),
    deleteBillingConfiguration: vi.fn(),
  };
});
vi.mock("../../../components/toastfy/toast", () => ({ showStatusToast: vi.fn() }));

const CLIENT_ID = "11111111-1111-1111-1111-111111111111";
const BILLING_TYPE_ID = "22222222-2222-2222-2222-222222222222";

/** One normalized overview row, as the service hands it to the page. */
const row = (id, projectName) => ({
  id,
  billingConfigurationId: id,
  projectName,
  projectCode: `P-${id}`,
  client: "Acme Corp",
  clientId: CLIENT_ID,
  billingType: "Fixed Price",
  billingTypeName: "Fixed Price",
  billingFrequency: "Monthly",
  approvalStatus: "APPROVED",
  approvalStatusLabel: "Approved",
  billingStatus: "ACTIVE",
  billingStatusLabel: "Active",
  setupMode: "EXISTING",
  source: "Enterprise",
  lastUpdated: "01 Jun 2026",
  lastUpdatedAt: "2026-06-01T09:00:00",
});

// 24 configurations in total, 10 on the page — the whole point of the change is
// that the other 14 never cross the wire.
const STATS = {
  total: 24,
  DRAFT: 3,
  PENDING_APPROVAL: 2,
  APPROVED: 18,
  REJECTED: 1,
  ACTIVE: 15,
  INACTIVE: 8,
  EXPIRED: 1,
  enterprise: 24,
  standalone: 0,
  expenseBilling: 4,
  clients: 5,
  billingTypes: [{ name: "Fixed Price", count: 20 }],
  clientOptions: [{ value: CLIENT_ID, label: "Acme Corp" }],
  billingTypeOptions: [{ value: BILLING_TYPE_ID, label: "Fixed Price" }],
};

const pageResult = (rows, { page = 1, totalElements = 24, totalPages = 3 } = {}) => ({
  configurations: rows,
  pagination: { page, size: 10, totalElements, totalPages },
});

const firstPageRows = Array.from({ length: 10 }, (_, i) => row(String(i + 1), `Project ${i + 1}`));

const renderOverview = () =>
  render(
    <MemoryRouter>
      <Overview />
    </MemoryRouter>
  );

// The table and the mobile card list render the same row, so every row lookup
// is a *All* query.
const findRow = (name) => screen.findAllByText(name);

/** The arguments of the most recent page request. */
const lastPageRequest = () =>
  getBillingConfigurationsPage.mock.calls[getBillingConfigurationsPage.mock.calls.length - 1][0];

beforeEach(() => {
  vi.clearAllMocks();
  getBillingConfigurationOverviewStats.mockResolvedValue(STATS);
  getBillingConfigurationsPage.mockResolvedValue(pageResult(firstPageRows));
});

afterEach(() => {
  vi.useRealTimers();
});

describe("Project Billing Setup overview — server-side pagination", () => {
  it("asks for the first page of 10 and renders only those rows", async () => {
    renderOverview();

    await waitFor(() => expect(getBillingConfigurationsPage).toHaveBeenCalled());
    expect(lastPageRequest()).toMatchObject({ page: 1, size: 10 });

    await findRow("Project 1");
    expect(screen.getAllByText("Project 10").length).toBeGreaterThan(0);
    // The 11th configuration lives on page 2 and must not have been fetched.
    expect(screen.queryAllByText("Project 11")).toHaveLength(0);
  });

  it("reports the server's total, not the number of rows on screen", async () => {
    renderOverview();

    expect(await screen.findByText("Showing 10 of 24 configurations")).toBeInTheDocument();
  });

  it("takes the KPI counts from the stats endpoint, which covers every configuration", async () => {
    renderOverview();

    await waitFor(() => expect(getBillingConfigurationOverviewStats).toHaveBeenCalledTimes(1));
    // 24 total, although the page only holds 10 rows.
    const allTab = await screen.findByRole("tab", { name: /^All/ });
    expect(within(allTab).getByText("24")).toBeInTheDocument();
    expect(within(await screen.findByRole("tab", { name: /^Draft/ })).getByText("3")).toBeInTheDocument();
  });

  it("requests the next page from the server rather than slicing a loaded list", async () => {
    renderOverview();
    await findRow("Project 1");

    getBillingConfigurationsPage.mockResolvedValue(
      pageResult([row("11", "Project 11")], { page: 2 })
    );
    fireEvent.click(screen.getByRole("button", { name: "Next page" }));

    await waitFor(() => expect(lastPageRequest()).toMatchObject({ page: 2 }));
    expect(await findRow("Project 11")).not.toHaveLength(0);
  });

  it("sends a status tab as a filter and returns to the first page", async () => {
    renderOverview();
    await findRow("Project 1");

    fireEvent.click(screen.getByRole("button", { name: "Next page" }));
    await waitFor(() => expect(lastPageRequest()).toMatchObject({ page: 2 }));

    fireEvent.click(screen.getByRole("tab", { name: /^Draft/ }));

    await waitFor(() =>
      expect(lastPageRequest()).toMatchObject({ page: 1, approvalStatus: "DRAFT", billingStatus: "ALL" })
    );
  });

  it("sends a configuration-status tab as billingStatus, not approvalStatus", async () => {
    renderOverview();
    await findRow("Project 1");

    fireEvent.click(screen.getByRole("tab", { name: /^Expired/ }));

    await waitFor(() =>
      expect(lastPageRequest()).toMatchObject({ billingStatus: "EXPIRED", approvalStatus: "ALL" })
    );
  });

  it("offers every client and billing type in the dropdowns, not just the page's, and filters by id", async () => {
    renderOverview();
    await findRow("Project 1");

    const clientSelect = screen.getByTitle("Client");
    expect(within(clientSelect).getByRole("option", { name: "Acme Corp" })).toBeInTheDocument();

    fireEvent.change(clientSelect, { target: { value: CLIENT_ID } });
    await waitFor(() => expect(lastPageRequest()).toMatchObject({ clientId: CLIENT_ID, page: 1 }));

    fireEvent.change(screen.getByTitle("Billing type"), { target: { value: BILLING_TYPE_ID } });
    await waitFor(() => expect(lastPageRequest()).toMatchObject({ billingTypeId: BILLING_TYPE_ID }));
  });

  it("debounces the search box into a single request", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    renderOverview();
    await findRow("Project 1");

    const callsBefore = getBillingConfigurationsPage.mock.calls.length;
    const searchBox = screen.getByPlaceholderText("Search by project, code or client...");
    fireEvent.change(searchBox, { target: { value: "a" } });
    fireEvent.change(searchBox, { target: { value: "at" } });
    fireEvent.change(searchBox, { target: { value: "atlas" } });

    // Nothing has gone out yet — the user is still typing.
    expect(getBillingConfigurationsPage.mock.calls.length).toBe(callsBefore);

    await vi.advanceTimersByTimeAsync(400);
    await waitFor(() => expect(lastPageRequest()).toMatchObject({ search: "atlas", page: 1 }));
    // One request for the whole burst, not one per keystroke.
    expect(getBillingConfigurationsPage.mock.calls.length).toBe(callsBefore + 1);
  });

  it("asks the server to sort, rather than reordering the page in the browser", async () => {
    renderOverview();
    await findRow("Project 1");

    fireEvent.click(screen.getByRole("button", { name: /Client \/ Project/ }));
    await waitFor(() =>
      expect(lastPageRequest()).toMatchObject({ sortKey: "clientProject", direction: "asc", page: 1 })
    );

    fireEvent.click(screen.getByRole("button", { name: /Client \/ Project/ }));
    await waitFor(() => expect(lastPageRequest()).toMatchObject({ sortKey: "clientProject", direction: "desc" }));

    // A third click returns to the page's default order.
    fireEvent.click(screen.getByRole("button", { name: /Client \/ Project/ }));
    await waitFor(() => expect(lastPageRequest()).toMatchObject({ sortKey: null }));
  });

  it("clears every filter back to an unfiltered first page", async () => {
    renderOverview();
    await findRow("Project 1");

    fireEvent.click(screen.getByRole("tab", { name: /^Draft/ }));
    await waitFor(() => expect(lastPageRequest()).toMatchObject({ approvalStatus: "DRAFT" }));

    fireEvent.click(screen.getByTitle(/Clear all search/));

    await waitFor(() =>
      expect(lastPageRequest()).toMatchObject({
        page: 1,
        approvalStatus: "ALL",
        billingStatus: "ALL",
        clientId: "ALL",
        billingTypeId: "ALL",
        search: "",
      })
    );
  });

  /**
   * The server marks a row whose configuration has already invoiced the client
   * (BillingConfigurationSummaryDto.invoiceSentToClient) and refuses its
   * deactivation. The action stays on the menu, disabled with the reason, so the
   * user is told before clicking rather than by an error afterwards.
   */
  it("disables Deactivate on a setup whose invoice has already been sent to the client", async () => {
    const invoiced = { ...row("1", "Project 1"), invoiceSentToClient: true };
    const untouched = { ...row("2", "Project 2"), invoiceSentToClient: false };
    getBillingConfigurationsPage.mockResolvedValue(
      pageResult([invoiced, untouched], { totalElements: 2, totalPages: 1 })
    );
    renderOverview();
    await findRow("Project 1");

    fireEvent.click(screen.getAllByRole("button", { name: "Row actions" })[0]);

    const blocked = await screen.findByRole("menuitem", { name: /Deactivate/ });
    expect(blocked).toBeDisabled();
    expect(blocked).toHaveAttribute("title", expect.stringContaining("already been sent to the client"));
  });

  it("leaves Deactivate available on a setup that has not invoiced the client", async () => {
    getBillingConfigurationsPage.mockResolvedValue(
      pageResult([{ ...row("2", "Project 2"), invoiceSentToClient: false }],
        { totalElements: 1, totalPages: 1 })
    );
    renderOverview();
    await findRow("Project 2");

    fireEvent.click(screen.getAllByRole("button", { name: "Row actions" })[0]);

    expect(await screen.findByRole("menuitem", { name: /Deactivate/ })).toBeEnabled();
  });

  it("shows the empty state when the server returns no rows for the filters", async () => {
    getBillingConfigurationsPage.mockResolvedValue(
      pageResult([], { totalElements: 0, totalPages: 1 })
    );
    renderOverview();

    expect(await screen.findByText("No billing configurations found")).toBeInTheDocument();
  });
});

import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

// The dashboard opens on its data; How it works (?view=guide) follows the user's roles. Roles are switched per test through this variable.
let currentRoles = [];

vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({
    user: { name: "Test User", employeeId: "T001" },
    hasRole: (roles) => roles.some((r) => currentRoles.includes(r)),
  }),
}));

vi.mock("react-router-dom", async () => ({
  ...(await vi.importActual("react-router-dom")),
  useNavigate: () => vi.fn(),
}));

vi.mock("@/pages/expense-management/api/expenseReportsApi", () => ({
  dashboardService: { get: vi.fn() },
  expenseReportService: { getAll: vi.fn(() => Promise.resolve({ data: [] })) },
}));

vi.mock("@/pages/expense-management/api/cashAdvanceApi", () => ({
  cashAdvanceApi: {
    getMyAdvances: vi.fn(() => Promise.resolve({ data: [] })),
    getMyApprovals: vi.fn(() => Promise.resolve({ data: { data: { content: [], totalElements: 2 } } })),
  },
}));

vi.mock("@/pages/expense-management/approval-engine/api/approvalWorkflowApi", () => ({
  approvalWorkflowApi: {
    getMyQueue: vi.fn(() => Promise.resolve({ data: { data: { content: [], totalElements: 1 } } })),
    getMyHistory: vi.fn(() => Promise.resolve({ data: { data: { content: [], totalElements: 0 } } })),
  },
}));

// The embedded Approvals list is covered by its own tests; here only its presence matters.
vi.mock("@/pages/expense-management/approval-engine/pages/ApprovalsPage", () => ({
  default: ({ embedded }) => <div data-testid="approvals-page" data-embedded={String(embedded)} />,
}));

import { dashboardService } from "@/pages/expense-management/api/expenseReportsApi";
import DashboardPage from "../DashboardPage";

const payload = (view, kpis) => ({
  data: {
    data: {
      view,
      baseCurrencyCode: "INR",
      kpis: kpis.map(([key, label, value, format]) => ({ key, label, value, format, hint: "", tone: "gray" })),
      attention: [],
      activity: [],
    },
  },
});

const GUIDE = "/expense-management/dashboard?view=guide";
const renderAs = (roles, entry = GUIDE) => {
  currentRoles = roles;
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <QueryClientProvider client={client}>
        <DashboardPage />
      </QueryClientProvider>
    </MemoryRouter>,
  );
};

describe("dashboard: How it works", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    dashboardService.get.mockResolvedValue(payload("employee", []));
  });

  it("opens on the dashboard itself, with How it works as the second option", async () => {
    renderAs(["GENERAL"], "/expense-management/dashboard");
    const tabs = screen.getAllByRole("tab").filter((t) => /^(Dashboard|How it works)$/.test(t.textContent.trim()));
    expect(tabs.map((t) => t.textContent.trim())).toEqual(["Dashboard", "How it works"]);
    expect(screen.getByRole("tab", { name: /^Dashboard$/ })).toHaveAttribute("aria-selected", "true");
    expect(screen.queryByRole("heading", { name: "Welcome to Expense Management" })).toBeNull();
    await waitFor(() => expect(dashboardService.get).toHaveBeenCalled());
    fireEvent.click(screen.getByRole("tab", { name: /How it works/ }));
    expect(await screen.findByRole("heading", { name: "Welcome to Expense Management" })).toBeInTheDocument();
  });

  it("the guide describes the employee's own dashboard and actions", () => {
    renderAs(["GENERAL"]);
    expect(screen.getByRole("heading", { name: "Welcome to Expense Management" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "What your dashboard shows" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /Account summary/ })).toBeInTheDocument();
    expect(screen.queryByRole("tab", { name: /^Finance$/ })).toBeNull();
    expect(screen.getByText(/Outstanding advance: Advance balance yet to be settled\./)).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: /Request advance/ }).length).toBeGreaterThan(0);
  });

  it("adds a tab for each extra dashboard the user has", () => {
    renderAs(["FINANCE_EXECUTIVE"]);
    expect(screen.getByRole("tab", { name: /Account summary/ })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /^Finance$/ })).toBeInTheDocument();
    expect(screen.queryByRole("tab", { name: /AP Payments/ })).toBeNull();
  });

  it("switches to the dashboard itself", async () => {
    renderAs(["GENERAL"]);
    fireEvent.click(screen.getByRole("tab", { name: /^Dashboard$/ }));
    await waitFor(() => expect(screen.queryByRole("heading", { name: "Welcome to Expense Management" })).toBeNull());
    expect(dashboardService.get).toHaveBeenCalled();
  });
});

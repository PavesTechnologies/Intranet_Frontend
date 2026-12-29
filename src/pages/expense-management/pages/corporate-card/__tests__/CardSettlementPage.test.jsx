import React from "react";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import CardSettlementPage from "../CardSettlementPage";
import { recoveryErrors } from "../components/RecordRecoveryModal";
import { cardRequestApi } from "@/pages/expense-management/api/corporateCardApi";

vi.mock("@/components/toastfy/toast");
vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ user: { employeeId: "F1" }, hasRole: () => true }),
}));
vi.mock("@/pages/expense-management/api/corporateCardApi", async (importOriginal) => ({
  ...(await importOriginal()),
  cardRequestApi: { financeList: vi.fn(), summary: vi.fn(), recordRecovery: vi.fn() },
}));

const rows = [
  {
    requestId: "ccr-2", requestNumber: "CCR-2026-0002", employeeId: "5100014", employeeName: "Sindhu Yanala", purpose: "Chennai audit",
    tripStartDate: "2026-12-01", tripEndDate: "2026-12-03", costCenterCode: "ENG", status: "SETTLEMENT_PENDING", stage: null,
    approvedLimit: 10000, spent: 11500, overspend: 1500, recovered: 500, outstanding: 1000, cardWithEmployee: false,
    cards: [{ assignmentId: "as-1", cardId: "c1", cardLabel: "ttk •••• 4321", assignedFrom: "2026-11-30", returnedOn: "2026-12-04", spendLimit: 10000, spent: 11500 }],
    recoveries: [{ recoveryId: "rc-1", method: "EMPLOYEE_REPAYMENT", amount: 500, effectiveDate: "2026-12-10", reference: "UTR123" }],
  },
  {
    requestId: "ccr-1", requestNumber: "CCR-2026-0001", employeeId: "5100020", employeeName: "Ajay", purpose: "Pune visit",
    tripStartDate: "2027-01-10", tripEndDate: "2027-01-12", status: "REQUESTED", stage: "PENDING_FINANCE",
    amountRequested: 8000, approvedLimit: null, spent: 0, overspend: 0, recovered: 0, outstanding: 0, cards: [], recoveries: [],
  },
  {
    requestId: "ccr-3", requestNumber: "CCR-2026-0003", employeeId: "5100021", employeeName: "Jagadish", purpose: "Delhi expo",
    tripStartDate: "2026-11-01", tripEndDate: "2026-11-02", status: "CLOSED", approvedLimit: 5000, spent: 4000, overspend: 0, recovered: 0, outstanding: 0, cards: [], recoveries: [],
  },
];

const renderPage = () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <CardSettlementPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
};

describe("Card settlement (Finance)", { timeout: 20000 }, () => {
  beforeEach(() => {
    vi.clearAllMocks();
    cardRequestApi.financeList.mockResolvedValue(rows);
    cardRequestApi.summary.mockResolvedValue({
      requestsWaiting: 1, cardsOut: 0, limitOut: 0, spent: 15500, overspendOpen: 1000, recovered: 500, settlementPending: 1, monthly: [],
    });
    cardRequestApi.recordRecovery.mockResolvedValue({});
  });

  it("opens on Settlement pending, with status tabs and their counts", async () => {
    renderPage();
    expect(await screen.findByText("CCR-2026-0002")).toBeInTheDocument();
    expect(screen.queryByText("CCR-2026-0001")).toBeNull();
    const tabs = screen.getByRole("tablist", { name: "Card request status" });
    expect(within(tabs).getByRole("tab", { name: /All/ }).textContent).toMatch(/3/);
    expect(within(tabs).getByRole("tab", { name: /Waiting/ }).textContent).toMatch(/1/);

    await userEvent.click(within(tabs).getByRole("tab", { name: /All/ }));
    expect(screen.getByText("CCR-2026-0001")).toBeInTheDocument();
    expect(screen.getByText("CCR-2026-0003")).toBeInTheDocument();
    // A request waiting for Finance links to the card assign dialog.
    expect(screen.getByRole("button", { name: "Assign card" })).toBeInTheDocument();
  });

  it("expands a row to show its cards and recoveries", async () => {
    renderPage();
    await screen.findByText("CCR-2026-0002");
    await userEvent.click(screen.getByRole("button", { name: /Show cards and recoveries of CCR-2026-0002/ }));
    expect(screen.getByText("ttk •••• 4321")).toBeInTheDocument();
    expect(screen.getByText("Employee repayment")).toBeInTheDocument();
    expect(screen.getByText(/UTR123/)).toBeInTheDocument();
  });

  it("records a recovery for the outstanding overspend", async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText("CCR-2026-0002");
    await user.click(screen.getByRole("button", { name: "Record recovery" }));
    const dialog = await screen.findByRole("dialog");
    // Prefilled with what is still outstanding.
    expect(within(dialog).getByLabelText(/Amount/)).toHaveValue(1000);
    await user.type(within(dialog).getByLabelText(/Reference/), "Payroll Jan 2027");
    await user.click(within(dialog).getByRole("button", { name: "Record recovery" }));
    await waitFor(() =>
      expect(cardRequestApi.recordRecovery).toHaveBeenCalledWith("ccr-2", expect.objectContaining({
        method: "SALARY_DEDUCTION", amount: 1000, reference: "Payroll Jan 2027",
      })),
    );
  });
});

describe("recoveryErrors", () => {
  it("needs an amount up to the outstanding, and a reason when the overspend is approved", () => {
    expect(recoveryErrors({ method: "SALARY_DEDUCTION", amount: "1000" }, 1000)).toEqual({});
    expect(recoveryErrors({ method: "SALARY_DEDUCTION", amount: "1000.01" }, 1000).amount).toMatch(/outstanding/);
    expect(recoveryErrors({ method: "EMPLOYEE_REPAYMENT", amount: "" }, 1000).amount).toBeTruthy();
    expect(recoveryErrors({ method: "OVERSPEND_APPROVED", amount: "1000", note: " " }, 1000).note).toMatch(/reason/);
    expect(recoveryErrors({ method: "OVERSPEND_APPROVED", amount: "1000", note: "CFO approved" }, 1000)).toEqual({});
  });
});

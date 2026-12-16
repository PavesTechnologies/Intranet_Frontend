import React from "react";
import { describe, expect, it, vi, beforeEach } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import SupplementaryQueuePage from "../SupplementaryQueuePage";
import { financeClaimService, managerClaimService } from "@/pages/expense-management/api/supplementaryClaimApi";

vi.mock("@/pages/expense-management/api/supplementaryClaimApi", async (importOriginal) => ({
  ...(await importOriginal()),
  managerClaimService: { queue: vi.fn() },
  financeClaimService: { queue: vi.fn() },
}));
vi.mock("@/components/toastfy/toast", () => ({ showStatusToast: vi.fn() }));

const row = { claimId: "c1", claimNumber: "SUP-1", employeeId: "E7", reportNumber: "EXP-1", totalAmount: 640, currencyCode: "INR", status: "PENDING_MANAGER" };

const renderAt = (variant, entry) =>
  render(
    <MemoryRouter initialEntries={[entry]}>
      <SupplementaryQueuePage variant={variant} />
    </MemoryRouter>
  );

describe("Supplementary review queue: How it works / Claims to review", () => {
  beforeEach(() => {
    managerClaimService.queue.mockResolvedValue({ data: { data: [row] } });
    financeClaimService.queue.mockResolvedValue({ data: { data: [row] } });
  });

  it("opens the manager queue on the manager guide, and switches to the claims", async () => {
    renderAt("manager", "/expense-management/manager/supplementary-claims");
    expect(screen.getByRole("heading", { name: "Review your team's supplementary claims" })).toBeTruthy();
    expect(screen.queryByRole("tab", { name: /Create for an employee/ })).toBeNull();

    fireEvent.click(screen.getByRole("tab", { name: /Claims to review/ }));
    expect(await screen.findByText("SUP-1")).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Review your team's supplementary claims" })).toBeNull();
  });

  it("shows the Finance guide, with its own steps, on the Finance queue", () => {
    renderAt("finance", "/expense-management/finance/supplementary-claims");
    expect(screen.getByRole("heading", { name: "Review supplementary claims as Finance" })).toBeTruthy();
    expect(screen.getByRole("tab", { name: /How it is paid/ })).toBeTruthy();
    expect(screen.getByRole("tab", { name: /Create for an employee/ })).toBeTruthy();
  });

  it("opens the claims straight from a ?view=data link", async () => {
    renderAt("finance", "/expense-management/finance/supplementary-claims?view=data");
    expect(await screen.findByText("SUP-1")).toBeTruthy();
  });
});

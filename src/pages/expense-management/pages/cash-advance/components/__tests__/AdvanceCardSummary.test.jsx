import React from "react";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import AdvanceCardSummary from "../AdvanceCardSummary";
import TripCardRequestPanel from "@/pages/expense-management/components/expense-reports/TripCardRequestPanel";

const progress = (overrides = {}) => ({
  firstRequestedAt: "2026-12-10T10:00:00",
  amountRequested: 20000,
  requestNote: null,
  managerName: "Ravi Kumar",
  managerDecidedAt: "2026-12-11T09:00:00",
  cardLabel: "HDFC Bank VISA •••• 4321 (Travel Pool 1)",
  assignedByName: "Anita Finance",
  assignedAt: "2026-12-12T11:00:00",
  assignedFrom: "2026-12-12",
  expectedReturnDate: "2099-01-05",
  returnedOn: null,
  returnRecordedBy: null,
  returnNote: null,
  spendLimit: 15000,
  currencyCode: "INR",
  ...overrides,
});
const status = (p, stage = "PENDING_FINANCE") => ({ stage, progress: p });

describe("company card on a cash advance", () => {
  it("shows nothing when no card was asked for or given", () => {
    const { container } = render(
      <>
        <AdvanceCardSummary status={null} />
        <TripCardRequestPanel status={{ stage: null, progress: null }} viewer="reviewer" />
      </>
    );
    expect(container).toBeEmptyDOMElement();
  });

  it("summary names the card, limit and return date", () => {
    render(<AdvanceCardSummary status={status(progress())} />);
    expect(screen.getByText("HDFC Bank VISA •••• 4321 (Travel Pool 1)")).toBeInTheDocument();
    expect(screen.getByText("Assigned")).toBeInTheDocument();
    expect(screen.getByText("Return card by")).toBeInTheDocument();
  });

  it("flags a card kept past its return date", () => {
    render(<AdvanceCardSummary status={status(progress({ expectedReturnDate: "2020-01-01" }))} />);
    expect(screen.getByText("Return overdue")).toBeInTheDocument();
  });

  it("shows who recorded the return, worded for a reviewer", () => {
    render(
      <TripCardRequestPanel
        defaultOpen
        viewer="reviewer"
        status={status(progress({ returnedOn: "2026-12-14", returnRecordedBy: "Anita Finance", returnNote: "All receipts in" }))}
      />
    );
    expect(screen.getByText("Card returned to Finance")).toBeInTheDocument();
    expect(screen.getByText("Return recorded by")).toBeInTheDocument();
    expect(screen.getByText(/Employee asked for/)).toBeInTheDocument();
    expect(screen.queryByText(/How did you pay/)).not.toBeInTheDocument();
  });
});

describe("card request panel is collapsible", () => {
  it("starts collapsed with a one-line summary and opens on click", async () => {
    const { default: userEvent } = await import("@testing-library/user-event");
    render(<TripCardRequestPanel viewer="owner" status={status(progress())} />);
    const header = screen.getByRole("button", { name: /Corporate card request/ });
    expect(header).toHaveAttribute("aria-expanded", "false");
    expect(screen.getByText(/HDFC Bank VISA •••• 4321 \(Travel Pool 1\) · Return card by/)).toBeInTheDocument();
    expect(screen.queryByText("Card requested")).not.toBeInTheDocument();
    await userEvent.click(header);
    expect(header).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText("Card requested")).toBeInTheDocument();
  });
});

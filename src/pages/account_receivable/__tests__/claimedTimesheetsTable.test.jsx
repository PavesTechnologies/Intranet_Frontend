/**
 * Already-claimed timesheets table — the view of what a billing period could not acquire.
 *
 * The point of the table is the distinction the backend now sends: a day held by a snapshot is not
 * the same as a day that has been invoiced, and only the first can be released. These tests hold that
 * reading in place, column by column.
 */
import { describe, it, expect } from "vitest";
import React from "react";
import { render, screen, fireEvent, within } from "@testing-library/react";

import ClaimedTimesheetsTable from "../components/acquisition/ClaimedTimesheetsTable";

const CONFIG_ID = "3f2b9c1e-8a4d-4c6e-9b1a-2d3e4f5a6b7c";

const row = (overrides = {}) => ({
  employee: "Asha Rao",
  resourceId: 11,
  workDate: "2026-12-01",
  hours: 8,
  rate: 1500,
  amount: 12000,
  currencyCode: "INR",
  sourceReferenceId: "TS-1",
  claimed: true,
  claimState: "CLAIMED",
  releasable: true,
  snapshotId: "s-1",
  snapshotNumber: "BS-20261209123948-107BE952",
  snapshotStatus: "READY_FOR_TAX",
  batchSequence: 1,
  billingConfigurationId: CONFIG_ID,
  sameBillingConfiguration: true,
  invoiceId: null,
  invoiceNumber: null,
  invoiceStatus: null,
  ...overrides,
});

const holder = (overrides = {}) => ({
  snapshotId: "s-1",
  snapshotNumber: "BS-20261209123948-107BE952",
  snapshotStatus: "READY_FOR_TAX",
  batchSequence: 1,
  timesheetCount: 1,
  hours: 8,
  amount: 12000,
  currencyCode: "INR",
  claimState: "CLAIMED",
  releasable: true,
  sameBillingConfiguration: true,
  invoiceId: null,
  invoiceNumber: null,
  invoiceStatus: null,
  ...overrides,
});

describe("ClaimedTimesheetsTable", () => {
  it("shows a claimed day with its work facts and the snapshot that holds it", () => {
    render(<ClaimedTimesheetsTable rows={[row()]} snapshots={[holder()]} currency="INR" />);

    const table = screen.getByRole("table");
    const cells = within(table).getAllByRole("row")[1];
    expect(cells).toHaveTextContent("Asha Rao");
    expect(cells).toHaveTextContent("8");
    expect(cells).toHaveTextContent("In flight");
    expect(cells).toHaveTextContent("BS-20261209123948-107BE952");
    expect(cells).toHaveTextContent(/not invoiced/i);
  });

  it("tells an invoiced day apart from one that is merely claimed, and from one sent to the client", () => {
    render(
      <ClaimedTimesheetsTable
        rows={[
          row(),
          row({
            sourceReferenceId: "TS-2", employee: "Ravi K", workDate: "2026-12-02", claimState: "INVOICED",
            releasable: false, snapshotNumber: "BS-20261209171536-3B9E54CA", snapshotStatus: "INVOICED",
            invoiceId: "i-1", invoiceNumber: "INV-20261210172813-7B4E2F", invoiceStatus: "GENERATED",
          }),
          row({
            sourceReferenceId: "TS-3", employee: "Meera S", workDate: "2026-12-03", claimState: "SENT_TO_CLIENT",
            releasable: false, invoiceId: "i-2", invoiceNumber: "INV-2", invoiceStatus: "SENT",
          }),
        ]}
        snapshots={[holder()]}
        currency="INR"
      />,
    );

    const rows = within(screen.getByRole("table")).getAllByRole("row");
    expect(rows[1]).toHaveTextContent("In flight");
    expect(rows[2]).toHaveTextContent("Invoiced");
    expect(rows[2]).toHaveTextContent("INV-20261210172813-7B4E2F");
    expect(rows[3]).toHaveTextContent("Sent to client");
    // Only the uninvoiced day can still be freed, and the table says so once.
    expect(screen.getByText(/1 releasable/)).toBeInTheDocument();
  });

  it("filters the rows by claim state", () => {
    render(
      <ClaimedTimesheetsTable
        rows={[
          row(),
          row({ sourceReferenceId: "TS-2", employee: "Ravi K", claimState: "INVOICED", releasable: false, invoiceId: "i-1", invoiceNumber: "INV-1", invoiceStatus: "GENERATED" }),
        ]}
        snapshots={[holder()]}
        currency="INR"
      />,
    );

    expect(within(screen.getByRole("table")).getAllByRole("row")).toHaveLength(3); // header + 2
    fireEvent.click(screen.getByRole("button", { name: /Invoiced/ }));
    const rows = within(screen.getByRole("table")).getAllByRole("row");
    expect(rows).toHaveLength(2);
    expect(rows[1]).toHaveTextContent("Ravi K");
  });

  it("searches by employee, snapshot or invoice", () => {
    render(
      <ClaimedTimesheetsTable
        rows={[row(), row({ sourceReferenceId: "TS-2", employee: "Ravi K" })]}
        snapshots={[holder()]}
        currency="INR"
      />,
    );

    fireEvent.change(screen.getByLabelText(/search claimed timesheets/i), { target: { value: "ravi" } });
    const rows = within(screen.getByRole("table")).getAllByRole("row");
    expect(rows).toHaveLength(2);
    expect(rows[1]).toHaveTextContent("Ravi K");
  });

  it("calls out days held by another billing configuration of the same project", () => {
    render(
      <ClaimedTimesheetsTable
        rows={[row({ sameBillingConfiguration: false, billingConfigurationId: "other-config" })]}
        snapshots={[holder({ sameBillingConfiguration: false })]}
        currency="INR"
      />,
    );

    expect(screen.getByText(/different billing configuration of this project/i)).toBeInTheDocument();
    expect(screen.getByText("Other config")).toBeInTheDocument();
  });

  it("renders an empty state rather than an empty table", () => {
    render(<ClaimedTimesheetsTable rows={[]} snapshots={[]} currency="INR" />);
    expect(screen.getByText(/no claimed days/i)).toBeInTheDocument();
    expect(screen.queryByRole("table")).toBeNull();
  });
});

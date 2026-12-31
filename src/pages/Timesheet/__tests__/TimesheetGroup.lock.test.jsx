import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, within } from "@testing-library/react";

vi.mock("../../../api/axiosInstance", () => ({ default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() } }));
vi.mock("../api", () => ({ submitWeeklyTimesheet: vi.fn(), deleteDayEntries: vi.fn() }));
vi.mock("../../../components/toastfy/toast", () => ({ showStatusToast: vi.fn() }));

import { TimesheetGroup } from "../TimesheetGroup";

const entry = (id) => ({
  timesheetEntryId: id,
  projectId: 1,
  taskId: 2,
  fromTime: "2026-12-01T10:30:00",
  toTime: "2026-12-01T19:30:00",
  workType: "Office",
  isBillable: true,
});

const day = (id, workDate, status, extra = {}) => ({
  timesheetId: id,
  workDate,
  status,
  hoursWorked: 9,
  entries: [entry(id * 10)],
  actionStatus: [{ approverName: "Ajay Bhukya", status: status === "APPROVED" ? "Approved" : "Pending" }],
  ...extra,
});

const week = (status, timesheets) => ({
  weekStart: "2026-12-01",
  weekRange: "Dec 1 - Dec 6, 2026",
  weekNumber: 1,
  monthName: "December",
  year: 2026,
  totalHours: 18,
  status,
  timesheets,
});

/** The header row of one day, found by its date label. */
const dayHeader = (label) => screen.getByText(label).closest("[data-day]");

describe("TimesheetGroup: locked days on the employee's own timesheet page", () => {
  beforeEach(() => {
    window.history.pushState({}, "", "/timesheets");
  });

  it("an approved day shows a Locked label instead of Add Entry and Delete", () => {
    render(
      <TimesheetGroup
        weekGroup={week("SUBMITTED", [
          day(1, "2026-12-01", "APPROVED"),
          day(2, "2026-12-02", "SUBMITTED"),
        ])}
        mapWorkType={(x) => x}
        projectInfo={[]}
      />,
    );

    const approved = within(dayHeader(/, Dec 1$/));
    expect(approved.getByText("Locked")).toBeInTheDocument();
    expect(approved.queryByText("Add entry")).toBeNull();
    expect(approved.queryByLabelText("Delete this timesheet")).toBeNull();

    const submitted = within(dayHeader(/, Dec 2$/));
    expect(submitted.queryByText("Locked")).toBeNull();
    expect(submitted.getByText("Add entry")).toBeInTheDocument();
    expect(submitted.getByLabelText("Delete this timesheet")).toBeInTheDocument();
  });

  it("a rejected day stays editable so it can be corrected", () => {
    render(
      <TimesheetGroup
        weekGroup={week("REJECTED", [day(3, "2026-12-03", "REJECTED")])}
        mapWorkType={(x) => x}
        projectInfo={[]}
      />,
    );
    const rejected = within(dayHeader(/, Dec 3$/));
    expect(rejected.queryByText("Locked")).toBeNull();
    expect(rejected.getByText("Add entry")).toBeInTheDocument();
  });

  it("when the whole week is approved, every day is locked and the week shows a lock", () => {
    render(
      <TimesheetGroup
        weekGroup={week("APPROVED", [
          day(4, "2026-12-01", "APPROVED"),
          day(5, "2026-12-02", "SUBMITTED"),
        ])}
        mapWorkType={(x) => x}
        projectInfo={[]}
      />,
    );
    expect(screen.getAllByText("Locked")).toHaveLength(2);
    expect(screen.queryByText("Add entry")).toBeNull();
    expect(screen.getAllByLabelText("Week locked").length).toBeGreaterThan(0);
    expect(screen.getByLabelText(/This week is approved/)).toBeInTheDocument();
  });

  it("approval views (not /timesheets) never show the Locked label or edit buttons", () => {
    window.history.pushState({}, "", "/managerapproval");
    render(
      <TimesheetGroup
        weekGroup={week("APPROVED", [day(6, "2026-12-01", "APPROVED")])}
        mapWorkType={(x) => x}
        projectInfo={[]}
      />,
    );
    expect(screen.queryByText("Locked")).toBeNull();
    expect(screen.queryByText("Add entry")).toBeNull();
  });
});

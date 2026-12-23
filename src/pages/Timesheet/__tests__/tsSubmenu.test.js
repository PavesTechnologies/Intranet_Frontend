import { describe, expect, it } from "vitest";
import { TS_SUBMENU } from "../../../config/sidebarConfig";
import { filterMenuByRole } from "../../../utils/sidebarPermissions";

const labelsFor = (perms) =>
  filterMenuByRole(TS_SUBMENU, () => true, (needed) => needed.some((p) => perms.includes(p))).map((i) => i.label);

describe("Timesheets sidebar submenu", () => {
  it("shows an employee only their own pages", () => {
    expect(labelsFor([])).toEqual(["Dashboard", "My timesheets", "History", "Monthly report"]);
  });

  it("adds team pages for approvers", () => {
    expect(labelsFor(["APPROVE_TIMESHEET"])).toEqual([
      "Dashboard", "My timesheets", "History", "Monthly report",
      "Approvals", "Team dashboard", "Team monthly report",
    ]);
  });

  it("adds the finance report only with VIEW_FINANCE_REPORT", () => {
    expect(labelsFor(["VIEW_FINANCE_REPORT"])).toContain("Finance report");
    expect(labelsFor(["APPROVE_TIMESHEET"])).not.toContain("Finance report");
  });
});

import { describe, expect, it } from "vitest";
import { buildXmsSidebarAlerts, isOverdueAdvance } from "../advanceAlerts";

const today = new Date("2026-12-15T10:00:00");
const adv = (over) => ({ advanceId: "a1", title: "visit to kk", status: "DISBURSED", outstandingBalance: 500, settlementDueDate: "2026-12-10", ...over });

describe("sidebar alerts for overdue advances", () => {
  it("treats an open advance with money owed past its settle-by date as overdue", () => {
    expect(isOverdueAdvance(adv(), today)).toBe(true);
    expect(isOverdueAdvance(adv({ settlementDueDate: "2026-12-15" }), today)).toBe(false); // due today is not overdue
    expect(isOverdueAdvance(adv({ outstandingBalance: 0 }), today)).toBe(false);
    expect(isOverdueAdvance(adv({ status: "SETTLED" }), today)).toBe(false);
  });

  it("flags Request Advance and My Advances, linking to the oldest overdue advance", () => {
    const alerts = buildXmsSidebarAlerts([adv({ advanceId: "late", settlementDueDate: "2026-12-12" }), adv({ advanceId: "older", settlementDueDate: "2026-12-01" })], today);
    const request = alerts["/expense-management/cash-advance/request"];
    expect(request.count).toBe(2);
    expect(request.message).toMatch(/2 advances are overdue/);
    expect(request.to).toBe("/expense-management/cash-advance/my?advance=older");
    expect(alerts["/expense-management/cash-advance/my"].to).toBe(request.to);
  });

  it("has no alerts when nothing is overdue", () => {
    expect(buildXmsSidebarAlerts([adv({ settlementDueDate: "2027-01-01" })], today)).toEqual({});
  });
});

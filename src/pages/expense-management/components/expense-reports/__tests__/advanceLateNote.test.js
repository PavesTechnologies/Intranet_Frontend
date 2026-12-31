import { describe, expect, it, vi } from "vitest";

vi.mock("@/pages/expense-management/api/cashAdvanceApi", () => ({ cashAdvanceApi: {} }));

import { lateAgainstAdvance } from "../AdvanceLateNote";

const advance = { settlementDueDate: "2026-12-05" };
const TODAY = new Date("2026-12-07T10:00:00Z");

describe("late bills against a cash advance", () => {
  it("a submitted report is judged by its submission date", () => {
    expect(lateAgainstAdvance({ cashAdvanceId: "a", submittedAt: "2026-12-08T09:00:00" }, advance, TODAY))
      .toEqual({ settleBy: "2026-12-05", submittedDay: "2026-12-08", days: 3 });
    expect(lateAgainstAdvance({ cashAdvanceId: "a", submittedAt: "2026-12-05T18:00:00" }, advance, TODAY)).toBeNull();
  });

  it("a draft is judged by today, so the employee sees it before submitting", () => {
    expect(lateAgainstAdvance({ cashAdvanceId: "a" }, advance, TODAY)).toMatchObject({ submittedDay: null, days: 2 });
  });

  it("no note without a linked advance or a settle-by date", () => {
    expect(lateAgainstAdvance({}, advance, TODAY)).toBeNull();
    expect(lateAgainstAdvance({ cashAdvanceId: "a" }, {}, TODAY)).toBeNull();
    expect(lateAgainstAdvance({ cashAdvanceId: "a" }, null, TODAY)).toBeNull();
  });
});

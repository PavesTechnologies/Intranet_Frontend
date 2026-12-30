import { describe, it, expect } from "vitest";
import { renderHook } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

import { useOverviewFilters, MAX_CUSTOM_RANGE_DAYS } from "./useOverviewFilters";
import { AS_OF, SELECTABLE_START, diffDays } from "../data/periods";

const at = (search) =>
  renderHook(() => useOverviewFilters(), {
    wrapper: ({ children }) => <MemoryRouter initialEntries={[`/finance/dashboard${search}`]}>{children}</MemoryRouter>,
  }).result.current;

/**
 * The three services feeding this page each cap one request's span - AP and
 * Expenses at 366 days, AR at 1100 - and the page needs all three, so a longer
 * request 422s and leaves nothing on screen. These pin the clamp that keeps
 * what goes out inside the tightest of those caps.
 */
describe("useOverviewFilters custom range", () => {
  it("keeps a range that is already short enough exactly as asked", () => {
    const { range } = at("?view=custom&from=2026-10-01&to=2026-12-15");
    expect(range).toEqual({ start: "2026-10-01", end: "2026-12-15" });
  });

  it("clamps the widest range the picker allows to the service cap", () => {
    const { range } = at(`?view=custom&from=${SELECTABLE_START}&to=${AS_OF}`);
    expect(diffDays(range.end, range.start)).toBeLessThan(MAX_CUSTOM_RANGE_DAYS);
    expect(range.end).toBe(AS_OF);
  });

  it("pulls the start forward and keeps the end the user picked", () => {
    // 2024-01-01 .. 2026-06-30 is well over the cap.
    const { range } = at("?view=custom&from=2024-01-01&to=2026-06-30");
    expect(range.end).toBe("2026-06-30");
    expect(range.start).toBe("2025-06-30");
    expect(diffDays(range.end, range.start)).toBe(MAX_CUSTOM_RANGE_DAYS - 1);
  });

  it("never sends a span the AP and expense services would reject", () => {
    for (const [from, to] of [
      ["2023-04-01", "2026-12-30"],
      ["2025-12-29", "2026-12-31"],   // 367 days: one day over, the smallest failing case
      ["2024-02-01", "2026-02-01"],
    ]) {
      const { range } = at(`?view=custom&from=${from}&to=${to}`);
      // The services compare (to - from) against 366, so the difference - not
      // the inclusive day count - is what has to stay within the cap.
      expect(diffDays(range.end, range.start)).toBeLessThanOrEqual(MAX_CUSTOM_RANGE_DAYS);
    }
  });

  it("still honours the floor and ceiling on each end", () => {
    const { range } = at("?view=custom&from=1999-01-01&to=2999-01-01");
    expect(range.start >= SELECTABLE_START).toBe(true);
    expect(range.end).toBe(AS_OF);
  });

  it("leaves the calendar periods alone - only custom ranges are clamped", () => {
    const { range, granularity } = at("?view=year");
    expect(granularity).toBe("year");
    // A full financial year is 364-365 days, already inside every cap.
    expect(diffDays(range.end, range.start)).toBeLessThanOrEqual(MAX_CUSTOM_RANGE_DAYS);
  });
});

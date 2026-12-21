import { describe, expect, it } from "vitest";
import {
  chartBuckets,
  entryHours,
  fmtDuration,
  periodRange,
  previousRange,
  projectColorMap,
  PROJECT_COLORS,
  OTHER_COLOR,
  summarise,
  toCsv,
  weekdaysBetween,
  normaliseWeeks,
  weekKey,
} from "../historyStats";

const d = (s) => {
  const [y, m, day] = s.split("-").map(Number);
  return new Date(y, m - 1, day);
};

const weeks = [
  {
    weekId: 1,
    startDate: "2026-11-30",
    endDate: "2026-12-06",
    weeklyStatus: "APPROVED",
    timesheets: [
      {
        workDate: "2026-11-30", // outside the range below
        entries: [{ projectId: 1, projectName: "Alpha", hoursWorked: 8, isBillable: true }],
      },
      {
        workDate: "2026-12-01",
        entries: [
          { projectId: 1, projectName: "Alpha", hoursWorked: 6, isBillable: true },
          { projectId: 2, projectName: "Beta", fromTime: "15:00", toTime: "17:30", isBillable: false },
        ],
      },
      { workDate: "2026-12-02", defaultHolidayTimesheet: true, entries: [{ projectId: 9, hoursWorked: 8 }] },
      { workDate: "2026-12-03", isLeaveTimesheet: true, entries: [{ projectId: 9, hoursWorked: 8 }] },
    ],
  },
];

describe("historyStats", () => {
  it("computes hours from hoursWorked or from/to times", () => {
    expect(entryHours({ hoursWorked: "7.5" })).toBe(7.5);
    expect(entryHours({ fromTime: "09:00", toTime: "11:30" })).toBe(2.5);
    expect(entryHours({ fromTime: "2026-12-07T10:00:00", toTime: "2026-12-07T13:30:00" })).toBe(3.5);
    expect(entryHours({})).toBe(0);
  });

  it("only counts work days inside the range", () => {
    const s = summarise(weeks, d("2026-12-01"), d("2026-12-31"));
    expect(s.total).toBe(8.5);
    expect(s.billable).toBe(6);
    expect(s.billablePct).toBe(71);
    expect(s.daysLogged).toBe(1);
    expect(s.projects.map((p) => [p.name, p.hours, p.days])).toEqual([
      ["Alpha", 6, 1],
      ["Beta", 2.5, 1],
    ]);
  });

  it("builds day buckets that skip empty weekends", () => {
    const s = summarise(weeks, d("2026-12-01"), d("2026-12-07"));
    const rows = chartBuckets(s, d("2026-12-01"), d("2026-12-07"), "day");
    expect(rows.map((r) => r.key)).toEqual(["2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-07"]);
    expect(rows[0]).toMatchObject({ billable: 6, nonBillable: 2.5 });
  });

  it("gives each project a colour by id, so colours don't move with hours", () => {
    const map = projectColorMap([{ projectId: 2 }, { projectId: 1 }], [{ id: 2 }, { id: 1 }]);
    expect(map).toEqual({ 1: PROJECT_COLORS[0], 2: PROJECT_COLORS[1] });
    const many = projectColorMap([1, 2, 3, 4, 5, 6, 7].map((projectId) => ({ projectId })), []);
    expect(many[7]).toBe(OTHER_COLOR);
  });

  it("handles periods and previous periods", () => {
    const { start, end } = periodRange("lastMonth", d("2026-12-11"));
    expect([start.getDate(), start.getMonth(), end.getDate()]).toEqual([1, 10, 30]);
    const prev = previousRange(d("2026-12-01"), d("2026-12-07"));
    expect([prev.start.getDate(), prev.end.getDate()]).toEqual([24, 30]);
    expect(weekdaysBetween(d("2026-12-01"), d("2026-12-07"))).toBe(5);
  });

  it("formats durations and escapes CSV", () => {
    expect(fmtDuration(132.5)).toBe("132h 30m");
    expect(fmtDuration(8)).toBe("8h");
    expect(toCsv([["a,b", 'say "hi"', null]])).toBe('"a,b","say ""hi""",');
  });
});

describe("workingDates", () => {
  it("keeps weekdays and drops holidays and leave", async () => {
    const { workingDates } = await import("../historyStats");
    // Tue 1 Dec – Fri 11 Dec 2026, with Thu 3 Dec off
    const days = workingDates(new Date(2026, 11, 1), new Date(2026, 11, 11, 15, 30), new Set(["2026-12-03"]));
    expect(days).toEqual([
      "2026-12-01", "2026-12-02", "2026-12-04",
      "2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11",
    ]);
  });
});

describe("approval and day helpers", () => {
  it("splits hours by day status and lists missing days", async () => {
    const { statusBreakdown, fmtDayList, offDaySet } = await import("../historyStats");
    const e = (d) => ({ fromTime: `${d}T04:30:00`, toTime: `${d}T13:30:00`, isBillable: true });
    const weeks = [{
      timesheets: [
        { workDate: "2026-11-02", status: "APPROVED", entries: [e("2026-11-02")] },
        { workDate: "2026-11-03", status: "SUBMITTED", entries: [e("2026-11-03")] },
        { workDate: "2026-11-04", status: "DRAFT", entries: [e("2026-11-04")] },
        { workDate: "2026-11-05", defaultHolidayTimesheet: true, status: "APPROVED", entries: [] },
      ],
    }];
    const b = statusBreakdown(weeks, new Date(2026, 10, 1), new Date(2026, 10, 30));
    expect(b.hours).toEqual({ approved: 9, waiting: 9, draft: 9, rejected: 0 });
    expect([...offDaySet(weeks, { "2026-11-06": {} })].sort()).toEqual(["2026-11-05", "2026-11-06"]);
    expect(fmtDayList(["2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10"])).toBe("Mon 7, Tue 8, Wed 9 +1");
  });
});

describe("normaliseWeeks", () => {
  const week = (id, startDate, days = 1) => ({
    weekId: id,
    startDate,
    endDate: startDate,
    timesheets: Array.from({ length: days }, (_, i) => ({ workDate: startDate, entries: [{ hoursWorked: i }] })),
  });

  it("renders a week once when the payload repeats it", () => {
    const out = normaliseWeeks([week(1, "2026-12-14"), week(2, "2026-12-07"), week(1, "2026-12-14"), week(2, "2026-12-07")]);
    expect(out.map((w) => w.weekId)).toEqual([1, 2]);
  });

  it("keeps the most complete copy of a repeated week", () => {
    const out = normaliseWeeks([week(1, "2026-12-14", 1), week(1, "2026-12-14", 5)]);
    expect(out).toHaveLength(1);
    expect(out[0].timesheets).toHaveLength(5);
  });

  it("orders weeks newest first whatever order they arrive in", () => {
    const out = normaliseWeeks([week(3, "2026-11-30"), week(1, "2026-12-14"), week(2, "2026-12-07")]);
    expect(out.map((w) => w.startDate)).toEqual(["2026-12-14", "2026-12-07", "2026-11-30"]);
  });

  it("falls back to the date range for weeks with no id", () => {
    const a = { startDate: "2026-12-14", endDate: "2026-12-20", timesheets: [] };
    expect(normaliseWeeks([a, { ...a }])).toHaveLength(1);
    expect(weekKey(a)).not.toBe(weekKey({ ...a, startDate: "2026-12-07" }));
  });

  it("survives a payload that is not an array", () => {
    expect(normaliseWeeks(undefined)).toEqual([]);
    expect(normaliseWeeks(null)).toEqual([]);
    expect(normaliseWeeks([null])).toEqual([]);
  });
});

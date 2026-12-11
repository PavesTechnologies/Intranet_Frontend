import { describe, expect, it, vi } from "vitest";
import {
  assignForRequest,
  assignPayload,
  cardChoices,
  CHOICE,
  defaultCardId,
  defaultDates,
  TakenBackNotAssignedError,
  validate,
} from "../cardRequestAssign";

const TODAY = "2026-12-07";

const request = {
  kind: "CASH_ADVANCE",
  requestId: "adv-1",
  tripId: "adv-1",
  employeeId: "5100014",
  employeeName: "Sindhu Yanala",
  title: "ADV-2026-2027-6E3D3F46 (visit the visit)",
  startDate: "2026-12-09",
  endDate: "2026-12-09",
};

const card = (cardId, extra = {}) => ({ cardId, nickname: cardId, status: "ACTIVE", currentHolder: null, ...extra });
const holder = (employeeId, extra = {}) => ({ employeeId, employeeName: `Emp ${employeeId}`, overdue: false, expectedReturnDate: null, ...extra });

describe("cardChoices", () => {
  it("orders available, then take-back, then busy, and leaves out blocked and closed cards", () => {
    const cards = [
      card("busy", { currentHolder: holder("E9", { expectedReturnDate: "2026-12-20" }) }),
      card("blocked", { status: "BLOCKED" }),
      card("free"),
      card("overdue", { currentHolder: holder("E8", { overdue: true }) }),
      card("closed", { status: "CLOSED" }),
    ];
    const kinds = cardChoices(cards, request, TODAY).map((c) => [c.card.cardId, c.kind]);
    expect(kinds).toEqual([["free", CHOICE.AVAILABLE], ["overdue", CHOICE.TAKE_BACK], ["busy", CHOICE.BUSY]]);
  });

  it("offers a card the requester still holds from an earlier trip for take-back", () => {
    const leftOver = card("ttk", { currentHolder: holder("5100014", { expectedReturnDate: "2026-12-30" }) });
    expect(cardChoices([leftOver], request, TODAY)[0].kind).toBe(CHOICE.TAKE_BACK);
  });

  it("treats a holder due back today as done with the card, and one with no due date as still needing it", () => {
    const dueToday = card("a", { currentHolder: holder("E1", { expectedReturnDate: TODAY }) });
    const open = card("b", { currentHolder: holder("E2") });
    const kinds = cardChoices([dueToday, open], request, TODAY).map((c) => c.kind);
    expect(kinds).toEqual([CHOICE.TAKE_BACK, CHOICE.BUSY]);
  });
});

describe("defaultCardId", () => {
  it("picks the first available card, never a take-back one", () => {
    expect(defaultCardId(cardChoices([card("x"), card("y")], request, TODAY))).toBe("x");
    const onlyTakeBack = cardChoices([card("t", { currentHolder: holder("E1", { overdue: true }) })], request, TODAY);
    expect(defaultCardId(onlyTakeBack)).toBeNull();
  });
});

describe("defaultDates", () => {
  it("hands over on the trip start and is due back at the trip end", () => {
    expect(defaultDates(request, TODAY)).toEqual({ assignedFrom: "2026-12-09", expectedReturnDate: "2026-12-09" });
  });

  it("never hands over before today for a trip already under way", () => {
    expect(defaultDates({ ...request, startDate: "2026-12-01", endDate: "2026-12-10" }, TODAY))
      .toEqual({ assignedFrom: TODAY, expectedReturnDate: "2026-12-10" });
  });

  it("leaves the due-back date empty when the trip has no end date", () => {
    expect(defaultDates({ ...request, endDate: null }, TODAY).expectedReturnDate).toBe("");
  });
});

describe("assignPayload", () => {
  const form = { assignedFrom: "2026-12-09", expectedReturnDate: "2026-12-09", notes: "  note  " };

  it("links a cash advance request to its advance", () => {
    expect(assignPayload(request, form)).toEqual({
      employeeId: "5100014", assignedFrom: "2026-12-09", notes: "note",
      tripReportId: null, tripCashAdvanceId: "adv-1", expectedReturnDate: "2026-12-09",
    });
  });

  it("links an expense report request to its report, and an upcoming-trip request to nothing", () => {
    expect(assignPayload({ ...request, kind: "EXPENSE_REPORT", tripId: "rep-1" }, form))
      .toMatchObject({ tripReportId: "rep-1", tripCashAdvanceId: null });
    expect(assignPayload({ ...request, kind: "UPCOMING_TRIP", tripId: null }, { ...form, notes: "", expectedReturnDate: "" }))
      .toMatchObject({ tripReportId: null, tripCashAdvanceId: null, notes: null, expectedReturnDate: null });
  });
});

describe("validate", () => {
  const available = { card: card("x"), kind: CHOICE.AVAILABLE };
  const takeBack = { card: card("t", { currentHolder: holder("E1", { overdue: true }) }), kind: CHOICE.TAKE_BACK };
  const ok = { assignedFrom: "2026-12-09", expectedReturnDate: "2026-12-09" };

  it("passes a complete form", () => {
    expect(validate(available, ok, TODAY)).toEqual({});
  });

  it("requires a usable card", () => {
    expect(validate(null, ok, TODAY).card).toBeTruthy();
    expect(validate({ card: card("b"), kind: CHOICE.BUSY }, ok, TODAY).card).toBeTruthy();
  });

  it("refuses a hand-over before today when the card is taken back today", () => {
    expect(validate(takeBack, { ...ok, assignedFrom: "2026-12-05" }, TODAY).assignedFrom).toBeTruthy();
    expect(validate(available, { ...ok, assignedFrom: "2026-12-05" }, TODAY).assignedFrom).toBeUndefined();
  });

  it("refuses a due-back date before the hand-over", () => {
    expect(validate(available, { assignedFrom: "2026-12-09", expectedReturnDate: "2026-12-08" }, TODAY).expectedReturnDate).toBeTruthy();
  });
});

describe("assignForRequest", () => {
  const form = { assignedFrom: "2026-12-09", expectedReturnDate: "2026-12-09", notes: "" };

  it("assigns an available card without taking anything back", async () => {
    const api = { unassign: vi.fn(), assign: vi.fn().mockResolvedValue({}) };
    await assignForRequest({ choice: { card: card("x"), kind: CHOICE.AVAILABLE }, request, form, today: TODAY, api });
    expect(api.unassign).not.toHaveBeenCalled();
    expect(api.assign).toHaveBeenCalledWith("x", expect.objectContaining({ employeeId: "5100014", tripCashAdvanceId: "adv-1" }));
  });

  it("takes the card back today, then assigns it", async () => {
    const calls = [];
    const api = {
      unassign: vi.fn(async (id, body) => { calls.push(["unassign", id, body.returnDate]); }),
      assign: vi.fn(async (id) => { calls.push(["assign", id]); }),
    };
    const choice = { card: card("ttk", { currentHolder: holder("5100014") }), kind: CHOICE.TAKE_BACK };
    await assignForRequest({ choice, request, form, today: TODAY, api });
    expect(calls).toEqual([["unassign", "ttk", TODAY], ["assign", "ttk"]]);
    expect(api.unassign.mock.calls[0][1].reason).toContain("Sindhu Yanala");
  });

  it("changes nothing when the take-back is refused", async () => {
    const api = { unassign: vi.fn().mockRejectedValue(new Error("has an expense dated later")), assign: vi.fn() };
    const choice = { card: card("ttk", { currentHolder: holder("E1", { overdue: true }) }), kind: CHOICE.TAKE_BACK };
    await expect(assignForRequest({ choice, request, form, today: TODAY, api })).rejects.toThrow("has an expense dated later");
    expect(api.assign).not.toHaveBeenCalled();
  });

  it("says the card is with Finance when the assign fails after a take-back", async () => {
    const api = {
      unassign: vi.fn().mockResolvedValue({}),
      assign: vi.fn().mockRejectedValue({ response: { data: { message: "Employee is not active" } } }),
    };
    const choice = { card: card("ttk", { currentHolder: holder("E1", { overdue: true }) }), kind: CHOICE.TAKE_BACK };
    const failure = assignForRequest({ choice, request, form, today: TODAY, api });
    await expect(failure).rejects.toBeInstanceOf(TakenBackNotAssignedError);
    await expect(failure).rejects.toThrow(/recalled from Emp E1.*Employee is not active.*in Finance custody \(unissued\)/);
  });

  it("passes a plain assign failure through unchanged", async () => {
    const err = new Error("refused");
    const api = { unassign: vi.fn(), assign: vi.fn().mockRejectedValue(err) };
    await expect(assignForRequest({ choice: { card: card("x"), kind: CHOICE.AVAILABLE }, request, form, today: TODAY, api }))
      .rejects.toBe(err);
  });
});

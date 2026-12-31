import { describe, expect, it, vi } from "vitest";
import {
  assignForRequest,
  assignPayload,
  bestMatchId,
  cardChoices,
  cardFit,
  CHOICE,
  FIT,
  shortlistSummary,
  defaultCardId,
  defaultDates,
  defaultSpendLimit,
  returnByError,
  returnByRange,
  TakenBackNotAssignedError,
  validate,
} from "../cardRequestAssign";

const TODAY = "2026-12-07";

// A company card request (its own flow): the card is issued against the request, never linked to a cash advance.
const request = {
  kind: "CARD_REQUEST",
  requestId: "ccr-1",
  tripId: "ccr-1",
  employeeId: "5100014",
  employeeName: "Sindhu Yanala",
  title: "CCR-2026-0007 (visit the visit)",
  startDate: "2026-12-09",
  endDate: "2026-12-09",
};
// A legacy request made on an expense report: an unlinked card the requester holds can be linked to it in place.
const reportRequest = { ...request, kind: "EXPENSE_REPORT", requestId: "rep-1", tripId: "rep-1", title: "ER-101 (visit the visit)" };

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

  it("leaves out named cards, which are never issued trip by trip", () => {
    const cards = [card("named", { cardType: "INDIVIDUAL" }), card("pool", { cardType: "SHARED_POOL" })];
    expect(cardChoices(cards, request, TODAY).map((c) => c.card.cardId)).toEqual(["pool"]);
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
  it("hands over on the trip start and leaves the return-by date for Finance to choose", () => {
    expect(defaultDates(request, TODAY)).toEqual({ assignedFrom: "2026-12-09", expectedReturnDate: "" });
  });

  it("never hands over before today for a trip already under way", () => {
    expect(defaultDates({ ...request, startDate: "2026-12-01", endDate: "2026-12-10" }, TODAY))
      .toEqual({ assignedFrom: TODAY, expectedReturnDate: "" });
  });

  it("leaves the due-back date empty when the trip has no end date", () => {
    expect(defaultDates({ ...request, endDate: null }, TODAY).expectedReturnDate).toBe("");
  });
});

describe("assignPayload", () => {
  const form = { assignedFrom: "2026-12-09", expectedReturnDate: "2026-12-09", notes: "  note  " };

  it("issues the card against a company card request, never a cash advance", () => {
    expect(assignPayload(request, form)).toEqual({
      employeeId: "5100014", assignedFrom: "2026-12-09", notes: "note",
      tripReportId: null, cardRequestId: "ccr-1", expectedReturnDate: "2026-12-09", spendLimit: null,
    });
    expect(assignPayload(request, form)).not.toHaveProperty("tripCashAdvanceId");
    // A legacy cash advance request is not linked to the advance either.
    expect(assignPayload({ ...request, kind: "CASH_ADVANCE", tripId: "adv-1" }, form)).not.toHaveProperty("tripCashAdvanceId");
  });

  it("sends the spending limit as a number, and no limit when left empty", () => {
    expect(assignPayload(request, { ...form, spendLimit: "40000.50" }).spendLimit).toBe(40000.5);
    expect(assignPayload(request, { ...form, spendLimit: "  " }).spendLimit).toBeNull();
  });

  it("links an expense report request to its report, and an upcoming-trip request to nothing", () => {
    expect(assignPayload({ ...request, kind: "EXPENSE_REPORT", tripId: "rep-1" }, form))
      .toMatchObject({ tripReportId: "rep-1" });
    const upcoming = assignPayload({ ...request, kind: "UPCOMING_TRIP", tripId: null }, { ...form, notes: "", expectedReturnDate: "" });
    expect(upcoming).toMatchObject({ tripReportId: null, notes: null, expectedReturnDate: null });
    expect(upcoming).not.toHaveProperty("cardRequestId");
  });
});

describe("defaultSpendLimit", () => {
  it("opens with the amount the employee asked for, or empty when none was given", () => {
    expect(defaultSpendLimit({ ...request, amountNeeded: 40000 })).toBe("40000");
    expect(defaultSpendLimit({ ...request, amountNeeded: null })).toBe("");
    expect(defaultSpendLimit(request)).toBe("");
  });
});

describe("validate", () => {
  const available = { card: card("x"), kind: CHOICE.AVAILABLE };
  const takeBack = { card: card("t", { currentHolder: holder("E1", { overdue: true }) }), kind: CHOICE.TAKE_BACK };
  const ok = { assignedFrom: "2026-12-09", expectedReturnDate: "2026-12-09" };

  it("passes a complete form", () => {
    expect(validate(available, ok, TODAY)).toEqual({});
    expect(validate(available, { ...ok, spendLimit: "40000" }, TODAY)).toEqual({});
  });

  it("refuses a spending limit that is not a positive amount", () => {
    expect(validate(available, { ...ok, spendLimit: "-5" }, TODAY).spendLimit).toBeTruthy();
    expect(validate(available, { ...ok, spendLimit: "12.345" }, TODAY).spendLimit).toBeTruthy();
  });

  it("requires a usable card", () => {
    expect(validate(null, ok, TODAY).card).toBeTruthy();
    expect(validate({ card: card("b"), kind: CHOICE.BUSY }, ok, TODAY).card).toBeTruthy();
  });

  it("refuses a hand-over before today when the card is taken back today", () => {
    expect(validate(takeBack, { ...ok, assignedFrom: "2026-12-05" }, TODAY).assignedFrom).toBeTruthy();
    expect(validate(available, { ...ok, assignedFrom: "2026-12-05" }, TODAY).assignedFrom).toBeUndefined();
  });

  it("requires a due-back date", () => {
    expect(validate(available, { assignedFrom: "2026-12-09", expectedReturnDate: "" }, TODAY).expectedReturnDate).toBeTruthy();
  });

  it("refuses a due-back date before the hand-over", () => {
    expect(validate(available, { assignedFrom: "2026-12-09", expectedReturnDate: "2026-12-08" }, TODAY).expectedReturnDate).toBeTruthy();
  });

  it("refuses a due-back date after the settlement date, allows it on or before", () => {
    const form = { assignedFrom: "2026-12-09", expectedReturnDate: "2026-12-20" };
    expect(validate(available, form, TODAY, "2026-12-19").expectedReturnDate).toMatch(/settlement date/);
    expect(validate(available, form, TODAY, "2026-12-20").expectedReturnDate).toBeUndefined();
    expect(validate(available, form, TODAY, null).expectedReturnDate).toBeUndefined();
  });
});

describe("assignForRequest", () => {
  const form = { assignedFrom: "2026-12-09", expectedReturnDate: "2026-12-09", notes: "" };

  it("assigns an available card without taking anything back", async () => {
    const api = { unassign: vi.fn(), assign: vi.fn().mockResolvedValue({}) };
    await assignForRequest({ choice: { card: card("x"), kind: CHOICE.AVAILABLE }, request, form, today: TODAY, api });
    expect(api.unassign).not.toHaveBeenCalled();
    expect(api.assign).toHaveBeenCalledWith("x", expect.objectContaining({ employeeId: "5100014", cardRequestId: "ccr-1" }));
  });

  it("takes the card back today, then assigns it", async () => {
    const calls = [];
    const api = {
      unassign: vi.fn(async (id, body) => { calls.push(["unassign", id, body.returnDate]); }),
      assign: vi.fn(async (id) => { calls.push(["assign", id]); }),
    };
    const choice = { card: card("ttk", { currentHolder: holder("5100014", { trip: { id: "old-trip" } }) }), kind: CHOICE.TAKE_BACK };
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

describe("moving a card the requester already holds", () => {
  const own = card("own", { currentHolder: holder("5100014", { overdue: true, expectedReturnDate: "2026-11-20" }) });
  const other = card("other", { currentHolder: holder("5100099", { expectedReturnDate: "2026-12-30" }) });
  const named = card("named", { cardType: "INDIVIDUAL", currentHolder: holder("5100014") });

  it("finds only active pooled cards the requester holds", async () => {
    const { cardsHeldByRequester } = await import("../cardRequestAssign");
    expect(cardsHeldByRequester([own, other, named, card("free")], request).map((c) => c.cardId)).toEqual(["own"]);
  });

  it("preselects the preferred card, but never a busy one", () => {
    const choices = cardChoices([card("free"), own, other], request, TODAY);
    expect(defaultCardId(choices, "own")).toBe("own");
    expect(defaultCardId(choices, "other")).toBe("free");
    expect(defaultCardId(choices)).toBe("free");
  });

  it("moves the card today rather than on the trip start", async () => {
    const { isRequestersOwnCard } = await import("../cardRequestAssign");
    const choice = cardChoices([own], request, TODAY)[0];
    expect(isRequestersOwnCard(choice, request)).toBe(true);
    expect(defaultDates(request, TODAY, true)).toEqual({ assignedFrom: TODAY, expectedReturnDate: "" });
    expect(defaultDates(request, TODAY)).toEqual({ assignedFrom: "2026-12-09", expectedReturnDate: "" });
  });

  it("records the hand-over as a move when the card is linked to another trip", async () => {
    const api = { linkTrip: vi.fn(), unassign: vi.fn().mockResolvedValue({}), assign: vi.fn().mockResolvedValue({}) };
    const linked = card("own", { currentHolder: holder("5100014", { overdue: true, trip: { id: "old-trip" } }) });
    const choice = cardChoices([linked], request, TODAY)[0];
    await assignForRequest({ choice, request, form: { assignedFrom: TODAY, expectedReturnDate: "2026-12-09" }, today: TODAY, api });
    expect(api.linkTrip).not.toHaveBeenCalled();
    expect(api.unassign.mock.calls[0][1].reason).toMatch(/^Moved to CCR-2026-0007/);
    expect(api.assign).toHaveBeenCalledWith("own", expect.objectContaining({ employeeId: "5100014", cardRequestId: "ccr-1" }));
  });

  it("re-issues the requester's unlinked card against a card request instead of linking it", async () => {
    const api = { linkTrip: vi.fn(), changeSpendLimit: vi.fn(), unassign: vi.fn().mockResolvedValue({}), assign: vi.fn().mockResolvedValue({}) };
    const choice = cardChoices([own], request, TODAY)[0];
    await assignForRequest({ choice, request, form: { assignedFrom: TODAY, expectedReturnDate: "2026-12-09" }, today: TODAY, api });
    expect(api.linkTrip).not.toHaveBeenCalled();
    expect(api.assign).toHaveBeenCalledWith("own", expect.objectContaining({ cardRequestId: "ccr-1" }));
  });

  it("links an unlinked card to the trip in place, so no second issue row is created", async () => {
    const api = { linkTrip: vi.fn().mockResolvedValue({}), changeSpendLimit: vi.fn(), unassign: vi.fn(), assign: vi.fn() };
    const choice = cardChoices([own], reportRequest, TODAY)[0];
    await assignForRequest({ choice, request: reportRequest, form: { assignedFrom: TODAY, expectedReturnDate: "2026-12-09", spendLimit: "3000" }, today: TODAY, api });
    expect(api.linkTrip).toHaveBeenCalledWith("own", { tripReportId: "rep-1", expectedReturnDate: "2026-12-09" });
    expect(api.changeSpendLimit).toHaveBeenCalledWith("own", 3000, expect.stringContaining("Card request"));
    expect(api.unassign).not.toHaveBeenCalled();
    expect(api.assign).not.toHaveBeenCalled();
  });

  it("keeps the limit untouched when it already matches", async () => {
    const same = card("own", { currentHolder: holder("5100014", { spendLimit: 3000 }) });
    const api = { linkTrip: vi.fn().mockResolvedValue({}), changeSpendLimit: vi.fn() };
    await assignForRequest({ choice: cardChoices([same], reportRequest, TODAY)[0], request: reportRequest,
      form: { assignedFrom: TODAY, expectedReturnDate: "2026-12-09", spendLimit: "3000" }, today: TODAY, api });
    expect(api.changeSpendLimit).not.toHaveBeenCalled();
  });

  it("falls back to return-and-issue when the link is refused", async () => {
    const api = { linkTrip: vi.fn().mockRejectedValue(new Error("charged outside this trip")),
      unassign: vi.fn().mockResolvedValue({}), assign: vi.fn().mockResolvedValue({}) };
    await assignForRequest({ choice: cardChoices([own], reportRequest, TODAY)[0], request: reportRequest,
      form: { assignedFrom: TODAY, expectedReturnDate: "2026-12-09" }, today: TODAY, api });
    expect(api.unassign).toHaveBeenCalled();
    expect(api.assign).toHaveBeenCalled();
  });
});

describe("return-by window", () => {
  const trip = { issueDate: "2026-12-09", tripEnd: "2026-12-19" };

  it("allows the trip end up to 30 days after it", () => {
    expect(returnByError("2026-12-19", trip)).toBe("");
    expect(returnByError("2027-01-18", trip)).toBe("");
    expect(returnByRange(trip)).toEqual({ min: "2026-12-19", max: "2027-01-18" });
  });

  it("refuses a date before the trip ends or more than 30 days after", () => {
    expect(returnByError("2026-12-18", trip)).toMatch(/before the trip ends/);
    expect(returnByError("2027-01-19", trip)).toMatch(/within 30 days after the trip ends/);
  });

  it("caps the window at the settlement date", () => {
    expect(returnByRange({ ...trip, settlementDueDate: "2026-12-31" }).max).toBe("2026-12-31");
    expect(returnByError("2027-01-05", { ...trip, settlementDueDate: "2026-12-31" })).toMatch(/settlement date/);
  });

  it("asks for a date when none is chosen", () => {
    expect(returnByError("", trip)).toMatch(/Choose the date/);
  });

  it("validate applies the window when the trip end is known", () => {
    const choice = { card: { cardId: "x" }, kind: CHOICE.AVAILABLE };
    expect(validate(choice, { assignedFrom: "2026-12-09", expectedReturnDate: "2027-02-01" }, TODAY, null, "2026-12-19").expectedReturnDate)
      .toMatch(/within 30 days/);
  });
});

describe("available cards shortlist", () => {
  const ENG = { costCenterId: "cc-eng", costCenterCode: "ENG", source: "CARD" };
  const HR = { costCenterId: "cc-hr", costCenterCode: "HR", source: "CARD" };
  const ask = { ...request, amountNeeded: 25000, costCenterId: "cc-eng", costCenterCode: "ENG" };

  it("rates a card by its limit and its cost center", () => {
    expect(cardFit(card("a", { creditLimit: 40000, costCenter: ENG }), ask)).toMatchObject({ fit: FIT.MATCH, sameCostCenter: true });
    expect(cardFit(card("b", { creditLimit: 40000, costCenter: HR }), ask).fit).toBe(FIT.OTHER_COST_CENTER);
    expect(cardFit(card("c", { creditLimit: 20000, costCenter: ENG }), ask).fit).toBe(FIT.LOW_LIMIT);
    expect(cardFit(card("d", { creditLimit: 40000 }), ask).fit).toBe(FIT.MATCH); // no cost center: anyone may use it
  });

  it("ignores a pooled card's trip cost center, which says nothing about the next trip", () => {
    const tripCc = { costCenterId: "cc-hr", costCenterCode: "HR", source: "TRIP" };
    expect(cardFit(card("a", { creditLimit: 40000, costCenter: tripCc }), ask).fit).toBe(FIT.MATCH);
  });

  it("treats a request without amount or cost center as fitting any card", () => {
    expect(cardFit(card("a", { creditLimit: 1000, costCenter: HR }), request).fit).toBe(FIT.MATCH);
  });

  it("puts the requester's cost center first, then the smallest limit that covers, then other cost centers and low limits", () => {
    const cards = [
      card("low", { creditLimit: 15000, costCenter: ENG }),
      card("hr", { creditLimit: 25000, costCenter: HR }),
      card("eng-big", { creditLimit: 50000, costCenter: ENG }),
      card("any", { creditLimit: 30000 }),
      card("eng-small", { creditLimit: 30000, costCenter: ENG }),
    ];
    const order = cardChoices(cards, ask, TODAY).map((c) => c.card.cardId);
    expect(order).toEqual(["eng-small", "eng-big", "any", "hr", "low"]);
    expect(bestMatchId(cardChoices(cards, ask, TODAY))).toBe("eng-small");
  });

  it("keeps availability first: a fitting busy card never ranks above an available one", () => {
    const cards = [
      card("busy-fit", { creditLimit: 30000, costCenter: ENG, currentHolder: holder("E9", { expectedReturnDate: "2026-12-30" }) }),
      card("free-low", { creditLimit: 10000, costCenter: ENG }),
    ];
    expect(cardChoices(cards, ask, TODAY).map((c) => c.card.cardId)).toEqual(["free-low", "busy-fit"]);
  });

  it("has no best match when no available card fits, and preselects the first available one", () => {
    const choices = cardChoices([card("free-low", { creditLimit: 10000, costCenter: ENG })], ask, TODAY);
    expect(bestMatchId(choices)).toBeNull();
    expect(defaultCardId(choices)).toBe("free-low");
    expect(shortlistSummary(choices)).toEqual({ fitting: 0, available: 1 });
  });

  it("preselects the best match rather than the first card in the list", () => {
    const choices = cardChoices([card("hr", { creditLimit: 40000, costCenter: HR }), card("eng", { creditLimit: 40000, costCenter: ENG })], ask, TODAY);
    expect(defaultCardId(choices)).toBe("eng");
  });
});

import { describe, expect, it } from "vitest";
import { matchIntent, mentionsOtherPerson } from "./intents";
import { getModule, matchModuleFaq, MODULES } from "./modules";

describe("matchIntent", () => {
  it.each([
    ["What's my leave balance?", "leaveBalance"],
    ["how many leaves do I have left", "leaveBalance"],
    ["Apply for leave", "applyLeave"],
    ["How do I apply for leave?", "applyLeave"],
    ["Who's on leave today?", "onLeaveToday"],
    ["Upcoming holidays", "holidays"],
    ["Upcoming birthdays", "celebrations"],
    ["How many hours this month?", "hours"],
    ["where do I log time", "timesheet"],
    ["How many projects am I on?", "projects"],
    ["Where are my tasks?", "tasks"],
    ["take a tour", "tour"],
    ["hello", "greet"],
    ["thanks!", "thanks"],
    ["help", "help"],
  ])("%s → %s", (text, intent) => {
    expect(matchIntent(text)).toBe(intent);
  });

  it("returns null for unknown or empty text", () => {
    expect(matchIntent("what is the wifi password")).toBeNull();
    expect(matchIntent("   ")).toBeNull();
  });
});

// The assistant only ever reads the signed-in user's own data, so a question about someone
// else must be refused — never answered with the user's own numbers.
describe("matchIntent: only the signed-in user's own data", () => {
  it.each([
    "What is Ravi's leave balance?",
    "leave balance of ravi",
    "how many leaves does priya have left",
    "show leave balance for user 45",
    "How many hours has employee 102 logged this month?",
    "how many hours did my manager log",
    "what are his projects",
    "how many projects is she on",
    "tasks of my team",
    "my colleague's hours this month",
    "what's suresh's profile",
  ])("%s → otherPerson", (text) => {
    expect(matchIntent(text)).toBe("otherPerson");
  });

  it.each([
    ["What's my leave balance?", "leaveBalance"],
    ["how many leaves do I have left", "leaveBalance"],
    ["How many hours this month?", "hours"],
    ["how many hours have I logged for this month", "hours"],
    ["how many hours did i log for december", "hours"],
    ["How many projects am I on?", "projects"],
    ["Where are my tasks?", "tasks"],
    ["show my profile", "profile"],
    ["what's today's leave balance", "leaveBalance"],
  ])("%s → %s (own data still answered)", (text, intent) => {
    expect(matchIntent(text)).toBe(intent);
  });

  it("company-wide questions that name nobody in particular still work", () => {
    expect(matchIntent("Who's on leave today?")).toBe("onLeaveToday");
    expect(matchIntent("Upcoming birthdays")).toBe("celebrations");
    expect(matchIntent("Upcoming holidays")).toBe("holidays");
  });
});

describe("mentionsOtherPerson", () => {
  it("ignores ordinary contractions", () => {
    expect(mentionsOtherPerson("what's my leave balance")).toBe(false);
    expect(mentionsOtherPerson("who's on leave today")).toBe(false);
    expect(mentionsOtherPerson("let's check this month's hours")).toBe(false);
  });
});

describe("getModule", () => {
  it.each([
    ["/dashboard", "welcome"],
    ["/leave-management", "leave"],
    ["/leave-management/manager", "leave"],
    ["/timesheets/history", "timesheets"],
    ["/projects/42", "projects"],
    ["/my-work", "projects"],
    ["/expense-management/expenses/my", "expense-management"],
    ["/account-receivable/receivables", "account-receivable"],
  ])("%s → %s", (path, id) => {
    expect(getModule(path)?.id).toBe(id);
  });

  it("does not match a prefix that is only a partial segment", () => {
    expect(getModule("/projectsx")).toBeNull();
    expect(getModule("/unknown")).toBeNull();
  });
});

describe("matchModuleFaq", () => {
  const mod = (id) => MODULES.find((m) => m.id === id);

  it("answers module-specific questions", () => {
    expect(matchModuleFaq(mod("leave"), "Can I take a half day?")?.text).toMatch(/half-days are supported/);
    expect(matchModuleFaq(mod("timesheets"), "Why was my timesheet rejected?")?.text).toMatch(/Rejected entries/);
    expect(matchModuleFaq(mod("expense-management"), "What happens after I submit?")?.text).toMatch(/policy check/);
    expect(matchModuleFaq(mod("user-management"), "What is an access point?")?.text).toMatch(/Access points/);
  });

  it("lets general questions fall through to intents", () => {
    expect(matchModuleFaq(mod("leave"), "What's my leave balance?")).toBeNull();
    expect(matchModuleFaq(null, "anything")).toBeNull();
  });

  it("every module suggestion gets an answer (module FAQ or general intent)", () => {
    for (const m of MODULES) {
      for (const s of m.suggestions) {
        const answered = matchModuleFaq(m, s) || matchIntent(s);
        expect(answered, `${m.id}: "${s}"`).toBeTruthy();
      }
    }
  });
});

import { describe, expect, it } from "vitest";
import { formatCardMoney, limitStatus, parseCardAmount } from "../corporateCardApi";

describe("card spending limit helpers", () => {
  it("formats amounts in rupees, other currencies by code, and nothing for no amount", () => {
    expect(formatCardMoney(40000)).toBe("₹40,000.00");
    expect(formatCardMoney("1234.5", "USD")).toBe("USD 1,234.50");
    expect(formatCardMoney(null)).toBe("");
  });

  it("says what is left within the limit", () => {
    const s = limitStatus({ spendLimit: 40000, spent: 28500, currencyCode: "INR" });
    expect(s.isOver).toBe(false);
    expect(s.left).toBe(11500);
    expect(s.text).toBe("₹11,500.00 left of ₹40,000.00 limit");
  });

  it("says how far over the limit, without blocking", () => {
    const s = limitStatus({ spendLimit: 40000, spent: 43500 });
    expect(s.isOver).toBe(true);
    expect(s.over).toBe(3500);
    expect(s.left).toBe(0);
    expect(s.text).toContain("Over the limit by ₹3,500.00");
  });

  it("is exactly at the limit without being over, and null when there is no limit", () => {
    expect(limitStatus({ spendLimit: 40000, spent: 40000 }).isOver).toBe(false);
    expect(limitStatus({ spendLimit: null, spent: 100 })).toBeNull();
  });

  it("reads typed amounts: blank is null, invalid is NaN", () => {
    expect(parseCardAmount("40,000")).toBe(40000);
    expect(parseCardAmount("  ")).toBeNull();
    expect(parseCardAmount("0")).toBeNaN();
    expect(parseCardAmount("-1")).toBeNaN();
    expect(parseCardAmount("1.234")).toBeNaN();
    expect(parseCardAmount("abc")).toBeNaN();
  });
});

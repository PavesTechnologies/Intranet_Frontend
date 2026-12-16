import { describe, expect, it } from "vitest";
import { tripTitle, withoutReference } from "@/pages/expense-management/api/corporateCardApi";

describe("trip titles without reference numbers", () => {
  it("drops the leading reference from a request label", () => {
    expect(withoutReference("ADV-2026-2027-BC0C533C (visit to kk)")).toBe("visit to kk");
    expect(withoutReference("ADV-2026-2027-6E3D3F46 · visit the visit")).toBe("visit the visit");
    expect(withoutReference("ER-2026-0012 (Client (Pune) visit)")).toBe("Client (Pune) visit");
    expect(withoutReference("pune visit")).toBe("pune visit");
  });

  it("shows the trip's title, the reference only when there is no title", () => {
    expect(tripTitle({ reference: "ADV-2026-2027-14FEEDF3", title: "visit to hyderabad" })).toBe("visit to hyderabad");
    expect(tripTitle({ reference: "ADV-2026-2027-14FEEDF3" })).toBe("ADV-2026-2027-14FEEDF3");
    expect(tripTitle({ removed: true, title: "x" })).toBe("Trip removed");
  });
});

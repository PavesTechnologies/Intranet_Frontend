import React from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import FilterListbox from "../FilterListbox";

const OPTS = [
  { value: "All Status", label: "All statuses" },
  { value: "Draft", label: "Draft" },
  { value: "Submitted", label: "Submitted" },
  { value: "Partially Approved", label: "Partially approved" },
  { value: "Approved", label: "Approved" },
  { value: "Rejected", label: "Rejected" },
];

// jsdom has no layout: fake the button's rect so placement can be exercised.
const withRect = (top, bottom, innerHeight) => {
  window.innerHeight = innerHeight;
  Element.prototype.getBoundingClientRect = function () {
    return { top, bottom, left: 0, right: 100, width: 100, height: bottom - top, x: 0, y: top };
  };
};

const realGetRect = Element.prototype.getBoundingClientRect;
const realInnerHeight = window.innerHeight;

const open = async () => {
  const user = userEvent.setup();
  await user.click(screen.getByRole("button"));
  return document.querySelector('[role="listbox"]');
};

describe("FilterListbox clipping container", () => {
  afterEach(() => {
    Element.prototype.getBoundingClientRect = realGetRect;
    window.innerHeight = realInnerHeight;
  });

  it("measures the scrolling ancestor that would clip it, not the window", async () => {
    // A tall window, but the list lives in a scroll pane that ends at 400.
    window.innerHeight = 1000;
    Element.prototype.getBoundingClientRect = function () {
      if (this.dataset?.pane !== undefined) {
        return { top: 80, bottom: 400, left: 0, right: 500, width: 500, height: 320, x: 0, y: 80 };
      }
      return { top: 300, bottom: 336, left: 0, right: 100, width: 100, height: 36, x: 0, y: 300 };
    };

    render(
      <div data-pane style={{ overflowY: "auto" }}>
        <FilterListbox options={OPTS} value="All Status" onChange={() => {}} />
      </div>,
    );
    const list = await open();

    // 400 - 336 - 8 = 56px of real room below, so it must not claim the window's.
    expect(list.style.maxHeight).toBe("212px"); // flips up into 300 - 80 - 8
    expect(list.className).toContain("bottom-full");
  });
});

describe("FilterListbox visibleOptions", () => {
  afterEach(() => {
    Element.prototype.getBoundingClientRect = realGetRect;
    window.innerHeight = realInnerHeight;
  });

  it("caps the list to the asked-for number of rows so the rest scrolls", async () => {
    withRect(100, 136, 900); // room to spare below
    render(<FilterListbox options={OPTS} value="All Status" onChange={() => {}} visibleOptions={4} />);
    const list = await open();
    expect(list.style.maxHeight).toBe("152px"); // 4 rows + the list's own padding
    expect(list.className).toContain("overflow-y-auto");
  });

  it("shrinks the rows with the text size", async () => {
    withRect(100, 136, 900);
    render(<FilterListbox options={OPTS} value="All Status" onChange={() => {}} visibleOptions={4} size="xs" />);
    const list = await open();
    expect(list.className).toContain("text-xs");
    expect(list.style.maxHeight).toBe("136px"); // 4 shorter rows + padding
  });

  it("leaves other dropdowns at the default height", async () => {
    withRect(100, 136, 900);
    render(<FilterListbox options={OPTS} value="All Status" onChange={() => {}} />);
    const list = await open();
    expect(list.style.maxHeight).toBe("240px");
    expect(list.className).toContain("text-sm");
  });
});

describe("FilterListbox placement", () => {
  afterEach(() => {
    Element.prototype.getBoundingClientRect = realGetRect;
    window.innerHeight = realInnerHeight;
  });

  beforeEach(() => {
    render(<FilterListbox options={OPTS} value="All Status" onChange={() => {}} />);
  });

  it("opens downward when there is usable room below", async () => {
    withRect(360, 396, 640); // 236px below: short of the cap, but plenty usable
    const list = await open();
    expect(list.className).toContain("top-full");
    expect(list.style.maxHeight).toBe("236px");
  });

  it("flips up only when room below is unusable, and never taller than the room above", async () => {
    withRect(500, 536, 600); // 56px below, 492 above
    const list = await open();
    expect(list.className).toContain("bottom-full");
    expect(list.style.maxHeight).toBe("240px");
  });

  it("never asks for more height than the side it opens on has", async () => {
    withRect(100, 136, 200); // 56px below, 92 above: cramped both ways
    const list = await open();
    expect(list.className).toContain("bottom-full");
    expect(list.style.maxHeight).toBe("92px"); // fits above, does not run off the top
  });
});

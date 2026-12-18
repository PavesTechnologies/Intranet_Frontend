import React from "react";
import { describe, expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import PageViewToggle, { PAGE_VIEWS, usePageView } from "../PageViewToggle";

function Page({ deepLinked }) {
  const [view, setView] = usePageView(deepLinked ? PAGE_VIEWS.DATA : PAGE_VIEWS.GUIDE);
  const location = useLocation();
  return (
    <>
      <PageViewToggle view={view} onChange={setView} dataLabel="My advances" />
      <p data-testid="shown">{view}</p>
      <p data-testid="url">{location.search}</p>
    </>
  );
}

const renderAt = (entry, deepLinked) =>
  render(<MemoryRouter initialEntries={[entry]}><Page deepLinked={deepLinked} /></MemoryRouter>);

describe("page view: How it works vs data", () => {
  it("a record link opens the data, and How it works still switches to the guide", () => {
    renderAt("/expense-management/cash-advance/my?advance=a1", true);
    expect(screen.getByTestId("shown").textContent).toBe(PAGE_VIEWS.DATA);
    fireEvent.click(screen.getByRole("tab", { name: /How it works/ }));
    expect(screen.getByTestId("shown").textContent).toBe(PAGE_VIEWS.GUIDE);
    expect(screen.getByTestId("url").textContent).toBe("?advance=a1&view=guide");
    fireEvent.click(screen.getByRole("tab", { name: /My advances/ }));
    expect(screen.getByTestId("shown").textContent).toBe(PAGE_VIEWS.DATA);
    expect(screen.getByTestId("url").textContent).toBe("?advance=a1");
  });

  it("a plain link opens the guide and switches to the data", () => {
    renderAt("/expense-management/cash-advance/my", false);
    expect(screen.getByTestId("shown").textContent).toBe(PAGE_VIEWS.GUIDE);
    fireEvent.click(screen.getByRole("tab", { name: /My advances/ }));
    expect(screen.getByTestId("url").textContent).toBe("?view=data");
  });
});

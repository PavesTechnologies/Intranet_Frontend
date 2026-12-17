import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import Sidebar from "./Sidebar";
import { APPLICATIONS } from "../../utils/applicationRoutes";
import { useAuth } from "../../contexts/AuthContext";
import { findActiveArCategory, getArSubmenu } from "../../config/navigationMenus";

vi.mock("../../contexts/AuthContext", () => ({ useAuth: vi.fn() }));

const FE = "Finance_Executive";
const FM = "Finance_Manager";
const SA = "Super_Admin";
const hasRoleFor = (roles) => (allowed) => allowed.some((r) => roles.map((x) => x.toUpperCase()).includes(String(r).toUpperCase()));

/** { category: [page labels] } as the user sees it; a direct link maps to itself. */
const tree = (roles) => Object.fromEntries(getArSubmenu(hasRoleFor(roles)).map((i) => [i.label, i.children ? i.children.map((c) => c.label) : [i.label]]));
const pages = (roles) => getArSubmenu(hasRoleFor(roles)).flatMap((i) => (i.children ? i.children : [i]));

/* ------------------------------------------------------------------ */
describe("AR menu configuration", () => {
  it("groups the pages into the functional categories, in order", () => {
    expect(tree([FE, FM])).toEqual({
      Dashboard: ["Dashboard"],
      "Billing & Invoicing": ["How It Works", "Project Billing Setup", "Billing Approvals", "Billing Data Acquisition", "Tax Calculation", "Invoice Generation", "Invoice Approval"],
      "Receivables & Payments": ["Outstanding Receivables", "Payment Tracking", "Payment Confirmations", "Promise-to-Pay", "Payments"],
      "Customer Management": ["Incoming Client Emails", "Customer Follow-ups", "Customer Issues"],
      "Collections & Reminders": ["Payment Reminders", "Reminders & Collections"],
      "Reports & Adjustments": ["Aging & Customer Ledger", "Credit & Debit Notes", "Reconciliation"],
      Configuration: ["Configuration"],
    });
  });

  it("keeps each role's existing pages (Maker-Checker split and Finance-only screens)", () => {
    const labels = (roles) => pages(roles).map((p) => p.label).sort();
    // Finance Executive: Maker pages + every receivables page, no approvals.
    expect(labels([FE])).toEqual(
      [
        "Dashboard", "How It Works", "Project Billing Setup", "Billing Data Acquisition", "Tax Calculation", "Invoice Generation", "Outstanding Receivables",
        "Payment Tracking", "Payment Confirmations", "Promise-to-Pay", "Payments", "Incoming Client Emails", "Customer Follow-ups",
        "Customer Issues", "Payment Reminders", "Reminders & Collections", "Aging & Customer Ledger", "Credit & Debit Notes", "Configuration",
      ].sort()
    );
    // Finance Manager only: approvals + receivables pages + operations reconciliation; no Maker pages,
    // and not the How It Works guide — the Checker's part of billing is just the two approvals.
    expect(tree([FM])).toEqual({
      "Billing & Invoicing": ["Billing Approvals", "Invoice Approval"],
      "Receivables & Payments": ["Outstanding Receivables", "Payment Tracking", "Payment Confirmations", "Promise-to-Pay", "Payments"],
      "Customer Management": ["Incoming Client Emails", "Customer Follow-ups", "Customer Issues"],
      "Collections & Reminders": ["Payment Reminders", "Reminders & Collections"],
      "Reports & Adjustments": ["Aging & Customer Ledger", "Credit & Debit Notes", "Reconciliation"],
    });
    // Super Admin: Maker pages, but none of the Finance-only screens — an empty category disappears.
    expect(tree([SA])).toEqual({
      Dashboard: ["Dashboard"],
      "Billing & Invoicing": ["How It Works", "Project Billing Setup", "Billing Data Acquisition", "Tax Calculation", "Invoice Generation"],
      // Outstanding Receivables is AR_FINANCE_ROLES (the backend's @AnyFinanceRole), which excludes Super Admin.
      "Receivables & Payments": ["Payments"],
      "Collections & Reminders": ["Reminders & Collections"],
      "Reports & Adjustments": ["Credit & Debit Notes"],
      Configuration: ["Configuration"],
    });
  });

  it("links every page to its existing route", () => {
    expect(Object.fromEntries(pages([FE, FM]).map((p) => [p.label, p.to]))).toEqual({
      Dashboard: "/account-receivable/dashboard",
      "How It Works": "/account-receivable/billing-invoicing/how-it-works",
      "Project Billing Setup": "/account-receivable/project-billing-setup/overview",
      "Billing Approvals": "/account-receivable/billing-approvals",
      "Billing Data Acquisition": "/account-receivable/billing-data-acquisition/workspace",
      "Tax Calculation": "/account-receivable/tax-calculation",
      "Invoice Generation": "/account-receivable/invoice-generation",
      "Invoice Approval": "/account-receivable/invoice-approval",
      "Outstanding Receivables": "/account-receivable/receivables",
      "Payment Tracking": "/account-receivable/payment-tracking",
      "Payment Confirmations": "/account-receivable/payment-confirmations",
      "Promise-to-Pay": "/account-receivable/promise-to-pay",
      Payments: "/account-receivable/payments",
      "Incoming Client Emails": "/account-receivable/incoming-emails",
      "Customer Follow-ups": "/account-receivable/customer-follow-ups",
      "Customer Issues": "/account-receivable/customer-issues",
      "Payment Reminders": "/account-receivable/payment-reminders",
      "Reminders & Collections": "/account-receivable/collections",
      "Aging & Customer Ledger": "/account-receivable/outstanding-receivables",
      "Credit & Debit Notes": "/account-receivable/adjustment-notes",
      Reconciliation: "/account-receivable/operations/reconciliation",
      Configuration: "/account-receivable/master-data",
    });
  });

  it("finds the category of any AR page, including detail and edit sub-routes", () => {
    const menu = getArSubmenu(hasRoleFor([FE, FM]));
    const cat = (path) => findActiveArCategory(menu, path)?.label ?? null;
    expect(cat("/account-receivable/dashboard")).toBe("Dashboard");
    expect(cat("/account-receivable/project-billing-setup/configurations/new")).toBe("Billing & Invoicing");
    expect(cat("/account-receivable/billing-data-acquisition/p-1")).toBe("Billing & Invoicing");
    expect(cat("/account-receivable/invoices/s-1")).toBe("Billing & Invoicing");
    expect(cat("/account-receivable/payment-tracking/p-1/edit")).toBe("Receivables & Payments");
    expect(cat("/account-receivable/receivables")).toBe("Receivables & Payments");
    expect(cat("/account-receivable/customer-issues/i-1")).toBe("Customer Management");
    expect(cat("/account-receivable/payment-reminders/calendar")).toBe("Collections & Reminders");
    expect(cat("/account-receivable/outstanding-receivables/ledger")).toBe("Reports & Adjustments");
    expect(cat("/account-receivable/customer-ledger/c-1")).toBe("Reports & Adjustments");
    expect(cat("/account-receivable/master-data/tax-configuration")).toBe("Configuration");
    expect(cat("/account-receivable/configurations")).toBe("Configuration");
    expect(cat("/finance/dashboard")).toBeNull();
  });
});

/* ------------------------------------------------------------------ */
function LocationProbe() {
  const loc = useLocation();
  return <div data-testid="location">{loc.pathname}</div>;
}

const renderSidebar = (roles, path = "/finance/dashboard") => {
  useAuth.mockReturnValue({ user: { roles }, hasRole: hasRoleFor(roles), hasAnyPermission: () => true });
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Sidebar isCollapsed={false} activeApplication={APPLICATIONS.FINANCE} />
      <LocationProbe />
    </MemoryRouter>
  );
};
const trigger = () => screen.getByRole("button", { name: "Account Receivable" });
const openAr = () => fireEvent.mouseEnter(trigger().closest("li"));
const firstLevel = () => screen.getByRole("menu", { name: "Account Receivable" });
const category = (name) => within(firstLevel()).getByRole("menuitem", { name });
const secondLevel = (name) => screen.queryByRole("menu", { name });
const flushFrames = () => act(() => new Promise((r) => requestAnimationFrame(() => r())));

describe("AR sidebar flyouts", () => {
  beforeEach(() => vi.clearAllMocks());

  it("shows the categories, opens one at a time on click and collapses on a second click", () => {
    renderSidebar([FE]);
    openAr();
    const rows = within(firstLevel()).getAllByRole("menuitem").map((r) => r.textContent);
    expect(rows).toEqual(["Dashboard", "Billing & Invoicing", "Receivables & Payments", "Customer Management", "Collections & Reminders", "Reports & Adjustments", "Configuration"]);
    // Dashboard and Configuration are direct links; categories are expandable buttons.
    expect(category("Dashboard")).toHaveAttribute("href", "/account-receivable/dashboard");
    expect(category("Configuration")).toHaveAttribute("href", "/account-receivable/master-data");
    expect(category("Billing & Invoicing")).toHaveAttribute("aria-expanded", "false");

    fireEvent.click(category("Billing & Invoicing"));
    const billing = secondLevel("Billing & Invoicing");
    expect(billing).not.toBeNull();
    expect(within(billing).queryByText("Billing & Invoicing")).toBeNull(); // no heading row
    expect(within(billing).getAllByRole("menuitem").map((a) => [a.textContent, a.getAttribute("href")])).toEqual([
      ["How It Works", "/account-receivable/billing-invoicing/how-it-works"],
      ["Project Billing Setup", "/account-receivable/project-billing-setup/overview"],
      ["Billing Data Acquisition", "/account-receivable/billing-data-acquisition/workspace"],
      ["Tax Calculation", "/account-receivable/tax-calculation"],
      ["Invoice Generation", "/account-receivable/invoice-generation"],
    ]);
    expect(category("Billing & Invoicing")).toHaveAttribute("aria-expanded", "true");

    fireEvent.click(category("Collections & Reminders"));
    expect(secondLevel("Billing & Invoicing")).toBeNull();
    expect(within(secondLevel("Collections & Reminders")).getAllByRole("menuitem").map((a) => a.textContent)).toEqual(["Payment Reminders", "Reminders & Collections"]);

    fireEvent.click(category("Collections & Reminders"));
    expect(secondLevel("Collections & Reminders")).toBeNull();
  });

  it("opens a category's pages on hover, like the other flyouts", () => {
    renderSidebar([FE]);
    openAr();
    fireEvent.mouseEnter(category("Customer Management").closest("li"));
    expect(within(secondLevel("Customer Management")).getAllByRole("menuitem").map((a) => a.textContent)).toEqual([
      "Incoming Client Emails", "Customer Follow-ups", "Customer Issues",
    ]);
  });

  it("navigates to the existing page and closes the menus", () => {
    renderSidebar([FE]);
    openAr();
    fireEvent.click(category("Receivables & Payments"));
    fireEvent.click(within(secondLevel("Receivables & Payments")).getByRole("menuitem", { name: "Promise-to-Pay" }));
    expect(screen.getByTestId("location")).toHaveTextContent("/account-receivable/promise-to-pay");
    expect(screen.queryByRole("menu", { name: "Account Receivable" })).toBeNull();
  });

  it("highlights and re-opens the category of the current page on a direct URL", () => {
    renderSidebar([FE], "/account-receivable/payment-tracking/p-1/edit");
    openAr();
    expect(category("Receivables & Payments").className).toContain("bg-blue-100");
    expect(category("Billing & Invoicing").className).not.toContain("bg-blue-100");
    const menu = secondLevel("Receivables & Payments");
    expect(menu).not.toBeNull();
    expect(within(menu).getByRole("menuitem", { name: "Payment Tracking" })).toHaveAttribute("aria-current", "page");
    expect(within(menu).getByRole("menuitem", { name: "Payments" })).not.toHaveAttribute("aria-current");
  });

  it("highlights a direct-link page (Configuration sub-route) without opening a flyout", () => {
    renderSidebar([FE], "/account-receivable/master-data/payment-terms");
    openAr();
    expect(category("Configuration")).toHaveAttribute("aria-current", "page");
    expect(screen.getAllByRole("menu")).toHaveLength(1);
  });

  it("closes when clicking outside", () => {
    renderSidebar([FE]);
    openAr();
    fireEvent.click(category("Billing & Invoicing"));
    fireEvent.mouseDown(document.body);
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("is keyboard accessible", async () => {
    renderSidebar([FE]);
    trigger().focus();
    fireEvent.keyDown(trigger(), { key: "Enter" });
    await flushFrames();
    expect(document.activeElement).toBe(category("Dashboard"));
    fireEvent.keyDown(document.activeElement, { key: "ArrowDown" });
    expect(document.activeElement).toBe(category("Billing & Invoicing"));
    fireEvent.keyDown(document.activeElement, { key: "ArrowRight" });
    await flushFrames();
    const billing = secondLevel("Billing & Invoicing");
    expect(document.activeElement).toBe(within(billing).getByRole("menuitem", { name: "How It Works" }));
    fireEvent.keyDown(document.activeElement, { key: "ArrowDown" });
    expect(document.activeElement).toBe(within(billing).getByRole("menuitem", { name: "Project Billing Setup" }));
    fireEvent.keyDown(document.activeElement, { key: "Escape" });
    expect(secondLevel("Billing & Invoicing")).toBeNull();
    expect(document.activeElement).toBe(category("Billing & Invoicing"));
    fireEvent.keyDown(document.activeElement, { key: "Escape" });
    expect(screen.queryByRole("menu")).toBeNull();
    expect(document.activeElement).toBe(trigger());
  });

  it("shows each role only its own categories", () => {
    renderSidebar([FM]);
    openAr();
    expect(within(firstLevel()).getAllByRole("menuitem").map((r) => r.textContent)).toEqual([
      "Billing & Invoicing", "Receivables & Payments", "Customer Management", "Collections & Reminders", "Reports & Adjustments",
    ]);
    fireEvent.click(category("Billing & Invoicing"));
    expect(within(secondLevel("Billing & Invoicing")).getAllByRole("menuitem").map((a) => a.textContent)).toEqual(["Billing Approvals", "Invoice Approval"]);
  });

  it("keeps the second flyout inside a narrow viewport", () => {
    const original = window.innerWidth;
    window.innerWidth = 400;
    try {
      renderSidebar([FE]);
      openAr();
      const row = category("Billing & Invoicing");
      row.getBoundingClientRect = () => ({ top: 100, bottom: 136, left: 256, right: 476, width: 220, height: 36 });
      fireEvent.click(row);
      const left = parseFloat(secondLevel("Billing & Invoicing").style.left);
      expect(left + 220).toBeLessThanOrEqual(400);
    } finally {
      window.innerWidth = original;
    }
  });
});

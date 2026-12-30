import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import Sidebar from "./Sidebar";
import { APPLICATIONS } from "../../utils/applicationRoutes";
import { useAuth } from "../../contexts/AuthContext";
import { findActiveArCategory, getArSubmenu } from "../../config/navigationMenus";
import appSource from "../../App.jsx?raw";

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
      "Receivables & Payments": ["How It Works", "Outstanding Receivables", "Payment Tracking", "Payment Confirmations", "Promise-to-Pay", "Payments"],
      "Customer Management": ["How It Works", "Incoming Client Emails", "Customer Follow-ups", "Customer Issues"],
      "Collections & Reminders": ["How It Works", "Payment Reminders"],
      "Reports & Adjustments": ["How It Works", "Aging & Customer Ledger", "Credit & Debit Notes", "Reconciliation"],
      "Tax Management": ["How It Works", "Tax Dashboard", "GST Configuration", "TDS Configuration", "LUT Management", "Customer Tax Profile", "TDS Receivable", "TDS Reconciliation", "GST Returns", "Tax Reports", "Exchange Rate Management"],
      Configuration: ["How It Works", "Master Data"],
    });
  });

  it("keeps each role's existing pages (Maker-Checker split and Finance-only screens)", () => {
    const labels = (roles) => pages(roles).map((p) => p.label).sort();
    // Finance Executive: Maker pages + every receivables page, no approvals.
    expect(labels([FE])).toEqual(
      [
        "Dashboard", "How It Works", "Project Billing Setup", "Billing Data Acquisition", "Tax Calculation", "Invoice Generation", "Outstanding Receivables",
        "Payment Tracking", "Payment Confirmations", "Promise-to-Pay", "Payments", "Incoming Client Emails", "Customer Follow-ups",
        "Customer Issues", "Payment Reminders", "Aging & Customer Ledger", "Credit & Debit Notes", "Master Data",
        ...["Tax Dashboard", "GST Configuration", "TDS Configuration", "LUT Management", "Customer Tax Profile", "TDS Receivable", "TDS Reconciliation", "GST Returns", "Tax Reports", "Exchange Rate Management"],
        // One How It Works guide per group the Executive sees besides Billing: five Finance groups and Configuration.
        ...Array(6).fill("How It Works"),
      ].sort()
    );
    // Finance Manager only: approvals + receivables pages + operations reconciliation; no Maker pages,
    // and not the Billing & Invoicing guide — the Checker's part of billing is just the two approvals.
    // Every Finance group does open with its own How It Works guide.
    expect(tree([FM])).toEqual({
      "Billing & Invoicing": ["Billing Approvals", "Invoice Approval"],
      "Receivables & Payments": ["How It Works", "Outstanding Receivables", "Payment Tracking", "Payment Confirmations", "Promise-to-Pay", "Payments"],
      "Customer Management": ["How It Works", "Incoming Client Emails", "Customer Follow-ups", "Customer Issues"],
      "Collections & Reminders": ["How It Works", "Payment Reminders"],
      "Reports & Adjustments": ["How It Works", "Aging & Customer Ledger", "Credit & Debit Notes", "Reconciliation"],
      "Tax Management": ["How It Works", "Tax Dashboard", "GST Configuration", "TDS Configuration", "LUT Management", "Customer Tax Profile", "TDS Receivable", "TDS Reconciliation", "GST Returns", "Tax Reports", "Exchange Rate Management"],
    });
    // Super Admin: Maker pages, but none of the Finance-only screens — an empty category disappears. Credit & Debit Notes
    // and Tax Management are Finance-only (the backend's /receivable-adjustments and tax APIs are @AnyFinanceRole).
    expect(tree([SA])).toEqual({
      Dashboard: ["Dashboard"],
      "Billing & Invoicing": ["How It Works", "Project Billing Setup", "Billing Data Acquisition", "Tax Calculation", "Invoice Generation"],
      // Outstanding Receivables is AR_FINANCE_ROLES (the backend's @AnyFinanceRole), which excludes Super Admin.
      "Receivables & Payments": ["Payments"],
      Configuration: ["How It Works", "Master Data"],
    });
  });

  it("links every page to its existing route", () => {
    const AR = "/account-receivable";
    // Labels repeat (each group has a How It Works), so compare [group, page, route] in menu order.
    const links = getArSubmenu(hasRoleFor([FE, FM])).flatMap((group) =>
      (group.children || [group]).map((p) => [group.label, p.label, p.to])
    );
    expect(links).toEqual([
      ["Dashboard", "Dashboard", `${AR}/dashboard`],
      ["Billing & Invoicing", "How It Works", `${AR}/billing-invoicing/how-it-works`],
      ["Billing & Invoicing", "Project Billing Setup", `${AR}/project-billing-setup/overview`],
      ["Billing & Invoicing", "Billing Approvals", `${AR}/billing-approvals`],
      ["Billing & Invoicing", "Billing Data Acquisition", `${AR}/billing-data-acquisition/workspace`],
      ["Billing & Invoicing", "Tax Calculation", `${AR}/tax-calculation`],
      ["Billing & Invoicing", "Invoice Generation", `${AR}/invoice-generation`],
      ["Billing & Invoicing", "Invoice Approval", `${AR}/invoice-approval`],
      ["Receivables & Payments", "How It Works", `${AR}/receivables-payments/how-it-works`],
      ["Receivables & Payments", "Outstanding Receivables", `${AR}/receivables`],
      ["Receivables & Payments", "Payment Tracking", `${AR}/payment-tracking`],
      ["Receivables & Payments", "Payment Confirmations", `${AR}/payment-confirmations`],
      ["Receivables & Payments", "Promise-to-Pay", `${AR}/promise-to-pay`],
      ["Receivables & Payments", "Payments", `${AR}/payments`],
      ["Customer Management", "How It Works", `${AR}/customer-management/how-it-works`],
      ["Customer Management", "Incoming Client Emails", `${AR}/incoming-emails`],
      ["Customer Management", "Customer Follow-ups", `${AR}/customer-follow-ups`],
      ["Customer Management", "Customer Issues", `${AR}/customer-issues`],
      ["Collections & Reminders", "How It Works", `${AR}/collections-reminders/how-it-works`],
      ["Collections & Reminders", "Payment Reminders", `${AR}/payment-reminders`],
      ["Reports & Adjustments", "How It Works", `${AR}/reports-adjustments/how-it-works`],
      ["Reports & Adjustments", "Aging & Customer Ledger", `${AR}/outstanding-receivables`],
      ["Reports & Adjustments", "Credit & Debit Notes", `${AR}/adjustment-notes`],
      ["Reports & Adjustments", "Reconciliation", `${AR}/operations/reconciliation`],
      ["Tax Management", "How It Works", `${AR}/tax-management/how-it-works`],
      ["Tax Management", "Tax Dashboard", `${AR}/tax/dashboard`],
      ["Tax Management", "GST Configuration", `${AR}/tax/gst-configuration`],
      ["Tax Management", "TDS Configuration", `${AR}/tax/tds-configuration`],
      ["Tax Management", "LUT Management", `${AR}/tax/luts`],
      ["Tax Management", "Customer Tax Profile", `${AR}/tax/customer-profiles`],
      ["Tax Management", "TDS Receivable", `${AR}/tax/tds-receivable`],
      ["Tax Management", "TDS Reconciliation", `${AR}/tax/tds-reconciliation`],
      ["Tax Management", "GST Returns", `${AR}/tax/gst-returns`],
      ["Tax Management", "Tax Reports", `${AR}/tax/reports`],
      ["Tax Management", "Exchange Rate Management", `${AR}/tax/exchange-rates`],
      ["Configuration", "How It Works", `${AR}/configuration/how-it-works`],
      ["Configuration", "Master Data", `${AR}/master-data`],
    ]);
  });

  it("gives every How It Works guide a route of its own in App.jsx", () => {
    for (const slug of ["billing-invoicing", "receivables-payments", "customer-management", "collections-reminders", "reports-adjustments", "tax-management", "configuration"]) {
      expect(appSource).toContain(`path="${slug}/how-it-works"`);
    }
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
    expect(cat("/account-receivable/collections-reminders/how-it-works")).toBe("Collections & Reminders");
    // Reminders & Collections is not in the menu, so its page belongs to no category.
    expect(cat("/account-receivable/collections")).toBeNull();
    expect(cat("/account-receivable/outstanding-receivables/ledger")).toBe("Reports & Adjustments");
    expect(cat("/account-receivable/customer-ledger/c-1")).toBe("Reports & Adjustments");
    expect(cat("/account-receivable/master-data/tax-configuration")).toBe("Configuration");
    expect(cat("/account-receivable/configurations")).toBe("Configuration");
    expect(cat("/account-receivable/configuration/how-it-works")).toBe("Configuration");
    expect(cat("/account-receivable/tax-management/how-it-works")).toBe("Tax Management");
    expect(cat("/account-receivable/reports-adjustments/how-it-works")).toBe("Reports & Adjustments");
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
    expect(rows).toEqual(["Dashboard", "Billing & Invoicing", "Receivables & Payments", "Customer Management", "Collections & Reminders", "Reports & Adjustments", "Tax Management", "Configuration"]);
    // Dashboard is a direct link; every other row, Configuration included, is an expandable group.
    expect(category("Dashboard")).toHaveAttribute("href", "/account-receivable/dashboard");
    expect(category("Configuration")).toHaveAttribute("aria-expanded", "false");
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
    expect(within(secondLevel("Collections & Reminders")).getAllByRole("menuitem").map((a) => [a.textContent, a.getAttribute("href")])).toEqual([
      ["How It Works", "/account-receivable/collections-reminders/how-it-works"],
      ["Payment Reminders", "/account-receivable/payment-reminders"],
    ]);

    fireEvent.click(category("Collections & Reminders"));
    expect(secondLevel("Collections & Reminders")).toBeNull();
  });

  it("opens a category's pages on hover, like the other flyouts", () => {
    renderSidebar([FE]);
    openAr();
    fireEvent.mouseEnter(category("Customer Management").closest("li"));
    expect(within(secondLevel("Customer Management")).getAllByRole("menuitem").map((a) => a.textContent)).toEqual([
      "How It Works", "Incoming Client Emails", "Customer Follow-ups", "Customer Issues",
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

  it("highlights Master Data, not its guide, on a Configuration sub-route", () => {
    renderSidebar([FE], "/account-receivable/master-data/payment-terms");
    openAr();
    expect(category("Configuration").className).toContain("bg-blue-100");
    const menu = secondLevel("Configuration");
    expect(within(menu).getByRole("menuitem", { name: "Master Data" })).toHaveAttribute("aria-current", "page");
    expect(within(menu).getByRole("menuitem", { name: "How It Works" })).not.toHaveAttribute("aria-current");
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
      "Billing & Invoicing", "Receivables & Payments", "Customer Management", "Collections & Reminders", "Reports & Adjustments", "Tax Management",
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

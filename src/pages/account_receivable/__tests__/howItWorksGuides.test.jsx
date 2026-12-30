import { describe, it, expect, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

vi.mock("../../../contexts/AuthContext", () => ({ useAuth: vi.fn() }));

import { useAuth } from "../../../contexts/AuthContext";
import BillingInvoiceGuide from "../pages/BillingInvoiceGuide";
import ReceivablesPaymentsGuide from "../pages/guides/ReceivablesPaymentsGuide";
import CustomerManagementGuide from "../pages/guides/CustomerManagementGuide";
import CollectionsRemindersGuide from "../pages/guides/CollectionsRemindersGuide";
import ReportsAdjustmentsGuide from "../pages/guides/ReportsAdjustmentsGuide";
import TaxManagementGuide from "../pages/guides/TaxManagementGuide";
import ConfigurationGuide from "../pages/guides/ConfigurationGuide";

const FE = "Finance_Executive";
const FM = "Finance_Manager";
const SA = "Super_Admin";

const renderAs = (roles, Guide) => {
  useAuth.mockReturnValue({
    hasRole: (allowed) => allowed.some((r) => roles.map((x) => x.toUpperCase()).includes(String(r).toUpperCase())),
  });
  return render(
    <MemoryRouter>
      <Guide />
    </MemoryRouter>
  );
};

const linkTargets = () => screen.queryAllByRole("link").map((a) => a.getAttribute("href"));

describe("AR How It Works guides", () => {
  it.each([
    ["Receivables & Payments", ReceivablesPaymentsGuide, [FE]],
    ["Customer Management", CustomerManagementGuide, [FE]],
    ["Collections & Reminders", CollectionsRemindersGuide, [FE]],
    ["Reports & Adjustments", ReportsAdjustmentsGuide, [FM]],
    ["Tax Management", TaxManagementGuide, [FE]],
    ["Configuration", ConfigurationGuide, [FE]],
  ])("%s renders its hero, steps, flow and statuses", (title, Guide, roles) => {
    renderAs(roles, Guide);
    expect(screen.getByRole("heading", { level: 2, name: title })).toBeInTheDocument();
    expect(screen.getByRole("tablist")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Statuses you will see" })).toBeInTheDocument();
    // Example cards are labelled as examples, never shown as real data.
    expect(screen.getAllByText(/example/i).length).toBeGreaterThan(0);
  });

  it("leaves out links to pages the reader's role cannot open", () => {
    // Reconciliation is Finance Manager only.
    renderAs([FE], ReportsAdjustmentsGuide);
    expect(linkTargets()).not.toContain("/account-receivable/operations/reconciliation");
    expect(linkTargets()).toContain("/account-receivable/adjustment-notes");
  });

  it("shows the Finance Manager the Reconciliation link", () => {
    renderAs([FM], ReportsAdjustmentsGuide);
    expect(linkTargets()).toContain("/account-receivable/operations/reconciliation");
  });

  it("does not send a Super Admin to Finance-only pages from the Configuration guide", () => {
    renderAs([SA], ConfigurationGuide);
    expect(linkTargets()).toContain("/account-receivable/master-data");
    expect(linkTargets()).not.toContain("/account-receivable/tax/exchange-rates");
  });

  it("hides the Billing guide's approval and Finance-only links from a Super Admin", () => {
    renderAs([SA], BillingInvoiceGuide);
    const targets = linkTargets();
    expect(targets).toContain("/account-receivable/project-billing-setup/overview");
    expect(targets).not.toContain("/account-receivable/receivables");
    expect(targets).not.toContain("/account-receivable/adjustment-notes");
  });

  it("explains the billing-type naming rule behind a missing Time & Material option", () => {
    renderAs([FE], ConfigurationGuide);
    fireEvent.click(screen.getByRole("tab", { name: /Billing Types/ }));
    expect(screen.getByText(/does not appear in the setup/)).toBeInTheDocument();
  });
});

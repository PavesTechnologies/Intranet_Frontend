/**
 * Hover-menu data for the Intranet / Finance sidebar modules whose menus are not
 * driven by sidebarConfig.js (User Management, Resource Management, Account
 * Receivable, AI Screening), plus the per-role selection logic for them.
 *
 * Lives outside Sidebar.jsx so the global search (components/GlobalSearch) offers
 * exactly the pages the sidebar shows each user — both read from here.
 */
import { AR_MAKER_ROLES, AR_CHECKER_ROLES, AR_FINANCE_ROLES } from "./sidebarConfig";
import { filterMenuByRole } from "../utils/sidebarPermissions";

export const userManagementSubmenu = [
  { label: "User Manage", to: "/user-management/users" },
  { label: "Role Manage", to: "/user-management/roles" },
  { label: "Permission Manage", to: "/user-management/permissions" },
  { label: "Group Manage", to: "/user-management/groups" },
  { label: "Access Point Manage", to: "/user-management/access-points" },
];

// DATA FOR THE POP LABEL / SUBMENU
export const resourceManagementSubmenu = [
  { label: "Client Management", to: "/resource-management" },
  { label: "Resource Project Management", to: "/resource-management/projects" },
  // { label: "Asset Categories", to: "/resource-management/asset-categories" },
  // { label: "Asset Types", to: "/resource-management/asset-types" },
  {
    label: "Workforce Availability",
    to: "/resource-management/workforce-availability",
  },
  { label: "Demand Management", to: "/resource-management/demand" },
  { label: "Roll-Off Management", to: "/resource-management/roleoff" },
  { label: "Bench Management", to: "/resource-management/bench" },
  {
    label: "Utilization & Performance",
    to: "/resource-management/bench/utilization-performance",
  },
];

const AR = "/account-receivable";

/**
 * Account Receivable menu: functional categories (first flyout) and their pages
 * (second flyout). Dashboard is a direct link. Every category opens with its
 * "How It Works" guide (pages/account_receivable/pages/guides).
 *
 * Visibility is declared per item and applied by filterMenuByRole (a category
 * disappears when none of its pages survive):
 *  - allowedRoles AR_MAKER_ROLES   — Maker screens (Super Admin / Finance Executive)
 *  - allowedRoles AR_CHECKER_ROLES — approvals (Finance Manager)
 *  - allowedRoles AR_FINANCE_ROLES — screens the backend opens to Finance roles only
 *  - no allowedRoles               — every AR user
 *
 * `match`: path prefixes (default: `to`) whose pages — including detail / edit
 * sub-routes — highlight the item and its category.
 */
export const accountReceivableSubmenu = [
  { label: "Dashboard", to: `${AR}/dashboard`, allowedRoles: AR_MAKER_ROLES },
  {
    label: "Billing & Invoicing",
    children: [
      // The guide to the whole billing chain, for the Maker who walks it end to end. Not for the
      // Finance Manager: their part of Billing & Invoicing is only Billing Approvals and Invoice
      // Approval, so a page describing the six-step flow is noise on their menu.
      { label: "How It Works", to: `${AR}/billing-invoicing/how-it-works`, match: [`${AR}/billing-invoicing`], allowedRoles: AR_MAKER_ROLES },
      // Overview links to the Billing Config Workspace ("+ Create Billing Setup"); both stay under this entry.
      { label: "Project Billing Setup", to: `${AR}/project-billing-setup/overview`, match: [`${AR}/project-billing-setup`], allowedRoles: AR_MAKER_ROLES },
      // Approvals are the Finance Manager's (Checker) billing/invoice pages.
      { label: "Billing Approvals", to: `${AR}/billing-approvals`, allowedRoles: AR_CHECKER_ROLES },
      { label: "Billing Data Acquisition", to: `${AR}/billing-data-acquisition/workspace`, match: [`${AR}/billing-data-acquisition`], allowedRoles: AR_MAKER_ROLES },
      { label: "Tax Calculation", to: `${AR}/tax-calculation`, allowedRoles: AR_MAKER_ROLES },
      { label: "Invoice Generation", to: `${AR}/invoice-generation`, match: [`${AR}/invoice-generation`, `${AR}/invoices`], allowedRoles: AR_MAKER_ROLES },
      { label: "Invoice Approval", to: `${AR}/invoice-approval`, allowedRoles: AR_CHECKER_ROLES },
    ],
  },
  {
    // Everything after an invoice is sent to the client.
    label: "Receivables & Payments",
    children: [
      { label: "How It Works", to: `${AR}/receivables-payments/how-it-works`, match: [`${AR}/receivables-payments`], allowedRoles: AR_FINANCE_ROLES },
      // GET /api/v1/receivables/outstanding is @AnyFinanceRole — Finance roles only.
      { label: "Outstanding Receivables", to: `${AR}/receivables`, allowedRoles: AR_FINANCE_ROLES },
      { label: "Payment Tracking", to: `${AR}/payment-tracking`, allowedRoles: AR_FINANCE_ROLES },
      { label: "Payment Confirmations", to: `${AR}/payment-confirmations`, allowedRoles: AR_FINANCE_ROLES },
      // Customer payment commitments — Finance roles only, as the backend enforces.
      { label: "Promise-to-Pay", to: `${AR}/promise-to-pay`, allowedRoles: AR_FINANCE_ROLES },
      { label: "Payments", to: `${AR}/payments` },
    ],
  },
  {
    // Received client emails (IMAP), follow-ups and issues — Finance roles only, as the backend enforces.
    label: "Customer Management",
    children: [
      { label: "How It Works", to: `${AR}/customer-management/how-it-works`, match: [`${AR}/customer-management`], allowedRoles: AR_FINANCE_ROLES },
      { label: "Incoming Client Emails", to: `${AR}/incoming-emails`, allowedRoles: AR_FINANCE_ROLES },
      { label: "Customer Follow-ups", to: `${AR}/customer-follow-ups`, allowedRoles: AR_FINANCE_ROLES },
      { label: "Customer Issues", to: `${AR}/customer-issues`, allowedRoles: AR_FINANCE_ROLES },
    ],
  },
  {
    // Only Payment Reminders and its guide are listed. Reminders & Collections (/collections) is
    // intentionally left out of the menu; its route in App.jsx still opens by direct URL.
    label: "Collections & Reminders",
    children: [
      { label: "How It Works", to: `${AR}/collections-reminders/how-it-works`, match: [`${AR}/collections-reminders`], allowedRoles: AR_FINANCE_ROLES },
      { label: "Payment Reminders", to: `${AR}/payment-reminders`, allowedRoles: AR_FINANCE_ROLES },
    ],
  },
  {
    label: "Reports & Adjustments",
    children: [
      { label: "How It Works", to: `${AR}/reports-adjustments/how-it-works`, match: [`${AR}/reports-adjustments`], allowedRoles: AR_FINANCE_ROLES },
      // Due-date aging reports, the customer ledger and collection performance (all tabs of one section).
      { label: "Aging & Customer Ledger", to: `${AR}/outstanding-receivables`, match: [`${AR}/outstanding-receivables`, `${AR}/customer-ledger`], allowedRoles: AR_FINANCE_ROLES },
      // Credit / debit notes and write-offs (/api/v1/receivable-adjustments, Finance roles on the backend).
      { label: "Credit & Debit Notes", to: `${AR}/adjustment-notes`, allowedRoles: AR_FINANCE_ROLES },
      // Read-only operations reconciliation (billing + payment checks) — Finance Manager, as the backend's default authority.
      { label: "Reconciliation", to: `${AR}/operations/reconciliation`, allowedRoles: AR_CHECKER_ROLES },
    ],
  },
  {
    // GST, customer TDS and LUT compliance — Finance roles only (backend @AnyFinanceRole; approvals are Finance Manager).
    label: "Tax Management",
    children: [
      { label: "How It Works", to: `${AR}/tax-management/how-it-works`, match: [`${AR}/tax-management`], allowedRoles: AR_FINANCE_ROLES },
      { label: "Tax Dashboard", to: `${AR}/tax/dashboard`, allowedRoles: AR_FINANCE_ROLES },
      { label: "GST Configuration", to: `${AR}/tax/gst-configuration`, allowedRoles: AR_FINANCE_ROLES },
      { label: "TDS Configuration", to: `${AR}/tax/tds-configuration`, allowedRoles: AR_FINANCE_ROLES },
      { label: "LUT Management", to: `${AR}/tax/luts`, allowedRoles: AR_FINANCE_ROLES },
      { label: "Customer Tax Profile", to: `${AR}/tax/customer-profiles`, allowedRoles: AR_FINANCE_ROLES },
      { label: "TDS Receivable", to: `${AR}/tax/tds-receivable`, allowedRoles: AR_FINANCE_ROLES },
      { label: "TDS Reconciliation", to: `${AR}/tax/tds-reconciliation`, allowedRoles: AR_FINANCE_ROLES },
      { label: "GST Returns", to: `${AR}/tax/gst-returns`, allowedRoles: AR_FINANCE_ROLES },
      { label: "Tax Reports", to: `${AR}/tax/reports`, allowedRoles: AR_FINANCE_ROLES },
      { label: "Exchange Rate Management", to: `${AR}/tax/exchange-rates`, allowedRoles: AR_FINANCE_ROLES },
    ],
  },
  {
    // A group (not a direct link) so it can carry its How It Works guide like the others. The bare
    // /configuration path only redirects to /configurations, so it is not listed in Master Data's match:
    // that keeps /configuration/how-it-works from highlighting both items.
    label: "Configuration",
    children: [
      { label: "How It Works", to: `${AR}/configuration/how-it-works`, allowedRoles: AR_MAKER_ROLES },
      {
        label: "Master Data",
        to: `${AR}/master-data`,
        match: [`${AR}/master-data`, `${AR}/configurations`, `${AR}/tax-configuration`],
        allowedRoles: AR_MAKER_ROLES,
      },
    ],
  },
];

/** True when `pathname` is the item's page or one of its sub-pages (detail, edit, new…). */
export const isArMenuItemActive = (item, pathname) =>
  (item.match || (item.to ? [item.to] : [])).some((p) => pathname === p || pathname.startsWith(`${p}/`));

/** The visible category (or top-level link) that owns `pathname`, if any. */
export const findActiveArCategory = (menu, pathname) =>
  menu.find((item) => (item.children ? item.children.some((c) => isArMenuItemActive(c, pathname)) : isArMenuItemActive(item, pathname))) || null;

export const airsSubmenu = [
  { label: "Dashboard", to: "/ai-screening/dashboard" },
  { label: "JD Management", to: "/ai-screening/jds" },
  { label: "Campaigns", to: "/ai-screening/campaigns" },
  { label: "Resume Intake", to: "/ai-screening/resume-intake" },
  { label: "Pipeline", to: "/ai-screening/pipeline" },
  { label: "Skill Ontology", to: "/ai-screening/skill-ontology" },
  { label: "Talent Pool", to: "/ai-screening/talent-pool" },
  // `roles` = only shown to users with one of these roles, whichever
  // per-role menu below they get (enforced by the final filter in the
  // component). /ai-screening/settings is HR_ADMIN-only in App.jsx.
  { label: "Settings", to: "/ai-screening/settings", roles: ["HR_ADMIN"] },
];

// Interview Calendar (/ai-screening/interview-calendar) is HR_ADMIN/RECRUITER only
// — same roles the tab it replaced was gated to — so like Prompt Templates
// below, it's added directly to those two submenus rather than to the
// shared airsSubmenu, which would leak it into the HIRING_MANAGER/HR
// fallback menu further down.
const interviewCalendarItem = { label: "Interview Calendar", to: "/ai-screening/interview-calendar" };

// HR_ADMIN gets a trimmed-down AIRS menu — only these items, plus
// Prompt Templates below (HR_ADMIN-only, not part of the general airsSubmenu)
// and Settings (/ai-screening/settings is HR_ADMIN-only in App.jsx).
export const hrAdminAirsSubmenu = [
  ...airsSubmenu.filter((item) => ["Dashboard", "JD Management", "Campaigns", "Pipeline"].includes(item.label)),
  ...airsSubmenu.filter((item) => ["Talent Pool", "Skill Ontology"].includes(item.label)),
  interviewCalendarItem,
  { label: "Prompt Templates", to: "/ai-screening/prompt-templates" },
  ...airsSubmenu.filter((item) => item.label === "Settings"),
];

// RECRUITER gets a trimmed-down AIRS menu — only these items.
export const recruiterAirsSubmenu = [
  ...airsSubmenu.filter((item) =>
    ["Dashboard", "Campaigns", "Resume Intake", "Pipeline", "Talent Pool"].includes(item.label),
  ),
  interviewCalendarItem,
];

// HIRING_MANAGER gets a trimmed-down AIRS menu — only these items.
export const hiringManagerAirsSubmenu = [
  ...airsSubmenu.filter((item) => ["Campaigns", "Pipeline"].includes(item.label)),
  interviewCalendarItem,
  // /ai-screening/hm-review is HIRING_MANAGER-only (see App.jsx ProtectedRoute).
  { label: "HM Review", to: "/ai-screening/hm-review" },
];


export const deliveryManagerResourceManagementSubmenu =
  resourceManagementSubmenu.filter(
    (item) =>
      item.label === "Demand Management" ||
      item.label === "Roll-Off Management",
  );

/**
 * Account Receivable menu for the current user. The Maker-Checker split is
 * declared on the items (see accountReceivableSubmenu):
 * - Maker AND Finance Manager: everything.
 * - Finance Manager only: approvals + the shared receivables pages.
 * - Super Admin / Finance Executive: Maker pages, no approvals; Finance-only
 *   pages (received emails, reminders…) for Finance Executive only.
 */
export function getArSubmenu(hasRole) {
  return filterMenuByRole(accountReceivableSubmenu, hasRole);
}

/** True when the user can see the Account Receivable module at all. */
export function canSeeAccountReceivable(hasRole) {
  return hasRole(AR_MAKER_ROLES) || hasRole(AR_CHECKER_ROLES);
}

export const AIRS_ACCESS_ROLES = ["HIRING_MANAGER", "HR", "HR_ADMIN", "RECRUITER"];

/**
 * AI Screening submenu for the current user. Plain HR falls through to the full
 * menu without Dashboard (/ai-screening/dashboard is HR_ADMIN/RECRUITER only).
 * Final guard: an item that declares `roles` (e.g. Settings -> HR_ADMIN) never
 * appears for anyone without one of them.
 */
export function getAirsSubmenu(hasRole) {
  const menu = hasRole(["HR_ADMIN"])
    ? hrAdminAirsSubmenu
    : hasRole(["RECRUITER"])
      ? recruiterAirsSubmenu
      : hasRole(["HIRING_MANAGER"])
        ? hiringManagerAirsSubmenu
        : airsSubmenu.filter((item) => item.label !== "Dashboard");
  return menu.filter((item) => !item.roles || hasRole(item.roles));
}

/** Resource Management submenu: Delivery Managers (without Admin/RM) get a trimmed list. */
export function getResourceManagementSubmenu(hasRole) {
  const isAdminOrRm = hasRole(["ADMIN"]) || hasRole(["RESOURCE_MANAGER"]);
  return !isAdminOrRm && hasRole(["DELIVERY_MANAGER"])
    ? deliveryManagerResourceManagementSubmenu
    : resourceManagementSubmenu;
}

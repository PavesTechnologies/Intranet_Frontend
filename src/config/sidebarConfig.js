import { AP_ALL_ROLES, AP_ROLES } from "../pages/accounts-payable/constants/apRoles";
import { AP_ROUTES } from "../pages/accounts-payable/constants/routes";
import { INVOICE_PERMISSIONS } from "../pages/accounts-payable/constants/invoicePermissions";
import { PAYMENT_ANY_VIEW_PERMISSIONS } from "../pages/accounts-payable/constants/paymentPermissions";
import { AP_MANAGEMENT_ANY, AP_MANAGEMENT_PERMISSIONS } from "../pages/accounts-payable/constants/paymentTerms";
import { TDS_TRACKING_ANY_VIEW_PERMISSIONS } from "../pages/accounts-payable/constants/tdsTrackingPermissions";
import { VENDOR_ANY_PERMISSIONS } from "../pages/accounts-payable/constants/vendorPermissions";
import { AP_AUTOMATION_PERMISSIONS } from "../pages/accounts-payable/constants/apAutomation";
import { PROCUREMENT_ANY_VIEW_PERMISSIONS, ONBOARDING_ANY } from "../pages/accounts-payable/constants/procurementPermissions";
import { RECURRING_VIEW_PERMISSIONS } from "../pages/accounts-payable/constants/recurring";
import { GST_ITC_VIEW_PERMISSIONS } from "../pages/accounts-payable/constants/gstItc";
import { ACCOUNTING_EXPORT_PERMISSIONS } from "../pages/accounts-payable/constants/accountingExport";
import { VENDOR_NOTE_VIEW_PERMISSIONS } from "../pages/accounts-payable/constants/vendorNotes";
import { WORK_ASSIGN_LEAD_PERMISSIONS } from "../pages/accounts-payable/constants/workAssignment";

/**
 * Canonical role identifiers.
 * hasRole() in AuthContext is case-insensitive (uppercases before comparing),
 * so casing here is for readability only.
 */
export const ROLES = {
  SUPER_ADMIN:       "Super_Admin",
  ADMIN:             "Admin",
  HR:                "HR",
  GENERAL:           "General",
  RESOURCE_MANAGER:  "Resource_Manager",
  PROJECT_MANAGER:   "Project_Manager",
  DELIVERY_MANAGER:  "Delivery_Manager",
  REPORTING_MANAGER: "Reporting_Manager",
  EMPLOYEE:          "Employee",
  // Expense Management (XMS) roles
  MANAGER:           "Manager",
  FINANCE:           "Finance",
  // Accounts Receivable (AR) Maker-Checker roles.
  // FINANCE_EXECUTIVE mirrors the ad-hoc "Finance_Executive" literal already used
  // by XMS_EVERYONE/AP_ROLES.FINANCE_EXECUTIVE below — same real
  // backend role, now also exposed as a named constant for AR's own use.
  // FINANCE_MANAGER is AR's Checker role (approve/reject billing configurations);
  // it does not exist anywhere else in the app.
  FINANCE_EXECUTIVE: "Finance_Executive",
  FINANCE_MANAGER:   "Finance_Manager",
};

const ADMIN_ROLES      = [ROLES.ADMIN, ROLES.SUPER_ADMIN];
const MANAGEMENT_ROLES = [...ADMIN_ROLES, ROLES.HR, ROLES.REPORTING_MANAGER];
const HR_ADMIN         = [ROLES.HR, ...ADMIN_ROLES];
const HR_MANAGEMENT    = [ROLES.HR, ROLES.REPORTING_MANAGER];

// XMS role groups
// NOTE: regular staff are assigned the "General" role in this system (not "Employee"),
// so General is treated as the XMS "Employee" tier — keep in sync with allowedRoles on
// the /expense-management/* routes in App.jsx.
const XMS_EMPLOYEE   = [ROLES.GENERAL];
const XMS_MANAGER    = [ROLES.MANAGER];
// Finance users do not see the employee claims page in the sidebar. A Finance user who is also an employee still reaches
// their own claims by URL, and the backend decides what each user may open.
const XMS_FINANCE_ROLES = [ROLES.FINANCE, ROLES.FINANCE_EXECUTIVE];
// Finance Verification and Client Billing both require exactly FINANCE_EXECUTIVE on the backend
// (FinanceVerificationController / InvoiceHandoffQueueController @PreAuthorize) — the generic
// "Finance" viewing role does NOT satisfy them, so including it would let a Finance-role user into
// pages where every action 403s.
const XMS_FINANCE_VERIFICATION = [ROLES.FINANCE_EXECUTIVE];
const XMS_ADMIN      = ADMIN_ROLES;
export const XMS_EVERYONE   = [ROLES.GENERAL, ROLES.MANAGER, ROLES.FINANCE, "Finance_Executive", ...ADMIN_ROLES];
export const XMS_REPORT_VIEWERS = [ROLES.MANAGER, ROLES.FINANCE, "Finance_Executive", ...ADMIN_ROLES];
// Who works the My Approvals page: managers and reporting managers (and Admin). Not employees, not Finance.
export const XMS_APPROVER_ROLES = [ROLES.MANAGER, ROLES.REPORTING_MANAGER, ...ADMIN_ROLES];
// Who may open the page: approvers, plus Finance (their dashboard links here for supplementary claims). Never General alone.
export const XMS_APPROVALS_PAGE_ROLES = [...XMS_APPROVER_ROLES, ROLES.FINANCE, "Finance_Executive"];

/**
 * Accounts Receivable (AR) Maker-Checker role groups.
 *
 * AR_MAKER_ROLES   — Finance Executive: create/save-draft/edit-draft/submit
 *                    the Project Billing Setup wizard. Super Admin keeps this
 *                    too (existing AR access is unchanged for Super Admin).
 * AR_CHECKER_ROLES — Finance Manager: review/approve/reject submitted billing
 *                    configurations (Billing Approvals). Super Admin keeps
 *                    this too, same reasoning.
 *
 * Deliberately two separate exports (not one shared AR_ALL_ROLES) — routes and
 * sidebar menus for Maker screens must allow only AR_MAKER_ROLES, and Checker
 * screens only AR_CHECKER_ROLES, so a Finance Executive can never reach
 * Billing Approvals and a Finance Manager can never reach the create/edit
 * wizard. See App.jsx route guards and Sidebar.jsx's AR submenu split.
 */
export const AR_MAKER_ROLES = [ROLES.SUPER_ADMIN, ROLES.FINANCE_EXECUTIVE];
export const AR_CHECKER_ROLES = [ROLES.FINANCE_MANAGER];
export const AR_ALL_ROLES = [...new Set([...AR_MAKER_ROLES, ...AR_CHECKER_ROLES])];
/**
 * Finance roles only — the AR backend's @AnyFinanceRole (FINANCE_EXECUTIVE or
 * FINANCE_MANAGER). Used by the received-email screens (incoming client emails,
 * payment confirmations, customer issues), whose APIs reject every other role.
 */
export const AR_FINANCE_ROLES = [ROLES.FINANCE_EXECUTIVE, ROLES.FINANCE_MANAGER];

/**
 * Union of every role that can see at least one Finance Management module
 * (Expense Management, Accounts Payable, Accounts Receivable). Composed from
 * each module's own existing role set — not a new authorization mechanism —
 * so it stays correct as long as XMS_EVERYONE / AP_ALL_ROLES / AR_ALL_ROLES
 * (see Sidebar.jsx / App.jsx) stay in sync.
 */
export const FINANCE_ALL_ROLES = [
  ...new Set([...XMS_EVERYONE, ...AP_ALL_ROLES, ...AR_ALL_ROLES, ROLES.SUPER_ADMIN]),
];

/**
 * Roles allowed to see the company-wide consolidated figures on the Finance
 * Management landing page (KPIs, cash flow, GST/TDS, action center, activity).
 * Deliberately narrower than FINANCE_ALL_ROLES: an ordinary employee (General)
 * or a people Manager reaches /finance/dashboard for their Expense module card,
 * but must not see organisation-wide receivables/payables. Composed only from
 * existing role constants — no new roles.
 */
export const FINANCE_OVERVIEW_ROLES = [
  ROLES.FINANCE,
  ROLES.FINANCE_EXECUTIVE,
  ROLES.FINANCE_MANAGER,
  ...ADMIN_ROLES,
];

/**
 * Employee Onboarding flyout submenu config.
 *
 * allowedRoles: string[]  → item visible only when hasRole(allowedRoles) is true.
 * (omit allowedRoles)     → item visible to every authenticated user.
 *
 * Children are filtered recursively by filterMenuByRole() before rendering,
 * so a parent whose children all become hidden is automatically suppressed.
 */
export const EO_SUBMENU = [
  {
    label: "Insights & Analytics",
    to: "/employee-onboarding/onboarding-summary",
    allowedRoles: HR_MANAGEMENT,
    children: [
      { label: "Executive Summary",   to: "/employee-onboarding/onboarding-summary" },
      { label: "Operational Metrics", to: "/employee-onboarding/analytics" },
    ],
  },
  {
    label: "Onboarding Management",
    to: "/employee-onboarding/",
    allowedRoles: MANAGEMENT_ROLES,
    children: [
      { label: "Workflow Overview",   to: "/employee-onboarding" },
      { label: "Admin Dashboard",   to: "/employee-onboarding/admin/offer-letters", allowedRoles: ADMIN_ROLES },
      { label: "Offer Management",     to: "/employee-onboarding/create",           allowedRoles: [ROLES.HR] },
      { label: "Data Import",       to: "/employee-onboarding/bulk-upload",      allowedRoles: [ROLES.HR] },
      { label: "Task Configuration",         to: "/employee-onboarding/onboarding-task",  allowedRoles: HR_ADMIN },
      { label: "System Settings", to: "/employee-onboarding/hr-configuration", allowedRoles: HR_ADMIN },
    ],
  },
  {
    label: "Employee Directory",
    to: "/employee-onboarding/employee-directory",
    // no allowedRoles → visible to all authenticated users
    children: [
      { label: "Employee Directory", to: "/employee-onboarding/employee-directory" },
      { label: "Member Records",      to: "/employee-onboarding/employeelist",       allowedRoles: HR_MANAGEMENT },
      // { label: "Org Chart",  to: "/employee-onboarding/organization-tree" },
    ],
  },
   {
    label: "Document Center ",
    to: "/employee-onboarding/employeedocuments",
    allowedRoles: MANAGEMENT_ROLES,
    children: [
      { label: "Personal Files",      to: "/employee-onboarding/employeedocuments" },
      { label: "e-Form Template",       to: "/employee-onboarding/documents-template",     allowedRoles: [ROLES.HR] },
      // { label: "Corporate Policies",  to: "/employee-onboarding/organization-documents", allowedRoles: [ROLES.HR] },
    ],
  },
  {
    label: "Workforce Reports ",
    to: "/employee-onboarding/weekly-joining-report-dashboard",
    allowedRoles: MANAGEMENT_ROLES,
    // children: [
    //   { label: "Reporting Dashboard",      to: "/employee-onboarding/weekly-joining-report-dashboard" },
    // ],
  },
  {
    label: "Compliance & Verification",
    to: "/employee-onboarding/hr",
    allowedRoles: MANAGEMENT_ROLES,
    children: [
      { label: "Internal Audit",  to: "/employee-onboarding/hr",                         allowedRoles: [ROLES.HR] },
      { label: "BGC Screening", to: "/employee-onboarding/backgroundcheck", allowedRoles: MANAGEMENT_ROLES },
      { label: "Profile Hub",   to: "employee-onboarding/core-employee",       allowedRoles: HR_ADMIN },
    ],
  },
  {
    label: "Manage Skill Taxonomy",
    to: "/employee-onboarding/manage-skill-taxonomy",
    allowedRoles: ADMIN_ROLES,
    children: [
      { label: "Skill Taxonomy", to: "/employee-onboarding/manage-skill-taxonomy", allowedRoles: ADMIN_ROLES },
      { label: "Requests",       to: "/employee-onboarding/manage-skill-taxonomy/requests", allowedRoles: ADMIN_ROLES },
      { label: "Certificates",   to: "/employee-onboarding/manage-skill-taxonomy/certificates", allowedRoles: ADMIN_ROLES },
    ],
  },
  // {
  //   label: "Off-Boarding",
  //   to: "/employee-exit",
  //   allowedRoles: MANAGEMENT_ROLES,
  // },
];

/**
 * Expense Management (XMS) flyout submenu config.
 * Same shape/filtering contract as EO_SUBMENU above.
 */
export const XMS_SUBMENU = [
  {
    label: "Dashboard",
    to: "/expense-management/dashboard",
    // Every XMS role has its own dashboard view, AP Executive included.
    allowedRoles: [...XMS_EVERYONE, ROLES.REPORTING_MANAGER, AP_ROLES.AP_EXECUTIVE],
  },
  // Second in the menu: an approver's main page (they also land here from the Finance module switcher).
  {
    label: "Approvals",
    to: "/expense-management/approvals",
    // Approvers only: employees (General) do not get this menu item. The route (XMS_APPROVALS_PAGE_ROLES) also lets
    // Finance in, for the supplementary-claims link on their dashboard.
    allowedRoles: XMS_APPROVER_ROLES,
    // Approvals are the reporting manager's queue. Finance users act on the Finance page instead,
    // so the entry is hidden for them unless they are also a reporting manager / manager.
    hiddenForRoles: {
      roles: [ROLES.FINANCE, ROLES.FINANCE_EXECUTIVE, ROLES.FINANCE_MANAGER],
      unless: [ROLES.REPORTING_MANAGER, ROLES.MANAGER, ...ADMIN_ROLES],
    },
  },
  // No "Notifications" link: the header bell already shows them and links to
  // /expense-management/activity/notifications (route kept).
  {
    label: "Expenses",
    to: "/expense-management/expenses/my",
    allowedRoles: [...XMS_EMPLOYEE, ...XMS_MANAGER],
    // Always a submenu, so everyone sees where their own claims are and how to raise a new one.
    children: [
      { label: "My Expenses",     to: "/expense-management/expenses/my" },
      { label: "New Expense",     to: "/expense-management/expenses/create" },
      { label: "Supplementary Claims", to: "/expense-management/expenses/supplementary", hiddenForRoles: XMS_FINANCE_ROLES },
      { label: "Supplementary Review", to: "/expense-management/manager/supplementary-claims", allowedRoles: XMS_MANAGER },
      { label: "All Expenses",    to: "/expense-management/expenses/all",     allowedRoles: [ROLES.MANAGER, ROLES.REPORTING_MANAGER] },
      { label: "Expense Reports", to: "/expense-management/expenses/reports", allowedRoles: XMS_MANAGER },
    ],
  },
  // Related pages are grouped so the menu stays short. A group that shows a role only one page collapses to a plain
  // link to it (collapseSingleChild), e.g. an employee's "Ledger" is just My Ledger.
  {
    label: "Cash Advances",
    to: "/expense-management/cash-advance/my",
    allowedRoles: XMS_EVERYONE,
    children: [
      { label: "Request Advance", to: "/expense-management/cash-advance/request" },
      { label: "My Advances",     to: "/expense-management/cash-advance/my" },
      { label: "Settlement",      to: "/expense-management/cash-advance/settlement" },
    ],
  },
  {
    label: "Ledger",
    to: "/expense-management/ledger/my",
    allowedRoles: XMS_EVERYONE,
    collapseSingleChild: true,
    children: [
      { label: "My Ledger", to: "/expense-management/ledger/my" },
      // Every employee's money in and out, and who processed each payment (FinanceLedgerController).
      { label: "Team Ledger", to: "/expense-management/ledger/team", allowedRoles: [...XMS_FINANCE_ROLES, ...ADMIN_ROLES] },
    ],
  },
  {
    // Company cards are their own flow, separate from cash advances. "My Cards" is one page for everyone (Admin/Finance
    // manage and assign cards, Finance Executive views them, managers see their team's cards, every employee sees
    // their cards and card requests). Cards are requested only from "Request a Card"; Finance recovers overspend
    // in "Card Settlement".
    label: "Corporate Cards",
    to: "/expense-management/corporate-cards",
    allowedRoles: XMS_EVERYONE,
    children: [
      // Exact match, so it is not highlighted as well on /corporate-cards/request and /corporate-cards/settlement.
      { label: "My Cards",        to: "/expense-management/corporate-cards", end: true },
      { label: "Request a Card",  to: "/expense-management/corporate-cards/request" },
      { label: "Card Settlement", to: "/expense-management/corporate-cards/settlement", allowedRoles: [...XMS_FINANCE_ROLES, ...ADMIN_ROLES] },
    ],
  },
  {
    // Finance's own work. Each page keeps its own role gate; the group shows whichever of them the user may open.
    label: "Finance",
    to: "/expense-management/finance",
    allowedRoles: [...XMS_FINANCE_VERIFICATION, ...XMS_FINANCE_ROLES, ...ADMIN_ROLES],
    collapseSingleChild: true,
    children: [
      // One page: verify, queried, and verified reports with their AP payment status. Exact match, so it is not
      // highlighted as well on its sub-pages (e.g. /finance/itc-register).
      { label: "Finance Verification", to: "/expense-management/finance", allowedRoles: XMS_FINANCE_VERIFICATION, end: true },
      // Input tax credit on employee expenses, ready for the GST return (pages/reports/ItcRegisterPage.jsx).
      { label: "ITC Register", to: "/expense-management/finance/itc-register", allowedRoles: [...XMS_FINANCE_ROLES, ...ADMIN_ROLES] },
      // The invoice-handoff queue + history. The backend only accepts FINANCE_EXECUTIVE
      // (InvoiceHandoffQueueController), so the generic Finance role would 403 on every action.
      { label: "Client Billing", to: "/expense-management/client-billing", allowedRoles: XMS_FINANCE_VERIFICATION },
    ],
  },
  {
    // AP_EXECUTIVE-only (matches ApPaymentController's own @PreAuthorize("hasRole('AP_EXECUTIVE')")
    // exactly, with no Admin override) - the backend endpoints this page calls give Admin no
    // access either, so gating the entry any wider would just show a page whose actions 403.
    label: "AP Payments",
    to: "/expense-management/ap-payments/queue",
    allowedRoles: [AP_ROLES.AP_EXECUTIVE],
  },
  {
    label: "Masters",
    to: "/expense-management/masters/expense-categories",
    allowedRoles: XMS_ADMIN,
    children: [
      { label: "Categories & Ledger Account", to: "/expense-management/masters/expense-categories" },
      { label: "Cost Center & Budget Management", to: "/expense-management/masters/cost-center-management" },
      { label: "Currency Management", to: "/expense-management/masters/currency-management" },
      { label: "Tax Configuration",   to: "/expense-management/masters/tax-configuration" },
      { label: "Card Configuration",  to: "/expense-management/masters/card-configuration" },
      { label: "Budget Allocation",   to: "/expense-management/masters/budget-allocation" },
    ],
  },
  {
    label: "Approval Rules",
    to: "/expense-management/approval-rules/flows",
    allowedRoles: XMS_ADMIN,
    children: [
      { label: "Flows",                to: "/expense-management/approval-rules/flows" },
      { label: "Catch-All Flow",       to: "/expense-management/approval-rules/catch-all" },
      { label: "Department Approvers", to: "/expense-management/approval-rules/department-approvers" },
      { label: "Delegations",          to: "/expense-management/approval-rules/delegations" },
    ],
  },
  {
    label: "Policy & Compliance",
    to: "/expense-management/policy-engine/dashboard",
    allowedRoles: XMS_REPORT_VIEWERS,
    children: [
      { label: "Dashboard",           to: "/expense-management/policy-engine/dashboard" },
      { label: "Policy Bundles",      to: "/expense-management/policy-engine/bundles" },
      { label: "Policy Groups",       to: "/expense-management/policy-engine/groups" },
      { label: "Assignments",         to: "/expense-management/policy-engine/assignments" },
      { label: "Rules",               to: "/expense-management/policy-engine/rules" },
      { label: "Severity Thresholds", to: "/expense-management/policy-engine/severity-thresholds" },
      { label: "Carry Forward",        to: "/expense-management/policy-engine/carry-forward" },
      { label: "Version History",     to: "/expense-management/policy-engine/versions" },
    ],
  },
  {
    // Organization-wide for Finance/Admin; a manager sees their own team (ExpenseReportingController).
    label: "Reports",
    to: "/expense-management/reports",
    allowedRoles: XMS_REPORT_VIEWERS,
  },
  // {
  //   label: "Activity",
  //   to: "/expense-management/activity/notifications",
  //   allowedRoles: XMS_EVERYONE,
  //   children: [
  //     { label: "Notifications", to: "/expense-management/activity/notifications" },
  //     { label: "Audit Logs",    to: "/expense-management/activity/audit-logs", allowedRoles: XMS_ADMIN },
  //   ],
  // },
  {
    label: "Settings",
    to: "/expense-management/settings",
    allowedRoles: XMS_ADMIN,
  },
];

/**
 * Accounts Payable flyout submenu config.
 * Same shape/filtering contract as EO_SUBMENU/XMS_SUBMENU above — filtered by
 * filterMenuByRole() before rendering.
 *
 * Unlike EO/XMS, every item here shares AP_ALL_ROLES (no item is visible to "everyone") —
 * the whole module must stay invisible to any role outside AP_ALL_ROLES, so the sidebar
 * additionally gates the entire flyout <li> on hasRole(AP_ALL_ROLES) (see Sidebar.jsx),
 * matching the Account Receivable module's pattern rather than EO/XMS's ungated one.
 *
 * Dashboard is a direct link (notifications live in the header bell); everything else sits in four sections (see
 * AP_SUBMENU). Each page links to its area's primary list/overview, which carries its own
 * "create new" action as a page-level button; sub-views reached from within a page (Vendor
 * Onboarding/Detail, OCR Review, Payment History, ...) have routes but no sidebar entry.
 *
 * Per-item role differentiation (e.g. Vendor Management restricted to Admin/Vendor_Intake)
 * is deferred to the business-logic phases — see constants/permissions.js's
 * AP_PERMISSION_ROLES map for the intended per-capability breakdown.
 */
// Invoice Management and Payments both ultimately read invoice data (invoice-details_route.py's
// GET endpoints, which every Payment page also calls to show what it's paying) — gated on
// INVOICE_VIEW alone, not a role list, since a pure Approver or Finance user need not hold any
// of Admin/AP_Executive/Finance_Executive to legitimately belong here. INVOICE_VIEW is the one
// permission every real AP Invoice group (Intake/Approver/Finance) carries by design, so a user
// missing it shouldn't see a nav item whose page will just 403 on its own data.
const _INVOICE_VIEW_PERMISSIONS = [INVOICE_PERMISSIONS.INVOICE_VIEW];

// Grouped into four sections (hover a section for its pages; Sidebar.jsx opens the second level).
// Each page keeps its own gate; a section whose pages are all hidden disappears, and a section left
// with one page renders as a plain link to it (collapseSingleChild). A section links to its first
// visible page. Routes are unchanged, so Action Center / dashboard / bookmarked links still work.
export const AP_SUBMENU = [
  // AP roles see their role views; management users (no AP role) see the read-only Management view.
  { label: "Dashboard", to: AP_ROUTES.DASHBOARD, roleOrPermissions: { roles: AP_ALL_ROLES, permissions: AP_MANAGEMENT_ANY } },
  // No "Notifications" link: the header bell shows them and links to AP_ROUTES.NOTIFICATIONS (route kept).
  // The whole AP flow by role, with links into each step, plus the terms used (guide/pages/ApGuidePage.jsx).
  { label: "How It Works", to: AP_ROUTES.GUIDE, roleOrPermissions: { roles: AP_ALL_ROLES, permissions: AP_MANAGEMENT_ANY } },
  {
    label: "Invoices & Vendors",
    to: AP_ROUTES.INVOICE_LIST,
    collapseSingleChild: true,
    children: [
      // INVOICE_VIEW: the one permission every AP invoice group (intake / approver / finance) carries.
      { label: "Invoice Management", to: AP_ROUTES.INVOICE_LIST, requiredPermissions: _INVOICE_VIEW_PERMISSIONS },
      // Rent / subscription schedules: expected, received, missing (recurring_route.py).
      { label: "Recurring Invoices", to: AP_ROUTES.RECURRING, requiredPermissions: RECURRING_VIEW_PERMISSIONS },
      // Vendor credit notes / our debit notes, set off against unpaid invoices (vendor_note_route.py).
      { label: "Credit & Debit Notes", to: AP_ROUTES.VENDOR_NOTES, requiredPermissions: VENDOR_NOTE_VIEW_PERMISSIONS },
      // VENDOR_VIEW / VENDOR_MANAGE / VENDOR_BANK_MANAGE (vendor_permissions.py).
      { label: "Vendor Management", to: AP_ROUTES.VENDOR_LIST, allowedRoles: AP_ALL_ROLES, requiredPermissions: VENDOR_ANY_PERMISSIONS },
      // Internal vendor requests raised from approved PRs — same any-of gate as GET /vendor-onboarding-requests.
      { label: "Internal Requests", to: AP_ROUTES.VENDOR_INTERNAL_REQUESTS, allowedRoles: AP_ALL_ROLES, requiredPermissions: ONBOARDING_ANY.VIEW },
      // Same gate as the Procurement route: an AP role plus any Procurement view permission.
      { label: "Procurement", to: AP_ROUTES.PROCUREMENT, allowedRoles: AP_ALL_ROLES, requiredPermissions: PROCUREMENT_ANY_VIEW_PERMISSIONS },
    ],
  },
  {
    label: "Payments & Tax",
    to: AP_ROUTES.PAYMENT_READY,
    collapseSingleChild: true,
    children: [
      // Ready for Payment / Payment History (cross-linked from each page).
      { label: "Payment Management", to: AP_ROUTES.PAYMENT_READY, requiredPermissions: PAYMENT_ANY_VIEW_PERMISSIONS },
      { label: "TDS Tracking", to: AP_ROUTES.TDS_TRACKING, requiredPermissions: TDS_TRACKING_ANY_VIEW_PERMISSIONS },
      // ITC register + GSTR-2B match (gst_itc_route.py, gstr2b_route.py).
      { label: "GST Input Credit", to: AP_ROUTES.GST_ITC, requiredPermissions: GST_ITC_VIEW_PERMISSIONS },
      // Paid outside the intranet: drop the receipts, each is matched to its invoice (bulk_import_route.py).
      { label: "Upload Receipts", to: AP_ROUTES.BULK_IMPORT, requiredPermissions: ["PAYMENT_PROCESS"] },
    ],
  },
  {
    label: "Reports & Accounting",
    to: AP_ROUTES.REPORTS,
    collapseSingleChild: true,
    children: [
      // The page lists only the reports the backend says this user may run (reports_route.py).
      { label: "Reports", to: AP_ROUTES.REPORTS, requiredPermissions: [...PAYMENT_ANY_VIEW_PERMISSIONS, AP_MANAGEMENT_PERMISSIONS.REPORTS_VIEW] },
      // Invoices, payments, notes and TDS deposits as Tally / Zoho Books vouchers (accounting_export_route.py).
      { label: "Accounting Export", to: AP_ROUTES.ACCOUNTING_EXPORT, requiredPermissions: ACCOUNTING_EXPORT_PERMISSIONS },
    ],
  },
  {
    label: "Settings",
    to: AP_ROUTES.SYSTEM_CONFIG,
    collapseSingleChild: true,
    children: [
      // Two role-exclusive entries for the same route: System Configuration's tabs are Admin-only /
      // Finance_Executive-only (SystemConfigurationPage.jsx), so each sees it labelled for what they get.
      { label: "System Configuration", to: AP_ROUTES.SYSTEM_CONFIG, allowedRoles: [AP_ROLES.ADMIN] },
      { label: "TDS Configuration", to: AP_ROUTES.SYSTEM_CONFIG, allowedRoles: [AP_ROLES.FINANCE_EXECUTIVE] },
      // Touchless PO invoices, segregation of duties (backend-enforced on /ap-automation).
      { label: "AP Automation", to: AP_ROUTES.AP_AUTOMATION, requiredPermissions: [AP_AUTOMATION_PERMISSIONS.AP_AUTOMATION_MANAGE] },
      // AP lead: team workload, routing rules, leave cover (work_assignment_route.py).
      { label: "AP Team", to: AP_ROUTES.WORK_ASSIGNMENT, requiredPermissions: WORK_ASSIGN_LEAD_PERMISSIONS },
      // One-time: past challans / quarterly filings from a sheet when setting up or catching up.
      { label: "Import Past TDS Records", to: AP_ROUTES.TDS_HISTORY_IMPORT, requiredPermissions: ["TDS_TRACKING_UPDATE"] },
    ],
  },
];

/**
 * Timesheets flyout submenu (Intranet sidebar).
 * Team rows are gated by the same permissions the Timesheet pages check
 * (APPROVE_TIMESHEET, VIEW_FINANCE_REPORT), so nobody sees a link to a page they can't use.
 * `end: true` keeps "My timesheets" (/timesheets) from lighting up on /timesheets/history etc.
 */
export const TS_SUBMENU = [
  { label: "Dashboard", to: "/timesheet/dashboard" },
  { label: "My timesheets", to: "/timesheets", end: true },
  { label: "History", to: "/timesheets/history" },
  { label: "Monthly report", to: "/timesheets/monthlytsreport" },
  { label: "Approvals", to: "/managerapproval", requiredPermissions: ["APPROVE_TIMESHEET"] },
  { label: "Team dashboard", to: "/timesheets/managerdashboard", requiredPermissions: ["APPROVE_TIMESHEET"] },
  { label: "Team monthly report", to: "/timesheets/managermonthlyreport", requiredPermissions: ["APPROVE_TIMESHEET"] },
  { label: "Finance report", to: "/timesheets/reportdashboard", requiredPermissions: ["VIEW_FINANCE_REPORT"] },
];

import React, { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle } from "lucide-react";
import Breadcrumb from "@/components/Breadcrumb/Breadcrumb";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import Button from "@/components/Button/Button";
import LoadingSpinner from "@/components/LoadingSpinner";
import { useAuth } from "@/contexts/AuthContext";
import { dashboardService } from "@/pages/expense-management/api/expenseReportsApi";
import { useApprovalWebSocket } from "@/pages/expense-management/approval-engine/websocket/ApprovalWebSocketProvider";
import EmployeeMoneyFlow from "@/pages/expense-management/components/dashboard/EmployeeMoneyFlow";
import RoleDashboard from "@/pages/expense-management/components/dashboard/RoleDashboard";
import ApprovalsPanel from "@/pages/expense-management/components/dashboard/ApprovalsPanel";
import FinanceDashboard from "@/pages/expense-management/components/dashboard/FinanceDashboard";
import ApDashboard from "@/pages/expense-management/components/dashboard/ApDashboard";
import AdminDashboard from "@/pages/expense-management/components/dashboard/AdminDashboard";
import TeamDashboard from "@/pages/expense-management/components/dashboard/TeamDashboard";
import SegmentedControl from "@/components/ui/SegmentedControl";
import PageViewToggle, { PAGE_VIEWS, usePageView } from "@/pages/expense-management/components/page-guide/PageViewToggle";
import DashboardGuide from "@/pages/expense-management/pages/dashboard/DashboardGuide";

// Managers can switch "My money" between their own figures and their whole team's.
const SCOPES = [
  { key: "mine", label: "My dashboard" },
  { key: "team", label: "My team" },
];
const scopeStorageKey = (user) =>
  `xms.dashboard.scope.${user?.employeeId || user?.email || user?.id || "anonymous"}`;

// Each role sees one simple money flow: four steps, left to right, showing where the money is now.
// Each step names the figure, says what it means in one line, and points to the records behind it.
const VIEWS = [
  {
    view: "employee",
    label: "Account summary",
    roles: ["GENERAL", "MANAGER", "REPORTING_MANAGER", "FINANCE", "FINANCE_EXECUTIVE", "AP_EXECUTIVE", "ADMIN", "SUPER_ADMIN"],
    subtitle: "What you have claimed, what is still owed, and what has been paid to you.",
    steps: [
      { key: "advanceBalance", label: "Outstanding advance", help: "Advance balance yet to be settled.", tone: "amber" },
      { key: "claimed", label: "Total claimed", help: "All expense reports you have submitted.", tone: "indigo" },
      { key: "payment", label: "In payment process", help: "Approved and with Accounts Payable for bank transfer.", tone: "blue" },
      { key: "paid", label: "Amount reimbursed", help: "Reimbursement credited to you.", tone: "emerald" },
    ],
    // The employee's ledgers: one per money flow (direct expenses, cash advance), then the total of both.
    // The lines themselves are laid out in EmployeeLedgers; each ledger's checks say which figures must add up.
    ledgers: {
      direct: {
        title: "Direct expense ledger",
        caption: "Out-of-pocket expenses reimbursed to your bank account",
        checks: [{ label: "Payable = Awaiting + Processing + Paid", total: "drPayable", parts: ["drToSendAp", "drPendingAp", "drPaid"] }],
      },
      advance: {
        title: "Cash advance ledger",
        caption: "Advance disbursed to you and expenses settled against it",
        checks: [
          // An approver approves the full amount or less, never more, so approval only takes away from what was asked.
          {
            label: "Sanctioned = Requested − Reviewing − Reduced",
            total: "caApproved",
            parts: ["caRequested"],
            minus: ["caAwaitingApproval", "caCut"],
          },
          // Carried forward is the net carry: a carry between two paid-out advances leaves one and arrives in the
          // other, so it is not counted twice.
          {
            label: "Disbursed = Utilised + Recovered + Carried + Outstanding",
            total: "caDisbursed",
            parts: ["caUsedOnBills", "caReturned", "caCarriedForward", "caOutstanding"],
          },
        ],
      },
      total: {
        title: "Consolidated",
        caption: "Direct reimbursements and cash advances combined",
        checks: [
          { label: "Approved = Direct + Advance-linked", total: "erApproved", parts: ["drApproved", "avApproved"] },
          { label: "Reimbursed = Direct + Excess", total: "erPaid", parts: ["drPaid", "avPaid"] },
        ],
      },
    },
    // Quick actions on the employee dashboard. Each one reuses an existing route; `roles` mirrors that route's guard in App.jsx.
    quickActions: [
      { key: "submit", label: "Submit expense", hint: "Create an expense report", icon: "ReceiptText", to: "/expense-management/expenses/create", roles: ["GENERAL", "MANAGER"], primary: true },
      { key: "advance", label: "Request advance", hint: "Request travel or business funds", icon: "Banknote", to: "/expense-management/cash-advance/request", roles: ["GENERAL"] },
      { key: "card", label: "Request a card", hint: "Ask for a company card for a trip", icon: "CreditCard", to: "/expense-management/corporate-cards/request", roles: ["GENERAL", "MANAGER"] },
      { key: "reports", label: "My expense reports", hint: "Track submitted reports", icon: "FileText", to: "/expense-management/expenses/my", roles: ["GENERAL", "MANAGER"] },
      { key: "supplementary", label: "Supplementary claims", hint: "Claim expenses missed on a settled report", icon: "FileText", to: "/expense-management/expenses/supplementary", roles: ["GENERAL", "MANAGER"] },
      { key: "advances", label: "My advances", hint: "Balances and settlements", icon: "Wallet", to: "/expense-management/cash-advance/my", roles: ["GENERAL"] },
      // Approvers only: the same route and roles as the manager panel's "Open approvals".
      { key: "approvals", label: "Approvals", hint: "Requests and reports waiting for your decision", icon: "ClipboardCheck", to: "/expense-management/approvals", roles: ["MANAGER", "REPORTING_MANAGER"] },
    ],
    attentionTitle: "Needs your action",
    attentionEmpty: "Nothing needs you right now.",
    activityTitle: "Recent activity",
    link: (it) => `/expense-management/expenses/reports/${it.reportId}`,
    showEmployee: false,
    actions: [],
  },
  {
    view: "manager",
    label: "Approvals",
    roles: ["MANAGER", "REPORTING_MANAGER"],
    // Not a tab: shown as a collapsible panel inside "My money", so a manager's own money stays the main dashboard.
    embedded: true,
    subtitle: "What your team has sent you, and what you have decided.",
    steps: [
      { key: "pending", label: "Waiting for you", help: "Requests and reports for your decision.", tone: "amber" },
      { key: "pendingValue", label: "Value waiting", help: "Total amount waiting for your decision.", tone: "blue" },
      { key: "approved30", label: "Approved, 30 days", help: "Items you approved in the last 30 days.", tone: "emerald" },
      { key: "sentBack30", label: "Returned for correction, 30 days", help: "Items you returned for correction.", tone: "rose" },
    ],
    attentionTitle: "Waiting for your decision",
    attentionEmpty: "No approvals waiting.",
    activityTitle: "Your recent decisions",
    link: () => "/expense-management/approvals",
    showEmployee: true,
    attentionSubtitle: "Requests and reports waiting for your decision",
    activitySubtitle: "What you approved or sent back recently",
    quickActions: [
      { key: "approvals", label: "Open approvals", hint: "Requests and reports waiting for you", icon: "ClipboardCheck", to: "/expense-management/approvals", roles: ["MANAGER", "REPORTING_MANAGER"], primary: true },
      { key: "ca-approvals", label: "Cash advance approvals", hint: "Advance requests for your decision", icon: "Banknote", to: "/expense-management/cash-advance/approvals", roles: ["MANAGER"] },
      { key: "team", label: "Team expenses", hint: "Expense reports from your team", icon: "FileText", to: "/expense-management/expenses/all", roles: ["MANAGER", "REPORTING_MANAGER"] },
    ],
    actions: [],
  },
  {
    view: "finance",
    label: "Finance",
    roles: ["FINANCE_EXECUTIVE", "FINANCE"],
    subtitle: "Your verification queue, your approvals, and how reports are moving to payment.",
    // Rendered by FinanceDashboard; the approvals routed to a Finance user are embedded there as a tab.
    steps: [
      // "To verify" and its value are the banner's headline, so they are not repeated as figures here.
      { key: "queries", label: "Open queries", help: "Reports sent back to employees for answers.", tone: "rose" },
      { key: "exceptions", label: "Policy exceptions", help: "Policy issues on reports in the queue.", tone: "orange" },
      { key: "verified", label: "Verified this month", help: "Reports Finance has verified this month.", tone: "emerald" },
    ],
    attentionTitle: "Longest in the queue",
    attentionEmpty: "The queue is empty.",
    activityTitle: "Latest verifications",
    link: () => "/expense-management/finance",
    showEmployee: true,
    attentionSubtitle: "Oldest reports first, so the longest waits are seen first",
    activitySubtitle: "Reports you verified most recently",
    quickActions: [
      { key: "finance", label: "Verify reports", hint: "Reports waiting for Finance verification", icon: "ClipboardCheck", to: "/expense-management/finance", roles: ["FINANCE", "FINANCE_EXECUTIVE"], primary: true },
      { key: "approvals", label: "Open approvals", hint: "Cash advances and supplementary claims waiting for you", icon: "Inbox", to: "/expense-management/approvals", roles: ["FINANCE", "FINANCE_EXECUTIVE"] },
      { key: "settlement", label: "Settlement", hint: "Settle cash advance balances", icon: "Banknote", to: "/expense-management/cash-advance/settlement", roles: ["FINANCE", "FINANCE_EXECUTIVE"] },
      { key: "reports", label: "Expense reports", hint: "All reports, with their status", icon: "FileText", to: "/expense-management/reports", roles: ["FINANCE", "FINANCE_EXECUTIVE"] },
      { key: "itcRegister", label: "ITC register", hint: "Eligible input tax credit (ITC), for the GST return", icon: "Receipt", to: "/expense-management/finance/itc-register", roles: ["FINANCE", "FINANCE_EXECUTIVE"] },
      { key: "clientBilling", label: "Client billing", hint: "Client-billable expenses to invoice", icon: "ReceiptText", to: "/expense-management/client-billing", roles: ["FINANCE_EXECUTIVE"] },
    ],
    actions: [],
  },
  {
    view: "ap",
    label: "AP Payments",
    roles: ["AP_EXECUTIVE"],
    subtitle: "What is still to be paid to employees, and what has been paid.",
    steps: [
      // What is waiting to be paid (count and amount) is the banner's headline, so it is not repeated as a figure.
      { key: "paidMonth", label: "Paid this month", help: "Payments confirmed this month.", tone: "emerald" },
      { key: "avgDays", label: "Avg time to pay", help: "From approval to payment, last 90 days.", tone: "violet" },
      { key: "failed", label: "Failed payments", help: "Payment handoffs that need follow-up.", tone: "rose" },
    ],
    attentionTitle: "Waiting longest for payment",
    attentionEmpty: "Nothing waiting to be paid.",
    activityTitle: "Recent payments",
    link: () => "/expense-management/ap-payments/queue",
    showEmployee: true,
    attentionSubtitle: "Approved reports, oldest first",
    activitySubtitle: "Payments confirmed recently",
    quickActions: [
      { key: "queue", label: "Payment queue", hint: "Reports approved and waiting for payment", icon: "Wallet", to: "/expense-management/ap-payments/queue", roles: ["AP_EXECUTIVE"], primary: true },
      { key: "notifications", label: "Notifications", hint: "Updates on payments and returns", icon: "Bell", to: "/expense-management/activity/notifications", roles: ["AP_EXECUTIVE"] },
    ],
    actions: [],
  },
  {
    view: "admin",
    label: "Organization",
    roles: ["ADMIN", "SUPER_ADMIN"],
    subtitle: "Spend and activity across the organization.",
    steps: [
      // Spend, reports submitted and claimants this month are the banner's headline.
      { key: "cycle", label: "Avg approval time", help: "From submission to approval, last 90 days.", tone: "indigo" },
      { key: "violations", label: "Open policy issues", help: "Policy issues on open reports.", tone: "amber" },
    ],
    activityTitle: "Latest submissions",
    link: (it) => `/expense-management/expenses/reports/${it.reportId}`,
    showEmployee: true,
    activitySubtitle: "Reports submitted most recently across the organization",
    showBudgets: true,
    showBreakdown: true,
    quickActions: [
      { key: "reports", label: "Expense reports", hint: "All reports across the organization", icon: "FileText", to: "/expense-management/reports", roles: ["ADMIN", "SUPER_ADMIN"], primary: true },
      { key: "masters", label: "Masters", hint: "Categories, cost centres, tax and currency", icon: "Settings", to: "/expense-management/masters/expense-categories", roles: ["ADMIN", "SUPER_ADMIN"] },
      { key: "policy", label: "Policy rules", hint: "Rules that check each expense", icon: "Shield", to: "/expense-management/policy-engine/rules", roles: ["ADMIN", "SUPER_ADMIN"] },
      { key: "audit", label: "Audit logs", hint: "Who changed what, and when", icon: "Clock3", to: "/expense-management/activity/audit-logs", roles: ["ADMIN", "SUPER_ADMIN"] },
    ],
    actions: [],
  },
];

// The role-specific view remembered per user, so a shared browser does not reopen another person's tab.
const viewStorageKey = (user) =>
  `xms.dashboard.view.${user?.employeeId || user?.email || user?.id || "anonymous"}`;

const useDashboard = (view, enabled = true) =>
  useQuery({
    queryKey: ["xmsDashboard", view],
    queryFn: () => dashboardService.get(view).then((res) => res.data?.data),
    enabled: !!view && enabled,
    staleTime: 60_000,
  });

export default function DashboardPage() {
  const navigate = useNavigate();
  const { user, hasRole } = useAuth();
  const queryClient = useQueryClient();

  const available = useMemo(() => VIEWS.filter((v) => !v.embedded && hasRole(v.roles)), [hasRole]);
  const approvalsConfig = VIEWS.find((v) => v.view === "manager");
  const canApprove = hasRole(approvalsConfig.roles);
  // The dashboard itself (the default) or "How it works" (?view=guide). Not to be confused with `view`, the role tab.
  const [pageView, setPageView] = usePageView(PAGE_VIEWS.DATA);
  const showGuide = pageView === PAGE_VIEWS.GUIDE;
  // The quick actions of every dashboard this user has, each page once, for the guide's buttons and links.
  const guideActions = useMemo(() => {
    const seen = new Set();
    return [...available, ...(canApprove ? [approvalsConfig] : [])]
      .flatMap((v) => v.quickActions || [])
      .filter((a) => (!a.roles || hasRole(a.roles)) && !seen.has(a.to) && seen.add(a.to));
  }, [available, canApprove, approvalsConfig, hasRole]);
  const defaultView = useMemo(() => {
    const priority = ["ap", "finance", "admin", "employee"];
    return priority.find((p) => available.some((v) => v.view === p)) || "employee";
  }, [available]);
  const [view, setView] = useState(() => {
    try {
      return localStorage.getItem(viewStorageKey(user)) || null;
    } catch {
      return null;
    }
  });
  const active = available.find((v) => v.view === view) || available.find((v) => v.view === defaultView) || VIEWS[0];
  useEffect(() => {
    try {
      localStorage.setItem(viewStorageKey(user), active.view);
    } catch {
      /* private mode: the choice is simply not remembered */
    }
  }, [active.view]);

  const [scope, setScope] = useState(() => {
    try {
      return localStorage.getItem(scopeStorageKey(user)) === "team" ? "team" : "mine";
    } catch {
      return "mine";
    }
  });
  const showTeam = canApprove && active.view === "employee" && scope === "team";
  const changeScope = (next) => {
    setScope(next);
    try {
      localStorage.setItem(scopeStorageKey(user), next);
    } catch {
      /* private mode: the choice is simply not remembered */
    }
  };

  const { data, isLoading, isError, error, refetch } = useDashboard(active.view, !showTeam);
  const showApprovals = canApprove && active.view === "employee" && !showTeam;
  const approvals = useDashboard("manager", showApprovals);
  // Live: when one of the user's reports changes status (or their approval queue or a notification arrives), reload the
  // figures instead of waiting for the one-minute cache. No connection (tests, signed out) simply means no live reload.
  const ws = useApprovalWebSocket();
  useEffect(() => {
    if (!ws?.subscribe) return undefined;
    const reload = () => queryClient.invalidateQueries({ queryKey: ["xmsDashboard"] });
    const offs = ["report-update", "queue-update", "notification"].map((event) => ws.subscribe(event, reload));
    return () => offs.forEach((off) => off?.());
  }, [ws, queryClient]);
  const currency = data?.baseCurrencyCode || "INR";

  return (
    <div className="space-y-3">
      <Breadcrumb items={[{ label: "Expense Management", to: "/expense-management/dashboard" }, { label: "Dashboard" }]} />

      {/* Page header: the same frame as My Expenses. */}
      <div className="flex flex-col gap-3 rounded-xl border border-gray-200 bg-white p-3.5 shadow-sm sm:p-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0">
          <h1 className="text-lg font-bold text-[#0a174e]">Expense Management</h1>
          <p className="mt-0.5 text-xs text-gray-500">
            {showGuide
              ? "How Expense Management works, and what your dashboard shows."
              : showTeam
                ? "What your team has claimed, who spent how much, and where it stands."
                : active.subtitle}
          </p>
        </div>
        <PageViewToggle view={pageView} onChange={setPageView} dataLabel="Dashboard" defaultView={PAGE_VIEWS.DATA} />
      </div>

      {showGuide ? (
        <DashboardGuide views={available} approvals={canApprove ? approvalsConfig : null} actions={guideActions} />
      ) : (
      <>
      {available.length > 1 && (
        <Tabs value={active.view} onValueChange={setView}>
          <TabsList className="h-auto flex-wrap">
            {available.map((v) => (
              <TabsTrigger key={v.view} value={v.view}>
                {v.label}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
      )}

      {canApprove && active.view === "employee" && (
        <div data-dashboard-scope>
          <SegmentedControl label="Dashboard scope" options={SCOPES} value={scope} onChange={changeScope} />
        </div>
      )}

      {showTeam ? (
        <TeamDashboard currency={data?.baseCurrencyCode} />
      ) : isLoading ? (
        <div className="flex items-center justify-center rounded-xl border border-slate-200 bg-white py-24">
          <LoadingSpinner text="Loading dashboard..." />
        </div>
      ) : isError ? (
        <div className="flex flex-col items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-12 text-center">
          <AlertTriangle className="h-6 w-6 text-rose-500" />
          <p className="text-sm font-semibold text-rose-700">Couldn't load this dashboard.</p>
          <p className="max-w-md text-xs text-rose-500">{error?.response?.data?.message || error?.message}</p>
          <Button size="small" variant="outline" className="mt-2" onClick={() => refetch()}>
            Retry
          </Button>
        </div>
      ) : data ? (
        <>
          <DashboardBody
            data={data}
            config={active}
            currency={currency}
            approvals={showApprovals ? <ApprovalsPanel config={approvalsConfig} query={approvals} currency={currency} /> : null}
          />
        </>
      ) : null}
      </>
      )}
    </div>
  );
}

function DashboardBody({ data, config, currency, approvals }) {
  if (config.ledgers) {
    return <EmployeeMoneyFlow data={data} config={config} currency={currency} approvals={approvals} />;
  }
  if (config.view === "finance") {
    return <FinanceDashboard data={data} config={config} currency={currency} />;
  }
  if (config.view === "ap") {
    return <ApDashboard data={data} config={config} currency={currency} />;
  }
  if (config.view === "admin") {
    return <AdminDashboard data={data} config={config} currency={currency} />;
  }
  if (config.view === "ap") {
    return <ApDashboard data={data} config={config} currency={currency} />;
  }
  return <RoleDashboard data={data} config={config} currency={currency} />;
}

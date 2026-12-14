import React from "react";
import {
  ArrowRight,
  Banknote,
  Building2,
  ClipboardCheck,
  FileText,
  HandCoins,
  Landmark,
  LayoutDashboard,
  ReceiptText,
  ShieldCheck,
  Undo2,
  UserCheck,
  Wallet,
} from "lucide-react";
import {
  GuideFlowChart,
  GuideHero,
  GuideMoreList,
  GuideTabs,
  OrbitVisual,
} from "@/pages/expense-management/components/page-guide/GuideSections";

/**
 * "How it works" view of the Expense Management dashboard: how money moves through the module, and what each
 * dashboard the user can open shows. The tabs are built from the dashboard's own view config (labels, subtitles and
 * the help line of every figure), so the guide always describes exactly the dashboards this user has, in the same
 * words the dashboard uses.
 */

const VIEW_ICONS = {
  employee: Wallet,
  manager: ClipboardCheck,
  finance: ShieldCheck,
  ap: Landmark,
  admin: Building2,
};

// Example cards on the right of the hero. They are labelled as examples, not real data.
// The four steps of the account summary: 2,400 advance outstanding; 12,450 claimed = 5,450 in payment + 7,000 paid.
const EXAMPLE_STEPS = [
  { label: "Outstanding advance", value: "₹2,400", tone: "border-amber-200 bg-amber-50 text-amber-800" },
  { label: "Total claimed", value: "₹12,450", tone: "border-indigo-200 bg-indigo-50 text-indigo-800" },
  { label: "In payment process", value: "₹5,450", tone: "border-blue-200 bg-blue-50 text-blue-800" },
  { label: "Amount reimbursed", value: "₹7,000", tone: "border-emerald-200 bg-emerald-50 text-emerald-800" },
];

function ExampleSummaryCard() {
  return (
    <div className="flex h-full flex-col gap-3 p-4">
      <div>
        <p className="text-[10.5px] font-medium uppercase tracking-wide text-gray-400">Example account summary</p>
        <p className="mt-0.5 flex items-center gap-1.5 text-[15px] font-semibold text-gray-900">
          <Wallet size={15} className="shrink-0 text-indigo-500" /> Where your money is now
        </p>
      </div>
      <ol className="grid grid-cols-2 gap-2">
        {EXAMPLE_STEPS.map(({ label, value, tone }, i) => (
          <li key={label} className={`rounded-lg border px-3 py-2 ${tone}`}>
            <p className="text-[10px] font-medium opacity-80">
              {i + 1}. {label}
            </p>
            <p className="text-lg font-semibold tabular-nums">{value}</p>
          </li>
        ))}
      </ol>
      <p className="mt-auto rounded-md bg-slate-50 px-2.5 py-2 text-[11px] leading-snug text-gray-600">
        Each figure links to the records behind it, and the figures update by themselves when a report changes.
      </p>
    </div>
  );
}

// The cash advance ledger check: Disbursed = Utilised + Recovered + Carried + Outstanding (10,000 = 7,600 + 0 + 0 + 2,400).
const EXAMPLE_LEDGER = [
  ["Disbursed", "₹10,000.00", true],
  ["Utilised on expenses", "₹7,600.00"],
  ["Recovered", "₹0.00"],
  ["Carried forward", "₹0.00"],
  ["Outstanding", "₹2,400.00"],
];

function ExampleLedgerCard() {
  return (
    <div className="flex h-full flex-col gap-3 p-4">
      <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-700">
        <HandCoins size={13} /> Cash advance ledger
      </p>
      <dl className="divide-y divide-gray-100 rounded-lg border border-gray-100 text-xs">
        {EXAMPLE_LEDGER.map(([label, value, total]) => (
          <div key={label} className={`flex justify-between gap-3 px-3 py-1.5 ${total ? "bg-slate-50 font-semibold text-gray-900" : "text-gray-700"}`}>
            <dt>{label}</dt>
            <dd className="tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
      <p className="rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-[11px] font-medium text-emerald-800">
        Disbursed = Utilised + Recovered + Carried + Outstanding
      </p>
      <p className="mt-auto rounded-md bg-slate-50 px-2.5 py-2 text-[11px] leading-snug text-gray-600">
        Every ledger shows the check its figures must pass, so each rupee is counted once.
      </p>
    </div>
  );
}

/** One tab per dashboard the user can open, in the dashboard's own words. */
const viewTab = (view) => ({
  key: view.view,
  icon: VIEW_ICONS[view.view] || LayoutDashboard,
  label: view.label,
  heading: view.label,
  body: view.subtitle,
  points: (view.steps || []).map((step) => `${step.label}: ${step.help}`),
  visual: <OrbitVisual icon={VIEW_ICONS[view.view] || LayoutDashboard} around={[{ icon: ReceiptText, tone: "text-blue-600" }, { icon: HandCoins, tone: "text-sky-600" }, { icon: Landmark }]} />,
});

export default function DashboardGuide({ views = [], approvals, actions = [] }) {
  const tabs = [...views.map(viewTab), ...(approvals ? [viewTab(approvals)] : [])];
  const heroActions = actions.slice(0, 2).map((a, i) => ({ label: a.label, to: a.to, variant: i === 0 ? "primary" : "outline" }));

  return (
    <div className="space-y-4" data-dashboard-guide>
      <GuideHero
        icon={LayoutDashboard}
        title="Welcome to Expense Management"
        description="Claim what you spend on company work, take a cash advance before a trip, and follow every request until the money is settled. The dashboard shows where your money is right now and what needs your action."
        actions={heroActions}
        slides={[
          { caption: "Example: the account summary", content: <ExampleSummaryCard /> },
          { caption: "Example: a ledger that checks itself", content: <ExampleLedgerCard /> },
        ]}
      />

      {tabs.length > 0 && (
        <GuideTabs
          title="What your dashboard shows"
          subtitle={tabs.length > 1 ? "You have more than one dashboard. Switch between them with the tabs at the top of the dashboard." : "Each figure, and what it means."}
          tabs={tabs}
        />
      )}

      <GuideFlowChart
        title="How It Works"
        subtitle="How money moves through Expense Management, and who acts at each step."
        stages={[
          {
            label: "Employee claims",
            choices: [
              { icon: ReceiptText, label: "Expense report", tone: "bg-blue-600 text-white" },
              { icon: Banknote, label: "Cash advance", tone: "bg-blue-600 text-white" },
            ],
          },
          { icon: UserCheck, label: "Approval", who: "The employee's approval flow" },
          { icon: ShieldCheck, label: "Finance verifies", who: "Receipts, policy and tax" },
          { icon: Landmark, label: "AP pays", who: "Bank transfer, with a reference" },
        ]}
        outcomes={{
          label: "Result",
          items: [
            { icon: Landmark, label: "Paid to the employee", tone: "bg-emerald-600 text-white" },
            { icon: Wallet, label: "Set off against an advance", tone: "bg-sky-600 text-white" },
          ],
        }}
        loop={{
          icon: Undo2,
          label: "Sent back to the employee",
          body: "An approver or Finance can return a request. The employee fixes it and resubmits, and it goes through approval again.",
        }}
        footnote="A missed expense on a paid report is claimed with a supplementary claim, which follows the same approval and payment steps."
      />

      {actions.length > 0 && (
        <GuideMoreList
          title="See what's more"
          items={actions.map((a) => ({
            icon: a.icon === "Banknote" ? Banknote : a.icon === "Wallet" ? Wallet : a.icon === "ClipboardCheck" ? ClipboardCheck : a.icon === "ReceiptText" ? ReceiptText : a.icon === "FileText" ? FileText : ArrowRight,
            title: a.label,
            body: a.hint,
            to: a.to,
            linkLabel: "Open",
          }))}
        />
      )}
    </div>
  );
}

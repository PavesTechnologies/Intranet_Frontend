import React from "react";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ClipboardCheck,
  CreditCard,
  Eye,
  FilePlus2,
  FileText,
  HandCoins,
  Landmark,
  MessageSquareWarning,
  Paperclip,
  ReceiptText,
  ShieldCheck,
  UserCheck,
  Users,
  Wallet,
  XCircle,
} from "lucide-react";
import {
  GuideFlowChart,
  GuideHero,
  GuideMoreList,
  GuideTabs,
  OrbitVisual,
} from "@/pages/expense-management/components/page-guide/GuideSections";

/**
 * "How it works" view of My Approvals: what lands in an approver's queue, how each kind of request is decided, and
 * where it goes next. The rules are the ones the approval lists enforce (PendingApprovalsPage, CashAdvanceApprovalsList,
 * SupplementaryApprovalsList, CardRequestApprovals, MyDelegateCard, FinanceVerificationApprovalsList).
 */

const EXAMPLE_LEVELS = ["Submitted", "You", "Next level", "Finance", "Paid"];

function ExampleLevels({ current }) {
  return (
    <ol className="flex items-center" aria-label="Approval levels">
      {EXAMPLE_LEVELS.map((step, i) => {
        const done = i < current;
        const now = i === current;
        return (
          <li key={step} className="flex min-w-0 flex-1 flex-col items-center gap-1">
            <span className="flex w-full items-center">
              <span className={`h-0.5 flex-1 ${i === 0 ? "bg-transparent" : done || now ? "bg-indigo-400" : "bg-gray-200"}`} />
              <span
                className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-[9px] font-bold ${
                  done ? "bg-indigo-500 text-white" : now ? "bg-white text-indigo-600 ring-2 ring-indigo-400" : "bg-gray-100 text-gray-400"
                }`}
              >
                {done ? <Check size={10} strokeWidth={3} /> : i + 1}
              </span>
              <span className={`h-0.5 flex-1 ${i === EXAMPLE_LEVELS.length - 1 ? "bg-transparent" : done ? "bg-indigo-400" : "bg-gray-200"}`} />
            </span>
            <span className={`truncate text-[10px] ${now ? "font-semibold text-indigo-700" : "text-gray-500"}`}>{step}</span>
          </li>
        );
      })}
    </ol>
  );
}

const ACTION_CHIPS = [
  { icon: Eye, label: "View", tone: "border-gray-200 text-gray-700" },
  { icon: CheckCircle2, label: "Approve", tone: "border-emerald-200 bg-emerald-50 text-emerald-700" },
  { icon: MessageSquareWarning, label: "Send back", tone: "border-amber-200 bg-amber-50 text-amber-700" },
  { icon: XCircle, label: "Reject", tone: "border-rose-200 bg-rose-50 text-rose-700" },
];

// Example cards on the right of the hero. They are labelled as examples, not real data.
function ExampleQueueCard() {
  return (
    <div className="flex h-full flex-col gap-3 p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[10.5px] font-medium uppercase tracking-wide text-gray-400">Example request</p>
          <p className="mt-0.5 flex items-center gap-1.5 truncate text-[15px] font-semibold text-gray-900">
            <FileText size={15} className="shrink-0 text-indigo-500" /> Client visit, Hyderabad
          </p>
          <p className="mt-1 text-[11px] text-gray-500">Expense report · from a team member · Delivery</p>
        </div>
        <span className="shrink-0 rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-700">Waiting for you</span>
      </div>

      <ul className="divide-y divide-gray-100 rounded-lg border border-gray-100">
        {[
          ["Flight", "6,200.00", false],
          ["Hotel", "4,800.00", false],
          ["Meals", "1,450.00", true],
        ].map(([label, amount, warn]) => (
          <li key={label} className="flex items-center gap-2.5 px-2.5 py-1.5">
            <span className="min-w-0 flex-1 truncate text-xs font-medium text-gray-800">{label}</span>
            {warn && (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-1.5 py-0.5 text-[10px] font-medium text-amber-700">
                <AlertTriangle size={10} /> Over policy, explained
              </span>
            )}
            <Paperclip size={11} className="shrink-0 text-gray-300" aria-label="Receipt attached" />
            <span className="w-16 shrink-0 text-right text-xs tabular-nums text-gray-700">{amount}</span>
          </li>
        ))}
      </ul>

      <div className="flex items-end justify-between gap-3">
        <div>
          <p className="text-[11px] text-gray-500">Total</p>
          <p className="text-2xl font-semibold tabular-nums text-gray-900">₹12,450.00</p>
        </div>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {ACTION_CHIPS.map(({ icon: Icon, label, tone }) => (
          <span key={label} className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-semibold ${tone}`}>
            <Icon size={12} aria-hidden="true" /> {label}
          </span>
        ))}
      </div>

      <div className="mt-auto rounded-lg bg-slate-50 px-2 py-2">
        <ExampleLevels current={1} />
      </div>
    </div>
  );
}

const ADVANCE_OPTIONS = [
  { label: "Approve in full", note: "₹20,000.00", selected: false },
  { label: "Approve a lower amount", note: "₹15,000.00", selected: true },
  { label: "Recommend a set-off", note: "Against an earlier open advance", selected: false },
];

function ExampleAdvanceDecisionCard() {
  return (
    <div className="flex h-full flex-col gap-3 p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[10.5px] font-medium uppercase tracking-wide text-gray-400">Example cash advance</p>
          <p className="mt-0.5 flex items-center gap-1.5 truncate text-[15px] font-semibold text-gray-900">
            <HandCoins size={15} className="shrink-0 text-indigo-500" /> Pune workshop trip
          </p>
          <p className="mt-1 text-[11px] text-gray-500">Requested ₹20,000.00</p>
        </div>
        <span className="shrink-0 rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-700">Your decision</span>
      </div>

      <ul className="space-y-1.5">
        {ADVANCE_OPTIONS.map(({ label, note, selected }) => (
          <li
            key={label}
            className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-xs ${
              selected ? "border-blue-500 bg-blue-50 ring-1 ring-blue-500" : "border-gray-200"
            }`}
          >
            <span className={`h-3 w-3 shrink-0 rounded-full border ${selected ? "border-4 border-blue-600" : "border-gray-300"}`} aria-hidden="true" />
            <span className="min-w-0 flex-1 font-semibold text-gray-800">{label}</span>
            <span className="truncate text-[11px] text-gray-500">{note}</span>
          </li>
        ))}
      </ul>

      <div className="rounded-lg border border-gray-100 px-3 py-2">
        <p className="text-[10.5px] text-gray-400">Justification (needed for anything but full approval)</p>
        <p className="text-xs text-gray-800">Two days are covered by the client.</p>
      </div>

      <p className="mt-auto rounded-md bg-emerald-50 px-2.5 py-2 text-[11px] font-medium text-emerald-800">
        Finance will pay the employee ₹15,000.00 (cut by ₹5,000.00)
      </p>
    </div>
  );
}

export default function ApprovalsGuide({ isManager = false, isFinance = false }) {
  const tabs = [
    {
      key: "reports",
      icon: FileText,
      label: "Expense reports",
      heading: "Decide an expense report",
      body: "Open the report to see every expense, its receipt and any policy warning, then approve, send it back or reject it.",
      points: [
        "Approve approves every line. If lines are over policy, you give one justification for them.",
        "Send back: flag the lines that need fixing. The employee corrects them and resubmits.",
        "Reject closes the report; you enter the reason.",
      ],
      visual: <OrbitVisual icon={FileText} around={[{ icon: CheckCircle2, tone: "text-emerald-600" }, { icon: MessageSquareWarning, tone: "text-amber-500" }, { icon: XCircle, tone: "text-rose-500" }, { icon: Paperclip }]} />,
    },
  ];
  // Cash advances and supplementary claims are listed only for managers and Finance (as on the My approvals view).
  if (isManager || isFinance) tabs.push(
    {
      key: "advances",
      icon: HandCoins,
      label: "Cash advances",
      heading: "Decide a cash advance",
      body: "Approve the amount in full, approve a lower amount, or recommend setting off part of it against an earlier open advance. You can also defer or reject it.",
      points: [
        "A lower amount must be less than what was requested.",
        "A set-off can't be more than the earlier advance's outstanding balance, or than this advance.",
        "Anything other than full approval, or taking the employee above the exposure limit, needs a justification. Deferring and rejecting need a reason.",
        "At the manager stage only the assigned manager decides; later stages approve in their own step.",
      ],
      visual: <OrbitVisual icon={HandCoins} around={[{ icon: CheckCircle2, tone: "text-emerald-600" }, { icon: Wallet, tone: "text-sky-600" }, { icon: Landmark }, { icon: XCircle, tone: "text-rose-500" }]} />,
    },
    {
      key: "supplementary",
      icon: FilePlus2,
      label: "Supplementary claims",
      heading: "Decide a supplementary claim",
      body: "A claim for an expense missed on a report that is already paid. Approve it, ask the employee to clarify, or reject it.",
      points: [
        "Asking for clarification and rejecting both need a reason of at least 5 characters.",
        "The manager's approval passes the claim to Finance; Finance's approval sends it for payment.",
      ],
      visual: <OrbitVisual icon={FilePlus2} around={[{ icon: CheckCircle2, tone: "text-emerald-600" }, { icon: MessageSquareWarning, tone: "text-amber-500" }, { icon: XCircle, tone: "text-rose-500" }]} />,
    },
  );
  if (isManager) {
    tabs.push({
      key: "cards",
      icon: CreditCard,
      label: "Company card requests",
      heading: "Company card requests from your team",
      body: "When someone who reports to you asks for a company card, the request waits for you here before it reaches Finance.",
      points: ["Approving sends it to Finance, who choose and assign the card.", "Rejecting needs a reason, which the employee sees."],
      visual: <OrbitVisual icon={CreditCard} around={[{ icon: Users }, { icon: Landmark }, { icon: CheckCircle2, tone: "text-emerald-600" }]} />,
    });
  }
  if (isFinance) {
    tabs.push({
      key: "finance",
      icon: ShieldCheck,
      label: "Finance verification",
      heading: "Verify reports as Finance",
      body: "After the approvers, Finance verifies each report line by line. Verify opens the review where each line is checked.",
      points: ["A report is payable only after Finance verification."],
      visual: <OrbitVisual icon={ShieldCheck} around={[{ icon: ReceiptText, tone: "text-blue-600" }, { icon: CheckCircle2, tone: "text-emerald-600" }, { icon: Landmark }]} />,
    });
  }
  tabs.push({
    key: "delegate",
    icon: UserCheck,
    label: "Away? Set a delegate",
    heading: "Set a delegate while you're away",
    body: "Choose a colleague and the dates. During those dates they cover your approvals; without a delegate, requests wait for you.",
    points: ["Change or remove the delegate at any time from My Delegate on the My approvals view."],
    visual: <OrbitVisual icon={UserCheck} around={[{ icon: Users }, { icon: ClipboardCheck, tone: "text-indigo-600" }, { icon: CheckCircle2, tone: "text-emerald-600" }]} />,
  });

  return (
    <div className="space-y-4" data-approvals-guide>
      <GuideHero
        icon={ClipboardCheck}
        title="Get started with Approvals"
        description="Expense reports, cash advances and supplementary claims that need your decision arrive here. Open each one, check it, and approve, send it back or reject it. Every request stays in the list after you decide, with its new status."
        slides={[
          { caption: "Example: an expense report waiting for you", content: <ExampleQueueCard /> },
          { caption: "Example: a cash advance decision", content: <ExampleAdvanceDecisionCard /> },
        ]}
      />

      <GuideTabs title="What you can decide" subtitle="Each kind of request has its own choices." tabs={tabs} />

      <GuideFlowChart
        title="How It Works"
        subtitle="From a request arriving to the employee being paid. Your steps are in blue; the rest happens for you."
        stages={[
          {
            label: "Request arrives",
            choices: [
              { icon: FileText, label: "Expense report" },
              { icon: HandCoins, label: "Cash advance" },
              { icon: FilePlus2, label: "Supplementary" },
            ],
          },
          { icon: Eye, label: "Review it", who: "Expenses, receipts and policy warnings", tone: "bg-blue-600 text-white" },
          {
            label: "Your decision",
            choices: [
              { icon: CheckCircle2, label: "Approve", tone: "bg-blue-600 text-white" },
              { icon: XCircle, label: "Reject", tone: "bg-blue-600 text-white" },
            ],
          },
          { icon: Users, label: "Next level", who: "If the approval flow has more levels" },
          { icon: ShieldCheck, label: "Finance", who: "Verifies and approves for payment" },
        ]}
        outcomes={{
          label: "Result",
          items: [
            { icon: Landmark, label: "Paid to the employee", tone: "bg-emerald-600 text-white" },
            { icon: Wallet, label: "Set off against an advance", tone: "bg-sky-600 text-white" },
          ],
        }}
        loop={{
          icon: MessageSquareWarning,
          label: "Sent back to the employee",
          body: "Send back a report, or ask for clarification on a supplementary claim. The employee fixes it and resubmits, and it comes back to your queue.",
          tags: ["Send back", "Ask for clarification"],
        }}
        footnote="A rejected request is closed and not paid."
      />

      <GuideMoreList
        title="See what's more"
        items={[
          ...(isManager
            ? [
                { icon: Users, title: "Team expenses", body: "Every expense report from your team, whatever its status.", to: "/expense-management/expenses/all", linkLabel: "Open" },
                { icon: FilePlus2, title: "Supplementary review", body: "Supplementary claims from your team waiting for your review.", to: "/expense-management/manager/supplementary-claims", linkLabel: "Open" },
              ]
            : []),
          { icon: ReceiptText, title: "My Expenses", body: "Your own expense reports.", to: "/expense-management/expenses/my", linkLabel: "Open" },
          { icon: Wallet, title: "My Advances", body: "Your own cash advances and their balances.", to: "/expense-management/cash-advance/my", linkLabel: "Open" },
        ]}
      />
    </div>
  );
}

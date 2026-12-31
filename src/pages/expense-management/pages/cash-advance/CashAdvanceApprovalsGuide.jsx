import React from "react";
import {
  AlertTriangle,
  Banknote,
  CheckCircle2,
  ClipboardCheck,
  Gauge,
  HandCoins,
  Landmark,
  MinusCircle,
  Repeat,
  Scale,
  Send,
  ShieldCheck,
  Building2,
  Undo2,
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
 * "How it works" view of Cash Advance Approvals: what the approver sees before deciding, the decisions they can take
 * and what each one requires, and where the advance goes next. Every rule here is the one CashAdvanceApprovalsList
 * checks before it sends the decision (lower amount below the request, set-off capped, reasons required).
 */

// Example cards on the right of the hero. They are labelled as examples, not real data.
function ExampleRequestCard() {
  return (
    <div className="flex h-full flex-col gap-3 p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[10.5px] font-medium uppercase tracking-wide text-gray-400">Example request</p>
          <p className="mt-0.5 truncate text-[15px] font-semibold text-gray-900">Client visit, Hyderabad</p>
          <p className="text-xs text-gray-500">From your team member · Trip 02 – 05 Dec 2026</p>
        </div>
        <span className="shrink-0 rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-700">Waiting for you</span>
      </div>
      <dl className="grid grid-cols-2 gap-2">
        {[
          ["Requested", "₹10,000.00"],
          ["Already outstanding", "₹2,400.00"],
          ["If approved in full", "₹12,400.00"],
          ["Company limit", "₹15,000.00"],
        ].map(([label, value]) => (
          <div key={label} className="rounded-lg border border-gray-100 px-2.5 py-2">
            <dt className="text-[10px] text-gray-400">{label}</dt>
            <dd className="text-xs font-semibold tabular-nums text-gray-800">{value}</dd>
          </div>
        ))}
      </dl>
      <p className="rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-[11px] font-medium text-emerald-800">
        Within the limit: approving in full needs no justification.
      </p>
      <p className="mt-auto rounded-md bg-slate-50 px-2.5 py-2 text-[11px] leading-snug text-gray-600">
        Open a request to see the employee's other open advances before you decide.
      </p>
    </div>
  );
}

// 10,000 requested; 2,400 set off from the earlier advance; 7,600 paid as new cash.
function ExampleSetOffCard() {
  return (
    <div className="flex h-full flex-col gap-3 p-4">
      <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-violet-700">
        <Repeat size={13} /> Set off an earlier balance
      </p>
      <p className="text-xs leading-relaxed text-gray-600">
        The employee still owes <b className="text-gray-900">₹2,400</b> on an earlier advance. You recommend setting it off against this request.
      </p>
      <dl className="space-y-1.5 rounded-lg border border-violet-100 bg-violet-50/40 px-3 py-2.5 text-xs">
        <div className="flex justify-between gap-3">
          <dt className="text-gray-600">Requested</dt>
          <dd className="tabular-nums text-gray-900">₹10,000.00</dd>
        </div>
        <div className="flex justify-between gap-3">
          <dt className="text-gray-600">− Set off from the earlier advance</dt>
          <dd className="tabular-nums text-gray-900">₹2,400.00</dd>
        </div>
        <div className="flex justify-between gap-3 border-t border-violet-100 pt-1.5">
          <dt className="font-semibold text-gray-900">Finance pays in cash</dt>
          <dd className="font-semibold tabular-nums text-gray-900">₹7,600.00</dd>
        </div>
      </dl>
      <p className="mt-auto rounded-md bg-amber-50 px-2.5 py-2 text-[11px] leading-snug text-amber-800">
        The set-off can't be more than the ₹2,400 still owed, or than this request.
      </p>
    </div>
  );
}

export default function CashAdvanceApprovalsGuide({ onReview }) {
  const reviewAction = { label: "Review requests", icon: ClipboardCheck, onClick: onReview };

  return (
    <div className="space-y-4" data-cash-advance-approvals-guide>
      <GuideHero
        icon={HandCoins}
        title="Approve Cash Advances"
        description="Your team members ask for money before a trip. Check what they already owe and the company limit, then approve the full amount, a lower amount, or set off an earlier balance. You can also defer or reject the request."
        actions={[reviewAction, { label: "All approvals", icon: ClipboardCheck, to: "/expense-management/approvals", variant: "outline" }]}
        slides={[
          { caption: "Example: a request waiting for you", content: <ExampleRequestCard /> },
          { caption: "Example: setting off an earlier balance", content: <ExampleSetOffCard /> },
        ]}
      />

      <GuideTabs
        title="Your decisions"
        subtitle="Open a request to see its details, then choose one decision."
        tabs={[
          {
            key: "check",
            icon: Scale,
            label: "Before you decide",
            heading: "What you see before deciding",
            body: "Each request shows the amount, purpose and trip dates, the employee's other open advances and what they still owe on them, and how the total compares with the company's exposure limit.",
            points: [
              "With Cash Advance + Carry Forward, the carried-forward balance is shown separately from the new cash asked for.",
            ],
            visual: <OrbitVisual icon={Scale} around={[{ icon: Wallet, tone: "text-sky-600" }, { icon: Gauge, tone: "text-amber-500" }, { icon: HandCoins, tone: "text-indigo-600" }]} />,
            action: reviewAction,
          },
          {
            key: "full",
            icon: CheckCircle2,
            label: "Approve in full",
            heading: "Approve the full amount",
            body: "The request goes ahead for the amount asked.",
            points: ["If approving in full takes the employee above the exposure limit, a justification is required."],
            visual: <OrbitVisual icon={CheckCircle2} around={[{ icon: Banknote, tone: "text-emerald-600" }, { icon: Gauge, tone: "text-amber-500" }]} />,
          },
          {
            key: "reduced",
            icon: MinusCircle,
            label: "Approve a lower amount",
            heading: "Approve a lower amount",
            body: "Approve less than was asked. The screen shows what Finance will pay and how much was cut.",
            points: ["The amount must be less than the request, above zero, with up to 2 decimals.", "A justification is required."],
            visual: <OrbitVisual icon={MinusCircle} around={[{ icon: Banknote, tone: "text-emerald-600" }, { icon: Scale }]} />,
          },
          {
            key: "setoff",
            icon: Repeat,
            label: "Set off a balance",
            heading: "Set off an earlier balance",
            body: "When the employee still owes money on an earlier advance, recommend setting part of it off against this request, so less new cash is paid.",
            points: [
              "Offered only when the employee has another open advance, and not for Cash Advance + Carry Forward requests.",
              "The set-off can't be more than what is still owed on the earlier advance, or than this request.",
              "A justification is required.",
            ],
            visual: <OrbitVisual icon={Repeat} around={[{ icon: Wallet, tone: "text-violet-600" }, { icon: Banknote, tone: "text-emerald-600" }]} />,
          },
          {
            key: "defer",
            icon: Undo2,
            label: "Defer or reject",
            heading: "Defer or reject the request",
            body: "Defer sends the request back to the employee to change and send again. Reject closes it, and nothing is paid.",
            points: ["Both need a reason, which the employee sees."],
            visual: <OrbitVisual icon={Undo2} around={[{ icon: XCircle, tone: "text-rose-500" }, { icon: Send, tone: "text-blue-600" }]} />,
          },
        ]}
      />

      <GuideFlowChart
        title="How It Works"
        subtitle="From a team member's request to the money being paid. Your steps are in blue."
        stages={[
          { icon: Send, label: "Employee requests", who: "Amount, purpose and trip dates" },
          { icon: Scale, label: "Reporting manager reviews", who: "Open advances and the limit", tone: "bg-blue-600 text-white" },
          {
            label: "Manager's decision",
            choices: [
              { icon: CheckCircle2, label: "Full", tone: "bg-blue-600 text-white" },
              { icon: MinusCircle, label: "Lower amount", tone: "bg-blue-600 text-white" },
              { icon: Repeat, label: "Set off", tone: "bg-blue-600 text-white" },
            ],
          },
          { icon: Building2, label: "Cost center owner", who: "Owner of the cost center", skippable: true },
          { icon: ShieldCheck, label: "Finance approves and pays", who: "Final approval, then pays the cash" },
        ]}
        outcomes={{
          label: "Result",
          items: [{ icon: Landmark, label: "Paid to the employee", tone: "bg-emerald-600 text-white" }],
        }}
        skips={{
          items: [
            { step: "Cost center owner", when: "No owner is set on the cost center." },
            { step: "Cost center owner", when: "The owner is the employee who requested the advance." },
            { step: "Cost center owner", when: "The owner is the employee's reporting manager." },
            { step: "Cost center owner", when: "The owner is the person who approved the manager step (for example, the manager's delegate)." },
          ],
          note: "The request then goes straight to Finance. Finance approval is never skipped.",
        }}
        loop={{
          icon: AlertTriangle,
          label: "Deferred to the employee",
          body: "A deferred request goes back to the employee with your reason. When they send it again, it comes back to you to decide.",
          tags: ["Deferred"],
        }}
        footnote="A rejected request is closed and nothing is paid."
      />

      <GuideMoreList
        title="See what's more"
        items={[
          { icon: ClipboardCheck, title: "All approvals", body: "Expense reports, cash advances and supplementary claims waiting for you, in one place.", to: "/expense-management/approvals", linkLabel: "Open" },
          { icon: Wallet, title: "My Advances", body: "Your own cash advances and their balances.", to: "/expense-management/cash-advance/my", linkLabel: "Open" },
        ]}
      />
    </div>
  );
}

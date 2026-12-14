import React from "react";
import {
  CheckCircle2,
  ClipboardCheck,
  Eye,
  FilePlus2,
  FileText,
  Hand,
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
import { MIN_COMMENT_LENGTH } from "@/pages/expense-management/pages/supplementary/supplementaryClaimActions";

/**
 * "How it works" view of the supplementary claim review queue, for a manager or for Finance. The queue only lists
 * claims the backend routed to this user; each claim opens on the shared detail screen, where the decision is made.
 * The rules are the ones SupplementaryClaimDetailPage and supplementaryClaimActions enforce.
 */

// Example cards on the right of the hero. They are labelled as examples, not real data.
function ExampleClaimCard({ variant }) {
  const finance = variant === "finance";
  return (
    <div className="flex h-full flex-col gap-3 p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[10.5px] font-medium uppercase tracking-wide text-gray-400">Example claim</p>
          <p className="mt-0.5 flex items-center gap-1.5 truncate text-[15px] font-semibold text-gray-900">
            <FilePlus2 size={15} className="shrink-0 text-indigo-500" /> For: Client visit, Hyderabad
          </p>
          <p className="mt-1 text-[11px] text-gray-500">From a team member · original report already paid</p>
        </div>
        <span className="shrink-0 rounded-full bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold text-indigo-700 ring-1 ring-inset ring-indigo-200">
          {finance ? "Pending Finance" : "Pending manager"}
        </span>
      </div>

      <div className="rounded-lg border border-gray-100 px-3 py-2">
        <p className="text-[10.5px] text-gray-400">Why it was missing</p>
        <p className="text-xs font-medium text-gray-800">Receipt received late</p>
      </div>

      <ul className="divide-y divide-gray-100 rounded-lg border border-gray-100">
        <li className="flex items-center gap-2.5 px-2.5 py-2">
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-violet-50 text-violet-600">
            <ReceiptText size={13} aria-hidden="true" />
          </span>
          <span className="min-w-0 flex-1 truncate text-xs">
            <span className="font-medium text-gray-800">Hotel laundry</span>
            <span className="text-gray-400"> · 04 Dec 2026</span>
          </span>
          <Paperclip size={11} className="shrink-0 text-gray-400" aria-label="Receipt attached" />
          <span className="w-16 shrink-0 text-right text-xs tabular-nums text-gray-700">640.00</span>
        </li>
      </ul>

      <div>
        <p className="text-[11px] text-gray-500">Claim amount</p>
        <p className="text-2xl font-semibold tabular-nums text-gray-900">₹640.00</p>
      </div>

      {finance && (
        <p className="mt-auto rounded-md bg-sky-50 px-2.5 py-2 text-[11px] leading-snug text-sky-800">
          Approved by the manager. Your approval sends it for payment.
        </p>
      )}
    </div>
  );
}

function ExampleDecisionCard({ variant }) {
  const finance = variant === "finance";
  const options = [
    { icon: CheckCircle2, label: "Approve", note: finance ? "Sends it for payment" : "Passes it to Finance", tone: "border-emerald-200 bg-emerald-50 text-emerald-800" },
    { icon: MessageSquareWarning, label: "Ask for clarification", note: "Back to the employee to fix", tone: "border-amber-200 bg-amber-50 text-amber-800" },
    { icon: XCircle, label: "Reject", note: "Closed, not paid", tone: "border-rose-200 bg-rose-50 text-rose-800" },
  ];
  return (
    <div className="flex h-full flex-col gap-3 p-4">
      <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-700">
        <ClipboardCheck size={13} /> Your decision on the claim
      </p>
      <ul className="space-y-2">
        {options.map(({ icon: Icon, label, note, tone }) => (
          <li key={label} className={`flex items-center gap-2.5 rounded-lg border px-3 py-2 ${tone}`}>
            <Icon size={15} className="shrink-0" aria-hidden="true" />
            <span className="min-w-0 flex-1 text-xs font-semibold">{label}</span>
            <span className="truncate text-[11px] opacity-80">{note}</span>
          </li>
        ))}
      </ul>
      <div className="rounded-lg border border-gray-100 px-3 py-2">
        <p className="text-[10.5px] text-gray-400">Reason (needed to clarify or reject)</p>
        <p className="text-xs text-gray-800">Please attach the hotel's itemised bill.</p>
      </div>
      <p className="mt-auto rounded-md bg-slate-50 px-2.5 py-2 text-[11px] leading-snug text-gray-600">
        Your reason is kept in the claim's history.
      </p>
    </div>
  );
}

export default function SupplementaryQueueGuide({ variant = "manager", onCreateForEmployee }) {
  const finance = variant === "finance";

  const tabs = [
    {
      key: "review",
      icon: Eye,
      label: "Review the claim",
      heading: "Open and check the claim",
      body: "Each claim belongs to one of the employee's reports that is already paid or settled. Open it to see the reason it was missed, every expense and its receipt.",
      points: ["Every expense on a submitted claim has at least one receipt.", "The original report is never changed by a claim."],
      visual: <OrbitVisual icon={Eye} around={[{ icon: ReceiptText, tone: "text-blue-600" }, { icon: Paperclip }, { icon: FileText }]} />,
    },
    {
      key: "decide",
      icon: ClipboardCheck,
      label: "Decide",
      heading: "Approve, ask for clarification, or reject",
      body: finance
        ? "Approving sends the claim for payment by AP. Asking for clarification sends it back to the employee; rejecting closes it."
        : "Approving passes the claim to Finance. Asking for clarification sends it back to the employee; rejecting closes it.",
      points: [`Clarification and rejection need a reason of at least ${MIN_COMMENT_LENGTH} characters.`],
      visual: <OrbitVisual icon={ClipboardCheck} around={[{ icon: CheckCircle2, tone: "text-emerald-600" }, { icon: MessageSquareWarning, tone: "text-amber-500" }, { icon: XCircle, tone: "text-rose-500" }]} />,
    },
  ];
  if (finance) {
    tabs.push(
      {
        key: "payment",
        icon: Landmark,
        label: "How it is paid",
        heading: "What happens after your approval",
        body: "AP pays the approved amount to the employee. If the report's cash advance balance was carried forward to another advance, the claim is first set against that balance, and only the rest is paid.",
        visual: <OrbitVisual icon={Landmark} around={[{ icon: Wallet, tone: "text-sky-600" }, { icon: CheckCircle2, tone: "text-emerald-600" }]} />,
      },
      {
        key: "create",
        icon: Hand,
        label: "Create for an employee",
        heading: "Raise a claim for an employee",
        body: "With the permission to do so, Finance can create a claim on an employee's behalf. It reaches the employee as a draft, and they confirm it before it is submitted.",
        visual: <OrbitVisual icon={Hand} around={[{ icon: Users }, { icon: UserCheck }, { icon: FilePlus2, tone: "text-indigo-600" }]} />,
        action: onCreateForEmployee ? { label: "Create for an employee", icon: FilePlus2, onClick: onCreateForEmployee } : undefined,
      },
    );
  }

  return (
    <div className="space-y-4" data-supplementary-queue-guide={variant}>
      <GuideHero
        icon={ClipboardCheck}
        title={finance ? "Review supplementary claims as Finance" : "Review your team's supplementary claims"}
        description={
          finance
            ? "Claims your managers have approved arrive here. Each one is for an expense an employee missed on a report that was already paid. Check it and decide; approved claims go to AP for payment."
            : "When someone in your team missed an expense on a report that was already paid, their supplementary claim comes to you first. Check it and decide; approved claims go to Finance."
        }
        slides={[
          { caption: "Example: a claim waiting for you", content: <ExampleClaimCard variant={variant} /> },
          { caption: "Example: your decision", content: <ExampleDecisionCard variant={variant} /> },
        ]}
      />

      <GuideTabs title="Reviewing a claim" subtitle="Open a claim from the list to review and decide it." tabs={tabs} />

      <GuideFlowChart
        title="How It Works"
        subtitle={finance ? "From the manager's approval to the employee being paid. Your step is in blue." : "From the employee's claim to payment. Your step is in blue."}
        stages={[
          { icon: FilePlus2, label: "Employee submits", who: "Missed expense with its receipt" },
          { icon: UserCheck, label: "Manager review", who: "Reporting manager", tone: finance ? undefined : "bg-blue-600 text-white" },
          { icon: ShieldCheck, label: "Finance review", who: "Finance", tone: finance ? "bg-blue-600 text-white" : undefined },
          { icon: Landmark, label: "AP payment", who: "Accounts Payable" },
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
          label: "Clarification required",
          body: "Ask the employee to clarify and the claim goes back to them editable. When they resubmit, it returns to the stage that asked: a Finance query comes back to Finance, a manager query to the manager.",
          tags: ["Clarification required"],
        }}
        footnote="A rejected claim is closed and not paid. The employee can cancel a claim while it is a draft, waiting for the manager, or needs clarification."
      />

      <GuideMoreList
        title="See what's more"
        items={[
          { icon: ClipboardCheck, title: "My Approvals", body: "Every request waiting for your decision, supplementary claims included.", to: "/expense-management/approvals", linkLabel: "Open" },
          ...(finance
            ? [{ icon: ReceiptText, title: "Receipt releases", body: "Release a rejected receipt so it can be claimed again: one Finance user requests it, another decides.", to: "/expense-management/finance/receipt-releases", linkLabel: "Open" }]
            : [{ icon: Users, title: "Team expenses", body: "Every expense report from your team.", to: "/expense-management/expenses/all", linkLabel: "Open" }]),
        ]}
      />
    </div>
  );
}

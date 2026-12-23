import React from "react";
import {
  BadgeCheck,
  Banknote,
  Check,
  CheckCircle2,
  ClipboardCheck,
  CreditCard,
  FileSearch,
  FileText,
  Landmark,
  MessageSquareWarning,
  Percent,
  Receipt,
  ReceiptText,
  ShieldCheck,
  UserCheck,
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
 * "How it works" view of the Finance page: what reaches Finance, how a report is verified line by line, what happens
 * to the money after verification, and the related Finance pages. The rules are the ones FinancePage,
 * FinanceReviewPanel and the backend enforce (line eligibility, tax confirmation, corrections, advance offset).
 */

// Example cards on the right of the hero. They are labelled as examples, not real data.
const EXAMPLE_LINES = [
  { label: "Flight", amount: "6,200.00", state: "done" },
  { label: "Hotel", amount: "4,800.00", state: "open" },
  { label: "Meals", amount: "1,450.00", state: "next" },
];

function ExampleReviewCard() {
  return (
    <div className="flex h-full flex-col gap-3 p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[10.5px] font-medium uppercase tracking-wide text-gray-400">Example review</p>
          <p className="mt-0.5 truncate text-[15px] font-semibold text-gray-900">Client visit, Hyderabad</p>
          <p className="mt-0.5 text-[11px] text-gray-500">Approved by the manager · 3 expenses</p>
        </div>
        <span className="shrink-0 rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-700">To verify</span>
      </div>

      <ul className="divide-y divide-gray-100 rounded-lg border border-gray-100">
        {EXAMPLE_LINES.map(({ label, amount, state }) => (
          <li key={label} className={`flex items-center gap-2.5 px-2.5 py-2 ${state === "open" ? "bg-indigo-50/60" : ""}`}>
            <span
              className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-bold ${
                state === "done" ? "bg-emerald-500 text-white" : state === "open" ? "bg-white text-indigo-600 ring-2 ring-indigo-400" : "bg-gray-100 text-gray-400"
              }`}
            >
              {state === "done" ? <Check size={11} strokeWidth={3} /> : state === "open" ? "2" : "3"}
            </span>
            <span className="min-w-0 flex-1 truncate text-xs font-medium text-gray-800">{label}</span>
            {state === "open" && (
              <span className="rounded-full bg-rose-50 px-1.5 py-0.5 text-[10px] font-medium text-rose-700 ring-1 ring-inset ring-rose-200">Tax mismatch</span>
            )}
            <span className="w-16 shrink-0 text-right text-xs tabular-nums text-gray-700">{amount}</span>
          </li>
        ))}
      </ul>

      <label className="flex items-center gap-2 rounded-md border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-900">
        <span className="flex h-3.5 w-3.5 items-center justify-center rounded border border-amber-400 bg-white text-amber-700">
          <Check size={10} strokeWidth={3} />
        </span>
        I checked this line&apos;s tax against the receipt
      </label>

      <div className="mt-auto flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1 rounded-md border border-gray-200 px-2 py-1 text-[11px] font-medium text-gray-700">
          <MessageSquareWarning size={12} /> Request correction
        </span>
        <span className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-2 py-1 text-[11px] font-semibold text-white">
          <Check size={12} /> Verify selected (2)
        </span>
      </div>
    </div>
  );
}

// The example adds up: 12,450 claimed − 2,000 company card − 5,000 cash advance = 5,450 for AP to pay.
const EXAMPLE_SPLIT = [
  { label: "Claimed by the employee", amount: "12,450.00", tone: "text-gray-900", strong: true },
  { label: "Less: paid with a company card", amount: "− 2,000.00", tone: "text-gray-600", icon: CreditCard },
  { label: "Less: set off against the cash advance", amount: "− 5,000.00", tone: "text-sky-700", icon: Wallet },
];

function ExampleMoneyCard() {
  return (
    <div className="flex h-full flex-col gap-3 p-4">
      <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-700">
        <Banknote size={13} /> Where the money goes after you verify
      </p>
      <ul className="space-y-1.5 rounded-lg border border-gray-100 p-3">
        {EXAMPLE_SPLIT.map(({ label, amount, tone, strong, icon: Icon }) => (
          <li key={label} className="flex items-center justify-between gap-3 text-xs">
            <span className={`inline-flex items-center gap-1.5 ${strong ? "font-semibold text-gray-900" : "text-gray-600"}`}>
              {Icon && <Icon size={12} className="shrink-0" aria-hidden="true" />}
              {label}
            </span>
            <span className={`tabular-nums ${tone} ${strong ? "font-semibold" : ""}`}>₹{amount}</span>
          </li>
        ))}
        <li className="flex items-center justify-between gap-3 border-t border-dashed border-gray-200 pt-2 text-xs">
          <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-800">
            <Landmark size={12} aria-hidden="true" /> AP pays the employee
          </span>
          <span className="text-lg font-semibold tabular-nums text-emerald-800">₹5,450.00</span>
        </li>
      </ul>
      <p className="mt-auto rounded-md bg-slate-50 px-2.5 py-2 text-[11px] leading-snug text-gray-600">
        Each rupee is counted once: company card spend is not reimbursed, and the advance part moves no money.
      </p>
    </div>
  );
}

export default function FinanceGuide({ onOpenQueue }) {
  const queueAction = { label: "Open review queue", icon: ClipboardCheck, onClick: onOpenQueue };

  return (
    <div className="space-y-4" data-finance-guide>
      <GuideHero
        icon={ClipboardCheck}
        title="Get started with Finance"
        description="Expense reports, supplementary claims and cash advances reach Finance after the approvers. Check each expense against its receipt and tax, send back what is wrong, and verify the rest. Verified money goes to AP for payment, or is set off against the employee's cash advance."
        actions={[queueAction, { label: "Settlement", icon: Banknote, to: "/expense-management/cash-advance/settlement", variant: "outline" }]}
        slides={[
          { caption: "Example: verifying a report line by line", content: <ExampleReviewCard /> },
          { caption: "Example: what AP pays after verification", content: <ExampleMoneyCard /> },
        ]}
      />

      <GuideTabs
        title="What you review"
        subtitle="Open a row to review it. The cards on the data view choose the stage: to verify, advances, queried, with AP or paid."
        tabs={[
          {
            key: "verify",
            icon: CheckCircle2,
            label: "Verify a report",
            heading: "Verify an expense report, line by line",
            body: "The review opens one expense at a time with its receipt, GL account, amount and tax. Use Check & Next to tick a line and move on, then Verify Selected to verify the ticked lines together.",
            points: [
              "A line marked not eligible for verification can't be verified; send it back instead.",
              "When the last line is verified the report leaves your queue.",
            ],
            visual: <OrbitVisual icon={CheckCircle2} around={[{ icon: ReceiptText, tone: "text-blue-600" }, { icon: FileSearch }, { icon: Landmark }, { icon: BadgeCheck, tone: "text-emerald-600" }]} />,
            action: queueAction,
          },
          {
            key: "tax",
            icon: Percent,
            label: "Tax check",
            heading: "Lines whose tax check failed",
            body: "A line whose tax does not match the receipt, or needs Finance review, can be verified only after you tick \"I checked this line's tax against the receipt\".",
            points: [
              "Use the Tax filter (Needs tax review) to see only those reports.",
              "Request Tax Correction pre-fills what the receipt says and what the expense says, so the employee knows what to fix.",
            ],
            visual: <OrbitVisual icon={Percent} around={[{ icon: Receipt, tone: "text-blue-600" }, { icon: ShieldCheck, tone: "text-emerald-600" }, { icon: MessageSquareWarning, tone: "text-amber-500" }]} />,
          },
          {
            key: "correct",
            icon: MessageSquareWarning,
            label: "Send back or reject",
            heading: "Ask for a correction, or reject",
            body: "Request Correction sends a line back to the employee with your reason. The report waits in Queried until they fix it and resubmit, then comes back to To verify.",
            points: ["Rejecting closes the report; it is not paid."],
            visual: <OrbitVisual icon={MessageSquareWarning} around={[{ icon: UserCheck }, { icon: FileText, tone: "text-blue-600" }, { icon: XCircle, tone: "text-rose-500" }]} />,
          },
          {
            key: "advances",
            icon: Wallet,
            label: "Cash advances",
            heading: "Approve or reject cash advances",
            body: "After the manager approves a cash advance it waits under Advances. Open it to approve or reject; a rejection needs a reason. Advances can't be sent back.",
            points: ["An approved advance is paid out from the Settlement page."],
            visual: <OrbitVisual icon={Wallet} around={[{ icon: CheckCircle2, tone: "text-emerald-600" }, { icon: XCircle, tone: "text-rose-500" }, { icon: Banknote }]} />,
          },
          {
            key: "offset",
            icon: Banknote,
            label: "Advance offset",
            heading: "Reports that settle a cash advance",
            body: "A report linked to a cash advance is reconciled against that same advance automatically on approval. You don't choose the advance; the review shows which one it is and how the report splits.",
            points: ["Only the part above the advance is sent to AP for payment."],
            visual: <OrbitVisual icon={Banknote} around={[{ icon: Wallet, tone: "text-sky-600" }, { icon: Landmark }, { icon: ReceiptText, tone: "text-blue-600" }]} />,
          },
        ]}
      />

      <GuideFlowChart
        title="How It Works"
        subtitle="From the manager's approval to the money leaving Finance. Your steps are in blue."
        stages={[
          { icon: UserCheck, label: "Approvers approve", who: "Report, claim or advance" },
          { icon: ClipboardCheck, label: "Reaches Finance", who: "To verify, or Advances", tone: "bg-blue-600 text-white" },
          { icon: FileSearch, label: "Check each line", who: "Receipt, GL account, tax", tone: "bg-blue-600 text-white" },
          { icon: CheckCircle2, label: "Verify", who: "Line by line, or the ticked lines together", tone: "bg-blue-600 text-white" },
        ]}
        outcomes={{
          label: "Result",
          items: [
            { icon: Landmark, label: "Sent to AP to pay", tone: "bg-emerald-600 text-white" },
            { icon: Wallet, label: "Set off against the advance", tone: "bg-sky-600 text-white" },
          ],
        }}
        loop={{
          icon: MessageSquareWarning,
          label: "Sent back for correction",
          body: "Request a correction on a line and the report goes back to the employee. It stays in Queried until they resubmit, then returns to To verify.",
          tags: ["Queried"],
        }}
        footnote="A rejected report or advance is closed and not paid. Verified client-billable expenses also appear in Client billing, separately from the employee's payment."
      />

      <GuideMoreList
        title="See what's more"
        items={[
          { icon: Banknote, title: "Settlement", body: "Pay out approved cash advances and settle their balances.", to: "/expense-management/cash-advance/settlement", linkLabel: "Open" },
          { icon: ReceiptText, title: "Client billing", body: "Hand verified client-billable expenses to the invoicing team.", to: "/expense-management/client-billing", linkLabel: "Open" },
          { icon: FileText, title: "Expense reports", body: "Every expense report with its status.", to: "/expense-management/reports", linkLabel: "Open" },
          { icon: Receipt, title: "ITC register", body: "Eligible input tax credit, for the GST return.", to: "/expense-management/finance/itc-register", linkLabel: "Open" },
        ]}
      />
    </div>
  );
}

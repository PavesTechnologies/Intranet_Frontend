import React from "react";
import {
  Banknote,
  BookOpenText,
  Briefcase,
  CalendarDays,
  Check,
  CircleDollarSign,
  Clock3,
  FileText,
  HandCoins,
  Landmark,
  Mail,
  Receipt,
  ReceiptText,
  RotateCcw,
  ShieldCheck,
  Table2,
  UserCheck,
  Users,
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
 * "How it works" view of Cash Advance Settlement & Closure. The same page serves employees (their own advances) and
 * Finance (every employee's advances), so the hero and the tabs follow the signed-in role; the flow chart is the same
 * for both. Everything described here is a rule the page, the settle panels or the server enforce:
 *  - Disburse is offered only for an APPROVED advance (SettlementPage canDisburse).
 *  - Settle is offered only once the advance is disbursed and not settled, and is locked while a carry-forward or a
 *    salary deduction is already set (settlementLock.js).
 *  - Finance first asks the employee to pay (one working day); unpaid, a salary deduction is raised (PaymentRequestPanel).
 *  - The balance is cleared by the employee's payment, salary deduction or carry forward to the next advance
 *    (SettleBalancePanel); expenses still in approval are held back and set against the advance when approved.
 */

// The advance's stages, as the settlement detail page shows them. The example sits on "Expenses".
const EXAMPLE_STEPS = ["Approved", "Paid out", "Expenses", "Settle", "Closed"];

function ExampleJourney({ current }) {
  return (
    <ol className="flex items-center" aria-label="Advance progress">
      {EXAMPLE_STEPS.map((step, i) => {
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
              <span className={`h-0.5 flex-1 ${i === EXAMPLE_STEPS.length - 1 ? "bg-transparent" : done ? "bg-indigo-400" : "bg-gray-200"}`} />
            </span>
            <span className={`truncate text-[10px] ${now ? "font-semibold text-indigo-700" : "text-gray-500"}`}>{step}</span>
          </li>
        );
      })}
    </ol>
  );
}

// Example figures: 10,000 paid out, 7,600 of expenses approved against it, so 2,400 is still outstanding. Each rupee
// is counted once: it is either used by an expense or still outstanding.
const EXAMPLE_MOVEMENT = [
  { label: "Paid out to you", amount: "10,000.00", dot: "bg-indigo-500" },
  { label: "Used by approved expenses", amount: "− 7,600.00", dot: "bg-emerald-500" },
];

function ExampleAdvanceCard() {
  return (
    <div className="flex h-full flex-col gap-3 p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[10.5px] font-medium uppercase tracking-wide text-gray-400">Example advance</p>
          <p className="mt-0.5 flex items-center gap-1.5 truncate text-[15px] font-semibold text-gray-900">
            <Briefcase size={15} className="shrink-0 text-indigo-500" /> Client visit, Hyderabad
          </p>
          <div className="mt-1.5 flex flex-wrap gap-1.5 text-[11px] text-gray-600">
            <span className="inline-flex items-center gap-1 rounded-md bg-gray-100 px-1.5 py-0.5">
              <CalendarDays size={11} /> Trip 02 – 05 Dec 2026
            </span>
            <span className="inline-flex items-center gap-1 rounded-md bg-amber-50 px-1.5 py-0.5 text-amber-700">
              <Clock3 size={11} /> Settle by 20 Dec 2026
            </span>
          </div>
        </div>
        <span className="shrink-0 rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-700">Reconciliation pending</span>
      </div>

      <ul className="divide-y divide-gray-100 rounded-lg border border-gray-100">
        {EXAMPLE_MOVEMENT.map(({ label, amount, dot }) => (
          <li key={label} className="flex items-center gap-2.5 px-3 py-2 text-xs">
            <span className={`h-2 w-2 shrink-0 rounded-full ${dot}`} aria-hidden="true" />
            <span className="min-w-0 flex-1 text-gray-700">{label}</span>
            <span className="tabular-nums text-gray-800">{amount}</span>
          </li>
        ))}
      </ul>

      <div className="flex items-end justify-between gap-3">
        <div>
          <p className="text-[11px] text-gray-500">Outstanding · still to be settled</p>
          <p className="text-2xl font-semibold tabular-nums text-gray-900">₹2,400.00</p>
        </div>
        <span className="text-right text-[11px] text-gray-500">Repay, salary deduction<br />or carry forward</span>
      </div>

      <div className="mt-auto rounded-lg bg-slate-50 px-2 py-2">
        <ExampleJourney current={2} />
      </div>
    </div>
  );
}

const EXAMPLE_OPTIONS = [
  { icon: Mail, title: "Ask the employee to pay", note: "Due in one working day; the payment is recorded with its proof", tone: "bg-blue-50 text-blue-600" },
  { icon: Landmark, title: "Salary deduction", note: "Recovered in a payroll month Finance chooses", tone: "bg-violet-50 text-violet-600" },
  { icon: RotateCcw, title: "Carry forward", note: "Added to the employee's next approved advance", tone: "bg-sky-50 text-sky-600" },
];

function ExampleSettleCard() {
  return (
    <div className="flex h-full flex-col gap-3 p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[10.5px] font-medium uppercase tracking-wide text-gray-400">Example settlement</p>
          <p className="mt-0.5 flex items-center gap-1.5 text-[15px] font-semibold text-gray-900">
            <HandCoins size={15} className="shrink-0 text-indigo-500" /> Clearing ₹2,400.00
          </p>
        </div>
        <span className="shrink-0 rounded-full border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[11px] font-medium text-indigo-700">One way at a time</span>
      </div>
      <ul className="space-y-2">
        {EXAMPLE_OPTIONS.map(({ icon: Icon, title, note, tone }) => (
          <li key={title} className="flex items-start gap-2.5 rounded-lg border border-gray-100 px-3 py-2">
            <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-md ${tone}`}>
              <Icon size={14} aria-hidden="true" />
            </span>
            <span className="min-w-0 text-xs">
              <span className="block font-semibold text-gray-900">{title}</span>
              <span className="text-gray-500">{note}</span>
            </span>
          </li>
        ))}
      </ul>
      <p className="mt-auto rounded-md bg-emerald-50 px-2.5 py-2 text-[11px] leading-snug text-emerald-800">
        When the outstanding balance reaches zero, the advance is closed.
      </p>
    </div>
  );
}

const EMPLOYEE_TABS = [
  {
    key: "account",
    icon: Receipt,
    label: "Account for the advance",
    heading: "Account for the advance with your expenses",
    body: "Once the advance is paid out, use Cash Advance Expense on its row. It opens the expense report linked to the advance, or creates one if there is none, so your bills are set against the advance.",
    points: [
      "Open expense report takes you straight to the linked report.",
      "Both actions are available only after the advance is disbursed.",
    ],
    visual: <OrbitVisual icon={Receipt} around={[{ icon: FileText, tone: "text-blue-600" }, { icon: ReceiptText }, { icon: ShieldCheck, tone: "text-emerald-600" }]} />,
  },
  {
    key: "outstanding",
    icon: CircleDollarSign,
    label: "What is outstanding",
    heading: "What is still outstanding",
    body: "Outstanding is what is paid out and not yet accounted for. Hover the i icon on the Outstanding column to see each movement: approved expenses, repayments, salary deductions and carry-forwards.",
    points: [
      "Expenses still in approval are held back; they reduce the balance once approved.",
      "If your approved expenses are more than the advance, the extra is payable to you through the expense report.",
    ],
    visual: <OrbitVisual icon={CircleDollarSign} around={[{ icon: Wallet, tone: "text-indigo-600" }, { icon: ReceiptText, tone: "text-emerald-600" }, { icon: RotateCcw, tone: "text-sky-600" }]} />,
  },
  {
    key: "clear",
    icon: HandCoins,
    label: "Clearing the balance",
    heading: "How the rest is cleared",
    body: "If you spent less than the advance, Finance settles the rest with you: you are asked to pay it back, it is deducted from salary, or it is carried forward to your next advance.",
    points: [
      "A payment request is emailed to you with a due date of one working day.",
      "If it is not paid by then, a salary deduction is raised automatically.",
    ],
    visual: <OrbitVisual icon={HandCoins} around={[{ icon: Mail, tone: "text-blue-600" }, { icon: Landmark }, { icon: RotateCcw, tone: "text-sky-600" }]} />,
  },
];

const FINANCE_TABS = [
  {
    key: "disburse",
    icon: Banknote,
    label: "Disburse",
    heading: "Disburse an approved advance",
    body: "Disburse is enabled only for an advance that is fully approved. Record how it was paid to the employee: bank transfer or UPI. Advances are not paid in cash or by company card (cards are a separate flow under Corporate Cards).",
    points: [
      "A bank transfer needs the transaction reference and the transfer date; a payment screenshot can fill these in.",
      "If the employee's carried-forward balance covers the whole advance, no money is paid and it is recorded as disbursed by carry-forward.",
    ],
    visual: <OrbitVisual icon={Banknote} around={[{ icon: Landmark }, { icon: UserCheck, tone: "text-emerald-600" }, { icon: FileText, tone: "text-blue-600" }]} />,
  },
  {
    key: "settle",
    icon: HandCoins,
    label: "Settle the balance",
    heading: "Settle what is outstanding",
    body: "Settle advance opens once the advance is disbursed. Ask the employee to pay first; if they don't, recover it through salary deduction, or carry it forward to their next approved advance.",
    points: [
      "Only the settleable part is cleared: expenses still in approval are held back.",
      "Once a carry-forward or a salary deduction is set, Settle stays locked until it is cancelled. The tooltip says which one.",
    ],
    visual: <OrbitVisual icon={HandCoins} around={[{ icon: Mail, tone: "text-blue-600" }, { icon: Landmark }, { icon: RotateCcw, tone: "text-sky-600" }, { icon: ShieldCheck, tone: "text-emerald-600" }]} />,
  },
  {
    key: "team",
    icon: Users,
    label: "Every employee",
    heading: "Follow every employee's advances",
    body: "Finance sees every employee's advances. Pick an employee in the filter bar to narrow both the money overview and the table to them.",
    points: ["The list opens on open items; choose another status to see settled or closed advances."],
    visual: <OrbitVisual icon={Users} around={[{ icon: Wallet, tone: "text-indigo-600" }, { icon: Table2 }, { icon: Clock3, tone: "text-amber-500" }]} />,
  },
];

export default function SettlementGuide({ isFinance = false, onShowList }) {
  const listAction = { label: isFinance ? "Open the settlement list" : "Open my advances list", icon: Table2, onClick: onShowList };
  const actions = isFinance
    ? [listAction]
    : [listAction, { label: "Request an advance", icon: Wallet, to: "/expense-management/cash-advance/request", variant: "outline" }];

  return (
    <div className="space-y-4" data-settlement-guide>
      <GuideHero
        icon={HandCoins}
        title="Settling a cash advance"
        description={
          isFinance
            ? "Pay out approved advances, follow how much of each one the employee has accounted for, and clear what is left so every advance closes at zero."
            : "After your advance is paid out, account for it with your expenses. Anything left over is settled with Finance, and the advance closes when nothing is outstanding."
        }
        actions={actions}
        slides={[
          { caption: "Example: an advance being accounted for", content: <ExampleAdvanceCard /> },
          { caption: "Example: the ways to clear a balance", content: <ExampleSettleCard /> },
        ]}
      />

      <GuideTabs
        title={isFinance ? "What Finance does here" : "What you do here"}
        subtitle={isFinance ? "Disburse, settle and follow advances for every employee." : "Your own advances, from payout to closure."}
        tabs={isFinance ? FINANCE_TABS : EMPLOYEE_TABS}
      />

      <GuideFlowChart
        title="How It Works"
        subtitle="From an approved advance to a closed one. Employee steps are in blue; Finance steps are in purple."
        stages={[
          { icon: ShieldCheck, label: "Advance approved", who: "Manager and Finance" },
          { icon: Banknote, label: "Disbursed", who: "Finance pays it out" },
          { icon: Receipt, label: "Add expenses", who: "On the linked expense report", tone: "bg-blue-600 text-white" },
          { icon: FileText, label: "Expenses approved", who: "Set against the advance" },
          {
            label: "Clear the rest",
            choices: [
              { icon: Mail, label: "Employee pays", tone: "bg-blue-600 text-white" },
              { icon: Landmark, label: "Salary deduction" },
              { icon: RotateCcw, label: "Carry forward" },
            ],
          },
        ]}
        outcomes={{
          label: "Result",
          items: [
            { icon: Check, label: "Closed at zero", tone: "bg-emerald-600 text-white" },
            { icon: Wallet, label: "Extra paid to you", tone: "bg-sky-600 text-white" },
          ],
        }}
        footnote="Spent exactly the advance? Nothing is left to clear. Spent more? The extra is paid to the employee through the expense report."
      />

      <GuideMoreList
        title="See what's more"
        items={
          isFinance
            ? [
                { icon: BookOpenText, title: "Team ledger", body: "Every advance paid out and every amount received back, with who processed it.", to: "/expense-management/ledger/team", linkLabel: "Open ledger" },
                { icon: UserCheck, title: "Approvals", body: "Advances and expense reports waiting for a decision.", to: "/expense-management/approvals", linkLabel: "Open" },
              ]
            : [
                { icon: Wallet, title: "My Advances", body: "Request, edit and follow your advances before they are paid out.", to: "/expense-management/cash-advance/my", linkLabel: "Open" },
                { icon: ReceiptText, title: "My Expenses", body: "The expense reports your advances are settled against.", to: "/expense-management/expenses/my", linkLabel: "Open" },
                { icon: BookOpenText, title: "My ledger", body: "Every amount paid to you or paid back by you, with a running balance.", to: "/expense-management/ledger/my", linkLabel: "Open ledger" },
              ]
        }
      />
    </div>
  );
}

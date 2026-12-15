import React from "react";
import {
  ArrowRight,
  Banknote,
  BookOpenText,
  CalendarDays,
  Check,
  Clock3,
  FilePlus2,
  FileText,
  HandCoins,
  Landmark,
  Plane,
  Plus,
  ReceiptText,
  Repeat,
  Send,
  ShieldCheck,
  Building2,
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
 * "How it works" view of My Advances: what a cash advance is for, the two request types, the dates, and the flow
 * from request to a closed advance, including the three ways to clear what is left. Every rule described here is
 * enforced by the request form and the backend (settle-by date after the trip, carry forward on final approval,
 * expenses set against the advance first).
 */

const EXAMPLE_STEPS = ["Request", "Approval", "Disbursed", "Settle", "Closed"];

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

// Example cards on the right of the hero. They are labelled as examples, not real data.
function ExampleAdvanceCard() {
  return (
    <div className="flex h-full flex-col gap-3 p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[10.5px] font-medium uppercase tracking-wide text-gray-400">Example advance</p>
          <p className="mt-0.5 flex items-center gap-1.5 truncate text-[15px] font-semibold text-gray-900">
            <Plane size={15} className="shrink-0 text-indigo-500" /> Client visit, Hyderabad
          </p>
          <div className="mt-1.5 flex flex-wrap gap-1.5 text-[11px] text-gray-600">
            <span className="inline-flex items-center gap-1 rounded-md bg-gray-100 px-1.5 py-0.5">
              <CalendarDays size={11} /> Trip 02 – 05 Dec 2026
            </span>
            <span className="inline-flex items-center gap-1 rounded-md bg-amber-50 px-1.5 py-0.5 text-amber-700">
              <Clock3 size={11} /> Settle by 12 Dec 2026
            </span>
          </div>
        </div>
        <span className="shrink-0 rounded-full border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[11px] font-medium text-indigo-700">Disbursed</span>
      </div>

      <dl className="grid grid-cols-3 gap-2">
        {[
          ["Requested", "10,000.00"],
          ["Approved", "10,000.00"],
          ["Received", "10,000.00"],
        ].map(([label, value]) => (
          <div key={label} className="rounded-lg border border-gray-100 px-2.5 py-2">
            <dt className="text-[10px] text-gray-400">{label}</dt>
            <dd className="text-xs font-semibold tabular-nums text-gray-800">₹{value}</dd>
          </div>
        ))}
      </dl>

      <div className="flex items-end justify-between gap-3">
        <div>
          <p className="text-[11px] text-gray-500">Outstanding · to settle with your trip's expenses</p>
          <p className="text-2xl font-semibold tabular-nums text-gray-900">₹10,000.00</p>
        </div>
      </div>

      <div className="mt-auto rounded-lg bg-slate-50 px-2 py-2">
        <ExampleJourney current={2} />
      </div>
    </div>
  );
}

// 10,000 received - 8,200 spent = 1,800 left; the 1,800 is carried forward to the next advance, nothing counted twice.
const EXAMPLE_MOVEMENTS = [
  { icon: Banknote, label: "Received from Finance", amount: "₹10,000.00", tone: "bg-indigo-50 text-indigo-600" },
  { icon: ReceiptText, label: "Adjusted against your expense report", amount: "− ₹8,200.00", tone: "bg-sky-50 text-sky-600" },
  { icon: Repeat, label: "Carried forward to your next advance", amount: "− ₹1,800.00", tone: "bg-violet-50 text-violet-600" },
];

function ExampleSettlementCard() {
  return (
    <div className="flex h-full flex-col gap-3 p-4">
      <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-700">
        <HandCoins size={13} /> Where the advance money went
      </p>
      <ul className="divide-y divide-gray-100 rounded-lg border border-gray-100">
        {EXAMPLE_MOVEMENTS.map(({ icon: Icon, label, amount, tone }) => (
          <li key={label} className="flex items-center gap-2.5 px-2.5 py-2">
            <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md ${tone}`}>
              <Icon size={13} aria-hidden="true" />
            </span>
            <span className="min-w-0 flex-1 truncate text-xs font-medium text-gray-800">{label}</span>
            <span className="shrink-0 text-right text-xs tabular-nums text-gray-700">{amount}</span>
          </li>
        ))}
      </ul>
      <div className="flex items-end justify-between gap-3">
        <div>
          <p className="text-[11px] text-gray-500">Remaining on this advance</p>
          <p className="text-2xl font-semibold tabular-nums text-gray-900">₹0.00</p>
        </div>
        <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
          <Check size={12} /> Fully settled
        </span>
      </div>
      <p className="mt-auto rounded-md bg-slate-50 px-2.5 py-2 text-[11px] leading-snug text-gray-600">
        Hover the i icon on any advance in My advances to see this breakdown for real.
      </p>
    </div>
  );
}

export default function MyAdvancesGuide({ onRequestAdvance }) {
  const requestAction = { label: "Request Advance", icon: Plus, onClick: onRequestAdvance };

  return (
    <div className="space-y-4" data-my-advances-guide>
      <GuideHero
        icon={HandCoins}
        title="Get started with Cash Advances"
        description="Need money before a business trip? Request a cash advance. Once it is approved, Finance pays it to you. After the trip, your expense report is set against the advance, and any balance left is cleared."
        actions={[requestAction, { label: "My Expenses", icon: ReceiptText, to: "/expense-management/expenses/my", variant: "outline" }]}
        slides={[
          { caption: "Example: a cash advance", content: <ExampleAdvanceCard /> },
          { caption: "Example: how an advance is settled", content: <ExampleSettlementCard /> },
        ]}
      />

      <GuideTabs
        title="Requesting and settling an advance"
        subtitle="What you fill in, and what happens to the money after the trip."
        tabs={[
          {
            key: "type",
            icon: FilePlus2,
            label: "Choose the type",
            heading: "Choose the type of advance",
            body: "Complete New Cash Advance is paid fully as new cash. Cash Advance + Carry Forward is for when a balance from an earlier advance is waiting to be used.",
            points: [
              "With carry forward, enter the total you need for the trip. The carried-forward balance is taken off and only the rest is paid as new cash.",
              "If the carried-forward balance already covers the total, no new advance is needed.",
              "Any amount above zero, with up to 2 decimals.",
            ],
            visual: <OrbitVisual icon={FilePlus2} around={[{ icon: Banknote, tone: "text-indigo-600" }, { icon: Repeat, tone: "text-violet-600" }, { icon: Wallet, tone: "text-sky-600" }]} />,
            action: requestAction,
          },
          {
            key: "dates",
            icon: CalendarDays,
            label: "Set the dates",
            heading: "Trip, needed-by and settle-by dates",
            body: "Give the trip dates, the date you need the money by, and the date you expect to settle the advance.",
            points: [
              "The settle-by date must be after the trip ends, and within 30 days of it.",
              "After the settle-by date an unsettled advance is marked overdue.",
            ],
            visual: <OrbitVisual icon={CalendarDays} around={[{ icon: Plane, tone: "text-indigo-600" }, { icon: Clock3, tone: "text-amber-500" }, { icon: Check, tone: "text-emerald-600" }]} />,
          },
          {
            key: "submit",
            icon: Send,
            label: "Save or submit",
            heading: "Save a draft, then submit",
            body: "Save the request as a draft to finish later, or submit it for approval. A draft can be edited or deleted from My advances.",
            points: ["If your approver defers the request, it comes back to you to send again."],
            visual: <OrbitVisual icon={Send} around={[{ icon: FileText }, { icon: UserCheck, tone: "text-indigo-600" }, { icon: Undo2, tone: "text-orange-500" }]} />,
          },
          {
            key: "settle",
            icon: ReceiptText,
            label: "Settle with expenses",
            heading: "Settle with the trip's expense report",
            body: "After the trip, create the expense report for it. When the report is approved, its expenses are set against the advance first, so that part is not paid to you again.",
            points: ["If you spent more than the advance, the extra is paid to you.", "Expenses still in approval are held against the advance until they are decided."],
            visual: <OrbitVisual icon={ReceiptText} around={[{ icon: HandCoins, tone: "text-sky-600" }, { icon: ShieldCheck, tone: "text-emerald-600" }, { icon: Landmark }]} />,
          },
          {
            key: "balance",
            icon: Wallet,
            label: "Clear what's left",
            heading: "Clear a balance you didn't spend",
            body: "If some of the advance is left after your expenses, it is cleared in one of three ways.",
            points: [
              "Repay it: your payment by cash, bank transfer or UPI is recorded against the payment request.",
              "Salary deduction: Finance recovers it from your salary in a payroll month they choose.",
              "Carry forward: it moves to your next advance, and is added when that advance gets final approval.",
            ],
            visual: <OrbitVisual icon={Wallet} around={[{ icon: Banknote, tone: "text-emerald-600" }, { icon: Landmark }, { icon: Repeat, tone: "text-violet-600" }]} />,
          },
        ]}
      />

      <GuideFlowChart
        title="How It Works"
        subtitle="From a request to a closed advance. Your steps are in blue; the rest happens for you."
        stages={[
          { icon: FilePlus2, label: "Request an advance", who: "Type, amount and trip dates", tone: "bg-blue-600 text-white" },
          { icon: UserCheck, label: "Reporting manager", who: "Approves first" },
          { icon: Building2, label: "Cost center owner", who: "Owner of the cost center", skippable: true },
          { icon: Banknote, label: "Finance approves and pays", who: "Final approval, then the money is paid to you" },
          { icon: Plane, label: "Go on the trip", who: "Keep every receipt", tone: "bg-blue-600 text-white" },
          { icon: ReceiptText, label: "Submit the expense report", who: "Before the settle-by date", tone: "bg-blue-600 text-white" },
          { icon: HandCoins, label: "Set against the advance", who: "When the report is approved" },
        ]}
        outcomes={{
          label: "Result",
          items: [
            { icon: Check, label: "Fully used, closed", tone: "bg-emerald-600 text-white" },
            { icon: Wallet, label: "Balance repaid, deducted or carried forward", tone: "bg-sky-600 text-white" },
            { icon: Landmark, label: "Spent more: extra paid to you", tone: "bg-indigo-600 text-white" },
          ],
        }}
        skips={{
          items: [
            { step: "Cost center owner", when: "No owner is set on the cost center." },
            { step: "Cost center owner", when: "The owner is you." },
            { step: "Cost center owner", when: "The owner is your reporting manager." },
            { step: "Cost center owner", when: "The owner is the person who approved the manager step (for example, your manager's delegate)." },
          ],
          note: "The request then goes straight to Finance. Finance approval is never skipped.",
        }}
        loop={{
          icon: Undo2,
          label: "Deferred back to you",
          body: "Your approver can defer the request instead of deciding it. It comes back to you: change it if needed and send it again. A rejected request is closed and nothing is paid.",
          tags: ["Deferred"],
        }}
      />

      <GuideMoreList
        title="See what's more"
        items={[
          { icon: ReceiptText, title: "My Expenses", body: "Create the trip's expense report there. A report settled against an advance shows where the advance money went.", to: "/expense-management/expenses/my", linkLabel: "Open" },
          { icon: HandCoins, title: "Settlement", body: "Every advance that still has money to settle, with its settle-by date.", to: "/expense-management/cash-advance/settlement", linkLabel: "Open" },
          { icon: BookOpenText, title: "My ledger", body: "Every amount received, adjusted, repaid or carried forward, in one running statement.", to: "/expense-management/ledger/my", linkLabel: "Open ledger" },
          { icon: ArrowRight, title: "Request an advance", body: "Start a new request for your next trip.", to: "/expense-management/cash-advance/request", linkLabel: "Request" },
        ]}
      />
    </div>
  );
}

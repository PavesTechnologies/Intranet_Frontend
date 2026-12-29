import React from "react";
import {
  ArrowRight,
  Ban,
  BellRing,
  CalendarDays,
  Check,
  Clock3,
  CreditCard,
  FilePlus2,
  Gauge,
  HandCoins,
  Lock,
  Plane,
  Plus,
  ReceiptText,
  ShieldCheck,
  Undo2,
  UserCheck,
  UserMinus,
  Users,
} from "lucide-react";
import {
  GuideFlowChart,
  GuideHero,
  GuideMoreList,
  GuideTabs,
  OrbitVisual,
} from "@/pages/expense-management/components/page-guide/GuideSections";

/**
 * "How it works" view of Corporate Cards: what a company card is, how an employee asks for one, who approves it, how
 * Finance issues it, how it is used on the trip's expenses and how it comes back. The rules described here are the ones
 * the backend enforces (manager approval before Finance, a card only on the trip it was issued for and on the dates it
 * was held, spend over the limit shown but never blocked, card spend never reimbursed, return reminders every morning).
 */

const EXAMPLE_STEPS = ["Request", "Manager", "Finance issues", "Use it", "Returned"];

function ExampleJourney({ current }) {
  return (
    <ol className="flex items-center" aria-label="Card request progress">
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
function ExampleCardIssued() {
  return (
    <div className="flex h-full flex-col gap-3 p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[10.5px] font-medium uppercase tracking-wide text-gray-400">Example card</p>
          <p className="mt-0.5 flex items-center gap-1.5 truncate text-[15px] font-semibold text-gray-900">
            <CreditCard size={15} className="shrink-0 text-indigo-500" /> Travel pool card
          </p>
          <p className="font-mono text-xs text-gray-500">ICICI Bank · MASTERCARD · •••• 7702</p>
          <div className="mt-1.5 flex flex-wrap gap-1.5 text-[11px] text-gray-600">
            <span className="inline-flex items-center gap-1 rounded-md bg-gray-100 px-1.5 py-0.5">
              <Plane size={11} /> Trip 12 – 14 Dec 2026
            </span>
            <span className="inline-flex items-center gap-1 rounded-md bg-amber-50 px-1.5 py-0.5 text-amber-700">
              <Clock3 size={11} /> Return by 14 Dec 2026
            </span>
          </div>
        </div>
        <span className="shrink-0 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">With you</span>
      </div>

      <div>
        <div className="flex items-center justify-between text-[11px] text-gray-500">
          <span>Spending limit</span>
          <span className="tabular-nums">₹6,200 used · ₹3,800 left</span>
        </div>
        <div className="mt-1 h-2 overflow-hidden rounded-full bg-gray-100" role="presentation">
          <div className="h-full w-[62%] rounded-full bg-indigo-500" />
        </div>
        <p className="mt-1 text-right text-[11px] tabular-nums text-gray-400">Limit ₹10,000.00</p>
      </div>

      <div className="mt-auto rounded-lg bg-slate-50 px-2 py-2">
        <ExampleJourney current={3} />
      </div>
    </div>
  );
}

function ExampleCardExpense() {
  return (
    <div className="flex h-full flex-col gap-3 p-4">
      <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-700">
        <ReceiptText size={13} /> How a card expense looks on your report
      </p>
      <ul className="divide-y divide-gray-100 rounded-lg border border-gray-100">
        {[
          ["Hotel · 2 nights", "How did you pay? Company card •••• 7702", "₹4,800.00", "bg-indigo-50 text-indigo-600", CreditCard],
          ["Meals · Client lunch", "How did you pay? Company card •••• 7702", "₹1,400.00", "bg-indigo-50 text-indigo-600", CreditCard],
          ["Taxi · Airport", "How did you pay? Cash", "₹500.00", "bg-gray-100 text-gray-500", HandCoins],
        ].map(([label, how, amount, tone, Icon]) => (
          <li key={label} className="flex items-center gap-2.5 px-2.5 py-2">
            <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md ${tone}`}>
              <Icon size={13} aria-hidden="true" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-xs font-medium text-gray-800">{label}</span>
              <span className="block truncate text-[10.5px] text-gray-500">{how}</span>
            </span>
            <span className="shrink-0 text-right text-xs tabular-nums text-gray-700">{amount}</span>
          </li>
        ))}
      </ul>
      <dl className="grid grid-cols-2 gap-2">
        <div className="rounded-lg border border-gray-100 px-2.5 py-2">
          <dt className="text-[10px] text-gray-400">Total of the report</dt>
          <dd className="text-xs font-semibold tabular-nums text-gray-800">₹6,700.00</dd>
        </div>
        <div className="rounded-lg border border-emerald-100 bg-emerald-50/50 px-2.5 py-2">
          <dt className="text-[10px] text-emerald-700">Reimbursed to you</dt>
          <dd className="text-xs font-semibold tabular-nums text-emerald-800">₹500.00</dd>
        </div>
      </dl>
      <p className="mt-auto rounded-md bg-slate-50 px-2.5 py-2 text-[11px] leading-snug text-gray-600">
        The company already paid the card lines, so only the lines you paid yourself are reimbursed.
      </p>
    </div>
  );
}

export default function CorporateCardsGuide({ onRequestCard }) {
  const requestAction = onRequestCard
    ? { label: "Request a card", icon: Plus, onClick: onRequestCard }
    : { label: "Request a card", icon: Plus, to: "/expense-management/corporate-cards/request" };

  return (
    <div className="space-y-4" data-corporate-cards-guide>
      <GuideHero
        icon={CreditCard}
        title="Get started with Corporate Cards"
        description="Going on a business trip? Ask for a company card. Your manager approves the request, then Finance gives you a card for the trip. Pay trip expenses with it, add them to your expense report, and hand the card back when you return."
        actions={[requestAction, { label: "My Expenses", icon: ReceiptText, to: "/expense-management/expenses/my", variant: "outline" }]}
        slides={[
          { caption: "Example: a card issued for a trip", content: <ExampleCardIssued /> },
          { caption: "Example: a card expense on a report", content: <ExampleCardExpense /> },
        ]}
      />

      <GuideTabs
        title="Using a company card, step by step"
        subtitle="What you do, and what the manager and Finance do in between."
        tabs={[
          {
            key: "request",
            icon: FilePlus2,
            label: "Ask for a card",
            heading: "Ask for a card before the trip",
            body: "Click Request a card. The card request has its own form and number (CCR-...): trip dates, purpose, the amount you need on the card, when you need it and when you will settle. It is separate from cash advances.",
            points: [
              "Ask before the trip. A card is never requested from a cash advance or an expense report.",
              "Say how much you expect to spend on the card. Once approved it is the card's limit; spend above it is recovered when the card comes back.",
              "Your requests, and where each one stands, are listed under My card requests. You can withdraw one while it is waiting for approval.",
            ],
            visual: <OrbitVisual icon={FilePlus2} around={[{ icon: Plane, tone: "text-indigo-600" }, { icon: CalendarDays, tone: "text-amber-500" }, { icon: CreditCard, tone: "text-sky-600" }]} />,
            action: requestAction,
          },
          {
            key: "approve",
            icon: UserCheck,
            label: "Manager and Finance",
            heading: "Your manager approves, then Finance issues",
            body: "The request goes to your reporting manager first. Once they approve it, it reaches Finance, who choose a card and hand it to you.",
            points: [
              "If your manager rejects it, you see the reason and can ask again.",
              "If you have no reporting manager on record, the request goes straight to Finance.",
              "Finance sets the dates, the day the card is due back and the spending limit, and may change the limit later. You are told why.",
            ],
            visual: <OrbitVisual icon={UserCheck} around={[{ icon: Users, tone: "text-indigo-600" }, { icon: ShieldCheck, tone: "text-emerald-600" }, { icon: Undo2, tone: "text-orange-500" }]} />,
          },
          {
            key: "spend",
            icon: CreditCard,
            label: "Pay and report",
            heading: "Pay with the card, then add the expense",
            body: "When you add the expense to your report, choose How did you pay? → Company card → the card. A company card line is not added to your reimbursement.",
            points: [
              "The card must have been issued to you on the expense date.",
              "A card issued for a trip can only be used on that trip's expense report.",
              "A blocked or closed card can't be chosen on a new expense.",
              "Spending over the limit is never blocked. Your manager and Finance see the card flagged as over its limit.",
            ],
            visual: <OrbitVisual icon={CreditCard} around={[{ icon: ReceiptText, tone: "text-sky-600" }, { icon: Gauge, tone: "text-amber-500" }, { icon: Lock, tone: "text-emerald-600" }]} />,
          },
          {
            key: "return",
            icon: UserMinus,
            label: "Hand it back",
            heading: "Return the card to Finance",
            body: "When the trip is over, give the card back to Finance and click I've returned the card. Finance checks they have it and records the return.",
            points: [
              "Until Finance confirms, the card stays issued to you.",
              "Every morning you are reminded about a card due back today or tomorrow, and about one that is overdue. Finance gets a summary of the overdue ones.",
              "A card kept by one employee for good (an individual card) has no return date.",
              "Returned cards stay listed under Returned, so the history is kept.",
            ],
            visual: <OrbitVisual icon={UserMinus} around={[{ icon: BellRing, tone: "text-amber-500" }, { icon: Check, tone: "text-emerald-600" }, { icon: CalendarDays, tone: "text-indigo-600" }]} />,
          },
          {
            key: "finance",
            icon: ShieldCheck,
            label: "For Finance",
            heading: "Onboarding, issuing and returns (Finance and Admin)",
            body: "Finance and Admin add the cards, issue them to cardholders and record their return. Only the last 4 digits of a card are ever stored.",
            points: [
              "Card requests lists what managers have approved. Open one to issue a card for the trip's dates.",
              "A card can be hotlisted at once if it is lost, and reactivated later. Cancelling a card is final and stays with Admin and Finance.",
              "A card can't be unassigned before the date of its last expense. Each hand-over adds a row, so the history shows who held the card on any date.",
            ],
            visual: <OrbitVisual icon={ShieldCheck} around={[{ icon: Plus, tone: "text-indigo-600" }, { icon: Ban, tone: "text-rose-500" }, { icon: UserMinus }]} />,
          },
        ]}
      />

      <GuideFlowChart
        title="How It Works"
        subtitle="From a request to a returned card. Your steps are in blue; the rest happens for you."
        stages={[
          { icon: FilePlus2, label: "Request a card", who: "Trip dates, purpose and the amount you need", tone: "bg-blue-600 text-white" },
          { icon: UserCheck, label: "Reporting manager", who: "Approves or rejects", skippable: true },
          { icon: ShieldCheck, label: "Finance issues the card", who: "Picks the card, dates, return date and limit" },
          { icon: Plane, label: "Go on the trip", who: "Pay with the company card", tone: "bg-blue-600 text-white" },
          { icon: ReceiptText, label: "Add the expenses", who: "How did you pay? → Company card", tone: "bg-blue-600 text-white" },
          { icon: UserMinus, label: "Hand the card back", who: "Tell Finance you returned it", tone: "bg-blue-600 text-white" },
          { icon: Check, label: "Finance records the return", who: "The card is free for the next trip" },
        ]}
        outcomes={{
          label: "Result",
          items: [
            { icon: Check, label: "Returned on time, history kept", tone: "bg-emerald-600 text-white" },
            { icon: BellRing, label: "Overdue: daily reminders", tone: "bg-amber-500 text-white" },
            { icon: Ban, label: "Hotlisted: can't be newly used", tone: "bg-rose-600 text-white" },
          ],
        }}
        skips={{
          items: [{ step: "Reporting manager", when: "You have no reporting manager on record." }],
          note: "The request then goes straight to Finance. Finance always issues the card.",
        }}
        loop={{
          icon: Undo2,
          label: "Rejected by your manager",
          body: "If your manager rejects the request, you see their reason. The request does not go to Finance. Change what is needed and ask again.",
          tags: ["Rejected", "Ask again"],
        }}
        footnote="Card spend is paid by the company and is never added to your reimbursement."
      />

      <GuideMoreList
        title="See what's more"
        items={[
          { icon: ReceiptText, title: "My Expenses", body: "Add the card expenses to the trip's report. Choose Company card under How did you pay?", to: "/expense-management/expenses/my", linkLabel: "Open" },
          { icon: HandCoins, title: "My card requests", body: "Each card request with its limit, spend, overspend and what is still to recover.", to: "/expense-management/corporate-cards?myTab=requests", linkLabel: "Open" },
          { icon: UserCheck, title: "My Approvals", body: "Managers decide their team's card requests here.", to: "/expense-management/approvals", linkLabel: "Open" },
          { icon: ArrowRight, title: "Request a card", body: "Start a request for your next trip.", to: "/expense-management/corporate-cards/request", linkLabel: "Request" },
        ]}
      />
    </div>
  );
}

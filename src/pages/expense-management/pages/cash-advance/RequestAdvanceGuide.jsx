import React from "react";
import {
  AlertCircle,
  Building2,
  CalendarDays,
  Check,
  ClipboardList,
  Coins,
  CreditCard,
  FilePlus2,
  FileText,
  HandCoins,
  Paperclip,
  ReceiptText,
  Repeat,
  Save,
  Send,
  Sigma,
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
 * "How it works" view of the Request Cash Advance form: what each part of the form asks for and the checks it runs
 * before anything is sent. What happens to the advance after it is submitted is explained on My Advances, so it is
 * only linked here. Every rule below is enforced by RequestAdvancePage and the backend.
 */

// Example cards on the right of the hero. They are labelled as examples, not real data.
function ExampleRequestCard() {
  const rows = [
    ["Type", "Complete New Cash Advance"],
    ["Title", "Client visit, Hyderabad"],
    ["Cost center", "Delivery"],
    ["Trip", "02 – 05 Dec 2026"],
    ["Needed by", "30 Nov 2026"],
    ["Settle by", "12 Dec 2026"],
  ];
  return (
    <div className="flex h-full flex-col gap-3 p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[10.5px] font-medium uppercase tracking-wide text-gray-400">Example request</p>
          <p className="mt-0.5 flex items-center gap-1.5 text-[15px] font-semibold text-gray-900">
            <ClipboardList size={15} className="shrink-0 text-indigo-500" /> Ready to submit
          </p>
        </div>
        <span className="shrink-0 rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-600">Draft</span>
      </div>
      <dl className="grid grid-cols-2 gap-2">
        {rows.map(([label, value]) => (
          <div key={label} className="min-w-0 rounded-md border border-gray-100 px-2 py-1">
            <dt className="text-[10px] text-gray-400">{label}</dt>
            <dd className="flex items-center gap-1 truncate text-xs font-medium text-gray-800">
              <Check size={11} className="shrink-0 text-emerald-500" /> {value}
            </dd>
          </div>
        ))}
      </dl>
      <div className="flex items-end justify-between gap-3">
        <div>
          <p className="text-[11px] text-gray-500">Amount required</p>
          <p className="text-2xl font-semibold tabular-nums text-gray-900">₹10,000.00</p>
        </div>
        <span className="inline-flex items-center gap-1 rounded-full border border-gray-200 bg-white px-2 py-0.5 text-[11px] font-medium text-gray-600">
          <Paperclip size={12} /> 1 document
        </span>
      </div>
      <p className="mt-auto rounded-md bg-slate-50 px-2.5 py-2 text-[11px] leading-snug text-gray-600">
        The settle-by date is after the trip ends, as the form requires.
      </p>
    </div>
  );
}

// 3,000 total − 1,200 carried forward = 1,800 new cash, the same three lines the form shows.
function ExampleCarryForwardCard() {
  return (
    <div className="flex h-full flex-col gap-3 p-4">
      <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-violet-700">
        <Repeat size={13} /> Cash Advance + Carry Forward
      </p>
      <p className="text-xs leading-relaxed text-gray-600">
        You need <b className="text-gray-900">₹3,000</b> for the trip and have <b className="text-gray-900">₹1,200</b> carried forward from an earlier
        advance. Enter the total; the form works out the rest.
      </p>
      <dl className="space-y-1.5 rounded-lg border border-violet-100 bg-violet-50/40 px-3 py-2.5 text-xs">
        <div className="flex justify-between gap-3">
          <dt className="text-gray-600">Total amount needed</dt>
          <dd className="tabular-nums text-gray-900">₹3,000.00</dd>
        </div>
        <div className="flex justify-between gap-3">
          <dt className="text-gray-600">− Carry forward applied</dt>
          <dd className="tabular-nums text-gray-900">₹1,200.00</dd>
        </div>
        <div className="flex justify-between gap-3 border-t border-violet-100 pt-1.5">
          <dt className="font-semibold text-gray-900">New cash to be paid to you</dt>
          <dd className="font-semibold tabular-nums text-gray-900">₹1,800.00</dd>
        </div>
      </dl>
      <p className="mt-auto rounded-md bg-amber-50 px-2.5 py-2 text-[11px] leading-snug text-amber-800">
        A total at or below ₹1,200 is refused: the carried-forward balance already covers it.
      </p>
    </div>
  );
}

export default function RequestAdvanceGuide({ onStart }) {
  const startAction = { label: "Start the request", icon: FilePlus2, onClick: onStart };

  return (
    <div className="space-y-4" data-request-advance-guide>
      <GuideHero
        icon={FilePlus2}
        title="Request a Cash Advance"
        description="Fill in what the money is for, how much you need and when, then submit it for approval. The form checks every rule as you go and shows the final figures before anything is sent."
        actions={[startAction, { label: "My Advances", icon: HandCoins, to: "/expense-management/cash-advance/my", variant: "outline" }]}
        slides={[
          { caption: "Example: a request ready to submit", content: <ExampleRequestCard /> },
          { caption: "Example: entering the total with carry forward", content: <ExampleCarryForwardCard /> },
        ]}
      />

      <GuideTabs
        title="Filling in the form"
        subtitle="Fields marked required must be filled before you can submit."
        tabs={[
          {
            key: "type",
            icon: Repeat,
            label: "Request type",
            heading: "Choose the request type",
            body: "Complete New Cash Advance is paid fully as new cash. Cash Advance + Carry Forward uses a balance carried forward from an earlier advance first.",
            points: [
              "Carry forward can be chosen only when you have a balance waiting to be used.",
              "A balance already used in another request that is waiting for approval can't be used again here.",
            ],
            visual: <OrbitVisual icon={Repeat} around={[{ icon: Coins, tone: "text-amber-500" }, { icon: Wallet, tone: "text-violet-600" }, { icon: HandCoins, tone: "text-sky-600" }]} />,
            action: startAction,
          },
          {
            key: "amount",
            icon: Coins,
            label: "Amount and currency",
            heading: "How much you need",
            body: "Enter any amount above zero, with up to 2 decimals, and pick the currency.",
            points: [
              "With carry forward, enter the total for the trip. A breakdown under the field shows the carry forward taken off and the new cash paid to you.",
              "The carried-forward balance and the request must be in the same currency.",
            ],
            visual: <OrbitVisual icon={Sigma} around={[{ icon: Coins, tone: "text-amber-500" }, { icon: Repeat, tone: "text-violet-600" }, { icon: Check, tone: "text-emerald-600" }]} />,
          },
          {
            key: "purpose",
            icon: FileText,
            label: "Purpose",
            heading: "What the money is for",
            body: "Give a title, the cost center that pays for it, and a business justification your approver can read.",
            points: ["Additional notes are optional."],
            visual: <OrbitVisual icon={FileText} around={[{ icon: Building2 }, { icon: ClipboardList, tone: "text-indigo-600" }]} />,
          },
          {
            key: "dates",
            icon: CalendarDays,
            label: "Dates",
            heading: "When you need it and when you'll settle",
            body: "Add the expected trip dates, the date you need the money by, and the date you expect to settle it.",
            points: [
              "The settle-by date must be after the trip ends, and no more than 30 days later.",
              "The trip end date can't be before its start date.",
            ],
            visual: <OrbitVisual icon={CalendarDays} around={[{ icon: Check, tone: "text-emerald-600" }, { icon: AlertCircle, tone: "text-amber-500" }]} />,
          },
          {
            key: "docs",
            icon: Paperclip,
            label: "Documents",
            heading: "Supporting documents",
            body: "Attach anything that supports the request, such as an itinerary or an invitation.",
            points: [
              "Up to 5 files, 5 MB each: PDF, JPG, PNG or DOCX.",
              "Need a company card instead of cash? Cards are not part of a cash advance: request one under Corporate Cards > Request a Card. Card spend is tracked against the card budget, not this advance.",
            ],
            visual: <OrbitVisual icon={Paperclip} around={[{ icon: FileText }, { icon: CreditCard, tone: "text-indigo-600" }, { icon: ReceiptText, tone: "text-blue-600" }]} />,
          },
        ]}
      />

      <GuideFlowChart
        title="How It Works"
        subtitle="From an empty form to a request waiting for approval. Every step here is yours."
        stages={[
          { icon: Repeat, label: "Choose the type", who: "New cash, or with carry forward", tone: "bg-blue-600 text-white" },
          { icon: FileText, label: "Describe it", who: "Title, cost center, purpose", tone: "bg-blue-600 text-white" },
          { icon: Coins, label: "Enter the amount", who: "The total, with carry forward", tone: "bg-blue-600 text-white" },
          { icon: CalendarDays, label: "Set the dates", who: "Settle-by after the trip", tone: "bg-blue-600 text-white" },
          { icon: Sigma, label: "Check the figures", who: "Shown before you confirm", tone: "bg-blue-600 text-white" },
        ]}
        outcomes={{
          label: "Result",
          items: [
            { icon: Send, label: "Submitted for approval", tone: "bg-emerald-600 text-white" },
            { icon: Save, label: "Saved as a draft", tone: "bg-slate-600 text-white" },
          ],
        }}
        loop={{
          icon: AlertCircle,
          label: "Something needs fixing",
          body: "If a field is missing or a rule isn't met, the form shows why beside the field and nothing is sent. Fix it and submit again.",
        }}
        footnote="Discard leaves without sending anything; a saved draft and its documents are discarded too."
      />

      <GuideMoreList
        title="See what's more"
        items={[
          { icon: HandCoins, title: "My Advances", body: "Follow the request after you submit it: approval, payment, and settling it after the trip.", to: "/expense-management/cash-advance/my?view=data", linkLabel: "Open" },
          { icon: Wallet, title: "Settlement", body: "Advances that still have money to settle, with their settle-by dates.", to: "/expense-management/cash-advance/settlement", linkLabel: "Open" },
          { icon: ReceiptText, title: "My Expenses", body: "After the trip, the expense report is what settles the advance.", to: "/expense-management/expenses/my", linkLabel: "Open" },
        ]}
      />
    </div>
  );
}

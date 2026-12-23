import React from "react";
import {
  ArrowRight,
  BookOpenText,
  Briefcase,
  Building2,
  CalendarDays,
  Car,
  Check,
  CheckCircle2,
  Hotel,
  Plane,
  UtensilsCrossed,
  Coins,
  CreditCard,
  FilePlus2,
  FileText,
  FolderOpen,
  Globe,
  HandCoins,
  Keyboard,
  Landmark,
  Paperclip,
  Plus,
  ReceiptText,
  ScanLine,
  Send,
  ShieldCheck,
  Sparkles,
  Split,
  Undo2,
  UserCheck,
} from "lucide-react";
import {
  GuideFlowChart,
  GuideHero,
  GuideMoreList,
  GuideTabs,
  OrbitVisual,
} from "@/pages/expense-management/components/page-guide/GuideSections";
import { DEFAULT_SUBMISSION_DEADLINE_DAYS } from "@/pages/expense-management/components/expense-reports/submissionDeadline";

/**
 * "How it works" view of My Expenses: what the page is for, the ways to add an expense, the flow of a report from
 * draft to payment, what every card, column and status on the data view means, and the related pages.
 * Everything here describes rules the app enforces (see the comments by each rule for where).
 */

// The stages of a report, as the report detail page shows them. The example sits on "Approval".
const EXAMPLE_STEPS = ["Draft", "Approval", "Finance check", "Payment", "Done"];

function ExampleJourney({ current }) {
  return (
    <ol className="flex items-center" aria-label="Report progress">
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

// The four example expenses add up to the example total (6,200 + 4,800 + 950 + 500 = 12,450).
const EXAMPLE_LINES = [
  { icon: Plane, label: "Flight", note: "Bengaluru to Hyderabad", amount: "6,200.00", tone: "bg-sky-50 text-sky-600" },
  { icon: Hotel, label: "Hotel", note: "3 nights", amount: "4,800.00", tone: "bg-violet-50 text-violet-600" },
  { icon: UtensilsCrossed, label: "Meals", note: "Client lunch", amount: "950.00", tone: "bg-amber-50 text-amber-600" },
  { icon: Car, label: "Taxi", note: "Airport transfers", amount: "500.00", tone: "bg-emerald-50 text-emerald-600" },
];

// Example cards on the right of the hero. They are labelled as examples, not real data.
function ExampleReportCard() {
  return (
    <div className="flex h-full flex-col gap-3 p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[10.5px] font-medium uppercase tracking-wide text-gray-400">Example report</p>
          <p className="mt-0.5 flex items-center gap-1.5 truncate text-[15px] font-semibold text-gray-900">
            <Briefcase size={15} className="shrink-0 text-indigo-500" /> Client visit, Hyderabad
          </p>
          <div className="mt-1.5 flex flex-wrap gap-1.5 text-[11px] text-gray-600">
            <span className="inline-flex items-center gap-1 rounded-md bg-gray-100 px-1.5 py-0.5">
              <CalendarDays size={11} /> 02 – 05 Dec 2026
            </span>
            <span className="inline-flex items-center gap-1 rounded-md bg-gray-100 px-1.5 py-0.5">
              <Building2 size={11} /> Delivery
            </span>
            <span className="rounded-md bg-gray-100 px-1.5 py-0.5">INR</span>
          </div>
        </div>
        <span className="shrink-0 rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-700">Pending approval</span>
      </div>

      <ul className="divide-y divide-gray-100 rounded-lg border border-gray-100">
        {EXAMPLE_LINES.map(({ icon: Icon, label, note, amount, tone }) => (
          <li key={label} className="flex items-center gap-2.5 px-2.5 py-1.5">
            <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md ${tone}`}>
              <Icon size={13} aria-hidden="true" />
            </span>
            <span className="min-w-0 flex-1 truncate text-xs">
              <span className="font-medium text-gray-800">{label}</span>
              <span className="text-gray-400"> · {note}</span>
            </span>
            <Paperclip size={11} className="shrink-0 text-gray-300" aria-label="Receipt attached" />
            <span className="w-16 shrink-0 text-right text-xs tabular-nums text-gray-700">{amount}</span>
          </li>
        ))}
      </ul>

      <div className="flex items-end justify-between gap-3">
        <div>
          <p className="text-[11px] text-gray-500">Total · 4 expenses, all with receipts</p>
          <p className="text-2xl font-semibold tabular-nums text-gray-900">₹12,450.00</p>
        </div>
        <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
          <ShieldCheck size={12} /> Within policy
        </span>
      </div>

      <div className="mt-auto rounded-lg bg-slate-50 px-2 py-2">
        <ExampleJourney current={1} />
      </div>
    </div>
  );
}

const SCANNED_FIELDS = [
  ["Merchant", "Paradise Restaurant"],
  ["Date", "03 Dec 2026"],
  ["Category", "Meals"],
  ["Tax", "₹45.24"],
];

function ExampleScannedExpenseCard() {
  return (
    <div className="flex h-full flex-col gap-4 p-4 sm:flex-row sm:items-stretch">
      <div className="flex shrink-0 items-center justify-center rounded-lg bg-slate-50 p-4 sm:w-40">
        <div className="relative w-28 rounded-lg bg-white p-2.5 shadow-sm ring-1 ring-gray-100">
          <p className="text-center text-[10px] font-semibold tracking-wide text-gray-500">RECEIPT</p>
          <div className="mt-2 space-y-1.5" aria-hidden="true">
            <span className="block h-1.5 w-20 rounded bg-gray-200" />
            <span className="block h-1.5 w-14 rounded bg-gray-200" />
            <span className="block h-1.5 w-16 rounded bg-gray-200" />
            <span className="block h-1.5 w-10 rounded bg-gray-200" />
          </div>
          <div className="mt-2 flex justify-between border-t border-dashed border-gray-200 pt-1.5 text-[9px] font-semibold text-gray-600">
            <span>TOTAL</span>
            <span>950.00</span>
          </div>
          <span className="absolute inset-x-1.5 top-[45%] h-0.5 rounded bg-blue-500/80 shadow-[0_0_8px_rgba(59,130,246,0.8)]" aria-hidden="true" />
          <span className="absolute -right-2 -top-2 flex h-6 w-6 items-center justify-center rounded-full bg-blue-600 text-white shadow">
            <ScanLine size={12} />
          </span>
        </div>
      </div>

      <div className="flex min-w-0 flex-1 flex-col gap-2.5">
        <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-700">
          <Sparkles size={13} /> Read from the receipt · check and confirm
        </p>
        <dl className="grid grid-cols-2 gap-2">
          {SCANNED_FIELDS.map(([label, value]) => (
            <div key={label} className="min-w-0 rounded-md border border-gray-100 px-2 py-1">
              <dt className="text-[10px] text-gray-400">{label}</dt>
              <dd className="flex items-center gap-1 truncate text-xs font-medium text-gray-800">
                <CheckCircle2 size={11} className="shrink-0 text-emerald-500" /> {value}
              </dd>
            </div>
          ))}
        </dl>
        <div className="flex items-end justify-between gap-3">
          <div>
            <p className="text-[11px] text-gray-500">Amount claimed</p>
            <p className="text-2xl font-semibold tabular-nums text-gray-900">₹950.00</p>
          </div>
          <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
            <CheckCircle2 size={12} /> Matches receipt total
          </span>
        </div>
        <p className="mt-auto rounded-md bg-amber-50 px-2 py-1.5 text-[11px] leading-snug text-amber-800">
          Claiming more than the receipt total needs a reason. A receipt already claimed on another expense is flagged.
        </p>
      </div>
    </div>
  );
}

export default function MyExpensesGuide({ canManage, onCreateReport }) {
  const deadlineDays = DEFAULT_SUBMISSION_DEADLINE_DAYS;
  const createAction = {
    label: "Create Expense Report",
    icon: Plus,
    onClick: onCreateReport,
    disabled: !canManage,
    title: canManage ? undefined : "Only employees can create their own expense reports.",
  };

  return (
    <div className="space-y-4" data-my-expenses-guide>
      <GuideHero
        icon={ReceiptText}
        title="Get started with Expenses"
        description="Create one expense report for each trip or client meeting, add every expense with its receipt, and submit it for approval. Receipts can be scanned so the details fill in automatically. This page then shows where each report is, from draft to the money reaching you."
        actions={[
          createAction,
          { label: "Supplementary claim", icon: FilePlus2, to: "/expense-management/expenses/supplementary", variant: "outline" },
        ]}
        slides={[
          { caption: "Example: an expense report", content: <ExampleReportCard /> },
          { caption: "Example: an expense read from a scanned receipt", content: <ExampleScannedExpenseCard /> },
        ]}
      />

      <GuideTabs
        title="Ways to add your expenses"
        subtitle="Open a report, then use Add Line Item. Every expense is checked against policy as you fill it in."
        tabs={[
          {
            key: "scan",
            icon: ScanLine,
            label: "Scan a receipt",
            heading: "Scan a receipt (automatic)",
            body: "Upload a photo or PDF of the receipt. The app reads the merchant, date, amount, currency and tax, and you check the details before the expense is saved.",
            points: [
              "Review every field the scan filled in; you can correct anything.",
              "Claiming more than the receipt total needs a reason; claiming less (part of a bill) is allowed and shown to approvers.",
              "A receipt that is already claimed on another expense is flagged so it isn't paid twice.",
            ],
            visual: <OrbitVisual icon={ScanLine} around={[{ icon: ReceiptText, tone: "text-blue-600" }, { icon: Paperclip }, { icon: Sparkles, tone: "text-amber-500" }, { icon: FileText }, { icon: ShieldCheck, tone: "text-emerald-600" }, { icon: Coins }]} />,
            action: createAction,
          },
          {
            key: "manual",
            icon: Keyboard,
            label: "Enter manually",
            heading: "Enter an expense manually",
            body: "Pick the category and fill in the date, amount, currency and description, then attach the receipt.",
            points: [
              "The policy check runs while you type and warns you before you save.",
              "An expense over policy can still be saved; you will be asked to explain it when you submit.",
              "The expense date must be within the dates allowed for the report (the form shows them); future dates are refused.",
            ],
            visual: <OrbitVisual icon={Keyboard} around={[{ icon: CalendarDays }, { icon: Coins, tone: "text-amber-500" }, { icon: Paperclip }, { icon: ShieldCheck, tone: "text-emerald-600" }]} />,
            action: createAction,
          },
          {
            key: "card",
            icon: CreditCard,
            label: "Paid by company card",
            heading: "Expenses paid with a company card",
            body: "Under \"How did you pay?\", choose the company card. Only cards issued to you on the expense date are offered.",
            points: [
              "If you had exactly one card that day, it is chosen for you; you can still change it.",
              "Company card spend is settled by the company, so it is not added to your reimbursement.",
            ],
            visual: <OrbitVisual icon={CreditCard} around={[{ icon: Building2 }, { icon: ShieldCheck, tone: "text-emerald-600" }, { icon: ReceiptText, tone: "text-blue-600" }]} />,
          },
          {
            key: "currency",
            icon: Globe,
            label: "Foreign currency",
            heading: "Expenses in another currency",
            body: "Enter the amount in the currency you paid in. When the expense is saved it is converted to the report's currency at the saved exchange rate, and both amounts are shown.",
            points: ["The report total and every payment use the converted amount.", "The rate is set by the system, not typed by you."],
            visual: <OrbitVisual icon={Globe} around={[{ icon: Coins, tone: "text-amber-500" }, { icon: Landmark }, { icon: ArrowRight }]} />,
          },
          {
            key: "split",
            icon: Split,
            label: "Split or bill a client",
            heading: "Split across cost centers, or bill a client",
            body: "One expense can be split between cost centers by percentage or amount, and an expense for a client can be marked billable so Finance can invoice it.",
            points: ["The split rows must add up to the full expense amount.", "Choose the client when you mark an expense billable."],
            visual: <OrbitVisual icon={Split} around={[{ icon: Building2 }, { icon: Briefcase, tone: "text-indigo-600" }, { icon: Coins, tone: "text-amber-500" }]} />,
          },
        ]}
      />

      <GuideFlowChart
        title="How It Works"
        subtitle="From a new report to the money reaching you. Your role is in blue steps; the rest happens for you."
        stages={[
          { icon: FolderOpen, label: "Create a report", who: "Title, purpose, trip dates, cost center, currency", tone: "bg-blue-600 text-white" },
          {
            label: "Add expenses",
            choices: [
              { icon: ScanLine, label: "Scan receipt", tone: "bg-blue-600 text-white" },
              { icon: Keyboard, label: "Manual entry", tone: "bg-blue-600 text-white" },
              { icon: CreditCard, label: "Company card", tone: "bg-blue-600 text-white" },
              { icon: Split, label: "Split or billable", tone: "bg-blue-600 text-white" },
            ],
          },
          { icon: Send, label: "Submit for approval", who: `Within ${deadlineDays} days of the trip end`, tone: "bg-blue-600 text-white" },
          { icon: UserCheck, label: "Reporting manager", who: "Approves first" },
          { icon: Building2, label: "Cost center owner", who: "Owner of the report's cost center", skippable: true },
          { icon: ShieldCheck, label: "Finance Executive", who: "Always verifies before payment" },
        ]}
        outcomes={{
          label: "Result",
          items: [
            { icon: Landmark, label: "Paid to your bank", tone: "bg-emerald-600 text-white" },
          ],
        }}
        skips={{
          items: [
            { step: "Cost center owner", when: "The owner is your reporting manager, so they don't approve twice." },
            { step: "Cost center owner", when: "You own the cost center yourself. Your approval passes to your delegate, or else your manager, who has already approved." },
          ],
          note: "Not skipped: if the cost center has no owner, or you have no manager on record, the report can't be submitted until that is set up. Finance Executive verification is always required before AP pays. When expenses are split across cost centers, each owner approves their own share at the same time.",
        }}
        loop={{
          icon: Undo2,
          label: "Sent back to you",
          body: "An approver or Finance can return the report. It comes back to you editable: fix it, answer the query or explain the policy breach, and resubmit. It then goes through approval again.",
          tags: ["Needs correction", "Query raised", "Policy rejected"],
        }}
        footnote="An approver or Finance can also reject the report. A rejected report is closed and not paid."
      />

      <GuideMoreList
        title="See what's more"
        items={[
          { icon: FilePlus2, title: "Supplementary claims", body: "Claim an expense you missed on a report that is already approved. It goes through its own approval and payment.", to: "/expense-management/expenses/supplementary", linkLabel: "Open" },
          { icon: HandCoins, title: "Cash advances", body: "Request money before a trip. When you file the trip's expense report it is settled against the advance, and any balance can be refunded or carried forward.", to: "/expense-management/cash-advance/my", linkLabel: "My Advances" },
          { icon: BookOpenText, title: "My ledger", body: "Every amount paid to you, adjusted or carried forward, in one running statement.", to: "/expense-management/ledger/my", linkLabel: "Open ledger" },
          { icon: FileText, title: "Report details", body: "Open any report to see its expenses, receipts, policy results, the approval history and the payment.", linkLabel: "Open" },
        ]}
      />
    </div>
  );
}

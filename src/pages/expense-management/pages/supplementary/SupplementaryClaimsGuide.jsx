import React from "react";
import {
  AlertTriangle,
  BookOpenText,
  CalendarDays,
  Check,
  CheckCircle2,
  Clock3,
  FilePlus2,
  FileSearch,
  Hand,
  HandCoins,
  Keyboard,
  Landmark,
  MessageSquareWarning,
  Paperclip,
  ReceiptText,
  ScanLine,
  Send,
  ShieldCheck,
  Sparkles,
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
 * "How it works" view of My Supplementary Claims: what a supplementary claim is for, which reports can take one,
 * how the missing expense is added, and the flow from draft to payment. The rules described here are the ones the
 * page and the backend enforce (eligibility check, late reason, a receipt on every expense, cancel and resubmit rules).
 */

// The claim stages, as the claim detail page shows them. The example sits on "Manager approval".
const EXAMPLE_STEPS = ["Draft", "Manager", "Finance", "AP payment", "Settled"];

function ExampleJourney({ current }) {
  return (
    <ol className="flex items-center" aria-label="Claim progress">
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
function ExampleClaimCard() {
  return (
    <div className="flex h-full flex-col gap-3 p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[10.5px] font-medium uppercase tracking-wide text-gray-400">Example claim</p>
          <p className="mt-0.5 flex items-center gap-1.5 truncate text-[15px] font-semibold text-gray-900">
            <FilePlus2 size={15} className="shrink-0 text-indigo-500" /> For: Client visit, Hyderabad
          </p>
          <div className="mt-1.5 flex flex-wrap gap-1.5 text-[11px] text-gray-600">
            <span className="inline-flex items-center gap-1 rounded-md bg-gray-100 px-1.5 py-0.5">
              <CalendarDays size={11} /> Trip 02 – 05 Dec 2026
            </span>
            <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-1.5 py-0.5 text-emerald-700">
              <CheckCircle2 size={11} /> Report paid
            </span>
          </div>
        </div>
        <span className="shrink-0 rounded-full bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold text-indigo-700 ring-1 ring-inset ring-indigo-200">In approval</span>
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

      <div className="flex items-end justify-between gap-3">
        <div>
          <p className="text-[11px] text-gray-500">Claim amount · paid separately from the report</p>
          <p className="text-2xl font-semibold tabular-nums text-gray-900">₹640.00</p>
        </div>
      </div>

      <div className="mt-auto rounded-lg bg-slate-50 px-2 py-2">
        <ExampleJourney current={1} />
      </div>
    </div>
  );
}

const EXAMPLE_REPORTS = [
  { title: "Client visit, Hyderabad", state: "Paid by AP", ready: true },
  { title: "Pune workshop", state: "Settled against a closed cash advance", ready: true },
  { title: "Chennai audit", state: "Approved, payment not released yet", ready: false },
];

function ExampleEligibilityCard() {
  return (
    <div className="flex h-full flex-col gap-3 p-4">
      <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-700">
        <FileSearch size={13} /> Which of your reports can take a claim
      </p>
      <ul className="space-y-2">
        {EXAMPLE_REPORTS.map(({ title, state, ready }) => (
          <li
            key={title}
            className={`flex items-start gap-2.5 rounded-lg border px-3 py-2 ${ready ? "border-emerald-100 bg-emerald-50/50" : "border-amber-200 bg-amber-50/60"}`}
          >
            {ready ? (
              <CheckCircle2 size={15} className="mt-0.5 shrink-0 text-emerald-600" aria-hidden="true" />
            ) : (
              <Clock3 size={15} className="mt-0.5 shrink-0 text-amber-600" aria-hidden="true" />
            )}
            <span className="min-w-0 text-xs">
              <span className="block font-semibold text-gray-900">{title}</span>
              <span className={ready ? "text-emerald-700" : "text-amber-800"}>{ready ? `Ready · ${state}` : `Not yet · ${state}`}</span>
            </span>
          </li>
        ))}
      </ul>
      <p className="mt-auto rounded-md bg-slate-50 px-2.5 py-2 text-[11px] leading-snug text-gray-600">
        The list is checked for you when you raise a claim. Reports that are not ready show the reason.
      </p>
    </div>
  );
}

export default function SupplementaryClaimsGuide({ onRaiseClaim }) {
  const raiseAction = { label: "Raise a claim", icon: FilePlus2, onClick: onRaiseClaim };

  return (
    <div className="space-y-4" data-supplementary-guide>
      <GuideHero
        icon={FilePlus2}
        title="Get started with Supplementary Claims"
        description="Missed an expense or got a receipt late, after your report was already paid? Raise a supplementary claim against that report. It is approved and paid on its own, and your original report is never changed."
        actions={[raiseAction, { label: "My Expenses", icon: ReceiptText, to: "/expense-management/expenses/my", variant: "outline" }]}
        slides={[
          { caption: "Example: a supplementary claim", content: <ExampleClaimCard /> },
          { caption: "Example: which reports can take a claim", content: <ExampleEligibilityCard /> },
        ]}
      />

      <GuideTabs
        title="Raising a claim"
        subtitle="Choose the report, say why the expense is missing, then add it with its receipt."
        tabs={[
          {
            key: "report",
            icon: FileSearch,
            label: "Pick the report",
            heading: "Pick a paid or settled report",
            body: "A claim is always raised against one of your own reports. Only reports whose money is settled can take one.",
            points: [
              "Ready: the report was paid by AP, or settled against a cash advance that is closed.",
              "Approved reports whose payment hasn't gone out yet are listed separately, with the reason they aren't ready.",
              "If the report's advance balance was carried forward, the claim is first set against that balance, and only the rest is paid to you.",
            ],
            visual: <OrbitVisual icon={FileSearch} around={[{ icon: CheckCircle2, tone: "text-emerald-600" }, { icon: Landmark }, { icon: Wallet, tone: "text-sky-600" }, { icon: Clock3, tone: "text-amber-500" }]} />,
            action: raiseAction,
          },
          {
            key: "reason",
            icon: MessageSquareWarning,
            label: "Say why it's missing",
            heading: "Give the reason it is late",
            body: "Choose why the expense wasn't on the report: receipt received late, forgot to submit it, or the expense wasn't in the report. Pick Other to write your own reason.",
            points: ["An explanation is optional, except for Other, where it is required.", "Your manager and Finance see the reason when they review the claim."],
            visual: <OrbitVisual icon={MessageSquareWarning} around={[{ icon: ReceiptText, tone: "text-blue-600" }, { icon: Clock3, tone: "text-amber-500" }, { icon: UserCheck }]} />,
          },
          {
            key: "scan",
            icon: ScanLine,
            label: "Scan the receipt",
            heading: "Add the expense by scanning its receipt",
            body: "Upload the receipt and the details are read for you: merchant, date, amount and payment method. Check them before the expense is added.",
            points: ["The receipt is kept with the expense as proof.", "PDF, PNG, JPG or WEBP files are accepted."],
            visual: <OrbitVisual icon={ScanLine} around={[{ icon: Sparkles, tone: "text-amber-500" }, { icon: ReceiptText, tone: "text-blue-600" }, { icon: Paperclip }, { icon: ShieldCheck, tone: "text-emerald-600" }]} />,
          },
          {
            key: "manual",
            icon: Keyboard,
            label: "Enter it manually",
            heading: "Add the expense manually",
            body: "Type the merchant, amount, category and date yourself, with the same fields as an expense on a report, and attach the receipt.",
            points: ["Every expense needs at least one receipt before the claim can be submitted."],
            visual: <OrbitVisual icon={Keyboard} around={[{ icon: CalendarDays }, { icon: Paperclip }, { icon: ReceiptText, tone: "text-blue-600" }]} />,
          },
          {
            key: "onbehalf",
            icon: Hand,
            label: "Raised by Finance",
            heading: "A claim Finance raised for you",
            body: "Finance can raise a claim on your behalf. It appears in your list as a draft, and you confirm it before it is submitted.",
            points: ["Check the expenses Finance added, then confirm and submit."],
            visual: <OrbitVisual icon={Hand} around={[{ icon: Landmark }, { icon: CheckCircle2, tone: "text-emerald-600" }, { icon: Send, tone: "text-blue-600" }]} />,
          },
        ]}
      />

      <GuideFlowChart
        title="How It Works"
        subtitle="From a missed expense to the money reaching you. Your steps are in blue; the rest happens for you."
        stages={[
          { icon: FileSearch, label: "Choose the report", who: "Paid by AP, or settled against a closed advance", tone: "bg-blue-600 text-white" },
          { icon: MessageSquareWarning, label: "Give the reason", who: "Why the expense is missing", tone: "bg-blue-600 text-white" },
          {
            label: "Add expenses",
            choices: [
              { icon: ScanLine, label: "Scan receipt", tone: "bg-blue-600 text-white" },
              { icon: Keyboard, label: "Manual entry", tone: "bg-blue-600 text-white" },
            ],
          },
          { icon: Send, label: "Submit", who: "Each expense with a receipt", tone: "bg-blue-600 text-white" },
          { icon: UserCheck, label: "Manager approval", who: "Your reporting manager" },
          { icon: ShieldCheck, label: "Finance approval", who: "Finance" },
        ]}
        outcomes={{
          label: "Result",
          items: [
            { icon: Landmark, label: "Paid to your bank by AP", tone: "bg-emerald-600 text-white" },
            { icon: Wallet, label: "Set off against your advance", tone: "bg-sky-600 text-white" },
          ],
        }}
        loop={{
          icon: AlertTriangle,
          label: "Clarification required",
          body: "Your manager or Finance can ask you to clarify. The claim comes back editable: change the expenses or receipts and resubmit it.",
          tags: ["Clarification required"],
        }}
        footnote="Your manager or Finance can also reject a claim; it is closed and not paid. You can cancel a claim while it is a draft, waiting for your manager, or needs clarification."
      />

      <GuideMoreList
        title="See what's more"
        items={[
          { icon: ReceiptText, title: "My Expenses", body: "Your expense reports. Open a paid report to see its supplementary claims next to its expenses.", to: "/expense-management/expenses/my", linkLabel: "Open" },
          { icon: HandCoins, title: "Cash advances", body: "A claim on a report whose advance balance was carried forward is set against that balance first.", to: "/expense-management/cash-advance/my", linkLabel: "My Advances" },
          { icon: BookOpenText, title: "My ledger", body: "Every amount paid to you or set off against an advance, in one running statement.", to: "/expense-management/ledger/my", linkLabel: "Open ledger" },
        ]}
      />
    </div>
  );
}

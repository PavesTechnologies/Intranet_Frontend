import React from "react";
import {
  ArrowDownLeft,
  ArrowUpRight,
  BookOpen,
  CalendarDays,
  Filter,
  HandCoins,
  Landmark,
  ReceiptText,
  RotateCcw,
  Scale,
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
import { MODES, TYPE_LABELS } from "@/pages/expense-management/pages/ledger/MyLedgerPage";

// Guide-only wording, read alongside the page's MODES (which win where both name the same thing).
const GUIDE_TEXT = {
  employee: {
    inLabel: "Paid to you",
    inNote: "Cash advances and reimbursements the company paid you",
    outLabel: "Paid back",
    outNote: "Advance cash you returned and salary deductions",
    memoNote: "No cash moves: it shows what the advance was spent on.",
  },
  team: {
    inLabel: "Paid out",
    inNote: "Cash advances and reimbursements paid to employees",
    outLabel: "Received back",
    outNote: "Advance cash returned and salary deductions",
    memoNote: "No cash moves: it shows what the advance was spent on.",
  },
};

/**
 * "How it works" view of My Ledger (employee) and Team Ledger (Finance). The wording comes from the page's own MODES,
 * TYPE_LABELS (plus GUIDE_TEXT), so the guide always names things the way the ledger does. The rules are the ledger's:
 * money in and money out change the balance; bills settled from an advance move no cash and never change it, so the
 * same rupee is never counted twice (once when the advance is paid, again when a bill uses it).
 */

// Example ledger for the hero. Opening 0 + in 10,000 + 1,200 - out 2,400 = closing 8,800; the 7,600 of bills settled
// from the advance is shown but does not change the balance.
// Built at render time: this file and MyLedgerPage import each other, so their constants are read only when rendering.
const exampleRows = () => [
  { date: "01 Dec", type: TYPE_LABELS.ADVANCE_DISBURSED, amount: "+ 10,000.00", balance: "10,000.00", tone: "text-emerald-700" },
  { date: "09 Dec", type: TYPE_LABELS.SETTLED_FROM_ADVANCE, amount: "7,600.00", balance: "10,000.00", tone: "text-gray-400", memo: true },
  { date: "10 Dec", type: TYPE_LABELS.REIMBURSEMENT_PAID, amount: "+ 1,200.00", balance: "11,200.00", tone: "text-emerald-700" },
  { date: "12 Dec", type: TYPE_LABELS.ADVANCE_RETURNED, amount: "− 2,400.00", balance: "8,800.00", tone: "text-rose-700" },
];

function ExampleLedgerCard({ title }) {
  return (
    <div className="flex h-full flex-col gap-3 p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[10.5px] font-medium uppercase tracking-wide text-gray-400">Example ledger</p>
          <p className="mt-0.5 flex items-center gap-1.5 text-[15px] font-semibold text-gray-900">
            <BookOpen size={15} className="shrink-0 text-indigo-500" /> {title}
          </p>
          <span className="mt-1.5 inline-flex items-center gap-1 rounded-md bg-gray-100 px-1.5 py-0.5 text-[11px] text-gray-600">
            <CalendarDays size={11} /> 01 – 31 Dec 2026
          </span>
        </div>
      </div>
      <table className="w-full text-xs">
        <thead>
          <tr className="border-b border-gray-100 text-[10px] uppercase tracking-wide text-gray-400">
            <th className="py-1 text-left font-medium">Date</th>
            <th className="py-1 text-left font-medium">Entry</th>
            <th className="py-1 text-right font-medium">Amount</th>
            <th className="py-1 text-right font-medium">Balance</th>
          </tr>
        </thead>
        <tbody>
          {exampleRows().map((r) => (
            <tr key={r.date + r.type} className="border-b border-gray-50 last:border-0">
              <td className="py-1.5 text-gray-500">{r.date}</td>
              <td className={`py-1.5 ${r.memo ? "italic text-gray-400" : "text-gray-800"}`}>{r.type}</td>
              <td className={`py-1.5 text-right tabular-nums ${r.tone}`}>{r.amount}</td>
              <td className="py-1.5 text-right tabular-nums text-gray-700">{r.balance}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="mt-auto flex items-end justify-between gap-3 border-t border-gray-100 pt-2">
        <p className="text-[11px] text-gray-500">Closing balance</p>
        <p className="text-2xl font-semibold tabular-nums text-gray-900">₹8,800.00</p>
      </div>
    </div>
  );
}

function ExampleSummaryCard({ cfg }) {
  const lines = [
    { label: "Opening balance", value: "0.00" },
    { label: cfg.inLabel, note: cfg.inNote, value: "+ 11,200.00", tone: "text-emerald-700" },
    { label: cfg.outLabel, note: cfg.outNote, value: "− 2,400.00", tone: "text-rose-700" },
  ];
  return (
    <div className="flex h-full flex-col gap-3 p-4">
      <p className="text-[10.5px] font-medium uppercase tracking-wide text-gray-400">Example summary</p>
      <ul className="divide-y divide-gray-100 rounded-lg border border-gray-100">
        {lines.map((l) => (
          <li key={l.label} className="flex items-start justify-between gap-3 px-3 py-2 text-xs">
            <span className="min-w-0">
              <span className="block font-medium text-gray-800">{l.label}</span>
              {l.note && <span className="text-[11px] text-gray-500">{l.note}</span>}
            </span>
            <span className={`shrink-0 tabular-nums ${l.tone || "text-gray-700"}`}>{l.value}</span>
          </li>
        ))}
        <li className="flex items-center justify-between gap-3 bg-slate-50 px-3 py-2 text-xs font-semibold">
          <span className="text-gray-900">Closing balance</span>
          <span className="tabular-nums text-gray-900">8,800.00</span>
        </li>
      </ul>
      <p className="mt-auto rounded-md bg-slate-50 px-2.5 py-2 text-[11px] leading-snug text-gray-600">
        Bills settled from an advance in this period: 7,600.00. {cfg.memoNote}
      </p>
    </div>
  );
}

export default function MyLedgerGuide({ mode = "employee", onShowLedger }) {
  const team = mode === "team";
  const cfg = { ...(GUIDE_TEXT[mode] || GUIDE_TEXT.employee), ...(MODES[mode] || MODES.employee) };
  const openAction = { label: `Open ${cfg.title.toLowerCase()}`, icon: Table2, onClick: onShowLedger };

  const tabs = [
    {
      key: "in",
      icon: ArrowDownLeft,
      label: cfg.inLabel,
      heading: team ? "Money paid out to employees" : "Money paid to you",
      body: `${cfg.inNote}. Each one is a line in the ${cfg.inColumn} column and adds to the balance.`,
      points: [`${TYPE_LABELS.ADVANCE_DISBURSED}, ${TYPE_LABELS.REIMBURSEMENT_PAID} and ${TYPE_LABELS.LATE_BILL_PAID} (a supplementary claim) are the entries you will see.`],
      visual: <OrbitVisual icon={ArrowDownLeft} around={[{ icon: Wallet, tone: "text-indigo-600" }, { icon: ReceiptText, tone: "text-emerald-600" }, { icon: Landmark }]} />,
    },
    {
      key: "out",
      icon: ArrowUpRight,
      label: cfg.outLabel,
      heading: team ? "Money received back from employees" : "Money you paid back",
      body: `${cfg.outNote}. Each one is a line in the ${cfg.outColumn} column and reduces the balance.`,
      visual: <OrbitVisual icon={ArrowUpRight} around={[{ icon: RotateCcw, tone: "text-sky-600" }, { icon: Landmark }, { icon: HandCoins, tone: "text-amber-500" }]} />,
    },
    {
      key: "memo",
      icon: Scale,
      label: TYPE_LABELS.SETTLED_FROM_ADVANCE,
      heading: "Bills settled from an advance",
      body: `When an approved bill is paid out of an advance, it is listed as "${TYPE_LABELS.SETTLED_FROM_ADVANCE}" with no cash amount. ${cfg.memoNote}`,
      points: ["The advance was already counted once, when it was paid out, so the bills that use it are not counted again."],
      visual: <OrbitVisual icon={Scale} around={[{ icon: Wallet, tone: "text-indigo-600" }, { icon: ReceiptText }, { icon: BookOpen, tone: "text-emerald-600" }]} />,
    },
    {
      key: "period",
      icon: Filter,
      label: "Period and filters",
      heading: "Choose a period, then narrow it down",
      body: "Pick From and To dates to load that period. The summary shows the opening balance, money in, money out and the closing balance for it.",
      points: [
        "Filters and sorting narrow the table only; the summary always covers the whole period.",
        "The opening and closing rows appear when the table is in date order with no filters.",
      ],
      visual: <OrbitVisual icon={Filter} around={[{ icon: CalendarDays }, { icon: Table2, tone: "text-blue-600" }, { icon: Scale }]} />,
    },
  ];
  if (team) {
    tabs.push({
      key: "team",
      icon: Users,
      label: "Team views",
      heading: "One employee, or the payments you recorded",
      body: "Every employee's entries are in one ledger. Use the Employee and Processed by filters to narrow it to one person, or to the payments you recorded.",
      points: ["Every line says whose money it is and who processed the payment."],
      visual: <OrbitVisual icon={Users} around={[{ icon: UserCheck, tone: "text-emerald-600" }, { icon: Table2 }, { icon: Wallet, tone: "text-indigo-600" }]} />,
    });
  }

  return (
    <div className="space-y-4" data-ledger-guide>
      <GuideHero
        icon={BookOpen}
        title={team ? "Get started with the Team Ledger" : "Get started with your Ledger"}
        description={`${cfg.subtitle} Every figure comes from the payments already recorded, so it always matches what was actually paid.`}
        actions={[openAction]}
        slides={[
          { caption: "Example: ledger lines with a running balance", content: <ExampleLedgerCard title={cfg.title} /> },
          { caption: "Example: the period summary", content: <ExampleSummaryCard cfg={cfg} /> },
        ]}
      />

      <GuideTabs title="What the ledger records" subtitle="Each line is one payment. Only money that actually moved changes the balance." tabs={tabs} />

      <GuideFlowChart
        title="How It Works"
        subtitle="How the closing balance is worked out for the period you choose."
        stages={[
          { icon: Scale, label: "Opening balance", who: "Balance at the start of the period" },
          {
            label: cfg.inLabel,
            choices: [
              { icon: Wallet, label: cfg.types.ADVANCE_DISBURSED || TYPE_LABELS.ADVANCE_DISBURSED, tone: "bg-emerald-600 text-white" },
              { icon: ReceiptText, label: TYPE_LABELS.REIMBURSEMENT_PAID, tone: "bg-emerald-600 text-white" },
              { icon: HandCoins, label: TYPE_LABELS.LATE_BILL_PAID, tone: "bg-emerald-600 text-white" },
            ],
          },
          {
            label: cfg.outLabel,
            choices: [
              { icon: RotateCcw, label: TYPE_LABELS.ADVANCE_RETURNED, tone: "bg-rose-600 text-white" },
              { icon: Landmark, label: TYPE_LABELS.SALARY_DEDUCTION, tone: "bg-rose-600 text-white" },
            ],
          },
        ]}
        outcomes={{ label: "Result", items: [{ icon: BookOpen, label: "Closing balance", tone: "bg-[#0a174e] text-white" }] }}
        loop={{
          icon: Scale,
          label: TYPE_LABELS.SETTLED_FROM_ADVANCE,
          body: `Listed for the record, with no cash amount. ${cfg.memoNote}`,
          tags: ["No cash", "Balance unchanged"],
        }}
        footnote={`${cfg.balanceNote}.`}
      />

      <GuideMoreList
        title="See what's more"
        items={
          team
            ? [
                { icon: HandCoins, title: "Cash advance settlement", body: "Disburse advances and settle what employees still owe.", to: "/expense-management/cash-advance/settlement", linkLabel: "Open" },
                { icon: BookOpen, title: "My Ledger", body: "Your own money as an employee, on its own.", to: "/expense-management/ledger/my", linkLabel: "Open" },
              ]
            : [
                { icon: ReceiptText, title: "My Expenses", body: "The reports behind each reimbursement.", to: "/expense-management/expenses/my", linkLabel: "Open" },
                { icon: Wallet, title: "My Advances", body: "The advances paid to you and what is still outstanding on them.", to: "/expense-management/cash-advance/my", linkLabel: "Open" },
                { icon: HandCoins, title: "Supplementary claims", body: "Late bills; each one paid shows here as a late bill.", to: "/expense-management/expenses/supplementary", linkLabel: "Open" },
              ]
        }
      />
    </div>
  );
}

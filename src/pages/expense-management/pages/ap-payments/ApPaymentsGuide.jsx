import React from "react";
import {
  AlertTriangle,
  BadgeCheck,
  Banknote,
  CalendarDays,
  ClipboardCheck,
  Clock,
  CreditCard,
  FilePlus2,
  FileText,
  Hash,
  Landmark,
  Paperclip,
  ReceiptText,
  ShieldCheck,
  Upload,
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
 * "How it works" view of AP Payments: what reaches AP, why the amount to pay can be less than the claim, how a payment
 * is recorded, and what a failed handoff means. The rules are the ones ApPaymentQueuePage, paymentBreakdown.js and
 * PaymentConfirmationModal enforce (fixed amount, reference length, no future date, proof for report payments).
 */

// The example adds up: 12,450 claimed − 2,000 company card − 5,000 cash advance = 5,450 to pay.
const EXAMPLE_PARTS = [
  { label: "Total claimed", amount: "12,450.00", strong: true },
  { label: "Less: company card", amount: "− 2,000.00", icon: CreditCard },
  { label: "Less: cash advance", amount: "− 5,000.00", icon: Wallet },
];

// Example cards on the right of the hero. They are labelled as examples, not real data.
function ExamplePaymentCard() {
  return (
    <div className="flex h-full flex-col gap-3 p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[10.5px] font-medium uppercase tracking-wide text-gray-400">Example payment</p>
          <p className="mt-0.5 truncate text-[15px] font-semibold text-gray-900">Client visit, Hyderabad</p>
          <p className="mt-0.5 text-[11px] text-gray-500">Expense report · approved 9 days ago</p>
        </div>
        <span className="shrink-0 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800 ring-1 ring-inset ring-amber-200">Pending · overdue</span>
      </div>
      <ul className="space-y-1.5 rounded-lg border border-gray-100 p-3">
        {EXAMPLE_PARTS.map(({ label, amount, strong, icon: Icon }) => (
          <li key={label} className="flex items-center justify-between gap-3 text-xs">
            <span className={`inline-flex items-center gap-1.5 ${strong ? "font-semibold text-gray-900" : "text-gray-600"}`}>
              {Icon && <Icon size={12} aria-hidden="true" />}
              {label}
            </span>
            <span className={`tabular-nums ${strong ? "font-semibold text-gray-900" : "text-gray-600"}`}>₹{amount}</span>
          </li>
        ))}
        <li className="flex items-center justify-between gap-3 border-t border-dashed border-gray-200 pt-2 text-xs">
          <span className="font-semibold text-emerald-800">Amount to pay employee</span>
          <span className="text-lg font-semibold tabular-nums text-emerald-800">₹5,450.00</span>
        </li>
      </ul>
      <p className="mt-auto rounded-md bg-slate-50 px-2.5 py-2 text-[11px] leading-snug text-gray-600">
        Pay only the amount to pay. The company card and the advance part are already covered.
      </p>
    </div>
  );
}

const EXAMPLE_FIELDS = [
  { icon: Hash, label: "Payment reference", value: "UTR 4528 9910 3321" },
  { icon: Landmark, label: "Payment method", value: "Bank transfer" },
  { icon: CalendarDays, label: "Payment date", value: "Today or earlier" },
  { icon: Paperclip, label: "Proof of payment", value: "bank-confirmation.pdf" },
];

function ExampleRecordCard() {
  return (
    <div className="flex h-full flex-col gap-3 p-4">
      <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-700">
        <BadgeCheck size={13} /> Recording the payment
      </p>
      <dl className="grid grid-cols-2 gap-2">
        {EXAMPLE_FIELDS.map(({ icon: Icon, label, value }) => (
          <div key={label} className="min-w-0 rounded-md border border-gray-100 px-2 py-1.5">
            <dt className="flex items-center gap-1 text-[10px] text-gray-400">
              <Icon size={10} aria-hidden="true" /> {label}
            </dt>
            <dd className="truncate text-xs font-medium text-gray-800">{value}</dd>
          </div>
        ))}
      </dl>
      <div className="flex items-end justify-between gap-3 rounded-lg border border-gray-100 px-3 py-2">
        <div>
          <p className="text-[11px] text-gray-500">Amount paid · fixed to the amount payable</p>
          <p className="text-2xl font-semibold tabular-nums text-gray-900">₹5,450.00</p>
        </div>
        <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 ring-1 ring-inset ring-emerald-200">Paid</span>
      </div>
      <p className="mt-auto text-[11px] leading-snug text-gray-500">Each payment needs its own reference. The employee sees it on their report.</p>
    </div>
  );
}

export default function ApPaymentsGuide({ onOpenPayments }) {
  const openAction = { label: "Open payments", icon: Banknote, onClick: onOpenPayments };

  return (
    <div className="space-y-4" data-ap-guide>
      <GuideHero
        icon={Wallet}
        title="Get started with AP Payments"
        description="Expense reports and supplementary claims reach AP once Finance has approved them. Pay the employee the amount to pay, then record the payment with its bank reference so everyone can see it was paid."
        actions={[openAction]}
        slides={[
          { caption: "Example: the amount to pay", content: <ExamplePaymentCard /> },
          { caption: "Example: recording a payment", content: <ExampleRecordCard /> },
        ]}
      />

      <GuideTabs
        title="Paying a claim"
        subtitle="Expense reports and supplementary claims are listed together, longest waiting first."
        tabs={[
          {
            key: "amount",
            icon: ReceiptText,
            label: "Amount to pay",
            heading: "Why the amount to pay can be less than the claim",
            body: "Open a row to see the breakdown: the total claimed, less what was paid with a company card, less what was set off against a cash advance, less anything written off. What is left is the amount to pay.",
            points: [
              "Any difference the named parts don't explain is shown as \"Other adjustments\", so nothing is hidden.",
              "If part was already paid in a batch, only the rest is still to pay.",
            ],
            visual: <OrbitVisual icon={ReceiptText} around={[{ icon: CreditCard }, { icon: Wallet, tone: "text-sky-600" }, { icon: Landmark, tone: "text-emerald-600" }]} />,
            action: openAction,
          },
          {
            key: "record",
            icon: BadgeCheck,
            label: "Record the payment",
            heading: "Record the payment after you pay",
            body: "Mark a row as paid with the payment reference, method and date. The amount is fixed to the amount payable.",
            points: [
              "The reference (UTR, UPI transaction id or cheque number) needs at least 6 characters, and each payment needs its own.",
              "The payment date can't be in the future.",
              "An expense report payment also needs proof: a bank confirmation, screenshot or cheque copy (PDF, JPG or PNG, up to 10 MB).",
            ],
            visual: <OrbitVisual icon={BadgeCheck} around={[{ icon: Hash }, { icon: CalendarDays }, { icon: Upload, tone: "text-blue-600" }, { icon: ShieldCheck, tone: "text-emerald-600" }]} />,
          },
          {
            key: "overdue",
            icon: Clock,
            label: "Overdue payments",
            heading: "Payments waiting too long",
            body: "A payment still pending more than 7 days after approval counts as overdue. The Pending figure shows how many, and the list puts the longest waiting first.",
            visual: <OrbitVisual icon={Clock} around={[{ icon: AlertTriangle, tone: "text-amber-500" }, { icon: CalendarDays }]} />,
          },
          {
            key: "handoff",
            icon: AlertTriangle,
            label: "Failed handoffs",
            heading: "Reports whose handoff failed",
            body: "A report whose downstream handoff failed moves to the Handoff tab, with its amount to retry, so it is not lost among the pending payments.",
            visual: <OrbitVisual icon={AlertTriangle} around={[{ icon: FileText, tone: "text-blue-600" }, { icon: Banknote }]} />,
          },
        ]}
      />

      <GuideFlowChart
        title="How It Works"
        subtitle="From Finance's approval to the employee being paid. Your steps are in blue."
        stages={[
          { icon: ClipboardCheck, label: "Finance approves", who: "Report or supplementary claim" },
          { icon: Clock, label: "Pending", who: "Longest waiting first; overdue after 7 days" },
          { icon: ReceiptText, label: "Check the amount", who: "Claimed less card, advance and adjustments", tone: "bg-blue-600 text-white" },
          { icon: Landmark, label: "Pay the employee", who: "Bank transfer, UPI, cheque", tone: "bg-blue-600 text-white" },
          { icon: BadgeCheck, label: "Record the payment", who: "Reference, method, date, proof", tone: "bg-blue-600 text-white" },
        ]}
        outcomes={{
          label: "Result",
          items: [{ icon: BadgeCheck, label: "Paid, with its reference", tone: "bg-emerald-600 text-white" }],
        }}
        loop={{
          icon: AlertTriangle,
          label: "Handoff failed",
          body: "If a report's downstream handoff fails it moves to the Handoff tab with the amount to retry, instead of staying in Pending.",
          tags: ["Handoff"],
        }}
      />

      <GuideMoreList
        title="See what's more"
        items={[
          { icon: FilePlus2, title: "Supplementary claims", body: "Late-bill claims are paid here too; open one to record its payment. A claim set against a carried-forward advance is paid only for the rest." },
          { icon: Banknote, title: "Dashboard", body: "The Expense Management overview.", to: "/expense-management/dashboard", linkLabel: "Open" },
        ]}
      />
    </div>
  );
}

import React from "react";
import {
  BadgeCheck,
  Briefcase,
  Building2,
  ClipboardCheck,
  FileCheck2,
  FileText,
  Hash,
  Landmark,
  Receipt,
  ReceiptText,
  RotateCcw,
  UserCheck,
} from "lucide-react";
import {
  GuideFlowChart,
  GuideHero,
  GuideMoreList,
  GuideTabs,
  OrbitVisual,
} from "@/pages/expense-management/components/page-guide/GuideSections";

/**
 * "How it works" view of Client Billing: which expenses appear here, what a handoff to the invoicing team records, and
 * when an expense can be handed off again. The rules are the ones ClientBillingPage and the invoice-handoff endpoint
 * enforce (verified client-billable lines only, optional invoice reference, a reason to hand off again).
 */

// Example cards on the right of the hero. They are labelled as examples, not real data.
function ExampleReadyCard() {
  return (
    <div className="flex h-full flex-col gap-3 p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[10.5px] font-medium uppercase tracking-wide text-gray-400">Example billable expense</p>
          <p className="mt-0.5 flex items-center gap-1.5 truncate text-[15px] font-semibold text-gray-900">
            <Building2 size={15} className="shrink-0 text-indigo-500" /> Acme Retail
          </p>
          <p className="mt-0.5 text-[11px] text-gray-500">Project: ACM-04 — Store rollout</p>
        </div>
        <span className="shrink-0 rounded-full bg-indigo-100 px-2 py-0.5 text-[11px] font-semibold text-indigo-800">Ready to hand off</span>
      </div>
      <div className="grid grid-cols-2 gap-2">
        {[
          ["Expense", "Hotel · 3 nights"],
          ["Employee", "Delivery team"],
          ["Verified by", "Finance"],
          ["Expense date", "04 Dec 2026"],
        ].map(([label, value]) => (
          <div key={label} className="min-w-0 rounded-md border border-gray-100 px-2 py-1.5">
            <p className="text-[10px] text-gray-400">{label}</p>
            <p className="truncate text-xs font-medium text-gray-800">{value}</p>
          </div>
        ))}
      </div>
      <div className="flex items-end justify-between gap-3">
        <div>
          <p className="text-[11px] text-gray-500">Amount to bill</p>
          <p className="text-2xl font-semibold tabular-nums text-gray-900">₹4,800.00</p>
        </div>
        <span className="inline-flex items-center gap-1 rounded-md bg-blue-600 px-2 py-1 text-[11px] font-semibold text-white">
          <FileCheck2 size={12} /> Hand off
        </span>
      </div>
      <p className="mt-auto rounded-md bg-slate-50 px-2.5 py-2 text-[11px] leading-snug text-gray-600">
        Billing the client is separate from paying the employee, who is reimbursed through AP as usual.
      </p>
    </div>
  );
}

function ExampleHandoffCard() {
  return (
    <div className="flex h-full flex-col gap-3 p-4">
      <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-700">
        <FileCheck2 size={13} /> Hand off to invoicing
      </p>
      <div className="rounded-lg border border-gray-100 px-3 py-2">
        <p className="text-[10px] text-gray-400">Invoice reference (optional)</p>
        <p className="flex items-center gap-1 text-xs font-medium text-gray-800">
          <Hash size={11} className="text-gray-400" /> INV-2026-00142
        </p>
      </div>
      <div className="rounded-lg border border-emerald-100 bg-emerald-50/60 px-3 py-2">
        <p className="flex items-center gap-1.5 text-xs font-semibold text-emerald-800">
          <BadgeCheck size={13} /> Forwarded for invoicing
        </p>
        <p className="mt-0.5 text-[11px] text-emerald-700">Stays in the table with the handoff time and reference.</p>
      </div>
      <div className="rounded-lg border border-amber-200 bg-amber-50/60 px-3 py-2">
        <p className="flex items-center gap-1.5 text-xs font-semibold text-amber-900">
          <RotateCcw size={13} /> Hand off again
        </p>
        <p className="mt-0.5 text-[11px] text-amber-800">Needs a reason, e.g. the original invoice was voided and reissued.</p>
      </div>
      <p className="mt-auto text-[11px] leading-snug text-gray-500">A handoff doesn't pay anyone or send anything to the client.</p>
    </div>
  );
}

export default function ClientBillingGuide({ onOpenList }) {
  const openAction = { label: "Open billable expenses", icon: ReceiptText, onClick: onOpenList };

  return (
    <div className="space-y-4" data-client-billing-guide>
      <GuideHero
        icon={Receipt}
        title="Get started with Client Billing"
        description="When an employee spends money for a client project and Finance verifies it, the expense appears here. Hand it to the invoicing team so the client can be billed."
        actions={[openAction]}
        slides={[
          { caption: "Example: an expense ready to hand off", content: <ExampleReadyCard /> },
          { caption: "Example: handing it off to invoicing", content: <ExampleHandoffCard /> },
        ]}
      />

      <GuideTabs
        title="Handing off an expense"
        subtitle="Ready and forwarded expenses are listed in one table; search and dates filter both."
        tabs={[
          {
            key: "ready",
            icon: FileCheck2,
            label: "What appears here",
            heading: "Verified, client-billable expenses",
            body: "An expense appears once the employee marked it billable to a client and Finance has verified it. Each row shows the client, project, employee, expense, report and the amount to bill.",
            visual: <OrbitVisual icon={FileCheck2} around={[{ icon: Building2 }, { icon: Briefcase, tone: "text-indigo-600" }, { icon: ClipboardCheck, tone: "text-emerald-600" }]} />,
            action: openAction,
          },
          {
            key: "handoff",
            icon: BadgeCheck,
            label: "Hand off",
            heading: "Hand it to the invoicing team",
            body: "Hand off records that the invoicing team now has the expense to bill. Add the invoice reference if there is one already.",
            points: ["The row stays in the table as \"Forwarded for invoicing\", with the handoff time and reference."],
            visual: <OrbitVisual icon={BadgeCheck} around={[{ icon: Hash }, { icon: FileText, tone: "text-blue-600" }]} />,
          },
          {
            key: "again",
            icon: RotateCcw,
            label: "Hand off again",
            heading: "Hand off the same expense again",
            body: "An expense already forwarded can be handed off again, for example when the invoice was voided and reissued. You must give the reason.",
            points: ["If someone else forwarded it while you were working, you are told, and can choose to hand it off again with a reason."],
            visual: <OrbitVisual icon={RotateCcw} around={[{ icon: Receipt, tone: "text-amber-500" }, { icon: FileText }]} />,
          },
        ]}
      />

      <GuideFlowChart
        title="How It Works"
        subtitle="From a billable expense to the invoicing team. Your steps are in blue."
        stages={[
          { icon: Briefcase, label: "Employee marks it billable", who: "Chooses the client" },
          { icon: UserCheck, label: "Approved", who: "Approvers" },
          { icon: ClipboardCheck, label: "Finance verifies", who: "Appears here as Ready" },
          { icon: FileCheck2, label: "Hand off", who: "Invoice reference optional", tone: "bg-blue-600 text-white" },
        ]}
        outcomes={{
          label: "Result",
          items: [{ icon: BadgeCheck, label: "Forwarded for invoicing", tone: "bg-emerald-600 text-white" }],
        }}
        footnote="The employee is reimbursed through AP Payments as usual; client billing does not change what they are paid."
      />

      <GuideMoreList
        title="See what's more"
        items={[
          { icon: ClipboardCheck, title: "Finance", body: "Verify expense reports. Client-billable lines appear here once verified.", to: "/expense-management/finance", linkLabel: "Open" },
          { icon: Landmark, title: "Expense reports", body: "Every expense report with its status.", to: "/expense-management/reports", linkLabel: "Open" },
        ]}
      />
    </div>
  );
}

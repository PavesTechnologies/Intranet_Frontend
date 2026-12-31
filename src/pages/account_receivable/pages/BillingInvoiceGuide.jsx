import React from "react";
import {
  AlertTriangle,
  Banknote,
  BookOpenText,
  Building2,
  Calculator,
  CalendarClock,
  Check,
  CheckCircle2,
  Clock,
  Coins,
  Database,
  Download,
  FileText,
  FolderKanban,
  Landmark,
  Lock,
  Mail,
  Percent,
  Receipt,
  Send,
  ShieldCheck,
  Table2,
  Undo2,
  Wallet,
  XCircle,
} from "lucide-react";

import { useAuth } from "../../../contexts/AuthContext";
import { AR_CHECKER_ROLES, AR_FINANCE_ROLES, AR_MAKER_ROLES } from "../../../config/sidebarConfig";
import {
  ARGuideAccessProvider,
  ARGuideCardGrid,
  ARGuideFlowChart,
  ARGuideHero,
  ARGuideMoreList,
  ARGuideStatusTable,
  ARGuideTabs,
  AROrbitVisual,
} from "../components/guide/ARGuideSections";

/**
 * "How it works" view of Billing & Invoicing: the one place that explains the whole Account Receivable
 * billing chain — from a project's billing setup, through its approval, the period's data acquisition and
 * tax calculation, to a generated invoice, its approval and delivery to the client.
 *
 * It mirrors the Expense Management page guides (pages/expense-management/components/page-guide) so both
 * modules read the same way. Every rule described here follows what the AR pages and the backend enforce:
 * a setup must be APPROVED and ACTIVE before a period can be acquired, a period moves
 * Ready to acquire → Acquired → Tax calculated → Invoiced, and an invoice must clear Invoice Approval
 * (Finance Manager) before it can be sent to the client.
 *
 * Maker  = Finance Executive / Super Admin (creates, acquires, calculates, generates)
 * Checker = Finance Manager / Super Admin  (approves the setup and the invoice)
 */

const AR = "/account-receivable";

/* ------------------------------------------------------------------ *
 * Hero example cards — labelled as examples, never real data.
 * ------------------------------------------------------------------ */

const PERIOD_STEPS = ["Setup", "Acquire", "Tax", "Invoice", "Approved"];

function ExampleJourney({ current }) {
  return (
    <ol className="flex items-center" aria-label="Billing period progress">
      {PERIOD_STEPS.map((step, i) => {
        const done = i < current;
        const now = i === current;
        return (
          <li key={step} className="flex min-w-0 flex-1 flex-col items-center gap-1">
            <span className="flex w-full items-center">
              <span className={`h-0.5 flex-1 ${i === 0 ? "bg-transparent" : done || now ? "bg-indigo-400" : "bg-gray-200"}`} />
              <span
                className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-[9px] font-bold ${
                  done
                    ? "bg-indigo-500 text-white"
                    : now
                    ? "bg-white text-indigo-600 ring-2 ring-indigo-400"
                    : "bg-gray-100 text-gray-400"
                }`}
              >
                {done ? <Check size={10} strokeWidth={3} /> : i + 1}
              </span>
              <span
                className={`h-0.5 flex-1 ${i === PERIOD_STEPS.length - 1 ? "bg-transparent" : done ? "bg-indigo-400" : "bg-gray-200"}`}
              />
            </span>
            <span className={`truncate text-[10px] ${now ? "font-semibold text-indigo-700" : "text-gray-500"}`}>{step}</span>
          </li>
        );
      })}
    </ol>
  );
}

function ExamplePeriodCard() {
  return (
    <div className="flex h-full flex-col gap-3 p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[10.5px] font-medium uppercase tracking-wide text-gray-400">Example billing period</p>
          <p className="mt-0.5 flex items-center gap-1.5 truncate text-[15px] font-semibold text-gray-900">
            <FolderKanban size={15} className="shrink-0 text-indigo-500" /> Northwind — Managed Services
          </p>
          <div className="mt-1.5 flex flex-wrap gap-1.5 text-[11px] text-gray-600">
            <span className="inline-flex items-center gap-1 rounded-md bg-gray-100 px-1.5 py-0.5">
              <CalendarClock size={11} /> Nov 2026 · Monthly
            </span>
            <span className="inline-flex items-center gap-1 rounded-md bg-amber-50 px-1.5 py-0.5 text-amber-700">
              <Clock size={11} /> Invoice due 05 Dec 2026
            </span>
          </div>
        </div>
        <span className="shrink-0 rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-700">
          Tax calculated
        </span>
      </div>

      <dl className="grid grid-cols-3 gap-2">
        {[
          ["Billable hours", "1,240.00"],
          ["Base amount", "18,60,000.00"],
          ["Tax (18%)", "3,34,800.00"],
        ].map(([label, value]) => (
          <div key={label} className="rounded-lg border border-gray-100 px-2.5 py-2">
            <dt className="text-[10px] text-gray-400">{label}</dt>
            <dd className="text-xs font-semibold tabular-nums text-gray-800">{label === "Billable hours" ? value : `₹${value}`}</dd>
          </div>
        ))}
      </dl>

      <div className="flex items-end justify-between gap-3">
        <div>
          <p className="text-[11px] text-gray-500">Invoice value · ready to generate</p>
          <p className="text-2xl font-semibold tabular-nums text-gray-900">₹21,94,800.00</p>
        </div>
      </div>

      <div className="mt-auto rounded-lg bg-slate-50 px-2 py-2">
        <ExampleJourney current={3} />
      </div>
    </div>
  );
}

// What the period's amount is built from: acquired timesheets + rebilled expenses + tools, then tax on top.
const EXAMPLE_BUILD_UP = [
  { icon: Table2, label: "Acquired timesheets (1,240 hrs)", amount: "₹18,60,000.00", tone: "bg-indigo-50 text-indigo-600" },
  { icon: Wallet, label: "Rebillable expenses", amount: "+ ₹0.00", tone: "bg-sky-50 text-sky-600" },
  { icon: Percent, label: "Tax from the client's tax region", amount: "+ ₹3,34,800.00", tone: "bg-amber-50 text-amber-600" },
];

function ExampleInvoiceCard() {
  return (
    <div className="flex h-full flex-col gap-3 p-4">
      <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-700">
        <Receipt size={13} /> How the invoice amount is built
      </p>
      <ul className="divide-y divide-gray-100 rounded-lg border border-gray-100">
        {EXAMPLE_BUILD_UP.map(({ icon: Icon, label, amount, tone }) => (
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
          <p className="text-[11px] text-gray-500">Invoice total</p>
          <p className="text-2xl font-semibold tabular-nums text-gray-900">₹21,94,800.00</p>
        </div>
        <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
          <Check size={12} /> Approved
        </span>
      </div>
      <p className="mt-auto rounded-md bg-slate-50 px-2.5 py-2 text-[11px] leading-snug text-gray-600">
        Only data that was acquired for this period is billed. Timesheets already claimed in an earlier period are
        locked out, so nothing is invoiced twice.
      </p>
    </div>
  );
}

/* ------------------------------------------------------------------ */

export default function BillingInvoiceGuide() {
  const { hasRole } = useAuth();
  return (
    <ARGuideAccessProvider hasRole={hasRole}>
    <div className="space-y-4" data-billing-invoice-guide>
      <ARGuideHero
        icon={Receipt}
        title="Billing & Invoicing"
        description="Everything between a signed project and an invoice in the client's inbox. You set a project's billing terms once, get them approved, and then each billing period follows the same four steps: acquire the data, calculate the tax, generate the invoice, and get it approved before it goes out."
        highlights={[
          { icon: ShieldCheck, label: "Maker and Checker.", body: "A Finance Executive prepares; a Finance Manager approves. The same person never does both." },
          { icon: Lock, label: "Nothing is billed twice.", body: "Timesheets and expenses claimed in an earlier period are locked for the next one." },
          { icon: CalendarClock, label: "Period by period.", body: "Each billing cycle of a project moves through the chain on its own." },
        ]}
        actions={[
          { label: "Project Billing Setup", icon: FolderKanban, to: `${AR}/project-billing-setup/overview` },
          { label: "Billing Data Acquisition", icon: Database, to: `${AR}/billing-data-acquisition/workspace`, variant: "outline" },
        ]}
        slides={[
          { caption: "Example: a billing period", content: <ExamplePeriodCard /> },
          { caption: "Example: what makes up an invoice", content: <ExampleInvoiceCard /> },
        ]}
      />

      <ARGuideTabs
        title="The six pages, in the order you use them"
        subtitle="Each page hands its work to the next one. A period can never skip a step."
        tabs={[
          {
            key: "setup",
            icon: FolderKanban,
            label: "1 · Project Billing Setup",
            heading: "Set the project's billing terms, once",
            body: "A four-step wizard that captures how a project is billed. It is done once per project and only repeated when the commercials change.",
            points: [
              "Project Selection — pick the project, client and billing entity.",
              "Commercial Configuration — rates, billing type (T&M, fixed price, milestone) and the resources in scope.",
              "Invoice Preferences — billing cycle, payment terms, currency and the invoice template.",
              "Review & Submit — send the setup for approval, or keep it as a draft.",
            ],
            visual: <AROrbitVisual icon={FolderKanban} around={[{ icon: Building2, tone: "text-indigo-600" }, { icon: Coins, tone: "text-amber-600" }, { icon: Receipt, tone: "text-sky-600" }]} />,
            action: { label: "Open Project Billing Setup", icon: FolderKanban, to: `${AR}/project-billing-setup/overview` },
          },
          {
            key: "approvals",
            icon: ShieldCheck,
            label: "2 · Billing Approvals",
            heading: "The Finance Manager approves the setup",
            body: "A submitted setup lands here as Pending Approval. The Checker reviews the commercials and either approves or rejects it with a reason.",
            points: [
              "Approved setups become Active and can be billed; nothing can be acquired before that.",
              "A rejected setup goes back to the Maker to correct and resubmit.",
              "A record under review is locked, so two people cannot decide it at once.",
            ],
            visual: <AROrbitVisual icon={ShieldCheck} around={[{ icon: CheckCircle2, tone: "text-emerald-600" }, { icon: XCircle, tone: "text-rose-600" }, { icon: Lock }]} />,
            action: { label: "Open Billing Approvals", icon: ShieldCheck, to: `${AR}/billing-approvals`, allowedRoles: AR_CHECKER_ROLES },
          },
          {
            key: "acquisition",
            icon: Database,
            label: "3 · Billing Data Acquisition",
            heading: "Pull in what the client is billed for",
            body: "For an active setup, each billing period opens as Ready to acquire. The workspace pulls the period's approved timesheets, rebillable expenses and tool charges into a snapshot.",
            points: [
              "Only approved timesheets for resources in the setup are offered.",
              "Timesheets claimed in an earlier period show as Already claimed and cannot be picked again.",
              "Timesheets still awaiting approval are listed as pending, so you can chase them or bill them in the next period.",
              "Acquiring freezes the snapshot — the amounts stop moving once the period is Acquired.",
            ],
            visual: <AROrbitVisual icon={Database} around={[{ icon: Table2, tone: "text-indigo-600" }, { icon: Wallet, tone: "text-sky-600" }, { icon: Lock, tone: "text-rose-500" }, { icon: Download, tone: "text-emerald-600" }]} />,
            action: { label: "Open Billing Data Acquisition", icon: Database, to: `${AR}/billing-data-acquisition/workspace` },
          },
          {
            key: "tax",
            icon: Calculator,
            label: "4 · Tax Calculation",
            heading: "Apply the tax rules to the snapshot",
            body: "The acquired snapshot is priced: the tax region and tax rules of the client's billing entity are applied to the base amount, component by component.",
            points: [
              "The tax region, components and rules come from Configuration — they are not typed in per invoice.",
              "Each component (for example CGST and SGST, or a single IGST line) is shown separately.",
              "The period becomes Tax calculated and is ready for an invoice.",
            ],
            visual: <AROrbitVisual icon={Calculator} around={[{ icon: Percent, tone: "text-amber-600" }, { icon: Landmark, tone: "text-indigo-600" }, { icon: Building2 }]} />,
            action: { label: "Open Tax Calculation", icon: Calculator, to: `${AR}/tax-calculation` },
          },
          {
            key: "generate",
            icon: FileText,
            label: "5 · Invoice Generation",
            heading: "Review the draft, then generate",
            body: "The taxed snapshot becomes a draft invoice you can read line by line. When it is right, generating it gives it an official invoice number and submits it for approval.",
            points: [
              "The draft shows the client, the period, every billed line and the tax breakdown.",
              "Software and tool charges can be included or left out before generating.",
              "A generated invoice can no longer be edited — correct it with a credit or debit note instead.",
            ],
            visual: <AROrbitVisual icon={FileText} around={[{ icon: Receipt, tone: "text-indigo-600" }, { icon: Table2 }, { icon: ShieldCheck, tone: "text-emerald-600" }]} />,
            action: { label: "Open Invoice Generation", icon: FileText, to: `${AR}/invoice-generation` },
          },
          {
            key: "invoice-approval",
            icon: Send,
            label: "6 · Invoice Approval",
            heading: "Approved, then sent to the client",
            body: "The Finance Manager checks the generated invoice against the period's data and approves or rejects it. Only an approved invoice can be sent to the client.",
            points: [
              "A rejected invoice comes back with the reason, and the period can be corrected.",
              "Once sent, the invoice shows as Sent to Client with the date and recipient.",
              "From there it belongs to Receivables & Payments: outstanding, part-paid or settled.",
            ],
            visual: <AROrbitVisual icon={Send} around={[{ icon: CheckCircle2, tone: "text-emerald-600" }, { icon: Mail, tone: "text-indigo-600" }, { icon: Banknote, tone: "text-sky-600" }]} />,
            action: { label: "Open Invoice Approval", icon: ShieldCheck, to: `${AR}/invoice-approval`, allowedRoles: AR_CHECKER_ROLES },
          },
        ]}
      />

      <ARGuideFlowChart
        title="How It Works"
        subtitle="From a project's billing terms to a paid invoice. Maker steps are in navy; the Checker's two approvals are in indigo."
        stages={[
          { icon: FolderKanban, label: "Create billing setup", who: "Maker · 4-step wizard", tone: "bg-[#0A0082] text-white" },
          { icon: ShieldCheck, label: "Billing approval", who: "Checker · approve or reject", tone: "bg-indigo-600 text-white" },
          { icon: Database, label: "Acquire period data", who: "Maker · timesheets & expenses", tone: "bg-[#0A0082] text-white" },
          { icon: Calculator, label: "Calculate tax", who: "Maker · region tax rules", tone: "bg-[#0A0082] text-white" },
          { icon: FileText, label: "Generate invoice", who: "Maker · review draft", tone: "bg-[#0A0082] text-white" },
          { icon: ShieldCheck, label: "Invoice approval", who: "Checker · final check", tone: "bg-indigo-600 text-white" },
        ]}
        outcomes={{
          label: "Result",
          items: [
            { icon: Send, label: "Sent to the client", tone: "bg-emerald-600 text-white" },
            { icon: Banknote, label: "Tracked as a receivable", tone: "bg-sky-600 text-white" },
            { icon: Undo2, label: "Corrected by credit / debit note", tone: "bg-violet-600 text-white" },
          ],
        }}
        loop={{
          icon: Undo2,
          label: "Rejected at either gate",
          body: "A rejected billing setup or invoice returns to the Maker with the Checker's reason. Fix the setup or the period's data and send it through again — nothing moves forward until the gate is passed.",
          tags: ["Rejected", "Back to Maker"],
        }}
        footnote="A period cannot skip a step: no acquisition without an active setup, no tax without a snapshot, no invoice without tax."
      />

      <ARGuideStatusTable
        title="Statuses you will see"
        subtitle="The same vocabulary runs through the billing setup, the period and the invoice."
        columns={["Status", "What it means", "Who acts next"]}
        rows={[
          { label: "Draft", tone: "border-slate-200 bg-slate-50 text-slate-600", meaning: "A billing setup started in the wizard but not submitted.", youCan: "Maker — finish and submit it." },
          { label: "Pending Approval", tone: "border-amber-200 bg-amber-50 text-amber-700", meaning: "A setup or invoice is waiting on the Finance Manager.", youCan: "Checker — approve or reject with a reason." },
          { label: "Rejected", tone: "border-rose-200 bg-rose-50 text-rose-700", meaning: "The Checker sent it back; the reason is on the record.", youCan: "Maker — correct it and resubmit." },
          { label: "Approved / Active", tone: "border-emerald-200 bg-emerald-50 text-emerald-700", meaning: "The setup is live, so its periods can be billed.", youCan: "Maker — acquire the next period." },
          { label: "Ready to acquire", tone: "border-[#0A0082]/20 bg-[#0A0082]/5 text-[#0A0082]", meaning: "A billing period has opened and its data is waiting.", youCan: "Maker — acquire timesheets and expenses." },
          { label: "Acquired", tone: "border-blue-200 bg-blue-50 text-blue-700", meaning: "The period's snapshot is frozen at the billed amounts.", youCan: "Maker — calculate the tax." },
          { label: "Tax calculated", tone: "border-amber-200 bg-amber-50 text-amber-700", meaning: "Tax components have been applied to the snapshot.", youCan: "Maker — review and generate the invoice." },
          { label: "Invoiced", tone: "border-emerald-200 bg-emerald-50 text-emerald-700", meaning: "An official invoice exists for the period.", youCan: "Checker — approve it, then it is sent." },
          { label: "Sent to Client", tone: "border-emerald-200 bg-emerald-50 text-emerald-700", meaning: "The invoice has been delivered, with date and recipient recorded.", youCan: "Finance — track it in Receivables & Payments." },
          { label: "Cancelled", tone: "border-slate-200 bg-slate-50 text-slate-500", meaning: "The period was closed without being billed.", youCan: "No action; bill the work in a later period." },
        ]}
      />

      <ARGuideCardGrid
        title="What you see on these pages"
        subtitle="The cards, columns and controls that repeat across Billing & Invoicing."
        items={[
          { icon: Table2, tone: "bg-indigo-50 text-indigo-600", title: "KPI status tabs", body: "The cards above each table are also filters — click Pending Approval to see only those records." },
          { icon: Lock, tone: "bg-rose-50 text-rose-600", title: "Already claimed", body: "Timesheet rows locked because an earlier period billed them. They are shown so the total can be reconciled, never re-billed." },
          { icon: Clock, tone: "bg-amber-50 text-amber-600", title: "Pending timesheets", body: "Approved-but-not-yet-submitted work for the period. Acquire without them and they roll into the next period." },
          { icon: Percent, tone: "bg-sky-50 text-sky-600", title: "Tax breakdown", body: "Each tax component on its own line, from the client entity's tax region — not typed in per invoice." },
          { icon: FileText, tone: "bg-violet-50 text-violet-600", title: "Lifecycle stepper", body: "On an invoice, the four-stage bar — Acquired, Tax calculated, Draft review, Official invoice — with links back." },
          { icon: AlertTriangle, tone: "bg-orange-50 text-orange-600", title: "Record lock notice", body: "Shown when someone else is reviewing a record, so two approvers never decide the same one." },
        ]}
      />

      <ARGuideMoreList
        title="See what's more"
        items={[
          { icon: FolderKanban, title: "Project Billing Setup", body: "Every project's billing configuration, and the wizard to create a new one.", to: `${AR}/project-billing-setup/overview`, linkLabel: "Open" },
          { icon: Database, title: "Billing Data Acquisition", body: "The period workspace: acquire timesheets and expenses, then move to tax and invoice.", to: `${AR}/billing-data-acquisition/workspace`, linkLabel: "Open" },
          { icon: FileText, title: "Invoice Generation", body: "Draft invoices waiting to be reviewed and generated.", to: `${AR}/invoice-generation`, linkLabel: "Open" },
          { icon: Banknote, title: "Outstanding Receivables", body: "Where an invoice goes after it is sent: what the client owes and when it is due.", to: `${AR}/receivables`, linkLabel: "Open", allowedRoles: AR_FINANCE_ROLES },
          { icon: Undo2, title: "Credit & Debit Notes", body: "The way to correct a generated invoice — it can no longer be edited.", to: `${AR}/adjustment-notes`, linkLabel: "Open", allowedRoles: AR_FINANCE_ROLES },
          { icon: BookOpenText, title: "Configuration", body: "Company profile, tax regions, tax components and rules that the billing chain reads from.", to: `${AR}/master-data`, linkLabel: "Open", allowedRoles: AR_MAKER_ROLES },
        ]}
      />
    </div>
    </ARGuideAccessProvider>
  );
}

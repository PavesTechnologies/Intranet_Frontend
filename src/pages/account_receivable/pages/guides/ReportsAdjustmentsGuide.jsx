import React from "react";
import {
  BarChart3,
  BookOpen,
  CheckCircle2,
  Clock,
  Eye,
  FileMinus,
  FilePlus,
  FileText,
  Gauge,
  Layers,
  Lock,
  ScanSearch,
  ShieldCheck,
  Undo2,
  XCircle,
} from "lucide-react";

import { useAuth } from "../../../../contexts/AuthContext";
import { AR_CHECKER_ROLES, AR_FINANCE_ROLES } from "../../../../config/sidebarConfig";
import {
  ARGuideAccessProvider,
  ARGuideCardGrid,
  ARGuideFlowChart,
  ARGuideHero,
  ARGuideMoreList,
  ARGuideStatusTable,
  ARGuideTabs,
  AROrbitVisual,
} from "../../components/guide/ARGuideSections";
import GuideExample from "./GuideExample";

/**
 * How It Works for Reports & Adjustments.
 *
 *  - Aging & Customer Ledger (/outstanding-receivables, /customer-ledger): read-only reports.
 *  - Credit & Debit Notes (/adjustment-notes): credit notes, debit notes and write-offs, maker-checker.
 *  - Reconciliation (/operations/reconciliation): read-only checks, Finance Manager only.
 * Labels follow components/reporting/ReportingUI.jsx, services/receivablesReportingService.js,
 * services/receivableAdjustmentService.js and pages/operations/Reconciliation.jsx.
 */

const AR = "/account-receivable";

export default function ReportsAdjustmentsGuide() {
  const { hasRole } = useAuth();
  return (
    <ARGuideAccessProvider hasRole={hasRole}>
      <div className="space-y-4" data-ar-guide="reports-adjustments">
        <ARGuideHero
          icon={BarChart3}
          title="Reports & Adjustments"
          description="Shows what clients owe and how fast they pay, and is the only way to change an invoice once it has been issued. The reports are read-only. A correction is a credit note, debit note or write-off that a second Finance Manager approves before it touches the balance."
          highlights={[
            { icon: Eye, label: "Reports never change data.", body: "Aging, the ledger, collection performance and reconciliation only read." },
            { icon: ShieldCheck, label: "Two people per correction.", body: "Whoever raises a note cannot approve it." },
            { icon: Layers, label: "Currencies kept apart.", body: "Amounts are shown per currency and never added together." },
          ]}
          actions={[
            { label: "Aging & Customer Ledger", icon: BarChart3, to: `${AR}/outstanding-receivables`, allowedRoles: AR_FINANCE_ROLES },
            { label: "Credit & Debit Notes", icon: Undo2, to: `${AR}/adjustment-notes`, variant: "outline", allowedRoles: AR_FINANCE_ROLES },
          ]}
          slides={[
            {
              caption: "Example: the aging buckets",
              content: (
                <GuideExample
                  eyebrow="Example aging view"
                  title="Outstanding by days overdue"
                  icon={BarChart3}
                  rows={[
                    { icon: Clock, label: "Not Yet Due", tone: "bg-emerald-50 text-emerald-600" },
                    { icon: Clock, label: "1-30 Days", tone: "bg-sky-50 text-sky-600" },
                    { icon: Clock, label: "31-60 Days", tone: "bg-amber-50 text-amber-600" },
                    { icon: Clock, label: "61-90 Days", tone: "bg-orange-50 text-orange-600" },
                    { icon: Clock, label: "Above 90 Days", tone: "bg-rose-50 text-rose-600" },
                  ]}
                  footer="Click a bucket on the Aging Dashboard to open the invoices in it."
                />
              ),
            },
          ]}
        />

        <ARGuideTabs
          title="The pages, and what each is for"
          subtitle="Two read-only report areas and one place to correct issued invoices."
          tabs={[
            {
              key: "aging",
              icon: BarChart3,
              label: "1 · Aging",
              heading: "How long invoices have been unpaid",
              body: "Aging groups every open invoice by how far past its due date it is. The Aging Dashboard sums the buckets; Customer Aging, Invoice Aging and Overdue Invoices list the detail.",
              points: [
                "Buckets: Not Yet Due, 1-30 Days, 31-60 Days, 61-90 Days and Above 90 Days.",
                "The dashboard shows total outstanding, total overdue and the top five customers by overdue amount.",
                "Click a bucket to open its invoices; click a customer to open their ledger.",
              ],
              visual: <AROrbitVisual icon={BarChart3} around={[{ icon: Clock, tone: "text-amber-600" }, { icon: FileText, tone: "text-indigo-600" }, { icon: Layers, tone: "text-sky-600" }]} />,
              action: { label: "Open the Aging Dashboard", icon: BarChart3, to: `${AR}/outstanding-receivables`, allowedRoles: AR_FINANCE_ROLES },
            },
            {
              key: "ledger",
              icon: BookOpen,
              label: "2 · Customer Ledger",
              heading: "Everything that happened on one customer's account",
              body: "The ledger lists a customer's transactions in order, with the balance after each one.",
              points: [
                "Invoice Issued, Payment Allocated, Payment Unallocated and Payment Reversed.",
                "TDS Deducted and TDS Reversed.",
                "Credit Note, Debit Note, Write-off and Adjustment Cancelled — only once approved.",
              ],
              visual: <AROrbitVisual icon={BookOpen} around={[{ icon: FileText, tone: "text-indigo-600" }, { icon: CheckCircle2, tone: "text-emerald-600" }, { icon: Undo2, tone: "text-violet-600" }]} />,
              action: { label: "Open the Customer Ledger", icon: BookOpen, to: `${AR}/outstanding-receivables/ledger`, allowedRoles: AR_FINANCE_ROLES },
            },
            {
              key: "performance",
              icon: Gauge,
              label: "3 · Collection Performance",
              heading: "How quickly clients pay",
              body: "A tab of the same report area that measures collection over a period.",
              points: [
                "Cash Collected and Cash Applied.",
                "Collection Rate and DSO (days sales outstanding).",
                "Average and median days to pay, and how much was paid by the due date.",
              ],
              visual: <AROrbitVisual icon={Gauge} around={[{ icon: BarChart3, tone: "text-indigo-600" }, { icon: Clock, tone: "text-amber-600" }, { icon: CheckCircle2, tone: "text-emerald-600" }]} />,
              action: { label: "Open Collection Performance", icon: Gauge, to: `${AR}/outstanding-receivables/collection-performance`, allowedRoles: AR_FINANCE_ROLES },
            },
            {
              key: "notes",
              icon: Undo2,
              label: "4 · Credit & Debit Notes",
              heading: "Correct an issued invoice",
              body: "An issued invoice cannot be edited. Instead, a Finance user raises a note against it and a Finance Manager approves it.",
              points: [
                "Credit note — reduces what the client owes. Debit note — adds to it. Write-off — clears an amount that will not be collected.",
                "The invoice must still have an outstanding balance; a write-off cannot exceed it.",
                "The amount must be above zero, and the document date cannot be in the future. GST is added at the invoice's own rates.",
                "Approved notes change the balance, appear in the ledger and are reported in GSTR-1. A note in a filed GST return cannot be cancelled.",
              ],
              visual: <AROrbitVisual icon={Undo2} around={[{ icon: FileMinus, tone: "text-emerald-600" }, { icon: FilePlus, tone: "text-amber-600" }, { icon: XCircle, tone: "text-rose-600" }, { icon: ShieldCheck, tone: "text-indigo-600" }]} />,
              action: { label: "Open Credit & Debit Notes", icon: Undo2, to: `${AR}/adjustment-notes`, allowedRoles: AR_FINANCE_ROLES },
            },
            {
              key: "reconciliation",
              icon: ScanSearch,
              label: "5 · Reconciliation",
              heading: "Find what does not add up",
              body: "A Finance Manager runs a set of billing and payment checks. Each problem is listed as a finding with its severity and the record it concerns.",
              points: [
                "Severities: Critical, High, Medium and Low.",
                "Nothing is corrected automatically — fix the record through its own page, for example Payment Tracking.",
                "A finding stays Open until the record is corrected, then disappears from the list.",
              ],
              visual: <AROrbitVisual icon={ScanSearch} around={[{ icon: FileText, tone: "text-indigo-600" }, { icon: XCircle, tone: "text-rose-600" }, { icon: CheckCircle2, tone: "text-emerald-600" }]} />,
              action: { label: "Open Reconciliation", icon: ScanSearch, to: `${AR}/operations/reconciliation`, allowedRoles: AR_CHECKER_ROLES },
            },
          ]}
        />

        <ARGuideFlowChart
          title="How a correction works"
          subtitle="From spotting a problem to a corrected balance. The Finance Manager's step is in indigo."
          stages={[
            { icon: BarChart3, label: "Spot it in a report", who: "Aging · ledger · reconciliation", tone: "bg-[#0A0082] text-white" },
            {
              label: "Raise a note",
              choices: [
                { icon: FileMinus, label: "Credit note", tone: "bg-emerald-600 text-white" },
                { icon: FilePlus, label: "Debit note", tone: "bg-amber-600 text-white" },
                { icon: XCircle, label: "Write-off", tone: "bg-rose-600 text-white" },
              ],
            },
            { icon: Clock, label: "Pending Approval", who: "No effect on the balance yet", tone: "bg-[#0A0082] text-white" },
            { icon: ShieldCheck, label: "Approve or reject", who: "Another Finance Manager", tone: "bg-indigo-600 text-white" },
          ]}
          outcomes={{
            label: "When approved",
            items: [
              { icon: Layers, label: "Balance updated", tone: "bg-emerald-600 text-white" },
              { icon: BookOpen, label: "Shown in the ledger", tone: "bg-sky-600 text-white" },
              { icon: FileText, label: "Reported in GSTR-1", tone: "bg-violet-600 text-white" },
            ],
          }}
          loop={{
            icon: Undo2,
            label: "Rejected, or approved by mistake",
            body: "A rejected note stays rejected — raise a new one if a correction is still needed. A Finance Manager can cancel an approved note, unless it is already in a filed GST return.",
            tags: ["Rejected", "Cancelled"],
          }}
          footnote="The person who raised a note can never approve, reject or cancel it."
        />

        <ARGuideStatusTable
          title="Statuses you will see"
          subtitle="Credit notes, debit notes and write-offs share these statuses. Reports have none of their own."
          rows={[
            { label: "Pending Approval", tone: "border-amber-200 bg-amber-50 text-amber-700", meaning: "The note is raised and waiting. It does not change the balance yet.", youCan: "Finance Manager (not the maker) — approve or reject." },
            { label: "Approved", tone: "border-emerald-200 bg-emerald-50 text-emerald-700", meaning: "The note is applied to the invoice's balance and the ledger.", youCan: "Finance Manager — cancel it if it was wrong." },
            { label: "Rejected", tone: "border-rose-200 bg-rose-50 text-rose-700", meaning: "The note was turned down and has no effect.", youCan: "Raise a new note if a correction is still needed." },
            { label: "Cancelled", tone: "border-slate-200 bg-slate-50 text-slate-500", meaning: "An approved note was reversed; the ledger shows Adjustment Cancelled.", youCan: "No action." },
            { label: "Open (finding)", tone: "border-rose-200 bg-rose-50 text-rose-700", meaning: "A reconciliation check found a problem on a record.", youCan: "Correct the record on its own page." },
          ]}
        />

        <ARGuideCardGrid
          title="Good to know"
          items={[
            { icon: Eye, tone: "bg-sky-50 text-sky-600", title: "Read-only reports", body: "Aging, the ledger and collection performance cannot change anything. They carry a read-only note to say so." },
            { icon: Layers, tone: "bg-indigo-50 text-indigo-600", title: "Per currency", body: "Totals are shown separately for each currency — USD and INR are never added together." },
            { icon: Lock, tone: "bg-rose-50 text-rose-600", title: "Maker ≠ checker", body: "Approve is disabled for the person who raised the note: another Finance Manager has to decide it." },
            { icon: ScanSearch, tone: "bg-amber-50 text-amber-600", title: "Reconciliation is Finance Manager only", body: "Finance Executives do not see it in the menu." },
          ]}
        />

        <ARGuideMoreList
          title="See what's more"
          items={[
            { icon: BarChart3, title: "Aging & Customer Ledger", body: "Aging buckets, overdue invoices, customer ledgers and collection performance.", to: `${AR}/outstanding-receivables`, allowedRoles: AR_FINANCE_ROLES },
            { icon: Undo2, title: "Credit & Debit Notes", body: "Raise and approve corrections to issued invoices.", to: `${AR}/adjustment-notes`, allowedRoles: AR_FINANCE_ROLES },
            { icon: ScanSearch, title: "Reconciliation", body: "Billing and payment checks, with each finding's record.", to: `${AR}/operations/reconciliation`, allowedRoles: AR_CHECKER_ROLES },
            { icon: FileText, title: "Outstanding Receivables", body: "Today's open invoices, where most follow-up starts.", to: `${AR}/receivables`, allowedRoles: AR_FINANCE_ROLES },
          ]}
        />
      </div>
    </ARGuideAccessProvider>
  );
}

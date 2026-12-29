import React from "react";
import {
  AlarmClock,
  Ban,
  BellRing,
  CalendarDays,
  CheckCircle2,
  FileText,
  Handshake,
  Mail,
  PauseCircle,
  Play,
  RotateCcw,
  Settings2,
  ShieldAlert,
  UserCheck,
} from "lucide-react";

import { useAuth } from "../../../../contexts/AuthContext";
import { AR_FINANCE_ROLES } from "../../../../config/sidebarConfig";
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
 * How It Works for Collections & Reminders.
 *
 * Covers Payment Reminders only (/payment-reminders, Finance roles) — the one page this group lists in
 * the sidebar: policy-driven email reminders per invoice, the reminder job, the calendar and escalations.
 * Policy, the job and escalation handling are the Finance Manager's; sending, scheduling and raising
 * escalations are open to both Finance roles. Reminders & Collections (/collections) is not in the menu,
 * so the guide does not send users there.
 * Labels and rules follow components/reminders/ReminderUI.jsx and services/paymentReminderService.js.
 */

const AR = "/account-receivable";
const REMINDERS = `${AR}/payment-reminders`;

export default function CollectionsRemindersGuide() {
  const { hasRole } = useAuth();
  return (
    <ARGuideAccessProvider hasRole={hasRole}>
      <div className="space-y-4" data-ar-guide="collections-reminders">
        <ARGuideHero
          icon={BellRing}
          title="Collections & Reminders"
          description="Keeps clients reminded before and after an invoice falls due, and gives long-overdue accounts an owner. A Finance Manager sets the reminder policy once; from then on the reminder job sends what is due, Finance staff handle the exceptions, and long-overdue invoices escalate to a Finance Manager."
          highlights={[
            { icon: Settings2, label: "Policy first.", body: "Until a Finance Manager saves the reminder policy, automatic sending stays off." },
            { icon: Ban, label: "Never reminds by mistake.", body: "Paid, unsent and paused invoices are skipped, with the reason shown on the row." },
            { icon: ShieldAlert, label: "Escalates on time.", body: "Invoices overdue past the policy's limit escalate to a Finance Manager." },
          ]}
          actions={[
            { label: "Payment Reminders", icon: BellRing, to: REMINDERS, allowedRoles: AR_FINANCE_ROLES },
          ]}
          slides={[
            {
              caption: "Example: one invoice's reminders",
              content: (
                <GuideExample
                  eyebrow="Example reminder schedule"
                  title="Invoice due 30 Nov"
                  icon={CalendarDays}
                  rows={[
                    { icon: Mail, label: "7 days before due", value: "Sent", tone: "bg-emerald-50 text-emerald-600" },
                    { icon: Mail, label: "On the due date", value: "Sent", tone: "bg-emerald-50 text-emerald-600" },
                    { icon: AlarmClock, label: "3 days overdue", value: "Scheduled", tone: "bg-indigo-50 text-indigo-600" },
                    { icon: PauseCircle, label: "Client promised to pay", value: "Paused", tone: "bg-amber-50 text-amber-600" },
                  ]}
                  footer="The reminder points come from the policy (days before or after the due date). A promise to pay can pause them."
                />
              ),
            },
          ]}
        />

        <ARGuideTabs
          title="How the work is split"
          subtitle="The policy sets the rules, the job sends what is due, and Finance handles the exceptions and escalations."
          tabs={[
            {
              key: "policy",
              icon: Settings2,
              label: "1 · Reminder policy",
              heading: "A Finance Manager sets the rules once",
              body: "Payment Reminders › Policy holds the rules every automatic reminder follows. Only a Finance Manager can change it; everyone else sees it read-only.",
              points: [
                "Reminder points in days relative to the due date — for example 7 days before, on the day, and 3, 7 and 15 days after.",
                "Minimum days between reminders, the most reminders per invoice, and how many times a failed send is retried.",
                "Whether reminders pause while the client has an active payment commitment.",
                "After how many days overdue an invoice escalates, and the three email templates.",
              ],
              visual: <AROrbitVisual icon={Settings2} around={[{ icon: CalendarDays, tone: "text-indigo-600" }, { icon: FileText, tone: "text-sky-600" }, { icon: ShieldAlert, tone: "text-rose-600" }]} />,
              action: { label: "Open the policy", icon: Settings2, to: `${REMINDERS}/policy`, allowedRoles: AR_FINANCE_ROLES },
            },
            {
              key: "job",
              icon: Play,
              label: "2 · The reminder job",
              heading: "Due reminders go out on their own",
              body: "The reminder job checks each sent invoice against the policy and sends what is due. A Finance Manager can also start it with Run Reminder Job on the dashboard.",
              points: [
                "Only invoices that were sent to the client and have a due date are reminded.",
                "Fully paid invoices, invoices at their maximum, and invoices reminded too recently are skipped.",
                "A Sent reminder means the mail provider accepted it — inbox delivery is not confirmed.",
                "A failed send is retried up to the policy's limit and then shows as Failed.",
              ],
              visual: <AROrbitVisual icon={Play} around={[{ icon: Mail, tone: "text-indigo-600" }, { icon: CheckCircle2, tone: "text-emerald-600" }, { icon: RotateCcw, tone: "text-amber-600" }]} />,
              action: { label: "Open the dashboard", icon: BellRing, to: REMINDERS, allowedRoles: AR_FINANCE_ROLES },
            },
            {
              key: "manual",
              icon: Mail,
              label: "3 · Invoices & calendar",
              heading: "Send, schedule or stop a reminder yourself",
              body: "Invoices lists every invoice with its reminder stage — Before due, Due today or Overdue — and the Calendar shows what goes out by month, week or day.",
              points: [
                "Send now, schedule a reminder, or escalate an invoice from its row.",
                "A Scheduled or Failed reminder can be sent now, retried, rescheduled or cancelled.",
                "When an invoice cannot be reminded, the reason is shown. Only Commitment active and Too soon can be overridden, and an override needs a reason.",
              ],
              visual: <AROrbitVisual icon={CalendarDays} around={[{ icon: Mail, tone: "text-indigo-600" }, { icon: AlarmClock, tone: "text-amber-600" }, { icon: Ban, tone: "text-rose-600" }]} />,
              action: { label: "Open reminder invoices", icon: FileText, to: `${REMINDERS}/invoices`, allowedRoles: AR_FINANCE_ROLES },
            },
            {
              key: "escalations",
              icon: ShieldAlert,
              label: "4 · Escalations",
              heading: "Long-overdue invoices get a Finance Manager",
              body: "An invoice escalates automatically once it passes the policy's days overdue, or when someone escalates it by hand. Escalations are worked on their own tab.",
              points: [
                "A Finance Manager assigns or reassigns the escalation, acknowledges it and resolves it.",
                "Status runs Open → Acknowledged → Resolved.",
                "An invoice that already has an escalation cannot be escalated again.",
              ],
              visual: <AROrbitVisual icon={ShieldAlert} around={[{ icon: UserCheck, tone: "text-indigo-600" }, { icon: CheckCircle2, tone: "text-emerald-600" }, { icon: AlarmClock, tone: "text-rose-600" }]} />,
              action: { label: "Open escalations", icon: ShieldAlert, to: `${REMINDERS}/escalations`, allowedRoles: AR_FINANCE_ROLES },
            },
          ]}
        />

        <ARGuideFlowChart
          title="How It Works"
          subtitle="From the policy to a resolved account. Finance Manager steps are in indigo."
          stages={[
            { icon: Settings2, label: "Set the policy", who: "Finance Manager", tone: "bg-indigo-600 text-white" },
            { icon: Play, label: "Reminder job sends", who: "Automatic · or Run Reminder Job", tone: "bg-[#0A0082] text-white" },
            { icon: Mail, label: "Handle exceptions", who: "Finance · send, retry, reschedule", tone: "bg-[#0A0082] text-white" },
            { icon: ShieldAlert, label: "Escalate overdue", who: "Automatic or by hand", tone: "bg-[#0A0082] text-white" },
            { icon: UserCheck, label: "Work the escalation", who: "Finance Manager · assign, resolve", tone: "bg-indigo-600 text-white" },
          ]}
          outcomes={{
            label: "Result",
            items: [
              { icon: CheckCircle2, label: "Paid — reminders stop", tone: "bg-emerald-600 text-white" },
              { icon: Handshake, label: "Promise to pay", tone: "bg-sky-600 text-white" },
              { icon: ShieldAlert, label: "Escalation resolved", tone: "bg-violet-600 text-white" },
            ],
          }}
          loop={{
            icon: RotateCcw,
            label: "A reminder that fails or is not allowed",
            body: "A failed send is retried up to the policy's limit and can be retried by hand. A reminder that is not allowed shows why; only an active commitment or a too-recent reminder can be overridden, with a reason.",
            tags: ["Failed", "Skipped", "Override with reason"],
          }}
          footnote="Reminders only go to invoices that were sent to the client, have a due date and still have something to pay."
        />

        <ARGuideStatusTable
          title="Statuses you will see"
          subtitle="Reminders and escalations each have their own statuses."
          rows={[
            { label: "Scheduled", tone: "border-indigo-200 bg-indigo-50 text-indigo-700", meaning: "A reminder is queued for its date.", youCan: "Finance — send it now, reschedule or cancel it." },
            { label: "Sent", tone: "border-emerald-200 bg-emerald-50 text-emerald-700", meaning: "The mail provider accepted the email. Delivery to the inbox is not confirmed.", youCan: "No action." },
            { label: "Sending (outcome unknown)", tone: "border-amber-200 bg-amber-50 text-amber-700", meaning: "A send started but its result never came back.", youCan: "Check the mailbox before sending again." },
            { label: "Simulated — not sent", tone: "border-slate-200 bg-slate-50 text-slate-600", meaning: "The environment simulates email; nothing reached the client.", youCan: "No action." },
            { label: "Failed", tone: "border-rose-200 bg-rose-50 text-rose-700", meaning: "Sending failed after the allowed attempts.", youCan: "Finance — retry, reschedule or cancel." },
            { label: "Skipped", tone: "border-slate-200 bg-slate-50 text-slate-600", meaning: "The invoice was not eligible when the reminder was due; the reason is shown.", youCan: "Fix the cause, or override where allowed." },
            { label: "Cancelled", tone: "border-slate-200 bg-slate-50 text-slate-500", meaning: "Someone cancelled the reminder.", youCan: "No action." },
            { label: "Open / Acknowledged / Resolved", tone: "border-rose-200 bg-rose-50 text-rose-700", meaning: "An escalation's progress, from raised to closed.", youCan: "Finance Manager — assign, acknowledge, resolve." },
          ]}
        />

        <ARGuideCardGrid
          title="Why an invoice is not reminded"
          subtitle="Shown on the invoice's row. Only the last two can be overridden."
          items={[
            { icon: FileText, tone: "bg-slate-100 text-slate-600", title: "Invoice not sent / No due date", body: "An invoice is reminded only after it has been sent to the client and has a due date." },
            { icon: CheckCircle2, tone: "bg-emerald-50 text-emerald-600", title: "Fully paid", body: "Nothing is owed, so reminders stop." },
            { icon: Ban, tone: "bg-rose-50 text-rose-600", title: "Maximum reached / No recipient", body: "The policy's limit was reached, or the client has no email address to send to." },
            { icon: ShieldAlert, tone: "bg-orange-50 text-orange-600", title: "Held for Finance Review", body: "A TDS claim on the invoice is under review, so reminders wait." },
            { icon: PauseCircle, tone: "bg-amber-50 text-amber-600", title: "Commitment active (Paused)", body: "The client has an active promise to pay. Can be overridden with a reason." },
            { icon: AlarmClock, tone: "bg-sky-50 text-sky-600", title: "Too soon", body: "The last reminder was sent within the policy's minimum gap. Can be overridden with a reason." },
          ]}
        />

        <ARGuideMoreList
          title="See what's more"
          items={[
            { icon: BellRing, title: "Payment Reminders", body: "Dashboard, invoices, calendar, escalations and the policy.", to: REMINDERS, allowedRoles: AR_FINANCE_ROLES },
            { icon: Handshake, title: "Promise-to-Pay", body: "Client payment commitments, which can pause reminders.", to: `${AR}/promise-to-pay`, allowedRoles: AR_FINANCE_ROLES },
            { icon: FileText, title: "Outstanding Receivables", body: "Open invoices and their outstanding balances.", to: `${AR}/receivables`, allowedRoles: AR_FINANCE_ROLES },
          ]}
        />
      </div>
    </ARGuideAccessProvider>
  );
}

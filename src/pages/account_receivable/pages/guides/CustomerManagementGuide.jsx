import React from "react";
import {
  AlertCircle,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  Inbox,
  Lock,
  Mail,
  MailCheck,
  MessageSquareWarning,
  Play,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  UserCheck,
  XCircle,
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
 * How It Works for Customer Management (Finance roles).
 *
 *  - Incoming Client Emails: replies to sent invoices from the AR mailbox (services/incomingEmailService.js).
 *    "Payment Completed" becomes a Payment Confirmation; "Payment Not Completed" opens a Customer Issue.
 *  - Customer Follow-ups: scheduled customer contact; completing one never changes a balance
 *    (services/customerFollowUpService.js).
 *  - Customer Issues: resolve → (approve) → send → close (pages/CustomerIssueDetail.jsx).
 */

const AR = "/account-receivable";

export default function CustomerManagementGuide() {
  const { hasRole } = useAuth();
  return (
    <ARGuideAccessProvider hasRole={hasRole}>
      <div className="space-y-4" data-ar-guide="customer-management">
        <ARGuideHero
          icon={Inbox}
          title="Customer Management"
          description="Every conversation with a client about what they owe. Their replies to invoices come into one inbox and are sorted automatically: a client who says they paid becomes a payment confirmation to verify, and a client with a problem becomes an issue to resolve. Follow-ups keep track of who you need to contact and when."
          highlights={[
            { icon: Mail, label: "One inbox.", body: "Replies to sent invoices are pulled from the AR mailbox and matched to the invoice." },
            { icon: AlertCircle, label: "Nothing slips.", body: "An email the system cannot sort goes to Manual Review for a person to decide." },
            { icon: ShieldCheck, label: "Checked answers.", body: "Where approval is configured, a resolution is approved by another Finance Manager before it is sent." },
          ]}
          actions={[
            { label: "Incoming Client Emails", icon: Inbox, to: `${AR}/incoming-emails`, allowedRoles: AR_FINANCE_ROLES },
            { label: "Customer Follow-ups", icon: CalendarClock, to: `${AR}/customer-follow-ups`, variant: "outline", allowedRoles: AR_FINANCE_ROLES },
          ]}
          slides={[
            {
              caption: "Example: where a client's reply goes",
              content: (
                <GuideExample
                  eyebrow="Example — sorting a reply"
                  title="A client answers an invoice email"
                  icon={Mail}
                  rows={[
                    { icon: MailCheck, label: "\u201cWe paid it yesterday\u201d", value: "Payment Confirmation", tone: "bg-emerald-50 text-emerald-600" },
                    { icon: MessageSquareWarning, label: "\u201cThe PO number is missing\u201d", value: "Customer Issue", tone: "bg-rose-50 text-rose-600" },
                    { icon: Search, label: "Can't tell which invoice", value: "Manual Review", tone: "bg-amber-50 text-amber-600" },
                    { icon: XCircle, label: "Out-of-office reply", value: "Dismiss — Ignored", tone: "bg-slate-100 text-slate-600" },
                  ]}
                  footer="A reply to a follow-up email is linked to that follow-up as a Follow-up reply."
                />
              ),
            },
          ]}
        />

        <ARGuideTabs
          title="The pages, and what each is for"
          subtitle="The inbox sorts client replies; follow-ups and issues are where Finance acts on them."
          tabs={[
            {
              key: "inbox",
              icon: Inbox,
              label: "1 · Incoming Client Emails",
              heading: "Client replies, sorted for you",
              body: "Sync Inbox pulls replies from the AR mailbox. Each email is matched to an invoice and classified as Payment Completed, Payment Not Completed or Unclassified.",
              points: [
                "Payment Completed creates a payment confirmation for Finance to verify.",
                "Payment Not Completed opens a customer issue.",
                "An email that cannot be matched or classified goes to Manual Review: pick the invoice and classification, retry a failed one, or dismiss it as not an AR reply.",
              ],
              visual: <AROrbitVisual icon={Inbox} around={[{ icon: RefreshCw, tone: "text-indigo-600" }, { icon: MailCheck, tone: "text-emerald-600" }, { icon: MessageSquareWarning, tone: "text-rose-600" }, { icon: Search, tone: "text-amber-600" }]} />,
              action: { label: "Open Incoming Client Emails", icon: Inbox, to: `${AR}/incoming-emails`, allowedRoles: AR_FINANCE_ROLES },
            },
            {
              key: "followups",
              icon: CalendarClock,
              label: "2 · Customer Follow-ups",
              heading: "Who to contact, and when",
              body: "A follow-up is a scheduled contact with a customer — a call, an email or a meeting — optionally tied to an invoice or a promise to pay. Completing one never changes a balance.",
              points: [
                "Customer, date, channel and subject are required.",
                "Start it, then Complete it with the outcome — or Cancel it with a reason. Completed and Cancelled are final.",
                "Edit / Reschedule while it is open, and send its email from the follow-up itself.",
                "Each follow-up shows whether it is Overdue, Due Today or Upcoming.",
              ],
              visual: <AROrbitVisual icon={CalendarClock} around={[{ icon: Play, tone: "text-indigo-600" }, { icon: CheckCircle2, tone: "text-emerald-600" }, { icon: Mail, tone: "text-sky-600" }]} />,
              action: { label: "Open Customer Follow-ups", icon: CalendarClock, to: `${AR}/customer-follow-ups`, allowedRoles: AR_FINANCE_ROLES },
            },
            {
              key: "issues",
              icon: MessageSquareWarning,
              label: "3 · Customer Issues",
              heading: "A problem that is holding up payment",
              body: "When a client says they cannot pay because of something on the invoice — a missing PO, wrong tax details, a correction — the issue is tracked until they have an answer.",
              points: [
                "Assign it, set it Under Review or Action Required while you investigate.",
                "Record the resolution. Where approval is configured, a Finance Manager who did not record it approves it.",
                "Send the resolution email to the client, then close the issue. Closing without a response needs a reason.",
                "Categories: Payment Pending, Invoice Correction, Tax Details, PO Missing, Clarification, Other.",
              ],
              visual: <AROrbitVisual icon={MessageSquareWarning} around={[{ icon: UserCheck, tone: "text-indigo-600" }, { icon: ShieldCheck, tone: "text-emerald-600" }, { icon: Send, tone: "text-sky-600" }]} />,
              action: { label: "Open Customer Issues", icon: MessageSquareWarning, to: `${AR}/customer-issues`, allowedRoles: AR_FINANCE_ROLES },
            },
          ]}
        />

        <ARGuideFlowChart
          title="How It Works"
          subtitle="From a client's reply to a closed conversation. The Finance Manager's step is in indigo."
          stages={[
            { icon: RefreshCw, label: "Sync the inbox", who: "Finance · replies to invoices", tone: "bg-[#0A0082] text-white" },
            {
              label: "Sorted into",
              choices: [
                { icon: MailCheck, label: "Payment confirmation", tone: "bg-emerald-600 text-white" },
                { icon: MessageSquareWarning, label: "Customer issue", tone: "bg-rose-600 text-white" },
                { icon: Search, label: "Manual review", tone: "bg-amber-600 text-white" },
              ],
            },
            { icon: ClipboardCheck, label: "Record the resolution", who: "Finance", tone: "bg-[#0A0082] text-white" },
            { icon: ShieldCheck, label: "Approve", who: "Another Finance Manager · if configured", tone: "bg-indigo-600 text-white" },
            { icon: Send, label: "Send and close", who: "Finance", tone: "bg-[#0A0082] text-white" },
          ]}
          outcomes={{
            label: "Result",
            items: [
              { icon: MailCheck, label: "Payment verified", tone: "bg-emerald-600 text-white" },
              { icon: CheckCircle2, label: "Issue closed", tone: "bg-sky-600 text-white" },
              { icon: CalendarClock, label: "Follow-up completed", tone: "bg-violet-600 text-white" },
            ],
          }}
          loop={{
            icon: RefreshCw,
            label: "When something goes wrong",
            body: "An email that fails processing can be retried from Manual Review. A resolution email that fails to send can be sent again. Revising an approved resolution sends it back for approval.",
            tags: ["Processing Failed", "Delivery Failed", "Revise"],
          }}
          footnote="Payment confirmations continue in Receivables & Payments, where Finance verifies them against the bank."
        />

        <ARGuideStatusTable
          title="Statuses you will see"
          subtitle="Emails, follow-ups and issues each have their own."
          rows={[
            { label: "Received → Processed", tone: "border-emerald-200 bg-emerald-50 text-emerald-700", meaning: "An email was matched, classified and handed on.", youCan: "Open the confirmation or issue it created." },
            { label: "Manual Review / Processing Failed", tone: "border-amber-200 bg-amber-50 text-amber-700", meaning: "The system could not sort the email.", youCan: "Finance — choose the invoice and classification, retry, or dismiss." },
            { label: "Ignored", tone: "border-slate-200 bg-slate-50 text-slate-500", meaning: "Dismissed as not an AR reply.", youCan: "No action." },
            { label: "Pending → In Progress → Completed", tone: "border-indigo-200 bg-indigo-50 text-indigo-700", meaning: "A follow-up from scheduled to done. Cancelled ends it early.", youCan: "Finance — start, complete with the outcome, or cancel." },
            { label: "Open / Assigned / Under Review / Action Required", tone: "border-rose-200 bg-rose-50 text-rose-700", meaning: "An issue being investigated.", youCan: "Finance — record a resolution." },
            { label: "Awaiting Approval", tone: "border-amber-200 bg-amber-50 text-amber-700", meaning: "A resolution waiting for a Finance Manager.", youCan: "Finance Manager (not the author) — approve." },
            { label: "Resolved → Response Sent → Closed", tone: "border-emerald-200 bg-emerald-50 text-emerald-700", meaning: "The answer was recorded, sent to the client, and the issue closed.", youCan: "Close it once the client has their answer." },
          ]}
        />

        <ARGuideCardGrid
          title="Good to know"
          items={[
            { icon: Search, tone: "bg-amber-50 text-amber-600", title: "Match results", body: "Each email shows Matched, Unmatched, Ambiguous Match or Sender Not Registered — the last means the sender is not a known client contact." },
            { icon: Lock, tone: "bg-rose-50 text-rose-600", title: "Maker ≠ checker", body: "Approve Resolution is disabled for the person who recorded the resolution." },
            { icon: CalendarClock, tone: "bg-sky-50 text-sky-600", title: "Follow-ups never move money", body: "Completing a follow-up records the conversation; balances only change through payments and notes." },
          ]}
        />

        <ARGuideMoreList
          title="See what's more"
          items={[
            { icon: Inbox, title: "Incoming Client Emails", body: "Client replies and Manual Review.", to: `${AR}/incoming-emails`, allowedRoles: AR_FINANCE_ROLES },
            { icon: CalendarClock, title: "Customer Follow-ups", body: "Scheduled customer contact.", to: `${AR}/customer-follow-ups`, allowedRoles: AR_FINANCE_ROLES },
            { icon: MessageSquareWarning, title: "Customer Issues", body: "Problems holding up payment, and their resolutions.", to: `${AR}/customer-issues`, allowedRoles: AR_FINANCE_ROLES },
            { icon: MailCheck, title: "Payment Confirmations", body: "Where a client's \u201cwe have paid\u201d is verified.", to: `${AR}/payment-confirmations`, allowedRoles: AR_FINANCE_ROLES },
          ]}
        />
      </div>
    </ARGuideAccessProvider>
  );
}

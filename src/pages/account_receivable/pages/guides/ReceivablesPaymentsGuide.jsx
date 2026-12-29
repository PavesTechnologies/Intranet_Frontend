import React from "react";
import {
  ArrowDownToLine,
  Banknote,
  CalendarCheck,
  CheckCircle2,
  Clock,
  FileText,
  Handshake,
  Inbox,
  Landmark,
  Lock,
  MailCheck,
  RotateCcw,
  ShieldCheck,
  Split,
  Wallet,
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
 * How It Works for Receivables & Payments (Finance roles).
 *
 *  - Outstanding Receivables: read-only view of sent invoices with a balance (services/receivableService.js).
 *  - Payment Tracking: record → (submit → approve) → post → allocate, with reversal (services/paymentTrackingService.js).
 *  - Payment Confirmations: a client's "we have paid" claim, verified against the bank into a Draft payment.
 *  - Promise-to-Pay: customer commitments; fulfilment is worked out from posted allocations.
 * The older Payments screen is mentioned only as such; Payment Tracking is the payment flow described here.
 */

const AR = "/account-receivable";

export default function ReceivablesPaymentsGuide() {
  const { hasRole } = useAuth();
  return (
    <ARGuideAccessProvider hasRole={hasRole}>
      <div className="space-y-4" data-ar-guide="receivables-payments">
        <ARGuideHero
          icon={Wallet}
          title="Receivables & Payments"
          description="Everything after an invoice reaches the client: what is still owed, the money that comes in, and the promises made in between. A payment only reduces what a client owes once it is recorded from the bank statement, posted and allocated to their invoices."
          highlights={[
            { icon: Landmark, label: "Bank first.", body: "A client saying they paid is a claim until Finance checks it against the bank." },
            { icon: Split, label: "Allocation moves the balance.", body: "Posting a payment records the money; allocating it is what settles invoices." },
            { icon: ShieldCheck, label: "Two people where it counts.", body: "Approvals and reversals are decided by a Finance Manager who did not record the payment." },
          ]}
          actions={[
            { label: "Outstanding Receivables", icon: FileText, to: `${AR}/receivables`, allowedRoles: AR_FINANCE_ROLES },
            { label: "Payment Tracking", icon: Banknote, to: `${AR}/payment-tracking`, variant: "outline", allowedRoles: AR_FINANCE_ROLES },
          ]}
          slides={[
            {
              caption: "Example: a payment's journey",
              content: (
                <GuideExample
                  eyebrow="Example payment"
                  title="From bank statement to settled invoice"
                  icon={Banknote}
                  rows={[
                    { icon: MailCheck, label: "Client emails: \u201cpaid today\u201d", value: "Pending Verification", tone: "bg-amber-50 text-amber-600" },
                    { icon: Landmark, label: "Finance finds it on the bank statement", value: "Draft payment", tone: "bg-slate-100 text-slate-600" },
                    { icon: ShieldCheck, label: "Another Finance Manager approves", value: "Approved", tone: "bg-indigo-50 text-indigo-600" },
                    { icon: ArrowDownToLine, label: "Posted and allocated to the invoice", value: "Fully Applied", tone: "bg-emerald-50 text-emerald-600" },
                  ]}
                  footer="The approval step appears only where payment approval is configured; otherwise a Draft is posted directly."
                />
              ),
            },
          ]}
        />

        <ARGuideTabs
          title="The pages, and what each is for"
          subtitle="One view of what is owed, and three pages that move money and promises."
          tabs={[
            {
              key: "receivables",
              icon: FileText,
              label: "1 · Outstanding Receivables",
              heading: "What every client still owes",
              body: "Every sent invoice that still has a balance, with its due status. The list is read-only — act from an invoice's panel.",
              points: [
                "Tabs: Open Invoices, Overdue, Due Soon (within 7 days) and Partially Paid.",
                "Status is worked out for you: Settled at zero balance, otherwise Overdue, Due Today, Partially Paid, No Due Date or Not Due — Overdue wins over Partially Paid.",
                "From an invoice: record a payment, add a follow-up, raise a credit or debit note, open a collection case or view the customer's ledger.",
              ],
              visual: <AROrbitVisual icon={FileText} around={[{ icon: Clock, tone: "text-amber-600" }, { icon: Wallet, tone: "text-indigo-600" }, { icon: CheckCircle2, tone: "text-emerald-600" }]} />,
              action: { label: "Open Outstanding Receivables", icon: FileText, to: `${AR}/receivables`, allowedRoles: AR_FINANCE_ROLES },
            },
            {
              key: "confirmations",
              icon: MailCheck,
              label: "2 · Payment Confirmations",
              heading: "\u201cWe have paid\u201d — check it first",
              body: "When a client's email says they have paid, it arrives here as Pending Verification. It is never treated as money received until Finance verifies it against the bank.",
              points: [
                "Verify creates a Draft payment in Payment Tracking and opens it.",
                "Reject closes the claim with a reason.",
                "No invoice balance changes until that payment is posted and allocated.",
              ],
              visual: <AROrbitVisual icon={MailCheck} around={[{ icon: Inbox, tone: "text-indigo-600" }, { icon: Landmark, tone: "text-sky-600" }, { icon: XCircle, tone: "text-rose-600" }]} />,
              action: { label: "Open Payment Confirmations", icon: MailCheck, to: `${AR}/payment-confirmations`, allowedRoles: AR_FINANCE_ROLES },
            },
            {
              key: "tracking",
              icon: Banknote,
              label: "3 · Payment Tracking",
              heading: "Record, approve, post and allocate",
              body: "Each payment confirmed on the bank statement is recorded as a Draft and taken through to Posted, then allocated to the client's invoices.",
              points: [
                "Record Payment needs the amount (above zero), currency, method and dates — none of them in the future.",
                "Where approval is configured, a Draft is submitted and a Finance Manager who did not record it approves it.",
                "Posting records the money; allocating applies it to invoices. An allocation can never exceed the invoice's balance or the payment's unapplied amount.",
                "A posted payment can be unallocated or reversed. A reversal may need a Finance Manager's approval; Rejected and Reversed payments are final.",
              ],
              visual: <AROrbitVisual icon={Banknote} around={[{ icon: ShieldCheck, tone: "text-indigo-600" }, { icon: ArrowDownToLine, tone: "text-emerald-600" }, { icon: Split, tone: "text-sky-600" }, { icon: RotateCcw, tone: "text-rose-600" }]} />,
              action: { label: "Open Payment Tracking", icon: Banknote, to: `${AR}/payment-tracking`, allowedRoles: AR_FINANCE_ROLES },
            },
            {
              key: "promises",
              icon: Handshake,
              label: "4 · Promise-to-Pay",
              heading: "Record what the client committed to",
              body: "A commitment against an outstanding invoice — one date or up to 24 installments. It never changes a balance; it shows whether the client kept their word.",
              points: [
                "The total cannot exceed the invoice's outstanding balance, and new installments are dated today or later.",
                "Its status — Pending, Partially Fulfilled, Fulfilled, Fulfilled Late or Broken Promise — follows the payments actually posted and allocated.",
                "An open commitment can be edited, cancelled with a reason, or followed up with a scheduled follow-up.",
                "An active commitment can pause payment reminders, if the reminder policy says so.",
              ],
              visual: <AROrbitVisual icon={Handshake} around={[{ icon: CalendarCheck, tone: "text-indigo-600" }, { icon: CheckCircle2, tone: "text-emerald-600" }, { icon: XCircle, tone: "text-rose-600" }]} />,
              action: { label: "Open Promise-to-Pay", icon: Handshake, to: `${AR}/promise-to-pay`, allowedRoles: AR_FINANCE_ROLES },
            },
          ]}
        />

        <ARGuideFlowChart
          title="How It Works"
          subtitle="From an open invoice to a settled one. The Finance Manager's step is in indigo."
          stages={[
            { icon: FileText, label: "Invoice is outstanding", who: "Not Due · Due Today · Overdue", tone: "bg-[#0A0082] text-white" },
            { icon: MailCheck, label: "Payment claimed or seen", who: "Client email or bank statement", tone: "bg-[#0A0082] text-white" },
            { icon: Banknote, label: "Record payment", who: "Finance · Draft", tone: "bg-[#0A0082] text-white" },
            { icon: ShieldCheck, label: "Approve", who: "Another Finance Manager · if configured", tone: "bg-indigo-600 text-white" },
            { icon: ArrowDownToLine, label: "Post & allocate", who: "Finance · to the invoices", tone: "bg-[#0A0082] text-white" },
          ]}
          outcomes={{
            label: "Result",
            items: [
              { icon: CheckCircle2, label: "Settled", tone: "bg-emerald-600 text-white" },
              { icon: Split, label: "Partially Paid", tone: "bg-sky-600 text-white" },
              { icon: Handshake, label: "Promise fulfilled", tone: "bg-violet-600 text-white" },
            ],
          }}
          loop={{
            icon: RotateCcw,
            label: "A payment that was wrong",
            body: "Unallocate it to free the money for other invoices, or reverse it to take it out entirely — the invoices' balances go back up. A reversal may need a Finance Manager who did not request it.",
            tags: ["Unallocate", "Reverse"],
          }}
          footnote="Balances and settled amounts always come from the backend — the pages never work them out themselves."
        />

        <ARGuideStatusTable
          title="Statuses you will see"
          subtitle="Invoices, payments, confirmations and promises each have their own."
          rows={[
            { label: "Not Due / Due Today / Overdue", tone: "border-amber-200 bg-amber-50 text-amber-700", meaning: "Where an unpaid invoice stands against its due date.", youCan: "Follow up, or record the payment when it arrives." },
            { label: "Partially Paid / Settled", tone: "border-emerald-200 bg-emerald-50 text-emerald-700", meaning: "Part or all of the invoice has been covered by allocated payments.", youCan: "Nothing more once Settled." },
            { label: "Draft", tone: "border-slate-200 bg-slate-50 text-slate-600", meaning: "A payment is recorded but not yet in the books.", youCan: "Finance — edit, submit, post or discard it." },
            { label: "Pending Approval / Approved", tone: "border-indigo-200 bg-indigo-50 text-indigo-700", meaning: "A payment waiting on, or cleared by, a Finance Manager.", youCan: "Finance Manager approves or rejects; Finance then posts." },
            { label: "Posted", tone: "border-blue-200 bg-blue-50 text-blue-700", meaning: "The money is in the books — Unapplied, Partially Applied or Fully Applied.", youCan: "Finance — allocate, unallocate or reverse." },
            { label: "Rejected / Reversed", tone: "border-rose-200 bg-rose-50 text-rose-700", meaning: "The payment was turned down or taken back. Final.", youCan: "No further action." },
            { label: "Pending Verification", tone: "border-amber-200 bg-amber-50 text-amber-700", meaning: "A client's payment claim waiting to be checked against the bank.", youCan: "Finance — verify or reject." },
            { label: "Pending → Fulfilled / Broken Promise", tone: "border-violet-200 bg-violet-50 text-violet-700", meaning: "Whether a promise to pay was kept, worked out from posted payments.", youCan: "Follow up on a broken promise." },
          ]}
        />

        <ARGuideCardGrid
          title="Good to know"
          items={[
            { icon: Landmark, tone: "bg-sky-50 text-sky-600", title: "Claims are not cash", body: "A Payment Confirmation only becomes money when a payment is recorded, posted and allocated." },
            { icon: Split, tone: "bg-indigo-50 text-indigo-600", title: "Unapplied cash", body: "A posted payment that is not fully allocated shows as Unapplied or Partially Applied; the remainder can be allocated later." },
            { icon: Lock, tone: "bg-rose-50 text-rose-600", title: "Maker ≠ checker", body: "Whoever recorded or verified a payment cannot approve it, and whoever requested a reversal cannot approve it." },
            { icon: Wallet, tone: "bg-amber-50 text-amber-600", title: "The older Payments screen", body: "Payments is an earlier screen. Use Payment Tracking to record and allocate payments." },
          ]}
        />

        <ARGuideMoreList
          title="See what's more"
          items={[
            { icon: FileText, title: "Outstanding Receivables", body: "Every invoice with a balance.", to: `${AR}/receivables`, allowedRoles: AR_FINANCE_ROLES },
            { icon: Banknote, title: "Payment Tracking", body: "Record, approve, post, allocate and reverse payments.", to: `${AR}/payment-tracking`, allowedRoles: AR_FINANCE_ROLES },
            { icon: MailCheck, title: "Payment Confirmations", body: "Client payment claims waiting for verification.", to: `${AR}/payment-confirmations`, allowedRoles: AR_FINANCE_ROLES },
            { icon: Handshake, title: "Promise-to-Pay", body: "Customer commitments and whether they were kept.", to: `${AR}/promise-to-pay`, allowedRoles: AR_FINANCE_ROLES },
            { icon: Inbox, title: "Customer Management", body: "Client emails, follow-ups and issues that lead here.", to: `${AR}/customer-management/how-it-works`, allowedRoles: AR_FINANCE_ROLES },
          ]}
        />
      </div>
    </ARGuideAccessProvider>
  );
}

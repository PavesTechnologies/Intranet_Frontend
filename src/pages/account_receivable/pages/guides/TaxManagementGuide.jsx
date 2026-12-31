import React from "react";
import {
  ArrowLeftRight,
  BadgeCheck,
  BarChart3,
  Building2,
  CalendarRange,
  CheckCircle2,
  FileCheck2,
  FileSpreadsheet,
  FileText,
  Gauge,
  Globe2,
  Hash,
  Landmark,
  Lock,
  Percent,
  Receipt,
  RotateCcw,
  ShieldCheck,
  Upload,
  UserSquare2,
} from "lucide-react";

import { useAuth } from "../../../../contexts/AuthContext";
import { AR_FINANCE_ROLES, AR_MAKER_ROLES } from "../../../../config/sidebarConfig";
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
import { TAX_PATHS } from "../../components/tax/TaxUI";
import GuideExample from "./GuideExample";

/**
 * How It Works for Tax Management (GST, customer TDS, LUT, GSTR-1 and exchange rates). Every page here is
 * Finance-only (Finance Executive / Finance Manager), as the backend's tax APIs are.
 *
 * Tax setup records (GST registrations, SAC codes, GST rates, TDS sections, LUTs, customer tax profiles)
 * share one maker-checker model — components/tax/ConfigRegister.jsx and TaxUI.jsx: saved as Pending
 * Approval, approved / rejected / deactivated by a Finance Manager who did not make it, and only approved,
 * active records are used. Exchange rates follow their own lifecycle (services/currencyExchangeRateService.js).
 */

const EXCHANGE_RATES = "/account-receivable/tax/exchange-rates";

export default function TaxManagementGuide() {
  const { hasRole } = useAuth();
  return (
    <ARGuideAccessProvider hasRole={hasRole}>
      <div className="space-y-4" data-ar-guide="tax-management">
        <ARGuideHero
          icon={Landmark}
          title="Tax Management"
          description="Holds the tax facts every invoice depends on — your GST registrations, SAC codes and rates, TDS sections, LUTs, each customer's tax profile and the exchange rates — and tracks what happens after billing: TDS your customers deduct, its reconciliation with 26AS / AIS, and the GSTR-1 return."
          highlights={[
            { icon: ShieldCheck, label: "Approved records only.", body: "Anything new or changed waits for a Finance Manager — and the person who made it cannot approve it." },
            { icon: CalendarRange, label: "Effective-dated.", body: "Registrations, rates and LUTs apply from and to a date, so old invoices keep the rules of their day." },
            { icon: Lock, label: "Approved means fixed.", body: "An approved record is never edited; a change is a new version that is approved again." },
          ]}
          actions={[
            { label: "Tax Dashboard", icon: Gauge, to: TAX_PATHS.dashboard, allowedRoles: AR_FINANCE_ROLES },
            { label: "GST Configuration", icon: Percent, to: TAX_PATHS.gst, variant: "outline", allowedRoles: AR_FINANCE_ROLES },
          ]}
          slides={[
            {
              caption: "Example: what an invoice's tax reads",
              content: (
                <GuideExample
                  eyebrow="Example — sources of an invoice's tax"
                  title="Only approved, active records"
                  icon={Receipt}
                  rows={[
                    { icon: Building2, label: "Your default GST registration on the invoice date", tone: "bg-indigo-50 text-indigo-600" },
                    { icon: Hash, label: "The service's SAC code and its GST rate", tone: "bg-sky-50 text-sky-600" },
                    { icon: UserSquare2, label: "The customer's tax profile (GSTIN, place of supply, TDS section)", tone: "bg-violet-50 text-violet-600" },
                    { icon: FileCheck2, label: "A valid LUT, for export invoices without tax", tone: "bg-emerald-50 text-emerald-600" },
                    { icon: ArrowLeftRight, label: "The exchange rate valid on the invoice date", tone: "bg-amber-50 text-amber-600" },
                  ]}
                  footer="A record still waiting for approval is never used, so a typo cannot reach a client's invoice unchecked."
                />
              ),
            },
          ]}
        />

        <ARGuideTabs
          title="The pages, in the order you set them up"
          subtitle="Set-up records first, then the pages that track TDS and the GST return."
          tabs={[
            {
              key: "gst",
              icon: Percent,
              label: "1 · GST Configuration",
              heading: "Your registrations, SAC codes and rates",
              body: "Three tabs: Company GST Registrations, SAC Codes and GST Rates. Each record is saved for approval.",
              points: [
                "A registration carries the GSTIN, state, default SAC and its effective dates. GST uses the approved default registration in force on the document date.",
                "SAC codes are 4 to 8 digits. They cannot be edited or deactivated — a wrong code is rejected and entered again.",
                "Rates hold GST, CGST, SGST, IGST and cess, from an effective date.",
              ],
              visual: <AROrbitVisual icon={Percent} around={[{ icon: Building2, tone: "text-indigo-600" }, { icon: Hash, tone: "text-sky-600" }, { icon: CalendarRange, tone: "text-amber-600" }]} />,
              action: { label: "Open GST Configuration", icon: Percent, to: TAX_PATHS.gst, allowedRoles: AR_FINANCE_ROLES },
            },
            {
              key: "tds",
              icon: FileText,
              label: "2 · TDS Configuration",
              heading: "The TDS sections customers deduct under",
              body: "Each TDS section has its rate, PAN rules, threshold (none, per transaction or financial-year total) and calculation basis. Sections can also be imported.",
              points: [
                "Saved sections wait for a Finance Manager's approval.",
                "An approved section is never edited — create a new version with new dates.",
              ],
              visual: <AROrbitVisual icon={FileText} around={[{ icon: Percent, tone: "text-indigo-600" }, { icon: Upload, tone: "text-sky-600" }, { icon: CalendarRange, tone: "text-amber-600" }]} />,
              action: { label: "Open TDS Configuration", icon: FileText, to: TAX_PATHS.tds, allowedRoles: AR_FINANCE_ROLES },
            },
            {
              key: "lut",
              icon: FileCheck2,
              label: "3 · LUT Management",
              heading: "Letters of Undertaking for exports",
              body: "A LUT lets export invoices go out without GST. Record its reference, registration, financial year, validity and documents.",
              points: [
                "A Finance Manager — not the person who recorded it — verifies an active LUT.",
                "Validity is worked out for you: Valid, Expiring Soon, Expired, Not Yet Valid or Not Usable.",
                "The page lists export invoices that have no valid LUT to cover them.",
              ],
              visual: <AROrbitVisual icon={FileCheck2} around={[{ icon: Globe2, tone: "text-indigo-600" }, { icon: BadgeCheck, tone: "text-emerald-600" }, { icon: CalendarRange, tone: "text-amber-600" }]} />,
              action: { label: "Open LUT Management", icon: FileCheck2, to: TAX_PATHS.luts, allowedRoles: AR_FINANCE_ROLES },
            },
            {
              key: "profiles",
              icon: UserSquare2,
              label: "4 · Customer Tax Profile",
              heading: "Each customer's GSTIN, place of supply and TDS",
              body: "A profile per customer (from the client master) with GSTIN, place of supply, PAN, TAN and the TDS section they deduct under.",
              points: [
                "Only approved, active TDS sections can be chosen.",
                "GST treatment and expected TDS on an invoice need an approved profile.",
                "Each customer shows whether their profile is complete, pending or missing.",
              ],
              visual: <AROrbitVisual icon={UserSquare2} around={[{ icon: Hash, tone: "text-indigo-600" }, { icon: Globe2, tone: "text-sky-600" }, { icon: FileText, tone: "text-violet-600" }]} />,
              action: { label: "Open Customer Tax Profiles", icon: UserSquare2, to: TAX_PATHS.profiles, allowedRoles: AR_FINANCE_ROLES },
            },
            {
              key: "rates",
              icon: ArrowLeftRight,
              label: "5 · Exchange Rates",
              heading: "Approved rates for a validity period",
              body: "A rate converts one currency to another for every invoice dated within its Effective From – Effective To period, both days included.",
              points: [
                "A Finance Executive creates, edits and submits a rate; a Finance Manager who did not create it approves or rejects it.",
                "The rate must be above zero and the two currencies must differ. Two approved periods for the same pair may not overlap — checked on submit and on approve.",
                "Deactivating a rate does not change invoices already approved; they keep the rate they were billed at. Reopen starts a new revision.",
              ],
              visual: <AROrbitVisual icon={ArrowLeftRight} around={[{ icon: CalendarRange, tone: "text-indigo-600" }, { icon: ShieldCheck, tone: "text-emerald-600" }, { icon: RotateCcw, tone: "text-amber-600" }]} />,
              action: { label: "Open Exchange Rate Management", icon: ArrowLeftRight, to: EXCHANGE_RATES, allowedRoles: AR_FINANCE_ROLES },
            },
            {
              key: "tds-receivable",
              icon: Receipt,
              label: "6 · TDS Receivable",
              heading: "TDS your customer deducted from a payment",
              body: "When a customer pays less because they deducted TDS, record the deduction with the payment allocation.",
              points: [
                "A recorded claim waits as Awaiting Finance Acceptance until a Finance Manager — not the person who recorded it — accepts or rejects it.",
                "Only an Active deduction settles the invoice. An Active deduction can be reversed.",
                "Each deduction carries its reconciliation status, from Deducted by Customer to Reconciled.",
              ],
              visual: <AROrbitVisual icon={Receipt} around={[{ icon: CheckCircle2, tone: "text-emerald-600" }, { icon: ShieldCheck, tone: "text-indigo-600" }, { icon: RotateCcw, tone: "text-rose-600" }]} />,
              action: { label: "Open TDS Receivable", icon: Receipt, to: TAX_PATHS.tdsReceivable, allowedRoles: AR_FINANCE_ROLES },
            },
            {
              key: "tds-reconciliation",
              icon: FileSpreadsheet,
              label: "7 · TDS Reconciliation",
              heading: "Match deductions to 26AS / AIS",
              body: "Import the government statement as a CSV. It stays a preview until you confirm it, and then deductions are matched on TAN, section, financial year and quarter.",
              points: [
                "Confirm and match applies the import; Discard import drops it.",
                "The certificate (evidence) and the tax credit are tracked separately — Evidence Pending, Tax Credit Pending, Credit Verified.",
                "For deductions from 1 April 2026 the forms are 131 / 140 / 168 instead of 16A / 26Q / 26AS.",
              ],
              visual: <AROrbitVisual icon={FileSpreadsheet} around={[{ icon: Upload, tone: "text-indigo-600" }, { icon: CheckCircle2, tone: "text-emerald-600" }, { icon: FileText, tone: "text-sky-600" }]} />,
              action: { label: "Open TDS Reconciliation", icon: FileSpreadsheet, to: TAX_PATHS.tdsReconciliation, allowedRoles: AR_FINANCE_ROLES },
            },
            {
              key: "gstr1",
              icon: FileText,
              label: "8 · GST Returns",
              heading: "Prepare and record the GSTR-1",
              body: "A return is opened for an approved registration and a period, then moves Open → Prepared → Validated → Filed.",
              points: [
                "Prepare GSTR-1 gathers the period's approved invoices and notes; Validate checks it.",
                "The return is filed on the GST portal. Afterwards a Finance Manager records the ARN and date here.",
              ],
              visual: <AROrbitVisual icon={FileText} around={[{ icon: CheckCircle2, tone: "text-emerald-600" }, { icon: Landmark, tone: "text-indigo-600" }, { icon: Hash, tone: "text-sky-600" }]} />,
              action: { label: "Open GST Returns", icon: FileText, to: TAX_PATHS.gstReturns, allowedRoles: AR_FINANCE_ROLES },
            },
            {
              key: "overview",
              icon: Gauge,
              label: "9 · Dashboard & reports",
              heading: "See what needs attention",
              body: "The Tax Dashboard counts what is waiting: records to approve, LUTs and certificates expiring within 30 days, TDS without evidence or mismatched, open returns and pending adjustments. Tax Reports are read-only.",
              points: [
                "Reports: output GST register, customer-wise GST, SAC-wise GST, and export / SEZ invoices — in INR, from approved invoices and notes.",
                "E-invoicing (IRN / QR) is not part of this module yet.",
              ],
              visual: <AROrbitVisual icon={Gauge} around={[{ icon: BarChart3, tone: "text-indigo-600" }, { icon: CalendarRange, tone: "text-amber-600" }, { icon: ShieldCheck, tone: "text-emerald-600" }]} />,
              action: { label: "Open Tax Reports", icon: BarChart3, to: TAX_PATHS.reports, allowedRoles: AR_FINANCE_ROLES },
            },
          ]}
        />

        <ARGuideFlowChart
          title="How It Works"
          subtitle="From tax set-up to a filed return. The Finance Manager's steps are in indigo."
          stages={[
            { icon: Percent, label: "Set up tax records", who: "Finance · GST, TDS, LUT, profiles, rates", tone: "bg-[#0A0082] text-white" },
            { icon: ShieldCheck, label: "Approve", who: "Another Finance Manager", tone: "bg-indigo-600 text-white" },
            { icon: Receipt, label: "Invoices use them", who: "Billing · tax and expected TDS", tone: "bg-[#0A0082] text-white" },
            { icon: Receipt, label: "Record customer TDS", who: "Finance · then accepted by a Manager", tone: "bg-[#0A0082] text-white" },
            { icon: FileSpreadsheet, label: "Reconcile with 26AS / AIS", who: "Finance · import and confirm", tone: "bg-[#0A0082] text-white" },
            { icon: FileText, label: "Prepare GSTR-1", who: "Finance · prepare and validate", tone: "bg-[#0A0082] text-white" },
          ]}
          outcomes={{
            label: "Result",
            items: [
              { icon: Landmark, label: "Filing recorded (ARN)", tone: "bg-emerald-600 text-white" },
              { icon: CheckCircle2, label: "TDS credit verified", tone: "bg-sky-600 text-white" },
              { icon: BarChart3, label: "Tax reports", tone: "bg-violet-600 text-white" },
            ],
          }}
          loop={{
            icon: RotateCcw,
            label: "Rejected, or needs to change",
            body: "A rejected record goes back to be corrected and submitted again. An approved record is not edited: create a new version with new dates, which is approved in turn. A Finance Manager can deactivate a record that should no longer be used.",
            tags: ["Rejected", "New version", "Inactive"],
          }}
          footnote="Only approved, active records are used by invoices and returns. A record waiting for approval has no effect."
        />

        <ARGuideStatusTable
          title="Statuses you will see"
          subtitle="Set-up records share the approval statuses; TDS, LUTs and returns add their own."
          rows={[
            { label: "Pending Approval", tone: "border-amber-200 bg-amber-50 text-amber-700", meaning: "A new or changed record is waiting. It is not used yet.", youCan: "Finance Manager (not the maker) — approve or reject." },
            { label: "Approved", tone: "border-emerald-200 bg-emerald-50 text-emerald-700", meaning: "The record is in use from its effective date.", youCan: "Create a new version to change it; a Finance Manager can deactivate it." },
            { label: "Rejected", tone: "border-rose-200 bg-rose-50 text-rose-700", meaning: "Sent back with a reason; not used.", youCan: "Correct and submit again." },
            { label: "Inactive", tone: "border-slate-200 bg-slate-50 text-slate-500", meaning: "Deactivated — no longer offered for new invoices.", youCan: "Exchange rates can be reopened as a new revision." },
            { label: "Valid / Expiring Soon / Expired", tone: "border-sky-200 bg-sky-50 text-sky-700", meaning: "A LUT's validity on today's date.", youCan: "Record the next LUT before the current one expires." },
            { label: "Awaiting Finance Acceptance", tone: "border-amber-200 bg-amber-50 text-amber-700", meaning: "A customer TDS claim was recorded and waits for a Finance Manager.", youCan: "Finance Manager (not the recorder) — accept or reject." },
            { label: "Certificate Pending → Reconciled", tone: "border-violet-200 bg-violet-50 text-violet-700", meaning: "A deduction's progress from customer deduction to matched in 26AS / AIS. Mismatched and Not Reflected need follow-up.", youCan: "Finance — import the statement or set the status by hand." },
            { label: "Open → Prepared → Validated → Filed", tone: "border-indigo-200 bg-indigo-50 text-indigo-700", meaning: "A GSTR-1 return's progress.", youCan: "Finance prepares and validates; a Finance Manager records the filing." },
          ]}
        />

        <ARGuideCardGrid
          title="Good to know"
          items={[
            { icon: Lock, tone: "bg-rose-50 text-rose-600", title: "Maker ≠ checker", body: "Approve is disabled for the person who made the record: another Finance Manager has to decide it." },
            { icon: CalendarRange, tone: "bg-amber-50 text-amber-600", title: "Effective dates", body: "Invoices take the registration, rate and exchange rate in force on their own date." },
            { icon: Hash, tone: "bg-sky-50 text-sky-600", title: "SAC codes are permanent", body: "No edit or deactivate — reject a wrong code and enter the right one." },
            { icon: ShieldCheck, tone: "bg-indigo-50 text-indigo-600", title: "Finance roles only", body: "Every Tax Management page is for Finance Executives and Finance Managers." },
          ]}
        />

        <ARGuideMoreList
          title="See what's more"
          items={[
            { icon: Gauge, title: "Tax Dashboard", body: "Everything waiting or expiring, in one place.", to: TAX_PATHS.dashboard, allowedRoles: AR_FINANCE_ROLES },
            { icon: Receipt, title: "TDS Receivable", body: "Customer TDS claims and their reconciliation status.", to: TAX_PATHS.tdsReceivable, allowedRoles: AR_FINANCE_ROLES },
            { icon: FileText, title: "GST Returns", body: "Prepare, validate and record GSTR-1.", to: TAX_PATHS.gstReturns, allowedRoles: AR_FINANCE_ROLES },
            { icon: Landmark, title: "Tax regions (Configuration)", body: "The tax regions, components and rules that Tax Calculation applies to billing.", to: "/account-receivable/master-data/tax-configuration", allowedRoles: AR_MAKER_ROLES },
          ]}
        />
      </div>
    </ARGuideAccessProvider>
  );
}

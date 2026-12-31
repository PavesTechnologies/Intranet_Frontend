import React from "react";
import {
  ArrowLeftRight,
  BookOpenText,
  Building2,
  CalendarClock,
  CheckCircle2,
  Coins,
  FolderKanban,
  Handshake,
  Landmark,
  Layers,
  Percent,
  Receipt,
  RotateCcw,
  Settings2,
  ToggleLeft,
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
import GuideExample from "./GuideExample";

/**
 * How It Works for Configuration (the Master Data overview and the masters behind its cards).
 * Open to Super Admin and Finance Executive (AR_MAKER_ROLES); a Finance Manager does not see this group.
 * Masters have no approval step: a record is Active or Inactive, and Delete marks it inactive.
 * Card list follows pages/master-data/MasterDataOverview.jsx; the billing-type name rule follows
 * normalizeBillingType in components/billing-setup/BillingConfigurationStep.jsx.
 */

const AR = "/account-receivable";
const MD = `${AR}/master-data`;

export default function ConfigurationGuide() {
  const { hasRole } = useAuth();
  return (
    <ARGuideAccessProvider hasRole={hasRole}>
      <div className="space-y-4" data-ar-guide="configuration">
        <ARGuideHero
          icon={Settings2}
          title="Configuration"
          description="The master data the whole billing chain reads: who you are as the seller, your currencies and tax regions, payment terms, and the billing types and frequencies a project can be set up with. Set these once, before the first billing setup, and keep them current."
          highlights={[
            { icon: ToggleLeft, label: "Active or inactive.", body: "Masters have no approval step. Only active records are offered in new billing setups." },
            { icon: RotateCcw, label: "Nothing is lost.", body: "Delete marks a record inactive; it can be activated again later." },
            { icon: FolderKanban, label: "Feeds billing.", body: "Project Billing Setup and invoices pick their options from here." },
          ]}
          actions={[{ label: "Open Master Data", icon: BookOpenText, to: MD, allowedRoles: AR_MAKER_ROLES }]}
          slides={[
            {
              caption: "Example: setting up for the first invoice",
              content: (
                <GuideExample
                  eyebrow="Example — the order to set things up"
                  title="Before the first billing setup"
                  icon={Settings2}
                  rows={[
                    { icon: Building2, label: "1. Company profile (seller details)", tone: "bg-indigo-50 text-indigo-600" },
                    { icon: Coins, label: "2. Currencies", tone: "bg-amber-50 text-amber-600" },
                    { icon: Landmark, label: "3. Tax regions and their rules", tone: "bg-sky-50 text-sky-600" },
                    { icon: Handshake, label: "4. Payment terms", tone: "bg-emerald-50 text-emerald-600" },
                    { icon: Layers, label: "5. Billing types and frequencies", tone: "bg-violet-50 text-violet-600" },
                  ]}
                  footer="Each step only needs redoing when something changes — a new currency, a new tax region, a new billing model."
                />
              ),
            },
          ]}
        />

        <ARGuideTabs
          title="The masters, and what each one controls"
          subtitle="Each card on the Master Data page opens one of these."
          tabs={[
            {
              key: "company",
              icon: Building2,
              label: "Company Profile",
              heading: "Who the invoice is from",
              body: "Your legal seller identity: name, address, tax IDs, the signature image and the default content printed on invoices.",
              points: [
                "Invoices and their previews read the active profile.",
                "The card shows No Profile Configured until one is saved.",
              ],
              visual: <AROrbitVisual icon={Building2} around={[{ icon: Receipt, tone: "text-indigo-600" }, { icon: Landmark, tone: "text-sky-600" }, { icon: CheckCircle2, tone: "text-emerald-600" }]} />,
              action: { label: "Open Company Profile", icon: Building2, to: `${MD}/company-profile`, allowedRoles: AR_MAKER_ROLES },
            },
            {
              key: "currencies",
              icon: Coins,
              label: "Currencies",
              heading: "The currencies you bill in",
              body: "Code, name and symbol for each currency, managed on the Currency tab of Configurations.",
              points: [
                "A currency can be deactivated and reactivated.",
                "Only active currencies appear in billing setups and in Exchange Rate Management.",
              ],
              visual: <AROrbitVisual icon={Coins} around={[{ icon: ArrowLeftRight, tone: "text-amber-600" }, { icon: FolderKanban, tone: "text-indigo-600" }, { icon: ToggleLeft }]} />,
              action: { label: "Open Currencies", icon: Coins, to: `${AR}/configurations`, allowedRoles: AR_MAKER_ROLES },
            },
            {
              key: "tax",
              icon: Landmark,
              label: "Tax Configuration",
              heading: "Tax regions, components and rules",
              body: "Each tax region holds the tax components and rules that Tax Calculation applies to a billing period of a client in that region.",
              points: [
                "Open a region to manage its components and rules, or deactivate one.",
                "GST registrations, SAC codes, TDS and LUTs live in Tax Management, with their own approval.",
              ],
              visual: <AROrbitVisual icon={Landmark} around={[{ icon: Percent, tone: "text-amber-600" }, { icon: Layers, tone: "text-indigo-600" }, { icon: Receipt, tone: "text-sky-600" }]} />,
              action: { label: "Open Tax Configuration", icon: Landmark, to: `${MD}/tax-configuration`, allowedRoles: AR_MAKER_ROLES },
            },
            {
              key: "terms",
              icon: Handshake,
              label: "Payment Terms",
              heading: "When the client has to pay",
              body: "Payment conditions and due-date rules that a billing setup picks for its invoices.",
              points: ["View, edit, delete (mark inactive) and activate again."],
              visual: <AROrbitVisual icon={Handshake} around={[{ icon: CalendarClock, tone: "text-indigo-600" }, { icon: Receipt, tone: "text-sky-600" }, { icon: ToggleLeft }]} />,
              action: { label: "Open Payment Terms", icon: Handshake, to: `${MD}/payment-terms`, allowedRoles: AR_MAKER_ROLES },
            },
            {
              key: "types",
              icon: Layers,
              label: "Billing Types",
              heading: "How a project can be billed",
              body: "The billing models offered on the Commercial Configuration step of Project Billing Setup.",
              points: [
                "Only active types are offered, and only under a name the setup recognises: Time & Material (also \u201cTime and Material\u201d or \u201cTimesheet Based\u201d), Milestone Plan, Recurring (or \u201cSubscription\u201d) and Fixed Price.",
                "A type saved under any other name — for example \u201cTime & Material (T&M)\u201d — does not appear in the setup.",
                "Fixed Price is kept for existing setups only; new setups use Milestone Plan.",
              ],
              visual: <AROrbitVisual icon={Layers} around={[{ icon: FolderKanban, tone: "text-indigo-600" }, { icon: CalendarClock, tone: "text-amber-600" }, { icon: CheckCircle2, tone: "text-emerald-600" }]} />,
              action: { label: "Open Billing Types", icon: Layers, to: `${MD}/billing-types`, allowedRoles: AR_MAKER_ROLES },
            },
            {
              key: "frequencies",
              icon: CalendarClock,
              label: "Billing Frequencies",
              heading: "How often a project is billed",
              body: "Each frequency has a name and a duration — a whole number of days, months or years.",
              points: [
                "Only active frequencies are offered in Project Billing Setup.",
                "One-Time is offered for Fixed Price only; Recurring setups never offer it.",
              ],
              visual: <AROrbitVisual icon={CalendarClock} around={[{ icon: Layers, tone: "text-indigo-600" }, { icon: FolderKanban, tone: "text-sky-600" }, { icon: ToggleLeft }]} />,
              action: { label: "Open Billing Frequencies", icon: CalendarClock, to: `${MD}/billing-frequency`, allowedRoles: AR_MAKER_ROLES },
            },
          ]}
        />

        <ARGuideFlowChart
          title="How It Works"
          subtitle="Masters are set up once and read by every billing setup and invoice."
          stages={[
            { icon: Building2, label: "Company profile", who: "Seller details on invoices", tone: "bg-[#0A0082] text-white" },
            { icon: Coins, label: "Currencies & tax regions", who: "What you bill in and how it is taxed", tone: "bg-[#0A0082] text-white" },
            { icon: Handshake, label: "Payment terms", who: "When invoices fall due", tone: "bg-[#0A0082] text-white" },
            { icon: Layers, label: "Billing types & frequencies", who: "How and how often projects bill", tone: "bg-[#0A0082] text-white" },
          ]}
          outcomes={{
            label: "Used by",
            items: [
              { icon: FolderKanban, label: "Project Billing Setup", tone: "bg-emerald-600 text-white" },
              { icon: Percent, label: "Tax Calculation", tone: "bg-sky-600 text-white" },
              { icon: Receipt, label: "Invoices", tone: "bg-violet-600 text-white" },
            ],
          }}
          loop={{
            icon: RotateCcw,
            label: "Retiring a record",
            body: "Delete marks a record inactive: it disappears from new billing setups but existing setups keep it. Activate brings it back.",
            tags: ["Inactive", "Activate again"],
          }}
          footnote="Super Admin and Finance Executive manage Configuration. A Finance Manager does not see this group."
        />

        <ARGuideStatusTable
          title="Statuses you will see"
          subtitle="Masters have two statuses; there is no approval step."
          rows={[
            { label: "Active", tone: "border-emerald-200 bg-emerald-50 text-emerald-700", meaning: "Offered in new billing setups and used by invoices.", youCan: "Edit it, or delete to mark it inactive." },
            { label: "Inactive", tone: "border-slate-200 bg-slate-50 text-slate-500", meaning: "Hidden from new setups; kept on existing ones.", youCan: "Activate it again." },
          ]}
        />

        <ARGuideCardGrid
          title="Good to know"
          items={[
            { icon: Layers, tone: "bg-violet-50 text-violet-600", title: "Billing type names matter", body: "A billing type must use one of the recognised names, or Project Billing Setup will not offer it." },
            { icon: ArrowLeftRight, tone: "bg-amber-50 text-amber-600", title: "Exchange rates moved", body: "The Currency Exchange Rates card opens Exchange Rate Management in Tax Management, which Finance roles use." },
            { icon: ToggleLeft, tone: "bg-sky-50 text-sky-600", title: "Soft delete", body: "Nothing in master data is erased; an inactive record can always be activated again." },
          ]}
        />

        <ARGuideMoreList
          title="See what's more"
          items={[
            { icon: BookOpenText, title: "Master Data", body: "Every master, with its active and inactive counts.", to: MD, allowedRoles: AR_MAKER_ROLES },
            { icon: FolderKanban, title: "Project Billing Setup", body: "Where these masters are put to use.", to: `${AR}/project-billing-setup/overview`, allowedRoles: AR_MAKER_ROLES },
            { icon: ArrowLeftRight, title: "Exchange Rate Management", body: "Approved rates for each currency pair and period.", to: `${AR}/tax/exchange-rates`, allowedRoles: AR_FINANCE_ROLES },
          ]}
        />
      </div>
    </ARGuideAccessProvider>
  );
}

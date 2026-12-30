import React from "react";
import { formatMoney } from "@/pages/expense-management/approval-engine/constants/approvalLabels";
import { SECTION, scrollToSection } from "./sectionAnchors";
import { HeroQuickActions } from "./DashboardHero";

// The top of the "My money" dashboard: three compact columns, one per money flow plus their total.
// Each column leads with the one figure to act on, and two short lines say where it comes from:
//   Direct expenses: Paid to your bank   (Approved, On its way)
//   Cash advance:    Still to settle     (Received, Used, returned or carried)
//   Total:           Total approved      (From advance, To your bank)
// A column scrolls to its ledger for the detail. Every figure is the backend's; a few lines add two of them together.

const num = (byKey, key) => (byKey[key] ? Number(byKey[key].value) || 0 : 0);
// Sum of backend figures less the `minus` ones, or null (shown as "-") until any of the added figures has loaded.
const sumOf = (byKey, keys, minus = []) =>
  keys.some((k) => byKey[k]) ? keys.reduce((a, k) => a + num(byKey, k), 0) - minus.reduce((a, k) => a + num(byKey, k), 0) : null;

const COLUMNS = [
  {
    key: "direct",
    title: "Direct reimbursements",
    target: SECTION.direct,
    color: "#8fa0ff",
    main: { label: "Amount reimbursed", keys: ["drPaid"] },
    lines: [
      { key: "drApproved", label: "Approved amount", keys: ["drApproved"] },
      { key: "drPending", label: "Pending disbursement", keys: ["drToSendAp", "drPendingAp"] },
      // Late bills are inside the figures above; this says how much of the approved amount they are.
      { key: "drSuppApproved", label: "Incl. supplementary claims", keys: ["drSuppApproved"], sub: true },
    ],
  },
  {
    key: "advance",
    title: "Cash advance",
    target: SECTION.advance,
    color: "#eda100",
    main: { label: "Outstanding balance", keys: ["caOutstanding"] },
    lines: [
      { key: "caDisbursed", label: "Amount disbursed", keys: ["caDisbursed"] },
      // Carried forward is already the net carry (a carry between your own paid-out advances is counted once),
      // so Received = this line + Still to settle.
      { key: "caAccounted", label: "Amount settled", keys: ["caUsedOnBills", "caReturned", "caCarriedForward"] },
    ],
  },
  {
    key: "total",
    title: "Consolidated",
    target: SECTION.total,
    color: "#1baf7a",
    main: { label: "Total approved", keys: ["erApproved"] },
    lines: [
      { key: "erAdvanceOffset", label: "Adjusted against advance", keys: ["erAdvanceOffset"] },
      { key: "erPayable", label: "Reimbursable amount", keys: ["erPayable"] },
      { key: "erSuppApproved", label: "Incl. supplementary claims", keys: ["erSuppApproved"], sub: true },
    ],
  },
];

const money = (v, currency) => (v === null ? "-" : formatMoney(v, currency));
const n = (v) => Number(v) || 0;

/**
 * The employee's company cards, from their own card requests: a separate flow (the company pays the card), so it is
 * never part of reimbursement, cash advance or the consolidated total. `requests` = GET /xms/employee/card-requests.
 */
export function cardSummary(requests = []) {
  const live = requests.filter((r) => !["REJECTED", "CANCELLED"].includes(r.status));
  return {
    spent: live.reduce((s, r) => s + n(r.spent), 0),
    limit: live.reduce((s, r) => s + n(r.approvedLimit), 0),
    owed: live.reduce((s, r) => s + n(r.outstanding), 0),
    cardsOut: live.filter((r) => r.cardWithEmployee).length,
    waiting: live.filter((r) => r.status === "REQUESTED").length,
    count: live.length,
  };
}

/** Fourth column: your company cards. Opens Corporate Cards, where the requests and cards are. */
function CardsColumn({ cards, currency, onOpen }) {
  const lines = [
    { key: "cardLimit", label: "Card limit approved", value: cards.limit },
    { key: "cardOwed", label: "Overspend to repay", value: cards.owed },
  ];
  return (
    <button
      type="button"
      data-money-col="cards"
      onClick={onOpen}
      className="relative rounded-xl bg-white/[0.07] py-2.5 pl-4 pr-3 text-left ring-1 ring-white/15 transition hover:bg-white/[0.16] focus:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
    >
      <span aria-hidden="true" className="absolute inset-y-3 left-1.5 w-1 rounded-full" style={{ background: "#5fa8ff" }} />
      <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-white/85">Company cards</p>
      <p className="mt-1 text-xs text-white/60">Spent on your cards</p>
      <p data-money-main className="truncate text-2xl font-bold tabular-nums">{money(cards.spent, currency)}</p>
      <dl className="mt-1.5 space-y-0.5 border-t border-white/10 pt-1.5 text-xs">
        {lines.map((l) => (
          <div key={l.key} data-money-line={l.key} className="flex justify-between gap-3">
            <dt className="truncate text-white/60">{l.label}</dt>
            <dd className={`whitespace-nowrap tabular-nums ${l.key === "cardOwed" && l.value > 0 ? "font-semibold text-amber-200" : "text-white/90"}`}>
              {money(l.value, currency)}
            </dd>
          </div>
        ))}
        <div data-money-line="cardStatus" className="flex justify-between gap-3 pl-2 text-[11px] italic">
          <dt className="truncate text-white/60">
            {cards.count === 0 ? "No card requests yet" : `${cards.cardsOut} card${cards.cardsOut === 1 ? "" : "s"} with you`}
          </dt>
          <dd className="whitespace-nowrap text-white/90">{cards.waiting > 0 ? `${cards.waiting} waiting` : "Paid by the company"}</dd>
        </div>
      </dl>
    </button>
  );
}

// `cards` (optional, from cardSummary): shows the company card column, kept apart from the three money flows.
export default function EmployeeOverview({ byKey, currency, quickActions = [], cards = null, onOpenCards }) {
  return (
    <section
      data-overview
      className="overflow-hidden rounded-2xl border border-slate-100 bg-white shadow-[0_1px_2px_rgba(10,0,130,0.04),0_10px_30px_-18px_rgba(10,0,130,0.25)]"
    >
      <div className="relative overflow-hidden bg-gradient-to-br from-[#0A0082] via-[#18208f] to-[#2f3f9e] px-5 py-4 text-white sm:px-6">
        <span aria-hidden="true" className="pointer-events-none absolute -right-16 -top-20 h-64 w-64 rounded-full bg-white/[0.06]" />
        <span aria-hidden="true" className="pointer-events-none absolute -bottom-24 right-40 h-56 w-56 rounded-full bg-[#ff3d72]/[0.12] blur-2xl" />

        <p className="relative text-[11px] font-semibold uppercase tracking-[0.14em] text-white/60">Your expense money</p>
        <div className={`relative mt-2 grid gap-2 ${cards ? "md:grid-cols-2 xl:grid-cols-4" : "sm:grid-cols-3"}`}>
          {COLUMNS.map((c) => (
            <button
              key={c.key}
              type="button"
              data-money-col={c.key}
              onClick={() => scrollToSection(c.target)}
              className={`relative rounded-xl py-2.5 pl-4 pr-3 text-left ring-1 transition hover:bg-white/[0.16] focus:outline-none focus-visible:ring-2 focus-visible:ring-white/70 ${
                c.key === "total" ? "bg-white/[0.14] ring-white/30" : "bg-white/[0.07] ring-white/15"
              }`}
            >
              <span aria-hidden="true" className="absolute inset-y-3 left-1.5 w-1 rounded-full" style={{ background: c.color }} />
              <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-white/85">{c.title}</p>
              <p className="mt-1 text-xs text-white/60">{c.main.label}</p>
              <p data-money-main className="truncate text-2xl font-bold tabular-nums">{money(sumOf(byKey, c.main.keys), currency)}</p>
              <dl className="mt-1.5 space-y-0.5 border-t border-white/10 pt-1.5 text-xs">
                {c.lines.filter((l) => !l.sub || (sumOf(byKey, l.keys) || 0) > 0).map((l) => (
                  <div key={l.key} data-money-line={l.key} className={`flex justify-between gap-3 ${l.sub ? "pl-2 text-[11px] italic" : ""}`}>
                    <dt className="truncate text-white/60">{l.label}</dt>
                    <dd className="whitespace-nowrap tabular-nums text-white/90">{money(sumOf(byKey, l.keys, l.minus), currency)}</dd>
                  </div>
                ))}
              </dl>
            </button>
          ))}
          {cards && <CardsColumn cards={cards} currency={currency} onOpen={onOpenCards} />}
        </div>
        <HeroQuickActions actions={quickActions} />
      </div>
    </section>
  );
}

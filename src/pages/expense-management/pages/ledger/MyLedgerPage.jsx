import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { AlertTriangle, ArrowDownLeft, ArrowUpDown, ArrowUpRight, BookOpen, ChevronDown, ChevronLeft, ChevronRight, CornerDownRight, RefreshCw } from "lucide-react";
import Breadcrumb from "@/components/Breadcrumb/Breadcrumb";
import LoadingSpinner from "@/components/LoadingSpinner";
import TableFilterBar, { applyTableFilters, distinctOptions, emptyFilterValues, inAmountRange } from "@/pages/expense-management/components/common/TableFilterBar";
import { formatMoney, formatDate } from "@/pages/expense-management/approval-engine/constants/approvalLabels";
import { ledgerApi } from "@/pages/expense-management/api/ledgerApi";
import { useAuth } from "@/contexts/AuthContext";
import PageViewToggle, { PAGE_VIEWS, usePageView } from "@/pages/expense-management/components/page-guide/PageViewToggle";
import MyLedgerGuide from "@/pages/expense-management/pages/ledger/MyLedgerGuide";

// Money ledger, in two modes:
//   "employee": My Ledger, the signed-in employee's own money (GET /xms/employee/ledger/me)
//   "team":     Team Ledger for Finance, every employee's money and who processed each payment (GET /xms/finance/ledger)
// Read as an employee advance account, one column per kind of movement:
//   Debit   (IN)   = paid to the employee: advance paid out, reimbursement paid, late bill paid
//   Credit  (OUT)  = paid back by the employee: advance cash returned, salary deduction
//   Settled (MEMO) = approved bills set off against an advance; no cash moves
// Outstanding (the running balance) = advance still to be accounted for: advance paid out, less bills settled from it,
// cash returned and salary deductions. It reaches zero when an advance is fully cleared. Reimbursements and late bills
// pay for bills already spent, so they are debits that leave Outstanding unchanged.
// Every figure comes from the backend; this page only filters and arranges them.

export const TYPE_LABELS = {
  ADVANCE_DISBURSED: "Advance received",
  REIMBURSEMENT_PAID: "Reimbursement",
  LATE_BILL_PAID: "Late bill paid",
  ADVANCE_RETURNED: "Advance returned",
  SALARY_DEDUCTION: "Salary deduction",
  SETTLED_FROM_ADVANCE: "Settled from advance",
};

// The words that differ between the two modes. Team mode reads from the company's side: money paid out, money back.
export const MODES = {
  employee: {
    title: "My Ledger",
    subtitle: "Credit: the company paid you. Debit: you paid back in cash. Settled: trip bills you spent from your advance (a debit, no cash). Balance Dr: what you still need to settle with bills; Cr: what the company needs to give you.",
    recordSubtitle: "Credit: what the company paid you. Debit: what you spent or paid back. Balance Dr: you need to settle · Cr: the company owes you.",
    debitHint: "You spent / paid back",
    creditHint: "Company paid you",
    balanceHint: "Dr = you need to settle · Cr = company owes you",
    advanceHint: "Paid to you",
    reimbursedHint: "Paid to your bank",
    billsHint: "Spent on the trip",
    returnedHint: "Cash · salary · carry fwd",
    inColumn: "Credit",
    inHint: "Company paid you",
    outColumn: "Debit",
    outHint: "You paid back",
    settledHint: "Debit: trip bills spent",
    companyBooks: false,
    directions: { IN: "Credit (company paid you)", OUT: "Debit (you paid back)", MEMO: "Settled: trip bills spent (no cash)" },
    types: { ADVANCE_DISBURSED: "Advance received" },
    searchPlaceholder: "Reference or title",
    balanceNote: "Balance shows the running figure of your full ledger at each entry",
  },
  team: {
    title: "Team Ledger",
    subtitle: "Kept as the company's books. Debit: paid to the employee (advance, reimbursement). Credit: paid back by the employee (cash returned, salary deduction). Settled: trip bills set off against an advance (a credit, no cash). Balance Dr: the employee still has to settle it; Cr: the company owes the employee.",
    recordSubtitle: "Kept as the company's books. Debit: what the company paid the employee. Credit: what the employee accounted for with trip bills or paid back. Balance Dr: employee needs to settle · Cr: the company owes them.",
    debitHint: "Company paid employee",
    creditHint: "Employee accounted for / paid back",
    balanceHint: "Dr = employee needs to settle · Cr = company owes employee",
    advanceHint: "Paid to employee",
    reimbursedHint: "Paid to employee's bank",
    billsHint: "Spent on the trip",
    returnedHint: "Cash · salary · carry fwd",
    inColumn: "Debit",
    inHint: "Paid to employee",
    outColumn: "Credit",
    outHint: "Paid back by employee",
    settledHint: "Credit: trip bills, no cash",
    directions: { IN: "Debit (paid to employee)", OUT: "Credit (paid back by employee)", MEMO: "Settled: trip bills (a credit, no cash)" },
    // The company's books: money paid to the employee is the Debit side and comes first.
    companyBooks: true,
    types: { ADVANCE_DISBURSED: "Advance paid out" },
    searchPlaceholder: "Employee, reference or description",
    balanceNote: "Balance shows the running figure of the whole team ledger at each entry",
  },
};
const typeLabel = (cfg, type) => cfg.types[type] || TYPE_LABELS[type] || type;

/**
 * Team mode: one plain sentence saying whose money a line is and which way it went, e.g. "Advance paid to Asha Rao",
 * "Deducted from Asha Rao's salary". When it is the signed-in user's own money it says "you" / "your".
 */
export function whoseMoney(e, isMine = false) {
  const name = isMine ? "you" : e.employeeName || e.employeeId || "an employee";
  const owner = isMine ? "your" : `${name}'s`;
  switch (e.type) {
    case "ADVANCE_DISBURSED": return `Advance paid to ${name}`;
    case "REIMBURSEMENT_PAID": return `Reimbursed to ${name}`;
    case "LATE_BILL_PAID": return `Late bill paid to ${name}`;
    case "ADVANCE_RETURNED": return `Advance returned by ${name}`;
    case "SALARY_DEDUCTION": return `Deducted from ${owner} salary`;
    case "SETTLED_FROM_ADVANCE": return `${isMine ? "Your" : owner} bills settled from advance`;
    default: return isMine ? "Your money" : name;
  }
}

export const initials = (name) =>
  String(name || "?").split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join("") || "?";

/** The amount a line carries, whichever column it is in. */
export const amountOf = (e) => Number((e.merged ? e.memoAmount : e.amountIn ?? e.amountOut ?? e.memoAmount) ?? 0);

/**
 * A report that cost more than its advance comes from the backend as two lines: the bills settled from the advance
 * (Settled) and the extra reimbursed to the employee (Debit). Here they are shown as one line, because it is one
 * settlement: Settled carries the whole report (advance part + extra), Debit the extra refunded to the bank. Outstanding
 * still drops only by the advance part (Settled less Debit), so the running balance is the backend's own figure.
 * The line takes the place of the report's last settled line; the reimbursement leaves Outstanding unchanged, so moving
 * it there does not change any running balance.
 */
export function mergeReportSettlements(entries) {
  const key = (e) => `${e.reference || ""}|${e.linkId || ""}`;
  const groups = new Map();
  entries.forEach((e) => {
    const settled = e.type === "SETTLED_FROM_ADVANCE" && e.relatedLinkType === "ADVANCE";
    const excess = e.type === "REIMBURSEMENT_PAID" && !!e.relatedReference;
    if (!(settled || excess) || !e.reference) return;
    const g = groups.get(key(e)) || { settled: [], excess: [] };
    (settled ? g.settled : g.excess).push(e);
    groups.set(key(e), g);
  });
  const replaced = new Map(); // seq of the line the merged one stands in for -> merged line
  const dropped = new Set();
  groups.forEach(({ settled, excess }) => {
    if (settled.length === 0 || excess.length === 0) return;
    const anchor = settled[settled.length - 1];
    const fromAdvance = settled.reduce((sum, e) => sum + Number(e.memoAmount || 0), 0);
    const extra = excess.reduce((sum, e) => sum + Number(e.amountIn || 0), 0);
    const refs = [...new Set([...settled, ...excess].flatMap((e) => String(e.relatedReference || "").split(",").map((r) => r.trim()).filter(Boolean)))];
    replaced.set(anchor.seq, {
      ...anchor,
      merged: true,
      title: anchor.title || excess[0].title,
      relatedReference: refs.join(", "),
      memoAmount: fromAdvance + extra,
      amountIn: extra,
      fromAdvance,
      excessAmount: extra,
    });
    [...settled, ...excess].forEach((e) => e.seq !== anchor.seq && dropped.add(e.seq));
  });
  return entries.filter((e) => !dropped.has(e.seq)).map((e) => replaced.get(e.seq) || e);
}

const time = (e) => (e.date ? new Date(e.date).getTime() : Number.MAX_SAFE_INTEGER);

// Ties keep the ledger order (the backend's), so the running balance still reads sensibly.
export const SORTS = {
  DATE_ASC: { label: "Date: oldest first", compare: (a, b) => time(a) - time(b) || a.seq - b.seq },
  DATE_DESC: { label: "Date: newest first", compare: (a, b) => time(b) - time(a) || b.seq - a.seq },
  AMOUNT_DESC: { label: "Amount: high to low", compare: (a, b) => amountOf(b) - amountOf(a) || a.seq - b.seq },
  AMOUNT_ASC: { label: "Amount: low to high", compare: (a, b) => amountOf(a) - amountOf(b) || a.seq - b.seq },
  REFERENCE: { label: "Reference: A to Z", compare: (a, b) => String(a.reference || "").localeCompare(String(b.reference || "")) || a.seq - b.seq },
};
const DEFAULT_SORT = "DATE_ASC";
const PAGE_SIZES = [10, 25, 50];

/** Quick periods for the period filter, as yyyy-mm-dd in local time. */
const isoDay = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export function periodPresets(today = new Date()) {
  const y = today.getFullYear();
  const m = today.getMonth();
  // Indian financial year: April to March.
  const fyStart = m >= 3 ? y : y - 1;
  return [
    { key: "month", label: "This month", from: isoDay(new Date(y, m, 1)), to: isoDay(today) },
    { key: "3m", label: "Last 3 months", from: isoDay(new Date(y, m - 2, 1)), to: isoDay(today) },
    { key: "fy", label: "This FY", from: isoDay(new Date(fyStart, 3, 1)), to: isoDay(today) },
  ];
}

/** Filters for the shared filter bar. Options list only the values the ledger actually has. */
export function ledgerFilters(entries, mode = "employee") {
  const cfg = MODES[mode] || MODES.employee;
  const has = (key, value) => entries.some((e) => e[key] === value);
  const team = mode === "team";
  const filters = [
    {
      key: "search", label: "Search", type: "search", placeholder: cfg.searchPlaceholder,
      match: (e, q) =>
        `${e.reference || ""} ${e.relatedReference || ""} ${e.relatedTitle || ""} ${e.title || ""} ${e.description || ""} ${team ? `${e.employeeName || ""} ${e.employeeId || ""}` : ""}`
          .toLowerCase()
          .includes(q.trim().toLowerCase()),
    },
  ];
  if (team) {
    filters.push(
      {
        key: "employee", label: "Employee", type: "select",
        options: distinctOptions(entries, (e) => e.employeeName || e.employeeId, "All employees"),
        match: (e, v) => (e.employeeName || e.employeeId) === v,
      },
      {
        key: "processedBy", label: "Processed by", type: "select",
        options: distinctOptions(entries, (e) => e.processedBy, "Anyone"),
        match: (e, v) => e.processedBy === v,
      },
    );
  }
  const sources = Object.keys(SOURCE_TAGS).filter((v) => entries.some((e) => sourceOf(e) === v));
  if (sources.length > 1) {
    filters.push({
      key: "source", label: "Type", type: "select",
      options: [{ label: "All types", value: "" }, ...sources.map((value) => ({ value, label: SOURCE_TAGS[value].label }))],
      match: (e, v) => sourceOf(e) === v,
    });
  }
  filters.push(
    {
      key: "direction", label: "Direction", type: "select",
      options: [{ label: "All directions", value: "" }, ...Object.entries(cfg.directions).filter(([v]) => has("direction", v)).map(([value, label]) => ({ value, label }))],
      match: (e, v) => e.direction === v,
    },
    {
      key: "type", label: "Entry type", type: "select",
      options: [{ label: "All entry types", value: "" }, ...Object.keys(TYPE_LABELS).filter((v) => has("type", v)).map((value) => ({ value, label: typeLabel(cfg, value) }))],
      match: (e, v) => e.type === v,
    },
    { key: "amount", label: "Amount", type: "amountRange", match: (e, v) => inAmountRange(amountOf(e), v) },
  );
  return filters;
}

/** A one-line note for the Type cell: what the line does to the outstanding advance. */
export function effectNote(e, currency = "INR") {
  if (e.merged) return `${formatMoney(e.fromAdvance, currency)} from advance + ${formatMoney(e.excessAmount, currency)} your own money, refunded to bank`;
  if (e.type === "SETTLED_FROM_ADVANCE") return "Bills cleared from advance, no cash moved";
  if (e.type === "REIMBURSEMENT_PAID" || e.type === "LATE_BILL_PAID") return "Paid to bank, nothing to return";
  if (e.type === "ADVANCE_DISBURSED") return "To be settled by bills or returned";
  return null;
}

/**
 * Lines paid for bills the employee already paid from their own money (reimbursements, late bills). They leave the
 * outstanding advance as it is, so the Outstanding cell says so instead of repeating the figure without comment.
 */
export const keepsOutstanding = (e) => e.type === "REIMBURSEMENT_PAID" || e.type === "LATE_BILL_PAID";
export const OUTSTANDING_UNCHANGED_NOTE = "Balance unchanged: paid from own money";

/**
 * For a reimbursement that is the excess over an advance: how much of the same report the advance(s) covered, from the
 * bills settled from each linked advance. Null when the line is not linked to an advance or nothing was settled.
 */
export function advanceCoveredFor(e, bills) {
  if (e.type !== "REIMBURSEMENT_PAID" || !e.relatedReference || !bills) return null;
  const refs = String(e.relatedReference).split(",").map((r) => r.trim()).filter(Boolean);
  let covered = 0;
  refs.forEach((ref) => {
    (bills.get(ref) || []).forEach((b) => {
      if (b.linkType === "REPORT" && (b.linkId ? b.linkId === e.linkId : b.reference === e.reference)) covered += Number(b.amount || 0);
    });
  });
  return covered > 0 ? covered : null;
}

/** The page numbers to show: always the first and last, the current one and its neighbours, "…" for gaps. */
export function pageNumbers(current, total) {
  const keep = new Set([1, total, current - 1, current, current + 1]);
  const out = [];
  for (let p = 1; p <= total; p += 1) {
    if (keep.has(p)) out.push(p);
    else if (out[out.length - 1] !== "…") out.push("…");
  }
  return out;
}

// Team mode links to the pages Finance may open: the advance settlement page and the claim page. Finance has no report
// detail page, so report references are shown as text there.
export const linkFor = (entry, mode = "employee") => {
  if (!entry.linkId) return null;
  const team = mode === "team";
  if (entry.linkType === "REPORT") return team ? null : `/expense-management/expenses/reports/${entry.linkId}`;
  if (entry.linkType === "ADVANCE") return team ? `/expense-management/cash-advance/settlement/${entry.linkId}` : `/expense-management/cash-advance/${entry.linkId}`;
  if (entry.linkType === "CLAIM") return `/expense-management/expenses/supplementary/${entry.linkId}`;
  return null;
};

/**
 * The bills settled from each advance, keyed by the advance's reference: one item per report, its settled amounts summed.
 * Built from the whole ledger, so an advance row lists its bills even when they fall on another page.
 */
export function billsByAdvance(entries) {
  const map = new Map();
  entries.forEach((e) => {
    if (e.type !== "SETTLED_FROM_ADVANCE" || e.relatedLinkType !== "ADVANCE" || !e.relatedReference) return;
    const bills = map.get(e.relatedReference) || new Map();
    const key = e.reference || e.linkId || "-";
    const bill = bills.get(key) || { reference: e.reference, title: e.title, linkType: e.linkType, linkId: e.linkId, amount: 0 };
    bill.amount += Number(e.memoAmount || 0);
    bills.set(key, bill);
    map.set(e.relatedReference, bills);
  });
  return new Map([...map].map(([ref, bills]) => [ref, [...bills.values()]]));
}

/**
 * For each ledger line (by seq), the other lines of this same ledger it belongs with, both ways:
 *   advance received  <-> bills settled from it, the excess reimbursed over it, cash returned / salary deducted for it
 *   settled bills     <-> the excess reimbursement of the same report
 *   late bill paid    <-> the report's other lines
 * Each link is { seq, label }, the label saying what the other line is to this one.
 */
export function ledgerLinks(entries) {
  const links = new Map();
  const add = (from, to, label) => {
    if (!from || !to || from.seq === to.seq) return;
    const list = links.get(from.seq) || [];
    if (!list.some((l) => l.seq === to.seq)) list.push({ seq: to.seq, label });
    links.set(from.seq, list);
  };
  const refsOf = (s) => String(s || "").split(",").map((r) => r.trim()).filter(Boolean);
  const advances = new Map();
  const byRef = new Map();
  entries.forEach((e) => {
    if (!e.reference) return;
    if (e.type === "ADVANCE_DISBURSED") advances.set(e.reference, e);
    byRef.set(e.reference, [...(byRef.get(e.reference) || []), e]);
  });
  entries.forEach((e) => {
    switch (e.type) {
      case "SETTLED_FROM_ADVANCE":
        refsOf(e.relatedReference).forEach((r) => {
          const a = advances.get(r);
          add(e, a, "Advance received");
          add(a, e, "Settled by bills");
        });
        break;
      case "REIMBURSEMENT_PAID":
        refsOf(e.relatedReference).forEach((r) => {
          const a = advances.get(r);
          add(e, a, "Advance received");
          add(a, e, "Excess reimbursed");
        });
        if (e.relatedReference) {
          (byRef.get(e.reference) || []).filter((o) => o.type === "SETTLED_FROM_ADVANCE").forEach((s) => {
            add(e, s, "Settled from advance");
            add(s, e, "Excess reimbursed");
          });
        }
        break;
      case "LATE_BILL_PAID":
        refsOf(e.relatedReference).forEach((r) =>
          (byRef.get(r) || []).forEach((o) => {
            add(e, o, "Report");
            add(o, e, "Late bill paid");
          }),
        );
        break;
      case "ADVANCE_RETURNED":
      case "SALARY_DEDUCTION": {
        const a = advances.get(e.reference);
        add(e, a, "Advance received");
        add(a, e, e.type === "ADVANCE_RETURNED" ? "Advance returned" : "Salary deduction");
        break;
      }
      default:
        break;
    }
  });
  links.forEach((list) => list.sort((x, y) => x.seq - y.seq));
  return links;
}

// The Linked column: each linked line as a coloured text link (what it is, its date and amount) that jumps to that
// line in this table, not to another page. The record's name is left out; it is the same trip as the row itself.
const LINK_TONES = {
  ADVANCE_DISBURSED: "text-emerald-700",
  REIMBURSEMENT_PAID: "text-teal-700",
  LATE_BILL_PAID: "text-teal-700",
  SETTLED_FROM_ADVANCE: "text-sky-700",
  ADVANCE_RETURNED: "text-rose-700",
  SALARY_DEDUCTION: "text-rose-700",
};
const DEFAULT_LINK_TONE = "text-slate-700";

/**
 * Where a line's money comes from: "ADVANCE" for a cash advance and everything settled, returned or deducted against
 * it (and a reimbursement of the extra over an advance); "DIRECT" for a direct expense, reimbursed without any advance.
 * Late bills are left untagged.
 */
export function sourceOf(e) {
  switch (e.type) {
    case "ADVANCE_DISBURSED":
    case "SETTLED_FROM_ADVANCE":
    case "ADVANCE_RETURNED":
    case "SALARY_DEDUCTION":
      return "ADVANCE";
    case "REIMBURSEMENT_PAID":
      return e.relatedReference ? "ADVANCE" : "DIRECT";
    default:
      return null;
  }
}

const SOURCE_TAGS = {
  ADVANCE: { label: "Cash advance", className: "bg-indigo-50 text-indigo-700 ring-indigo-200" },
  DIRECT: { label: "Direct expense", className: "bg-amber-50 text-amber-800 ring-amber-200" },
};

function SourceTag({ entry, source }) {
  const src = source !== undefined ? source : sourceOf(entry);
  const tag = SOURCE_TAGS[src];
  if (!tag) return null;
  return (
    <span data-source={src} className={`inline-flex shrink-0 items-center rounded-full px-2 py-px text-[10px] font-semibold ring-1 ring-inset ${tag.className}`}>
      {tag.label}
    </span>
  );
}

function LinkedCell({ entry, links, bySeq, currency, onJump, compact = false }) {
  const items = (links || []).filter((l) => bySeq.has(l.seq));
  if (items.length === 0) {
    // A direct expense has nothing to link to: say so instead of a bare dash.
    if (entry && sourceOf(entry) === "DIRECT") {
      return <p data-linked-none className="text-[11px] leading-snug text-amber-800">Direct expense<span className="block text-gray-400">Not linked to any cash advance</span></p>;
    }
    return compact ? null : <span className="text-gray-300">-</span>;
  }
  const stop = (ev) => ev.stopPropagation();
  return (
    <ul data-linked className={compact ? "flex flex-wrap gap-x-4 gap-y-1" : "space-y-2"}>
      {items.map((l) => {
        const t = bySeq.get(l.seq);
        const when = t.date ? formatDate(t.date) : "-";
        return (
          <li key={l.seq} className="min-w-0">
            <button
              type="button"
              data-jump={l.seq}
              onClick={(ev) => {
                ev.stopPropagation();
                onJump(l.seq);
              }}
              onKeyDown={stop}
              title={`Go to this ${l.label.toLowerCase()} entry (${when}) in the ledger`}
              className={`group block w-full min-w-0 rounded text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0A0082]/30 ${LINK_TONES[t.type] || DEFAULT_LINK_TONE}`}
            >
              <span className="flex min-w-0 items-center gap-1 text-[11.5px] font-semibold">
                <CornerDownRight size={12} className="shrink-0" aria-hidden="true" />
                <span className="truncate group-hover:underline">{l.label}</span>
              </span>
              <span className="block whitespace-nowrap pl-[16px] text-[10.5px] tabular-nums opacity-75">{when}</span>
              <span className="block whitespace-nowrap pl-[16px] text-[11px] font-medium tabular-nums">{formatMoney(amountOf(t), currency)}</span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/**
 * In words, the other record a line belongs with: the advance its bills were paid from, or the report it pays.
 * `name` is what to show: the record's title (trip or purpose), or its ID when it has no title. `ref` is the ID.
 */
export function relatedOf(e) {
  const of = (text, ref, title) => ({ text, ref, name: title || ref });
  switch (e.type) {
    case "SETTLED_FROM_ADVANCE":
      return e.relatedReference ? of("Paid from advance", e.relatedReference, e.relatedTitle) : null;
    case "REIMBURSEMENT_PAID":
      return e.relatedReference
        ? of("Excess over advance", e.relatedReference, e.relatedTitle)
        : { text: "Direct expense, not linked to an advance" };
    case "LATE_BILL_PAID":
      return e.relatedReference ? of("Late bill for report", e.relatedReference, e.relatedTitle) : null;
    case "ADVANCE_RETURNED":
    case "SALARY_DEDUCTION":
      return e.reference ? of("Unused balance of advance", e.reference, e.title) : null;
    default:
      return null;
  }
}

const inputClass =
  "h-10 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-700 focus:border-[#0A0082] focus:outline-none focus:ring-2 focus:ring-[#0A0082]/20";

// The entry cell: direction icon, title, the reference as a link, and the description.
// Team mode: the first line says whose money it is, in words, with their initials; tags mark your own lines.
function TeamEntryDetails({ entry: e, currency, me }) {
  const cfg = MODES.team;
  const memo = e.direction === "MEMO";
  const href = linkFor(e, "team");
  const mine = !!me && e.employeeId === me;
  const byMe = !!me && e.processedById === me;
  const tone = e.direction === "IN" ? "text-emerald-700" : e.direction === "OUT" ? "text-rose-700" : "text-slate-600";
  return (
    <div className="flex min-w-0 items-start gap-2.5" data-employee>
      <span
        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold ${mine ? "bg-amber-100 text-amber-800" : "bg-[#0A0082]/[0.07] text-[#0A0082]"}`}
        title={e.employeeName || e.employeeId}
        aria-hidden="true"
      >
        {initials(e.employeeName || e.employeeId)}
      </span>
      <div className="min-w-0">
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className={`font-semibold ${tone}`} data-whose>{whoseMoney(e, mine)}</span>
          {mine && <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-amber-800">You</span>}
        </p>
        {mine && <p className="text-[11px] text-slate-400">{e.employeeName || e.employeeId}</p>}
        <p className="mt-0.5 flex flex-wrap items-baseline gap-x-2 text-xs">
          <span className="text-slate-600">{typeLabel(cfg, e.type)}</span>
          <SourceTag entry={e} />
          {e.reference &&
            (href ? (
              <Link to={href} title={e.reference} onClick={(ev) => ev.stopPropagation()} className="max-w-full truncate font-medium text-[#0A0082] hover:underline">
                {e.reference}
              </Link>
            ) : (
              <span className="max-w-full truncate text-slate-500">{e.reference}</span>
            ))}
        </p>
        <p className="mt-0.5 break-words text-xs leading-snug text-slate-400">
          {e.description}
          {memo && ` · ${formatMoney(e.memoAmount, currency)} (no cash moved)`}
        </p>
        {(e.processedBy || byMe) && (
          <p className="mt-1 text-xs">
            {byMe ? (
              <span className="rounded-full bg-[#0A0082]/[0.07] px-2 py-0.5 font-medium text-[#0A0082]">Processed by you</span>
            ) : (
              <span className="text-slate-500">
                Processed by <span className="font-medium text-slate-700">{e.processedBy}</span>
              </span>
            )}
          </p>
        )}
      </div>
    </div>
  );
}

function EntryDetails({ entry: e, currency, mode = "employee", me }) {
  if (mode === "team") return <TeamEntryDetails entry={e} currency={currency} me={me} />;
  const cfg = MODES[mode] || MODES.employee;
  const memo = e.direction === "MEMO";
  const href = linkFor(e, mode);
  const title = e.title || e.reference || typeLabel(cfg, e.type);
  return (
    <div className="flex min-w-0 items-start gap-2">
      <span className="flex h-5 w-4 shrink-0 items-center" aria-hidden="true">
        {e.direction === "IN" && <ArrowDownLeft size={15} className="text-emerald-600" />}
        {e.direction === "OUT" && <ArrowUpRight size={15} className="text-rose-600" />}
        {memo && <BookOpen size={15} className="text-slate-400" />}
      </span>
      <div className="min-w-0">
        <p className="flex flex-wrap items-baseline gap-x-2">
          <span className={memo ? "" : "font-medium text-slate-800"}>{typeLabel(cfg, e.type)}</span>
          <SourceTag entry={e} />
        </p>
        {/* The record's title, linking to the record itself. */}
        <p className="mt-0.5 break-words text-xs leading-snug">
          {href ? (
            <Link to={href} onClick={(ev) => ev.stopPropagation()} className="font-medium text-[#0A0082] hover:underline">
              {title}
            </Link>
          ) : (
            <span className="text-slate-500">{title}</span>
          )}
          {memo && <span className="text-slate-400"> · no cash moved</span>}
        </p>
        {e.merged && <p className="mt-0.5 text-[11px] leading-snug text-slate-400">{effectNote(e, currency)}</p>}
      </div>
    </div>
  );
}

// Ledger table cells (both modes), laid out like the other expense tables: the record's title in bold with its
// reference underneath, and the kind of movement in its own column. Team mode adds one small line for whose money it
// is and who processed it.
function TitleCell({ entry: e, mode, me, currency }) {
  const cfg = MODES[mode] || MODES.employee;
  const href = linkFor(e, mode);
  const title = e.title || e.reference || typeLabel(cfg, e.type);
  const team = mode === "team";
  const mine = team && !!me && e.employeeId === me;
  const byMe = team && !!me && e.processedById === me;
  const employee = e.employeeName || e.employeeId;
  return (
    <div className="min-w-0">
      {href ? (
        <Link to={href} onClick={(ev) => ev.stopPropagation()} title={e.reference || title} className="block truncate text-[13px] font-semibold text-gray-900 hover:text-[#0A0082] hover:underline">
          {title}
        </Link>
      ) : (
        <p className="truncate text-[13px] font-semibold text-gray-900" title={e.reference || title}>{title}</p>
      )}
      <div className="mt-1"><TypeCell entry={e} mode={mode} currency={currency} /></div>
      {team && (
        <p className="mt-1 flex min-w-0 items-center gap-1.5 text-[11px] text-gray-500" data-employee>
          <span
            className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[9px] font-semibold ${mine ? "bg-amber-100 text-amber-800" : "bg-[#0A0082]/[0.07] text-[#0A0082]"}`}
            aria-hidden="true"
          >
            {initials(employee)}
          </span>
          <span className="truncate" title={employee}>
            <span className="font-medium text-gray-700" data-whose>{whoseMoney(e, mine)}</span>
            {mine && <span className="ml-1 rounded-full bg-amber-100 px-1.5 py-px text-[9px] font-semibold uppercase text-amber-800">You</span>}
            {(e.processedBy || byMe) && (
              <> · Processed by {byMe ? <span className="font-medium text-[#0A0082]">you</span> : <span className="font-medium text-gray-700">{e.processedBy}</span>}</>
            )}
          </span>
        </p>
      )}
    </div>
  );
}

function TypeCell({ entry: e, mode, currency }) {
  const cfg = MODES[mode] || MODES.employee;
  const memo = e.direction === "MEMO";
  return (
    <div className="flex min-w-0 items-start gap-1.5">
      <span className="flex h-4 w-4 shrink-0 items-center" aria-hidden="true">
        {e.direction === "IN" && <ArrowDownLeft size={14} className="text-emerald-600" />}
        {e.direction === "OUT" && <ArrowUpRight size={14} className="text-rose-600" />}
        {memo && <BookOpen size={14} className="text-gray-400" />}
      </span>
      <div className="min-w-0">
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-gray-700">
          {typeLabel(cfg, e.type)}
          <SourceTag entry={e} />
        </p>
        {effectNote(e, currency) && <p className="mt-0.5 text-[11px] leading-snug text-gray-400">{effectNote(e, currency)}</p>}
      </div>
    </div>
  );
}

const pageButton =
  "flex h-8 min-w-8 items-center justify-center rounded-lg border px-2 text-sm tabular-nums transition disabled:cursor-not-allowed disabled:border-slate-100 disabled:bg-slate-50 disabled:text-slate-300";

// Table footer: what is shown, numbered pages with previous/next, and how many rows per page.
function PaginationBar({ page, totalPages, pageSize, first, last, total, onPage, onPageSize, noun = "entries" }) {
  return (
    <nav aria-label="Ledger pages" className="flex flex-col gap-3 border-t border-slate-100 px-4 py-3 text-sm text-slate-500 sm:flex-row sm:items-center sm:justify-between">
      <p data-page-summary>
        Showing <span className="font-semibold text-slate-800 tabular-nums">{first}–{last}</span> of{" "}
        <span className="font-semibold text-slate-800 tabular-nums">{total}</span> {noun}
      </p>
      <div className="flex items-center gap-1">
        <button type="button" onClick={() => onPage(page - 1)} disabled={page === 1} aria-label="Previous page" className={`${pageButton} border-slate-200 bg-white text-slate-600 hover:border-[#0A0082] hover:text-[#0A0082]`}>
          <ChevronLeft size={15} />
        </button>
        {pageNumbers(page, totalPages).map((p, i) =>
          p === "…" ? (
            <span key={`gap-${i}`} className="px-1 text-slate-400">…</span>
          ) : (
            <button
              key={p}
              type="button"
              onClick={() => onPage(p)}
              aria-label={`Page ${p}`}
              aria-current={p === page ? "page" : undefined}
              className={`${pageButton} ${p === page ? "border-[#0A0082] bg-[#0A0082] font-semibold text-white" : "border-slate-200 bg-white text-slate-600 hover:border-[#0A0082] hover:text-[#0A0082]"}`}
            >
              {p}
            </button>
          ),
        )}
        <button type="button" onClick={() => onPage(page + 1)} disabled={page === totalPages} aria-label="Next page" className={`${pageButton} border-slate-200 bg-white text-slate-600 hover:border-[#0A0082] hover:text-[#0A0082]`}>
          <ChevronRight size={15} />
        </button>
      </div>
      <label className="flex items-center gap-2">
        Rows per page
        <select aria-label="Rows per page" value={pageSize} onChange={(e) => onPageSize(Number(e.target.value))} className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-sm text-slate-700 focus:border-[#0A0082] focus:outline-none">
          {PAGE_SIZES.map((n) => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
        </select>
      </label>
    </nav>
  );
}


// ---------------------------------------------------------------------------------------------------------------------
// Record view: one row per record (a cash advance, or a direct expense report) instead of one row per ledger line. Each
// record carries its dated steps (received, settled, reimbursed, returned) and its totals. The totals are sums of the
// backend's own amounts; nothing else is worked out here.

const refsList = (s) => String(s || "").split(",").map((r) => r.trim()).filter(Boolean);
const round2 = (n) => Math.round(n * 100) / 100;

/** A step's label inside a record: the extra over an advance gets its own name. */
export function stepLabel(e, mode = "employee") {
  if (e.type === "REIMBURSEMENT_PAID" && e.relatedReference) return "Extra reimbursed (over advance)";
  if (e.type === "SETTLED_FROM_ADVANCE") return "Settled by bills";
  return typeLabel(MODES[mode] || MODES.employee, e.type);
}

/**
 * Groups ledger lines into records. A cash advance record holds the advance, the bills settled from it, the extra
 * reimbursed over it, and cash returned / salary deducted for it. A direct expense record holds its reimbursement.
 * A late bill joins the record of its report. Records come out in the order of their first step.
 */
export function ledgerRecords(entries, advances = []) {
  const records = new Map();
  // What the backend says is being done with each advance's balance (carried forward, salary deduction to come).
  const infoOf = new Map((advances || []).filter((a) => a?.reference).map((a) => [a.reference, a]));
  const add = (key, e) => {
    const r = records.get(key) || { key, steps: [] };
    r.steps.push(e);
    records.set(key, r);
  };
  const advKey = (ref) => `ADV|${ref}`;
  const late = [];
  entries.forEach((e) => {
    const related = refsList(e.relatedReference)[0];
    switch (e.type) {
      case "ADVANCE_DISBURSED":
      case "ADVANCE_RETURNED":
      case "SALARY_DEDUCTION":
        return add(e.reference ? advKey(e.reference) : `LINE|${e.seq}`, e);
      case "SETTLED_FROM_ADVANCE":
      case "REIMBURSEMENT_PAID":
        return add(related ? advKey(related) : `REP|${e.reference || e.seq}`, e);
      case "LATE_BILL_PAID":
        return late.push(e);
      default:
        return add(`LINE|${e.seq}`, e);
    }
  });
  // A late bill joins whichever record already holds a line of its report; otherwise it starts the report's record.
  late.forEach((e) => {
    const rep = refsList(e.relatedReference)[0];
    const home = rep && [...records.values()].find((r) => r.steps.some((s) => s.reference === rep));
    add(home ? home.key : `REP|${rep || e.reference || e.seq}`, e);
  });
  // Carry-forward moves balance between advances; it is not a ledger line, so it is added to each advance's record as
  // an undated line: brought in (Cr) on the advance that took it, carried out (Dr) on the advance it left. An advance
  // funded only by a carried-in balance has no line of its own, so it gets a record here.
  let synthetic = 0;
  infoOf.forEach((info, ref) => {
    const carriedIn = Number(info.carriedIn || 0);
    // A balance held for the next advance has not gone anywhere yet: it stays on this advance's balance (as it does in
    // the ledger's running balance) and is only mentioned in a note. Only what a later advance took in is carried out.
    const carriedOut = round2(Number(info.carriedOut || 0) - Number(info.carryForwardHeld || 0));
    if (carriedIn <= 0 && carriedOut <= 0) return;
    const key = advKey(ref);
    const known = records.get(key);
    const base = { reference: ref, linkType: "ADVANCE", linkId: info.advanceId, employeeId: info.employeeId, employeeName: known?.steps[0]?.employeeName, title: known?.steps[0]?.title, date: null, synthetic: true };
    if (carriedIn > 0) {
      synthetic += 1;
      add(key, { ...base, seq: 1e9 + synthetic, type: "BROUGHT_FORWARD", direction: "IN", amountIn: carriedIn });
    }
    if (carriedOut > 0) {
      synthetic += 1;
      add(key, { ...base, seq: 1e9 + synthetic, type: "CARRIED_FORWARD", direction: "OUT", amountOut: carriedOut });
    }
  });

  const sum = (steps, pick) => round2(steps.reduce((n, s) => n + Number(pick(s) || 0), 0));
  return [...records.values()]
    .map((r) => {
      const steps = [...r.steps].sort((a, b) => time(a) - time(b) || a.seq - b.seq);
      const advance = r.key.startsWith("ADV|");
      const disbursed = steps.find((s) => s.type === "ADVANCE_DISBURSED");
      const main = disbursed || steps[0];
      const settledLines = steps.filter((s) => s.type === "SETTLED_FROM_ADVANCE");
      const received = sum(steps, (s) => (s.type === "ADVANCE_DISBURSED" ? s.amountIn : 0));
      const settled = sum(settledLines, (s) => s.memoAmount);
      const fromAdvance = sum(settledLines, (s) => (s.merged ? s.fromAdvance : s.memoAmount));
      const reimbursed = sum(steps, (s) =>
        s.type === "REIMBURSEMENT_PAID" || s.type === "LATE_BILL_PAID" ? s.amountIn : s.merged ? s.excessAmount : 0);
      const returned = sum(steps, (s) => (s.type === "ADVANCE_RETURNED" || s.type === "SALARY_DEDUCTION" ? s.amountOut : 0));
      const advanceRef = advance ? r.key.slice(4) : null;
      const info = advanceRef ? infoOf.get(advanceRef) : null;
      const carriedIn = sum(steps, (s) => (s.type === "BROUGHT_FORWARD" ? s.amountIn : 0));
      const carriedOut = sum(steps, (s) => (s.type === "CARRIED_FORWARD" ? s.amountOut : 0));
      const held = round2(Number(info?.carryForwardHeld || 0));
      const deductions = (info?.deductions || []).filter((d) => Number(d.amount) > 0);
      const hasOpening = !!disbursed || carriedIn > 0;
      // Outstanding only means something for an advance whose payout (or carried-in balance) is in this ledger.
      const outstanding = advance && hasOpening ? round2(received + carriedIn - fromAdvance - returned - carriedOut) : null;
      const kind = advance ? "ADVANCE" : sourceOf(main);
      let status;
      if (advance) {
        // Status says only where the balance stands; carry-forward and salary deductions are told in the notes.
        if (outstanding == null) status = "Settled";
        else if (Math.abs(outstanding) < 0.005) status = "Cleared";
        else if (fromAdvance + returned + carriedOut > 0) status = "Partly settled";
        else status = "Open";
      } else status = kind === "DIRECT" ? "Reimbursed" : "Paid";
      // The record's own page: the advance, or the report.
      const pageEntry = advance
        ? disbursed || { linkType: "ADVANCE", linkId: steps.find((s) => s.relatedLinkId)?.relatedLinkId }
        : main;
      return {
        key: r.key,
        kind,
        steps,
        title: (disbursed && disbursed.title) || (advance ? steps.find((s) => s.relatedTitle)?.relatedTitle : main.title) || main.title || advanceRef || main.reference || stepLabel(main),
        reference: advanceRef || main.reference,
        pageEntry,
        employeeId: main.employeeId,
        employeeName: main.employeeName,
        received,
        settled,
        reimbursed,
        returned,
        outstanding,
        carriedIn,
        carriedOut,
        held,
        deductions,
        ...recordLedger(steps, advance && !hasOpening),
        status,
        date: (steps.find((s) => s.date) || steps[0]).date,
        lastDate: ([...steps].reverse().find((s) => s.date) || steps[steps.length - 1]).date,
        seq: steps[0].seq,
        total: received || settled || reimbursed || returned,
      };
    })
    .sort((a, b) => time(a) - time(b) || a.seq - b.seq);
}

/** "2027-01" -> "Jan 2027". */
export function monthLabel(ym) {
  const m = /^(\d{4})-(\d{2})/.exec(String(ym || ""));
  if (!m) return ym || "";
  return new Date(Number(m[1]), Number(m[2]) - 1, 1).toLocaleString("en-GB", { month: "short", year: "numeric" });
}

/** What is still to come on an advance record, not posted yet: a balance held to carry forward, salary deductions. */
export function pendingOf(r) {
  const out = [];
  if (r.held > 0) out.push({ key: "held", when: "Pending", label: "To Carry forward (held for next advance)", amount: r.held });
  (r.deductions || []).forEach((d, i) =>
    out.push({ key: `ded-${i}`, when: monthLabel(d.payrollMonth), label: `To Salary deduction (${d.status === "REQUESTED" ? "sent to payroll" : "scheduled"})`, amount: Number(d.amount) }));
  return out;
}

export const RECORD_SORTS = {
  DATE_ASC: (a, b) => time(a) - time(b) || a.seq - b.seq,
  DATE_DESC: (a, b) => time(b) - time(a) || b.seq - a.seq,
  AMOUNT_DESC: (a, b) => b.total - a.total || a.seq - b.seq,
  AMOUNT_ASC: (a, b) => a.total - b.total || a.seq - b.seq,
  REFERENCE: (a, b) => String(a.reference || "").localeCompare(String(b.reference || "")) || a.seq - b.seq,
};

const STATUS_TONES = {
  Cleared: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  Reimbursed: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  Paid: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  Settled: "bg-sky-50 text-sky-700 ring-sky-200",
  "Partly settled": "bg-sky-50 text-sky-700 ring-sky-200",
  Open: "bg-amber-50 text-amber-800 ring-amber-200",
};

function StatusPill({ status }) {
  return (
    <span data-status className={`inline-flex items-center whitespace-nowrap rounded-full px-2 py-0.5 text-[10.5px] font-semibold ring-1 ring-inset ${STATUS_TONES[status] || STATUS_TONES.Paid}`}>
      {status}
    </span>
  );
}

/**
 * A record as ledger lines, in date order. The ledger is kept from the employee's side:
 *   Credit = what the company paid the employee: the advance, reimbursements to the bank
 *   Debit  = what the employee spent or paid back, which settles the advance: trip bills, cash returned, salary deduction
 * A reimbursement is the bills spent (Dr) and then the payment to the bank (Cr); the extra over an advance likewise.
 * Balance = credits less debits: a Cr balance is company money still with the employee, to be settled; a Dr balance is
 * owed to the employee. For an advance it ends at the outstanding amount. `noOpening` marks an advance whose payout is
 * not in this ledger: no balance is shown then.
 */
export function recordLedger(steps, noOpening = false) {
  const lines = [];
  const line = (s, suffix, particulars, column, side, amount, note) =>
    lines.push({
      key: `${s.seq}${suffix}`, seq: s.seq, date: s.date, particulars, note, column, step: s,
      debit: side === "Dr" ? Number(amount || 0) : null,
      credit: side === "Cr" ? Number(amount || 0) : null,
    });
  steps.forEach((s) => {
    switch (s.type) {
      case "ADVANCE_DISBURSED":
        line(s, "", "Advance received", "advance", "Cr", s.amountIn);
        break;
      case "SETTLED_FROM_ADVANCE":
        if (s.merged) {
          line(s, "d", "Trip bills settled", "bills", "Dr", s.memoAmount, { fromAdvance: s.fromAdvance, extra: s.excessAmount });
          line(s, "c", "Extra reimbursed to bank", "reimbursed", "Cr", s.excessAmount);
        } else line(s, "", "Trip bills settled from advance", "bills", "Dr", s.memoAmount);
        break;
      case "REIMBURSEMENT_PAID":
      case "LATE_BILL_PAID":
        line(s, "d", "Trip bills spent", "bills", "Dr", s.amountIn);
        line(s, "c", s.type === "LATE_BILL_PAID" ? "Late bill paid to bank" : s.relatedReference ? "Extra reimbursed to bank" : "Reimbursed to bank", "reimbursed", "Cr", s.amountIn);
        break;
      case "ADVANCE_RETURNED":
        line(s, "", "Cash returned", "returned", "Dr", s.amountOut);
        break;
      case "SALARY_DEDUCTION":
        line(s, "", "Salary deduction", "returned", "Dr", s.amountOut);
        break;
      case "CARRIED_FORWARD":
        line(s, "", "Balance carried forward", "returned", "Dr", s.amountOut);
        break;
      case "BROUGHT_FORWARD":
        line(s, "", "Balance brought forward from an earlier advance", "advance", "Cr", s.amountIn);
        break;
      default:
        if (s.amountIn != null) line(s, "", typeLabel(MODES.employee, s.type), "reimbursed", "Cr", s.amountIn);
        else line(s, "", typeLabel(MODES.employee, s.type), "returned", "Dr", s.amountOut);
    }
  });
  let run = 0;
  lines.forEach((l) => {
    run = round2(run + (l.credit || 0) - (l.debit || 0));
    l.balance = noOpening ? null : run;
  });
  const debit = round2(lines.reduce((n, l) => n + (l.debit || 0), 0));
  const credit = round2(lines.reduce((n, l) => n + (l.credit || 0), 0));
  const cols = { advance: 0, reimbursed: 0, bills: 0, returned: 0 };
  lines.forEach((l) => {
    cols[l.column] = round2(cols[l.column] + (l.debit || l.credit || 0));
  });
  return { lines, debit, credit, cols, balance: noOpening ? null : round2(credit - debit) };
}

/**
 * A balance the way this ledger writes it. The figure is what the employee still has to account for, so a positive
 * one is "Dr" (the employee needs to settle it with bills, or return it) and a negative one is "Cr" (the company needs
 * to give the employee that much). Zero is plain "INR 0.00".
 */
export function formatBalance(n, currency = "INR") {
  if (n == null) return "-";
  if (Math.abs(n) < 0.005) return formatMoney(0, currency);
  return `${formatMoney(Math.abs(n), currency)} ${n > 0 ? "Dr" : "Cr"}`;
}

const dash = <span className="font-normal text-gray-300">-</span>;
const amountOrDash = (n, currency) => (n ? formatMoney(n, currency) : dash);

// The record view's amount columns, Credit first: Credit (what the company paid you) is Advance + Reimbursed,
// Debit (what you spent / paid back) is Trip bills + Returned.
const COLUMNS = [
  { key: "advance", label: "Advance", side: "Cr", tone: "text-emerald-700", edge: true },
  { key: "reimbursed", label: "Reimbursed", side: "Cr", tone: "text-emerald-700" },
  { key: "bills", label: "Trip bills", side: "Dr", tone: "text-sky-700", edge: true },
  { key: "returned", label: "Returned", side: "Dr", tone: "text-rose-600" },
];

const lineTone = (l) => (l.credit ? "text-emerald-700" : "text-rose-600");

// recordLedger() keeps money paid to the employee in `credit` (the employee's side). In the company's books (Team
// Ledger) that same line is a Debit. Returns the side to print, "Dr" or "Cr"; ledger lines read "To …" on the debit side.
export const shownSide = (l, cfg) => ((l.credit ? !cfg.companyBooks : !!cfg.companyBooks) ? "Cr" : "Dr");

// The record view: a ledger with one row per record (Debit / Credit / Balance). Opening a record lists its dated lines
// right under it, in the same Debit / Credit / Balance columns, like the page of a ledger book.
function RecordLedger({ records, mode, currency, me, expanded, onToggle, emptyText, footer }) {
  const cfg = MODES[mode] || MODES.employee;
  const team = mode === "team";
  const span = (r) => {
    const a = r.date ? formatDate(r.date) : "-";
    const b = r.lastDate ? formatDate(r.lastDate) : "-";
    return a === b ? a : `${a} – ${b}`;
  };
  const head = (label, hint) => (
    <th className="px-3 py-3 text-right">
      {label}
      <span className="block text-[10px] font-normal normal-case tracking-normal text-white/70">{hint}</span>
    </th>
  );
  const titleOf = (r, className) => {
    const href = linkFor(r.pageEntry || {}, mode);
    return href ? (
      <Link to={href} onClick={(ev) => ev.stopPropagation()} title={r.reference || r.title} className={`${className} hover:text-[#0A0082] hover:underline`}>{r.title}</Link>
    ) : (
      <span title={r.reference || r.title} className={className}>{r.title}</span>
    );
  };
  const employee = (r) => {
    if (!team) return null;
    const mine = !!me && r.employeeId === me;
    const name = r.employeeName || r.employeeId;
    return (
      <p className="mt-1 flex min-w-0 items-center gap-1.5 text-[11px] text-gray-500" data-employee>
        <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[9px] font-semibold ${mine ? "bg-amber-100 text-amber-800" : "bg-[#0A0082]/[0.07] text-[#0A0082]"}`} aria-hidden="true">{initials(name)}</span>
        <span className="truncate font-medium text-gray-700">{mine ? "You" : name}</span>
      </p>
    );
  };
  const processed = (s) =>
    team && (s.processedBy || (me && s.processedById === me)) ? (
      <span className="block text-[10.5px] text-gray-400">
        Processed by {me && s.processedById === me ? <span className="font-medium text-[#0A0082]">you</span> : <span className="font-medium text-gray-600">{s.processedBy}</span>}
      </span>
    ) : null;
  const noteOf = (l) =>
    l.note ? `${formatMoney(l.note.fromAdvance, currency)} from advance + ${formatMoney(l.note.extra, currency)} your own money` : null;
  const toggleProps = (r) => ({
    onClick: () => onToggle(r.key),
    onKeyDown: (ev) => (ev.key === "Enter" || ev.key === " ") && (ev.preventDefault(), onToggle(r.key)),
    role: "button",
    tabIndex: 0,
    "aria-expanded": expanded.has(r.key),
  });
  return (
    <>
      <div className="md:overflow-x-auto">
        <table data-view="record" className="hidden w-full min-w-[920px] table-fixed text-left text-xs text-gray-700 md:table">
          <colgroup>
            <col />
            <col className="w-[124px]" />
            <col className="w-[112px]" />
            <col className="w-[112px]" />
            <col className="w-[112px]" />
            <col className="w-[112px]" />
            <col className="w-[136px]" />
            <col className="w-[120px]" />
          </colgroup>
          {/* Short labels only; what each side means is in the tooltips and the page subtitle. */}
          <thead className="bg-gradient-to-r from-blue-900 to-indigo-900 text-white [&_th]:whitespace-nowrap">
            <tr className="text-[11px] font-semibold uppercase tracking-wider">
              <th rowSpan={2} className="px-3 py-3 pl-5 align-middle">Record</th>
              <th rowSpan={2} className="px-3 py-3 align-middle">Type</th>
              {/* First pair (Advance, Reimbursed) is money paid to the employee: Credit on the employee's side, Debit in
                  the company's books. The second pair (Trip bills, Returned) is the other side. */}
              {[
                { side: cfg.companyBooks ? "Debit" : "Credit", hint: cfg.companyBooks ? cfg.debitHint : cfg.creditHint },
                { side: cfg.companyBooks ? "Credit" : "Debit", hint: cfg.companyBooks ? cfg.creditHint : cfg.debitHint },
              ].map((g) => (
                <th key={g.side} colSpan={2} className="border-b border-l border-white/15 px-3 pb-1.5 pt-2.5 text-center" data-group={g.side.toLowerCase()} title={g.hint}>{g.side}</th>
              ))}
              <th rowSpan={2} className="border-l border-white/15 px-3 py-3 text-right align-middle" title={cfg.balanceHint}>Balance</th>
              <th rowSpan={2} className="px-3 py-3 pr-5 align-middle">Status</th>
            </tr>
            <tr className="text-[11px] font-medium text-white/85">
              <th className="border-l border-white/15 px-3 pb-2 pt-1.5 text-right" title={cfg.advanceHint}>Advance</th>
              <th className="px-3 pb-2 pt-1.5 text-right" title={cfg.reimbursedHint}>Reimbursed</th>
              <th className="border-l border-white/15 px-3 pb-2 pt-1.5 text-right" title={cfg.billsHint}>Trip bills</th>
              <th className="px-3 pb-2 pt-1.5 text-right" title={cfg.returnedHint}>Returned</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {records.length === 0 && (
              <tr><td colSpan={8} className="px-4 py-10 text-center text-gray-400">{emptyText}</td></tr>
            )}
            {records.map((r) => {
              const open = expanded.has(r.key);
              return (
                <React.Fragment key={r.key}>
                  <tr data-record={r.key} {...toggleProps(r)} className={`cursor-pointer align-top transition hover:bg-gray-50/80 ${open ? "bg-slate-50/70" : ""} ${team && me && r.employeeId === me ? "bg-amber-50/40" : ""}`}>
                    <td className="px-3 py-3 pl-5">
                      <div className="flex min-w-0 items-start gap-2">
                        <ChevronRight size={15} className={`mt-0.5 shrink-0 text-gray-400 transition-transform ${open ? "rotate-90" : ""}`} aria-hidden="true" />
                        <div className="min-w-0">
                          {titleOf(r, "block truncate text-[13px] font-semibold text-gray-900")}
                          <p className="mt-0.5 text-[11px] text-gray-400">{span(r)}</p>
                          {employee(r)}
                        </div>
                      </div>
                    </td>
                    <td className="px-3 py-3" data-type><SourceTag source={r.kind} /></td>
                    {COLUMNS.map((c) => (
                      <td key={c.key} className={`whitespace-nowrap px-3 py-3 text-right text-[13px] font-semibold tabular-nums ${c.tone} ${c.edge ? "border-l border-gray-100" : ""}`} data-col={c.key}>
                        {amountOrDash(r.cols[c.key], currency)}
                      </td>
                    ))}
                    <td className="whitespace-nowrap border-l border-gray-100 px-3 py-3 text-right text-[13px] font-semibold tabular-nums text-gray-900" data-balance>
                      {r.balance == null ? dash : formatBalance(r.balance, currency)}
                    </td>
                    <td className="px-3 py-3 pr-5"><StatusPill status={r.status} /></td>
                  </tr>
                  {open && r.lines.map((l) => (
                    <tr key={l.key} data-line={l.key} data-record-line={r.key} className="bg-slate-50/70 align-top text-gray-600">
                      <td className="py-2 pl-12 pr-3">
                        <div className="grid grid-cols-[92px_minmax(0,1fr)] gap-3">
                          <span className="whitespace-nowrap tabular-nums text-gray-500">{l.date ? formatDate(l.date) : l.step?.synthetic ? "Carry fwd" : "-"}</span>
                          <span className="min-w-0">
                            <span className="font-medium text-gray-800">{shownSide(l, cfg) === "Dr" ? "To " : "By "}{l.particulars}</span>
                            {noteOf(l) && <span className="block text-[10.5px] text-gray-400">{noteOf(l)}</span>}
                            {processed(l.step)}
                          </span>
                        </div>
                      </td>
                      <td />
                      {COLUMNS.map((c) => (
                        <td key={c.key} className={`whitespace-nowrap px-3 py-2 text-right font-medium tabular-nums ${c.tone} ${c.edge ? "border-l border-gray-100" : ""}`}>
                          {l.column === c.key ? formatMoney(l.debit || l.credit, currency) : ""}
                        </td>
                      ))}
                      <td className="whitespace-nowrap border-l border-gray-100 px-3 py-2 text-right tabular-nums text-gray-700">{l.balance == null ? "" : formatBalance(l.balance, currency)}</td>
                      <td />
                    </tr>
                  ))}
                  {/* Still to come, not posted yet: shown in grey and left out of the balance. */}
                  {open && pendingOf(r).map((x) => (
                    <tr key={x.key} data-scheduled className="bg-slate-50/70 align-top italic text-gray-400">
                      <td className="py-2 pl-12 pr-3">
                        <div className="grid grid-cols-[92px_minmax(0,1fr)] gap-3">
                          <span className="whitespace-nowrap">{x.when}</span>
                          <span>{x.label}</span>
                        </div>
                      </td>
                      <td />
                      <td />
                      <td />
                      <td />
                      <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums">{formatMoney(x.amount, currency)}</td>
                      <td />
                      <td />
                    </tr>
                  ))}
                </React.Fragment>
              );
            })}
            {footer && (
              <tr className="bg-[#0A0082]/[0.04] font-semibold text-[#0A0082]">
                <td className="px-3 py-3 pl-5" colSpan={6}>{footer.label}</td>
                <td className="whitespace-nowrap px-3 py-3 text-right text-[13px] tabular-nums">{formatBalance(footer.amount, currency)}</td>
                <td />
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Small screens: one card per record; tap it to see its dated lines. */}
      <ul data-view="record" className="divide-y divide-slate-100 md:hidden">
        {records.length === 0 && <li className="px-4 py-10 text-center text-sm text-slate-400">{emptyText}</li>}
        {records.map((r) => {
          const open = expanded.has(r.key);
          return (
            <li key={r.key} data-record={r.key} className="px-4 py-3 text-sm">
              <div {...toggleProps(r)} className="cursor-pointer">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      {titleOf(r, "font-semibold text-slate-900")}
                      <SourceTag source={r.kind} />
                    </div>
                    <p className="mt-0.5 text-[11px] text-slate-400">{span(r)}</p>
                    {employee(r)}
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <StatusPill status={r.status} />
                    <ChevronDown size={15} className={`text-slate-400 transition-transform ${open ? "rotate-180" : ""}`} aria-hidden="true" />
                  </div>
                </div>
                <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 text-xs">
                  {COLUMNS.filter((c) => r.cols[c.key]).map((c) => (
                    <div key={c.key} className="flex justify-between gap-2">
                      <dt className="text-slate-400">{c.side} · {c.label}</dt>
                      <dd className={`font-semibold tabular-nums ${c.tone}`}>{formatMoney(r.cols[c.key], currency)}</dd>
                    </div>
                  ))}
                  <div className="flex justify-between gap-2">
                    <dt className="text-slate-400">Balance</dt>
                    <dd className="font-semibold tabular-nums text-slate-800">{r.balance == null ? dash : formatBalance(r.balance, currency)}</dd>
                  </div>
                </dl>
              </div>
              {open && (
                <ul className="mt-2 space-y-1.5 border-t border-slate-100 pt-2">
                  {r.lines.map((l) => (
                    <li key={l.key} data-line={l.key} className="flex items-start justify-between gap-3 text-xs">
                      <span className="min-w-0">
                        <span className="block tabular-nums text-slate-400">{l.date ? formatDate(l.date) : "-"}</span>
                        <span className="text-slate-700">{shownSide(l, cfg) === "Dr" ? "To " : "By "}{l.particulars}</span>
                        {noteOf(l) && <span className="block text-[10.5px] text-slate-400">{noteOf(l)}</span>}
                      </span>
                      <span className={`shrink-0 whitespace-nowrap text-right font-semibold tabular-nums ${lineTone(l)}`}>
                        {formatMoney(l.debit || l.credit, currency)} {shownSide(l, cfg)}
                        {l.balance != null && <span className="block text-[10.5px] font-normal text-slate-400">Bal {formatBalance(l.balance, currency)}</span>}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          );
        })}
        {footer && (
          <li className="flex justify-between gap-3 bg-[#0A0082]/[0.04] px-4 py-3 text-sm font-semibold text-[#0A0082]">
            <span>{footer.label}</span>
            <span className="tabular-nums">{formatBalance(footer.amount, currency)}</span>
          </li>
        )}
      </ul>
    </>
  );
}

export default function MyLedgerPage({ mode = "employee", initialView }) {
  const team = mode === "team";
  const cfg = MODES[mode] || MODES.employee;
  const { user } = useAuth();
  const navigate = useNavigate();
  // Clicking anywhere on a row opens the record it belongs to, when there is one to open.
  const rowLink = (e) => {
    const href = linkFor(e, mode);
    return href ? { onClick: () => navigate(href), role: "link", tabIndex: 0, onKeyDown: (ev) => ev.key === "Enter" && navigate(href) } : {};
  };
  const me = user?.employeeId ? String(user.employeeId) : null;
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [filterValues, setFilterValues] = useState(() => emptyFilterValues(ledgerFilters([], mode)));
  const [statusFilter, setStatusFilter] = useState("");
  const [sortBy, setSortBy] = useState(DEFAULT_SORT);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(PAGE_SIZES[0]);
  const [ledger, setLedger] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  // "How it works" (the default) or the ledger itself (kept in the URL as ?view=data).
  const [view, setView] = usePageView();
  const showGuide = view === PAGE_VIEWS.GUIDE;
  // By record (one row per cash advance / direct expense, with its dated steps) or by date (one row per ledger line).
  // The choice is remembered per mode.
  const viewKey = `xms.ledger.view.${mode}`;
  const [ledgerView, setLedgerViewState] = useState(() => {
    if (initialView) return initialView;
    try {
      return localStorage.getItem(viewKey) || "record";
    } catch {
      return "record";
    }
  });
  const setLedgerView = (v) => {
    setLedgerViewState(v);
    try {
      localStorage.setItem(viewKey, v);
    } catch {
      /* storage unavailable: the choice lasts for this visit only */
    }
  };
  const byRecord = ledgerView === "record";
  const [expanded, setExpanded] = useState(() => new Set());
  const toggleRecord = (key) =>
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const params = {};
      if (from) params.from = from;
      if (to) params.to = to;
      const res = await (team ? ledgerApi.getTeamLedger(params) : ledgerApi.getMyLedger(params));
      setLedger(res.data?.data ?? null);
    } catch (err) {
      setError(err.response?.data?.message || "Could not load your ledger.");
    } finally {
      setLoading(false);
    }
  }, [from, to, team]);

  useEffect(() => {
    load();
  }, [load]);

  const currency = ledger?.currencyCode || "INR";
  // seq = position in the ledger, used to break ties so equal dates or amounts keep the ledger order.
  // A report settled partly from an advance and partly reimbursed is shown as one line (see mergeReportSettlements).
  const allEntries = useMemo(() => mergeReportSettlements((ledger?.entries || []).map((e, seq) => ({ ...e, seq }))), [ledger]);
  const entries = allEntries;
  const filterDefs = useMemo(() => ledgerFilters(entries, mode), [entries, mode]);
  const filtered = useMemo(() => applyTableFilters(entries, filterDefs, filterValues), [entries, filterDefs, filterValues]);
  // By date is the ledger itself, always in date order (oldest first) so the running balance reads down the page.
  // Sorting is offered only in By record, where it orders whole records.
  const sorted = useMemo(() => [...filtered].sort(SORTS[DEFAULT_SORT].compare), [filtered]);
  // Record view: a record is listed when any of its lines passes the filters; its totals always cover all its lines.
  const records = useMemo(() => ledgerRecords(allEntries, ledger?.advances), [allEntries, ledger]);
  const listedRecords = useMemo(() => {
    const hit = new Set(filtered.map((e) => e.seq));
    const list = (filtered.length === allEntries.length ? records : records.filter((r) => r.steps.some((st) => hit.has(st.seq))))
      .filter((r) => !statusFilter || r.status === statusFilter);
    return [...list].sort(RECORD_SORTS[sortBy] || RECORD_SORTS[DEFAULT_SORT]);
  }, [records, filtered, allEntries, sortBy, statusFilter]);
  const listed = byRecord ? listedRecords : sorted;

  const totalPages = Math.max(1, Math.ceil(listed.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const firstIndex = (currentPage - 1) * pageSize;
  const rows = sorted.slice(firstIndex, firstIndex + pageSize);
  const recordRows = listedRecords.slice(firstIndex, firstIndex + pageSize);

  // Back to page 1 whenever what is listed changes.
  useEffect(() => {
    setPage(1);
  }, [filterValues, statusFilter, sortBy, pageSize, ledger, ledgerView]);

  // Linked column: which lines of this ledger belong together, and jumping to one of them inside this table.
  const links = useMemo(() => ledgerLinks(allEntries), [allEntries]);
  const bySeq = useMemo(() => new Map(allEntries.map((e) => [e.seq, e])), [allEntries]);
  const [jumpTo, setJumpTo] = useState(null);
  const [flashSeq, setFlashSeq] = useState(null);
  const goToEntry = (seq) => {
    // A line hidden by the filters cannot be shown, so clear them first.
    if (!sorted.some((e) => e.seq === seq)) setFilterValues(emptyFilterValues(filterDefs));
    setJumpTo(seq);
  };
  // Declared after the page reset above, so a page set here wins over it in the same commit.
  useEffect(() => {
    if (jumpTo == null) return;
    const idx = sorted.findIndex((e) => e.seq === jumpTo);
    if (idx < 0) return; // filters are still being cleared
    const targetPage = Math.floor(idx / pageSize) + 1;
    if (targetPage !== currentPage) {
      setPage(targetPage);
      return;
    }
    // The table (wide screens) and the cards (small screens) both carry the row; scroll to the one that is visible.
    const el = [...document.querySelectorAll(`[data-seq="${jumpTo}"]`)].find((n) => n.offsetParent !== null)
      || document.querySelector(`[data-seq="${jumpTo}"]`);
    el?.scrollIntoView?.({ behavior: "smooth", block: "center" });
    setFlashSeq(jumpTo);
    setJumpTo(null);
  }, [jumpTo, sorted, pageSize, currentPage]);
  useEffect(() => {
    if (flashSeq == null) return undefined;
    const t = setTimeout(() => setFlashSeq(null), 2500);
    return () => clearTimeout(t);
  }, [flashSeq]);
  const flashClass = "bg-amber-100/80 ring-2 ring-inset ring-amber-400";

  // Opening and closing rows only make sense around the full ledger in date order: at the top of the first page and
  // the bottom of the last one. With filters or another sort they are left out.
  const filtersActive = filtered.length !== allEntries.length || (byRecord && Boolean(statusFilter));
  const ledgerOrder = !filtersActive;
  const showOpening = ledgerOrder && currentPage === 1;
  const showClosing = ledgerOrder && currentPage === totalPages;
  // An account whose login has no employee ID has no ledger of its own (the server returns it empty); say why.
  const noEmployeeId = !team && !me;
  const emptyText = noEmployeeId
    ? "Your login is not linked to an employee ID, so there is no ledger to show. Ask an admin to link your employee record."
    : entries.length === 0 ? "No entries for this period." : "No entries match these filters.";
  const recordFooter = !filtersActive && currentPage === totalPages && listedRecords.length > 0
    ? { label: `Closing balance${ledger?.to ? ` on ${formatDate(ledger.to)}` : ""}`, amount: ledger?.closingBalance }
    : null;

  // Status: a record-view filter (it describes a whole record, not one ledger line).
  const statusDef = useMemo(() => {
    const present = [...new Set(records.map((r) => r.status))].sort();
    return present.length > 1
      ? { key: "status", label: "Status", type: "select", options: [{ label: "All statuses", value: "" }, ...present.map((v) => ({ value: v, label: v }))], match: () => true }
      : null;
  }, [records]);
  // Period: loaded from the server, so it is kept apart from the filters that work on the loaded lines.
  const presets = periodPresets();
  const activePreset = presets.find((p) => p.from === from && p.to === to);
  const periodChip = from || to
    ? {
        key: "period",
        label: `Period: ${activePreset ? activePreset.label : from && to ? `${formatDate(from)} – ${formatDate(to)}` : from ? `from ${formatDate(from)}` : `up to ${formatDate(to)}`}`,
        onRemove: () => { setFrom(""); setTo(""); },
      }
    : null;
  const resetAll = () => {
    setFilterValues(emptyFilterValues(filterDefs));
    setStatusFilter("");
    setFrom("");
    setTo("");
  };
  const periodField = (
    <fieldset key="period" className="min-w-0 sm:col-span-2" data-period>
      <legend className="mb-1 block text-sm font-medium text-gray-700">Period</legend>
      <div className="flex flex-wrap items-center gap-1.5">
        <input type="date" aria-label="From date" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} className={`${inputClass} !border-gray-300 !px-2 text-[13px]`} />
        <span className="text-[11px] text-gray-400">to</span>
        <input type="date" aria-label="To date" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} className={`${inputClass} !border-gray-300 !px-2 text-[13px]`} />
        <div className="flex flex-wrap gap-1">
          {presets.map((p) => (
            <button
              key={p.key}
              type="button"
              aria-pressed={activePreset?.key === p.key}
              onClick={() => { setFrom(p.from); setTo(p.to); }}
              className={`rounded-full px-2.5 py-1 text-xs font-medium ring-1 ring-inset transition ${
                activePreset?.key === p.key ? "bg-[#0A0082] text-white ring-[#0A0082]" : "bg-white text-slate-600 ring-gray-300 hover:text-[#0A0082]"
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>
    </fieldset>
  );

  const breadcrumbs = [
    { label: "Expense Management", to: "/expense-management/dashboard" },
    { label: cfg.title },
  ];

  return (
    <div className="space-y-3">
      <Breadcrumb items={breadcrumbs} />

      {/* Header: the same frame as My Expenses. The period picker sits in the ledger's filter panel. */}
      <div className="flex flex-col gap-3 rounded-xl border border-gray-200 bg-white p-3.5 shadow-sm sm:p-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0">
          <h1 className="text-lg font-bold text-[#0a174e]">{cfg.title}</h1>
          <p className="mt-0.5 text-xs text-gray-500">{!showGuide && byRecord ? cfg.recordSubtitle : cfg.subtitle}</p>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <PageViewToggle view={view} onChange={setView} dataLabel={cfg.title} />
          {!showGuide && (
          <>
          <button
            type="button"
            onClick={load}
            aria-label="Refresh ledger"
            className="flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
          >
            <RefreshCw size={16} />
          </button>
          </>
          )}
        </div>
      </div>

      {showGuide ? (
        <MyLedgerGuide mode={mode} onShowLedger={() => setView(PAGE_VIEWS.DATA)} />
      ) : (
      <>
      {error && (
        <p role="alert" className="flex items-start gap-1.5 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
          <AlertTriangle size={15} className="mt-0.5 shrink-0" />
          {error}
        </p>
      )}

      {loading ? (
        <div className="flex justify-center py-16">
          <LoadingSpinner />
        </div>
      ) : (
        ledger && (
          <div className="grid items-start gap-4">
            {/* Transactions */}
            <div className="min-w-0 space-y-3">
            <TableFilterBar
              filters={byRecord && statusDef ? [...filterDefs, statusDef] : filterDefs}
              values={byRecord ? { ...filterValues, status: statusFilter } : filterValues}
              onChange={(v) => {
                const { status = statusFilter, ...rest } = v;
                setFilterValues(rest);
                if (byRecord) setStatusFilter(status);
              }}
              onReset={resetAll}
              resultCount={byRecord ? listedRecords.length : filtered.length}
              totalCount={byRecord ? records.length : entries.length}
              noun={byRecord ? "records" : "entries"}
              showChips
              extraChips={periodChip ? [periodChip] : []}
              panelLead={periodField}
              actions={
                <>
                  <div role="group" aria-label="Ledger view" className="flex h-10 shrink-0 rounded-lg border border-gray-300 bg-white p-0.5">
                    {[["record", "By record"], ["date", "By date"]].map(([v, label]) => (
                      <button
                        key={v}
                        type="button"
                        onClick={() => setLedgerView(v)}
                        aria-pressed={ledgerView === v}
                        className={`rounded-md px-3 text-sm font-medium transition ${ledgerView === v ? "bg-[#0A0082] text-white shadow-sm" : "text-slate-600 hover:text-[#0A0082]"}`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  {byRecord && (
                  <div className="relative w-52">
                    <ArrowUpDown size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden="true" />
                    <select
                      aria-label="Sort records"
                      value={sortBy}
                      onChange={(e) => setSortBy(e.target.value)}
                      className={`${inputClass} w-full cursor-pointer appearance-none !border-gray-300 pl-9 pr-9`}
                    >
                      {Object.entries(SORTS).map(([value, s]) => (
                        <option key={value} value={value}>
                          {s.label}
                        </option>
                      ))}
                    </select>
                    <ChevronDown size={15} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden="true" />
                  </div>
                  )}
                </>
              }
            />
            {!byRecord && !ledgerOrder && entries.length > 0 && (
              <p className="px-1 text-xs text-slate-500">
                {cfg.balanceNote}, so it does not add up down a filtered list.
              </p>
            )}
            <section className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm">
              {byRecord ? (
                <RecordLedger
                  records={recordRows}
                  mode={mode}
                  currency={currency}
                  me={me}
                  expanded={expanded}
                  onToggle={toggleRecord}
                  emptyText={noEmployeeId ? emptyText : records.length === 0 ? "No records for this period." : "No records match these filters."}
                  footer={recordFooter}
                />
              ) : (
              <>
              {/* The table keeps a minimum width so the Title column can never be squeezed to nothing; on a box narrower
                  than that it scrolls sideways instead. */}
              <div className="md:overflow-x-auto">
              {/* Wide screens: a table that always fits its box (no side scroll). The reference sits under the entry
                  title, so five columns are enough; fixed column widths keep the amounts lined up down the page. */}
              <table className="hidden w-full min-w-[860px] table-fixed text-left text-xs text-gray-700 md:table">
                <colgroup>
                  <col className="w-[96px]" />
                  <col />
                  <col className="w-[160px]" />
                  <col className="w-[108px]" />
                  <col className="w-[108px]" />
                  <col className="w-[108px]" />
                  <col className="w-[116px]" />
                </colgroup>
                <thead className="bg-gradient-to-r from-blue-900 to-indigo-900 text-[11px] font-semibold uppercase tracking-wider text-white [&_th]:whitespace-nowrap">
                  <tr>
                    <th className="px-3 py-3 pl-5">Date</th>
                    <th className="px-3 py-3">Title &amp; type</th>
                    <th className="px-3 py-3">
                      Linked item
                      <span className="block text-[10px] font-normal normal-case tracking-normal text-white/70">Click to go to the entry</span>
                    </th>
                    {/* Money out of / back to the company, in the order its side is read: the company's books put
                        Debit (paid to the employee) first; the employee's view keeps Debit (paid back) first. */}
                    {(cfg.companyBooks ? [[cfg.inColumn, cfg.inHint], [cfg.outColumn, cfg.outHint]] : [[cfg.outColumn, cfg.outHint], [cfg.inColumn, cfg.inHint]]).map(([label, hint]) => (
                      <th key={label} className="px-3 py-3 text-right">
                        {label}
                        <span className="block text-[10px] font-normal normal-case tracking-normal text-white/70">{hint}</span>
                      </th>
                    ))}
                    <th className="px-3 py-3 text-right">
                      Settled
                      <span className="block text-[10px] font-normal normal-case tracking-normal text-white/70">{cfg.settledHint}</span>
                    </th>
                    <th className="px-3 py-3 pr-5 text-right">
                      Balance
                      <span className="block text-[10px] font-normal normal-case tracking-normal text-white/70">{cfg.balanceHint}</span>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {showOpening && (
                    <tr className="bg-gray-50/70 text-gray-500">
                      <td className="px-3 py-3 pl-5" colSpan={6}>
                        Opening balance{ledger.from ? ` on ${formatDate(ledger.from)}` : ""}
                      </td>
                      <td className="whitespace-nowrap px-3 py-3 pr-5 text-right text-[13px] font-semibold tabular-nums">{formatBalance(ledger.openingBalance, currency)}</td>
                    </tr>
                  )}
                  {rows.length === 0 && (
                    <tr>
                      <td colSpan={7} className="px-4 py-10 text-center text-gray-400">
                        {emptyText}
                      </td>
                    </tr>
                  )}
                  {rows.map((e) => {
                    const memo = e.direction === "MEMO";
                    return (
                      // align-top: the date and amounts sit on the same line as the entry title.
                      <tr key={e.seq} data-seq={e.seq} data-direction={e.direction} {...rowLink(e)} className={`align-top ${linkFor(e, mode) ? "cursor-pointer" : ""} ${flashSeq === e.seq ? flashClass : team && me && e.employeeId === me ? "bg-amber-50/40" : ""} transition hover:bg-gray-50/80 ${memo ? "text-gray-500" : ""}`}>
                        <td className="whitespace-nowrap px-3 py-3 pl-5 tabular-nums text-gray-700">{e.date ? formatDate(e.date) : "-"}</td>
                        <td className="px-3 py-3"><TitleCell entry={e} mode={mode} me={me} currency={currency} /></td>
                        <td className="px-3 py-3"><LinkedCell entry={e} links={links.get(e.seq)} bySeq={bySeq} currency={currency} onJump={goToEntry} /></td>
                        {(() => {
                          const out = <td key="out" className="whitespace-nowrap px-3 py-3 text-right text-[13px] font-semibold tabular-nums text-rose-600">{e.amountOut != null ? formatMoney(e.amountOut, currency) : ""}</td>;
                          const paid = <td key="in" className="whitespace-nowrap px-3 py-3 text-right text-[13px] font-semibold tabular-nums text-emerald-700">{e.amountIn != null ? formatMoney(e.amountIn, currency) : ""}</td>;
                          return cfg.companyBooks ? [paid, out] : [out, paid];
                        })()}
                        <td className="whitespace-nowrap px-3 py-3 text-right text-[13px] font-semibold tabular-nums text-sky-700" data-settled>{e.memoAmount != null ? formatMoney(e.memoAmount, currency) : ""}</td>
                        {keepsOutstanding(e) ? (
                          <td className="whitespace-nowrap px-3 py-3 pr-5 text-right text-[13px] font-semibold tabular-nums text-gray-400" data-outstanding-unchanged>
                            {formatBalance(e.runningBalance, currency)}
                            <span className="mt-0.5 block whitespace-normal text-[10.5px] font-normal leading-snug text-gray-400">{OUTSTANDING_UNCHANGED_NOTE}</span>
                          </td>
                        ) : (
                          <td className="whitespace-nowrap px-3 py-3 pr-5 text-right text-[13px] font-semibold tabular-nums text-gray-900">{formatBalance(e.runningBalance, currency)}</td>
                        )}
                      </tr>
                    );
                  })}
                  {showClosing && (
                    <tr className="bg-[#0A0082]/[0.04] font-semibold text-[#0A0082]">
                      <td className="px-3 py-3 pl-5" colSpan={6}>
                        Closing balance{ledger.to ? ` on ${formatDate(ledger.to)}` : ""}
                      </td>
                      <td className="whitespace-nowrap px-3 py-3 pr-5 text-right text-[13px] tabular-nums">{formatBalance(ledger.closingBalance, currency)}</td>
                    </tr>
                  )}
                </tbody>
              </table>
              </div>

              {/* Small screens: one card per entry, nothing wider than the screen. */}
              <ul className="divide-y divide-slate-100 md:hidden">
                {showOpening && (
                  <li className="flex justify-between gap-3 bg-slate-50/50 px-4 py-3 text-sm text-slate-500">
                    <span>Opening balance</span>
                    <span className="font-medium tabular-nums">{formatBalance(ledger.openingBalance, currency)}</span>
                  </li>
                )}
                {rows.length === 0 && <li className="px-4 py-10 text-center text-sm text-slate-400">{emptyText}</li>}
                {rows.map((e) => {
                  const amount = e.direction === "MEMO" ? e.memoAmount : e.amountIn ?? e.amountOut;
                  const sign = e.direction === "IN" ? "Cr " : e.direction === "OUT" ? "Dr " : "Settled ";
                  const tone = e.direction === "IN" ? "text-emerald-700" : e.direction === "OUT" ? "text-rose-600" : "text-sky-700";
                  return (
                    <li key={e.seq} data-seq={e.seq} data-direction={e.direction} {...rowLink(e)} className={`px-4 py-3 text-sm transition ${flashSeq === e.seq ? flashClass : ""} ${linkFor(e, mode) ? "cursor-pointer hover:bg-slate-50/60" : ""}`}>
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          <EntryDetails entry={e} currency={currency} mode={mode} me={me} />
                        </div>
                        {amount != null && (
                          <p className={`shrink-0 whitespace-nowrap font-semibold tabular-nums ${tone}`}>
                            <span className="text-[11px] font-medium">{sign}</span>
                            {formatMoney(amount, currency)}
                          </p>
                        )}
                      </div>
                      <div className="mt-1.5 flex justify-between gap-3 pl-6 text-xs text-slate-400">
                        <span className="tabular-nums">{e.date ? formatDate(e.date) : "-"}</span>
                        <span>
                          Balance{" "}
                          <span className={`font-medium tabular-nums ${keepsOutstanding(e) ? "text-slate-400" : "text-slate-700"}`}>{formatBalance(e.runningBalance, currency)}</span>
                          {keepsOutstanding(e) && <span className="block text-right text-[10.5px]">{OUTSTANDING_UNCHANGED_NOTE}</span>}
                        </span>
                      </div>
                      {links.get(e.seq)?.length > 0 && (
                        <div className="mt-2 pl-6">
                          <LinkedCell entry={e} links={links.get(e.seq)} bySeq={bySeq} currency={currency} onJump={goToEntry} compact />
                        </div>
                      )}
                    </li>
                  );
                })}
                {showClosing && (
                  <li className="flex justify-between gap-3 bg-[#0A0082]/[0.04] px-4 py-3 text-sm font-semibold text-[#0A0082]">
                    <span>Closing balance</span>
                    <span className="tabular-nums">{formatBalance(ledger.closingBalance, currency)}</span>
                  </li>
                )}
              </ul>
              </>
              )}
              {listed.length > 0 && (
                <PaginationBar
                  page={currentPage}
                  totalPages={totalPages}
                  pageSize={pageSize}
                  first={firstIndex + 1}
                  last={firstIndex + (byRecord ? recordRows.length : rows.length)}
                  total={listed.length}
                  noun={byRecord ? "records" : "entries"}
                  onPage={setPage}
                  onPageSize={setPageSize}
                />
              )}
            </section>
            </div>
          </div>
        )
      )}
      </>
      )}
    </div>
  );
}

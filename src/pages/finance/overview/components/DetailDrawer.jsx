import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "react-router-dom";
import { AlertTriangle, ArrowRight, X } from "lucide-react";
import { formatShortDate } from "../../utils/financeFormatters";
import { formatUsdFull } from "../utils/currency";
import { AS_OF, diffDays } from "../data/periods";
import { MODULE_COLORS, StatusPill } from "./primitives";

/**
 * Bottom edge of the app's top bar (the sticky "Welcome back" header), so the
 * panel opens below it instead of covering it. 0 when there is no such bar.
 */
function topBarBottom() {
  let bottom = 0;
  for (const el of document.querySelectorAll("header")) {
    const { position } = getComputedStyle(el);
    if (position !== "sticky" && position !== "fixed") continue;
    const rect = el.getBoundingClientRect();
    if (rect.top <= 1) bottom = Math.max(bottom, rect.bottom);
  }
  return Math.round(bottom);
}

const MODULE_NAMES = { ar: "Accounts Receivable", ap: "Accounts Payable", exp: "Expense Management" };

function Field({ label, children }) {
  return (
    <div className="min-w-0">
      <dt className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">{label}</dt>
      <dd className="mt-0.5 break-words text-sm text-slate-800">{children ?? "—"}</dd>
    </div>
  );
}

function Payments({ title, payments }) {
  if (!payments?.length) return null;
  return (
    <div>
      <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500">{title}</h3>
      <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
        {payments.map((p) => (
          <li key={`${p.date}-${p.amount}`} className="flex items-center justify-between px-3 py-2 text-sm">
            <span className="text-slate-600">{formatShortDate(p.date)}</span>
            <span className="font-medium tabular-nums text-slate-900">{formatUsdFull(p.amount)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Callout({ children }) {
  return (
    <p className="flex items-start gap-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900 ring-1 ring-inset ring-amber-200">
      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{children}</span>
    </p>
  );
}

function ArBody({ r }) {
  const overdueBy = r.status === "Overdue" ? diffDays(AS_OF, r.dueDate) : 0;
  return (
    <>
      <dl className="grid grid-cols-2 gap-4">
        <Field label="Customer">{r.customer}</Field>
        <Field label="Project">{r.project}</Field>
        <Field label="Location">{r.city}</Field>
        <Field label="Invoice date">{formatShortDate(r.invoiceDate)}</Field>
        <Field label="Due date">{formatShortDate(r.dueDate)}</Field>
        <Field label="Payment terms">{r.terms}</Field>
        <Field label="Currency">USD</Field>
        <Field label="Invoice amount">{formatUsdFull(r.amount)}</Field>
        <Field label="Received">{formatUsdFull(r.paidAmount)}</Field>
        <Field label="Balance due">{formatUsdFull(r.status === "Paid" ? 0 : r.balance)}</Field>
        <Field label="Approved on">{r.approvedDate ? formatShortDate(r.approvedDate) : "Awaiting approval"}</Field>
      </dl>
      {overdueBy > 0 && <Callout>Overdue by {overdueBy} days — consider a payment reminder or follow-up.</Callout>}
      <Payments title="Receipts" payments={r.payments} />
    </>
  );
}

function ApBody({ r }) {
  return (
    <>
      <dl className="grid grid-cols-2 gap-4">
        <Field label="Vendor">{r.vendor}</Field>
        <Field label="Project">{r.project}</Field>
        <Field label="Vendor invoice #">{r.vendorRef}</Field>
        <Field label="Category">{r.category}</Field>
        <Field label="Cost centre">{r.department}</Field>
        <Field label="Invoice date">{formatShortDate(r.invoiceDate)}</Field>
        <Field label="Received">{formatShortDate(r.receivedDate)}</Field>
        <Field label="Due date">{formatShortDate(r.dueDate)}</Field>
        <Field label="Payment terms">{r.terms}</Field>
        <Field label="Invoice amount">{formatUsdFull(r.amount)}</Field>
        <Field label="Paid">{formatUsdFull(r.paidAmount)}</Field>
        <Field label="Balance">{formatUsdFull(r.status === "Rejected" ? 0 : r.balance)}</Field>
        <Field label="Approved on">{r.approvedDate ? formatShortDate(r.approvedDate) : "—"}</Field>
      </dl>
      {r.exception && <Callout>{r.exception}</Callout>}
      {!r.exception && r.recognised && r.balance > 0 && r.dueDate < AS_OF && (
        <Callout>Past due by {diffDays(AS_OF, r.dueDate)} days — schedule in the next payment run.</Callout>
      )}
      <Payments title="Payments" payments={r.payments} />
    </>
  );
}

function ExpBody({ r }) {
  return (
    <>
      <dl className="grid grid-cols-2 gap-4">
        <Field label="Employee">{r.employee}</Field>
        <Field label="Department">{r.department}</Field>
        <Field label="Project">{r.project}</Field>
        <Field label="Category">{r.category}</Field>
        <Field label="Amount">{formatUsdFull(r.amount)}</Field>
        <Field label="Expense date">{formatShortDate(r.expenseDate)}</Field>
        <Field label="Submitted">{formatShortDate(r.claimDate)}</Field>
        <Field label="Approver">{r.approver}</Field>
        <Field label="Approved">{r.approvedDate ? formatShortDate(r.approvedDate) : "—"}</Field>
        <Field label="Reimbursed">{r.reimbursedDate ? formatShortDate(r.reimbursedDate) : "—"}</Field>
        <Field label="Description">{r.description}</Field>
      </dl>
      {r.violation && <Callout>Policy flag: {r.violation}</Callout>}
    </>
  );
}

/**
 * Right-hand details panel. `detail` = { type: "ar"|"ap"|"exp", module, record }.
 * `moduleLinks` maps module → route the user can open (undefined = no access).
 */
export default function DetailDrawer({ detail, onClose, moduleLinks }) {
  const navigate = useNavigate();
  const closeRef = useRef(null);
  const open = !!detail;
  const [top, setTop] = useState(0);

  useLayoutEffect(() => {
    if (!open) return undefined;
    // Re-measure while a scroll settles (the panel can open mid-scroll) and on resize.
    const measure = () => setTop(topBarBottom());
    measure();
    const frame = requestAnimationFrame(measure);
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, true);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", measure, true);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    const previouslyFocused = document.activeElement;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeRef.current?.focus();
    const onKey = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = previousOverflow;
      // Return focus to the row / button that opened the panel.
      if (previouslyFocused instanceof HTMLElement) previouslyFocused.focus();
    };
  }, [open, onClose]);

  if (!detail) return null;
  const { type, module, record: r } = detail;
  const title = r.number ?? r.ref ?? r.id;
  const status = r.status;
  const link = moduleLinks?.[module];

  // Rendered into <body> so page layout (spacing, stacking) can't shift the panel.
  return createPortal(
    <div className="fixed inset-x-0 bottom-0 z-50" style={{ top }}>
      <div className="absolute inset-0 bg-slate-900/40" onClick={onClose} aria-hidden="true" />
      <div
        className="absolute inset-y-0 right-0 flex w-full flex-col overflow-y-auto bg-white shadow-xl sm:max-w-md"
        role="dialog"
        aria-modal="true"
        aria-labelledby="overview-detail-title"
      >
        <header className="flex items-start justify-between gap-3 border-b border-slate-200 px-5 py-4">
          <div className="min-w-0">
            <p className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
              <span className="h-2 w-2 rounded-[2px]" style={{ backgroundColor: MODULE_COLORS[module] }} aria-hidden="true" />
              {MODULE_NAMES[module]}
            </p>
            <h2 id="overview-detail-title" className="mt-1 font-heading text-lg font-semibold text-slate-900">
              {title}
            </h2>
            {status && <StatusPill status={status} className="mt-1.5" />}
          </div>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            aria-label="Close details"
            className="rounded-md p-1.5 text-slate-500 transition hover:bg-slate-100 hover:text-slate-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0A0082]/40"
          >
            <X className="h-5 w-5" />
          </button>
        </header>

        <div className="flex-1 space-y-5 px-5 py-5">
          {type === "ar" && <ArBody r={r} />}
          {type === "ap" && <ApBody r={r} />}
          {type === "exp" && <ExpBody r={r} />}
        </div>

        <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 px-5 py-3">
          <p className="text-[11px] text-slate-400">Sample record for illustration</p>
          {link ? (
            <button
              type="button"
              onClick={() => navigate(link)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0A0082] px-3 py-2 text-xs font-semibold text-white transition hover:bg-[#0A0082]/90 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0A0082]/40 focus-visible:ring-offset-2"
            >
              Open {MODULE_NAMES[module]}
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          ) : (
            <span className="text-[11px] text-slate-400">You don’t have access to {MODULE_NAMES[module]}</span>
          )}
        </footer>
      </div>
    </div>,
    document.body
  );
}

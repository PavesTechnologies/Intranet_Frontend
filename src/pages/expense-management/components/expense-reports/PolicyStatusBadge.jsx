import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AlertCircle, AlertTriangle, CheckCircle2, Lightbulb, MessageSquareText, Pencil } from "lucide-react";

/** Whether the employee has explained this violation (the backend's PolicyViolation.isJustified). */
export const isJustified = (warning) => !!(warning?.justification && String(warning.justification).trim());

/**
 * Violations stored before the wording change keep their old text until the line is saved
 * again - show the current wording for those too.
 */
const LEGACY_MESSAGES = [
  ["This expense is missing a description", "No description added - say briefly what this expense was for"],
];

/**
 * The same-employee "possible duplicate" check was removed from the backend. Violations of that
 * type already stored are dropped on the next save/submit; hide them until then.
 */
const RETIRED_RULE_TYPES = new Set(["DUPLICATE_EXPENSE"]);

/** The policy warnings still in force on a line item. */
export const activePolicyWarnings = (policyWarnings) =>
  (Array.isArray(policyWarnings) ? policyWarnings : []).filter(
    (w) => !RETIRED_RULE_TYPES.has((w?.ruleType || "").toUpperCase())
  );

export function violationMessage(warning) {
  const message = warning?.message || "";
  const legacy = LEGACY_MESSAGES.find(([prefix]) => message.startsWith(prefix));
  if (legacy) return legacy[1];
  return message || warning?.ruleType || "Policy violation";
}

/** What the employee can do about each kind of violation. */
const FIX_HINTS = {
  MISSING_DESCRIPTION: "Edit the line and add a description - this warning clears once you save.",
  CROSS_EMPLOYEE_DUPLICATE_EXPENSE: "A colleague claimed a matching bill. If you shared it, edit the amount to your share or explain it.",
  RECEIPT_REQUIRED: "Edit the line and attach the receipt - this warning clears once you save.",
  AMOUNT_LIMIT: "Lower the amount, or explain why it's higher when you submit.",
  BACKDATED_DAYS: "Explain why it's being claimed late when you submit.",
};

export const violationHint = (warning) => FIX_HINTS[(warning?.ruleType || "").toUpperCase()] || null;

/**
 * Enforcement, not severity, decides the line-item state — a backend can
 * legitimately return severity=WARN with enforcementType=BLOCK, and that
 * must still render as BLOCKED. An explained violation no longer blocks:
 * the employee's justification goes to the approver and Finance, who decide.
 * Priority: unexplained BLOCK > unexplained WARN > all explained > no violation.
 */
export function derivePolicyStatus(lineStatus, policyWarnings) {
  const warnings = activePolicyWarnings(policyWarnings);
  const isBlock = (w) => (w?.enforcementType || "").toUpperCase() === "BLOCK";
  const blocking = warnings.filter((w) => isBlock(w) && !isJustified(w));
  const warning = warnings.filter((w) => !isBlock(w) && !isJustified(w));
  const explained = warnings.filter(isJustified);
  // lineStatus BLOCKED only counts while something is still unexplained - the backend
  // recomputes it on justify, but a list loaded before that may still carry the old value.
  const isBlockedStatus = (lineStatus || "").toUpperCase() === "BLOCKED" && explained.length < warnings.length;

  let status = "ACTIVE";
  if (blocking.length > 0 || isBlockedStatus) status = "BLOCKED";
  else if (warning.length > 0) status = "WARNING";
  else if (explained.length > 0) status = "JUSTIFIED";

  return { status, warnings: [...blocking, ...warning, ...explained], blocking, warning, explained };
}

/** A few words for the line-item table, so a Blocked / Warning badge always says why. */
const RULE_SHORT_LABEL = {
  RECEIPT_REQUIRED: "Receipt missing",
  AMOUNT_LIMIT: "Over the limit",
  BACKDATED_DAYS: "Expense too old",
  MISSING_DESCRIPTION: "Description needed",
  DUPLICATE_EXPENSE: "Possible duplicate",
  CROSS_EMPLOYEE_DUPLICATE_EXPENSE: "Claimed by someone else",
};

export function policyReasonSummary(warnings = []) {
  const open = warnings.filter((w) => !isJustified(w));
  if (open.length === 0) return "";
  const first = open[0];
  const label = RULE_SHORT_LABEL[(first.ruleType || "").toUpperCase()] || first.message || "Policy rule";
  return open.length > 1 ? `${label} +${open.length - 1} more` : label;
}

const STATUS_META = {
  BLOCKED: {
    emoji: "🔴",
    label: "Blocked",
    icon: AlertCircle,
    text: "text-red-700",
    bg: "bg-red-50",
    border: "border-red-200",
    dot: "bg-red-500",
  },
  WARNING: {
    emoji: "🟡",
    label: "Warning",
    icon: AlertTriangle,
    text: "text-amber-700",
    bg: "bg-amber-50",
    border: "border-amber-200",
    dot: "bg-amber-500",
  },
  JUSTIFIED: {
    emoji: "🔵",
    label: "Explained",
    icon: MessageSquareText,
    text: "text-sky-700",
    bg: "bg-sky-50",
    border: "border-sky-200",
    dot: "bg-sky-500",
  },
  ACTIVE: {
    emoji: "🟢",
    label: "Active",
    icon: CheckCircle2,
    text: "text-emerald-700",
    bg: "bg-emerald-50",
    border: "border-emerald-200",
    dot: "bg-emerald-500",
  },
};

const formatMoney = (value, currencyCode) => {
  if (value === undefined || value === null || value === "") return "—";
  const num = Number(value);
  if (Number.isNaN(num)) return "—";
  const formatted = num.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return currencyCode ? `${currencyCode} ${formatted}` : formatted;
};

const formatOverage = (value) =>
  value === undefined || value === null || value === "" ? null : `${Number(value).toFixed(2)}%`;

/** Limit / actual / overage line for one violation - shared with the justification dialog. */
export function ViolationFigures({ warning }) {
  const overage = formatOverage(warning.overagePercent);
  const hasLimit = warning.limitValue !== undefined && warning.limitValue !== null;
  const hasActual = warning.actualValue !== undefined && warning.actualValue !== null;
  if (!hasLimit && !hasActual && !overage) return null;
  return (
    <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-gray-500">
      {hasLimit && (
        <span>
          Limit: <span className="font-medium text-gray-700">{formatMoney(warning.limitValue, warning.currencyCode)}</span>
        </span>
      )}
      {hasActual && (
        <span>
          Actual: <span className="font-medium text-gray-700">{formatMoney(warning.actualValue, warning.currencyCode)}</span>
        </span>
      )}
      {overage && (
        <span>
          Overage: <span className="font-medium text-gray-700">{overage}</span>
        </span>
      )}
    </div>
  );
}

function ViolationRow({ warning, audience = "employee" }) {
  const isBlock = (warning.enforcementType || "").toUpperCase() === "BLOCK";
  const hint = audience === "employee" && !isJustified(warning) ? violationHint(warning) : null;

  return (
    <div className={`rounded-lg border px-3 py-2 ${isBlock ? "border-red-200 bg-red-50/60" : "border-amber-200 bg-amber-50/60"}`}>
      <p className={`text-xs font-medium ${isBlock ? "text-red-700" : "text-amber-700"}`}>{violationMessage(warning)}</p>
      <ViolationFigures warning={warning} />
      {(warning.severityTier || warning.enforcementType) && (
        <div className="mt-1 flex gap-1.5">
          {warning.severityTier && (
            <span className="rounded-full border border-gray-200 bg-white px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-gray-500">
              {warning.severityTier}
            </span>
          )}
          <span
            className={`rounded-full border bg-white px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
              isBlock ? "border-red-200 text-red-600" : "border-amber-200 text-amber-600"
            }`}
          >
            {warning.enforcementType || "WARN"}
          </span>
        </div>
      )}
      {isJustified(warning) ? (
        <div className="mt-1.5 rounded-md border border-sky-200 bg-white px-2 py-1.5 text-xs text-gray-700">
          <p className="flex items-center gap-1 font-semibold text-sky-700">
            <MessageSquareText className="h-3.5 w-3.5 flex-shrink-0" />
            {audience === "reviewer" ? "Employee's justification" : "Your justification"}
          </p>
          <p className="mt-0.5 whitespace-pre-wrap break-words">{warning.justification}</p>
        </div>
      ) : audience === "reviewer" ? (
        <p className="mt-1.5 text-xs italic text-gray-500">No justification provided.</p>
      ) : (
        <>
          {hint && (
            <p className="mt-1.5 flex items-start gap-1 text-xs text-gray-600">
              <Lightbulb className="mt-0.5 h-3.5 w-3.5 flex-shrink-0 text-amber-500" />
              <span>{hint}</span>
            </p>
          )}
        </>
      )}
      {/* A SEPARATE, approver-side authorization - distinct from the employee's own justification
          above. Read-only here; the action itself lives in the approver's own review queue. */}
      {warning.approverJustifiedAt && (
        <p className="mt-1.5 flex items-start gap-1 text-xs text-emerald-700">
          <CheckCircle2 className="h-3.5 w-3.5 mt-0.5 flex-shrink-0" />
          <span>
            Exception authorized by <span className="font-medium">{warning.approverJustifiedBy}</span>: “{warning.approverJustification}”
          </span>
        </p>
      )}
    </div>
  );
}

const BANNER_TEXT = {
  employee: {
    BLOCKED: "This line breaks the policy rule above. Fix it, or explain why when you submit; your approver and Finance decide whether to accept it.",
    WARNING: "This doesn't fully follow the expense policy. You can still save and submit; you'll be asked to explain it when you submit.",
    JUSTIFIED: "Explained. Your approver and Finance will see your justification when they review this line item.",
  },
  reviewer: {
    BLOCKED: "The employee has not explained this violation.",
    WARNING: "The employee has not explained this violation.",
    JUSTIFIED: "The employee explained this violation. Weigh the justification, then approve, send back or reject.",
  },
};

/**
 * Inline policy banner: the employee's Manual Entry / Edit drawer, and the approver's and
 * Finance's review panels (audience="reviewer"). Always visible (not a popover).
 */
export function PolicyResultBanner({ lineStatus, policyWarnings, audience = "employee" }) {
  const { status, warnings } = derivePolicyStatus(lineStatus, policyWarnings);
  if (status === "ACTIVE") return null;

  const meta = STATUS_META[status];
  const Icon = meta.icon;
  let text = (BANNER_TEXT[audience] || BANNER_TEXT.employee)[status];
  // "Exceeds the recommended limit" is only true for an amount-limit rule; other warnings (missing description, backdated, ...) get a neutral line.
  if (audience === "employee" && status === "WARNING" && !warnings.some((w) => w.ruleType === "AMOUNT_LIMIT")) {
    text = "You can still save and submit; you may be asked to explain this when you submit.";
  }

  return (
    <div className={`mb-4 rounded-lg border ${meta.border} ${meta.bg} p-3.5`}>
      <div className={`flex items-center gap-2 text-sm font-bold ${meta.text}`}>
        <Icon size={16} className="shrink-0" />
        <span>
          {meta.emoji} {status === "JUSTIFIED" ? "POLICY VIOLATION - EXPLAINED" : status === "BLOCKED" ? "POLICY VIOLATION" : "POLICY WARNING"}
        </span>
      </div>
      <p className={`mt-0.5 text-xs font-semibold ${meta.text}`}>
        {warnings.length > 1 ? `${warnings.length} violations` : "1 violation"}
      </p>
      <div className="mt-2 space-y-1.5">
        {warnings.map((w, idx) => (
          <ViolationRow key={w.violationId || idx} warning={w} audience={audience} />
        ))}
      </div>
      <p className={`mt-2 text-xs ${meta.text}`}>{text}</p>
    </div>
  );
}

const POPOVER_WIDTH = 320;
const POPOVER_GAP = 6;
const VIEWPORT_MARGIN = 8;

/**
 * Compact status badge for the line-item table — click to view violation details.
 * The popover is portalled to <body> with fixed positioning so the table's scroll container
 * never clips it; it opens above the badge when there isn't room below, and closes on scroll.
 * Pass onEdit (employee side, editable report) to offer "Edit line item" from each violation.
 */
export default function PolicyStatusBadge({ lineStatus, policyWarnings, audience = "employee", onEdit }) {
  const { status, warnings } = derivePolicyStatus(lineStatus, policyWarnings);
  const meta = STATUS_META[status];
  const hasDetails = warnings.length > 0;
  const reason = status === "BLOCKED" || status === "WARNING" ? policyReasonSummary(warnings) : "";
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState(null);
  const ref = useRef(null);
  const popoverRef = useRef(null);

  useLayoutEffect(() => {
    if (!open || !ref.current) return;
    const rect = ref.current.getBoundingClientRect();
    const left = Math.max(
      VIEWPORT_MARGIN,
      Math.min(rect.right - POPOVER_WIDTH, window.innerWidth - POPOVER_WIDTH - VIEWPORT_MARGIN)
    );
    const spaceBelow = window.innerHeight - rect.bottom;
    const spaceAbove = rect.top;
    const openUp = spaceBelow < 320 && spaceAbove > spaceBelow;
    setPosition(
      openUp
        ? { left, bottom: window.innerHeight - rect.top + POPOVER_GAP, maxHeight: spaceAbove - POPOVER_GAP - VIEWPORT_MARGIN }
        : { left, top: rect.bottom + POPOVER_GAP, maxHeight: spaceBelow - POPOVER_GAP - VIEWPORT_MARGIN }
    );
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const handleClickOutside = (e) => {
      if (ref.current?.contains(e.target) || popoverRef.current?.contains(e.target)) return;
      setOpen(false);
    };
    const handleScroll = (e) => {
      if (popoverRef.current?.contains(e.target)) return;
      setOpen(false);
    };
    const handleKey = (e) => e.key === "Escape" && setOpen(false);
    const close = () => setOpen(false);
    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKey);
    window.addEventListener("scroll", handleScroll, true);
    window.addEventListener("resize", close);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKey);
      window.removeEventListener("scroll", handleScroll, true);
      window.removeEventListener("resize", close);
    };
  }, [open]);

  const handleEdit = onEdit
    ? () => {
        setOpen(false);
        onEdit();
      }
    : undefined;

  return (
    <div className="relative inline-block" ref={ref}>
      <button
        type="button"
        onClick={() => hasDetails && setOpen((prev) => !prev)}
        title={hasDetails ? "View policy details" : "No policy violations"}
        className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-semibold ${meta.bg} ${meta.text} ${meta.border} ${
          hasDetails ? "cursor-pointer hover:brightness-95" : "cursor-default"
        }`}
      >
        <span className={`h-1.5 w-1.5 rounded-full ${meta.dot}`} />
        {meta.label}
      </button>
      {reason && (
        <button
          type="button"
          onClick={() => setOpen((prev) => !prev)}
          className={`mt-0.5 block max-w-[9rem] truncate text-[11px] font-medium underline decoration-dotted underline-offset-2 ${meta.text}`}
          title={reason}
        >
          {reason}
        </button>
      )}

      {open &&
        hasDetails &&
        position &&
        createPortal(
          <div
            ref={popoverRef}
            role="dialog"
            aria-label="Policy details"
            style={{ position: "fixed", width: POPOVER_WIDTH, left: position.left, top: position.top, bottom: position.bottom }}
            className="z-[1000] flex flex-col rounded-xl border border-gray-200 bg-white p-3 text-left shadow-2xl"
          >
            <div className="flex items-center justify-between gap-2">
              <p className={`text-xs font-semibold ${meta.text}`}>
                {meta.emoji}{" "}
                {status === "JUSTIFIED"
                  ? "Policy warnings - explained"
                  : `${warnings.length} policy ${warnings.length > 1 ? "warnings" : "warning"}`}
              </p>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close"
                className="rounded p-0.5 text-gray-400 hover:bg-gray-100 hover:text-gray-600"
              >
                ×
              </button>
            </div>
            {audience === "employee" && status !== "JUSTIFIED" && (
              <p className="mt-1 text-[11px] text-gray-500">
                These don't stop you saving. Fix the line, or explain each one when you submit.
              </p>
            )}
            <div className="mt-2 space-y-1.5 overflow-y-auto" style={{ maxHeight: Math.max(160, Math.min(position.maxHeight - 60, 360)) }}>
              {warnings.map((w, idx) => (
                <ViolationRow key={w.violationId || idx} warning={w} audience={audience} />
              ))}
            </div>
            {handleEdit && status !== "JUSTIFIED" && (
              <button
                type="button"
                onClick={handleEdit}
                className="mt-2 inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#0A0082] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#08006a]"
              >
                <Pencil className="h-3.5 w-3.5" /> Edit line item
              </button>
            )}
          </div>,
          document.body
        )}
    </div>
  );
}

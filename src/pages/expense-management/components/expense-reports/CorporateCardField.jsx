import React, { useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, CreditCard, Loader2 } from "lucide-react";
import { corporateCardApi, errorMessage, formatCardDate, formatCardMoney, limitStatus } from "@/pages/expense-management/api/corporateCardApi";

/**
 * "How did you pay?" for an expense line, with the employee's company cards listed in the same dropdown.
 *
 * The cards are the ones issued to the report owner on the expense date (the server applies the same rule on save):
 *  - one or more cards that day -> on a new line (nothing chosen yet) one is prefilled (the named card first); the
 *                                 employee can still change it; with several, each is an option of its own;
 *  - none                      -> "Company card" stays in the list and, if chosen, explains why it can't be used.
 * A card the line was already saved with stays selectable even if it has since been hotlisted (`keepCardId`).
 *
 * The value is two fields, as the API takes them: `method` (employeePaymentMethod) and `cardId` (corporateCardId).
 * `onChange({ method, cardId, card })` always sends both, plus the chosen card (null when none). `card.defaultCostCenter`
 * is the cost center its spend defaults to (named card: the holder's home one; pooled card: its own, else the trip's),
 * for the form to prefill the line's cost center with.
 *
 * Under a chosen card with a trip spending limit: what is left. `amount` in `amountCurrencyCode` warns when this
 * expense would go over (only when that is the limit's currency; a foreign-currency line is checked on review). Over the limit is never blocked, only flagged for review.
 * `savedAmount` is what this line already counted on the same card (when editing), so it is not counted twice.
 *
 * When a company card was usable that day but the employee chose to pay another way, they must say why:
 * `skipReason` / `onSkipReasonChange` / `skipReasonError` drive that box (shown only when it applies), and
 * `onNeedsSkipReasonChange(bool)` tells the form whether the reason is required, for its validation.
 * `onUsableCountChange(n)` tells the form how many cards can be charged on this report that day (null while unknown),
 * so a save with "Company card" and no usable card can say why instead of asking to pick a card that is not there.
 * `onCardCostCenterChange(costCenter | null)` tells the form which cost center a company-card line is locked to (the
 * chosen card's `defaultCostCenter`), or null when the line is not paid by card: the form then shows it read-only.
 */
export default function PaymentMethodField({
  id = "employeePaymentMethod",
  reportId,
  expenseDate,
  method,
  cardId,
  onChange,
  keepCardId = null,
  methodError,
  cardError,
  disabled = false,
  selectClassName = "",
  amount = null,
  amountCurrencyCode = "",
  savedAmount = 0,
  skipReason,
  onSkipReasonChange,
  skipReasonError,
  onNeedsSkipReasonChange,
  onUsableCountChange,
  onCardCostCenterChange,
}) {
  const { cards, usable, loading, loadError } = useUsableCards(reportId, expenseDate, keepCardId);

  // Prefill only lines the employee has not touched yet. A new date (or a reset form) counts as untouched again.
  const touched = useRef(false);
  const [prefilled, setPrefilled] = useState(false);
  useEffect(() => {
    touched.current = false;
  }, [expenseDate]);

  const set = (next) => onChange({
    method: next.method || "",
    cardId: next.cardId || "",
    card: next.method === "COMPANY_CARD" && next.cardId ? usable.find((c) => c.cardId === next.cardId) || null : null,
  });

  // Keep the choice consistent with the cards that cover the date.
  useEffect(() => {
    if (loading || !expenseDate) return;
    const valid = usable.some((c) => c.cardId === cardId);

    if (!method && !touched.current && usable.length > 0) {
      set({ method: "COMPANY_CARD", cardId: preferredCard(usable).cardId });
      setPrefilled(true);
      return;
    }
    if (method !== "COMPANY_CARD" || valid) return;
    if (usable.length === 1) {
      set({ method: "COMPANY_CARD", cardId: usable[0].cardId });
    } else if (prefilled && usable.length === 0) {
      // We chose Company card for them, and the new date has no card: give the choice back.
      set({ method: "", cardId: "" });
      setPrefilled(false);
    } else if (cardId) {
      set({ method: "COMPANY_CARD", cardId: "" });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [usable, loading, expenseDate, method, cardId]);

  const handleSelect = (value) => {
    touched.current = true;
    setPrefilled(false);
    if (value.startsWith("CARD:")) set({ method: "COMPANY_CARD", cardId: value.slice(5) });
    else set({ method: value, cardId: "" });
  };

  const selectValue = method === "COMPANY_CARD" ? (cardId ? `CARD:${cardId}` : "COMPANY_CARD") : method || "";
  const selected = method === "COMPANY_CARD" ? usable.find((c) => c.cardId === cardId) : null;
  // Issued that day but not usable on this report, e.g. given for another trip: the server says why.
  const heldElsewhere = cards.find((c) => !c.selectable && covers(c, expenseDate) && c.unavailableReason);
  const error = methodError || cardError;

  // A card was there to use, but the employee paid another way: they must say why.
  const needsSkipReason = !loading && !!expenseDate && usable.length > 0 && !!method && method !== "COMPANY_CARD";
  const usableCount = loading || !expenseDate || loadError ? null : usable.length;
  useEffect(() => {
    onUsableCountChange?.(usableCount);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [usableCount]);
  useEffect(() => {
    onNeedsSkipReasonChange?.(needsSkipReason);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [needsSkipReason]);

  // The cost center a company-card line is locked to (null when not paying by card, or none could be worked out).
  const lockedCostCenter = selected?.defaultCostCenter?.costCenterId ? selected.defaultCostCenter : null;
  const lockedCostCenterId = lockedCostCenter?.costCenterId || null;
  useEffect(() => {
    onCardCostCenterChange?.(lockedCostCenter);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lockedCostCenterId]);

  return (
    <div className="space-y-1" data-field={id}>
      <label htmlFor={id} className="block text-xs font-semibold text-gray-600">
        How did you pay? <span className="text-red-500">*</span>
      </label>
      <select
        id={id}
        name="employeePaymentMethod"
        value={selectValue}
        disabled={disabled}
        onChange={(e) => handleSelect(e.target.value)}
        className={`w-full rounded-md border px-2.5 py-1.5 text-xs transition focus:outline-none focus:ring-2 ${
          error ? "border-red-300 focus:border-red-500 focus:ring-red-500/20" : "border-gray-300 focus:border-indigo-500 focus:ring-indigo-500/20"
        } ${selectClassName}`}
      >
        <option value="">Select how you paid</option>
        {usable.length > 0 ? (
          <>
            {method === "COMPANY_CARD" && !cardId && <option value="COMPANY_CARD" disabled>Company card (choose which one)</option>}
            {/* Named and pooled cards in their own groups, so an employee holding both picks the one they used. */}
            {CARD_GROUPS.map((g) => {
              const list = usable.filter(g.match);
              if (!list.length) return null;
              return (
                <optgroup key={g.key} label={g.label}>
                  {list.map((c) => (
                    <option key={c.cardId} value={`CARD:${c.cardId}`}>
                      Company card · {cardLine(c)} · {cardKind(c)}
                    </option>
                  ))}
                </optgroup>
              );
            })}
          </>
        ) : (
          // No card issued for this date: "Company card" is not offered (kept only when the line was saved with it).
          method === "COMPANY_CARD" && <option value="COMPANY_CARD">Company card</option>
        )}
        {usable.length > 0 ? (
          <optgroup label="Paid yourself">{PAID_YOURSELF_OPTIONS}</optgroup>
        ) : (
          PAID_YOURSELF_OPTIONS
        )}
        {/* A line saved earlier with "Other" keeps showing it; it is not offered for new choices. */}
        {method === "OTHER" && <option value="OTHER">Other</option>}
      </select>

      <Hint
        expenseDate={expenseDate}
        loading={loading}
        loadError={loadError}
        method={method}
        usable={usable}
        selected={selected}
        prefilled={prefilled}
        heldElsewhere={heldElsewhere}
      />
      {method === "COMPANY_CARD" && selected && (
        <LimitHint
          card={selected}
          amount={amountCurrencyCode && amountCurrencyCode === selected.limitCurrencyCode ? amount : null}
          savedAmount={keepCardId === selected.cardId ? savedAmount : 0}
        />
      )}
      {error && <span className="mt-0.5 block text-[11px] text-red-600">{error}</span>}

      {needsSkipReason && onSkipReasonChange && (
        <div data-card-skip-reason className="space-y-1 rounded-md border border-amber-200 bg-amber-50 px-2.5 py-2">
          <label htmlFor={`${id}SkipReason`} className="block text-[11px] font-semibold text-amber-900">
            Why didn't you use your company card? <span className="text-red-500">*</span>
          </label>
          <p className="text-[11px] text-amber-800">
            {usable.length === 1 ? <b>{cardLine(usable[0])}</b> : `${usable.length} company cards`} {usable.length === 1 ? "was" : "were"} issued
            to you on {formatCardDate(expenseDate)}.
          </p>
          <input
            id={`${id}SkipReason`}
            name="cardSkipReason"
            type="text"
            maxLength={250}
            value={skipReason || ""}
            disabled={disabled}
            onChange={(e) => onSkipReasonChange(e.target.value)}
            placeholder="e.g. Merchant did not accept cards, card was declined"
            className={`w-full rounded-md border bg-white px-2.5 py-1.5 text-xs focus:outline-none focus:ring-2 ${
              skipReasonError ? "border-red-300 focus:border-red-500 focus:ring-red-500/20" : "border-amber-300 focus:border-indigo-500 focus:ring-indigo-500/20"
            }`}
          />
          {skipReasonError && <span className="block text-[11px] text-red-600">{skipReasonError}</span>}
        </div>
      )}
    </div>
  );
}

/** "₹11,500.00 left of ₹40,000.00 trip limit", and a warning when this expense would take the card over it. */
function LimitHint({ card, amount, savedAmount }) {
  const status = limitStatus({ spendLimit: card.spendLimit, spent: card.spent, currencyCode: card.limitCurrencyCode });
  if (!status) return null;
  const thisLine = Number(amount) > 0 ? Number(amount) : 0;
  // The line being edited is already inside `spent`: count only the change.
  const after = status.used - (Number(savedAmount) || 0) + thisLine;
  const overAfter = after - status.limit;
  if (thisLine > 0 && overAfter > 0) {
    return (
      <div data-card-limit-warning className="flex gap-2 rounded-md border border-amber-300 bg-amber-50 px-2.5 py-2 text-[11px] text-amber-900">
        <AlertTriangle size={14} className="mt-0.5 shrink-0" />
        <span>
          This expense takes the card <b>{formatCardMoney(overAfter, card.limitCurrencyCode)}</b> over its trip limit of{" "}
          {formatCardMoney(status.limit, card.limitCurrencyCode)}. You can still save it; it will be flagged for your manager
          and Finance. Ask Finance if you need a higher limit.
        </span>
      </div>
    );
  }
  return (
    <p data-card-limit className={`text-[11px] ${status.isOver ? "font-medium text-red-700" : "text-gray-500"}`}>
      {status.text}.
    </p>
  );
}

/** Under a locked Cost Center field: why it cannot be changed. */
export function CardCostCenterNote() {
  return (
    <span data-card-cost-center-locked className="mt-0.5 block text-[11px] text-gray-500">
      Set by the company card. Card expenses are billed to the card's cost center and cannot be changed or split.
    </span>
  );
}

/** "Billed to ENG-01 · Engineering." Null when the server worked out none. */
export function costCenterText(card) {
  const cc = card?.defaultCostCenter;
  if (!cc?.costCenterId) return null;
  const name = [cc.costCenterCode, cc.costCenterName].filter(Boolean).join(" · ");
  return `Billed to ${name}.`;
}

function Hint({ expenseDate, loading, loadError, method, usable, selected, prefilled, heldElsewhere }) {
  const companyCard = method === "COMPANY_CARD";

  if (!expenseDate) {
    return <p className="text-[11px] text-gray-500">Enter the expense date to see the company cards issued to you.</p>;
  }
  if (loading) {
    return (
      <p className="flex items-center gap-1.5 text-[11px] text-gray-500">
        <Loader2 size={13} className="animate-spin" /> Checking the company cards issued to you on {formatCardDate(expenseDate)}...
      </p>
    );
  }
  if (loadError) {
    return <p className="rounded-md border border-red-200 bg-red-50 px-2.5 py-2 text-[11px] text-red-700">{loadError}</p>;
  }
  if (companyCard && selected) {
    return (
      <>
        <div className="flex items-start gap-2 rounded-md border border-indigo-200 bg-indigo-50/60 px-2.5 py-2">
          <CreditCard size={16} className="mt-0.5 shrink-0 text-indigo-600" />
          <p className="text-[11px] text-gray-600">
            {prefilled
              ? usable.length > 1 ? "Prefilled with your company card. Pick another one above if you used it." : "Prefilled with your company card."
              : heldText(selected)}
            {costCenterText(selected) && ` ${costCenterText(selected)}`}
          </p>
        </div>
        <p className="text-[11px] text-gray-500">Paid by the company, not added to your reimbursement.</p>
      </>
    );
  }
  if (companyCard && usable.length === 0) {
    return (
      <div className="flex gap-2 rounded-md border border-amber-200 bg-amber-50 px-2.5 py-2 text-[11px] text-amber-800">
        <AlertTriangle size={14} className="mt-0.5 shrink-0" />
        {heldElsewhere ? (
          <span>
            <b>{cardLine(heldElsewhere)}</b>: {heldElsewhere.unavailableReason} If this expense belongs to that trip, add it to
            that trip's report. Otherwise choose how it was really paid.
          </span>
        ) : (
          <span>
            No company card was issued to you on <b>{formatCardDate(expenseDate)}</b>. If you paid yourself, choose Cash, UPI
            or Credit / Debit card. If you did use a company card, ask Finance to issue it to you from that date.
          </span>
        )}
      </div>
    );
  }
  if (companyCard) {
    return <p className="text-[11px] text-gray-500">Choose which of your company cards you used.</p>;
  }
  if (!method && usable.length > 1) {
    const hasNamed = usable.some(isNamed);
    const hasPooled = usable.some((c) => !isNamed(c));
    return (
      <p data-card-choice-hint className="text-[11px] text-gray-500">
        {hasNamed && hasPooled
          ? <>You hold your named card and a pooled card on {formatCardDate(expenseDate)}. Pick the card you actually paid with, or how you paid yourself.</>
          : <>{usable.length} company cards were issued to you on {formatCardDate(expenseDate)}. Pick the one you used, or how you paid yourself.</>}
      </p>
    );
  }
  return null;
}

/** The report owner's cards on the expense date; `usable` = one row per card that can be charged on this report. */
function useUsableCards(reportId, expenseDate, keepCardId) {
  const [cards, setCards] = useState([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState("");

  useEffect(() => {
    if (!expenseDate) {
      setCards([]);
      setLoadError("");
      return undefined;
    }
    let cancelled = false;
    setLoading(true);
    setLoadError("");
    corporateCardApi
      .myCards({ reportId, date: expenseDate })
      .then((data) => {
        if (!cancelled) setCards(Array.isArray(data) ? data : []);
      })
      .catch((err) => {
        if (!cancelled) {
          setCards([]);
          setLoadError(errorMessage(err, "Could not load your company cards."));
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [reportId, expenseDate]);

  const usable = useMemo(() => {
    const byCard = new Map();
    cards.forEach((c) => {
      const keptOnDate = keepCardId && c.cardId === keepCardId && covers(c, expenseDate);
      if ((c.selectable || keptOnDate) && !byCard.has(c.cardId)) byCard.set(c.cardId, c);
    });
    return [...byCard.values()];
  }, [cards, keepCardId, expenseDate]);

  return { cards, usable, loading, loadError };
}

const PAID_YOURSELF_OPTIONS = [
  <option key="CASH" value="CASH">Cash</option>,
  <option key="UPI" value="UPI">UPI</option>,
  <option key="PERSONAL_CARD" value="PERSONAL_CARD">Credit / Debit card</option>,
];

const isNamed = (c) => c?.cardType === "INDIVIDUAL";
/** The card to prefill: the employee's named card when they hold one, else the first pooled card. */
const preferredCard = (usable) => usable.find(isNamed) || usable[0];

/**
 * No DB column holds the reason for not using the company card, so it travels in the line's description:
 * "Company card not used: <reason>" on its own first line, then whatever the employee wrote.
 */
const SKIP_PREFIX = "Company card not used: ";
export const withCardSkipReason = (description, reason) => {
  const rest = splitCardSkipReason(description).description.trim();
  const why = (reason || "").trim();
  if (!why) return rest;
  return rest ? `${SKIP_PREFIX}${why}\n${rest}` : `${SKIP_PREFIX}${why}`;
};
/** Reads a saved description back into { reason, description } for the edit form. */
export const splitCardSkipReason = (description) => {
  const text = description || "";
  if (!text.startsWith(SKIP_PREFIX)) return { reason: "", description: text };
  const nl = text.indexOf("\n");
  return nl === -1
    ? { reason: text.slice(SKIP_PREFIX.length), description: "" }
    : { reason: text.slice(SKIP_PREFIX.length, nl), description: text.slice(nl + 1) };
};
const cardKind = (c) => (isNamed(c) ? "Named card" : "Pooled card");
const CARD_GROUPS = [
  { key: "named", label: "Your named card", match: isNamed },
  { key: "pooled", label: "Pooled cards issued to you", match: (c) => !isNamed(c) },
];

const cardLine = (c) => `${c.issuingBank} ${c.network} ${c.maskedNumber} (${c.nickname})`;

const heldText = (c) =>
  c.assignedTo
    ? `Issued to you ${formatCardDate(c.assignedFrom)} – ${formatCardDate(c.assignedTo)}.`
    : `Issued to you since ${formatCardDate(c.assignedFrom)}.`;

const covers = (c, date) => !!date && c.assignedFrom <= date && (!c.assignedTo || date <= c.assignedTo);

/** Short "Company card •••• 4321" label for tables and detail panels; falls back when the line has no card yet. */
export const companyCardLabel = (lineItem) => {
  if (lineItem?.employeePaymentMethod !== "COMPANY_CARD") return null;
  return lineItem.corporateCardLabel || "Company card (card not chosen)";
};

/** "Company card •••• 4321" for table chips: the masked number is the "•••• dddd" part of the label. */
export const companyCardChip = (lineItem) => {
  const masked = lineItem?.corporateCardLabel?.match(/•{4} \d{4}/)?.[0];
  return masked ? `Company card ${masked}` : "Company card";
};

/** The save error for "Company card" without a card: which card to pick, or that none can be used on this report. */
export const companyCardMissingError = (usableCount) =>
  usableCount === 0
    ? "No company card can be charged on this report for the expense date (a card given for another trip only works on that trip's report). Choose how you really paid, or add this expense to that trip's report."
    : "Choose the company card you used. Only cards assigned to you on the expense date can be used.";

export const PAYMENT_METHOD_LABELS = {
  CASH: "Cash",
  PERSONAL_CARD: "Credit / Debit card",
  UPI: "UPI",
  COMPANY_CARD: "Company card",
  OTHER: "Other",
};

/** "Company card · HDFC Bank VISA •••• 4321 (Pool 1)" / "Cash" / "—" */
export const paymentMethodText = (lineItem) => {
  const method = lineItem?.employeePaymentMethod;
  if (!method) return "—";
  if (method === "COMPANY_CARD") return `Company card · ${lineItem.corporateCardLabel || "card not chosen"}`;
  return PAYMENT_METHOD_LABELS[method] || method;
};

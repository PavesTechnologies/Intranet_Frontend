import React, { useEffect, useMemo, useState } from "react";
import { AlertTriangle, CreditCard, Loader2 } from "lucide-react";
import { corporateCardApi, errorMessage, formatCardDate } from "@/pages/expense-management/api/corporateCardApi";

/**
 * "Which company card?" - shown under "How did you pay?" when the employee picks Company card.
 *
 * Lists only the cards the report owner held on the expense date (the server applies the same rule on save):
 *  - exactly one card that day  -> it is selected automatically and shown read-only;
 *  - several                    -> the employee chooses;
 *  - none                       -> explains why Company card can't be used and what to do.
 * A card the line was already saved with stays selectable even if it has since been blocked (`keepCardId`).
 */
export default function CorporateCardField({
  reportId,
  expenseDate,
  value,
  onChange,
  keepCardId = null,
  error,
  disabled = false,
  name = "corporateCardId",
}) {
  const [cards, setCards] = useState([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState("");

  useEffect(() => {
    if (!expenseDate) {
      setCards([]);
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

  // Cards usable on this date (one row per card), plus the line's own saved card if it still covers the date.
  const usable = useMemo(() => {
    const byCard = new Map();
    cards.forEach((c) => {
      const keptOnDate = keepCardId && c.cardId === keepCardId && covers(c, expenseDate);
      if ((c.selectable || keptOnDate) && !byCard.has(c.cardId)) byCard.set(c.cardId, c);
    });
    return [...byCard.values()];
  }, [cards, keepCardId, expenseDate]);

  // Keep the selection consistent with what the date allows.
  useEffect(() => {
    if (loading || !expenseDate) return;
    const stillValid = usable.some((c) => c.cardId === value);
    if (usable.length === 1 && !stillValid) {
      onChange(usable[0].cardId);
    } else if (value && !stillValid) {
      onChange("");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [usable, loading, expenseDate]);

  const selected = usable.find((c) => c.cardId === value);
  // Held that day but not usable here, e.g. given for another trip: the server says why.
  const heldElsewhere = cards.find((c) => !c.selectable && covers(c, expenseDate) && c.unavailableReason);

  return (
    <div className="space-y-1" data-field={name}>
      <label htmlFor={name} className="block text-xs font-semibold text-gray-600">
        Which company card? <span className="text-red-500">*</span>
      </label>

      {!expenseDate ? (
        <p className="rounded-md border border-dashed border-gray-300 bg-gray-50 px-2.5 py-2 text-[11px] text-gray-500">
          Enter the expense date first. Only the cards assigned to you on that date are shown.
        </p>
      ) : loading ? (
        <p className="flex items-center gap-1.5 px-1 py-2 text-[11px] text-gray-500">
          <Loader2 size={13} className="animate-spin" /> Checking the cards assigned to you on {formatCardDate(expenseDate)}...
        </p>
      ) : loadError ? (
        <p className="rounded-md border border-red-200 bg-red-50 px-2.5 py-2 text-[11px] text-red-700">{loadError}</p>
      ) : usable.length === 0 && heldElsewhere ? (
        <div className="flex gap-2 rounded-md border border-amber-200 bg-amber-50 px-2.5 py-2 text-[11px] text-amber-800">
          <AlertTriangle size={14} className="mt-0.5 shrink-0" />
          <span>
            <b>{cardLine(heldElsewhere)}</b>: {heldElsewhere.unavailableReason} If this expense belongs to that trip, add it to
            that trip's report. Otherwise choose how it was really paid.
          </span>
        </div>
      ) : usable.length === 0 ? (
        <div className="flex gap-2 rounded-md border border-amber-200 bg-amber-50 px-2.5 py-2 text-[11px] text-amber-800">
          <AlertTriangle size={14} className="mt-0.5 shrink-0" />
          <span>
            No company card was assigned to you on <b>{formatCardDate(expenseDate)}</b>. If you paid yourself, choose
            Personal card, Cash or UPI. If you did use a company card, ask Finance to assign it to you from that date.
          </span>
        </div>
      ) : usable.length === 1 ? (
        <div id={name} className="flex items-center gap-2 rounded-md border border-indigo-200 bg-indigo-50/60 px-2.5 py-2">
          <CreditCard size={16} className="shrink-0 text-indigo-600" />
          <div className="min-w-0">
            <p className="truncate text-xs font-semibold text-[#0a174e]">{cardLine(usable[0])}</p>
            <p className="text-[11px] text-gray-500">
              Selected automatically: the only card assigned to you on {formatCardDate(expenseDate)}.
              {tripText(usable[0]) && ` ${tripText(usable[0])}`}
            </p>
          </div>
        </div>
      ) : (
        <>
          <select
            id={name}
            name={name}
            value={value || ""}
            disabled={disabled}
            onChange={(e) => onChange(e.target.value)}
            className={`w-full rounded-md border px-2.5 py-1.5 text-xs transition focus:outline-none focus:ring-2 ${
              error ? "border-red-300 focus:border-red-500 focus:ring-red-500/20" : "border-gray-300 focus:border-indigo-500 focus:ring-indigo-500/20"
            }`}
          >
            <option value="">Select the card you used</option>
            {usable.map((c) => (
              <option key={c.cardId} value={c.cardId}>
                {cardLine(c)}
              </option>
            ))}
          </select>
          {selected && <p className="text-[11px] text-gray-500">{heldText(selected)}{tripText(selected) && ` ${tripText(selected)}`}</p>}
        </>
      )}

      <p className="text-[11px] text-gray-500">
        Company card spend is paid by the company, so it is not added to your reimbursement.
      </p>
      {error && <span className="mt-0.5 block text-[11px] text-red-600">{error}</span>}
    </div>
  );
}

const cardLine = (c) => `${c.issuingBank} ${c.network} ${c.maskedNumber} · ${c.nickname}`;

const heldText = (c) =>
  c.assignedTo
    ? `Assigned to you ${formatCardDate(c.assignedFrom)} – ${formatCardDate(c.assignedTo)}`
    : `Assigned to you since ${formatCardDate(c.assignedFrom)}`;

/** "Given for trip ER-101 (Client visit Pune)." or "" when the card was not given for a trip. */
const tripText = (c) => {
  const t = c?.trip;
  if (!t || t.removed) return "";
  return `Given for trip ${t.reference || ""}${t.title ? ` (${t.title})` : ""}.`;
};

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

export const PAYMENT_METHOD_LABELS = {
  CASH: "Cash",
  PERSONAL_CARD: "Personal card",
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

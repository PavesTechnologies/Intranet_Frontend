import React, { useState } from "react";

// Ways to ask for an advance. The Cash Advance + Outstanding (rollover) flow has been removed; Cash Advance + Carry
// Forward takes in only the balance Finance has already carried forward.
export const ADVANCE_TYPE = {
  COMPLETE_NEW: "COMPLETE_NEW",
  ADVANCE_PLUS_CARRY_FORWARD: "ADVANCE_PLUS_CARRY_FORWARD",
  CORPORATE_CARD: "CORPORATE_CARD",
};

/** True for the request types where the amount entered is only the new cash, with a balance added on top. */
export const addsBalance = (type) => type === ADVANCE_TYPE.ADVANCE_PLUS_CARRY_FORWARD;

const OPTIONS = [
  {
    value: ADVANCE_TYPE.COMPLETE_NEW,
    title: "Complete New Cash Advance",
    help: "The whole sum for a new trip. Any balance you already owe stays separately tracked.",
  },
  {
    value: ADVANCE_TYPE.ADVANCE_PLUS_CARRY_FORWARD,
    title: "Cash Advance + Carry Forward",
    help: "Enter only the new cash you need. The balance Finance carried forward is credited to this advance when it is approved.",
    needsCarryForward: true,
  },
  {
    value: ADVANCE_TYPE.CORPORATE_CARD,
    title: "Corporate Card",
    help: "Finance issues a company card for this trip instead of paying you cash. What you enter becomes the card's spending limit.",
  },
];

/**
 * All options are always shown. "Cash Advance + Carry Forward" needs a balance Finance has carried forward for the
 * employee: without one it is greyed out, and choosing it says why instead of selecting it. `noCarryForwardReason`
 * replaces the default message (e.g. when the balance is already taken by another request awaiting approval).
 */
export default function AdvanceTypeSelector({ value, onChange, disabled = false, hasCarryForward = false, noCarryForwardReason }) {
  const [showWhy, setShowWhy] = useState(false);
  const why =
    noCarryForwardReason ||
    "You have no carried-forward amount. Finance carries a balance forward from a closed advance when you ask for it; until then, request a Complete New Cash Advance.";
  return (
    <fieldset className="space-y-2">
      <legend className="mb-1 text-sm font-medium text-gray-700">Type of Advance</legend>
      <div className="grid gap-2 sm:grid-cols-3">
        {OPTIONS.map((option) => {
          const selected = value === option.value;
          const unavailable = option.needsCarryForward && !hasCarryForward;
          const off = disabled || unavailable;
          return (
            <label
              key={option.value}
              data-advance-type={option.value}
              aria-disabled={off || undefined}
              title={unavailable ? why : undefined}
              onClick={(e) => {
                if (!unavailable || disabled) return;
                // Not selectable: explain why rather than doing nothing.
                e.preventDefault();
                setShowWhy(true);
              }}
              className={`flex gap-3 rounded-lg border p-3 transition ${
                selected ? "border-blue-500 bg-blue-50/60 ring-1 ring-blue-500" : "border-gray-200 bg-white"
              } ${off ? "cursor-not-allowed bg-gray-50 opacity-60" : "cursor-pointer hover:border-gray-300"}`}
            >
              <input
                type="radio"
                name="advance-type"
                value={option.value}
                checked={selected}
                disabled={off}
                onChange={() => {
                  setShowWhy(false);
                  onChange(option.value);
                }}
                className="mt-0.5 h-3.5 w-3.5 accent-blue-600"
              />
              <span className="min-w-0">
                <span className="block text-sm font-semibold text-gray-900">
                  {option.title}
                  {unavailable && (
                    <span className="ml-2 rounded-full bg-gray-200 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-gray-600">
                      Not available
                    </span>
                  )}
                </span>
                <span className="mt-0.5 block text-xs leading-relaxed text-gray-500">{option.help}</span>
              </span>
            </label>
          );
        })}
      </div>
      {showWhy && !hasCarryForward && (
        <p role="status" className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800" data-no-carry-forward>
          {why}
        </p>
      )}
    </fieldset>
  );
}

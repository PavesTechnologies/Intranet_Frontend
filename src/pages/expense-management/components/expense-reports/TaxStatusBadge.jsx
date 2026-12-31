import React from "react";

// Line tax validation status (server TaxValidationStatus) -> short label and colour.
// CALCULATED / NOT_APPLICABLE are the quiet defaults and render nothing.
const STATUS = {
  MATCHED: { label: "Matches invoice", className: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  WARNING: { label: "Tax overridden", className: "bg-amber-50 text-amber-700 border-amber-200" },
  MISMATCH: { label: "Invoice mismatch", className: "bg-rose-50 text-rose-700 border-rose-200" },
  CONFIGURATION_MISSING: { label: "Tax code missing", className: "bg-amber-50 text-amber-700 border-amber-200" },
  REQUIRES_FINANCE_REVIEW: { label: "Pending Finance review", className: "bg-rose-50 text-rose-700 border-rose-200" },
  FINANCE_VERIFIED: { label: "Tax verified", className: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  FINANCE_ADJUSTED: { label: "Tax adjusted", className: "bg-blue-50 text-blue-700 border-blue-200" },
  LEGACY: { label: "Legacy entry", className: "bg-gray-100 text-gray-500 border-gray-200" },
};

const REASON_TEXT = {
  OVERRIDE: "Declared tax differs from the tax computed under the assigned tax code",
  CONFIG_MISMATCH: "Invoice supports the declared tax, not the assigned tax code",
  OCR_MISMATCH: "Declared tax does not match the tax shown on the invoice",
  SUPPLY_TYPE_MISMATCH: "Place of supply and tax type do not agree (intra-state: CGST + SGST; inter-state: IGST)",
  NO_TAX_CODE: "Tax declared on an expense category with no tax code assigned",
  LOW_OCR_CONFIDENCE: "Invoice could not be read clearly enough to confirm the tax",
};

/** Small pill for a line's tax status; the title lists the reasons behind it. */
export default function TaxStatusBadge({ tax }) {
  const style = STATUS[tax?.validationStatus];
  if (!style) return null;
  const reasons = (tax.validationReasons || []).map((r) => REASON_TEXT[r]).filter(Boolean);
  return (
    <span
      title={reasons.join("\n") || style.label}
      className={`inline-block whitespace-nowrap rounded-full border px-1.5 py-px text-[10px] font-semibold ${style.className}`}
    >
      {style.label}
    </span>
  );
}

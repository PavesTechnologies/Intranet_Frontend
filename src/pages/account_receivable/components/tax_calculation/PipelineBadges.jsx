import { PIPELINE_STAGE_LABELS } from "../../utils/taxPipeline";

// Shared by the Billing Tax Pipeline list and both Tax Calculation detail
// views, so a record's single status and billing type look identical
// everywhere on the Tax Calculation pages.

const STATUS_BADGE_CLASSES = {
  UPCOMING: "bg-slate-50 text-slate-600 ring-slate-200",
  TAXABLE: "bg-[#0A0082]/5 text-[#0A0082] ring-[#0A0082]/20",
  TAX_CALCULATED: "bg-slate-50 text-slate-700 ring-slate-200",
  INVOICED: "bg-slate-50 text-slate-700 ring-slate-200",
};

const STATUS_DOT_CLASSES = {
  UPCOMING: "bg-slate-300",
  TAXABLE: "bg-[#0A0082]/40",
  TAX_CALCULATED: "bg-[#0A0082]/70",
  INVOICED: "bg-[#0A0082]",
};

export function StageBadge({ stage, label, title }) {
  return (
    <span
      title={title || undefined}
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ring-inset ${
        STATUS_BADGE_CLASSES[stage] || STATUS_BADGE_CLASSES.UPCOMING
      }`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${STATUS_DOT_CLASSES[stage] || STATUS_DOT_CLASSES.UPCOMING}`} />
      {label || PIPELINE_STAGE_LABELS[stage] || "—"}
    </span>
  );
}

export function BillingTypeBadge({ label }) {
  return (
    <span className="inline-block whitespace-nowrap rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[11px] font-medium text-slate-600">
      {label}
    </span>
  );
}

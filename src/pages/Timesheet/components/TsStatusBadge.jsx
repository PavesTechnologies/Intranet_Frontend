import React from "react";

/**
 * One status look for the whole Timesheet module.
 *
 * Each status has its own colour family, so "Draft" (not sent yet) no longer
 * looks the same as "Submitted" (waiting for a manager). The dot keeps the
 * meaning readable for people who can't tell the colours apart, and the label
 * is always written out.
 */
const TONES = {
  gray: { badge: "bg-gray-100 text-gray-700 ring-gray-200", dot: "bg-gray-400", accent: "border-l-gray-300" },
  blue: { badge: "bg-blue-50 text-blue-700 ring-blue-200", dot: "bg-blue-500", accent: "border-l-blue-500" },
  green: { badge: "bg-emerald-50 text-emerald-700 ring-emerald-200", dot: "bg-emerald-500", accent: "border-l-emerald-500" },
  teal: { badge: "bg-teal-50 text-teal-700 ring-teal-200", dot: "bg-teal-500", accent: "border-l-teal-500" },
  red: { badge: "bg-red-50 text-red-700 ring-red-200", dot: "bg-red-500", accent: "border-l-red-500" },
  violet: { badge: "bg-violet-50 text-violet-700 ring-violet-200", dot: "bg-violet-500", accent: "border-l-violet-400" },
  amber: { badge: "bg-amber-50 text-amber-800 ring-amber-200", dot: "bg-amber-500", accent: "border-l-amber-400" },
};

const normalise = (status) =>
  String(status || "").trim().toLowerCase().replace(/[_-]+/g, " ");

const toneFor = (status) => {
  switch (normalise(status)) {
    case "submitted":
    case "re submitted":
    case "resubmitted":
    case "pending":
    case "draft/submitted":
      return TONES.blue;
    case "approved":
      return TONES.green;
    case "partially approved":
      return TONES.teal;
    case "rejected":
    case "partially rejected":
      return TONES.red;
    case "holiday":
    case "leave day":
    case "leave":
      return TONES.violet;
    case "weekend":
      return TONES.amber;
    default:
      return TONES.gray;
  }
};

/** "PARTIALLY_APPROVED" -> "Partially approved", "WeekEnd" -> "Weekend". */
export const statusLabel = (status) => {
  const words = normalise(status);
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : "";
};

/** Left-edge accent class for a card whose status is `status`. */
export const statusAccent = (status) => toneFor(status).accent;

const SIZES = {
  sm: "gap-1 px-2 py-0.5 text-[11px]",
  md: "gap-1.5 px-2.5 py-0.5 text-xs",
};

const TsStatusBadge = ({ status, size = "sm", className = "" }) => {
  const tone = toneFor(status);
  return (
    <span
      className={`inline-flex shrink-0 items-center whitespace-nowrap rounded-full font-medium ring-1 ring-inset ${tone.badge} ${SIZES[size] || SIZES.sm} ${className}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${tone.dot}`} aria-hidden="true" />
      {statusLabel(status)}
    </span>
  );
};

export default TsStatusBadge;

import { ChevronDown } from "lucide-react";

/**
 * Compact dropdown filter for AR list toolbars — same 36px height as the
 * search box and the Clear button. `options` is [{ value, label }]; the
 * "all" option (value "ALL") is added automatically.
 *
 * Use buildFilterOptions(records, getValue) to derive options from the loaded rows.
 */
export default function ARFilterSelect({ label, value, onChange, options = [], allLabel = "All", className = "" }) {
  const active = value !== "ALL";
  return (
    <label className={`relative inline-flex min-w-0 items-center ${className}`}>
      <span className="sr-only">{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        title={label}
        className={`h-9 w-full min-w-[120px] max-w-[220px] cursor-pointer appearance-none truncate rounded-lg border bg-white pl-3 pr-8 text-xs font-medium focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500 ${
          active ? "border-indigo-300 bg-indigo-50 text-[#0A0082]" : "border-slate-200 text-slate-600"
        }`}
      >
        <option value="ALL">
          {label}: {allLabel}
        </option>
        {options.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>
      <ChevronDown className="pointer-events-none absolute right-2.5 h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
    </label>
  );
}

/** Distinct, alphabetised { value, label } options from a list of records. */
export function buildFilterOptions(records, getValue, getLabel = getValue) {
  const seen = new Map();
  (records || []).forEach((r) => {
    const v = getValue(r);
    if (v === null || v === undefined || v === "") return;
    const key = String(v);
    if (!seen.has(key)) seen.set(key, String(getLabel(r) ?? key));
  });
  return [...seen.entries()]
    .map(([value, label]) => ({ value, label }))
    .sort((a, b) => a.label.localeCompare(b.label, undefined, { sensitivity: "base", numeric: true }));
}

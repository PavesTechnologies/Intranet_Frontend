import React from "react";

/**
 * The example card shown in a How It Works hero. Always labelled as an example: the guides read no data,
 * so nothing here may look like a real customer, invoice or amount the user could act on.
 *
 *   eyebrow  - small caption above the title ("Example …")
 *   title    - what the example is about
 *   rows     - [{ icon, label, value, tone }] one line each
 *   footer   - optional sentence at the bottom
 */
export default function GuideExample({ eyebrow, title, icon: TitleIcon, rows = [], footer }) {
  return (
    <div className="flex h-full flex-col gap-3 p-4">
      <div>
        <p className="text-[10.5px] font-medium uppercase tracking-wide text-gray-400">{eyebrow}</p>
        <p className="mt-0.5 flex items-center gap-1.5 text-[15px] font-semibold text-gray-900">
          {TitleIcon && <TitleIcon size={15} className="shrink-0 text-indigo-500" aria-hidden="true" />}
          {title}
        </p>
      </div>
      <ul className="divide-y divide-gray-100 rounded-lg border border-gray-100">
        {rows.map(({ icon: Icon, label, value, tone = "bg-indigo-50 text-indigo-600" }) => (
          <li key={label} className="flex items-center gap-2.5 px-2.5 py-2">
            {Icon && (
              <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md ${tone}`}>
                <Icon size={13} aria-hidden="true" />
              </span>
            )}
            <span className="min-w-0 flex-1 text-xs font-medium text-gray-800">{label}</span>
            {value && <span className="shrink-0 text-right text-xs text-gray-600">{value}</span>}
          </li>
        ))}
      </ul>
      {footer && (
        <p className="mt-auto rounded-md bg-slate-50 px-2.5 py-2 text-[11px] leading-snug text-gray-600">{footer}</p>
      )}
    </div>
  );
}

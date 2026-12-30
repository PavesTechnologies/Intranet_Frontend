import React from "react";
import { Keyboard, Sparkles } from "lucide-react";

/**
 * The two ways to add an expense - Manual Entry or Automatic (AI Scan) - as shown on the expense report's
 * Add Line Item. Shared by every add flow (report lines, supplementary claims) so they look the same.
 */
function ModeOption({ title, text, action, icon: Icon, badge, iconClassName = "", onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="group relative flex flex-col items-center justify-between overflow-hidden rounded-2xl border border-gray-200 bg-white p-6 text-center transition-all duration-300 hover:border-indigo-600 hover:shadow-lg"
    >
      {badge && (
        <div className="absolute right-0 top-0 rounded-bl-lg bg-indigo-600 px-2 py-0.5 text-[9px] font-bold text-white">{badge}</div>
      )}
      <div className="flex flex-col items-center">
        <div className="mb-4 rounded-full bg-indigo-50 p-4 text-indigo-700 transition-colors group-hover:bg-indigo-100">
          <Icon size={28} className={iconClassName} aria-hidden="true" />
        </div>
        <h3 className="text-base font-bold text-gray-900 transition-colors group-hover:text-indigo-700">{title}</h3>
        <p className="mt-2 text-xs leading-relaxed text-gray-400">{text}</p>
      </div>
      <div className="mt-6 flex items-center gap-1 text-xs font-semibold text-indigo-700 transition-transform group-hover:translate-x-1">
        {action} &rarr;
      </div>
    </button>
  );
}

export default function EntryModeOptions({
  onManual,
  onAuto,
  manualText = "Fill out merchant, amount, category, date, and project information yourself. Best for quick entries.",
  autoText = "Upload a receipt. Our AI automatically extracts merchant, date, amount, and GST calculations in seconds.",
}) {
  return (
    <div className="grid grid-cols-1 gap-5 py-4 md:grid-cols-2">
      <ModeOption title="Manual Entry" icon={Keyboard} text={manualText} action="Start typing" onClick={onManual} />
      <ModeOption
        title="Automatic (AI Scan)"
        icon={Sparkles}
        iconClassName="animate-pulse"
        badge="AUTOMATIC"
        text={autoText}
        action="Scan receipt"
        onClick={onAuto}
      />
    </div>
  );
}

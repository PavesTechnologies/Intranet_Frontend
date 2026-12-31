import { ArrowUpRight, Zap } from "lucide-react";
import FinanceSectionCard from "./SectionCard";

/**
 * Quick Actions box: shortcut tiles in a 2 × 2 grid (local copy, so this page
 * never depends on or changes the shared Finance dashboard tiles).
 *   actions — [{ id, label, Icon, onClick, primary? }]
 * Actions without an onClick (no access) are left out.
 */
export default function QuickActions({ actions, className = "" }) {
  const visible = actions.filter((a) => a.onClick);
  if (!visible.length) return null;
  return (
    <FinanceSectionCard title="Quick Actions" subtitle="Jump straight into common tasks" icon={Zap} className={className}>
      <div className="grid grid-cols-2 gap-3">
        {visible.map(({ id, label, Icon, onClick, primary }) => (
          <button
            key={id}
            type="button"
            onClick={onClick}
            className={`group relative flex min-h-[100px] flex-col items-start justify-between gap-3 rounded-xl border p-4 text-left transition focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0A0082]/40 focus-visible:ring-offset-2 ${
              primary
                ? "border-transparent bg-[#0A0082] text-white shadow-sm hover:bg-[#080066]"
                : "border-slate-200 bg-white text-slate-800 hover:border-[#0A0082]/30 hover:bg-[#0A0082]/[0.03]"
            }`}
          >
            <span
              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${
                primary ? "bg-white/15 text-white" : "bg-[#0A0082]/[0.07] text-[#0A0082]"
              }`}
              aria-hidden="true"
            >
              <Icon className="h-5 w-5" />
            </span>
            <span className="min-w-0 pr-4 text-sm font-semibold leading-snug">{label}</span>
            <ArrowUpRight
              className={`absolute right-3 top-3 h-4 w-4 shrink-0 transition group-hover:-translate-y-0.5 group-hover:translate-x-0.5 ${
                primary ? "text-white/70" : "text-slate-400 group-hover:text-[#0A0082]"
              }`}
              aria-hidden="true"
            />
          </button>
        ))}
      </div>
    </FinanceSectionCard>
  );
}

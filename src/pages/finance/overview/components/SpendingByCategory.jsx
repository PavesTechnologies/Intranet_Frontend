import { PieChart as PieIcon } from "lucide-react";
import FinanceSectionCard from "./SectionCard";
import { NEUTRAL, Unavailable } from "./primitives";
import { formatInrCompact } from "../utils/currency";

/** Fixed categorical order (validated palette); "Other" is always neutral grey. */
const COLORS = ["#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac"];

/**
 * "Where the money goes": one 100% bar of vendor bills + employee expenses by
 * category, with a labelled legend (name, amount, share) so colour is never the
 * only cue.
 *   spending — { total, categories: [{ name, amount, sources, other?, count? }] }
 *   missing  — names of the modules behind the two sources that did not answer;
 *              their categories are absent, so the card says which side of the
 *              spend is not in rather than presenting a part as the whole.
 */
export default function SpendingByCategory({ spending, className = "", missing = [] }) {
  const { total, categories } = spending;
  const rows = categories.map((c, i) => ({
    ...c,
    color: c.other ? NEUTRAL : COLORS[i % COLORS.length],
    share: total ? (c.amount / total) * 100 : 0,
    hint: c.other ? `${c.count} smaller categories` : c.sources.join(" + "),
  }));
  const maxAmount = Math.max(1, ...rows.map((r) => r.amount));
  const pct = (v) => `${v < 1 && v > 0 ? "<1" : Math.round(v)}%`;

  return (
    <FinanceSectionCard
      title="Where the money goes"
      subtitle={
        missing.length
          ? `Vendor bills + employee expenses by category · ${missing.join(" and ")} not included`
          : `Vendor bills + employee expenses by category · ${formatInrCompact(total)} in the period`
      }
      icon={PieIcon}
      className={className}
    >
      {missing.length === 2 ? (
        <Unavailable modules={missing} />
      ) : total > 0 ? (
        <>
          <div
            className="flex h-3 w-full gap-[2px] overflow-hidden rounded-full bg-slate-100"
            role="img"
            aria-label={`Spending by category: ${rows.map((r) => `${r.name} ${formatInrCompact(r.amount)} (${pct(r.share)})`).join(", ")}`}
          >
            {rows.map((r) => (
              <div
                key={r.name}
                className="h-full transition-opacity hover:opacity-80"
                style={{ width: `${r.share}%`, backgroundColor: r.color }}
                title={`${r.name}: ${formatInrCompact(r.amount)} (${pct(r.share)}) · ${r.hint}`}
              />
            ))}
          </div>
          {/* Ranked: one row per category, its bar scaled to the largest category. */}
          <ul className="mt-4 space-y-3">
            {rows.map((r) => (
              <li key={r.name} className="min-w-0">
                <div className="flex items-baseline gap-2 text-xs">
                  <span className="h-2.5 w-2.5 shrink-0 self-center rounded-[3px]" style={{ backgroundColor: r.color }} aria-hidden="true" />
                  <span className="min-w-0 truncate font-medium text-slate-700">{r.name}</span>
                  <span className="hidden min-w-0 truncate text-[11px] text-slate-400 sm:inline">{r.hint}</span>
                  <span className="ml-auto shrink-0 font-semibold tabular-nums text-slate-900">{formatInrCompact(r.amount)}</span>
                  <span className="w-9 shrink-0 text-right tabular-nums text-slate-400">{pct(r.share)}</span>
                </div>
                <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-100" aria-hidden="true">
                  <div className="h-full rounded-full" style={{ width: `${(r.amount / maxAmount) * 100}%`, backgroundColor: r.color }} />
                </div>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p className="text-xs text-slate-500">No vendor bills or expense claims in this period.</p>
      )}
    </FinanceSectionCard>
  );
}

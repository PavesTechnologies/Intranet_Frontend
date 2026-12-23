import { PieChart as PieIcon } from "lucide-react";
import FinanceSectionCard from "./SectionCard";
import { NEUTRAL } from "./primitives";
import { formatUsdCompact } from "../utils/currency";

/** Fixed categorical order (validated palette); "Other" is always neutral grey. */
const COLORS = ["#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac"];

/**
 * "Where the money goes": one 100% bar of vendor bills + employee expenses by
 * category, with a labelled legend (name, amount, share) so colour is never the
 * only cue.
 *   spending — { total, categories: [{ name, amount, sources, other?, count? }] }
 */
export default function SpendingByCategory({ spending, className = "" }) {
  const { total, categories } = spending;
  const rows = categories.map((c, i) => ({
    ...c,
    color: c.other ? NEUTRAL : COLORS[i % COLORS.length],
    share: total ? (c.amount / total) * 100 : 0,
    hint: c.other ? `${c.count} smaller categories` : c.sources.join(" + "),
  }));
  const pct = (v) => `${v < 1 && v > 0 ? "<1" : Math.round(v)}%`;

  return (
    <FinanceSectionCard
      title="Where the money goes"
      subtitle={`Vendor bills + employee expenses by category · ${formatUsdCompact(total)} in the period`}
      icon={PieIcon}
      className={className}
    >
      {total > 0 ? (
        <>
          <div
            className="flex h-3 w-full gap-[2px] overflow-hidden rounded-full bg-slate-100"
            role="img"
            aria-label={`Spending by category: ${rows.map((r) => `${r.name} ${formatUsdCompact(r.amount)} (${pct(r.share)})`).join(", ")}`}
          >
            {rows.map((r) => (
              <div
                key={r.name}
                className="h-full transition-opacity hover:opacity-80"
                style={{ width: `${r.share}%`, backgroundColor: r.color }}
                title={`${r.name}: ${formatUsdCompact(r.amount)} (${pct(r.share)}) · ${r.hint}`}
              />
            ))}
          </div>
          <ul className="mt-3 grid grid-cols-1 gap-x-6 gap-y-1.5 sm:grid-cols-2">
            {rows.map((r) => (
              <li key={r.name} className="flex min-w-0 items-center gap-2 text-xs" title={r.hint}>
                <span className="h-2.5 w-2.5 shrink-0 rounded-[3px]" style={{ backgroundColor: r.color }} aria-hidden="true" />
                <span className="min-w-0 truncate text-slate-600">{r.name}</span>
                <span className="ml-auto shrink-0 font-semibold tabular-nums text-slate-900">{formatUsdCompact(r.amount)}</span>
                <span className="w-8 shrink-0 text-right tabular-nums text-slate-400">{pct(r.share)}</span>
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

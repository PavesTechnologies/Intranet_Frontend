import StatCard from "@/components/Cards/StatCard";
import { ChangeBadge } from "./primitives";

/**
 * One KPI on the Financial Dashboard, drawn with the intranet's shared dashboard card
 * (components/Cards/StatCard, "detailed" variant - the same card the AP dashboards use).
 *
 *   accent   — colour of the icon (module colour; omit for the brand colour)
 *   change   — { pct, goodWhenUp, previous, tone } ; pct null hides the trend
 *   footnote — detail line at the bottom of the card (breakdown / definition)
 */
export default function KpiCard({ title, value, icon, accent = "#0A0082", change, footnote, onClick, actionLabel, loading }) {
  const trend = change && (
    <>
      <ChangeBadge pct={change.pct} goodWhenUp={change.goodWhenUp} tone={change.tone} />
      <span className="truncate">{change.available === false ? "No comparison data" : `vs ${change.previous}`}</span>
    </>
  );
  return (
    <StatCard
      variant="detailed"
      title={title}
      value={value}
      icon={icon}
      accent={accent}
      textColor={loading ? "animate-pulse text-slate-300" : "text-slate-900"}
      trend={trend}
      footer={footnote}
      onClick={onClick}
      actionLabel={actionLabel}
    />
  );
}

/** The KPI cards: four or five across on wide screens; an odd last card spans the row on narrow ones. */
export function KpiGrid({ children, count }) {
  const cols =
    count === 5 ? "lg:grid-cols-5" : count === 4 ? "lg:grid-cols-4" : count > 6 ? "xl:grid-cols-4" : "lg:grid-cols-3";
  const odd = count % 2 === 1 ? "max-lg:[&>*:last-child]:col-span-2" : "";
  return <div className={`grid grid-cols-2 gap-4 ${cols} ${odd}`}>{children}</div>;
}

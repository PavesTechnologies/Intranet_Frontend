import { formatInrCompact } from "../utils/currency";
import { pctChange } from "../data/overviewSelectors";

/** KPI comparison object for <KpiCard change>. */
export function compare(model, current, previous, { goodWhenUp = true, format = formatInrCompact } = {}) {
  return {
    available: model.hasComparison,
    pct: model.hasComparison ? pctChange(current, previous) : null,
    goodWhenUp,
    previous: format(previous),
  };
}

export const count = (n) => n.toLocaleString("en-US");
export const percent = (n) => `${n.toFixed(1)}%`;

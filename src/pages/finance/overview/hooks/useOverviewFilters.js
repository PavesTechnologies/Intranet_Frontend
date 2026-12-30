import { useCallback, useMemo } from "react";
import { useSearchParams } from "react-router-dom";
import {
  AS_OF,
  SELECTABLE_START,
  DEFAULT_GRANULARITY,
  GRANULARITIES,
  PERIODS,
  addDays,
  findPeriod,
  previousRange,
  maxIso,
  minIso,
} from "../data/periods";
import { formatShortDate } from "../../utils/financeFormatters";
import { ALL } from "../data/overviewSelectors";

const GRANULARITY_KEYS = GRANULARITIES.map((g) => g.key);
const ISO = /^\d{4}-\d{2}-\d{2}$/;

const describeRange = (r) => `${formatShortDate(r.start)} – ${formatShortDate(r.end)}`;

/**
 * Longest custom range the page may ask for, in days.
 *
 * The three services that feed this dashboard each cap what one request may
 * cover - AP and Expenses at 366 days, AR at 1100 - and every figure on the
 * page needs all three, so the tightest cap governs. Asking for more returns a
 * 422 from AP and Expenses and leaves the page with nothing to show, so the
 * span is clamped here instead of being sent and rejected.
 */
export const MAX_CUSTOM_RANGE_DAYS = 366;

/**
 * Dashboard filter state, kept in the URL query string so a filtered view
 * survives a reload and can be shared as a link. Invalid or missing values
 * fall back to defaults.
 */
export function useOverviewFilters() {
  const [params, setParams] = useSearchParams();

  const state = useMemo(() => {
    const granularity = GRANULARITY_KEYS.includes(params.get("view")) ? params.get("view") : DEFAULT_GRANULARITY;

    let range;
    let period = null;
    let periodLabel;
    if (granularity === "custom") {
      const from = ISO.test(params.get("from") ?? "") ? params.get("from") : findPeriod("month", null).start;
      const to = ISO.test(params.get("to") ?? "") ? params.get("to") : AS_OF;
      const clamped = minIso(maxIso(from, SELECTABLE_START), AS_OF);
      const end = maxIso(minIso(to, AS_OF), clamped);
      // Keep the end the user picked and pull the start forward, so a range
      // that is too long still shows the most recent part of what they asked
      // for rather than failing outright.
      const start = maxIso(clamped, addDays(end, -(MAX_CUSTOM_RANGE_DAYS - 1)));
      range = { start, end };
      periodLabel = describeRange(range);
    } else {
      period = findPeriod(granularity, params.get("period"));
      range = { start: period.start, end: period.end };
      periodLabel = period.partial ? `${period.label} (to date)` : period.label;
    }
    const prevRange = previousRange(range, granularity);

    return {
      granularity,
      periodId: period?.id ?? null,
      range,
      prevRange,
      periodLabel,
      prevLabel: describeRange(prevRange),
      customer: params.get("customer") || ALL,
      vendor: params.get("vendor") || ALL,
      department: params.get("department") || ALL,
    };
  }, [params]);

  /** Merge a patch into the query string. `null`/default values are removed. */
  const update = useCallback(
    (patch) => {
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          Object.entries(patch).forEach(([key, value]) => {
            if (value === null || value === undefined || value === ALL || value === "") next.delete(key);
            else next.set(key, value);
          });
          return next;
        },
        { replace: true }
      );
    },
    [setParams]
  );

  const setGranularity = useCallback(
    (granularity) => {
      if (granularity === "custom") {
        update({ view: "custom", period: null, from: state.range.start, to: state.range.end });
      } else {
        update({ view: granularity === DEFAULT_GRANULARITY ? null : granularity, period: PERIODS[granularity][0].id, from: null, to: null });
      }
    },
    [update, state.range]
  );

  const resetFilters = useCallback(() => setParams({}, { replace: true }), [setParams]);

  /** Apply a whole draft from the Filters panel in one URL update. */
  const applyFilters = useCallback(
    ({ granularity, periodId, from, to, customer, vendor, department }) => {
      const custom = granularity === "custom";
      update({
        view: granularity === DEFAULT_GRANULARITY ? null : granularity,
        period: custom ? null : periodId,
        from: custom ? from : null,
        to: custom ? to : null,
        customer,
        vendor,
        department,
      });
    },
    [update]
  );

  const activeFilterCount =
    [state.customer, state.vendor, state.department].filter((v) => v !== ALL).length +
    (state.granularity !== DEFAULT_GRANULARITY || (state.periodId && state.periodId !== PERIODS[DEFAULT_GRANULARITY][0].id) ? 1 : 0);

  return {
    ...state,
    activeFilterCount,
    setGranularity,
    setPeriod: (id) => update({ period: id }),
    setCustomRange: (from, to) => update({ from, to }),
    setCustomer: (v) => update({ customer: v }),
    setVendor: (v) => update({ vendor: v }),
    setDepartment: (v) => update({ department: v }),
    resetFilters,
    applyFilters,
  };
}

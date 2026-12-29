import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { apOverviewService } from "../api/apOverviewApi";
import { adaptApOverview } from "../data/apAdapter";
import { ALL } from "../data/overviewSelectors";

/**
 * The payables slice of the Financial Overview, live from Accounts Payable.
 *
 * One call does the whole module (GET /dashboard/finance-overview/ap), driven
 * by the dashboard's own filters, plus one for the vendor filter's options.
 * Every figure is computed server-side against the same period and vendor, so
 * a KPI and the chart behind it cannot drift apart.
 *
 * The page filters by vendor ID, which is what the vendor list and the URL
 * carry, so no name resolution is needed the way the expense hook needs it for
 * departments. A vendor the options list does not know is treated as "all",
 * rather than quietly showing someone else's payables.
 */
export function useApOverview({ range, prevRange, vendor }) {
  const [options, setOptions] = useState({ vendors: [], departments: [] });
  const [payload, setPayload] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [reloadToken, setReloadToken] = useState(0);
  // Only the first load blanks the page; later ones keep the previous figures on screen.
  const loadedOnce = useRef(false);

  const reload = useCallback(() => setReloadToken((n) => n + 1), []);

  const { start, end } = range;
  const { start: prevStart, end: prevEnd } = prevRange;

  // The filter's options do not depend on the period, so they are fetched once.
  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    (async () => {
      try {
        const res = await apOverviewService.getOptions({ signal: controller.signal });
        if (!active) return;
        setOptions({ vendors: res?.data?.vendors ?? [], departments: res?.data?.departments ?? [] });
      } catch {
        // A missing options list only costs the filter its choices; the figures
        // below still load, so this is not surfaced as a page error.
        if (active) setOptions({ vendors: [], departments: [] });
      }
    })();
    return () => {
      active = false;
      controller.abort();
    };
  }, [reloadToken]);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;

    (async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await apOverviewService.getApOverview(
          {
            from: start,
            to: end,
            prevFrom: prevStart,
            prevTo: prevEnd,
            vendorId: vendor && vendor !== ALL ? vendor : undefined,
          },
          { signal: controller.signal }
        );
        if (!active) return;
        setPayload(res?.data ?? null);
        loadedOnce.current = true;
      } catch (e) {
        if (!active || controller.signal.aborted) return;
        setError(e);
      } finally {
        if (active) setLoading(false);
      }
    })();

    return () => {
      active = false;
      controller.abort();
    };
  }, [start, end, prevStart, prevEnd, vendor, reloadToken]);

  return {
    // EMPTY_AP until the first answer arrives, so the model can always be built.
    ap: useMemo(() => adaptApOverview(payload), [payload]),
    hasAp: !!payload,
    vendors: useMemo(
      () => options.vendors.map((v) => ({ id: v.vendor_id, name: v.name })),
      [options.vendors]
    ),
    loading,
    error,
    hasData: loadedOnce.current && !!payload,
    reload,
  };
}

export default useApOverview;

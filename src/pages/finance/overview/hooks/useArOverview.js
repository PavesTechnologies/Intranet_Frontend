import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { arOverviewService } from "../api/arOverviewApi";
import { adaptArOverview } from "../data/arAdapter";
import { ALL } from "../data/overviewSelectors";

/**
 * The receivables slice of the Financial Overview, live from Accounts
 * Receivable.
 *
 * One call does the whole module (GET /api/v1/finance-overview/ar), driven by
 * the dashboard's own filters, plus one for the customer filter's options.
 * Every figure is computed server-side against the same period and customer,
 * so a KPI and the chart behind it cannot drift apart.
 *
 * The page filters by customer ID, which is what the customer list and the URL
 * carry. A customer the options list does not know is sent through as given
 * and the backend returns an empty position for it, rather than the page
 * quietly showing everyone's receivables instead.
 */
export function useArOverview({ range, prevRange, customer }) {
  const [customers, setCustomers] = useState([]);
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
        const res = await arOverviewService.getOptions({ signal: controller.signal });
        if (!active) return;
        setCustomers(res?.data?.data ?? res?.data ?? []);
      } catch {
        // A missing options list only costs the filter its choices; the figures
        // below still load, so this is not surfaced as a page error.
        if (active) setCustomers([]);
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
        const res = await arOverviewService.getArOverview(
          {
            from: start,
            to: end,
            prevFrom: prevStart,
            prevTo: prevEnd,
            customerId: customer && customer !== ALL ? customer : undefined,
          },
          { signal: controller.signal }
        );
        if (!active) return;
        setPayload(res?.data?.data ?? res?.data ?? null);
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
  }, [start, end, prevStart, prevEnd, customer, reloadToken]);

  return {
    // EMPTY_AR until the first answer arrives, so the model can always be built.
    ar: useMemo(() => adaptArOverview(payload), [payload]),
    hasAr: !!payload,
    customers: useMemo(() => customers.map((c) => ({ id: c.id, name: c.name })), [customers]),
    loading,
    error,
    hasData: loadedOnce.current && !!payload,
    reload,
  };
}

export default useArOverview;

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { getReportingErrorMessage, isCancelled, loadReportingCustomers } from "../../services/receivablesReportingService";
import { getConfiguredCurrencyCodes } from "../../services/paymentTrackingService";

/**
 * Filter options: configured currencies (currency master) and customers.
 * A lookup failure only empties that filter; the report itself still loads.
 */
export function useReportingLookups({ isExecutive, needCustomers = true } = {}) {
  const [currencies, setCurrencies] = useState([]);
  const [customers, setCustomers] = useState({ options: [], partial: false, error: null, loaded: false });

  useEffect(() => {
    let active = true;
    getConfiguredCurrencyCodes()
      .then((codes) => active && setCurrencies(codes))
      .catch(() => active && setCurrencies([]));
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!needCustomers) return undefined;
    const controller = new AbortController();
    let active = true;
    loadReportingCustomers({ isExecutive }, { signal: controller.signal })
      .then((res) => active && setCustomers({ ...res, error: null, loaded: true }))
      .catch((err) => {
        if (!active || isCancelled(err)) return;
        setCustomers({ options: [], partial: false, loaded: true, error: getReportingErrorMessage(err, "The customer list could not be loaded.") });
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [isExecutive, needCustomers]);

  return { currencies, customers };
}

/**
 * Runs `fetcher({ signal })` whenever `key` changes (or reload() is called).
 * A newer request aborts the older one and the older result is ignored, so a
 * slow response can never overwrite the result of newer filters. While a
 * request is in flight `data` is null: earlier figures are not shown as if
 * they were current. A failure leaves `data` null and sets `error` — never
 * zero balances.
 *
 * The state remembers which key it belongs to. On the render where `key`
 * changes (before the effect has run) the previous key's data is never
 * returned: it may have another shape entirely (e.g. a tab switch from an
 * object report to a list report), so callers get `data: null, loading: true`.
 */
export function useReportQuery(fetcher, key, { enabled = true } = {}) {
  const [state, setState] = useState({ key, data: null, loading: enabled, error: null });
  const [nonce, setNonce] = useState(0);
  const fetcherRef = useRef(fetcher);
  fetcherRef.current = fetcher;

  useEffect(() => {
    if (!enabled) {
      setState({ key, data: null, loading: false, error: null });
      return undefined;
    }
    const controller = new AbortController();
    let active = true;
    setState({ key, data: null, loading: true, error: null });
    Promise.resolve()
      .then(() => fetcherRef.current({ signal: controller.signal }))
      .then((data) => {
        if (active) setState({ key, data, loading: false, error: null });
      })
      .catch((err) => {
        if (!active || isCancelled(err)) return;
        setState({ key, data: null, loading: false, error: getReportingErrorMessage(err) });
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [key, nonce, enabled]);

  const reload = useCallback(() => setNonce((n) => n + 1), []);
  const current = state.key === key ? state : { data: null, loading: enabled, error: null };
  return { data: current.data, loading: current.loading, error: current.error, reload };
}

/**
 * Filters kept in the URL query string, so a link (e.g. an aging-bucket click
 * on the dashboard) opens a list already filtered, and Back restores it.
 * `defaults` must be a stable (module-level) object; a value equal to its
 * default is left out of the URL. Any change other than the page itself
 * resets the page (`pageKey`, default "page") to its default.
 */
export function useUrlFilters(defaults, { pageKey = "page" } = {}) {
  const [params, setParams] = useSearchParams();

  const filters = useMemo(() => {
    const f = { ...defaults };
    for (const key of Object.keys(defaults)) {
      const value = params.get(key);
      if (value === null) continue;
      if (typeof defaults[key] === "number") {
        const n = Number(value);
        if (Number.isFinite(n)) f[key] = n;
      } else {
        f[key] = value;
      }
    }
    return f;
  }, [params, defaults]);

  const update = useCallback(
    (patch) => {
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          const merged = { ...patch };
          if (pageKey in defaults && !(pageKey in patch)) merged[pageKey] = defaults[pageKey];
          for (const [key, value] of Object.entries(merged)) {
            if (value === "" || value === null || value === undefined || value === defaults[key]) next.delete(key);
            else next.set(key, String(value));
          }
          return next;
        },
        { replace: true }
      );
    },
    [setParams, defaults, pageKey]
  );

  const reset = useCallback(() => {
    setParams((prev) => {
      const next = new URLSearchParams(prev);
      // Only this screen's filters are cleared. The reporting date is kept:
      // clearing filters should not silently jump to today.
      for (const key of Object.keys(defaults)) {
        if (key !== "asOfDate") next.delete(key);
      }
      return next;
    }, { replace: true });
  }, [setParams, defaults]);

  return [filters, update, reset];
}

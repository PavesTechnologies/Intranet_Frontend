import { useCallback, useMemo, useState } from "react";

/**
 * Client-side column sorting for AR list pages.
 *
 * Sort the raw records (not the rendered table rows) and paginate afterwards,
 * so the order holds across pages.
 *
 *   const { sortedItems, sortConfig, requestSort } = useTableSort(filtered, {
 *     invoiceNumber: (inv) => inv.invoiceNumber,
 *     grandTotal: (inv) => Number(inv.grandTotal),
 *     invoiceDate: (inv) => toSortTime(inv.invoiceDate),
 *   }, { key: "invoiceDate", direction: "desc" });
 *
 * Clicking a column cycles ascending → descending → the page's default order.
 * Empty values (null, undefined, "", NaN) always sort last, whatever the direction.
 */

const isEmpty = (v) => v === null || v === undefined || v === "" || (typeof v === "number" && Number.isNaN(v));

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });

export function compareSortValues(a, b) {
  if (typeof a === "number" && typeof b === "number") return a - b;
  if (typeof a === "boolean" && typeof b === "boolean") return Number(a) - Number(b);
  return collator.compare(String(a), String(b));
}

/** Date-ish value → epoch ms, or null when missing/unparseable (so it sorts last). */
export function toSortTime(value) {
  if (!value) return null;
  const t = value instanceof Date ? value.getTime() : new Date(value).getTime();
  return Number.isNaN(t) ? null : t;
}

/** Numeric-ish value → number, or null when missing (so it sorts last). */
export function toSortNumber(value) {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isNaN(n) ? null : n;
}

export default function useTableSort(items, accessors, defaultSort = { key: null, direction: "asc" }) {
  const [sortConfig, setSortConfig] = useState(defaultSort);

  const requestSort = useCallback(
    (key) => {
      setSortConfig((prev) => {
        if (prev.key !== key) return { key, direction: "asc" };
        if (prev.direction === "asc") return { key, direction: "desc" };
        // Third click returns to the page's default order.
        return defaultSort.key === key ? { key, direction: "asc" } : defaultSort;
      });
    },
    // defaultSort is a literal at the call site; compare by value.
    [defaultSort.key, defaultSort.direction]
  );

  const sortedItems = useMemo(() => {
    const list = Array.isArray(items) ? items : [];
    const accessor = sortConfig.key ? accessors[sortConfig.key] : null;
    if (!accessor) return list;

    const factor = sortConfig.direction === "desc" ? -1 : 1;
    // Decorate with the original index so ties keep their incoming order.
    return list
      .map((item, index) => ({ item, index, value: accessor(item) }))
      .sort((x, y) => {
        const xEmpty = isEmpty(x.value);
        const yEmpty = isEmpty(y.value);
        if (xEmpty || yEmpty) {
          if (xEmpty && yEmpty) return x.index - y.index;
          return xEmpty ? 1 : -1;
        }
        const result = compareSortValues(x.value, y.value) * factor;
        return result !== 0 ? result : x.index - y.index;
      })
      .map((entry) => entry.item);
    // accessors is a module-level/static map at every call site.
  }, [items, sortConfig]);

  const sortableColumns = useMemo(() => Object.keys(accessors), [accessors]);

  return { sortedItems, sortConfig, requestSort, sortableColumns };
}

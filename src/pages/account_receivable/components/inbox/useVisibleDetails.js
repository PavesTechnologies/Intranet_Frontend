import { useEffect, useRef, useState } from "react";

/**
 * Loads the detail record of only the rows currently on screen (one page),
 * caching each one. Used where a list summary lacks a field the backend only
 * returns in the detail (e.g. customer name, invoice amount). Failures leave
 * the row without the extra field; they never break the list.
 *
 * Returns { details: { [id]: detail }, invalidate() }.
 */
export default function useVisibleDetails(ids, fetchDetail) {
  const cacheRef = useRef(new Map());
  const mountedRef = useRef(true);
  const [, setVersion] = useState(0); // re-render after results arrive
  const [generation, setGeneration] = useState(0); // bumps on invalidate to refetch
  const key = ids.filter(Boolean).join(",");

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    const cache = cacheRef.current;
    const missing = ids.filter((id) => id && !cache.has(String(id)));
    if (missing.length === 0) return;
    missing.forEach((id) => cache.set(String(id), null)); // in flight
    Promise.allSettled(missing.map((id) => fetchDetail(id))).then((results) => {
      if (cache !== cacheRef.current) return; // invalidated meanwhile
      results.forEach((r, i) => {
        if (r.status === "fulfilled") cache.set(String(missing[i]), r.value);
        else cache.delete(String(missing[i]));
      });
      if (mountedRef.current) setVersion((v) => v + 1);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, generation]);

  const details = {};
  ids.forEach((id) => {
    const value = cacheRef.current.get(String(id));
    if (value) details[String(id)] = value;
  });
  return {
    details,
    invalidate: () => {
      cacheRef.current = new Map();
      setGeneration((g) => g + 1);
    },
  };
}

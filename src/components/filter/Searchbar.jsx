import { useState, useEffect, useRef } from "react";

export default function SearchInput({
  value,
  onChange,
  onSearch,
  delay = 300,
  placeholder = "Search...",
  className = "",
}) {
  const [query, setQuery] = useState(value || "");
  const isFirstRender = useRef(true);

  // The debounce must restart when the typed text changes, never because the
  // parent re-rendered. Callers routinely pass an inline arrow (`onSearch={(v)
  // => setFilters({ ...filters, search: v })}`), which is a new function on
  // every render; with that function in the effect's dependencies, each render
  // rescheduled the callback, the callback set state, the new state rendered
  // again, and the page sat in a permanent loop firing its list request every
  // `delay` milliseconds. Holding it in a ref keeps the latest callback
  // without making its identity a trigger.
  const onSearchRef = useRef(onSearch);
  useEffect(() => {
    onSearchRef.current = onSearch;
  }, [onSearch]);

  useEffect(() => {
    setQuery(value || "");
  }, [value]);

  useEffect(() => {
    if (!onSearchRef.current) return;

    if (isFirstRender.current) {
      isFirstRender.current = false;
      return;
    }

    const handler = setTimeout(() => {
      onSearchRef.current?.(query.trim());
    }, delay);

    return () => clearTimeout(handler);
  }, [query, delay]);

  const handleChange = (e) => {
    setQuery(e.target.value);
    onChange?.(e);
  };

  return (
    <input
      type="text"
      value={query}
      onChange={handleChange}
      placeholder={placeholder}
      className={`w-full h-10 rounded-lg border border-gray-300 px-4 text-sm text-gray-700 shadow-sm outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 ${className}`}
    />
  );
}
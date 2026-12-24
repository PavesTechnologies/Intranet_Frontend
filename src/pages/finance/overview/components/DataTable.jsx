import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, ChevronsUpDown, Eye, Search, X } from "lucide-react";
import { EmptyState } from "./primitives";

const PAGE_SIZES = [5, 10, 25];

/** Header cell: the intranet's dark-blue gradient table header (same look as the Expense Finance table). */
const HEAD_CELL =
  "whitespace-nowrap text-center bg-blue-900 bg-gradient-to-r from-blue-900 to-indigo-900 px-3 py-3 text-[11px] font-semibold uppercase tracking-wider text-white first:rounded-tl-lg last:rounded-tr-lg";

/**
 * Searchable, sortable, paginated table.
 *
 *   columns   — [{ key, header, render?(row), sortValue?(row), width?, hideBelow?: "sm"|"md"|"lg", className? }]
 *               Fixed layout: columns with a `width` take it, the rest share the remaining space equally;
 *               headers and cells are centred so the spacing between columns is even.
 *               `align: "right"` cells share one width (the widest value), centred under the heading,
 *               with values starting at a common left edge.
 *               `align: "block"` cells share one width (the widest cell on the page), centred under the
 *               heading with a common left edge — e.g. avatar + name columns, so avatars line up.
 *               A column is sortable unless `sortable: false`.
 *   rows      — data rows (each needs a unique `id`)
 *   search    — { placeholder, fields(row) => string[] } enables the search box
 *   onRowClick(row) — opens details; rows become keyboard-focusable buttons
 */
export default function DataTable({
  columns,
  rows,
  search,
  initialSort,
  onRowClick,
  rowLabel = (row) => row.ref ?? row.id,
  emptyMessage,
  toolbar,
  caption,
}) {
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState(initialSort ?? { key: null, dir: "desc" });
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(PAGE_SIZES[0]);
  const filtered = useMemo(() => {
    let list = rows;
    const q = query.trim().toLowerCase();
    if (q && search) list = list.filter((row) => search.fields(row).some((v) => String(v ?? "").toLowerCase().includes(q)));
    if (sort.key) {
      const col = columns.find((c) => c.key === sort.key);
      const val = col?.sortValue ?? ((row) => row[sort.key]);
      list = [...list].sort((a, b) => {
        const x = val(a);
        const y = val(b);
        const cmp = typeof x === "number" && typeof y === "number" ? x - y : String(x ?? "").localeCompare(String(y ?? ""));
        return sort.dir === "asc" ? cmp : -cmp;
      });
    }
    return list;
  }, [rows, query, search, sort, columns]);

  // Back to page 1 whenever the visible set changes.
  useEffect(() => setPage(0), [query, rows, pageSize]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const current = Math.min(page, pageCount - 1);
  const pageRows = filtered.slice(current * pageSize, current * pageSize + pageSize);

  // `align: "block"` columns: give every cell the width of the widest one, so the block is
  // centred under the heading while each row starts at the same left edge.
  const tableRef = useRef(null);
  useLayoutEffect(() => {
    const table = tableRef.current;
    if (!table) return undefined;
    const fit = () => {
      const groups = {};
      table.querySelectorAll("[data-block]").forEach((el) => {
        el.style.width = "";
        (groups[el.dataset.block] ??= []).push(el);
      });
      Object.values(groups).forEach((els) => {
        // Exact (fractional) width, rounded up, so the widest name is never cut off by rounding.
        const max = Math.ceil(Math.max(...els.map((el) => el.getBoundingClientRect().width))) + 1;
        els.forEach((el) => (el.style.width = `${max}px`));
      });
    };
    fit();
    // Re-measure once web fonts load (text gets wider) and whenever the table resizes.
    let alive = true;
    document.fonts?.ready.then(() => alive && fit());
    const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(() => fit()) : null;
    observer?.observe(table);
    return () => {
      alive = false;
      observer?.disconnect();
    };
  }, [pageRows]);

  const toggleSort = (key) =>
    setSort((s) => (s.key === key ? { key, dir: s.dir === "asc" ? "desc" : "asc" } : { key, dir: "desc" }));

  const hide = { sm: "hidden sm:table-cell", md: "hidden md:table-cell", lg: "hidden lg:table-cell" };

  return (
    <div className="min-w-0">
      {(search || toolbar) && (
        <div className="mb-3 flex flex-col gap-2 lg:flex-row lg:items-center lg:justify-between">
          {toolbar && <div className="min-w-0 overflow-x-auto">{toolbar}</div>}
          <div className="flex flex-wrap items-center gap-2 lg:ml-auto">
            {search && (
              <div className="relative w-full sm:w-64">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={search.placeholder}
                  aria-label={search.placeholder}
                  className="h-9 w-full rounded-lg border border-slate-200 bg-white pl-8 pr-8 text-sm text-slate-800 placeholder:text-slate-400 focus:border-[#0A0082]/50 focus:outline-none focus:ring-2 focus:ring-[#0A0082]/15"
                />
                {query && (
                  <button
                    type="button"
                    onClick={() => setQuery("")}
                    aria-label="Clear search"
                    className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:text-slate-600"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      <div className="overflow-x-auto">
        <table ref={tableRef} className="w-full min-w-[56rem] table-fixed border-separate border-spacing-0 text-sm">
          {caption && <caption className="sr-only">{caption}</caption>}
          <thead>
            <tr>
              {columns.map((c) => {
                const sorted = sort.key === c.key;
                const SortIcon = sorted ? (sort.dir === "asc" ? ArrowUp : ArrowDown) : ChevronsUpDown;
                return (
                  <th
                    key={c.key}
                    scope="col"
                    aria-sort={sorted ? (sort.dir === "asc" ? "ascending" : "descending") : undefined}
                    style={c.width ? { width: c.width } : undefined}
                    className={`${HEAD_CELL} ${hide[c.hideBelow] ?? ""}`}
                  >
                    {c.sortable === false ? (
                      c.header
                    ) : (
                      <button
                        type="button"
                        onClick={() => toggleSort(c.key)}
                        className={`inline-flex items-center gap-1 rounded uppercase tracking-wider text-white hover:text-white/80 focus:outline-none focus-visible:ring-2 focus-visible:ring-white/60`}
                      >
                        {c.header}
                        <SortIcon className={`h-3 w-3 ${sorted ? "" : "opacity-50"}`} aria-hidden="true" />
                      </button>
                    )}
                  </th>
                );
              })}
              {onRowClick && (
                <th scope="col" className={`${HEAD_CELL} w-20`}>
                  View
                </th>
              )}
            </tr>
          </thead>
          <tbody>
            {pageRows.map((row) => (
              <tr
                key={row.id}
                onClick={onRowClick ? () => onRowClick(row) : undefined}
                onKeyDown={
                  onRowClick
                    ? (e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          onRowClick(row);
                        }
                      }
                    : undefined
                }
                tabIndex={onRowClick ? 0 : undefined}
                aria-label={onRowClick ? `View details of ${rowLabel(row)}` : undefined}
                className={`group transition-colors hover:bg-slate-50/80 ${onRowClick ? "cursor-pointer focus:bg-slate-50 focus:outline-none" : ""}`}
              >
                {columns.map((c) => (
                  <td
                    key={c.key}
                    className={`border-b border-slate-100 px-3 py-3 text-center align-middle text-slate-600 ${c.align === "right" ? "whitespace-nowrap tabular-nums" : ""} ${hide[c.hideBelow] ?? ""} ${c.className ?? ""}`}
                  >
                    {c.align === "right" ? (
                      // Box as wide as the widest value on the page, centred under the heading;
                      // values start at its left edge, like the name columns.
                      <div data-block={c.key} className="mx-auto w-fit max-w-full text-left">
                        {c.render ? c.render(row) : row[c.key]}
                      </div>
                    ) : c.align === "block" ? (
                      <div data-block={c.key} className="mx-auto w-fit max-w-full text-left">
                        {c.render ? c.render(row) : row[c.key]}
                      </div>
                    ) : (
                      c.render ? c.render(row) : row[c.key]
                    )}
                  </td>
                ))}
                {onRowClick && (
                  <td className="border-b border-slate-100 px-3 py-3 text-center align-middle">
                    <span
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 transition group-hover:bg-[#0A0082]/[0.06] group-hover:text-[#0A0082]"
                      title="View details"
                      aria-hidden="true"
                    >
                      <Eye className="h-[18px] w-[18px]" />
                    </span>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
        {pageRows.length === 0 && (
          <div className="px-4 py-3">
            <EmptyState message={query ? `No results for “${query}”.` : emptyMessage} />
          </div>
        )}
      </div>

      {filtered.length > 0 && (
        <div className="mt-3 flex flex-col gap-2 text-xs text-slate-500 sm:flex-row sm:items-center sm:justify-between">
          <p aria-live="polite">
            Showing <span className="font-semibold text-slate-700">{current * pageSize + 1}</span>–
            <span className="font-semibold text-slate-700">{Math.min((current + 1) * pageSize, filtered.length)}</span> of{" "}
            <span className="font-semibold text-slate-700">{filtered.length}</span>
          </p>
          <div className="flex items-center gap-3">
            <label className="flex items-center gap-1.5">
              Rows
              <select
                value={pageSize}
                onChange={(e) => setPageSize(Number(e.target.value))}
                className="h-7 w-16 rounded-md border border-slate-200 bg-white py-0 pl-2 pr-7 text-xs text-slate-700 focus:outline-none focus:ring-2 focus:ring-[#0A0082]/15"
              >
                {PAGE_SIZES.map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </label>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setPage(current - 1)}
                disabled={current === 0}
                aria-label="Previous page"
                className="rounded-md border border-slate-200 p-1 text-slate-600 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <span className="min-w-[4.5rem] text-center">
                Page {current + 1} of {pageCount}
              </span>
              <button
                type="button"
                onClick={() => setPage(current + 1)}
                disabled={current >= pageCount - 1}
                aria-label="Next page"
                className="rounded-md border border-slate-200 p-1 text-slate-600 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

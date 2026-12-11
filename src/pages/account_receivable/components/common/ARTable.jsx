import React from "react";
import LoadingSpinner from "../../../../components/LoadingSpinner";
import { Inbox, ArrowUp, ArrowDown, ChevronsUpDown } from "lucide-react";

/**
 * AR-scoped table presentation. Mirrors the shared GenericTable's
 * { headers, columns, rows, loading } interface so it's a drop-in
 * replacement inside the AR module only — GenericTable itself is
 * shared by dozens of other modules and isn't touched.
 */
const ARTable = ({
  headers = [],
  rows = [],
  columns = [],
  loading = false,
  emptyMessage = "No records found.",
  // bare: no outer border/rounding — for a table sitting flush inside a card.
  bare = false,
  // Optional sorting (see hooks/useTableSort). Only the column keys listed in
  // sortableColumns get a clickable header; without onSort the table is unchanged.
  sortableColumns = [],
  sortConfig = null,
  onSort,
}) => {
  const sortable = new Set(onSort ? sortableColumns : []);
  const hasData = rows.length > 0;

  const getAlignmentClass = (colOrHeader, idx) => {
    const names = [columns[idx], headers[idx], colOrHeader]
      .filter(Boolean)
      .map((name) =>
        String(name)
          .replace(/([a-z])([A-Z])/g, "$1 $2")
          .toLowerCase()
          .split(/[^a-z]+/)
      );
    return names.some((parts) => parts.some((part) => part === "status" || part === "action" || part === "actions"))
      ? "text-center"
      : "text-left";
  };

  return (
    <div className={`w-full overflow-hidden bg-white ${bare ? "" : "rounded-xl border border-slate-200"}`}>
      {loading ? (
        <LoadingSpinner text="Loading data..." />
      ) : !hasData ? (
        <div className="flex flex-col items-center justify-center gap-2 py-10 text-center">
          <div className="flex h-10 w-10 items-center justify-center rounded-full bg-slate-100">
            <Inbox className="h-5 w-5 text-slate-400" />
          </div>
          <p className="text-sm font-medium text-slate-500">{emptyMessage}</p>
        </div>
      ) : (
        <div className="w-full overflow-x-auto">
          <table className="w-full min-w-[760px] table-auto border-collapse text-[13px]">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50">
                {headers.map((header, idx) => {
                  const colKey = columns[idx];
                  const align = getAlignmentClass(header, idx);
                  if (!sortable.has(colKey)) {
                    return (
                      <th
                        key={idx}
                        scope="col"
                        className={`whitespace-nowrap px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500 ${align}`}
                      >
                        {header}
                      </th>
                    );
                  }
                  const active = sortConfig?.key === colKey;
                  const direction = active ? sortConfig.direction : null;
                  const Icon = direction === "asc" ? ArrowUp : direction === "desc" ? ArrowDown : ChevronsUpDown;
                  return (
                    <th
                      key={idx}
                      scope="col"
                      aria-sort={direction === "asc" ? "ascending" : direction === "desc" ? "descending" : "none"}
                      className={`whitespace-nowrap px-2 py-1.5 text-[11px] font-semibold uppercase tracking-wide ${align}`}
                    >
                      <button
                        type="button"
                        onClick={() => onSort(colKey)}
                        title={`Sort by ${typeof header === "string" ? header : colKey}`}
                        className={`group inline-flex items-center gap-1 rounded-md px-2 py-1 uppercase tracking-wide transition-colors hover:bg-slate-200/60 hover:text-slate-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 ${active ? "text-[#0A0082]" : "text-slate-500"}`}
                      >
                        <span>{header}</span>
                        <Icon
                          className={`h-3.5 w-3.5 shrink-0 ${active ? "text-[#0A0082]" : "text-slate-300 group-hover:text-slate-500"}`}
                          aria-hidden="true"
                        />
                      </button>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((row, rowIndex) => (
                <tr
                  key={rowIndex}
                  onClick={row.onRowClick}
                  className={`h-12 align-middle transition-colors ${row.rowClass || ""} hover:bg-slate-50 ${row.onRowClick ? "cursor-pointer" : ""}`}
                >
                  {columns.map((col, colIndex) => (
                    <td
                      key={colIndex}
                      className={`px-4 py-2 align-middle text-slate-700 ${getAlignmentClass(col, colIndex)}`}
                    >
                      {row[col]}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};

export default ARTable;

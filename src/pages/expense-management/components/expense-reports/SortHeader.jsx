import { useState } from "react";
import { ArrowDown, ArrowUp, ChevronsUpDown } from "lucide-react";

/** Show the search box only when a list is long enough to need it. */
export const SEARCH_FROM = 6;

/** First click on a column: dates and amounts newest/highest first, text A–Z. */
const FIRST_DIR = { date: "desc", amount: "desc", merchant: "asc" };

/** Column sort state for an expense table: { key, dir } and a toggle per column. */
export function useColumnSort(initial = { key: "date", dir: "desc" }) {
  const [sort, setSort] = useState(initial);
  const toggle = (key) =>
    setSort((s) => (s.key === key ? { key, dir: s.dir === "asc" ? "desc" : "asc" } : { key, dir: FIRST_DIR[key] ?? "asc" }));
  return [sort, toggle];
}

/** Sorts expense rows by date, amount or merchant. `amountOf` picks the amount shown in the table. */
export function sortExpenses(list, sort, amountOf = (r) => Number(r.amount) || 0) {
  const sign = sort.dir === "asc" ? 1 : -1;
  const by = {
    date: (a, b) => new Date(a.expenseDate || 0) - new Date(b.expenseDate || 0),
    amount: (a, b) => amountOf(a) - amountOf(b),
    merchant: (a, b) => (a.merchantName || "").localeCompare(b.merchantName || ""),
  }[sort.key];
  return by ? [...list].sort((a, b) => sign * by(a, b)) : list;
}

const ORDER = {
  date: { asc: "oldest first", desc: "newest first" },
  amount: { asc: "lowest first", desc: "highest first" },
  merchant: { asc: "A to Z", desc: "Z to A" },
};

/** A table header that sorts its column; the arrow shows the current order. */
export default function SortHeader({ label, sortKey, sort, onSort }) {
  const active = sort.key === sortKey;
  const Icon = active ? (sort.dir === "asc" ? ArrowUp : ArrowDown) : ChevronsUpDown;
  return (
    <button
      type="button"
      onClick={() => onSort(sortKey)}
      aria-label={`Sort by ${label}${active ? `, now ${ORDER[sortKey]?.[sort.dir] ?? sort.dir}` : ""}`}
      className="inline-flex items-center gap-1 rounded font-semibold text-white transition hover:text-white/80 focus:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
    >
      {label}
      <Icon className={`h-3.5 w-3.5 ${active ? "" : "opacity-50"}`} aria-hidden="true" />
    </button>
  );
}

import React, { useCallback } from "react";
import { useSearchParams } from "react-router-dom";
import { Table2, Workflow } from "lucide-react";

/**
 * Every Expense Management page has two views: its data (the table, cards and filters) and a guide that explains
 * what the page is for and how its flow works. A page opens on the guide; the data view is kept in the URL (?view=data),
 * so a link can open the data directly and the browser's back button returns to the guide.
 */
export const PAGE_VIEWS = { DATA: "data", GUIDE: "guide" };

export function usePageView() {
  const [params, setParams] = useSearchParams();
  const view = params.get("view") === PAGE_VIEWS.DATA ? PAGE_VIEWS.DATA : PAGE_VIEWS.GUIDE;
  const setView = useCallback(
    (next) => {
      setParams((prev) => {
        const nextParams = new URLSearchParams(prev);
        if (next === PAGE_VIEWS.DATA) nextParams.set("view", PAGE_VIEWS.DATA);
        else nextParams.delete("view");
        return nextParams;
      });
    },
    [setParams]
  );
  return [view, setView];
}

/** The two-way switch: "How it works" (the default) | "<dataLabel>". */
export default function PageViewToggle({ view, onChange, dataLabel = "Data", guideLabel = "How it works" }) {
  const options = [
    { value: PAGE_VIEWS.GUIDE, label: guideLabel, icon: Workflow },
    { value: PAGE_VIEWS.DATA, label: dataLabel, icon: Table2 },
  ];
  return (
    <div role="tablist" aria-label="Page view" className="inline-flex shrink-0 rounded-lg border border-gray-200 bg-gray-50 p-0.5" data-page-view-toggle>
      {options.map(({ value, label, icon: Icon }) => {
        const active = view === value;
        return (
          <button
            key={value}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(value)}
            className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-semibold transition focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-300 ${
              active ? "bg-white text-[#0a174e] shadow-sm ring-1 ring-gray-200" : "text-gray-500 hover:text-gray-800"
            }`}
          >
            <Icon size={14} aria-hidden="true" />
            {label}
          </button>
        );
      })}
    </div>
  );
}

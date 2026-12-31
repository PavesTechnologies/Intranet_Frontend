import React, { useCallback } from "react";
import { useSearchParams } from "react-router-dom";
import { Table2, Workflow } from "lucide-react";

/**
 * Every Expense Management page has two views: its data (the table, cards and filters) and a guide that explains
 * what the page is for and how its flow works. A page opens on the guide unless it passes defaultView (the Dashboard
 * opens on its data). The other view is kept in the URL (?view=data or ?view=guide), so a link can open it directly and
 * the browser's back button returns to the default.
 */
export const PAGE_VIEWS = { DATA: "data", GUIDE: "guide" };

const VALID_VIEWS = Object.values(PAGE_VIEWS);

export function usePageView(defaultView = PAGE_VIEWS.GUIDE) {
  const [params, setParams] = useSearchParams();
  const requested = params.get("view");
  const view = VALID_VIEWS.includes(requested) ? requested : defaultView;
  const setView = useCallback(
    (next) => {
      setParams((prev) => {
        const nextParams = new URLSearchParams(prev);
        if (next === defaultView) nextParams.delete("view");
        else nextParams.set("view", next);
        return nextParams;
      });
    },
    [setParams, defaultView]
  );
  return [view, setView];
}

/** The two-way switch. The page's default view comes first: "How it works" | "<dataLabel>", or the reverse. */
export default function PageViewToggle({ view, onChange, dataLabel = "Data", guideLabel = "How it works", defaultView = PAGE_VIEWS.GUIDE }) {
  const guide = { value: PAGE_VIEWS.GUIDE, label: guideLabel, icon: Workflow };
  const data = { value: PAGE_VIEWS.DATA, label: dataLabel, icon: Table2 };
  const options = defaultView === PAGE_VIEWS.DATA ? [data, guide] : [guide, data];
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

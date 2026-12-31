import React from "react";

import DatePicker from "react-datepicker";
import "react-datepicker/dist/react-datepicker.css";
import FilterListbox from "../../components/filter/FilterListbox";
import { CalendarDays, Search } from "lucide-react";

// Same pill inputs as the Dashboard and History toolbars.
const PILL =
  "h-9 rounded-full border border-slate-200 bg-white text-xs text-slate-700 placeholder:text-slate-400 transition focus:border-[#0A0082] focus:outline-none focus:ring-2 focus:ring-[#0A0082]/20";

const TimesheetFilters = ({
  searchText,
  setSearchText,
  filterStartDate,
  setFilterStartDate,
  filterEndDate,
  setFilterEndDate,
  filterStatus,
  setFilterStatus,
}) => {
  const today = new Date();
  const currentMonthStart = new Date(
    today.getFullYear(),
    today.getMonth(),
    1,
  );
  const currentMonthEnd = new Date(
    today.getFullYear(),
    today.getMonth() + 1,
    0,
  );

  const isCurrentMonthDate = (date) =>
    date.getFullYear() === today.getFullYear() &&
    date.getMonth() === today.getMonth();

  const handleDateChange = (update) => {
    const [start, end] = update;
    setFilterStartDate(start ? start.toLocaleDateString("en-CA") : "");
    setFilterEndDate(end ? end.toLocaleDateString("en-CA") : "");
  };

  return (
    <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
      <label className="relative block w-full sm:max-w-md sm:flex-1">
        <span className="sr-only">Search by project</span>
        <Search
          size={15}
          className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
          aria-hidden="true"
        />
        <input
          type="search"
          placeholder="Search by project name"
          value={searchText}
          onChange={(e) => setSearchText(e.target.value)}
          className={`${PILL} w-full pl-9 pr-3`}
        />
      </label>

      <div className="relative">
        <CalendarDays
          size={15}
          className="pointer-events-none absolute left-3 top-1/2 z-[1] -translate-y-1/2 text-slate-400"
          aria-hidden="true"
        />
        <DatePicker
          selectsRange
          startDate={filterStartDate ? new Date(filterStartDate) : null}
          endDate={filterEndDate ? new Date(filterEndDate) : null}
          onChange={handleDateChange}
          minDate={currentMonthStart}
          maxDate={currentMonthEnd}
          filterDate={isCurrentMonthDate}
          openToDate={today}
          isClearable
          placeholderText="Dates this month"
          dateFormat="d MMM"
          ariaLabelledBy="timesheet-date-filter"
          className={`${PILL} w-52 pl-9 pr-8`}
          wrapperClassName="date-range-wrapper"
          calendarClassName="timesheet-range-datepicker"
          // The page content scrolls inside <main overflow-y-auto>, which clips the
          // calendar whenever it flips above the input. Rendering the popper in a
          // portal on <body> takes it out of that container; the popper class then
          // lifts it over the sticky app header.
          portalId="timesheet-datepicker-portal"
          popperPlacement="bottom-start"
          popperClassName="timesheet-range-popper"
        />
        <span id="timesheet-date-filter" className="sr-only">
          Filter by dates
        </span>
      </div>

      <div className="w-44">
        <FilterListbox
          options={[
            { value: "All Status", label: "All statuses" },
            { value: "Draft", label: "Draft" },
            { value: "Submitted", label: "Submitted" },
            { value: "Partially Approved", label: "Partially approved" },
            { value: "Approved", label: "Approved" },
            { value: "Rejected", label: "Rejected" },
          ]}
          value={filterStatus}
          onChange={setFilterStatus}
          visibleOptions={4}
          size="xs"
          buttonClassName={`${PILL} relative w-full cursor-pointer pl-4 pr-8 text-left font-semibold ${filterStatus !== "All Status" ? "border-[#0A0082]/40 bg-[#0A0082]/5 text-[#0A0082]" : ""}`}
        />
      </div>
    </div>
  );
};

export { TimesheetFilters };

import React, { useEffect, useState, useRef } from "react";
import ManagerApprovalTable from "./ManagerApprovalTable";
import { Search, X } from "lucide-react";
import FilterListbox from "../../../components/filter/FilterListbox";
import ManagerDashboard from "../ManagerDashboard";
import TimesheetHeader from "../TimesheetHeader";
import { getManagerDashboardData } from "../api";
import { useMemo } from "react";
import LoadingSpinner from "../../../components/LoadingSpinner";
import api from "../../../api/axiosInstance";
import useMonthScope from "../components/useMonthScope";
import MonthScopeSelect from "../components/MonthScopeSelect";

const ManagerApprovalPage = ({ headerActions = null }) => {
  const [groupedTimesheets, setGroupedTimesheets] = useState([]);
  const [loading, setLoading] = useState(true);
  const [dashboardData, setDashboardData] = useState(null);
  const [loadingDashboard, setLoadingDashboard] = useState(true);

  // ✅ Filters
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedDate, setSelectedDate] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");
  const [userFilter, setUserFilter] = useState("All Users");

  // Month scope — current or previous month. Deliberately NOT cleared by the
  // Reset button below: it is a scope, not a filter.
  const {
    month,
    year,
    startDate: monthStartDate,
    endDate: monthEndDate,
    label: monthLabel,
    monthKey,
    setMonthKey,
    options: monthOptions,
  } = useMonthScope();

  const entriesTableRef = useRef(null);

  const handleScroll = () => {
    entriesTableRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  // ✅ Fetch Timesheets
  const fetchGroupedTimesheets = async () => {
    setLoading(true);
    try {
      const response = await api.get(
        `${window.__APP_CONFIG__.TIMESHEET_API_ENDPOINT}/api/timesheets/manager`,
        { params: { month, year } },
      );

      setGroupedTimesheets(
        Array.isArray(response.data) ? response.data : [],
      );
    } catch (error) {
      console.error("Error fetching timesheets:", error);
      setGroupedTimesheets([]);
    } finally {
      setLoading(false);
    }
  };
  const fetchDashboardData = async () => {
    setLoadingDashboard(true);
    try {
      // Scoped to the selected month so the summary above matches the queue below.
      const data = await getManagerDashboardData(monthStartDate, monthEndDate);
      setDashboardData(data);
    } catch (error) {
      console.error("Error loading dashboard:", error);
    } finally {
      setLoadingDashboard(false);
    }
  };

  // Re-fetches the queue whenever the month scope changes (and on mount).
  useEffect(() => {
    fetchGroupedTimesheets();
  }, [monthKey]);

  // Kept separate from the queue fetch so one failing does not blank the other, but it
  // follows the same month scope.
  useEffect(() => {
    fetchDashboardData();
  }, [monthKey]);

  // ✅ Apply filters for deeply nested structureimport { useMemo } from "react";

  // ✅ Shared predicate: does a user pass the active filters?
  //    `applyUserFilter` is skipped when building the user dropdown, so the
  //    dropdown lists every user visible in the table (not the full user list).
  const passesFilters = (user, applyUserFilter) => {
    // 🔹 0️⃣ Hide users with no actionable weeks — every week is APPROVED
    const hasActionableWeek = user.weeklySummary?.some(
      (w) => w.weeklyStatus?.toUpperCase() !== "APPROVED",
    );
    if (!hasActionableWeek) return false;

    // 🔹 1️⃣ User Filter — show all users if "All Users" selected
    if (
      applyUserFilter &&
      userFilter &&
      userFilter !== "All Users" &&
      user.userName.trim().toLowerCase() !== userFilter.trim().toLowerCase()
    ) {
      return false;
    }

    // 🔹 2️⃣ Search Filter — search across username and nested entries
    if (searchTerm.trim()) {
      const lowerSearch = searchTerm.toLowerCase();

      const userMatch = user.userName.toLowerCase().includes(lowerSearch);

      const nestedMatch = user.weeklySummary?.some((week) =>
        week.timesheets?.some((ts) =>
          ts.entries?.some(
            (entry) =>
              entry.description?.toLowerCase().includes(lowerSearch) ||
              entry.otherDescription?.toLowerCase().includes(lowerSearch) ||
              entry.workLocation?.toLowerCase().includes(lowerSearch) ||
              entry.projectName?.toLowerCase().includes(lowerSearch) ||
              entry.taskName?.toLowerCase().includes(lowerSearch),
          ),
        ),
      );

      if (!userMatch && !nestedMatch) return false;
    }

    // 🔹 3️⃣ Date Filter — match selected date exactly
    if (selectedDate) {
      const hasDate = user.weeklySummary?.some((week) =>
        week.timesheets?.some((ts) => ts.workDate === selectedDate),
      );
      if (!hasDate) return false;
    }

    // 🔹 4️⃣ Status Filter — match weekly or timesheet statuses
    if (statusFilter !== "All") {
      const hasStatus = user.weeklySummary?.some(
        (week) =>
          week.weeklyStatus?.toLowerCase() === statusFilter.toLowerCase() ||
          week.timesheets?.some(
            (ts) =>
              ts.status?.toLowerCase() === statusFilter.toLowerCase() ||
              ts.actionStatus?.some(
                (a) => a.status?.toLowerCase() === statusFilter.toLowerCase(),
              ),
          ),
      );
      if (!hasStatus) return false;
    }

    return true; // ✅ include this user
  };

  const filteredTimesheets = useMemo(() => {
    if (!groupedTimesheets.length) return [];
    return groupedTimesheets.filter((user) => passesFilters(user, true));
  }, [statusFilter, userFilter, selectedDate, searchTerm, groupedTimesheets]);

  // ✅ User dropdown options — only users actually shown in the table below.
  const userOptions = useMemo(() => {
    const names = groupedTimesheets
      .filter((user) => passesFilters(user, false))
      .map((user) => user.userName?.trim());
    return [...new Set(names)].filter(Boolean);
  }, [statusFilter, selectedDate, searchTerm, groupedTimesheets]);

  const handleResetFilters = () => {
    setSearchTerm("");
    setSelectedDate("");
    setUserFilter("All Users");
    setStatusFilter("All");

    // Smoothly scroll down to the timesheet table after resetting filters
    if (entriesTableRef.current) {
      entriesTableRef.current.scrollIntoView({ behavior: "smooth" });
    }
  };

  // ✅ Add this function inside ManagerApprovalPage component, before return()
  const handleTableRefresh = async () => {
    // Month-aware without any argument: fetchGroupedTimesheets is re-created each
    // render, so it closes over the currently selected month/year.
    fetchGroupedTimesheets(); // refresh approval table
    fetchDashboardData(); // refresh dashboard summary
  };

  if (loading && loadingDashboard) {
    return (
      <div className="flex justify-center mt-10">
        <LoadingSpinner text="Loading Manager View..." />
      </div>
    );
  }

  const filtersActive =
    !!searchTerm || !!selectedDate || statusFilter !== "All" || userFilter !== "All Users";
  const inputCls =
    "h-9 rounded-md border border-gray-200 bg-white px-3 text-sm text-gray-800 placeholder:text-gray-400 transition focus:border-brand-primary focus:outline-none focus:ring-2 focus:ring-brand-primary/20";
  const listboxBtn =
    "relative h-9 w-full cursor-pointer rounded-md border border-gray-200 bg-white pl-3 pr-8 text-left text-sm text-gray-800 transition focus:border-brand-primary focus:outline-none focus:ring-2 focus:ring-brand-primary/20";

  return (
    <div className="space-y-4 p-4 sm:p-6">
      <TimesheetHeader
        rightSlot={
          <>
            {headerActions}
            <MonthScopeSelect
              options={monthOptions}
              value={monthKey}
              onChange={setMonthKey}
              disabled={loading}
            />
          </>
        }
      />
      <ManagerDashboard
        data={dashboardData}
        loading={loadingDashboard}
        setStatusFilter={setStatusFilter}
        handleScroll={handleScroll}
        periodLabel={
          monthKey === monthOptions[0].value ? "Last 15 days" : monthLabel
        }
      />

      <section className="rounded-lg border border-gray-200 bg-white">
        <div className="flex flex-wrap items-center gap-2 border-b border-gray-100 px-4 py-3">
          <label className="relative block w-full sm:w-72">
            <span className="sr-only">Search</span>
            <Search size={15} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400" aria-hidden="true" />
            <input
              type="search"
              placeholder="Search name, project, description…"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className={`${inputCls} w-full pl-8`}
            />
          </label>
          <input
            type="date"
            aria-label="Filter by date"
            value={selectedDate}
            onChange={(e) => setSelectedDate(e.target.value)}
            className={`${inputCls} w-40`}
          />
          <div className="w-36">
            <FilterListbox
              options={[
                { value: "All", label: "All statuses" },
                { value: "Submitted", label: "Submitted" },
                { value: "Approved", label: "Approved" },
                { value: "Rejected", label: "Rejected" },
              ]}
              value={statusFilter}
              onChange={setStatusFilter}
              buttonClassName={listboxBtn}
            />
          </div>
          <div className="w-44">
            <FilterListbox
              options={[
                { value: "All Users", label: "All employees" },
                ...userOptions.map((user) => ({ value: user, label: user })),
              ]}
              value={userFilter}
              onChange={setUserFilter}
              buttonClassName={listboxBtn}
            />
          </div>
          {filtersActive && (
            <button
              type="button"
              onClick={handleResetFilters}
              className="inline-flex h-9 items-center gap-1 rounded-md px-2 text-sm font-medium text-gray-600 hover:bg-gray-100 hover:text-gray-900"
            >
              <X size={14} aria-hidden="true" />
              Clear
            </button>
          )}
        </div>

      {/* ✅ Timesheet Table */}
      <ManagerApprovalTable
        loading={loading}
        groupedData={filteredTimesheets}
        statusFilter={statusFilter}
        ref={entriesTableRef}
        onRefresh={handleTableRefresh}
        emptyMessage={
          groupedTimesheets.length === 0
            ? `No timesheets were submitted for ${monthLabel}.`
            : `Every timesheet for ${monthLabel} has already been approved.`
        }
      />
      </section>
    </div>
  );
};

export default ManagerApprovalPage;

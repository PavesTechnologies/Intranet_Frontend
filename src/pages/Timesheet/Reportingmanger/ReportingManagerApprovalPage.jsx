import React, { useEffect, useState, useRef } from "react";
import ReportingManagerApprovalTable from "./ReportingManagerApprovalTable";
import { useMemo } from "react";
import LoadingSpinner from "../../../components/LoadingSpinner";
import { UserCheck } from "lucide-react";
import {
  ApprovalBanner,
  ApprovalFilterBar,
  QueuePanel,
  QueueStats,
} from "../components/ApprovalChrome";
import { useNavigate } from "react-router-dom";
import api from "../../../api/axiosInstance";
import { toast } from "react-toastify";
import useMonthScope from "../components/useMonthScope";
import MonthScopeSelect from "../components/MonthScopeSelect";

const ReportingManagerApprovalPage = () => {
  const navigate = useNavigate();
  const [groupedTimesheets, setGroupedTimesheets] = useState([]);
  const [loading, setLoading] = useState(true);

  // ✅ Filters
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedDate, setSelectedDate] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");
  const [userFilter, setUserFilter] = useState("All Users");

  // `loading` gates the full-page spinner and so is only for the first paint;
  // `reloading` covers month switches, which must not unmount the dropdown.
  const [reloading, setReloading] = useState(false);

  // Month scope — current or previous month. Not cleared by the Reset button.
  const {
    month,
    year,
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
    setReloading(true);
    try {
      const response = await api.get(
        `${window.__APP_CONFIG__.TIMESHEET_API_ENDPOINT
        }/api/timesheets/internal/summary/reportingManager`,
        { params: { month, year } },
      );

      const payload = response.data;
      setGroupedTimesheets(Array.isArray(payload) ? payload : []);
    } catch (error) {
      console.error("Error fetching timesheets:", error);
      const payload = error?.response?.data;
      const message =
        payload?.message ||
        payload?.error ||
        (error?.response?.status
          ? `Failed to fetch timesheets (${error.response.status})`
          : error?.message || "Failed to fetch timesheets");
      toast.error(message);
      setGroupedTimesheets([]);
    } finally {
      setLoading(false);
      setReloading(false);
    }
  };

  // Re-fetches whenever the month scope changes (and on mount).
  useEffect(() => {
    fetchGroupedTimesheets();
  }, [monthKey]);

  // ✅ Shared predicate: does a user pass the active filters?
  //    `applyUserFilter` is skipped when building the user dropdown, so the
  //    dropdown lists every user visible in the table (not the full user list).
  const passesFilters = (user, applyUserFilter) => {
    // 🔹 0️⃣ Hide users with no actionable weeks — every week is APPROVED
    const hasActionableWeek = user.weeklySummary?.some(
      (w) => w.weeklyStatus?.toUpperCase() !== "APPROVED",
    );
    if (!hasActionableWeek) return false;

    // 🔹 1️⃣ User Filter
    if (
      applyUserFilter &&
      userFilter &&
      userFilter !== "All Users" &&
      user.userName.trim().toLowerCase() !== userFilter.trim().toLowerCase()
    ) {
      return false;
    }

    // 🔹 2️⃣ Search Filter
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

    // 🔹 3️⃣ Date Filter
    if (selectedDate) {
      const hasDate = user.weeklySummary?.some((week) =>
        week.timesheets?.some((ts) => ts.workDate === selectedDate),
      );
      if (!hasDate) return false;
    }

    // 🔹 4️⃣ Status Filter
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

    return true;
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

    if (entriesTableRef.current) {
      entriesTableRef.current.scrollIntoView({ behavior: "smooth" });
    }
  };

  const handleTableRefresh = async () => {
    // Month-aware without any argument: fetchGroupedTimesheets is re-created each
    // render, so it closes over the currently selected month/year.
    fetchGroupedTimesheets();
  };

  if (loading) {
    return (
      <div className="flex justify-center mt-10">
        <LoadingSpinner text="Loading Reporting Manager View..." />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl px-6 pb-6 pt-3">
      <ApprovalBanner
        icon={UserCheck}
        eyebrow="Timesheets · Reporting manager view"
        title="Reporting Manager Approvals"
        detail={`Review internal timesheets from the people who report to you for ${monthLabel}.`}
        actions={
          <MonthScopeSelect
            options={monthOptions}
            value={monthKey}
            onChange={setMonthKey}
            disabled={reloading}
          />
        }
      />

      <QueueStats
        data={groupedTimesheets}
        periodLabel={monthLabel}
        activeStatus={statusFilter}
        onSelect={setStatusFilter}
      />

      <QueuePanel
        subtitle={`Weeks that still need a decision for ${monthLabel}.`}
        count={filteredTimesheets.length}
        filters={
          <ApprovalFilterBar
            embedded
            searchTerm={searchTerm}
            onSearch={setSearchTerm}
            selectedDate={selectedDate}
            onDate={setSelectedDate}
            statusFilter={statusFilter}
            onStatus={setStatusFilter}
            userFilter={userFilter}
            onUser={setUserFilter}
            userOptions={userOptions}
            onReset={handleResetFilters}
          />
        }
      >
        {/* Timesheet Table */}
        <ReportingManagerApprovalTable
          loading={loading || reloading}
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
      </QueuePanel>
    </div>
  );
};

export default ReportingManagerApprovalPage;

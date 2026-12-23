import React, { useEffect, useState, useRef } from "react";
// import ManagerApprovalTable from "../ManagerApproval/ManagerApprovalTable";
import FilterListbox from "../../../components/filter/FilterListbox";
// import ManagerDashboard from "../ManagerDashboard";
import AdminApprovalTable from "./AdminApprovalTable";
// import { getManagerDashboardData } from "../api";
import { useMemo } from "react";
import LoadingSpinner from "../../../components/LoadingSpinner";
import api from "../../../api/axiosInstance";
import { toast } from "react-toastify";
import { Check, Mail, Pencil, ShieldCheck, X } from "lucide-react";
import { useNavigate } from "react-router-dom";
import useMonthScope from "../components/useMonthScope";
import MonthScopeSelect from "../components/MonthScopeSelect";
import {
  ApprovalBanner,
  ApprovalFilterBar,
  QueuePanel,
  QueueStats,
} from "../components/ApprovalChrome";

// `monthScope` / `onLoadingChange` are supplied by TSAdminPannel, which renders this
// view's month control in its own toolbar (left of Reviewed Logs). The local hook is
// the fallback for any other mounting context.
const AdminApprovalPage = ({ monthScope, onLoadingChange }) => {
  const navigate = useNavigate();
  const [groupedTimesheets, setGroupedTimesheets] = useState([]);
  const [loading, setLoading] = useState(true);
  const [dashboardData, setDashboardData] = useState(null);
  const [loadingDashboard, setLoadingDashboard] = useState(true);
  const [emailData, setEmailData] = useState("");
  const [selectedEmail, setSelectedEmail] = useState("");
  const [emailOptions, setEmailOptions] = useState([]);

  // ✅ Filters
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedDate, setSelectedDate] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");
  const [userFilter, setUserFilter] = useState("All Users");
  const [isEditing, setIsEditing] = useState(false);
  const [editValue, setEditValue] = useState("");

  // `loading` gates the full-page spinner and so is only for the first paint;
  // `reloading` covers month switches, which must not unmount the dropdown.
  const [reloading, setReloading] = useState(false);

  // Month scope — current or previous month. Not cleared by the Reset button.
  const ownMonthScope = useMonthScope();
  const scope = monthScope ?? ownMonthScope;
  const { month, year, label: monthLabel, monthKey } = scope;

  const entriesTableRef = useRef(null);

  const isValidEmail = (email) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);

  const handleScroll = () => {
    entriesTableRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  // ✅ Fetch Timesheets
  const fetchGroupedTimesheets = async () => {
    setReloading(true);
    try {
      const response = await api.get(
        `${window.__APP_CONFIG__.TIMESHEET_API_ENDPOINT
        }/api/timesheets/internal/summary`,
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
      setReloading(false);
    }
  };
  // const fetchDashboardData = async () => {
  //   setLoadingDashboard(true);
  //   try {
  //     const data = await getManagerDashboardData(); // ✅ imported from api.js
  //     setDashboardData(data);
  //   } catch (error) {
  //     console.error("Error loading dashboard:", error);
  //   } finally {
  //     setLoadingDashboard(false);
  //   }
  // };

  const fetchEmailUsers = async () => {
    try {
      const res = await api.get(
        `${window.__APP_CONFIG__.TIMESHEET_API_ENDPOINT}/api/users`,
      );
      setEmailOptions(res.data);
    } catch (err) {
      // console.log("failed to fetch users email: ", err);
      toast.error(err?.response?.data || "Failed to fetch users email.");
    }
  };

  const fetchEmail = async () => {
    try {
      const res = await api.get(
        `${window.__APP_CONFIG__.TIMESHEET_API_ENDPOINT}/api/emailSettings`,
      );
      // console.log(res);
      setEmailData(res.data[0]);
    } catch (err) {
      // console.log(err);
      toast.error(err?.response?.data || "Failed to fetch email address.");
    }
  };

  useEffect(() => {
    fetchEmail();
    fetchEmailUsers();
  }, []);

  // Re-fetches whenever the month scope changes (and on mount).
  useEffect(() => {
    fetchGroupedTimesheets();
  }, [monthKey]);

  // Lets TSAdminPannel disable the month control while a refetch is in flight.
  useEffect(() => {
    onLoadingChange?.(reloading);
  }, [reloading, onLoadingChange]);

  // Switching views mid-request would otherwise leave the panel's flag stuck on.
  useEffect(() => () => onLoadingChange?.(false), [onLoadingChange]);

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

  const handleSaveEmail = async () => {
    if (!isValidEmail(editValue)) {
      toast.error("Please enter a valid email address.");
      return;
    }
    try {
      if (emailData?.id) {
        const res = await api.put(
          `${window.__APP_CONFIG__.TIMESHEET_API_ENDPOINT}/api/emailSettings/${emailData.id
          }`,
          { email: editValue },
        );
        setEmailData(res.data);
        toast.success("Email updated successfully!");
      } else {
        const res = await api.post(
          `${window.__APP_CONFIG__.TIMESHEET_API_ENDPOINT}/api/emailSettings`,
          { email: editValue },
        );
        setEmailData(res.data);
        toast.success("Email added successfully!");
      }
      setIsEditing(false);
    } catch (err) {
      toast.error("Failed to update email.");
    }
  };

  // ✅ Add this function inside ManagerApprovalPage component, before return()
  const handleTableRefresh = async () => {
    // Month-aware without any argument: fetchGroupedTimesheets is re-created each
    // render, so it closes over the currently selected month/year.
    fetchGroupedTimesheets(); // refresh approval table
    //fetchDashboardData(); // refresh dashboard summary
  };

  if (loading) {
    return (
      <div className="flex justify-center mt-10">
        <LoadingSpinner text="Loading Admin View..." />
      </div>
    );
  }

  return (
    <div className="space-y-3 px-3 pb-4 pt-3 sm:px-4">
      <ApprovalBanner
        icon={ShieldCheck}
        eyebrow="Timesheets · Admin view"
        title="Admin Approvals"
        detail={`Final approval, exports and timesheet settings for ${monthLabel}.`}
        actions={
          <MonthScopeSelect
            options={scope.options}
            value={monthKey}
            onChange={scope.setMonthKey}
            disabled={reloading}
          />
        }
      >
        {/* Finance report recipient */}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-500">
            <Mail size={13} aria-hidden="true" /> Finance report email
          </span>
          {!isEditing && emailData?.email ? (
            <button
              type="button"
              className="group inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm font-semibold text-[#0A0082] shadow-sm transition hover:border-[#0A0082]/30"
              onClick={() => {
                setEditValue(emailData?.email || "");
                setIsEditing(true);
              }}
              title="Change finance report recipient"
            >
              {emailData?.email}
              <Pencil size={13} className="opacity-60 transition group-hover:opacity-100" aria-hidden="true" />
            </button>
          ) : (
            <div className="flex items-center gap-2">
              <div className="min-w-[220px] text-slate-800">
                <FilterListbox
                  options={emailOptions.map((m) => ({ value: m.email, label: m.name }))}
                  value={selectedEmail}
                  onChange={(val) => { setSelectedEmail(val); setEditValue(val); }}
                />
              </div>
              <button
                type="button"
                onClick={handleSaveEmail}
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-600 transition hover:bg-emerald-100"
                aria-label="Save finance report email"
                title="Save"
              >
                <Check size={16} />
              </button>
              {emailData?.email && (
                <button
                  type="button"
                  onClick={() => setIsEditing(false)}
                  className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 transition hover:bg-slate-50"
                  aria-label="Cancel"
                  title="Cancel"
                >
                  <X size={16} />
                </button>
              )}
            </div>
          )}
        </div>
      </ApprovalBanner>

      <QueueStats
        data={groupedTimesheets}
        periodLabel={monthLabel}
        activeStatus={statusFilter}
        onSelect={setStatusFilter}
      />

      <QueuePanel
        subtitle={`Weeks that still need a final decision for ${monthLabel}.`}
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
        <AdminApprovalTable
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

export default AdminApprovalPage;

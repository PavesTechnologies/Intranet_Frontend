import React, { useState, useEffect, useMemo } from "react";
import { BadgeCheck, CalendarRange, Clock3, Plus, Send } from "lucide-react";
import { GoalCard, Delta, normStatus, WAITING } from "./components/TsFigures";
import {
  DEFAULT_DAY_GOAL,
  entryHours,
  fetchDayGoalHours,
  fmtDayList,
  fmtDuration,
  fmtGoal,
  isWorkDay,
  offDaySet,
  toISO,
  workingDates,
} from "./historyStats";
import { useHolidays } from "./hooks/useHolidays";
import TimesheetHeader from "./TimesheetHeader";
import { TimesheetFilters } from "./TimesheetFilters";
import { TimesheetTable } from "./TimesheetTable";
import { fetchTimesheetHistory, fetchProjectTaskInfo } from "./api";
import DashboardPage from "./DashboardPage";
import api from "../../api/axiosInstance";

const TimesheetHistoryPage = () => {
  const [entries, setEntries] = useState([]);
  const [loading, setLoading] = useState(true);

  const [searchText, setSearchText] = useState("");
  const [filterDate, setFilterDate] = useState("");
  const [filterStatus, setFilterStatus] = useState("All Status");

  const [filterStartDate, setFilterStartDate] = useState("");
  const [filterEndDate, setFilterEndDate] = useState("");

  const [currentPage, setCurrentPage] = useState(1);
  // Daily minimum from the admin's hour settings (the same value the entry form
  // enforces). 8h is only the fallback when the settings can't be read.
  const [dayGoal, setDayGoal] = useState(DEFAULT_DAY_GOAL);
  // Public holidays and leave for this month, so they don't count against the goal.
  const { holidaysMap } = useHolidays();

  useEffect(() => {
    fetchDayGoalHours()
      .then(setDayGoal)
      .catch(() => {});
  }, []);
  // Bumped by the header's "New timesheet" button; TimesheetTable opens the form.
  const [newRequest, setNewRequest] = useState(0);
  const rowsPerPage = 5;

  const [user, setUser] = useState(null);
  const [projectInfo, setProjectInfo] = useState([]);
  const [projectTaskMap, setProjectTaskMap] = useState({
    projects: {},
    tasks: {},
  });

  // Function to get the start of the week (Monday) for a given date
  const getWeekStart = (date) => {
    const d = new Date(date);
    const day = d.getDay();
    const diff = d.getDate() - day + (day === 0 ? -6 : 1); // Adjust when day is Sunday
    return new Date(d.setDate(diff));
  };

  // Function to get the end of the week (Sunday) for a given date
  const getWeekEnd = (date) => {
    const weekStart = getWeekStart(date);
    const weekEnd = new Date(weekStart);
    weekEnd.setDate(weekStart.getDate() + 6);
    return weekEnd;
  };

  // Function to format week range
  const formatWeekRange = (startDate, endDate) => {
    const start = new Date(startDate);
    const end = new Date(endDate);
    const startStr = start.toLocaleDateString("en-US", {
      day: "numeric",
      month: "short",
    });
    const endStr = end.toLocaleDateString("en-US", {
      day: "numeric",
      month: "short",
      year: "numeric",
    });
    return `${startStr} - ${endStr}`;
  };

  // Function to map API response to our expected format
  const mapApiResponseToEntries = (apiResponse, projectTaskMapping) => {
    if (!apiResponse || !apiResponse.weeklySummary) {
      return [];
    }

    return apiResponse.weeklySummary.map((week) => {
      // Safeguard for older API builds that label an un-submitted week as
      // SUBMITTED: a week whose days are all DRAFT is still a Draft.
      const days = week.timesheets || [];
      const allDaysDraft =
        days.length > 0 &&
        days.every((ts) => ts.status?.toUpperCase() === "DRAFT");

      // Map the week data to our expected format
      const weekGroup = {
        weekStart: week.startDate,
        weekEnd: week.endDate,
        weekRange: formatWeekRange(week.startDate, week.endDate),
        timesheets: days,
        totalHours: week.totalHours || 0,
        status: allDaysDraft ? "Draft" : mapWeeklyStatus(week.weeklyStatus),
        actionStatus: [], // Will be populated from individual timesheets
        weekNumber: week.weekId, // Map weekId to weekNumber
        monthName: new Date(week.startDate).toLocaleDateString("en-US", {
          month: "long",
        }),
        year: new Date(week.startDate).getFullYear(),
      };

      // Process individual timesheets and merge action status
      if (week.timesheets && week.timesheets.length > 0) {
        week.timesheets.forEach((timesheet) => {
          // Map entry field names to match expected format and add project/task names
          if (timesheet.entries) {
            timesheet.entries = timesheet.entries.map((entry) => ({
              ...entry,
              timesheetEntryId:
                entry.timesheetEntryid || entry.timesheetEntryId, // Handle both field names
              workType: entry.workLocation || entry.workType, // Map workLocation to workType
              // Add project and task names for display using the passed mapping
              projectName:
                projectTaskMapping.projects[entry.projectId] ||
                `Project-${entry.projectId}`,
              taskName:
                projectTaskMapping.tasks[entry.taskId] ||
                `Task-${entry.taskId}`,
              // Ensure isBillable is properly set
              isBillable:
                entry.isBillable !== undefined ? entry.isBillable : true,
            }));
          }
          //map holiday flag from API response
          timesheet.isHoliday = !!timesheet.isHolidayTimesheet;
          // Merge action status from individual timesheets
          if (timesheet.actionStatus) {
            weekGroup.actionStatus = [
              ...weekGroup.actionStatus,
              ...timesheet.actionStatus,
            ];
          }
        });
      }

      return weekGroup;
    });
  };

  // Function to map weekly status to our expected format (case-insensitive)
  const mapWeeklyStatus = (weeklyStatus) => {
    const status = weeklyStatus?.toUpperCase();
    switch (status) {
      case "DRAFT":
        return "Draft";
      case "SUBMITTED":
        return "Submitted";
      case "DRAFT/SUBMITTED":
        return "Submitted"; // Treat mixed status as Submitted
      case "APPROVED":
        return "Approved";
      case "REJECTED":
        return "Rejected";
      case "PARTIALLY APPROVED":
        return "Partially Approved";
      case "NO TIMESHEETS":
        return "No Timesheets";
      default:
        return "Draft";
    }
  };

  // Function to get status color for weekly status badge
  const getWeeklyStatusColor = (status) => {
    switch (status?.toLowerCase()) {
      case "draft":
      case "submitted":
        return "bg-yellow-100 text-yellow-800 border-yellow-300";
      case "approved":
      case "partially approved":
        return "bg-green-100 text-green-800 border-green-300";
      case "rejected":
        return "bg-red-100 text-red-800 border-red-300";
      case "no timesheets":
        return "bg-gray-100 text-gray-600 border-gray-200";
      default:
        return "bg-gray-100 text-gray-800 border-gray-300";
    }
  };

  // Function to fetch and store project/task information
  const fetchAndStoreProjectTaskInfo = async () => {
    try {
      const response = await api.get(
        `${window.__APP_CONFIG__.TIMESHEET_API_ENDPOINT}/api/project-info`,
      );

      const data = response.data;
      // console.log("Fetched project/task info:", data);

      // Create mapping objects for quick lookup
      const projectsMap = {};
      const tasksMap = {};

      data.forEach((project) => {
        // Map project ID to project name
        projectsMap[project.projectId] = project.project;

        // Map task IDs to task names
        if (project.tasks && project.tasks.length > 0) {
          project.tasks.forEach((task) => {
            tasksMap[task.taskId] = task.task;
          });
        }
      });

      // Store the mapping
      const mappingData = {
        projects: projectsMap,
        tasks: tasksMap,
      };

      setProjectTaskMap(mappingData);

      // Also store the original data for compatibility
      setProjectInfo(data);

      return mappingData;
    } catch (error) {
      console.error("Error fetching project/task info:", error);
      return [];
    }
  };
  // Function to calculate total hours for entries
  const calculateTotalHours = (entries) => {
    let totalMinutes = 0;
    entries.forEach((entry) => {
      const start = new Date(entry.fromTime);
      const end = new Date(entry.toTime);
      totalMinutes += (end - start) / (1000 * 60);
    });
    return (totalMinutes / 60).toFixed(2);
  };

  // Fetch user info
  // useEffect(() => {
  //   fetch(`${window.__APP_CONFIG__.TIMESHEET_API_ENDPOINT}/me`)
  //     .then((res) => {
  //       if (!res.ok) throw new Error("Failed to fetch user");
  //       return res.json();
  //     })
  //     .then((userData) => setUser({ name: userData.name, email: userData.email }))
  //     .catch((err) => console.error("Error fetching user:", err));
  // }, []);

  const projectIdToName = Object.fromEntries(
    projectInfo.map((p) => [p.projectId, p.projectName]),
  );

  useEffect(() => {
    const loadTimesheetHistory = async () => {
      try {
        setLoading(true);

        // First, fetch and store project/task information
        const projectTaskMapping = await fetchAndStoreProjectTaskInfo();
        // console.log("Project/Task mapping:", projectTaskMapping);

        // Then fetch timesheet history
        const data = await fetchTimesheetHistory(user?.user_id || 1);
        // console.log("Fetched timesheet history:", data);

        // Map API response to our expected format using the mapping data
        const weeklyEntries = mapApiResponseToEntries(data, projectTaskMapping);

        // Calculate week-to-week differences
        const entriesWithDifferences = weeklyEntries.map((week, index) => {
          const previousWeek = weeklyEntries[index + 1];
          let hoursDifference = 0;
          let differenceType = "neutral"; // "increase", "decrease", "neutral"

          if (previousWeek) {
            hoursDifference = week.totalHours - previousWeek.totalHours;
            if (hoursDifference > 0) {
              differenceType = "increase";
            } else if (hoursDifference < 0) {
              differenceType = "decrease";
            }
          }

          return {
            ...week,
            hoursDifference: Math.abs(hoursDifference),
            differenceType,
            isFirstWeek: index === 0,
            isLastWeek: index === weeklyEntries.length - 1,
          };
        });

        setEntries(entriesWithDifferences);
      } catch (err) {
        console.error("Failed to fetch timesheet history:", err);
      } finally {
        setLoading(false);
      }
    };

    loadTimesheetHistory();
  }, [user]);

  const mapWorkType = (type) => {
    switch (type) {
      case "WFO":
        return "Office";
      case "WFH":
        return "Home";
      case "HYBRID":
        return "Hybrid";
      default:
        return type;
    }
  };

  // Filter entries
  const filteredEntries = entries.filter((weekGroup) => {
    const matchesSearch = weekGroup.timesheets.map((timesheet) => {
      return timesheet?.entries.map((entry) => {
        // Use the mapped project name instead of looking up by ID
        const projectName =
          entry?.projectName || projectIdToName[entry.projectId] || "";
        return projectName.toLowerCase().includes(searchText.toLowerCase());
      });
    });

    // ✅ Include a week when at least one of its days has a logged entry
    //    whose workDate falls inside the selected [start, end] range.
    //    Compare as YYYY-MM-DD strings to avoid timezone drift.
    const toYMD = (d) => {
      if (!d) return "";
      if (typeof d === "string") return d.slice(0, 10);
      const dt = new Date(d);
      return isNaN(dt) ? "" : dt.toISOString().slice(0, 10);
    };

    const matchesDate =
      (!filterStartDate && !filterEndDate) ||
      (Array.isArray(weekGroup.timesheets) &&
        weekGroup.timesheets.some((ts) => {
          const ymd = toYMD(ts.workDate);
          if (!ymd) return false;
          if (filterStartDate && ymd < filterStartDate) return false;
          if (filterEndDate && ymd > filterEndDate) return false;
          return Array.isArray(ts.entries) && ts.entries.length > 0;
        }));

    const matchesStatus =
      filterStatus === "All Status" || weekGroup.status === filterStatus;

    return matchesSearch && matchesDate && matchesStatus;
  });

  // Pagination
  const totalPages = Math.ceil(filteredEntries.length / rowsPerPage);
  const paginatedData = filteredEntries.slice(
    (currentPage - 1) * rowsPerPage,
    currentPage * rowsPerPage,
  );

  // Figures for the cards. /history covers the current month only, so every card is
  // "this month" or "this week"; nothing here compares against data we don't have.
  // Holiday and leave rows don't count as worked hours.
  const stats = useMemo(() => {
    const dayHours = (ts) => {
      if (!isWorkDay(ts)) return 0;
      const fromEntries = (ts.entries || []).reduce((sum, e) => sum + entryHours(e), 0);
      return fromEntries || Number(ts.hoursWorked) || 0;
    };
    const today = new Date();
    const todayISO = toISO(today);
    const monday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - ((today.getDay() + 6) % 7));
    const lastMonday = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() - 7);
    const monthStart = new Date(today.getFullYear(), today.getMonth(), 1);
    const monthKey = todayISO.slice(0, 7);
    const weekStartISO = toISO(monday);
    const lastWeekISO = toISO(lastMonday);

    // Days off: the holiday/leave calendar plus any holiday or leave row already in the data.
    const offDays = offDaySet(entries, holidaysMap);
    const byDate = {};
    entries.forEach((w) =>
      (w.timesheets || []).forEach((ts) => {
        const d = String(ts.workDate || "").slice(0, 10);
        if (d) byDate[d] = ts;
      }),
    );

    const monthDays = workingDates(monthStart, today, offDays);
    const weekDays = workingDates(monday < monthStart ? monthStart : monday, today, offDays);
    const hoursOn = (d) => (byDate[d] ? dayHours(byDate[d]) : 0);

    let thisWeek = 0;
    let lastWeek = 0;
    let month = 0;
    let billable = 0;
    const days = { draft: 0, rejected: 0, waiting: 0, approved: 0 };
    const hours = { notSent: 0, waiting: 0, approved: 0 };
    Object.entries(byDate).forEach(([d, ts]) => {
      const h = dayHours(ts);
      if (!h) return;
      if (d >= weekStartISO && d <= todayISO) thisWeek += h;
      if (d >= lastWeekISO && d < weekStartISO) lastWeek += h;
      if (!d.startsWith(monthKey)) return;
      month += h;
      billable += (ts.entries || []).filter((e) => e.isBillable).reduce((sum, e) => sum + entryHours(e), 0);
      const st = normStatus(ts.status);
      if (st === "approved") {
        days.approved += 1;
        hours.approved += h;
      } else if (st === "rejected") {
        days.rejected += 1;
        hours.notSent += h;
      } else if (WAITING.includes(st)) {
        days.waiting += 1;
        hours.waiting += h;
      } else {
        days.draft += 1;
        hours.notSent += h;
      }
    });

    // Weeks the user still has to act on (only weeks that have days in them).
    const realWeeks = entries.filter((w) => (w.timesheets || []).length > 0);
    const weekCount = (st) => realWeeks.filter((w) => normStatus(w.status) === st).length;

    // Missing = working days before today with nothing logged (today is still open).
    const missingWeek = weekDays.filter((d) => d < todayISO && !hoursOn(d));
    const missingMonth = monthDays.filter((d) => d < todayISO && !hoursOn(d));

    return {
      thisWeek,
      lastWeek,
      month,
      billablePct: month ? Math.round((billable / month) * 100) : 0,
      weekGoal: weekDays.length * dayGoal,
      monthGoal: monthDays.length * dayGoal,
      weekDays: weekDays.length,
      monthDays: monthDays.length,
      monthOff: [...offDays].filter((d) => d.startsWith(monthKey) && d <= todayISO).length,
      missingWeek,
      missingMonth,
      days,
      hours,
      draftWeeks: weekCount("draft"),
      rejectedWeeks: weekCount("rejected"),
      waitingWeeks: realWeeks.filter((w) => WAITING.includes(normStatus(w.status))).length,
    };
  }, [entries, holidaysMap, dayGoal]);

  const goalLabel = fmtGoal(dayGoal);
  const toSendWeeks = stats.draftWeeks + stats.rejectedWeeks;

  const showStatus = (value) => {
    setFilterStatus((cur) => (cur === value ? "All Status" : value));
    setCurrentPage(1);
  };

  return (
    <div className="min-h-full bg-slate-50/60">
      <main className="space-y-3 p-3 sm:p-4">
        <TimesheetHeader
          rightSlot={
            <button
              type="button"
              onClick={() => setNewRequest((n) => n + 1)}
              className="inline-flex h-9 items-center gap-1.5 rounded-full bg-brand-secondary px-4 text-xs font-semibold text-white shadow-md shadow-[#B83280]/25 transition hover:bg-brand-secondary-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-[#B83280]/40"
            >
              <Plus size={14} aria-hidden="true" />
              New timesheet
            </button>
          }
        />

        {/* Figure cards with goal bars, same as the Dashboard and History */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <GoalCard
            loading={loading}
            icon={Clock3}
            tone="navy"
            label="This week"
            value={fmtDuration(stats.thisWeek)}
            delta={<Delta current={stats.thisWeek} previous={stats.lastWeek || null} />}
            pct={stats.weekGoal ? (stats.thisWeek / stats.weekGoal) * 100 : 0}
            goal={
              stats.missingWeek.length
                ? `Not logged: ${fmtDayList(stats.missingWeek)} · goal ${Math.round(stats.weekGoal * 10) / 10}h`
                : stats.weekDays
                  ? `Goal ${stats.weekGoal}h · ${goalLabel} × ${stats.weekDays} working ${stats.weekDays === 1 ? "day" : "days"}`
                  : "No working days this week"
            }
          />
          <GoalCard
            loading={loading}
            icon={CalendarRange}
            tone="pink"
            label="This month"
            value={fmtDuration(stats.month)}
            pct={stats.monthGoal ? (stats.month / stats.monthGoal) * 100 : 0}
            goal={
              stats.missingMonth.length
                ? `${stats.missingMonth.length} ${stats.missingMonth.length === 1 ? "day" : "days"} not logged · goal ${stats.monthGoal}h`
                : `Goal ${stats.monthGoal}h · ${stats.billablePct}% billable${stats.monthOff ? ` · ${stats.monthOff} off` : ""}`
            }
          />
          <GoalCard
            loading={loading}
            icon={Send}
            tone="amber"
            label="Not sent yet"
            value={fmtDuration(stats.hours.notSent)}
            pct={stats.month ? (stats.hours.notSent / stats.month) * 100 : 0}
            goal={
              toSendWeeks
                ? `${stats.days.draft} draft ${stats.days.draft === 1 ? "day" : "days"} · ${stats.days.rejected} sent back · ${toSendWeeks} ${toSendWeeks === 1 ? "week" : "weeks"} to submit`
                : "Everything logged has been sent"
            }
            onClick={stats.rejectedWeeks ? () => showStatus("Rejected") : stats.draftWeeks ? () => showStatus("Draft") : undefined}
          />
          <GoalCard
            loading={loading}
            icon={BadgeCheck}
            tone="teal"
            label="Approved"
            value={fmtDuration(stats.hours.approved)}
            pct={stats.month ? (stats.hours.approved / stats.month) * 100 : 0}
            goal={
              stats.month
                ? `${stats.days.approved} of ${stats.days.approved + stats.days.waiting + stats.days.draft + stats.days.rejected} days · ${fmtDuration(stats.hours.waiting)} waiting`
                : "Nothing logged this month"
            }
            onClick={stats.waitingWeeks ? () => showStatus("Submitted") : undefined}
          />
        </div>

        <TimesheetTable
          toolbar={
            <TimesheetFilters
              searchText={searchText}
              setSearchText={(v) => {
                setSearchText(v);
                setCurrentPage(1);
              }}
              filterStartDate={filterStartDate}
              setFilterStartDate={(v) => {
                setFilterStartDate(v);
                setCurrentPage(1);
              }}
              filterEndDate={filterEndDate}
              setFilterEndDate={setFilterEndDate}
              filterStatus={filterStatus}
              setFilterStatus={(v) => {
                setFilterStatus(v);
                setCurrentPage(1);
              }}
            />
          }
          hasFilters={
            !!searchText ||
            !!filterStartDate ||
            !!filterEndDate ||
            filterStatus !== "All Status"
          }
          newRequest={newRequest}
          loading={loading}
          data={paginatedData}
          totalPages={totalPages}
          currentPage={currentPage}
          setCurrentPage={setCurrentPage}
          mapWorkType={mapWorkType}
          projectInfo={projectInfo}
          getWeeklyStatusColor={getWeeklyStatusColor}
          refreshData={async () => {
            // Callback to refresh data after save
            setLoading(true);
            try {
              // First, fetch and store project/task information
              const projectTaskMapping = await fetchAndStoreProjectTaskInfo();

              // Then fetch timesheet history
              const response = await api.get(
                `${
                  window.__APP_CONFIG__.TIMESHEET_API_ENDPOINT
                }/api/timesheet/history`,
              );

              const data = response.data;

              // Map API response to our expected format using the mapping data
              const weeklyEntries = mapApiResponseToEntries(
                data,
                projectTaskMapping,
              );

              // Calculate week-to-week differences
              const entriesWithDifferences = weeklyEntries.map(
                (week, index) => {
                  const previousWeek = weeklyEntries[index + 1];
                  let hoursDifference = 0;
                  let differenceType = "neutral";

                  if (previousWeek) {
                    hoursDifference = week.totalHours - previousWeek.totalHours;
                    if (hoursDifference > 0) {
                      differenceType = "increase";
                    } else if (hoursDifference < 0) {
                      differenceType = "decrease";
                    }
                  }

                  return {
                    ...week,
                    hoursDifference: Math.abs(hoursDifference),
                    differenceType,
                    isFirstWeek: index === 0,
                    isLastWeek: index === weeklyEntries.length - 1,
                  };
                },
              );

              setEntries(entriesWithDifferences);
            } catch (err) {
              console.error("Failed to fetch timesheets:", err);
            } finally {
              setLoading(false);
            }
          }}
        />
      </main>
    </div>
  );
};

// Named export for fetchAndStoreProjectTaskInfo
export default TimesheetHistoryPage;

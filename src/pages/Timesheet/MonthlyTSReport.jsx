import React, { useState, useEffect, useMemo } from "react";
import FilterListbox from "../../components/filter/FilterListbox";
import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import {
  AlertTriangle,
  BarChart2,
  Briefcase,
  Calendar,
  CalendarCheck,
  ChevronDown,
  Clock,
  FileDown,
  FileText,
  FolderKanban,
  Info,
  ListChecks,
  Loader2,
  Mail,
  RefreshCw,
  TrendingUp,
} from "lucide-react";
import DayOfWeekBarChart from "./DayOfWeekBarChart";
import WeeklySummaryCard from "./WeeklySummaryCard";
import "./ReportTheme.css";
import LoadingSpinner from "../../components/LoadingSpinner.jsx";
import Breadcrumb from "../../components/Breadcrumb/Breadcrumb";
import GenericTable from "../../components/Table/table";
import api from "../../api/axiosInstance";
import { toast } from "react-toastify";
import { GoalCard } from "./components/TsFigures";
import TsStatusBadge from "./components/TsStatusBadge";
import HoursBreakdown from "./components/HoursBreakdown";
import { Col, Days, EmptyState, Hrs, PctBar, Section, Table, fmtNum, num } from "./components/ReportParts";
import {
  DEFAULT_DAY_GOAL,
  fetchDayGoalHours,
  fmtDayList,
  fmtGoal,
  fmtWeekRange,
  workingDates,
} from "./historyStats";

const TS_BASE_URL = window.__APP_CONFIG__.TIMESHEET_API_ENDPOINT;

const REPORT_NOTES = [
  ["Billable Hours", "Total hours spent on tasks classified as billable across all projects."],
  ["Standard Holiday Hours", "Mon–Fri holidays are calculated at 8 hrs per holiday."],
  ["Non-Billable Hours", "Sum of all task hours marked as non-billable across all projects + standard holiday hours."],
  ["Total Hours", "Billable Hours + Non-Billable Hours."],
  ["Billable Utilization %", "Billable Hours ÷ Total Hours × 100."],
  ["Minimum Monthly Hours", "176."],
  ["Leaves / Holidays", "Sum of approved leave days and company-declared holidays during the selected month."],
  ["Current Active Projects", "Number of projects in which the employee logged hours during the month."],
  ["Project-wise Hour Distribution", "Proportion of total hours dedicated to each project relative to all projects combined."],
  ["Daily Hours Breakdown", "How the employee distributed their work hours across each day of the week throughout the month."],
  ["Weekly Timesheet Summary", "Each week block displays hours logged, approval status, and detailed daily tasks submitted by the employee."],
  ["Draft / Submitted / Approved / Rejected", "Draft = saved but not submitted. Submitted = pending manager approval. Approved = reviewed and confirmed. Rejected = reviewed and declined; corrections required before resubmission."],
  ["Monthly Minimum Hours Requirement", "Expected monthly working hours are 176 hours (22 working days × 8 hours/day)."],
  ["Missing Timesheets", "Weeks with zero entries indicate timesheets were not filled or submitted."],
  ["Hour Accuracy", "Hours displayed are based on submitted timesheets; incomplete or delayed entries may affect totals."],
];

const SPLIT = { billable: "#3240c8", nonBillable: "#7c8cf8", leave: "#f59e0b" };

// Only finished months have a report; by default show last month.
const currentYear = new Date().getFullYear();
const currentMonth = new Date().getMonth() + 1; // 1-indexed
const defaultMonth = currentMonth > 1 ? currentMonth - 1 : 12;
const defaultYear = currentMonth > 1 ? currentYear : currentYear - 1;
const yearOptions = [currentYear, currentYear - 1];
const isoDay = (v) => String(v?.date ?? v ?? "").slice(0, 10);

const MonthlyTSReport = () => {
  const [apiData, setApiData] = useState(null);
  const [kpis, setKpis] = useState({
    monthlyTotalAdjusted: 0,
    monthlyBillableHours: 0,
    billableRatio: 0,
    nonBillableRatio: 0,
    activeProjectsCount: 0,
    leaves: { days: 0, hours: 0 },
    holidays: { days: 0 },
  });
  const [loading, setLoading] = useState(false);
  const [mailLoading, setMailLoading] = useState(false);
  const [pdfLoading, setPdfLoading] = useState(false);
  const [error, setError] = useState(null);
  const [projectInfo, setProjectInfo] = useState([]);
  // `month` (1-12) and `year` are the period on screen; the pickers change them directly.
  const [month, setMonth] = useState(defaultMonth);
  const [year, setYear] = useState(defaultYear);
  const [retryKey, setRetryKey] = useState(0);
  const [dayGoal, setDayGoal] = useState(DEFAULT_DAY_GOAL);
  const [openWeek, setOpenWeek] = useState(null);

  useEffect(() => {
    let alive = true;
    fetchDayGoalHours().then((h) => alive && setDayGoal(h));
    return () => {
      alive = false;
    };
  }, []);
  const monthOptions = [
    { name: "January", value: 1 },
    { name: "February", value: 2 },
    { name: "March", value: 3 },
    { name: "April", value: 4 },
    { name: "May", value: 5 },
    { name: "June", value: 6 },
    { name: "July", value: 7 },
    { name: "August", value: 8 },
    { name: "September", value: 9 },
    { name: "October", value: 10 },
    { name: "November", value: 11 },
    { name: "December", value: 12 },
  ];
  const filteredMonths =
    year === currentYear ? monthOptions.filter((m) => m.value < currentMonth) : monthOptions;

  useEffect(() => {
    const loadProjectInfo = async () => {
      try {
        const res = await api.get(`${TS_BASE_URL}/api/project-info`);
        setProjectInfo(res.data);
      } catch (err) {
        console.error("Failed to load project info", err);
      }
    };

    loadProjectInfo();
  }, []);

  const getProjectName = (id) => {
    const p = projectInfo.find((x) => x.projectId === id);
    return p ? p.project : `Project ${id}`;
  };

  const getTaskName = (projectId, taskId) => {
    const p = projectInfo.find((x) => x.projectId === projectId);
    if (!p) return taskId ? `Task ${taskId}` : "-";
    const t = p.tasks?.find((x) => x.taskId === taskId);
    return t ? t.task : taskId ? `Task ${taskId}` : "-";
  };

  useEffect(() => {
    // A slow answer for a month the user has already left must not overwrite the
    // month they picked, so each request checks it is still the current one.
    let cancelled = false;
    const load = async () => {
      setLoading(true);
      setError(null);
      setOpenWeek(null);
      try {
        const res = await api.get(`${TS_BASE_URL}/api/report/user_monthly`, {
          params: { month, year },
        });
        if (cancelled) return;
        setApiData(res.data);
      } catch (e) {
        if (cancelled) return;
        const body = e?.response?.data;
        // Never leave the previous month's figures on screen under the new month's name.
        setApiData(null);
        setError({
          status: e?.response?.status,
          message: typeof body === "string" ? body : body?.message || e?.message || "",
        });
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    load();
    return () => {
      cancelled = true;
    };
  }, [month, year, retryKey]);

  useEffect(() => {
    if (!apiData) return;

    const total = apiData.totalHoursWorked; // use as-is
    const billable = apiData.billableHours; // use as-is
    const nonBillable = apiData.nonBillableHours; // use as-is

    const billPct = total > 0 ? ((billable / total) * 100).toFixed(1) : "0";
    const nonPct = total > 0 ? ((nonBillable / total) * 100).toFixed(1) : "0";

    setKpis({
      monthlyTotalAdjusted: total,
      monthlyBillableHours: billable,
      monthlyNonBillableHours: nonBillable,
      billableRatio: billPct,
      nonBillableRatio: nonPct,
      activeProjectsCount: apiData.activeProjectsCount,
      totalWorkingDays: apiData.leavesAndHolidays?.totalWorkingDays,
      leaves: {
        days: apiData.leavesAndHolidays?.totalLeavesDays,
        hours: apiData.leavesAndHolidays?.totalLeavesHours,
      },
      holidays: {
        days: apiData.leavesAndHolidays?.totalHolidays,
      },
    });
  }, [apiData]);

  const allEntries = useMemo(() => {
    if (!apiData) return [];
    const rows = [];
    for (const week of apiData.weeklySummaryHistory || []) {
      for (const ts of week.timesheets || []) {
        const workDate = ts.workDate;
        if (!ts.defaultHolidayTimesheet && Array.isArray(ts.entries)) {
          for (const e of ts.entries) {
            rows.push({
              date: workDate,
              project:
                getProjectName(e.projectId) || `Project ${e.projectId ?? ""}`,
              type: e.isBillable ? "Billable" : "Non-Billable",
              hours: Number(e.hoursWorked || 0),
              description: e.description || "",
            });
          }
        }
      }
    }
    return rows;
  }, [apiData]);

  const dayOfWeekData = useMemo(() => {
    if (!apiData?.dayWiseSummary) return null;
    const map = apiData.dayWiseSummary;
    const orderedDays = [
      "monday",
      "tuesday",
      "wednesday",
      "thursday",
      "friday",
      "saturday",
      "sunday",
    ];
    return orderedDays.map((d) => ({
      day: d.charAt(0).toUpperCase() + d.slice(1),
      hours: Number(map[d] || 0),
    }));
  }, [apiData]);

  // -------------------- UPDATED PDF GENERATION (Option A) --------------------
  const handleDownloadPDF = () => {
    if (!apiData) return;

    const doc = new jsPDF("p", "mm", "a4");
    const pageWidth = doc.internal.pageSize.getWidth();

    const monthLabel = new Date(
      `${year}-${String(month).padStart(2, "0")}-01`,
    ).toLocaleDateString("en-US", { month: "long", year: "numeric" });

    const totalHours = Number(apiData.totalHoursWorked || 0);
    const billableHours = Number(apiData.billableHours || 0);
    const nonBillableHours = Number(apiData.nonBillableHours || 0);
    const activeProjects = Number(apiData.activeProjectsCount || 0);
    const leavesDays = Number(apiData.leavesAndHolidays?.totalLeavesDays || 0);
    const leavesHours = Number(
      apiData.leavesAndHolidays?.totalLeavesHours || 0,
    );
    const holidaysDays = Number(apiData.leavesAndHolidays?.totalHolidays || 0);

    const formatDate = (dateStr) => {
      if (!dateStr) return "";
      if (dateStr.length >= 10) return dateStr.slice(0, 10);
      return dateStr;
    };

    //     const resolveStatus = (week) => {
    //   return (
    //     week.statusLabel ||
    //     week.timesheetStatus ||
    //     week.approvalStatus ||
    //     week.status ||
    //     "No Timesheets"
    //   );
    // };
    const getWeeklyStatus = (week) => {
      if (week.weeklyStatus) return week.weeklyStatus;

      // fallback logic
      if (!week.timesheets || week.timesheets.length === 0)
        return "No Timesheets";

      return "SUBMITTED";
    };

    const formatDateTime = (dtStr) => {
      if (!dtStr) return "";
      if (dtStr.length >= 16) return dtStr.slice(0, 16);
      return dtStr;
    };

    const ensureSpace = (neededY, currentY) => {
      const pageHeight = doc.internal.pageSize.getHeight();
      if (currentY + neededY > pageHeight - 10) {
        doc.addPage();
        return 20;
      }
      return currentY;
    };

    // ---------------- PAGE 1: Title + Header Card ----------------
    let y = 20;

    // Title
    doc.setFont("helvetica", "bold");
    doc.setFontSize(20);
    doc.setTextColor(15, 23, 42);
    doc.text("User Monthly Report", 14, y);

    y += 10;
    doc.setFont("helvetica", "normal");
    doc.setFontSize(12);
    doc.text(`Report for ${monthLabel}`, 14, y);

    // Header card background
    y += 10; // increased spacing
    const cardX = 14;
    const cardY = y;
    const cardWidth = pageWidth - 28;
    const cardHeight = 70; // taller for proper spacing

    doc.setFillColor(228, 235, 245);
    doc.rect(cardX, cardY, cardWidth, cardHeight, "F");

    // ---------------- Card Content ----------------
    let textY = cardY + 12;

    // Employee name
    doc.setFont("helvetica", "bold");
    doc.setFontSize(14);
    doc.setTextColor(15, 23, 42);
    doc.text(apiData.employeeName || "-", cardX + 6, textY);

    // Forward spacing
    textY += 12;
    doc.setFont("helvetica", "normal");
    doc.setFontSize(11);

    // Hours
    doc.text(`Total Hours Worked: ${totalHours.toFixed(2)}`, cardX + 6, textY);
    textY += 6;
    doc.text(`Billable Hours: ${billableHours.toFixed(2)}`, cardX + 6, textY);
    textY += 6;
    doc.text(
      `Non-Billable Hours: ${nonBillableHours.toFixed(2)}`,
      cardX + 6,
      textY,
    );

    // ------------- Divider (MUST COME AFTER ACTIVE PROJECTS) -------------
    textY += 6;
    doc.text(`Active Projects: ${activeProjects}`, cardX + 6, textY);

    textY += 6;
    doc.text(
      `Total Working Days: ${apiData.leavesAndHolidays?.totalWorkingDays || 0} days`,
      cardX + 6,
      textY,
    );

    // Divider line
    const dividerY = textY + 4;
    doc.setDrawColor(180, 190, 205);
    doc.setLineWidth(0.3);
    doc.line(cardX + 6, dividerY, cardX + cardWidth - 6, dividerY);

    // ------------- Bottom section (Leaves + Holidays) -------------
    let bottomY = dividerY + 6;

    doc.text(
      `Total Leaves: ${leavesDays} days (${leavesHours} hrs)`,
      cardX + 6,
      bottomY,
    );

    bottomY += 6;

    doc.text(`Total Holidays: ${holidaysDays} days`, cardX + 6, bottomY);

    // Update global y for next sections
    y = cardY + cardHeight + 15;

    // ---------------- Daywise Summary ----------------
    y = ensureSpace(40, y);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(14);
    doc.setTextColor(15, 23, 42);
    doc.text("Daywise Summary", 14, y);

    const daySummaryRows = [];
    const orderedDays = [
      "monday",
      "tuesday",
      "wednesday",
      "thursday",
      "friday",
      "saturday",
      "sunday",
    ];
    if (apiData.dayWiseSummary) {
      orderedDays.forEach((d) => {
        const label = d.charAt(0).toUpperCase() + d.slice(1);
        const val = Number(apiData.dayWiseSummary[d] || 0);
        daySummaryRows.push([label, val.toString()]);
      });
    }

    autoTable(doc, {
      head: [["Day", "Hours"]],
      body: daySummaryRows,
      startY: y + 4,
      styles: { fontSize: 10 },
      theme: "grid",
      headStyles: {
        fillColor: [243, 244, 246],
        textColor: [15, 23, 42],
        halign: "left",
      },
    });

    y = (doc.lastAutoTable?.finalY || y + 10) + 10;

    // ---------------- Project Contributions ----------------
    y = ensureSpace(50, y);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(14);
    doc.setTextColor(15, 23, 42);
    doc.text("Project Contributions", 14, y);

    const projectRows = [];
    const projects = apiData.projectSummaries?.projects || [];
    projects.forEach((p) => {
      const name =
        getProjectName(p.projectId) ||
        (p.projectId ? `Project ${p.projectId}` : "-");
      projectRows.push([
        name,
        Number(p.totalHours || 0).toFixed(2),
        Number(p.billableHours || 0).toFixed(2),
        Number(p.nonBillableHours || 0).toFixed(2),
        `${Number(p.contribution || 0).toFixed(2)}%`,
      ]);
    });

    autoTable(doc, {
      head: [
        ["Project", "Total Hrs", "Billable", "Non-Billable", "Contribution %"],
      ],
      body: projectRows,
      startY: y + 4,
      theme: "grid",
      styles: { fontSize: 10 },
      headStyles: {
        fillColor: [243, 244, 246],
        textColor: [15, 23, 42],
        halign: "left",
      },
    });

    // ---------------- PAGE 2+: Weekly Summary ----------------
    doc.addPage();
    y = 20;

    doc.setFont("helvetica", "bold");
    doc.setFontSize(16);
    doc.setTextColor(15, 23, 42);
    doc.text("Weekly Summary", 14, y);
    y += 8;

    const weeklyHistory = [...(apiData.weeklySummaryHistory || [])];

    // latest week first (matches sample)
    weeklyHistory.sort((a, b) => {
      const da = new Date(a.startDate);
      const db = new Date(b.startDate);
      return db - da;
    });

    weeklyHistory.forEach((week) => {
      y = ensureSpace(25, y);

      const weekLabelParts = [];
      if (week.weekNumber != null) {
        weekLabelParts.push(`Week ${week.weekNumber}`);
      }
      if (week.startDate && week.endDate) {
        weekLabelParts.push(
          `(${formatDate(week.startDate)} to ${formatDate(week.endDate)})`,
        );
      }
      const hoursPart = `— ${Number(week.totalHours || 0).toFixed(2)} hrs`;
      const weekHeaderText = `${weekLabelParts.join(" ")} ${hoursPart}`;
      const statusText = `[Status: ${getWeeklyStatus(week)}]`;

      // yellow header bar
      doc.setFillColor(254, 243, 199);
      doc.setDrawColor(254, 243, 199);
      doc.rect(14, y, pageWidth - 28, 10, "F");

      doc.setFont("helvetica", "bold");
      doc.setFontSize(11);
      doc.setTextColor(15, 23, 42);
      doc.text(weekHeaderText, 18, y + 7);

      doc.setFont("helvetica", "normal");
      doc.setTextColor(37, 99, 235);
      doc.text(statusText, pageWidth - 14 - 70, y + 7);

      y += 12;

      const timesheets = week.timesheets || [];
      const hasEntries =
        timesheets.some(
          (ts) =>
            ts.defaultHolidayTimesheet ||
            (Array.isArray(ts.entries) && ts.entries.length > 0),
        ) && Number(week.totalHours || 0) > 0;

      if (!hasEntries) {
        doc.setFont("helvetica", "normal");
        doc.setFontSize(11);
        doc.setTextColor(107, 114, 128);
        y = ensureSpace(10, y);
        doc.text("No Timesheets Submitted", 18, y + 5);
        y += 12;
        return;
      }

      const weeklyRows = [];
      timesheets.forEach((ts) => {
        if (ts.defaultHolidayTimesheet) {
          weeklyRows.push([
            formatDate(ts.workDate),
            "",
            "",
            "",
            "",
            Number(ts.hoursWorked || 0).toFixed(2),
            "",
            "Auto/Holiday Entry",
          ]);
        } else if (Array.isArray(ts.entries)) {
          ts.entries.forEach((e) => {
            weeklyRows.push([
              formatDate(ts.workDate),
              getProjectName(e.projectId) ||
              (e.projectId ? `Project ${e.projectId}` : ""),
              getTaskName(e.projectId, e.taskId) ||
              (e.taskId != null ? String(e.taskId) : ""),
              formatDateTime(e.startTime || ""),
              formatDateTime(e.endTime || ""),
              Number(e.hoursWorked || 0).toFixed(2),
              e.isBillable ? "Yes" : "No",
              e.description || "",
            ]);
          });
        }
      });

      y = ensureSpace(30, y);
      autoTable(doc, {
        head: [
          [
            "Date",
            "Project",
            "Task",
            "Start",
            "End",
            "Hours",
            "Billable",
            "Description",
          ],
        ],
        body: weeklyRows,
        startY: y,
        theme: "grid",
        styles: { fontSize: 9 },
        headStyles: {
          fillColor: [243, 244, 246],
          textColor: [15, 23, 42],
          halign: "left",
        },
      });

      y = (doc.lastAutoTable?.finalY || y + 10) + 10;
    });

    // ---------------- Report Notes ----------------
    // ---------------- Dynamic Stylish Report Notes Box ----------------
    y = ensureSpace(20, y);

    const notesX = 14;
    const notesWidth = pageWidth - 28;

    doc.setFont("helvetica", "bold");
    doc.setFontSize(14);
    doc.setTextColor(15, 23, 42);

    // Title height = 12 px
    const titleHeight = 12;
    let tempY = y + titleHeight + 6;

    // Prepare notes list
    const notes = [
      "Billable Hours = Total hours spent on tasks classified as billable across all projects.",
      "Standard Holiday Hours = (Mon–Fri calculated at 8 hours per holiday).",
      "Non-Billable Hours = Sum of all task hours marked as non-billable across all projects + Standard holiday hours.",
      "Total Hours = Billable Hours + Non-Billable Hours.",
      "Billable Utilization % = Billable Hours ÷ Total Hours × 100.",
      "Minimum Monthly Hours = 176.",
      "Leaves / Holidays = Sum of approved leave days + company-declared holidays in the selected month.",
      "Current Active Projects = Number of projects where the employee logged hours during the month.",
      "Project-wise Hour Distribution = Proportion of total hours dedicated to each project relative to all projects combined.",
      "Daily Hours Breakdown = Shows how the employee distributed work hours across each day of the week throughout the month.",
      "Weekly Timesheet Summary = Displays weekly logged hours, approval status, and detailed daily tasks.",
      "Draft / Submitted / Approved / Rejected Status = Draft (saved), Submitted (pending approval), Approved (reviewed), Rejected (requires correction).",
      "Monthly Minimum Hours Requirement = Expected minimum monthly working hours: 176 hours (22 working days × 8 hours/day).",
      "Missing Timesheets = Weeks with zero entries indicate unfilled or unsubmitted timesheets.",
      "Hour Accuracy = Hours displayed are based on submitted timesheets; incomplete or delayed entries may affect totals.",
    ];

    // ---------------- Calculate total dynamic height ----------------
    doc.setFont("helvetica", "normal");
    doc.setFontSize(10);

    let totalTextHeight = 0;

    notes.forEach((line) => {
      const split = doc.splitTextToSize(line, notesWidth - 20);
      totalTextHeight += split.length * 6; // 6px per line
      totalTextHeight += 2; // padding
    });

    // Final box height
    const notesHeight = titleHeight + 10 + totalTextHeight + 10;

    // Ensure page space before drawing box
    y = ensureSpace(notesHeight + 20, y);

    // Draw background box
    doc.setFillColor(228, 235, 245);
    doc.roundedRect(notesX, y, notesWidth, notesHeight, 6, 6, "F");

    // Draw border
    doc.setDrawColor(180, 190, 205);
    doc.roundedRect(notesX, y, notesWidth, notesHeight, 6, 6, "S");

    // Title
    doc.setFont("helvetica", "bold");
    doc.setFontSize(14);
    doc.setTextColor(15, 23, 42);
    doc.text("Report Notes", notesX + 10, y + 14);

    // Render notes
    doc.setFont("helvetica", "normal");
    doc.setFontSize(10);
    doc.setTextColor(55, 65, 81);

    let lineY = y + 24;

    notes.forEach((line) => {
      const wrapped = doc.splitTextToSize(line, notesWidth - 20);
      doc.text(`• `, notesX + 10, lineY);
      doc.text(wrapped, notesX + 16, lineY);
      lineY += wrapped.length * 6 + 2;
    });

    // Footer
    doc.setFont("helvetica", "italic");
    doc.setFontSize(10);
    doc.text(
      `Report generated on ${new Date().toISOString().slice(0, 10)}.`,
      notesX + 10,
      y + notesHeight - 6,
    );

    doc.save(`User_Monthly_Report_${monthLabel.replace(" ", "_")}.pdf`);
  };

  const sendMailPDF = async () => {
    setMailLoading(true);
    try {
      const res = await api.get(`${TS_BASE_URL}/api/report/userMonthlyPdf`, {
        params: {
          month: month,
          year: year,
        },
      });
      toast.success(res?.data || "Mail sent successfully");
    } catch (err) {
      toast.error(err.response?.data || "Failed to send mail");
    } finally {
      setMailLoading(false);
    }
  };

  // ---------------------------------------------------------------- layout
  const monthName = monthOptions.find((m) => m.value === month)?.name;

  const header = (
    <div className="space-y-1.5">
      <Breadcrumb items={[{ label: "Timesheets", to: "/timesheets" }, { label: "Monthly report" }]} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-0.5">
          <h1 className="text-lg font-semibold text-[#0a174e]">Monthly report</h1>
          <p className="truncate text-sm text-slate-500">
            {apiData?.employeeName ? (
              <>
                <span className="font-medium capitalize text-slate-700">{apiData.employeeName}</span>
                {apiData.employeeId != null && <span className="text-slate-400"> · #{apiData.employeeId}</span>}
                {" · "}your hours, projects and approvals for the month.
              </>
            ) : (
              "Your hours, projects and approvals for the month."
            )}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 rounded-full border border-slate-200 bg-white py-0.5 pl-3 pr-1 shadow-sm">
            <Calendar size={14} className="text-slate-400" aria-hidden="true" />
            <div className="w-32">
              <FilterListbox
                options={filteredMonths.map((m) => ({ value: m.value, label: m.name }))}
                value={month}
                onChange={setMonth}
                buttonClassName="h-8 border-0 bg-transparent px-2 text-xs font-semibold text-[#0a174e] shadow-none"
              />
            </div>
            <div className="w-24">
              <FilterListbox
                options={yearOptions.map((y) => ({ value: y, label: String(y) }))}
                value={year}
                onChange={(y) => {
                  // The current year only lists finished months; fall back to last month.
                  if (y === currentYear && month >= currentMonth) setMonth(defaultMonth);
                  setYear(y);
                }}
                buttonClassName="h-8 border-0 bg-transparent px-2 text-xs font-semibold text-[#0a174e] shadow-none"
              />
            </div>
          </div>
          <button
            type="button"
            onClick={handleDownloadPDF}
            disabled={!apiData || pdfLoading}
            className="inline-flex h-9 items-center gap-1.5 rounded-full border border-slate-200 bg-white px-4 text-xs font-semibold text-[#0A0082] shadow-sm transition hover:border-[#0A0082]/40 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {pdfLoading ? <Loader2 size={14} className="animate-spin" aria-hidden="true" /> : <FileDown size={14} aria-hidden="true" />}
            Download PDF
          </button>
          <button
            type="button"
            onClick={sendMailPDF}
            disabled={mailLoading || !apiData}
            className="inline-flex h-9 items-center gap-1.5 rounded-full bg-brand-secondary px-4 text-xs font-semibold text-white shadow-md shadow-[#B83280]/25 transition hover:bg-brand-secondary-hover disabled:cursor-not-allowed disabled:opacity-60"
          >
            {mailLoading ? <Loader2 size={14} className="animate-spin" aria-hidden="true" /> : <Mail size={14} aria-hidden="true" />}
            {mailLoading ? "Sending…" : "Email PDF"}
          </button>
        </div>
      </div>
    </div>
  );

  const shell = (children) => (
    <div className="min-h-full space-y-3 bg-slate-50/60 p-3 sm:p-4">
      {header}
      {children}
    </div>
  );

  if (loading) return shell(<LoadingSpinner text="Loading monthly report…" />);

  if (error)
    return shell(
      <EmptyState
        icon={error.status === 400 ? CalendarCheck : AlertTriangle}
        tone={error.status === 400 ? "amber" : "rose"}
        title={
          error.status === 400
            ? `The report for ${monthName} ${year} isn't ready yet`
            : `The report for ${monthName} ${year} couldn't be loaded`
        }
        text={error.message || "Something went wrong building this month's report."}
        action={
          <button
            type="button"
            onClick={() => setRetryKey((k) => k + 1)}
            className="mt-3 inline-flex h-9 items-center gap-1.5 rounded-full bg-[#0A0082] px-4 text-xs font-semibold text-white hover:bg-[#080066]"
          >
            <RefreshCw size={14} aria-hidden="true" /> Try again
          </button>
        }
      />,
    );

  if (!apiData)
    return shell(<EmptyState icon={FileText} tone="slate" title="No report for this month" text="Pick another month above." />);

  // ---------------------------------------------------------------- figures
  const lh = apiData.leavesAndHolidays || {};
  const holidaySet = new Set((lh.holidayDates || []).map(isoDay));
  const leaveSet = new Set((lh.leaveDates || []).map(isoDay));
  const monthStart = new Date(year, month - 1, 1);
  const monthEnd = new Date(year, month, 0);
  // Weekdays that are not holidays; leave days are then taken out of what is expected.
  const workDays = workingDates(monthStart, monthEnd, holidaySet);
  const expectedDays = workDays.filter((d) => !leaveSet.has(d));
  const expectedHours = expectedDays.length * dayGoal;

  // Worked hours come from the day rows; holiday rows are the standard hours the system adds.
  const workedByDay = {};
  let holidayHours = 0;
  for (const w of apiData.weeklySummaryHistory || []) {
    for (const ts of w.timesheets || []) {
      if (ts.defaultHolidayTimesheet) holidayHours += num(ts.hoursWorked);
      else if (!ts.isLeaveTimesheet) workedByDay[isoDay(ts.workDate)] = (workedByDay[isoDay(ts.workDate)] || 0) + num(ts.hoursWorked);
    }
  }
  const workedHours = Object.values(workedByDay).reduce((s, h) => s + h, 0);
  const daysLogged = expectedDays.filter((d) => workedByDay[d] > 0);
  const missingDays = expectedDays.filter((d) => !(workedByDay[d] > 0));

  const total = num(apiData.totalHoursWorked);
  const billable = num(apiData.billableHours);
  const nonBillable = num(apiData.nonBillableHours);
  const leaveHours = num(lh.totalLeavesHours);
  const billPct = total > 0 ? (billable / total) * 100 : 0;

  const projects = (apiData.projectSummaries?.projects || [])
    .map((p) => ({ ...p, totalHours: num(p.totalHours), billableHours: num(p.billableHours), nonBillableHours: num(p.nonBillableHours) }))
    .sort((a, b) => b.totalHours - a.totalHours);
  const projectTotal = projects.reduce((s, p) => s + p.totalHours, 0);
  const top = projects[0];

  const weeks = apiData.weeklySummaryHistory || [];

  return shell(
    <>
      {/* KPI strip — same compact cards as the other Timesheet pages */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <GoalCard
          icon={Clock}
          tone="navy"
          label="Hours worked"
          value={`${fmtNum(workedHours)}h`}
          pct={expectedHours ? (workedHours / expectedHours) * 100 : 0}
          goal={`of ${fmtNum(expectedHours)}h expected · ${expectedDays.length} days × ${fmtGoal(dayGoal)}`}
        />
        <GoalCard
          icon={TrendingUp}
          tone="teal"
          label="Billable utilisation"
          value={`${fmtNum(billPct.toFixed(1))}%`}
          pct={billPct}
          goal={`${fmtNum(billable)}h billable of ${fmtNum(total)}h total`}
        />
        <GoalCard
          icon={CalendarCheck}
          tone="amber"
          label="Days logged"
          value={`${daysLogged.length} / ${expectedDays.length}`}
          pct={expectedDays.length ? (daysLogged.length / expectedDays.length) * 100 : 0}
          goal={missingDays.length ? `Missing: ${fmtDayList(missingDays)}` : "Every working day logged"}
        />
        <GoalCard
          icon={FolderKanban}
          tone="pink"
          label="Projects"
          value={fmtNum(projects.length)}
          pct={top && projectTotal ? (top.totalHours / projectTotal) * 100 : 0}
          goal={top ? `Most time: ${top.projectName} · ${fmtNum(top.totalHours)}h` : "No project hours"}
        />
      </div>

      <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
        <Section icon={BarChart2} title="Hours breakdown" note="How the month's hours split. Hover the chart for details.">
          <HoursBreakdown
            totalLabel={leaveHours > 0 ? "Incl. leave" : "Total hours"}
            items={[
              { key: "billable", label: "Billable", hours: billable, color: SPLIT.billable, hint: "Hours on tasks marked billable" },
              {
                key: "nonBillable",
                label: "Non-billable",
                hours: nonBillable,
                color: SPLIT.nonBillable,
                hint: holidayHours > 0 ? `Non-billable tasks + ${fmtNum(holidayHours)}h standard holiday hours` : "Hours on non-billable tasks",
              },
              { key: "leave", label: "Leave", hours: leaveHours, color: SPLIT.leave, hint: `${fmtNum(lh.totalLeavesDays)} approved leave ${num(lh.totalLeavesDays) === 1 ? "day" : "days"}` },
            ]}
          />
        </Section>

        <DayOfWeekBarChart entries={allEntries} dataOverride={dayOfWeekData || undefined} />
      </div>

      <Section icon={Briefcase} title="Projects" note="Hours per project. Share = project hours ÷ all project hours.">
        <Table
          empty="No project hours this month."
          head={[
            "Project",
            <Col label="Billable" unit="hours" hint="Hours on billable tasks of the project" />,
            <Col label="Non-billable" unit="hours" hint="Hours on non-billable tasks of the project" />,
            <Col label="Total" unit="hours" hint="Billable + non-billable hours" />,
            <Col label="Share" unit="% of project hours" hint="Project hours ÷ all project hours × 100" />,
          ]}
          rows={projects.map((p) => [
            <span className="font-medium text-gray-900">{p.projectName ?? "—"}</span>,
            <Hrs value={p.billableHours} />,
            <Hrs value={p.nonBillableHours} />,
            <Hrs value={p.totalHours} strong />,
            <PctBar value={projectTotal ? (p.totalHours / projectTotal) * 100 : 0} tone="pink" />,
          ])}
        />
      </Section>

      {/* Weeks: one row each, open a week to see its daily entries */}
      <Section
        icon={ListChecks}
        title="Weekly timesheets"
        note="Select a week to see its daily entries and approval status."
        aside={`${weeks.length} ${weeks.length === 1 ? "week" : "weeks"} · ${fmtNum(total)} h`}
      >
        {weeks.length === 0 ? (
          <p className="px-4 py-8 text-center text-xs text-slate-500">No timesheets were found for {monthName} {year}.</p>
        ) : (
          <div className="overflow-x-auto p-3">
            <GenericTable
              headers={[
                "Week",
                <Col label="Days logged" unit="days" hint="Days in the week with a timesheet" />,
                <Col label="Hours" unit="hours" hint="Hours logged in the week" />,
                "Status",
                "",
              ]}
              columns={["week", "days", "hours", "status", "toggle"]}
              rows={weeks.map((w, i) => {
                const open = openWeek === i;
                return {
                  week: (
                    <span className="font-semibold text-[#0a174e]">{fmtWeekRange(w.startDate, w.endDate) || `Week ${i + 1}`}</span>
                  ),
                  days: <Days value={w.timesheets?.length || 0} />,
                  hours: <Hrs value={w.totalHours} strong />,
                  status: w.weeklyStatus ? <TsStatusBadge status={w.weeklyStatus} /> : <span className="text-slate-400">No timesheets</span>,
                  toggle: (
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0A0082]" aria-expanded={open}>
                      {open ? "Hide" : "View"} entries
                      <ChevronDown size={14} className={`transition ${open ? "rotate-180" : ""}`} aria-hidden="true" />
                    </span>
                  ),
                  rowClass: `cursor-pointer ${open ? "!bg-indigo-50/60" : i % 2 ? "bg-gray-50" : "bg-white"}`,
                  onRowClick: () => setOpenWeek(open ? null : i),
                  expandedContent: open ? (
                    <div className="rounded-lg border-l-4 border-blue-900 bg-gradient-to-r from-indigo-50/70 to-white p-2">
                      <WeeklySummaryCard week={w} projectInfo={projectInfo} />
                    </div>
                  ) : null,
                };
              })}
            />
          </div>
        )}
      </Section>

      {/* How the figures are worked out — collapsed so it doesn't dominate the page */}
      <details className="group rounded-xl border border-slate-200/80 bg-white shadow-sm">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-4 py-3 text-xs font-bold uppercase tracking-wider text-[#0a174e]">
          <span className="flex items-center gap-1.5">
            <Info size={14} className="text-blue-600" aria-hidden="true" /> How these figures are calculated
          </span>
          <ChevronDown size={16} className="text-slate-400 transition group-open:rotate-180" aria-hidden="true" />
        </summary>
        <ul className="grid gap-x-6 gap-y-1.5 border-t border-slate-100 px-4 py-3 text-xs text-slate-600 md:grid-cols-2">
          {REPORT_NOTES.map(([k, v]) => (
            <li key={k}>
              <span className="font-semibold text-slate-800">{k}</span> — {v}
            </li>
          ))}
        </ul>
      </details>
    </>,
  );
};

export default MonthlyTSReport;

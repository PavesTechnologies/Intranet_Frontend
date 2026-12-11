import React, { useState, useEffect, useMemo, useRef } from "react";
import FilterListbox from "../../components/filter/FilterListbox";
import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import {
  ArrowLeft,
  CalendarDays,
  ChevronDown,
  Download,
  Hash,
  Info,
  ListChecks,
  Loader2,
  Mail,
  X,
  AlertTriangle,
} from "lucide-react";
import KPICards from "./KPICards";
import ProjectDonutChart from "./ProjectDonutChart";
import DayOfWeekBarChart from "./DayOfWeekBarChart";
import WeeklySummaryCard from "./WeeklySummaryCard";
import "./MonthlyTSReport.css";
import "./ReportTheme.css";
import LoadingSpinner from "../../components/LoadingSpinner.jsx";
import api from "../../api/axiosInstance";
import { toast } from "react-toastify";
import Button from "../../components/Button/Button.jsx";
import { useNavigate } from "react-router-dom";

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

const fmtHours = (n) =>
  Number(n || 0).toLocaleString("en-US", { maximumFractionDigits: 1 });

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
  const navigate = useNavigate();
  const [selectedMonth, setSelectedMonth] = useState(new Date().getMonth() + 1);
  const [selectedYear, setSelectedYear] = useState(new Date().getFullYear());
  const [month, setMonth] = useState(new Date().getMonth());
  const [year, setYear] = useState(new Date().getFullYear());
  const [isFilterOpen, setIsFilterOpen] = useState(false);
  const filterRef = useRef(null);

  // Close the period picker on outside click / Escape.
  useEffect(() => {
    if (!isFilterOpen) return;
    const onDown = (e) => {
      if (filterRef.current && !filterRef.current.contains(e.target)) {
        setIsFilterOpen(false);
      }
    };
    const onKey = (e) => e.key === "Escape" && setIsFilterOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [isFilterOpen]);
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
  const currentYear = new Date().getFullYear();
  // Cap the month list at the real current month (1-indexed) taken from today's date,
  // NOT from the applied `month` selection — otherwise picking an earlier month would
  // shrink the list the next time the filter is opened.
  const currentMonth = new Date().getMonth() + 1;
  const yearOptions = [currentYear, currentYear - 1];

  const filteredMonths =
    selectedYear === currentYear
      ? monthOptions.filter((m) => m.value < currentMonth)
      : monthOptions;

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

  const fetchData = async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await api.get(
        `${TS_BASE_URL}/api/report/user_monthly?month=${month}&year=${year}`,
      );
      const data = await res.data;
      setApiData(data);
    } catch (e) {
      // console.log("Error msg :", e?.response?.data);
      setError(e?.response?.data || "Failed to load");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, [month, year]);
  const handleFilterApply = () => {
    setMonth(selectedMonth);
    setYear(selectedYear);
    setIsFilterOpen(false);
    // fetchData();
  };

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

  if (loading) {
    return (
      <div className="mtr-shell">
        <div className="mtr-page">
          <div className="mtr-card">
            <LoadingSpinner text="Loading report..." />
          </div>
        </div>
      </div>
    );
  }
  if (error) {
    return (
      <div className="mtr-shell">
        <div className="mtr-page">
          <button className="mtr-back" onClick={() => navigate(-1)}>
            <ArrowLeft size={16} /> Back
          </button>
          <div className="mtr-card">
            <div className="mtr-empty">
              <span className="mtr-empty-icon !bg-red-50 !text-red-600">
                <AlertTriangle size={20} />
              </span>
              <strong>Couldn&apos;t load the monthly report</strong>
              {typeof error === "string" ? error : "Something went wrong."}
              <Button variant="primary" size="small" className="mt-2" onClick={fetchData}>
                Try again
              </Button>
            </div>
          </div>
        </div>
      </div>
    );
  }
  if (!apiData) return null;

  const employeeInitials =
    (apiData.employeeName || "")
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((w) => w.charAt(0).toUpperCase())
      .join("") || "U";

  const monthName = monthOptions.find((m) => m.value === month)?.name;
  const weeks = apiData.weeklySummaryHistory || [];

  return (
    <div className="mtr-shell">
      <div className="mtr-page">
        <button className="mtr-back" onClick={() => navigate(-1)}>
          <ArrowLeft size={16} /> Back
        </button>

        {/* ---------- Hero ---------- */}
        <header className="mtr-hero">
          <div className="mtr-hero-bg" aria-hidden="true" />
          <div className="relative flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex items-center gap-4 min-w-0">
              <div className="mtr-avatar">{employeeInitials}</div>
              <div className="min-w-0">
                <p className="mtr-eyebrow">Monthly Timesheet Report</p>
                <h1 className="mtr-hero-title">{apiData.employeeName || "—"}</h1>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <span className="mtr-chip">
                    <Hash size={12} /> Employee ID {apiData.employeeId}
                  </span>

                  <div className="relative" ref={filterRef}>
                    <button
                      type="button"
                      className="mtr-chip mtr-chip-btn"
                      onClick={() => {
                        if (!isFilterOpen) {
                          setSelectedMonth(month);
                          setSelectedYear(year);
                        }
                        setIsFilterOpen(!isFilterOpen);
                      }}
                      aria-expanded={isFilterOpen}
                      aria-haspopup="dialog"
                      title="Change period"
                    >
                      <CalendarDays size={13} className="opacity-80" />
                      {monthName} {year}
                      <ChevronDown
                        size={14}
                        className={`transition-transform ${isFilterOpen ? "rotate-180" : ""}`}
                      />
                    </button>

                    {isFilterOpen && (
                      <div className="mtr-popover" role="dialog" aria-label="Select period">
                        <div className="mb-3 flex items-center justify-between">
                          <p className="text-sm font-bold text-slate-900">Select period</p>
                          <button
                            type="button"
                            className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                            onClick={() => setIsFilterOpen(false)}
                            aria-label="Close"
                          >
                            <X size={16} />
                          </button>
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <p className="mb-1 text-xs font-semibold text-slate-500">Month</p>
                            <FilterListbox
                              options={filteredMonths.map((m) => ({ value: m.value, label: m.name }))}
                              value={selectedMonth}
                              onChange={setSelectedMonth}
                            />
                          </div>
                          <div>
                            <p className="mb-1 text-xs font-semibold text-slate-500">Year</p>
                            <FilterListbox
                              options={yearOptions.map((y) => ({ value: y, label: String(y) }))}
                              value={selectedYear}
                              onChange={setSelectedYear}
                            />
                          </div>
                        </div>
                        <div className="mt-4 flex justify-end gap-2">
                          <Button variant="outline" size="small" onClick={() => setIsFilterOpen(false)}>
                            Cancel
                          </Button>
                          <Button variant="primary" size="small" onClick={handleFilterApply}>
                            Apply
                          </Button>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap gap-2 lg:shrink-0">
              <button
                type="button"
                className="mtr-btn mtr-btn-accent"
                onClick={sendMailPDF}
                disabled={mailLoading}
              >
                {mailLoading ? <Loader2 size={16} className="animate-spin" /> : <Mail size={15} />}
                {mailLoading ? "Sending..." : "Email Report"}
              </button>
              <button
                type="button"
                className="mtr-btn mtr-btn-light"
                onClick={handleDownloadPDF}
                disabled={pdfLoading}
              >
                {pdfLoading ? <Loader2 size={16} className="animate-spin" /> : <Download size={15} />}
                {pdfLoading ? "Downloading..." : "Download PDF"}
              </button>
            </div>
          </div>
        </header>

        <KPICards kpis={kpis} projects={apiData.projectSummaries?.projects || []} />

        <div className="mtr-charts">
          <ProjectDonutChart entries={apiData.projectSummaries?.projects || []} />
          <DayOfWeekBarChart
            entries={allEntries}
            dataOverride={dayOfWeekData || undefined}
          />
        </div>

        {/* ---------- Weekly breakdown ---------- */}
        <section className="mtr-card">
          <div className="mtr-card-head">
            <div>
              <h2 className="mtr-card-title">
                <span className="mtr-card-title-icon">
                  <ListChecks />
                </span>
                Week-wise Breakdown
              </h2>
              <p className="mtr-card-sub">
                {weeks.length > 0
                  ? `${weeks.length} ${weeks.length === 1 ? "week" : "weeks"} · select a week to see daily entries and approval status.`
                  : "Select a week to see the daily entries and approval status."}
              </p>
            </div>
            <div className="mtr-total-inline">
              <div>
                <p className="mtr-total-label">Monthly total</p>
                <p className="mtr-total-value">
                  {fmtHours(kpis.monthlyTotalAdjusted)}
                  <span>hrs</span>
                </p>
              </div>
              <div className="h-8 w-px bg-[#0A0082]/10" aria-hidden="true" />
              <p className="mtr-total-sub leading-5">
                <b>{fmtHours(kpis.monthlyBillableHours)}</b> billable
                <br />
                <b>{fmtHours(kpis.monthlyNonBillableHours)}</b> non-billable
              </p>
            </div>
          </div>
          {weeks.length === 0 ? (
            <div className="mtr-empty">
              <span className="mtr-empty-icon">
                <ListChecks size={18} />
              </span>
              <strong>No timesheet data</strong>
              No timesheets were found for {monthName} {year}.
            </div>
          ) : (
            <div className="space-y-2">
              {weeks.map((week, idx) => (
                <WeeklySummaryCard key={idx} week={week} projectInfo={projectInfo} />
              ))}
            </div>
          )}
        </section>

        {/* ---------- Notes ---------- */}
        <details className="mtr-card mtr-notes">
          <summary>
            <span className="mtr-card-title">
              <span className="mtr-card-title-icon">
                <Info />
              </span>
              Report notes &amp; definitions
            </span>
            <ChevronDown size={18} className="mtr-notes-chevron" />
          </summary>
          <dl className="mt-4 border-t border-slate-100 pt-4 grid gap-x-8 gap-y-3 md:grid-cols-2 xl:grid-cols-3">
            {REPORT_NOTES.map(([term, desc]) => (
              <div key={term} className="border-l-2 border-[#0A0082]/15 pl-3">
                <dt>{term}</dt>
                <dd>{desc}</dd>
              </div>
            ))}
          </dl>
        </details>
      </div>
    </div>
  );
};

export default MonthlyTSReport;

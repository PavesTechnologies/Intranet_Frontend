import React, { useEffect, useState, useRef } from "react";
import FilterListbox from "../../components/filter/FilterListbox";
import {
  AlertTriangle,
  BarChart2,
  Briefcase,
  Calendar,
  CalendarClock,
  ChevronDown,
  Clock,
  FileDown,
  FileText,
  Info,
  Loader2,
  Mail,
  RefreshCw,
  TrendingUp,
  Users,
} from "lucide-react";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import api from "../../api/axiosInstance";
import LoadingSpinner from "../../components/LoadingSpinner";
import Breadcrumb from "../../components/Breadcrumb/Breadcrumb";
import { GoalCard } from "./components/TsFigures";
import HoursBreakdown from "./components/HoursBreakdown";
import { toast } from "react-toastify";
import { num, fmtNum, Col, Hrs, Days, Person, PctBar, Section, Table, PerPage, Pager, EmptyState } from "./components/ReportParts";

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
const currentMonth = new Date().getMonth() + 1; // 1-indexed (Jan=1, May=5)
const defaultMonth = currentMonth > 1 ? currentMonth - 1 : 12;
const defaultYear = currentMonth > 1 ? currentYear : currentYear - 1;
const yearOptions = [currentYear, currentYear - 1];

export default function ReportDashboard() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const reportRef = useRef();
  // const [currentPage, setCurrentPage] = useState(1);
  const [employeeBreakdownPage, setEmployeeBreakdownPage] = useState(1);
  const [productivityPage, setProductivityPage] = useState(1);
  const [projectBreakdownPage, setProjectBreakdownPage] = useState(1);
  const [leavePage, setLeavePage] = useState(1);
  const [employeeBreakdownPerPage, setEmployeeBreakdownPerPage] = useState(8);
  const [productivityPerPage, setProductivityBreakdownPerPage] = useState(8);
  const [projectBreakdownPerPage, setProjectBreakdownPerPage] = useState(8);
  const [leaveHoursPerPage, setLeaveHoursPerPage] = useState(8);
  const TS_BASE_URL = window.__APP_CONFIG__.TIMESHEET_API_ENDPOINT;
  const [selectedMonth, setSelectedMonth] = useState(defaultMonth);
  const [selectedYear, setSelectedYear] = useState(defaultYear);
  const [appliedMonth, setAppliedMonth] = useState(defaultMonth);
  const [appliedYear, setAppliedYear] = useState(defaultYear);
  const [selectedProjectId, setSelectedProjectId] = useState(null);
  const [projectPages, setProjectPages] = useState({});
  const [mailLoading, setMailLoading] = useState(false);
  const membersPerPage = 8;
  const [leaveError, setLeaveError] = useState(false);
  const [serverError, setServerError] = useState(false);
  const [errorText, setErrorText] = useState("");
  const [retryKey, setRetryKey] = useState(0);

  const handleProjectPageChange = (projectId, newPage) => {
    setProjectPages((prev) => ({
      ...prev,
      [projectId]: newPage,
    }));
  };

  const filteredMonths =
    selectedYear === currentYear
      ? monthOptions.filter((m) => m.value < currentMonth)
      : monthOptions;

  const itemsPerPageChangeEmployeeBreakdown = (event) => {
    const newItemsPerPage = parseInt(event.target.value, 10);
    setEmployeeBreakdownPerPage(newItemsPerPage);
    setEmployeeBreakdownPage(1);
  };
  const itemsPerPageChangeProductivity = (event) => {
    const newItemsPerPage = parseInt(event.target.value, 10);
    setProductivityBreakdownPerPage(newItemsPerPage);
    setProductivityPage(1);
  };
  const itemsPerPageChangeProjectBreakdown = (event) => {
    const newItemsPerPage = parseInt(event.target.value, 10);
    setProjectBreakdownPerPage(newItemsPerPage);
    setProjectBreakdownPage(1);
  };
  const itemsPerPageChangeLeaveHours = (event) => {
    const newItemsPerPage = parseInt(event.target.value, 10);
    setLeaveHoursPerPage(newItemsPerPage);
    setLeavePage(1);
  };

  useEffect(() => {
    // A slow answer for a month the user has already left must not overwrite the
    // month they picked, so each request checks it is still the current one.
    let cancelled = false;
    const fetchData = async () => {
      setLoading(true);
      setEmployeeBreakdownPage(1);
      setProductivityPage(1);
      setLeavePage(1);
      setProjectBreakdownPage(1);
      setSelectedProjectId(null);
      setLeaveError(false);
      setServerError(false);
      setErrorText("");
      try {
        const res = await api.get(`${TS_BASE_URL}/api/report/monthly_finance`, {
          params: { month: appliedMonth, year: appliedYear },
        });
        if (cancelled) return;
        setData(res.data);
      } catch (err) {
        if (cancelled) return;
        console.error("Error fetching data:", err);
        const body = err.response?.data;
        const message = typeof body === "string" ? body : body?.message || err.message || "";
        // Never leave the previous month's figures on screen under the new month's name.
        setData(null);
        setErrorText(message);
        if (err.response?.status === 400) setLeaveError(true);
        else setServerError(true);
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    fetchData();
    return () => {
      cancelled = true;
    };
  }, [TS_BASE_URL, appliedMonth, appliedYear, retryKey]);

  const sendMailPDF = async () => {
    setMailLoading(true);
    try {
      const res = await api.get(
        `${TS_BASE_URL}/api/finance/report/monthly_pdf`,
        {
          params: {
            month: appliedMonth,
            year: appliedYear,
          },
        },
      );
      toast.success(res?.data || "Mail sent successfully");
    } catch (err) {
      toast.error(err.response?.data || "Failed to send mail");
    } finally {
      setMailLoading(false);
    }
  };


  const handleExportPDF = () => {
    if (!data) return;

    const pdf = new jsPDF("p", "mm", "a4");
    let y = 15; // manual cursor

    const monthName = monthOptions.find((m) => m.value === data.month)?.name;

    // =======================
    // TITLE
    // =======================
    pdf.setFontSize(18);
    pdf.setFont("helvetica", "bold");
    pdf.text(`Financial Report — ${monthName} ${data.year}`, 14, y);
    y += 12;

    // =======================
    // SUMMARY
    // =======================
    pdf.setFont("helvetica", "bold");
    pdf.setTextColor(60, 60, 60); // Light black / charcoal
    pdf.setFontSize(13);
    pdf.text("Summary", 14, y);
    y += 6;

    autoTable(pdf, {
      startY: y,
      margin: { left: 14, right: 14 },
      head: [["Field", "Value"]],
      body: [
        ["Total Employees", data.totalEmployees],
        ["Total Working Days", data.totalWorkingDays],
        ["Total Holiday Dates", data.totalHolidayDates],
        ["Total Hours Worked", data.totalHoursWorked],
        ["Total Billable Hours", data.totalBillableHours],
        ["Total Non-billable Hours", data.totalNonBillableHours],
        ["Auto-generated Hours", data.autoGeneratedHours],
        ["Utilization Rate", `${data.utilizationRate}`],
      ],
      theme: "grid",
      styles: { fontSize: 10 },
      didDrawPage: (d) => (y = d.cursor.y + 12),
    });

    // =======================
    // HOURS BREAKDOWN
    // =======================
    pdf.setFont("helvetica", "bold");
    pdf.setTextColor(60, 60, 60); // Light black / charcoal
    pdf.setFontSize(13);
    pdf.text("Total Hours Breakdown", 14, y);
    y += 6;

    autoTable(pdf, {
      startY: y,
      margin: { left: 14, right: 14 },
      head: [["Type", "Hours"]],
      body: [
        ["Billable Hours", data.hoursBreakdown.billableHours],
        ["Non-billable Hours", data.hoursBreakdown.nonBillableHours],
        ["Leave Hours", data.hoursBreakdown.leaveHours],
        ["Total Hours", data.hoursBreakdown.totalHours],
      ],
      theme: "grid",
      styles: { fontSize: 10 },
      didDrawPage: (d) => (y = d.cursor.y + 12),
    });

    // =======================
    // EMPLOYEE BREAKDOWN
    // =======================
    pdf.setFont("helvetica", "bold");
    pdf.setTextColor(60, 60, 60); // Light black / charcoal
    pdf.setFontSize(13);
    pdf.text("Employee Breakdown", 14, y);
    y += 6;

    autoTable(pdf, {
      startY: y,
      margin: { left: 14, right: 14 },
      head: [
        [
          "Name",
          "Working Days",
          "Billable",
          "Non-Billable",
          "Auto",
          "Total",
          "Productivity",
        ],
      ],
      body: data.employeeBreakdown.map((e) => [
        e.name,
        e.workingDays,
        e.billableHours,
        e.nonBillableHours,
        e.autoGeneratedHours ?? 0,
        e.totalHours,
        `${e.productivity}`,
      ]),
      theme: "grid",
      styles: { fontSize: 9 },
      didDrawPage: (d) => (y = d.cursor.y + 12),
    });

    // =======================
    // PROJECT BREAKDOWN
    // =======================
    pdf.setFont("helvetica", "bold");
    pdf.setTextColor(60, 60, 60); // Light black / charcoal
    pdf.setFontSize(13);
    pdf.text("Project Breakdown", 14, y);
    y += 6;

    autoTable(pdf, {
      startY: y,
      margin: { left: 14, right: 14 },
      head: [
        ["Project", "Total Hrs", "Billable", "Non-Billable", "Team Members"],
      ],
      body: data.projectBreakdown.map((p) => [
        p.projectName,
        p.totalHours,
        p.billableHours,
        p.nonBillableHours,
        p.teamMembers,
      ]),
      theme: "grid",
      styles: { fontSize: 9 },
      didDrawPage: (d) => (y = d.cursor.y + 12),
    });

    // =======================
    // PROJECT USER BREAKDOWN
    // =======================
    // =======================
    // PROJECT MEMBERS BREAKDOWN (Correct Order)
    // =======================

    pdf.setFont("helvetica", "bold");
    pdf.setTextColor(60, 60, 60); // light black heading
    pdf.setFontSize(13);
    pdf.text("Project Members Breakdown", 14, y);
    y += 8;

    data.projectUserHoursBreakdown.forEach((proj, index) => {
      // Page break safety
      if (y > 250) {
        pdf.addPage();
        y = 15;
      }

      // ----- Project title -----
      pdf.setFont("helvetica", "normal");
      pdf.setFontSize(12);
      pdf.setTextColor(60, 60, 60); // light black
      pdf.text(`Project: ${proj.projectName}`, 14, y);
      y += 6;

      // ----- Table -----
      autoTable(pdf, {
        startY: y,
        margin: { left: 14, right: 14 },
        theme: "grid",
        styles: { fontSize: 9 },
        head: [["Member", "Billable", "Non-Billable", "Total", "Contribution"]],
        body: proj.members.map((m) => [
          m.memberName,
          m.billableHours,
          m.nonBillableHours,
          m.totalHours,
          m.contribution,
        ]),
        didDrawPage: (d) => (y = d.cursor.y + 12),
      });

      // Extra spacing between project tables
      y += 1.75;
    });

    // =======================
    // LEAVE HOURS BREAKDOWN
    // =======================
    pdf.setFont("helvetica", "bold");
    pdf.setTextColor(60, 60, 60); // Light black / charcoal
    pdf.setFontSize(13);
    pdf.text("Leave Hours Breakdown", 14, y);
    y += 6;

    autoTable(pdf, {
      startY: y,
      margin: { left: 14, right: 14 },
      head: [["Employee", "Days", "Hours", "Contribution"]],
      body: data.leaveHoursBreakdown.map((l) => [
        l.userName,
        l.noOfDays,
        l.leaveHours,
        l.contribution,
      ]),
      theme: "grid",
      styles: { fontSize: 9 },
      didDrawPage: (d) => (y = d.cursor.y + 12),
    });

    // =======================
    // NOTES
    // =======================
    if (y > 250) {
      pdf.addPage();
      y = 15;
    }

    pdf.setFont("helvetica", "bold");
    pdf.setTextColor(60, 60, 60); // Light black
    pdf.setFontSize(13);
    pdf.text("Report Notes", 14, y);
    y += 6;

    pdf.setFont("helvetica", "normal");
    pdf.setTextColor(80, 80, 80); // lighter charcoal
    pdf.setFontSize(10);

    const notes = [
      "- Billable Hours = Total hours spent on tasks classified as billable across all projects.",
      "- Standard holiday hours = (Mon-Fri calculated 8 hrs/holiday).",
      "- Non-Billable Hours = Sum of all task hours marked as non-billable across all projects + Standard holiday hours.",
      "- Total Hours = Billable Hours + Non-Billable Hours.",
      "- Billable Utilization% = Billable Hours ÷ Total Hours × 100.",
      "- Minimum Monthly Hours = 176 hours.",
      "- Productivity % = (Total Hours - Holiday Hours) / Minimum Monthly Hours * 100.",
      "- Employee Leave Hours Contribution = (leaveHours / totalLeaveHours) * 100.",
      "- Employee Project Hours Contribution = (totalHours / totalProjectHours) * 100.",
    ];

    notes.forEach((line) => {
      pdf.text(line, 14, y);
      y += 6;
    });
    pdf.save(`Finance_Report_${monthName}_${data.year}.pdf`);
  };

  // ---------------------------------------------------------------- layout
  const monthName = monthOptions.find((m) => m.value === appliedMonth)?.name;

  const header = (
    <div className="space-y-1.5">
      <Breadcrumb items={[{ label: "Timesheets", to: "/timesheets" }, { label: "Finance report" }]} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-0.5">
          <h1 className="text-lg font-semibold text-[#0a174e]">Finance report</h1>
          <p className="truncate text-sm text-slate-500">Team hours, billable utilisation and leave for the month.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 rounded-full border border-slate-200 bg-white py-0.5 pl-3 pr-1 shadow-sm">
            <Calendar size={14} className="text-slate-400" aria-hidden="true" />
            <div className="w-32">
              <FilterListbox
                options={filteredMonths.map((m) => ({ value: m.value, label: m.name }))}
                value={appliedMonth}
                onChange={(m) => {
                  setSelectedMonth(m);
                  setAppliedMonth(m);
                }}
                buttonClassName="h-8 border-0 bg-transparent px-2 text-xs font-semibold text-[#0a174e] shadow-none"
              />
            </div>
            <div className="w-24">
              <FilterListbox
                options={yearOptions.map((y) => ({ value: y, label: String(y) }))}
                value={appliedYear}
                onChange={(y) => {
                  // The current year only lists finished months; fall back to last month.
                  const month = y === currentYear && appliedMonth >= currentMonth ? defaultMonth : appliedMonth;
                  setSelectedYear(y);
                  setAppliedYear(y);
                  setSelectedMonth(month);
                  setAppliedMonth(month);
                }}
                buttonClassName="h-8 border-0 bg-transparent px-2 text-xs font-semibold text-[#0a174e] shadow-none"
              />
            </div>
          </div>
          <button
            type="button"
            onClick={handleExportPDF}
            disabled={!data}
            className="inline-flex h-9 items-center gap-1.5 rounded-full border border-slate-200 bg-white px-4 text-xs font-semibold text-[#0A0082] shadow-sm transition hover:border-[#0A0082]/40 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <FileDown size={14} aria-hidden="true" /> Export PDF
          </button>
          <button
            type="button"
            onClick={sendMailPDF}
            disabled={mailLoading || !data}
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
    <div className="min-h-full space-y-3 bg-slate-50/60 p-3 sm:p-4" ref={reportRef}>
      {header}
      {children}
    </div>
  );

  if (loading) return shell(<LoadingSpinner text="Loading finance report…" />);

  if (leaveError && !data)
    return shell(
      <EmptyState
        icon={CalendarClock}
        tone="amber"
        title={`Leave for ${monthName} ${appliedYear} is still pending review`}
        text={errorText || "The report is built once every leave request for the month has been approved or rejected."}
      />,
    );

  if (serverError && !data)
    return shell(
      <EmptyState
        icon={AlertTriangle}
        tone="rose"
        title={`The report for ${monthName} ${appliedYear} couldn't be loaded`}
        text={errorText || "The server hit an error building this month's report."}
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

  if (!data)
    return shell(<EmptyState icon={FileText} tone="slate" title="No report for this month" text="Pick another month above." />);

  const employeeBreakdown = data.employeeBreakdown || [];
  const employeeProductivity = data.employeeProductivity || [];
  const projectBreakdown = data.projectBreakdown || [];
  const leaveHoursBreakdown = data.leaveHoursBreakdown || [];

  const page = (list, pageNo, perPage) => list.slice((pageNo - 1) * perPage, pageNo * perPage);
  const pages = (list, perPage) => Math.ceil(list.length / perPage);

  const hb = data.hoursBreakdown || {};
  const billable = num(hb.billableHours ?? data.totalBillableHours);
  const nonBillable = num(hb.nonBillableHours ?? data.totalNonBillableHours);
  const leaveHours = num(hb.leaveHours);
  const totalHours = num(hb.totalHours ?? data.totalHoursWorked);
  const utilisation = num(data.utilizationRate);
  const employees = num(data.totalEmployees);
  const withHours = employeeBreakdown.filter((e) => num(e.totalHours) > 0).length;
  const onLeave = leaveHoursBreakdown.filter((l) => num(l.leaveHours) > 0).length;
  const workingDays = num(data.totalWorkingDays);
  const holidays = num(data.totalHolidayDates);
  const maxProjectHours = Math.max(1, ...projectBreakdown.map((p) => num(p.totalHours ?? p.hours)));

  const selectedProject = (data.projectUserHoursBreakdown || []).find((p) => p.projectId === selectedProjectId);

  return shell(
    <>
      {/* KPI strip — same compact cards as the other Timesheet pages */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <GoalCard
          icon={Clock}
          tone="navy"
          label="Total hours"
          value={`${fmtNum(totalHours)}h`}
          pct={totalHours ? (billable / totalHours) * 100 : 0}
          goal={`${fmtNum(billable)}h billable · ${fmtNum(nonBillable)}h non-billable`}
        />
        <GoalCard
          icon={TrendingUp}
          tone="teal"
          label="Utilisation"
          value={`${fmtNum(utilisation)}%`}
          pct={utilisation}
          goal="Billable hours ÷ total hours"
        />
        <GoalCard
          icon={Calendar}
          tone="amber"
          label="Working days"
          value={fmtNum(workingDays)}
          pct={workingDays + holidays ? (workingDays / (workingDays + holidays)) * 100 : 0}
          goal={`${holidays} ${holidays === 1 ? "holiday" : "holidays"} · ${fmtNum(leaveHours)}h leave`}
        />
        <GoalCard
          icon={Users}
          tone="pink"
          label="Employees"
          value={fmtNum(employees)}
          pct={employees ? (withHours / employees) * 100 : 0}
          goal={`${withHours} logged hours · ${onLeave} took leave`}
        />
      </div>

      {/* Where the hours went: one stacked bar instead of four big tiles */}
      <Section icon={BarChart2} title="Hours breakdown" note="How the team's hours split between billable work, non-billable work and leave. Hover the chart for details.">
        <HoursBreakdown totalLabel={leaveHours > 0 ? "Incl. leave" : "Total hours"}
          items={[
            { key: "billable", label: "Billable", hours: billable, color: SPLIT.billable, hint: "Hours on tasks marked billable" },
            { key: "nonBillable", label: "Non-billable", hours: nonBillable, color: SPLIT.nonBillable, hint: "Non-billable tasks + standard holiday hours" },
            { key: "leave", label: "Leave", hours: leaveHours, color: SPLIT.leave, hint: "Approved leave hours" },
          ]}
        />
      </Section>

      {/* Employee hours */}
      <Section
        icon={Users}
        title="Employee hours"
        note="Hours each person logged this month. Billable utilisation = billable hours ÷ total hours."
        aside={<PerPage value={employeeBreakdownPerPage} onChange={(v) => itemsPerPageChangeEmployeeBreakdown({ target: { value: v } })} count={employeeBreakdown.length} />}
      >
        <Table
          head={[
            "Employee",
            <Col label="Working days" unit="days" hint="Days the employee was expected to work this month" />,
            <Col label="Billable" unit="hours" hint="Hours on tasks marked billable" />,
            <Col label="Non-billable" unit="hours" hint="Hours on non-billable tasks + standard holiday hours" />,
            <Col label="Auto-logged" unit="hours" hint="Hours the system filled in automatically (e.g. holidays)" />,
            <Col label="Total" unit="hours" hint="Billable + non-billable hours" />,
            <Col label="Billable utilisation" unit="% of total hours" hint="Billable hours ÷ total hours × 100" />,
          ]}
          empty="No employee hours this month."
          rows={page(employeeBreakdown, employeeBreakdownPage, employeeBreakdownPerPage).map((e, i) => [
                <Person name={e.name} />,
                <Days value={e.workingDays} />,
                <Hrs value={e.billableHours} />,
                <Hrs value={e.nonBillableHours} />,
                <Hrs value={e.autoGeneratedHours} />,
                <Hrs value={e.totalHours} strong />,
                <PctBar value={e.productivity} tone="navy" detail={`${fmtNum(e.billableHours)} of ${fmtNum(e.totalHours)} h`} />,
              ])}
        />
        <Pager page={employeeBreakdownPage} total={pages(employeeBreakdown, employeeBreakdownPerPage)} setPage={setEmployeeBreakdownPage} />
      </Section>

      <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
        {/* Productivity */}
        <Section
          icon={TrendingUp}
          title="Productivity"
          note="Productivity = (total hours − holiday hours) ÷ 176 h monthly minimum."
          aside={<PerPage value={productivityPerPage} onChange={(v) => itemsPerPageChangeProductivity({ target: { value: v } })} count={employeeProductivity.length} />}
        >
          <Table
            head={[
              "Employee",
              <Col label="Working days" unit="days" hint="Days the employee was expected to work this month" />,
              <Col label="Total" unit="hours" hint="Billable + non-billable hours" />,
              <Col label="Productivity" unit="% of 176 h" hint="(Total hours − holiday hours) ÷ 176 × 100" />,
            ]}
            empty="No productivity data this month."
            rows={page(employeeProductivity, productivityPage, productivityPerPage).map((p, i) => [
                <Person name={p.employeeName} sub={p.employeeId} />,
                <Days value={p.workingDays} />,
                <Hrs value={p.totalHours} strong />,
                <PctBar value={p.productivity} tone="teal" />,
              ])}
          />
          <Pager page={productivityPage} total={pages(employeeProductivity, productivityPerPage)} setPage={setProductivityPage} />
        </Section>

        {/* Leave */}
        <Section
          icon={CalendarClock}
          title="Leave"
          note="Approved leave this month. Share = person's leave hours ÷ everyone's leave hours."
          aside={<PerPage value={leaveHoursPerPage} onChange={(v) => itemsPerPageChangeLeaveHours({ target: { value: v } })} count={leaveHoursBreakdown.length} />}
        >
          <Table
            head={[
              "Employee",
              <Col label="Leave" unit="days" hint="Approved leave days this month" />,
              <Col label="Leave" unit="hours" hint="Approved leave hours this month" />,
              <Col label="Share of team leave" unit="% of all leave hours" hint="Employee's leave hours ÷ all leave hours × 100" />,
            ]}
            empty="Nobody took leave this month."
            rows={page(leaveHoursBreakdown, leavePage, leaveHoursPerPage).map((p, i) => [
                <Person name={p.userName} sub={p.userId} />,
                <Days value={p.noOfDays} />,
                <Hrs value={p.leaveHours} strong />,
                <PctBar value={p.contribution} tone="amber" />,
              ])}
          />
          <Pager page={leavePage} total={pages(leaveHoursBreakdown, leaveHoursPerPage)} setPage={setLeavePage} />
        </Section>
      </div>

      {/* Projects: pick one to see who worked on it */}
      <Section
        icon={Briefcase}
        title="Projects"
        note="Total hours logged on each project. Select one to see its members."
        aside={<PerPage value={projectBreakdownPerPage} onChange={(v) => itemsPerPageChangeProjectBreakdown({ target: { value: v } })} count={projectBreakdown.length} />}
      >
        {projectBreakdown.length === 0 ? (
          <p className="px-4 py-8 text-center text-xs text-slate-500">No project hours this month.</p>
        ) : (
          <div className="grid grid-cols-1 gap-2 p-3 sm:grid-cols-2 xl:grid-cols-4">
            {page(projectBreakdown, projectBreakdownPage, projectBreakdownPerPage).map((p, i) => {
              const hours = num(p.totalHours ?? p.hours);
              const on = selectedProjectId === p.projectId;
              return (
                <button
                  key={p.projectId ?? i}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setSelectedProjectId((prev) => (prev === p.projectId ? null : p.projectId))}
                  className={`rounded-xl border px-3 py-2.5 text-left transition focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0A0082]/30 ${
                    on ? "border-[#0A0082]/40 bg-indigo-50/60 shadow-sm" : "border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/60"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-xs font-semibold text-[#0a174e]" title={p.projectName ?? p.name}>{p.projectName ?? p.name}</span>
                    <span className="shrink-0 font-heading text-[13px] font-semibold tabular-nums text-blue-700">{fmtNum(hours)}h</span>
                  </div>
                  <div className="mt-2 h-1 overflow-hidden rounded-full bg-slate-100" aria-hidden="true">
                    <div className="h-full rounded-full bg-gradient-to-r from-[#0A0082] to-[#4f63c9]" style={{ width: `${(hours / maxProjectHours) * 100}%` }} />
                  </div>
                  <p className="mt-1.5 text-[11px] text-slate-500">
                    {p.teamMembers ?? "—"} {p.teamMembers === 1 ? "member" : "members"}
                    {on ? " · showing below" : ""}
                  </p>
                </button>
              );
            })}
          </div>
        )}
        <Pager page={projectBreakdownPage} total={pages(projectBreakdown, projectBreakdownPerPage)} setPage={setProjectBreakdownPage} />

        {/* Members of the selected project */}
        <div className="border-t border-gray-100">
          {!selectedProject ? (
            <p className="px-4 py-4 text-center text-xs text-slate-500">Select a project to see each member's hours.</p>
          ) : (
            (() => {
              const members = selectedProject.members || [];
              const current = projectPages[selectedProject.projectId] || 1;
              const totalMemberPages = Math.ceil(members.length / membersPerPage);
              const top = Math.max(0, ...members.map((m) => num(m.contribution)));
              const topNames = top > 0 ? members.filter((m) => num(m.contribution) === top).map((m) => m.memberName) : [];
              return (
                <div className="bg-gradient-to-b from-indigo-50/50 to-white px-3 pb-3 pt-3">
                  <div className="mb-2 flex flex-wrap items-center gap-x-4 gap-y-1 px-1 text-xs">
                    <span className="font-semibold text-[#0a174e]">{selectedProject.projectName}</span>
                    <span className="text-slate-500">
                      Owner <span className="font-medium text-slate-700">{selectedProject.ownerName ?? "—"}</span>
                    </span>
                    <span className="text-slate-500">
                      Top contributor{topNames.length > 1 ? "s" : ""}{" "}
                      <span className="font-medium text-slate-700">{topNames.length ? topNames.join(", ") : "—"}</span>
                    </span>
                  </div>
                  <div>
                    <Table
                      head={[
                        "Member",
                        <Col label="Billable" unit="hours" hint="Member's billable hours on this project" />,
                        <Col label="Non-billable" unit="hours" hint="Member's non-billable hours on this project" />,
                        <Col label="Total" unit="hours" hint="Member's total hours on this project" />,
                        <Col label="Contribution" unit="% of project hours" hint="Member's hours ÷ project's total hours × 100" />,
                      ]}
                      empty="No member hours for this project."
                      rows={members.slice((current - 1) * membersPerPage, current * membersPerPage).map((m) => [
                <Person name={m.memberName} sub={m.memberId} />,
                <Hrs value={m.billableHours} />,
                <Hrs value={m.nonBillableHours} />,
                <Hrs value={m.totalHours} strong />,
                <PctBar value={m.contribution} tone="pink" />,
              ])}
                    />
                  </div>
                  <Pager
                    page={current}
                    total={totalMemberPages}
                    setPage={(fn) => handleProjectPageChange(selectedProject.projectId, typeof fn === "function" ? fn(current) : fn)}
                  />
                </div>
              );
            })()
          )}
        </div>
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
          {NOTES.map(([k, v]) => (
            <li key={k}>
              <span className="font-semibold text-slate-800">{k}</span> = {v}
            </li>
          ))}
        </ul>
      </details>
    </>,
  );
}

// ------------------------------------------------------------------ pieces

const SPLIT = { billable: "#3240c8", nonBillable: "#7c8cf8", leave: "#f59e0b" };

const NOTES = [
  ["Billable hours", "hours on tasks marked billable, across all projects"],
  ["Non-billable hours", "hours on non-billable tasks + standard holiday hours (Mon–Fri, 8h per holiday)"],
  ["Total hours", "billable + non-billable"],
  ["Billable utilisation", "billable hours ÷ total hours × 100"],
  ["Minimum monthly hours", "176"],
  ["Productivity", "(total hours − holiday hours) ÷ minimum monthly hours × 100"],
  ["Share of leave", "employee's leave hours ÷ all leave hours × 100"],
  ["Project contribution", "member's hours ÷ project's total hours × 100"],
];

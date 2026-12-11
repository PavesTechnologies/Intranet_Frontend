import React, {
  useState,
  useMemo,
  useCallback,
  useReducer,
  useRef,
  useEffect,
} from "react";
import api from "../../api/axiosInstance";
import FilterListbox from "../../components/filter/FilterListbox";
import {
  Chart as ChartJS,
  ArcElement,
  Tooltip,
  Legend,
  CategoryScale,
  LinearScale,
  BarElement,
  Title,
  PointElement,
  LineElement,
} from "chart.js";
import { Bar, Doughnut } from "react-chartjs-2";
import LoadingSpinner from "../../components/LoadingSpinner";
import Button from "../../components/Button/Button.jsx";
import { toast } from "react-toastify";
import { useNavigate } from "react-router-dom";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BarChart3,
  CalendarDays,
  ChevronDown,
  Clock3,
  Download,
  FolderKanban,
  Gauge,
  Hourglass,
  Info,
  Lightbulb,
  Loader2,
  Mail,
  Percent,
  PieChart,
  RefreshCw,
  Scale,
  TrendingDown,
  TrendingUp,
  Users,
  X,
} from "lucide-react";
import "./ReportTheme.css";
import { useAuth } from "../../contexts/AuthContext.jsx";
import Breadcrumb from "../../components/Breadcrumb/Breadcrumb";
import GenericTable from "../../components/Table/table";
import { GoalCard } from "./components/TsFigures";
import HoursBreakdown from "./components/HoursBreakdown";
import { Col, EmptyState, Hrs, PctBar, Person, Section, Table, fmtNum, num } from "./components/ReportParts";
import { fmtWeekRange } from "./historyStats";

// Only finished months have a report; by default show last month.
const currentYear = new Date().getFullYear();
const currentMonth = new Date().getMonth() + 1; // 1-indexed
const defaultMonth = currentMonth > 1 ? currentMonth - 1 : 12;
const defaultYear = currentMonth > 1 ? currentYear : currentYear - 1;

ChartJS.register(
  ArcElement,
  Tooltip,
  Legend,
  CategoryScale,
  LinearScale,
  BarElement,
  PointElement,
  LineElement,
  Title,
);

// Paves palette: navy + magenta lead, then restrained supporting tones.
const EMPLOYEE_PALETTE = [
  "#0A0082",
  "#4f63c9",
  "#B83280",
  "#0f766e",
  "#b45309",
  "#6d28d9",
  "#8b9bd6",
  "#64748b",
  "#be7aa3",
  "#5eaaa0",
  "#d4a35c",
  "#a3a8c9",
];

// reducer + initialState for modal / selected employee state
const initialState = {
  selectedEmployee: null,
  userListModal: { isOpen: false, title: "", users: [] },
  pendingTimesheets: [], // Will be populated from API
};
function reducer(state, action) {
  switch (action.type) {
    case "OPEN_EMPLOYEE":
      return { ...state, selectedEmployee: action.payload };
    case "CLOSE_EMPLOYEE":
      return { ...state, selectedEmployee: null };
    case "OPEN_USERLIST":
      return {
        ...state,
        userListModal: {
          isOpen: true,
          title: action.title,
          users: action.users,
        },
      };
    case "CLOSE_USERLIST":
      return {
        ...state,
        userListModal: { isOpen: false, title: "", users: [] },
      };
    case "SET_PENDING":
      return { ...state, pendingTimesheets: action.payload };
    case "REMOVE_PENDING":
      return {
        ...state,
        pendingTimesheets: state.pendingTimesheets.filter(
          (p) => p.name !== action.name,
        ),
      };
    default:
      return state;
  }
}

// Helper for project colors
const projectColors = [
  "#0A0082",
  "#4f63c9",
  "#B83280",
  "#0f766e",
  "#b45309",
  "#6d28d9",
  "#8b9bd6",
  "#64748b",
];
const getProjectColor = (index) => projectColors[index % projectColors.length];
const TS_BASE_URL = window.__APP_CONFIG__.TIMESHEET_API_ENDPOINT;

const MANAGER_REPORT_NOTES = [
  ["Billable Hours", "Total hours spent by team members on tasks classified as billable across all assigned projects."],
  ["Non-Billable Hours", "Total hours logged on tasks marked as non-billable across all projects."],
  ["Total Hours", "Sum of Billable Hours + Non-Billable Hours."],
  ["Billable Utilization (%)", "(Billable Hours ÷ Total Hours) × 100."],
  ["Minimum Monthly Hours Requirement", "176 hours per employee (22 working days × 8 hours/day)."],
  ["Active Projects", "Count of all projects that had at least one time entry in the selected month."],
  ["Project Allocation Hours", "Total number of hours contributed to each project by all assigned team members."],
  ["Daily Contribution", "Distribution of total hours logged by the team for each day of the selected month."],
  ["Billable vs Non-Billable (Overall)", "Normalized ratio showing how the team's total hours split across billable and non-billable work."],
  ["Underutilized Employees", "Team members whose logged hours are below the expected minimum monthly threshold."],
  ["Overworked Employees", "Team members whose hours exceed acceptable capacity (e.g., > 176 hours/month)."],
  ["Pending Timesheets", "Number of employees who have not submitted timesheets for last 15 days within the selected month."],
  ["Billing Data Accuracy", "Hours in this report are based on submitted timesheets only."],
  ["Average Billable Percentage", "Average of the billable percentage values of all projects for the selected month."],
];

const ManagerMonthlyReport = () => {
  // --- STATE FOR API DATA ---
  const [apiData, setApiData] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(null);
  const [projectInfo, setProjectInfo] = useState([]);
  // The pickers change the period directly; `appliedMonth` is 1-12.
  const [appliedMonth, setAppliedMonth] = useState(defaultMonth);
  const [appliedYear, setAppliedYear] = useState(defaultYear);
  const [retryKey, setRetryKey] = useState(0);
  const [mailLoading, setMailLoading] = useState(false);
  const navigate = useNavigate();
  const { user } = useAuth();

  const canViewFinance = user?.permissions?.includes("VIEW_FINANCE_REPORT");

  useEffect(() => {
    api.get(`${TS_BASE_URL}/api/project-info/all`).then((res) => {
      setProjectInfo(res.data);
    });
  }, []);

  const getProjectName = (pid) => {
    const p = projectInfo.find((x) => x.projectId == pid);
    return p?.project || `Project ID: ${pid}`;
  };

  const getTaskName = (tid) => {
    for (const p of projectInfo) {
      const t = p.tasks.find((x) => x.taskId == tid);
      if (t) return t.task;
    }
    return `Task ID: ${tid}`;
  };

  // --- DATA FETCHING ---
  useEffect(() => {
    // A slow answer for a month the user has already left must not overwrite the
    // month they picked, so each request checks it is still the current one.
    let cancelled = false;
    const fetchData = async () => {
      setIsLoading(true);
      setError(null);
      try {
        const response = await api.get(`${TS_BASE_URL}/api/report/managerMonthly`, {
          params: { month: appliedMonth, year: appliedYear },
        });
        if (cancelled) return;
        setApiData(response.data);
      } catch (err) {
        if (cancelled) return;
        const body = err?.response?.data;
        // Never leave the previous month's figures on screen under the new month's name.
        setApiData(null);
        setError({
          status: err?.response?.status,
          message: typeof body === "string" ? body : body?.message || err?.message || "",
        });
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    };
    fetchData();
    return () => {
      cancelled = true;
    };
  }, [appliedMonth, appliedYear, retryKey]);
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
  // Cap the month list at the real current month (1-indexed) taken from today's date,
  // NOT from the applied `appliedMonth` selection — otherwise picking an earlier month
  // would shrink the list the next time the filter is opened.
  const yearOptions = [currentYear, currentYear - 1];

  const totalBillable = apiData?.billableHours ?? 0;
  const totalNonBillable = apiData?.nonBillableHours ?? 0;

  const filteredMonths =
    appliedYear === currentYear
      ? monthOptions.filter((m) => m.value < currentMonth)
      : monthOptions;

  const underutilized = useMemo(() => {
    if (!apiData) return [];
    return (apiData.underutilizedInsight?.underutilized || []).map((u) => ({
      name: u.userName,
      hours: u.totalHours, // API doesn't provide hours in this insight
      rank: u.rank,
      expectedHours: apiData.expectedHours, // API doesn't provide productivity
    }));
  }, [apiData]);

  const overworked = useMemo(() => {
    if (!apiData) return [];
    return (apiData.overworkedInsight?.overworked || []).map((u) => ({
      name: u.userName,
      hours: u.totalHours, // API doesn't provide hours in this insight
      expectedHours: apiData.expectedHours, // API doesn't provide productivity
    }));
  }, [apiData]);

  const totalMonthlyHours = apiData?.totalHours ?? 0;

  const topPerformer = useMemo(() => {
    // API data doesn't provide a per-user summary to calculate this.
    // If apiData.userEntriesSummary were populated, we could sort it.
    if (apiData?.userEntriesSummary && apiData.userEntriesSummary.length > 0) {
      const arr = [...apiData.userEntriesSummary];
      arr.sort((a, b) => (b.totalHours || 0) - (a.totalHours || 0));
      return arr[0] || { name: "—", totalHours: 0 };
    }
    return { name: "N/A", totalHours: 0 };
  }, [apiData]);

  const billableMembers = useMemo(
    () => apiData?.billableContribution?.members || [],
    [apiData],
  );

  const nonBillableMembers = useMemo(
    () => apiData?.nonBillableContribution?.members || [],
    [apiData],
  );

  const employeeMonthlyData = useMemo(
    () => apiData?.userEntriesSummary || [],
    [apiData],
  );

  // reducer state for modals / selected employee
  const [state, dispatch] = useReducer(reducer, initialState);
  const { selectedEmployee, userListModal } = state;

  // Effect to populate pending timesheets in the reducer once API data is available
  useEffect(() => {
    if (apiData) {
      const pending = (apiData.missingTimesheets || []).map((u) => ({
        name: u.fullName,
        reason: "Missing timesheet",
      }));
      dispatch({ type: "SET_PENDING", payload: pending });
    }
  }, [apiData]);

  const sendMailPDF = async () => {
    setMailLoading(true);
    try {
      const res = await api.get(
        `${TS_BASE_URL}/api/report/managerMonthlyPdf`,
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
  const generateManagerPDF = async (apiData) => {
    const { jsPDF } = await import("jspdf");
    const autoTable = (await import("jspdf-autotable")).default;

    // ----------------------
    // Visual constants (tweak these for a pixel-perfect match)
    // If you want me to sample exact values, upload the exact page image to sample.
    // ----------------------
    const COLORS = {
      sectionTitle: [14, 56, 133], // blue for section headings (adjust RGB as needed)
      tableHeaderBg: [225, 225, 225], // header background (light gray)
      alternateRowBg: [245, 245, 245], // zebra row color
      notesBoxFill: [235, 245, 255], // light-blue for the notes box
      text: [20, 20, 20], // default text color
      mutedText: [100, 100, 100], // muted / smaller text
    };
    const PAGE = {
      width: 210, // A4 width mm
      height: 297, // A4 height mm
      margin: 14, // default margin in mm - tweak if you want exact match
      bottomLimit: 280, // bottom threshold for adding pages (safe)
    };

    // ----------------------
    // doc setup
    // ----------------------
    const doc = new jsPDF("p", "mm", "a4");
    doc.setProperties({ title: "Manager Monthly Report" });

    // internal cursor (y position)
    let cursorY = 14;

    // helpers
    const ensureSpace = (needed = 30) => {
      if (cursorY + needed > PAGE.bottomLimit) {
        doc.addPage();
        cursorY = 20;
      }
    };

    const addTitle = (text) => {
      doc.setFontSize(18);
      doc.setTextColor(...COLORS.sectionTitle);
      doc.text(text, PAGE.margin, cursorY);
      cursorY += 10;
    };

    const addSubTitle = (text) => {
      doc.setFontSize(13);
      doc.setTextColor(...COLORS.sectionTitle);
      doc.text(text, PAGE.margin, cursorY);
      cursorY += 8;
    };

    const addMutedText = (text) => {
      doc.setFontSize(10);
      doc.setTextColor(...COLORS.mutedText);
      doc.text(text, PAGE.margin, cursorY);
      cursorY += 6;
    };

    // shared table defaults for consistent look
    const tableDefaults = {
      theme: "grid",
      styles: {
        fontSize: 10,
        cellPadding: 3,
        textColor: COLORS.text,
        lineWidth: 0.1,
      },
      headStyles: {
        fillColor: COLORS.tableHeaderBg,
        textColor: [0, 0, 0],
        fontStyle: "bold",
      },
      alternateRowStyles: {
        fillColor: COLORS.alternateRowBg,
      },
      margin: { left: PAGE.margin, right: PAGE.margin },
    };

    // ----------------------
    // Header area
    // ----------------------
    addTitle("Manager Monthly Report");

    doc.setFontSize(11);
    doc.setTextColor(...COLORS.mutedText);
    doc.text(
      `${apiData.monthName || ""} ${apiData.year || ""}`,
      PAGE.margin,
      cursorY,
    );
    cursorY += 6;
    doc.setFontSize(11);
    doc.setTextColor(...COLORS.text);
    doc.text(`Manager: ${apiData.managerName || "—"}`, PAGE.margin, cursorY);
    cursorY += 10;

    // ----------------------
    // Summary (boxed table style like reference)
    // ----------------------
    addSubTitle("Summary");

    autoTable(doc, {
      ...tableDefaults,
      startY: cursorY,
      head: [["Metric", "Value"]],
      body: [
        [
          "Month / Year",
          `${apiData.month || apiData.monthName || ""} / ${apiData.year || ""}`,
        ],
        ["Total Hours", (apiData.totalHours ?? 0).toFixed(2)],
        ["Billable Hours", (apiData.billableHours ?? 0).toFixed(2)],
        ["Non-Billable Hours", (apiData.nonBillableHours ?? 0).toFixed(2)],
        ["Auto-Generated Hours", (apiData.autoGeneratedHours ?? 0).toFixed(2)],
        ["Billable %", `${apiData.billablePercentage ?? 0}`],
        [
          "Pending Timesheets",
          apiData.pending ?? apiData.pendingUsers?.length ?? 0,
        ],
      ],
      styles: { halign: "left", valign: "middle" },
      columnStyles: { 0: { cellWidth: 80 }, 1: { cellWidth: 80 } },
    });

    cursorY =
      doc.lastAutoTable && doc.lastAutoTable.finalY
        ? doc.lastAutoTable.finalY + 12
        : cursorY + 12;

    // ----------------------
    // Missing Timesheets (always shown — if empty show 'All users submitted...' like reference)
    // ----------------------
    addSubTitle("Missing Timesheets (Last 15 Days)");

    const missing = apiData.missingTimesheets || [];

    if (missing.length === 0) {
      doc.setFontSize(10);
      doc.setTextColor(...COLORS.mutedText);
      doc.text("None", PAGE.margin, cursorY); // << clean text
      cursorY += 10;
    } else {
      autoTable(doc, {
        ...tableDefaults,
        startY: cursorY,
        head: [["User", "User ID", "Pending Weeks"]],
        body: missing.map((m) => [
          m.userName || "-",
          m.userId ?? "-",
          m.pendingWeeks ?? "-",
        ]),
      });
      cursorY = doc.lastAutoTable.finalY + 12;
    }
    // ----------------------
    // Weekly Summary (Day-wise)
    // ----------------------
    addSubTitle("Weekly Summary (Day-wise)");

    autoTable(doc, {
      ...tableDefaults,
      startY: cursorY,
      head: [["Day", "Total Hours"]],
      body: Object.entries(apiData.weeklySummary || {}).map(([d, h]) => [
        d,
        typeof h === "number" ? h.toFixed(2) : h,
      ]),
      styles: { fontSize: 10 },
    });

    cursorY = doc.lastAutoTable.finalY + 12;

    // ----------------------
    // Pending Users (table)
    // ----------------------
    addSubTitle("Pending Users");

    if (!apiData.pendingUsers || apiData.pendingUsers.length === 0) {
      doc.setFontSize(10);
      doc.setTextColor(...COLORS.mutedText);
      doc.text("None", PAGE.margin, cursorY);
      cursorY += 10;
    } else {
      autoTable(doc, {
        ...tableDefaults,
        startY: cursorY,
        head: [["User", "User ID", "Pending Weeks"]],
        body: apiData.pendingUsers.map((u) => [
          u.userName,
          u.userId ?? "-",
          u.pendingWeeks ?? "-",
        ]),
      });
      cursorY = doc.lastAutoTable.finalY + 12;
    }

    // ----------------------
    // Project Breakdown (summary table)
    // ----------------------
    addSubTitle("Project Breakdown");

    autoTable(doc, {
      ...tableDefaults,
      startY: cursorY,
      head: [
        ["Project", "Total Hours", "Billable", "Non-Billable", "Billable %"],
      ],
      body: (apiData.projectBreakdown || []).map((p) => [
        p.projectName || `Project ${p.projectId || "-"}`,
        (p.totalHours ?? 0).toFixed(2),
        (p.billableHours ?? 0).toFixed(2),
        (p.nonBillableHours ?? 0).toFixed(2),
        (p.billablePercentage ?? 0).toFixed(2),
      ]),
      styles: { fontSize: 10 },
    });

    cursorY = doc.lastAutoTable.finalY + 12;

    // ----------------------
    // Project Breakdown (per-project details with member contributions)
    // ----------------------
    // Add a heading similar to the PDF that says: Project Breakdown (With Member Contributions)
    addSubTitle("Project Breakdown (With Member Contributions)");

    (apiData.projectBreakdown || []).forEach((proj, pIdx) => {
      ensureSpace(40);

      // Project title
      doc.setFontSize(13);
      doc.setTextColor(...COLORS.text);
      doc.text(
        proj.projectName || `Project ${proj.projectId || pIdx + 1}`,
        PAGE.margin,
        cursorY,
      );
      cursorY += 8;

      // Project summary small table
      autoTable(doc, {
        ...tableDefaults,
        startY: cursorY,
        head: [["Metric", "Value"]],
        body: [
          ["Total Hours", (proj.totalHours ?? 0).toFixed(2)],
          ["Billable Hours", (proj.billableHours ?? 0).toFixed(2)],
          ["Non-Billable Hours", (proj.nonBillableHours ?? 0).toFixed(2)],
          ["Billable %", (proj.billablePercentage ?? 0).toFixed(2)],
        ],
        styles: { fontSize: 10 },
      });

      cursorY = doc.lastAutoTable.finalY + 8;

      // Member Contributions
      doc.setFontSize(12);
      doc.setTextColor(...COLORS.sectionTitle);
      doc.text("Member Contributions", PAGE.margin, cursorY);
      cursorY += 8;

      const members = proj.membersContribution || proj.members || [];
      if (!members || members.length === 0) {
        doc.setFontSize(10);
        doc.setTextColor(...COLORS.mutedText);
        doc.text("No members assigned", PAGE.margin, cursorY);
        cursorY += 10;
      } else {
        autoTable(doc, {
          ...tableDefaults,
          startY: cursorY,
          head: [["Member", "User ID", "Hours", "Contribution %"]],
          body: members.map((m) => [
            m.userName || m.name || "-",
            m.userId ?? m.id ?? "-",
            (m.totalHours ?? m.hours ?? 0).toFixed(2),
            (m.contribution ?? 0).toFixed(2),
          ]),
          styles: { fontSize: 10 },
        });
        cursorY = doc.lastAutoTable.finalY + 12;
      }

      // horizontal rule separation (thin)
      doc.setDrawColor(200, 200, 200);
      doc.setLineWidth(0.5);
      doc.line(PAGE.margin, cursorY - 4, PAGE.width - PAGE.margin, cursorY - 4);
      cursorY += 4;
    });

    // ----------------------
    // User Contributions
    // ----------------------
    addSubTitle("User Contributions");

    // Billable
    addSubTitle("Billable Contribution");
    autoTable(doc, {
      ...tableDefaults,
      startY: cursorY,
      head: [["User", "User ID", "Hours", "Contribution %"]],
      body: (apiData.billableContribution?.members || []).map((m) => [
        m.userName,
        m.userId,
        (m.billableHours ?? 0).toFixed(2),
        (m.contribution ?? 0).toFixed(2),
      ]),
    });
    cursorY = doc.lastAutoTable.finalY + 12;

    // Non-Billable
    addSubTitle("Non-Billable Contribution");
    autoTable(doc, {
      ...tableDefaults,
      startY: cursorY,
      head: [["User", "User ID", "Hours", "Contribution %"]],
      body: (apiData.nonBillableContribution?.members || []).map((m) => [
        m.userName,
        m.userId,
        (m.nonBillableHours ?? 0).toFixed(2),
        (m.contribution ?? 0).toFixed(2),
      ]),
    });
    cursorY = doc.lastAutoTable.finalY + 12;

    // Auto-Generated
    addSubTitle("Auto-Generated Contribution");
    autoTable(doc, {
      ...tableDefaults,
      startY: cursorY,
      head: [["User", "User ID", "Hours", "Contribution %"]],
      body: (apiData.autoGeneratedContribution?.members || []).map((m) => [
        m.userName,
        m.userId,
        (m.autoHours ?? 0).toFixed(2),
        (m.contribution ?? 0).toFixed(2),
      ]),
    });
    cursorY = doc.lastAutoTable.finalY + 12;

    // ----------------------
    // Insights (Underutilized, Overworked, Multi-Project)
    // ----------------------
    addSubTitle("Insights");

    // Underutilized Employees (Heading with Expected Hours)
    const expectedHours = apiData.expectedHours ?? "-";

    // Custom heading instead of addSubTitle
    doc.setFontSize(13);
    doc.setTextColor(...COLORS.sectionTitle);
    doc.text(
      `Underutilized Employees (Expected Hours: ${expectedHours})`,
      PAGE.margin,
      cursorY,
    );
    cursorY += 8;

    const under = apiData.underutilizedInsight?.underutilized || [];

    if (under.length === 0) {
      doc.setFontSize(10);
      doc.setTextColor(...COLORS.mutedText);
      doc.text("None", PAGE.margin, cursorY);
      cursorY += 8;
    } else {
      autoTable(doc, {
        ...tableDefaults,
        startY: cursorY,
        head: [["User", "User ID", "Total Hours"]],
        body: under.map((u) => [
          u.userName,
          u.userId,
          (u.totalHours ?? 0).toFixed(2),
        ]),
      });

      cursorY = doc.lastAutoTable.finalY + 12;
    }

    // Overworked
    addSubTitle("Overworked Employees");
    const over = apiData.overworkedInsight?.overworked || [];
    if (over.length === 0) {
      doc.setFontSize(10);
      doc.setTextColor(...COLORS.mutedText);
      doc.text("None", PAGE.margin, cursorY);
      cursorY += 8;
    } else {
      autoTable(doc, {
        ...tableDefaults,
        startY: cursorY,
        head: [["User", "User ID", "totalHours"]],
        body: over.map((u) => [
          u.userName,
          u.userId,
          (u.totalHours ?? 0).toFixed(2),
        ]),
      });
      cursorY = doc.lastAutoTable.finalY + 12;
    }

    // Multi-Project Workers
    addSubTitle("Multi-Project Workers");
    const multi = apiData.multiProjectWorkersInsight?.multiProjectWorkers || [];
    if (multi.length === 0) {
      doc.setFontSize(10);
      doc.setTextColor(...COLORS.mutedText);
      doc.text("None", PAGE.margin, cursorY);
      cursorY += 8;
    } else {
      autoTable(doc, {
        ...tableDefaults,
        startY: cursorY,
        head: [["User", "User ID", "projectCount"]],
        body: multi.map((u) => [u.userName, u.userId, u.projectCount]),
      });
      cursorY = doc.lastAutoTable.finalY + 12;
    }

    // ----------------------
    // User Weekly Timesheet Summaries (detailed per user)
    // ----------------------
    addSubTitle("User Weekly Timesheet Summaries");

    (apiData.userEntriesSummary || []).forEach((usr) => {
      ensureSpace(30);
      doc.setFontSize(12);
      doc.setTextColor(...COLORS.text);
      doc.text(`${usr.userName} (${usr.userId})`, PAGE.margin, cursorY);
      cursorY += 8;

      doc.setFontSize(10);
      doc.setTextColor(...COLORS.mutedText);
      doc.text(
        `Total Hours: ${(usr.totalHours ?? 0).toFixed(2)}`,
        PAGE.margin,
        cursorY,
      );
      cursorY += 8;

      (usr.weeklySummary || []).forEach((week) => {
        ensureSpace(40);
        // week heading box style
        doc.setFillColor(245, 245, 245);
        doc.rect(PAGE.margin, cursorY, PAGE.width - PAGE.margin * 2, 8, "F");
        doc.setFontSize(11);
        doc.setTextColor(...COLORS.text);
        doc.text(
          `Week ${week.weekId}: ${week.startDate} # ${week.endDate} (${week.weeklyStatus || "-"})`,
          PAGE.margin + 2,
          cursorY + 6,
        );
        cursorY += 12;

        // table of timesheets for the week
        const rows = (week.timesheets || []).map((t) => {
          // if is holiday / default timesheet and no entries, show combined description row
          if (
            (t.defaultHolidayTimesheet || t.isHolidayTimesheet) &&
            (!t.entries || t.entries.length === 0)
          ) {
            return [
              t.workDate || "-",
              `Auto/holiday/default timesheet (hours=${(t.hoursWorked ?? t.hours ?? t.totalHours ?? 0).toFixed(2)})`,
              "",
              "",
              "",
            ];
          }
          // otherwise expand entries if present
          if (t.entries && t.entries.length > 0) {
            // join entries for display as multiple rows
            return t.entries.map((e) => [
              t.workDate || e.workDate || "-",
              e.projectId ?? e.projectName ?? "-",
              e.taskId ?? e.taskName ?? "-",
              (e.hoursWorked ?? e.hours ?? 0).toFixed(2),
              e.isBillable ? "true" : "false",
              e.description || "",
            ]);
          }
          // fallback row
          return [
            t.workDate || "-",
            "-",
            "-",
            (t.hoursWorked ?? t.hours ?? 0).toFixed(2),
            t.status || "-",
            "",
          ];
        });

        // rows may be nested arrays if we returned arrays of arrays; flatten appropriately
        const flatRows = [];
        rows.forEach((r) => {
          if (Array.isArray(r[0])) {
            r.forEach((rr) => flatRows.push(rr));
          } else flatRows.push(r);
        });

        // Choose header depending on whether we have description column
        const hasDescription = flatRows.some((r) => r.length >= 6);
        const headRow = hasDescription
          ? ["Date", "Project", "Task", "Hours", "Billable", "Description"]
          : ["Date", "Project", "Task", "Hours", "Billable"];

        autoTable(doc, {
          ...tableDefaults,
          startY: cursorY,
          head: [headRow],
          body: flatRows,
          styles: { fontSize: 10 },
          columnStyles: { 0: { cellWidth: 30 } },
        });

        cursorY = doc.lastAutoTable.finalY + 10;
      });
    });

    // ----------------------
    // Report Notes (boxed, blue background)
    // ----------------------
    // ------------------------------------------------------------
    // REPORT NOTES (Fully Dynamic — No Text Overflow)
    // ------------------------------------------------------------
    if (cursorY + 50 > 270) {
      doc.addPage();
      cursorY = 20;
    }

    const notes = [
      "Billable Hours: Total hours spent by team members on tasks classified as billable across all assigned projects.",
      "Non-Billable Hours: Total hours logged on tasks marked as non-billable across all projects.",
      "Total Hours: Sum of Billable Hours and Non-Billable Hours.",
      "Billable Utilization (%): (Billable Hours ÷ Total Hours) × 100.",
      "Minimum Monthly Hours Requirement: 176 hours per employee (22 working days × 8 hours/day).",
      "Active Projects: Total number of projects that had at least one timesheet entry during the selected month.",
      "Project Allocation Hours: Total hours contributed to each project by all associated team members.",
      "Daily Contribution: Distribution of total hours logged by the team for each day of the selected month.",
      "Billable vs Non-Billable (Overall): Normalized ratio showing how the team's total hours split across billable and non-billable work.",
      "Underutilized Employees: Team members whose logged hours are below the expected minimum monthly threshold.",
      "Overworked Employees: Team members whose hours exceed acceptable capacity (e.g., > 176 hours/month).",
      "Pending Timesheets: Number of employees who have not submitted timesheets for last 15 days within the selected month.",
      "Billing Data Accuracy: Hours in this report are based on submitted timesheets only.",
      "Average Billable Percentage: Average of the billable percentage values of all projects for the selected month.",
    ];

    // ---- Box Layout ----
    const boxX = 12;
    const boxWidth = 186;
    const padding = 10;
    let startY = cursorY;

    // Compute wrapped notes + total height
    let lineHeight = 6;
    let totalHeight = padding + 10; // Title

    const wrappedNotes = notes.map((note) => {
      const wrapped = doc.splitTextToSize(note, boxWidth - 20);
      totalHeight += wrapped.length * lineHeight + 6;
      return wrapped;
    });
    totalHeight += padding;

    // Page break if needed
    if (startY + totalHeight > 280) {
      doc.addPage();
      startY = 20;
    }

    // Draw dynamic rounded box
    doc.setFillColor(230, 240, 255);
    doc.roundedRect(boxX, startY, boxWidth, totalHeight, 6, 6, "F");

    // Title
    let y = startY + 16;
    doc.setFontSize(13);
    doc.setTextColor(20, 60, 160);
    doc.text("Report Notes", boxX + 6, y);

    y += 10;

    // Reset font for notes
    doc.setFontSize(10);
    doc.setTextColor(0, 0, 0);

    // Render bullet + wrapped note
    wrappedNotes.forEach((lines) => {
      doc.setFillColor(0, 0, 0);
      doc.circle(boxX + 6, y + 1.5, 1.6, "F");
      doc.text(lines, boxX + 12, y);
      y += lines.length * lineHeight + 4;
    });

    cursorY = y + 10;

    // footer timestamp
    doc.setFontSize(8);
    doc.setTextColor(130, 130, 130);
    const footerTxt = `Report generated by Timesheet Management System on ${new Date().toISOString()}`;
    doc.text(footerTxt, PAGE.margin, PAGE.height - 8);

    // Save final file
    doc.save(
      `Manager_Report_${apiData.month || apiData.monthName}_${apiData.year}.pdf`,
    );
  };

  // weekly selection state (No longer used for modal, but keeping structure if needed)
  // const [selectedWeekIdx, setSelectedWeekIdx] = useState(null);
  // const [weeklyModal, setWeeklyModal] = useState({ isOpen: false, weekIndex: null });
  // const openWeeklyModal = (idx) => { ... };
  // const closeWeeklyModal = () => setWeeklyModal({ isOpen: false, weekIndex: null });

  // -------------------------
  // Charts: Project selection behavior
  // -------------------------
  const projectsWithTotals = useMemo(() => {
    if (!apiData || !apiData.projectBreakdown) return [];
    return apiData.projectBreakdown.map((p, idx) => ({
      project: p.projectName,
      members: (p.membersContribution || []).map((m) => ({
        name: m.userName,
        hours: m.totalHours,
        billableHours: m.billableHours,
        nonBillableHours: m.nonBillableHours,
        contribution: m.contribution,
      })),
      totalHours: p.totalHours,
      billableHours: p.billableHours,
      color: getProjectColor(idx), // Assign a color
    }));
  }, [apiData]);

  // bar chart: total hours per project
  const [selectedProjectIdx, setSelectedProjectIdx] = useState(-1);
  const barRef = useRef(null);
  // const lineRef = useRef(null); // Line chart removed

  // section refs (for KPI scroll navigation)
  const lineSectionRef = useRef(null); // Now points to Daily Contribution
  const projectAllocationRef = useRef(null);
  const projectBarSectionRef = useRef(null);
  const employeeOverviewRef = useRef(null);

  // small helper: smooth scroll and optional callback
  const scrollToSection = (ref, cb) => {
    if (!ref || !ref.current) return;
    ref.current.scrollIntoView({ behavior: "smooth", block: "start" });
    if (typeof cb === "function") cb();
  };

  const totalHoursBarData = useMemo(
    () => ({
      labels: projectsWithTotals.map((p) => p.project),
      datasets: [
        {
          label: "Total Hours",
          data: projectsWithTotals.map((p) => p.totalHours),
          backgroundColor: projectsWithTotals.map((p) => p.color),
          borderRadius: 4,
          maxBarThickness: 44,
        },
      ],
    }),
    [projectsWithTotals],
  );

  const totalHoursBarOptions = useMemo(
    () => ({
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: {
          callbacks: {
            // Title is the Project Name. ensure it shows the FULL name on hover
            title: (tooltipItems) => {
              return tooltipItems[0].label;
            },
            label: (ctx) => {
              const val = ctx.parsed.y ?? ctx.parsed;
              return ` ${val} hours`;
            },
          },
        },
      },
      scales: {
        y: {
          beginAtZero: true,
          ticks: { maxTicksLimit: 8, color: "#64748b", font: { size: 11 } },
          grid: { color: "#eef0f5" },
          border: { display: false },
          title: { display: true, text: "Hours", color: "#64748b", font: { size: 11 } },
        },
        x: {
          ticks: {
            // This is the "Line Clamp" logic
            callback: function (value) {
              // Get the full label using the value index
              const label = this.getLabelForValue(value);

              // Truncate if longer than 12 characters (adjust 12 to your liking)
              if (typeof label === "string" && label.length > 12) {
                return label.substr(0, 12) + "...";
              }
              return label;
            },
            // Optional: Rotate labels slightly if they are still tight
            maxRotation: 45,
            minRotation: 25,
            autoSkip: false,
            color: "#64748b", font: { size: 11 },
          },
          grid: { display: false },
        },
      },
    }),
    [],
  );

  // Daily contribution (bar) - shows daily contribution hours
  const dailyBarData = useMemo(() => {
    if (!apiData) return { labels: [], datasets: [] };
    const labels = Object.keys(apiData.weeklySummary).map(
      (d) => d.charAt(0) + d.slice(1).toLowerCase(),
    );
    const data = Object.values(apiData.weeklySummary);

    return {
      labels,
      datasets: [
        {
          label: "Daily Hours",
          data,
          borderRadius: 4,
          borderWidth: 0,
          maxBarThickness: 40,
          // Soft bars; the busiest day is highlighted in Paves navy.
          backgroundColor: data.map((v) =>
            v > 0 && v === Math.max(...data) ? "#0A0082" : "#c7cdea",
          ),
        },
      ],
    };
  }, [apiData]);

  const dailyBarOptions = useMemo(
    () => ({
      responsive: true,
      maintainAspectRatio: false,
      layout: {
        padding: {
          left: 10,
          right: 10,
          top: 15,
          bottom: 10,
        },
      },
      plugins: {
        legend: { display: false },
        tooltip: {
          callbacks: { label: (ctx) => `${ctx.parsed.y ?? ctx.parsed} hours` },
        },
      },
      scales: {
        y: {
          beginAtZero: true,
          ticks: { maxTicksLimit: 5, color: "#64748b", font: { size: 11 } },
          grid: { color: "#eef0f5" },
          border: { display: false },
        },
        x: {
          grid: { display: false },
          ticks: { maxRotation: 0, autoSkip: false, color: "#64748b", font: { size: 11 } },
        },
      },
    }),
    [],
  );

  // handleLineClick (REMOVED)

  // robust handleBarClick — works across react-chartjs-2 / Chart.js versions
  const handleBarClick = useCallback((event) => {
    try {
      const chartWrapper = barRef.current;
      const chart =
        chartWrapper?.chartInstance ?? chartWrapper?.current ?? chartWrapper;

      if (!chart) {
        return;
      }

      const nativeEvt = event?.nativeEvent ?? event;

      const elems =
        typeof chart.getElementsAtEventForMode === "function"
          ? chart.getElementsAtEventForMode(
              nativeEvt,
              "nearest",
              { intersect: true },
              true,
            )
          : typeof chart.getElementsAtEvent === "function"
            ? chart.getElementsAtEvent(nativeEvt)
            : [];

      if (!elems || elems.length === 0) {
        return;
      }

      const idx = elems[0].index;
      if (typeof idx === "number") setSelectedProjectIdx(idx);
    } catch (err) {
      // console.error('handleBarClick error', err);
    }
  }, []);

  // donut data for selected project (members' raw hours)
  const donutData = useMemo(() => {
    const p = projectsWithTotals[selectedProjectIdx] ||
      projectsWithTotals[0] || {
        members: [],
        color: "#888",
        project: "N/A",
        totalHours: 0,
      };
    const labels = p.members.map((m) => m.name);
    const data = p.members.map((m) => m.hours);
    const backgroundColor = p.members.map(
      (_, i) => EMPLOYEE_PALETTE[i % EMPLOYEE_PALETTE.length],
    );
    return {
      labels,
      datasets: [
        { data, backgroundColor, borderColor: "#fff", borderWidth: 2, cutout: "66%" },
      ],
    };
  }, [selectedProjectIdx, projectsWithTotals]);

  const donutOptions = useMemo(
    () => ({
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: {
          position: "bottom",
          labels: {
            padding: 12,
            usePointStyle: true,
            pointStyle: "circle",
            boxWidth: 8,
            color: "#475569",
            font: { size: 11 },
          },
        },
        tooltip: {
          callbacks: {
            label: (ctx) => {
              const label = ctx.label || "";
              const hours = ctx.raw ?? ctx.parsed;
              const project = projectsWithTotals[selectedProjectIdx] ||
                projectsWithTotals[0] || { totalHours: 1 };
              const percent = project.totalHours
                ? ((hours / project.totalHours) * 100).toFixed(1)
                : "0.0";
              return `${label}: ${hours}h (${percent}%)`;
            },
          },
        },
      },
    }),
    [selectedProjectIdx, projectsWithTotals],
  );

  const selectedProject =
    projectsWithTotals[selectedProjectIdx] || projectsWithTotals[0] || null;
  const selectedProjectTotal = selectedProject ? selectedProject.totalHours : 0;

  // overall stacked data (normalized percentages for overall totals)
  const overallStackedData = useMemo(() => {
    const total = totalBillable + totalNonBillable || 1;
    return {
      labels: ["Overall"],
      datasets: [
        {
          label: "Billable",
          data: [Number(((totalBillable / total) * 100).toFixed(1))],
          backgroundColor: "#0A0082",
          rawHours: totalBillable,
        },
        {
          label: "Non-Billable",
          data: [Number(((totalNonBillable / total) * 100).toFixed(1))],
          backgroundColor: "#cbd5e1",
          rawHours: totalNonBillable,
        },
      ],
    };
  }, [totalBillable, totalNonBillable]);

  // overall stacked options — tuned for height and alignment
  const overallStackedOptions = useMemo(
    () => ({
      indexAxis: "y",
      responsive: true,
      maintainAspectRatio: false,
      layout: {
        padding: { left: 18, right: 18, top: 8, bottom: 8 }, // match other charts
      },
      plugins: {
        legend: {
          position: "bottom",
          labels: { boxWidth: 8, padding: 12, usePointStyle: true, pointStyle: "circle", color: "#475569", font: { size: 11 } },
          align: "center",
        },
        tooltip: {
          callbacks: {
            label: (ctx) => {
              const hours = ctx.dataset.rawHours;
              const pct = ctx.parsed.x;
              return `${ctx.dataset.label}: ${hours}h (${pct}%)`;
            },
          },
        },
      },
      scales: {
        x: {
          stacked: true,
          max: 100,
          ticks: { callback: (v) => `${v}%`, stepSize: 20, color: "#64748b", font: { size: 11 } },
          grid: { color: "#eef0f5" },
          border: { display: false },
        },
        y: {
          stacked: true,
          grid: { display: false },
          ticks: { display: false },
        },
      },
      elements: {
        bar: {
          // stronger thickness for horizontal bar
          barThickness: 22,
          maxBarThickness: 28,
        },
      },
    }),
    [],
  );

  // map projectStackedData into a full-width data shape for the larger stacked bar
  const projectStackedDataForFullWidth = useMemo(() => {
    if (!selectedProject) return { labels: [], datasets: [] };

    const billable = Math.max(0, selectedProject.billableHours || 0);
    const nonBillable = Math.max(
      0,
      (selectedProject.totalHours || 0) - billable,
    );
    const tot = billable + nonBillable || 1;
    const billablePerc = +((billable / tot) * 100).toFixed(1);
    const nonBillablePerc = +((nonBillable / tot) * 100).toFixed(1);

    return {
      labels: [selectedProject.project],
      datasets: [
        {
          label: "Billable",
          data: [billablePerc],
          backgroundColor: "#0A0082",
          rawHours: billable,
        },
        {
          label: "Non-billable",
          data: [nonBillablePerc],
          backgroundColor: "#cbd5e1",
          rawHours: nonBillable,
        },
      ],
      raw: { billable, nonBillable, tot },
    };
  }, [selectedProject]);

  // project stacked options for full width — match overall padding and thickness
  const projectStackedOptionsForFullWidth = useMemo(
    () => ({
      indexAxis: "y",
      responsive: true,
      maintainAspectRatio: false,
      layout: {
        padding: { left: 18, right: 18, top: 0, bottom: 8 },
      },
      plugins: {
        legend: {
          position: "bottom",
          labels: { boxWidth: 8, padding: 12, usePointStyle: true, pointStyle: "circle", color: "#475569", font: { size: 11 } },
          align: "center",
        },
        // 1. Add the Title configuration here
        title: {
          display: false, // project name is shown in the card header
          text: selectedProject ? selectedProject.project : "",
          position: "top",
          align: "center",
          font: {
            size: 20,
            weight: "bold",
            family: "'Inter', sans-serif",
          },
          padding: { bottom: 10 },
          color: "#8C00FF", // gray-700
        },
        tooltip: {
          callbacks: {
            label: (ctx) => {
              const hours = ctx.dataset.rawHours;
              const pct = ctx.parsed.x;
              return `${ctx.dataset.label}: ${hours}h (${pct}%)`;
            },
          },
        },
      },
      scales: {
        x: {
          stacked: true,
          max: 100,
          ticks: { callback: (v) => `${v}%`, stepSize: 20, color: "#64748b", font: { size: 11 } },
          grid: { color: "#eef0f5" },
          border: { display: false },
        },
        y: {
          stacked: true,
          grid: { display: false, drawBorder: false },
          // 2. Hide the label on the left
          ticks: { display: false },
        },
      },
      elements: {
        bar: { barThickness: 22, maxBarThickness: 28 },
      },
    }),
    // 3. Important: Add selectedProject to dependencies so title updates
    [selectedProject],
  );

  // (Export CSV helper removed — not required in this variant)

  const showEmployeeTimesheet = (employee) =>
    dispatch({ type: "OPEN_EMPLOYEE", payload: employee });
  const closeEmployeeTimesheet = () => dispatch({ type: "CLOSE_EMPLOYEE" });

  const showUserList = useCallback(
    (title, users) => dispatch({ type: "OPEN_USERLIST", title, users }),
    [dispatch],
  );
  const closeUserList = () => dispatch({ type: "CLOSE_USERLIST" });

  const showBillableUsers = () => {
    showUserList(
      "Billable Hours Breakdown",
      (billableMembers || []).map((e) => ({
        name: e.userName,
        hours: e.billableHours,
        meta: `${e.billableHours}h billable • ${e.contribution.toFixed(
          1,
        )}% of total`,
      })),
    );
  };

  const showNonBillableUsers = () => {
    showUserList(
      "Non-Billable Hours Breakdown",
      (nonBillableMembers || []).map((e) => ({
        name: e.userName,
        hours: e.nonBillableHours,
        meta: `${e.nonBillableHours}h non-billable • ${e.contribution.toFixed(
          1,
        )}% of total`,
      })),
    );
  };

  const showPendingUsers = () => {
    showUserList(
      "Pending Timesheets",
      state.pendingTimesheets.map((p) => ({
        name: p.name,
        hours: null,
        meta: p.reason,
      })),
    );
  };

  const showUnderutilizedUsers = () => {
    showUserList(
      "Underutilized Team Members",
      underutilized.map((u) => ({
        name: u.name,
        hours: u.hours,
        rank: u.rank,
        expectedHours: u.expectedHours,
        meta: `• ${u.hours} hours less than monthly ${u.expectedHours} hours`,
      })),
    );
  };

  const showOverworkedUsers = () => {
    if (overworked.length === 0) {
      showUserList("Overworked Team Members", [
        {
          name: "No overworked members",
          hours: null,
          meta: "All team members are within healthy working hours",
        },
      ]);
    } else {
      showUserList(
        "Overworked Team Members",
        overworked.map((o) => ({
          name: o.name,
          hours: o.hours,
          expectedHours: o.expectedHours,
          meta: `• ${o.hours} hours over than monthly ${o.expectedHours} hours`,
        })),
      );
    }
  };

  // Show project allocation details in the user list modal
  const showProjectAllocationDetails = (project) => {
    showUserList(
      `Project: ${project.project} Details`,
      project.members.map((m) => ({
        name: m.name,
        hours: m.hours,
        billableHours: m.billableHours,
        nonBillableHours: m.nonBillableHours,
        contribution: m.contribution,
        meta: `Billable: ${m.billableHours}h, Non-billable: ${
          m.nonBillableHours
        }h Contribution: ${m.contribution.toFixed(1)}%`,
      })),
    );
  };

  // click handler for the overall stacked bar (billable / non-billable)
  const handleOverallStackClick = useCallback(
    (evt, elements) => {
      if (!elements || elements.length === 0) return;
      const datasetIndex = elements[0].datasetIndex;
      if (datasetIndex === 0) {
        // Billable clicked
        showBillableUsers();
      } else {
        // Non-billable clicked
        showNonBillableUsers();
      }
    },
    [billableMembers, nonBillableMembers, showUserList], // Dependencies updated
  );

  // click handler for the per-project stacked bar (works like overall but scoped to selectedProject)
  const handleProjectStackClick = useCallback(
    (evt, elements) => {
      if (!elements || elements.length === 0) return;
      const datasetIndex = elements[0].datasetIndex;
      if (!selectedProject) return;
      if (datasetIndex === 0) {
        // show members' billable hours for selected project
        showUserList(
          `Project: ${selectedProject.project} — Members (hours)`,
          (selectedProject.members || []).map((m) => ({
            name: m.name,
            hours: m.hours,
            meta: `${m.hours}h on ${selectedProject.project}`,
          })),
        );
      } else {
        // For Non-billable — show same members but mark as non-billable
        showUserList(
          `Project: ${selectedProject.project} — Members (non-billable)`,
          (selectedProject.members || []).map((m) => ({
            name: m.name,
            hours: 0,
            meta: `Non-billable details not available per member`,
          })),
        );
      }
    },
    [selectedProject, showUserList],
  );

  // --- KPI Card handler functions ---
  const showTeamTotalDetails = () => {
    // This function used mock data. We'll adapt it to show project members instead.
    // Or, we can use the billable/non-billable members list
    showUserList(
      "Team Members — Billable (This Month)",
      (billableMembers || []).map((m) => ({
        name: m.userName,
        hours: m.billableHours,
        meta: `${m.billableHours}h billable`,
      })),
    );
  };

  const showActiveProjectsDetails = () => {
    showUserList(
      "Active Projects",
      projectsWithTotals.map((p) => ({
        name: p.project,
        hours: p.totalHours,
        meta: `${p.members.length} member${
          p.members.length !== 1 ? "s" : ""
        } • ${p.totalHours}h total`,
      })),
    );
  };

  // ... (Other functions like getIntensityClass, getTileClass remain the same) ...
  const getIntensityClass = (hours) => {
    if (hours > 25) return "bg-blue-600 text-white";
    if (hours > 18) return "bg-blue-500 text-white";
    if (hours > 10) return "bg-blue-300 text-gray-900";
    return "bg-blue-100 text-gray-700";
  };

  const getTileClass = (hours) => {
    if (hours < 140)
      return "border-red-300 bg-gradient-to-br from-red-50 to-white";
    if (hours < 160)
      return "border-yellow-300 bg-gradient-to-br from-yellow-50 to-white";
    if (hours < 170)
      return "border-green-300 bg-gradient-to-br from-green-50 to-white";
    return "border-blue-400 bg-gradient-to-br from-blue-50 to-white";
  };

  const getTileHoursColor = (hours) => {
    if (hours < 140) return "text-red-600";
    if (hours < 160) return "text-yellow-600";
    if (hours < 170) return "text-green-600";
    return "text-blue-600";
  };

  // --- RENDER LOGIC ---
  const fmtH = (n) => fmtNum(n);
  const appliedMonthName = monthOptions.find((m) => m.value === appliedMonth)?.name;

  const header = (
    <div className="space-y-1.5">
      <Breadcrumb items={[{ label: "Timesheets", to: "/timesheets" }, { label: "Team monthly report" }]} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-0.5">
          <h1 className="text-lg font-semibold text-[#0a174e]">Team monthly report</h1>
          <p className="truncate text-sm text-slate-500">
            Your team's hours, projects and capacity
            {apiData?.dateRange?.startDate && apiData?.dateRange?.endDate
              ? ` · ${fmtWeekRange(apiData.dateRange.startDate, apiData.dateRange.endDate)}`
              : " for the month."}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 rounded-full border border-slate-200 bg-white py-0.5 pl-3 pr-1 shadow-sm">
            <CalendarDays size={14} className="text-slate-400" aria-hidden="true" />
            <div className="w-32">
              <FilterListbox
                options={filteredMonths.map((m) => ({ value: m.value, label: m.name }))}
                value={appliedMonth}
                onChange={setAppliedMonth}
                buttonClassName="h-8 border-0 bg-transparent px-2 text-xs font-semibold text-[#0a174e] shadow-none"
              />
            </div>
            <div className="w-24">
              <FilterListbox
                options={yearOptions.map((y) => ({ value: y, label: String(y) }))}
                value={appliedYear}
                onChange={(y) => {
                  // The current year only lists finished months; fall back to last month.
                  if (y === currentYear && appliedMonth >= currentMonth) setAppliedMonth(defaultMonth);
                  setAppliedYear(y);
                }}
                buttonClassName="h-8 border-0 bg-transparent px-2 text-xs font-semibold text-[#0a174e] shadow-none"
              />
            </div>
          </div>
          <button
            type="button"
            onClick={() => generateManagerPDF(apiData)}
            disabled={!apiData}
            className="inline-flex h-9 items-center gap-1.5 rounded-full border border-slate-200 bg-white px-4 text-xs font-semibold text-[#0A0082] shadow-sm transition hover:border-[#0A0082]/40 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Download size={14} aria-hidden="true" /> Download PDF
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

  if (isLoading) return shell(<LoadingSpinner text="Loading team report…" />);

  if (error)
    return shell(
      <EmptyState
        icon={AlertTriangle}
        tone={error.status === 400 ? "amber" : "rose"}
        title={`The team report for ${appliedMonthName} ${appliedYear} couldn't be loaded`}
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
    return shell(<EmptyState icon={Info} tone="slate" title="No report for this month" text="Pick another month above." />);

  const billableH = num(totalBillable);
  const nonBillableH = num(totalNonBillable);
  const splitTotal = billableH + nonBillableH;
  const billablePct = splitTotal > 0 ? (billableH / splitTotal) * 100 : 0;
  const avgBillable = num(apiData?.projectHoursSummary?.averageBillablePercentage);
  const expected = num(apiData.expectedHours) || 176;
  const pendingCount = state.pendingTimesheets.length;
  const projectTotal = projectsWithTotals.reduce((s, p) => s + num(p.totalHours), 0);
  const members = employeeMonthlyData || [];
  const onTarget = members.filter((m) => num(m.totalHours) >= expected).length;

  return (
    <div className="min-h-full space-y-3 bg-slate-50/60 p-3 sm:p-4">
      {header}

      {/* KPI strip — same compact cards as the other Timesheet pages */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <GoalCard
          icon={Clock3}
          tone="navy"
          label="Team hours"
          value={`${fmtH(totalMonthlyHours)}h`}
          pct={billablePct}
          goal={`${fmtH(billableH)}h billable · ${fmtH(nonBillableH)}h non-billable`}
        />
        <GoalCard
          icon={Gauge}
          tone="teal"
          label="Billable utilisation"
          value={`${fmtNum(num(apiData.billablePercentage).toFixed(1))}%`}
          pct={num(apiData.billablePercentage)}
          goal={`Avg. across projects: ${fmtNum(avgBillable.toFixed(1))}%`}
        />
        <GoalCard
          icon={Users}
          tone="amber"
          label="Members on target"
          value={`${onTarget} / ${members.length}`}
          pct={members.length ? (onTarget / members.length) * 100 : 0}
          goal={`Logged at least ${fmtH(expected)}h this month`}
        />
        <GoalCard
          icon={FolderKanban}
          tone="pink"
          label="Projects"
          value={fmtNum(apiData.uniqueProjectCount ?? projectsWithTotals.length)}
          pct={projectsWithTotals.length && projectTotal ? (num(projectsWithTotals[0]?.totalHours) / projectTotal) * 100 : 0}
          goal={`${projectsWithTotals.length} with logged hours · ${members.length} members`}
        />
      </div>

      <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
        <Section icon={Scale} title="Hours breakdown" note="How the team's hours split. Hover the chart for details.">
          <HoursBreakdown
            items={[
              { key: "billable", label: "Billable", hours: billableH, color: "#3240c8", hint: "Hours on tasks marked billable" },
              { key: "nonBillable", label: "Non-billable", hours: nonBillableH, color: "#7c8cf8", hint: "Internal work, training and other non-billable tasks" },
            ]}
          />
        </Section>

        <Section icon={BarChart3} title="Daily contribution" note="Team hours by day of the week. Click a bar for the day's total.">
          <div className="h-[200px] px-4 py-3">
            <Bar
              data={dailyBarData}
              options={{ ...dailyBarOptions, maintainAspectRatio: false }}
              onClick={(evt, elements) => {
                if (!elements?.length) return;
                const idx = elements[0].index;
                const day = Object.keys(apiData.weeklySummary || {})[idx];
                const hours = Object.values(apiData.weeklySummary || {})[idx];
                showUserList(`Daily breakdown — ${day}`, [{ name: "Team total", hours, meta: `${hours}h on ${day}` }]);
              }}
            />
          </div>
        </Section>
      </div>

      {/* Projects: open one to see who worked on it */}
      <Section
        icon={FolderKanban}
        title="Projects"
        note="Hours per project. Select a project to see each member's hours."
        aside={`${projectsWithTotals.length} ${projectsWithTotals.length === 1 ? "project" : "projects"} · ${fmtH(projectTotal)} h`}
      >
        {projectsWithTotals.length === 0 ? (
          <p className="px-4 py-8 text-center text-xs text-slate-500">No project time was logged by the team this month.</p>
        ) : (
          <div className="overflow-x-auto p-3">
            <GenericTable
              headers={[
                "Project",
                <Col label="Members" unit="people" hint="Team members who logged time on the project" />,
                <Col label="Billable" unit="hours" hint="Billable hours on the project" />,
                <Col label="Non-billable" unit="hours" hint="Non-billable hours on the project" />,
                <Col label="Total" unit="hours" hint="Billable + non-billable hours" />,
                <Col label="Share" unit="% of team hours" hint="Project hours ÷ all project hours × 100" />,
                "",
              ]}
              columns={["project", "members", "billable", "nonBillable", "total", "share", "toggle"]}
              rows={projectsWithTotals.map((p, idx) => {
                const open = selectedProjectIdx === idx;
                const bill = num(p.billableHours);
                return {
                  project: (
                    <span className="flex items-center gap-2 font-semibold text-[#0a174e]">
                      <span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: p.color }} aria-hidden="true" />
                      {p.project}
                    </span>
                  ),
                  members: <span className="tabular-nums">{p.members.length}</span>,
                  billable: <Hrs value={bill} />,
                  nonBillable: <Hrs value={Math.max(0, num(p.totalHours) - bill)} />,
                  total: <Hrs value={p.totalHours} strong />,
                  share: <PctBar value={projectTotal ? (num(p.totalHours) / projectTotal) * 100 : 0} tone="navy" />,
                  toggle: (
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0A0082]">
                      {open ? "Hide" : "Members"}
                      <ChevronDown size={14} className={`transition ${open ? "rotate-180" : ""}`} aria-hidden="true" />
                    </span>
                  ),
                  rowClass: `cursor-pointer ${open ? "!bg-indigo-50/60" : idx % 2 ? "bg-gray-50" : "bg-white"}`,
                  onRowClick: () => setSelectedProjectIdx(open ? -1 : idx),
                  expandedContent: open ? (
                    <div className="rounded-lg border-l-4 border-blue-900 bg-gradient-to-r from-indigo-50/70 to-white p-2">
                      <Table
                        padded={false}
                        empty="No member hours for this project."
                        head={[
                          "Member",
                          <Col label="Billable" unit="hours" hint="Member's billable hours on this project" />,
                          <Col label="Non-billable" unit="hours" hint="Member's non-billable hours on this project" />,
                          <Col label="Total" unit="hours" hint="Member's total hours on this project" />,
                          <Col label="Contribution" unit="% of project hours" hint="Member's hours ÷ project's hours × 100" />,
                        ]}
                        rows={p.members.map((m) => [
                          <Person name={m.name} />,
                          <Hrs value={m.billableHours} />,
                          <Hrs value={m.nonBillableHours} />,
                          <Hrs value={m.hours} strong />,
                          <PctBar value={m.contribution} tone="pink" />,
                        ])}
                      />
                    </div>
                  ) : null,
                };
              })}
            />
          </div>
        )}
      </Section>

      {/* Employees */}
      <Section
        icon={Users}
        title="Team members"
        note={`Each member's hours for the month against the ${fmtH(expected)} h monthly minimum. Open a member to see their timesheets.`}
        aside={`${members.length} ${members.length === 1 ? "member" : "members"}`}
      >
        <Table
          empty="Employee-level data is not available in this report."
          head={[
            "Employee",
            <Col label="Billable" unit="hours" hint="Hours on billable tasks" />,
            <Col label="Non-billable" unit="hours" hint="Hours on non-billable tasks" />,
            <Col label="Total" unit="hours" hint="Billable + non-billable hours" />,
            <Col label="Of minimum" unit={`% of ${fmtH(expected)} h`} hint="Total hours ÷ monthly minimum × 100" />,
            "",
          ]}
          rows={members.map((m) => [
            <Person name={m.userName} sub={m.userId} />,
            <Hrs value={m.billableHours} />,
            <Hrs value={m.nonBillableHours} />,
            <Hrs value={m.totalHours} strong />,
            <PctBar value={(num(m.totalHours) / expected) * 100} tone={num(m.totalHours) >= expected ? "teal" : "amber"} />,
            <button
              type="button"
              onClick={() => showEmployeeTimesheet(m)}
              className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-[#0A0082] hover:border-[#0A0082]/40"
            >
              Timesheets <ArrowRight size={12} aria-hidden="true" />
            </button>,
          ])}
        />
      </Section>

      {/* Capacity signals */}
      <Section icon={Lightbulb} title="Team insights" note="Capacity signals for the selected month.">
        <div className="grid grid-cols-1 gap-3 p-3 sm:grid-cols-2 xl:grid-cols-4">
          {[
            { icon: Hourglass, tone: "bg-amber-50 text-amber-700", title: "Missing timesheets", count: pendingCount, names: state.pendingTimesheets.map((p) => p.name), onView: showPendingUsers, empty: "Everyone submitted" },
            { icon: TrendingDown, tone: "bg-slate-100 text-slate-600", title: "Underutilised", count: underutilized.length, names: underutilized.map((u) => u.name), onView: showUnderutilizedUsers, empty: "None identified" },
            { icon: TrendingUp, tone: "bg-rose-50 text-rose-700", title: "Overworked", count: overworked.length, names: overworked.map((o) => o.name), onView: showOverworkedUsers, empty: "None identified" },
          ].map((c) => (
            <div key={c.title} className="flex flex-col rounded-xl border border-slate-200/80 bg-white px-3 py-2.5">
              <div className="flex items-center gap-2">
                <span className={`flex h-7 w-7 items-center justify-center rounded-md ${c.tone}`}>
                  <c.icon size={14} aria-hidden="true" />
                </span>
                <p className="flex-1 text-[10.5px] font-medium uppercase tracking-wider text-slate-500">{c.title}</p>
                <span className="font-heading text-[15px] font-semibold tabular-nums text-[#0a174e]">{c.count}</span>
              </div>
              <p className="mt-2 line-clamp-2 min-h-[2rem] text-xs text-slate-600">
                {c.names.length ? c.names.slice(0, 3).join(", ") + (c.names.length > 3 ? ` +${c.names.length - 3}` : "") : c.empty}
              </p>
              <button type="button" onClick={c.onView} className="mt-1 inline-flex items-center gap-1 self-start text-[11px] font-semibold text-[#0A0082] hover:underline">
                View all <ArrowRight size={12} aria-hidden="true" />
              </button>
            </div>
          ))}
          <div className="flex flex-col rounded-xl border border-[#0A0082]/10 bg-indigo-50/40 px-3 py-2.5">
            <div className="flex items-center gap-2">
              <span className="flex h-7 w-7 items-center justify-center rounded-md bg-[#0A0082]/10 text-[#0A0082]">
                <Lightbulb size={14} aria-hidden="true" />
              </span>
              <p className="text-[10.5px] font-medium uppercase tracking-wider text-slate-500">Key actions</p>
            </div>
            <ul className="mt-2 list-disc space-y-0.5 pl-4 text-xs text-slate-600">
              {underutilized.length > 0 && <li>Review capacity for {underutilized.length} member(s)</li>}
              {overworked.length > 0 && <li>Redistribute workload for {overworked.length} member(s)</li>}
              {pendingCount > 0 && <li>Follow up on {pendingCount} missing timesheet(s)</li>}
              {underutilized.length === 0 && overworked.length === 0 && pendingCount === 0 && <li>Team capacity is balanced</li>}
            </ul>
          </div>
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
          {MANAGER_REPORT_NOTES.map(([k, v]) => (
            <li key={k}>
              <span className="font-semibold text-slate-800">{k}</span> — {v}
            </li>
          ))}
        </ul>
      </details>

      {/* Employee Timesheet Modal (richer per-day layout) */}
      {/* This modal will only open if employeeMonthlyData (userEntriesSummary) is populated */}
      {selectedEmployee &&
        // ... (The entire modal structure remains unchanged) ...
        // (Self-closing IIFE and StatusBadge helper)
        (() => {
          const read = (entry, key, fallback = "—") => {
            if (!entry) return fallback;
            const v = entry[key];
            if (v === undefined || v === null || v === "") return fallback;
            return v;
          };

          const StatusBadge = ({ status, approvers }) => (
            <div className="flex items-center gap-2">
              <span
                className={`mtr-pill ${
                  status.toLowerCase() === "submitted"
                    ? "bg-amber-50 text-amber-700"
                    : status.toLowerCase() === "approved"
                      ? "bg-emerald-50 text-emerald-700"
                      : "bg-rose-50 text-rose-700"
                }`}
              >
                {status || "Draft"}
              </span>
              {typeof approvers === "number" && (
                <span className="text-xs text-gray-500 px-2 py-1 rounded border">
                  {" "}
                  {approvers} approver{approvers > 1 ? "s" : ""}{" "}
                </span>
              )}
            </div>
          );

          return (
            <div
              className="mtr-modal-backdrop"
              onClick={() => closeEmployeeTimesheet()}
            >
              <div
                className="mtr-modal max-w-6xl"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="mtr-modal-head">
                  <div className="min-w-0">
                    <p className="mtr-eyebrow">Monthly timesheet</p>
                    <h3 className="mtr-modal-title truncate">
                      {selectedEmployee.userName}
                    </h3>
                  </div>
                  <button
                    onClick={() => closeEmployeeTimesheet()}
                    className="mtr-icon-btn"
                    aria-label="Close timesheet"
                  >
                    <X size={18} />
                  </button>
                </div>

                <div className="p-5 space-y-4 bg-[#f8f9fc]">
                  {/* summary top cards */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="mtr-stat !bg-white">
                      <p className="mtr-stat-label">Total hours</p>
                      <p className="mtr-stat-value">
                        {selectedEmployee.totalHours}<span>hrs</span>
                      </p>
                    </div>
                    <div className="mtr-stat !bg-white">
                      <p className="mtr-stat-label">
                        <span className="mtr-kpi-dot" style={{ background: "#0A0082" }} />
                        Billable
                      </p>
                      <p className="mtr-stat-value">
                        {selectedEmployee.billableHours}<span>hrs</span>
                      </p>
                    </div>
                    <div className="mtr-stat !bg-white">
                      <p className="mtr-stat-label">
                        <span className="mtr-kpi-dot" style={{ background: "#cbd5e1" }} />
                        Non-billable
                      </p>
                      <p className="mtr-stat-value">
                        {selectedEmployee.nonBillableHours}<span>hrs</span>
                      </p>
                    </div>
                  </div>

                  {/* weeklyBreakdown => render each week with per-day cards */}
                  {selectedEmployee.weeklySummary &&
                    selectedEmployee.weeklySummary.map((week, wIdx) => {
                      // 1. FLATTEN DATA: Collect all entries from all timesheets in this week
                      const allWeekEntries = (week.timesheets || []).flatMap(
                        (ts) =>
                          (ts.entries || []).map((entry) => ({
                            ...entry,
                            // Hoist parent timesheet data into the entry for easy access
                            workDate: ts.workDate,
                            status: ts.status,
                            isHoliday: ts.isHolidayTimesheet,
                          })),
                      );

                      return (
                        <div
                          key={wIdx}
                          className="mtr-card"
                        >
                          {/* Week Header */}
                          <div className="flex flex-col md:flex-row justify-between items-start md:items-center mb-4 gap-3">
                            <div>
                              <div className="text-sm font-bold text-[#0a174e]">
                                Week {week.weekId}{" "}
                                <span className="font-medium text-slate-500">
                                  · {week.startDate} to {week.endDate}
                                </span>
                              </div>
                              <div className="text-xs text-slate-500 mt-0.5">
                                Week total:{" "}
                                <span className="font-semibold text-[#0A0082]">
                                  {week.totalHours} hrs
                                </span>
                              </div>
                            </div>

                            <div className="flex items-center gap-3">
                              <div className="text-xs text-slate-500">
                                Entries:{" "}
                                <span className="font-semibold">
                                  {allWeekEntries.length}
                                </span>
                              </div>
                              {/* Weekly Status Badge */}
                              <span
                                className={`mtr-pill ${
                                  week.weeklyStatus === "APPROVED"
                                    ? "bg-emerald-50 text-emerald-700"
                                    : week.weeklyStatus === "REJECTED"
                                      ? "bg-rose-50 text-rose-700"
                                      : "bg-amber-50 text-amber-700"
                                }`}
                              >
                                {week.weeklyStatus}
                              </span>
                            </div>
                          </div>

                          {/* Per-entry list */}
                          <div className="space-y-2.5">
                            {allWeekEntries.length > 0 ? (
                              allWeekEntries.map((entry, eIdx) => {
                                // 2. MAP DATA: Use the specific keys from your API response

                                // Format Date: "2025-11-10"
                                const dateLabel =
                                  entry.workDate || `Day ${eIdx + 1}`;

                                // Note: API gives IDs (projectId: 12).
                                // Ideally, you need a lookup function here to show names.
                                // For now, showing ID or basic text.
                                const project = getProjectName(entry.projectId);
                                const task = getTaskName(entry.taskId);

                                // Format Time: Extract HH:MM from "2025-11-10T04:30:00"
                                const formatTime = (isoString) =>
                                  isoString
                                    ? isoString.split("T")[1].substring(0, 5)
                                    : "-";
                                const start = formatTime(entry.fromTime);
                                const end = formatTime(entry.toTime);

                                const workLocation =
                                  entry.workLocation || "Office";
                                const description = entry.description || "";
                                const billable = entry.isBillable
                                  ? "Yes"
                                  : "No";
                                const status = entry.status || "Submitted";
                                const hours = entry.hoursWorked || 0;

                                return (
                                  <div
                                    key={eIdx}
                                    className="rounded-lg p-3 border border-[#e8ebf2] border-l-[3px] border-l-[#0A0082] bg-white"
                                  >
                                    <div className="flex justify-between items-center mb-3">
                                      <div>
                                        <div className="text-sm font-semibold text-gray-900">
                                          {dateLabel}
                                        </div>
                                        <div className="text-xs text-gray-500">
                                          {project} — {task}
                                        </div>
                                      </div>

                                      <div className="flex items-center gap-4">
                                        <div className="text-sm font-bold text-[#0A0082] tabular-nums">
                                          {hours} hrs
                                        </div>
                                        <StatusBadge
                                          status={status}
                                          // approvers={1} // API doesn't seem to send approver count in entry, defaulting to 1
                                        />
                                      </div>
                                    </div>

                                    {/* Details Grid */}
                                    <div className="grid grid-cols-1 md:grid-cols-12 gap-2 items-center text-xs text-slate-700">
                                      <div className="md:col-span-3">
                                        <div className="text-xs text-gray-500">
                                          Project
                                        </div>
                                        <div className="font-medium">
                                          {project}
                                        </div>
                                      </div>

                                      <div className="md:col-span-2">
                                        <div className="text-xs text-gray-500">
                                          Task
                                        </div>
                                        <div>{task}</div>
                                      </div>

                                      <div className="md:col-span-2">
                                        <div className="text-xs text-gray-500">
                                          Start
                                        </div>
                                        <div>{start}</div>
                                      </div>

                                      <div className="md:col-span-2">
                                        <div className="text-xs text-gray-500">
                                          End
                                        </div>
                                        <div>{end}</div>
                                      </div>

                                      <div className="md:col-span-2">
                                        <div className="text-xs text-gray-500">
                                          Work Location
                                        </div>
                                        <div>{workLocation}</div>
                                      </div>

                                      <div className="md:col-span-1 text-right">
                                        <div className="text-xs text-gray-500">
                                          Billable
                                        </div>
                                        <div>{billable}</div>
                                      </div>

                                      {/* Description Row */}
                                      {description && (
                                        <div className="md:col-span-12 mt-2 text-xs text-slate-600 bg-[#f8f9fc] p-2.5 rounded-md border border-[#eef0f5]">
                                          <span className="font-semibold">
                                            Description:{" "}
                                          </span>{" "}
                                          {description}
                                        </div>
                                      )}
                                    </div>
                                  </div>
                                );
                              })
                            ) : (
                              <div className="text-center py-4 text-gray-500 text-sm italic">
                                No entries logged for this week.
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}

                  {/* close button */}
                  <div className="flex justify-end">
                    <button
                      onClick={closeEmployeeTimesheet}
                      className="mtr-btn mtr-btn-accent"
                    >
                      Close
                    </button>
                  </div>
                </div>
              </div>
            </div>
          );
        })()}

      {/* User List Modal */}
      {userListModal.isOpen && (
        <div
          className="mtr-modal-backdrop"
          onClick={() => closeUserList()}
        >
          <div
            className="mtr-modal max-w-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mtr-modal-head">
              <h3 className="mtr-modal-title">{userListModal.title}</h3>
              <button
                onClick={() => closeUserList()}
                className="mtr-icon-btn"
                aria-label="Close"
              >
                <X size={18} />
              </button>
            </div>
            <div className="p-4">
              {userListModal.users.length === 0 && (
                <p className="py-6 text-center text-sm text-slate-500">No users to show.</p>
              )}
              <div className="space-y-2">
                {userListModal.users.map((user, idx) => {
                  const initials = user.name
                    .split(" ")
                    .map((n) => n[0])
                    .join("");
                  return (
                    <div
                      key={idx}
                      className="flex justify-between items-center gap-3 px-3 py-2.5 rounded-lg border border-[#eef0f5] hover:bg-[#f8f9fc]"
                    >
                      <div className="flex items-center gap-3">
                        <div className="mtr-avatar-sm !w-9 !h-9 !text-[0.7rem]">
                          {initials}
                        </div>
                        <div>
                          <div className="text-sm font-semibold text-[#0a174e]">
                            {user.name}
                          </div>
                          <div className="text-xs text-slate-500">
                            {user.meta}
                          </div>
                        </div>
                      </div>
                      {user.hours !== null && (
                        <div className="text-sm font-bold text-[#0A0082] tabular-nums">
                          {user.hours} hrs
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Weekly Breakdown Modal (REMOVED - No longer used) */}
    </div>
  );
};

export default ManagerMonthlyReport;

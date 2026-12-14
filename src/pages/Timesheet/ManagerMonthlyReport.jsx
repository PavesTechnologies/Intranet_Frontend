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
import { Bar } from "react-chartjs-2";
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
  Scale,
  TrendingDown,
  TrendingUp,
  Users,
  X,
} from "lucide-react";
import "./ReportTheme.css";
import "./ManagerDashboard.css";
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

// Chart colours: billable / non-billable pair validated for colour-blind
// separation and contrast on white. Brand navy stays for text and accents.
const CHART_BILLABLE = "#3f51c4";
const CHART_NON_BILLABLE = "#d0628f";
const CHART_MUTED = "#c9cfec";
const CHART_GRID = "#eef0f5";
const CHART_TICKS = { color: "#64748b", font: { size: 11 } };
const CHART_TOOLTIP = {
  backgroundColor: "#0a174e",
  padding: 10,
  cornerRadius: 8,
  boxPadding: 4,
  usePointStyle: true,
  titleFont: { size: 12, weight: "600" },
  bodyFont: { size: 12 },
  footerFont: { size: 11, weight: "600" },
};

const fmtH = (n) =>
  Number(n || 0).toLocaleString("en-US", { maximumFractionDigits: 1 });

// Writes the value above the tallest bar only (selective direct label).
const peakLabelPlugin = {
  id: "mmrPeakLabel",
  afterDatasetsDraw(chart) {
    const data = chart.data.datasets?.[0]?.data || [];
    const max = Math.max(0, ...data);
    if (!(max > 0)) return;
    const bar = chart.getDatasetMeta(0).data[data.indexOf(max)];
    if (!bar) return;
    const { ctx } = chart;
    ctx.save();
    ctx.fillStyle = "#0a174e";
    ctx.font = "600 11px Inter, system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(`${fmtH(max)} h`, bar.x, bar.y - 7);
    ctx.restore();
  },
};

// Monthly-hours status bands (same thresholds as before), always shown with a label.
const HOURS_BANDS = [
  { max: 140, label: "Under 140h", short: "Low", color: "#dc2626" },
  { max: 160, label: "140–160h", short: "Below target", color: "#d97706" },
  { max: 170, label: "160–170h", short: "On track", color: "#059669" },
  { max: Infinity, label: "170h+", short: "Full", color: "#2563eb" },
];
const hoursBand = (hours) =>
  HOURS_BANDS.find((b) => Number(hours || 0) < b.max) || HOURS_BANDS[3];

const ProgressRing = ({ value, color, size = 56, stroke = 6 }) => {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const pct = Math.max(0, Math.min(100, Number(value) || 0));
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true" className="shrink-0">
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#eef0f5" strokeWidth={stroke} />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        fill="none"
        stroke={color}
        strokeWidth={stroke}
        strokeLinecap="round"
        strokeDasharray={`${(pct / 100) * c} ${c}`}
        transform={`rotate(-90 ${size / 2} ${size / 2})`}
        style={{ transition: "stroke-dasharray 0.6s ease" }}
      />
    </svg>
  );
};

// Two-part split bar with a 2px gap between the segments.
const SplitBar = ({ billable, nonBillable, height = 10 }) => {
  const total = Number(billable || 0) + Number(nonBillable || 0);
  if (total <= 0) return <div className="mmr-split" style={{ height }} />;
  const b = (Number(billable || 0) / total) * 100;
  return (
    <div className="mmr-split" style={{ height }}>
      {b > 0 && <span style={{ width: `${b}%`, background: CHART_BILLABLE }} />}
      {b < 100 && <span style={{ width: `${100 - b}%`, background: CHART_NON_BILLABLE }} />}
    </div>
  );
};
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
  const [selectedProjectIdx, setSelectedProjectIdx] = useState(0);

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

  // Projects ranked by total hours. Each keeps its original index so the
  // selection follows the project, not its rank.
  const rankedProjects = useMemo(
    () =>
      projectsWithTotals
        .map((p, idx) => ({
          ...p,
          idx,
          billable: Math.max(0, Number(p.billableHours || 0)),
          nonBillable: Math.max(
            0,
            Number(p.totalHours || 0) - Number(p.billableHours || 0),
          ),
        }))
        .sort((a, b) => (b.totalHours || 0) - (a.totalHours || 0)),
    [projectsWithTotals],
  );

  // Horizontal stacked bars: billable + non-billable hours per project.
  // Unselected projects are faded so the drill-down target stands out.
  const projectHoursData = useMemo(() => {
    const fade = (hex, p) => (p.idx === selectedProjectIdx ? hex : `${hex}59`);
    return {
      labels: rankedProjects.map((p) => p.project),
      datasets: [
        {
          label: "Billable",
          data: rankedProjects.map((p) => p.billable),
          backgroundColor: rankedProjects.map((p) => fade(CHART_BILLABLE, p)),
        },
        {
          label: "Non-billable",
          data: rankedProjects.map((p) => p.nonBillable),
          backgroundColor: rankedProjects.map((p) => fade(CHART_NON_BILLABLE, p)),
        },
      ],
    };
  }, [rankedProjects, selectedProjectIdx]);

  const projectHoursOptions = useMemo(
    () => ({
      indexAxis: "y",
      responsive: true,
      maintainAspectRatio: false,
      layout: { padding: { right: 8 } },
      interaction: { mode: "index", axis: "y", intersect: false },
      onClick: (_evt, elements) => {
        if (!elements?.length) return;
        const picked = rankedProjects[elements[0].index];
        if (picked) setSelectedProjectIdx(picked.idx);
      },
      onHover: (evt, elements) => {
        if (evt?.native?.target) {
          evt.native.target.style.cursor = elements?.length ? "pointer" : "default";
        }
      },
      datasets: {
        bar: {
          barThickness: 16,
          borderRadius: 4,
          borderSkipped: false,
          borderColor: "#ffffff",
          borderWidth: { right: 2 },
        },
      },
      plugins: {
        legend: { display: false },
        tooltip: {
          ...CHART_TOOLTIP,
          callbacks: {
            label: (ctx) => ` ${ctx.dataset.label}: ${fmtH(ctx.parsed.x)} hrs`,
            footer: (items) =>
              `Total: ${fmtH(items.reduce((s, i) => s + (i.parsed.x || 0), 0))} hrs`,
          },
        },
      },
      scales: {
        x: {
          stacked: true,
          beginAtZero: true,
          ticks: { ...CHART_TICKS, maxTicksLimit: 6 },
          grid: { color: CHART_GRID },
          border: { display: false },
        },
        y: {
          stacked: true,
          grid: { display: false },
          border: { display: false },
          ticks: {
            ...CHART_TICKS,
            color: "#334155",
            callback: function (value) {
              const label = String(this.getLabelForValue(value) ?? "");
              return label.length > 24 ? `${label.slice(0, 23)}…` : label;
            },
          },
        },
      },
    }),
    [rankedProjects],
  );

  // Daily contribution: one series, the busiest day emphasised.
  const dailyEntries = useMemo(
    () =>
      Object.entries(apiData?.weeklySummary || {}).map(([day, hours]) => ({
        day,
        label: day.charAt(0) + day.slice(1, 3).toLowerCase(),
        hours: Number(hours || 0),
      })),
    [apiData],
  );
  const dailyTotal = dailyEntries.reduce((s, d) => s + d.hours, 0);
  const dailyPeak = dailyEntries.reduce(
    (best, d) => (d.hours > (best?.hours ?? 0) ? d : best),
    null,
  );
  const dailyActiveDays = dailyEntries.filter((d) => d.hours > 0).length;

  const dailyBarData = useMemo(() => {
    const max = Math.max(0, ...dailyEntries.map((d) => d.hours));
    return {
      labels: dailyEntries.map((d) => d.label),
      datasets: [
        {
          label: "Team hours",
          data: dailyEntries.map((d) => d.hours),
          backgroundColor: dailyEntries.map((d) =>
            d.hours > 0 && d.hours === max ? CHART_BILLABLE : CHART_MUTED,
          ),
          hoverBackgroundColor: CHART_BILLABLE,
          borderRadius: 4,
          borderSkipped: "start",
          maxBarThickness: 38,
        },
      ],
    };
  }, [dailyEntries]);

  const dailyBarOptions = useMemo(
    () => ({
      responsive: true,
      maintainAspectRatio: false,
      layout: { padding: { top: 22, left: 4, right: 4 } },
      onClick: (_evt, elements) => {
        if (!elements?.length) return;
        const entry = dailyEntries[elements[0].index];
        if (!entry) return;
        dispatch({
          type: "OPEN_USERLIST",
          title: `Daily breakdown — ${entry.day.charAt(0)}${entry.day.slice(1).toLowerCase()}`,
          users: [
            { name: "Team total", hours: entry.hours, meta: `${fmtH(entry.hours)}h logged by the team` },
          ],
        });
      },
      onHover: (evt, elements) => {
        if (evt?.native?.target) {
          evt.native.target.style.cursor = elements?.length ? "pointer" : "default";
        }
      },
      plugins: {
        legend: { display: false },
        tooltip: {
          ...CHART_TOOLTIP,
          callbacks: { label: (ctx) => ` ${fmtH(ctx.parsed.y)} hrs` },
        },
      },
      scales: {
        y: {
          beginAtZero: true,
          ticks: { ...CHART_TICKS, maxTicksLimit: 5 },
          grid: { color: CHART_GRID },
          border: { display: false },
        },
        x: {
          grid: { display: false },
          border: { color: "#e2e8f0" },
          ticks: { ...CHART_TICKS, maxRotation: 0, autoSkip: false },
        },
      },
    }),
    [dailyEntries],
  );

  const selectedProject =
    projectsWithTotals[selectedProjectIdx] || projectsWithTotals[0] || null;
  const selectedProjectTotal = selectedProject ? selectedProject.totalHours : 0;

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
  if (isLoading) {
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

  if (error || !apiData) {
    return (
      <div className="mtr-shell">
        <div className="mtr-page">
          {!canViewFinance && (
            <button className="mtr-back" onClick={() => navigate(-1)}>
              <ArrowLeft size={16} /> Back
            </button>
          )}
          <div className="mtr-card">
            <div className="mtr-empty">
              <span
                className={`mtr-empty-icon ${error ? "!bg-red-50 !text-red-600" : ""}`}
              >
                <AlertTriangle size={20} />
              </span>
              <strong>
                {error ? "Couldn't load the team report" : "No data available"}
              </strong>
              {error
                ? error.message || "Something went wrong."
                : "There is no report data for this period."}
            </div>
          </div>
        </div>
      </div>
    );
  }

  const initialsOf = (name = "") =>
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((w) => w.charAt(0).toUpperCase())
      .join("") || "?";
  const appliedMonthName = monthOptions.find((m) => m.value === appliedMonth)?.name;
  const splitTotal = Number(totalBillable) + Number(totalNonBillable);
  const billablePct = splitTotal > 0 ? (Number(totalBillable) / splitTotal) * 100 : 0;
  const utilization = Number(apiData.billablePercentage || 0);
  const avgBillable = Number(
    apiData?.projectHoursSummary?.averageBillablePercentage ?? 0,
  );
  const selBillable = Math.max(0, Number(selectedProject?.billableHours || 0));
  const selNonBillable = Math.max(
    0,
    Number(selectedProject?.totalHours || 0) - selBillable,
  );
  const selBillablePct =
    selBillable + selNonBillable > 0
      ? (selBillable / (selBillable + selNonBillable)) * 100
      : 0;
  const selectedMembers = [...(selectedProject?.members || [])].sort(
    (a, b) => (b.hours || 0) - (a.hours || 0),
  );
  const memberMax = Math.max(1, ...selectedMembers.map((m) => Number(m.hours || 0)));
  const pendingCount = state.pendingTimesheets.length;
  const expectedHours = Number(apiData.expectedHours || 176);
  const teamSize = employeeMonthlyData?.length ?? 0;
  const projectChartHeight = Math.max(200, rankedProjects.length * 38 + 40);

  const sectionHead = ({ icon: Icon, title, sub, right }) => (
    <div className="mmr-head">
      <div className="min-w-0 flex items-start gap-2.5">
        <span className="mmr-head-icon">
          <Icon aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <h2 className="mmr-head-title">{title}</h2>
          {sub && <p className="mmr-head-sub">{sub}</p>}
        </div>
      </div>
      {right}
    </div>
  );

  const SplitLegend = () => (
    <div className="mmr-legend">
      <span><i style={{ background: CHART_BILLABLE }} />Billable</span>
      <span><i style={{ background: CHART_NON_BILLABLE }} />Non-billable</span>
    </div>
  );

  // --- JSX ---
  return (
    <div className="mtr-shell mmr">
      <div className="mtr-page">
        {!canViewFinance && (
          <button className="mtr-back" onClick={() => navigate(-1)}>
            <ArrowLeft size={16} /> Back
          </button>
        )}

        {/* ---------- Header ---------- */}
        <header className="mmr-header">
          <div className="min-w-0">
            <p className="mmr-eyebrow">Timesheets · Team report</p>
            <h1 className="mmr-title">Manager Dashboard</h1>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <div className="relative">
                <button
                  type="button"
                  className="mmr-chip mmr-chip-btn"
                  onClick={() => setIsFilterOpen(!isFilterOpen)}
                  aria-expanded={isFilterOpen}
                  aria-haspopup="dialog"
                  title="Change report month"
                >
                  <CalendarDays size={14} />
                  {appliedMonthName} {appliedYear}
                  <ChevronDown
                    size={14}
                    className={`transition-transform ${isFilterOpen ? "rotate-180" : ""}`}
                  />
                </button>

                {isFilterOpen && (
                  <div className="mtr-popover" role="dialog" aria-label="Select report month">
                    <div className="mb-3 flex items-center justify-between">
                      <p className="text-sm font-bold text-slate-900">Report month</p>
                      <button
                        type="button"
                        className="mtr-icon-btn"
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
              {apiData.dateRange?.startDate && apiData.dateRange?.endDate && (
                <span className="mmr-chip mmr-chip-muted">
                  {apiData.dateRange.startDate} – {apiData.dateRange.endDate}
                </span>
              )}
              <span className="mmr-chip mmr-chip-muted">
                <Users size={13} />
                {teamSize} {teamSize === 1 ? "member" : "members"}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className="mmr-btn mmr-btn-ghost"
              onClick={sendMailPDF}
              disabled={mailLoading}
            >
              <Mail size={15} />
              {mailLoading ? "Sending..." : "Email Report"}
            </button>
            <button
              type="button"
              className="mmr-btn mmr-btn-primary"
              onClick={() => generateManagerPDF(apiData)}
            >
              <Download size={15} />
              Download PDF
            </button>
          </div>
        </header>

        {/* ---------- KPIs (click to jump to the related section) ---------- */}
        <div className="mmr-kpis">
          <button type="button" className="mmr-kpi" onClick={() => scrollToSection(lineSectionRef)}>
            <div className="mmr-kpi-label">
              <Clock3 aria-hidden="true" /> Team hours
            </div>
            <p className="mmr-kpi-value">
              {fmtH(totalMonthlyHours)}<span>hrs</span>
            </p>
            <SplitBar billable={totalBillable} nonBillable={totalNonBillable} height={8} />
            <div className="mmr-kpi-foot">
              <span><i style={{ background: CHART_BILLABLE }} />{fmtH(totalBillable)} billable</span>
              <span><i style={{ background: CHART_NON_BILLABLE }} />{fmtH(totalNonBillable)} non-billable</span>
            </div>
          </button>

          <button type="button" className="mmr-kpi" onClick={() => scrollToSection(projectAllocationRef)}>
            <div className="mmr-kpi-label">
              <FolderKanban aria-hidden="true" /> Active projects
            </div>
            <p className="mmr-kpi-value">
              {apiData.uniqueProjectCount ?? 0}
              <span>{apiData.uniqueProjectCount === 1 ? "project" : "projects"}</span>
            </p>
            <div className="mmr-kpi-foot mmr-kpi-foot-stack">
              <span>{projectsWithTotals.length} with logged hours</span>
              <span>{teamSize} team {teamSize === 1 ? "member" : "members"}</span>
            </div>
          </button>
        </div>
      </div>
    </div>
  );

          <button
            type="button"
            className="mmr-kpi mmr-kpi-ring"
            onClick={() => scrollToSection(projectBarSectionRef)}
          >
            <div className="min-w-0 flex-1">
              <div className="mmr-kpi-label">
                <Gauge aria-hidden="true" /> Project utilization
              </div>
              <p className="mmr-kpi-value">
                {utilization.toFixed(1)}<span>%</span>
              </p>
              <p className="mmr-kpi-note">Billable share of team hours</p>
            </div>
            <ProgressRing value={utilization} color={CHART_BILLABLE} />
          </button>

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
            className="mmr-kpi mmr-kpi-ring"
            onClick={() => scrollToSection(employeeOverviewRef)}
          >
            <div className="min-w-0 flex-1">
              <div className="mmr-kpi-label">
                <Percent aria-hidden="true" /> Avg. billable
              </div>
              <p className="mmr-kpi-value">
                {fmtH(avgBillable)}<span>%</span>
              </p>
              <p className="mmr-kpi-note">Average across projects</p>
            </div>
            <ProgressRing value={avgBillable} color={CHART_NON_BILLABLE} />
          </button>
        }
      />,
    );

        {/* ---------- Daily contribution + overall split ---------- */}
        <div ref={lineSectionRef} className="mmr-grid-main scroll-mt-4">
          <section className="mmr-card">
            {sectionHead({
              icon: BarChart3,
              title: "Daily contribution",
              sub:
                dailyTotal > 0
                  ? `Team hours by weekday · busiest day ${dailyPeak?.label} (${fmtH(dailyPeak?.hours)} hrs). Click a bar for details.`
                  : "Team hours by weekday.",
            })}
            {dailyTotal > 0 ? (
              <div className="h-64">
                <Bar data={dailyBarData} options={dailyBarOptions} plugins={[peakLabelPlugin]} />
              </div>
            ) : (
              <div className="mmr-empty">
                <span className="mmr-empty-icon"><BarChart3 size={18} /></span>
                <strong>No hours logged for {appliedMonthName} {appliedYear}</strong>
                <span>Daily totals appear here once the team submits timesheets.</span>
              </div>
            )}
            {dailyTotal > 0 && (
              <div className="mmr-mini-stats">
                <div><span>Total</span><b>{fmtH(dailyTotal)} hrs</b></div>
                <div><span>Active days</span><b>{dailyActiveDays} / {dailyEntries.length}</b></div>
                <div><span>Avg per active day</span><b>{fmtH(dailyActiveDays ? dailyTotal / dailyActiveDays : 0)} hrs</b></div>
              </div>
            )}
          </section>

          <section className="mmr-card">
            {sectionHead({
              icon: Scale,
              title: "Billable vs non-billable",
              sub: "Overall team split for the month.",
            })}
            <div className="flex items-baseline gap-2">
              <span className="mmr-hero-num">{billablePct.toFixed(1)}%</span>
              <span className="text-sm text-slate-500">billable</span>
            </div>
            <div className="mt-3">
              <SplitBar billable={totalBillable} nonBillable={totalNonBillable} height={14} />
            </div>
            <div className="mt-4 flex flex-col gap-2">
              <button type="button" className="mmr-split-row" onClick={showBillableUsers}>
                <span className="mmr-split-key"><i style={{ background: CHART_BILLABLE }} />Billable</span>
                <span className="mmr-split-val">
                  {fmtH(totalBillable)} hrs
                  <em>{splitTotal > 0 ? billablePct.toFixed(0) : 0}%</em>
                </span>
                <ArrowRight size={14} className="text-slate-400" />
              </button>
              <button type="button" className="mmr-split-row" onClick={showNonBillableUsers}>
                <span className="mmr-split-key"><i style={{ background: CHART_NON_BILLABLE }} />Non-billable</span>
                <span className="mmr-split-val">
                  {fmtH(totalNonBillable)} hrs
                  <em>{splitTotal > 0 ? (100 - billablePct).toFixed(0) : 0}%</em>
                </span>
                <ArrowRight size={14} className="text-slate-400" />
              </button>
            </div>
            <p className="mt-auto pt-4 text-xs text-slate-500">
              Select a row to see each member's hours.
            </p>
          </section>
        </div>

        {/* ---------- Projects: ranked hours + drill-down ---------- */}
        <div ref={projectAllocationRef} className="mmr-grid-projects scroll-mt-4">
          <section ref={projectBarSectionRef} className="mmr-card">
            {sectionHead({
              icon: FolderKanban,
              title: "Hours by project",
              sub: "Ranked by total hours. Click a project to inspect it.",
              right: projectsWithTotals.length > 0 && <SplitLegend />,
            })}
            {projectsWithTotals.length === 0 ? (
              <div className="mmr-empty">
                <span className="mmr-empty-icon"><FolderKanban size={18} /></span>
                <strong>No project hours</strong>
                <span>No project time was logged by the team for this month.</span>
              </div>
            ) : (
              <div style={{ height: projectChartHeight }}>
                <Bar data={projectHoursData} options={projectHoursOptions} />
              </div>
            )}
          </section>

          <section className="mmr-card">
            {sectionHead({
              icon: Users,
              title: "Project drill-down",
              sub: "Who worked on the selected project.",
            })}
            {selectedProject ? (
              <>
                <FilterListbox
                  options={rankedProjects.map((p) => ({ value: p.idx, label: p.project }))}
                  value={selectedProjectIdx}
                  onChange={(v) => setSelectedProjectIdx(Number(v))}
                />
                <div className="mmr-mini-stats mt-3">
                  <div><span>Total</span><b>{fmtH(selectedProjectTotal)} hrs</b></div>
                  <div><span>Billable</span><b>{selBillablePct.toFixed(0)}%</b></div>
                  <div><span>Members</span><b>{selectedMembers.length}</b></div>
                </div>
                <div className="mt-3">
                  <SplitBar billable={selBillable} nonBillable={selNonBillable} height={10} />
                  <div className="mmr-kpi-foot mt-1.5">
                    <span><i style={{ background: CHART_BILLABLE }} />{fmtH(selBillable)} billable</span>
                    <span><i style={{ background: CHART_NON_BILLABLE }} />{fmtH(selNonBillable)} non-billable</span>
                  </div>
                </div>
                <ul className="mmr-members">
                  {selectedMembers.map((m, i) => {
                    const b = Math.max(0, Number(m.billableHours || 0));
                    const nb = Math.max(0, Number(m.nonBillableHours || 0));
                    const scale = 100 / memberMax;
                    return (
                      <li key={`${m.name}-${i}`}>
                        <span className="mtr-avatar-sm !w-8 !h-8 !text-[0.65rem] shrink-0">
                          {initialsOf(m.name)}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-baseline justify-between gap-2">
                            <span className="mmr-member-name" title={m.name}>{m.name}</span>
                            <span className="mmr-member-hours">{fmtH(m.hours)} h</span>
                          </div>
                          <div className="mmr-member-bar" title={`${fmtH(b)}h billable · ${fmtH(nb)}h non-billable`}>
                            {b > 0 && <span style={{ width: `${b * scale}%`, background: CHART_BILLABLE }} />}
                            {nb > 0 && <span style={{ width: `${nb * scale}%`, background: CHART_NON_BILLABLE }} />}
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ul>
                <button
                  type="button"
                  className="mtr-link-btn mt-3"
                  onClick={() => showProjectAllocationDetails(selectedProject)}
                >
                  Member details <ArrowRight size={12} />
                </button>
              </>
            ) : (
              <div className="mmr-empty">
                <span className="mmr-empty-icon"><Users size={18} /></span>
                <strong>No project selected</strong>
                <span>Projects appear here once hours are logged.</span>
              </div>
            )}
          </section>
        </div>

        {/* ---------- Employee overview ---------- */}
        <section ref={employeeOverviewRef} className="mmr-card scroll-mt-4">
          {sectionHead({
            icon: Users,
            title: "Employee monthly overview",
            sub: `Hours against the ${fmtH(expectedHours)}h monthly target. Select an employee for their timesheet.`,
            right: teamSize > 0 && (
              <div className="mmr-legend">
                {HOURS_BANDS.map((b) => (
                  <span key={b.label}><i style={{ background: b.color }} />{b.label}</span>
                ))}
              </div>
            ),
          })}
          {teamSize > 0 ? (
            <div className="mmr-employees">
              {employeeMonthlyData.map((employee, idx) => {
                const band = hoursBand(employee.totalHours);
                const pct = Math.min(100, (Number(employee.totalHours || 0) / expectedHours) * 100);
                return (
                  <button
                    type="button"
                    key={idx}
                    onClick={() => showEmployeeTimesheet(employee)}
                    className="mmr-employee"
                    title={`View ${employee.userName}'s timesheet`}
                  >
                    <span className="mtr-avatar-sm !w-9 !h-9 !text-[0.7rem] shrink-0">
                      {initialsOf(employee.userName)}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center justify-between gap-2">
                        <span className="mmr-member-name">{employee.userName}</span>
                        <span className="mmr-band" style={{ color: band.color }}>
                          <i style={{ background: band.color }} />
                          {band.short}
                        </span>
                      </span>
                      <span className="mmr-progress">
                        <span style={{ width: `${pct}%`, background: band.color }} />
                      </span>
                      <span className="mmr-employee-hours">
                        <b>{fmtH(employee.totalHours)}</b> / {fmtH(expectedHours)} hrs
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="mmr-empty">
              <span className="mmr-empty-icon"><Users size={18} /></span>
              <strong>No employee data</strong>
              <span>Employee-level monthly data is not available in this report.</span>
            </div>
          )}
        </section>

        {/* ---------- Team insights ---------- */}
        <section className="mmr-card">
          {sectionHead({
            icon: Lightbulb,
            title: "Team insights",
            sub: "Capacity signals for the selected month.",
          })}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
            <div className="mtr-insight">
              <div className="mtr-insight-head">
                <span className="mtr-insight-icon bg-amber-50 text-amber-700"><Hourglass /></span>
                Pending timesheets
              </div>
              <div>
                <p className="mmr-kpi-value">{pendingCount}</p>
                <p className="mtr-tile-meta mt-1">Awaiting submission</p>
              </div>
              <button type="button" onClick={showPendingUsers} className="mtr-link-btn">
                View users <ArrowRight size={12} />
              </button>
            </div>

            <div className="mtr-insight">
              <div className="mtr-insight-head">
                <span className="mtr-insight-icon bg-slate-100 text-slate-600"><TrendingDown /></span>
                Underutilized
                <span className="mtr-badge ml-auto">{underutilized.length}</span>
              </div>
              {underutilized.length > 0 ? (
                <ul className="mtr-insight-list">
                  {underutilized.map((u, idx) => (
                    <li key={idx}><span className="truncate">{u.name}</span></li>
                  ))}
                </ul>
              ) : (
                <p className="mtr-tile-meta">None identified</p>
              )}
              <button type="button" onClick={showUnderutilizedUsers} className="mtr-link-btn">
                View all <ArrowRight size={12} />
              </button>
            </div>

            <div className="mtr-insight">
              <div className="mtr-insight-head">
                <span className="mtr-insight-icon bg-rose-50 text-rose-700"><TrendingUp /></span>
                Overworked
                <span className="mtr-badge ml-auto">{overworked.length}</span>
              </div>
              <p className="mt-2 line-clamp-2 min-h-[2rem] text-xs text-slate-600">
                {c.names.length ? c.names.slice(0, 3).join(", ") + (c.names.length > 3 ? ` +${c.names.length - 3}` : "") : c.empty}
              </p>
              <button type="button" onClick={c.onView} className="mt-1 inline-flex items-center gap-1 self-start text-[11px] font-semibold text-[#0A0082] hover:underline">
                View all <ArrowRight size={12} aria-hidden="true" />
              </button>
            </div>

            <div className="mtr-insight !bg-[#f8f9fc]">
              <div className="mtr-insight-head">
                <span className="mtr-insight-icon bg-[#0A0082]/[0.08] text-[#0A0082]"><Lightbulb /></span>
                Key actions
              </div>
              <ul className="mtr-insight-list !max-h-none">
                {underutilized.length > 0 && (
                  <li>Review capacity for {underutilized.length} member(s)</li>
                )}
                {overworked.length > 0 && (
                  <li>Redistribute workload for {overworked.length} member(s)</li>
                )}
                {pendingCount > 0 && (
                  <li>Follow up on {pendingCount} missing timesheet(s)</li>
                )}
                {underutilized.length === 0 && overworked.length === 0 && pendingCount === 0 && (
                  <li>Team capacity is well-balanced — keep monitoring trends</li>
                )}
              </ul>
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

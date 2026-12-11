import React, { useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import {
  CheckCircle2,
  Eye,
  AlertCircle,
  MailCheck,
  Receipt,
  CalendarDays,
  LayoutDashboard,
  ListChecks,
} from "lucide-react";

import PageHeader from "../../../components/ui/PageHeader";
import SearchInput from "../../../components/filter/Searchbar";
import { PageCard } from "../../../components/Cards/PageCard";
import ARKPIStatusTabs from "../components/common/ARKPIStatusTabs";
import ARTabs from "../components/common/ARTabs";
import ARClearFiltersButton from "../components/common/ARClearFiltersButton";
import ARFilterSelect, { buildFilterOptions } from "../components/common/ARFilterSelect";
import useTableSort, { toSortNumber, toSortTime } from "../hooks/useTableSort";
import { cn } from "@/lib/utils";
import Loader from "../../../components/ui/Loader";
import StatusBadge from "../../../components/status/statusbadge";
import Pagination from "../../../components/Pagination/pagination";
import ConfirmationModal from "../../../components/confirmation_modal/ConfirmationModal";
import { showStatusToast } from "../../../components/toastfy/toast";
import ARTable from "../components/common/ARTable";
import InvoicePipelineOverview from "../components/invoice/InvoicePipelineOverview";
import ActionMenu from "../components/common/ActionMenu";

import { formatCurrency, formatDisplayDate } from "../utils/format";
import {
  getInvoiceGenerationWorkspace,
  getInvoiceErrorMessage,
  getInvoiceDeliveryErrorMessage,
  submitInvoiceForApproval,
  sendInvoiceToClient,
  getInvoiceDeliveries,
  toDeliveryState,
} from "../services/invoiceService";
import {
  loadDemoDeliveryMap,
  saveDemoDelivery,
  DEMO_DELIVERY_STATUS,
  DEMO_SENT_BY,
} from "../utils/invoiceDemoData";
import { interpretSendResult, describeDelivery, DELIVERY_OUTCOME } from "../utils/invoiceDelivery";
import { getOutstandingReceivables } from "../services/receivableService";

/**
 * invoiceId → delivery entry. Locally recorded send outcomes (e.g. "Simulated - no email sent")
 * are the base; an invoice with a backend receivable was really sent, so that wins.
 * A receivables failure must not break the workspace — fall back to the local entries.
 */
const loadSentDeliveryMap = async () => {
  const local = loadDemoDeliveryMap();
  try {
    const receivables = await getOutstandingReceivables();
    const sent = Object.fromEntries(
      (Array.isArray(receivables) ? receivables : [])
        .filter((r) => r?.invoiceId)
        .map((r) => [r.invoiceId, { ...local[r.invoiceId], deliveryStatus: DEMO_DELIVERY_STATUS.SENT_TO_CLIENT }])
    );
    return { ...local, ...sent };
  } catch (err) {
    console.error("[InvoiceGeneration] Error loading receivables:", err);
    return local;
  }
};

/** Statuses that still offer Send — a delivered invoice should no longer be in one of these. */
const AWAITING_SEND_STATUSES = ["APPROVED", "READY_TO_SEND"];

/**
 * Delivery history of the given invoice: a SENT delivery entry when the
 * backend recorded a successful send, otherwise null (or on any error).
 */
const fetchSentDelivery = async (invoiceId) => {
  try {
    const state = toDeliveryState(await getInvoiceDeliveries(invoiceId));
    return state.deliveryStatus === DEMO_DELIVERY_STATUS.SENT_TO_CLIENT
      ? { deliveryStatus: DEMO_DELIVERY_STATUS.SENT_TO_CLIENT, sentAt: state.sentAt, recipientEmail: state.recipientEmail }
      : null;
  } catch (err) {
    console.error("[InvoiceGeneration] Error loading delivery history:", err);
    return null;
  }
};

/**
 * An APPROVED / READY_TO_SEND row whose delivery history already holds a SENT
 * delivery was delivered (e.g. sent before the backend moved invoices to SENT
 * on delivery), so it is shown as SENT and no longer offers Send. Display only:
 * the stored invoice status is not changed.
 */
const reconcileSentRows = async (rows) => {
  const candidates = (rows || []).filter(
    (r) => r?.invoiceId && AWAITING_SEND_STATUSES.includes(String(r.workspaceStatus || "").toUpperCase())
  );
  const found = await Promise.all(candidates.map((r) => fetchSentDelivery(r.invoiceId)));
  const sent = {};
  candidates.forEach((r, i) => {
    if (found[i]) sent[r.invoiceId] = found[i];
  });
  return { rows: markRowsSent(rows || [], sent), sent };
};

const markRowsSent = (rows, sent) =>
  rows.map((r) => (r?.invoiceId && sent[r.invoiceId] ? { ...r, workspaceStatus: "SENT", invoiceStatus: "SENT" } : r));

const PAGE_SIZE = 6;
const RECEIVABLES_PATH = "/account-receivable/receivables";

const PIPELINE_STAGES = [
  { key: "READY_FOR_INVOICE", label: "Ready for Invoice", countKey: "readyForInvoiceCount" },
  { key: "GENERATED", label: "Generated", countKey: "generatedCount" },
  { key: "PENDING_APPROVAL", label: "Pending Approval", countKey: "pendingApprovalCount" },
  { key: "APPROVED", label: "Approved", countKey: "approvedCount" },
  { key: "REJECTED", label: "Rejected", countKey: "rejectedCount" },
  { key: "INVOICED", label: "Invoiced", countKey: "invoicedCount" },
];

// Pipeline order, so "Status" sorts by stage rather than alphabetically.
const STAGE_ORDER = Object.fromEntries(
  ["READY_FOR_TAX", "TAX_COMPLETED", ...PIPELINE_STAGES.map((s) => s.key)].map((k, i) => [k, i])
);
const stageRank = (item) => {
  const raw = String(item.workspaceStatus || item.invoiceStatus || "").toUpperCase();
  return STAGE_ORDER[raw === "SENT" ? "INVOICED" : raw] ?? raw;
};

// Column key → raw value to sort on (the table cells themselves are JSX).
const SORT_ACCESSORS = {
  invoiceNumber: (item) => item.invoiceNumber || item.snapshotNumber || item.billingScheduleNumber,
  client: (item) => item.projectName || item.clientName,
  billingPeriod: (item) => toSortTime(item.billingPeriodStart) ?? item.billingPeriod,
  dates: (item) => toSortTime(item.dueDate) ?? toSortTime(item.invoiceDate),
  grandTotal: (item) => toSortNumber(item.grandTotal ?? item.amount),
  status: stageRank,
};

const PIPELINE_EMPTY_MESSAGES = {
  ALL: "No invoice records available in workspace.",
  READY_FOR_INVOICE: "No candidates currently ready for invoice generation.",
  GENERATED: "No generated invoices awaiting review or approval.",
  PENDING_APPROVAL: "No invoices currently pending approval.",
  APPROVED: "No approved invoices awaiting client delivery.",
  REJECTED: "No rejected invoices requiring correction.",
  INVOICED: "No finalized invoiced records.",
};

export default function InvoiceGeneration() {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();

  // Page sections: Overview (summary, lifecycle, insights) and the Invoice
  // Pipeline list. Kept in the URL (?view=invoices) so back/refresh keep it.
  const view = searchParams.get("view") === "invoices" ? "invoices" : "overview";
  const setView = (next) =>
    setSearchParams(
      (prev) => {
        const params = new URLSearchParams(prev);
        if (next === "overview") params.delete("view");
        else params.set("view", next);
        return params;
      },
      { replace: true }
    );

  const [workspaceItems, setWorkspaceItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);

  // Pagination state
  const [currentPage, setCurrentPage] = useState(1);

  // Confirmation modal states
  const [submitTarget, setSubmitTarget] = useState(null);
  const [submitLoading, setSubmitLoading] = useState(false);
  const [sendTarget, setSendTarget] = useState(null);
  const [sendLoading, setSendLoading] = useState(false);

  // Delivery map: invoiceId → { deliveryStatus }, derived from backend receivables
  const [deliveryMap, setDeliveryMap] = useState({});

  // Filters
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  // List scope tabs: ALL, OPEN (not yet delivered) or INVOICED. The exact
  // stage is picked with the Status filter.
  const [scope, setScope] = useState("ALL");
  const [clientFilter, setClientFilter] = useState("ALL");

  const handleKpiClick = (type) => {
    if (type === "TOTAL" || type === "ALL") {
      setStatusFilter("ALL");
      setScope("ALL");
    } else {
      setStatusFilter(type);
      setScope(type === "INVOICED" ? "INVOICED" : "OPEN");
    }
  };

  // A stage picked on the Overview opens the list already filtered to it.
  const openStageInList = (type) => {
    handleKpiClick(type);
    setView("invoices");
  };

  // Route forwarder: if snapshotId or occurrenceId / billingScheduleId is provided as a query parameter or state,
  // forward to the dedicated invoice-generation detail workflow
  const targetSnapshotId =
    searchParams.get("snapshotId") ||
    location.state?.snapshotId ||
    null;

  const targetOccurrenceId =
    searchParams.get("occurrenceId") ||
    searchParams.get("billingScheduleId") ||
    location.state?.occurrenceId ||
    location.state?.billingScheduleId ||
    null;

  useEffect(() => {
    if (targetSnapshotId) {
      navigate(`/account-receivable/invoice-generation/${targetSnapshotId}`, {
        replace: true,
        state: {
          from: "invoice-generation",
          source: "invoice-generation",
        },
      });
    } else if (targetOccurrenceId) {
      navigate(`/account-receivable/invoice-generation/occurrence/${targetOccurrenceId}`, {
        replace: true,
        state: {
          from: "invoice-generation",
          source: "invoice-generation",
        },
      });
    }
  }, [targetSnapshotId, targetOccurrenceId, navigate]);

  const loadData = async (isManualRefresh = false) => {
    if (isManualRefresh) setRefreshing(true);

    setLoading(true);
    setError(null);

    try {
      const { rows: rawRows } = await getInvoiceGenerationWorkspace();
      const [{ rows, sent }, deliveryMapFromReceivables] = await Promise.all([
        reconcileSentRows(rawRows),
        loadSentDeliveryMap(),
      ]);

      setWorkspaceItems(rows);

      // Re-sync delivery state from the backend on each data refresh
      setDeliveryMap({ ...deliveryMapFromReceivables, ...sent });

      if (isManualRefresh) {
        showStatusToast(
          "Invoice generation workspace refreshed.",
          "success"
        );
      }
    } catch (err) {
      console.error("[InvoiceGeneration] Error loading workspace:", err);

      const message = getInvoiceErrorMessage(
        err,
        "Failed to load invoice generation workspace."
      );

      setError(message);
      showStatusToast(message, "error");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleGenerateInvoice = (item) => {
    if (item.snapshotId || item.billingSnapshotId) {
      const sId = item.snapshotId || item.billingSnapshotId;
      navigate(`/account-receivable/invoice-generation/${sId}`, {
        state: {
          from: "invoice-generation",
          source: "invoice-generation",
          snapshotId: sId,
          item,
        },
      });
    } else if (item.billingScheduleId || item.occurrenceId) {
      const occId = item.billingScheduleId || item.occurrenceId;
      navigate(`/account-receivable/invoice-generation/occurrence/${occId}`, {
        state: {
          from: "invoice-generation",
          source: "invoice-generation",
          occurrenceId: occId,
          billingScheduleId: occId,
          item,
        },
      });
    } else {
      showStatusToast("Identifier is missing for invoice generation.", "error");
    }
  };

  const handleViewInvoice = (inv) => {
    if (inv.invoiceId) {
      navigate(`/account-receivable/invoices/${inv.invoiceId}`, {
        state: {
          from: "invoice-generation",
          source: "invoice-generation",
        },
      });
      return;
    }

    if (inv.snapshotId || inv.billingSnapshotId) {
      const sId = inv.snapshotId || inv.billingSnapshotId;
      navigate(`/account-receivable/invoices/${sId}`, {
        state: {
          from: "invoice-generation",
          source: "invoice-generation",
        },
      });
      return;
    }

    if (inv.billingScheduleId || inv.occurrenceId) {
      const occId = inv.billingScheduleId || inv.occurrenceId;
      navigate(`/account-receivable/invoices/occurrence/${occId}`, {
        state: {
          from: "invoice-generation",
          source: "invoice-generation",
        },
      });
      return;
    }

    showStatusToast(
      "Identifier is missing for this invoice.",
      "error"
    );
  };

  // Filtered invoices/workspace rows
  const filteredInvoices = useMemo(() => {
    return workspaceItems.filter((item) => {
      const wsStatus = (item.workspaceStatus || item.invoiceStatus || "").toUpperCase();

      const isInvoiced = wsStatus === "INVOICED" || wsStatus === "SENT";
      if (scope === "OPEN" && isInvoiced) return false;
      if (scope === "INVOICED" && !isInvoiced) return false;

      // Status filter against authoritative workspaceStatus
      if (statusFilter !== "ALL") {
        // "Invoiced" covers invoices delivered to the client (backend status SENT).
        const matches = wsStatus === statusFilter || (statusFilter === "INVOICED" && wsStatus === "SENT");
        if (!matches) return false;
      }

      if (clientFilter !== "ALL" && item.clientName !== clientFilter) return false;

      // Search query supports invoice number, project name, client name, snapshot number, and schedule reference
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();

        const num = (item.invoiceNumber || "").toLowerCase();
        const client = (item.clientName || "").toLowerCase();
        const project = (item.projectName || "").toLowerCase();
        const snapNum = (item.snapshotNumber || "").toLowerCase();
        const schedId = (item.billingScheduleId ? String(item.billingScheduleId) : "").toLowerCase();
        const schedRef = (
          item.billingScheduleNumber ||
          item.scheduleReference ||
          item.reference ||
          (item.periodNumber ? `period ${item.periodNumber}` : "") ||
          ""
        ).toLowerCase();
        const period = (item.billingPeriod || "").toLowerCase();

        const matches =
          num.includes(q) ||
          client.includes(q) ||
          project.includes(q) ||
          snapNum.includes(q) ||
          schedId.includes(q) ||
          schedRef.includes(q) ||
          period.includes(q);

        if (!matches) return false;
      }

      return true;
    });
  }, [workspaceItems, scope, statusFilter, clientFilter, searchQuery]);

  const clientOptions = useMemo(() => buildFilterOptions(workspaceItems, (item) => item.clientName), [workspaceItems]);

  const { sortedItems: sortedInvoices, sortConfig, requestSort, sortableColumns } = useTableSort(
    filteredInvoices,
    SORT_ACCESSORS
  );

  // Stage counts / values for the overview and the status tabs.
  // Values are summed in the workspace's main currency only, so mixed currencies are never added together.
  const kpis = useMemo(() => {
    const currencyCounts = {};
    workspaceItems.forEach((r) => {
      const c = String(r.currency || "USD").toUpperCase();
      currencyCounts[c] = (currencyCounts[c] || 0) + 1;
    });
    const currencies = Object.keys(currencyCounts);
    const currency = currencies.sort((a, b) => currencyCounts[b] - currencyCounts[a])[0] || "USD";

    const stages = {};
    PIPELINE_STAGES.forEach((st) => (stages[st.key] = { count: 0, amount: 0 }));
    workspaceItems.forEach((r) => {
      const raw = String(r.workspaceStatus || "").toUpperCase();
      const key = raw === "SENT" ? "INVOICED" : raw;
      if (!stages[key]) return;
      stages[key].count += 1;
      if (String(r.currency || "USD").toUpperCase() === currency) {
        stages[key].amount += Number(r.grandTotal || r.amount) || 0;
      }
    });

    return {
      ...stages,
      total: workspaceItems.length,
      allCount: workspaceItems.length,
      currency,
      mixedCurrency: currencies.length > 1,
      invoicedValue: stages.INVOICED.amount,
      ...Object.fromEntries(PIPELINE_STAGES.map((st) => [st.countKey, stages[st.key].count])),
    };
  }, [workspaceItems]);

  // Reset page when filters change
  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, scope, statusFilter, clientFilter, sortConfig]);

  const totalPages = Math.max(1, Math.ceil(sortedInvoices.length / PAGE_SIZE));

  useEffect(() => {
    if (currentPage > totalPages) {
      setCurrentPage(totalPages);
    }
  }, [currentPage, totalPages]);

  const paginatedInvoices = useMemo(() => {
    const startIndex = (currentPage - 1) * PAGE_SIZE;
    return sortedInvoices.slice(startIndex, startIndex + PAGE_SIZE);
  }, [sortedInvoices, currentPage]);

  const handleConfirmSubmit = async () => {
    if (!submitTarget) return;
    const invId = submitTarget.invoiceId || submitTarget.billingSnapshotId || submitTarget.snapshotId;
    if (!invId) {
      showStatusToast("Invoice identifier is missing.", "error");
      return;
    }
    setSubmitLoading(true);
    try {
      await submitInvoiceForApproval(invId);
      showStatusToast("Invoice submitted for approval successfully.", "success");
      setSubmitTarget(null);
      await loadData();
    } catch (err) {
      const msg = getInvoiceErrorMessage(err, "Failed to submit invoice for approval.");
      showStatusToast(msg, "error");
    } finally {
      setSubmitLoading(false);
    }
  };

  const handleClearFilters = () => {
    setScope("ALL");
    setStatusFilter("ALL");
    setClientFilter("ALL");
    setSearchQuery("");
    setCurrentPage(1);
  };

  const handleConfirmSend = async () => {
    if (!sendTarget) return;
    // Only the invoice id: a billing snapshot id is not an invoice and must never be sent to /invoices/{id}/send.
    const invId = sendTarget.invoiceId;
    if (!invId) {
      showStatusToast("Invoice identifier is missing.", "error");
      setSendTarget(null);
      return;
    }
    setSendLoading(true);
    try {
      let backendResult = null;
      try {
        backendResult = await sendInvoiceToClient(invId);
      } catch (apiErr) {
        console.error("[InvoiceGeneration] Error sending invoice to client:", apiErr);
        const msg = getInvoiceDeliveryErrorMessage(apiErr, "Failed to send invoice to client.");
        showStatusToast(msg, "error");
        setSendTarget(null);
        // A refusal usually means the delivery history moved on (e.g. already sent) — re-sync this row.
        fetchSentDelivery(invId).then((entry) => {
          if (!entry) return;
          setWorkspaceItems((prev) => markRowsSent(prev, { [invId]: entry }));
          setDeliveryMap((prev) => ({ ...prev, [invId]: entry }));
        });
        return;
      }

      const clientEmail =
        backendResult?.recipientEmail ||
        sendTarget.email ||
        sendTarget.clientEmail ||
        null;

      // The backend answers 200 for every attempt; only a SENT result may be shown as sent.
      const outcome = interpretSendResult(backendResult, { recipientEmail: clientEmail, sentBy: DEMO_SENT_BY });
      if (outcome.kind !== DELIVERY_OUTCOME.SENT) {
        if (outcome.entry) {
          saveDemoDelivery(invId, outcome.entry);
          setDeliveryMap((prev) => ({ ...prev, [invId]: outcome.entry }));
        }
        showStatusToast(outcome.message, outcome.toastType);
        setSendTarget(null);
        return;
      }

      saveDemoDelivery(invId, outcome.entry);
      setDeliveryMap((prev) => ({ ...prev, [invId]: outcome.entry }));
      showStatusToast(
        `Invoice ${sendTarget.invoiceNumber || invId} sent${clientEmail ? ` to ${clientEmail}` : ""} successfully.`,
        "success"
      );
      setSendTarget(null);
      // Sending creates the receivable — continue the workflow there.
      navigate(RECEIVABLES_PATH, {
        state: { sentInvoiceId: invId, from: "invoice-generation" },
      });
    } catch (err) {
      const msg = getInvoiceDeliveryErrorMessage(err, "Failed to send invoice to client.");
      showStatusToast(msg, "error");
    } finally {
      setSendLoading(false);
    }
  };

  if (loading && !refreshing) {
    return (
      <div className="flex h-80 items-center justify-center">
        <Loader
          size="lg"
          text="Loading Invoice Generation Workspace..."
        />
      </div>
    );
  }

  const tableHeaders = [
    "Invoice / Reference",
    "Client & Project",
    "Billing Period",
    "Invoice / Due Date",
    "Amount",
    "Status",
    "Actions",
  ];

  const tableColumns = ["invoiceNumber", "client", "billingPeriod", "dates", "grandTotal", "status", "actions"];

  const tableAlignments = {
    invoiceNumber: "left",
    client: "left",
    billingPeriod: "left",
    dates: "left",
    grandTotal: "left",
    status: "center",
    actions: "center",
  };

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const tableRows = paginatedInvoices.map((item) => {
    const isReady =
      item.workspaceStatus === "READY_FOR_INVOICE" ||
      item.workspaceStatus === "READY_FOR_TAX" ||
      item.workspaceStatus === "TAX_COMPLETED";
    const st = (item.workspaceStatus || item.invoiceStatus || "").toUpperCase();

    const iid =
      item.invoiceId ||
      item.snapshotId ||
      item.billingSnapshotId ||
      item.billingScheduleId ||
      item.occurrenceId;

    const candidateRef =
      item.snapshotNumber ||
      item.billingScheduleNumber ||
      item.scheduleReference ||
      item.reference ||
      (item.periodNumber ? `Period ${item.periodNumber}` : null) ||
      (item.billingScheduleId ? String(item.billingScheduleId) : null);

    const delivery =
      deliveryMap[iid] || {
        deliveryStatus: DEMO_DELIVERY_STATUS.NOT_SENT,
      };

    const sendActionLabel = describeDelivery(delivery).rowActionLabel;

    return {
            onRowClick: () => (isReady ? handleGenerateInvoice(item) : handleViewInvoice(item)),

      invoiceNumber: (
        <div className="flex items-center gap-2.5 text-left">
          <span
            className={`hidden h-8 w-8 shrink-0 items-center justify-center rounded-lg sm:flex ${
              item.invoiceNumber ? "bg-[#0A0082]/10 text-[#0A0082]" : "bg-slate-100 text-slate-400"
            }`}
          >
            <Receipt className="h-4 w-4" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            {item.invoiceNumber ? (
              <span className="font-mono text-[13px] font-bold text-[#0A0082]">{item.invoiceNumber}</span>
            ) : (
              <span className="text-xs font-medium italic text-slate-500">Not generated yet</span>
            )}
            {candidateRef && (
              <div className="max-w-[180px] truncate font-mono text-[11px] text-slate-400" title={candidateRef}>
                {candidateRef}
              </div>
            )}
          </div>
        </div>
      ),

      client: (
        <div className="min-w-0 text-left">
          <div className="truncate font-semibold text-slate-900">{item.projectName || "—"}</div>
          <div className="truncate text-xs text-slate-500">
            {item.clientName || "—"}
            {item.projectCode && <span className="font-mono text-slate-400"> · {item.projectCode}</span>}
          </div>
        </div>
      ),

      billingPeriod: (
        <div className="flex items-center gap-1.5 whitespace-nowrap text-xs font-medium text-slate-700">
          <CalendarDays className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
          {item.billingPeriod || "—"}
        </div>
      ),

      dates: (() => {
        const due = item.dueDate ? new Date(item.dueDate) : null;
        const open = !["INVOICED", "SENT"].includes(st);
        const overdue = due && !Number.isNaN(due.getTime()) && open && due < today;
        return (
          <div className="whitespace-nowrap text-left text-xs">
            <div className="text-slate-700">
              <span className="text-slate-400">Issued </span>
              {item.invoiceDate ? formatDisplayDate(item.invoiceDate) : "—"}
            </div>
            <div className={overdue ? "font-semibold text-rose-600" : "text-slate-700"}>
              <span className={overdue ? "" : "text-slate-400"}>Due </span>
              {item.dueDate ? formatDisplayDate(item.dueDate) : "—"}
              {overdue && (
                <span className="ml-1 rounded bg-rose-50 px-1 py-0.5 text-[10px] font-bold uppercase">Overdue</span>
              )}
            </div>
          </div>
        );
      })(),

      grandTotal: (
        <div className="whitespace-nowrap text-left">
          <div className="tabular-nums font-bold text-slate-900">
            {formatCurrency(item.grandTotal || item.amount || 0, item.currency || "USD")}
          </div>
          <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
            {item.currency || "USD"}
          </div>
        </div>
      ),

      status: (
        <div className="flex flex-col items-center justify-center gap-1">
          <StatusBadge
            label={item.workspaceStatus}
            size="sm"
          />

          {st === "REJECTED" && (
            <span
              className={`inline-block text-[10px] font-bold px-1.5 py-0.5 rounded border ${
                item.correctionRequired
                  ? "bg-rose-50 text-rose-700 border-rose-200"
                  : "bg-emerald-50 text-emerald-700 border-emerald-200"
              }`}
            >
              {item.correctionRequired
                ? "Correction Required"
                : "Ready to Resubmit"}
            </span>
          )}
        </div>
      ),

      actions: (
        <div className="flex items-center justify-center">
          <ActionMenu
            items={[
              {
                label: "View",
                icon: <Eye className="h-4 w-4 text-slate-600" />,
                hidden: !isReady,
                onClick: () => handleGenerateInvoice(item),
              },
              {
                label: "View Invoice",
                icon: <Eye className="h-4 w-4 text-slate-600" />,
                hidden: isReady,
                onClick: () => handleViewInvoice(item),
              },
              {
                label: "Submit for Approval",
                icon: <CheckCircle2 className="h-4 w-4 text-indigo-600" />,
                hidden: st !== "GENERATED",
                onClick: () => setSubmitTarget(item),
              },
              {
                label: sendActionLabel,
                icon: <MailCheck className="h-4 w-4 text-emerald-600" />,
                hidden: st !== "APPROVED",
                onClick: () => setSendTarget(item),
              },
              {
                label: "Review Rejection",
                icon: <AlertCircle className="h-4 w-4 text-rose-600" />,
                hidden: st !== "REJECTED",
                danger: true,
                onClick: () => handleViewInvoice(item),
              },
            ]}
          />
        </div>
      ),
    };
  });

  return (
    <div className="w-full space-y-6">
      {/* Page Header */}
      <PageHeader
        title="Invoice Generation"
        subtitle="Generate invoices from approved billing, route them for approval and deliver them to clients."
        icon={Receipt}
      />

      {/* Inline Error Notice if data fetch failed */}
      {error && (
        <div className="flex items-start gap-3 rounded-lg border border-rose-200 bg-rose-50 p-4 text-xs text-rose-800 shadow-sm">
          <AlertCircle className="h-5 w-5 flex-shrink-0 text-rose-600 mt-0.5" />
          <div className="flex-1 space-y-1">
            <div className="font-bold text-rose-900">Failed to Load Invoices</div>
            <div>{error}</div>
          </div>
          <button
            type="button"
            onClick={() => loadData(true)}
            className="shrink-0 rounded-md border border-rose-200 bg-white px-2.5 py-1 font-semibold text-rose-700 hover:bg-rose-100"
          >
            Retry
          </button>
        </div>
      )}

      {/* Page sections */}
      <ARTabs
        label="Invoice generation sections"
        activeKey={view}
        onChange={setView}
        tabs={[
          { key: "overview", label: "Overview", icon: LayoutDashboard },
          {
            key: "invoices",
            icon: ListChecks,
            label: (
              <>
                Invoice Pipeline
                <span
                  className={cn(
                    "rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums",
                    view === "invoices" ? "bg-[#0A0082] text-white" : "bg-slate-100 text-slate-600"
                  )}
                >
                  {loading ? "…" : kpis.allCount}
                </span>
              </>
            ),
          },
        ]}
      />

      {/* Overview: value summary, lifecycle flow, action items, insights */}
      {view === "overview" && (
        <InvoicePipelineOverview
          stats={kpis}
          items={workspaceItems}
          activeFilter="ALL"
          onSelectStage={openStageInList}
          loading={loading}
        />
      )}

      {/* Invoice Pipeline Section */}
      {view === "invoices" && (
      <PageCard>
        {/* Title */}
        <div className="flex flex-col gap-3 px-4 pt-4 sm:px-5 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Invoice Pipeline</h2>
            <p className="mt-0.5 text-xs text-slate-500">
              {filteredInvoices.length === 0
                ? "No records match the current view."
                : `Showing ${(currentPage - 1) * PAGE_SIZE + 1}–${Math.min(currentPage * PAGE_SIZE, filteredInvoices.length)} of ${filteredInvoices.length} record(s)${statusFilter !== "ALL" ? ` · ${PIPELINE_STAGES.find((p) => p.key === statusFilter)?.label || statusFilter}` : ""}. Click a row to open it.`}
            </p>
          </div>
          <div className="flex w-full flex-wrap items-center justify-end gap-2 lg:w-auto lg:flex-nowrap">
            {scope !== "INVOICED" && (
              <ARFilterSelect
                label="Status"
                value={statusFilter}
                onChange={(v) => {
                  setStatusFilter(v);
                  if (v !== "ALL") setScope(v === "INVOICED" ? "INVOICED" : "OPEN");
                }}
                options={PIPELINE_STAGES.filter((st) => scope === "ALL" || st.key !== "INVOICED").map((st) => ({
                  value: st.key,
                  label: `${st.label} (${kpis[st.countKey] ?? 0})`,
                }))}
              />
            )}
            <ARFilterSelect label="Client" value={clientFilter} onChange={setClientFilter} options={clientOptions} />
            <div className="min-w-[220px] flex-1 lg:w-[320px] lg:flex-none">
              <SearchInput
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setCurrentPage(1);
                }}
                placeholder="Search invoice, client, project, reference…"
              />
            </div>
            {(searchQuery || scope !== "ALL" || statusFilter !== "ALL" || clientFilter !== "ALL") && (
              <ARClearFiltersButton
                onClick={handleClearFilters}
                label="Clear filters"
              />
            )}
          </div>
        </div>

        {/* Pipeline Stage Tabs */}
        <ARKPIStatusTabs
          label="Invoice pipeline stages"
          loading={loading}
          className="mt-3"
          items={[
            { key: "ALL", label: "All", value: kpis.allCount },
            { key: "OPEN", label: "Open", value: kpis.allCount - (kpis.invoicedCount || 0) },
            { key: "INVOICED", label: "Invoiced", value: kpis.invoicedCount || 0 },
          ].map((t) => ({
            ...t,
            active: scope === t.key,
            onClick: () => {
              setScope(t.key);
              setStatusFilter("ALL");
            },
          }))}
        />

        {/* Invoice Queue Table */}
        <div className="border-t border-slate-100 p-4 sm:p-5 space-y-3">

          <ARTable
            headers={tableHeaders}
            columns={tableColumns}
            rows={tableRows}
            alignments={tableAlignments}
            sortableColumns={sortableColumns}
            sortConfig={sortConfig}
            onSort={requestSort}
            emptyMessage={
              searchQuery.trim() || clientFilter !== "ALL"
                ? "No invoices match your search or client filter."
                : PIPELINE_EMPTY_MESSAGES[statusFilter] || "No invoice records available"
            }
          />

          {!loading && filteredInvoices.length > 0 && (
            <Pagination
              currentPage={currentPage}
              totalPages={totalPages}
              onPrevious={() => setCurrentPage((page) => Math.max(page - 1, 1))}
              onNext={() => setCurrentPage((page) => Math.min(page + 1, totalPages))}
            />
          )}
        </div>
      </PageCard>
      )}

      {/* Submit for Approval Modal */}
      <ConfirmationModal
        isOpen={Boolean(submitTarget)}
        title="Submit Invoice for Approval"
        message={
          submitTarget
            ? `Are you sure you want to submit invoice ${submitTarget.invoiceNumber || "this invoice"} for approval? It will transition to PENDING_APPROVAL and be routed to the approver.`
            : ""
        }
        confirmText="Submit"
        variant="primary"
        isLoading={submitLoading}
        onCancel={() => !submitLoading && setSubmitTarget(null)}
        onConfirm={handleConfirmSubmit}
      />

      {/* Send to Client Modal */}
      <ConfirmationModal
        isOpen={Boolean(sendTarget)}
        title="Send Invoice to Client"
        message={
          sendTarget
            ? `Are you sure you want to deliver invoice ${sendTarget.invoiceNumber || "this invoice"} to ${sendTarget.clientName || "the client"}${sendTarget.email || sendTarget.clientEmail ? ` (${sendTarget.email || sendTarget.clientEmail})` : " (recipient email will be resolved from client information)"}?`
            : ""
        }
        confirmText="Send to Client"
        variant="primary"
        isLoading={sendLoading}
        onCancel={() => !sendLoading && setSendTarget(null)}
        onConfirm={handleConfirmSend}
      />
    </div>
  );
}

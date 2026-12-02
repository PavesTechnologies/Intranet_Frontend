import React, { useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import {
  FileText,
  CheckCircle2,
  FolderKanban,
  Clock,
  XCircle,
  Send,
  Eye,
  AlertCircle,
  MailCheck,
} from "lucide-react";

import PageHeader from "../../../components/ui/PageHeader";
import SearchInput from "../../../components/filter/Searchbar";
import { PageCard } from "../../../components/Cards/PageCard";
import ARKPICard from "../components/common/ARKPICard";
import ARKPIStatusTabs from "../components/common/ARKPIStatusTabs";
import ARClearFiltersButton from "../components/common/ARClearFiltersButton";
import { cn } from "@/lib/utils";
import Loader from "../../../components/ui/Loader";
import StatusBadge from "../../../components/status/statusbadge";
import Pagination from "../../../components/Pagination/pagination";
import ConfirmationModal from "../../../components/confirmation_modal/ConfirmationModal";
import { showStatusToast } from "../../../components/toastfy/toast";
import ARTable from "../components/common/ARTable";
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
  const [searchParams] = useSearchParams();

  const [workspaceItems, setWorkspaceItems] = useState([]);
  const [backendSummary, setBackendSummary] = useState(null);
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

  const handleKpiClick = (type) => {
    if (type === "TOTAL") {
      setStatusFilter("ALL");
    } else {
      setStatusFilter(type);
    }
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
      const { rows: rawRows, summary } = await getInvoiceGenerationWorkspace();
      const [{ rows, sent }, deliveryMapFromReceivables] = await Promise.all([
        reconcileSentRows(rawRows),
        loadSentDeliveryMap(),
      ]);

      setWorkspaceItems(rows);
      setBackendSummary(summary || null);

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

      // Status filter against authoritative workspaceStatus
      if (statusFilter !== "ALL") {
        // "Invoiced" covers invoices delivered to the client (backend status SENT).
        const matches = wsStatus === statusFilter || (statusFilter === "INVOICED" && wsStatus === "SENT");
        if (!matches) return false;
      }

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
  }, [workspaceItems, statusFilter, searchQuery]);

  // Invoice KPIs and pipeline counts
  const kpis = useMemo(() => {
    const countByStatus = (status) =>
      workspaceItems.filter((row) => row.workspaceStatus === status).length;
    const readyForInvoiceCount = countByStatus("READY_FOR_INVOICE");
    const generatedCount = countByStatus("GENERATED");
    const pendingApprovalCount = countByStatus("PENDING_APPROVAL");
    const approvedCount = countByStatus("APPROVED");
    const rejectedCount = countByStatus("REJECTED");
    const invoicedCount = countByStatus("INVOICED") + countByStatus("SENT");

    // Counts must use the same rows as the table and status filters.
    const allCount = workspaceItems.length;
    const totalInvoices = workspaceItems.length;

    // Total Invoiced Amount: summary.totalInvoicedAmount (strictly excludes Ready for Invoice candidate amount)
    const totalInvoicedAmount =
      backendSummary?.totalInvoicedAmount ??
      workspaceItems
        .filter((r) => r.workspaceStatus !== "READY_FOR_INVOICE")
        .reduce((sum, r) => sum + (Number(r.grandTotal) || 0), 0);

    const currency = workspaceItems[0]?.currency || "USD";

    return {
      allCount,
      totalInvoices,
      readyForInvoiceCount,
      generatedCount,
      pendingApprovalCount,
      approvedCount,
      rejectedCount,
      invoicedCount,
      totalInvoicedAmount,
      currency,
    };
  }, [workspaceItems, backendSummary]);

  // Grouped KPIs — Approval Status (5 cards) and Invoice Status (2 cards)
  const approvalKpis = [
    {
      key: "TOTAL",
      label: "Total Invoices",
      subLabel: null,
      value: kpis.totalInvoices,
      icon: FolderKanban,
      color: "bg-[#0A0082] text-white",
      active: statusFilter === "ALL",
      isTotal: true,
    },
    {
      key: "GENERATED",
      label: "Generated",
      subLabel: null,
      value: kpis.generatedCount,
      icon: CheckCircle2,
      color: "bg-emerald-600 text-white",
      active: statusFilter === "GENERATED",
    },
    {
      key: "PENDING_APPROVAL",
      label: "Pending Approval",
      subLabel: null,
      value: kpis.pendingApprovalCount,
      icon: Clock,
      color: "bg-amber-500 text-white",
      active: statusFilter === "PENDING_APPROVAL",
    },
    {
      key: "APPROVED",
      label: "Approved",
      subLabel: null,
      value: kpis.approvedCount,
      icon: CheckCircle2,
      color: "bg-teal-600 text-white",
      active: statusFilter === "APPROVED",
    },
    {
      key: "REJECTED",
      label: "Rejected",
      subLabel: null,
      value: kpis.rejectedCount,
      icon: XCircle,
      color: "bg-rose-600 text-white",
      active: statusFilter === "REJECTED",
    },
  ];

  const invoiceStatusKpis = [
    {
      key: "READY_FOR_INVOICE",
      label: "Ready for Invoice",
      subLabel: null,
      value: kpis.readyForInvoiceCount,
      icon: FileText,
      color: "bg-amber-500 text-white",
      active: statusFilter === "READY_FOR_INVOICE",
    },
    {
      key: "INVOICED",
      label: "Invoiced",
      subLabel: null,
      value: kpis.invoicedCount,
      icon: Send,
      color: "bg-blue-600 text-white",
      active: statusFilter === "INVOICED",
    },
  ];

  // Reset page when filters change
  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredInvoices.length / PAGE_SIZE));

  useEffect(() => {
    if (currentPage > totalPages) {
      setCurrentPage(totalPages);
    }
  }, [currentPage, totalPages]);

  const paginatedInvoices = useMemo(() => {
    const startIndex = (currentPage - 1) * PAGE_SIZE;
    return filteredInvoices.slice(startIndex, startIndex + PAGE_SIZE);
  }, [filteredInvoices, currentPage]);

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
    setStatusFilter("ALL");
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
    "Invoice / Snapshot",
    "Client",
    "Project",
    "Billing Period",
    "Invoice Date",
    "Due Date",
    "Currency",
    "Grand Total",
    "Status",
    "Actions",
  ];

  const tableColumns = [
    "invoiceNumber",
    "client",
    "project",
    "billingPeriod",
    "invoiceDate",
    "dueDate",
    "currency",
    "grandTotal",
    "status",
    "actions",
  ];

  const tableAlignments = {
    invoiceNumber: "left",
    client: "left",
    project: "left",
    billingPeriod: "left",
    invoiceDate: "left",
    dueDate: "left",
    currency: "left",
    grandTotal: "left",
    status: "center",
    actions: "center",
  };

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
        <div className="text-left">
          {item.invoiceNumber ? (
            <span className="font-mono font-bold text-indigo-700">
              {item.invoiceNumber}
            </span>
          ) : (
            <span className="font-mono font-medium text-slate-400">
              —
            </span>
          )}

          {candidateRef && (
            <div className={`text-xs font-mono ${isReady ? "text-indigo-600 font-semibold" : "text-slate-400"}`}>
              {candidateRef}
            </div>
          )}
        </div>
      ),

      client: (
        <div className="text-left font-semibold text-slate-800">
          {item.clientName || "—"}
        </div>
      ),

      project: (
        <div className="text-left">
          <div className="font-bold text-slate-900">
            {item.projectName || "—"}
          </div>

          {item.projectCode && (
            <div className="text-xs font-mono text-slate-400">
              {item.projectCode}
            </div>
          )}
        </div>
      ),

      billingPeriod: (
        <div className="flex items-center justify-start font-medium text-slate-700">
          {item.billingPeriod || "—"}
        </div>
      ),

      invoiceDate: (
        <div className="flex items-center justify-start font-medium text-slate-700">
          {item.invoiceDate
            ? formatDisplayDate(item.invoiceDate)
            : "—"}
        </div>
      ),

      dueDate: (
        <div className="flex items-center justify-start font-medium text-slate-700">
          {item.dueDate
            ? formatDisplayDate(item.dueDate)
            : "—"}
        </div>
      ),

      currency: (
        <div className="flex items-center justify-start font-semibold text-slate-700">
          {item.currency || "USD"}
        </div>
      ),

      grandTotal: (
        <div className="text-left tabular-nums font-bold text-slate-900">
          {formatCurrency(
            item.grandTotal || item.amount || 0,
            item.currency || "USD"
          )}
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
        subtitle="Workspace containing invoice-ready billing candidates and created invoices."
      />

      {/* Inline Error Notice if data fetch failed */}
      {error && (
        <div className="flex items-start gap-3 rounded-lg border border-rose-200 bg-rose-50 p-4 text-xs text-rose-800 shadow-sm">
          <AlertCircle className="h-5 w-5 flex-shrink-0 text-rose-600 mt-0.5" />

          <div className="flex-1 space-y-1">
            <div className="font-bold text-rose-900">
              Failed to Load Invoices
            </div>

            <div>{error}</div>
          </div>

        </div>
      )}

      {/* 2. Grouped KPI Sections — divided into Approval Status and Invoice Status */}
      <div className="space-y-3">
        {/* Section 1: Approval Status */}
        <div className="space-y-1.5">
          <h3 className="text-sm font-bold text-slate-800 px-0.5 select-none">
            Approval Status
          </h3>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {approvalKpis.map((kpi) => (
              <button
                key={kpi.key}
                type="button"
                onClick={() => handleKpiClick(kpi.key)}
                className="w-full rounded-xl text-left transition-transform active:scale-[0.99] focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2"
              >
                <ARKPICard
                  label={kpi.label}
                  subLabel={kpi.subLabel}
                  value={loading ? "…" : kpi.value}
                  icon={<kpi.icon className="h-5 w-5" />}
                  color={kpi.color}
                  active={kpi.active}
                  className="h-full w-full"
                />
              </button>
            ))}
          </div>
        </div>

        {/* Section 2: Invoice Status */}
        <div className="space-y-1.5">
          <h3 className="text-sm font-bold text-slate-800 px-0.5 select-none">
            Invoice Status
          </h3>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {invoiceStatusKpis.map((kpi) => (
              <button
                key={kpi.key}
                type="button"
                onClick={() => handleKpiClick(kpi.key)}
                className="w-full rounded-xl text-left transition-transform active:scale-[0.99] focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2"
              >
                <ARKPICard
                  label={kpi.label}
                  subLabel={kpi.subLabel}
                  value={loading ? "…" : kpi.value}
                  icon={<kpi.icon className="h-5 w-5" />}
                  color={kpi.color}
                  active={kpi.active}
                  className="h-full w-full"
                />
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Invoice Pipeline Section */}
      <PageCard>
        {/* Title */}
        <div className="flex flex-col gap-3 px-4 pt-4 sm:px-5 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Invoice Pipeline</h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Track invoice candidates and approval status from invoice generation through approval.
            </p>
          </div>
          <div className="flex w-full items-center justify-end gap-2 lg:w-[420px]">
            <div className="min-w-0 flex-1">
              <SearchInput
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setCurrentPage(1);
                }}
                placeholder="Search by invoice number, project, client, snapshot..."
              />
            </div>
            {(searchQuery || statusFilter !== "ALL") && (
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
            { key: "ALL", label: "All", value: kpis.allCount, active: statusFilter === "ALL", onClick: () => setStatusFilter("ALL") },
            ...PIPELINE_STAGES.map((s) => ({
              key: s.key,
              label: s.label,
              value: kpis[s.countKey],
              active: statusFilter === s.key,
              onClick: () => setStatusFilter(s.key),
            })),
          ]}
        />

        {/* Invoice Queue Table */}
        <div className="border-t border-slate-100 p-4 sm:p-5 space-y-3">

          <ARTable
            headers={tableHeaders}
            columns={tableColumns}
            rows={tableRows}
            alignments={tableAlignments}
            emptyMessage={
              searchQuery.trim()
                ? "No invoices match your search."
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

import { useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";
import {
  FileText,
  ShieldCheck,
  ArrowLeft,
  RefreshCw,
  AlertTriangle,
  Building2,
  Calendar,
  Layers,
  DollarSign,
  Clock,
  Briefcase,
  CheckCircle2,
  Send,
  ThumbsUp,
  XCircle,
  Edit3,
  Save,
  MailCheck,
  BellRing,
} from "lucide-react";

import PageHeader from "../../../components/ui/PageHeader";
import BackIconButton from "../components/common/BackIconButton";
import { PageCard, PageCardContent } from "../../../components/Cards/PageCard";
import Button from "../../../components/Button/Button";
import Loader from "../../../components/ui/Loader";
import StatusBadge from "../../../components/status/statusbadge";
import Modal from "../../../components/Modal/modal";
import { showStatusToast } from "../../../components/toastfy/toast";
import { useAuth } from "../../../contexts/AuthContext";
import { ROLES } from "../../../config/sidebarConfig";
import { formatCurrency, formatDateTime24, formatDisplayDate, formatDisplayDateTime } from "../utils/format";
import {
  getInvoice,
  submitInvoiceForApproval,
  approveInvoice,
  rejectInvoice,
  refreshInvoiceAfterCorrection,
  correctNonFinancialInvoice,
  financialCorrectionReacquire,
  getInvoiceApprovalHistory,
  getInvoiceErrorMessage,
  getInvoiceDeliveryErrorMessage,
  sendInvoiceToClient,
  getInvoiceDeliveries,
  toDeliveryState,
} from "../services/invoiceService";
import { formatBillingPeriod } from "../services/billingDataAcquisitionService";
import {
  interpretSendResult,
  describeDelivery,
  deliveryFromInvoice,
  DELIVERY_OUTCOME,
  DELIVERY_STATUS,
} from "../utils/invoiceDelivery";
import { getActiveCompanyProfile } from "../services/companyProfileService";
import { getTaxCalculation } from "../services/taxCalculationService";
import { getBillingOccurrence } from "../services/billingOccurrenceService";
import InvoiceDocument from "../components/invoice/InvoiceDocument";
import InvoicePaymentBalance from "../components/payments/InvoicePaymentBalance";
import { InvoiceTaxReviewPanel, InvoiceSettlementPanel } from "../components/tax/InvoiceTaxPanels";
import { reviewIssues } from "../services/taxComplianceService";
import { InvoiceReminderPanel, useReminderRoles } from "../components/reminders/ReminderUI";
import { RECORD_LOCK_ACTION, RECORD_LOCK_RESOURCE } from "../services/recordLockService";
import useRecordLock from "../hooks/useRecordLock";

const TAX_WORKSPACE_PATH = "/account-receivable/tax-calculation";
const RECEIVABLES_PATH = "/account-receivable/receivables";
const INVOICE_WORKSPACE_PATH = "/account-receivable/invoice-generation";
const INVOICE_APPROVAL_PATH = "/account-receivable/invoice-approval";

const formatRatePercentage = (rate) => {
  if (rate === null || rate === undefined || rate === "") return null;
  const num = Number(rate);
  if (Number.isNaN(num)) return null;
  return `${num.toFixed(2)}%`;
};

const APPLICABILITY_LABELS = {
  SAME_JURISDICTION: "Same Jurisdiction",
  DIFFERENT_JURISDICTION: "Different Jurisdiction",
  ALL: "All Jurisdictions",
};

const humanizeApplicability = (value) => {
  if (!value) return "Not specified";
  if (APPLICABILITY_LABELS[value]) return APPLICABILITY_LABELS[value];
  return String(value)
    .toLowerCase()
    .split("_")
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
};

function Field({ label, children, emptyLabel = "Not provided" }) {
  const content = children || emptyLabel;
  const isDefaultEmpty = !children || children === "—";
  return (
    <div>
      <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
        {label}
      </span>
      <span
        className={`mt-0.5 block truncate text-sm ${isDefaultEmpty ? "text-slate-400 italic" : "font-semibold text-slate-800"
          }`}
        title={typeof children === "string" ? children : undefined}
      >
        {content}
      </span>
    </div>
  );
}

export default function InvoiceDetail() {
  const { snapshotId, occurrenceId: paramOccurrenceId } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const { hasRole } = useAuth();
  const reminderRoles = useReminderRoles();

  // Segregation of duties: Finance Manager is AR's Checker role — it approves and
  // rejects invoices, so it does not also deliver them. Send to Client is hidden
  // for it; approve/reject are untouched. The backend remains authoritative.
  const canSendToClient = !hasRole?.([ROLES.FINANCE_MANAGER]);

  const effectiveId =
    snapshotId ||
    paramOccurrenceId ||
    location.state?.occurrenceId ||
    location.state?.billingScheduleId ||
    location.state?.invoiceId ||
    "";

  // Source tracking: determines if invoice is being inspected from Tax Calculation vs Invoice Generation
  const source =
    searchParams.get("source") ||
    searchParams.get("from") ||
    location.state?.from ||
    location.state?.source ||
    "";
  const isFromTaxCalculation = source === "tax-calculation";

  const [invoice, setInvoice] = useState(null);
  // Backend GST review (from InvoiceTaxReviewPanel), shown on the invoice document when present.
  const [gstReview, setGstReview] = useState(null);
  const approveIssues = reviewIssues(gstReview);
  // Approving without any GST determination needs an explicit acknowledgement (the backend allows it by design).
  const [noGstAcknowledged, setNoGstAcknowledged] = useState(false);
  const [taxCalc, setTaxCalc] = useState(location.state?.taxCalculation || null);
  const [snapshotData, setSnapshotData] = useState(
    location.state?.config || location.state?.snapshotData || null
  );
  const [occurrence, setOccurrence] = useState(null);
  const [companyProfile, setCompanyProfile] = useState(null);
  const [approvalHistory, setApprovalHistory] = useState([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [approving, setApproving] = useState(false);
  const [rejecting, setRejecting] = useState(false);
  const [isConfirmOpen, setIsConfirmOpen] = useState(false);
  const [isRejectOpen, setIsRejectOpen] = useState(false);
  const [isResubmitOpen, setIsResubmitOpen] = useState(false);
  const [isRefreshModalOpen, setIsRefreshModalOpen] = useState(false);
  const [refreshingAfterCorrection, setRefreshingAfterCorrection] = useState(false);
  const [rejectionReason, setRejectionReason] = useState("");
  const [rejectError, setRejectError] = useState("");

  // Invoice approval concurrency. Opening a PENDING_APPROVAL invoice from the
  // Invoice Approval queue ("Review & Decide") starts a review and takes the
  // backend APPROVAL lock; any other (read-only) view only polls lock status.
  // Approve / Reject always go through acquire first, so a 409 keeps their
  // modals closed. Released on success, when the invoice leaves
  // PENDING_APPROVAL, on modal cancel outside review mode, and on unmount.
  const isApprovalReview = source === "invoice-approval";
  const invoiceLockId = invoice?.invoiceId || null;
  const isPendingApproval = invoice?.invoiceStatus === "PENDING_APPROVAL";
  const [lockingAction, setLockingAction] = useState(null);
  const recordLock = useRecordLock(RECORD_LOCK_RESOURCE.INVOICE, {
    watchResourceId: isPendingApproval ? invoiceLockId : null,
  });
  const { acquire: acquireInvoiceLock, release: releaseInvoiceLock } = recordLock;
  const invoiceLockConflict = recordLock.isLockedByOther(invoiceLockId) ? recordLock.conflict : null;
  const decisionBlocked = Boolean(invoiceLockConflict) || Boolean(lockingAction);

  useEffect(() => {
    if (!invoiceLockId) return;
    if (!isPendingApproval) {
      releaseInvoiceLock();
      return;
    }
    if (isApprovalReview) acquireInvoiceLock(invoiceLockId, RECORD_LOCK_ACTION.APPROVAL);
  }, [invoiceLockId, isPendingApproval, isApprovalReview, acquireInvoiceLock, releaseInvoiceLock]);

  const openDecisionModal = async (action) => {
    if (!invoiceLockId || lockingAction) return;
    setLockingAction(action);
    try {
      const result = await acquireInvoiceLock(invoiceLockId, RECORD_LOCK_ACTION.APPROVAL);
      if (!result.acquired) return;
      if (action === "approve") {
        setIsConfirmOpen(true);
      } else {
        setRejectionReason("");
        setRejectError("");
        setIsRejectOpen(true);
      }
    } finally {
      setLockingAction(null);
    }
  };

  // Outside review mode the lock only spans the open modal.
  const closeDecisionModal = () => {
    setIsConfirmOpen(false);
    setIsRejectOpen(false);
    if (!isApprovalReview) releaseInvoiceLock();
  };

  const isOccurrenceMode = Boolean(
    paramOccurrenceId ||
    invoice?.billingScheduleId ||
    location.state?.occurrenceId ||
    location.state?.billingScheduleId ||
    location.pathname.includes("/occurrence/")
  );

  const backToTaxUrl = isOccurrenceMode
    ? (paramOccurrenceId || invoice?.billingScheduleId || location.state?.occurrenceId || location.state?.billingScheduleId
      ? `/account-receivable/tax-calculation/occurrence/${paramOccurrenceId || invoice?.billingScheduleId || location.state?.occurrenceId || location.state?.billingScheduleId}`
      : TAX_WORKSPACE_PATH)
    : (snapshotId
      ? `/account-receivable/tax-calculation/${snapshotId}`
      : TAX_WORKSPACE_PATH);

  // Phase 2C Non-Financial Correction state
  const [editClientName, setEditClientName] = useState("");
  const [editProjectName, setEditProjectName] = useState("");
  const [clientNameError, setClientNameError] = useState("");
  const [projectNameError, setProjectNameError] = useState("");
  const [savingCorrection, setSavingCorrection] = useState(false);
  const [isEditingCorrection, setIsEditingCorrection] = useState(false);

  // Phase 2B Financial Correction state
  const [isReacquireModalOpen, setIsReacquireModalOpen] = useState(false);
  const [reacquiring, setReacquiring] = useState(false);

  // Send to Client delivery state (separate from invoice approval status),
  // read from the backend delivery history.
  const [isSendToClientOpen, setIsSendToClientOpen] = useState(false);
  const [sendingToClient, setSendingToClient] = useState(false);
  const [deliveryState, setDeliveryState] = useState(() => toDeliveryState([]));

  const latestRejectionReason = useMemo(() => {
    if (invoice?.rejectionReason) return invoice.rejectionReason;
    if (!Array.isArray(approvalHistory) || approvalHistory.length === 0) return "";
    const rejectedRecords = approvalHistory.filter(
      (h) =>
        (h.action || "").toUpperCase() === "REJECTED" ||
        (h.newStatus || "").toUpperCase() === "REJECTED"
    );
    if (rejectedRecords.length === 0) return "";
    const latest = rejectedRecords[rejectedRecords.length - 1];
    return latest.comment || "";
  }, [invoice, approvalHistory]);

  const loadApprovalHistory = async (invoiceId) => {
    if (!invoiceId) return;
    try {
      const history = await getInvoiceApprovalHistory(invoiceId);
      setApprovalHistory(history || []);
    } catch (err) {
      console.warn("[InvoiceDetail] Could not load approval history:", err);
      setApprovalHistory([]);
    }
  };

  const loadInvoice = async (isManual = false) => {
    if (!effectiveId) {
      setErrorMsg("No invoice identifier provided.");
      setLoading(false);
      return;
    }

    if (isManual) setRefreshing(true);
    else setLoading(true);
    setErrorMsg("");

    // Load active seller company profile for invoice document
    try {
      const profile = await getActiveCompanyProfile();
      setCompanyProfile(profile);
    } catch (profErr) {
      console.warn("[InvoiceDetail] Company profile notice:", profErr?.message);
    }

    try {
      const data = await getInvoice(effectiveId);
      if (data) {
        setInvoice(data);

        // Load tax calculation / snapshot context to ensure identical presentation to preview
        const targetSnapshotId =
          data.billingSnapshotId ||
          (snapshotId && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(snapshotId)
            ? snapshotId
            : null);

        if (targetSnapshotId) {
          try {
            const calc = await getTaxCalculation(targetSnapshotId);
            if (calc) {
              setTaxCalc(calc);
              setSnapshotData((prev) => prev || calc);
            }
          } catch (calcErr) {
            console.warn("[InvoiceDetail] Non-blocking tax calculation notice:", calcErr?.message);
          }
        }

        // Milestone Plan / Recurring / Fixed Price invoices: the billing
        // occurrence carries the billing type and the occurrence-based line
        // item (Invoice -> Billing Occurrence -> Billing Configuration).
        const occurrenceRef = data.billingScheduleId || paramOccurrenceId;
        if (occurrenceRef) {
          try {
            const occ = await getBillingOccurrence(occurrenceRef);
            if (occ) {
              setOccurrence(occ);
              if (!targetSnapshotId) {
                setSnapshotData((prev) => prev || occ);
              }
            }
          } catch (occErr) {
            console.warn("[InvoiceDetail] Non-blocking billing occurrence notice:", occErr?.message);
          }
        }

        if (data.invoiceId) {
          try {
            await loadApprovalHistory(data.invoiceId);
          } catch (histErr) {
            console.warn("[InvoiceDetail] Non-blocking approval history error:", histErr);
          }
        }
        if (isManual) {
          showStatusToast("Invoice details refreshed.", "success");
        }
      } else {
        setErrorMsg("Invoice data could not be retrieved from the billing service.");
      }
    } catch (err) {
      console.error("[InvoiceDetail] Error loading invoice:", err);
      const msg = getInvoiceErrorMessage(err, "Failed to load invoice. Please verify that tax calculation was completed.");
      setErrorMsg(msg);
      showStatusToast(msg, "error");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadInvoice();
  }, [effectiveId]);

  const handleSubmitForApproval = async () => {
    if (!invoice?.invoiceId || submitting) return;
    setSubmitting(true);
    try {
      const updated = await submitInvoiceForApproval(invoice.invoiceId);
      showStatusToast("Invoice submitted for approval successfully.", "success");
      if (updated) {
        setInvoice((prev) => ({
          ...prev,
          invoiceStatus: updated.invoiceStatus || "PENDING_APPROVAL",
        }));
      }
      await loadInvoice(false);
    } catch (err) {
      console.error("[InvoiceDetail] Error submitting invoice for approval:", err);
      const msg = getInvoiceErrorMessage(err, "Failed to submit invoice for approval.");
      showStatusToast(msg, "error");
      // Refresh to ensure state is synchronized with backend
      await loadInvoice(false);
    } finally {
      setSubmitting(false);
    }
  };

  const handleApprove = async () => {
    if (!invoice?.invoiceId || approving) return;
    setApproving(true);
    setIsConfirmOpen(false);
    try {
      const updated = await approveInvoice(invoice.invoiceId);
      releaseInvoiceLock();
      showStatusToast("Invoice approved successfully.", "success");
      if (isApprovalReview) {
        navigate(INVOICE_APPROVAL_PATH, { replace: true });
        return;
      }
      if (updated) {
        setInvoice((prev) => ({
          ...prev,
          invoiceStatus: updated.invoiceStatus || "APPROVED",
        }));
      }
      await loadInvoice(false);
    } catch (err) {
      console.error("[InvoiceDetail] Error approving invoice:", err);
      const msg = getInvoiceErrorMessage(err, "Failed to approve invoice.");
      showStatusToast(msg, "error");
      // Refresh to ensure state is synchronized with backend
      await loadInvoice(false);
    } finally {
      setApproving(false);
    }
  };

  const handleReject = async () => {
    const trimmed = (rejectionReason || "").trim();
    if (!trimmed) {
      setRejectError("Rejection reason is required.");
      return;
    }
    if (trimmed.length > 500) {
      setRejectError("Rejection reason cannot exceed 500 characters.");
      return;
    }

    if (!invoice?.invoiceId || rejecting) return;
    setRejecting(true);
    setRejectError("");
    try {
      const updated = await rejectInvoice(invoice.invoiceId, trimmed);
      releaseInvoiceLock();
      setIsRejectOpen(false);
      setRejectionReason("");
      showStatusToast("Invoice rejected successfully.", "success");
      if (isApprovalReview) {
        navigate(INVOICE_APPROVAL_PATH, { replace: true });
        return;
      }
      if (updated) {
        setInvoice((prev) => ({
          ...prev,
          ...updated,
          invoiceStatus: updated.invoiceStatus || "REJECTED",
          rejectionReason: trimmed,
        }));
      }
      await loadInvoice(false);
    } catch (err) {
      console.error("[InvoiceDetail] Error rejecting invoice:", err);
      const msg = getInvoiceErrorMessage(err, "Failed to reject invoice.");
      setRejectError(msg);
      showStatusToast(msg, "error");
      await loadInvoice(false);
    } finally {
      setRejecting(false);
    }
  };

  const handleResubmit = async () => {
    if (!invoice?.invoiceId || submitting) return;
    setSubmitting(true);
    setIsResubmitOpen(false);
    try {
      const updated = await submitInvoiceForApproval(invoice.invoiceId);
      showStatusToast("Invoice resubmitted for approval.", "success");
      if (updated) {
        setInvoice((prev) => ({
          ...prev,
          ...updated,
          invoiceStatus: updated.invoiceStatus || "PENDING_APPROVAL",
        }));
      }
      await loadInvoice(false);
    } catch (err) {
      console.error("[InvoiceDetail] Error resubmitting invoice for approval:", err);
      const msg = getInvoiceErrorMessage(err, "Failed to resubmit invoice for approval.");
      showStatusToast(msg, "error");
      await loadInvoice(false);
    } finally {
      setSubmitting(false);
    }
  };

  const handleRefreshAfterCorrection = async () => {
    if (!invoice?.invoiceId || refreshingAfterCorrection) return;
    setRefreshingAfterCorrection(true);
    try {
      const updated = await refreshInvoiceAfterCorrection(invoice.invoiceId);
      setIsRefreshModalOpen(false);
      showStatusToast("Invoice refreshed successfully. It is ready for resubmission.", "success");
      if (updated) {
        setInvoice((prev) => ({
          ...prev,
          ...updated,
          invoiceStatus: updated.invoiceStatus || "REJECTED",
        }));
      }
      await loadInvoice(false);
    } catch (err) {
      console.error("[InvoiceDetail] Error refreshing invoice after correction:", err);
      const msg = getInvoiceErrorMessage(err, "Failed to refresh invoice after correction.");
      showStatusToast(msg, "error");
    } finally {
      setRefreshingAfterCorrection(false);
    }
  };

  useEffect(() => {
    if (invoice) {
      setEditClientName(invoice.clientName || "");
      setEditProjectName(invoice.projectName || "");
      setClientNameError("");
      setProjectNameError("");
      if (invoice.invoiceStatus === "REJECTED" && invoice.correctionRequired) {
        setIsEditingCorrection(true);
      } else {
        setIsEditingCorrection(false);
      }
    }
  }, [
    invoice?.clientName,
    invoice?.projectName,
    invoice?.invoiceId,
    invoice?.invoiceStatus,
    invoice?.correctionRequired,
  ]);

  const handleSaveCorrection = async () => {
    const trimmedClient = (editClientName || "").trim();
    const trimmedProject = (editProjectName || "").trim();

    let hasError = false;
    if (!trimmedClient) {
      setClientNameError("Client Name is required.");
      hasError = true;
    } else if (trimmedClient.length > 150) {
      setClientNameError("Client Name cannot exceed 150 characters.");
      hasError = true;
    } else {
      setClientNameError("");
    }

    if (!trimmedProject) {
      setProjectNameError("Project Name is required.");
      hasError = true;
    } else if (trimmedProject.length > 150) {
      setProjectNameError("Project Name cannot exceed 150 characters.");
      hasError = true;
    } else {
      setProjectNameError("");
    }

    if (hasError) return;

    if (!invoice?.invoiceId || savingCorrection) return;

    setSavingCorrection(true);
    try {
      const updated = await correctNonFinancialInvoice(invoice.invoiceId, {
        clientName: trimmedClient,
        projectName: trimmedProject,
      });
      showStatusToast("Non-financial correction saved successfully.", "success");
      if (updated) {
        setInvoice((prev) => ({
          ...prev,
          ...updated,
          invoiceStatus: updated.invoiceStatus || "REJECTED",
          correctionRequired: false,
        }));
      }
      setIsEditingCorrection(false);
      await loadInvoice(false);
    } catch (err) {
      console.error("[InvoiceDetail] Error saving non-financial correction:", err);
      const msg = getInvoiceErrorMessage(err, "Failed to save invoice correction.");
      showStatusToast(msg, "error");
      await loadInvoice(false);
    } finally {
      setSavingCorrection(false);
    }
  };

  const handleResetCorrection = () => {
    setEditClientName(invoice?.clientName || "");
    setEditProjectName(invoice?.projectName || "");
    setClientNameError("");
    setProjectNameError("");
    if (!invoice?.correctionRequired) {
      setIsEditingCorrection(false);
    }
  };

  const handleFinancialReacquire = async () => {
    if (!invoice?.invoiceId || reacquiring) return;
    setReacquiring(true);
    try {
      const updated = await financialCorrectionReacquire(invoice.invoiceId);
      setIsReacquireModalOpen(false);
      showStatusToast("Financial data re-acquired and invoice recalculated successfully.", "success");
      if (updated) {
        setInvoice(updated);
      } else {
        await loadInvoice(false);
      }
    } catch (err) {
      console.error("[InvoiceDetail] Error re-acquiring financial data:", err);
      const msg = getInvoiceErrorMessage(err, "Failed to re-acquire financial data.");
      showStatusToast(msg, "error");
    } finally {
      setReacquiring(false);
    }
  };

  const applyDeliveryState = (invoiceId, state) => {
    setDeliveryState(state);
    // A recorded SENT delivery means the invoice was delivered, even if its stored status is still
    // APPROVED / READY_TO_SEND (sent before the backend moved invoices to SENT on delivery).
    // Show it as SENT so Send is no longer offered. Display only — the stored status is unchanged.
    if (state.deliveryStatus === DELIVERY_STATUS.SENT_TO_CLIENT) {
      setInvoice((prev) =>
        prev?.invoiceId === invoiceId && (prev.invoiceStatus === "APPROVED" || prev.invoiceStatus === "READY_TO_SEND")
          ? { ...prev, invoiceStatus: "SENT" }
          : prev
      );
    }
  };

  const loadDeliveryState = async (invoiceId) => {
    try {
      applyDeliveryState(invoiceId, toDeliveryState(await getInvoiceDeliveries(invoiceId)));
    } catch (err) {
      console.error("[InvoiceDetail] Error loading delivery history:", err);
    }
  };

  // The invoice's own delivery fields (backend summary) are the source of truth; the delivery
  // history is read only when the response carries none (an older backend).
  useEffect(() => {
    if (invoice?.invoiceId && (invoice?.invoiceStatus === "APPROVED" || invoice?.invoiceStatus === "READY_TO_SEND" || invoice?.invoiceStatus === "SENT")) {
      const fromInvoice = deliveryFromInvoice(invoice);
      if (fromInvoice) applyDeliveryState(invoice.invoiceId, fromInvoice);
      else loadDeliveryState(invoice.invoiceId);
    }
  }, [invoice?.invoiceId, invoice?.invoiceStatus, invoice?.deliveryStatus]);


  /**
   * Send to Client action.
   * Calls POST /api/v1/invoices/{invoiceId}/send.
   * Backend resolves recipient either from invoice.email or falls back to
   * invoice.clientId -> Client -> Client.email for legacy invoices.
   */
  const handleSendToClient = async () => {
    if (!invoice?.invoiceId || sendingToClient) return;
    setSendingToClient(true);
    try {
      let backendResult = null;
      try {
        backendResult = await sendInvoiceToClient(invoice.invoiceId);
      } catch (apiErr) {
        console.error("[InvoiceDetail] Error sending invoice to client:", apiErr);
        const msg = getInvoiceDeliveryErrorMessage(apiErr, "Failed to send invoice to client.");
        showStatusToast(msg, "error");
        setSendingToClient(false);
        loadDeliveryState(invoice.invoiceId);
        return;
      }

      // The address the backend actually used.
      const resolvedEmail = backendResult?.recipientEmail || null;

      // The backend answers 200 for every attempt; only a SENT result may be shown as sent.
      const outcome = interpretSendResult(backendResult);
      if (outcome.kind !== DELIVERY_OUTCOME.SENT) {
        if (outcome.entry) {
          setDeliveryState(outcome.entry);
          setIsSendToClientOpen(false);
        }
        showStatusToast(outcome.message, outcome.toastType);
        return;
      }

      setDeliveryState(outcome.entry);
      setIsSendToClientOpen(false);
      showStatusToast(
        `Invoice ${invoice.invoiceNumber || invoice.invoiceId} sent${resolvedEmail ? ` to ${resolvedEmail}` : " to client"}.`,
        "success"
      );
      // Sending creates the receivable — continue the workflow there.
      navigate(RECEIVABLES_PATH, {
        state: { sentInvoiceId: invoice.invoiceId, from: "invoice-detail" },
      });
    } catch (err) {
      const msg = getInvoiceDeliveryErrorMessage(err, "Failed to send invoice to client.");
      showStatusToast(msg, "error");
    } finally {
      setSendingToClient(false);
    }
  };

  if (loading) {
    return (
      <div className="flex h-80 items-center justify-center">
        <Loader size="lg" text="Loading authoritative invoice details..." />
      </div>
    );
  }

  if (errorMsg && !invoice) {
    return (
      <div className="mx-auto w-full max-w-4xl space-y-6">
        <PageCard>
          <PageCardContent className="p-10 text-center space-y-4">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-rose-50 text-rose-600">
              <AlertTriangle className="h-7 w-7" />
            </div>
            <div className="space-y-1.5 max-w-md mx-auto">
              <h3 className="text-lg font-bold text-slate-800">Invoice Unavailable</h3>
              <p className="text-sm text-slate-600">{errorMsg}</p>
            </div>
            <div className="flex items-center justify-center gap-3 pt-3">
              <Button
                variant="outline"
                size="small"
                onClick={() => navigate(TAX_WORKSPACE_PATH)}
                className="text-xs"
              >
                <ArrowLeft className="mr-1.5 h-3.5 w-3.5" /> Back to Tax Workspace
              </Button>
              {effectiveId && (
                <Button
                  variant="outline"
                  size="small"
                  onClick={() => navigate(backToTaxUrl)}
                  className="text-xs"
                >
                  Go to Tax Calculation
                </Button>
              )}
              <Button
                variant="primary"
                size="small"
                onClick={() => loadInvoice(true)}
                className="bg-[#0A0082] hover:bg-[#0A0082]/90 text-white text-xs font-semibold"
              >
                Retry
              </Button>
            </div>
          </PageCardContent>
        </PageCard>
      </div>
    );
  }

  const currency = invoice?.currency || "USD";
  const items = Array.isArray(invoice?.items) ? invoice.items : [];
  const taxBreakdown = Array.isArray(invoice?.taxBreakdown) ? invoice.taxBreakdown : [];

  // Actual snapshot billing period from backend data
  const billingPeriod =
    invoice?.billingPeriod ||
    (invoice?.billingPeriodStart && invoice?.billingPeriodEnd
      ? formatBillingPeriod(invoice.billingPeriodStart, invoice.billingPeriodEnd)
      : "—");

  const projectName =
    invoice?.projectName ||
    "—";

  const projectCode =
    invoice?.projectCode ||
    (invoice?.projectId ? `PRJ-${invoice.projectId}` : null) ||
    "—";

  const clientName =
    invoice?.clientName ||
    "—";

  const effectiveTaxBreakdown =
    taxBreakdown.length > 0
      ? taxBreakdown
      : [];

  const isDeliveryStage =
    invoice?.invoiceStatus === "APPROVED" || invoice?.invoiceStatus === "READY_TO_SEND" || invoice?.invoiceStatus === "SENT";
  const isSentToClient = deliveryState.deliveryStatus === DELIVERY_STATUS.SENT_TO_CLIENT;
  const deliveryView = describeDelivery(deliveryState);
  const DELIVERY_BANNER_TONE = {
    SIMULATED: "border-violet-200 bg-violet-50/60 text-violet-800",
    FAILED: "border-rose-200 bg-rose-50/60 text-rose-800",
    UNCERTAIN: "border-rose-200 bg-rose-50/60 text-rose-800",
  };

  // Reminders exist once the invoice is sent (a receivable exists); Finance roles only.
  const showRemindersTab =
    Boolean(invoice?.invoiceId) && reminderRoles.isFinance && (invoice?.invoiceStatus === "SENT" || isSentToClient);
  const activeTab = showRemindersTab && searchParams.get("tab") === "reminders" ? "reminders" : "invoice";
  const setActiveTab = (tab) => {
    const next = new URLSearchParams(searchParams);
    if (tab === "invoice") next.delete("tab");
    else next.set("tab", tab);
    setSearchParams(next, { replace: true, state: location.state });
  };

  return (
    <div className="mx-auto w-full max-w-5xl space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
        <div className="flex items-start gap-3">
          <BackIconButton
            onClick={() => navigate(isFromTaxCalculation ? TAX_WORKSPACE_PATH : INVOICE_WORKSPACE_PATH)}
            label="Back to Invoices"
          />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="font-mono text-lg sm:text-xl font-bold tracking-tight text-slate-900 break-all">
                {invoice?.invoiceNumber || "Invoice"}
              </h1>
              {invoice?.invoiceStatus && (
                <StatusBadge label={invoice.invoiceStatus} size="sm" />
              )}
            </div>
            {isDeliveryStage && isSentToClient ? (
              <p className="mt-1 flex flex-wrap items-center gap-x-1.5 text-xs text-slate-500">
                <MailCheck className="h-3.5 w-3.5 text-teal-600" />
                <span className="font-semibold text-teal-700">Sent to client</span>
                <span aria-hidden="true">·</span>
                {deliveryState.sentAt && <span>{formatDateTime24(deliveryState.sentAt)}</span>}
                {deliveryState.sentBy && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>by {deliveryState.sentBy}</span>
                  </>
                )}
              </p>
            ) : (
              <p className="mt-1 text-xs text-slate-500">Customer invoice</p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2.5 self-end sm:self-auto">
          <Button
            variant="outline"
            size="small"
            onClick={() => window.print()}
            className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 border-slate-300 hover:bg-slate-50 shadow-2xs"
          >
            <FileText className="h-3.5 w-3.5 text-slate-500" />
            <span>Print / PDF</span>
          </Button>

          {(invoice?.invoiceStatus === "GENERATED" || !invoice?.invoiceStatus) && (
            <Button
              variant="primary"
              size="small"
              onClick={handleSubmitForApproval}
              disabled={submitting || refreshing}
              className="bg-[#0A0082] hover:bg-[#0A0082]/90 text-white flex items-center gap-1.5 text-xs font-semibold shadow-xs"
            >
              <Send className="h-3.5 w-3.5" />
              <span>{submitting ? "Submitting..." : "Submit for Approval"}</span>
            </Button>
          )}
        </div>
      </div>

      {/* Delivery notice — only while delivery still needs attention (approved, not yet sent / simulated).
          A completed delivery is shown inline in the header instead of as a banner. */}
      {isDeliveryStage && !isSentToClient && (
        <div
          data-testid="delivery-banner"
          className={`flex items-center gap-2.5 rounded-lg border px-3.5 py-2.5 text-xs ${DELIVERY_BANNER_TONE[deliveryView.state] || "border-amber-200 bg-amber-50/60 text-amber-800"}`}
        >
          <MailCheck className="h-4 w-4 shrink-0" />
          <span className="font-semibold">{deliveryView.state === "NOT_SENT" ? "Not sent" : deliveryView.badge}</span>
          <span className="text-slate-600">
            {deliveryView.caption || "Invoice is approved and ready to be sent to the client."}
          </span>
        </div>
      )}

      {/* At-a-glance summary */}
      <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-slate-200 bg-slate-200 sm:grid-cols-4">
        {[
          { label: "Client", value: clientName, icon: Building2 },
          { label: "Project", value: projectName, icon: Briefcase },
          { label: "Billing period", value: billingPeriod, icon: Calendar },
          { label: "Grand total", value: formatCurrency(invoice?.grandTotal, currency), icon: DollarSign, strong: true },
        ].map(({ label, value, icon: Icon, strong }) => (
          <div key={label} className="min-w-0 bg-white px-4 py-3">
            <dt className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wide text-slate-400">
              <Icon className="h-3.5 w-3.5" /> {label}
            </dt>
            <dd
              className={`mt-1 truncate ${strong ? "text-base font-bold tabular-nums text-slate-900" : "text-sm font-semibold text-slate-800"}`}
              title={typeof value === "string" ? value : undefined}
            >
              {value || "—"}
            </dd>
          </div>
        ))}
      </dl>

      {/* Payment position (Payment Tracking) — "Payments & Outstanding Balance".
          Only invoices sent to the client have a receivable/balance.
          Temporarily hidden. Restore by uncommenting the block below; the import
          at the top of this file is intentionally left in place so that is the
          only step needed.
      {invoice?.invoiceId && (invoice?.invoiceStatus === "SENT" || deliveryState.deliveryStatus === DELIVERY_STATUS.SENT_TO_CLIENT) && (
        <InvoicePaymentBalance invoiceId={invoice.invoiceId} />
      )}
      */}

      {/* Tabs — split the invoice from its payment reminders so neither crowds the other. */}
      {showRemindersTab && (
        <div role="tablist" aria-label="Invoice sections" className="flex gap-1 border-b border-slate-200">
          {[
            { key: "invoice", label: "Invoice", icon: FileText },
            { key: "reminders", label: "Payment Reminders", icon: BellRing },
          ].map(({ key, label, icon: Icon }) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={activeTab === key}
              onClick={() => setActiveTab(key)}
              className={`-mb-px flex items-center gap-1.5 border-b-2 px-3.5 py-2 text-sm font-medium transition-colors ${activeTab === key
                  ? "border-[#0A0082] text-[#0A0082]"
                  : "border-transparent text-slate-500 hover:text-slate-800"
                }`}
            >
              <Icon className="h-4 w-4" /> {label}
            </button>
          ))}
        </div>
      )}

      {activeTab === "reminders" ? (
        <InvoiceReminderPanel invoiceId={invoice.invoiceId} />
      ) : (
      <>

      {/* GST determination + expected TDS (informational), then the bank + TDS settlement once the invoice is sent. Finance roles only. */}
      {invoice?.invoiceId && (
        <InvoiceTaxReviewPanel invoiceId={invoice.invoiceId} onLoaded={setGstReview} clientId={invoice.clientId || null} invoiceDate={invoice.invoiceDate || null} />
      )}
      {invoice?.invoiceId && (invoice?.invoiceStatus === "SENT" || deliveryState.deliveryStatus === DELIVERY_STATUS.SENT_TO_CLIENT) && (
        <InvoiceSettlementPanel invoiceId={invoice.invoiceId} />
      )}

      {/* Correction Section (Phase 2B & Phase 2C Non-Financial Correction) */}
      {invoice?.invoiceStatus === "REJECTED" && (
        <div
          className={`rounded-xl border p-5 space-y-4 shadow-sm ${invoice.correctionRequired
              ? "border-rose-200 bg-rose-50/70"
              : "border-emerald-200 bg-emerald-50/50"
            }`}
        >
          <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3 border-b pb-4 border-slate-200/80">
            <div className="flex items-start gap-3">
              <div
                className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${invoice.correctionRequired
                    ? "bg-rose-100 text-rose-600"
                    : "bg-emerald-100 text-emerald-600"
                  }`}
              >
                {invoice.correctionRequired ? (
                  <AlertTriangle className="h-5 w-5" />
                ) : (
                  <CheckCircle2 className="h-5 w-5" />
                )}
              </div>
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2.5">
                  <h2 className="text-base font-semibold text-slate-900">
                    {invoice.correctionRequired ? "Correction Required" : "Correction Completed"}
                  </h2>
                  <StatusBadge label="REJECTED" size="sm" />
                  {invoice.correctionRequired ? (
                    <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-bold bg-rose-100 text-rose-800 border border-rose-200">
                      Correction Required
                    </span>
                  ) : (
                    <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">
                      Ready to Resubmit
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-700">
                  {invoice.correctionRequired
                    ? "This invoice was rejected and requires correction before it can be resubmitted. Financial or non-financial corrections can be performed below."
                    : "Correction completed. Financial data has been refreshed from the authoritative billing source."}
                </p>
                {invoice.lastCorrectedAt && (
                  <p className="text-[11px] text-slate-500 font-medium">
                    Last corrected: {formatDisplayDateTime(invoice.lastCorrectedAt)}
                  </p>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 self-end sm:self-auto shrink-0 pt-1 sm:pt-0">
              {effectiveId && (
                <Button
                  variant="outline"
                  size="small"
                  onClick={() => navigate(backToTaxUrl)}
                  className="text-xs bg-white text-slate-700 border-slate-300 hover:bg-slate-100/50 font-medium"
                >
                  Review Tax Calculation
                </Button>
              )}

              <Button
                variant="outline"
                size="small"
                onClick={() => setIsRefreshModalOpen(true)}
                disabled={refreshing || refreshingAfterCorrection || savingCorrection || reacquiring}
                className="text-xs bg-white text-indigo-700 border-indigo-200 hover:bg-indigo-50 font-medium flex items-center gap-1.5"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${refreshingAfterCorrection ? "animate-spin" : ""}`} />
                {refreshingAfterCorrection ? "Recalculating..." : "Recalculate invoice"}
              </Button>

              {invoice.correctionRequired === false ? (
                <Button
                  variant="primary"
                  size="small"
                  onClick={() => setIsResubmitOpen(true)}
                  disabled={submitting || refreshing || refreshingAfterCorrection || savingCorrection || reacquiring}
                  className="bg-[#0A0082] hover:bg-[#0A0082]/90 text-white text-xs font-semibold flex items-center gap-1.5"
                >
                  <Send className="h-3.5 w-3.5" />
                  {submitting ? "Resubmitting..." : "Resubmit for Approval"}
                </Button>
              ) : null}
            </div>
          </div>

          {/* Context Details: Invoice Number, Current Status, Rejection Reason */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="rounded-lg border border-slate-200/80 bg-white p-3 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-slate-500 font-medium">Invoice Number:</span>
                <span className="font-mono font-bold text-indigo-700">{invoice?.invoiceNumber || "—"}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500 font-medium">Current Status:</span>
                <StatusBadge label="REJECTED" size="sm" />
              </div>
              {invoice?.lastCorrectedAt && (
                <div className="flex items-center justify-between border-t border-slate-100 pt-1.5">
                  <span className="text-slate-500 font-medium">Last Corrected:</span>
                  <span className="font-medium text-slate-700">{formatDisplayDateTime(invoice.lastCorrectedAt)}</span>
                </div>
              )}
            </div>

            <div className="rounded-lg border border-slate-200/80 bg-white p-3 space-y-1">
              <span className="block text-[10px] font-bold uppercase tracking-wider text-rose-600">
                Rejection Reason (Audit Record)
              </span>
              <p className="mt-1 text-sm font-medium text-slate-800 italic">
                "{latestRejectionReason || "No specific rejection reason recorded."}"
              </p>
            </div>
          </div>

          {/* Correction Paths when correctionRequired === true */}
          {invoice.correctionRequired ? (
            <div className="space-y-4">
              {/* Path 1: Non-Financial Correction (Phase 2C) */}
              <div className="rounded-lg border border-amber-200 bg-white p-4 space-y-3 shadow-xs">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 border-b border-slate-100 pb-2.5">
                  <div>
                    <h3 className="text-sm font-bold text-slate-800 flex items-center gap-1.5">
                      <Edit3 className="h-4 w-4 text-indigo-600" />
                      Non-Financial Correction
                    </h3>
                    <p className="text-xs text-slate-500">
                      Client Name and Project Name can be corrected. All financial details (quantities, rates, taxes, and amounts) remain authoritative and read-only.
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
                  {/* Client Name Input */}
                  <div className="space-y-1">
                    <label htmlFor="edit-client-name" className="block text-xs font-bold text-slate-700">
                      Client Name <span className="text-rose-500">*</span>
                    </label>
                    <input
                      id="edit-client-name"
                      type="text"
                      value={editClientName}
                      onChange={(e) => {
                        const val = e.target.value;
                        setEditClientName(val);
                        if (val.trim()) {
                          setClientNameError(val.length > 150 ? "Client Name cannot exceed 150 characters." : "");
                        }
                      }}
                      placeholder="Enter client name..."
                      disabled={savingCorrection || reacquiring}
                      className={`w-full rounded-lg border px-3 py-2 text-sm text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-1 ${clientNameError
                          ? "border-rose-300 focus:border-rose-500 focus:ring-rose-500 bg-rose-50/30"
                          : "border-slate-300 focus:border-indigo-500 focus:ring-indigo-500"
                        }`}
                    />
                    <div className="flex items-center justify-between text-[11px]">
                      <div>{clientNameError && <span className="text-rose-600 font-medium">{clientNameError}</span>}</div>
                      <span className={editClientName.length > 150 ? "text-rose-600 font-bold" : "text-slate-400"}>
                        {editClientName.length}/150
                      </span>
                    </div>
                  </div>

                  {/* Project Name Input */}
                  <div className="space-y-1">
                    <label htmlFor="edit-project-name" className="block text-xs font-bold text-slate-700">
                      Project Name <span className="text-rose-500">*</span>
                    </label>
                    <input
                      id="edit-project-name"
                      type="text"
                      value={editProjectName}
                      onChange={(e) => {
                        const val = e.target.value;
                        setEditProjectName(val);
                        if (val.trim()) {
                          setProjectNameError(val.length > 150 ? "Project Name cannot exceed 150 characters." : "");
                        }
                      }}
                      placeholder="Enter project name..."
                      disabled={savingCorrection || reacquiring}
                      className={`w-full rounded-lg border px-3 py-2 text-sm text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-1 ${projectNameError
                          ? "border-rose-300 focus:border-rose-500 focus:ring-rose-500 bg-rose-50/30"
                          : "border-slate-300 focus:border-indigo-500 focus:ring-indigo-500"
                        }`}
                    />
                    <div className="flex items-center justify-between text-[11px]">
                      <div>{projectNameError && <span className="text-rose-600 font-medium">{projectNameError}</span>}</div>
                      <span className={editProjectName.length > 150 ? "text-rose-600 font-bold" : "text-slate-400"}>
                        {editProjectName.length}/150
                      </span>
                    </div>
                  </div>
                </div>

                {/* Action Buttons */}
                <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                  <Button
                    variant="outline"
                    size="small"
                    onClick={handleResetCorrection}
                    disabled={savingCorrection || reacquiring}
                    className="text-xs"
                  >
                    Reset
                  </Button>
                  <Button
                    variant="primary"
                    size="small"
                    onClick={handleSaveCorrection}
                    disabled={savingCorrection || reacquiring || !editClientName.trim() || !editProjectName.trim()}
                    className="bg-[#0A0082] hover:bg-[#0A0082]/90 text-white text-xs font-semibold flex items-center gap-1.5"
                  >
                    <Save className={`h-3.5 w-3.5 ${savingCorrection ? "animate-spin" : ""}`} />
                    {savingCorrection ? "Saving Correction..." : "Save Correction"}
                  </Button>
                </div>
              </div>

              {/* Path 2: Financial Correction (Phase 2B) */}
              <div className="rounded-lg border border-indigo-200 bg-white p-4 space-y-3 shadow-xs">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 border-b border-slate-100 pb-2.5">
                  <div>
                    <h3 className="text-sm font-bold text-slate-800 flex items-center gap-1.5">
                      <RefreshCw className="h-4 w-4 text-indigo-600" />
                      Financial Correction
                    </h3>
                    <p className="text-xs text-slate-600 mt-0.5">
                      Financial values are read-only. Correct the underlying billing source first, then use Re-acquire & Recalculate to refresh this invoice.
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3 bg-slate-50 rounded-lg border border-slate-200 text-xs">
                  <div>
                    <span className="text-slate-500 font-medium block">Current Subtotal:</span>
                    <span className="tabular-nums font-bold text-slate-800 text-sm mt-0.5 block">
                      {formatCurrency(invoice?.subtotal, currency)}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 font-medium block">Current Total Tax:</span>
                    <span className="tabular-nums font-bold text-slate-800 text-sm mt-0.5 block">
                      {formatCurrency(invoice?.totalTax, currency)}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 font-medium block">Current Grand Total:</span>
                    <span className="tabular-nums font-bold text-indigo-900 text-sm mt-0.5 block">
                      {formatCurrency(invoice?.grandTotal, currency)}
                    </span>
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pt-1">
                  <p className="text-[11px] text-slate-500 italic">
                    Re-acquires approved time & charges from the authoritative source, rebuilds the snapshot, recalculates tax, and updates invoice totals.
                  </p>
                  <Button
                    variant="primary"
                    size="small"
                    onClick={() => setIsReacquireModalOpen(true)}
                    disabled={reacquiring || savingCorrection}
                    className="bg-[#0A0082] hover:bg-[#0A0082]/90 text-white text-xs font-semibold flex items-center gap-1.5 shrink-0 self-end sm:self-auto"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${reacquiring ? "animate-spin" : ""}`} />
                    {reacquiring ? "Re-acquiring financial data..." : "Re-acquire & Recalculate"}
                  </Button>
                </div>
              </div>
            </div>
          ) : (
            /* When correctionRequired === false */
            <div className="space-y-4">
              {/* Financial Success Summary */}
              <div className="rounded-lg border border-emerald-200 bg-white p-4 space-y-3 shadow-xs">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 border-b border-slate-100 pb-2.5">
                  <div>
                    <h3 className="text-xs font-bold uppercase tracking-wider text-emerald-800 flex items-center gap-1.5">
                      <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                      Authoritative Financial Summary
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Financial data has been refreshed from the authoritative billing source. All values remain read-only.
                    </p>
                  </div>
                  <Button
                    variant="outline"
                    size="small"
                    onClick={() => setIsReacquireModalOpen(true)}
                    disabled={reacquiring || savingCorrection || submitting}
                    className="text-xs text-indigo-700 border-indigo-200 hover:bg-indigo-50 flex items-center gap-1"
                  >
                    <RefreshCw className={`h-3 w-3 ${reacquiring ? "animate-spin" : ""}`} />
                    Re-acquire Again
                  </Button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3 bg-emerald-50/50 rounded-lg border border-emerald-100 text-xs">
                  <div>
                    <span className="text-slate-500 font-medium block">Refreshed Subtotal</span>
                    <span className="tabular-nums font-bold text-slate-900 text-sm mt-0.5 block">
                      {formatCurrency(invoice?.subtotal, currency)}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 font-medium block">Refreshed Total Tax</span>
                    <span className="tabular-nums font-bold text-slate-900 text-sm mt-0.5 block">
                      {formatCurrency(invoice?.totalTax, currency)}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 font-medium block">Refreshed Grand Total</span>
                    <span className="tabular-nums font-bold text-emerald-900 text-sm mt-0.5 block">
                      {formatCurrency(invoice?.grandTotal, currency)}
                    </span>
                  </div>
                </div>
              </div>

              {/* Non-Financial Details Summary */}
              <div className="rounded-lg border border-slate-200 bg-white p-4 space-y-3 shadow-xs">
                <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                  <div>
                    <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                      Non-Financial Details
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Correction saved. Ready to resubmit for approval.
                    </p>
                  </div>
                  <Button
                    variant="outline"
                    size="small"
                    onClick={() => setIsEditingCorrection(true)}
                    disabled={reacquiring || savingCorrection || submitting}
                    className="text-xs text-indigo-700 border-indigo-200 hover:bg-indigo-50 flex items-center gap-1"
                  >
                    <Edit3 className="h-3 w-3" />
                    Edit Correction
                  </Button>
                </div>

                {isEditingCorrection ? (
                  <div className="space-y-3 pt-1">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="space-y-1">
                        <label htmlFor="edit-client-name-re" className="block text-xs font-bold text-slate-700">
                          Client Name <span className="text-rose-500">*</span>
                        </label>
                        <input
                          id="edit-client-name-re"
                          type="text"
                          value={editClientName}
                          onChange={(e) => setEditClientName(e.target.value)}
                          disabled={savingCorrection || reacquiring}
                          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-800 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                        />
                        {clientNameError && <p className="text-xs text-rose-600">{clientNameError}</p>}
                      </div>
                      <div className="space-y-1">
                        <label htmlFor="edit-project-name-re" className="block text-xs font-bold text-slate-700">
                          Project Name <span className="text-rose-500">*</span>
                        </label>
                        <input
                          id="edit-project-name-re"
                          type="text"
                          value={editProjectName}
                          onChange={(e) => setEditProjectName(e.target.value)}
                          disabled={savingCorrection || reacquiring}
                          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-800 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                        />
                        {projectNameError && <p className="text-xs text-rose-600">{projectNameError}</p>}
                      </div>
                    </div>
                    <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                      <Button
                        variant="outline"
                        size="small"
                        onClick={() => {
                          handleResetCorrection();
                          setIsEditingCorrection(false);
                        }}
                        disabled={savingCorrection || reacquiring}
                        className="text-xs"
                      >
                        Cancel
                      </Button>
                      <Button
                        variant="primary"
                        size="small"
                        onClick={handleSaveCorrection}
                        disabled={savingCorrection || reacquiring || !editClientName.trim() || !editProjectName.trim()}
                        className="bg-[#0A0082] hover:bg-[#0A0082]/90 text-white text-xs font-semibold flex items-center gap-1.5"
                      >
                        <Save className={`h-3.5 w-3.5 ${savingCorrection ? "animate-spin" : ""}`} />
                        {savingCorrection ? "Saving..." : "Save Correction"}
                      </Button>
                    </div>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs bg-slate-50 p-3 rounded-lg border border-slate-100">
                    <div>
                      <span className="text-slate-400 text-[10px] font-bold uppercase tracking-wider block">Client Name</span>
                      <span className="font-semibold text-slate-800 text-sm mt-0.5 block">{invoice?.clientName || "—"}</span>
                    </div>
                    <div>
                      <span className="text-slate-400 text-[10px] font-bold uppercase tracking-wider block">Project Name</span>
                      <span className="font-semibold text-slate-800 text-sm mt-0.5 block">{invoice?.projectName || "—"}</span>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Customer-Facing Invoice Document */}
      <InvoiceDocument
        invoice={invoice}
        snapshotId={snapshotId || invoice?.billingSnapshotId}
        taxCalc={taxCalc}
        snapshotData={snapshotData || taxCalc || occurrence}
        occurrence={occurrence}
        companyProfile={companyProfile}
        deliveryState={deliveryState}
        presentation="card"
        showStatus={false}
        gstReview={gstReview}
      />

      {/* Authoritative Record Notice */}
      <div className="flex items-start gap-2.5 px-1 py-2 text-xs text-slate-400">
        <ShieldCheck className="h-3.5 w-3.5 flex-shrink-0 text-emerald-500 mt-0.5" />
        <p>
          <span className="font-semibold text-slate-500">Authoritative Financial Record.</span>{" "}
          Invoice amounts and tax breakdowns are generated by the backend financial engine and are read-only for this billing snapshot.
        </p>
      </div>

      {/* Send to Client is the only action on an APPROVED / READY_TO_SEND invoice,
          so hiding it for the Finance Manager would otherwise leave an empty
          bordered footer — the footer itself is dropped in that case. */}
      {(invoice?.invoiceStatus === "PENDING_APPROVAL" ||
        ((invoice?.invoiceStatus === "APPROVED" || invoice?.invoiceStatus === "READY_TO_SEND") && canSendToClient)) && (
        <div className="mt-8 flex flex-wrap justify-end gap-2 border-t border-slate-200 pt-5">
          {invoice.invoiceStatus === "PENDING_APPROVAL" && (
            <>
              <Button
                variant="primary"
                size="small"
                onClick={() => openDecisionModal("approve")}
                disabled={approving || rejecting || refreshing || decisionBlocked}
                className="bg-emerald-700 hover:bg-emerald-800 text-white flex items-center gap-1.5 text-xs font-semibold"
              >
                <ThumbsUp className="h-3.5 w-3.5" />
                {lockingAction === "approve" ? "Acquiring lock..." : approving ? "Approving..." : "Approve"}
              </Button>

              <Button
                variant="outline"
                size="small"
                onClick={() => openDecisionModal("reject")}
                disabled={approving || rejecting || refreshing || decisionBlocked}
                className="border-rose-300 text-rose-700 hover:bg-rose-50 hover:border-rose-400 flex items-center gap-1.5 text-xs font-semibold"
              >
                <XCircle className="h-3.5 w-3.5 text-rose-600" />
                {lockingAction === "reject" ? "Acquiring lock..." : "Reject Invoice"}
              </Button>
            </>
          )}

          {canSendToClient && (invoice.invoiceStatus === "APPROVED" || invoice.invoiceStatus === "READY_TO_SEND") && (
            <Button
              variant="primary"
              size="small"
              onClick={() => setIsSendToClientOpen(true)}
              // Not while a send is pending or its outcome is uncertain: it could email the client twice.
              disabled={sendingToClient || refreshing || !deliveryView.canSend}
              title={deliveryView.canSend ? undefined : deliveryView.caption}
              className="bg-teal-700 hover:bg-teal-800 text-white flex items-center gap-1.5 text-xs font-semibold"
            >
              <MailCheck className="h-3.5 w-3.5" />
              {deliveryView.buttonLabel}
            </Button>
          )}
        </div>
      )}
      </>
      )}

      {/* Confirmation Modal for Approve */}
      <Modal
        isOpen={isConfirmOpen}
        onClose={() => !approving && closeDecisionModal()}
        title="Approve Invoice"
        size="md"
      >
        <div className="space-y-4">
          <p className="text-sm text-slate-600">
            Are you sure you want to approve this invoice?
          </p>
          <div className="rounded-lg bg-slate-50 p-3 text-xs space-y-1 text-slate-600">
            <div>
              <span className="font-semibold">Invoice Number:</span>{" "}
              <span className="font-mono text-indigo-700 font-bold">{invoice?.invoiceNumber || "—"}</span>
            </div>
            <div>
              <span className="font-semibold">Grand Total:</span>{" "}
              <span className="tabular-nums font-bold text-slate-800">
                {formatCurrency(invoice?.grandTotal, currency)}
              </span>
            </div>
          </div>
          {/* Tax data guard (Finance roles only load the review; others see the dialog unchanged). */}
          {gstReview?.gst && !gstReview.consistent && approveIssues.taxMismatch && (
            <p role="alert" className="rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800" data-testid="approve-tax-mismatch">
              The invoice&apos;s tax does not match the GST determination ({approveIssues.taxIssues.join(" ") || "see GST & Expected TDS"}). The backend
              refuses this approval — recalculate the invoice&apos;s tax and resubmit it.
            </p>
          )}
          {gstReview?.gst && !gstReview.consistent && approveIssues.prerequisiteIssues.length > 0 && (
            <p role="alert" className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800" data-testid="approve-prerequisites">
              The tax is correct, but the backend refuses this approval until this is resolved: {approveIssues.prerequisiteIssues.join(" ")}
            </p>
          )}
          {gstReview?.gst && !gstReview.consistent && approveIssues.unknownIssues.length > 0 && (
            <p role="alert" className="rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800" data-testid="approve-review-issues">
              The backend refuses this approval: {approveIssues.unknownIssues.join(" ")} Re-run the GST review under GST &amp; Expected TDS for the current reason.
            </p>
          )}
          {gstReview?.conversion && gstReview.conversion.baseCurrency !== gstReview.conversion.targetCurrency && (
            <div className="rounded-md border border-sky-200 bg-sky-50 px-3 py-2 text-xs text-sky-900" data-testid="approve-fx">
              Approval freezes the conversion: 1 {gstReview.conversion.baseCurrency} = {gstReview.conversion.exchangeRate}{" "}
              {gstReview.conversion.targetCurrency} (rate date {gstReview.conversion.rateEffectiveDate || "—"}, revision{" "}
              {gstReview.conversion.rateRevision ?? "—"}) · taxable {formatCurrency(gstReview.conversion.taxableAmountInr, gstReview.conversion.targetCurrency)} · GST{" "}
              {formatCurrency(gstReview.conversion.totalGstInr, gstReview.conversion.targetCurrency)}. Later rate changes never alter it.
            </div>
          )}
          {gstReview && !gstReview.gst && (
            <label className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
              <input
                type="checkbox"
                className="mt-0.5"
                checked={noGstAcknowledged}
                onChange={(e) => setNoGstAcknowledged(e.target.checked)}
                aria-label="Approve without GST determination"
              />
              <span>
                No GST determination exists for this invoice (missing approved company registration or customer tax profile — see GST &amp; Expected TDS).
                No GST snapshot will be frozen. I confirm the invoice&apos;s existing tax is correct.
              </span>
            </label>
          )}
          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
            <Button
              variant="outline"
              size="small"
              onClick={closeDecisionModal}
              disabled={approving}
              className="text-xs"
            >
              Cancel
            </Button>
            <Button
              variant="primary"
              size="small"
              onClick={handleApprove}
              disabled={approving || Boolean(gstReview?.gst && !gstReview.consistent) || Boolean(gstReview && !gstReview.gst && !noGstAcknowledged)}
              className="bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold"
            >
              {approving ? "Approving..." : "Yes, Approve Invoice"}
            </Button>
          </div>
        </div>
      </Modal>

      {/* Confirmation Modal for Reject Invoice (Section 3) */}
      <Modal
        isOpen={isRejectOpen}
        onClose={() => !rejecting && closeDecisionModal()}
        title="Reject Invoice"
        size="md"
      >
        <div className="space-y-4">
          <p className="text-sm text-slate-600">
            Please provide the rejection reason for this invoice. The rejection reason is mandatory and will be recorded for audit and correction tracking.
          </p>

          {/* Basic Invoice Context */}
          <div className="rounded-lg bg-slate-50 p-3.5 text-xs space-y-1.5 border border-slate-200">
            <div className="flex justify-between">
              <span className="text-slate-500 font-medium">Invoice Number:</span>
              <span className="font-mono font-bold text-indigo-700">{invoice?.invoiceNumber || "—"}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500 font-medium">Client:</span>
              <span className="font-semibold text-slate-800">{invoice?.clientName || "—"}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500 font-medium">Project:</span>
              <span className="font-semibold text-slate-800">{invoice?.projectName || "—"}</span>
            </div>
            <div className="flex justify-between border-t border-slate-200 pt-1.5">
              <span className="text-slate-700 font-bold">Grand Total:</span>
              <span className="tabular-nums font-bold text-slate-900">
                {formatCurrency(invoice?.grandTotal, currency)}
              </span>
            </div>
          </div>

          {/* Rejection Reason Input */}
          <div className="space-y-1.5">
            <label htmlFor="rejection-reason" className="block text-xs font-bold text-slate-700">
              Rejection Reason <span className="text-rose-500">*</span>
            </label>
            <textarea
              id="rejection-reason"
              rows={4}
              value={rejectionReason}
              onChange={(e) => {
                const val = e.target.value;
                setRejectionReason(val);
                if (val.length > 500) {
                  setRejectError("Rejection reason cannot exceed 500 characters.");
                } else {
                  setRejectError("");
                }
              }}
              placeholder="Enter the reason for rejecting this invoice..."
              className={`w-full rounded-lg border p-2.5 text-sm text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-1 ${rejectError
                  ? "border-rose-300 focus:border-rose-500 focus:ring-rose-500 bg-rose-50/30"
                  : "border-slate-300 focus:border-indigo-500 focus:ring-indigo-500"
                }`}
              disabled={rejecting}
            />
            <div className="flex items-center justify-between text-xs">
              <div>
                {rejectError && <span className="text-rose-600 font-medium">{rejectError}</span>}
              </div>
              <span className={rejectionReason.length > 500 ? "text-rose-600 font-bold" : "text-slate-400"}>
                {rejectionReason.length}/500
              </span>
            </div>
          </div>

          {/* Modal Buttons */}
          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
            <Button
              variant="outline"
              size="small"
              onClick={closeDecisionModal}
              disabled={rejecting}
              className="text-xs"
            >
              Cancel
            </Button>
            <Button
              variant="primary"
              size="small"
              onClick={handleReject}
              disabled={
                rejecting ||
                !rejectionReason.trim() ||
                rejectionReason.length > 500
              }
              className="bg-rose-700 hover:bg-rose-800 text-white text-xs font-semibold disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {rejecting ? "Rejecting..." : "Reject Invoice"}
            </Button>
          </div>
        </div>
      </Modal>

      {/* Confirmation Modal for Resubmit Invoice (Section 7) */}
      <Modal
        isOpen={isResubmitOpen}
        onClose={() => !submitting && setIsResubmitOpen(false)}
        title="Resubmit Invoice for Approval"
        size="md"
      >
        <div className="space-y-4">
          <p className="text-sm text-slate-700">
            The invoice has been refreshed from the latest billing and tax data. Are you sure you want to resubmit it for approval?
          </p>

          <div className="rounded-lg bg-slate-50 p-3.5 text-xs space-y-1.5 border border-slate-200">
            <div className="flex justify-between">
              <span className="text-slate-500 font-medium">Invoice Number:</span>
              <span className="font-mono font-bold text-indigo-700">{invoice?.invoiceNumber || "—"}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500 font-medium">Client:</span>
              <span className="font-semibold text-slate-800">{invoice?.clientName || "—"}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500 font-medium">Project:</span>
              <span className="font-semibold text-slate-800">{invoice?.projectName || "—"}</span>
            </div>
            <div className="flex justify-between border-t border-slate-200 pt-1.5">
              <span className="text-slate-700 font-bold">Grand Total:</span>
              <span className="tabular-nums font-bold text-slate-900">
                {formatCurrency(invoice?.grandTotal, currency)}
              </span>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
            <Button
              variant="outline"
              size="small"
              onClick={() => setIsResubmitOpen(false)}
              disabled={submitting}
              className="text-xs"
            >
              Cancel
            </Button>
            <Button
              variant="primary"
              size="small"
              onClick={handleResubmit}
              disabled={submitting}
              className="bg-[#0A0082] hover:bg-[#0A0082]/90 text-white text-xs font-semibold"
            >
              {submitting ? "Resubmitting..." : "Resubmit for Approval"}
            </Button>
          </div>
        </div>
      </Modal>

      {/* Confirmation Modal for Refresh Invoice (Section 4 - Phase 2B) */}
      <Modal
        isOpen={isRefreshModalOpen}
        onClose={() => !refreshingAfterCorrection && setIsRefreshModalOpen(false)}
            title="Recalculate invoice"
        size="md"
      >
        <div className="space-y-4">
          <p className="text-sm font-semibold text-slate-800">
                Recalculate this invoice from the latest billing and tax data?
          </p>
          <p className="text-xs text-slate-600">
            The invoice will remain rejected, but its financial details will be refreshed from the authoritative billing and tax data. You can resubmit it for approval afterward.
          </p>

          <div className="rounded-lg bg-slate-50 p-3.5 text-xs space-y-1.5 border border-slate-200">
            <div className="flex justify-between">
              <span className="text-slate-500 font-medium">Invoice Number:</span>
              <span className="font-mono font-bold text-indigo-700">{invoice?.invoiceNumber || "—"}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500 font-medium">Status:</span>
              <StatusBadge label="REJECTED" size="sm" />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
            <Button
              variant="outline"
              size="small"
              onClick={() => setIsRefreshModalOpen(false)}
              disabled={refreshingAfterCorrection}
              className="text-xs"
            >
              Cancel
            </Button>
            <Button
              variant="primary"
              size="small"
              onClick={handleRefreshAfterCorrection}
              disabled={refreshingAfterCorrection}
              className="bg-[#0A0082] hover:bg-[#0A0082]/90 text-white text-xs font-semibold flex items-center gap-1.5"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${refreshingAfterCorrection ? "animate-spin" : ""}`} />
                {refreshingAfterCorrection ? "Recalculating..." : "Recalculate invoice"}
            </Button>
          </div>
        </div>
      </Modal>

      {/* Confirmation Modal for Re-acquire Financial Data (Phase 2B) */}
      <Modal
        isOpen={isReacquireModalOpen}
        onClose={() => !reacquiring && setIsReacquireModalOpen(false)}
        title="Re-acquire Financial Data"
        size="md"
      >
        <div className="space-y-4">
          <p className="text-sm font-semibold text-slate-800">
            Are you sure you want to re-acquire the financial data for this rejected invoice?
          </p>
          <p className="text-xs text-slate-600 leading-relaxed">
            The system will retrieve the latest approved billing source data, rebuild the billing snapshot, recalculate tax, and refresh the invoice values.
          </p>

          <div className="rounded-lg bg-slate-50 p-3.5 text-xs space-y-2 border border-slate-200">
            <div className="flex justify-between items-center">
              <span className="text-slate-500 font-medium">Invoice Number:</span>
              <span className="font-mono font-bold text-indigo-700">{invoice?.invoiceNumber || "—"}</span>
            </div>
            <div className="flex justify-between items-center">
              <span className="text-slate-500 font-medium">Client:</span>
              <span className="font-medium text-slate-800">{invoice?.clientName || "—"}</span>
            </div>
            <div className="flex justify-between items-center">
              <span className="text-slate-500 font-medium">Project:</span>
              <span className="font-medium text-slate-800">{invoice?.projectName || "—"}</span>
            </div>
            <div className="flex justify-between items-center">
              <span className="text-slate-500 font-medium">Current Grand Total:</span>
              <span className="tabular-nums font-bold text-indigo-900">{formatCurrency(invoice?.grandTotal, currency)}</span>
            </div>
            <div className="flex justify-between items-center pt-1 border-t border-slate-200/60">
              <span className="text-slate-500 font-medium">Status after refresh:</span>
              <span className="inline-flex items-center gap-1 font-semibold text-slate-700">
                <StatusBadge label="REJECTED" size="sm" />
                <span className="text-[11px] text-slate-500">(Must explicitly resubmit afterward)</span>
              </span>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
            <Button
              variant="outline"
              size="small"
              onClick={() => setIsReacquireModalOpen(false)}
              disabled={reacquiring}
              className="text-xs"
            >
              Cancel
            </Button>
            <Button
              variant="primary"
              size="small"
              onClick={handleFinancialReacquire}
              disabled={reacquiring}
              className="bg-[#0A0082] hover:bg-[#0A0082]/90 text-white text-xs font-semibold flex items-center gap-1.5"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${reacquiring ? "animate-spin" : ""}`} />
              {reacquiring ? "Re-acquiring financial data..." : "Re-acquire & Recalculate"}
            </Button>
          </div>
        </div>
      </Modal>

      {/* Confirmation Modal for Send to Client (Demo) */}
      <Modal
        isOpen={isSendToClientOpen}
        onClose={() => !sendingToClient && setIsSendToClientOpen(false)}
        title="Send Invoice to Client"
        size="md"
      >
        <div className="space-y-4">
          <p className="text-sm text-slate-600">
            Review the delivery details below and confirm to mark this invoice as sent.
          </p>

          <div className="rounded-lg bg-slate-50 p-3.5 text-xs space-y-1.5 border border-slate-200">
            <div className="flex justify-between">
              <span className="text-slate-500 font-medium">Invoice:</span>
              <span className="font-mono font-bold text-indigo-700">{invoice?.invoiceNumber || "—"}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500 font-medium">Client:</span>
              <span className="font-semibold text-slate-800">{invoice?.clientName || "Not provided"}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500 font-medium">Recipient:</span>
              <span className={invoice?.email ? "font-semibold text-slate-800" : "text-slate-500 italic"}>
                {invoice?.email || "Will be resolved from client information"}
              </span>
            </div>
            <div className="flex justify-between border-t border-slate-200 pt-1.5">
              <span className="text-slate-700 font-bold">Grand Total:</span>
              <span className="tabular-nums font-bold text-slate-900">{formatCurrency(invoice?.grandTotal, currency)}</span>
            </div>
          </div>

          <div className="rounded-lg border border-amber-200 bg-amber-50/60 p-3 text-xs text-amber-800 space-y-1">
            <p className="font-bold">Send to Client Delivery</p>
            <p>The invoice will be delivered to the client's email address. If this is a legacy invoice, the recipient will be resolved from the synchronized client record.</p>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
            <Button
              variant="outline"
              size="small"
              onClick={() => setIsSendToClientOpen(false)}
              disabled={sendingToClient}
              className="text-xs"
            >
              Cancel
            </Button>
            <Button
              variant="primary"
              size="small"
              onClick={handleSendToClient}
              disabled={sendingToClient}
              className="bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold flex items-center gap-1.5"
            >
              <MailCheck className="h-3.5 w-3.5" />
              {sendingToClient ? "Sending..." : "Send Invoice"}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}


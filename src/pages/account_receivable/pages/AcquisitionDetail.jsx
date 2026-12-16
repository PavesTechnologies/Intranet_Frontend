import { useCallback, useEffect, useRef, useMemo, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import {
  Sparkles,
  Play,
  RefreshCw,
  Calculator,
  ArrowRight,
  Loader2,
  SlidersHorizontal,
  AlertTriangle,
  CheckCircle2,
  Info,
} from "lucide-react";
 
import PageHeader from "../../../components/ui/PageHeader";
import { PageCard, PageCardContent } from "../../../components/Cards/PageCard";
import Button from "../../../components/Button/Button";
import Loader from "../../../components/ui/Loader";
import StatusBadge from "../../../components/status/statusbadge";
import Modal from "../../../components/Modal/modal";
import FormInput from "../../../components/forms/FormInput";
import { showStatusToast } from "../../../components/toastfy/toast";
 
import {
  fetchActiveBillingConfigurations,
  acquireBillingData,
  generateInvoiceDraft,
  getBillingSnapshotByPeriod,
  sendProjectManagerReminder,
  getAcquiredSnapshotMetadata,
  saveAcquiredSnapshotMetadata,
  clearAcquiredSnapshotMetadata,
  formatBillingPeriod,
  toIsoDateOnly,
  sumCostBasis,
  sumAmount,
  getSafeBackendErrorMessage,
  fetchNextBillingPeriod,
  fetchBillingPeriods,
  createIncrementalBatch,
  fetchBillingSnapshotsByConfiguration,
  mapBillingSnapshotResponse,
  generateIdempotencyKey,
} from "../services/billingDataAcquisitionService";
import { calculateTax, getTaxCalculationErrorMessage } from "../services/taxCalculationService";
 
import SnapshotWorkspace from "../components/acquisition/SnapshotWorkspace";
import NextBillingPeriodCard from "../components/acquisition/NextBillingPeriodCard";
import IncrementalBillingPanel from "../components/acquisition/IncrementalBillingPanel";
import ClaimedTimesheetsTable from "../components/acquisition/ClaimedTimesheetsTable";

// The workspace state for one snapshot (batch), in the same shape the page
// already builds when it loads an existing snapshot. `snap` is the output of
// mapBillingSnapshotResponse. totalAmount/subtotal ride along on config so
// Tax Calculation uses this exact snapshot instead of re-resolving one.
function buildSnapshotView(baseConfig, snap) {
  const isExpEligible = Boolean(baseConfig?.expenseBillingEligible);
  const expRecords = Array.isArray(snap.expenseRecords) ? snap.expenseRecords : [];
  const expAmount = typeof snap.expenseAmount === "number" ? snap.expenseAmount : sumCostBasis(expRecords);
  const laborRecords = Array.isArray(snap.laborRecords) ? snap.laborRecords : [];
  const laborAmount =
    typeof snap.laborAmount === "number"
      ? snap.laborAmount
      : laborRecords.length > 0
      ? sumAmount(laborRecords)
      : snap.subtotal ?? 0;
  const status = snap.status || "READY_FOR_TAX";
  const now = new Date().toISOString();

  const acquisitionResults = {
    labor: {
      applicable: true,
      status: "success",
      records: laborRecords,
      amount: laborAmount,
      lastFetchedAt: now,
      snapshotId: snap.snapshotId,
      snapshotNumber: snap.snapshotNumber,
      billingPeriodStart: snap.billingPeriodStart,
      billingPeriodEnd: snap.billingPeriodEnd,
      billingPeriod: snap.billingPeriod,
      readiness: snap.readiness,
    },
    expense: {
      applicable: isExpEligible,
      status: !isExpEligible ? "not_applicable" : expRecords.length > 0 || expAmount > 0 ? "success" : "empty",
      records: expRecords,
      amount: expAmount,
      lastFetchedAt: now,
    },
    success: true,
    isExisting: true,
    billingStatus: status,
    snapshotLifecycleStatus: status,
    acquisitionStatus: snap.acquisitionStatus,
  };

  const config = {
    ...baseConfig,
    billingStatus: status,
    snapshotLifecycleStatus: status,
    acquisitionStatus: snap.acquisitionStatus || baseConfig?.acquisitionStatus,
    snapshotNumber: snap.snapshotNumber,
    snapshotId: snap.snapshotId,
    billingPeriodStart: snap.billingPeriodStart,
    billingPeriodEnd: snap.billingPeriodEnd,
    snapshotPeriodStart: snap.billingPeriodStart,
    snapshotPeriodEnd: snap.billingPeriodEnd,
    billingPeriod: snap.billingPeriod,
    subtotal: snap.subtotal,
    totalAmount: snap.totalAmount,
    existingSnapshot: snap,
  };

  return { config, acquisitionResults };
}
import BackIconButton from "../components/common/BackIconButton";
 
const QUEUE_PATH = "/account-receivable/billing-data-acquisition/workspace";
 
// Resolves the single primary, state-aware action shown in the page header —
// avoids ever presenting more than one competing primary call-to-action.
// Acquisition actions are no longer gated on the backend's acquisitionAllowed flag:
// the button stays clickable and the backend remains the authority on whether the
// period can actually be acquired. Only an in-flight request still disables it.
function getPrimaryAction(status, { acquiring, calculatingTax, onAcquire, onCheckAgain, checking = false, onReValidate, onContinueToTax, hasSnapshotId = true }) {
  switch (status) {
    case "NOT_ACQUIRED":
      return {
        label: acquiring ? "Acquiring Snapshot..." : "Acquire Snapshot",
        icon: Play,
        onClick: onAcquire,
        disabled: acquiring,
        spin: acquiring,
        variant: "primary",
      };
    case "VALIDATING":
      return { label: "Validating...", icon: RefreshCw, onClick: null, disabled: true, spin: true, variant: "primary" };
    case "NO_BILLABLE_DATA":
    case "NO_DATA":
      // Re-checks eligibility with the backend; acquiring is done from the Next Billing Period card.
      return {
        label: checking ? "Checking..." : "Check Again",
        icon: RefreshCw,
        onClick: onCheckAgain,
        disabled: acquiring || checking,
        spin: checking,
        variant: "primary",
      };
    case "PARTIALLY_READY":
    case "PENDING_APPROVAL":
      return {
        label: acquiring ? "Re-Validating..." : "Re-Validate Approvals",
        icon: RefreshCw,
        onClick: onReValidate,
        disabled: acquiring,
        spin: acquiring,
        variant: "primary",
        className: "bg-amber-600 hover:bg-amber-700 text-white border-amber-600",
      };
    case "ACQUISITION_FAILED":
      return {
        label: acquiring ? "Retrying..." : "Retry Acquisition",
        icon: RefreshCw,
        onClick: onAcquire,
        disabled: acquiring,
        spin: acquiring,
        variant: "danger",
      };
    case "CONFIGURATION_REQUIRED":
      return {
        label: "Review Billing Setup",
        icon: SlidersHorizontal,
        onClick: () => showStatusToast("Opening Billing Configuration Setup...", "info"),
        disabled: false,
        variant: "primary",
        className: "bg-amber-600 hover:bg-amber-700 text-white border-amber-600",
      };
    case "READY":
    case "READY_TO_TAX":
    case "READY_FOR_TAX":
      return {
        label: "Calculate Tax",
        icon: Calculator,
        onClick: hasSnapshotId
          ? onContinueToTax
          : () => showStatusToast("Billing snapshot information is unavailable. Please refresh the billing data.", "error"),
        disabled: !hasSnapshotId,
        variant: "success",
        className: !hasSnapshotId ? "opacity-50 cursor-not-allowed" : "",
      };
    case "IN_TAX":
      return { label: "Calculating Tax...", icon: Loader2, onClick: null, disabled: true, spin: true, variant: "success" };
    case "TAX_COMPLETED":
      return {
        label: "View Tax Calculation",
        icon: ArrowRight,
        onClick: hasSnapshotId
          ? onContinueToTax
          : () => showStatusToast("Billing snapshot information is unavailable. Please refresh the billing data.", "error"),
        disabled: !hasSnapshotId,
        variant: "primary",
        className: !hasSnapshotId ? "opacity-50 cursor-not-allowed" : "",
      };
    case "ALREADY_BILLED":
    case "INVOICED":
      return {
        label: "View Invoice",
        icon: ArrowRight,
        onClick: hasSnapshotId
          ? onContinueToTax
          : () => showStatusToast("Billing snapshot information is unavailable. Please refresh the billing data.", "error"),
        disabled: !hasSnapshotId,
        variant: "primary",
        className: !hasSnapshotId ? "opacity-50 cursor-not-allowed" : "",
      };
    default:
      return null;
  }
}
 
export default function AcquisitionDetail() {
  const { projectId } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
 
  // Prefer router navigation state if passed; otherwise fall back to loading by id
  const [config, setConfig] = useState(() => {
    const raw = location.state?.config;
    if (!raw) return null;
    const hasPersistedSnapshot = Boolean(raw.snapshotId || raw.existingSnapshot);
    return {
      ...raw,
      billingStatus: hasPersistedSnapshot ? raw.billingStatus : (raw.billingStatus || "NOT_ACQUIRED"),
      snapshotLifecycleStatus: hasPersistedSnapshot ? raw.snapshotLifecycleStatus : (raw.snapshotLifecycleStatus || "NOT_ACQUIRED"),
      billingPeriodStart: raw.billingPeriodStart || null,
      billingPeriodEnd: raw.billingPeriodEnd || null,
      snapshotPeriodStart: raw.snapshotPeriodStart || null,
      snapshotPeriodEnd: raw.snapshotPeriodEnd || null,
      billingPeriod: hasPersistedSnapshot && raw.billingPeriod ? raw.billingPeriod : "—",
    };
  });
  const [loadingConfig, setLoadingConfig] = useState(!location.state?.config);
 
  // Sub-view: "WORKSPACE" (default live operational screen) | "DRAFT" (pre-tax commercial draft)
  const [subView, setSubView] = useState("WORKSPACE");
 
  // Acquisition execution state
  const [acquiring, setAcquiring] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [calculatingTax, setCalculatingTax] = useState(false);
  const [remindingPM, setRemindingPM] = useState(false);
 
  // Results from the latest acquisition execution
  const [acquisitionResults, setAcquisitionResults] = useState(
    location.state?.acquisitionResults || null
  );
 
  // Draft commercial summary (populated when transitioning to DRAFT subview)
  const [draft, setDraft] = useState(null);
 
  // Period of the snapshot currently shown in the workspace (always taken from backend data).
  const [periodStart, setPeriodStart] = useState("");
  const [periodEnd, setPeriodEnd] = useState("");
  // Manual-period fallback: only opened when the backend-offered period fails validation.
  const [showPeriodModal, setShowPeriodModal] = useState(false);

  // Next eligible billing period, computed by the backend — never derived here.
  const [nextPeriod, setNextPeriod] = useState(null);
  const [nextPeriodLoading, setNextPeriodLoading] = useState(false);
  const [nextPeriodError, setNextPeriodError] = useState(null);
  const nextPeriodRequestRef = useRef(0);

  const billingConfigurationId = config?.billingConfigurationId || null;

  const loadNextPeriod = useCallback(async (configId) => {
    const requestId = ++nextPeriodRequestRef.current;
    if (!configId) {
      setNextPeriod(null);
      setNextPeriodLoading(false);
      setNextPeriodError("This project has no billing configuration ID, so its next billing period cannot be determined.");
      return null;
    }
    setNextPeriodLoading(true);
    setNextPeriodError(null);
    try {
      const result = await fetchNextBillingPeriod(configId);
      if (requestId !== nextPeriodRequestRef.current) return null; // a newer request superseded this one
      setNextPeriod(result);
      return result;
    } catch (err) {
      if (requestId !== nextPeriodRequestRef.current) return null;
      setNextPeriod(null);
      setNextPeriodError(err?.message || "The next billing period could not be loaded. Please try again.");
      return null;
    } finally {
      if (requestId === nextPeriodRequestRef.current) setNextPeriodLoading(false);
    }
  }, []);

  // One request per configuration — not on every config state update.
  useEffect(() => {
    if (loadingConfig) return;
    loadNextPeriod(billingConfigurationId);
  }, [billingConfigurationId, loadingConfig, loadNextPeriod]);

  // ── Incremental T&M billing: period discovery and batches ───────
  const [discovery, setDiscovery] = useState(null);
  const [discoveryLoading, setDiscoveryLoading] = useState(false);
  const [discoveryError, setDiscoveryError] = useState(null);
  const [creatingPeriodKey, setCreatingPeriodKey] = useState(null);
  // What the last "create batch" attempt found already claimed, with the period it was asked for.
  // A NO_NEW_ITEMS answer is data, not just a toast: these are the days and the snapshots holding them.
  const [claimedResult, setClaimedResult] = useState(null);
  const [openingSnapshotId, setOpeningSnapshotId] = useState(null);
  const discoveryRequestRef = useRef(0);
  // Synchronous guards: a state flag alone lets a fast double click through before re-render.
  const creatingBatchRef = useRef(false);
  const openingBatchRef = useRef(false);
  // periodKey -> idempotency key, kept only while a request's outcome is unknown so a retry
  // replays the original batch instead of acquiring again.
  const pendingBatchKeysRef = useRef(new Map());
  // Full snapshot DTOs of this configuration, fetched on demand for opening batches.
  const snapshotCacheRef = useRef({ configId: null, list: null });

  const loadDiscovery = useCallback(async (configId) => {
    const requestId = ++discoveryRequestRef.current;
    if (!configId) {
      setDiscovery(null);
      setDiscoveryLoading(false);
      setDiscoveryError("This project has no billing configuration ID, so its billing periods cannot be loaded.");
      return null;
    }
    setDiscoveryLoading(true);
    setDiscoveryError(null);
    try {
      const result = await fetchBillingPeriods(configId, { onlyWithNewItems: false });
      if (requestId !== discoveryRequestRef.current) return null;
      setDiscovery(result);
      return result;
    } catch (err) {
      if (requestId !== discoveryRequestRef.current) return null;
      setDiscoveryError(err?.message || "Billing periods could not be loaded. Please try again.");
      return null;
    } finally {
      if (requestId === discoveryRequestRef.current) setDiscoveryLoading(false);
    }
  }, []);

  useEffect(() => {
    if (loadingConfig) return;
    snapshotCacheRef.current = { configId: null, list: null };
    loadDiscovery(billingConfigurationId);
  }, [billingConfigurationId, loadingConfig, loadDiscovery]);

  useEffect(() => () => {
    nextPeriodRequestRef.current += 1; // ignore responses that land after unmount
    discoveryRequestRef.current += 1;
  }, []);

  // Both views depend on which records are already claimed, so refresh them together.
  const refreshAcquisitionViews = (configId) => {
    snapshotCacheRef.current = { configId: null, list: null };
    loadDiscovery(configId);
    loadNextPeriod(configId);
  };

  const getSnapshotDetails = async (snapshotId) => {
    const configId = config?.billingConfigurationId;
    const cache = snapshotCacheRef.current;
    let list = cache.configId === configId ? cache.list : null;
    let raw = list?.find((s) => String(s.snapshotId) === String(snapshotId));
    if (!raw) {
      list = await fetchBillingSnapshotsByConfiguration(configId);
      snapshotCacheRef.current = { configId, list };
      raw = list.find((s) => String(s.snapshotId) === String(snapshotId));
    }
    if (!raw) {
      throw new Error("This batch's snapshot could not be found for the billing configuration.");
    }
    return mapBillingSnapshotResponse(raw, {
      projectId: Number(config?.projectId) || null,
      billingConfigurationId: configId,
      message: "Billing snapshot loaded.",
    });
  };

  const showSnapshotInWorkspace = (snap) => {
    const view = buildSnapshotView(config, snap);
    setAcquisitionResults(view.acquisitionResults);
    setConfig((prev) => (prev ? { ...prev, ...view.config } : prev));
    setPeriodStart(snap.billingPeriodStart || "");
    setPeriodEnd(snap.billingPeriodEnd || "");
    return view;
  };

  const handleRefreshBillingPeriods = () => {
    if (creatingBatchRef.current) return;
    snapshotCacheRef.current = { configId: null, list: null };
    loadDiscovery(config?.billingConfigurationId);
  };

  const handleCreateBatch = async (period) => {
    if (creatingBatchRef.current || acquiring || !config || !period) return;
    const configId = config.billingConfigurationId;
    creatingBatchRef.current = true;
    setCreatingPeriodKey(period.key);

    const keys = pendingBatchKeysRef.current;
    const idempotencyKey = keys.get(period.key) || generateIdempotencyKey();
    keys.set(period.key, idempotencyKey);

    try {
      const result = await createIncrementalBatch(configId, {
        billingPeriodStart: period.billingPeriodStart,
        billingPeriodEnd: period.billingPeriodEnd,
        idempotencyKey,
      });
      keys.delete(period.key); // a definitive answer: the next click is a new action

      // Whatever the outcome, the response just said what of this period is held elsewhere.
      setClaimedResult(
        (result.claimedTimesheets || []).length > 0
          ? {
              rows: result.claimedTimesheets,
              snapshots: result.claimingSnapshots || [],
              currency: result.currencyCode || config.currency,
              periodStart: result.billingPeriodStart || period.billingPeriodStart,
              periodEnd: result.billingPeriodEnd || period.billingPeriodEnd,
              claimedCount: result.claimedTimesheetCount ?? result.claimedTimesheets.length,
            }
          : null,
      );

      if (result.success && result.snapshot) {
        const snap = mapBillingSnapshotResponse(result.snapshot, {
          projectId: Number(config.projectId) || null,
          billingConfigurationId: configId,
          fallbackStart: period.billingPeriodStart,
          fallbackEnd: period.billingPeriodEnd,
          message: result.message,
        });
        showSnapshotInWorkspace(snap);
        saveAcquiredSnapshotMetadata(config.projectId, {
          projectId: config.projectId,
          billingConfigurationId: configId,
          snapshotId: snap.snapshotId,
          snapshotNumber: snap.snapshotNumber,
          status: snap.status,
          billingPeriodStart: snap.billingPeriodStart,
          billingPeriodEnd: snap.billingPeriodEnd,
          billingPeriod: snap.billingPeriod,
          subtotal: snap.subtotal,
          totalAmount: snap.totalAmount,
          expenseAmount: snap.expenseAmount,
          expenseCount: snap.expenseRecords.length,
        });
        showStatusToast(result.message || `Billing batch ${snap.snapshotNumber || ""} created.`, "success");
      } else if (result.noNewItems) {
        const claimedCount = result.claimedTimesheetCount ?? (result.claimedTimesheets || []).length;
        showStatusToast(
          claimedCount > 0
            ? `Nothing new to acquire — ${claimedCount} approved day${claimedCount === 1 ? " is" : "s are"} already claimed. See "Already claimed" below.`
            : result.message || "No new records are available for this billing period.",
          "info",
        );
      } else {
        showStatusToast(result.message || "The billing batch could not be created.", "error");
      }
    } catch (err) {
      if (!err?.outcomeUnknown) keys.delete(period.key);
      showStatusToast(
        err?.outcomeUnknown
          ? `${err.message} If the batch was created, retrying returns it instead of creating another.`
          : err?.message || "The billing batch could not be created.",
        "error"
      );
    } finally {
      creatingBatchRef.current = false;
      setCreatingPeriodKey(null);
      refreshAcquisitionViews(configId);
    }
  };

  const handleOpenBatch = async (batch) => {
    if (openingBatchRef.current || !batch?.snapshotId) return;
    openingBatchRef.current = true;
    setOpeningSnapshotId(batch.snapshotId);
    try {
      const snap = await getSnapshotDetails(batch.snapshotId);
      showSnapshotInWorkspace(snap);
      showStatusToast(`Snapshot ${snap.snapshotNumber || ""} opened.`, "info");
    } catch (err) {
      showStatusToast(err?.message || "The snapshot could not be opened.", "error");
    } finally {
      openingBatchRef.current = false;
      setOpeningSnapshotId(null);
    }
  };

  // Invoices are per batch: each snapshot goes through its own tax calculation and invoice.
  const handleBatchInvoice = async (batch, action) => {
    if (openingBatchRef.current || !batch?.snapshotId || !action) return;
    openingBatchRef.current = true;
    setOpeningSnapshotId(batch.snapshotId);
    try {
      const snap = await getSnapshotDetails(batch.snapshotId);
      const view = buildSnapshotView(config, snap);
      const id = batch.snapshotId;
      if (action.kind === "VIEW_INVOICE") {
        navigate(`/account-receivable/invoices/${id}`, { state: view });
      } else if (action.kind === "GENERATE_INVOICE") {
        navigate(`/account-receivable/invoice-generation/${id}`, {
          state: {
            from: "billing-data-acquisition",
            source: "billing-data-acquisition",
            snapshotId: id,
            projectId: config?.projectId || null,
            ...view,
          },
        });
      } else {
        navigate(`/account-receivable/tax-calculation/${id}`, { state: view });
      }
    } catch (err) {
      showStatusToast(err?.message || "The batch could not be opened.", "error");
    } finally {
      openingBatchRef.current = false;
      setOpeningSnapshotId(null);
    }
  };
 
  // Load configuration and existing snapshot on mount
  useEffect(() => {
    let isMounted = true;
 
    async function applyExistingSnapshot(targetConfig, forceStart = null, forceEnd = null) {
      const numericProjId = Number(targetConfig.projectId || targetConfig.id);
      if (!numericProjId || isNaN(numericProjId)) return;
 
      const effectiveConfigId = targetConfig.billingConfigurationId;
      const savedMeta = getAcquiredSnapshotMetadata(numericProjId, effectiveConfigId);
 
      // Determine the actual acquired snapshot period strictly from persisted snapshot data
      let effectiveStart =
        forceStart ||
        targetConfig.existingSnapshot?.billingPeriodStart ||
        targetConfig.billingPeriodStart ||
        targetConfig.snapshotPeriodStart ||
        (savedMeta?.snapshotId ? savedMeta.billingPeriodStart : null);
      let effectiveEnd =
        forceEnd ||
        targetConfig.existingSnapshot?.billingPeriodEnd ||
        targetConfig.billingPeriodEnd ||
        targetConfig.snapshotPeriodEnd ||
        (savedMeta?.snapshotId ? savedMeta.billingPeriodEnd : null);
 
      if (!effectiveStart || !effectiveEnd) {
        // No snapshot has been acquired yet - do not derive from project dates or frequency!
        clearAcquiredSnapshotMetadata(numericProjId, effectiveConfigId);
        if (isMounted) {
          setAcquisitionResults(null);
          setPeriodStart("");
          setPeriodEnd("");
          setConfig((prev) =>
            prev
              ? {
                  ...prev,
                  billingStatus: "NOT_ACQUIRED",
                  snapshotLifecycleStatus: "NOT_ACQUIRED",
                  snapshotNumber: null,
                  snapshotId: null,
                  existingSnapshot: null,
                  billingPeriodStart: null,
                  billingPeriodEnd: null,
                  snapshotPeriodStart: null,
                  snapshotPeriodEnd: null,
                  billingPeriod: "—",
                }
              : prev
          );
        }
        return;
      }
 
      if (effectiveStart && effectiveEnd) {
        try {
          const snapshotData = await getBillingSnapshotByPeriod(
            numericProjId,
            effectiveStart,
            effectiveEnd,
            effectiveConfigId
          );
 
          if (isMounted && snapshotData && (snapshotData.snapshotId || snapshotData.id)) {
            const resolvedStatus = snapshotData.status || "READY_FOR_TAX";
            const snapStart = snapshotData.billingPeriodStart || effectiveStart;
            const snapEnd = snapshotData.billingPeriodEnd || effectiveEnd;
            const snapPeriod = snapshotData.billingPeriod || formatBillingPeriod(snapStart, snapEnd);
 
            const isExpEligible = Boolean(targetConfig.expenseBillingEligible);
            const expRecords = snapshotData.expenseRecords || snapshotData.expenses || snapshotData.handedOffExpenses || [];
            const expAmount = typeof snapshotData.expenseAmount === "number"
              ? snapshotData.expenseAmount
              : Array.isArray(expRecords) && expRecords.length > 0
              ? sumCostBasis(expRecords)
              : 0;

            const laborRecords = snapshotData.laborRecords || snapshotData.timesheets || [];
            const laborAmount = typeof snapshotData.laborAmount === "number"
              ? snapshotData.laborAmount
              : laborRecords.length > 0
              ? sumAmount(laborRecords)
              : (snapshotData.subtotal ?? 0);

            setAcquisitionResults({
              labor: {
                applicable: true,
                status: "success",
                records: laborRecords,
                amount: laborAmount,
                lastFetchedAt: new Date().toISOString(),
                snapshotId: snapshotData.snapshotId || snapshotData.id,
                snapshotNumber: snapshotData.snapshotNumber || targetConfig.snapshotNumber,
                billingPeriodStart: snapStart,
                billingPeriodEnd: snapEnd,
                billingPeriod: snapPeriod,
                readiness: snapshotData.readiness,
              },
              expense: {
                applicable: isExpEligible,
                status: !isExpEligible ? "not_applicable" : (expRecords.length > 0 || expAmount > 0 ? "success" : "empty"),
                records: Array.isArray(expRecords) ? expRecords : [],
                amount: expAmount,
                lastFetchedAt: new Date().toISOString(),
              },
              success: true,
              isExisting: true,
              billingStatus: resolvedStatus,
              snapshotLifecycleStatus: resolvedStatus,
              acquisitionStatus: snapshotData.acquisitionStatus,
            });
            setConfig((prev) =>
              prev
                ? {
                    ...prev,
                    billingStatus: resolvedStatus,
                    snapshotLifecycleStatus: resolvedStatus,
                    acquisitionStatus: snapshotData.acquisitionStatus || prev.acquisitionStatus,
                    snapshotNumber: snapshotData.snapshotNumber || prev.snapshotNumber,
                    snapshotId: snapshotData.snapshotId || prev.snapshotId,
                    billingPeriodStart: snapStart,
                    billingPeriodEnd: snapEnd,
                    snapshotPeriodStart: snapStart,
                    snapshotPeriodEnd: snapEnd,
                    billingPeriod: snapPeriod,
                    existingSnapshot: snapshotData,
                  }
                : prev
            );
            setPeriodStart(snapStart);
            setPeriodEnd(snapEnd);
 
            saveAcquiredSnapshotMetadata(numericProjId, {
              projectId: numericProjId,
              billingConfigurationId: effectiveConfigId,
              snapshotId: snapshotData.snapshotId || snapshotData.id,
              snapshotNumber: snapshotData.snapshotNumber || targetConfig.snapshotNumber,
              status: resolvedStatus,
              billingPeriodStart: snapStart,
              billingPeriodEnd: snapEnd,
              billingPeriod: snapPeriod,
              subtotal: snapshotData.laborAmount ?? snapshotData.subtotal ?? 0,
              totalAmount: snapshotData.totalAmount ?? ((snapshotData.laborAmount ?? snapshotData.subtotal ?? 0) + expAmount),
              expenseAmount: expAmount,
              expenseCount: expRecords.length,
            });
          } else if (isMounted) {
            // Backend confirms no snapshot exists for this project, configuration, and period:
            // If the configuration is in an ACQUISITION_FAILED state, preserve current UI data and failure state!
            // Do not wipe user data just because post-failure snapshot lookup returns no snapshot.
            const isFailed =
              targetConfig.billingStatus === "ACQUISITION_FAILED" ||
              targetConfig.snapshotLifecycleStatus === "ACQUISITION_FAILED";
            if (!isFailed) {
              clearAcquiredSnapshotMetadata(
                numericProjId,
                effectiveConfigId,
                effectiveStart,
                effectiveEnd
              );
              setAcquisitionResults(null);
              setPeriodStart("");
              setPeriodEnd("");
              setConfig((prev) =>
                prev
                  ? {
                      ...prev,
                      billingStatus: "NOT_ACQUIRED",
                      snapshotLifecycleStatus: "NOT_ACQUIRED",
                      snapshotNumber: null,
                      snapshotId: null,
                      existingSnapshot: null,
                      billingPeriodStart: null,
                      billingPeriodEnd: null,
                      snapshotPeriodStart: null,
                      snapshotPeriodEnd: null,
                      billingPeriod: "—",
                    }
                  : prev
              );
            }
          }
        } catch (err) {
          console.warn("[AcquisitionDetail] Error hydrating existing snapshot:", err);
          if (isMounted) {
            if (err?.isNetworkError) {
              // Network error must not automatically be interpreted as proof that no snapshot exists.
              showStatusToast(
                "Network error while verifying billing snapshot. Backend data could not be reached.",
                "warning"
              );
            } else {
              setAcquisitionResults(null);
              setConfig((prev) =>
                prev
                  ? {
                      ...prev,
                      billingStatus: prev.billingStatus === "ACQUISITION_FAILED" ? "ACQUISITION_FAILED" : "NOT_ACQUIRED",
                      snapshotLifecycleStatus: prev.snapshotLifecycleStatus === "ACQUISITION_FAILED" ? "ACQUISITION_FAILED" : "NOT_ACQUIRED",
                      snapshotNumber: null,
                      snapshotId: null,
                      existingSnapshot: null,
                    }
                  : prev
              );
            }
          }
        }
      }
    }
 
    async function initialize() {
      if (!config) {
        try {
          // Acquisition Detail is a Timesheet/T&M-only view -- Fixed Price
          // and Recurring never route here, so scope the match pool to T&M
          // the same way the Data Acquisition console does.
          const list = await fetchActiveBillingConfigurations();
          const tmList = list.filter((item) => item.billingTypeCode === "TIME_MATERIAL");
          const match = tmList.find(
            (item) => String(item.projectId || item.id) === String(projectId)
          );
          if (isMounted && match) {
            let projectDuration = match.projectDuration;
            if (!projectDuration || projectDuration === "—") {
              const pStart = toIsoDateOnly(match.projectStartDate || match.effectiveFrom || match.startDate);
              const pEnd = toIsoDateOnly(match.projectEndDate || match.effectiveTo || match.endDate);
              if (pStart && pEnd) {
                projectDuration = formatBillingPeriod(pStart, pEnd);
              }
            }
 
            const hasPersistedSnapshot = Boolean(match.existingSnapshot?.snapshotId || match.snapshotId);
            const initialStatus = hasPersistedSnapshot
              ? (match.existingSnapshot?.status || match.billingStatus || "READY_FOR_TAX")
              : (match.billingStatus || "NOT_ACQUIRED");
 
            const enrichedMatch = {
              ...match,
              projectDuration: projectDuration || "—",
              snapshotPeriodStart: hasPersistedSnapshot ? match.snapshotPeriodStart : null,
              snapshotPeriodEnd: hasPersistedSnapshot ? match.snapshotPeriodEnd : null,
              billingPeriodStart: hasPersistedSnapshot ? match.billingPeriodStart : null,
              billingPeriodEnd: hasPersistedSnapshot ? match.billingPeriodEnd : null,
              billingPeriod: hasPersistedSnapshot && match.billingPeriod ? match.billingPeriod : "—",
              snapshotId: match.existingSnapshot?.snapshotId || match.snapshotId || null,
              snapshotNumber: match.existingSnapshot?.snapshotNumber || match.snapshotNumber || null,
              billingStatus: initialStatus,
              snapshotLifecycleStatus: initialStatus,
              existingSnapshot: match.existingSnapshot || null,
            };
            setConfig(enrichedMatch);
            setPeriodStart(hasPersistedSnapshot ? match.billingPeriodStart || "" : "");
            setPeriodEnd(hasPersistedSnapshot ? match.billingPeriodEnd || "" : "");
            applyExistingSnapshot(enrichedMatch);
          } else if (isMounted) {
            showStatusToast("Project configuration not found.", "error");
            navigate(QUEUE_PATH, { replace: true });
          }
        } catch (err) {
          console.error("Failed to load project billing configuration", err);
        } finally {
          if (isMounted) setLoadingConfig(false);
        }
      } else {
        let projectDuration = config.projectDuration;
        if (!projectDuration || projectDuration === "—") {
          const pStart = toIsoDateOnly(config.projectStartDate || config.effectiveFrom || config.startDate);
          const pEnd = toIsoDateOnly(config.projectEndDate || config.effectiveTo || config.endDate);
          if (pStart && pEnd) {
            projectDuration = formatBillingPeriod(pStart, pEnd);
          }
        }
 
        const hasPersistedSnapshot = Boolean(config.existingSnapshot?.snapshotId || config.snapshotId);
        const initialStatus = hasPersistedSnapshot
          ? (config.existingSnapshot?.status || config.billingStatus || "READY_FOR_TAX")
          : (config.billingStatus || "NOT_ACQUIRED");
 
        const updatedConfig = {
          ...config,
          projectDuration: projectDuration || "—",
          billingStatus: initialStatus,
          snapshotLifecycleStatus: config.snapshotLifecycleStatus || initialStatus,
          billingPeriodStart: config.billingPeriodStart || null,
          billingPeriodEnd: config.billingPeriodEnd || null,
          snapshotPeriodStart: config.snapshotPeriodStart || null,
          snapshotPeriodEnd: config.snapshotPeriodEnd || null,
          billingPeriod: hasPersistedSnapshot && config.billingPeriod ? config.billingPeriod : "—",
          snapshotId: config.existingSnapshot?.snapshotId || config.snapshotId || null,
          snapshotNumber: config.existingSnapshot?.snapshotNumber || config.snapshotNumber || null,
          existingSnapshot: config.existingSnapshot || null,
        };
 
        if (updatedConfig.existingSnapshot?.snapshotId) {
          const snap = updatedConfig.existingSnapshot;
          const resolvedStatus = snap.status || config.billingStatus || "READY";
          const snapStart = snap.billingPeriodStart;
          const snapEnd = snap.billingPeriodEnd;
          const snapPeriod = snap.billingPeriod || formatBillingPeriod(snapStart, snapEnd);
 
          const isExpEligible = Boolean(updatedConfig.expenseBillingEligible);
          const expRecords = snap.expenseRecords || snap.expenses || snap.handedOffExpenses || [];
          const expAmount = typeof snap.expenseAmount === "number"
            ? snap.expenseAmount
            : Array.isArray(expRecords) && expRecords.length > 0
            ? sumCostBasis(expRecords)
            : 0;

          setAcquisitionResults({
            labor: {
              applicable: true,
              status: "success",
              records: snap.laborRecords || snap.timesheets || [],
              amount: typeof snap.laborAmount === "number"
                ? snap.laborAmount
                : (snap.laborRecords || snap.timesheets)?.length > 0
                ? sumAmount(snap.laborRecords || snap.timesheets)
                : (snap.subtotal ?? 0),
              lastFetchedAt: new Date().toISOString(),
              snapshotId: snap.snapshotId,
              snapshotNumber: snap.snapshotNumber,
              billingPeriodStart: snapStart,
              billingPeriodEnd: snapEnd,
              billingPeriod: snapPeriod,
              readiness: snap.readiness,
            },
            expense: {
              applicable: isExpEligible,
              status: !isExpEligible ? "not_applicable" : (expRecords.length > 0 || expAmount > 0 ? "success" : "empty"),
              records: Array.isArray(expRecords) ? expRecords : [],
              amount: expAmount,
              lastFetchedAt: new Date().toISOString(),
            },
            success: true,
            isExisting: true,
            billingStatus: resolvedStatus,
            snapshotLifecycleStatus: snap.snapshotLifecycleStatus || resolvedStatus,
            acquisitionStatus: snap.acquisitionStatus || config.acquisitionStatus,
          });
          setPeriodStart(snapStart || "");
          setPeriodEnd(snapEnd || "");
          setConfig({
            ...updatedConfig,
            billingStatus: resolvedStatus,
            snapshotLifecycleStatus: snap.snapshotLifecycleStatus || resolvedStatus,
            acquisitionStatus: snap.acquisitionStatus || updatedConfig.acquisitionStatus,
            snapshotNumber: snap.snapshotNumber,
            snapshotId: snap.snapshotId,
            billingPeriodStart: snapStart,
            billingPeriodEnd: snapEnd,
            snapshotPeriodStart: snapStart,
            snapshotPeriodEnd: snapEnd,
            billingPeriod: snapPeriod,
          });
        } else {
          setPeriodStart(hasPersistedSnapshot ? config.billingPeriodStart || "" : "");
          setPeriodEnd(hasPersistedSnapshot ? config.billingPeriodEnd || "" : "");
          setConfig(updatedConfig);
          applyExistingSnapshot(updatedConfig);
        }
        setLoadingConfig(false);
      }
    }
 
    initialize();
 
    return () => {
      isMounted = false;
    };
  }, [projectId]);
 
  // Project duration bounds — the billing period can never fall outside the
  // project's own start/end dates, so they drive both the date pickers' min/max
  // and the guard below.
  const projectBounds = useMemo(() => {
    const start = toIsoDateOnly(
      config?.projectStartDate || config?.effectiveFrom || config?.startDate
    );
    const end = toIsoDateOnly(
      config?.projectEndDate || config?.effectiveTo || config?.endDate
    );
    return { start: start || "", end: end || "" };
  }, [config]);

  const projectDurationLabel =
    projectBounds.start && projectBounds.end
      ? formatBillingPeriod(projectBounds.start, projectBounds.end)
      : config?.projectDuration && config.projectDuration !== "—"
      ? config.projectDuration
      : "";

  // Returns a user-facing message when the chosen period is invalid, else null.
  const getPeriodValidationError = (start, end) => {
    if (!start || !end) return "Please select both start date and end date.";
    if (start > end) return "End date must be on or after start date.";

    const { start: projStart, end: projEnd } = projectBounds;
    if (projStart && start < projStart) {
      return `Billing period start date cannot be before the project start date (${projStart}).`;
    }
    if (projEnd && end > projEnd) {
      return `Billing period end date cannot be after the project end date (${projEnd}).`;
    }
    if (projStart && end < projStart) {
      return `Billing period end date cannot be before the project start date (${projStart}).`;
    }
    if (projEnd && start > projEnd) {
      return `Billing period start date cannot be after the project end date (${projEnd}).`;
    }
    return null;
  };

  // Re-asks the backend which period is next; used by "Check again" and the card's refresh.
  const handleCheckNextPeriod = () => {
    if (nextPeriodLoading || acquiring || creatingBatchRef.current) return;
    loadNextPeriod(config?.billingConfigurationId);
  };

  // Prefers the period the backend offered. The backend's acquisitionAllowed flag is no
  // longer a gate here — when no usable period is on offer the manual period modal opens
  // instead of refusing, and the acquire call itself remains the backend's decision.
  const handleAcquireNextPeriod = () => {
    if (acquiring || creatingBatchRef.current || !config) return;
    const offered = nextPeriod;
    const belongsToConfig =
      offered && (!offered.billingConfigurationId || String(offered.billingConfigurationId) === String(config.billingConfigurationId));
    if (!belongsToConfig || !offered.billingPeriodStart || !offered.billingPeriodEnd) {
      // No period to acquire from — let the user enter one rather than dead-ending.
      setShowPeriodModal(true);
      if (nextPeriodError || offered?.reason) {
        showStatusToast(nextPeriodError || offered.reason, "info");
      }
      return;
    }
 
    const validationError = getPeriodValidationError(offered.billingPeriodStart, offered.billingPeriodEnd);
    if (validationError) {
      // Let the user correct the period instead of silently failing — seeded with the
      // offered dates, since an empty modal gives them nothing to correct.
      setPeriodStart(toIsoDateOnly(offered.billingPeriodStart) || "");
      setPeriodEnd(toIsoDateOnly(offered.billingPeriodEnd) || "");
      setShowPeriodModal(true);
      showStatusToast(validationError, "warning");
      return;
    }

    executeAcquisition(config, offered.billingPeriodStart, offered.billingPeriodEnd);
  };
 
  const handleModalCancel = () => {
    setShowPeriodModal(false);
    if (!config?.snapshotId) {
      setPeriodStart("");
      setPeriodEnd("");
    }
  };
 
  const handleModalProceed = () => {
    if (acquiring) return;
    const validationError = getPeriodValidationError(periodStart, periodEnd);
    if (validationError) {
      showStatusToast(validationError, "warning");
      return;
    }
    setShowPeriodModal(false);
    executeAcquisition(config, periodStart, periodEnd);
  };

  const executeAcquisition = (cfg, start, end) => {
    if (acquiring) return;
    const cleanStart = toIsoDateOnly(start);
    const cleanEnd = toIsoDateOnly(end);

    const numericProjId = Number(cfg?.projectId);
    if (!numericProjId || isNaN(numericProjId) || numericProjId <= 0) {
      showStatusToast(
        "Missing or invalid project mapping. Cannot initiate snapshot acquisition without a valid project ID.",
        "error"
      );
      setConfig((prev) => (prev ? { ...prev, billingStatus: "ACQUISITION_FAILED" } : prev));
      return;
    }

    if (cfg?.expenseBillingEligible) {
      const pmsId = cfg?.pmsProjectId !== undefined && cfg?.pmsProjectId !== null ? Number(cfg.pmsProjectId) : null;
      const isPmsMissing =
        cfg?.hasPmsProjectMapping === false ||
        cfg?.pmsProjectMapping === false ||
        cfg?.pmsProjectMapping === "MISSING" ||
        Boolean(cfg?.pmsProjectMappingError) ||
        (cfg?.pmsProjectId !== undefined && (pmsId === null || isNaN(pmsId) || pmsId <= 0));

      if (isPmsMissing) {
        const errorMsg =
          cfg?.pmsProjectMappingError ||
          "Missing or invalid PMS project mapping. Authoritative numeric PMS Project ID is required for Expense Management integration.";
        showStatusToast(errorMsg, "error");
        setAcquisitionResults({
          success: false,
          billingStatus: "ACQUISITION_FAILED",
          message: errorMsg,
          labor: {
            applicable: true,
            status: "error",
            error: errorMsg,
            records: acquisitionResults?.labor?.records || cfg?.existingSnapshot?.timesheets || [],
            amount: acquisitionResults?.labor?.amount || cfg?.existingSnapshot?.laborAmount || 0,
            lastFetchedAt: new Date().toISOString(),
          },
          expense: {
            applicable: true,
            status: "error",
            error: errorMsg,
            records: acquisitionResults?.expense?.records || cfg?.existingSnapshot?.expenses || [],
            amount: acquisitionResults?.expense?.amount || 0,
            lastFetchedAt: new Date().toISOString(),
          },
        });
        setConfig((prev) =>
          prev
            ? {
                ...prev,
                billingStatus: "ACQUISITION_FAILED",
                snapshotLifecycleStatus: "ACQUISITION_FAILED",
              }
            : prev
        );
        return;
      }
    }

    setAcquiring(true);
    setConfig((prev) => (prev ? { ...prev, billingStatus: "VALIDATING" } : prev));

    const enrichedCfg = {
      ...cfg,
      existingLaborRecords:
        acquisitionResults?.labor?.records ||
        cfg?.existingSnapshot?.timesheets ||
        cfg?.existingSnapshot?.laborRecords ||
        [],
      existingLaborAmount:
        acquisitionResults?.labor?.amount ??
        cfg?.existingSnapshot?.laborAmount ??
        0,
      existingExpenseRecords:
        acquisitionResults?.expense?.records ||
        cfg?.existingSnapshot?.expenseRecords ||
        cfg?.existingSnapshot?.expenses ||
        cfg?.existingSnapshot?.handedOffExpenses ||
        [],
      existingExpenseAmount:
        acquisitionResults?.expense?.amount ??
        cfg?.existingSnapshot?.expenseAmount ??
        0,
    };

    acquireBillingData(enrichedCfg, cleanStart, cleanEnd)
      .then((results) => {
        setAcquisitionResults(results);
        setAcquiring(false);

        const statusUpper = String(results?.billingStatus || "").toUpperCase();
        const isSuccessfulStatus =
          results?.success &&
          (statusUpper === "READY" ||
            statusUpper === "READY_FOR_TAX" ||
            statusUpper === "READY_TO_TAX" ||
            statusUpper === "TAX_COMPLETED" ||
            statusUpper === "INVOICED" ||
            statusUpper === "ALREADY_BILLED" ||
            results?.isExisting);
        if (isSuccessfulStatus) {
          const laborRes = results?.labor;
          const expenseRes = results?.expense;
          const snapshotNum = laborRes?.snapshotNumber || results.snapshotNumber;
          const snapshotId = laborRes?.snapshotId || results.snapshotId;
          const finalBillingStatus = results.billingStatus || (results.isExisting ? "READY_FOR_TAX" : "READY");
          const finalLifecycleStatus = results.snapshotLifecycleStatus || finalBillingStatus;
          const finalStart = toIsoDateOnly(laborRes?.billingPeriodStart || results.billingPeriodStart || cleanStart);
          const finalEnd = toIsoDateOnly(laborRes?.billingPeriodEnd || results.billingPeriodEnd || cleanEnd);
          const finalPeriod = formatBillingPeriod(finalStart, finalEnd);
          const finalSubtotal = laborRes?.amount || results.subtotal || 0;
          const finalTotal = results.totalAmount ?? (finalSubtotal + (expenseRes?.amount || 0));

          saveAcquiredSnapshotMetadata(cfg.projectId, {
            projectId: cfg.projectId,
            billingConfigurationId: cfg.billingConfigurationId,
            snapshotId,
            snapshotNumber: snapshotNum,
            status: finalBillingStatus,
            billingPeriodStart: finalStart,
            billingPeriodEnd: finalEnd,
            billingPeriod: finalPeriod,
            subtotal: finalSubtotal,
            totalAmount: finalTotal,
            expenseAmount: expenseRes?.amount || 0,
            expenseCount: expenseRes?.records?.length || 0,
          });
 
          setConfig((prev) =>
            prev
              ? {
                  ...prev,
                  billingStatus: finalBillingStatus,
                  snapshotLifecycleStatus: finalLifecycleStatus,
                  acquisitionStatus: results.acquisitionStatus || prev.acquisitionStatus,
                  snapshotNumber: snapshotNum || prev.snapshotNumber,
                  snapshotId: snapshotId || prev.snapshotId,
                  billingPeriodStart: finalStart,
                  billingPeriodEnd: finalEnd,
                  snapshotPeriodStart: finalStart,
                  snapshotPeriodEnd: finalEnd,
                  billingPeriod: finalPeriod,
                }
              : prev
          );
 
          setPeriodStart(finalStart);
          setPeriodEnd(finalEnd);
 
          const toastMsg = results?.isExisting
            ? "Existing billing snapshot loaded successfully."
            : "Billing snapshot acquired successfully. All required timesheets are approved.";
          showStatusToast(toastMsg, "success");
        } else if (results?.billingStatus === "CONFIGURATION_REQUIRED") {
          setConfig((prev) =>
            prev
              ? {
                  ...prev,
                  billingStatus: "CONFIGURATION_REQUIRED",
                  snapshotLifecycleStatus: "CONFIGURATION_REQUIRED",
                  snapshotNumber: prev.snapshotNumber || null,
                  snapshotId: prev.snapshotId || null,
                }
              : prev
          );
          showStatusToast(
            results.message || "Billing configuration setup is required before acquiring snapshot.",
            "warning"
          );
        } else if (results?.billingStatus === "PARTIALLY_READY") {
          setConfig((prev) =>
            prev
              ? {
                  ...prev,
                  billingStatus: "PARTIALLY_READY",
                  snapshotLifecycleStatus: "PARTIALLY_READY",
                  snapshotNumber: prev.snapshotNumber || null,
                  snapshotId: prev.snapshotId || null,
                }
              : prev
          );
          showStatusToast(
            results.message || "Billing is blocked: timesheets are still awaiting manager approval.",
            "warning"
          );
        } else if (results?.billingStatus === "PENDING_APPROVAL") {
          setConfig((prev) =>
            prev
              ? {
                  ...prev,
                  billingStatus: "PENDING_APPROVAL",
                  snapshotLifecycleStatus: "PENDING_APPROVAL",
                  snapshotNumber: prev.snapshotNumber || null,
                  snapshotId: prev.snapshotId || null,
                }
              : prev
          );
          showStatusToast(
            results.message || "Timesheets were found for this billing period, but none are approved yet.",
            "warning"
          );
        } else if (results?.billingStatus === "NO_BILLABLE_DATA" || results?.billingStatus === "NO_DATA") {
          setConfig((prev) =>
            prev
              ? {
                  ...prev,
                  billingStatus: "NO_BILLABLE_DATA",
                  snapshotLifecycleStatus: "NO_BILLABLE_DATA",
                  snapshotNumber: prev.snapshotNumber || null,
                  snapshotId: prev.snapshotId || null,
                }
              : prev
          );
          showStatusToast(
            results.message || "No billable data was found for this billing period.",
            "info"
          );
        } else {
          const isFailed = results?.billingStatus === "ACQUISITION_FAILED" || !results?.success;
          const prevLaborRecords =
            acquisitionResults?.labor?.records ||
            cfg?.existingSnapshot?.timesheets ||
            cfg?.existingSnapshot?.laborRecords ||
            [];
          const prevLaborAmount =
            acquisitionResults?.labor?.amount ??
            cfg?.existingSnapshot?.laborAmount ??
            0;
          const isExpEligible = Boolean(cfg?.expenseBillingEligible);

          setAcquisitionResults((prev) => ({
            ...results,
            labor: {
              ...results?.labor,
              status: results?.labor?.status || (results?.labor?.records?.length > 0 ? "unpersisted" : "error"),
              error: results?.labor?.error || null,
              records: (results?.labor?.records && results.labor.records.length > 0)
                ? results.labor.records
                : (prev?.labor?.records || prevLaborRecords),
              amount: results?.labor?.amount || prev?.labor?.amount || prevLaborAmount,
            },
            expense: {
              ...results?.expense,
              applicable: isExpEligible,
              status: isFailed ? "error" : results?.expense?.status || "empty",
              error: isFailed ? (results?.expense?.error || results?.message || "Expense acquisition failed.") : null,
              records: isFailed ? [] : (results?.expense?.records || []),
              amount: isFailed ? 0 : (results?.expense?.amount || 0),
            },
          }));

          setConfig((prev) =>
            prev
              ? {
                  ...prev,
                  billingStatus: results?.billingStatus || "ACQUISITION_FAILED",
                  snapshotLifecycleStatus: results?.billingStatus || "ACQUISITION_FAILED",
                  snapshotNumber: null,
                  snapshotId: null,
                }
              : prev
          );
          showStatusToast(
            results.message || "Billing data could not be retrieved due to a system error.",
            "error"
          );
        }
      })
      .catch((err) => {
        setAcquiring(false);
        const errMsg = getSafeBackendErrorMessage(
          err,
          "We couldn't retrieve billing data at this time. Please try again."
        );
        const isFxError =
          /expense-fx|currency-conversion|conversion\s*policy|exchange-rate\s*policy|rounding-mode|rate-date-basis/i.test(errMsg);
        const prevLaborRecords =
          acquisitionResults?.labor?.records ||
          cfg?.existingSnapshot?.timesheets ||
          cfg?.existingSnapshot?.laborRecords ||
          [];
        const prevLaborAmount =
          acquisitionResults?.labor?.amount ??
          cfg?.existingSnapshot?.laborAmount ??
          0;
        const isExpEligible = Boolean(cfg?.expenseBillingEligible);

        setAcquisitionResults((prev) => ({
          ...prev,
          labor: {
            applicable: true,
            status: isFxError ? (prevLaborRecords.length > 0 ? "unpersisted" : "empty") : "error",
            error: isFxError ? null : errMsg,
            records: prev?.labor?.records || prevLaborRecords,
            amount: prev?.labor?.amount || prevLaborAmount,
            lastFetchedAt: new Date().toISOString(),
          },
          expense: {
            applicable: isExpEligible,
            status: isExpEligible ? "error" : "not_applicable",
            error: isExpEligible ? errMsg : null,
            records: [],
            amount: 0,
            lastFetchedAt: new Date().toISOString(),
          },
          success: false,
          billingStatus: "ACQUISITION_FAILED",
          snapshotLifecycleStatus: "ACQUISITION_FAILED",
          snapshotId: null,
          snapshotNumber: null,
          message: errMsg,
        }));
        setConfig((prev) =>
          prev
            ? {
                ...prev,
                billingStatus: "ACQUISITION_FAILED",
                snapshotLifecycleStatus: "ACQUISITION_FAILED",
                snapshotNumber: null,
                snapshotId: null,
              }
            : prev
        );
        showStatusToast(errMsg, "error");
      })
      // The acquisition may have consumed the offered period (or the backend may now
      // explain why it cannot), so ask the backend for the next eligible period again.
      .finally(() => {
        refreshAcquisitionViews(cfg?.billingConfigurationId);
      });
  };
 
  const handleRemindPM = () => {
    if (!config) return;
    setRemindingPM(true);
    const pendingTimesheets = acquisitionResults?.labor?.readiness?.pendingTimesheets || [];
    sendProjectManagerReminder(config, pendingTimesheets)
      .then((res) => {
        setRemindingPM(false);
        if (res.rateLimited) {
          showStatusToast(res.message, "warning");
        } else {
          showStatusToast(res.message, "success");
        }
      })
      .catch((err) => {
        setRemindingPM(false);
        showStatusToast(err.message || "Failed to send reminder to Project Manager.", "error");
      });
  };
 
  const handleReValidate = () => {
    if (!config) return;
    showStatusToast("Re-validating timesheet approvals...", "info");
    executeAcquisition(
      config,
      periodStart || config.billingPeriodStart || config.snapshotPeriodStart,
      periodEnd || config.billingPeriodEnd || config.snapshotPeriodEnd
    );
  };
 
  const handleRefreshSnapshot = async () => {
    if (refreshing || acquiring || !config) return;
    setRefreshing(true);
    try {
      const numericProjId = Number(config.projectId || config.id);
      const start = periodStart || config.billingPeriodStart || config.snapshotPeriodStart;
      const end = periodEnd || config.billingPeriodEnd || config.snapshotPeriodEnd;
 
      if (numericProjId && start && end) {
        const snapshotData = await getBillingSnapshotByPeriod(
          numericProjId,
          start,
          end,
          config?.billingConfigurationId
        );
        if (snapshotData && (snapshotData.snapshotId || snapshotData.id)) {
          const resolvedStatus = snapshotData.status || config.billingStatus || "READY_FOR_TAX";
          const snapStart = snapshotData.billingPeriodStart || start;
          const snapEnd = snapshotData.billingPeriodEnd || end;
          const snapPeriod = snapshotData.billingPeriod || formatBillingPeriod(snapStart, snapEnd);
          const isExpEligible = Boolean(config?.expenseBillingEligible);
          const expRecords = snapshotData.expenseRecords || snapshotData.expenses || snapshotData.handedOffExpenses || [];
          const expAmount = typeof snapshotData.expenseAmount === "number"
            ? snapshotData.expenseAmount
            : Array.isArray(expRecords) && expRecords.length > 0
            ? sumCostBasis(expRecords)
            : 0;

          const laborRecords = snapshotData.laborRecords || snapshotData.timesheets || [];
          const laborAmount = typeof snapshotData.laborAmount === "number"
            ? snapshotData.laborAmount
            : laborRecords.length > 0
            ? sumAmount(laborRecords)
            : (snapshotData.subtotal ?? 0);

          setAcquisitionResults({
            labor: {
              applicable: true,
              status: "success",
              records: laborRecords,
              amount: laborAmount,
              lastFetchedAt: new Date().toISOString(),
              snapshotId: snapshotData.snapshotId || snapshotData.id,
              snapshotNumber: snapshotData.snapshotNumber || config.snapshotNumber,
              billingPeriodStart: snapStart,
              billingPeriodEnd: snapEnd,
              billingPeriod: snapPeriod,
              readiness: snapshotData.readiness,
            },
            expense: {
              applicable: isExpEligible,
              status: !isExpEligible ? "not_applicable" : (expRecords.length > 0 || expAmount > 0 ? "success" : "empty"),
              records: Array.isArray(expRecords) ? expRecords : [],
              amount: expAmount,
              lastFetchedAt: new Date().toISOString(),
            },
            success: true,
            isExisting: true,
            billingStatus: resolvedStatus,
            snapshotLifecycleStatus: resolvedStatus,
            acquisitionStatus: snapshotData.acquisitionStatus,
          });

          setConfig((prev) =>
            prev
              ? {
                  ...prev,
                  billingStatus: resolvedStatus,
                  snapshotLifecycleStatus: resolvedStatus,
                  acquisitionStatus: snapshotData.acquisitionStatus || prev.acquisitionStatus,
                  snapshotNumber: snapshotData.snapshotNumber || prev.snapshotNumber,
                  snapshotId: snapshotData.snapshotId || prev.snapshotId,
                  billingPeriodStart: snapStart,
                  billingPeriodEnd: snapEnd,
                  snapshotPeriodStart: snapStart,
                  snapshotPeriodEnd: snapEnd,
                  billingPeriod: snapPeriod,
                  existingSnapshot: snapshotData,
                }
              : prev
          );

          saveAcquiredSnapshotMetadata(numericProjId, {
            projectId: numericProjId,
            billingConfigurationId: config?.billingConfigurationId,
            snapshotId: snapshotData.snapshotId || snapshotData.id,
            snapshotNumber: snapshotData.snapshotNumber || config.snapshotNumber,
            status: resolvedStatus,
            billingPeriodStart: snapStart,
            billingPeriodEnd: snapEnd,
            billingPeriod: snapPeriod,
            subtotal: snapshotData.laborAmount ?? snapshotData.subtotal ?? 0,
            totalAmount: snapshotData.totalAmount ?? ((snapshotData.laborAmount ?? snapshotData.subtotal ?? 0) + expAmount),
            expenseAmount: expAmount,
            expenseCount: expRecords.length,
          });

          showStatusToast("Snapshot details refreshed from backend.", "success");
        } else {
          showStatusToast("No updated snapshot details found for this period.", "info");
        }
      }
    } catch (err) {
      console.error("[AcquisitionDetail] Error refreshing snapshot:", err);
      showStatusToast(err.message || "Failed to refresh snapshot details.", "error");
    } finally {
      setRefreshing(false);
    }
  };
 
  const handleContinueToTax = () => {
    const realSnapshotId =
      config?.snapshotId ||
      acquisitionResults?.labor?.snapshotId ||
      null;
 
    if (!realSnapshotId) {
      showStatusToast("Billing snapshot information is unavailable. Please refresh the billing data.", "error");
      return;
    }
 
    const st = String(config?.snapshotLifecycleStatus || config?.billingStatus || "").toUpperCase();
    if (st === "INVOICED" || st === "ALREADY_BILLED") {
      navigate(`/account-receivable/invoices/${realSnapshotId}`, {
        state: { config, acquisitionResults },
      });
      return;
    }
 
    // Navigate to the Tax Calculation page where the user can review and calculate tax
    navigate(`/account-receivable/tax-calculation/${realSnapshotId}`, {
      state: { config, acquisitionResults },
    });
  };
 
  const handleSaveInvoiceDraft = () => {
    showStatusToast("Invoice Draft generated and stored in billing history.", "success");
    navigate(QUEUE_PATH);
  };
 
  if (loadingConfig) {
    return (
      <div className="flex h-80 items-center justify-center">
        <Loader size="lg" />
      </div>
    );
  }
 
  if (!config) {
    return (
      <div className="flex flex-col items-center justify-center p-12 text-center">
        <p className="text-sm font-semibold text-slate-800">Configuration Not Found</p>
        <p className="mt-1 text-xs text-slate-500">
          The requested billing configuration does not exist or has been removed.
        </p>
        <Button variant="outline" size="small" className="mt-4" onClick={() => navigate(QUEUE_PATH)}>
          Back to Queue
        </Button>
      </div>
    );
  }
 
  // --- RENDER DRAFT SUBVIEW ---
  if (subView === "DRAFT" && draft) {
    return (
      <div className="mx-auto w-full max-w-4xl space-y-6">
        <PageHeader
          title={
            <span className="flex flex-wrap items-center gap-2.5">
              Pre-Tax Commercial Draft
            </span>
          }
          subtitle="Review line-item totals before advancing to official tax calculation."
        />

        <PageCard>
          <PageCardContent className="p-8 space-y-6">
            <div className="grid grid-cols-2 gap-4 border-b border-slate-100 pb-6 text-sm sm:grid-cols-4">
              <div>
                <div className="text-xs font-medium uppercase tracking-wide text-slate-400">Client</div>
                <div className="mt-1 font-semibold text-slate-900">{config.client}</div>
              </div>
              <div>
                <div className="text-xs font-medium uppercase tracking-wide text-slate-400">Project Name</div>
                <div className="mt-1 font-semibold text-slate-900">{config.projectName}</div>
              </div>
              <div>
                <div className="text-xs font-medium uppercase tracking-wide text-slate-400">Billing Period</div>
                <div className="mt-1 tabular-nums font-semibold text-slate-800">{config.billingPeriod || "—"}</div>
              </div>
              <div>
                <div className="text-xs font-medium uppercase tracking-wide text-slate-400">Currency</div>
                <div className="mt-1 tabular-nums font-semibold text-indigo-700">{config.currency}</div>
              </div>
            </div>
 
            <div className="space-y-3 pt-2">
              <div className="flex items-center justify-between text-sm">
                <span className="font-medium text-slate-500">Subtotal (Acquired Sum)</span>
                <span className="tabular-nums font-semibold text-slate-900">
                  {config.currency} {draft.subtotal.toLocaleString()}
                </span>
              </div>
              <div className="flex items-center justify-between border-b border-slate-100 pb-3 text-sm">
                <span className="font-medium text-slate-500">Estimated Tax (Dynamic GST 18%)</span>
                <span className="tabular-nums font-semibold text-slate-900">
                  {config.currency} {draft.estimatedTax.toLocaleString()}
                </span>
              </div>
              <div className="flex items-center justify-between pt-2 tabular-nums text-xl font-bold text-slate-900">
                <span>Grand Total</span>
                <span>
                  {config.currency} {draft.estimatedGrandTotal.toLocaleString()}
                </span>
              </div>
            </div>
 
            <div className="flex items-start gap-3 rounded-xl border border-indigo-200 bg-indigo-50 p-4 text-xs text-slate-600">
              <Sparkles className="mt-0.5 h-5 w-5 flex-shrink-0 text-indigo-600" />
              <div>
                <span className="mb-0.5 block font-semibold text-indigo-900">Dynamic Tax Engine Calculation</span>
                Applicable GST has been calculated automatically based on corporate tax settings and registration rules.
              </div>
            </div>
 
            <div className="flex items-center justify-between border-t border-slate-100 pt-6">
              <BackIconButton onClick={() => setSubView("WORKSPACE")} label="Back to Acquisition Detail" />
              <div className="flex gap-3">
                <Button variant="outline" onClick={() => setSubView("WORKSPACE")}>
                  Discard
                </Button>
                <Button variant="primary" onClick={handleSaveInvoiceDraft}>
                  Save &amp; Commit to History
                </Button>
              </div>
            </div>
          </PageCardContent>
        </PageCard>
      </div>
    );
  }
 
  // --- RENDER DETAIL WORKSPACE ---
  const statusUpper = (config.billingStatus || "NOT_ACQUIRED").toUpperCase();
  const lifecycleUpper = String(
    (config.billingStatus === "ACQUISITION_FAILED" || acquisitionResults?.billingStatus === "ACQUISITION_FAILED"
      ? "ACQUISITION_FAILED"
      : null) ||
    config.snapshotLifecycleStatus ||
    acquisitionResults?.snapshotLifecycleStatus ||
    (config.billingStatus !== "ALREADY_BILLED" ? config.billingStatus : null) ||
    acquisitionResults?.billingStatus ||
    config.billingStatus ||
    "NOT_ACQUIRED"
  ).toUpperCase();
 
  const realSnapshotId = config.snapshotId || acquisitionResults?.labor?.snapshotId || null;
  const isAcquired =
    lifecycleUpper === "READY_TO_TAX" ||
    lifecycleUpper === "READY_FOR_TAX" ||
    lifecycleUpper === "READY" ||
    lifecycleUpper === "IN_TAX" ||
    lifecycleUpper === "TAX_COMPLETED" ||
    lifecycleUpper === "INVOICED" ||
    lifecycleUpper === "ALREADY_BILLED" ||
    statusUpper === "ALREADY_BILLED" ||
    Boolean(realSnapshotId);
 
  const snapshotNumber = acquisitionResults?.labor?.snapshotNumber || config.snapshotNumber || null;
 
  const primaryAction = getPrimaryAction(lifecycleUpper, {
    acquiring: acquiring || generating,
    calculatingTax,
    onAcquire: handleAcquireNextPeriod,
    onCheckAgain: handleCheckNextPeriod,
    checking: nextPeriodLoading,
    onReValidate: handleReValidate,
    onContinueToTax: handleContinueToTax,
    hasSnapshotId: Boolean(realSnapshotId),
  });
 
  return (
    <div className="mx-auto w-full max-w-7xl space-y-6">
      {/* Page Header */}
      <PageHeader
        title={<span className="font-mono">{snapshotNumber || "Not Yet Acquired"}</span>}
        subtitle="Billing Snapshot"
        actions={
          primaryAction && (
            <Button
              variant={primaryAction.variant}
              size="small"
              onClick={primaryAction.onClick}
              disabled={primaryAction.disabled}
              className={`text-xs font-semibold ${primaryAction.className || ""}`}
            >
              <primaryAction.icon className={`h-3.5 w-3.5 ${primaryAction.spin ? "animate-spin" : ""}`} />
              {primaryAction.label}
            </Button>
          )
        }
      />
 
      {/* Clear user-facing message when snapshot details are unavailable */}
      {isAcquired && !realSnapshotId && (
        <div className="flex items-center gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs font-medium text-amber-800">
          <AlertTriangle className="h-4 w-4 flex-shrink-0 text-amber-600" />
          <span>Billing snapshot information is unavailable. Please refresh the billing data.</span>
        </div>
      )}
 
      {/* Next eligible billing period — backend-calculated; replaces manual date entry for T&M.
          Temporarily hidden. The next-period data is still fetched and still drives the header
          Acquire action; only this card is hidden. Restore by uncommenting the block below.
      <NextBillingPeriodCard
        nextPeriod={nextPeriod}
        loading={nextPeriodLoading}
        error={nextPeriodError}
        acquiring={acquiring || generating || Boolean(creatingPeriodKey)}
        onAcquire={handleAcquireNextPeriod}
        onRefresh={handleCheckNextPeriod}
      />
      */}

      {/* Incremental T&M billing — every period, its newly eligible records and its batches */}
      <IncrementalBillingPanel
        discovery={discovery}
        loading={discoveryLoading}
        error={discoveryError}
        currency={config.currency}
        creatingPeriodKey={creatingPeriodKey}
        busy={acquiring || generating}
        openingSnapshotId={openingSnapshotId}
        activeSnapshotId={realSnapshotId}
        onRefresh={handleRefreshBillingPeriods}
        onCreateBatch={handleCreateBatch}
        onOpenBatch={handleOpenBatch}
        onBatchInvoice={handleBatchInvoice}
      />

      {/* The days the last acquire attempt had to skip, and what holds them. Only the attempt knows
          this — the discovery call does not carry it — so it is kept until the next attempt. */}
      {claimedResult && (
        <ClaimedTimesheetsTable
          rows={claimedResult.rows}
          snapshots={claimedResult.snapshots}
          currency={claimedResult.currency}
          periodLabel={formatBillingPeriod(claimedResult.periodStart, claimedResult.periodEnd)}
          periodStart={claimedResult.periodStart}
          periodEnd={claimedResult.periodEnd}
        />
      )}

      {/* Main Workspace */}
      <SnapshotWorkspace
        config={config}
        acquisitionResults={acquisitionResults}
        acquiring={acquiring || generating}
        onAcquire={handleAcquireNextPeriod}
        onRemindPM={handleRemindPM}
        remindingPM={remindingPM}
      />
 
      {/* Date Period Selection Modal */}
      <Modal
        isOpen={showPeriodModal}
        onClose={handleModalCancel}
        title="Select Billing Period"
        subtitle="Select the billing period start and end dates to acquire source data for this snapshot."
        size="md"
        footer={
          <div className="flex justify-end gap-3">
            <Button variant="outline" onClick={handleModalCancel}>
              Cancel
            </Button>
            <Button variant="primary" onClick={handleModalProceed} disabled={acquiring}>
              Acquire Snapshot
            </Button>
          </div>
        }
      >
        <div className="space-y-4">
          {projectDurationLabel && (
            <div className="flex items-start gap-2 rounded-lg border border-indigo-100 bg-indigo-50 p-3 text-xs font-medium text-indigo-800">
              <Info className="mt-0.5 h-3.5 w-3.5 flex-shrink-0" />
              <span>
                Billing period must fall within the project duration:{" "}
                <span className="font-semibold">{projectDurationLabel}</span>
              </span>
            </div>
          )}
          <FormInput
            label="Billing Period Start Date *"
            aria-label="Billing Period Start Date"
            name="periodStart"
            type="date"
            value={periodStart}
            // Days outside the project duration are disabled in the calendar.
            min={projectBounds.start || undefined}
            max={periodEnd || projectBounds.end || undefined}
            onChange={(e) => setPeriodStart(e.target.value)}
          />
          <FormInput
            label="Billing Period End Date *"
            aria-label="Billing Period End Date"
            name="periodEnd"
            type="date"
            value={periodEnd}
            min={periodStart || projectBounds.start || undefined}
            max={projectBounds.end || undefined}
            onChange={(e) => setPeriodEnd(e.target.value)}
          />
        </div>
      </Modal>
    </div>
  );
}
 
 
 

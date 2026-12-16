/**
 * Period Billing Workspace — redesigned Billing Data Acquisition detail page.
 *
 * The page is organised around the configuration's own billing schedule: every
 * period from project start to project end, generated locally from the billing
 * frequency (Weekly / Bi-Weekly / Monthly / …). Each period is addressable before
 * anything has been acquired, so the user picks a period and pulls exactly that
 * date range of timesheets from TMS.
 *
 * Downstream is unchanged: acquiring produces the same snapshot, and Preview →
 * Calculate Tax → Generate Invoice navigate to the same routes as before.
 *
 * The previous page (AcquisitionDetail.jsx) is untouched; see the route in App.jsx.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import {
  CalendarRange,
  RefreshCw,
  Download,
  Loader2,
  AlertTriangle,
  CheckCircle2,
  Clock,
  CircleDashed,
  FileText,
  Calculator,
  Receipt,
  Eye,
  ChevronRight,
  Wallet,
  Layers3,
  ArrowRight,
  Timer,
  Tags,
  Coins,
  Check,
  Lock,
  Table2,
} from "lucide-react";

import Button from "../../../components/Button/Button";
import Loader from "../../../components/ui/Loader";
import Modal from "../../../components/Modal/modal";
import { showStatusToast } from "../../../components/toastfy/toast";
import SnapshotTimesheetTable from "../components/acquisition/SnapshotTimesheetTable";
import ClaimedTimesheetsTable from "../components/acquisition/ClaimedTimesheetsTable";
import BackIconButton from "../components/common/BackIconButton";

import {
  fetchBillingConfigurationById,
  fetchBillingSnapshotsByConfiguration,
  createIncrementalBatch,
  generateIdempotencyKey,
  mapBillingSnapshotResponse,
  formatBillingPeriod,
  fetchSnapshotRefreshPreview,
  applySnapshotRefresh,
} from "../services/billingDataAcquisitionService";
import { formatCurrency, formatDisplayDate } from "../utils/format";
import {
  buildPeriodSchedule,
  attachSnapshotsToPeriods,
  PERIOD_STATE,
} from "../utils/billingSchedule";

/* ───────────────────────── status model ───────────────────────── */

/**
 * One period's billing status, derived from its snapshot rather than stored.
 * ACQUIRED covers every post-acquisition state before tax is finished.
 */
const PERIOD_STATUS = Object.freeze({
  FUTURE: "FUTURE",
  AWAITING: "AWAITING",
  ACQUIRED: "ACQUIRED",
  TAXED: "TAXED",
  INVOICED: "INVOICED",
  CANCELLED: "CANCELLED",
});

const STATUS_STYLE = {
  [PERIOD_STATUS.FUTURE]: { label: "Not started", cls: "border-slate-200 bg-slate-50 text-slate-500", bar: "bg-slate-200", Icon: CircleDashed },
  [PERIOD_STATUS.AWAITING]: { label: "Ready to acquire", cls: "border-[#0A0082]/20 bg-[#0A0082]/5 text-[#0A0082]", bar: "bg-[#0A0082]/30", Icon: Download },
  [PERIOD_STATUS.ACQUIRED]: { label: "Acquired", cls: "border-blue-200 bg-blue-50 text-blue-700", bar: "bg-blue-500", Icon: CheckCircle2 },
  [PERIOD_STATUS.TAXED]: { label: "Tax calculated", cls: "border-amber-200 bg-amber-50 text-amber-700", bar: "bg-amber-500", Icon: Calculator },
  [PERIOD_STATUS.INVOICED]: { label: "Invoiced", cls: "border-emerald-200 bg-emerald-50 text-emerald-700", bar: "bg-emerald-500", Icon: Receipt },
  [PERIOD_STATUS.CANCELLED]: { label: "Cancelled", cls: "border-slate-200 bg-slate-50 text-slate-400", bar: "bg-slate-300", Icon: AlertTriangle },
};

/** Statuses in lifecycle order — used for the legend. */
const STATUS_ORDER = [
  PERIOD_STATUS.INVOICED,
  PERIOD_STATUS.TAXED,
  PERIOD_STATUS.ACQUIRED,
  PERIOD_STATUS.AWAITING,
  PERIOD_STATUS.FUTURE,
];

/** Inclusive length of a period in days. */
function periodDays(start, end) {
  const a = new Date(start);
  const b = new Date(end);
  if (Number.isNaN(a.getTime()) || Number.isNaN(b.getTime())) return null;
  return Math.round((b - a) / 86400000) + 1;
}

function snapshotStatusOf(snapshot) {
  return String(snapshot?.status || snapshot?.snapshotStatus || "").toUpperCase();
}

/** Batches of a period that still count — cancelled ones are not billable. */
function liveBatchCount(period) {
  return (period.snapshots || []).filter((s) => snapshotStatusOf(s) !== "CANCELLED").length;
}

/** The snapshot that represents a period — the newest non-cancelled one. */
function primarySnapshotOf(period) {
  const live = (period.snapshots || []).filter((s) => snapshotStatusOf(s) !== "CANCELLED");
  const pool = live.length > 0 ? live : period.snapshots || [];
  return pool.length > 0 ? pool[pool.length - 1] : null;
}

function periodStatusOf(period) {
  const snap = primarySnapshotOf(period);
  if (!snap) {
    return period.state === PERIOD_STATE.FUTURE ? PERIOD_STATUS.FUTURE : PERIOD_STATUS.AWAITING;
  }
  const status = snapshotStatusOf(snap);
  if (status === "CANCELLED") return PERIOD_STATUS.CANCELLED;
  if (status === "INVOICED" || status === "ALREADY_BILLED" || snap.invoiceId) return PERIOD_STATUS.INVOICED;
  if (status === "TAX_COMPLETED") return PERIOD_STATUS.TAXED;
  return PERIOD_STATUS.ACQUIRED;
}

/** The single next step for a period, by its status. */
function nextActionOf(status) {
  switch (status) {
    case PERIOD_STATUS.ACQUIRED:
      return { kind: "TAX", label: "Calculate Tax", Icon: Calculator };
    case PERIOD_STATUS.TAXED:
      return { kind: "INVOICE", label: "Generate Invoice", Icon: FileText };
    case PERIOD_STATUS.INVOICED:
      return { kind: "VIEW_INVOICE", label: "View Invoice", Icon: Receipt };
    default:
      return null;
  }
}

/* ───────────────────────── small presentational pieces ───────────────────────── */

function StatusPill({ status, className = "" }) {
  const style = STATUS_STYLE[status] || STATUS_STYLE[PERIOD_STATUS.FUTURE];
  const { Icon } = style;
  return (
    <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${style.cls} ${className}`}>
      <Icon className="h-3 w-3" />
      {style.label}
    </span>
  );
}

function Chip({ children, tone = "slate" }) {
  const tones = {
    slate: "border-slate-200 bg-slate-50 text-slate-600",
    indigo: "border-[#0A0082]/20 bg-[#0A0082]/5 text-[#0A0082]",
    amber: "border-amber-200 bg-amber-50 text-amber-700",
    sky: "border-slate-300 bg-white text-slate-700",
  };
  return <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold ${tones[tone]}`}>{children}</span>;
}

function Metric({ label, value, hint }) {
  return (
    <div className="min-w-0 rounded-lg border border-slate-200 bg-white px-3 py-2.5">
      <dt className="truncate text-[11px] font-medium uppercase tracking-wide text-slate-400" title={hint}>
        {label}
      </dt>
      <dd className="mt-0.5 truncate text-base font-bold tabular-nums text-slate-900">{value}</dd>
    </div>
  );
}

function EmptyNote({ icon: Icon = CircleDashed, title, children }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-slate-50/60 px-6 py-10 text-center">
      <Icon className="h-6 w-6 text-slate-400" />
      <p className="mt-2 text-sm font-semibold text-slate-700">{title}</p>
      {children && <div className="mt-1 max-w-md text-xs text-slate-500">{children}</div>}
    </div>
  );
}

function Fact({ icon: Icon, label, children }) {
  return (
    <div className="flex min-w-0 items-start gap-2.5">
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-500">
        <Icon className="h-4 w-4" />
      </span>
      <div className="min-w-0">
        <p className="text-[11px] font-medium uppercase tracking-wide text-slate-400">{label}</p>
        <p className="truncate text-sm font-semibold tabular-nums text-slate-900">{children}</p>
      </div>
    </div>
  );
}

/** Every period of the schedule as one segment, coloured by status; click to open it. */
function ScheduleStrip({ periods, selectedKey, onSelect }) {
  const counts = periods.reduce((acc, p) => {
    const st = periodStatusOf(p);
    acc[st] = (acc[st] || 0) + 1;
    return acc;
  }, {});
  return (
    <div>
      <div className="flex gap-1" role="list" aria-label="Billing schedule">
        {periods.map((p) => {
          const st = periodStatusOf(p);
          const isSel = p.key === selectedKey;
          return (
            <button
              key={p.key}
              type="button"
              role="listitem"
              onClick={() => onSelect(p.key)}
              title={`Period ${p.index} · ${formatBillingPeriod(p.startDate, p.endDate)} · ${STATUS_STYLE[st].label}`}
              aria-label={`Period ${p.index}, ${STATUS_STYLE[st].label}`}
              className={`h-2.5 min-w-[6px] flex-1 rounded-full transition-all hover:opacity-80 ${STATUS_STYLE[st].bar} ${
                isSel ? "ring-2 ring-[#0A0082] ring-offset-2" : ""
              }`}
            />
          );
        })}
      </div>
      <div className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1">
        {STATUS_ORDER.filter((st) => counts[st]).map((st) => (
          <span key={st} className="inline-flex items-center gap-1.5 text-[11px] text-slate-500">
            <span className={`h-2 w-2 rounded-full ${STATUS_STYLE[st].bar}`} />
            {STATUS_STYLE[st].label}
            <span className="font-semibold tabular-nums text-slate-700">{counts[st]}</span>
          </span>
        ))}
      </div>
    </div>
  );
}

const PERIOD_STEPS = [
  { label: "Acquire timesheets", doneFrom: [PERIOD_STATUS.ACQUIRED, PERIOD_STATUS.TAXED, PERIOD_STATUS.INVOICED] },
  { label: "Calculate tax", doneFrom: [PERIOD_STATUS.TAXED, PERIOD_STATUS.INVOICED] },
  { label: "Generate invoice", doneFrom: [PERIOD_STATUS.INVOICED] },
];

/** Where the selected period is in acquire → tax → invoice. */
function PeriodProgress({ status }) {
  const currentIdx = PERIOD_STEPS.findIndex((step) => !step.doneFrom.includes(status));
  return (
    <ol className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-0">
      {PERIOD_STEPS.map((step, i) => {
        const done = step.doneFrom.includes(status);
        const current = i === currentIdx && status !== PERIOD_STATUS.FUTURE && status !== PERIOD_STATUS.CANCELLED;
        return (
          <li key={step.label} className="flex items-center sm:flex-1">
            <span
              className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${
                done
                  ? "bg-[#0A0082] text-white"
                  : current
                  ? "border-2 border-[#0A0082] bg-white text-[#0A0082]"
                  : "border border-slate-300 bg-white text-slate-400"
              }`}
            >
              {done ? <Check className="h-3.5 w-3.5" /> : i + 1}
            </span>
            <span
              className={`ml-2 whitespace-nowrap text-xs font-semibold ${
                done ? "text-slate-700" : current ? "text-[#0A0082]" : "text-slate-400"
              }`}
            >
              {step.label}
            </span>
            {i < PERIOD_STEPS.length - 1 && (
              <span className={`mx-3 hidden h-px flex-1 sm:block ${done ? "bg-[#0A0082]/40" : "bg-slate-200"}`} />
            )}
          </li>
        );
      })}
    </ol>
  );
}

/**
 * The tabs of a period's detail. One period holds three different readings of the same week — what was
 * acquired, what it cost outside labour, and what could not be acquired because something else already
 * holds it — and stacking them made the last one invisible below the fold.
 */
function TabBar({ tabs, active, onSelect }) {
  return (
    <div className="flex flex-wrap items-center gap-1 border-b border-slate-200" role="tablist" aria-label="Period detail">
      {tabs.map((tab) => {
        const isActive = tab.key === active;
        const { Icon } = tab;
        return (
          <button
            key={tab.key}
            type="button"
            role="tab"
            id={`period-tab-${tab.key}`}
            aria-selected={isActive}
            aria-controls={`period-panel-${tab.key}`}
            onClick={() => onSelect(tab.key)}
            className={`-mb-px inline-flex items-center gap-1.5 border-b-2 px-3 py-2 text-xs font-semibold transition-colors ${
              isActive
                ? "border-[#0A0082] text-[#0A0082]"
                : "border-transparent text-slate-500 hover:border-slate-300 hover:text-slate-700"
            }`}
          >
            {Icon && <Icon className="h-3.5 w-3.5" />}
            {tab.label}
            {tab.count !== null && tab.count !== undefined && (
              <span
                className={`rounded-full px-1.5 py-0.5 text-[10px] tabular-nums ${
                  isActive ? "bg-[#0A0082]/10 text-[#0A0082]" : "bg-slate-100 text-slate-500"
                }`}
              >
                {tab.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

function num(value, digits = 2) {
  if (value === null || value === undefined || value === "") return "—";
  const n = Number(value);
  return Number.isNaN(n) ? "—" : n.toLocaleString(undefined, { maximumFractionDigits: digits });
}

/* ───────────────────────── period rail ───────────────────────── */

const RAIL_FILTERS = [
  { key: "ALL", label: "All" },
  { key: "BILLABLE", label: "Billable" },
  { key: "PENDING", label: "Not acquired" },
  { key: "DONE", label: "Acquired" },
];

function filterPeriods(periods, filter) {
  if (filter === "BILLABLE") return periods.filter((p) => p.state !== PERIOD_STATE.FUTURE);
  if (filter === "PENDING") return periods.filter((p) => periodStatusOf(p) === PERIOD_STATUS.AWAITING);
  if (filter === "DONE") return periods.filter((p) => primarySnapshotOf(p));
  return periods;
}

function PeriodRail({ periods, selectedKey, onSelect, currency, filter, onFilterChange }) {
  const shown = useMemo(() => filterPeriods(periods, filter), [periods, filter]);

  return (
    <div className="flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
      <div className="border-b border-slate-100 p-3">
        <div className="flex items-center gap-2 px-1">
          <CalendarRange className="h-4 w-4 text-slate-500" />
          <h2 className="text-sm font-semibold text-slate-900">Billing Periods</h2>
          <span className="ml-auto rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-slate-600">
            {shown.length} of {periods.length}
          </span>
        </div>
        <div className="mt-3 grid grid-cols-4 gap-1 rounded-lg bg-slate-100 p-1">
          {RAIL_FILTERS.map((f) => {
            const active = filter === f.key;
            return (
              <button
                key={f.key}
                type="button"
                onClick={() => onFilterChange(f.key)}
                aria-pressed={active}
                className={`flex flex-col items-center rounded-md px-1 py-1 text-[11px] font-semibold leading-tight transition ${
                  active ? "bg-white text-[#0A0082] shadow-sm" : "text-slate-500 hover:text-slate-800"
                }`}
              >
                <span className="truncate">{f.label}</span>
                <span className="tabular-nums text-[10px] font-bold opacity-70">{filterPeriods(periods, f.key).length}</span>
              </button>
            );
          })}
        </div>
      </div>

      {shown.length === 0 ? (
        <p className="p-6 text-center text-xs text-slate-500">No period matches this filter.</p>
      ) : (
        <ul className="max-h-[32rem] divide-y divide-slate-100 overflow-y-auto lg:max-h-[40rem]">
          {shown.map((period) => {
            const status = periodStatusOf(period);
            const snap = primarySnapshotOf(period);
            const isSelected = period.key === selectedKey;
            return (
              <li key={period.key}>
                <button
                  type="button"
                  onClick={() => onSelect(period.key)}
                  aria-current={isSelected}
                  className={`relative flex w-full items-start gap-3 px-3 py-3 text-left transition ${
                    isSelected ? "bg-[#0A0082]/[0.04]" : "hover:bg-slate-50"
                  }`}
                >
                  {isSelected && <span className="absolute inset-y-0 left-0 w-1 bg-[#0A0082]" aria-hidden="true" />}
                  <span
                    className={`mt-0.5 flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-lg text-[11px] font-bold tabular-nums ${
                      isSelected ? "bg-[#0A0082] text-white" : "bg-slate-100 text-slate-600"
                    }`}
                  >
                    {period.index}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline justify-between gap-2">
                      <span className="truncate text-xs font-semibold tabular-nums text-slate-900">
                        {formatBillingPeriod(period.startDate, period.endDate)}
                      </span>
                      {snap?.totalAmount !== undefined && snap?.totalAmount !== null && (
                        <span className="shrink-0 text-[11px] font-bold tabular-nums text-slate-700">
                          {formatCurrency(snap.totalAmount, currency || "USD")}
                        </span>
                      )}
                    </span>
                    <span className="mt-1.5 flex flex-wrap items-center gap-1">
                      <StatusPill status={status} />
                      {/* More than one batch means this period was topped up after a
                          late submission — worth seeing without opening the period. */}
                      {liveBatchCount(period) > 1 && (
                        <Chip tone="indigo">{liveBatchCount(period)} batches</Chip>
                      )}
                      {period.state === PERIOD_STATE.OPEN && <Chip tone="sky">Current</Chip>}
                      {period.isPartial && <Chip tone="amber">Partial</Chip>}
                    </span>
                  </span>
                  <ChevronRight className={`mt-1 h-4 w-4 flex-shrink-0 ${isSelected ? "text-[#0A0082]" : "text-slate-300"}`} />
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

/* ───────────────────────── record tables ───────────────────────── */

function ExpenseTable({ records, currency }) {
  if (!records || records.length === 0) return null;
  return (
    <div className="overflow-x-auto">
      <table className="min-w-full text-left text-xs">
        <thead className="bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
          <tr>
            <th className="px-3 py-2">Expense</th>
            <th className="px-3 py-2">Category</th>
            <th className="px-3 py-2">Date</th>
            <th className="px-3 py-2 text-right">Amount</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100 bg-white">
          {records.map((e, idx) => (
            <tr key={e.id || idx} className="hover:bg-slate-50/70">
              <td className="px-3 py-2 font-medium text-slate-800">{e.description || e.title || e.expenseName || "—"}</td>
              <td className="whitespace-nowrap px-3 py-2 text-slate-600">{e.category || e.expenseCategory || "—"}</td>
              <td className="whitespace-nowrap px-3 py-2 tabular-nums text-slate-600">{formatDisplayDate(e.expenseDate || e.date)}</td>
              <td className="px-3 py-2 text-right font-semibold tabular-nums">
                {formatCurrency(e.costBasis ?? e.amount ?? 0, e.currency || currency || "USD")}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/* ───────────────────────── page ───────────────────────── */

export default function PeriodBillingWorkspace() {
  // Named projectId because that is the route's path parameter; the acquisition
  // console now puts a billingConfigurationId in it.
  const { projectId } = useParams();
  const navigate = useNavigate();
  const location = useLocation();

  // The row the user clicked in the console. Memoised on the state object so the
  // configuration effect doesn't refetch on every render.
  const listRow = useMemo(() => location.state?.config ?? {}, [location.state]);

  const [config, setConfig] = useState(null);
  const [loadingConfig, setLoadingConfig] = useState(true);
  const [snapshots, setSnapshots] = useState([]);
  const [loadingSnapshots, setLoadingSnapshots] = useState(false);
  const [loadError, setLoadError] = useState(null);

  const [selectedKey, setSelectedKey] = useState(null);
  // Which batch of the selected period is being shown; null = the newest.
  const [selectedBatchId, setSelectedBatchId] = useState(null);
  const [railFilter, setRailFilter] = useState("BILLABLE");
  const [acquiringKey, setAcquiringKey] = useState(null);
  const [detail, setDetail] = useState(null); // mapped snapshot of the selected period
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  // Which reading of the selected period is on screen: acquired labour, expenses, or claimed days.
  const [activeTab, setActiveTab] = useState("TIMESHEETS");

  /* ── already-claimed days, per period ──
     The backend reports them on the acquire call (it is the acquisition that
     finds out what is already held), so they are kept per period key for as long
     as the page is open rather than re-fetched. Keyed by period, never merged:
     a claim belongs to the week it was found in. */
  const [claimedByPeriod, setClaimedByPeriod] = useState({});

  /* ── confirm-and-refresh ──
     A snapshot that is still READY_FOR_TAX has no tax calculated and no invoice,
     so it can be corrected in place rather than topped up with a second batch.
     The preview writes nothing; only the confirm applies it. */
  const [refreshOpen, setRefreshOpen] = useState(false);
  const [refreshPreview, setRefreshPreview] = useState(null);
  const [refreshLoading, setRefreshLoading] = useState(false);
  const [refreshApplying, setRefreshApplying] = useState(false);
  const [refreshError, setRefreshError] = useState(null);

  // Synchronous guard: a state flag alone lets a fast double click through.
  const acquiringRef = useRef(false);
  const refreshBusyRef = useRef(false);
  const snapshotRequestRef = useRef(0);
  // One idempotency key per period, held until that acquisition definitively
  // succeeds or definitively fails. A retry after an unknown outcome (network
  // drop, 5xx) reuses the key so the backend can't create a duplicate batch.
  const idempotencyKeysRef = useRef(new Map());

  /* ── configuration ──
     The route param is the billingConfigurationId the acquisition console
     navigated with, and the full record comes from
     GET /api/billing-configurations/{billingConfigurationId}.
     That DTO has no project/client name, so the clicked list row — handed over
     in navigation state — supplies the header text. Arriving without that state
     (a bookmark, a hard refresh) still works; only the names fall back. */
  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const full = await fetchBillingConfigurationById(projectId, listRow);
        if (!mounted) return;
        setConfig(full);
      } catch (err) {
        if (!mounted) return;
        setLoadError(err?.message || "The billing configuration could not be loaded.");
        showStatusToast(err?.message || "The billing configuration could not be loaded.", "error");
      } finally {
        if (mounted) setLoadingConfig(false);
      }
    })();
    return () => {
      mounted = false;
    };
  }, [projectId, listRow]);

  /* ── snapshots of this configuration ── */
  const loadSnapshots = useCallback(async (configurationId) => {
    if (!configurationId) return;
    const requestId = ++snapshotRequestRef.current;
    setLoadingSnapshots(true);
    try {
      const list = await fetchBillingSnapshotsByConfiguration(configurationId);
      if (requestId !== snapshotRequestRef.current) return; // superseded
      setSnapshots(Array.isArray(list) ? list : []);
      setLoadError(null);
    } catch (err) {
      if (requestId !== snapshotRequestRef.current) return;
      setLoadError(err?.message || "Billing snapshots could not be loaded.");
    } finally {
      if (requestId === snapshotRequestRef.current) setLoadingSnapshots(false);
    }
  }, []);

  useEffect(() => {
    if (config?.billingConfigurationId) loadSnapshots(config.billingConfigurationId);
  }, [config?.billingConfigurationId, loadSnapshots]);

  useEffect(() => () => {
    snapshotRequestRef.current += 1; // ignore responses that land after unmount
  }, []);

  /* ── the schedule ── */
  const schedule = useMemo(() => {
    if (!config) return { frequency: null, periods: [], reason: null };
    return buildPeriodSchedule({
      frequency: config.billingFrequency,
      projectStartDate: config.projectStartDate || config.effectiveFrom || config.startDate,
      projectEndDate: config.projectEndDate || config.effectiveTo || config.endDate,
    });
  }, [config]);

  const { periods, unmatched } = useMemo(
    () => attachSnapshotsToPeriods(schedule.periods, snapshots),
    [schedule.periods, snapshots]
  );

  const summary = useMemo(() => {
    const billable = periods.filter((p) => p.state !== PERIOD_STATE.FUTURE);
    const acquired = periods.filter((p) => primarySnapshotOf(p));
    const invoiced = periods.filter((p) => periodStatusOf(p) === PERIOD_STATUS.INVOICED);
    const value = acquired.reduce((sum, p) => sum + Number(primarySnapshotOf(p)?.totalAmount || 0), 0);
    const billableAcquired = billable.filter((p) => primarySnapshotOf(p)).length;
    return {
      total: periods.length,
      billable: billable.length,
      acquired: acquired.length,
      invoiced: invoiced.length,
      billableAcquired,
      pending: billable.length - billableAcquired,
      value,
    };
  }, [periods]);

  // Default selection: the earliest billable period that has not been acquired,
  // otherwise the most recent period that has.
  useEffect(() => {
    if (selectedKey || periods.length === 0) return;
    const pending = periods.find((p) => periodStatusOf(p) === PERIOD_STATUS.AWAITING);
    const acquired = [...periods].reverse().find((p) => primarySnapshotOf(p));
    setSelectedKey((pending || acquired || periods[0]).key);
  }, [periods, selectedKey]);

  const selected = useMemo(() => periods.find((p) => p.key === selectedKey) || null, [periods, selectedKey]);

  // A period holds one batch per acquisition: the first pull, plus one for each
  // later top-up (a resource who submitted their timesheet after the period was
  // first acquired). Oldest first, so batch 1 is the original pull.
  const batches = useMemo(() => {
    if (!selected) return [];
    return (selected.snapshots || []).filter((s) => snapshotStatusOf(s) !== "CANCELLED");
  }, [selected]);

  // What of the selected period is held elsewhere, as the last acquire attempt on it reported.
  const claimed = useMemo(
    () => (selectedKey ? claimedByPeriod[selectedKey] : null) || { rows: [], snapshots: [], currency: null },
    [claimedByPeriod, selectedKey],
  );

  const selectedSnapshot = useMemo(() => {
    if (!selected) return null;
    if (selectedBatchId) {
      const chosen = batches.find((s) => String(s.snapshotId || s.id) === String(selectedBatchId));
      if (chosen) return chosen;
    }
    return primarySnapshotOf(selected);
  }, [selected, batches, selectedBatchId]);

  // The pill reflects the batch on screen, not just the newest one, so an older
  // invoiced batch still reads "Invoiced" while viewing it.
  const selectedStatus = useMemo(() => {
    if (!selected) return null;
    if (!selectedSnapshot) return periodStatusOf(selected);
    return periodStatusOf({ ...selected, snapshots: [selectedSnapshot] });
  }, [selected, selectedSnapshot]);

  // Moving to another period drops the batch selection back to the newest, and starts on the
  // acquired records rather than on whichever tab the previous period happened to be showing.
  useEffect(() => {
    setSelectedBatchId(null);
    setActiveTab("TIMESHEETS");
  }, [selectedKey]);

  /* ── detail of the selected period ── */
  useEffect(() => {
    if (!selectedSnapshot || !config) {
      setDetail(null);
      return;
    }
    setLoadingDetail(true);
    // The list endpoint already returns full snapshot DTOs, so this is a local map.
    const mapped = mapBillingSnapshotResponse(selectedSnapshot, {
      projectId: Number(config.projectId) || null,
      billingConfigurationId: config.billingConfigurationId,
      fallbackStart: selected?.startDate,
      fallbackEnd: selected?.endDate,
    });
    setDetail(mapped);
    setLoadingDetail(false);
  }, [selectedSnapshot, config, selected?.startDate, selected?.endDate]);

  /* ── acquire ──
     One call covers both cases. The backend claims each timesheet as it is
     acquired, so a second acquisition of the same period picks up only the
     records that were not claimed the first time — the late submission — and
     writes them as a new batch. Nothing is ever double-billed, and acquiring
     with nothing new creates no batch at all (success=false, noNewItems). */
  const handleAcquire = async (period, { topUp = false } = {}) => {
    if (acquiringRef.current || !config || !period) return;
    acquiringRef.current = true;
    setAcquiringKey(period.key);

    // Reuse any key left over from a retry-after-unknown-outcome on this period.
    let idempotencyKey = idempotencyKeysRef.current.get(period.key);
    if (!idempotencyKey) {
      idempotencyKey = generateIdempotencyKey();
      idempotencyKeysRef.current.set(period.key, idempotencyKey);
    }

    const periodLabel = formatBillingPeriod(period.startDate, period.endDate);

    try {
      const result = await createIncrementalBatch(config.billingConfigurationId, {
        billingPeriodStart: period.startDate,
        billingPeriodEnd: period.endDate,
        idempotencyKey,
      });

      // A definite answer either way retires the key; the next action starts fresh.
      idempotencyKeysRef.current.delete(period.key);

      // Whatever the outcome, the call just told us what of this period is held elsewhere. Keep it
      // (and clear a stale answer when nothing is claimed any more) so the tab reflects this attempt.
      const claimedRows = result.claimedTimesheets || [];
      setClaimedByPeriod((prev) => {
        if (claimedRows.length === 0 && !prev[period.key]) return prev;
        const next = { ...prev };
        if (claimedRows.length === 0) {
          delete next[period.key];
        } else {
          next[period.key] = {
            rows: claimedRows,
            snapshots: result.claimingSnapshots || [],
            // The backend prices the claims itself; prefer its currency over the configuration's.
            currency: result.currencyCode || null,
          };
        }
        return next;
      });

      if (result.success) {
        const newId = result.snapshot?.snapshotId || result.snapshot?.id || null;
        if (newId) setSelectedBatchId(String(newId));
        showStatusToast(
          topUp
            ? `New batch created for ${periodLabel} with the records added since the last acquisition.`
            : `Timesheets acquired for ${periodLabel}.`,
          "success"
        );
      } else if (result.noNewItems) {
        // Nothing new is two different answers: the period is fully accounted for elsewhere, or there
        // is genuinely nothing approved yet. Say which, and open the tab that shows the evidence.
        if (claimedRows.length > 0) {
          setActiveTab("CLAIMED");
          showStatusToast(
            `Nothing new to acquire — all ${claimedRows.length} approved day${claimedRows.length === 1 ? " is" : "s are"} already claimed. See the "Already claimed" tab.`,
            "info"
          );
        } else {
          showStatusToast(
            topUp
              ? "No new approved timesheets or expenses since the last acquisition — nothing to add."
              : "No approved, billable timesheets or eligible expenses were found for this period.",
            "info"
          );
        }
      } else {
        showStatusToast(result.message || "Timesheets could not be acquired for this period.", "error");
      }
    } catch (err) {
      if (err?.outcomeUnknown) {
        // The batch may or may not exist. Keep the key so a retry is a no-op if it does.
        showStatusToast(
          `${err.message} The acquisition may still have completed — refresh before trying again.`,
          "warning"
        );
      } else {
        idempotencyKeysRef.current.delete(period.key);
        showStatusToast(err?.message || "Timesheets could not be acquired for this period.", "error");
      }
    } finally {
      acquiringRef.current = false;
      setAcquiringKey(null);
      // Re-read from the backend so the rail reflects what was actually stored.
      loadSnapshots(config.billingConfigurationId);
    }
  };

  /* ── confirm-and-refresh ──
     "Acquire again" files late records as a NEW batch, which bills as its own
     invoice. While a snapshot is still READY_FOR_TAX there is nothing
     downstream to protect, so the cheaper correction is to fold the new records
     into the batch that is already there — one invoice instead of two. That is
     this flow: preview (writes nothing), then confirm. */
  const refreshSnapshotId = selectedSnapshot?.snapshotId || selectedSnapshot?.id || null;
  const canRefreshSnapshot = Boolean(refreshSnapshotId) && selectedSnapshot?.status === "READY_FOR_TAX";

  const loadRefreshPreview = async (snapshotId) => {
    setRefreshLoading(true);
    setRefreshError(null);
    try {
      setRefreshPreview(await fetchSnapshotRefreshPreview(snapshotId));
    } catch (err) {
      setRefreshPreview(null);
      setRefreshError(err?.message || "The refresh preview could not be loaded.");
    } finally {
      setRefreshLoading(false);
    }
  };

  const handleOpenRefresh = async () => {
    if (refreshBusyRef.current || !refreshSnapshotId) return;
    refreshBusyRef.current = true;
    setRefreshOpen(true);
    setRefreshPreview(null);
    try {
      await loadRefreshPreview(refreshSnapshotId);
    } finally {
      refreshBusyRef.current = false;
    }
  };

  const handleConfirmRefresh = async () => {
    const snapshotId = refreshPreview?.snapshotId || refreshSnapshotId;
    const token = refreshPreview?.confirmationToken;
    if (refreshBusyRef.current || !snapshotId || !token) return;
    refreshBusyRef.current = true;
    setRefreshApplying(true);
    setRefreshError(null);

    try {
      const result = await applySnapshotRefresh(snapshotId, token);

      if (result.success) {
        setRefreshOpen(false);
        setRefreshPreview(null);
        showStatusToast(result.message || "Billing Snapshot refreshed.", "success");
      } else if (result.stale) {
        // The source data moved between preview and confirm, so nothing was
        // applied. Show the new outcome in place rather than closing: the user
        // confirms what is true now, never what they saw a minute ago.
        showStatusToast(
          "The source data changed since this preview, so nothing was applied. Review the updated result and confirm again.",
          "warning"
        );
        await loadRefreshPreview(snapshotId);
      } else {
        // A guard the preview could not have known about — e.g. tax was
        // calculated, or the snapshot was invoiced, in the meantime.
        setRefreshError(result.message || "The Billing Snapshot could not be refreshed.");
      }
    } catch (err) {
      if (err?.outcomeUnknown) {
        setRefreshOpen(false);
        showStatusToast(
          `${err.message} The refresh may still have been applied — check the snapshot before trying again.`,
          "warning"
        );
      } else {
        setRefreshError(err?.message || "The Billing Snapshot could not be refreshed.");
      }
    } finally {
      refreshBusyRef.current = false;
      setRefreshApplying(false);
      // Re-read from the backend either way, so the page reflects what was stored.
      loadSnapshots(config.billingConfigurationId);
    }
  };

  /* ── downstream navigation — unchanged routes ── */
  const navState = () => ({ config, acquisitionResults: detail });

  const handleNextAction = (action) => {
    const snapshotId = selectedSnapshot?.snapshotId || selectedSnapshot?.id;
    if (!snapshotId) {
      showStatusToast("This period has no snapshot yet.", "warning");
      return;
    }
    if (action.kind === "TAX") {
      navigate(`/account-receivable/tax-calculation/${snapshotId}`, { state: navState() });
    } else if (action.kind === "INVOICE") {
      navigate(`/account-receivable/invoice-generation/${snapshotId}`, {
        state: { from: "billing-data-acquisition", source: "billing-data-acquisition", snapshotId, projectId: config?.projectId || null, ...navState() },
      });
    } else if (action.kind === "VIEW_INVOICE") {
      navigate(`/account-receivable/invoices/${snapshotId}`, { state: navState() });
    }
  };

  /* ── render ── */
  if (loadingConfig) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <Loader />
      </div>
    );
  }

  if (!config) {
    return (
      <div className="mx-auto w-full max-w-3xl py-12">
        <EmptyNote icon={AlertTriangle} title="Billing configuration unavailable">
          {loadError || "This project has no active Time & Material billing configuration."}
        </EmptyNote>
      </div>
    );
  }

  const currency = config.currency || "USD";
  const freqLabel = schedule.frequency?.label || "—";
  const nextAction = nextActionOf(selectedStatus);

  return (
    <div className="mx-auto w-full max-w-7xl space-y-5">
      {/* The route param is a configuration id, so it is never a useful title —
          the numeric projectId from the configuration is the fallback instead. */}
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div className="flex min-w-0 items-start gap-3">
          <BackIconButton
            onClick={() => navigate("/account-receivable/billing-data-acquisition/workspace")}
            label="Back to Billing Data Acquisition"
            className="mt-1 shrink-0"
          />
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Billing Data Acquisition</p>
            <h1 className="truncate text-2xl font-bold tracking-tight text-slate-900 md:text-3xl">
              {config.projectName || (config.projectId ? `Project ${config.projectId}` : "Billing Configuration")}
            </h1>
            <p className="mt-1 flex flex-wrap items-center gap-x-2 text-sm text-slate-500">
              {config.projectCode && <span className="font-mono text-slate-600">{config.projectCode}</span>}
              {config.projectCode && <span className="text-slate-300">•</span>}
              <span>{config.client || "—"}</span>
            </p>
          </div>
        </div>
        {loadingSnapshots && (
          <span className="inline-flex items-center gap-1.5 text-xs text-slate-500">
            <Loader2 className="h-3.5 w-3.5 animate-spin" /> Syncing periods…
          </span>
        )}
      </div>

      {/* Configuration overview — the schedule this whole page is built from */}
      <section className="rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="grid grid-cols-1 gap-5 p-4 sm:p-5 xl:grid-cols-[1fr_auto] xl:items-center">
          <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
            <Fact icon={Timer} label="Frequency">{freqLabel}</Fact>
            <Fact icon={CalendarRange} label="Project Duration">
              {formatBillingPeriod(config.projectStartDate || config.effectiveFrom, config.projectEndDate || config.effectiveTo)}
            </Fact>
            <Fact icon={Tags} label="Billing Type">{config.billingType || "Time & Material"}</Fact>
            <Fact icon={Coins} label="Currency">{currency}</Fact>
          </div>

          <dl className="grid grid-cols-2 gap-2 sm:grid-cols-5">
            <Metric label="Periods" value={summary.total} hint="Total periods across the project duration" />
            <Metric label="Billable" value={summary.billable} hint="Periods that have started" />
            <Metric label="Acquired" value={summary.acquired} />
            <Metric label="Invoiced" value={summary.invoiced} />
            <div className="col-span-2 min-w-0 rounded-lg border border-[#0A0082]/15 bg-[#0A0082]/[0.04] px-3 py-2.5 sm:col-span-1">
              <dt className="truncate text-[11px] font-medium uppercase tracking-wide text-[#0A0082]/70" title="Total of all acquired snapshots">
                Acquired Value
              </dt>
              <dd className="mt-0.5 truncate text-base font-bold tabular-nums text-[#0A0082]">{formatCurrency(summary.value, currency)}</dd>
            </div>
          </dl>
        </div>

        {schedule.periods.length > 0 && (
          <div className="border-t border-slate-100 px-4 py-4 sm:px-5">
            <div className="mb-2.5 flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-xs font-semibold text-slate-700">Billing Schedule</h2>
              <p className="text-[11px] text-slate-500">
                <span className="font-semibold tabular-nums text-slate-800">{summary.billableAcquired}</span> of{" "}
                <span className="font-semibold tabular-nums text-slate-800">{summary.billable}</span> billable period
                {summary.billable === 1 ? "" : "s"} acquired
                {summary.pending > 0 && (
                  <>
                    {" · "}
                    <span className="font-semibold text-[#0A0082]">{summary.pending} waiting</span>
                  </>
                )}
              </p>
            </div>
            <ScheduleStrip periods={periods} selectedKey={selectedKey} onSelect={setSelectedKey} />
          </div>
        )}

        <div className="space-y-2 px-4 pb-4 empty:hidden sm:px-5">
          {schedule.reason === "NO_START_DATE" && (
            <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs font-medium text-amber-800">
              This project has no start date, so its billing schedule cannot be generated.
            </p>
          )}
          {schedule.reason === "NO_SCHEDULE" && (
            <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs font-medium text-amber-800">
              This configuration bills on demand, so it has no repeating period schedule.
            </p>
          )}
          {!config.projectEndDate && !config.effectiveTo && schedule.periods.length > 0 && (
            <p className="text-[11px] text-slate-500">No project end date is set — the schedule is shown up to the generated limit.</p>
          )}
          {loadError && (
            <p className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs font-medium text-red-800" role="alert">
              {loadError}
            </p>
          )}
          {unmatched.length > 0 && (
            <p className="rounded-lg border border-dashed border-slate-300 bg-slate-50 p-3 text-[11px] text-slate-600">
              {unmatched.length} existing snapshot{unmatched.length === 1 ? "" : "s"} cover a date range that is not one of this
              schedule's periods (acquired before the current frequency, or with manually entered dates). They are not shown against
              a period here.
            </p>
          )}
        </div>
      </section>

      {/* Schedule + detail */}
      {schedule.periods.length === 0 ? (
        <EmptyNote icon={CalendarRange} title="No billing periods to show">
          A period schedule needs a project start date and a repeating billing frequency.
        </EmptyNote>
      ) : (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <aside className="lg:col-span-4 lg:sticky lg:top-4 lg:self-start">
            <PeriodRail
              periods={periods}
              selectedKey={selectedKey}
              onSelect={setSelectedKey}
              currency={currency}
              filter={railFilter}
              onFilterChange={setRailFilter}
            />
          </aside>

          <section className="min-w-0 lg:col-span-8">
            {!selected ? (
              <EmptyNote title="Select a billing period">Pick a period on the left to see or acquire its timesheets.</EmptyNote>
            ) : (
              <div className="space-y-4">
                {/* Period header */}
                <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                        Period {selected.index} of {summary.total}
                        {periodDays(selected.startDate, selected.endDate) && (
                          <span className="normal-case tracking-normal"> · {periodDays(selected.startDate, selected.endDate)} days</span>
                        )}
                      </p>
                      <h2 className="mt-0.5 text-lg font-bold tabular-nums text-slate-900">
                        {formatBillingPeriod(selected.startDate, selected.endDate)}
                      </h2>
                      <div className="mt-2 flex flex-wrap items-center gap-1.5">
                        <StatusPill status={selectedStatus} />
                        {selected.state === PERIOD_STATE.OPEN && <Chip tone="sky">Current period</Chip>}
                        {selected.state === PERIOD_STATE.FUTURE && <Chip>Starts {formatDisplayDate(selected.startDate)}</Chip>}
                        {selected.isPartial && <Chip tone="amber">Partial period</Chip>}
                        {selectedSnapshot?.snapshotNumber && (
                          <Chip tone="indigo">
                            <span className="font-mono">{selectedSnapshot.snapshotNumber}</span>
                          </Chip>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {selectedSnapshot && (
                        <Button variant="outline" size="small" className="text-xs font-semibold" onClick={() => setPreviewOpen(true)}>
                          <Eye className="h-3.5 w-3.5" />
                          Preview
                        </Button>
                      )}
                      {/* Late timesheet top-up: a period that has already been acquired
                          can be acquired again, which pulls only the records submitted
                          since and files them as a new batch. Offered for any started
                          period that has at least one batch — the backend decides
                          whether there is anything new to take. */}
                      {/* Still untaxed and uninvoiced: new records can be folded into
                          this batch instead of starting a second one. Shown before
                          "Acquire again" because it is the cheaper correction — one
                          invoice rather than two. */}
                      {canRefreshSnapshot && (
                        <Button
                          variant="outline"
                          size="small"
                          className="text-xs font-semibold"
                          onClick={handleOpenRefresh}
                          disabled={refreshLoading || refreshApplying || acquiringKey === selected.key}
                          title="Re-read TMS and XMS and show what has changed before anything is applied to this snapshot"
                        >
                          {refreshLoading ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <RefreshCw className="h-3.5 w-3.5" />
                          )}
                          {refreshLoading ? "Checking..." : "Check for new data"}
                        </Button>
                      )}
                      {selectedSnapshot && selected.state !== PERIOD_STATE.FUTURE && (
                        <Button
                          variant="outline"
                          size="small"
                          className="text-xs font-semibold"
                          onClick={() => handleAcquire(selected, { topUp: true })}
                          disabled={acquiringKey === selected.key}
                          title="Pull any timesheets or expenses approved since this period was last acquired"
                        >
                          {acquiringKey === selected.key ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <RefreshCw className="h-3.5 w-3.5" />
                          )}
                          {acquiringKey === selected.key ? "Checking TMS..." : "Acquire again"}
                        </Button>
                      )}
                      {nextAction && (
                        <Button variant="primary" size="small" className="text-xs font-semibold" onClick={() => handleNextAction(nextAction)}>
                          <nextAction.Icon className="h-3.5 w-3.5" />
                          {nextAction.label}
                        </Button>
                      )}
                      {!selectedSnapshot && (
                        <Button
                          variant="primary"
                          size="small"
                          className="text-xs font-semibold"
                          onClick={() => handleAcquire(selected)}
                          disabled={acquiringKey === selected.key}
                        >
                          {acquiringKey === selected.key ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Download className="h-3.5 w-3.5" />
                          )}
                          {acquiringKey === selected.key ? "Acquiring..." : "Acquire from TMS"}
                        </Button>
                      )}
                    </div>
                  </div>
                  <div className="mt-4 border-t border-slate-100 pt-4">
                    <PeriodProgress status={selectedStatus} />
                  </div>
                </div>

                {/* Batches — only once a period has more than one. Each batch is its
                    own snapshot and bills as its own invoice, so they are selected
                    rather than merged. */}
                {batches.length > 1 && (
                  <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
                    <div className="flex items-center gap-2">
                      <Layers3 className="h-4 w-4 text-slate-500" />
                      <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                        Batches ({batches.length})
                      </h3>
                      <span className="text-[11px] text-slate-400">
                        Later batches hold records approved after the period was first acquired.
                      </span>
                    </div>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {batches.map((batch, index) => {
                        const batchId = String(batch.snapshotId || batch.id || index);
                        const isActive = String(selectedSnapshot?.snapshotId || selectedSnapshot?.id) === batchId;
                        const batchStatus = periodStatusOf({ ...selected, snapshots: [batch] });
                        return (
                          <button
                            key={batchId}
                            type="button"
                            onClick={() => setSelectedBatchId(batchId)}
                            aria-pressed={isActive}
                            className={`rounded-lg border px-3 py-2 text-left transition-colors ${
                              isActive
                                ? "border-[#0A0082]/30 bg-[#0A0082]/[0.04] ring-1 ring-[#0A0082]/20"
                                : "border-slate-200 bg-white hover:bg-slate-50"
                            }`}
                          >
                            <span className="block text-[11px] font-semibold text-slate-500">
                              Batch {index + 1}
                              {index === 0 ? " · original" : " · top-up"}
                            </span>
                            <span className="mt-0.5 block font-mono text-[11px] text-slate-700">
                              {batch.snapshotNumber || batchId.slice(0, 8)}
                            </span>
                            <span className="mt-1 flex items-center gap-2">
                              <StatusPill status={batchStatus} />
                              <span className="text-[11px] font-semibold tabular-nums text-slate-600">
                                {formatCurrency(batch.totalAmount || 0, currency)}
                              </span>
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Body */}
                {!selectedSnapshot ? (
                  <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
                    <EmptyNote
                      icon={selected.state === PERIOD_STATE.FUTURE ? Clock : Download}
                      title={selected.state === PERIOD_STATE.FUTURE ? "This period has not started yet" : "No timesheets acquired for this period"}
                    >
                      {selected.state === PERIOD_STATE.FUTURE ? (
                        <>
                          It runs from {formatDisplayDate(selected.startDate)} to {formatDisplayDate(selected.endDate)}. You can still
                          acquire it, but TMS is unlikely to hold timesheets for a period that has not begun.
                        </>
                      ) : (
                        <>
                          Acquiring pulls every approved timesheet dated between {formatDisplayDate(selected.startDate)} and{" "}
                          {formatDisplayDate(selected.endDate)} from TMS and creates a billing snapshot for this period.
                        </>
                      )}
                    </EmptyNote>
                    {selected.state !== PERIOD_STATE.FUTURE && (
                      <ul className="mx-auto mt-4 grid max-w-2xl grid-cols-1 gap-2 text-xs text-slate-600 sm:grid-cols-3">
                        {[
                          ["Approved only", "Only timesheets approved in TMS are pulled."],
                          ["Never double-billed", "Each timesheet is claimed once; late ones go into a new batch."],
                          ["Review before tax", "Preview totals before calculating tax."],
                        ].map(([t, d]) => (
                          <li key={t} className="rounded-lg border border-slate-200 bg-white p-3">
                            <p className="flex items-center gap-1.5 font-semibold text-slate-800">
                              <CheckCircle2 className="h-3.5 w-3.5 text-[#0A0082]" /> {t}
                            </p>
                            <p className="mt-1 text-[11px] text-slate-500">{d}</p>
                          </li>
                        ))}
                      </ul>
                    )}

                    {/* A period with no snapshot of its own can still be fully billed — by another
                        configuration of the same project. That is worth seeing here, not only in a toast. */}
                    {claimed.rows.length > 0 && (
                      <div className="mt-4">
                        <ClaimedTimesheetsTable
                          rows={claimed.rows}
                          snapshots={claimed.snapshots}
                          currency={claimed.currency || currency}
                          periodLabel={formatBillingPeriod(selected.startDate, selected.endDate)}
                          periodStart={selected.startDate}
                          periodEnd={selected.endDate}
                        />
                      </div>
                    )}
                  </div>
                ) : loadingDetail || !detail ? (
                  <div className="flex items-center justify-center rounded-xl border border-slate-200 bg-white p-10 shadow-sm">
                    <Loader />
                  </div>
                ) : (
                  (() => {
                    /* The three readings of this period. Expenses and claimed days appear only when
                       there are any, and the claimed tab can be the one on screen when an acquire
                       attempt found nothing new — so an empty tab is never selectable. */
                    const tabs = [
                      { key: "TIMESHEETS", label: "Timesheets", Icon: Table2, count: detail.laborRecords?.length ?? 0 },
                      ...(detail.expenseRecords?.length > 0
                        ? [{ key: "EXPENSES", label: "Expenses", Icon: Wallet, count: detail.expenseRecords.length }]
                        : []),
                      ...(claimed.rows.length > 0
                        ? [{ key: "CLAIMED", label: "Already claimed", Icon: Lock, count: claimed.rows.length }]
                        : []),
                    ];
                    const current = tabs.some((t) => t.key === activeTab) ? activeTab : "TIMESHEETS";

                    return (
                      <>
                        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
                          <Metric label="Timesheets" value={num(detail.laborRecords?.length, 0)} />
                          <Metric label="Billable Hours" value={num(detail.readiness?.approvedHours ?? detail.laborRecords?.reduce((s, r) => s + Number(r.hours || 0), 0))} />
                          <Metric label="Labour" value={formatCurrency(detail.laborAmount || 0, currency)} />
                          <Metric label="Expenses" value={formatCurrency(detail.expenseAmount || 0, currency)} />
                          <Metric label="Total" value={formatCurrency(detail.totalAmount || 0, currency)} />
                        </dl>

                        <div>
                          <TabBar tabs={tabs} active={current} onSelect={setActiveTab} />
                          <div
                            role="tabpanel"
                            id={`period-panel-${current}`}
                            aria-labelledby={`period-tab-${current}`}
                            className="pt-4"
                          >
                            {current === "TIMESHEETS" && (
                              <SnapshotTimesheetTable records={detail.laborRecords} currency={currency} />
                            )}

                            {current === "EXPENSES" && (
                              <div className="rounded-xl border border-slate-200 bg-white shadow-sm">
                                <div className="flex items-center gap-2 border-b border-slate-100 px-4 py-3">
                                  <Wallet className="h-4 w-4 text-slate-500" />
                                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                                    Expenses ({detail.expenseRecords.length})
                                  </h3>
                                </div>
                                <ExpenseTable records={detail.expenseRecords} currency={currency} />
                              </div>
                            )}

                            {current === "CLAIMED" && (
                              <ClaimedTimesheetsTable
                                rows={claimed.rows}
                                snapshots={claimed.snapshots}
                                currency={claimed.currency || currency}
                                periodLabel={formatBillingPeriod(selected.startDate, selected.endDate)}
                                periodStart={selected.startDate}
                                periodEnd={selected.endDate}
                              />
                            )}
                          </div>
                        </div>
                      </>
                    );
                  })()
                )}
              </div>
            )}
          </section>
        </div>
      )}

      {/* Preview — pre-tax summary of the selected snapshot */}
      <Modal
        isOpen={previewOpen}
        onClose={() => setPreviewOpen(false)}
        title="Billing Preview"
        subtitle={selected ? formatBillingPeriod(selected.startDate, selected.endDate) : ""}
        size="2xl"
        footer={
          <div className="flex justify-end gap-3">
            <Button variant="outline" onClick={() => setPreviewOpen(false)}>
              Close
            </Button>
            {nextAction && (
              <Button
                variant="primary"
                onClick={() => {
                  setPreviewOpen(false);
                  handleNextAction(nextAction);
                }}
              >
                <nextAction.Icon className="h-4 w-4" />
                {nextAction.label}
              </Button>
            )}
          </div>
        }
      >
        {detail ? (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3">
              <div>
                <p className="text-[11px] font-medium uppercase tracking-wide text-slate-400">Snapshot</p>
                <p className="font-mono text-sm font-semibold text-slate-900">{detail.snapshotNumber || "—"}</p>
              </div>
              <div className="text-right">
                <p className="text-[11px] font-medium uppercase tracking-wide text-slate-400">Status</p>
                <p className="text-sm font-semibold text-slate-900">{detail.status || "—"}</p>
              </div>
            </div>

            <dl className="space-y-2 text-sm">
              <div className="flex justify-between">
                <dt className="text-slate-600">
                  Labour ({detail.laborRecords?.length || 0} timesheet{detail.laborRecords?.length === 1 ? "" : "s"})
                </dt>
                <dd className="font-semibold tabular-nums text-slate-900">{formatCurrency(detail.laborAmount || 0, currency)}</dd>
              </div>
              {detail.expenseRecords?.length > 0 && (
                <div className="flex justify-between">
                  <dt className="text-slate-600">Expenses ({detail.expenseRecords.length})</dt>
                  <dd className="font-semibold tabular-nums text-slate-900">{formatCurrency(detail.expenseAmount || 0, currency)}</dd>
                </div>
              )}
              <div className="flex justify-between border-t border-slate-200 pt-2">
                <dt className="font-semibold text-slate-700">Subtotal (before tax)</dt>
                <dd className="text-base font-bold tabular-nums text-slate-900">{formatCurrency(detail.totalAmount || 0, currency)}</dd>
              </div>
            </dl>

            <p className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-[11px] text-slate-500">
              Tax is not included. It is calculated in the next step, where this snapshot is priced and the invoice is produced.
            </p>
          </div>
        ) : (
          <p className="text-sm text-slate-500">No snapshot to preview.</p>
        )}
      </Modal>

      {/* Confirm-and-refresh — what re-reading the source systems would change.
          Nothing here has been applied; the Confirm button is what applies it. */}
      <Modal
        isOpen={refreshOpen}
        onClose={() => {
          if (refreshApplying) return; // never close mid-write
          setRefreshOpen(false);
          setRefreshPreview(null);
          setRefreshError(null);
        }}
        title="Check for new data"
        subtitle={selected ? formatBillingPeriod(selected.startDate, selected.endDate) : ""}
        size="2xl"
        footer={
          <div className="flex justify-end gap-3">
            <Button
              variant="outline"
              onClick={() => {
                setRefreshOpen(false);
                setRefreshPreview(null);
                setRefreshError(null);
              }}
              disabled={refreshApplying}
            >
              {refreshPreview?.changed ? "Cancel" : "Close"}
            </Button>
            {refreshPreview?.refreshAllowed && refreshPreview?.changed && (
              <Button variant="primary" onClick={handleConfirmRefresh} disabled={refreshApplying || refreshLoading}>
                {refreshApplying ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
                {refreshApplying ? "Applying..." : "Confirm and update"}
              </Button>
            )}
          </div>
        }
      >
        {refreshLoading ? (
          <div className="flex items-center justify-center py-10">
            <Loader />
          </div>
        ) : refreshError ? (
          <p className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm font-medium text-red-800" role="alert">
            {refreshError}
          </p>
        ) : !refreshPreview ? (
          <p className="text-sm text-slate-500">Nothing to show.</p>
        ) : !refreshPreview.refreshAllowed ? (
          /* Past READY_FOR_TAX or already invoiced: correcting in place would
             invalidate a calculated tax or an invoice the client already has. */
          <div className="space-y-3">
            <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm font-medium text-amber-900">
              {refreshPreview.blockingReason || "This Billing Snapshot can no longer be refreshed."}
            </p>
            <p className="text-xs text-slate-500">
              Use <span className="font-semibold">Acquire again</span> instead — it files anything newly approved as a
              separate batch, which bills as its own invoice and leaves this one untouched.
            </p>
          </div>
        ) : !refreshPreview.changed ? (
          <div className="flex items-start gap-3 rounded-lg border border-emerald-200 bg-emerald-50 p-4">
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
            <div>
              <p className="text-sm font-semibold text-emerald-900">Already up to date</p>
              <p className="mt-0.5 text-xs text-emerald-800">
                TMS and XMS hold exactly what this snapshot already contains. Nothing was changed.
              </p>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3">
              <div>
                <p className="text-[11px] font-medium uppercase tracking-wide text-slate-400">Snapshot</p>
                <p className="font-mono text-sm font-semibold text-slate-900">
                  {refreshPreview.snapshotNumber || "—"}
                </p>
              </div>
              <div className="text-right">
                <p className="text-[11px] font-medium uppercase tracking-wide text-slate-400">Status</p>
                <p className="text-sm font-semibold text-slate-900">{refreshPreview.status || "—"}</p>
              </div>
            </div>

            <dl className="grid grid-cols-3 gap-3">
              <Metric label="Lines added" value={refreshPreview.addedLineCount} />
              <Metric label="Lines re-priced" value={refreshPreview.repricedLineCount} />
              <Metric label="Lines removed" value={refreshPreview.removedLineCount} />
            </dl>

            <div className="rounded-lg border border-slate-200 bg-white p-3">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Amount</p>
              <div className="mt-2 flex items-center justify-between gap-3 text-sm">
                <span className="tabular-nums text-slate-500 line-through">
                  {formatCurrency(refreshPreview.currentTotalAmount || 0, currency)}
                </span>
                <ArrowRight className="h-4 w-4 shrink-0 text-slate-400" />
                <span className="text-base font-bold tabular-nums text-slate-900">
                  {formatCurrency(refreshPreview.revisedTotalAmount || 0, currency)}
                </span>
              </div>
            </div>

            {refreshPreview.changes.length > 0 && (
              <div className="rounded-lg border border-slate-200 bg-white">
                <p className="border-b border-slate-200 px-3 py-2 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  What changes
                </p>
                <ul className="max-h-56 overflow-y-auto px-3 py-2 text-xs text-slate-700">
                  {refreshPreview.changes.map((change, index) => (
                    <li key={index} className="border-b border-slate-100 py-1.5 last:border-0">
                      {change}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <p className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-[11px] text-slate-500">
              Nothing has been changed yet. Confirming replaces this snapshot's lines and totals in place — it keeps its
              number and stays ready for tax, so tax calculation and invoicing run as usual afterwards.
            </p>
          </div>
        )}
      </Modal>
    </div>
  );
}

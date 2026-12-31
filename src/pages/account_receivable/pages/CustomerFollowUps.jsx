import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Eye, Pencil, Play, CheckCircle2, XCircle, ListTodo, CalendarClock, AlarmClock, CalendarRange, Ban, Plus } from "lucide-react";

import Pagination from "../../../components/Pagination/pagination";
import Button from "../../../components/Button/Button";
import { showStatusToast } from "../../../components/toastfy/toast";
import ARTable from "../components/common/ARTable";
import ARClearFiltersButton from "../components/common/ARClearFiltersButton";
import { ConsoleHeader, StatTileGrid, RegisterCard } from "../components/receivables/ConsoleUI";
import { ErrorBanner } from "../components/inbox/InboxUI";
import { ReasonDialog } from "../components/payments/PaymentUI";
import useInboxRoles from "../components/inbox/useInboxRoles";
import { TdsReviewTasks } from "../components/tax/TdsAcceptanceReview";
import {
  CollectionsTabs,
  FilterSelect,
  FilterStatTile,
  FollowUpPill,
  FOLLOW_UP_PATHS,
  PROMISE_PATHS,
  shortRef,
  useCollectionsRoles,
  useCustomerOptions,
} from "../components/collections/PromiseUI";
import { formatDisplayDate } from "../utils/format";
import { getErrorMessage } from "../services/incomingEmailService";
import {
  cancelCustomerFollowUp,
  completeCustomerFollowUp,
  followUpLabel,
  getCustomerFollowUpSummary,
  isOpenFollowUp,
  listCustomerFollowUps,
  startCustomerFollowUp,
  FOLLOW_UP_DUE,
  FOLLOW_UP_REASON_MAX,
  FOLLOW_UP_SORTS,
  FOLLOW_UP_STATUS,
  OUTCOME_MAX,
} from "../services/customerFollowUpService";

const PAGE_SIZE = 20;
const FILTER_KEYS = [
  "status",
  "due",
  "customerId",
  "invoiceId",
  "paymentPromiseId",
  "assignedTo",
  "scheduledFrom",
  "scheduledTo",
  "sortBy",
  "sortDirection",
  "page",
];

const HEADERS = ["Follow-up Reference", "Customer", "Invoice Number", "Related Promise", "Subject", "Channel", "Scheduled Date", "Assigned To", "Follow-up Status", "Due", "Actions"];
const COLUMNS = ["ref", "customer", "invoice", "promise", "subject", "channel", "scheduled", "assignee", "status", "dueClass", "actions"];

export default function CustomerFollowUps() {
  const navigate = useNavigate();
  const roles = useCollectionsRoles();
  const { isFinance } = useInboxRoles();
  const customers = useCustomerOptions();
  const [searchParams, setSearchParams] = useSearchParams();

  const filters = useMemo(() => Object.fromEntries(FILTER_KEYS.map((k) => [k, searchParams.get(k) || ""])), [searchParams]);
  const page = Math.max(1, Number(filters.page) || 1);
  const setFilters = useCallback(
    (patch, { resetPage = true } = {}) => {
      const next = { ...filters, ...patch };
      if (resetPage && !("page" in patch)) next.page = "";
      setSearchParams(Object.fromEntries(Object.entries(next).filter(([, v]) => v !== "" && v != null)), { replace: true });
    },
    [filters, setSearchParams]
  );

  const [summary, setSummary] = useState({ data: null, loading: true, error: null });
  const [list, setList] = useState({ rows: [], totalPages: 0, totalElements: 0, loading: true, error: null });
  const [refreshKey, setRefreshKey] = useState(0);
  const [dialog, setDialog] = useState(null); // { kind: "complete" | "cancel", row }
  const [startingId, setStartingId] = useState(null);
  const summaryReq = useRef(0);
  const listReq = useRef(0);

  const dateError =
    filters.scheduledFrom && filters.scheduledTo && filters.scheduledFrom > filters.scheduledTo ? "“Scheduled from” must be on or before “Scheduled to”." : null;

  useEffect(() => {
    const req = ++summaryReq.current;
    setSummary((s) => ({ ...s, loading: true, error: null }));
    getCustomerFollowUpSummary({ customerId: filters.customerId || undefined, assignedTo: filters.assignedTo || undefined })
      .then((data) => req === summaryReq.current && setSummary({ data, loading: false, error: null }))
      .catch((err) => req === summaryReq.current && setSummary({ data: null, loading: false, error: getErrorMessage(err, "The follow-up summary could not be loaded.") }));
  }, [filters.customerId, filters.assignedTo, refreshKey]);

  useEffect(() => {
    if (dateError) return;
    const req = ++listReq.current;
    setList((s) => ({ ...s, loading: true, error: null }));
    listCustomerFollowUps({
      status: filters.status || undefined,
      due: filters.due || undefined,
      customerId: filters.customerId || undefined,
      invoiceId: filters.invoiceId || undefined,
      paymentPromiseId: filters.paymentPromiseId || undefined,
      assignedTo: filters.assignedTo || undefined,
      scheduledFrom: filters.scheduledFrom || undefined,
      scheduledTo: filters.scheduledTo || undefined,
      sortBy: filters.sortBy || undefined,
      sortDirection: filters.sortDirection || undefined,
      page: page - 1,
      size: PAGE_SIZE,
    })
      .then((p) => req === listReq.current && setList({ rows: p.content, totalPages: p.totalPages, totalElements: p.totalElements, loading: false, error: null }))
      .catch((err) => req === listReq.current && setList({ rows: [], totalPages: 0, totalElements: 0, loading: false, error: getErrorMessage(err, "Follow-ups could not be loaded.") }));
  }, [
    filters.status,
    filters.due,
    filters.customerId,
    filters.invoiceId,
    filters.paymentPromiseId,
    filters.assignedTo,
    filters.scheduledFrom,
    filters.scheduledTo,
    filters.sortBy,
    filters.sortDirection,
    page,
    refreshKey,
    dateError,
  ]);

  const refresh = () => setRefreshKey((k) => k + 1);

  const start = async (row) => {
    if (startingId) return;
    setStartingId(row.followUpId);
    try {
      await startCustomerFollowUp(row.followUpId);
      showStatusToast("Follow-up started.", "success");
      refresh();
    } catch (err) {
      showStatusToast(getErrorMessage(err, "The follow-up could not be started."), "error");
    } finally {
      setStartingId(null);
    }
  };

  const assigneeOptions = useMemo(() => {
    const map = new Map();
    if (roles.userId != null) map.set(String(roles.userId), `Me${roles.displayName ? ` (${roles.displayName})` : ""}`);
    list.rows.forEach((r) => {
      if (r.assignedToUserId != null && !map.has(String(r.assignedToUserId))) map.set(String(r.assignedToUserId), r.assignedToName || `User ${r.assignedToUserId}`);
    });
    if (filters.assignedTo && !map.has(filters.assignedTo)) map.set(filters.assignedTo, `User ${filters.assignedTo}`);
    return [{ value: "", label: "All assignees" }, ...[...map.entries()].map(([value, label]) => ({ value, label }))];
  }, [list.rows, roles.userId, roles.displayName, filters.assignedTo]);

  const customerOptions = useMemo(
    () => [{ value: "", label: customers.loading ? "Loading customers…" : "All customers" }, ...customers.options.map((c) => ({ value: String(c.clientId), label: c.clientName }))],
    [customers]
  );

  const s = summary.data;
  const tileValue = (n) => (summary.loading ? "…" : summary.error ? "—" : n);
  const dueTile = (due) => ({
    onClick: () => setFilters({ due: filters.due === due ? "" : due, status: "" }),
    active: filters.due === due,
  });
  const statusTile = (status) => ({
    onClick: () => setFilters({ status: filters.status === status ? "" : status, due: "" }),
    active: filters.status === status,
  });

  const hasFilters = FILTER_KEYS.some((k) => k !== "page" && filters[k]);

  const tableRows = list.rows.map((r) => {
    const open = isOpenFollowUp(r.status);
    return {
      onRowClick: () => navigate(FOLLOW_UP_PATHS.detail(r.followUpId)),
      ref: (
        <span className="font-mono text-xs font-semibold text-slate-800" title={r.followUpId}>
          {shortRef(r.followUpId)}
        </span>
      ),
      customer: r.customerName || "—",
      invoice: <span className="font-mono text-slate-800">{r.invoiceNumber || "—"}</span>,
      promise: r.paymentPromiseId ? (
        <button
          type="button"
          className="font-mono text-xs text-blue-700 hover:underline"
          onClick={(e) => {
            e.stopPropagation();
            navigate(PROMISE_PATHS.detail(r.paymentPromiseId));
          }}
        >
          {shortRef(r.paymentPromiseId)}
        </button>
      ) : (
        <span className="text-slate-400">—</span>
      ),
      subject: (
        <p className="max-w-[220px] truncate" title={r.subject || ""}>
          {r.subject || "—"}
        </p>
      ),
      channel: followUpLabel(r.communicationChannel),
      scheduled: <span className="whitespace-nowrap">{formatDisplayDate(r.scheduledDate)}</span>,
      assignee: r.assignedToName || <span className="text-slate-400">—</span>,
      status: <FollowUpPill value={r.status} />,
      dueClass: r.due ? <FollowUpPill value={r.due} /> : <span className="text-slate-400">—</span>,
      actions: (
        <div className="flex items-center justify-center gap-1" onClick={(e) => e.stopPropagation()}>
          <Button variant="ghost" size="icon" title="View" aria-label={`View follow-up ${shortRef(r.followUpId)}`} onClick={() => navigate(FOLLOW_UP_PATHS.detail(r.followUpId))}>
            <Eye className="h-4 w-4" />
          </Button>
          {roles.canManage && open && (
            <>
              <Button variant="ghost" size="icon" title="Edit / Reschedule" aria-label={`Edit follow-up ${shortRef(r.followUpId)}`} onClick={() => navigate(FOLLOW_UP_PATHS.edit(r.followUpId))}>
                <Pencil className="h-4 w-4" />
              </Button>
              {r.status === FOLLOW_UP_STATUS.PENDING && (
                <Button
                  variant="ghost"
                  size="icon"
                  title="Start follow-up"
                  aria-label={`Start follow-up ${shortRef(r.followUpId)}`}
                  disabled={Boolean(startingId)}
                  onClick={() => start(r)}
                >
                  <Play className="h-4 w-4 text-amber-600" />
                </Button>
              )}
              <Button variant="ghost" size="icon" title="Complete" aria-label={`Complete follow-up ${shortRef(r.followUpId)}`} onClick={() => setDialog({ kind: "complete", row: r })}>
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              </Button>
              <Button variant="ghost" size="icon" title="Cancel" aria-label={`Cancel follow-up ${shortRef(r.followUpId)}`} onClick={() => setDialog({ kind: "cancel", row: r })}>
                <XCircle className="h-4 w-4 text-red-600" />
              </Button>
            </>
          )}
        </div>
      ),
    };
  });

  return (
    <div className="space-y-5">
      <ConsoleHeader
        eyebrow="Outstanding Receivables"
        tagline="Customer commitments"
        title="Customer Follow-ups"
        subtitle="Scheduled customer communications. Follow-ups are activities, not payments — completing one never changes a balance."
        actions={
          roles.canManage && (
            <Button onClick={() => navigate(FOLLOW_UP_PATHS.create)}>
              <Plus className="h-4 w-4" /> New Follow-up
            </Button>
          )
        }
      />
      <CollectionsTabs />

      {summary.error && <ErrorBanner message={summary.error} onRetry={refresh} />}

      <StatTileGrid columns={6}>
        <FilterStatTile label="Open Follow-ups" value={tileValue(s?.open)} icon={ListTodo} hint="Pending + in progress" />
        <FilterStatTile label="Due Today" value={tileValue(s?.dueToday)} icon={CalendarClock} iconClass="bg-amber-50 text-amber-700" {...dueTile(FOLLOW_UP_DUE.DUE_TODAY)} />
        <FilterStatTile
          label="Overdue"
          value={tileValue(s?.overdue)}
          icon={AlarmClock}
          iconClass="bg-red-50 text-red-700"
          variant={(s?.overdue || 0) > 0 ? "danger" : "default"}
          {...dueTile(FOLLOW_UP_DUE.OVERDUE)}
        />
        <FilterStatTile label="Upcoming" value={tileValue(s?.upcoming)} icon={CalendarRange} {...dueTile(FOLLOW_UP_DUE.UPCOMING)} />
        <FilterStatTile label="Completed" value={tileValue(s?.completed)} icon={CheckCircle2} iconClass="bg-emerald-50 text-emerald-700" {...statusTile(FOLLOW_UP_STATUS.COMPLETED)} />
        <FilterStatTile label="Cancelled" value={tileValue(s?.cancelled)} icon={Ban} iconClass="bg-slate-100 text-slate-600" {...statusTile(FOLLOW_UP_STATUS.CANCELLED)} />
      </StatTileGrid>

      <RegisterCard
        title="Follow-ups"
        subtitle={
          list.loading
            ? "Loading…"
            : `${list.totalElements} follow-up${list.totalElements === 1 ? "" : "s"}${s?.asOfDate ? ` · due classification as of ${formatDisplayDate(s.asOfDate)}` : ""}`
        }
        stackedToolbar
        headerAction={hasFilters && <ARClearFiltersButton onClick={() => setSearchParams({}, { replace: true })} />}
        toolbar={
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4 2xl:grid-cols-8">
            <FilterSelect
              id="fu-status"
              label="Status"
              value={filters.status}
              onChange={(v) => setFilters({ status: v })}
              options={[{ value: "", label: "All statuses" }, ...Object.values(FOLLOW_UP_STATUS).map((v) => ({ value: v, label: followUpLabel(v) }))]}
              className="min-w-0"
            />
            <FilterSelect
              id="fu-due"
              label="Due"
              value={filters.due}
              onChange={(v) => setFilters({ due: v })}
              options={[{ value: "", label: "Any due date" }, ...Object.values(FOLLOW_UP_DUE).map((v) => ({ value: v, label: followUpLabel(v) }))]}
              className="min-w-0"
            />
            <FilterSelect id="fu-customer" label="Customer" value={filters.customerId} onChange={(v) => setFilters({ customerId: v })} options={customerOptions} className="min-w-0" />
            <FilterSelect id="fu-assignee" label="Assigned to" value={filters.assignedTo} onChange={(v) => setFilters({ assignedTo: v })} options={assigneeOptions} className="min-w-0" />
            <label className="flex h-10 min-w-0 items-center gap-2 rounded-lg border border-gray-300 bg-white pl-3 pr-2 text-xs text-slate-500 shadow-sm focus-within:border-blue-500 focus-within:ring-2 focus-within:ring-blue-500/20">
              <span className="shrink-0">From</span>
              <input type="date" aria-label="Scheduled from" value={filters.scheduledFrom} onChange={(e) => setFilters({ scheduledFrom: e.target.value })} className="min-w-0 flex-1 bg-transparent text-sm text-gray-700 outline-none" />
            </label>
            <label className="flex h-10 min-w-0 items-center gap-2 rounded-lg border border-gray-300 bg-white pl-3 pr-2 text-xs text-slate-500 shadow-sm focus-within:border-blue-500 focus-within:ring-2 focus-within:ring-blue-500/20">
              <span className="shrink-0">To</span>
              <input type="date" aria-label="Scheduled to" value={filters.scheduledTo} onChange={(e) => setFilters({ scheduledTo: e.target.value })} className="min-w-0 flex-1 bg-transparent text-sm text-gray-700 outline-none" />
            </label>
            <FilterSelect
              id="fu-sort"
              label="Sort by"
              value={filters.sortBy || "scheduledDate"}
              onChange={(v) => setFilters({ sortBy: v })}
              options={FOLLOW_UP_SORTS.map((o) => ({ value: o.value, label: `Sort: ${o.label}` }))}
              className="min-w-0"
            />
            <FilterSelect
              id="fu-direction"
              label="Sort direction"
              value={filters.sortDirection || "ASC"}
              onChange={(v) => setFilters({ sortDirection: v })}
              options={[
                { value: "ASC", label: "Ascending" },
                { value: "DESC", label: "Descending" },
              ]}
              className="min-w-0"
            />
          </div>
        }
        footer={
          <Pagination
            currentPage={page}
            totalPages={Math.max(1, list.totalPages)}
            onPrevious={() => setFilters({ page: String(Math.max(1, page - 1)) }, { resetPage: false })}
            onNext={() => setFilters({ page: String(Math.min(list.totalPages, page + 1)) }, { resetPage: false })}
          />
        }
      >
        {(filters.paymentPromiseId || filters.invoiceId) && (
          <p className="rounded-md border border-blue-200 bg-blue-50 px-3 py-2 text-xs text-blue-800">
            Showing follow-ups linked to {filters.paymentPromiseId ? `commitment ${shortRef(filters.paymentPromiseId)}` : `invoice ${shortRef(filters.invoiceId)}`}.
          </p>
        )}
        {dateError ? (
          <ErrorBanner message={dateError} />
        ) : list.error ? (
          <ErrorBanner message={list.error} onRetry={refresh} />
        ) : (
          <ARTable
            headers={HEADERS}
            columns={COLUMNS}
            rows={tableRows}
            loading={list.loading}
            bare
            emptyMessage={hasFilters ? "No follow-up matches the filters." : "No customer follow-ups have been scheduled."}
          />
        )}
      </RegisterCard>

      {/* Internal Finance tasks (FollowUpCategory TDS_ACCEPTANCE_REVIEW) — read from GET /api/v1/tds/follow-ups. */}
      {isFinance && <TdsReviewTasks customerId={filters.customerId} />}

      <ReasonDialog
        open={dialog?.kind === "complete"}
        title="Complete follow-up"
        message={dialog?.row ? `Record the outcome of “${dialog.row.subject || ""}”. Completing a follow-up does not record a payment.` : ""}
        fieldLabel="Outcome"
        maxLength={OUTCOME_MAX}
        confirmText="Complete"
        variant="success"
        onClose={() => setDialog(null)}
        onConfirm={async (outcome) => {
          try {
            await completeCustomerFollowUp(dialog.row.followUpId, outcome);
          } catch (err) {
            throw new Error(getErrorMessage(err, "The follow-up could not be completed."));
          }
          showStatusToast("Follow-up completed.", "success");
          setDialog(null);
          refresh();
        }}
      />
      <ReasonDialog
        open={dialog?.kind === "cancel"}
        title="Cancel follow-up"
        message="The follow-up is kept in the history as Cancelled and can no longer be changed."
        fieldLabel="Cancellation reason"
        maxLength={FOLLOW_UP_REASON_MAX}
        confirmText="Cancel Follow-up"
        onClose={() => setDialog(null)}
        onConfirm={async (reason) => {
          try {
            await cancelCustomerFollowUp(dialog.row.followUpId, reason);
          } catch (err) {
            throw new Error(getErrorMessage(err, "The follow-up could not be cancelled."));
          }
          showStatusToast("Follow-up cancelled.", "success");
          setDialog(null);
          refresh();
        }}
      />
    </div>
  );
}

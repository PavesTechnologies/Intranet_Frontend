import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Eye, Pencil, XCircle, Handshake, Clock, CircleDashed, CheckCircle2, AlarmClockCheck, AlertOctagon, Plus } from "lucide-react";

import Pagination from "../../../components/Pagination/pagination";
import Button from "../../../components/Button/Button";
import { showStatusToast } from "../../../components/toastfy/toast";
import ARTable from "../components/common/ARTable";
import ARClearFiltersButton from "../components/common/ARClearFiltersButton";
import { ConsoleHeader, StatTileGrid, RegisterCard, SectionCard } from "../components/receivables/ConsoleUI";
import { ErrorBanner } from "../components/inbox/InboxUI";
import { Money, ReasonDialog } from "../components/payments/PaymentUI";
import useVisibleDetails from "../components/inbox/useVisibleDetails";
import {
  CollectionsTabs,
  FilterSelect,
  FilterStatTile,
  PromiseStatusPill,
  PROMISE_PATHS,
  shortRef,
  useCollectionsRoles,
  useCustomerOptions,
} from "../components/collections/PromiseUI";
import { formatDisplayDate } from "../utils/format";
import { getErrorMessage } from "../services/incomingEmailService";
import {
  cancelPaymentPromise,
  getPaymentPromise,
  getPaymentPromiseSummary,
  listPaymentPromises,
  promiseLabel,
  EDITABLE_PROMISE_STATUSES,
  PROMISE_SORTS,
  PROMISE_STATUS,
  REASON_MAX,
} from "../services/paymentPromiseService";

const PAGE_SIZE = 20;
const FILTER_KEYS = ["status", "customerId", "assignedTo", "promisedFrom", "promisedTo", "sortBy", "sortDirection", "page"];

const HEADERS = [
  "Promise Reference",
  "Customer Name",
  "Invoice Number",
  "Invoice Outstanding",
  "Promised Amount",
  "Fulfilled Amount",
  "Remaining Committed",
  "Next Promised Date",
  "Assigned To",
  "Promise Status",
  "Actions",
];
const COLUMNS = ["ref", "customer", "invoice", "outstanding", "promised", "fulfilled", "remaining", "next", "assignee", "status", "actions"];

export default function PaymentPromises() {
  const navigate = useNavigate();
  const roles = useCollectionsRoles();
  const customers = useCustomerOptions();
  const [searchParams, setSearchParams] = useSearchParams();

  // Filters, sorting and page live in the URL, so Back from a detail page restores them.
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
  const [cancelTarget, setCancelTarget] = useState(null);
  const summaryReq = useRef(0);
  const listReq = useRef(0);

  const dateError =
    filters.promisedFrom && filters.promisedTo && filters.promisedFrom > filters.promisedTo ? "“Promised from” must be on or before “Promised to”." : null;

  useEffect(() => {
    const req = ++summaryReq.current;
    setSummary((s) => ({ ...s, loading: true, error: null }));
    getPaymentPromiseSummary({ customerId: filters.customerId || undefined, assignedTo: filters.assignedTo || undefined })
      .then((data) => req === summaryReq.current && setSummary({ data, loading: false, error: null }))
      .catch((err) => req === summaryReq.current && setSummary({ data: null, loading: false, error: getErrorMessage(err, "The commitment summary could not be loaded.") }));
  }, [filters.customerId, filters.assignedTo, refreshKey]);

  useEffect(() => {
    if (dateError) return;
    const req = ++listReq.current;
    setList((s) => ({ ...s, loading: true, error: null }));
    listPaymentPromises({
      status: filters.status || undefined,
      customerId: filters.customerId || undefined,
      assignedTo: filters.assignedTo || undefined,
      promisedFrom: filters.promisedFrom || undefined,
      promisedTo: filters.promisedTo || undefined,
      sortBy: filters.sortBy || undefined,
      sortDirection: filters.sortDirection || undefined,
      page: page - 1,
      size: PAGE_SIZE,
    })
      .then((p) => req === listReq.current && setList({ rows: p.content, totalPages: p.totalPages, totalElements: p.totalElements, loading: false, error: null }))
      .catch((err) => req === listReq.current && setList({ rows: [], totalPages: 0, totalElements: 0, loading: false, error: getErrorMessage(err, "Payment commitments could not be loaded.") }));
  }, [filters.status, filters.customerId, filters.assignedTo, filters.promisedFrom, filters.promisedTo, filters.sortBy, filters.sortDirection, page, refreshKey, dateError]);

  // The list row has no invoice balance; the detail of the rows on screen carries currentInvoiceOutstanding.
  const { details, invalidate } = useVisibleDetails(list.rows.map((r) => r.promiseId), getPaymentPromise);

  const refresh = () => {
    invalidate();
    setRefreshKey((k) => k + 1);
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
  const statusTile = (status) => ({
    onClick: () => setFilters({ status: filters.status === status ? "" : status }),
    active: filters.status === status,
  });

  const hasFilters = FILTER_KEYS.some((k) => k !== "page" && filters[k]);

  const tableRows = list.rows.map((r) => {
    const d = details[String(r.promiseId)];
    const editable = roles.canManage && r.state === "OPEN" && EDITABLE_PROMISE_STATUSES.includes(r.status);
    const cancellable = roles.canManage && r.state === "OPEN";
    return {
      onRowClick: () => navigate(PROMISE_PATHS.detail(r.promiseId)),
      ref: (
        <span className="font-mono text-xs font-semibold text-slate-800" title={r.promiseId}>
          {shortRef(r.promiseId)}
        </span>
      ),
      customer: r.customerName || "—",
      invoice: <span className="font-mono text-slate-800">{r.invoiceNumber || "—"}</span>,
      outstanding: d ? <Money amount={d.currentInvoiceOutstanding} currency={r.currency} /> : <span className="text-slate-400">…</span>,
      promised: <Money amount={r.promisedAmount} currency={r.currency} />,
      fulfilled: <Money amount={r.fulfilledAmount} currency={r.currency} />,
      remaining: <Money amount={r.remainingAmount} currency={r.currency} className="font-semibold" />,
      next: <span className="whitespace-nowrap">{r.nextPromisedDate ? formatDisplayDate(r.nextPromisedDate) : "—"}</span>,
      assignee: r.assignedToName || <span className="text-slate-400">—</span>,
      status: (
        <div className="flex flex-col items-center gap-1">
          <PromiseStatusPill value={r.status} />
          {r.missedInstallments > 0 && <span className="text-[10px] font-medium text-red-700">{r.missedInstallments} missed</span>}
        </div>
      ),
      actions: (
        <div className="flex items-center justify-center gap-1" onClick={(e) => e.stopPropagation()}>
          <Button variant="ghost" size="icon" title="View details" aria-label={`View commitment ${shortRef(r.promiseId)}`} onClick={() => navigate(PROMISE_PATHS.detail(r.promiseId))}>
            <Eye className="h-4 w-4" />
          </Button>
          {editable && (
            <Button variant="ghost" size="icon" title="Edit promise" aria-label={`Edit commitment ${shortRef(r.promiseId)}`} onClick={() => navigate(PROMISE_PATHS.edit(r.promiseId))}>
              <Pencil className="h-4 w-4" />
            </Button>
          )}
          {cancellable && (
            <Button variant="ghost" size="icon" title="Cancel promise" aria-label={`Cancel commitment ${shortRef(r.promiseId)}`} onClick={() => setCancelTarget(r)}>
              <XCircle className="h-4 w-4 text-red-600" />
            </Button>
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
        title="Promise-to-Pay"
        subtitle="Customer payment commitments against outstanding invoices. A commitment never changes a balance — fulfilment comes from posted payments."
        actions={
          roles.canManage && (
            <Button onClick={() => navigate(PROMISE_PATHS.create)}>
              <Plus className="h-4 w-4" /> Record Commitment
            </Button>
          )
        }
      />
      <CollectionsTabs />

      {summary.error && <ErrorBanner message={summary.error} onRetry={() => setRefreshKey((k) => k + 1)} />}

      <StatTileGrid columns={6}>
        <FilterStatTile label="Total Active Commitments" value={tileValue(s?.activeSchedules)} icon={Handshake} hint="Pending + partially fulfilled" />
        <FilterStatTile label="Pending" value={tileValue(s?.pending)} icon={Clock} {...statusTile(PROMISE_STATUS.PENDING)} />
        <FilterStatTile label="Partially Fulfilled" value={tileValue(s?.partiallyFulfilled)} icon={CircleDashed} iconClass="bg-amber-50 text-amber-700" {...statusTile(PROMISE_STATUS.PARTIALLY_FULFILLED)} />
        <FilterStatTile label="Fulfilled" value={tileValue(s?.fulfilled)} icon={CheckCircle2} iconClass="bg-emerald-50 text-emerald-700" {...statusTile(PROMISE_STATUS.FULFILLED)} />
        <FilterStatTile
          label="Fulfilled Late"
          value={tileValue(s?.fulfilledLate)}
          icon={AlarmClockCheck}
          iconClass="bg-orange-50 text-orange-700"
          hint="Paid after a missed date"
          {...statusTile(PROMISE_STATUS.FULFILLED_LATE)}
        />
        <FilterStatTile
          label="Broken Promises"
          value={tileValue(s?.brokenPromises)}
          icon={AlertOctagon}
          iconClass="bg-red-50 text-red-700"
          variant={(s?.brokenPromises || 0) > 0 ? "danger" : "default"}
          {...statusTile(PROMISE_STATUS.BROKEN_PROMISE)}
        />
      </StatTileGrid>

      <SectionCard title="Active Commitment Amounts" subtitle={`By currency, over open schedules${s?.asOfDate ? ` · as of ${formatDisplayDate(s.asOfDate)}` : ""}. Currencies are never combined.`}>
        {summary.loading ? (
          <p className="text-sm text-slate-500">Loading…</p>
        ) : summary.error ? (
          <p className="text-sm text-slate-500">Amounts unavailable.</p>
        ) : !s?.activeTotalsByCurrency.length ? (
          <p className="text-sm text-slate-500">No open commitment schedules.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[480px] text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-left text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  <th className="py-2 pr-4">Currency</th>
                  <th className="py-2 pr-4 text-right">Total Promised</th>
                  <th className="py-2 pr-4 text-right">Total Fulfilled</th>
                  <th className="py-2 text-right">Remaining Committed</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {s.activeTotalsByCurrency.map((t) => (
                  <tr key={t.currency}>
                    <td className="py-2 pr-4 font-semibold text-slate-800">{t.currency}</td>
                    <td className="py-2 pr-4 text-right"><Money amount={t.promised} currency={t.currency} /></td>
                    <td className="py-2 pr-4 text-right"><Money amount={t.fulfilled} currency={t.currency} /></td>
                    <td className="py-2 text-right font-semibold"><Money amount={t.remaining} currency={t.currency} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </SectionCard>

      <RegisterCard
        title="Commitment Schedules"
        subtitle={list.loading ? "Loading…" : `${list.totalElements} schedule${list.totalElements === 1 ? "" : "s"}. Installments are shown on the detail page.`}
        wideToolbar
        toolbar={
          <div className="flex w-full flex-wrap items-center justify-end gap-2">
            <FilterSelect
              id="promise-status"
              label="Status"
              value={filters.status}
              onChange={(v) => setFilters({ status: v })}
              options={[{ value: "", label: "All statuses" }, ...Object.values(PROMISE_STATUS).map((v) => ({ value: v, label: promiseLabel(v) }))]}
            />
            <FilterSelect id="promise-customer" label="Customer" value={filters.customerId} onChange={(v) => setFilters({ customerId: v })} options={customerOptions} className="min-w-[160px] max-w-[220px]" />
            <FilterSelect id="promise-assignee" label="Assigned to" value={filters.assignedTo} onChange={(v) => setFilters({ assignedTo: v })} options={assigneeOptions} />
            <label className="flex items-center gap-1 text-xs text-slate-500">
              From
              <input type="date" aria-label="Promised from" value={filters.promisedFrom} onChange={(e) => setFilters({ promisedFrom: e.target.value })} className="h-10 rounded-lg border border-gray-300 px-2 text-sm" />
            </label>
            <label className="flex items-center gap-1 text-xs text-slate-500">
              To
              <input type="date" aria-label="Promised to" value={filters.promisedTo} onChange={(e) => setFilters({ promisedTo: e.target.value })} className="h-10 rounded-lg border border-gray-300 px-2 text-sm" />
            </label>
            <FilterSelect
              id="promise-sort"
              label="Sort by"
              value={filters.sortBy || "createdAt"}
              onChange={(v) => setFilters({ sortBy: v })}
              options={PROMISE_SORTS.map((o) => ({ value: o.value, label: `Sort: ${o.label}` }))}
            />
            <FilterSelect
              id="promise-direction"
              label="Sort direction"
              value={filters.sortDirection || "DESC"}
              onChange={(v) => setFilters({ sortDirection: v })}
              options={[
                { value: "DESC", label: "Descending" },
                { value: "ASC", label: "Ascending" },
              ]}
              className="min-w-[120px]"
            />
            {hasFilters && <ARClearFiltersButton onClick={() => setSearchParams({}, { replace: true })} />}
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
        {dateError ? (
          <ErrorBanner message={dateError} />
        ) : list.error ? (
          <ErrorBanner message={list.error} onRetry={() => setRefreshKey((k) => k + 1)} />
        ) : (
          <ARTable
            headers={HEADERS}
            columns={COLUMNS}
            rows={tableRows}
            loading={list.loading}
            bare
            emptyMessage={hasFilters ? "No commitment matches the filters." : "No payment commitments have been recorded."}
          />
        )}
      </RegisterCard>

      <ReasonDialog
        open={Boolean(cancelTarget)}
        title="Cancel payment commitment"
        message={
          cancelTarget
            ? `Cancel the commitment for invoice ${cancelTarget.invoiceNumber || ""}? The schedule stays on record with its fulfilment and missed dates; installments still open become Cancelled. Invoice balances and payments are not affected.`
            : ""
        }
        fieldLabel="Cancellation reason"
        maxLength={REASON_MAX}
        confirmText="Cancel Commitment"
        onClose={() => setCancelTarget(null)}
        onConfirm={async (reason) => {
          try {
            await cancelPaymentPromise(cancelTarget.promiseId, reason);
          } catch (err) {
            throw new Error(getErrorMessage(err, "The commitment could not be cancelled."));
          }
          showStatusToast("Payment commitment cancelled.", "success");
          setCancelTarget(null);
          refresh();
        }}
      />
    </div>
  );
}

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { AlertTriangle, CalendarCheck, CalendarClock, ChevronLeft, ChevronRight, RefreshCw, Send, ShieldAlert } from "lucide-react";

import Button from "../../../../components/Button/Button";
import { showStatusToast } from "../../../../components/toastfy/toast";
import ARClearFiltersButton from "../../components/common/ARClearFiltersButton";
import { ConsoleHeader, Segmented, StatTile, StatTileGrid } from "../../components/receivables/ConsoleUI";
import { ErrorBanner } from "../../components/inbox/InboxUI";
import { FilterSelect, selectClass, useCustomerOptions } from "../../components/collections/PromiseUI";
import { ReminderTabs, ReminderActionDialog, todayIso, useReminderRoles } from "../../components/reminders/ReminderUI";
import {
  CalendarLegend,
  CalendarSkeleton,
  DayAgenda,
  MonthGrid,
  ReminderDetailPanel,
  WeekGrid,
  calendarStatus,
} from "../../components/reminders/ReminderCalendarUI";
import {
  CALENDAR_VIEWS,
  MONTH_LABELS,
  effectiveRange,
  endOfMonth,
  fromIso,
  groupByDate,
  isIsoDate,
  periodLabel,
  stepAnchor,
  visibleRange,
} from "../../components/reminders/calendarDates";
import { formatDisplayDate } from "../../utils/format";
import { getErrorMessage } from "../../services/incomingEmailService";
import {
  REMINDER_STATUS,
  getInvoiceReminders,
  getReminderCalendar,
  getReminderCalendarSummary,
  listEligibleInvoices,
} from "../../services/paymentReminderService";

const VIEW_OPTIONS = [
  { value: CALENDAR_VIEWS.MONTH, label: "Month" },
  { value: CALENDAR_VIEWS.WEEK, label: "Week" },
  { value: CALENDAR_VIEWS.DAY, label: "Day" },
];
const FILTER_KEYS = ["customerId", "invoiceId", "invoiceNumber", "status", "from", "to"];
const isAbort = (err) => err?.name === "AbortError" || err?.name === "CanceledError" || err?.code === "ERR_CANCELED";

/* ------------------------------------------------------------------ */
/* Invoice filter                                                       */
/* ------------------------------------------------------------------ */

/**
 * Invoice-number search that resolves to the invoice UUID the calendar API
 * filters by. Options: the reminder module's own invoice positions
 * (GET /eligible-invoices, loaded on first focus, scoped to the customer
 * filter) plus the invoices already on the calendar.
 */
function InvoiceFilter({ customerId, invoiceNumber, calendarItems, onSelect }) {
  const [text, setText] = useState(invoiceNumber || "");
  const [loaded, setLoaded] = useState({ key: null, options: [], loading: false, error: null });
  const [touched, setTouched] = useState(false);
  const scope = customerId || "all";

  useEffect(() => setText(invoiceNumber || ""), [invoiceNumber]);

  const load = () => {
    if (loaded.key === scope || loaded.loading) return;
    setLoaded((s) => ({ ...s, loading: true, error: null }));
    listEligibleInvoices({ customerId: customerId || null, page: 0, size: 200 })
      .then((p) => setLoaded({ key: scope, options: p.content.map((i) => ({ invoiceId: i.invoiceId, invoiceNumber: i.invoiceNumber, customerName: i.customerName })), loading: false, error: null }))
      .catch((err) => setLoaded({ key: scope, options: [], loading: false, error: getErrorMessage(err, "Invoice suggestions could not be loaded.") }));
  };

  const options = useMemo(() => {
    const byId = new Map();
    for (const o of [...(loaded.key === scope ? loaded.options : []), ...calendarItems]) {
      if (o.invoiceId && o.invoiceNumber && !byId.has(o.invoiceId)) byId.set(o.invoiceId, { invoiceId: o.invoiceId, invoiceNumber: o.invoiceNumber, customerName: o.customerName });
    }
    return [...byId.values()].sort((a, b) => a.invoiceNumber.localeCompare(b.invoiceNumber));
  }, [loaded, scope, calendarItems]);

  const change = (value) => {
    setText(value);
    const v = value.trim().toLowerCase();
    if (!v) return onSelect(null);
    const match = options.find((o) => o.invoiceNumber.toLowerCase() === v);
    if (match) onSelect(match);
  };

  const unresolved = touched && text.trim() && text.trim().toLowerCase() !== (invoiceNumber || "").toLowerCase();

  return (
    <div className="min-w-[170px]">
      <label htmlFor="cal-invoice" className="sr-only">
        Invoice number
      </label>
      <input
        id="cal-invoice"
        list="cal-invoice-options"
        value={text}
        placeholder={loaded.loading ? "Loading invoices…" : "Invoice number"}
        onFocus={load}
        onBlur={() => setTouched(true)}
        onChange={(e) => change(e.target.value)}
        className={`${selectClass} w-full`}
        autoComplete="off"
      />
      <datalist id="cal-invoice-options">
        {options.map((o) => (
          <option key={o.invoiceId} value={o.invoiceNumber}>
            {o.customerName || ""}
          </option>
        ))}
      </datalist>
      {unresolved && <p className="mt-1 text-[11px] text-amber-700">Choose an invoice from the list to filter.</p>}
      {loaded.error && <p className="mt-1 text-[11px] text-red-600">{loaded.error}</p>}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Data hook                                                            */
/* ------------------------------------------------------------------ */

/** Loads `fetcher(signal)` whenever `key` changes; aborts the previous request. Keeps the last data while reloading. */
function useKeyedLoad(key, fetcher, enabled) {
  const [state, setState] = useState({ key: null, data: null, loading: false, error: null });
  const fetchRef = useRef(fetcher);
  fetchRef.current = fetcher;
  useEffect(() => {
    if (!enabled) {
      setState({ key: null, data: null, loading: false, error: null });
      return undefined;
    }
    const ctrl = new AbortController();
    setState((s) => ({ ...s, loading: true, error: null }));
    fetchRef
      .current(ctrl.signal)
      .then((data) => !ctrl.signal.aborted && setState({ key, data, loading: false, error: null }))
      .catch((err) => {
        if (ctrl.signal.aborted || isAbort(err)) return;
        setState({ key, data: null, loading: false, error: err });
      });
    return () => ctrl.abort();
  }, [key, enabled]);
  return state;
}

/* ------------------------------------------------------------------ */
/* Page                                                                 */
/* ------------------------------------------------------------------ */

/**
 * /account-receivable/payment-reminders/calendar — reminders on their
 * scheduled dates (GET /calendar, every page of the visible grid) with status
 * counts (GET /calendar/summary). Read only: actions reuse the existing
 * reschedule / cancel / send endpoints and the backend's can* flags.
 */
export default function ReminderCalendar() {
  const roles = useReminderRoles();
  const customers = useCustomerOptions();
  const [params, setParams] = useSearchParams();
  const today = todayIso();

  const viewParam = params.get("view");
  const view = Object.values(CALENDAR_VIEWS).includes(viewParam) ? viewParam : CALENDAR_VIEWS.MONTH;
  const anchor = isIsoDate(params.get("date")) ? params.get("date") : today;
  const filters = useMemo(() => Object.fromEntries(FILTER_KEYS.map((k) => [k, params.get(k) || ""])), [params]);
  const from = isIsoDate(filters.from) ? filters.from : "";
  const to = isIsoDate(filters.to) ? filters.to : "";
  const rangeError = from && to && from > to ? "The start of the date range must be on or before its end." : null;

  const grid = useMemo(() => visibleRange(view, anchor), [view, anchor]);
  const range = rangeError ? null : effectiveRange(grid, from, to);
  const [selected, setSelected] = useState(anchor);
  const [selectedId, setSelectedId] = useState(null);
  const [dialog, setDialog] = useState(null); // { item, mode, recipient }
  const [reloadKey, setReloadKey] = useState(0);
  const reload = useCallback(() => setReloadKey((k) => k + 1), []);

  useEffect(() => setSelected(anchor), [anchor]);

  const update = (patch, { resetInvoice = false } = {}) => {
    const next = new URLSearchParams(params);
    const all = resetInvoice ? { ...patch, invoiceId: "", invoiceNumber: "" } : patch;
    for (const [k, v] of Object.entries(all)) {
      if (v === "" || v == null) next.delete(k);
      else next.set(k, String(v));
    }
    setParams(next, { replace: true });
  };

  const enabled = roles.isFinance && Boolean(range);
  const calKey = range ? [range.start, range.end, filters.customerId, filters.invoiceId, filters.status, reloadKey].join("|") : "none";
  const sumKey = range ? [range.start, range.end, filters.customerId, reloadKey].join("|") : "none";

  const calendar = useKeyedLoad(
    calKey,
    (signal) =>
      getReminderCalendar(
        { startDate: range.start, endDate: range.end, customerId: filters.customerId || null, invoiceId: filters.invoiceId || null, status: filters.status || null },
        { signal }
      ),
    enabled
  );
  const summary = useKeyedLoad(
    sumKey,
    (signal) => getReminderCalendarSummary({ startDate: range.start, endDate: range.end, customerId: filters.customerId || null }, { signal }),
    enabled
  );

  const items = useMemo(() => calendar.data?.items || [], [calendar.data]);
  const byDate = useMemo(() => groupByDate(items), [items]);
  // Rows the backend returned without a usable scheduledDate cannot be placed on a day — say so instead of dropping them.
  const undated = useMemo(() => items.filter((i) => !i.scheduledDate), [items]);
  const selectedItem = selectedId ? items.find((i) => i.reminderId === selectedId) || null : null;
  // A new period (not a refresh of the same one) shows the skeleton instead of the previous period's events.
  const rangeOf = (k) => (k || "").split("|").slice(0, 2).join("|");
  const firstLoad = calendar.loading && rangeOf(calendar.key) !== rangeOf(calKey);

  /* --------------------------- actions --------------------------- */

  const openAction = async (item, mode, extra = {}) => {
    let recipient = item.recipient || extra.registeredEmail || null;
    if (mode === "send" && !recipient && item.invoiceId) {
      // Show who the reminder will go to before sending: the customer's registered email (existing invoice history API).
      try {
        recipient = (await getInvoiceReminders(item.invoiceId))?.current?.recipient || null;
      } catch {
        recipient = null;
      }
    }
    setDialog({ item, mode, recipient });
  };

  const onActionDone = (mode, result) => {
    reload();
    if (mode === "reschedule" && result?.scheduledDate) {
      const moved = result.scheduledDate;
      showStatusToast(`Reminder rescheduled to ${formatDisplayDate(moved)}.`, "success");
      if (moved < grid.start || moved > grid.end) update({ date: moved });
      else setSelected(moved);
    } else if (mode === "cancel") {
      showStatusToast("Reminder cancelled.", "success");
    }
  };

  /* --------------------------- navigation --------------------------- */

  const go = (date) => update({ date: date === today ? "" : date });
  const anchorDate = fromIso(anchor);
  const setMonthYear = (year, month) => {
    const day = Math.min(anchorDate.getDate(), Number(endOfMonth(`${year}-${String(month + 1).padStart(2, "0")}-01`).slice(8)));
    go(`${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`);
  };
  const thisYear = fromIso(today).getFullYear();
  const years = Array.from(new Set([...Array.from({ length: 7 }, (_, i) => thisYear - 3 + i), anchorDate.getFullYear()])).sort();

  const activeFilters = FILTER_KEYS.some((k) => filters[k]);
  const clearFilters = () => update(Object.fromEntries(FILTER_KEYS.map((k) => [k, ""])));

  if (!roles.isFinance) {
    return (
      <div className="space-y-5">
        <ConsoleHeader eyebrow="Accounts Receivable" tagline="Payment reminders" title="Payment Reminder Calendar" />
        <p className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm text-slate-600">The reminder calendar is available to Finance roles.</p>
      </div>
    );
  }

  const s = summary.data;
  const calendarError = calendar.error ? getErrorMessage(calendar.error, "The reminder calendar could not be loaded.") : null;
  const summaryError = summary.error ? getErrorMessage(summary.error, "The reminder counts could not be loaded.") : null;
  const dayItems = byDate.get(anchor) || [];
  const periodText = range ? (range.start === range.end ? formatDisplayDate(range.start) : `${formatDisplayDate(range.start)} – ${formatDisplayDate(range.end)}`) : null;

  return (
    <div className="space-y-5">
      <ConsoleHeader
        eyebrow="Accounts Receivable"
        tagline="Payment reminders"
        title="Payment Reminder Calendar"
        subtitle="Scheduled, sent and failed invoice reminders by date. Open a reminder to see its details, history and the actions its current state allows."
        actions={
          <Button variant="outline" size="small" onClick={reload} disabled={!enabled}>
            <RefreshCw className={`h-4 w-4 ${calendar.loading ? "animate-spin" : ""}`} /> Refresh
          </Button>
        }
      />
      <ReminderTabs />

      {/* Summary — GET /calendar/summary for the same range (and customer). */}
      <div className="space-y-2">
        <ErrorBanner message={summaryError} onRetry={reload} />
        <StatTileGrid columns={4}>
          <StatTile label="Scheduled" value={s ? s.scheduled : "—"} icon={CalendarClock} iconClass="bg-blue-50 text-blue-700" hint={s ? `${s.paused} paused by a payment commitment` : " "} />
          <StatTile
            label="Sent"
            value={s ? s.sent : "—"}
            icon={Send}
            iconClass="bg-emerald-50 text-emerald-700"
            hint="Accepted by the mail provider"
            footerLabel={s && s.simulated > 0 ? "Simulated (not sent)" : undefined}
            footerValue={s && s.simulated > 0 ? s.simulated : undefined}
          />
          <StatTile label="Failed" value={s ? s.failed : "—"} icon={AlertTriangle} iconClass="bg-red-50 text-red-700" variant={s?.failed ? "danger" : "default"} hint={s ? `${s.skipped} skipped · ${s.cancelled} cancelled` : " "} />
          <StatTile label="Escalated" value={s ? s.escalated : "—"} icon={ShieldAlert} iconClass="bg-rose-50 text-rose-700" hint="Escalations raised in this period" />
        </StatTileGrid>
        {periodText && (
          <p className="text-xs text-slate-500" data-testid="summary-scope">
            Counts for {periodText}
            {filters.customerId ? " for the selected customer" : ""}.
            {(filters.invoiceId || filters.status) && " Invoice and status filters apply to the calendar only, not to these counts."}
          </p>
        )}
      </div>

      <section className="rounded-xl border border-slate-200 bg-white shadow-sm">
        {/* Toolbar: period navigation and view */}
        <div className="flex flex-col gap-3 border-b border-slate-100 p-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="small" onClick={() => go(stepAnchor(view, anchor, -1))} aria-label={`Previous ${view}`} title={`Previous ${view}`}>
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <Button variant="outline" size="small" onClick={() => go(today)} disabled={anchor === today && selected === today}>
              Today
            </Button>
            <Button variant="outline" size="small" onClick={() => go(stepAnchor(view, anchor, 1))} aria-label={`Next ${view}`} title={`Next ${view}`}>
              <ChevronRight className="h-4 w-4" />
            </Button>
            <h2 className="ml-1 text-base font-semibold text-slate-900" aria-live="polite" data-testid="period-label">
              {periodLabel(view, anchor)}
            </h2>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <FilterSelect
              id="cal-month"
              label="Month"
              value={String(anchorDate.getMonth())}
              onChange={(v) => setMonthYear(anchorDate.getFullYear(), Number(v))}
              options={MONTH_LABELS.map((m, i) => ({ value: String(i), label: m }))}
              className="min-w-[120px]"
            />
            <FilterSelect
              id="cal-year"
              label="Year"
              value={String(anchorDate.getFullYear())}
              onChange={(v) => setMonthYear(Number(v), anchorDate.getMonth())}
              options={years.map((y) => ({ value: String(y), label: String(y) }))}
              className="min-w-[90px]"
            />
            <Segmented label="Calendar view" options={VIEW_OPTIONS} value={view} onChange={(v) => update({ view: v === CALENDAR_VIEWS.MONTH ? "" : v, date: selected === today ? "" : selected })} />
          </div>
        </div>

        {/* Filters */}
        <div className="flex flex-wrap items-start gap-2 border-b border-slate-100 bg-slate-50/60 px-4 py-3" aria-label="Calendar filters" role="group">
          <FilterSelect
            id="cal-customer"
            label="Customer"
            value={filters.customerId}
            onChange={(v) => update({ customerId: v }, { resetInvoice: true })}
            options={[{ value: "", label: customers.loading ? "Loading customers…" : "All customers" }, ...customers.options.map((c) => ({ value: String(c.clientId), label: c.clientName }))]}
            className="min-w-[180px]"
          />
          <InvoiceFilter
            customerId={filters.customerId}
            invoiceNumber={filters.invoiceNumber}
            calendarItems={items}
            onSelect={(o) => update({ invoiceId: o?.invoiceId || "", invoiceNumber: o?.invoiceNumber || "" })}
          />
          <FilterSelect
            id="cal-status"
            label="Reminder status"
            value={filters.status}
            onChange={(v) => update({ status: v })}
            options={[{ value: "", label: "All statuses" }, ...Object.values(REMINDER_STATUS).map((st) => ({ value: st, label: calendarStatus(st).label }))]}
            className="min-w-[150px]"
          />
          <label className="flex items-center gap-1.5 text-xs text-slate-600">
            From
            <input type="date" aria-label="Date range from" value={from} max={to || undefined} onChange={(e) => update({ from: e.target.value })} className={selectClass} />
          </label>
          <label className="flex items-center gap-1.5 text-xs text-slate-600">
            To
            <input type="date" aria-label="Date range to" value={to} min={from || undefined} onChange={(e) => update({ to: e.target.value })} className={selectClass} />
          </label>
          {activeFilters && <ARClearFiltersButton onClick={clearFilters} label="Clear filters" className="h-10" />}
          {customers.error && <p className="w-full text-[11px] text-red-600">{customers.error}</p>}
        </div>

        <div className="space-y-3 p-4">
          {rangeError && <ErrorBanner message={rangeError} />}
          {!rangeError && !range && (
            <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800" role="status">
              This {view} is outside the selected date range ({from ? formatDisplayDate(from) : "…"} – {to ? formatDisplayDate(to) : "…"}). Move to a period inside it or clear the date range.
            </p>
          )}
          <ErrorBanner message={calendarError} onRetry={reload} />
          {calendar.data?.truncated && (
            <p className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800" role="status">
              Showing the first {calendar.data.items.length} of {calendar.data.totalElements} reminders in this period. Narrow the filters or switch to the week or day view to see the rest.
            </p>
          )}
          {undated.length > 0 && (
            <p className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800" role="alert" data-testid="undated-warning">
              {undated.length} reminder{undated.length === 1 ? "" : "s"} returned for this period could not be placed on the calendar because the scheduled date is missing or
              invalid ({undated.map((i) => i.invoiceNumber || i.reminderId).join(", ")}).
            </p>
          )}
          {range && !calendarError && !calendar.loading && calendar.data && items.length === 0 && view !== CALENDAR_VIEWS.DAY && (
            <p className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-600" role="status">
              No reminders {activeFilters ? "match these filters" : "are scheduled"} in this period.
            </p>
          )}

          {range && !calendarError && (
            <div aria-busy={calendar.loading} className={calendar.loading && !firstLoad ? "opacity-60 transition-opacity" : ""}>
              {firstLoad ? (
                <CalendarSkeleton view={view} />
              ) : view === CALENDAR_VIEWS.MONTH ? (
                <MonthGrid
                  days={grid.days}
                  month={anchorDate.getMonth()}
                  today={today}
                  selected={selected}
                  byDate={byDate}
                  onSelectDate={setSelected}
                  onOpenDay={(d) => update({ view: CALENDAR_VIEWS.DAY, date: d })}
                  onOpenItem={(i) => setSelectedId(i.reminderId)}
                />
              ) : view === CALENDAR_VIEWS.WEEK ? (
                <WeekGrid
                  days={grid.days}
                  today={today}
                  selected={selected}
                  byDate={byDate}
                  onSelectDate={setSelected}
                  onOpenDay={(d) => update({ view: CALENDAR_VIEWS.DAY, date: d })}
                  onOpenItem={(i) => setSelectedId(i.reminderId)}
                />
              ) : (
                <DayAgenda date={anchor} items={dayItems} canRemind={roles.canRemind} onOpenItem={(i) => setSelectedId(i.reminderId)} onAction={openAction} />
              )}
            </div>
          )}

          <div className="flex flex-col gap-2 border-t border-slate-100 pt-3 sm:flex-row sm:items-center sm:justify-between">
            <CalendarLegend />
            <p className="flex items-center gap-1 text-[11px] text-slate-400">
              <CalendarCheck className="h-3.5 w-3.5" /> Reminders are scheduled by date; no send time applies.
            </p>
          </div>
        </div>
      </section>

      {selectedItem && <ReminderDetailPanel item={selectedItem} canRemind={roles.canRemind} onClose={() => !dialog && setSelectedId(null)} onAction={openAction} />}

      {dialog && (
        // Above the detail panel (SidePanel is z-[1000]; Dialog alone is z-[60]).
        <div className="relative z-[1100]">
        <ReminderActionDialog
          key={`${dialog.item.reminderId}-${dialog.mode}`}
          reminder={{ ...dialog.item, recipient: dialog.recipient }}
          mode={dialog.mode}
          overridable={dialog.item.sendRequiresOverride}
          overrideRequired={dialog.item.sendRequiresOverride}
          onClose={() => setDialog(null)}
          onDone={(r) => onActionDone(dialog.mode, r)}
        />
        </div>
      )}
    </div>
  );
}

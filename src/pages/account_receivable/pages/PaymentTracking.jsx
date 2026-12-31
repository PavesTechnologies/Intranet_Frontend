import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Eye, Plus, ShieldCheck, FileEdit, Clock, CheckCircle2, Wallet, Undo2, Info } from "lucide-react";

import SearchInput from "../../../components/filter/Searchbar";
import Pagination from "../../../components/Pagination/pagination";
import Button from "../../../components/Button/Button";
import ARTable from "../components/common/ARTable";
import ARClearFiltersButton from "../components/common/ARClearFiltersButton";
import { ConsoleHeader, RegisterCard, StatTile, StatTileGrid, Segmented } from "../components/receivables/ConsoleUI";
import { ErrorBanner, CapNotice, INBOX_PATHS } from "../components/inbox/InboxUI";
import UnappliedPaymentsRegister from "../components/payments/UnappliedPaymentsRegister";
import useInboxRoles from "../components/inbox/useInboxRoles";
import { PaymentPill, Money, PAYMENT_PATHS, shortId } from "../components/payments/PaymentUI";
import { formatDisplayDate } from "../utils/format";
import { getErrorMessage, listPaymentConfirmations, LIST_LIMIT, CONFIRMATION_STATUS } from "../services/incomingEmailService";
import {
  listPayments,
  loadClientOptions,
  getUnappliedPaymentsPage,
  APPLICATION_STATES,
  PAYMENT_STATUS,
  paymentLabel,
  formatMoney,
} from "../services/paymentTrackingService";

const PAGE_SIZE = 10;
const FILTERS = ["ALL", PAYMENT_STATUS.DRAFT, PAYMENT_STATUS.PENDING_APPROVAL, PAYMENT_STATUS.APPROVED, PAYMENT_STATUS.POSTED, PAYMENT_STATUS.REJECTED, PAYMENT_STATUS.REVERSED];
const HEADERS = ["Payment", "Customer", "Payment Date", "Amount", "Method", "Transaction Ref / UTR", "Status", "Allocated", "Unapplied", "Source", "Actions"];
const COLUMNS = ["payment", "customer", "paymentDate", "amount", "method", "reference", "status", "allocated", "unapplied", "source", "actions"];

/** n, or "n+" when the backend list hit its cap (counts are then a lower bound). */
const countText = (rows) => (rows.length >= LIST_LIMIT ? `${LIST_LIMIT}+` : String(rows.length));

const VIEWS = [
  { value: "all", label: "All payments" },
  { value: "unapplied", label: "Unapplied cash" },
];
const UNAPPLIED_PAGE_SIZE = 20;
/** applicationState exists only for POSTED payments (the backend refuses it with another status). */
const stateApplies = (status) => status === "ALL" || status === PAYMENT_STATUS.POSTED;

const TILE_SOURCES = [
  { key: "draft", status: PAYMENT_STATUS.DRAFT },
  { key: "pending", status: PAYMENT_STATUS.PENDING_APPROVAL },
  { key: "posted", status: PAYMENT_STATUS.POSTED },
  { key: "reversed", status: PAYMENT_STATUS.REVERSED },
];

function useDashboard(reloadKey) {
  const [state, setState] = useState({ loading: true, error: null, data: null });
  useEffect(() => {
    let alive = true;
    setState((s) => ({ ...s, loading: true, error: null }));
    Promise.all([
      listPaymentConfirmations({ status: CONFIRMATION_STATUS.PENDING_VERIFICATION }),
      // Unapplied cash of every customer: the backend's totals per currency (one row requested; totals cover all).
      getUnappliedPaymentsPage({ page: 0, size: 1 }),
      ...TILE_SOURCES.map((t) => listPayments({ status: t.status })),
    ])
      .then(([confirmations, unapplied, ...lists]) => {
        if (!alive) return;
        const data = { confirmations, unappliedTotals: unapplied.totalsByCurrency };
        TILE_SOURCES.forEach((t, i) => {
          data[t.key] = lists[i];
        });
        setState({ loading: false, error: null, data });
      })
      .catch((err) => alive && setState({ loading: false, error: getErrorMessage(err, "The payment overview could not be loaded."), data: null }));
    return () => {
      alive = false;
    };
  }, [reloadKey]);
  return state;
}

/**
 * Payment Tracking overview: dashboard tiles and the payments register.
 * All figures are the backend's; lists are capped at 200 rows by the backend,
 * so tile counts show "200+" when a list is full.
 */
export default function PaymentTracking() {
  const navigate = useNavigate();
  const roles = useInboxRoles();
  const { isFinance, isExecutive, isManager } = roles;
  const [searchParams, setSearchParams] = useSearchParams();
  const filterParam = searchParams.get("status");
  const filter = FILTERS.includes(filterParam) ? filterParam : "ALL";
  const clientId = searchParams.get("clientId") || "";
  const view = searchParams.get("view") === "unapplied" ? "unapplied" : "all";
  const stateParam = searchParams.get("applicationState");
  const applicationState = APPLICATION_STATES.includes(stateParam) && stateApplies(filter) ? stateParam : "";
  const unappliedPage = Math.max(0, Number(searchParams.get("upage")) || 0);
  const unappliedSize = Number(searchParams.get("usize")) || UNAPPLIED_PAGE_SIZE;

  const [reloadKey, setReloadKey] = useState(0);
  const dashboard = useDashboard(reloadKey);
  const [list, setList] = useState({ rows: [], loading: true, error: null });
  const [clients, setClients] = useState({ options: [], partial: false, error: null });
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const reqRef = useRef(0);

  const load = useCallback(async () => {
    const req = ++reqRef.current;
    setList((s) => ({ ...s, loading: true, error: null }));
    try {
      const rows = await listPayments({
        status: filter === "ALL" ? undefined : filter,
        clientId: clientId || undefined,
        applicationState: applicationState || undefined,
      });
      if (req === reqRef.current) setList({ rows, loading: false, error: null });
    } catch (err) {
      if (req === reqRef.current) setList({ rows: [], loading: false, error: getErrorMessage(err, "Payments could not be loaded.") });
    }
  }, [filter, clientId, applicationState]);

  useEffect(() => {
    if (view === "all") load();
  }, [load, reloadKey, view]);

  useEffect(() => {
    if (!isFinance) return;
    let alive = true;
    loadClientOptions({ isExecutive, isManager })
      .then((r) => alive && setClients({ ...r, error: null }))
      .catch((err) => alive && setClients({ options: [], partial: false, error: getErrorMessage(err, "Customers could not be loaded.") }));
    return () => {
      alive = false;
    };
  }, [isFinance, isExecutive, isManager]);

  const setParams = (patch) => {
    const next = new URLSearchParams(searchParams);
    for (const [key, value] of Object.entries(patch)) {
      if (value !== undefined && value !== null && value !== "" && value !== "ALL") next.set(key, String(value));
      else next.delete(key);
    }
    // Any other change starts the unapplied list again at its first page.
    if (!("upage" in patch)) next.delete("upage");
    setSearchParams(next);
    setPage(1);
  };
  const setParam = (key, value) =>
    // A status other than Posted drops the application state, which the backend would refuse.
    setParams(key === "status" && !stateApplies(value || "ALL") ? { status: value, applicationState: "" } : { [key]: value });

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return list.rows;
    return list.rows.filter((r) =>
      [r.clientName, r.transactionReference, r.paymentId].some((v) => String(v || "").toLowerCase().includes(q))
    );
  }, [list.rows, query]);

  const totalPages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const pageRows = rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const tableRows = pageRows.map((r) => {
    const posted = r.status === PAYMENT_STATUS.POSTED;
    return {
      onRowClick: () => navigate(PAYMENT_PATHS.detail(r.paymentId)),
      payment: <span className="font-mono text-xs font-semibold text-slate-800" title={r.paymentId}>{shortId(r.paymentId)}</span>,
      customer: r.clientName || "—",
      paymentDate: r.paymentDate ? formatDisplayDate(r.paymentDate) : "—",
      amount: <Money amount={r.amount} currency={r.currencyCode} className="font-semibold" />,
      method: paymentLabel(r.paymentMethod),
      reference: r.transactionReference ? <span className="font-mono text-xs">{r.transactionReference}</span> : <span className="text-slate-400">—</span>,
      status: <PaymentPill value={r.status} />,
      // Allocated/unapplied only mean something once posted.
      allocated: posted ? <Money amount={r.allocatedAmount} currency={r.currencyCode} /> : <span className="text-slate-400">—</span>,
      unapplied: posted ? (
        <div className="flex flex-col items-start gap-0.5">
          <Money amount={r.unappliedAmount} currency={r.currencyCode} />
          {r.applicationState && <PaymentPill value={r.applicationState} />}
        </div>
      ) : (
        <span className="text-slate-400">—</span>
      ),
      source: r.paymentConfirmationId ? "Client confirmation" : "Manual entry",
      actions: (
        <Button
          variant="outline"
          size="small"
          className="text-xs"
          onClick={(e) => {
            e.stopPropagation();
            navigate(PAYMENT_PATHS.detail(r.paymentId));
          }}
          aria-label={`View payment ${shortId(r.paymentId)}`}
        >
          <Eye className="h-3.5 w-3.5" /> View
        </Button>
      ),
    };
  });

  const d = dashboard.data;
  const tile = (rowsOf) => (dashboard.loading ? "…" : dashboard.error || !rowsOf ? "—" : countText(rowsOf));
  const unappliedTotals = d?.unappliedTotals || null;
  const unappliedCount = unappliedTotals ? unappliedTotals.reduce((n, t) => n + (t.paymentCount || 0), 0) : 0;

  return (
    <div className="space-y-5">
      <ConsoleHeader
        eyebrow="Outstanding Receivables"
        tagline="Payments"
        title="Payment Tracking"
        subtitle="Verified client payments: record, approve where configured, post, allocate to invoices, and reverse."
        actions={
          isFinance && (
            <Button variant="primary" size="small" onClick={() => navigate(PAYMENT_PATHS.create)}>
              <Plus className="h-3.5 w-3.5" /> Record Payment
            </Button>
          )
        }
      />

      {dashboard.error && <ErrorBanner message={dashboard.error} onRetry={() => setReloadKey((k) => k + 1)} />}

      <StatTileGrid columns={6}>
        <Link to={`${INBOX_PATHS.confirmations}?status=${CONFIRMATION_STATUS.PENDING_VERIFICATION}`} className="block" aria-label="Open pending payment confirmations">
          <StatTile label="Pending Verification" value={tile(d?.confirmations)} icon={ShieldCheck} iconClass="bg-amber-50 text-amber-700" hint="Client confirmations" />
        </Link>
        <StatTile label="Draft Payments" value={tile(d?.draft)} icon={FileEdit} iconClass="bg-amber-50 text-amber-700" hint="Not posted" />
        <StatTile label="Pending Approval" value={tile(d?.pending)} icon={Clock} iconClass="bg-amber-50 text-amber-700" hint="Awaiting Finance Manager" />
        <StatTile label="Posted Payments" value={tile(d?.posted)} icon={CheckCircle2} iconClass="bg-emerald-50 text-emerald-700" hint="Counted as received" />
        <Link to="?view=unapplied" className="block" aria-label="Open unapplied payments of all customers">
          <StatTile
            label="Unapplied Amount"
            icon={Wallet}
            iconClass="bg-amber-50 text-amber-700"
            value={
              dashboard.loading ? "…" : !unappliedTotals ? "—" : unappliedTotals.length === 0 ? "None" : (
                <span className="flex flex-col text-base xl:text-lg" data-testid="unapplied-tile-totals">
                  {unappliedTotals.map((t) => (
                    <span key={t.currency}>{t.unappliedAmount == null ? "—" : formatMoney(t.unappliedAmount, t.currency)}</span>
                  ))}
                </span>
              )
            }
            hint={unappliedTotals ? `${unappliedCount} posted payment${unappliedCount === 1 ? "" : "s"} · all customers` : null}
          />
        </Link>
        <StatTile label="Reversed Payments" value={tile(d?.reversed)} icon={Undo2} iconClass="bg-red-50 text-red-700" hint="Kept as history" />
      </StatTileGrid>

      <div className="flex flex-wrap items-center gap-3">
        <Segmented label="Payment view" value={view} onChange={(v) => setParams({ view: v === "all" ? "" : v })} options={VIEWS} />
        {view === "unapplied" && (
          <span className="text-xs text-slate-500">Posted payments with cash not yet applied to invoices — all customers unless one is selected.</span>
        )}
      </div>

      {view === "unapplied" ? (
        <RegisterCard
          title="Unapplied Payments"
          subtitle="Oldest payment first. Select a payment to allocate its cash."
          wideToolbar
          toolbar={
            <>
              <select
                value={clientId}
                onChange={(e) => setParam("clientId", e.target.value)}
                className="rounded-md border border-slate-300 px-2 py-1.5 text-sm"
                aria-label="Customer"
              >
                <option value="">All customers</option>
                {clients.options.map((c) => (
                  <option key={c.clientId} value={c.clientId}>
                    {c.clientName}
                  </option>
                ))}
              </select>
              {clientId && <ARClearFiltersButton onClick={() => setParam("clientId", "")} />}
            </>
          }
        >
          <UnappliedPaymentsRegister
            clientId={clientId}
            page={unappliedPage}
            size={unappliedSize}
            onPage={(p) => setParams({ upage: p > 0 ? p : "" })}
            onSize={(n) => setParams({ usize: n === UNAPPLIED_PAGE_SIZE ? "" : n })}
          />
        </RegisterCard>
      ) : (
      <RegisterCard
        title="Payments"
        subtitle="Newest first. Allocated and unapplied amounts apply to posted payments."
        wideToolbar
        tabs={{
          label: "Payment status",
          loading: false,
          items: FILTERS.map((f) => ({
            key: f,
            label: f === "ALL" ? "All" : paymentLabel(f),
            active: f === filter,
            value: f === filter ? (list.loading ? "…" : countText(list.rows)) : "·",
            onClick: () => setParam("status", f),
          })),
        }}
        toolbar={
          <>
            <select
              value={clientId}
              onChange={(e) => setParam("clientId", e.target.value)}
              className="rounded-md border border-slate-300 px-2 py-1.5 text-sm"
              aria-label="Customer"
            >
              <option value="">All customers</option>
              {clients.options.map((c) => (
                <option key={c.clientId} value={c.clientId}>
                  {c.clientName}
                </option>
              ))}
            </select>
            <select
              value={applicationState}
              onChange={(e) => setParam("applicationState", e.target.value)}
              disabled={!stateApplies(filter)}
              title={stateApplies(filter) ? undefined : "Application state applies to posted payments only"}
              className="rounded-md border border-slate-300 px-2 py-1.5 text-sm disabled:bg-slate-50 disabled:text-slate-400"
              aria-label="Application state"
            >
              <option value="">All application states</option>
              {APPLICATION_STATES.map((st) => (
                <option key={st} value={st}>
                  {paymentLabel(st)}
                </option>
              ))}
            </select>
            <div className="w-full sm:w-64">
              <SearchInput
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setPage(1);
                }}
                placeholder="Search customer, UTR or payment ID"
              />
            </div>
            {(query || clientId || applicationState) && (
              <ARClearFiltersButton
                onClick={() => {
                  setQuery("");
                  setParams({ clientId: "", applicationState: "" });
                }}
              />
            )}
          </>
        }
        footer={<Pagination currentPage={page} totalPages={totalPages} onPrevious={() => setPage((p) => Math.max(1, p - 1))} onNext={() => setPage((p) => Math.min(totalPages, p + 1))} />}
      >
        {clients.partial && clients.options.length > 0 && (
          <p className="flex items-center gap-1.5 text-xs text-slate-500">
            <Info className="h-3.5 w-3.5" /> The customer list shows customers with outstanding receivables (the full customer list is available to Finance Executives only).
          </p>
        )}
        {list.error ? (
          <ErrorBanner message={list.error} onRetry={load} />
        ) : (
          <>
            <CapNotice shown={list.rows.length} limit={LIST_LIMIT} />
            <ARTable
              headers={HEADERS}
              columns={COLUMNS}
              rows={tableRows}
              loading={list.loading}
              bare
              emptyMessage={query || clientId || applicationState ? "No payment matches the filters." : "No payments in this view."}
            />
          </>
        )}
      </RegisterCard>
      )}
    </div>
  );
}

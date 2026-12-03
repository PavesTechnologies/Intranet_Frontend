import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Eye, Plus, ShieldCheck, FileEdit, Clock, CheckCircle2, Wallet, Undo2, Info } from "lucide-react";

import SearchInput from "../../../components/filter/Searchbar";
import Pagination from "../../../components/Pagination/pagination";
import Button from "../../../components/Button/Button";
import ARTable from "../components/common/ARTable";
import ARClearFiltersButton from "../components/common/ARClearFiltersButton";
import { ConsoleHeader, RegisterCard, StatTile, StatTileGrid } from "../components/receivables/ConsoleUI";
import { ErrorBanner, CapNotice, INBOX_PATHS } from "../components/inbox/InboxUI";
import useInboxRoles from "../components/inbox/useInboxRoles";
import { PaymentPill, Money, PAYMENT_PATHS, shortId } from "../components/payments/PaymentUI";
import { formatDisplayDate } from "../utils/format";
import { getErrorMessage, listPaymentConfirmations, LIST_LIMIT, CONFIRMATION_STATUS } from "../services/incomingEmailService";
import {
  listPayments,
  loadClientOptions,
  PAYMENT_STATUS,
  paymentLabel,
  amountToMinor,
  formatMoney,
} from "../services/paymentTrackingService";

const PAGE_SIZE = 10;
const FILTERS = ["ALL", PAYMENT_STATUS.DRAFT, PAYMENT_STATUS.PENDING_APPROVAL, PAYMENT_STATUS.APPROVED, PAYMENT_STATUS.POSTED, PAYMENT_STATUS.REJECTED, PAYMENT_STATUS.REVERSED];
const HEADERS = ["Payment", "Customer", "Payment Date", "Amount", "Method", "Transaction Ref / UTR", "Status", "Allocated", "Unapplied", "Source", "Actions"];
const COLUMNS = ["payment", "customer", "paymentDate", "amount", "method", "reference", "status", "allocated", "unapplied", "source", "actions"];

/** n, or "n+" when the backend list hit its cap (counts are then a lower bound). */
const countText = (rows) => (rows.length >= LIST_LIMIT ? `${LIST_LIMIT}+` : String(rows.length));

/**
 * Unapplied cash per currency from the backend's unappliedAmount of POSTED
 * payments. Currencies are never combined.
 */
const unappliedByCurrency = (rows) => {
  const totals = new Map();
  let count = 0;
  for (const r of rows) {
    const minor = amountToMinor(r.unappliedAmount) || 0;
    if (minor <= 0) continue;
    count += 1;
    const code = r.currencyCode || "—";
    totals.set(code, (totals.get(code) || 0) + minor);
  }
  return { count, totals: Array.from(totals.entries()).sort(([a], [b]) => a.localeCompare(b)) };
};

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
      ...TILE_SOURCES.map((t) => listPayments({ status: t.status })),
    ])
      .then(([confirmations, ...lists]) => {
        if (!alive) return;
        const data = { confirmations };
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
      const rows = await listPayments({ status: filter === "ALL" ? undefined : filter, clientId: clientId || undefined });
      if (req === reqRef.current) setList({ rows, loading: false, error: null });
    } catch (err) {
      if (req === reqRef.current) setList({ rows: [], loading: false, error: getErrorMessage(err, "Payments could not be loaded.") });
    }
  }, [filter, clientId]);

  useEffect(() => {
    load();
  }, [load, reloadKey]);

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

  const setParam = (key, value) => {
    const next = new URLSearchParams(searchParams);
    if (value && value !== "ALL") next.set(key, value);
    else next.delete(key);
    setSearchParams(next);
    setPage(1);
  };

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
  const unapplied = d ? unappliedByCurrency(d.posted) : null;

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
        <StatTile
          label="Unapplied Amount"
          icon={Wallet}
          iconClass="bg-amber-50 text-amber-700"
          value={
            dashboard.loading ? "…" : !unapplied ? "—" : unapplied.totals.length === 0 ? "None" : (
              <span className="flex flex-col text-base xl:text-lg">
                {unapplied.totals.map(([code, minor]) => (
                  <span key={code}>{formatMoney(minor / 100, code)}</span>
                ))}
              </span>
            )
          }
          hint={unapplied ? `${unapplied.count} posted payment${unapplied.count === 1 ? "" : "s"}${d.posted.length >= LIST_LIMIT ? " · newest 200 only" : ""}` : null}
        />
        <StatTile label="Reversed Payments" value={tile(d?.reversed)} icon={Undo2} iconClass="bg-red-50 text-red-700" hint="Kept as history" />
      </StatTileGrid>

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
            {(query || clientId) && (
              <ARClearFiltersButton
                onClick={() => {
                  setQuery("");
                  setParam("clientId", "");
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
              emptyMessage={query || clientId ? "No payment matches the filters." : "No payments in this view."}
            />
          </>
        )}
      </RegisterCard>
    </div>
  );
}

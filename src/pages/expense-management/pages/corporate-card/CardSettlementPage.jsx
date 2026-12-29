import React, { Fragment, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { AlertTriangle, ChevronDown, ChevronRight, CreditCard, Hourglass, RotateCcw, Search, Wallet } from "lucide-react";

import Breadcrumb from "@/components/Breadcrumb/Breadcrumb";
import Button from "@/components/Button/Button";
import StatCard from "@/components/Cards/StatCard";
import { useAuth } from "@/contexts/AuthContext";
import {
  cardRequestApi,
  cardRequestAssignLink,
  errorMessage,
  formatCardMoney,
} from "@/pages/expense-management/api/corporateCardApi";
import { CardRequestBreakdown, CardRequestStatusChip, intranetThead, Money, td, th, tripRange, zebra } from "./components/CardRequestBits";
import RecordRecoveryModal from "./components/RecordRecoveryModal";

export const CARD_SETTLEMENT_KEY = ["cardSettlementRequests"];
const SUMMARY_KEY = ["cardSettlementSummary"];
const RECORD_ROLES = ["Admin", "ADMIN", "Super_Admin", "Finance", "FINANCE"];

/** Status filter tabs. "Waiting" = still with the manager or Finance; "Card out" = a card is with the employee. */
export const SETTLEMENT_TABS = [
  { key: "ALL", label: "All", match: () => true },
  { key: "WAITING", label: "Waiting", match: (r) => r.status === "REQUESTED" },
  { key: "CARD_OUT", label: "Card out", match: (r) => r.status === "CARD_ASSIGNED" },
  { key: "SETTLEMENT_PENDING", label: "Settlement pending", match: (r) => r.status === "SETTLEMENT_PENDING" },
  { key: "CLOSED", label: "Closed", match: (r) => r.status === "CLOSED" },
];

const breadcrumbs = [
  { label: "Expense Management", to: "/expense-management/dashboard" },
  { label: "Corporate Cards", to: "/expense-management/corporate-cards" },
  { label: "Card Settlement" },
];

const matchesSearch = (r, q) =>
  !q ||
  [r.requestNumber, r.employeeName, r.employeeId, r.purpose, r.costCenterCode, r.costCenterName]
    .filter(Boolean)
    .some((v) => String(v).toLowerCase().includes(q));

/**
 * Finance: every company card request (CCR-...) with its approved limit, spend, overspend and recoveries. When a card
 * comes back with spend above the approved limit, the request waits in "Settlement pending" until Finance records how
 * the overspend is recovered (salary deduction, employee repayment, or approved with a reason). Separate from cash
 * advance settlement: no card amount ever enters an advance.
 */
export default function CardSettlementPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { hasRole } = useAuth();
  const canRecord = hasRole(RECORD_ROLES);
  const [tab, setTab] = useState("SETTLEMENT_PENDING");
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState(() => new Set());
  const [recovering, setRecovering] = useState(null);

  const listQuery = useQuery({ queryKey: CARD_SETTLEMENT_KEY, queryFn: () => cardRequestApi.financeList(), staleTime: 30_000 });
  const summaryQuery = useQuery({ queryKey: SUMMARY_KEY, queryFn: () => cardRequestApi.summary(), staleTime: 60_000, retry: false });
  const rows = listQuery.data || [];
  const summary = summaryQuery.data || null;

  const counts = useMemo(
    () => Object.fromEntries(SETTLEMENT_TABS.map((t) => [t.key, rows.filter(t.match).length])),
    [rows],
  );
  const q = search.trim().toLowerCase();
  const shown = useMemo(() => {
    const t = SETTLEMENT_TABS.find((x) => x.key === tab) || SETTLEMENT_TABS[0];
    return rows.filter((r) => t.match(r) && matchesSearch(r, q));
  }, [rows, tab, q]);

  // KPIs from the summary endpoint; worked out from the list while it is unavailable.
  const kpi = useMemo(() => {
    if (summary) return summary;
    const sum = (f) => rows.reduce((s, r) => s + (Number(f(r)) || 0), 0);
    return {
      requestsWaiting: counts.WAITING || 0,
      cardsOut: rows.filter((r) => r.cardWithEmployee).length,
      limitOut: sum((r) => (r.cardWithEmployee ? r.approvedLimit : 0)),
      spent: sum((r) => r.spent),
      overspendOpen: sum((r) => (r.status === "SETTLEMENT_PENDING" ? r.outstanding : 0)),
      recovered: sum((r) => r.recovered),
      settlementPending: counts.SETTLEMENT_PENDING || 0,
    };
  }, [summary, rows, counts]);

  const toggle = (id) =>
    setOpen((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: CARD_SETTLEMENT_KEY });
    queryClient.invalidateQueries({ queryKey: SUMMARY_KEY });
  };

  return (
    <div className="space-y-3">
      <Breadcrumb items={breadcrumbs} />

      <div className="flex flex-col gap-3 rounded-xl border border-gray-200 bg-white p-3.5 shadow-sm sm:p-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-indigo-50 text-[#0A0082]">
            <Wallet size={20} aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h1 className="text-lg font-bold text-[#0a174e]">Card settlement</h1>
            <p className="mt-0.5 text-xs text-gray-500">
              Company card requests, their spend against the approved limit, and recovery of any overspend. Separate from cash advances.
            </p>
          </div>
        </div>
        <Button type="button" variant="outline" size="small" onClick={refresh} className="shrink-0">
          <RotateCcw size={14} /> Refresh
        </Button>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4" data-card-settlement-kpis>
        <StatCard variant="detailed" title="Requests waiting" value={String(kpi.requestsWaiting ?? 0)} subtitle="With the manager or Finance" icon={Hourglass} accent="#d97706" />
        <StatCard variant="detailed" title="Cards out" value={String(kpi.cardsOut ?? 0)} subtitle={`${formatCardMoney(kpi.limitOut ?? 0)} approved limit with employees`} icon={CreditCard} accent="#0A0082" />
        <StatCard variant="detailed" title="Card spend" value={formatCardMoney(kpi.spent ?? 0)} subtitle={`${formatCardMoney(kpi.recovered ?? 0)} overspend recovered`} icon={Wallet} accent="#2563eb" />
        <StatCard variant="detailed" title="Overspend to recover" value={formatCardMoney(kpi.overspendOpen ?? 0)} subtitle={`${kpi.settlementPending ?? 0} request(s) in settlement`} icon={AlertTriangle} accent="#e11d48" />
      </div>

      <section className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap gap-1" role="tablist" aria-label="Card request status">
            {SETTLEMENT_TABS.map((t) => {
              const selected = tab === t.key;
              return (
                <button
                  key={t.key}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => setTab(t.key)}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                    selected ? "bg-[#0A0082] text-white" : "bg-gray-100 text-gray-600 hover:bg-gray-200"
                  }`}
                >
                  {t.label}
                  <span className={`rounded-full px-1.5 text-[10px] tabular-nums ${selected ? "bg-white/20" : "bg-white text-gray-600"}`}>{counts[t.key] ?? 0}</span>
                </button>
              );
            })}
          </div>
          <label className="relative block w-full lg:w-72">
            <span className="sr-only">Search card requests</span>
            <Search size={14} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400" aria-hidden="true" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search CCR number, employee, purpose"
              className="w-full rounded-lg border border-gray-300 py-1.5 pl-8 pr-3 text-xs outline-none focus:border-[#0A0082] focus:ring-2 focus:ring-[#0A0082]/20"
            />
          </label>
        </div>

        <div className="mt-3">
          {listQuery.isLoading ? (
            <p className="py-8 text-center text-sm text-gray-500">Loading card requests…</p>
          ) : listQuery.isError ? (
            <p className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">
              {errorMessage(listQuery.error, "Could not load card requests.")}
            </p>
          ) : shown.length === 0 ? (
            <div className="flex flex-col items-center rounded-xl border border-dashed border-gray-300 bg-gray-50/60 px-4 py-8 text-center">
              <CreditCard className="mb-2 h-9 w-9 text-gray-300" aria-hidden="true" />
              <p className="text-sm text-gray-600">No card requests {tab === "ALL" ? "yet" : "in this status"}{q ? " match your search" : ""}.</p>
            </div>
          ) : (
            <div className="overflow-x-auto rounded-lg border border-gray-200">
              <table className="w-full text-left text-xs text-gray-700">
                <thead className={intranetThead}>
                  <tr>
                    <th className="w-8 px-2 py-2" aria-label="Expand" />
                    <th className={th}>Request</th>
                    <th className={th}>Employee</th>
                    <th className={th}>Cost center</th>
                    <th className={th}>Trip dates</th>
                    <th className={th}>Status</th>
                    <th className={`${th} text-right`}>Approved limit</th>
                    <th className={`${th} text-right`}>Spent</th>
                    <th className={`${th} text-right`}>Overspend</th>
                    <th className={`${th} text-right`}>Recovered</th>
                    <th className={`${th} text-right`}>Outstanding</th>
                    <th className={`${th} text-right`}>Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {shown.map((r, i) => {
                    const expanded = open.has(r.requestId);
                    const cur = r.currencyCode || "INR";
                    return (
                      <Fragment key={r.requestId}>
                        <tr className={`${zebra(i)} hover:bg-indigo-50/40`}>
                          <td className="px-2 py-2 align-top">
                            <button
                              type="button"
                              onClick={() => toggle(r.requestId)}
                              aria-expanded={expanded}
                              aria-label={`${expanded ? "Hide" : "Show"} cards and recoveries of ${r.requestNumber || "request"}`}
                              className="rounded p-0.5 text-gray-500 hover:bg-gray-100 hover:text-gray-800"
                            >
                              {expanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                            </button>
                          </td>
                          <td className={td}>
                            <p className="font-mono text-[11px] font-semibold text-[#0A0082]">{r.requestNumber || "—"}</p>
                            <p className="max-w-[220px] truncate text-gray-800" title={r.purpose}>{r.purpose || "—"}</p>
                          </td>
                          <td className={td}>
                            <p className="font-medium text-gray-800">{r.employeeName || "—"}</p>
                            <p className="text-[10px] text-gray-500">{r.employeeId}</p>
                          </td>
                          <td className={td}>
                            {r.costCenterCode || r.costCenterName ? (
                              <span title={r.costCenterName}>{r.costCenterCode || r.costCenterName}</span>
                            ) : (
                              <span className="text-gray-400">—</span>
                            )}
                          </td>
                          <td className={`${td} whitespace-nowrap`}>{tripRange(r)}</td>
                          <td className={td}>
                            <CardRequestStatusChip status={r.status} stage={r.stage} />
                            {r.cardWithEmployee && <p className="mt-0.5 text-[10px] text-amber-700">Card with employee</p>}
                          </td>
                          <td className={`${td} text-right`}><Money value={r.approvedLimit} currency={cur} /></td>
                          <td className={`${td} text-right`}><Money value={r.spent} currency={cur} /></td>
                          <td className={`${td} text-right`}><Money value={r.overspend} currency={cur} warn /></td>
                          <td className={`${td} text-right`}><Money value={r.recovered} currency={cur} /></td>
                          <td className={`${td} text-right`}><Money value={r.outstanding} currency={cur} warn /></td>
                          <td className={`${td} whitespace-nowrap text-right`}>
                            {r.status === "SETTLEMENT_PENDING" && canRecord ? (
                              <Button type="button" variant="primary" size="small" onClick={() => setRecovering(r)}>
                                Record recovery
                              </Button>
                            ) : r.status === "REQUESTED" && r.stage === "PENDING_FINANCE" && canRecord ? (
                              <Button type="button" variant="outline" size="small" onClick={() => navigate(cardRequestAssignLink({ ...r, kind: "CARD_REQUEST" }))}>
                                Assign card
                              </Button>
                            ) : (
                              <span className="text-gray-400">—</span>
                            )}
                          </td>
                        </tr>
                        {expanded && (
                          <tr className="bg-indigo-50/30">
                            <td />
                            <td colSpan={11} className="px-2.5 py-3">
                              <CardRequestBreakdown request={r} />
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>

      {recovering && (
        <RecordRecoveryModal
          request={recovering}
          onClose={() => setRecovering(null)}
          onSaved={() => {
            setRecovering(null);
            refresh();
          }}
        />
      )}
    </div>
  );
}

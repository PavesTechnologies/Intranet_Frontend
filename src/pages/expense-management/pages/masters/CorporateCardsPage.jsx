import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import Select from "react-select";
import {
  ArrowLeftRight,
  Ban,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  CreditCard,
  History,
  Info,
  Link2,
  Lock,
  Pencil,
  Plus,
  RotateCcw,
  ShieldAlert,
  Trash2,
  UserCheck,
  UserMinus,
  Users,
} from "lucide-react";
import Breadcrumb from "@/components/Breadcrumb/Breadcrumb";
import Button from "@/components/Button/Button";
import Modal from "@/components/Modal/modal";
import ConfirmationModal from "@/components/confirmation_modal/ConfirmationModal";
import LoadingSpinner from "@/components/LoadingSpinner";
import FormInput from "@/components/forms/FormInput";
import FormTextArea from "@/components/forms/FormTextArea";
import FormSelect from "@/components/forms/FormSelect";
import { useAuth } from "@/contexts/AuthContext";
import { showStatusToast } from "@/components/toastfy/toast";
import api from "@/api/axiosInstance";
import { XMS_BASE_URL } from "@/pages/expense-management/api/xmsBaseUrl";
import { lookupService } from "@/pages/expense-management/api/expenseReportsApi";
import { useEmployeeList } from "@/pages/expense-management/approval-engine/hooks/useEmployeeDirectory";
import {
  CARD_NETWORKS,
  CARD_STATUS_STYLE,
  CARD_TYPES,
  corporateCardApi,
  errorMessage,
  formatCardDate,
  todayIso,
  TRIP_TYPE_LABELS,
  tripDates,
  tripLabel,
} from "@/pages/expense-management/api/corporateCardApi";

/**
 * Corporate Cards.
 *  - Admin / Finance: add, edit, assign, return, block, close and delete (unused) cards.
 *  - Finance Executive: same list, read only.
 *  - Manager: the cards their team holds right now.
 *  - Everyone: "My cards" - the cards assigned to them.
 * The server enforces every rule; this page explains them up front so nobody is surprised by a refusal.
 */
const MANAGE_ROLES = ["Admin", "Super_Admin", "Finance"];
const VIEW_ALL_ROLES = [...MANAGE_ROLES, "Finance_Executive"];
// Edit, assign and unassign: Finance Executive too (server: CorporateCardController). Add, block, close and delete stay MANAGE_ROLES.
const ASSIGN_ROLES = VIEW_ALL_ROLES;

const FILTERS = [
  { key: "ALL", label: "All" },
  { key: "AVAILABLE", label: "Available" },
  { key: "ASSIGNED", label: "Assigned" },
  { key: "BLOCKED", label: "Blocked" },
  { key: "CLOSED", label: "Closed" },
];

const emptyCardForm = {
  nickname: "",
  issuingBank: "",
  network: "VISA",
  lastFour: "",
  cardType: "SHARED_POOL",
  glAccountId: "",
  currencyId: "",
  creditLimit: "",
  notes: "",
};

const pillClass = "inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset";

const StatusPill = ({ status }) => (
  <span className={`${pillClass} ${CARD_STATUS_STYLE[status] || CARD_STATUS_STYLE.CLOSED}`}>
    {status ? status.charAt(0) + status.slice(1).toLowerCase() : "—"}
  </span>
);

const CardIdentity = ({ card }) => (
  <div className="flex min-w-[220px] items-center gap-3 text-left">
    <div className="flex h-9 w-14 shrink-0 items-center justify-center rounded-md bg-gradient-to-br from-[#0a174e] to-indigo-600 text-white shadow-sm">
      <CreditCard size={16} />
    </div>
    <div className="min-w-0">
      <p className="truncate font-semibold text-[#0a174e]">{card.nickname}</p>
      <p className="truncate text-xs text-gray-500">
        {card.issuingBank} · {card.network} · <span className="font-mono">{card.maskedNumber}</span>
      </p>
    </div>
  </div>
);

/** Under the holder's name: the trip the card was given for, and when it is due back (red once overdue). */
const HolderTrip = ({ holder }) => {
  if (!holder) return null;
  return (
    <>
      {holder.trip && (
        <p className="max-w-[240px] truncate text-indigo-700" title={`${tripLabel(holder.trip)} ${tripDates(holder.trip)}`}>
          Trip: {tripLabel(holder.trip)}
        </p>
      )}
      {holder.expectedReturnDate && (
        <p className={holder.overdue ? "font-semibold text-red-600" : "text-gray-500"}>
          {holder.overdue ? "Overdue: was due back " : "Due back "}
          {formatCardDate(holder.expectedReturnDate)}
        </p>
      )}
    </>
  );
};

const IconAction = ({ title, onClick, className, children, disabled }) => (
  <button
    type="button"
    title={title}
    aria-label={title}
    onClick={onClick}
    disabled={disabled}
    className={`inline-flex h-8 w-8 items-center justify-center rounded-md transition disabled:cursor-not-allowed disabled:opacity-40 ${className}`}
  >
    {children}
  </button>
);

export default function CorporateCardsPage() {
  const { hasRole } = useAuth();
  const canManage = hasRole(MANAGE_ROLES);
  const canAssign = hasRole(ASSIGN_ROLES);
  const canViewAll = hasRole(VIEW_ALL_ROLES);
  const isManager = hasRole(["Manager"]);

  // Opened from an employee's card request notification, either
  //   ?cardRequestFor=<employeeId>&tripType=CASH_ADVANCE&tripId=..   (asked from a cash advance), or
  //   ?cardRequestId=<id>                                             (asked for an upcoming trip, dates only).
  const [searchParams, setSearchParams] = useSearchParams();
  const cardRequestId = canAssign ? searchParams.get("cardRequestId") : null;
  const [plannedRequest, setPlannedRequest] = useState(null);
  useEffect(() => {
    if (!cardRequestId) {
      setPlannedRequest(null);
      return undefined;
    }
    let live = true;
    setPlannedRequest(null); // never show the previous request's employee while the next one loads
    corporateCardApi
      .cardRequest(cardRequestId)
      .then((data) => live && setPlannedRequest(data))
      .catch((err) => live && showStatusToast(errorMessage(err, "Could not open the card request."), "error"));
    return () => { live = false; };
  }, [cardRequestId]);
  const cardRequest = useMemo(() => {
    const employeeId = searchParams.get("cardRequestFor");
    if (canAssign && employeeId) {
      return { employeeId, tripType: searchParams.get("tripType"), tripId: searchParams.get("tripId") };
    }
    return plannedRequest ? { employeeId: plannedRequest.employeeId, planned: plannedRequest } : null;
  }, [searchParams, canAssign, plannedRequest]);
  const clearCardRequest = () => {
    const next = new URLSearchParams(searchParams);
    ["cardRequestFor", "tripType", "tripId", "cardRequestId"].forEach((k) => next.delete(k));
    setSearchParams(next, { replace: true });
  };

  const [cards, setCards] = useState([]);
  const [loading, setLoading] = useState(canViewAll);
  const [filter, setFilter] = useState(
    canAssign && (searchParams.get("cardRequestFor") || searchParams.get("cardRequestId")) ? "AVAILABLE" : "ALL"
  );
  const [search, setSearch] = useState("");

  const [myCards, setMyCards] = useState([]);
  const [teamCards, setTeamCards] = useState([]);

  const [cardModal, setCardModal] = useState(null); // { card | null }
  const [assignCard, setAssignCard] = useState(null);
  const [unassignCard, setUnassignCard] = useState(null);
  const [linkTripCard, setLinkTripCard] = useState(null); // held card whose trip link is being set
  const [statusChange, setStatusChange] = useState(null); // { card, status }
  const [expandedId, setExpandedId] = useState(null); // card whose assignment history is open under its row
  const [historyVersion, setHistoryVersion] = useState(0); // bumps after a change so the open history reloads
  const [deleteCard, setDeleteCard] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const loadCards = useCallback(async () => {
    if (!canViewAll) return;
    try {
      setLoading(true);
      const data = await corporateCardApi.list();
      setCards(Array.isArray(data) ? data : []);
    } catch (err) {
      showStatusToast(errorMessage(err, "Could not load corporate cards."), "error");
      setCards([]);
    } finally {
      setLoading(false);
    }
  }, [canViewAll]);

  // Employees' card requests waiting for a card (Admin / Finance / Finance Executive).
  const [pendingRequests, setPendingRequests] = useState([]);
  const loadRequests = useCallback(async () => {
    if (!canAssign) return;
    try {
      const data = await corporateCardApi.pendingRequests();
      setPendingRequests(Array.isArray(data) ? data : []);
    } catch {
      setPendingRequests([]);
    }
  }, [canAssign]);

  /** Open a waiting request: same as arriving from its notification (banner + prefilled Assign). */
  const openRequest = (r) => {
    const next = new URLSearchParams();
    if (r.kind === "UPCOMING_TRIP") {
      next.set("cardRequestId", r.requestId);
    } else {
      next.set("cardRequestFor", r.employeeId);
      next.set("tripType", r.kind);
      next.set("tripId", r.tripId);
    }
    setSearchParams(next, { replace: true });
    setFilter("AVAILABLE");
  };

  const loadMine = useCallback(async () => {
    try {
      const data = await corporateCardApi.myCards();
      setMyCards(Array.isArray(data) ? data : []);
    } catch {
      setMyCards([]);
    }
  }, []);

  const loadTeam = useCallback(async () => {
    if (!isManager) return;
    try {
      const data = await corporateCardApi.teamCards();
      setTeamCards(Array.isArray(data) ? data : []);
    } catch {
      setTeamCards([]);
    }
  }, [isManager]);

  useEffect(() => {
    loadCards();
    loadMine();
    loadTeam();
    loadRequests();
  }, [loadCards, loadMine, loadTeam, loadRequests]);

  const refreshAll = () => {
    setHistoryVersion((v) => v + 1);
    loadCards();
    loadMine();
    loadTeam();
    loadRequests();
  };

  const stats = useMemo(() => {
    const active = cards.filter((c) => c.status === "ACTIVE");
    return {
      total: cards.length,
      available: active.filter((c) => !c.currentHolder).length,
      assigned: cards.filter((c) => c.currentHolder).length,
      blocked: cards.filter((c) => c.status === "BLOCKED").length,
    };
  }, [cards]);

  const visibleCards = useMemo(() => {
    const q = search.trim().toLowerCase();
    return cards
      .filter((c) => {
        if (filter === "AVAILABLE") return c.status === "ACTIVE" && !c.currentHolder;
        if (filter === "ASSIGNED") return !!c.currentHolder;
        if (filter === "BLOCKED") return c.status === "BLOCKED";
        if (filter === "CLOSED") return c.status === "CLOSED";
        return true;
      })
      .filter((c) =>
        !q ||
        [c.nickname, c.issuingBank, c.network, c.lastFour, c.currentHolder?.employeeName, c.currentHolder?.employeeId]
          .filter(Boolean)
          .some((v) => String(v).toLowerCase().includes(q))
      );
  }, [cards, filter, search]);

  const handleDelete = async () => {
    if (!deleteCard) return;
    try {
      setDeleting(true);
      await corporateCardApi.remove(deleteCard.cardId);
      showStatusToast("Card deleted.", "success");
      setDeleteCard(null);
      refreshAll();
    } catch (err) {
      showStatusToast(errorMessage(err, "Could not delete the card."), "error", 8000);
    } finally {
      setDeleting(false);
    }
  };

  const breadcrumbs = [
    { label: "Expense Management", to: "/expense-management/dashboard" },
    { label: "Corporate Cards" },
  ];

  return (
    <div className="space-y-4">
      <Breadcrumb items={breadcrumbs} />

      <div className="flex flex-col gap-4 rounded-xl border border-gray-200 bg-white p-4 shadow-sm sm:p-5 lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0">
          <h1 className="text-xl font-bold text-[#0a174e]">Corporate Cards</h1>
          <p className="mt-1 text-sm text-gray-500">
            {canManage
              ? "Register company cards, hand them to travellers and take them back. Card spend is paid by the company and never reimbursed."
              : canAssign
                ? "Every company card and who holds it. You can edit, assign and unassign cards; only Admin and Finance can add, block, close or delete them."
                : canViewAll
                ? "Every company card and who holds it. Only Admin and Finance can change cards."
                : "The company cards assigned to you. Choose one under “How did you pay?” when you add a company-card expense."}
          </p>
        </div>
        {canManage && (
          <Button onClick={() => setCardModal({ card: null })} variant="primary" size="medium" className="w-full whitespace-nowrap shadow-sm sm:w-auto">
            <Plus size={16} /> Add card
          </Button>
        )}
      </div>

      {cardRequest && <CardRequestBanner request={cardRequest} onDismiss={clearCardRequest} />}

      {canAssign && pendingRequests.length > 0 && (
        <CardRequestsPanel
          requests={pendingRequests}
          activeKey={searchParams.get("cardRequestId") || searchParams.get("tripId")}
          onOpen={openRequest}
        />
      )}

      {canViewAll && <HowItWorks />}

      {canViewAll && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatTile label="All cards" value={stats.total} />
          <StatTile label="Available to assign" value={stats.available} tone="emerald" />
          <StatTile label="With an employee" value={stats.assigned} tone="indigo" />
          <StatTile label="Blocked" value={stats.blocked} tone="amber" />
        </div>
      )}

      {canViewAll && (
        <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
          <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Filter cards">
              {FILTERS.map((f) => (
                <button
                  key={f.key}
                  type="button"
                  role="tab"
                  aria-selected={filter === f.key}
                  onClick={() => setFilter(f.key)}
                  className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                    filter === f.key ? "bg-[#0a174e] text-white" : "bg-gray-100 text-gray-600 hover:bg-gray-200"
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by nickname, bank, last 4 digits or holder..."
              className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm outline-none focus:border-[#0A0082] focus:ring-2 focus:ring-[#0A0082]/20 lg:max-w-sm"
            />
          </div>

          {loading ? (
            <div className="py-16"><LoadingSpinner text="Loading corporate cards..." /></div>
          ) : visibleCards.length === 0 ? (
            <EmptyState
              title={cards.length === 0 ? "No corporate cards yet" : "No cards match"}
              text={cards.length === 0
                ? canManage ? "Add the first company card. You only need its last 4 digits." : "Admin or Finance has not added any cards."
                : "Try another filter or search."}
            />
          ) : (
            <div className="w-full overflow-x-auto rounded-lg border border-gray-100">
              <table className="min-w-full divide-y divide-gray-100 text-sm">
                <thead className="bg-gray-50 text-left text-[11px] font-semibold uppercase tracking-wide text-gray-500">
                  <tr>
                    <th className="px-3 py-2.5">Card</th>
                    <th className="px-3 py-2.5">Type</th>
                    <th className="px-3 py-2.5">Held by</th>
                    <th className="px-3 py-2.5">Liability account</th>
                    <th className="px-3 py-2.5">Status</th>
                    <th className="px-3 py-2.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 bg-white">
                  {visibleCards.map((card) => {
                    const expanded = expandedId === card.cardId;
                    const toggle = () => setExpandedId(expanded ? null : card.cardId);
                    return (
                    <React.Fragment key={card.cardId}>
                    <tr
                      className={`cursor-pointer align-middle ${expanded ? "bg-indigo-50/40" : "hover:bg-gray-50/60"}`}
                      onClick={(e) => { if (!e.target.closest("button, a, input")) toggle(); }}
                      aria-expanded={expanded}
                    >
                      <td className="px-3 py-3">
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={toggle}
                            aria-label={expanded ? "Hide assignment history" : "Show assignment history"}
                            title={expanded ? "Hide assignment history" : "Show assignment history"}
                            className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded text-gray-500 hover:bg-gray-100"
                          >
                            {expanded ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                          </button>
                          <CardIdentity card={card} />
                        </div>
                      </td>
                      <td className="px-3 py-3 text-xs text-gray-600">
                        {CARD_TYPES.find((t) => t.value === card.cardType)?.label || card.cardType}
                      </td>
                      <td className="px-3 py-3">
                        {card.currentHolder ? (
                          <div className="text-xs">
                            <p className="font-semibold text-gray-800">{card.currentHolder.employeeName || card.currentHolder.employeeId}</p>
                            <p className="text-gray-500">since {formatCardDate(card.currentHolder.assignedFrom)}</p>
                            <HolderTrip holder={card.currentHolder} />
                          </div>
                        ) : (
                          <span className="text-xs text-gray-400">{card.status === "ACTIVE" ? "With Finance (available)" : "—"}</span>
                        )}
                      </td>
                      <td className="px-3 py-3 text-xs text-gray-600">
                        {card.glAccountCode ? `${card.glAccountCode} · ${card.glAccountName}` : "—"}
                      </td>
                      <td className="px-3 py-3">
                        <StatusPill status={card.status} />
                        {card.statusReason && card.status !== "ACTIVE" && (
                          <p className="mt-1 max-w-[180px] truncate text-[11px] text-gray-400" title={card.statusReason}>{card.statusReason}</p>
                        )}
                      </td>
                      <td className="px-3 py-3">
                        <div className="flex items-center justify-end gap-1">
                          {canAssign && card.status === "ACTIVE" && !card.currentHolder && (
                            <Button type="button" variant="primary" size="small" className="h-8 whitespace-nowrap px-2.5 text-xs" onClick={() => setAssignCard(card)}>
                              <UserCheck size={14} /> Assign
                            </Button>
                          )}
                          {canAssign && card.currentHolder && (
                            <Button type="button" variant="outline" size="small" className="h-8 whitespace-nowrap px-2.5 text-xs" onClick={() => setLinkTripCard(card)}>
                              <Link2 size={14} /> {card.currentHolder.trip ? "Change trip" : "Link trip"}
                            </Button>
                          )}
                          {canAssign && card.currentHolder && (
                            <Button type="button" variant="outline" size="small" className="h-8 whitespace-nowrap px-2.5 text-xs" onClick={() => setUnassignCard(card)}>
                              <UserMinus size={14} /> Unassign
                            </Button>
                          )}
                          {canAssign && card.status !== "CLOSED" && (
                            <IconAction title="Edit card" onClick={() => setCardModal({ card })} className="text-blue-600 hover:bg-blue-50">
                              <Pencil size={16} />
                            </IconAction>
                          )}
                          {canManage && card.status === "ACTIVE" && (
                            <IconAction title="Block card (lost or misused)" onClick={() => setStatusChange({ card, status: "BLOCKED" })} className="text-amber-600 hover:bg-amber-50">
                              <Ban size={16} />
                            </IconAction>
                          )}
                          {canManage && card.status === "BLOCKED" && (
                            <IconAction title="Reactivate card" onClick={() => setStatusChange({ card, status: "ACTIVE" })} className="text-emerald-600 hover:bg-emerald-50">
                              <RotateCcw size={16} />
                            </IconAction>
                          )}
                          {canManage && card.status !== "CLOSED" && (
                            <IconAction
                              title={card.currentHolder ? "Unassign the card before closing it" : "Close card permanently"}
                              disabled={!!card.currentHolder}
                              onClick={() => setStatusChange({ card, status: "CLOSED" })}
                              className="text-gray-600 hover:bg-gray-100"
                            >
                              <Lock size={16} />
                            </IconAction>
                          )}
                          {canManage && card.status !== "CLOSED" && (
                            <IconAction title="Delete card (only if never assigned or used)" onClick={() => setDeleteCard(card)} className="text-red-600 hover:bg-red-50">
                              <Trash2 size={16} />
                            </IconAction>
                          )}
                        </div>
                      </td>
                    </tr>
                    {expanded && (
                      <tr className="bg-indigo-50/20">
                        <td colSpan={6} className="px-4 pb-4 pt-1">
                          <AssignmentHistory card={card} version={historyVersion} />
                        </td>
                      </tr>
                    )}
                    </React.Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {isManager && (
        <section className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
          <h2 className="flex items-center gap-2 text-sm font-bold text-[#0a174e]"><Users size={16} /> Cards my team holds</h2>
          <p className="mt-0.5 text-xs text-gray-500">So you know which card an expense was paid with when you approve it. Only Finance can assign cards.</p>
          {teamCards.length === 0 ? (
            <p className="mt-3 rounded-lg bg-gray-50 px-3 py-4 text-center text-xs text-gray-500">No one in your team holds a company card right now.</p>
          ) : (
            <ul className="mt-3 divide-y divide-gray-100">
              {teamCards.map((c) => (
                <li key={c.cardId} className="flex flex-col gap-1 py-2.5 sm:flex-row sm:items-center sm:justify-between">
                  <CardIdentity card={c} />
                  <div className="text-xs text-gray-600 sm:text-right">
                    <p><b>{c.currentHolder?.employeeName || c.currentHolder?.employeeId}</b> since {formatCardDate(c.currentHolder?.assignedFrom)}</p>
                    <HolderTrip holder={c.currentHolder} />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      <MyCardsSection cards={myCards} />

      {cardModal && (
        <CardFormModal card={cardModal.card} onClose={() => setCardModal(null)} onSaved={() => { setCardModal(null); refreshAll(); }} />
      )}
      {assignCard && (
        <AssignModal
          card={assignCard}
          prefill={cardRequest}
          onClose={() => setAssignCard(null)}
          onSaved={() => { setAssignCard(null); if (cardRequest) clearCardRequest(); refreshAll(); }}
        />
      )}
      {linkTripCard && (
        <LinkTripModal card={linkTripCard} onClose={() => setLinkTripCard(null)} onSaved={() => { setLinkTripCard(null); refreshAll(); }} />
      )}
      {unassignCard && (
        <UnassignModal card={unassignCard} onClose={() => setUnassignCard(null)} onSaved={() => { setUnassignCard(null); refreshAll(); }} />
      )}
      {statusChange && (
        <StatusModal {...statusChange} onClose={() => setStatusChange(null)} onSaved={() => { setStatusChange(null); refreshAll(); }} />
      )}

      <ConfirmationModal
        isOpen={!!deleteCard}
        title="Delete corporate card"
        message={`Delete "${deleteCard?.nickname}" (${deleteCard?.maskedNumber})? Only a card that was never assigned or used on an expense can be deleted. Otherwise close it, so its history is kept.`}
        confirmText="Delete card"
        cancelText="Cancel"
        onConfirm={handleDelete}
        onCancel={() => setDeleteCard(null)}
        isLoading={deleting}
        variant="danger"
      />
    </div>
  );
}

// ---------------------------------------------------------------------------------------------- sections

const REQUEST_KIND_LABELS = { UPCOMING_TRIP: "Upcoming trip", CASH_ADVANCE: "Cash advance", EXPENSE_REPORT: "Expense report" };

/** Finance: employees' card requests still waiting for a card, oldest first. "Assign a card" opens the request. */
function CardRequestsPanel({ requests, activeKey, onOpen }) {
  return (
    <section className="rounded-xl border border-amber-200 bg-white p-4 shadow-sm">
      <h2 className="flex items-center gap-2 text-sm font-bold text-[#0a174e]">
        <UserCheck size={16} /> Card requests
        <span className={`${pillClass} bg-amber-50 text-amber-700 ring-amber-600/20`}>{requests.length} waiting</span>
      </h2>
      <p className="mt-0.5 text-xs text-gray-500">
        Employees asking for a company card before a trip. A request leaves this list once a card is assigned for it,
        or when its trip ends.
      </p>
      <div className="mt-3 w-full overflow-x-auto rounded-lg border border-gray-100">
        <table className="min-w-full divide-y divide-gray-100 text-sm">
          <thead className="bg-gray-50 text-left text-[11px] font-semibold uppercase tracking-wide text-gray-500">
            <tr>
              <th className="px-3 py-2">Employee</th>
              <th className="px-3 py-2">Trip</th>
              <th className="px-3 py-2">Dates</th>
              <th className="px-3 py-2">Asked on</th>
              <th className="px-3 py-2 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100 bg-white">
            {requests.map((r) => {
              const active = activeKey && activeKey === r.requestId;
              return (
                <tr key={`${r.kind}:${r.requestId}`} className={`align-top ${active ? "bg-indigo-50/50" : ""}`}>
                  <td className="px-3 py-2.5 text-xs">
                    <p className="font-semibold text-gray-800">{r.employeeName || r.employeeId}</p>
                    <p className="text-gray-500">{r.employeeId}</p>
                  </td>
                  <td className="max-w-[280px] px-3 py-2.5 text-xs">
                    <p className="truncate font-medium text-gray-800" title={r.title}>{r.title}</p>
                    <p className="text-gray-500">{REQUEST_KIND_LABELS[r.kind] || r.kind}</p>
                    {r.note && <p className="mt-0.5 truncate italic text-gray-500" title={r.note}>“{r.note}”</p>}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2.5 text-xs text-gray-600">
                    {formatCardDate(r.startDate)} – {formatCardDate(r.endDate)}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2.5 text-xs text-gray-600">
                    {formatCardDate((r.requestedAt || "").slice(0, 10))}
                  </td>
                  <td className="px-3 py-2.5 text-right">
                    <Button type="button" variant={active ? "outline" : "primary"} size="small" className="h-8 whitespace-nowrap px-2.5 text-xs" onClick={() => onOpen(r)}>
                      {active ? "Selected" : "Assign a card"}
                    </Button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

/** Shown when Finance opens the page from an employee's card request: who asked, for which trip, and what to do. */
function CardRequestBanner({ request, onDismiss }) {
  const { data: employees = [] } = useEmployeeList();
  const [trip, setTrip] = useState(null);
  const planned = request.planned;

  useEffect(() => {
    if (planned) return undefined;
    let live = true;
    corporateCardApi
      .tripOptions(request.employeeId)
      .then((data) => live && setTrip((data || []).find((t) => t.type === request.tripType && t.id === request.tripId) || null))
      .catch(() => live && setTrip(null));
    return () => { live = false; };
  }, [planned, request.employeeId, request.tripType, request.tripId]);

  const name = planned?.employeeName || employees.find((e) => e.employeeId === request.employeeId)?.name || request.employeeId;

  if (planned) {
    return (
      <div className="flex flex-col gap-3 rounded-xl border border-indigo-200 bg-indigo-50 p-4 text-sm text-indigo-900 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex min-w-0 items-start gap-3">
          <CreditCard size={18} className="mt-0.5 shrink-0" />
          <div className="min-w-0">
            <p className="font-semibold">{name} requested a company card for an upcoming trip</p>
            <p className="mt-0.5 text-indigo-800">
              <span className="font-medium">{planned.purpose}</span> ({formatCardDate(planned.startDate)} – {formatCardDate(planned.endDate)}).
              {planned.note ? <> Note: “{planned.note}”.</> : null}
            </p>
            <p className="mt-1 text-indigo-800">
              {planned.assignedCard
                ? <>Already handled: <span className="font-medium">{planned.assignedCard}</span> was assigned for these dates.</>
                : <>Click <span className="font-medium">Assign</span> on an available card; the employee and dates are filled in. No trip link is needed: the expense report they raise after the trip can use the card.</>}
            </p>
          </div>
        </div>
        <Button type="button" variant="outline" size="small" onClick={onDismiss} className="shrink-0 bg-white">Dismiss</Button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3 rounded-xl border border-indigo-200 bg-indigo-50 p-4 text-sm text-indigo-900 sm:flex-row sm:items-start sm:justify-between">
      <div className="flex min-w-0 items-start gap-3">
        <CreditCard size={18} className="mt-0.5 shrink-0" />
        <div className="min-w-0">
          <p className="font-semibold">{name} requested a company card</p>
          <p className="mt-0.5 text-indigo-800">
            {trip
              ? <>For trip <span className="font-medium">{tripLabel(trip)}</span>{tripDates(trip) ? ` (${tripDates(trip)})` : ""}. </>
              : "The trip is no longer open, so assign without a trip or check with the employee. "}
            Click <span className="font-medium">Assign</span> on an available card; the employee and trip are filled in.
          </p>
        </div>
      </div>
      <Button type="button" variant="outline" size="small" onClick={onDismiss} className="shrink-0 bg-white">Dismiss</Button>
    </div>
  );
}

function HowItWorks() {
  const steps = [
    { icon: <Plus size={14} />, title: "1. Add the card", text: "Bank, network and the last 4 digits only." },
    { icon: <UserCheck size={14} />, title: "2. Assign before the trip", text: "Pick the employee and their trip (report or cash advance); dates fill in from the trip." },
    { icon: <CreditCard size={14} />, title: "3. Employee selects it", text: "On that trip's expenses: How did you pay? → Company card → the card." },
    { icon: <UserMinus size={14} />, title: "4. Unassign on return", text: "The card is free for the next traveller; history is kept." },
  ];
  return (
    <div className="grid gap-2 rounded-xl border border-indigo-100 bg-indigo-50/40 p-3 sm:grid-cols-2 lg:grid-cols-4">
      {steps.map((s) => (
        <div key={s.title} className="flex gap-2 rounded-lg bg-white/70 p-2.5">
          <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-indigo-100 text-indigo-700">{s.icon}</span>
          <div>
            <p className="text-xs font-semibold text-[#0a174e]">{s.title}</p>
            <p className="text-[11px] text-gray-600">{s.text}</p>
          </div>
        </div>
      ))}
    </div>
  );
}

const TONES = {
  gray: "text-[#0a174e]",
  emerald: "text-emerald-700",
  indigo: "text-indigo-700",
  amber: "text-amber-700",
};

function StatTile({ label, value, tone = "gray" }) {
  return (
    <div className="rounded-xl border border-gray-200 bg-white p-3 shadow-sm">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-500">{label}</p>
      <p className={`mt-1 text-2xl font-bold tabular-nums ${TONES[tone]}`}>{value}</p>
    </div>
  );
}

function EmptyState({ title, text }) {
  return (
    <div className="flex flex-col items-center justify-center py-14 text-center">
      <CreditCard className="mb-3 h-10 w-10 text-gray-300" />
      <h2 className="text-sm font-semibold text-gray-700">{title}</h2>
      <p className="mt-1 max-w-sm text-xs text-gray-400">{text}</p>
    </div>
  );
}

function MyCardsSection({ cards }) {
  const current = cards.filter((c) => c.current);
  const past = cards.filter((c) => !c.current);
  const [requests, setRequests] = useState([]);
  const [requestOpen, setRequestOpen] = useState(false);

  const loadRequests = useCallback(() => {
    corporateCardApi
      .myUpcomingTripRequests()
      .then((data) => setRequests(Array.isArray(data) ? data : []))
      .catch(() => setRequests([]));
  }, []);
  useEffect(() => { loadRequests(); }, [loadRequests]);

  return (
    <section className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <h2 className="flex items-center gap-2 text-sm font-bold text-[#0a174e]"><CreditCard size={16} /> My cards</h2>
          <p className="mt-0.5 text-xs text-gray-500">
            Use a company card only for business expenses. When you add the expense, choose <b>Company card</b> under “How did you pay?” and
            then the card. It is not added to your reimbursement. A card given for a trip can only be used on that trip's expense report.
          </p>
        </div>
        <Button type="button" variant="primary" size="small" onClick={() => setRequestOpen(true)} className="w-full shrink-0 whitespace-nowrap sm:w-auto">
          <Plus size={14} /> Request card for a trip
        </Button>
      </div>

      {requests.length > 0 && (
        <div className="mt-3 space-y-1.5">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-400">My card requests</p>
          {requests.map((r) => (
            <div key={r.requestId} className="flex flex-col gap-1 rounded-lg border border-gray-100 bg-gray-50 px-3 py-2 text-xs sm:flex-row sm:items-center sm:justify-between">
              <span className="min-w-0 truncate text-gray-700">
                <span className="font-medium">{r.purpose}</span> · {formatCardDate(r.startDate)} – {formatCardDate(r.endDate)}
              </span>
              <span className={`${pillClass} shrink-0 ${r.assignedCard ? "bg-emerald-50 text-emerald-700 ring-emerald-600/20" : "bg-amber-50 text-amber-700 ring-amber-600/20"}`}>
                {r.assignedCard ? `Card assigned: ${r.assignedCard}` : `Waiting for Finance · asked ${formatCardDate((r.requestedAt || "").slice(0, 10))}`}
              </span>
            </div>
          ))}
        </div>
      )}

      {cards.length === 0 ? (
        <p className="mt-3 rounded-lg bg-gray-50 px-3 py-4 text-center text-xs text-gray-500">
          No company card has been assigned to you. Going on a trip? Click <b>Request card for a trip</b> before you
          travel, or use <b>Request company card</b> on the trip's cash advance.
        </p>
      ) : (
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {[...current, ...past].map((c) => (
            <div
              key={c.assignmentId}
              className={`rounded-xl p-4 text-white shadow-sm ${c.current && c.cardStatus === "ACTIVE" ? "bg-gradient-to-br from-[#0a174e] to-indigo-600" : "bg-gradient-to-br from-gray-500 to-gray-400"}`}
            >
              <div className="flex items-start justify-between gap-2">
                <p className="text-sm font-semibold">{c.nickname}</p>
                <span className="rounded-full bg-white/20 px-2 py-0.5 text-[10px] font-semibold">
                  {c.current ? (c.cardStatus === "ACTIVE" ? "With you" : c.cardStatus) : "Returned"}
                </span>
              </div>
              <p className="mt-4 font-mono text-lg tracking-widest">{c.maskedNumber}</p>
              {c.trip && (
                <p className="mt-1 truncate text-[11px] text-white/90" title={`${tripLabel(c.trip)} ${tripDates(c.trip)}`}>
                  For trip: {tripLabel(c.trip)}
                </p>
              )}
              {c.current && c.expectedReturnDate && (
                <p className="text-[11px] text-white/80">Return to Finance by {formatCardDate(c.expectedReturnDate)}</p>
              )}
              <div className="mt-2 flex items-end justify-between text-[11px] text-white/80">
                <span>{c.issuingBank} · {c.network}</span>
                <span>
                  {formatCardDate(c.assignedFrom)} – {c.assignedTo ? formatCardDate(c.assignedTo) : "now"}
                </span>
              </div>
            </div>
          ))}
        </div>
      )}

      {requestOpen && (
        <UpcomingTripRequestModal onClose={() => setRequestOpen(false)} onSent={() => { setRequestOpen(false); loadRequests(); }} />
      )}
    </section>
  );
}

// ---------------------------------------------------------------------------------------------- modals

/**
 * Employee: ask Finance for a card before a trip. The expense report comes after the trip, so either pick the trip's
 * cash advance (the card is then linked to it) or give the dates and purpose.
 */
function UpcomingTripRequestModal({ onClose, onSent }) {
  const [form, setForm] = useState({ startDate: "", endDate: "", purpose: "", note: "" });
  const [advances, setAdvances] = useState(null); // null = loading
  const [advanceId, setAdvanceId] = useState(""); // "" = no cash advance for this trip
  const [errors, setErrors] = useState({});
  const [sending, setSending] = useState(false);
  const onInput = (e) => {
    const { name, value } = e.target;
    setForm((p) => ({ ...p, [name]: value }));
    setErrors((p) => ({ ...p, [name]: "" }));
  };

  useEffect(() => {
    let live = true;
    corporateCardApi
      .requestableAdvances()
      .then((data) => live && setAdvances(Array.isArray(data) ? data : []))
      .catch(() => live && setAdvances([]));
    return () => { live = false; };
  }, []);

  const advance = useMemo(() => (advances || []).find((a) => a.id === advanceId) || null, [advances, advanceId]);

  // Picking an advance shows its dates and title (read only); clearing it gives the fields back to the employee.
  const chooseAdvance = (id) => {
    setAdvanceId(id);
    setErrors({});
    const a = (advances || []).find((x) => x.id === id);
    setForm((p) => (a
      ? { ...p, startDate: a.startDate || "", endDate: a.endDate || "", purpose: tripLabel(a) }
      : { ...p, startDate: "", endDate: "", purpose: "" }));
  };

  const submit = async (ev) => {
    ev.preventDefault();
    if (advance) {
      try {
        setSending(true);
        await corporateCardApi.requestCard({ tripType: "CASH_ADVANCE", tripId: advance.id, note: form.note.trim() || null });
        showStatusToast(`Finance has been asked for a company card for ${tripLabel(advance)}.`, "success");
        onSent();
      } catch (err) {
        showStatusToast(errorMessage(err, "Could not send the request."), "error", 8000);
      } finally {
        setSending(false);
      }
      return;
    }
    const e = {};
    if (!form.startDate) e.startDate = "Choose the first day of the trip.";
    if (!form.endDate) e.endDate = "Choose the last day of the trip.";
    else if (form.endDate < todayIso()) e.endDate = "This trip has already ended. Cards are requested before the trip.";
    if (form.startDate && form.endDate && form.endDate < form.startDate) e.endDate = "The trip can't end before it starts.";
    if (!form.purpose.trim()) e.purpose = "Say where and why, e.g. Client visit, Pune.";
    setErrors(e);
    if (Object.keys(e).length) return;
    try {
      setSending(true);
      await corporateCardApi.requestUpcomingTrip({
        startDate: form.startDate,
        endDate: form.endDate,
        purpose: form.purpose.trim(),
        note: form.note.trim() || null,
      });
      showStatusToast("Finance has been asked for a company card for your trip.", "success");
      onSent();
    } catch (err) {
      showStatusToast(errorMessage(err, "Could not send the request."), "error", 8000);
    } finally {
      setSending(false);
    }
  };

  return (
    <Modal
      isOpen
      onClose={() => !sending && onClose()}
      title="Request a company card for a trip"
      subtitle="Ask before you travel. Finance chooses the card and hands it to you."
      size="md"
      fullScreenMobile
      closeOnBackdrop={false}
      footer={<ModalFooter onCancel={onClose} submitting={sending} formId="upcoming-trip-card-form" label="Send request" />}
    >
      <form id="upcoming-trip-card-form" onSubmit={submit} className="space-y-4 py-2">
        <div className="space-y-1">
          <label htmlFor="request-advance" className="block text-sm font-medium text-gray-700">Cash advance for this trip (optional)</label>
          <select
            id="request-advance"
            value={advanceId}
            onChange={(e) => chooseAdvance(e.target.value)}
            disabled={sending || advances === null}
            className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm outline-none focus:border-[#0A0082] focus:ring-2 focus:ring-[#0A0082]/20"
          >
            <option value="">
              {advances === null ? "Loading your cash advances..." : advances.length === 0 ? "You have no open cash advance" : "No cash advance - I'll enter the trip dates"}
            </option>
            {(advances || []).map((a) => (
              <option key={a.id} value={a.id}>
                {tripLabel(a)}{tripDates(a) ? ` (${tripDates(a)})` : ""}
              </option>
            ))}
          </select>
          <p className="text-xs text-gray-500">
            {advance
              ? "The card will be linked to this advance. Raise your expense report against it after the trip."
              : "Pick the trip's cash advance to link the card to it, or leave this empty and enter the dates."}
          </p>
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <FormInput label="Trip starts" name="startDate" type="date" value={form.startDate} onChange={onInput} requiredMark={!advance}
            error={errors.startDate} disabled={sending || !!advance} />
          <FormInput label="Trip ends" name="endDate" type="date" value={form.endDate} onChange={onInput} requiredMark={!advance}
            min={form.startDate || todayIso()} error={errors.endDate} disabled={sending || !!advance} />
        </div>
        <FormInput label="Purpose" name="purpose" value={form.purpose} onChange={onInput} requiredMark={!advance} maxLength={200}
          placeholder="e.g. Client visit, Pune" error={errors.purpose} disabled={sending || !!advance} />
        <FormTextArea label="Note for Finance (optional)" name="note" value={form.note} onChange={onInput} maxLength={500}
          placeholder="e.g. Hotel and flights to be booked on the card" disabled={sending} />
        <p className="rounded-lg bg-indigo-50 px-3 py-2 text-xs text-indigo-900">
          After the trip, add the card expenses to your expense report as usual (How did you pay? → Company card).
          Card spend is paid by the company: it is not reimbursed to you and does not use up your cash advance.
        </p>
      </form>
    </Modal>
  );
}

function ModalFooter({ onCancel, submitting, formId, label, variant = "primary" }) {
  return (
    <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
      <Button type="button" variant="outline" onClick={onCancel} disabled={submitting} className="w-full sm:w-auto">Cancel</Button>
      <Button type="submit" form={formId} variant={variant} loading={submitting} loadingText="Saving..." disabled={submitting} className="w-full sm:w-auto">
        {label}
      </Button>
    </div>
  );
}

function CardFormModal({ card, onClose, onSaved }) {
  const editing = !!card;
  const [form, setForm] = useState(() =>
    card
      ? {
          nickname: card.nickname || "",
          issuingBank: card.issuingBank || "",
          network: card.network || "VISA",
          lastFour: card.lastFour || "",
          cardType: card.cardType || "SHARED_POOL",
          glAccountId: card.glAccountId || "",
          currencyId: card.currencyId || "",
          creditLimit: card.creditLimit != null ? String(card.creditLimit) : "",
          notes: card.notes || "",
        }
      : emptyCardForm
  );
  const [errors, setErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [glAccounts, setGlAccounts] = useState([]);
  const [currencies, setCurrencies] = useState([]);

  useEffect(() => {
    api
      .get("/xms/admin/gl-accounts/active", { baseURL: XMS_BASE_URL, headers: { Authorization: `Bearer ${localStorage.getItem("token")}` } })
      .then((res) => setGlAccounts(res.data?.data || res.data || []))
      .catch(() => setGlAccounts([]));
    lookupService.getActiveCurrencies().then(setCurrencies).catch(() => setCurrencies([]));
  }, []);

  const set = (name, value) => {
    setForm((prev) => ({ ...prev, [name]: value }));
    if (errors[name]) setErrors((prev) => ({ ...prev, [name]: "" }));
  };
  const onInput = (e) => set(e.target.name, e.target.value);

  const validate = () => {
    const e = {};
    if (!form.nickname.trim()) e.nickname = "Give the card a name people will recognise, e.g. “Travel Pool Card 2”.";
    if (!form.issuingBank.trim()) e.issuingBank = "Issuing bank is required.";
    if (!/^\d{4}$/.test(form.lastFour)) e.lastFour = "Enter exactly the last 4 digits printed on the card.";
    if (!form.glAccountId) e.glAccountId = "Choose the corporate card liability account.";
    if (form.creditLimit && !(Number(form.creditLimit) > 0)) e.creditLimit = "Credit limit must be greater than 0.";
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const submit = async (ev) => {
    ev.preventDefault();
    if (!validate()) return;
    const payload = {
      nickname: form.nickname.trim(),
      issuingBank: form.issuingBank.trim(),
      network: form.network,
      lastFour: form.lastFour,
      cardType: form.cardType,
      glAccountId: form.glAccountId,
      currencyId: form.currencyId || null,
      creditLimit: form.creditLimit ? Number(form.creditLimit) : null,
      notes: form.notes.trim() || null,
    };
    try {
      setSubmitting(true);
      if (editing) await corporateCardApi.update(card.cardId, payload);
      else await corporateCardApi.create(payload);
      showStatusToast(editing ? "Card updated." : "Card added. Assign it to an employee before their trip.", "success");
      onSaved();
    } catch (err) {
      showStatusToast(errorMessage(err, "Could not save the card."), "error", 8000);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen
      onClose={onClose}
      title={editing ? "Edit corporate card" : "Add corporate card"}
      subtitle={editing ? card.nickname : "Register a company card so it can be assigned to employees."}
      size="lg"
      fullScreenMobile
      closeOnBackdrop={false}
      footer={<ModalFooter onCancel={onClose} submitting={submitting} formId="corporate-card-form" label={editing ? "Save changes" : "Add card"} />}
    >
      <form id="corporate-card-form" onSubmit={submit} className="space-y-4 py-2">
        <div className="flex gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
          <ShieldAlert size={16} className="mt-0.5 shrink-0" />
          <span>Enter only the <b>last 4 digits</b>. Never type the full card number, CVV or expiry date anywhere in this system.</span>
        </div>

        <FormInput label="Card nickname" name="nickname" value={form.nickname} onChange={onInput} requiredMark error={errors.nickname}
          placeholder="e.g. Travel Pool Card 2" maxLength={100} disabled={submitting} />

        <div className="grid gap-4 sm:grid-cols-2">
          <FormInput label="Issuing bank" name="issuingBank" value={form.issuingBank} onChange={onInput} requiredMark error={errors.issuingBank}
            placeholder="e.g. HDFC Bank" maxLength={100} disabled={submitting} />
          <FormSelect label="Network" name="network" value={form.network} onChange={onInput} options={CARD_NETWORKS} required disabled={submitting} />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <FormInput label="Last 4 digits" name="lastFour" value={form.lastFour} requiredMark error={errors.lastFour}
            onChange={(e) => set("lastFour", e.target.value.replace(/\D/g, "").slice(0, 4))}
            placeholder="4321" inputMode="numeric" maxLength={4} autoComplete="off" disabled={submitting} />
          <FormInput label="Credit limit (optional)" name="creditLimit" type="number" min="0" step="0.01" value={form.creditLimit}
            onChange={onInput} error={errors.creditLimit} placeholder="e.g. 200000" disabled={submitting} onWheel={(e) => e.currentTarget.blur()} />
        </div>

        <fieldset>
          <legend className="mb-1.5 text-sm font-medium text-gray-700">Card type <span className="text-red-500">*</span></legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {CARD_TYPES.map((t) => (
              <label key={t.value} className={`flex cursor-pointer gap-2 rounded-lg border p-3 transition ${form.cardType === t.value ? "border-[#0A0082] bg-indigo-50/50" : "border-gray-200 hover:border-gray-300"}`}>
                <input type="radio" name="cardType" value={t.value} checked={form.cardType === t.value} onChange={onInput} className="mt-0.5" disabled={submitting} />
                <span>
                  <span className="block text-sm font-semibold text-gray-800">{t.label}</span>
                  <span className="block text-xs text-gray-500">{t.hint}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>

        <div className="grid gap-4 sm:grid-cols-2">
          <FormSelect label="Liability GL account" name="glAccountId" value={form.glAccountId} onChange={onInput} required anchorOptions
            error={errors.glAccountId} placeholder="Select account" disabled={submitting}
            options={glAccounts.map((g) => ({ value: g.glAccountId, label: `${g.glAccountCode} · ${g.glAccountName}` }))} />
          <FormSelect label="Billing currency (optional)" name="currencyId" value={form.currencyId} onChange={onInput} anchorOptions
            placeholder="Select currency" disabled={submitting}
            options={[{ value: "", label: "Not set" }, ...currencies.map((c) => ({ value: c.currencyId, label: `${c.currencyCode} · ${c.currencyName}` }))]} />
        </div>

        <FormTextArea label="Notes (optional)" name="notes" value={form.notes} onChange={onInput} maxLength={500} disabled={submitting}
          placeholder="e.g. Kept in the Finance safe, 2nd floor" />
      </form>
    </Modal>
  );
}

function AssignModal({ card, prefill, onClose, onSaved }) {
  const { data: employees = [], isLoading } = useEmployeeList();
  const planned = prefill?.planned;
  const [employee, setEmployee] = useState(null);
  // An upcoming-trip request fills the dates in (hand-over no earlier than today) and leaves the trip empty.
  const [assignedFrom, setAssignedFrom] = useState(() =>
    planned?.startDate && planned.startDate > todayIso() ? planned.startDate : todayIso()
  );
  const [expectedReturnDate, setExpectedReturnDate] = useState(planned?.endDate || "");
  const [notes, setNotes] = useState(planned?.purpose ? `Requested for: ${planned.purpose}`.slice(0, 500) : "");
  const [trips, setTrips] = useState(null); // null = not loaded (no employee yet)
  const [tripKey, setTripKey] = useState(""); // `${type}:${id}`, "" = no trip
  const [errors, setErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);

  const options = useMemo(
    () => employees.map((e) => ({ value: e.employeeId, label: `${e.name || e.employeeId} (${e.employeeId})${e.email ? ` · ${e.email}` : ""}` })),
    [employees]
  );

  // The chosen employee's open trips (expense reports and cash advances).
  useEffect(() => {
    setTripKey("");
    if (!employee) {
      setTrips(null);
      return undefined;
    }
    let live = true;
    setTrips(null);
    corporateCardApi
      .tripOptions(employee.value)
      .then((data) => live && setTrips(Array.isArray(data) ? data : []))
      .catch(() => live && setTrips([]));
    return () => { live = false; };
  }, [employee]);

  const trip = useMemo(() => (trips || []).find((t) => `${t.type}:${t.id}` === tripKey) || null, [trips, tripKey]);

  const chooseTrip = (key) => {
    setTripKey(key);
    const t = (trips || []).find((x) => `${x.type}:${x.id}` === key);
    if (!t) return;
    // The card is handed over for the trip: start no earlier than today's hand-over unless the trip started already.
    if (t.startDate) setAssignedFrom(t.startDate < todayIso() ? todayIso() : t.startDate);
    if (t.endDate) setExpectedReturnDate(t.endDate);
  };

  // From an employee's card request: pick that employee once the list loads, then their trip once it loads.
  const pendingEmployee = useRef(prefill?.employeeId || null);
  const pendingTrip = useRef(prefill?.tripType && prefill?.tripId ? `${prefill.tripType}:${prefill.tripId}` : "");
  useEffect(() => {
    if (!pendingEmployee.current || options.length === 0) return;
    const match = options.find((o) => o.value === pendingEmployee.current);
    pendingEmployee.current = null;
    if (match) setEmployee(match);
    else pendingTrip.current = "";
  }, [options]);
  useEffect(() => {
    if (!trips || !pendingTrip.current) return;
    const key = pendingTrip.current;
    pendingTrip.current = "";
    if (trips.some((t) => `${t.type}:${t.id}` === key)) chooseTrip(key);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trips]);

  const submit = async (ev) => {
    ev.preventDefault();
    const e = {};
    if (!employee) e.employee = "Choose who gets the card.";
    if (!assignedFrom) e.assignedFrom = "Choose the date they get the card.";
    if (expectedReturnDate && assignedFrom && expectedReturnDate < assignedFrom) {
      e.expectedReturnDate = "The return date can't be before the card is handed over.";
    }
    setErrors(e);
    if (Object.keys(e).length) return;
    try {
      setSubmitting(true);
      await corporateCardApi.assign(card.cardId, {
        employeeId: employee.value,
        assignedFrom,
        notes: notes.trim() || null,
        tripReportId: trip?.type === "EXPENSE_REPORT" ? trip.id : null,
        tripCashAdvanceId: trip?.type === "CASH_ADVANCE" ? trip.id : null,
        expectedReturnDate: expectedReturnDate || null,
      });
      showStatusToast(`${card.nickname} assigned to ${employee.label.split(" (")[0]}.`, "success");
      onSaved();
    } catch (err) {
      showStatusToast(errorMessage(err, "Could not assign the card."), "error", 8000);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen
      onClose={onClose}
      title="Assign card"
      subtitle={`${card.nickname} · ${card.issuingBank} ${card.network} ${card.maskedNumber}`}
      size="md"
      fullScreenMobile
      closeOnBackdrop={false}
      footer={<ModalFooter onCancel={onClose} submitting={submitting} formId="assign-card-form" label="Assign card" />}
    >
      <form id="assign-card-form" onSubmit={submit} className="space-y-4 py-2">
        <div className="space-y-1">
          <label className="block text-sm font-medium text-gray-700">Employee <span className="text-red-500">*</span></label>
          <Select
            inputId="assign-employee"
            options={options}
            value={employee}
            onChange={(v) => { setEmployee(v); setErrors((p) => ({ ...p, employee: "" })); }}
            isLoading={isLoading}
            isDisabled={submitting}
            placeholder="Search by name, ID or email"
            menuPortalTarget={document.body}
            styles={{ menuPortal: (base) => ({ ...base, zIndex: 10000 }) }}
          />
          {errors.employee && <p className="text-xs text-red-600">{errors.employee}</p>}
        </div>

        <div className="space-y-1">
          <label htmlFor="assign-trip" className="block text-sm font-medium text-gray-700">Trip (optional)</label>
          <select
            id="assign-trip"
            value={tripKey}
            onChange={(e) => chooseTrip(e.target.value)}
            disabled={submitting || !employee || trips === null}
            className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm outline-none focus:border-[#0A0082] focus:ring-2 focus:ring-[#0A0082]/20 disabled:bg-gray-50"
          >
            <option value="">
              {!employee ? "Choose the employee first" : trips === null ? "Loading their trips..." : trips.length === 0 ? "No open trips - assign without a trip" : "No trip - any of their expenses"}
            </option>
            {["EXPENSE_REPORT", "CASH_ADVANCE"].map((type) => {
              const list = (trips || []).filter((t) => t.type === type);
              if (!list.length) return null;
              return (
                <optgroup key={type} label={`${TRIP_TYPE_LABELS[type]}s`}>
                  {list.map((t) => (
                    <option key={t.id} value={`${t.type}:${t.id}`}>
                      {tripLabel(t)}{tripDates(t) ? ` (${tripDates(t)})` : ""}{t.status ? ` · ${t.status.replace(/_/g, " ").toLowerCase()}` : ""}
                    </option>
                  ))}
                </optgroup>
              );
            })}
          </select>
          <p className="text-xs text-gray-500">
            {trip
              ? "The card can only be charged on this trip's expense report (or a report raised against this cash advance)."
              : "Link the card to the employee's expense report or cash advance for the trip. Dates fill in from the trip."}
          </p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <FormInput label="Assigned from" name="assignedFrom" type="date" value={assignedFrom} requiredMark error={errors.assignedFrom}
            onChange={(e) => setAssignedFrom(e.target.value)} disabled={submitting} />
          <FormInput label="Due back (optional)" name="expectedReturnDate" type="date" value={expectedReturnDate} min={assignedFrom || undefined}
            error={errors.expectedReturnDate} onChange={(e) => { setExpectedReturnDate(e.target.value); setErrors((p) => ({ ...p, expectedReturnDate: "" })); }}
            disabled={submitting} />
        </div>
        <p className="-mt-2 text-xs text-gray-500">
          The employee can only use this card on expenses dated on or after the assigned-from date. Past the due-back date the card is flagged as overdue.
        </p>

        <FormTextArea label="Notes (optional)" name="notes" value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={500}
          placeholder="e.g. Client visit, Pune, 05–09 Dec" disabled={submitting} />

        <div className="flex gap-2 rounded-lg bg-gray-50 px-3 py-2 text-xs text-gray-600">
          <Info size={14} className="mt-0.5 shrink-0" />
          <span>Only one person can hold a card at a time. When the card comes back, use <b>Unassign</b> so the next traveller can get it.</span>
        </div>
      </form>
    </Modal>
  );
}

/**
 * Link a held card to one of the holder's open trips (cash advance or expense report), change it, or remove it,
 * without taking the card back. Linking limits the card to that trip's report; the server refuses it when the card
 * was already charged on a report outside that trip.
 */
function LinkTripModal({ card, onClose, onSaved }) {
  const holder = card.currentHolder;
  const currentKey = holder?.trip && !holder.trip.removed ? `${holder.trip.type}:${holder.trip.id}` : "";
  const [trips, setTrips] = useState(null);
  const [tripKey, setTripKey] = useState(currentKey);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let live = true;
    corporateCardApi
      .tripOptions(holder.employeeId)
      .then((data) => live && setTrips(Array.isArray(data) ? data : []))
      .catch(() => live && setTrips([]));
    return () => { live = false; };
  }, [holder.employeeId]);

  // The current trip may no longer be open (so not in the list); keep it selectable so saving never drops it by accident.
  const currentMissing = !!currentKey && trips !== null && !trips.some((t) => `${t.type}:${t.id}` === currentKey);
  const trip = useMemo(
    () => (trips || []).find((t) => `${t.type}:${t.id}` === tripKey) || (tripKey && tripKey === currentKey ? holder.trip : null),
    [trips, tripKey, currentKey, holder.trip]
  );

  const submit = async (ev) => {
    ev.preventDefault();
    if (tripKey === currentKey) {
      onClose(); // nothing changed
      return;
    }
    try {
      setSubmitting(true);
      await corporateCardApi.linkTrip(card.cardId, {
        tripReportId: trip?.type === "EXPENSE_REPORT" ? trip.id : null,
        tripCashAdvanceId: trip?.type === "CASH_ADVANCE" ? trip.id : null,
      });
      showStatusToast(trip ? `${card.nickname} is now linked to ${tripLabel(trip)}.` : `${card.nickname} is no longer linked to a trip.`, "success");
      onSaved();
    } catch (err) {
      showStatusToast(errorMessage(err, "Could not change the card's trip."), "error", 8000);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen
      onClose={onClose}
      title={holder.trip ? "Change the card's trip" : "Link the card to a trip"}
      subtitle={`${card.nickname} · with ${holder.employeeName || holder.employeeId} since ${formatCardDate(holder.assignedFrom)}`}
      size="md"
      fullScreenMobile
      closeOnBackdrop={false}
      footer={<ModalFooter onCancel={onClose} submitting={submitting} formId="link-trip-form" label={trip ? "Link trip" : "Save without trip"} />}
    >
      <form id="link-trip-form" onSubmit={submit} className="space-y-4 py-2">
        <div className="space-y-1">
          <label htmlFor="link-trip" className="block text-sm font-medium text-gray-700">Trip</label>
          <select
            id="link-trip"
            value={tripKey}
            onChange={(e) => setTripKey(e.target.value)}
            disabled={submitting || trips === null}
            className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm outline-none focus:border-[#0A0082] focus:ring-2 focus:ring-[#0A0082]/20"
          >
            <option value="">{trips === null ? "Loading their trips..." : "No trip - any of their expenses"}</option>
            {currentMissing && <option value={currentKey}>{tripLabel(holder.trip)} (current)</option>}
            {Object.keys(TRIP_TYPE_LABELS).map((type) => {
              const list = (trips || []).filter((t) => t.type === type);
              if (list.length === 0) return null;
              return (
                <optgroup key={type} label={`${TRIP_TYPE_LABELS[type]}s`}>
                  {list.map((t) => (
                    <option key={t.id} value={`${t.type}:${t.id}`}>
                      {tripLabel(t)}{tripDates(t) ? ` (${tripDates(t)})` : ""}
                    </option>
                  ))}
                </optgroup>
              );
            })}
          </select>
          {trips !== null && trips.length === 0 && (
            <p className="text-xs text-gray-500">{holder.employeeName || "This employee"} has no open cash advance or expense report yet.</p>
          )}
        </div>
        <p className="rounded-lg bg-indigo-50 px-3 py-2 text-xs text-indigo-900">
          {trip
            ? "The card stays with the employee. From now on it can only be charged on this trip's expense report (or a report raised against this cash advance)."
            : "Without a trip, the card can be charged on any of the employee's reports, for expenses dated while they hold it."}
        </p>
      </form>
    </Modal>
  );
}

function UnassignModal({ card, onClose, onSaved }) {
  const holder = card.currentHolder;
  const [returnDate, setReturnDate] = useState(todayIso());
  const [reason, setReason] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const submit = async (ev) => {
    ev.preventDefault();
    try {
      setSubmitting(true);
      await corporateCardApi.unassign(card.cardId, { returnDate, reason: reason.trim() || null });
      showStatusToast(`${card.nickname} is back with Finance.`, "success");
      onSaved();
    } catch (err) {
      showStatusToast(errorMessage(err, "Could not unassign the card."), "error", 8000);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen
      onClose={onClose}
      title="Unassign card"
      subtitle={`${card.nickname} · ${card.maskedNumber}`}
      size="md"
      fullScreenMobile
      closeOnBackdrop={false}
      footer={<ModalFooter onCancel={onClose} submitting={submitting} formId="unassign-card-form" label="Unassign card" />}
    >
      <form id="unassign-card-form" onSubmit={submit} className="space-y-4 py-2">
        <div className="flex items-center gap-2 rounded-lg border border-gray-200 px-3 py-2 text-sm">
          <ArrowLeftRight size={16} className="text-gray-500" />
          <span>
            Held by <b>{holder?.employeeName || holder?.employeeId}</b> since {formatCardDate(holder?.assignedFrom)}
          </span>
        </div>
        <FormInput label="Returned on (last day held)" name="returnDate" type="date" value={returnDate} max={todayIso()} min={holder?.assignedFrom}
          onChange={(e) => setReturnDate(e.target.value)} requiredMark disabled={submitting} />
        <p className="-mt-2 text-xs text-gray-500">
          Can't be in the future, or earlier than an expense the employee already recorded on this card.
        </p>
        <FormTextArea label="Note (optional)" name="reason" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500}
          placeholder="e.g. Trip finished, card returned to Finance" disabled={submitting} />
      </form>
    </Modal>
  );
}

const STATUS_COPY = {
  BLOCKED: {
    title: "Block card",
    label: "Block card",
    text: "Use this when the card is lost, stolen or misused. It can't be assigned or chosen on new expenses until it is reactivated. Expenses already recorded on it stay as they are.",
    placeholder: "e.g. Reported lost on 05 Dec; bank informed",
  },
  ACTIVE: {
    title: "Reactivate card",
    label: "Reactivate",
    text: "The card can be assigned and used on expenses again.",
    placeholder: "e.g. Card found; bank unblocked it",
  },
  CLOSED: {
    title: "Close card permanently",
    label: "Close card",
    text: "Closing is final: the card can never be assigned or used again. Its history is kept. Do this when the bank cancels the card.",
    placeholder: "e.g. Card cancelled by the bank",
  },
};

function StatusModal({ card, status, onClose, onSaved }) {
  const copy = STATUS_COPY[status];
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const submit = async (ev) => {
    ev.preventDefault();
    if (!reason.trim()) {
      setError("A reason is required. It is kept in the audit log.");
      return;
    }
    try {
      setSubmitting(true);
      await corporateCardApi.changeStatus(card.cardId, status, reason.trim());
      showStatusToast(`${card.nickname}: ${copy.label.toLowerCase()} done.`, "success");
      onSaved();
    } catch (err) {
      showStatusToast(errorMessage(err, "Could not change the card status."), "error", 8000);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen
      onClose={onClose}
      title={copy.title}
      subtitle={`${card.nickname} · ${card.maskedNumber}`}
      size="md"
      fullScreenMobile
      closeOnBackdrop={false}
      footer={<ModalFooter onCancel={onClose} submitting={submitting} formId="card-status-form" label={copy.label} variant={status === "ACTIVE" ? "primary" : "danger"} />}
    >
      <form id="card-status-form" onSubmit={submit} className="space-y-4 py-2">
        <div className={`flex gap-2 rounded-lg px-3 py-2 text-xs ${status === "ACTIVE" ? "bg-emerald-50 text-emerald-800" : "bg-amber-50 text-amber-800"}`}>
          {status === "ACTIVE" ? <CheckCircle2 size={14} className="mt-0.5 shrink-0" /> : <ShieldAlert size={14} className="mt-0.5 shrink-0" />}
          <span>{copy.text}</span>
        </div>
        <FormTextArea label="Reason" name="reason" value={reason} requiredMark error={error} maxLength={500}
          onChange={(e) => { setReason(e.target.value); setError(""); }} placeholder={copy.placeholder} disabled={submitting} />
      </form>
    </Modal>
  );
}

/** Days a card was held, both ends counted (an open assignment counts up to today). */
const daysHeld = (from, to) => {
  if (!from) return null;
  const start = new Date(`${from}T00:00:00`);
  const end = new Date(`${to || todayIso()}T00:00:00`);
  const days = Math.round((end - start) / 86400000) + 1;
  return Number.isFinite(days) && days > 0 ? days : null;
};

const formatAmount = (amount, currency) => {
  const n = Number(amount) || 0;
  const text = n.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return currency ? `${currency} ${text}` : text;
};

/** Where the card was charged during one assignment: one line per expense report. */
function CardUsage({ usage }) {
  if (!usage || usage.length === 0) {
    return <p className="rounded-md bg-gray-50 px-2 py-1.5 text-[11px] text-gray-400">Not used on any expense in this period.</p>;
  }
  return (
    <div className="rounded-md bg-gray-50 px-2 py-1.5">
      <p className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-gray-500">Used on</p>
      <ul className="space-y-0.5">
        {usage.map((u) => (
          <li key={u.reportId} className="flex flex-wrap items-baseline justify-between gap-x-3 text-[11px]">
            <span className="min-w-0 text-gray-700">
              <b>{u.reportNumber || "Report"}</b>{u.title ? ` · ${u.title}` : ""}
              <span className="text-gray-400">
                {" "}· {u.lineCount} expense{u.lineCount === 1 ? "" : "s"}, {formatCardDate(u.firstExpenseDate)}
                {u.lastExpenseDate && u.lastExpenseDate !== u.firstExpenseDate ? ` – ${formatCardDate(u.lastExpenseDate)}` : ""}
                {u.reportStatus ? ` · ${u.reportStatus.replace(/_/g, " ").toLowerCase()}` : ""}
              </span>
            </span>
            <span className="font-semibold tabular-nums text-gray-800">{formatAmount(u.amount, u.currencyCode)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The card's assignment history, shown under its row: who held it, for which trip, when, and where it was used. */
function AssignmentHistory({ card, version }) {
  const [rows, setRows] = useState(null);

  useEffect(() => {
    let live = true;
    setRows(null);
    corporateCardApi
      .history(card.cardId)
      .then((data) => live && setRows(Array.isArray(data) ? data : []))
      .catch((err) => {
        if (!live) return;
        showStatusToast(errorMessage(err, "Could not load the card history."), "error");
        setRows([]);
      });
    return () => { live = false; };
  }, [card.cardId, version]);

  return (
    <div className="rounded-lg border border-gray-200 bg-white p-3">
      <p className="mb-2 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-[#0a174e]">
        <History size={14} /> Assignment history
        {Array.isArray(rows) && rows.length > 0 && (
          <span className="font-normal normal-case tracking-normal text-gray-500">
            · assigned {rows.length} time{rows.length === 1 ? "" : "s"}
          </span>
        )}
      </p>
      {rows === null ? (
        <div className="py-6"><LoadingSpinner text="Loading history..." /></div>
      ) : rows.length === 0 ? (
        <p className="py-4 text-center text-xs text-gray-500">This card has never been assigned.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="min-w-full text-xs">
            <thead className="text-left text-[10px] font-semibold uppercase tracking-wide text-gray-500">
              <tr className="border-b border-gray-100">
                <th className="px-2 py-1.5">Assigned to</th>
                <th className="px-2 py-1.5">Trip</th>
                <th className="px-2 py-1.5">From</th>
                <th className="px-2 py-1.5">To</th>
                <th className="px-2 py-1.5 text-right">Days</th>
                <th className="px-2 py-1.5">Assigned by</th>
                <th className="px-2 py-1.5">Returned to</th>
                <th className="px-2 py-1.5">Notes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {rows.map((r) => (
                <React.Fragment key={r.assignmentId}>
                <tr className="align-top">
                  <td className="px-2 py-2">
                    <p className="font-semibold text-gray-800">{r.employeeName || r.employeeId}</p>
                    <p className="text-[11px] text-gray-400">{r.employeeId}</p>
                  </td>
                  <td className="max-w-[220px] px-2 py-2">
                    {r.trip ? (
                      <>
                        <p className={`truncate ${r.trip.removed ? "text-gray-400" : "font-medium text-indigo-700"}`} title={tripLabel(r.trip)}>{tripLabel(r.trip)}</p>
                        <p className="text-[11px] text-gray-400">
                          {TRIP_TYPE_LABELS[r.trip.type]}{tripDates(r.trip) ? ` · ${tripDates(r.trip)}` : ""}
                        </p>
                      </>
                    ) : (
                      <span className="text-gray-400">Not linked</span>
                    )}
                  </td>
                  <td className="whitespace-nowrap px-2 py-2 text-gray-700">{formatCardDate(r.assignedFrom)}</td>
                  <td className="whitespace-nowrap px-2 py-2">
                    {r.current || !r.assignedTo ? (
                      <span className={`${pillClass} bg-emerald-50 text-emerald-700 ring-emerald-600/20`}>Holds it now</span>
                    ) : (
                      <span className="text-gray-700">{formatCardDate(r.assignedTo)}</span>
                    )}
                    {r.expectedReturnDate && (
                      <p className={`mt-0.5 text-[11px] ${r.overdue ? "font-semibold text-red-600" : "text-gray-400"}`}>
                        {r.overdue ? "Overdue, due " : "Due "}{formatCardDate(r.expectedReturnDate)}
                      </p>
                    )}
                  </td>
                  <td className="px-2 py-2 text-right tabular-nums text-gray-700">{daysHeld(r.assignedFrom, r.assignedTo) ?? "—"}</td>
                  <td className="px-2 py-2 text-gray-700">{r.assignedBy || "—"}</td>
                  <td className="px-2 py-2 text-gray-700">{r.unassignedBy || "—"}</td>
                  <td className="max-w-[260px] px-2 py-2 text-gray-600">
                    {r.notes && <p><span className="text-gray-400">Assign:</span> {r.notes}</p>}
                    {r.unassignReason && <p><span className="text-gray-400">Return:</span> {r.unassignReason}</p>}
                    {!r.notes && !r.unassignReason && "—"}
                  </td>
                </tr>
                <tr>
                  <td colSpan={8} className="px-2 pb-3 pt-0">
                    <CardUsage usage={r.usage} />
                  </td>
                </tr>
                </React.Fragment>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

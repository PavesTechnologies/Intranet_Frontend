import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import Select from "react-select";
import {
  ArrowLeftRight,
  Ban,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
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
  XCircle,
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
import { useApprovalWebSocket } from "@/pages/expense-management/approval-engine/websocket/ApprovalWebSocketProvider";
import {
  CARD_NETWORKS,
  CARD_STATUS_STYLE,
  CARD_TYPES,
  corporateCardApi,
  errorMessage,
  formatCardDate,
  requestSentMessage,
  todayIso,
  TRIP_TYPE_LABELS,
  tripDates,
  tripLabel,
} from "@/pages/expense-management/api/corporateCardApi";
import {
  assignForRequest,
  cardChoices,
  CHOICE,
  defaultCardId,
  defaultDates,
  TakenBackNotAssignedError,
  validate,
} from "./cardRequestAssign";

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
  { key: "OVERDUE", label: "Overdue" },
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
      {holder.handBackReportedAt && (
        <p
          className="mt-1 inline-flex items-center gap-1 rounded bg-amber-50 px-1.5 py-0.5 font-semibold text-amber-800 ring-1 ring-inset ring-amber-600/20"
          title="The employee says they handed the card back. Check you have it, then click Unassign to record the return."
        >
          <CheckCircle2 size={12} /> Handed back on {formatCardDate(String(holder.handBackReportedAt).slice(0, 10))} · Confirm &amp; unassign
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
  // The matching waiting request opens straight in the assign dialog (see the effect below).
  const [searchParams, setSearchParams] = useSearchParams();
  const clearCardRequest = useCallback(() => {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      ["cardRequestFor", "tripType", "tripId", "cardRequestId"].forEach((k) => next.delete(k));
      return next;
    }, { replace: true });
  }, [setSearchParams]);

  const [cards, setCards] = useState([]);
  const [loading, setLoading] = useState(canViewAll);
  // ?filter=OVERDUE (from the overdue notification) or ?filter=ASSIGNED (from a hand-back notification) opens that tab.
  const [filter, setFilter] = useState(() => {
    const fromLink = (searchParams.get("filter") || "").toUpperCase();
    return FILTERS.some((f) => f.key === fromLink) ? fromLink : "ALL";
  });
  const linkFilter = (searchParams.get("filter") || "").toUpperCase();
  useEffect(() => {
    if (FILTERS.some((f) => f.key === linkFilter)) setFilter(linkFilter);
  }, [linkFilter]);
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
  const [requestsLoaded, setRequestsLoaded] = useState(false);
  const loadRequests = useCallback(async () => {
    if (!canAssign) return;
    try {
      const data = await corporateCardApi.pendingRequests();
      setPendingRequests(Array.isArray(data) ? data : []);
    } catch {
      setPendingRequests([]);
    } finally {
      setRequestsLoaded(true);
    }
  }, [canAssign]);

  // The waiting request whose assign dialog is open.
  const [requestToAssign, setRequestToAssign] = useState(null);

  // From a notification link: open that request's assign dialog once the waiting list has loaded. A request that is no
  // longer waiting (a card was assigned, or its trip ended) is explained instead of opening an empty dialog.
  const linkedTripId = canAssign ? searchParams.get("tripId") : null;
  const linkedRequestId = canAssign ? searchParams.get("cardRequestId") : null;
  useEffect(() => {
    if ((!linkedTripId && !linkedRequestId) || !requestsLoaded) return;
    const match = pendingRequests.find((r) =>
      linkedRequestId ? r.requestId === linkedRequestId : r.tripId === linkedTripId);
    if (match) {
      setRequestToAssign(match);
    } else {
      showStatusToast("This card request is no longer waiting: a card was already assigned for it, or its trip has ended.", "info", { autoClose: 7000 });
    }
    clearCardRequest();
  }, [linkedTripId, linkedRequestId, requestsLoaded, pendingRequests, clearCardRequest]);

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

  const [liveVersion, setLiveVersion] = useState(0); // bumps on live card events so sections that load their own data reload

  const refreshAll = useCallback(() => {
    setHistoryVersion((v) => v + 1);
    setLiveVersion((v) => v + 1);
    loadCards();
    loadMine();
    loadTeam();
    loadRequests();
  }, [loadCards, loadMine, loadTeam, loadRequests]);

  // Live: a card request, assignment or return pushed over the notification socket refreshes the page,
  // so Finance sees a new request (and the employee their new card) without reloading.
  const ws = useApprovalWebSocket();
  useEffect(() => {
    if (!ws?.subscribe) return undefined;
    return ws.subscribe("notification", (n) => {
      if (String(n?.eventType || "").startsWith("CORPORATE_CARD_")) refreshAll();
    });
  }, [ws, refreshAll]);

  // Fallback when the socket is down: re-check waiting requests every minute and whenever the tab is focused again.
  useEffect(() => {
    if (!canAssign) return undefined;
    const id = setInterval(loadRequests, 60_000);
    const onVisible = () => { if (document.visibilityState === "visible") loadRequests(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [canAssign, loadRequests]);

  // Counts shown on the filter tabs, keyed like FILTERS.
  const stats = useMemo(() => ({
    ALL: cards.length,
    AVAILABLE: cards.filter((c) => c.status === "ACTIVE" && !c.currentHolder).length,
    ASSIGNED: cards.filter((c) => c.currentHolder).length,
    OVERDUE: cards.filter((c) => c.currentHolder?.overdue).length,
    BLOCKED: cards.filter((c) => c.status === "BLOCKED").length,
    CLOSED: cards.filter((c) => c.status === "CLOSED").length,
  }), [cards]);

  const visibleCards = useMemo(() => {
    const q = search.trim().toLowerCase();
    return cards
      .filter((c) => {
        if (filter === "AVAILABLE") return c.status === "ACTIVE" && !c.currentHolder;
        if (filter === "ASSIGNED") return !!c.currentHolder;
        if (filter === "OVERDUE") return !!c.currentHolder?.overdue;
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
          {canViewAll && <HowItWorks />}
        </div>
        {canManage && (
          <Button onClick={() => setCardModal({ card: null })} variant="primary" size="medium" className="w-full whitespace-nowrap shadow-sm sm:w-auto">
            <Plus size={16} /> Add card
          </Button>
        )}
      </div>

      {canAssign && pendingRequests.length > 0 && (
        <CardRequestsPanel requests={pendingRequests} onAssign={setRequestToAssign} />
      )}

      {canViewAll && (
        <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
          <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Filter cards">
              {FILTERS.map((f) => {
                const count = stats[f.key];
                const alert = f.key === "OVERDUE" && count > 0;
                return (
                  <button
                    key={f.key}
                    type="button"
                    role="tab"
                    aria-selected={filter === f.key}
                    onClick={() => setFilter(f.key)}
                    className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold transition ${
                      filter === f.key ? "bg-[#0a174e] text-white" : alert ? "bg-red-50 text-red-700 hover:bg-red-100" : "bg-gray-100 text-gray-600 hover:bg-gray-200"
                    }`}
                  >
                    {f.label}
                    <span className={`rounded-full px-1.5 text-[10px] tabular-nums ${filter === f.key ? "bg-white/20" : "bg-white"}`}>{count}</span>
                  </button>
                );
              })}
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

      <MyCardsSection cards={myCards} liveVersion={liveVersion} onChanged={loadMine} compact={canViewAll} />

      {cardModal && (
        <CardFormModal card={cardModal.card} onClose={() => setCardModal(null)} onSaved={() => { setCardModal(null); refreshAll(); }} />
      )}
      {assignCard && (
        <AssignModal
          card={assignCard}
          onClose={() => setAssignCard(null)}
          onSaved={() => { setAssignCard(null); refreshAll(); }}
        />
      )}
      {requestToAssign && (
        <RequestAssignModal
          request={requestToAssign}
          cards={cards}
          canAddCard={canManage}
          onAddCard={() => { setRequestToAssign(null); setCardModal({ card: null }); }}
          onClose={() => setRequestToAssign(null)}
          onCardsChanged={refreshAll}
          onSaved={() => { setRequestToAssign(null); refreshAll(); }}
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

/** Finance: employees' card requests still waiting for a card, oldest first. "Assign card" opens the assign dialog. */
function CardRequestsPanel({ requests, onAssign }) {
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
              return (
                <tr key={`${r.kind}:${r.requestId}`} className="align-top">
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
                    <Button type="button" variant="primary" size="small" className="h-8 whitespace-nowrap px-2.5 text-xs" onClick={() => onAssign(r)}>
                      <UserCheck size={14} /> Assign card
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

/** The card lifecycle in four steps, collapsed by default so the card list stays near the top of the page. */
function HowItWorks() {
  const steps = [
    { icon: <Plus size={14} />, title: "1. Add the card", text: "Bank, network and the last 4 digits only." },
    { icon: <UserCheck size={14} />, title: "2. Assign before the trip", text: "From a card request, or Assign on an available card; dates fill in from the trip." },
    { icon: <CreditCard size={14} />, title: "3. Employee selects it", text: "On that trip's expenses: How did you pay? → Company card → the card." },
    { icon: <UserMinus size={14} />, title: "4. Unassign on return", text: "The card is free for the next traveller; history is kept." },
  ];
  return (
    <details className="group mt-2">
      <summary className="inline-flex cursor-pointer list-none items-center gap-1 text-xs font-semibold text-indigo-700 hover:text-indigo-900">
        <Info size={13} /> How company cards work
        <ChevronDown size={13} className="transition group-open:rotate-180" />
      </summary>
      <div className="mt-2 grid gap-2 rounded-xl border border-indigo-100 bg-indigo-50/40 p-3 sm:grid-cols-2 lg:grid-cols-4">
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
    </details>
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

/** A card the employee holds right now, drawn like a physical payment card. */
function PaymentCardVisual({ card: c, today }) {
  const active = c.cardStatus === "ACTIVE";
  const due = c.expectedReturnDate;
  const overdue = due && due < today;
  const dueToday = due && due === today;
  return (
    <div
      className={`relative flex aspect-[1.586/1] w-full max-w-[420px] flex-col justify-between overflow-hidden rounded-2xl p-5 text-white shadow-lg ring-1 ring-black/5 ${
        active ? "bg-gradient-to-br from-[#0a174e] via-[#1e1b8f] to-indigo-500" : "bg-gradient-to-br from-gray-600 to-gray-400"
      }`}
    >
      {/* decorative shapes */}
      <span aria-hidden className="pointer-events-none absolute -right-12 -top-16 h-48 w-48 rounded-full bg-white/10" />
      <span aria-hidden className="pointer-events-none absolute -bottom-20 -left-10 h-48 w-48 rounded-full bg-white/5" />

      <div className="relative flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate text-base font-semibold">{c.nickname}</p>
          <p className="truncate text-[11px] uppercase tracking-wider text-white/70">{c.issuingBank}</p>
        </div>
        <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-[10px] font-semibold ${active ? "bg-emerald-400/20 text-emerald-100 ring-1 ring-emerald-300/40" : "bg-white/20"}`}>
          {active ? "With you" : c.cardStatus?.charAt(0) + c.cardStatus?.slice(1).toLowerCase()}
        </span>
      </div>

      <div className="relative">
        <span aria-hidden className="mb-3 block h-7 w-10 rounded-md bg-gradient-to-br from-amber-200 to-amber-400 shadow-inner" />
        <p className="font-mono text-xl tracking-[0.2em]">{c.maskedNumber}</p>
      </div>

      <div className="relative flex items-end justify-between gap-3">
        <div className="min-w-0 space-y-0.5 text-[11px]">
          {c.trip && (
            <p className="truncate text-white/90" title={`${tripLabel(c.trip)} ${tripDates(c.trip)}`}>Trip: {tripLabel(c.trip)}</p>
          )}
          <p className="text-white/70">Since {formatCardDate(c.assignedFrom)}</p>
          {due && (
            <p
              className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-semibold ${
                overdue ? "bg-red-500/90 text-white" : dueToday ? "bg-amber-400/90 text-[#0a174e]" : "bg-white/15 text-white"
              }`}
            >
              <Clock size={11} />
              {overdue ? `Overdue · return was due ${formatCardDate(due)}` : dueToday ? "Return to Finance today" : `Return by ${formatCardDate(due)}`}
            </p>
          )}
        </div>
        <span className="shrink-0 text-lg font-extrabold italic tracking-wide text-white/90">{c.network}</span>
      </div>
    </div>
  );
}

/**
 * Under a card the employee holds: "I've handed it back" tells Finance (who confirms by unassigning). Once told, shows
 * that Finance is confirming; a reminder can be sent again after 24 hours.
 */
function HandBackAction({ card, onDone }) {
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const [sending, setSending] = useState(false);
  const reportedAt = card.handBackReportedAt ? new Date(card.handBackReportedAt) : null;
  const canRemind = !reportedAt || Date.now() - reportedAt.getTime() >= 24 * 60 * 60 * 1000;

  const send = async () => {
    try {
      setSending(true);
      await corporateCardApi.reportHandedBack(card.assignmentId, note.trim());
      showStatusToast("Finance has been notified. The card stays with you on record until they confirm.", "success");
      setOpen(false);
      setNote("");
      onDone?.();
    } catch (err) {
      showStatusToast(errorMessage(err, "Could not notify Finance."), "error", 8000);
    } finally {
      setSending(false);
    }
  };

  return (
    <>
      {reportedAt ? (
        <div className="flex items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
          <span className="flex min-w-0 items-center gap-1.5">
            <Clock size={14} className="shrink-0" />
            <span>You notified Finance on {formatCardDate(String(card.handBackReportedAt).slice(0, 10))}. Waiting for them to confirm.</span>
          </span>
          {canRemind && (
            <button type="button" onClick={() => setOpen(true)} className="shrink-0 font-semibold text-amber-900 underline">
              Remind
            </button>
          )}
        </div>
      ) : (
        <Button type="button" variant="outline" size="small" onClick={() => setOpen(true)} className="w-full">
          <CheckCircle2 size={14} /> I've handed it back
        </Button>
      )}

      {open && (
        <Modal
          isOpen
          onClose={() => !sending && setOpen(false)}
          title={reportedAt ? "Remind Finance" : "Handed the card back?"}
          subtitle={`${card.nickname} ${card.maskedNumber}`}
          size="sm"
          closeOnBackdrop={false}
          footer={
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button type="button" variant="outline" onClick={() => setOpen(false)} disabled={sending} className="w-full sm:w-auto">Cancel</Button>
              <Button type="button" variant="primary" onClick={send} loading={sending} loadingText="Sending..." disabled={sending} className="w-full sm:w-auto">
                Notify Finance
              </Button>
            </div>
          }
        >
          <div className="space-y-3 py-2">
            <p className="text-sm text-gray-700">
              Finance will check they have the card and record the return. Until then it still shows as with you.
            </p>
            <FormTextArea label="Note for Finance (optional)" name="note" value={note} onChange={(e) => setNote(e.target.value)}
              maxLength={500} placeholder="e.g. Handed to Ramesh at the Finance desk" disabled={sending} />
          </div>
        </Modal>
      )}
    </>
  );
}

/**
 * "My cards": the caller's own cards, requests and history. {@code compact} (Admin / Finance, who manage cards above)
 * shrinks it to one line while they have no card, request or history of their own.
 */
function MyCardsSection({ cards, liveVersion, onChanged, compact = false }) {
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
  useEffect(() => { loadRequests(); }, [loadRequests, liveVersion]);

  const today = todayIso();
  const subheading = "mb-2 flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wide text-gray-500";
  const requestModal = requestOpen && (
    <UpcomingTripRequestModal onClose={() => setRequestOpen(false)} onSent={() => { setRequestOpen(false); loadRequests(); }} />
  );

  if (compact && current.length === 0 && past.length === 0 && requests.length === 0) {
    return (
      <section className="flex flex-col gap-2 rounded-xl border border-gray-200 bg-white px-4 py-3 shadow-sm sm:flex-row sm:items-center sm:justify-between">
        <p className="flex items-center gap-2 text-sm text-gray-600">
          <CreditCard size={16} className="text-indigo-700" />
          <span><b className="text-[#0a174e]">My cards</b> · No card with you right now</span>
        </p>
        <Button type="button" variant="outline" size="small" onClick={() => setRequestOpen(true)} className="w-full shrink-0 whitespace-nowrap sm:w-auto">
          <Plus size={14} /> Request card for a trip
        </Button>
        {requestModal}
      </section>
    );
  }

  return (
    <section className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm sm:p-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-indigo-50 text-indigo-700">
            <CreditCard size={20} />
          </span>
          <div className="min-w-0">
            <h2 className="text-base font-bold text-[#0a174e]">My cards</h2>
            <p className="text-xs text-gray-500">
              {current.length > 0
                ? `${current.length} card${current.length > 1 ? "s" : ""} with you right now`
                : "No card with you right now"}
            </p>
          </div>
        </div>
        <Button type="button" variant="primary" size="small" onClick={() => setRequestOpen(true)} className="w-full shrink-0 whitespace-nowrap sm:w-auto">
          <Plus size={14} /> Request card for a trip
        </Button>
      </div>

      <div className="mt-4 flex gap-2.5 rounded-lg border border-indigo-100 bg-indigo-50/60 px-3 py-2.5 text-xs text-indigo-900">
        <Info size={16} className="mt-0.5 shrink-0 text-indigo-600" />
        <ul className="space-y-0.5">
          <li>Use a company card for <b>business expenses only</b>.</li>
          <li>When adding the expense, pick <b>How did you pay? → Company card →</b> the card. It is not added to your reimbursement.</li>
          <li>A card given for a trip can only be used on that trip's expense report.</li>
        </ul>
      </div>

      {/* Cards with you */}
      <div className="mt-5">
        <p className={subheading}><CreditCard size={13} /> Cards with you</p>
        {current.length === 0 ? (
          <div className="flex flex-col items-center rounded-xl border border-dashed border-gray-300 bg-gray-50/60 px-4 py-8 text-center">
            <CreditCard className="mb-2 h-9 w-9 text-gray-300" />
            <p className="text-sm font-semibold text-gray-700">No company card assigned to you</p>
            <p className="mt-1 max-w-md text-xs text-gray-500">
              Going on a trip? Click <b>Request card for a trip</b> before you travel, or use <b>Request company card</b> on the
              trip's cash advance.
            </p>
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {current.map((c) => (
              <div key={c.assignmentId} className="flex w-full max-w-[420px] flex-col gap-2">
                <PaymentCardVisual card={c} today={today} />
                <HandBackAction card={c} onDone={onChanged} />
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Requests */}
      {requests.length > 0 && (
        <div className="mt-5">
          <p className={subheading}><CalendarDays size={13} /> My card requests</p>
          <ul className="divide-y divide-gray-100 overflow-hidden rounded-lg border border-gray-200">
            {requests.map((r) => {
              // Manager first, then Finance. A card assigned since the request wins over the stage.
              const asked = formatCardDate((r.requestedAt || "").slice(0, 10));
              const rejected = !r.assignedCard && r.stage === "MANAGER_REJECTED";
              const tone = r.assignedCard ? "emerald" : rejected ? "rose" : "amber";
              const label = r.assignedCard
                ? `Assigned: ${r.assignedCard}`
                : rejected
                  ? "Rejected by your manager"
                  : r.stage === "PENDING_FINANCE"
                    ? `Approved · waiting for Finance · asked ${asked}`
                    : `Waiting for your manager's approval · asked ${asked}`;
              const toneClass = {
                emerald: ["bg-emerald-50 text-emerald-600", "bg-emerald-50 text-emerald-700 ring-emerald-600/20"],
                rose: ["bg-rose-50 text-rose-600", "bg-rose-50 text-rose-700 ring-rose-600/20"],
                amber: ["bg-amber-50 text-amber-600", "bg-amber-50 text-amber-700 ring-amber-600/20"],
              }[tone];
              return (
                <li key={r.requestId} className="flex flex-col gap-2 px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex min-w-0 items-center gap-3">
                    <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${toneClass[0]}`}>
                      {r.assignedCard ? <CheckCircle2 size={16} /> : rejected ? <XCircle size={16} /> : <Clock size={16} />}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-gray-800" title={r.purpose}>{r.purpose}</p>
                      <p className="text-xs text-gray-500">{formatCardDate(r.startDate)} – {formatCardDate(r.endDate)}</p>
                      {rejected && r.stageNote && (
                        <p className="truncate text-xs text-rose-700" title={r.stageNote}>Reason: {r.stageNote}</p>
                      )}
                    </div>
                  </div>
                  <span className={`${pillClass} max-w-full shrink-0 self-start truncate sm:self-center ${toneClass[1]}`}>
                    {label}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {/* History */}
      {past.length > 0 && (
        <div className="mt-5">
          <p className={subheading}><History size={13} /> Previously held</p>
          <ul className="divide-y divide-gray-100 overflow-hidden rounded-lg border border-gray-200">
            {past.map((c) => (
              <li key={c.assignmentId} className="flex flex-col gap-1.5 px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex min-w-0 items-center gap-3">
                  <span className="flex h-8 w-12 shrink-0 items-center justify-center rounded-md bg-gradient-to-br from-gray-400 to-gray-300 text-white">
                    <CreditCard size={14} />
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-gray-700">
                      {c.nickname} <span className="font-mono font-normal text-gray-500">{c.maskedNumber}</span>
                    </p>
                    <p className="truncate text-xs text-gray-500">
                      {c.issuingBank} · {c.network}
                      {c.trip ? ` · ${tripLabel(c.trip)}` : ""}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 pl-[60px] sm:pl-0">
                  <span className="text-xs text-gray-500">
                    {formatCardDate(c.assignedFrom)} – {c.assignedTo ? formatCardDate(c.assignedTo) : "now"}
                  </span>
                  <span className={`${pillClass} bg-gray-100 text-gray-600 ring-gray-500/20`}>Returned</span>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      {requestModal}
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
        const sent = await corporateCardApi.requestCard({ tripType: "CASH_ADVANCE", tripId: advance.id, note: form.note.trim() || null });
        showStatusToast(requestSentMessage(sent?.stage, tripLabel(advance)), "success", 6000);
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
      const sent = await corporateCardApi.requestUpcomingTrip({
        startDate: form.startDate,
        endDate: form.endDate,
        purpose: form.purpose.trim(),
        note: form.note.trim() || null,
      });
      showStatusToast(requestSentMessage(sent?.stage, "your trip"), "success", 6000);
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
      subtitle="Ask before you travel. Your reporting manager approves it, then Finance chooses the card and hands it to you."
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
        <FormInput label="Card nickname" name="nickname" value={form.nickname} onChange={onInput} requiredMark error={errors.nickname}
          placeholder="e.g. Travel Pool Card 2" maxLength={100} disabled={submitting} />

        <div className="grid gap-4 sm:grid-cols-2">
          <FormInput label="Issuing bank" name="issuingBank" value={form.issuingBank} onChange={onInput} requiredMark error={errors.issuingBank}
            placeholder="e.g. HDFC Bank" maxLength={100} disabled={submitting} />
          <FormSelect label="Network" name="network" value={form.network} onChange={onInput} options={CARD_NETWORKS} required disabled={submitting} />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <FormInput label="Last 4 digits" name="lastFour" value={form.lastFour} requiredMark error={errors.lastFour}
              onChange={(e) => set("lastFour", e.target.value.replace(/\D/g, "").slice(0, 4))}
              placeholder="4321" inputMode="numeric" maxLength={4} autoComplete="off" disabled={submitting} />
            {!errors.lastFour && (
              <p className="mt-1 flex items-center gap-1 text-xs text-gray-500">
                <Lock size={12} className="shrink-0" />
                Never enter the full card number, CVV or expiry.
              </p>
            )}
          </div>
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

/** Assign an available card to any employee, optionally for one of their trips. Card requests use RequestAssignModal. */
function AssignModal({ card, onClose, onSaved }) {
  const { data: employees = [], isLoading } = useEmployeeList();
  const [employee, setEmployee] = useState(null);
  const [assignedFrom, setAssignedFrom] = useState(todayIso());
  const [expectedReturnDate, setExpectedReturnDate] = useState("");
  const [notes, setNotes] = useState("");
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
 * Finance: assign a card straight from an employee's card request. Who and which trip come from the request; Finance
 * only picks the card (and can adjust the dates). A card the requester still holds from an earlier trip, or one whose
 * holder is due back, can be taken back and assigned in the same step. Rules: cardRequestAssign.js.
 */
function RequestAssignModal({ request, cards, canAddCard, onAddCard, onClose, onCardsChanged, onSaved }) {
  const today = todayIso();
  const choices = useMemo(() => cardChoices(cards, request, today), [cards, request, today]);
  const [cardId, setCardId] = useState(() => defaultCardId(choices));
  const [{ assignedFrom, expectedReturnDate }, setDates] = useState(() => defaultDates(request, today));
  const [notes, setNotes] = useState(request.title ? `Card request: ${request.title}`.slice(0, 500) : "");
  const [errors, setErrors] = useState({});
  const [failure, setFailure] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const choice = choices.find((c) => c.card.cardId === cardId) || null;
  const usable = choices.filter((c) => c.kind !== CHOICE.BUSY);
  const name = request.employeeName || request.employeeId;
  const takingBack = choice?.kind === CHOICE.TAKE_BACK;
  const kindLabel = REQUEST_KIND_LABELS[request.kind] || request.kind;

  const submit = async (ev) => {
    ev.preventDefault();
    const form = { assignedFrom, expectedReturnDate, notes };
    const e = validate(choice, form, today);
    setErrors(e);
    setFailure("");
    if (Object.keys(e).length) return;
    try {
      setSubmitting(true);
      await assignForRequest({ choice, request, form, today });
      showStatusToast(`${choice.card.nickname} assigned to ${name}.`, "success");
      onSaved();
    } catch (err) {
      if (err instanceof TakenBackNotAssignedError) {
        setFailure(err.message);
        onCardsChanged(); // the card is with Finance now; show it as available
      } else {
        setFailure(errorMessage(err, "Could not assign the card."));
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen
      onClose={onClose}
      title={`Assign a card to ${name}`}
      subtitle={`${kindLabel} request`}
      size="md"
      fullScreenMobile
      closeOnBackdrop={false}
      footer={usable.length > 0
        ? <ModalFooter onCancel={onClose} submitting={submitting} formId="request-assign-form" label={takingBack ? "Take back & assign" : "Assign card"} />
        : <div className="flex justify-end"><Button type="button" variant="outline" onClick={onClose}>Close</Button></div>}
    >
      <form id="request-assign-form" onSubmit={submit} className="space-y-4 py-2">
        {/* What was asked: read-only, from the request */}
        <div className="rounded-lg border border-indigo-100 bg-indigo-50/60 px-3 py-2.5 text-sm text-indigo-900">
          <p className="font-semibold">{request.title || "Upcoming trip"}</p>
          <p className="text-xs text-indigo-800">
            {kindLabel} · {formatCardDate(request.startDate)} – {formatCardDate(request.endDate)}
            {request.requestedAt ? ` · asked ${formatCardDate(request.requestedAt.slice(0, 10))}` : ""}
          </p>
          {request.note && <p className="mt-1 text-xs italic text-indigo-800">“{request.note}”</p>}
        </div>

        <fieldset className="space-y-1.5">
          <legend className="mb-1 text-sm font-medium text-gray-700">Choose a card <span className="text-red-500">*</span></legend>
          {usable.length === 0 && (
            <div className="rounded-lg border border-dashed border-gray-300 bg-gray-50 px-3 py-4 text-center text-xs text-gray-600">
              <p className="font-semibold text-gray-700">No card is free for this trip</p>
              <p className="mt-1">
                {canAddCard
                  ? "Every active card is with someone who still needs it. Add another card, or wait for one to come back."
                  : "Every active card is with someone who still needs it. Ask Admin or Finance to add a card, or wait for one to come back."}
              </p>
              {canAddCard && (
                <Button type="button" variant="primary" size="small" className="mt-3" onClick={onAddCard}>
                  <Plus size={14} /> Add card
                </Button>
              )}
            </div>
          )}
          {choices.map(({ card, kind }) => {
            const holder = card.currentHolder;
            const busy = kind === CHOICE.BUSY;
            const selected = cardId === card.cardId;
            return (
              <label
                key={card.cardId}
                className={`flex items-center justify-between gap-3 rounded-lg border px-3 py-2 ${
                  busy ? "cursor-not-allowed border-gray-100 bg-gray-50 opacity-60"
                    : selected ? "cursor-pointer border-indigo-400 bg-indigo-50/60 ring-1 ring-indigo-400"
                      : "cursor-pointer border-gray-200 hover:border-indigo-200"
                }`}
              >
                <span className="flex min-w-0 items-center gap-3">
                  <input
                    type="radio"
                    name="request-card"
                    value={card.cardId}
                    checked={selected}
                    disabled={busy || submitting}
                    onChange={() => { setCardId(card.cardId); setErrors((p) => ({ ...p, card: "", assignedFrom: "" })); }}
                    className="h-4 w-4 shrink-0 accent-[#0a174e]"
                  />
                  <CardIdentity card={card} />
                </span>
                <span className="shrink-0 text-right text-[11px]">
                  {kind === CHOICE.AVAILABLE && <span className={`${pillClass} bg-emerald-50 text-emerald-700 ring-emerald-600/20`}>Available</span>}
                  {kind === CHOICE.TAKE_BACK && (
                    <span className="text-amber-700">
                      With {holder.employeeId === request.employeeId ? `${name} (earlier trip)` : holder.employeeName || holder.employeeId}
                      {holder.expectedReturnDate && holder.employeeId !== request.employeeId ? <><br />due back {formatCardDate(holder.expectedReturnDate)}</> : null}
                    </span>
                  )}
                  {busy && (
                    <span className="text-gray-500">
                      With {holder.employeeName || holder.employeeId}
                      <br />{holder.expectedReturnDate ? `until ${formatCardDate(holder.expectedReturnDate)}` : "no return date"}
                    </span>
                  )}
                </span>
              </label>
            );
          })}
          {errors.card && <p className="text-xs text-red-600">{errors.card}</p>}
        </fieldset>

        {takingBack && (
          <div className="flex gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
            <ArrowLeftRight size={14} className="mt-0.5 shrink-0" />
            <span>
              <b>{choice.card.nickname}</b> will be recorded as returned today by{" "}
              {choice.card.currentHolder.employeeName || choice.card.currentHolder.employeeId}, then assigned to <b>{name}</b>.
              Its earlier history is kept.
            </span>
          </div>
        )}

        {usable.length > 0 && (
          <>
            <div className="grid gap-4 sm:grid-cols-2">
              <FormInput label="Hand over on" name="assignedFrom" type="date" value={assignedFrom} requiredMark error={errors.assignedFrom}
                min={takingBack ? today : undefined}
                onChange={(e) => { const v = e.target.value; setDates((d) => ({ ...d, assignedFrom: v })); setErrors((p) => ({ ...p, assignedFrom: "" })); }}
                disabled={submitting} />
              <FormInput label="Due back (optional)" name="expectedReturnDate" type="date" value={expectedReturnDate} min={assignedFrom || undefined}
                error={errors.expectedReturnDate}
                onChange={(e) => { const v = e.target.value; setDates((d) => ({ ...d, expectedReturnDate: v })); setErrors((p) => ({ ...p, expectedReturnDate: "" })); }}
                disabled={submitting} />
            </div>
            <p className="-mt-2 text-xs text-gray-500">
              {request.tripId
                ? "Filled in from the trip. The card can only be charged on this trip's expense report."
                : "Filled in from the requested dates. No trip link: the expense report raised after the trip can use the card."}
            </p>
            <FormTextArea label="Notes (optional)" name="notes" value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={500} disabled={submitting} />
          </>
        )}

        {failure && (
          <div role="alert" className="flex gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
            <ShieldAlert size={14} className="mt-0.5 shrink-0" />
            <span>{failure}</span>
          </div>
        )}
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

  // Filters and paging (client side: one card's history is small and comes in one call).
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("ALL");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(5);

  const counts = useMemo(() => {
    const all = rows || [];
    return Object.fromEntries(HISTORY_FILTERS.map((f) => [f.key, all.filter(f.test).length]));
  }, [rows]);

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const test = HISTORY_FILTERS.find((f) => f.key === status)?.test || (() => true);
    return (rows || []).filter((r) => {
      if (!test(r)) return false;
      // Date range: keep periods that overlap [from, to]; a card still held runs to today.
      const end = r.assignedTo || todayIso();
      if (from && end < from) return false;
      if (to && r.assignedFrom > to) return false;
      if (!needle) return true;
      return [r.employeeName, r.employeeId, r.trip && tripLabel(r.trip), r.assignedBy, r.unassignedBy, r.notes, r.unassignReason]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(needle));
    });
  }, [rows, q, status, from, to]);

  useEffect(() => { setPage(1); }, [q, status, from, to, pageSize, card.cardId]);
  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, pageCount);
  const pageRows = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);
  const filtersOn = q || status !== "ALL" || from || to;
  const clearFilters = () => { setQ(""); setStatus("ALL"); setFrom(""); setTo(""); };
  const inputCls = "rounded-md border border-gray-300 px-2 py-1.5 text-xs outline-none focus:border-[#0A0082] focus:ring-2 focus:ring-[#0A0082]/20";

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
        <>
        <div className="mb-3 space-y-2 rounded-md bg-gray-50 p-2">
          <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Filter assignment history">
            {HISTORY_FILTERS.map((f) => (
              <button
                key={f.key}
                type="button"
                role="tab"
                aria-selected={status === f.key}
                onClick={() => setStatus(f.key)}
                className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition ${
                  status === f.key ? "bg-[#0a174e] text-white" : "bg-white text-gray-600 ring-1 ring-inset ring-gray-200 hover:bg-gray-100"
                }`}
              >
                {f.label} <span className={status === f.key ? "text-white/70" : "text-gray-400"}>{counts[f.key]}</span>
              </button>
            ))}
          </div>
          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-end">
            <input
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search employee, ID, trip or notes..."
              aria-label="Search assignment history"
              className={`${inputCls} w-full sm:w-64`}
            />
            <label className="flex items-center gap-1.5 text-[11px] text-gray-500">
              From
              <input type="date" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} className={inputCls} />
            </label>
            <label className="flex items-center gap-1.5 text-[11px] text-gray-500">
              To
              <input type="date" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} className={inputCls} />
            </label>
            {filtersOn && (
              <button type="button" onClick={clearFilters} className="text-[11px] font-semibold text-indigo-700 hover:underline sm:ml-auto">
                Clear filters
              </button>
            )}
          </div>
        </div>

        {filtered.length === 0 ? (
          <p className="py-6 text-center text-xs text-gray-500">No assignments match these filters.</p>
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
              {pageRows.map((r) => (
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

        {filtered.length > 0 && (
          <div className="mt-2 flex flex-col gap-2 border-t border-gray-100 pt-2 text-[11px] text-gray-500 sm:flex-row sm:items-center sm:justify-between">
            <span>
              Showing {(safePage - 1) * pageSize + 1}–{Math.min(safePage * pageSize, filtered.length)} of {filtered.length}
              {filtered.length !== rows.length ? ` (filtered from ${rows.length})` : ""}
            </span>
            <div className="flex items-center gap-2">
              <label className="flex items-center gap-1">
                Rows
                <select value={pageSize} onChange={(e) => setPageSize(Number(e.target.value))} className={`${inputCls} py-1`}>
                  {[5, 10, 25].map((n) => <option key={n} value={n}>{n}</option>)}
                </select>
              </label>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setPage(safePage - 1)}
                  disabled={safePage <= 1}
                  aria-label="Previous page"
                  className="inline-flex h-7 w-7 items-center justify-center rounded-md ring-1 ring-inset ring-gray-200 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <ChevronLeft size={14} />
                </button>
                <span className="min-w-[64px] text-center tabular-nums">Page {safePage} of {pageCount}</span>
                <button
                  type="button"
                  onClick={() => setPage(safePage + 1)}
                  disabled={safePage >= pageCount}
                  aria-label="Next page"
                  className="inline-flex h-7 w-7 items-center justify-center rounded-md ring-1 ring-inset ring-gray-200 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <ChevronRight size={14} />
                </button>
              </div>
            </div>
          </div>
        )}
        </>
      )}
    </div>
  );
}

/** Assignment-history filter chips. "Returned late" = handed back after the due date. */
const HISTORY_FILTERS = [
  { key: "ALL", label: "All", test: () => true },
  { key: "CURRENT", label: "Holds it now", test: (r) => r.current || !r.assignedTo },
  { key: "RETURNED", label: "Returned", test: (r) => !r.current && !!r.assignedTo },
  {
    key: "LATE",
    label: "Returned late / overdue",
    test: (r) => r.overdue || (!!r.assignedTo && !!r.expectedReturnDate && r.assignedTo > r.expectedReturnDate),
  },
  { key: "USED", label: "Used on expenses", test: (r) => Array.isArray(r.usage) && r.usage.length > 0 },
  { key: "UNUSED", label: "Not used", test: (r) => !Array.isArray(r.usage) || r.usage.length === 0 },
];

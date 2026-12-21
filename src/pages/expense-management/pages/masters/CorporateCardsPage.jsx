import React, { useCallback, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { useNavigate, useSearchParams } from "react-router-dom";
import Select from "react-select";
import {
  ArrowLeftRight,
  Ban,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ChevronLeft,
  ChevronRight,
  Clock,
  Eye,
  CreditCard,
  History,
  Gauge,
  Info,
  Link2,
  Lock,
  MoreHorizontal,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  ShieldAlert,
  SlidersHorizontal,
  Trash2,
  UserCheck,
  UserMinus,
  Users,
  X,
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
  formatCardMoney,
  limitStatus,
  parseCardAmount,
  todayIso,
  TRIP_TYPE_LABELS,
  tripDates,
  shownTrip,
  tripLabel,
  tripTitle,
  withoutReference,
} from "@/pages/expense-management/api/corporateCardApi";
import {
  assignForRequest,
  cardChoices,
  cardsHeldByRequester,
  CHOICE,
  defaultCardId,
  defaultDates,
  defaultSpendLimit,
  isNamedCard,
  isRequestersOwnCard,
  TakenBackNotAssignedError,
  validate,
} from "./cardRequestAssign";
import DeclineCardRequestModal from "./DeclineCardRequestModal";
import CorporateCardsGuide from "./CorporateCardsGuide";
import TableFilterBar, {
  applyTableFilters,
  distinctOptions,
  emptyFilterValues,
  inDateRange,
} from "@/pages/expense-management/components/common/TableFilterBar";
import PageViewToggle, { PAGE_VIEWS, usePageView } from "@/pages/expense-management/components/page-guide/PageViewToggle";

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
// Add, edit, assign, unassign, hotlist and reactivate: Finance Executive too (server: CorporateCardController).
// Cancel and delete stay MANAGE_ROLES.
const ASSIGN_ROLES = VIEW_ALL_ROLES;
const HOTLIST_ROLES = VIEW_ALL_ROLES;
const ADD_ROLES = VIEW_ALL_ROLES;

const FILTERS = [
  { key: "ALL", label: "All" },
  { key: "AVAILABLE", label: "Available" },
  { key: "ASSIGNED", label: "Issued" },
  { key: "OVERDUE", label: "Overdue" },
  { key: "BLOCKED", label: "Hotlisted" },
  { key: "CLOSED", label: "Cancelled" },
];

/** "CC01 · Sales" for a card's cost center; "" when it has none. */
const costCenterLabel = (c) => [c.costCenter?.costCenterCode, c.costCenter?.costCenterName].filter(Boolean).join(" · ");

const CREATED_OPTIONS = [
  { key: "ANY", label: "Any time" },
  { key: "7", label: "Last 7 days" },
  { key: "30", label: "Last 30 days" },
  { key: "90", label: "Last 90 days" },
  { key: "365", label: "Last 12 months" },
];
const SORT_OPTIONS = [
  { key: "ATTENTION", label: "Needs attention first" },
  { key: "NEWEST", label: "Newest created" },
  { key: "OLDEST", label: "Oldest created" },
  { key: "LIMIT_HIGH", label: "Credit limit: high to low" },
  { key: "LIMIT_LOW", label: "Credit limit: low to high" },
  { key: "NAME", label: "Name A to Z" },
];

const emptyCardForm = {
  nickname: "",
  issuingBank: "",
  network: "VISA",
  lastFour: "",
  cardType: "SHARED_POOL",
  currencyId: "",
  creditLimit: "",
  notes: "",
  costCenterId: "",
};

/** Where a card's spend is charged, as one short line for the card list. */
const cardCostCenterText = (card) => {
  const cc = card.costCenter;
  if (card.cardType === "INDIVIDUAL" || cc?.source === "HOME") return "Cost center: cardholder's home cost center";
  if (cc?.costCenterId) return `Cost center: ${[cc.costCenterCode, cc.costCenterName].filter(Boolean).join(" · ")}`;
  return "Cost center: the trip's cost center";
};

const pillClass = "inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset";

const STATUS_LABELS = { ACTIVE: "Active", BLOCKED: "Hotlisted", CLOSED: "Cancelled" };
const statusLabel = (status) => STATUS_LABELS[status] || (status ? status.charAt(0) + status.slice(1).toLowerCase() : "—");

const StatusPill = ({ status }) => (
  <span className={`${pillClass} ${CARD_STATUS_STYLE[status] || CARD_STATUS_STYLE.CLOSED}`}>
    {statusLabel(status)}
  </span>
);

/** The card scheme's mark, drawn in its own colours. Unknown schemes fall back to a plain card icon. */
const NetworkMark = ({ network, size }) => {
  const small = size === "sm";
  switch (network) {
    case "VISA":
      return <span className={`font-black italic leading-none tracking-tight text-[#1a1f71] ${small ? "text-[9px]" : "text-[12px]"}`}>VISA</span>;
    case "MASTERCARD": {
      const d = small ? "h-3 w-3" : "h-[15px] w-[15px]";
      return (
        <span className="flex items-center">
          <span className={`${d} rounded-full bg-[#eb001b]`} />
          <span className={`${d} -ml-1.5 rounded-full bg-[#f79e1b] mix-blend-multiply`} />
        </span>
      );
    }
    case "RUPAY":
      return (
        <span className={`font-extrabold italic leading-none tracking-tight ${small ? "text-[8px]" : "text-[10px]"}`}>
          <span className="text-[#1b3a6b]">Ru</span><span className="text-[#f37021]">Pay</span>
        </span>
      );
    case "AMEX":
      return (
        <span className={`rounded-[3px] bg-[#016fd0] px-1 py-px font-extrabold leading-none tracking-tight text-white ${small ? "text-[7px]" : "text-[8px]"}`}>
          AMEX
        </span>
      );
    case "DINERS":
      return <span className={`font-bold leading-none text-[#0079be] ${small ? "text-[7px]" : "text-[9px]"}`}>Diners</span>;
    default:
      return <CreditCard size={small ? 13 : 16} className="text-gray-400" />;
  }
};

/** A small white badge with the card scheme's logo. Greyed out when the card is hotlisted or cancelled. */
const CardThumb = ({ card, size = "md" }) => {
  const inactive = card.status === "CLOSED" || card.status === "BLOCKED" || (card.cardStatus && card.cardStatus !== "ACTIVE");
  return (
    <span
      className={`flex shrink-0 items-center justify-center rounded-md border border-gray-200 bg-white shadow-sm ${
        size === "sm" ? "h-6 w-10" : "h-8 w-12"
      } ${inactive ? "opacity-50 grayscale" : ""}`}
      title={CARD_NETWORKS.find((n) => n.value === card.network)?.label || card.network || "Card"}
      aria-hidden="true"
    >
      <NetworkMark network={card.network} size={size} />
    </span>
  );
};

const CardIdentity = ({ card }) => (
  <div className="flex min-w-[220px] items-center gap-3 text-left">
    <CardThumb card={card} />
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
  const trip = shownTrip(holder);
  return (
    <>
      {trip && (
        <p className="max-w-[240px] truncate text-indigo-700" title={`${tripTitle(trip)} ${tripDates(trip)}`}>
          Trip: {tripTitle(trip)}
        </p>
      )}
      {holder.expectedReturnDate && (
        <p className={holder.overdue ? "font-semibold text-red-600" : "text-gray-500"}>
          {holder.overdue ? "Overdue: return was due " : "Return due "}
          {formatCardDate(holder.expectedReturnDate)}
        </p>
      )}
      {holder.handBackReportedAt && (
        <p
          className="mt-1 inline-flex items-center gap-1 rounded bg-amber-50 px-1.5 py-0.5 font-semibold text-amber-800 ring-1 ring-inset ring-amber-600/20"
          title="The cardholder says they returned the card. Check you have it, then click Return to record it."
        >
          <CheckCircle2 size={12} /> Returned on {formatCardDate(String(holder.handBackReportedAt).slice(0, 10))} · Confirm return
        </p>
      )}
    </>
  );
};

/**
 * Under the holder: what they charged on the card during this holding, against the spending limit when one is set
 * (red once over it: never blocked, only shown).
 */
const HolderSpend = ({ spend, limit }) => {
  if (!spend) return null;
  const n = spend.holderLineCount || 0;
  const status = limitStatus({ spendLimit: limit, spent: spend.holderTotal, currencyCode: spend.currencyCode });
  if (status) {
    return (
      <p
        className={`mt-0.5 inline-flex flex-wrap items-center gap-1 rounded px-1.5 py-0.5 font-semibold ring-1 ring-inset ${
          status.isOver ? "bg-red-50 text-red-700 ring-red-600/20" : "bg-emerald-50 text-emerald-800 ring-emerald-600/20"
        }`}
        title={status.text}
      >
        Spent <span className="tabular-nums">{formatAmount(spend.holderTotal, spend.currencyCode)}</span>
        <span className="font-normal">of {formatAmount(limit, spend.currencyCode)} limit</span>
        {status.isOver && <span>· over by {formatAmount(status.over, spend.currencyCode)}</span>}
        <span className="font-normal opacity-80">· {n} expense{n === 1 ? "" : "s"}</span>
      </p>
    );
  }
  return (
    <p className="mt-0.5 inline-flex items-center gap-1 rounded bg-emerald-50 px-1.5 py-0.5 font-semibold text-emerald-800 ring-1 ring-inset ring-emerald-600/20">
      Spent <span className="tabular-nums">{formatAmount(spend.holderTotal, spend.currencyCode)}</span>
      <span className="font-normal text-emerald-700">· {n} expense{n === 1 ? "" : "s"}</span>
    </p>
  );
};

const STAT_TONES = {
  indigo: "bg-indigo-100 text-indigo-700",
  emerald: "bg-emerald-100 text-emerald-700",
  sky: "bg-sky-100 text-sky-700",
  amber: "bg-amber-100 text-amber-700",
  red: "bg-red-100 text-red-700",
  gray: "bg-gray-100 text-gray-500",
};

/** A count in the header strip; clicking it (when it filters the list) jumps to that filter. */
const StatTile = ({ label, value, icon: Icon, tone = "gray", onClick }) => {
  const Tag = onClick ? "button" : "div";
  return (
    <Tag
      {...(onClick ? { type: "button", onClick } : {})}
      className={`flex items-center gap-3 px-4 py-3 text-left sm:px-5 ${onClick ? "transition hover:bg-white" : ""}`}
    >
      <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${STAT_TONES[tone] || STAT_TONES.gray}`}>
        <Icon size={17} aria-hidden="true" />
      </span>
      <span className="min-w-0">
        <span className="block text-xl font-bold leading-tight tabular-nums text-[#0a174e]">{value}</span>
        <span className="block truncate text-xs font-medium text-gray-500">{label}</span>
      </span>
    </Tag>
  );
};

/** Case-insensitive "contains" across a row's searchable values. */
const matchesSearch = (q, values) =>
  !q || values.filter((v) => v != null && v !== "").some((v) => String(v).toLowerCase().includes(q));

/** A labelled dropdown filter: the label sits above a full-width select. Highlighted when not on its default value. */
function FilterSelect({ label, value, onChange, options, defaultValue }) {
  const active = defaultValue !== undefined && value !== defaultValue;
  const id = React.useId();
  return (
    <div className="min-w-0">
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium text-gray-700">{label}</label>
      <div className="relative">
        <select
          id={id}
          aria-label={label}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          // Reset what @tailwindcss/forms puts on every <select>, so only one border and one chevron show.
          className={`!m-0 h-11 w-full cursor-pointer appearance-none !rounded-lg !border !bg-white !bg-none !py-0 !pl-3 !pr-9 text-sm text-gray-900 !shadow-none !outline-none focus:!border-[#0A0082] focus:!ring-2 focus:!ring-[#0A0082]/20 ${active ? "!border-indigo-300 font-semibold" : "!border-gray-300"}`}
        >
          {options.map((o) => (
            <option key={o.key} value={o.key}>
              {o.label}{o.count != null ? ` (${o.count})` : ""}
            </option>
          ))}
        </select>
        <ChevronDown size={16} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-gray-500" aria-hidden="true" />
      </div>
    </div>
  );
}

/** A labelled min / max number filter (e.g. total amount). */
function FilterRange({ label, min, max, onMin, onMax }) {
  const box = "h-11 w-full min-w-0 rounded-lg border border-gray-300 bg-white px-3 text-sm text-gray-900 outline-none focus:border-[#0A0082] focus:ring-2 focus:ring-[#0A0082]/20";
  return (
    <div className="min-w-0">
      <span className="mb-1.5 block text-sm font-medium text-gray-700">{label}</span>
      <div className="flex items-center gap-2">
        <input type="number" min="0" inputMode="decimal" value={min} onChange={(e) => onMin(e.target.value)} placeholder="Min" aria-label={`${label} minimum`} className={box} />
        <span className="text-xs text-gray-400">to</span>
        <input type="number" min="0" inputMode="decimal" value={max} onChange={(e) => onMax(e.target.value)} placeholder="Max" aria-label={`${label} maximum`} className={box} />
      </div>
    </div>
  );
}

/**
 * Search box with a "Filters" button. The dropdown filters (and Clear) stay hidden until the button is clicked; the
 * button shows a dot while any filter is applied, so a hidden filter is never forgotten.
 */
function FilterBar({ search, onSearch, placeholder, children, shown, total, onClear }) {
  const [open, setOpen] = useState(false);
  const panelId = React.useId();
  return (
    <div className="mb-4">
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative min-w-[220px] flex-1 lg:max-w-xl">
          <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" aria-hidden="true" />
          <input
            type="search"
            value={search}
            onChange={(e) => onSearch(e.target.value)}
            placeholder={placeholder}
            aria-label={placeholder}
            className="h-10 w-full rounded-lg border border-gray-300 pl-9 pr-3 text-sm shadow-sm outline-none focus:border-[#0A0082] focus:ring-2 focus:ring-[#0A0082]/20"
          />
        </div>
        {total != null && (
          <p className="text-xs text-gray-500">
            Showing <b className="tabular-nums text-gray-700">{shown}</b> of <span className="tabular-nums">{total}</span>
          </p>
        )}
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          aria-controls={panelId}
          className={`relative ml-auto inline-flex h-10 items-center gap-2 rounded-lg border bg-white px-3.5 text-sm font-semibold shadow-sm transition focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0A0082]/40 ${
            open ? "border-2 border-[#0a174e] text-[#0a174e]" : "border-gray-300 text-gray-700 hover:border-gray-400"
          }`}
        >
          <SlidersHorizontal size={16} aria-hidden="true" />
          Filters
          {open ? <ChevronUp size={14} aria-hidden="true" /> : <ChevronDown size={14} aria-hidden="true" />}
          {onClear && <span className="absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full bg-indigo-600 ring-2 ring-white" title="Filters applied" />}
        </button>
      </div>
      {open && (
        <div id={panelId} className="mt-3 border-t border-gray-100 pt-4">
          <div className="grid grid-cols-1 gap-x-4 gap-y-4 sm:grid-cols-2 lg:grid-cols-4">{children}</div>
          {onClear && (
            <div className="mt-3 flex justify-end">
              <button
                type="button"
                onClick={onClear}
                className="inline-flex h-9 items-center gap-1 rounded-lg px-2.5 text-xs font-semibold text-gray-600 hover:bg-gray-100 hover:text-gray-900"
              >
                <X size={13} aria-hidden="true" /> Clear filters
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

const initials = (name) =>
  String(name || "?").trim().split(/\s+/).slice(0, 2).map((w) => w.charAt(0).toUpperCase()).join("") || "?";

const Avatar = ({ name }) => (
  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-indigo-100 to-indigo-200 text-sm font-bold text-indigo-800" aria-hidden="true">
    {initials(name)}
  </span>
);

/** One line under the cardholder in the card list: spent so far, against the limit when one is set (red once over). */
const CompactSpend = ({ spend, limit }) => {
  if (!spend) return null;
  const n = spend.holderLineCount || 0;
  const status = limitStatus({ spendLimit: limit, spent: spend.holderTotal, currencyCode: spend.currencyCode });
  const pct = status && status.limit > 0 ? Math.min(100, Math.round((status.used / status.limit) * 100)) : null;
  return (
    <div className="mt-0.5 flex items-center gap-2 text-gray-500" title={status?.text}>
      <span className={status?.isOver ? "font-semibold text-red-600" : ""}>
        <b className={`tabular-nums ${status?.isOver ? "" : "text-gray-800"}`}>{formatAmount(spend.holderTotal, spend.currencyCode)}</b>
        {status && <> of {formatAmount(limit, spend.currencyCode)}</>}
        {" "}· {n} exp.
      </span>
      {pct !== null && (
        <span className="h-1 w-14 shrink-0 overflow-hidden rounded-full bg-gray-200" aria-hidden="true">
          <span className={`block h-full rounded-full ${status.isOver ? "bg-red-500" : pct >= 80 ? "bg-amber-500" : "bg-emerald-500"}`} style={{ width: `${Math.max(pct, 2)}%` }} />
        </span>
      )}
    </div>
  );
};

const MENU_TONES = { red: "text-red-600 hover:bg-red-50", amber: "text-amber-700 hover:bg-amber-50", emerald: "text-emerald-700 hover:bg-emerald-50" };

/**
 * "More actions" menu for a card row. Rendered in a portal with fixed position so the table's horizontal scroll
 * container does not clip it; flips upwards near the bottom of the window.
 */
function RowMenu({ items, label }) {
  const [pos, setPos] = useState(null);
  const btnRef = React.useRef(null);
  const menuRef = React.useRef(null);
  const close = useCallback(() => setPos(null), []);

  const open = () => {
    const r = btnRef.current.getBoundingClientRect();
    const estHeight = items.length * 36 + 12;
    const up = r.bottom + estHeight > window.innerHeight - 8;
    setPos({ right: window.innerWidth - r.right, ...(up ? { bottom: window.innerHeight - r.top + 4 } : { top: r.bottom + 4 }) });
  };

  useEffect(() => {
    if (!pos) return undefined;
    const onDown = (e) => {
      if (!menuRef.current?.contains(e.target) && !btnRef.current?.contains(e.target)) close();
    };
    const onKey = (e) => { if (e.key === "Escape") close(); };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
    };
  }, [pos, close]);

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        aria-label={label}
        title="More actions"
        aria-haspopup="menu"
        aria-expanded={!!pos}
        onClick={() => (pos ? close() : open())}
        className={`inline-flex h-8 w-8 items-center justify-center rounded-md border transition ${
          pos ? "border-gray-300 bg-gray-100 text-gray-800" : "border-gray-200 bg-white text-gray-500 hover:bg-gray-50 hover:text-gray-800"
        }`}
      >
        <MoreHorizontal size={16} />
      </button>
      {pos && createPortal(
        <div
          ref={menuRef}
          role="menu"
          aria-label={label}
          style={{ position: "fixed", right: pos.right, top: pos.top, bottom: pos.bottom }}
          className="z-[1000] min-w-[200px] rounded-lg border border-gray-200 bg-white py-1 shadow-lg"
        >
          {items.map((it, i) => (
            <React.Fragment key={it.label}>
              {it.divider && i > 0 && <div className="my-1 border-t border-gray-100" />}
              <button
                type="button"
                role="menuitem"
                disabled={it.disabled}
                title={it.title}
                onClick={() => { close(); it.onClick(); }}
                className={`flex w-full items-center gap-2.5 px-3 py-2 text-left text-sm transition disabled:cursor-not-allowed disabled:opacity-40 ${
                  MENU_TONES[it.tone] || "text-gray-700 hover:bg-gray-50"
                }`}
              >
                <it.icon size={15} className="shrink-0" aria-hidden="true" />
                {it.label}
              </button>
            </React.Fragment>
          ))}
        </div>,
        document.body,
      )}
    </>
  );
}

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
  const canHotlist = hasRole(HOTLIST_ROLES);
  const canAssign = hasRole(ASSIGN_ROLES);
  const canAdd = hasRole(ADD_ROLES);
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

  // "How it works" (the default) or the cards (?view=data). A link from a notification (a card request, or the overdue /
  // hand-back filters) opens the data it points to.
  const navigate = useNavigate();
  const [pageView, setPageView] = usePageView();
  const LINK_PARAMS = ["cardRequestFor", "cardRequestId", "tripType", "tripId", "filter"];
  const openedByLink = LINK_PARAMS.some((k) => searchParams.get(k));
  const showGuide = pageView === PAGE_VIEWS.GUIDE && !openedByLink;
  // Choosing "How it works" while the page is focused on a link must drop that focus, or the guide stays hidden.
  const handlePageViewChange = (next) => {
    if (next === PAGE_VIEWS.GUIDE && openedByLink) {
      setSearchParams((prev) => {
        const nextParams = new URLSearchParams(prev);
        [...LINK_PARAMS, "view"].forEach((k) => nextParams.delete(k));
        return nextParams;
      });
      setFilter("ALL");
      return;
    }
    setPageView(next);
  };
  const requestCardForTrip = () =>
    navigate("/expense-management/cash-advance/request", {
      state: { requestType: "CORPORATE_CARD", returnTo: "/expense-management/corporate-cards" },
    });

  const [cards, setCards] = useState([]);
  const [loading, setLoading] = useState(canViewAll);
  // ?filter=OVERDUE (from the overdue notification) or ?filter=ASSIGNED (from a hand-back notification) opens that tab.
  const [filter, setFilter] = useState(() => {
    const fromLink = (searchParams.get("filter") || "").toUpperCase();
    return FILTERS.some((f) => f.key === fromLink) ? fromLink : "ALL";
  });
  const linkFilter = (searchParams.get("filter") || "").toUpperCase();
  // Which of the two main tabs is open: "requests" or "cards". null = not chosen yet (picked once requests load).
  const [view, setView] = useState(() => (FILTERS.some((f) => f.key === linkFilter) ? "cards" : null));
  useEffect(() => {
    if (FILTERS.some((f) => f.key === linkFilter)) {
      setFilter(linkFilter);
      setView("cards");
    }
  }, [linkFilter]);
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState("ALL");
  const [costCenterFilter, setCostCenterFilter] = useState("ALL");
  const [minLimit, setMinLimit] = useState("");
  const [maxLimit, setMaxLimit] = useState("");
  const [createdFilter, setCreatedFilter] = useState("ANY");
  const [sortBy, setSortBy] = useState("ATTENTION");
  // Status filter of the "Card requests" tab (pending / manager / active / returned); null = the panel picks.
  const [requestStatus, setRequestStatus] = useState(null);
  const showCards = useCallback((key) => { setFilter(key); setView("cards"); }, []);

  const [myCards, setMyCards] = useState([]);
  const [teamCards, setTeamCards] = useState([]);

  const [cardModal, setCardModal] = useState(null); // { card | null }
  const [assignCard, setAssignCard] = useState(null);
  const [unassignCard, setUnassignCard] = useState(null);
  const [linkTripCard, setLinkTripCard] = useState(null); // held card whose trip link is being set
  const [limitCard, setLimitCard] = useState(null); // held card whose spending limit is being changed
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
  // Requests still with the reporting manager: shown read only, so Finance sees what is coming.
  const [awaitingManager, setAwaitingManager] = useState([]);
  const loadRequests = useCallback(async () => {
    if (!canAssign) return;
    const [pending, awaiting] = await Promise.all([
      corporateCardApi.pendingRequests().catch(() => []),
      corporateCardApi.awaitingManagerRequests().catch(() => []),
    ]);
    setPendingRequests(Array.isArray(pending) ? pending : []);
    setAwaitingManager(Array.isArray(awaiting) ? awaiting : []);
    setRequestsLoaded(true);
  }, [canAssign]);
  // The approved request Finance is declining (reason required; the employee is told).
  const [requestToDecline, setRequestToDecline] = useState(null);

  // The waiting request whose assign dialog is open.
  const [requestToAssign, setRequestToAssign] = useState(null);
  // The card to preselect in that dialog: one the requester already holds, when Finance chose "Move to this trip".
  const [preferCardId, setPreferCardId] = useState(null);
  const openRequest = useCallback((request, cardId = null) => {
    setPreferCardId(cardId);
    setRequestToAssign(request);
  }, []);

  // Waiting requests by employee, so a card its holder has asked to use on another trip is highlighted in the list.
  const requestsByEmployee = useMemo(() => {
    const map = new Map();
    pendingRequests.forEach((r) => { if (!map.has(r.employeeId)) map.set(r.employeeId, r); });
    return map;
  }, [pendingRequests]);

  // From a notification link: open that request's assign dialog once the waiting list has loaded. A request that is no
  // longer waiting (a card was assigned, or its trip ended) is explained instead of opening an empty dialog.
  const linkedTripId = canAssign ? searchParams.get("tripId") : null;
  const linkedRequestId = canAssign ? searchParams.get("cardRequestId") : null;
  useEffect(() => {
    if ((!linkedTripId && !linkedRequestId) || !requestsLoaded) return;
    const match = pendingRequests.find((r) =>
      linkedRequestId ? r.requestId === linkedRequestId : r.tripId === linkedTripId);
    if (match) {
      openRequest(match, cardsHeldByRequester(cards, match)[0]?.cardId || null);
    } else {
      showStatusToast("This card request is no longer waiting: a card was already issued against it, or its trip has ended.", "info", { autoClose: 7000 });
    }
    clearCardRequest();
  }, [linkedTripId, linkedRequestId, requestsLoaded, pendingRequests, clearCardRequest, openRequest, cards]);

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
      .filter((c) => typeFilter === "ALL" || c.cardType === typeFilter)
      .filter((c) => costCenterFilter === "ALL" || costCenterLabel(c) === costCenterFilter)
      .filter((c) => {
        const limit = c.creditLimit != null ? Number(c.creditLimit) : null;
        if (minLimit !== "" && (limit == null || limit < Number(minLimit))) return false;
        if (maxLimit !== "" && (limit == null || limit > Number(maxLimit))) return false;
        return true;
      })
      .filter((c) => {
        if (createdFilter === "ANY") return true;
        const t = c.createdAt ? new Date(c.createdAt).getTime() : NaN;
        return !Number.isNaN(t) && t >= Date.now() - Number(createdFilter) * 86400000;
      })
      .filter((c) =>
        matchesSearch(q, [c.nickname, c.issuingBank, c.network, c.lastFour, c.currentHolder?.employeeName, c.currentHolder?.employeeId])
      )
      // Cards the holder says they handed back go first (oldest report first), so Finance confirms them before anything else.
      .map((c, i) => ({ c, i }))
      .sort((a, b) => {
        const created = (x) => (x.c.createdAt ? new Date(x.c.createdAt).getTime() : 0);
        const limit = (x) => (x.c.creditLimit != null ? Number(x.c.creditLimit) : -1);
        if (sortBy === "NEWEST") return created(b) - created(a) || a.i - b.i;
        if (sortBy === "OLDEST") return created(a) - created(b) || a.i - b.i;
        if (sortBy === "LIMIT_HIGH") return limit(b) - limit(a) || a.i - b.i;
        if (sortBy === "LIMIT_LOW") return limit(a) - limit(b) || a.i - b.i;
        if (sortBy === "NAME") return String(a.c.nickname || "").localeCompare(String(b.c.nickname || "")) || a.i - b.i;
        const ra = a.c.currentHolder?.handBackReportedAt;
        const rb = b.c.currentHolder?.handBackReportedAt;
        if (ra && rb) return new Date(ra) - new Date(rb) || a.i - b.i;
        if (ra) return -1;
        if (rb) return 1;
        return a.i - b.i;
      })
      .map(({ c }) => c);
  }, [cards, filter, search, typeFilter, costCenterFilter, minLimit, maxLimit, createdFilter, sortBy]);
  const costCenters = useMemo(() => [...new Set(cards.map(costCenterLabel).filter(Boolean))].sort((a, b) => a.localeCompare(b)), [cards]);
  const cardFiltersOn = filter !== "ALL" || typeFilter !== "ALL" || costCenterFilter !== "ALL" || minLimit !== "" || maxLimit !== "" || createdFilter !== "ANY" || sortBy !== "ATTENTION";
  const clearCardFilters = () => {
    setFilter("ALL"); setTypeFilter("ALL"); setCostCenterFilter("ALL"); setMinLimit(""); setMaxLimit(""); setCreatedFilter("ANY"); setSortBy("ATTENTION"); setSearch("");
  };

  // Default tab: the request queue when something is waiting for a card, otherwise the card list.
  const activeView = !canAssign
    ? "cards"
    : view ?? (requestsLoaded && pendingRequests.length > 0 ? "requests" : "cards");
  const mainTabs = [
    canAssign && { key: "requests", label: "Card requests", icon: UserCheck, count: pendingRequests.length, alert: pendingRequests.length > 0 },
    { key: "cards", label: "All cards", icon: CreditCard, count: cards.length },
  ].filter(Boolean);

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

      <div className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
        <div className="flex flex-col gap-4 p-4 sm:p-5 lg:flex-row lg:items-start lg:justify-between">
          <div className="flex min-w-0 items-start gap-3.5">
            <span className="hidden h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#0a174e] to-indigo-600 text-white shadow-sm sm:flex">
              <CreditCard size={20} />
            </span>
            <div className="min-w-0">
              <h1 className="text-xl font-bold text-[#0a174e]">Corporate Cards</h1>
              <p className="mt-0.5 max-w-3xl text-sm text-gray-500">
                {canManage
                  ? "Onboard company cards, issue them to cardholders and record their return. Card spend is settled by the company and never reimbursed."
                  : canAssign
                    ? "Every company card and its cardholder. You can onboard, edit, issue, return, hotlist and reactivate cards; only Admin and Finance can cancel or delete them."
                    : canViewAll
                    ? "Every company card and its cardholder. Only Admin and Finance can change cards."
                    : "Use company cards for work expenses only. No reimbursement is provided."}
              </p>
            </div>
          </div>
          <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:items-center">
            <PageViewToggle view={showGuide ? PAGE_VIEWS.GUIDE : PAGE_VIEWS.DATA} onChange={handlePageViewChange} dataLabel="Corporate cards" />
            {canAdd && (
              <Button onClick={() => setCardModal({ card: null })} variant="primary" size="medium" className="w-full shrink-0 whitespace-nowrap shadow-sm sm:w-auto">
                <Plus size={16} /> Onboard card
              </Button>
            )}
          </div>
        </div>
        {canViewAll && !loading && !showGuide && (
          <div className="grid grid-cols-2 divide-x divide-y divide-gray-100 border-t border-gray-100 bg-gray-50/50 sm:grid-cols-3 sm:divide-y-0 lg:grid-cols-5">
            <StatTile label="Total cards" value={stats.ALL} icon={CreditCard} tone="indigo" onClick={() => showCards("ALL")} />
            <StatTile label="Available" value={stats.AVAILABLE} icon={CheckCircle2} tone="emerald" onClick={() => showCards("AVAILABLE")} />
            <StatTile label="With cardholders" value={stats.ASSIGNED} icon={UserCheck} tone="sky" onClick={() => showCards("ASSIGNED")} />
            <StatTile label="Overdue" value={stats.OVERDUE} icon={Clock} tone={stats.OVERDUE > 0 ? "red" : "gray"} onClick={() => showCards("OVERDUE")} />
            {canAssign && (
              <StatTile label="Requests waiting" value={pendingRequests.length} icon={Users} tone={pendingRequests.length > 0 ? "amber" : "gray"}
                onClick={() => { setRequestStatus("pending"); setView("requests"); }} />
            )}
          </div>
        )}
      </div>

      {showGuide ? (
        <CorporateCardsGuide onRequestCard={requestCardForTrip} />
      ) : (
      <>
      {canViewAll && (
        <section className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm" data-cards-workspace>
          <div className="flex flex-col gap-1 border-b border-gray-200 px-4 pt-2 sm:flex-row sm:items-end sm:justify-between sm:px-5">
            <div className="flex gap-1 overflow-x-auto" role="tablist" aria-label="Corporate cards">
              {mainTabs.map(({ key, label, icon: Icon, count, alert }) => {
                const selected = activeView === key;
                return (
                  <button
                    key={key}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    onClick={() => setView(key)}
                    className={`-mb-px inline-flex items-center gap-2 whitespace-nowrap border-b-2 px-3 py-3 text-sm font-semibold transition ${
                      selected ? "border-[#0a174e] text-[#0a174e]" : "border-transparent text-gray-500 hover:text-gray-800"
                    }`}
                  >
                    <Icon size={16} aria-hidden="true" />
                    {label}
                    <span className={`min-w-[1.4rem] rounded-full px-1.5 text-center text-[11px] tabular-nums ${
                      alert ? "bg-amber-100 text-amber-800" : selected ? "bg-[#0a174e] text-white" : "bg-gray-100 text-gray-600"
                    }`}>{count}</span>
                  </button>
                );
              })}
            </div>
            <p className="hidden pb-3 text-xs text-gray-500 md:block">
              {activeView === "requests"
                ? "Employees asking for a card, cards with cardholders now, and returns."
                : "Every company card and who holds it. Click a row for its issuance history."}
            </p>
          </div>

          <div className="p-4 sm:p-5" role="tabpanel" aria-label={activeView === "requests" ? "Card requests" : "All cards"}>
          {activeView === "requests" ? (
            <CardRequestsPanel
              requests={pendingRequests}
              awaitingManager={awaitingManager}
              cards={cards}
              status={requestStatus}
              onStatusChange={setRequestStatus}
              onAssign={openRequest}
              onDecline={setRequestToDecline}
              onReturn={setUnassignCard}
              canAssign={canAssign}
              version={historyVersion}
            />
          ) : (
          <>
          <FilterBar
            search={search}
            onSearch={setSearch}
            placeholder="Search card, bank, last 4 digits or cardholder"
            shown={visibleCards.length}
            total={cards.length}
            onClear={cardFiltersOn || search ? clearCardFilters : null}
          >
            <FilterSelect
              label="Status"
              value={filter}
              onChange={setFilter}
              defaultValue="ALL"
              options={FILTERS.map((f) => ({ key: f.key, label: f.key === "ALL" ? "All statuses" : f.label, count: stats[f.key] }))}
            />
            <FilterSelect
              label="Type"
              value={typeFilter}
              onChange={setTypeFilter}
              defaultValue="ALL"
              options={[{ key: "ALL", label: "All types" }, ...CARD_TYPES.map((t) => ({ key: t.value, label: t.label }))]}
            />
            <FilterSelect
              label="Cost center"
              value={costCenterFilter}
              onChange={setCostCenterFilter}
              defaultValue="ALL"
              options={[{ key: "ALL", label: "All cost centers" }, ...costCenters.map((b) => ({ key: b, label: b }))]}
            />
            <FilterRange label="Total amount" min={minLimit} max={maxLimit} onMin={setMinLimit} onMax={setMaxLimit} />
            <FilterSelect label="Created" value={createdFilter} onChange={setCreatedFilter} defaultValue="ANY" options={CREATED_OPTIONS} />
            <FilterSelect label="Sort by" value={sortBy} onChange={setSortBy} defaultValue="ATTENTION" options={SORT_OPTIONS} />
          </FilterBar>

          {loading ? (
            <div className="py-16"><LoadingSpinner text="Loading corporate cards..." /></div>
          ) : visibleCards.length === 0 ? (
            <EmptyState
              title={cards.length === 0 ? "No corporate cards yet" : "No cards match"}
              text={cards.length === 0
                ? canAdd ? "Onboard the first company card. You only need its last 4 digits." : "Admin or Finance has not onboarded any cards."
                : "Try another filter or search, or clear the filters."}
            />
          ) : (
            <div className="w-full overflow-x-auto rounded-xl border border-gray-200">
              <table className="min-w-full divide-y divide-gray-100 text-sm">
                <thead className="bg-gray-50 text-left text-[11px] font-semibold uppercase tracking-wide text-gray-500">
                  <tr>
                    <th className="px-4 py-2.5">Card</th>
                    <th className="px-4 py-2.5">Cardholder</th>
                    <th className="px-4 py-2.5">Status</th>
                    <th className="px-4 py-2.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 bg-white">
                  {visibleCards.map((card) => {
                    const expanded = expandedId === card.cardId;
                    const toggle = () => setExpandedId(expanded ? null : card.cardId);
                    const holder = card.currentHolder;
                    const awaitingReturn = !!holder?.handBackReportedAt;
                    // The holder asked for a card for another trip: this card can move to it (highlighted).
                    const movableRequest = card.status === "ACTIVE" && !isNamedCard(card) && holder
                      ? requestsByEmployee.get(holder.employeeId) || null
                      : null;

                    // One main action per row; everything else goes in the "more" menu.
                    let primary = null;
                    if (canAssign && holder && awaitingReturn) {
                      primary = (
                        <Button type="button" variant="primary" size="small"
                          className="h-8 whitespace-nowrap border-amber-500 !bg-amber-500 px-3 text-xs text-white hover:!bg-amber-600"
                          onClick={() => setUnassignCard(card)}
                          title="The cardholder says they returned the card. Check you have it, then record the return.">
                          <UserMinus size={14} /> Confirm return
                        </Button>
                      );
                    } else if (canAssign && movableRequest) {
                      primary = (
                        <Button type="button" variant="primary" size="small" className="h-8 whitespace-nowrap px-3 text-xs"
                          onClick={() => openRequest(movableRequest, card.cardId)}
                          title={`Move this card to ${movableRequest.title}: the current holding is closed today and the card is issued again to ${holder.employeeName || holder.employeeId} for the requested trip.`}>
                          <ArrowLeftRight size={14} /> Move to trip
                        </Button>
                      );
                    } else if (canAssign && card.status === "ACTIVE" && !holder) {
                      primary = (
                        <Button type="button" variant="primary" size="small" className="h-8 whitespace-nowrap px-3 text-xs" onClick={() => setAssignCard(card)}>
                          <UserCheck size={14} /> Issue
                        </Button>
                      );
                    } else if (canAssign && holder) {
                      primary = (
                        <Button type="button" variant="outline" size="small" className="h-8 whitespace-nowrap px-3 text-xs" onClick={() => setUnassignCard(card)}>
                          <UserMinus size={14} /> Return
                        </Button>
                      );
                    }

                    const menu = [
                      canAssign && holder && (awaitingReturn || movableRequest) && { label: "Record return", icon: UserMinus, onClick: () => setUnassignCard(card) },
                      canAssign && holder && !isNamedCard(card) && !movableRequest && { label: holder.trip ? "Change trip" : "Link trip", icon: Link2, onClick: () => setLinkTripCard(card) },
                      canAssign && holder && { label: holder.spendLimit != null ? "Change spending limit" : "Set spending limit", icon: Gauge, onClick: () => setLimitCard(card) },
                      canAssign && card.status !== "CLOSED" && { label: "Edit card", icon: Pencil, onClick: () => setCardModal({ card }) },
                      canHotlist && card.status === "ACTIVE" && { label: "Hotlist (lost / stolen)", icon: Ban, tone: "amber", onClick: () => setStatusChange({ card, status: "BLOCKED" }), divider: true },
                      canHotlist && card.status === "BLOCKED" && { label: "Reactivate card", icon: RotateCcw, tone: "emerald", onClick: () => setStatusChange({ card, status: "ACTIVE" }), divider: true },
                      canManage && card.status !== "CLOSED" && {
                        label: "Cancel card", icon: Lock, disabled: !!holder, onClick: () => setStatusChange({ card, status: "CLOSED" }),
                        title: holder ? "Record the card's return before cancelling it" : "Cancel card permanently",
                      },
                      canManage && card.status !== "CLOSED" && { label: "Delete card", icon: Trash2, tone: "red", title: "Only if never issued or used", onClick: () => setDeleteCard(card) },
                    ].filter(Boolean);

                    const cardType = CARD_TYPES.find((t) => t.value === card.cardType)?.label || card.cardType;
                    return (
                    <React.Fragment key={card.cardId}>
                    <tr
                      className={`cursor-pointer align-middle transition-colors ${
                        expanded ? "bg-indigo-50/40"
                          : awaitingReturn ? "bg-amber-50/60 hover:bg-amber-50"
                            : movableRequest ? "bg-indigo-50/40 hover:bg-indigo-50/70"
                              : "hover:bg-gray-50"
                      }`}
                      onClick={(e) => { if (!e.target.closest("button, a, input")) toggle(); }}
                      aria-expanded={expanded}
                    >
                      <td className={`px-4 py-2.5 ${awaitingReturn ? "shadow-[inset_3px_0_0_0_#f59e0b]" : movableRequest ? "shadow-[inset_3px_0_0_0_#4f46e5]" : ""}`}>
                        <div className="flex items-center gap-2.5">
                          <button
                            type="button"
                            onClick={toggle}
                            aria-label={expanded ? "Hide issuance history" : "Show issuance history"}
                            title={expanded ? "Hide issuance history" : "Show issuance history"}
                            className="-ml-1 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded text-gray-400 hover:bg-gray-100 hover:text-gray-700"
                          >
                            {expanded ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
                          </button>
                          <CardThumb card={card} />
                          <div className="min-w-0">
                            <p className="flex items-center gap-1.5 truncate font-semibold text-[#0a174e]">
                              {card.nickname}
                              <span className="rounded bg-gray-100 px-1.5 py-px text-[10px] font-medium text-gray-500">{cardType}</span>
                            </p>
                            <p className="truncate text-xs text-gray-500">
                              {card.issuingBank} · {card.network} · <span className="font-mono">{card.maskedNumber}</span>
                              {card.spend?.lineCount > 0 && (
                                <span title="Every expense ever charged on this card, across all cardholders">
                                  {" "}· {formatAmount(card.spend.total, card.spend.currencyCode)} spent
                                </span>
                              )}
                            </p>
                            <p className="truncate text-[11px] text-gray-400">{cardCostCenterText(card)}</p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-2.5">
                        {holder ? (
                          <div className="min-w-0 max-w-[340px] text-xs">
                            <p className="truncate text-sm font-semibold text-gray-800">{holder.employeeName || holder.employeeId}</p>
                            <p className="truncate text-gray-500">
                              {shownTrip(holder) && (
                                <span className="text-indigo-700" title={`${tripTitle(shownTrip(holder))} ${tripDates(shownTrip(holder))}`}>{tripTitle(shownTrip(holder))} · </span>
                              )}
                              {holder.expectedReturnDate ? (
                                <span className={holder.overdue ? "font-semibold text-red-600" : ""}>
                                  {holder.overdue ? "Overdue since " : "Due "}{formatCardDate(holder.expectedReturnDate)}
                                </span>
                              ) : (
                                <>Issued {formatCardDate(holder.assignedFrom)}</>
                              )}
                            </p>
                            <CompactSpend spend={card.spend} limit={holder.spendLimit} />
                            {awaitingReturn && (
                              <p className="mt-0.5 inline-flex items-center gap-1 font-medium text-amber-700">
                                <CheckCircle2 size={12} /> Cardholder says returned on {formatCardDate(String(holder.handBackReportedAt).slice(0, 10))}
                              </p>
                            )}
                            {movableRequest && (
                              <p className="mt-0.5 flex items-center gap-1 truncate font-medium text-indigo-700"
                                title={`${movableRequest.title} · ${formatCardDate(movableRequest.startDate)} – ${formatCardDate(movableRequest.endDate)}`}>
                                <ArrowLeftRight size={12} className="shrink-0" />
                                <span className="truncate">Wants it for {withoutReference(movableRequest.title)}</span>
                              </p>
                            )}
                          </div>
                        ) : (
                          <span className="text-xs text-gray-400">{card.status === "ACTIVE" ? "In Finance custody" : "—"}</span>
                        )}
                      </td>
                      <td className="px-4 py-2.5">
                        <StatusPill status={card.status} />
                        {card.statusReason && card.status !== "ACTIVE" && (
                          <p className="mt-0.5 max-w-[160px] truncate text-[11px] text-gray-400" title={card.statusReason}>{card.statusReason}</p>
                        )}
                      </td>
                      <td className="px-4 py-2.5">
                        <div className="flex items-center justify-end gap-1.5">
                          {primary}
                          {menu.length > 0 && <RowMenu items={menu} label={`More actions for ${card.nickname}`} />}
                        </div>
                      </td>
                    </tr>
                    {expanded && (
                      <tr className="bg-indigo-50/20">
                        <td colSpan={4} className="px-4 pb-4 pt-1">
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
          </>
          )}
          </div>
        </section>
      )}

      {isManager && (
        <section className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
          <h2 className="flex items-center gap-2 text-sm font-bold text-[#0a174e]"><Users size={16} /> Cards issued to my team</h2>
          <p className="mt-0.5 text-xs text-gray-500">So you know which card an expense was paid with when you approve it. Only Finance can issue cards.</p>
          {teamCards.length === 0 ? (
            <p className="mt-3 rounded-lg bg-gray-50 px-3 py-4 text-center text-xs text-gray-500">No company card is issued to your team right now.</p>
          ) : (
            <ul className="mt-3 divide-y divide-gray-100">
              {teamCards.map((c) => (
                <li key={c.cardId} className="flex flex-col gap-1 py-2.5 sm:flex-row sm:items-center sm:justify-between">
                  <CardIdentity card={c} />
                  <div className="text-xs text-gray-600 sm:text-right">
                    <p><b>{c.currentHolder?.employeeName || c.currentHolder?.employeeId}</b> · issued {formatCardDate(c.currentHolder?.assignedFrom)}</p>
                    <HolderTrip holder={c.currentHolder} />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      <MyCardsSection cards={myCards} liveVersion={liveVersion} onChanged={loadMine} compact={canViewAll} />
      </>
      )}

      {cardModal && (
        <CardFormModal card={cardModal.card} onClose={() => setCardModal(null)} onSaved={() => { setCardModal(null); refreshAll(); }} />
      )}
      {assignCard && (
        <AssignModal
          card={assignCard}
          cards={cards}
          onClose={() => setAssignCard(null)}
          onSaved={() => { setAssignCard(null); refreshAll(); }}
        />
      )}
      {requestToAssign && (
        <RequestAssignModal
          request={requestToAssign}
          preferCardId={preferCardId}
          cards={cards}
          canAddCard={canAdd}
          onAddCard={() => { setRequestToAssign(null); setCardModal({ card: null }); }}
          onClose={() => setRequestToAssign(null)}
          onCardsChanged={refreshAll}
          onSaved={() => { setRequestToAssign(null); refreshAll(); }}
        />
      )}
      {requestToDecline && (
        <DeclineCardRequestModal
          request={requestToDecline}
          onClose={() => setRequestToDecline(null)}
          onDeclined={() => { setRequestToDecline(null); refreshAll(); }}
        />
      )}
      {linkTripCard && (
        <LinkTripModal card={linkTripCard} onClose={() => setLinkTripCard(null)} onSaved={() => { setLinkTripCard(null); refreshAll(); }} />
      )}
      {limitCard && (
        <SpendLimitModal card={limitCard} onClose={() => setLimitCard(null)} onSaved={() => { setLimitCard(null); refreshAll(); }} />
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
        message={`Delete "${deleteCard?.nickname}" (${deleteCard?.maskedNumber})? Only a card that was never issued or charged on an expense can be deleted. Otherwise cancel it, so its history is kept.`}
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

const REQUEST_STATUSES = [
  { key: "pending", label: "Waiting for a card" },
  { key: "manager", label: "With manager" },
  { key: "active", label: "Card in use" },
  { key: "returned", label: "Returned" },
];

function EmployeeCell({ name, id }) {
  return (
    <div className="min-w-0">
      <p className="truncate font-semibold text-gray-800">{name || id}</p>
      {name && id && <p className="text-xs text-gray-500">{id}</p>}
    </div>
  );
}

/** A held card's state for Finance: cardholder says returned, overdue, or with the cardholder. */
function issuedCardStatus(holder) {
  if (holder.handBackReportedAt) return { label: "Cardholder says returned", tone: "bg-amber-50 text-amber-700 ring-amber-600/20" };
  if (holder.overdue) return { label: "Overdue", tone: "bg-red-50 text-red-700 ring-red-600/20" };
  return { label: "With cardholder", tone: "bg-emerald-50 text-emerald-700 ring-emerald-600/20" };
}

/**
 * Finance: the "Card requests" tab. One table at a time, picked with the Status filter - Waiting for a card (approved by
 * the manager; "Issue card" or "Decline"), With manager (not yet approved; read only), Card in use (cards with a
 * cardholder now; "Record return") and Returned (past issues across every card, loaded when chosen) - plus a search.
 */
function CardRequestsPanel({ requests, awaitingManager = [], cards, status, onStatusChange, onAssign, onDecline, onReturn, canAssign, version }) {
  const issued = cards.filter((c) => c.currentHolder);
  const activeTab = status ?? (requests.length > 0 ? "pending" : issued.length > 0 ? "active" : "pending");
  const [search, setSearch] = useState("");
  const q = search.trim().toLowerCase();

  // Returned: every card's past issues, newest return first. Loaded when first chosen and after changes.
  const [returned, setReturned] = useState(null);
  const cardKey = cards.map((c) => c.cardId).join(",");
  useEffect(() => {
    if (activeTab !== "returned") return undefined;
    let live = true;
    setReturned(null);
    Promise.all(
      cards.map((c) =>
        corporateCardApi
          .history(c.cardId)
          .then((rows) => (Array.isArray(rows) ? rows : []).filter((r) => !r.current && r.assignedTo).map((r) => ({ ...r, card: c })))
          .catch(() => []),
      ),
    ).then((lists) => {
      if (!live) return;
      setReturned(lists.flat().sort((a, b) => String(b.assignedTo).localeCompare(String(a.assignedTo))));
    });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab, cardKey, version]);

  const counts = { pending: requests.length, manager: awaitingManager.length, active: issued.length, returned: returned ? returned.length : null };
  const [viewing, setViewing] = useState(null); // { assignmentId, card, employeeName, employeeId }

  const requestMatches = (r) => matchesSearch(q, [r.employeeName, r.employeeId, withoutReference(r.title), r.note]);
  const shownPending = requests.filter(requestMatches);
  const shownManager = awaitingManager.filter(requestMatches);
  const shownIssued = issued.filter((c) => matchesSearch(q, [
    c.currentHolder.employeeName, c.currentHolder.employeeId, c.nickname, c.lastFour, shownTrip(c.currentHolder) && tripTitle(shownTrip(c.currentHolder)),
  ]));
  const shownReturned = (returned || []).filter((r) => matchesSearch(q, [r.employeeName, r.employeeId, r.card?.nickname, r.card?.lastFour, r.trip && tripTitle(r.trip)]));
  const shown = { pending: shownPending, manager: shownManager, active: shownIssued, returned: shownReturned }[activeTab];
  const total = counts[activeTab];
  const noMatch = "No results match your search.";

  return (
    <div data-finance-card-requests>
      <FilterBar
        search={search}
        onSearch={setSearch}
        placeholder="Search employee, trip or card"
        shown={shown.length}
        total={total}
        onClear={search ? () => setSearch("") : null}
      >
        <FilterSelect
          label="Status"
          value={activeTab}
          onChange={onStatusChange}
          options={REQUEST_STATUSES.map((s) => ({ ...s, count: counts[s.key] }))}
        />
        {requests.length > 0 && activeTab !== "pending" && (
          <button
            type="button"
            onClick={() => onStatusChange("pending")}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-amber-50 px-3 text-xs font-semibold text-amber-800 ring-1 ring-inset ring-amber-600/20 hover:bg-amber-100"
          >
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-amber-500" aria-hidden="true" />
            {requests.length} waiting for a card
          </button>
        )}
      </FilterBar>

      <div role="region" aria-label={REQUEST_STATUSES.find((t) => t.key === activeTab).label}>
        {activeTab === "pending" && (
          <MyCardsTableShell
            empty={shownPending.length === 0}
            emptyText={requests.length === 0 ? "No card requests waiting. A request leaves this list once a card is issued against it, or when its trip ends." : noMatch}
          >
            <thead className={myThead}>
              <tr>
                <th className={myTh}>Employee</th>
                <th className={myTh}>Trip</th>
                <th className={myTh}>Trip dates</th>
                <th className={myTh}>Needed on card</th>
                <th className={myTh}>Requested</th>
                <th className={myTh}>Note</th>
                <th className={`${myTh} text-right`}>Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 bg-white">
              {shownPending.map((r) => {
                // A pooled card the requester already holds from an earlier trip: highlighted, and it can move to this trip.
                const held = cardsHeldByRequester(cards, r);
                const heldCard = held[0] || null;
                return (
                  <tr key={`${r.kind}:${r.requestId}`} className={heldCard ? "bg-indigo-50/30 hover:bg-indigo-50/60" : "hover:bg-gray-50/60"}>
                    <td className={`${myTd} ${heldCard ? "shadow-[inset_3px_0_0_0_#4f46e5]" : ""}`}>
                      <div className="flex items-center gap-2.5">
                        <Avatar name={r.employeeName || r.employeeId} />
                        <EmployeeCell name={r.employeeName} id={r.employeeId} />
                      </div>
                    </td>
                    <td className={myTd}>
                      <p className="max-w-[260px] truncate font-medium text-gray-800" title={withoutReference(r.title)}>{withoutReference(r.title)}</p>
                      <span className="mt-0.5 inline-flex rounded-md bg-gray-100 px-1.5 py-0.5 text-[11px] font-medium text-gray-600">
                        {REQUEST_KIND_LABELS[r.kind] || r.kind}
                      </span>
                      {held.map((c) => (
                        <p key={c.cardId} className="mt-1.5 flex max-w-[300px] items-center gap-1.5 text-xs font-medium text-indigo-800"
                          title={shownTrip(c.currentHolder) ? `For ${tripLabel(shownTrip(c.currentHolder))}` : undefined}>
                          <CardThumb card={c} size="sm" />
                          <span className="truncate">
                            Already holds {c.nickname} <span className="font-mono font-normal text-gray-500">{c.maskedNumber}</span>
                            {c.currentHolder.expectedReturnDate && (
                              <span className={c.currentHolder.overdue ? "font-semibold text-red-600" : "font-normal text-gray-500"}>
                                {" "}· {c.currentHolder.overdue ? "overdue since " : "due "}{formatCardDate(c.currentHolder.expectedReturnDate)}
                              </span>
                            )}
                          </span>
                        </p>
                      ))}
                    </td>
                    <td className={`${myTd} whitespace-nowrap text-gray-700`}>{formatCardDate(r.startDate)} – {formatCardDate(r.endDate)}</td>
                    <td className={`${myTd} whitespace-nowrap text-gray-700`}>{r.amountNeeded != null ? formatCardMoney(r.amountNeeded) : <span className="text-gray-400">—</span>}</td>
                    <td className={`${myTd} whitespace-nowrap text-gray-700`}>{formatCardDate((r.requestedAt || "").slice(0, 10))}</td>
                    <td className={myTd}>
                      {r.note
                        ? <p className="line-clamp-2 max-w-[200px] text-gray-700" title={r.note}>{r.note}</p>
                        : <span className="text-gray-400">—</span>}
                    </td>
                    <td className={`${myTd} text-right`}>
                      <div className="flex flex-col items-end gap-1">
                        {heldCard ? (
                          <Button
                            type="button"
                            variant="primary"
                            size="small"
                            className="h-8 whitespace-nowrap px-3 text-xs"
                            onClick={() => onAssign(r, heldCard.cardId)}
                            title={`${heldCard.nickname} stays with ${r.employeeName || r.employeeId}: its current holding is closed today and it is issued again for this trip.`}
                          >
                            <ArrowLeftRight size={14} /> Move {heldCard.nickname} here
                          </Button>
                        ) : (
                          <Button type="button" variant="primary" size="small" className="h-8 whitespace-nowrap px-3 text-xs" onClick={() => onAssign(r)}>
                            <UserCheck size={14} /> Issue card
                          </Button>
                        )}
                        <div className="flex items-center gap-3 whitespace-nowrap">
                          {heldCard && (
                            <button type="button" onClick={() => onAssign(r)} className="text-xs font-semibold text-indigo-700 hover:underline">
                              Issue a different card
                            </button>
                          )}
                          {onDecline && (
                            <button
                              type="button"
                              onClick={() => onDecline(r)}
                              className="text-xs font-semibold text-rose-700 hover:underline"
                              title="Decline with a reason; the employee is told and can ask again"
                            >
                              Decline request
                            </button>
                          )}
                        </div>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </MyCardsTableShell>
        )}

        {activeTab === "manager" && (
          <MyCardsTableShell
            empty={shownManager.length === 0}
            emptyText={awaitingManager.length === 0 ? "No card request is waiting for a manager's approval." : noMatch}
          >
            <thead className={myThead}>
              <tr>
                <th className={myTh}>Employee</th>
                <th className={myTh}>Trip</th>
                <th className={myTh}>Trip dates</th>
                <th className={myTh}>Needed on card</th>
                <th className={myTh}>Requested</th>
                <th className={myTh}>Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 bg-white">
              {shownManager.map((r) => (
                <tr key={`${r.kind}:${r.requestId}`} className="hover:bg-gray-50/60">
                  <td className={myTd}><EmployeeCell name={r.employeeName} id={r.employeeId} /></td>
                  <td className={myTd}>
                    <p className="max-w-[260px] truncate font-medium text-gray-800" title={withoutReference(r.title)}>{withoutReference(r.title)}</p>
                    <span className="text-[11px] text-gray-500">{REQUEST_KIND_LABELS[r.kind] || r.kind}</span>
                  </td>
                  <td className={`${myTd} whitespace-nowrap text-gray-700`}>{formatCardDate(r.startDate)} – {formatCardDate(r.endDate)}</td>
                  <td className={`${myTd} whitespace-nowrap text-gray-700`}>{r.amountNeeded != null ? formatCardMoney(r.amountNeeded) : <span className="text-gray-400">—</span>}</td>
                  <td className={`${myTd} whitespace-nowrap text-gray-700`}>{formatCardDate((r.requestedAt || "").slice(0, 10))}</td>
                  <td className={myTd}>
                    <span className={`${pillClass} whitespace-nowrap bg-amber-50 text-amber-700 ring-amber-600/20`}>Waiting for manager</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </MyCardsTableShell>
        )}

        {activeTab === "active" && (
          <MyCardsTableShell empty={shownIssued.length === 0} emptyText={issued.length === 0 ? "No card is with a cardholder right now." : noMatch}>
            <thead className={myThead}>
              <tr>
                <th className={myTh}>Cardholder</th>
                <th className={myTh}>Card</th>
                <th className={myTh}>Trip</th>
                <th className={myTh}>Issued on</th>
                <th className={myTh}>Return by</th>
                <th className={myTh}>Status</th>
                <th className={`${myTh} text-right`}>Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 bg-white">
              {shownIssued.map((c) => {
                const h = c.currentHolder;
                const st = issuedCardStatus(h);
                return (
                  <tr key={c.cardId} className="hover:bg-gray-50/60">
                    <td className={myTd}><EmployeeCell name={h.employeeName} id={h.employeeId} /></td>
                    <td className={myTd}><CardCell card={c} /></td>
                    <td className={myTd}><TripCell trip={shownTrip(h)} /></td>
                    <td className={`${myTd} whitespace-nowrap text-gray-700`}>{formatCardDate(h.assignedFrom)}</td>
                    <td className={`${myTd} whitespace-nowrap ${h.overdue ? "font-semibold text-red-600" : "text-gray-700"}`}>
                      {h.expectedReturnDate ? formatCardDate(h.expectedReturnDate) : <span className="font-normal text-gray-400">—</span>}
                    </td>
                    <td className={myTd}><span className={`${pillClass} whitespace-nowrap ${st.tone}`}>{st.label}</span></td>
                    <td className={`${myTd} text-right`}>
                      <div className="flex items-center justify-end gap-1.5">
                        <IconAction title="View transactions" className="text-indigo-700 hover:bg-indigo-50" onClick={() => setViewing({ assignmentId: h.assignmentId, card: c, employeeName: h.employeeName, employeeId: h.employeeId })}>
                          <Eye size={15} />
                        </IconAction>
                        {canAssign && (
                          <Button type="button" variant="outline" size="small" className="h-8 whitespace-nowrap px-2.5 text-xs" onClick={() => onReturn(c)}>
                            <UserMinus size={14} /> Record return
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </MyCardsTableShell>
        )}

        {activeTab === "returned" && (
          returned === null ? (
            <div className="flex justify-center py-8"><LoadingSpinner /></div>
          ) : (
            <MyCardsTableShell empty={shownReturned.length === 0} emptyText={returned.length === 0 ? "No card has been returned yet." : noMatch}>
              <thead className={myThead}>
                <tr>
                  <th className={myTh}>Cardholder</th>
                  <th className={myTh}>Card</th>
                  <th className={myTh}>Trip</th>
                  <th className={myTh}>Issued on</th>
                  <th className={myTh}>Returned on</th>
                  <th className={myTh}>Return recorded by</th>
                  <th className={myTh}>Status</th>
                  <th className={`${myTh} text-right`}>Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 bg-white">
                {shownReturned.map((r) => {
                  const late = r.expectedReturnDate && r.assignedTo > r.expectedReturnDate;
                  return (
                    <tr key={r.assignmentId} className="hover:bg-gray-50/60">
                      <td className={myTd}><EmployeeCell name={r.employeeName} id={r.employeeId} /></td>
                      <td className={myTd}><CardCell card={r.card} /></td>
                      <td className={myTd}><TripCell trip={r.trip} /></td>
                      <td className={`${myTd} whitespace-nowrap text-gray-700`}>{formatCardDate(r.assignedFrom)}</td>
                      <td className={`${myTd} whitespace-nowrap text-gray-700`}>{formatCardDate(r.assignedTo)}</td>
                      <td className={`${myTd} text-gray-700`}>{r.unassignedBy || <span className="text-gray-400">—</span>}</td>
                      <td className={myTd}>
                        <span className={`${pillClass} whitespace-nowrap ${late ? "bg-amber-50 text-amber-700 ring-amber-600/20" : "bg-gray-100 text-gray-600 ring-gray-500/20"}`}>
                          {late ? "Returned late" : "Returned"}
                        </span>
                      </td>
                      <td className={`${myTd} text-right`}>
                        <IconAction title="View transactions" className="text-indigo-700 hover:bg-indigo-50" onClick={() => setViewing({ assignmentId: r.assignmentId, card: r.card, employeeName: r.employeeName, employeeId: r.employeeId })}>
                          <Eye size={15} />
                        </IconAction>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </MyCardsTableShell>
          )
        )}
      </div>
      {viewing && <CardTransactionsModal issue={viewing} onClose={() => setViewing(null)} />}
    </div>
  );
}

/** Finance: what a cardholder charged on the card during one issue - requested vs used, then every expense line. */
function CardTransactionsModal({ issue, onClose }) {
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    corporateCardApi
      .transactions(issue.assignmentId)
      .then((d) => live && setData(d))
      .catch((err) => {
        if (!live) return;
        setFailed(true);
        showStatusToast(errorMessage(err, "Could not load the card transactions."), "error");
      });
    return () => { live = false; };
  }, [issue.assignmentId]);

  const cur = data?.currencyCode;
  const requested = data?.requestedAmount;
  const used = Number(data?.usedAmount || 0);
  const left = requested != null ? Number(requested) - used : null;

  return (
    <Modal
      isOpen
      onClose={onClose}
      title="Card transactions"
      subtitle={`${issue.card.nickname} ${issue.card.maskedNumber} · ${issue.employeeName || issue.employeeId}`}
      size="xl"
    >
      <div className="space-y-4 py-2" data-card-transactions>
        {!data && !failed && <div className="flex justify-center py-10"><LoadingSpinner /></div>}
        {failed && <p className="py-8 text-center text-sm text-gray-500">The transactions could not be loaded.</p>}
        {data && (
          <>
            <div className="grid gap-3 sm:grid-cols-4">
              <div className="rounded-lg border border-gray-200 p-3">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-500">Trip</p>
                <p className="mt-1 truncate text-sm font-semibold text-gray-800" title={tripTitle(data.trip)}>{data.trip ? tripTitle(data.trip) : "Not linked"}</p>
                <p className="text-xs text-gray-500">
                  {formatCardDate(data.assignedFrom)} – {data.assignedTo ? formatCardDate(data.assignedTo) : "now"}
                </p>
              </div>
              <div className="rounded-lg border border-gray-200 p-3">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-500">{data.requestedLabel || "Amount requested"}</p>
                <p className="mt-1 text-lg font-bold tabular-nums text-[#0a174e]">{requested != null ? formatAmount(requested, cur) : "—"}</p>
              </div>
              <div className="rounded-lg border border-indigo-200 bg-indigo-50/50 p-3">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-indigo-700">Used on the card</p>
                <p className="mt-1 text-lg font-bold tabular-nums text-indigo-900">{formatAmount(used, cur)}</p>
                <p className="text-xs text-indigo-700">{data.lines.length} expense{data.lines.length === 1 ? "" : "s"}</p>
              </div>
              <div className={`rounded-lg border p-3 ${left != null && left < 0 ? "border-red-200 bg-red-50/60" : "border-emerald-200 bg-emerald-50/50"}`}>
                <p className={`text-[11px] font-semibold uppercase tracking-wide ${left != null && left < 0 ? "text-red-700" : "text-emerald-700"}`}>
                  {left != null && left < 0 ? "Over the requested amount" : "Not used"}
                </p>
                <p className={`mt-1 text-lg font-bold tabular-nums ${left != null && left < 0 ? "text-red-800" : "text-emerald-800"}`}>
                  {left != null ? formatAmount(Math.abs(left), cur) : "—"}
                </p>
              </div>
            </div>

            {data.lines.length === 0 ? (
              <p className="rounded-lg border border-dashed border-gray-300 py-8 text-center text-sm text-gray-500">
                Nothing has been charged on this card for this issue yet.
              </p>
            ) : (
              <div className="overflow-x-auto rounded-lg border border-gray-200">
                <table className="min-w-full divide-y divide-gray-100 text-sm">
                  <thead className={myThead}>
                    <tr>
                      <th className={myTh}>Date</th>
                      <th className={myTh}>Merchant</th>
                      <th className={myTh}>Category</th>
                      <th className={myTh}>Description</th>
                      <th className={myTh}>Expense report</th>
                      <th className={`${myTh} text-right`}>Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100 bg-white">
                    {data.lines.map((l) => (
                      <tr key={l.lineItemId} className="align-top">
                        <td className={`${myTd} whitespace-nowrap text-gray-700`}>{formatCardDate(l.expenseDate)}</td>
                        <td className={`${myTd} font-medium text-gray-800`}>{l.merchantName || "—"}</td>
                        <td className={`${myTd} text-gray-700`}>{l.categoryName || "—"}</td>
                        <td className={`${myTd} max-w-[220px] text-xs text-gray-600`}>
                          {l.description ? <span className="line-clamp-2" title={l.description}>{l.description}</span> : <span className="text-gray-400">—</span>}
                        </td>
                        <td className={`${myTd} text-xs`}>
                          <p className="font-medium text-gray-800">{l.reportTitle || l.reportNumber}</p>
                          {l.reportStatus && <p className="text-gray-500">{l.reportStatus.replace(/_/g, " ").toLowerCase()}</p>}
                        </td>
                        <td className={`${myTd} whitespace-nowrap text-right tabular-nums`}>
                          <p className="font-semibold text-gray-800">{formatAmount(l.amount, l.currencyCode)}</p>
                          {l.baseAmount != null && l.currencyCode && cur && l.currencyCode !== cur && (
                            <p className="text-xs text-gray-500">{formatAmount(l.baseAmount, cur)}</p>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot className="bg-gray-50 text-sm">
                    <tr>
                      <td colSpan={5} className="px-3 py-2.5 text-right font-semibold text-gray-700">Total used</td>
                      <td className="px-3 py-2.5 text-right font-bold tabular-nums text-[#0a174e]">{formatAmount(used, cur)}</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </>
        )}
      </div>
    </Modal>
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

/**
 * Under a card the employee holds: how much of the trip's spending limit is used. Over the limit is allowed (the card
 * may already have been charged) but the employee sees that it is flagged for their manager and Finance.
 */
function MyCardLimit({ card: c }) {
  const status = limitStatus({ spendLimit: c.spendLimit, spent: c.spent, currencyCode: c.limitCurrencyCode });
  if (!status) return null;
  const pct = status.limit > 0 ? Math.min(100, Math.round((status.used / status.limit) * 100)) : 100;
  return (
    <div
      data-card-limit
      className={`rounded-lg border px-3 py-2 text-xs ${status.isOver ? "border-red-200 bg-red-50 text-red-800" : "border-gray-200 bg-white text-gray-700"}`}
    >
      <p className="flex items-center justify-between gap-2 font-semibold">
        <span className="inline-flex items-center gap-1"><Gauge size={13} /> Trip spending limit</span>
        <span className="tabular-nums">{formatCardMoney(status.limit, c.limitCurrencyCode)}</span>
      </p>
      <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-gray-100" aria-hidden>
        <div className={`h-full rounded-full ${status.isOver ? "bg-red-500" : pct >= 80 ? "bg-amber-500" : "bg-emerald-500"}`} style={{ width: `${pct}%` }} />
      </div>
      <p className="mt-1">
        {status.isOver
          ? `${status.text}. These expenses are still saved, and flagged for your manager and Finance. Ask Finance if you need a higher limit.`
          : `${formatCardMoney(status.used, c.limitCurrencyCode)} used · ${formatCardMoney(status.left, c.limitCurrencyCode)} left`}
      </p>
    </div>
  );
}

/**
 * Under a card the employee holds: "I've handed it back" tells Finance (who confirms by unassigning). Once told, shows
 * that Finance is confirming; a reminder can be sent again after 24 hours.
 */
function HandBackAction({ card, onDone, compact = false, iconOnly = false }) {
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const [sending, setSending] = useState(false);
  const [allAdded, setAllAdded] = useState(false);
  const reportedAt = card.handBackReportedAt ? new Date(card.handBackReportedAt) : null;
  // Reports whose expenses on this card still need the Manager's and Finance's approval.
  const blockers = Array.isArray(card.returnBlockers) ? card.returnBlockers : [];
  const blocked = blockers.length > 0;
  const canRemind = !reportedAt || Date.now() - reportedAt.getTime() >= 24 * 60 * 60 * 1000;

  const send = async () => {
    try {
      setSending(true);
      await corporateCardApi.reportHandedBack(card.assignmentId, note.trim());
      showStatusToast("Finance has been notified. The card stays issued to you until they confirm the return.", "success");
      setOpen(false);
      setNote("");
      setAllAdded(false);
      onDone?.();
    } catch (err) {
      showStatusToast(errorMessage(err, "Could not notify Finance."), "error", 8000);
    } finally {
      setSending(false);
    }
  };

  return (
    <>
      {blocked && !compact && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
          <p className="flex items-center gap-1.5 font-semibold">
            <Clock size={14} className="shrink-0" /> You can return this card once its expenses are approved
          </p>
          <p className="mt-0.5">Add every expense paid with it; your manager and Finance must approve them.</p>
          <ul className="mt-1 list-disc space-y-0.5 pl-5">
            {blockers.map((b) => <li key={b}>{b}</li>)}
          </ul>
        </div>
      )}
      {blocked && compact && !iconOnly && (
        <p className="mb-1 inline-flex items-center gap-1 whitespace-nowrap text-[11px] font-medium text-amber-800" title={blockers.join("\n")}>
          <Clock size={12} /> Expenses awaiting approval
        </p>
      )}
      {reportedAt && iconOnly ? (
        <span
          title={`Finance is confirming the return (you notified them on ${formatCardDate(String(card.handBackReportedAt).slice(0, 10))})${canRemind && !blocked ? ". Click to remind them." : "."}`}
          className="inline-flex"
        >
          <button
            type="button"
            onClick={() => setOpen(true)}
            disabled={!canRemind || blocked}
            aria-label="Remind Finance"
            className={`inline-flex h-7 w-7 items-center justify-center rounded-md transition ${!canRemind || blocked ? "cursor-default text-amber-500" : "text-amber-600 hover:bg-amber-50"}`}
          >
            <Clock size={14} aria-hidden="true" />
          </button>
        </span>
      ) : reportedAt && compact ? (
        <div className="inline-flex flex-col items-end gap-0.5 text-xs text-amber-800">
          <span className="inline-flex items-center gap-1 whitespace-nowrap font-medium">
            <Clock size={12} /> Finance confirming return
          </span>
          <span className="whitespace-nowrap text-[11px] text-amber-700">
            Notified {formatCardDate(String(card.handBackReportedAt).slice(0, 10))}
            {canRemind && !blocked && (
              <>
                {" · "}
                <button type="button" onClick={() => setOpen(true)} className="font-semibold underline">Remind</button>
              </>
            )}
          </span>
        </div>
      ) : reportedAt ? (
        <div className="flex items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
          <span className="flex min-w-0 items-center gap-1.5">
            <Clock size={14} className="shrink-0" />
            <span>You notified Finance on {formatCardDate(String(card.handBackReportedAt).slice(0, 10))}. Waiting for them to confirm.</span>
          </span>
          {canRemind && !blocked && (
            <button type="button" onClick={() => setOpen(true)} className="shrink-0 font-semibold text-amber-900 underline">
              Remind
            </button>
          )}
        </div>
      ) : iconOnly ? (
        <span title={blocked ? "Your card expenses must be approved by your manager and Finance first" : "I've returned the card"} className="inline-flex">
          <button
            type="button"
            onClick={() => setOpen(true)}
            disabled={blocked}
            aria-label="I've returned the card"
            className={`inline-flex h-7 w-7 items-center justify-center rounded-md transition focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 ${blocked ? "cursor-not-allowed text-gray-300" : "text-emerald-600 hover:bg-emerald-50 hover:text-emerald-800"}`}
          >
            <CheckCircle2 size={14} aria-hidden="true" />
          </button>
        </span>
      ) : (
        <Button type="button" variant="outline" size="small" onClick={() => setOpen(true)} disabled={blocked}
          title={blocked ? "Your card expenses must be approved by your manager and Finance first" : undefined}
          className={compact ? "whitespace-nowrap" : "w-full"}>
          <CheckCircle2 size={14} /> I've returned the card
        </Button>
      )}

      {open && (
        <Modal
          isOpen
          onClose={() => !sending && setOpen(false)}
          title={reportedAt ? "Remind Finance" : "Return the card?"}
          subtitle={`${card.nickname} ${card.maskedNumber}`}
          size="sm"
          closeOnBackdrop={false}
          footer={
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button type="button" variant="outline" onClick={() => setOpen(false)} disabled={sending} className="w-full sm:w-auto">Cancel</Button>
              <Button type="button" variant="primary" onClick={send} loading={sending} loadingText="Sending..."
                disabled={sending || (!reportedAt && !allAdded)} className="w-full sm:w-auto">
                Notify Finance
              </Button>
            </div>
          }
        >
          <div className="space-y-3 py-2">
            <p className="text-sm text-gray-700">
              Finance will check they have the card and record the return. Until then it stays issued to you.
            </p>
            {!reportedAt && (
              <label className="flex items-start gap-2 rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-sm text-gray-700">
                <input type="checkbox" className="mt-0.5" checked={allAdded} onChange={(e) => setAllAdded(e.target.checked)} disabled={sending} />
                <span>I have added every expense I paid with this card, and they are approved by my manager and Finance.</span>
              </label>
            )}
            <FormTextArea label="Note for Finance (optional)" name="note" value={note} onChange={(e) => setNote(e.target.value)}
              maxLength={500} placeholder="e.g. Handed to Ramesh at the Finance desk" disabled={sending} />
          </div>
        </Modal>
      )}
    </>
  );
}

const MY_CARD_TABS = [
  { key: "pending", label: "Requests", icon: Clock },
  { key: "active", label: "Actively used", icon: CreditCard },
  { key: "waiting", label: "Pending", icon: UserCheck },
  { key: "returned", label: "Returned", icon: History },
];

const myTh = "py-3 px-3 whitespace-nowrap";
const myTd = "py-3 px-3 align-middle";

/** Where a card request stands: manager first, then Finance, then the card Finance gave for it. */
function requestStage(r) {
  if (r.assignedCard) return { label: `Card assigned · ${r.assignedCard}`, tone: "bg-emerald-50 text-emerald-700 ring-emerald-600/20" };
  if (r.stage === "MANAGER_REJECTED") return { label: "Rejected by manager", tone: "bg-rose-50 text-rose-700 ring-rose-600/20" };
  if (r.stage === "FINANCE_DECLINED") return { label: "Declined by Finance", tone: "bg-rose-50 text-rose-700 ring-rose-600/20" };
  if (r.stage === "PENDING_FINANCE") return { label: "Approved · waiting for Finance", tone: "bg-sky-50 text-sky-700 ring-sky-600/20" };
  return { label: "Waiting for manager approval", tone: "bg-amber-50 text-amber-700 ring-amber-600/20" };
}

/** A held card's state: overdue, due today, hotlisted, or simply with the employee. */
function activeCardStatus(c, today) {
  const due = c.expectedReturnDate;
  if (c.cardStatus && c.cardStatus !== "ACTIVE") return { label: statusLabel(c.cardStatus), tone: "bg-gray-100 text-gray-700 ring-gray-500/20" };
  if (due && due < today) return { label: "Overdue", tone: "bg-red-50 text-red-700 ring-red-600/20" };
  if (due && due === today) return { label: "Return today", tone: "bg-amber-50 text-amber-700 ring-amber-600/20" };
  return { label: "With you", tone: "bg-emerald-50 text-emerald-700 ring-emerald-600/20" };
}

function MyCardsTableShell({ children, empty, emptyText }) {
  if (empty) {
    return (
      <div className="flex flex-col items-center rounded-xl border border-dashed border-gray-300 bg-gray-50/60 px-4 py-8 text-center">
        <CreditCard className="mb-2 h-9 w-9 text-gray-300" />
        <p className="max-w-md text-sm text-gray-600">{emptyText}</p>
      </div>
    );
  }
  return (
    <div className="overflow-x-auto rounded-xl border border-gray-200 shadow-sm">
      <table className="w-full min-w-[60rem] text-left text-xs text-gray-700">{children}</table>
    </div>
  );
}

const myThead = "bg-gradient-to-r from-blue-900 to-indigo-900 text-left text-[11px] font-semibold uppercase tracking-wider text-white";

function CardCell({ card: c }) {
  return (
    <div className="flex min-w-0 items-center gap-2.5">
      <CardThumb card={c} size="sm" />
      <div className="min-w-0">
        <p className="truncate font-semibold text-gray-800">{c.nickname}</p>
        <p className="font-mono text-xs text-gray-500">{c.maskedNumber}</p>
      </div>
    </div>
  );
}

function TripCell({ trip }) {
  if (!trip) return <span className="text-gray-400">Not linked</span>;
  return (
    <div className="min-w-0 max-w-[260px]">
      <p className="truncate text-gray-800" title={tripTitle(trip)}>{tripTitle(trip)}</p>
      {tripDates(trip) && <p className="text-xs text-gray-500">{tripDates(trip)}</p>}
    </div>
  );
}

/** The eye button in My cards: a read-only summary of one holding of a card. */
function MyCardDetailsButton({ card: c }) {
  const [open, setOpen] = useState(false);
  const rows = [
    ["Card", `${c.nickname} ${c.maskedNumber}`],
    ["Type", c.cardType === "INDIVIDUAL" ? "Individual" : c.cardType === "SHARED_POOL" ? "Shared pool" : "—"],
    ["Bank name", [c.issuingBank, c.network].filter(Boolean).join(" · ") || "—"],
    ["Trip", c.trip ? tripTitle(c.trip) : "Not linked"],
    ["Trip dates", c.trip && tripDates(c.trip) ? tripDates(c.trip) : "—"],
    ["Issued", formatCardDate(c.assignedFrom)],
    [c.current ? "Return by" : "Returned", c.current ? (c.expectedReturnDate ? formatCardDate(c.expectedReturnDate) : "—") : (c.assignedTo ? formatCardDate(c.assignedTo) : "—")],
  ];
  return (
    <>
      <span title="View details" className="inline-flex">
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={`View card ${c.nickname}`}
        className="inline-flex h-7 w-7 items-center justify-center rounded-md text-gray-600 transition hover:bg-gray-100 hover:text-gray-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400"
      >
        <Eye size={14} aria-hidden="true" />
      </button>
      </span>
      {open && (
        <Modal
          isOpen
          onClose={() => setOpen(false)}
          title="Card details"
          subtitle={`${c.nickname} ${c.maskedNumber}`}
          size="sm"
          footer={<div className="flex justify-end"><Button type="button" variant="outline" onClick={() => setOpen(false)}>Close</Button></div>}
        >
          <dl className="grid grid-cols-[7rem_1fr] gap-x-3 gap-y-2 py-2 text-sm">
            {rows.map(([k, v]) => (
              <React.Fragment key={k}>
                <dt className="text-gray-500">{k}</dt>
                <dd className="font-medium text-gray-800">{v}</dd>
              </React.Fragment>
            ))}
          </dl>
          {c.current && <div className="mt-2 max-w-sm"><MyCardLimit card={c} /></div>}
        </Modal>
      )}
    </>
  );
}

/**
 * "My cards": the caller's own cards in three tabs - Pending (requests not yet given a card), Actively used (cards with
 * them now) and Returned (cards they held before). {@code compact} (Admin / Finance, who manage cards above) shrinks it to
 * one line while they have no card, request or history of their own.
 */
function MyCardsSection({ cards, liveVersion, onChanged, compact = false }) {
  const current = cards.filter((c) => c.current);
  const past = cards.filter((c) => !c.current);
  const [requests, setRequests] = useState([]);
  const navigate = useNavigate();
  // A card is asked for through the cash advance form, with "Corporate Card" chosen, so it carries the same details
  // (title, cost centre, currency, purpose, dates, documents). Submitting it also sends the card request to Finance.
  const openCardRequest = () =>
    navigate("/expense-management/cash-advance/request", {
      state: { requestType: "CORPORATE_CARD", returnTo: "/expense-management/corporate-cards" },
    });
  const [tab, setTab] = useState(null);
  // One set of filter values per tab, so switching tabs keeps what was typed in each.
  const [filterValuesByTab, setFilterValuesByTab] = useState({});

  const loadRequests = useCallback(() => {
    corporateCardApi
      .myUpcomingTripRequests()
      .then((data) => setRequests(Array.isArray(data) ? data : []))
      .catch(() => setRequests([]));
  }, []);
  useEffect(() => { loadRequests(); }, [loadRequests, liveVersion]);

  // Every request stays listed: waiting ones first, then those given a card (shown with the card) or turned down.
  const pending = [...requests.filter((r) => !r.assignedCard), ...requests.filter((r) => r.assignedCard)];
  // "Pending": the caller own requests still waiting for their manager (not decided, not given a card).
  const waiting = requests.filter((r) => !r.assignedCard && !["MANAGER_REJECTED", "FINANCE_DECLINED", "PENDING_FINANCE"].includes(r.stage));
  const today = todayIso();
  const counts = { pending: pending.length, active: current.length, waiting: waiting.length, returned: past.length };
  // Opens on the first tab with something in it, active cards first.
  const activeTab = tab ?? (current.length > 0 ? "active" : pending.length > 0 ? "pending" : waiting.length > 0 ? "waiting" : past.length > 0 ? "returned" : "active");

  // Search + filters for the open tab, one per column (same bar as My Expenses and My Advances).
  const isCardTab = activeTab === "active" || activeTab === "returned";
  const cardAll = activeTab === "active" ? current : past;
  const reqAll = activeTab === "waiting" ? waiting : pending;
  const typeLabel = (c) => (c.cardType === "INDIVIDUAL" ? "Individual" : c.cardType === "SHARED_POOL" ? "Shared pool" : "");
  const tripName = (c) => (c.trip ? tripTitle(c.trip) : "");
  const filterDefs = isCardTab
    ? [
        {
          key: "q", label: "Search", type: "search", placeholder: "Search card, bank, trip or last 4 digits",
          match: (c, v) => matchesSearch(String(v).trim().toLowerCase(), [c.nickname, c.maskedNumber, c.issuingBank, c.network, tripName(c), typeLabel(c)]),
        },
        {
          key: "type", label: "Type", type: "select",
          options: [{ label: "All types", value: "" }, { label: "Individual", value: "INDIVIDUAL" }, { label: "Shared pool", value: "SHARED_POOL" }],
          match: (c, v) => c.cardType === v,
        },
        { key: "bank", label: "Bank", type: "select", options: distinctOptions(cardAll, (c) => c.issuingBank, "All banks"), match: (c, v) => c.issuingBank === v },
        { key: "trip", label: "Trip", type: "select", options: distinctOptions(cardAll, (c) => tripName(c), "All trips"), match: (c, v) => tripName(c) === v },
        ...(activeTab === "active"
          ? [{ key: "status", label: "Status", type: "select", options: distinctOptions(cardAll, (c) => activeCardStatus(c, today).label, "All statuses"), match: (c, v) => activeCardStatus(c, today).label === v }]
          : []),
        { key: "issued", label: "Issued date", type: "dateRange", match: (c, v) => inDateRange(c.assignedFrom, v) },
        {
          key: "returnDate", label: "Return date", type: "dateRange",
          match: (c, v) => inDateRange(activeTab === "active" ? c.expectedReturnDate : c.assignedTo, v),
        },
      ]
    : [
        {
          key: "q", label: "Search", type: "search", placeholder: "Search trip, status or remarks",
          match: (r, v) => matchesSearch(String(v).trim().toLowerCase(), [withoutReference(r.purpose), requestStage(r).label, r.stageNote]),
        },
        { key: "status", label: "Status", type: "select", options: distinctOptions(reqAll, (r) => requestStage(r).label, "All statuses"), match: (r, v) => requestStage(r).label === v },
        { key: "tripDates", label: "Trip dates", type: "dateRange", match: (r, v) => inDateRange(r.startDate, v) },
        { key: "requested", label: "Requested on", type: "dateRange", match: (r, v) => inDateRange(r.requestedAt, v) },
      ];
  const filterValues = { ...emptyFilterValues(filterDefs), ...filterValuesByTab[activeTab] };
  const cardRows = applyTableFilters(cardAll, filterDefs, filterValues);
  const reqRows = applyTableFilters(reqAll, filterDefs, filterValues);
  const tabRowsAll = isCardTab ? cardAll : reqAll;
  const tabRowsShown = isCardTab ? cardRows : reqRows;

  if (compact && current.length === 0 && past.length === 0 && requests.length === 0) {
    return (
      <section className="flex flex-col gap-2 rounded-xl border border-gray-200 bg-white px-4 py-3 shadow-sm sm:flex-row sm:items-center sm:justify-between">
        <p className="flex items-center gap-2 text-sm text-gray-600">
          <CreditCard size={16} className="text-indigo-700" />
          <span><b className="text-[#0a174e]">My cards</b> · No card with you right now</span>
        </p>
        <Button type="button" variant="outline" size="small" onClick={openCardRequest} className="w-full shrink-0 whitespace-nowrap sm:w-auto">
          <Plus size={14} /> Request card for a trip
        </Button>
      </section>
    );
  }

  return (
    <section className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm sm:p-5" data-my-cards>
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
        <Button type="button" variant="primary" size="small" onClick={openCardRequest} className="w-full shrink-0 whitespace-nowrap sm:w-auto">
          <Plus size={14} /> Request card for a trip
        </Button>
      </div>

      <div className="mt-5 flex gap-1 border-b border-gray-200" role="tablist" aria-label="My cards">
        {MY_CARD_TABS.map(({ key, label, icon: Icon }) => {
          const selected = activeTab === key;
          return (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => setTab(key)}
              className={`-mb-px inline-flex items-center gap-1.5 whitespace-nowrap border-b-2 px-3 py-2 text-sm font-semibold transition ${
                selected ? "border-[#0a174e] text-[#0a174e]" : "border-transparent text-gray-500 hover:text-gray-800"
              }`}
            >
              <Icon size={14} aria-hidden="true" />
              {label}
              <span className={`rounded-full px-1.5 text-[11px] tabular-nums ${selected ? "bg-[#0a174e] text-white" : "bg-gray-100 text-gray-600"}`}>
                {counts[key]}
              </span>
            </button>
          );
        })}
      </div>

      <div className="mt-4" role="tabpanel" aria-label={MY_CARD_TABS.find((t) => t.key === activeTab).label}>
        {tabRowsAll.length > 0 && (
          <div className="mb-3">
            <TableFilterBar
              filters={filterDefs}
              values={filterValues}
              onChange={(next) => setFilterValuesByTab((p) => ({ ...p, [activeTab]: next }))}
              onReset={() => setFilterValuesByTab((p) => ({ ...p, [activeTab]: emptyFilterValues(filterDefs) }))}
              resultCount={tabRowsShown.length}
              totalCount={tabRowsAll.length}
              noun={isCardTab ? "cards" : "requests"}
            />
          </div>
        )}
        {(activeTab === "pending" || activeTab === "waiting") && (
          <MyCardsTableShell
            empty={reqRows.length === 0}
            emptyText={reqAll.length > 0 ? "No requests match your filters. Try adjusting or clearing them." : activeTab === "waiting" ? "No card requests are waiting for manager approval." : <>No card requests in the last 60 days. Going on a trip? Click <b>Request card for a trip</b>, or use <b>Request company card</b> on the trip's cash advance.</>}
          >
            <thead className={myThead}>
              <tr>
                <th className={myTh}>Trip</th>
                <th className={myTh}>Trip dates</th>
                <th className={myTh}>Requested on</th>
                <th className={myTh}>Status</th>
                <th className={myTh}>Remarks</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 bg-white">
              {reqRows.map((r) => {
                const stage = requestStage(r);
                // A request made on a cash advance or report opens that trip; an upcoming-trip request has none.
                const tripPath = r.tripType === "CASH_ADVANCE"
                  ? `/expense-management/cash-advance/${r.requestId}`
                  : r.tripType === "EXPENSE_REPORT"
                    ? `/expense-management/expenses/reports/${r.requestId}`
                    : null;
                const open = tripPath ? () => navigate(tripPath) : undefined;
                return (
                  <tr
                    key={r.requestId}
                    role={tripPath ? "link" : undefined}
                    tabIndex={tripPath ? 0 : undefined}
                    title={tripPath ? (r.tripType === "CASH_ADVANCE" ? "Open the cash advance" : "Open the expense report") : undefined}
                    onClick={open}
                    onKeyDown={tripPath ? (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); open(); } } : undefined}
                    className={`hover:bg-gray-50/60 ${tripPath ? "cursor-pointer focus:outline-none focus-visible:bg-indigo-50" : ""}`}
                  >
                    <td className={myTd}>
                      <p className="max-w-[320px] truncate font-semibold text-gray-800" title={withoutReference(r.purpose)}>{withoutReference(r.purpose)}</p>
                      {r.kind && REQUEST_KIND_LABELS[r.kind] && <p className="text-xs text-gray-500">{REQUEST_KIND_LABELS[r.kind]}</p>}
                    </td>
                    <td className={`${myTd} whitespace-nowrap text-gray-700`}>{formatCardDate(r.startDate)} – {formatCardDate(r.endDate)}</td>
                    <td className={`${myTd} whitespace-nowrap text-gray-700`}>{formatCardDate((r.requestedAt || "").slice(0, 10))}</td>
                    <td className={myTd}><span className={`${pillClass} whitespace-nowrap ${stage.tone}`}>{stage.label}</span></td>
                    <td className={`${myTd} max-w-[260px] text-xs text-gray-600`}>
                      {r.stageNote ? <span className="line-clamp-2" title={r.stageNote}>{r.stageNote}</span> : <span className="text-gray-400">—</span>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </MyCardsTableShell>
        )}

        {(activeTab === "active" || activeTab === "returned") && (
          <MyCardsTableShell
            empty={cardRows.length === 0}
            emptyText={cardAll.length > 0 ? "No cards match your filters. Try adjusting or clearing them." : activeTab === "active"
              ? "No company card is issued to you right now. A card Finance gives you appears here until you return it."
              : "No returned cards yet. Cards you hand back to Finance are listed here."}
          >
            <thead className={myThead}>
              <tr>
                <th className={myTh}>Card</th>
                <th className={myTh}>Type</th>
                <th className={myTh}>Bank</th>
                <th className={myTh}>Trip</th>
                <th className={myTh}>Trip dates</th>
                <th className={myTh}>Issued date</th>
                <th className={myTh}>Return date</th>
                <th className={myTh}>Status</th>
                <th className={`${myTh} text-center`}>Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 bg-white">
              {cardRows.map((c) => {
                const status = activeTab === "active" ? activeCardStatus(c, today) : { label: "Returned", tone: "bg-gray-100 text-gray-600 ring-gray-500/20" };
                return (
                  <tr key={c.assignmentId} className="hover:bg-gray-50/60">
                    <td className={myTd}>
                      <div className="flex items-center gap-2.5">
                        <CardThumb card={c} size="sm" />
                        <div className="min-w-0">
                          <p className="font-mono text-xs text-gray-700">{c.maskedNumber}</p>
                          {c.nickname && <p className="max-w-[9rem] truncate text-[11px] text-gray-500" title={c.nickname}>{c.nickname}</p>}
                        </div>
                      </div>
                    </td>
                    <td className={`${myTd} whitespace-nowrap text-gray-700`}>{c.cardType === "INDIVIDUAL" ? "Individual" : c.cardType === "SHARED_POOL" ? "Shared pool" : <span className="text-gray-400">—</span>}</td>
                    <td className={`${myTd} whitespace-nowrap font-medium text-gray-800`}>{c.issuingBank || <span className="text-gray-400">—</span>}</td>
                    <td className={myTd}>
                      {c.trip
                        ? <p className="max-w-[220px] truncate text-gray-800" title={tripTitle(c.trip)}>{tripTitle(c.trip)}</p>
                        : <span className="text-gray-400">Not linked</span>}
                    </td>
                    <td className={`${myTd} whitespace-nowrap text-gray-700`}>{c.trip && tripDates(c.trip) ? tripDates(c.trip) : <span className="text-gray-400">—</span>}</td>
                    <td className={`${myTd} whitespace-nowrap text-gray-700`}>{formatCardDate(c.assignedFrom)}</td>
                    <td className={`${myTd} whitespace-nowrap text-gray-700`}>
                      {activeTab === "returned"
                        ? (c.assignedTo ? formatCardDate(c.assignedTo) : <span className="text-gray-400">—</span>)
                        : c.expectedReturnDate
                          ? <span title="Return due date">Due {formatCardDate(c.expectedReturnDate)}</span>
                          : <span className="text-gray-400">—</span>}
                    </td>
                    <td className={myTd}><span className={`${pillClass} whitespace-nowrap ${status.tone}`}>{status.label}</span></td>
                    <td className={myTd}>
                      <div className="flex items-center justify-center gap-0.5">
                        <MyCardDetailsButton card={c} />
                        {activeTab === "active" && <HandBackAction card={c} onDone={onChanged} compact iconOnly />}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </MyCardsTableShell>
        )}
      </div>

    </section>
  );
}

// ---------------------------------------------------------------------------------------------- modals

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
  const typeLocked = editing && !!card.currentHolder;
  const [form, setForm] = useState(() =>
    card
      ? {
          nickname: card.nickname || "",
          issuingBank: card.issuingBank || "",
          network: card.network || "VISA",
          lastFour: card.lastFour || "",
          cardType: card.cardType || "SHARED_POOL",
          currencyId: card.currencyId || "",
          creditLimit: card.creditLimit != null ? String(card.creditLimit) : "",
          notes: card.notes || "",
          costCenterId: card.costCenter?.costCenterId || "",
        }
      : emptyCardForm
  );
  const [errors, setErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [currencies, setCurrencies] = useState([]);
  const [costCenters, setCostCenters] = useState([]);

  useEffect(() => {
    lookupService.getActiveCurrencies().then(setCurrencies).catch(() => setCurrencies([]));
    lookupService.getActiveCostCenters().then(setCostCenters).catch(() => setCostCenters([]));
  }, []);

  // The card's saved cost center stays selectable even if it has since been made inactive.
  const costCenterOptions = useMemo(() => {
    const options = costCenters.map((c) => ({
      value: c.costCenterId,
      label: [c.costCenterCode, c.costCenterName].filter(Boolean).join(" · "),
    }));
    const saved = card?.costCenter;
    if (saved?.costCenterId && saved.source === "CARD" && !options.some((o) => o.value === saved.costCenterId)) {
      options.push({ value: saved.costCenterId, label: `${[saved.costCenterCode, saved.costCenterName].filter(Boolean).join(" · ")} (inactive)` });
    }
    return options;
  }, [costCenters, card]);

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
      currencyId: form.currencyId || null,
      creditLimit: form.creditLimit ? Number(form.creditLimit) : null,
      notes: form.notes.trim() || null,
      // Only a pooled card carries its own cost center; a named card bills the cardholder's home cost center.
      costCenterId: form.cardType === "SHARED_POOL" ? form.costCenterId || null : null,
    };
    try {
      setSubmitting(true);
      if (editing) await corporateCardApi.update(card.cardId, payload);
      else await corporateCardApi.create(payload);
      showStatusToast(editing ? "Card updated." : "Card onboarded. Issue it to a cardholder before their trip.", "success");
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
      title={editing ? "Edit corporate card" : "Onboard corporate card"}
      subtitle={editing ? card.nickname : "Onboard a company card so it can be issued to employees."}
      size="lg"
      fullScreenMobile
      closeOnBackdrop={false}
      footer={<ModalFooter onCancel={onClose} submitting={submitting} formId="corporate-card-form" label={editing ? "Save changes" : "Onboard card"} />}
    >
      <form id="corporate-card-form" onSubmit={submit} className="space-y-4 py-2">
        <FormInput label="Card name" name="nickname" value={form.nickname} onChange={onInput} requiredMark error={errors.nickname}
          placeholder="e.g. Travel Pool Card 2" maxLength={100} disabled={submitting} />

        <div className="grid gap-4 sm:grid-cols-2">
          <FormInput label="Issuing bank" name="issuingBank" value={form.issuingBank} onChange={onInput} requiredMark error={errors.issuingBank}
            placeholder="e.g. HDFC Bank" maxLength={100} disabled={submitting} />
          <FormSelect label="Card scheme" name="network" value={form.network} onChange={onInput} options={CARD_NETWORKS} required disabled={submitting} />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <FormInput label="Card number (last 4 digits)" name="lastFour" value={form.lastFour} requiredMark error={errors.lastFour}
              onChange={(e) => set("lastFour", e.target.value.replace(/\D/g, "").slice(0, 4))}
              placeholder="4321" inputMode="numeric" maxLength={4} autoComplete="off" disabled={submitting} />
            {!errors.lastFour && (
              <p className="mt-1 flex items-center gap-1 text-xs text-gray-500">
                <Lock size={12} className="shrink-0" />
                Never enter the full card number (PAN), CVV or expiry date.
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
                <input type="radio" name="cardType" value={t.value} checked={form.cardType === t.value} onChange={onInput} className="mt-0.5" disabled={submitting || typeLocked} />
                <span>
                  <span className="block text-sm font-semibold text-gray-800">{t.label}</span>
                  <span className="block text-xs text-gray-500">{t.hint}</span>
                </span>
              </label>
            ))}
          </div>
          {typeLocked && (
            <p className="mt-1.5 text-xs text-gray-500">
              The card is issued to {card.currentHolder.employeeName || card.currentHolder.employeeId}. Its type can be changed once it is back with Finance.
            </p>
          )}
        </fieldset>

        <div className="grid gap-4 sm:grid-cols-2">
          <FormSelect label="Billing currency (optional)" name="currencyId" value={form.currencyId} onChange={onInput} anchorOptions
            placeholder="Select currency" disabled={submitting}
            options={[{ value: "", label: "Not set" }, ...currencies.map((c) => ({ value: c.currencyId, label: `${c.currencyCode} · ${c.currencyName}` }))]} />
          {form.cardType === "SHARED_POOL" ? (
            <div>
              <FormSelect label="Cost center (optional)" name="costCenterId" value={form.costCenterId} onChange={onInput} anchorOptions
                placeholder="Select cost center" disabled={submitting}
                options={[{ value: "", label: "The trip's cost center" }, ...costCenterOptions]} />
              <p className="mt-1 text-xs text-gray-500">
                {form.costCenterId
                  ? "Every expense on this card bills this cost center, e.g. a Marketing Events card always bills Marketing."
                  : "Not set: each expense bills the cost center of the trip the card is issued for."}
              </p>
            </div>
          ) : (
            <div>
              <p className="mb-1.5 text-sm font-medium text-gray-700">Cost center</p>
              <p className="rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-xs text-gray-600">
                A named card bills the cardholder's home cost center (their department's) automatically.
              </p>
            </div>
          )}
        </div>

        <FormTextArea label="Notes (optional)" name="notes" value={form.notes} onChange={onInput} maxLength={500} disabled={submitting}
          placeholder="e.g. Kept in the Finance safe, 2nd floor" />
      </form>
    </Modal>
  );
}

/** Assign an available card to any employee, optionally for one of their trips. Card requests use RequestAssignModal. */
function AssignModal({ card, cards = [], onClose, onSaved }) {
  const named = isNamedCard(card);
  // A named card is mapped to one employee, and an employee holds only one named card: who already has one.
  const namedHolders = useMemo(() => {
    const held = new Map();
    if (!named) return held;
    cards.forEach((c) => {
      const id = c.currentHolder?.employeeId;
      if (id && isNamedCard(c) && c.cardId !== card.cardId) held.set(id, c);
    });
    return held;
  }, [cards, card.cardId, named]);
  const { data: employees = [], isLoading } = useEmployeeList();
  const [employee, setEmployee] = useState(null);
  const [assignedFrom, setAssignedFrom] = useState(todayIso());
  const [expectedReturnDate, setExpectedReturnDate] = useState("");
  const [notes, setNotes] = useState("");
  const [spendLimit, setSpendLimit] = useState(""); // optional; "" = no limit
  const [trips, setTrips] = useState(null); // null = not loaded (no employee yet)
  const [tripKey, setTripKey] = useState(""); // `${type}:${id}`, "" = no trip
  const [errors, setErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);

  const options = useMemo(
    () => employees.map((e) => {
      const heldNamed = namedHolders.get(e.employeeId);
      return {
        value: e.employeeId,
        label: `${e.name || e.employeeId} (${e.employeeId})${e.email ? ` · ${e.email}` : ""}`
          + (heldNamed ? ` · already holds named card ${heldNamed.nickname || heldNamed.maskedNumber}` : ""),
        isDisabled: !!heldNamed,
      };
    }),
    [employees, namedHolders]
  );

  // The chosen employee's open trips (expense reports and cash advances). Named cards are never tied to a trip.
  useEffect(() => {
    setTripKey("");
    if (!employee || named) {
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
  }, [employee, named]);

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
    if (!employee) e.employee = "Choose the cardholder.";
    else if (named && namedHolders.has(employee.value)) {
      e.employee = "This employee already holds a named card. Return it first (with the reason) to issue this one.";
    }
    if (!assignedFrom) e.assignedFrom = "Choose the issue date.";
    if (!named && !expectedReturnDate) {
      e.expectedReturnDate = "A pooled card must have a return due date.";
    } else if (!named && assignedFrom && expectedReturnDate < assignedFrom) {
      e.expectedReturnDate = "The return due date can't be before the issue date.";
    }
    const limit = parseCardAmount(spendLimit);
    if (Number.isNaN(limit)) e.spendLimit = "Enter a valid amount above zero with at most 2 decimals, or leave it empty for no limit.";
    setErrors(e);
    if (Object.keys(e).length) return;
    try {
      setSubmitting(true);
      await corporateCardApi.assign(card.cardId, {
        spendLimit: Number.isFinite(limit) ? limit : null,
        employeeId: employee.value,
        assignedFrom,
        notes: notes.trim() || null,
        tripReportId: !named && trip?.type === "EXPENSE_REPORT" ? trip.id : null,
        tripCashAdvanceId: !named && trip?.type === "CASH_ADVANCE" ? trip.id : null,
        expectedReturnDate: named ? null : expectedReturnDate || null,
      });
      showStatusToast(`${card.nickname} issued to ${employee.label.split(" (")[0]}.`, "success");
      onSaved();
    } catch (err) {
      showStatusToast(errorMessage(err, "Could not issue the card."), "error", 8000);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen
      onClose={onClose}
      title="Issue card"
      subtitle={`${card.nickname} · ${card.issuingBank} ${card.network} ${card.maskedNumber}`}
      size="md"
      fullScreenMobile
      closeOnBackdrop={false}
      footer={<ModalFooter onCancel={onClose} submitting={submitting} formId="assign-card-form" label="Issue card" />}
    >
      <form id="assign-card-form" onSubmit={submit} className="space-y-4 py-2">
        <div className="space-y-1">
          <label className="block text-sm font-medium text-gray-700">Cardholder <span className="text-red-500">*</span></label>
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

        {named ? (
          <>
            <FormInput label="Issue date" name="assignedFrom" type="date" value={assignedFrom} requiredMark error={errors.assignedFrom}
              onChange={(e) => setAssignedFrom(e.target.value)} disabled={submitting} />
            <p className="-mt-2 text-xs text-gray-500">
              Named card: permanently mapped to this one employee, who keeps it for any of their business expenses from the
              issue date until they leave or their role changes. It is not tied to a trip and has no return date. An employee
              can hold only one named card.
            </p>
          </>
        ) : (
        <>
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
              {!employee ? "Choose the employee first" : trips === null ? "Loading their trips..." : trips.length === 0 ? "No open trips - issue without a trip" : "No trip - any of their expenses"}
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
          <FormInput label="Issue date" name="assignedFrom" type="date" value={assignedFrom} requiredMark error={errors.assignedFrom}
            onChange={(e) => setAssignedFrom(e.target.value)} disabled={submitting} />
          <FormInput label="Return due" name="expectedReturnDate" type="date" value={expectedReturnDate} min={assignedFrom || undefined} requiredMark
            error={errors.expectedReturnDate} onChange={(e) => { setExpectedReturnDate(e.target.value); setErrors((p) => ({ ...p, expectedReturnDate: "" })); }}
            disabled={submitting} />
        </div>
        <p className="-mt-2 text-xs text-gray-500">
          The cardholder can only charge this card on expenses dated on or after the issue date. Past the return due date the card is flagged as overdue.
        </p>
        </>
        )}

        <FormInput
          label="Spending limit (INR, optional)"
          name="spendLimit"
          type="number"
          min="0"
          step="0.01"
          value={spendLimit}
          placeholder="Leave empty for no limit"
          error={errors.spendLimit}
          onChange={(e) => { setSpendLimit(e.target.value); setErrors((p) => ({ ...p, spendLimit: "" })); }}
          disabled={submitting}
        />
        <p className="-mt-2 text-xs text-gray-500">
          Most the cardholder should charge during this holding. Spend above it is not blocked; it is flagged for the manager and Finance.
        </p>

        <FormTextArea label="Notes (optional)" name="notes" value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={500}
          placeholder="e.g. Client visit, Pune, 05–09 Dec" disabled={submitting} />

        <div className="flex gap-2 rounded-lg bg-gray-50 px-3 py-2 text-xs text-gray-600">
          <Info size={14} className="mt-0.5 shrink-0" />
          <span>
            {named
              ? <>To give this card to someone else later, use <b>Return</b> and give the reason (e.g. leaving, role change), then issue it again.</>
              : <>A card has only one cardholder at a time. When the card comes back, use <b>Return</b> so it can be issued again.</>}
          </span>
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
function RequestAssignModal({ request, preferCardId = null, cards, canAddCard, onAddCard, onClose, onCardsChanged, onSaved }) {
  const today = todayIso();
  const choices = useMemo(() => cardChoices(cards, request, today), [cards, request, today]);
  const [cardId, setCardId] = useState(() => defaultCardId(choices, preferCardId));
  const [{ assignedFrom, expectedReturnDate }, setDates] = useState(() =>
    defaultDates(request, today, isRequestersOwnCard(choices.find((c) => c.card.cardId === defaultCardId(choices, preferCardId)), request)));
  const [notes, setNotes] = useState(request.title ? `Card request: ${request.title}`.slice(0, 500) : "");
  // Pre-filled with the amount the employee asked for and the manager approved; Finance changes it only for a reason.
  const [spendLimit, setSpendLimit] = useState(() => defaultSpendLimit(request));
  const [errors, setErrors] = useState({});
  const [failure, setFailure] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const choice = choices.find((c) => c.card.cardId === cardId) || null;
  const typedLimit = parseCardAmount(spendLimit);
  const limitChanged = request.amountNeeded != null && Number.isFinite(typedLimit) && typedLimit !== Number(request.amountNeeded);
  const usable = choices.filter((c) => c.kind !== CHOICE.BUSY);
  const name = request.employeeName || request.employeeId;
  const takingBack = choice?.kind === CHOICE.TAKE_BACK;
  const movingOwn = isRequestersOwnCard(choice, request);
  const kindLabel = REQUEST_KIND_LABELS[request.kind] || request.kind;

  const submit = async (ev) => {
    ev.preventDefault();
    const form = { assignedFrom, expectedReturnDate, notes, spendLimit };
    const e = validate(choice, form, today, request.settlementDueDate || null);
    setErrors(e);
    setFailure("");
    if (Object.keys(e).length) return;
    try {
      setSubmitting(true);
      await assignForRequest({ choice, request, form, today });
      showStatusToast(movingOwn ? `${choice.card.nickname} moved to ${request.title || "the requested trip"} for ${name}.` : `${choice.card.nickname} issued to ${name}.`, "success");
      onSaved();
    } catch (err) {
      if (err instanceof TakenBackNotAssignedError) {
        setFailure(err.message);
        onCardsChanged(); // the card is with Finance now; show it as available
      } else {
        setFailure(errorMessage(err, "Could not issue the card."));
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen
      onClose={onClose}
      title={movingOwn ? `Move ${name}'s card to this trip` : `Issue a card to ${name}`}
      subtitle={`${kindLabel} request`}
      size="2xl"
      fullScreenMobile
      closeOnBackdrop={false}
      footer={usable.length > 0
        ? <ModalFooter onCancel={onClose} submitting={submitting} formId="request-assign-form" label={movingOwn ? "Move to this trip" : takingBack ? "Recall & issue" : "Issue card"} />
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
          {request.amountNeeded != null && (
            <p className="mt-1 text-xs font-semibold">Needed on card: {formatCardMoney(request.amountNeeded)}</p>
          )}
          {(request.neededByDate || request.settlementDueDate) && (
            <p className="mt-1 text-xs text-indigo-800">
              {request.neededByDate && <>Card must reach them by <b>{formatCardDate(request.neededByDate)}</b></>}
              {request.neededByDate && request.settlementDueDate && " · "}
              {request.settlementDueDate && <>Expenses due by {formatCardDate(request.settlementDueDate)}</>}
            </p>
          )}
          {request.note && <p className="mt-1 text-xs italic text-indigo-800">“{request.note}”</p>}
        </div>

        <fieldset className="space-y-1.5">
          <legend className="mb-1 text-sm font-medium text-gray-700">Choose a card <span className="text-red-500">*</span></legend>
          {usable.length === 0 && (
            <div className="rounded-lg border border-dashed border-gray-300 bg-gray-50 px-3 py-4 text-center text-xs text-gray-600">
              <p className="font-semibold text-gray-700">No card is free for this trip</p>
              <p className="mt-1">
                {canAddCard
                  ? "Every active card is with someone who still needs it. Onboard another card, or wait for one to come back."
                  : "Every active card is with someone who still needs it. Ask Admin or Finance to onboard a card, or wait for one to come back."}
              </p>
              {canAddCard && (
                <Button type="button" variant="primary" size="small" className="mt-3" onClick={onAddCard}>
                  <Plus size={14} /> Onboard card
                </Button>
              )}
            </div>
          )}
          {choices.map(({ card, kind }) => {
            const holder = card.currentHolder;
            const busy = kind === CHOICE.BUSY;
            const selected = cardId === card.cardId;
            const own = kind === CHOICE.TAKE_BACK && holder?.employeeId === request.employeeId;
            return (
              <label
                key={card.cardId}
                className={`flex items-center justify-between gap-3 rounded-lg border px-3 py-2 ${
                  busy ? "cursor-not-allowed border-gray-100 bg-gray-50 opacity-60"
                    : selected ? "cursor-pointer border-indigo-400 bg-indigo-50/60 ring-1 ring-indigo-400"
                      : own ? "cursor-pointer border-indigo-200 bg-indigo-50/30 hover:border-indigo-300"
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
                  {own && (
                    <span className="flex flex-col items-end gap-0.5">
                      <span className={`${pillClass} bg-indigo-50 text-indigo-700 ring-indigo-600/20`}>Already with {name}</span>
                      {shownTrip(holder) && <span className="max-w-[160px] truncate text-gray-500" title={tripLabel(shownTrip(holder))}>{tripLabel(shownTrip(holder))}</span>}
                      {card.spend?.holderLineCount > 0 && (
                        <span className="text-gray-600">Spent {formatAmount(card.spend.holderTotal, card.spend.currencyCode)}</span>
                      )}
                    </span>
                  )}
                  {kind === CHOICE.TAKE_BACK && !own && (
                    <span className="text-amber-700">
                      With {holder.employeeName || holder.employeeId}
                      {holder.expectedReturnDate ? <><br />return due {formatCardDate(holder.expectedReturnDate)}</> : null}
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

        {movingOwn && (
          <div className="flex gap-2 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs text-indigo-900">
            <ArrowLeftRight size={14} className="mt-0.5 shrink-0" />
            <span>
              <b>{choice.card.nickname}</b> stays with <b>{name}</b>. Its holding
              {shownTrip(choice.card.currentHolder) ? <> for <b>{tripLabel(shownTrip(choice.card.currentHolder))}</b></> : null} is closed today
              {choice.card.spend?.holderLineCount > 0
                ? <> (spent {formatAmount(choice.card.spend.holderTotal, choice.card.spend.currencyCode)} on {choice.card.spend.holderLineCount} expense{choice.card.spend.holderLineCount === 1 ? "" : "s"}, kept in its history)</>
                : null}
              , and it is issued again for this trip with the return due date below.
            </span>
          </div>
        )}

        {takingBack && !movingOwn && (
          <div className="flex gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
            <ArrowLeftRight size={14} className="mt-0.5 shrink-0" />
            <span>
              <b>{choice.card.nickname}</b> will be recorded as returned today by{" "}
              {choice.card.currentHolder.employeeName || choice.card.currentHolder.employeeId}, then issued to <b>{name}</b>.
              Its earlier history is kept.
            </span>
          </div>
        )}

        {usable.length > 0 && (
          <>
            <div className="grid gap-4 sm:grid-cols-2">
              <FormInput label="Issue date" name="assignedFrom" type="date" value={assignedFrom} requiredMark error={errors.assignedFrom}
                min={takingBack ? today : undefined}
                onChange={(e) => { const v = e.target.value; setDates((d) => ({ ...d, assignedFrom: v })); setErrors((p) => ({ ...p, assignedFrom: "" })); }}
                disabled={submitting} />
              <FormInput label="Card due back" name="expectedReturnDate" type="date" value={expectedReturnDate} min={assignedFrom || undefined} requiredMark
                max={request.settlementDueDate || undefined}
                error={errors.expectedReturnDate}
                onChange={(e) => { const v = e.target.value; setDates((d) => ({ ...d, expectedReturnDate: v })); setErrors((p) => ({ ...p, expectedReturnDate: "" })); }}
                disabled={submitting} />
            </div>
            <p className="-mt-2 text-xs text-gray-500">
              {request.tripId
                ? "Filled in from the trip. The card can only be charged on this trip's expense report."
                : "Filled in from the requested dates. No trip link: the expense report raised after the trip can use the card."}
            </p>
            <FormInput
              label="Spending limit for this trip (INR)"
              name="spendLimit"
              type="number"
              min="0"
              step="0.01"
              value={spendLimit}
              placeholder="Leave empty for no limit"
              error={errors.spendLimit}
              onChange={(e) => { setSpendLimit(e.target.value); setErrors((p) => ({ ...p, spendLimit: "" })); }}
              disabled={submitting}
            />
            <p className={`-mt-2 text-xs ${limitChanged ? "font-medium text-amber-700" : "text-gray-500"}`}>
              {limitChanged
                ? `Different from the ${formatCardMoney(request.amountNeeded)} ${name} asked for. Say why in the notes; ${name} is told the new limit.`
                : request.amountNeeded != null
                  ? "Filled in with the amount asked for and approved by the manager. Change it only if needed, e.g. not enough credit on the card."
                  : "No amount was given with the request. Spend above the limit is not blocked; it is flagged for the manager and Finance."}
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
      subtitle={`${card.nickname} · issued to ${holder.employeeName || holder.employeeId} on ${formatCardDate(holder.assignedFrom)}`}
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
            {currentMissing && <option value={currentKey}>{tripLabel(holder.trip)} (current - no longer open)</option>}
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
            ? "The card stays issued to the cardholder. From now on it can only be charged on this trip's expense report (or a report raised against this cash advance)."
            : "Without a trip, the card can be charged on any of the employee's reports, for expenses dated while it is issued to them."}
        </p>
      </form>
    </Modal>
  );
}

const NAMED_RETURN_REASONS = ["Employee leaving the company", "Role changed", "Reassigning to another employee", "Card damaged or replaced"];

function UnassignModal({ card, onClose, onSaved }) {
  const holder = card.currentHolder;
  const named = isNamedCard(card);
  const [returnDate, setReturnDate] = useState(todayIso());
  const [reason, setReason] = useState("");
  const [reasonError, setReasonError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const submit = async (ev) => {
    ev.preventDefault();
    // A named card stays with its holder until they leave or change role: taking it back (to reassign it) needs a reason.
    if (named && !reason.trim()) {
      setReasonError("Give the reason this named card is taken back, e.g. employee leaving, role change, or reassigning it.");
      return;
    }
    try {
      setSubmitting(true);
      await corporateCardApi.unassign(card.cardId, { returnDate, reason: reason.trim() || null });
      showStatusToast(`${card.nickname} returned to Finance.`, "success");
      onSaved();
    } catch (err) {
      showStatusToast(errorMessage(err, "Could not record the card's return."), "error", 8000);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen
      onClose={onClose}
      title="Return card"
      subtitle={`${card.nickname} · ${card.maskedNumber}`}
      size="md"
      fullScreenMobile
      closeOnBackdrop={false}
      footer={<ModalFooter onCancel={onClose} submitting={submitting} formId="unassign-card-form" label="Record return" />}
    >
      <form id="unassign-card-form" onSubmit={submit} className="space-y-4 py-2">
        <div className="flex items-center gap-2 rounded-lg border border-gray-200 px-3 py-2 text-sm">
          <ArrowLeftRight size={16} className="text-gray-500" />
          <span>
            Cardholder <b>{holder?.employeeName || holder?.employeeId}</b> · issued {formatCardDate(holder?.assignedFrom)}
          </span>
        </div>
        <FormInput label="Return date (last day held)" name="returnDate" type="date" value={returnDate} max={todayIso()} min={holder?.assignedFrom}
          onChange={(e) => setReturnDate(e.target.value)} requiredMark disabled={submitting} />
        <p className="-mt-2 text-xs text-gray-500">
          Can't be in the future, or earlier than an expense the employee already recorded on this card.
        </p>
        {named && (
          <p data-named-return-note className="flex gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
            <Info size={14} className="mt-0.5 shrink-0" />
            <span>
              This is a named card, mapped permanently to {holder?.employeeName || holder?.employeeId}. Take it back only when
              they leave, their role changes, or it must be reassigned, and say why.
            </span>
          </p>
        )}
        {named && (
          <div className="flex flex-wrap gap-1.5">
            {NAMED_RETURN_REASONS.map((r) => (
              <button key={r} type="button" disabled={submitting}
                onClick={() => { setReason(r); setReasonError(""); }}
                className={`rounded-full border px-2.5 py-1 text-xs transition ${reason === r ? "border-[#0A0082] bg-indigo-50 text-[#0A0082]" : "border-gray-300 text-gray-600 hover:border-gray-400"}`}>
                {r}
              </button>
            ))}
          </div>
        )}
        <FormTextArea label={named ? "Reason for taking the card back" : "Note (optional)"} name="reason" value={reason}
          onChange={(e) => { setReason(e.target.value); setReasonError(""); }} maxLength={500} requiredMark={named} error={reasonError}
          placeholder={named ? "e.g. Employee leaving on 31 Dec, card to be reassigned" : "e.g. Trip finished, card returned to Finance"}
          disabled={submitting} />
      </form>
    </Modal>
  );
}

/**
 * Finance: change the spending limit of the card's current holding (e.g. the trip got longer). Empty removes the limit.
 * The cardholder is told the new limit and the reason. Over the limit never blocks an expense; it is flagged.
 */
function SpendLimitModal({ card, onClose, onSaved }) {
  const holder = card.currentHolder;
  const current = holder?.spendLimit;
  const [value, setValue] = useState(current == null ? "" : String(current));
  const [reason, setReason] = useState("");
  const [errors, setErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const currency = card.spend?.currencyCode || "INR";
  const spent = card.spend?.holderTotal || 0;
  const typed = parseCardAmount(value);
  const preview = Number.isFinite(typed) ? limitStatus({ spendLimit: typed, spent, currencyCode: currency }) : null;

  const submit = async (ev) => {
    ev.preventDefault();
    const e = {};
    if (Number.isNaN(typed)) e.value = "Enter a valid amount above zero with at most 2 decimals, or leave it empty for no limit.";
    if (!reason.trim()) e.reason = "Give a reason; the cardholder will see it.";
    setErrors(e);
    if (Object.keys(e).length) return;
    try {
      setSubmitting(true);
      await corporateCardApi.changeSpendLimit(card.cardId, typed, reason.trim());
      showStatusToast(
        typed === null ? `Spending limit removed from ${card.nickname}.` : `Spending limit of ${card.nickname} set to ${formatCardMoney(typed, currency)}.`,
        "success"
      );
      onSaved();
    } catch (err) {
      showStatusToast(errorMessage(err, "Could not change the spending limit."), "error", 8000);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen
      onClose={onClose}
      title="Spending limit"
      subtitle={`${card.nickname} · ${card.maskedNumber}`}
      size="md"
      fullScreenMobile
      closeOnBackdrop={false}
      footer={<ModalFooter onCancel={onClose} submitting={submitting} formId="spend-limit-form" label="Save limit" />}
    >
      <form id="spend-limit-form" onSubmit={submit} className="space-y-4 py-2">
        <div className="rounded-lg border border-gray-200 px-3 py-2 text-sm">
          <p>
            Cardholder <b>{holder?.employeeName || holder?.employeeId}</b> · issued {formatCardDate(holder?.assignedFrom)}
            {holder?.trip ? <> · {tripLabel(holder.trip)}</> : null}
          </p>
          <p className="mt-0.5 text-xs text-gray-600">
            Spent so far: <b className="tabular-nums">{formatCardMoney(spent, currency)}</b>
            {" · "}current limit: <b>{current == null ? "none" : formatCardMoney(current, currency)}</b>
          </p>
        </div>
        <FormInput
          label={`New spending limit (${currency})`}
          name="spendLimit"
          type="number"
          min="0"
          step="0.01"
          value={value}
          placeholder="Leave empty to remove the limit"
          error={errors.value}
          onChange={(e) => { setValue(e.target.value); setErrors((p) => ({ ...p, value: "" })); }}
          disabled={submitting}
        />
        {preview && (
          <p className={`-mt-2 text-xs ${preview.isOver ? "font-medium text-red-700" : "text-gray-500"}`}>
            After saving: {preview.text}.
          </p>
        )}
        <FormTextArea
          label="Reason"
          name="reason"
          value={reason}
          onChange={(e) => { setReason(e.target.value); setErrors((p) => ({ ...p, reason: "" })); }}
          maxLength={500}
          placeholder="e.g. Trip extended by two days"
          error={errors.reason}
          disabled={submitting}
        />
      </form>
    </Modal>
  );
}

const STATUS_COPY = {
  BLOCKED: {
    title: "Hotlist card",
    label: "Hotlist card",
    done: "hotlisted",
    text: "Use this when the card is lost, stolen or misused. It can't be issued or charged on new expenses until it is reactivated. Expenses already recorded on it stay as they are.",
    placeholder: "e.g. Reported lost on 05 Dec; bank informed",
  },
  ACTIVE: {
    title: "Reactivate card",
    label: "Reactivate",
    done: "reactivated",
    text: "The card can be issued and charged on expenses again.",
    placeholder: "e.g. Card found; bank unblocked it",
  },
  CLOSED: {
    title: "Cancel card permanently",
    label: "Cancel card",
    done: "cancelled",
    text: "Cancellation is final: the card can never be issued or used again. Its history is kept. Do this when the bank cancels the card.",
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
      showStatusToast(`${card.nickname} ${copy.done}.`, "success");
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
    return <p className="rounded-md bg-gray-50 px-2 py-1.5 text-[11px] text-gray-400">No charges on this card in this period.</p>;
  }
  return (
    <div className="rounded-md bg-gray-50 px-2 py-1.5">
      <p className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-gray-500">Charged on</p>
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
        <History size={14} /> Issuance history
        {Array.isArray(rows) && rows.length > 0 && (
          <span className="font-normal normal-case tracking-normal text-gray-500">
            · issued {rows.length} time{rows.length === 1 ? "" : "s"}
          </span>
        )}
      </p>
      {rows === null ? (
        <div className="py-6"><LoadingSpinner text="Loading history..." /></div>
      ) : rows.length === 0 ? (
        <p className="py-4 text-center text-xs text-gray-500">This card has never been issued.</p>
      ) : (
        <>
        <div className="mb-3 space-y-2 rounded-md bg-gray-50 p-2">
          <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Filter issuance history">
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
              placeholder="Search cardholder, ID, trip or notes..."
              aria-label="Search issuance history"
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
          <p className="py-6 text-center text-xs text-gray-500">No issuances match these filters.</p>
        ) : (
        <div className="overflow-x-auto">
          <table className="min-w-full text-xs">
            <thead className="text-left text-[10px] font-semibold uppercase tracking-wide text-gray-500">
              <tr className="border-b border-gray-100">
                <th className="px-2 py-1.5">Cardholder</th>
                <th className="px-2 py-1.5">Trip</th>
                <th className="px-2 py-1.5">Issued on</th>
                <th className="px-2 py-1.5">Returned on</th>
                <th className="px-2 py-1.5 text-right">Days</th>
                <th className="px-2 py-1.5">Issued by</th>
                <th className="px-2 py-1.5">Return recorded by</th>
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
                        <p className={`truncate ${r.trip.removed ? "text-gray-400" : "font-medium text-indigo-700"}`} title={tripTitle(r.trip)}>{tripTitle(r.trip)}</p>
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
                      <span className={`${pillClass} bg-emerald-50 text-emerald-700 ring-emerald-600/20`}>Currently issued</span>
                    ) : (
                      <span className="text-gray-700">{formatCardDate(r.assignedTo)}</span>
                    )}
                    {r.expectedReturnDate && (
                      <p className={`mt-0.5 text-[11px] ${r.overdue ? "font-semibold text-red-600" : "text-gray-400"}`}>
                        {r.overdue ? "Overdue, return due " : "Return due "}{formatCardDate(r.expectedReturnDate)}
                      </p>
                    )}
                    {r.spendLimit != null && (() => {
                      const status = limitStatus({ spendLimit: r.spendLimit, spent: r.spent });
                      return (
                        <p className={`mt-0.5 text-[11px] ${status.isOver ? "font-semibold text-red-600" : "text-gray-500"}`} title={status.text}>
                          Limit {formatCardMoney(r.spendLimit)}{status.isOver ? ` · over by ${formatCardMoney(status.over)}` : ` · ${formatCardMoney(status.left)} left`}
                        </p>
                      );
                    })()}
                  </td>
                  <td className="px-2 py-2 text-right tabular-nums text-gray-700">{daysHeld(r.assignedFrom, r.assignedTo) ?? "—"}</td>
                  <td className="px-2 py-2 text-gray-700">{r.assignedBy || "—"}</td>
                  <td className="px-2 py-2 text-gray-700">{r.unassignedBy || "—"}</td>
                  <td className="max-w-[260px] px-2 py-2 text-gray-600">
                    {r.notes && <p><span className="text-gray-400">Issue:</span> {r.notes}</p>}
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
  { key: "CURRENT", label: "Currently issued", test: (r) => r.current || !r.assignedTo },
  { key: "RETURNED", label: "Returned", test: (r) => !r.current && !!r.assignedTo },
  {
    key: "LATE",
    label: "Returned late / overdue",
    test: (r) => r.overdue || (!!r.assignedTo && !!r.expectedReturnDate && r.assignedTo > r.expectedReturnDate),
  },
  { key: "USED", label: "Charged on expenses", test: (r) => Array.isArray(r.usage) && r.usage.length > 0 },
  { key: "UNUSED", label: "Not charged", test: (r) => !Array.isArray(r.usage) || r.usage.length === 0 },
];

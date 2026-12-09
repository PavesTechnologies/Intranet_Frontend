import { useEffect, useState } from "react";
import { NavLink } from "react-router-dom";

import { StatTile } from "../receivables/ConsoleUI";
import { FieldError, inputClass } from "../payments/PaymentUI";
import useInboxRoles from "../inbox/useInboxRoles";
import { loadClientOptions } from "../../services/paymentTrackingService";
import { getErrorMessage } from "../../services/incomingEmailService";
import { promiseLabel, promiseTone, ASSIGNEE_NAME_MAX } from "../../services/paymentPromiseService";
import { followUpLabel, followUpTone } from "../../services/customerFollowUpService";

/**
 * Shared presentation for Promise-to-Pay and Customer Follow-ups.
 * Display only: every status and amount is passed in from the backend.
 */

export const PROMISE_PATHS = {
  list: "/account-receivable/promise-to-pay",
  create: "/account-receivable/promise-to-pay/new",
  detail: (id) => `/account-receivable/promise-to-pay/${id}`,
  edit: (id) => `/account-receivable/promise-to-pay/${id}/edit`,
};

export const FOLLOW_UP_PATHS = {
  list: "/account-receivable/customer-follow-ups",
  create: "/account-receivable/customer-follow-ups/new",
  detail: (id) => `/account-receivable/customer-follow-ups/${id}`,
  edit: (id) => `/account-receivable/customer-follow-ups/${id}/edit`,
};

export const shortRef = (id) => (id ? String(id).slice(0, 8).toUpperCase() : "—");

/* ------------------------------- Pills ------------------------------- */

const TONE_CLASS = {
  success: "border-emerald-200 bg-emerald-50 text-emerald-700",
  // FULFILLED_LATE: paid, but a promised date was missed — deliberately not the "success" green.
  late: "border-orange-300 bg-orange-50 text-orange-800",
  warning: "border-amber-200 bg-amber-50 text-amber-700",
  danger: "border-red-200 bg-red-50 text-red-700",
  info: "border-blue-200 bg-blue-50 text-blue-700",
  neutral: "border-slate-200 bg-slate-100 text-slate-600",
};

function Pill({ text, tone, value }) {
  return (
    <span
      data-status={value}
      className={`inline-flex items-center whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-semibold ${TONE_CLASS[tone] || TONE_CLASS.neutral}`}
    >
      {text}
    </span>
  );
}

/** Promise status (schedule or installment). Unknown future values render as neutral text. */
export function PromiseStatusPill({ value }) {
  if (!value) return <span className="text-slate-400">—</span>;
  return <Pill value={value} text={promiseLabel(value)} tone={promiseTone(value)} />;
}

/** Follow-up lifecycle status or due classification. */
export function FollowUpPill({ value }) {
  if (!value) return <span className="text-slate-400">—</span>;
  return <Pill value={value} text={followUpLabel(value)} tone={followUpTone(value)} />;
}

/* ------------------------------- Tabs ------------------------------- */

export function CollectionsTabs() {
  const tabs = [
    { to: PROMISE_PATHS.list, label: "Promise-to-Pay" },
    { to: FOLLOW_UP_PATHS.list, label: "Customer Follow-ups" },
  ];
  return (
    <nav aria-label="Customer commitments" className="flex gap-1 overflow-x-auto border-b border-slate-200">
      {tabs.map((t) => (
        <NavLink
          key={t.to}
          to={t.to}
          end
          className={({ isActive }) =>
            `whitespace-nowrap border-b-2 px-3 py-2 text-sm font-medium ${
              isActive ? "border-[#0A0082] text-[#0A0082]" : "border-transparent text-slate-500 hover:text-slate-800"
            }`
          }
        >
          {t.label}
        </NavLink>
      ))}
    </nav>
  );
}

/* --------------------------- Stat tiles --------------------------- */

/** StatTile that opens a filtered list when `onClick` is given; `active` marks the applied filter. */
export function FilterStatTile({ onClick, active = false, ...tile }) {
  if (!onClick) return <StatTile {...tile} />;
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`block w-full rounded-xl text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
        active ? "ring-2 ring-[#0A0082]/60" : ""
      }`}
    >
      <StatTile {...tile} />
    </button>
  );
}

/* ----------------------------- Inputs ----------------------------- */

export const selectClass =
  "h-10 rounded-lg border border-gray-300 bg-white px-3 text-sm text-gray-700 shadow-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20";

export function FilterSelect({ id, label, value, onChange, options, className = "min-w-[140px]" }) {
  return (
    <div className={className}>
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <select id={id} value={value} onChange={(e) => onChange(e.target.value)} className={`${selectClass} w-full truncate pr-8`}>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </div>
  );
}

export function FormLabel({ htmlFor, children, required = false, optional = false }) {
  return (
    <label htmlFor={htmlFor} className="block text-xs font-semibold text-slate-600">
      {children}
      {required && <span className="text-red-600"> *</span>}
      {optional && <span className="font-normal text-slate-400"> (optional)</span>}
    </label>
  );
}

/**
 * Assignment, following the backend's Assignees rules: "Me" sends nothing and
 * the backend assigns the authenticated user; "Another user" needs a positive
 * UMS user id and a name. The backend cannot verify that user (no UMS
 * directory lookup), so the UI does not claim to either.
 * value: { mode: "self" | "other" | "keep", userIdText, name }
 */
export function AssigneeFields({ idPrefix, value, onChange, errors = {}, displayName, allowKeep = false, currentName }) {
  const set = (patch) => onChange({ ...value, ...patch });
  return (
    <fieldset className="space-y-3">
      <legend className="text-xs font-semibold text-slate-600">Assigned Finance Executive</legend>
      <div className="flex flex-wrap gap-4 text-sm text-slate-700">
        {allowKeep && (
          <label className="inline-flex items-center gap-2">
            <input type="radio" name={`${idPrefix}-assignee-mode`} checked={value.mode === "keep"} onChange={() => set({ mode: "keep" })} />
            Keep current{currentName ? ` (${currentName})` : ""}
          </label>
        )}
        <label className="inline-flex items-center gap-2">
          <input type="radio" name={`${idPrefix}-assignee-mode`} checked={value.mode === "self"} onChange={() => set({ mode: "self" })} />
          Me{displayName ? ` (${displayName})` : ""}
        </label>
        <label className="inline-flex items-center gap-2">
          <input type="radio" name={`${idPrefix}-assignee-mode`} checked={value.mode === "other"} onChange={() => set({ mode: "other" })} />
          Another user
        </label>
      </div>
      {value.mode === "other" && (
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <FormLabel htmlFor={`${idPrefix}-assignee-id`} required>
              User ID
            </FormLabel>
            <input
              id={`${idPrefix}-assignee-id`}
              inputMode="numeric"
              value={value.userIdText}
              onChange={(e) => set({ userIdText: e.target.value })}
              className={inputClass(Boolean(errors.userId))}
            />
            <FieldError message={errors.userId} />
          </div>
          <div>
            <FormLabel htmlFor={`${idPrefix}-assignee-name`} required>
              Assignee name
            </FormLabel>
            <input
              id={`${idPrefix}-assignee-name`}
              value={value.name}
              maxLength={ASSIGNEE_NAME_MAX}
              onChange={(e) => set({ name: e.target.value })}
              className={inputClass(Boolean(errors.name))}
            />
            <FieldError message={errors.name} />
          </div>
          <p className="text-[11px] text-slate-500 sm:col-span-2">
            The user ID is not checked against the user directory — make sure it belongs to a Finance user.
          </p>
        </div>
      )}
    </fieldset>
  );
}

/* ------------------------------ Hooks ------------------------------ */

/** Role flags for these screens (backend: @AnyFinanceRole — both finance roles may do everything here). */
export function useCollectionsRoles() {
  const roles = useInboxRoles();
  return { ...roles, canManage: roles.isFinance };
}

/**
 * Customer options from the existing Payment Tracking loader (the customer
 * lists each finance role is allowed to read). { options, loading, error, partial }.
 */
export function useCustomerOptions() {
  const { isExecutive, isManager } = useInboxRoles();
  const [state, setState] = useState({ options: [], loading: true, error: null, partial: false });
  useEffect(() => {
    let alive = true;
    setState((s) => ({ ...s, loading: true, error: null }));
    loadClientOptions({ isExecutive, isManager })
      .then(({ options, partial }) => alive && setState({ options, loading: false, error: null, partial }))
      .catch((err) => alive && setState({ options: [], loading: false, error: getErrorMessage(err, "The customer list could not be loaded."), partial: false }));
    return () => {
      alive = false;
    };
  }, [isExecutive, isManager]);
  return state;
}

/** Reads a URL search param list into an object, dropping empty values. */
export const paramsToObject = (searchParams, keys) =>
  Object.fromEntries(keys.map((k) => [k, searchParams.get(k) || ""]));

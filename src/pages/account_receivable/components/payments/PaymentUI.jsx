import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";

import Button from "../../../../components/Button/Button";
import { StatusPill } from "../inbox/InboxUI";
import { formatDisplayDateTime } from "../../utils/format";
import { paymentLabel, paymentTone, formatMoney } from "../../services/paymentTrackingService";

export const PAYMENT_PATHS = {
  list: "/account-receivable/payment-tracking",
  create: "/account-receivable/payment-tracking/new",
  detail: (paymentId) => `/account-receivable/payment-tracking/${paymentId}`,
  edit: (paymentId) => `/account-receivable/payment-tracking/${paymentId}/edit`,
  confirmation: (confirmationId) => `/account-receivable/payment-confirmations?id=${confirmationId}`,
  invoice: (invoiceId) => `/account-receivable/invoices/${invoiceId}`,
};

export const shortId = (id) => (id ? String(id).slice(0, 8).toUpperCase() : "—");

/** Payment-domain status pill (same look as the inbox pills). */
export function PaymentPill({ value }) {
  if (!value) return <span className="text-slate-400">—</span>;
  return <StatusPill value={value} text={paymentLabel(value)} tone={paymentTone(value)} />;
}

export function Money({ amount, currency, className = "" }) {
  return <span className={`tabular-nums ${className}`}>{formatMoney(amount, currency)}</span>;
}

/**
 * Centered modal: role="dialog", closes on Escape (unless busy).
 * Stacks above SidePanel (z-[1000]) — dialogs are often opened from a panel's footer,
 * and one rendered underneath it is hidden and its clicks land on the panel's backdrop.
 */
export function Dialog({ open, title, onClose, busy = false, size = "md", children, footer }) {
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key === "Escape" && !busy) onClose?.();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, busy, onClose]);
  if (!open) return null;
  const width = { md: "max-w-lg", lg: "max-w-3xl", xl: "max-w-5xl" }[size] || "max-w-lg";
  return (
    <div className="fixed inset-0 z-[1100] flex items-center justify-center bg-black/40 px-4 py-6">
      <div role="dialog" aria-modal="true" aria-label={title} className={`flex max-h-full w-full ${width} flex-col rounded-xl bg-white shadow-xl`}>
        <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-5 py-3">
          <h3 className="text-base font-semibold text-slate-900">{title}</h3>
          <button type="button" onClick={onClose} disabled={busy} className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-40" aria-label="Close">
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">{children}</div>
        {footer && <div className="flex flex-wrap justify-end gap-2 border-t border-slate-200 px-5 py-3">{footer}</div>}
      </div>
    </div>
  );
}

/**
 * Confirmation with a reason/comment text box. `required` blocks an empty
 * value (the backend's @NotBlank); `maxLength` follows the DTO @Size.
 */
export function ReasonDialog({
  open,
  title,
  message,
  fieldLabel = "Reason",
  required = true,
  maxLength = 1000,
  confirmText = "Confirm",
  variant = "danger",
  onConfirm,
  onClose,
  children,
}) {
  const [value, setValue] = useState("");
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);

  useEffect(() => {
    if (open) {
      setValue("");
      setError(null);
      setBusy(false);
      busyRef.current = false;
    }
  }, [open]);

  const submit = async () => {
    if (busyRef.current) return;
    if (required && !value.trim()) {
      setError(`${fieldLabel} is required.`);
      return;
    }
    busyRef.current = true;
    setBusy(true);
    setError(null);
    try {
      await onConfirm(value.trim());
    } catch (err) {
      setError(err?.message || "The request could not be completed.");
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  return (
    <Dialog
      open={open}
      title={title}
      onClose={onClose}
      busy={busy}
      footer={
        <>
          <Button variant="outline" size="small" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button variant={variant} size="small" onClick={submit} loading={busy} loadingText="Processing...">
            {confirmText}
          </Button>
        </>
      }
    >
      {message && <p className="mb-3 text-sm text-slate-600">{message}</p>}
      {children}
      <label className="block text-xs font-semibold text-slate-600">
        {fieldLabel}
        {required ? <span className="text-red-600"> *</span> : <span className="font-normal text-slate-400"> (optional)</span>}
        <textarea
          value={value}
          onChange={(e) => setValue(e.target.value.slice(0, maxLength))}
          rows={4}
          className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-normal text-slate-800 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
        />
      </label>
      <div className="mt-1 flex justify-between text-[11px] text-slate-400">
        <span role={error ? "alert" : undefined} className="text-red-600">{error}</span>
        <span>
          {value.length}/{maxLength}
        </span>
      </div>
    </Dialog>
  );
}

/** Chronological event list: label, who, when, optional amount/note. */
export function Timeline({ items, emptyMessage = "No history yet." }) {
  if (!items?.length) return <p className="text-sm text-slate-500">{emptyMessage}</p>;
  return (
    <ol className="relative space-y-4 border-l border-slate-200 pl-5">
      {items.map((item, i) => (
        <li key={i} className="relative">
          <span className="absolute -left-[25px] top-1 h-2.5 w-2.5 rounded-full border-2 border-white bg-blue-500 ring-1 ring-blue-200" />
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="text-sm font-semibold text-slate-800">{item.title}</span>
            {item.badge}
            {item.amount && <span className="text-xs font-semibold tabular-nums text-slate-700">{item.amount}</span>}
          </div>
          <p className="text-xs text-slate-500">
            {item.actor || "—"} · {item.at ? formatDisplayDateTime(item.at) : "—"}
          </p>
          {item.note && <p className="mt-1 whitespace-pre-wrap break-words text-sm text-slate-700">{item.note}</p>}
        </li>
      ))}
    </ol>
  );
}

export function FieldError({ message }) {
  if (!message) return null;
  return (
    <p className="mt-1 text-xs text-red-600" role="alert">
      {message}
    </p>
  );
}

export const inputClass = (hasError) =>
  `mt-1 w-full rounded-lg border px-3 py-2 text-sm text-slate-800 focus:outline-none focus:ring-1 disabled:bg-slate-100 disabled:text-slate-500 ${
    hasError ? "border-red-400 focus:border-red-500 focus:ring-red-500" : "border-slate-300 focus:border-blue-500 focus:ring-blue-500"
  }`;

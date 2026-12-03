import { useEffect, useRef, useState } from "react";
import { NavLink } from "react-router-dom";
import {
  X,
  Paperclip,
  Download,
  Eye,
  AlertTriangle,
  Inbox,
  RefreshCw,
  PlugZap,
  Mail,
  CheckCircle2,
  XCircle,
  Loader2,
  ShieldOff,
} from "lucide-react";

import Button from "../../../../components/Button/Button";
import { showStatusToast } from "../../../../components/toastfy/toast";
import { formatDisplayDateTime } from "../../utils/format";
import {
  label,
  toneOf,
  isPreviewable,
  getErrorMessage,
  getFileErrorMessage,
  getMailboxStatus,
  testMailboxConnection,
  syncMailbox,
  EMAIL_STATUS,
} from "../../services/incomingEmailService";

/* ------------------------------------------------------------------ */
/* Status pill                                                         */
/* ------------------------------------------------------------------ */

const TONE_CLASS = {
  success: "border-emerald-200 bg-emerald-50 text-emerald-700",
  warning: "border-amber-200 bg-amber-50 text-amber-700",
  danger: "border-red-200 bg-red-50 text-red-700",
  info: "border-blue-200 bg-blue-50 text-blue-700",
  neutral: "border-slate-200 bg-slate-100 text-slate-600",
};

/** Backend enum value → coloured pill with its business label. */
export function StatusPill({ value, text, tone }) {
  if (!value && !text) return <span className="text-slate-400">—</span>;
  return (
    <span
      className={`inline-flex items-center whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
        TONE_CLASS[tone || toneOf(value)] || TONE_CLASS.neutral
      }`}
    >
      {text || label(value)}
    </span>
  );
}

/* ------------------------------------------------------------------ */
/* Section switcher                                                    */
/* ------------------------------------------------------------------ */

export const INBOX_PATHS = {
  emails: "/account-receivable/incoming-emails",
  confirmations: "/account-receivable/payment-confirmations",
  issues: "/account-receivable/customer-issues",
  receivables: "/account-receivable/receivables",
  invoice: (invoiceId) => `/account-receivable/invoices/${invoiceId}`,
  issue: (issueId) => `/account-receivable/customer-issues/${issueId}`,
};

/** Received-email workspaces under Outstanding Receivables. */
export function InboxTabs() {
  const tabs = [
    { to: INBOX_PATHS.emails, label: "Incoming Client Emails" },
    { to: INBOX_PATHS.confirmations, label: "Payment Confirmations" },
    { to: INBOX_PATHS.issues, label: "Customer Issues" },
  ];
  return (
    <nav aria-label="Received client emails" className="flex gap-1 overflow-x-auto border-b border-slate-200">
      {tabs.map((t) => (
        <NavLink
          key={t.to}
          to={t.to}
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

/* ------------------------------------------------------------------ */
/* Layout helpers                                                      */
/* ------------------------------------------------------------------ */

export function Field({ label: text, children, wide = false }) {
  return (
    <div className={`min-w-0 ${wide ? "col-span-2" : ""}`}>
      <dt className="text-[11px] font-medium uppercase tracking-wide text-slate-400">{text}</dt>
      <dd className="mt-0.5 break-words text-sm text-slate-800">{children ?? "—"}</dd>
    </div>
  );
}

export function Section({ title, icon: Icon, right, children, className = "" }) {
  return (
    <section className={`rounded-lg border border-slate-200 bg-white p-4 ${className}`}>
      <div className="mb-3 flex items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-500">
          {Icon && <Icon className="h-3.5 w-3.5" />}
          {title}
        </h3>
        {right}
      </div>
      {children}
    </section>
  );
}

export function ErrorBanner({ message, onRetry }) {
  if (!message) return null;
  return (
    <div className="flex flex-wrap items-start justify-between gap-3 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800" role="alert">
      <span className="flex items-start gap-2">
        <AlertTriangle className="mt-0.5 h-4 w-4 flex-shrink-0" />
        {message}
      </span>
      {onRetry && (
        <Button variant="outline" size="small" onClick={onRetry} className="text-xs">
          Try again
        </Button>
      )}
    </div>
  );
}

export function SkeletonRows({ rows = 4 }) {
  return (
    <div className="space-y-2" aria-hidden="true">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="h-10 animate-pulse rounded-md bg-slate-100" />
      ))}
    </div>
  );
}

export function EmptyState({ message }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 py-10 text-center">
      <div className="flex h-10 w-10 items-center justify-center rounded-full bg-slate-100">
        <Inbox className="h-5 w-5 text-slate-400" />
      </div>
      <p className="text-sm font-medium text-slate-500">{message}</p>
    </div>
  );
}

/** Notice shown when a list reached the backend's row cap, so counts and searches are partial. */
export function CapNotice({ shown, limit }) {
  if (shown < limit) return null;
  return (
    <p className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
      Showing the {limit} most recent records the backend returns. Older records are not listed and are not included in counts or search.
    </p>
  );
}

/**
 * Right-hand detail panel (full width on small screens). Escape and the
 * backdrop close it.
 */
export function SidePanel({ open, onClose, title, subtitle, badge, children, footer }) {
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => e.key === "Escape" && onClose?.();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[1000] flex justify-end" role="dialog" aria-modal="true" aria-label={typeof title === "string" ? title : "Details"}>
      <div className="absolute inset-0 bg-slate-900/30" onClick={onClose} />
      <div className="relative flex h-full w-full max-w-3xl flex-col bg-slate-50 shadow-2xl">
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 bg-white px-5 py-4">
          <div className="min-w-0 space-y-1">
            <h2 className="truncate text-lg font-semibold text-slate-900">{title}</h2>
            {subtitle && <p className="truncate text-sm text-slate-500">{subtitle}</p>}
            {badge && <div className="flex flex-wrap gap-1.5 pt-0.5">{badge}</div>}
          </div>
          <Button variant="ghost" size="icon" className="h-8 w-8 shrink-0 p-0" onClick={onClose} aria-label="Close details">
            <X className="h-4 w-4" />
          </Button>
        </div>
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5">{children}</div>
        {footer && <div className="border-t border-slate-200 bg-white px-5 py-3">{footer}</div>}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Email body                                                          */
/* ------------------------------------------------------------------ */

/**
 * The original message as plain text. HTML bodies are never rendered — the
 * backend already provides a text version, and untrusted HTML must not reach
 * the DOM. Rendering text inside <pre> escapes everything.
 */
export function EmailBody({ text, hasHtmlBody, bodyTruncated }) {
  return (
    <div className="space-y-2">
      {text ? (
        <pre className="max-h-96 overflow-auto whitespace-pre-wrap break-words rounded-md border border-slate-200 bg-slate-50 p-3 font-sans text-sm leading-relaxed text-slate-800">
          {text}
        </pre>
      ) : (
        <p className="text-sm text-slate-500">The email has no text content.</p>
      )}
      {(hasHtmlBody || bodyTruncated) && (
        <p className="flex items-start gap-1.5 text-[11px] text-slate-500">
          <ShieldOff className="mt-0.5 h-3 w-3 flex-shrink-0" />
          {hasHtmlBody && "The HTML version is not displayed; the text version is shown for security. "}
          {bodyTruncated && "The stored message was truncated by the server."}
        </p>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Attachments                                                         */
/* ------------------------------------------------------------------ */

export function formatBytes(bytes) {
  if (bytes === null || bytes === undefined) return null;
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function PreviewModal({ preview, onClose, onDownload }) {
  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const isPdf = preview.contentType === "application/pdf";
  return (
    <div className="fixed inset-0 z-[1100] flex items-center justify-center bg-slate-900/60 p-4" role="dialog" aria-modal="true" aria-label={`Preview ${preview.fileName}`}>
      <div className="flex h-[85vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl bg-white shadow-2xl">
        <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-4 py-3">
          <p className="truncate text-sm font-semibold text-slate-800">{preview.fileName}</p>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="small" className="text-xs" onClick={onDownload}>
              <Download className="h-3.5 w-3.5" /> Download
            </Button>
            <Button variant="ghost" size="icon" className="h-8 w-8 p-0" onClick={onClose} aria-label="Close preview">
              <X className="h-4 w-4" />
            </Button>
          </div>
        </div>
        <div className="flex min-h-0 flex-1 items-center justify-center bg-slate-100">
          {isPdf ? (
            // Only server-typed application/pdf blobs reach here (isPreviewable); a sandboxed frame would block the PDF viewer.
            <iframe title={preview.fileName} src={preview.url} className="h-full w-full" />
          ) : (
            <img src={preview.url} alt={preview.fileName} className="max-h-full max-w-full object-contain" />
          )}
        </div>
      </div>
    </div>
  );
}

function saveBlob(blob, fileName) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Attachments of an email or issue. Files are fetched through the
 * authenticated API client only — no storage paths or public links are used.
 * `fetchFile(item)` resolves to { blob, fileName, contentType }.
 * Items are normalized attachments or issue documents (id via `idKey`).
 */
export function AttachmentList({ items, fetchFile, idKey = "attachmentId", emptyMessage = "No attachments.", renderExtra }) {
  const [busyId, setBusyId] = useState(null);
  const [preview, setPreview] = useState(null);
  const previewRef = useRef(null);

  useEffect(
    () => () => {
      if (previewRef.current) URL.revokeObjectURL(previewRef.current.url);
    },
    []
  );

  const closePreview = () => {
    if (previewRef.current) URL.revokeObjectURL(previewRef.current.url);
    previewRef.current = null;
    setPreview(null);
  };

  const run = async (item, mode) => {
    if (busyId) return;
    setBusyId(item[idKey]);
    try {
      const file = await fetchFile(item);
      if (mode === "preview" && isPreviewable(file.contentType)) {
        const url = URL.createObjectURL(file.blob);
        const next = { url, fileName: file.fileName, contentType: file.contentType, blob: file.blob };
        if (previewRef.current) URL.revokeObjectURL(previewRef.current.url);
        previewRef.current = next;
        setPreview(next);
      } else {
        saveBlob(file.blob, file.fileName);
      }
    } catch (err) {
      showStatusToast(await getFileErrorMessage(err), "error");
    } finally {
      setBusyId(null);
    }
  };

  if (!items || items.length === 0) return <p className="text-sm text-slate-500">{emptyMessage}</p>;

  return (
    <>
      <ul className="divide-y divide-slate-100 rounded-md border border-slate-200 bg-white">
        {items.map((item) => {
          const accepted = item.accepted !== false;
          const busy = busyId === item[idKey];
          const size = formatBytes(item.sizeBytes);
          return (
            <li key={item[idKey] || item.fileName} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
              <div className="flex min-w-0 items-start gap-2">
                <Paperclip className={`mt-0.5 h-4 w-4 flex-shrink-0 ${accepted ? "text-slate-500" : "text-slate-300"}`} />
                <div className="min-w-0">
                  <p className={`truncate text-sm font-medium ${accepted ? "text-slate-800" : "text-slate-400 line-through"}`}>{item.fileName}</p>
                  <p className="text-[11px] text-slate-500">
                    {[item.contentType, size].filter(Boolean).join(" · ") || "Type not reported"}
                    {item.inline ? " · inline" : ""}
                  </p>
                  {!accepted && item.rejectionReason && (
                    <p className="text-[11px] font-medium text-red-600">Not stored: {item.rejectionReason}</p>
                  )}
                  {renderExtra?.(item)}
                </div>
              </div>
              {accepted && item[idKey] && (
                <div className="flex items-center gap-1.5">
                  {isPreviewable(item.contentType) && (
                    <Button variant="outline" size="small" className="text-xs" disabled={Boolean(busyId)} onClick={() => run(item, "preview")} aria-label={`Preview ${item.fileName}`}>
                      {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Eye className="h-3.5 w-3.5" />} Preview
                    </Button>
                  )}
                  <Button variant="outline" size="small" className="text-xs" disabled={Boolean(busyId)} onClick={() => run(item, "download")} aria-label={`Download ${item.fileName}`}>
                    {busy && !isPreviewable(item.contentType) ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />} Download
                  </Button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {preview && <PreviewModal preview={preview} onClose={closePreview} onDownload={() => saveBlob(preview.blob, preview.fileName)} />}
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Mailbox status & synchronization                                    */
/* ------------------------------------------------------------------ */

/**
 * Compact mailbox monitor. Shows only what GET /mailbox/status returns, and
 * triggers the backend's own test-connection and sync. The backend polls by
 * itself when enabled; this panel never polls. No credential is displayed —
 * none is returned by the API.
 */
export function MailboxStatusPanel({ status, loading, error, onReload, onSynced }) {
  const [testing, setTesting] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [result, setResult] = useState(null);
  const busyRef = useRef(false);

  const runTest = async () => {
    if (busyRef.current) return;
    busyRef.current = true;
    setTesting(true);
    try {
      const r = await testMailboxConnection();
      setResult({
        tone: r.connected ? "success" : "danger",
        text: r.connected
          ? `Connected to the mailbox${r.messageCount != null ? ` · ${r.messageCount} message(s) in the folder` : ""}.`
          : `Could not connect to the mailbox${r.error ? `: ${r.error}` : "."}`,
      });
    } catch (err) {
      setResult({ tone: "danger", text: getErrorMessage(err, "The connection test could not be run.") });
    } finally {
      busyRef.current = false;
      setTesting(false);
    }
  };

  const runSync = async () => {
    if (busyRef.current) return;
    busyRef.current = true;
    setSyncing(true);
    try {
      const r = await syncMailbox();
      const counts = `${r.stored} stored · ${r.processed} processed · ${r.failed} failed`;
      setResult({ tone: r.ran ? (r.failed > 0 ? "warning" : "success") : "warning", text: `${r.message || (r.ran ? "Synchronization finished." : "Synchronization did not run.")} (${counts})` });
      showStatusToast(r.message || "Synchronization finished.", r.ran ? "success" : "info");
      if (r.ran) await onSynced?.();
      else await onReload?.();
    } catch (err) {
      const message = getErrorMessage(err, "The inbox could not be synchronized.");
      setResult({ tone: "danger", text: message });
      showStatusToast(message, "error");
    } finally {
      busyRef.current = false;
      setSyncing(false);
    }
  };

  const busy = testing || syncing;
  const connection = !status
    ? null
    : !status.enabled
      ? { text: "IMAP disabled", tone: "neutral", Icon: XCircle }
      : !status.configured
        ? { text: "Not configured", tone: "warning", Icon: AlertTriangle }
        : status.lastErrorAt && (!status.lastSuccessfulSyncAt || String(status.lastErrorAt) > String(status.lastSuccessfulSyncAt))
          ? { text: "Last sync failed", tone: "danger", Icon: XCircle }
          : status.lastSuccessfulSyncAt
            ? { text: "Connected", tone: "success", Icon: CheckCircle2 }
            : { text: "Awaiting first sync", tone: "info", Icon: Mail };

  const resultClass = {
    success: "border-emerald-200 bg-emerald-50 text-emerald-800",
    warning: "border-amber-200 bg-amber-50 text-amber-800",
    danger: "border-red-200 bg-red-50 text-red-800",
  };

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm" aria-label="Mailbox status" aria-busy={loading}>
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex min-w-0 flex-wrap items-center gap-x-5 gap-y-2 text-sm">
          <span className="flex items-center gap-2 font-semibold text-slate-800">
            <Mail className="h-4 w-4 text-blue-600" /> Client Mailbox
          </span>
          {connection && <StatusPill text={connection.text} tone={connection.tone} />}
          {status?.folder && <span className="text-xs text-slate-500">Folder: <span className="font-medium text-slate-700">{status.folder}</span></span>}
          <span className="text-xs text-slate-500">
            Last successful sync: <span className="font-medium text-slate-700">{status ? formatDisplayDateTime(status.lastSuccessfulSyncAt) : "—"}</span>
          </span>
          <span className="text-xs text-slate-500">
            Last run started: <span className="font-medium text-slate-700">{status ? formatDisplayDateTime(status.lastSyncStartedAt) : "—"}</span>
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="small" className="text-xs" onClick={onReload} disabled={loading || busy} aria-label="Refresh mailbox status">
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} /> Refresh
          </Button>
          <Button variant="outline" size="small" className="text-xs" onClick={runTest} disabled={busy}>
            {testing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <PlugZap className="h-3.5 w-3.5" />}
            {testing ? "Testing..." : "Test Mailbox Connection"}
          </Button>
          <Button variant="primary" size="small" className="text-xs" onClick={runSync} disabled={busy}>
            <RefreshCw className={`h-3.5 w-3.5 ${syncing ? "animate-spin" : ""}`} />
            {syncing ? "Syncing..." : "Sync Inbox"}
          </Button>
        </div>
      </div>

      {error && <div className="mt-3"><ErrorBanner message={error} onRetry={onReload} /></div>}

      {status?.lastError && (
        <p className="mt-3 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
          Last error{status.lastErrorAt ? ` (${formatDisplayDateTime(status.lastErrorAt)})` : ""}: {status.lastError}
        </p>
      )}

      {status?.countsByStatus && (
        <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-slate-500">
          {Object.values(EMAIL_STATUS).map((key) =>
            status.countsByStatus[key] != null ? (
              <span key={key}>
                {label(key)}: <span className="font-semibold tabular-nums text-slate-700">{status.countsByStatus[key]}</span>
              </span>
            ) : null
          )}
        </div>
      )}

      {result && (
        <p className={`mt-3 rounded-md border px-3 py-2 text-xs font-medium ${resultClass[result.tone] || resultClass.warning}`} role="status">
          {result.text}
        </p>
      )}
    </section>
  );
}

/** Loads the mailbox status; exposed as a hook so the page can refresh it after a sync. */
export function useMailboxStatus() {
  const [state, setState] = useState({ status: null, loading: true, error: null });
  const reqRef = useRef(0);
  const load = async () => {
    const req = ++reqRef.current;
    setState((s) => ({ ...s, loading: true, error: null }));
    try {
      const status = await getMailboxStatus();
      if (req === reqRef.current) setState({ status, loading: false, error: null });
    } catch (err) {
      if (req === reqRef.current) setState((s) => ({ ...s, loading: false, error: getErrorMessage(err, "Mailbox status could not be loaded.") }));
    }
  };
  useEffect(() => {
    load();
  }, []);
  return { ...state, reload: load };
}

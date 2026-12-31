import { useEffect, useRef, useState } from "react";
import { CheckCircle2, XCircle, Ban, Download, FileText } from "lucide-react";

import Button from "../../../../components/Button/Button";
import { showStatusToast } from "../../../../components/toastfy/toast";
import { StatusPill, SidePanel, ErrorBanner } from "../inbox/InboxUI";
import { Dialog, ReasonDialog, Timeline, FieldError, inputClass } from "../payments/PaymentUI";
import { formatDisplayDate, formatDisplayDateTime, formatCurrency } from "../../utils/format";
import { getErrorMessage, getFileErrorMessage } from "../../services/incomingEmailService";
import {
  taxLabel,
  taxTone,
  APPROVAL_TONE,
  approveTaxRecord,
  rejectTaxRecord,
  deactivateTaxRecord,
  canDeactivate,
  fetchTaxDocument,
} from "../../services/taxComplianceService";

const AR = "/account-receivable";

export const TAX_PATHS = {
  dashboard: `${AR}/tax/dashboard`,
  gst: `${AR}/tax/gst-configuration`,
  tds: `${AR}/tax/tds-configuration`,
  luts: `${AR}/tax/luts`,
  profiles: `${AR}/tax/customer-profiles`,
  tdsReceivable: `${AR}/tax/tds-receivable`,
  tdsReconciliation: `${AR}/tax/tds-reconciliation`,
  gstReturns: `${AR}/tax/gst-returns`,
  reports: `${AR}/tax/reports`,
};

/* ------------------------------ Values ------------------------------ */

/** Backend enum → pill with its business label. */
export function TaxPill({ value, text, tone }) {
  if (!value && !text) return <span className="text-slate-400">—</span>;
  return <StatusPill value={value} text={text || taxLabel(value)} tone={tone || taxTone(value)} />;
}

/** ApprovalView: approval status, plus "Inactive" when deactivated. */
export function ApprovalPill({ approval }) {
  if (!approval) return <span className="text-slate-400">—</span>;
  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      <StatusPill value={approval.approvalStatus} text={taxLabel(approval.approvalStatus)} tone={APPROVAL_TONE[approval.approvalStatus] || "neutral"} />
      {approval.active === false && <StatusPill value="INACTIVE" text="Inactive" tone="neutral" />}
    </span>
  );
}

/** A percentage as the backend stores it (up to 4 decimals); null → "—". */
export const rateText = (v) => (v === null || v === undefined || v === "" ? "—" : `${Number(v).toLocaleString("en-IN", { maximumFractionDigits: 4 })}%`);
export const moneyOrDash = (v, currency = "INR") => (v === null || v === undefined || v === "" ? "—" : formatCurrency(Number(v), currency || "INR"));
export const dateRange = (from, to) => `${from ? formatDisplayDate(from) : "—"} – ${to ? formatDisplayDate(to) : "open"}`;

/** Label/value grid for detail panels. */
export function DetailList({ items }) {
  return (
    <dl className="grid grid-cols-1 gap-x-4 gap-y-2 sm:grid-cols-2">
      {items
        .filter(Boolean)
        .map(([label, value]) => (
          <div key={label} className="min-w-0 border-b border-slate-100 pb-1.5">
            <dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">{label}</dt>
            <dd className="mt-0.5 break-words text-sm text-slate-800">{value === null || value === undefined || value === "" ? "—" : value}</dd>
          </div>
        ))}
    </dl>
  );
}

/** Maker-checker audit trail (AuditEventView). */
export function HistoryList({ history }) {
  const items = (history || []).map((h) => ({
    title: taxLabel(h.action),
    badge: h.toState ? <TaxPill value={h.toState} /> : null,
    actor: h.actorName,
    at: h.occurredAt,
    note: h.note,
  }));
  return <Timeline items={items} emptyMessage="No history recorded yet." />;
}

/** Saves a downloaded blob under its file name. */
export const saveBlob = ({ blob, fileName }) => {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName || "document";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

/** DocumentView list, downloaded through GET /api/v1/tax/documents/{id}. */
export function DocumentList({ documents, fetcher = fetchTaxDocument, emptyMessage = "No documents uploaded." }) {
  const [busy, setBusy] = useState(null);
  if (!documents?.length) return <p className="text-sm text-slate-500">{emptyMessage}</p>;
  const download = async (doc) => {
    setBusy(doc.documentId);
    try {
      saveBlob(await fetcher(doc));
    } catch (err) {
      showStatusToast(await getFileErrorMessage(err), "error");
    } finally {
      setBusy(null);
    }
  };
  return (
    <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
      {documents.map((d) => (
        <li key={d.documentId} className="flex items-center justify-between gap-2 px-3 py-2 text-sm">
          <span className="flex min-w-0 items-center gap-2">
            <FileText className="h-4 w-4 shrink-0 text-slate-400" />
            <span className="truncate text-slate-800">{d.fileName || "Document"}</span>
            <span className="shrink-0 text-xs text-slate-400">{d.uploadedBy ? `· ${d.uploadedBy}` : ""}{d.createdAt ? ` · ${formatDisplayDateTime(d.createdAt)}` : ""}</span>
          </span>
          <Button variant="outline" size="small" onClick={() => download(d)} loading={busy === d.documentId} loadingText="…" aria-label={`Download ${d.fileName || "document"}`}>
            <Download className="h-3.5 w-3.5" />
          </Button>
        </li>
      ))}
    </ul>
  );
}

/** File input that uploads one file through `onUpload(file)`. */
export function UploadButton({ label = "Upload document", accept, onUpload, disabled }) {
  const ref = useRef(null);
  const [busy, setBusy] = useState(false);
  return (
    <>
      <input
        ref={ref}
        type="file"
        accept={accept}
        className="hidden"
        aria-label={label}
        onChange={async (e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (!file) return;
          setBusy(true);
          try {
            await onUpload(file);
          } finally {
            setBusy(false);
          }
        }}
      />
      <Button variant="outline" size="small" onClick={() => ref.current?.click()} loading={busy} loadingText="Uploading…" disabled={disabled}>
        {label}
      </Button>
    </>
  );
}

/* ------------------------------ Approvals ------------------------------ */

/**
 * Approve / reject / deactivate for a Finance Manager. Hidden for other
 * roles; the record's own maker cannot approve it (the backend refuses too).
 * `onChanged(updatedRecord)` receives the backend's record.
 */
export function ApprovalActions({ resource, record, roles, onChanged, approveLabel = "Approve" }) {
  const [dialog, setDialog] = useState(null);
  const approval = record?.approval;
  if (!roles?.isManager || !approval || !record) return null;
  const id = record.id;
  // The backend approves / rejects only PENDING_APPROVAL records (requirePending).
  const pending = approval.approvalStatus === "PENDING_APPROVAL";
  const ownRecord = roles.isCurrentActor?.(approval.createdBy);
  const deactivatable = canDeactivate(resource) && approval.approvalStatus === "APPROVED" && approval.active !== false;

  const run = async (fn, okText) => {
    try {
      const updated = await fn();
      showStatusToast(okText, "success");
      setDialog(null);
      onChanged?.(updated);
    } catch (err) {
      throw new Error(getErrorMessage(err, "The request could not be completed."));
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-2">
      {pending && (
        <>
          <Button
            variant="primary"
            size="small"
            onClick={() => setDialog("approve")}
            disabled={ownRecord}
            title={ownRecord ? "You created this record; another Finance Manager must approve it." : undefined}
          >
            <CheckCircle2 className="h-3.5 w-3.5" /> {approveLabel}
          </Button>
          <Button variant="outline" size="small" onClick={() => setDialog("reject")}>
            <XCircle className="h-3.5 w-3.5" /> Reject
          </Button>
        </>
      )}
      {deactivatable && (
        <Button variant="outline" size="small" onClick={() => setDialog("deactivate")}>
          <Ban className="h-3.5 w-3.5" /> Deactivate
        </Button>
      )}
      {ownRecord && pending && <span className="text-xs text-slate-500">Maker-checker: approval needs another Finance Manager.</span>}

      <ReasonDialog
        open={dialog === "approve"}
        title="Approve"
        message="Approval makes this record effective from its start date. The backend refuses an approval by the record's maker."
        fieldLabel="Comment"
        required={false}
        confirmText="Approve"
        variant="primary"
        onClose={() => setDialog(null)}
        onConfirm={(comment) => run(() => approveTaxRecord(resource, id, comment), "Approved.")}
      />
      <ReasonDialog
        open={dialog === "reject"}
        title="Reject"
        confirmText="Reject"
        onClose={() => setDialog(null)}
        onConfirm={(reason) => run(() => rejectTaxRecord(resource, id, reason), "Rejected.")}
      />
      <ReasonDialog
        open={dialog === "deactivate"}
        title="Deactivate"
        message="A deactivated record is no longer used from now on. Its history is kept."
        confirmText="Deactivate"
        onClose={() => setDialog(null)}
        onConfirm={(reason) => run(() => deactivateTaxRecord(resource, id, reason), "Deactivated.")}
      />
    </div>
  );
}

/* ------------------------------ Forms ------------------------------ */

/**
 * Schema-driven form dialog. fields: [{ name, label, type: text|number|date|
 * select|checkbox|textarea, options:[{value,label}], required, upper, hint,
 * maxLength, check(value, values) → message, show(values) → bool, span: 2 }].
 * Values are sent as entered; the backend validates and its message is shown.
 */
export function TaxFormDialog({ open, title, fields, initial, onSubmit, onClose, submitText = "Save", intro, size = "lg" }) {
  const [values, setValues] = useState(initial || {});
  const [errors, setErrors] = useState({});
  const [submitError, setSubmitError] = useState(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);

  useEffect(() => {
    if (open) {
      setValues(initial || {});
      setErrors({});
      setSubmitError(null);
    }
    // initial is a fresh object per open; only reset on open
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const visible = fields.filter((f) => !f.show || f.show(values));
  const set = (name, value) => setValues((v) => ({ ...v, [name]: value }));

  const validate = () => {
    const next = {};
    for (const f of visible) {
      const v = values[f.name];
      const empty = v === undefined || v === null || (typeof v === "string" && v.trim() === "");
      if (f.required && empty && f.type !== "checkbox") next[f.name] = `${f.label} is required.`;
      else if (!empty && f.check) {
        const msg = f.check(v, values);
        if (msg) next[f.name] = msg;
      }
    }
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const submit = async () => {
    if (busyRef.current || !validate()) return;
    busyRef.current = true;
    setBusy(true);
    setSubmitError(null);
    try {
      await onSubmit(values);
    } catch (err) {
      setSubmitError(getErrorMessage(err, "The record could not be saved."));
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
      size={size}
      footer={
        <>
          <Button variant="outline" size="small" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button variant="primary" size="small" onClick={submit} loading={busy} loadingText="Saving…">
            {submitText}
          </Button>
        </>
      }
    >
      {intro && <p className="mb-3 text-xs text-slate-500">{intro}</p>}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {visible.map((f) => (
          <FormField key={f.name} field={f} value={values[f.name]} error={errors[f.name]} onChange={(v) => set(f.name, v)} />
        ))}
      </div>
      {submitError && (
        <div className="mt-3">
          <ErrorBanner message={submitError} />
        </div>
      )}
    </Dialog>
  );
}

function FormField({ field: f, value, error, onChange }) {
  const id = `tax-${f.name}`;
  const label = (
    <>
      {f.label}
      {f.required ? <span className="text-red-600"> *</span> : null}
    </>
  );
  const wrap = f.span === 2 || f.type === "textarea" ? "sm:col-span-2" : "";
  if (f.type === "checkbox") {
    return (
      <label htmlFor={id} className={`flex items-center gap-2 pt-5 text-sm text-slate-700 ${wrap}`}>
        <input id={id} type="checkbox" checked={value === true || value === "true"} onChange={(e) => onChange(e.target.checked)} />
        {label}
        {f.hint && <span className="text-xs text-slate-400">— {f.hint}</span>}
      </label>
    );
  }
  const common = {
    id,
    "aria-invalid": Boolean(error),
    className: inputClass(error),
    disabled: f.disabled,
  };
  let input;
  if (f.type === "select") {
    input = (
      <select {...common} value={value ?? ""} onChange={(e) => onChange(e.target.value)}>
        <option value="">{f.placeholder || "Select…"}</option>
        {(f.options || []).map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    );
  } else if (f.type === "textarea") {
    input = <textarea {...common} rows={3} maxLength={f.maxLength} value={value ?? ""} onChange={(e) => onChange(e.target.value)} />;
  } else {
    input = (
      <input
        {...common}
        type={f.type === "number" ? "text" : f.type || "text"}
        inputMode={f.type === "number" ? "decimal" : undefined}
        maxLength={f.maxLength}
        value={value ?? ""}
        placeholder={f.placeholder}
        onChange={(e) => onChange(f.upper ? e.target.value.toUpperCase() : e.target.value)}
      />
    );
  }
  return (
    <div className={wrap}>
      <label htmlFor={id} className="block text-xs font-semibold text-slate-600">
        {label}
      </label>
      {input}
      {f.hint && !error && <p className="mt-1 text-[11px] text-slate-400">{f.hint}</p>}
      <FieldError message={error} />
    </div>
  );
}

/* ------------------------------ Detail panel ------------------------------ */

/** Right-hand panel for one configuration record: details, approval actions, documents, history. */
export function RecordPanel({ open, onClose, title, subtitle, record, details, resource, roles, onChanged, actions, documents, extra }) {
  return (
    <SidePanel
      open={open}
      onClose={onClose}
      title={title}
      subtitle={subtitle}
      badge={record ? <ApprovalPill approval={record.approval} /> : null}
      footer={
        record ? (
          <div className="flex w-full flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-2">{actions}</div>
            <ApprovalActions resource={resource} record={record} roles={roles} onChanged={onChanged} />
          </div>
        ) : null
      }
    >
      {record && (
        <div className="space-y-5">
          <DetailList items={details} />
          {record.approval && (
            <section>
              <h4 className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-500">Approval</h4>
              <DetailList
                items={[
                  ["Status", <ApprovalPill key="s" approval={record.approval} />],
                  ["Created by", record.approval.createdBy],
                  ["Approved by", record.approval.approvedBy],
                  ["Approved at", record.approval.approvedAt ? formatDisplayDateTime(record.approval.approvedAt) : null],
                  record.approval.rejectionReason ? ["Rejection reason", record.approval.rejectionReason] : null,
                ]}
              />
            </section>
          )}
          {extra}
          {documents !== undefined && (
            <section>
              <h4 className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-500">Documents</h4>
              {documents}
            </section>
          )}
          <section>
            <h4 className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-500">History</h4>
            <HistoryList history={record.history} />
          </section>
        </div>
      )}
    </SidePanel>
  );
}

/** Options for a <select> from enum values. */
export const enumOptions = (values) => values.map((v) => ({ value: v, label: taxLabel(v) }));

/** Approval-status filter options (with "All"). */
export const approvalFilterOptions = [
  { value: "", label: "All statuses" },
  { value: "PENDING_APPROVAL", label: "Pending Approval" },
  { value: "APPROVED", label: "Approved" },
  { value: "REJECTED", label: "Rejected" },
  { value: "DRAFT", label: "Draft" },
  { value: "INACTIVE", label: "Inactive" },
];
export const matchesApprovalFilter = (record, filter) => {
  if (!filter) return true;
  if (filter === "INACTIVE") return record.approval?.active === false;
  return record.approval?.approvalStatus === filter;
};

/** Notice shown on screens whose features are pending backend support. */
export function PendingIntegration({ children }) {
  return (
    <p className="rounded-lg border border-dashed border-slate-300 bg-slate-50 px-3 py-2 text-xs text-slate-600">
      <strong className="font-semibold">Pending integration:</strong> {children}
    </p>
  );
}

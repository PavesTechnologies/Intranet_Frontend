import { useCallback, useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { RefreshCw } from "lucide-react";

import Button from "../../../../components/Button/Button";
import Pagination from "../../../../components/Pagination/pagination";
import { showStatusToast } from "../../../../components/toastfy/toast";
import ARTable from "../../components/common/ARTable";
import { ConsoleHeader, RegisterCard } from "../../components/receivables/ConsoleUI";
import { ErrorBanner, Field } from "../../components/inbox/InboxUI";
import { Dialog, FieldError, inputClass, ReasonDialog } from "../../components/payments/PaymentUI";
import { FilterSelect } from "../../components/collections/PromiseUI";
import { ReminderTabs, ReminderPill, REMINDER_PATHS, moneyText, useReminderRoles } from "../../components/reminders/ReminderUI";
import { formatDisplayDateTime } from "../../utils/format";
import { getErrorMessage } from "../../services/incomingEmailService";
import {
  ESCALATION_STATUS,
  acknowledgeEscalation,
  assignEscalation,
  listEscalations,
  reminderLabel,
  resolveEscalation,
} from "../../services/paymentReminderService";

const PAGE_SIZE = 20;
const HEADERS = ["Invoice", "Customer", "Outstanding", "Days Overdue", "Reminders Sent", "Raised", "Assigned To", "Status", "Actions"];
const COLUMNS = ["invoice", "customer", "outstanding", "days", "reminders", "raised", "assigned", "status", "actions"];

/**
 * Escalation queue (GET /escalations). Status is the backend's
 * (OPEN → ACKNOWLEDGED → RESOLVED); assign / acknowledge / resolve are
 * Finance Manager actions, as the controller enforces.
 */
export default function ReminderEscalations() {
  const roles = useReminderRoles();
  const [params, setParams] = useSearchParams();
  const status = params.get("status") ?? "OPEN";
  const page = Math.max(0, Number(params.get("page")) || 0);
  const [state, setState] = useState({ data: null, loading: true, error: null });
  const [dialog, setDialog] = useState(null); // { kind: "view" | "assign" | "ack" | "resolve", e }

  const load = useCallback(async () => {
    setState((s) => ({ ...s, loading: true, error: null }));
    try {
      setState({ data: await listEscalations({ status: status || null, page, size: PAGE_SIZE }), loading: false, error: null });
    } catch (err) {
      setState({ data: null, loading: false, error: getErrorMessage(err, "The escalations could not be loaded.") });
    }
  }, [status, page]);

  useEffect(() => {
    load();
  }, [load]);

  const setFilter = (patch) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries({ page: 0, ...patch })) {
      if (k === "page" && !v) next.delete(k);
      else next.set(k, String(v ?? ""));
    }
    setParams(next, { replace: true });
  };

  const done = (msg) => {
    showStatusToast(msg, "success");
    setDialog(null);
    load();
  };

  const totalPages = Math.max(1, state.data?.totalPages || 1);
  const rows = (state.data?.content || []).map((e) => {
    const open = e.status !== ESCALATION_STATUS.RESOLVED;
    return {
      onRowClick: () => setDialog({ kind: "view", e }),
      invoice: (
        <Link to={REMINDER_PATHS.invoice(e.invoiceId)} onClick={(ev) => ev.stopPropagation()} className="font-mono font-semibold text-indigo-700 hover:underline">
          {e.invoiceNumber}
        </Link>
      ),
      customer: e.customerName || "—",
      outstanding: moneyText(e.outstandingAmount, e.currency),
      days: e.daysOverdue ?? "—",
      reminders: e.remindersSent,
      raised: (
        <span className="whitespace-nowrap text-xs">
          {formatDisplayDateTime(e.escalatedAt)}
          <br />
          <span className="text-slate-400">{e.automatic ? "Automatic" : `By ${e.escalatedBy || "—"}`}</span>
        </span>
      ),
      assigned: e.assignedToName || <span className="text-slate-400">Unassigned</span>,
      status: <ReminderPill value={e.status} />,
      actions:
        roles.canManage && open ? (
          <div className="flex flex-wrap justify-center gap-1.5" onClick={(ev) => ev.stopPropagation()}>
            <Button variant="outline" size="small" className="text-xs" onClick={() => setDialog({ kind: "assign", e })}>
              {e.assignedToName ? "Reassign" : "Assign"}
            </Button>
            {e.status === ESCALATION_STATUS.OPEN && (
              <Button variant="outline" size="small" className="text-xs" onClick={() => setDialog({ kind: "ack", e })}>
                Acknowledge
              </Button>
            )}
            <Button variant="success" size="small" className="text-xs" onClick={() => setDialog({ kind: "resolve", e })}>
              Resolve
            </Button>
          </div>
        ) : null,
    };
  });

  return (
    <div className="space-y-5">
      <ConsoleHeader
        eyebrow="Accounts Receivable"
        tagline="Payment reminders"
        title="Escalations"
        subtitle="Long-overdue invoices escalated to a Finance Manager. Raise an escalation from an invoice's reminder view."
        actions={
          <Button variant="outline" size="small" onClick={load}>
            <RefreshCw className="h-4 w-4" /> Refresh
          </Button>
        }
      />
      <ReminderTabs />
      {!roles.canManage && <p className="text-xs text-slate-500">Assigning, acknowledging and resolving escalations is reserved for Finance Managers.</p>}

      <RegisterCard
        title="Escalation queue"
        subtitle={state.data ? `${state.data.totalElements} escalation${state.data.totalElements === 1 ? "" : "s"}` : undefined}
        toolbar={
          <FilterSelect
            id="esc-status"
            label="Escalation status"
            value={status}
            onChange={(v) => setFilter({ status: v })}
            options={[{ value: "", label: "All statuses" }, ...Object.values(ESCALATION_STATUS).map((s) => ({ value: s, label: reminderLabel(s) }))]}
          />
        }
        footer={
          <Pagination currentPage={page + 1} totalPages={totalPages} onPrevious={() => setFilter({ page: Math.max(0, page - 1) })} onNext={() => setFilter({ page: Math.min(totalPages - 1, page + 1) })} />
        }
      >
        <ErrorBanner message={state.error} onRetry={load} />
        {!state.error && <ARTable headers={HEADERS} columns={COLUMNS} rows={rows} loading={state.loading} emptyMessage="No escalations match this status." />}
      </RegisterCard>

      <Dialog open={dialog?.kind === "view"} title="Escalation details" onClose={() => setDialog(null)}>
        {dialog?.e && <EscalationDetails e={dialog.e} />}
      </Dialog>
      {dialog?.kind === "assign" && (
        <AssignDialog escalation={dialog.e} roles={roles} onClose={() => setDialog(null)} onDone={() => done("Escalation assigned.")} />
      )}
      {dialog?.kind === "ack" && (
        <ReasonDialog
          open
          title="Acknowledge escalation"
          message={`Acknowledge the escalation of ${dialog.e.invoiceNumber}? It stays open until it is resolved.`}
          required={false}
          fieldLabel="Note (not sent)"
          confirmText="Acknowledge"
          variant="primary"
          onClose={() => setDialog(null)}
          onConfirm={async () => {
            try {
              await acknowledgeEscalation(dialog.e.escalationId);
            } catch (err) {
              throw new Error(getErrorMessage(err, "The escalation could not be acknowledged."));
            }
            done("Escalation acknowledged.");
          }}
        />
      )}
      <ReasonDialog
        open={dialog?.kind === "resolve"}
        title="Resolve escalation"
        message="Record how the escalation was resolved. Resolving it does not record a payment or change any balance."
        fieldLabel="Resolution note"
        maxLength={2000}
        confirmText="Resolve"
        variant="success"
        onClose={() => setDialog(null)}
        onConfirm={async (note) => {
          try {
            await resolveEscalation(dialog.e.escalationId, note);
          } catch (err) {
            throw new Error(getErrorMessage(err, "The escalation could not be resolved."));
          }
          done("Escalation resolved.");
        }}
      />
    </div>
  );
}

function EscalationDetails({ e }) {
  return (
    <dl className="grid grid-cols-2 gap-3">
      <Field label="Invoice">{e.invoiceNumber}</Field>
      <Field label="Customer">{e.customerName}</Field>
      <Field label="Status"><ReminderPill value={e.status} /></Field>
      <Field label="Outstanding">{moneyText(e.outstandingAmount, e.currency)}</Field>
      <Field label="Days overdue">{e.daysOverdue ?? "—"}</Field>
      <Field label="Reminders sent">{e.remindersSent}</Field>
      <Field label="Raised">{`${formatDisplayDateTime(e.escalatedAt)} · ${e.automatic ? "automatic" : e.escalatedBy || "—"}`}</Field>
      <Field label="Assigned to">{e.assignedToName || "Unassigned"}</Field>
      <Field label="Reason" wide>{e.reason || "—"}</Field>
      {e.acknowledgedAt && <Field label="Acknowledged">{`${formatDisplayDateTime(e.acknowledgedAt)} · ${e.acknowledgedBy || "—"}`}</Field>}
      {e.resolvedAt && <Field label="Resolved">{`${formatDisplayDateTime(e.resolvedAt)} · ${e.resolvedBy || "—"}`}</Field>}
      {e.resolutionNote && <Field label="Resolution" wide>{e.resolutionNote}</Field>}
    </dl>
  );
}

/** AssignRequest needs a user id and name (no user directory exists to pick from). */
function AssignDialog({ escalation, roles, onClose, onDone }) {
  const [form, setForm] = useState({ userIdText: "", name: "", note: "" });
  const [errors, setErrors] = useState({});
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    if (busy) return;
    const next = {};
    if (!/^\d+$/.test(form.userIdText.trim()) || Number(form.userIdText) <= 0) next.userId = "Enter a positive user ID.";
    if (!form.name.trim()) next.name = "Enter the assignee's name.";
    setErrors(next);
    if (Object.keys(next).length) return;
    setBusy(true);
    setError(null);
    try {
      await assignEscalation(escalation.escalationId, { assigneeUserId: Number(form.userIdText), assigneeName: form.name, note: form.note });
      onDone();
    } catch (err) {
      setError(getErrorMessage(err, "The escalation could not be assigned."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open
      title={`Assign escalation — ${escalation.invoiceNumber}`}
      busy={busy}
      onClose={onClose}
      footer={
        <>
          <Button variant="outline" size="small" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button variant="primary" size="small" onClick={submit} loading={busy} loadingText="Assigning...">
            Assign
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        {roles.userId != null && (
          <Button variant="outline" size="small" onClick={() => setForm((f) => ({ ...f, userIdText: String(roles.userId), name: roles.displayName || "" }))}>
            Assign to me
          </Button>
        )}
        <label className="block">
          <span className="text-xs font-semibold text-slate-600">Finance Manager user ID</span>
          <input aria-label="Assignee user ID" inputMode="numeric" className={inputClass(errors.userId)} value={form.userIdText} onChange={(e) => setForm((f) => ({ ...f, userIdText: e.target.value }))} />
          <FieldError message={errors.userId} />
        </label>
        <label className="block">
          <span className="text-xs font-semibold text-slate-600">Assignee name</span>
          <input aria-label="Assignee name" maxLength={100} className={inputClass(errors.name)} value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} />
          <FieldError message={errors.name} />
        </label>
        <label className="block">
          <span className="text-xs font-semibold text-slate-600">Note (optional)</span>
          <textarea aria-label="Assignment note" rows={2} maxLength={1000} className={inputClass(false)} value={form.note} onChange={(e) => setForm((f) => ({ ...f, note: e.target.value }))} />
        </label>
        <p className="text-[11px] text-slate-500">The user ID is not checked against the user directory — make sure it belongs to a Finance Manager.</p>
        {error && <ErrorBanner message={error} />}
      </div>
    </Dialog>
  );
}

import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Building2, Link2, CalendarClock, UserCheck, ClipboardCheck, History, Pencil, Play, CheckCircle2, XCircle, Mail } from "lucide-react";

import Button from "../../../components/Button/Button";
import { showStatusToast } from "../../../components/toastfy/toast";
import BackIconButton from "../components/common/BackIconButton";
import { ConsoleHeader } from "../components/receivables/ConsoleUI";
import { Section, Field, ErrorBanner, SkeletonRows } from "../components/inbox/InboxUI";
import { ReasonDialog, Timeline } from "../components/payments/PaymentUI";
import { FollowUpPill, FOLLOW_UP_PATHS, PROMISE_PATHS, shortRef, useCollectionsRoles } from "../components/collections/PromiseUI";
import { FollowUpEmailComposer, FollowUpCommunications } from "../components/collections/FollowUpEmail";
import { formatDisplayDate, formatDisplayDateTime } from "../utils/format";
import { getErrorMessage } from "../services/incomingEmailService";
import { listTdsFollowUps, taxLabel } from "../services/taxComplianceService";
import { TAX_PATHS } from "../components/tax/TaxUI";
import useInboxRoles from "../components/inbox/useInboxRoles";
import {
  cancelCustomerFollowUp,
  completeCustomerFollowUp,
  followUpEventLabel,
  followUpLabel,
  getCustomerFollowUp,
  isOpenFollowUp,
  sendOutcomeMessage,
  EMAIL_SENDING_STATUS,
  startCustomerFollowUp,
  FOLLOW_UP_REASON_MAX,
  FOLLOW_UP_STATUS,
  OUTCOME_MAX,
} from "../services/customerFollowUpService";

export default function CustomerFollowUpDetail() {
  const { followUpId } = useParams();
  const navigate = useNavigate();
  const roles = useCollectionsRoles();
  const [state, setState] = useState({ data: null, loading: true, error: null, notFound: false });
  const [dialog, setDialog] = useState(null); // "complete" | "cancel" | "email"
  const [commsKey, setCommsKey] = useState(0);
  const [starting, setStarting] = useState(false);
  const startingRef = useRef(false);
  const { isFinance } = useInboxRoles();
  // The general follow-up view carries no category: a TDS follow-up is found in GET /tds/follow-ups (Finance only).
  const [tdsTask, setTdsTask] = useState(null);

  const load = useCallback(async () => {
    setState((s) => ({ ...s, loading: true, error: null }));
    try {
      const data = await getCustomerFollowUp(followUpId);
      setState({ data, loading: false, error: null, notFound: false });
    } catch (err) {
      setState({ data: null, loading: false, error: getErrorMessage(err, "The follow-up could not be loaded."), notFound: err?.response?.status === 404 });
    }
  }, [followUpId]);

  useEffect(() => {
    load();
  }, [load]);

  const f = state.data?.followUp;
  const open = isOpenFollowUp(f?.status);
  const canAct = roles.canManage && open;
  const customerId = f?.customerId;

  useEffect(() => {
    if (!isFinance || !customerId) return undefined;
    let alive = true;
    listTdsFollowUps({ clientId: customerId, includeClosed: true })
      .then((rows) => alive && setTdsTask(rows.find((t) => String(t.followUpId) === String(followUpId)) || null))
      .catch(() => alive && setTdsTask(null));
    return () => {
      alive = false;
    };
  }, [isFinance, customerId, followUpId]);
  // Internal Finance review task: never a customer email (the backend refuses one too).
  const internalTask = tdsTask?.category === "TDS_ACCEPTANCE_REVIEW";

  const start = async () => {
    if (startingRef.current) return;
    startingRef.current = true;
    setStarting(true);
    try {
      const updated = await startCustomerFollowUp(followUpId);
      setState({ data: updated, loading: false, error: null, notFound: false });
      showStatusToast("Follow-up started.", "success");
    } catch (err) {
      showStatusToast(getErrorMessage(err, "The follow-up could not be started."), "error");
    } finally {
      startingRef.current = false;
      setStarting(false);
    }
  };

  // Square, icon-only header actions; the name lives in title (tooltip) + aria-label.
  const ICON_BTN = "h-10 w-10 !px-0 !py-0";

  const header = (
    <ConsoleHeader
      eyebrow="Customer Follow-ups"
      tagline={f ? `Follow-up ${shortRef(f.followUpId)}` : "Follow-up"}
      title={f?.subject || "Customer Follow-up"}
      subtitle={f?.customerName || undefined}
      actions={
        <>
          <BackIconButton label="Back to Customer Follow-ups" onClick={() => navigate(-1)} />
          {canAct && (
            <>
              {!internalTask && (
                <Button variant="primary" className={ICON_BTN} title="Send Email" aria-label="Send Email" onClick={() => setDialog("email")}>
                  <Mail className="h-4 w-4" aria-hidden="true" />
                </Button>
              )}
              <Button variant="outline" className={ICON_BTN} title="Edit / Reschedule" aria-label="Edit / Reschedule" onClick={() => navigate(FOLLOW_UP_PATHS.edit(f.followUpId))}>
                <Pencil className="h-4 w-4" aria-hidden="true" />
              </Button>
              {f.status === FOLLOW_UP_STATUS.PENDING && (
                <Button variant="outline" className={ICON_BTN} title="Start" aria-label="Start" onClick={start} loading={starting}>
                  {!starting && <Play className="h-4 w-4" aria-hidden="true" />}
                </Button>
              )}
              <Button variant="success" className={ICON_BTN} title="Complete" aria-label="Complete" onClick={() => setDialog("complete")}>
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              </Button>
              <Button variant="danger" className={ICON_BTN} title="Cancel" aria-label="Cancel" onClick={() => setDialog("cancel")}>
                <XCircle className="h-4 w-4" aria-hidden="true" />
              </Button>
            </>
          )}
        </>
      }
    />
  );

  if (state.loading && !f) {
    return (
      <div className="space-y-5">
        {header}
        <SkeletonRows rows={6} />
      </div>
    );
  }
  if (state.error) {
    return (
      <div className="space-y-5">
        {header}
        <ErrorBanner message={state.notFound ? "This follow-up was not found." : state.error} onRetry={state.notFound ? undefined : load} />
      </div>
    );
  }

  const timeline = state.data.history.map((e) => ({
    title: followUpEventLabel(e.eventType),
    actor: e.actorName,
    at: e.occurredAt,
    note: e.note,
  }));

  return (
    <div className="space-y-5">
      {header}

      {tdsTask && (
        <div className="rounded-md border border-slate-200 bg-slate-100 px-3 py-2 text-xs text-slate-700" data-testid="tds-follow-up-note">
          <strong>{taxLabel(tdsTask.category)}</strong>
          {internalTask
            ? " — internal Finance task: no customer email is sent from it. Accept or reject the claim in "
            : " — TDS verification follow-up for one customer TDS deduction. Track it in "}
          <Link to={internalTask ? `${TAX_PATHS.tdsReceivable}?view=review` : TAX_PATHS.tdsReceivable} className="font-semibold text-blue-700 hover:underline">
            {internalTask ? "TDS Acceptance Review" : "TDS Receivable"}
          </Link>
          .{tdsTask.escalatedAt ? ` Escalated ${formatDisplayDateTime(tdsTask.escalatedAt)}${tdsTask.assignedToName ? ` to ${tdsTask.assignedToName}` : ""}.` : ""}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <FollowUpPill value={f.status} />
        {f.due && <FollowUpPill value={f.due} />}
        {!open && <span className="text-xs text-slate-500">Final — kept for history.</span>}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Section title="Customer Information" icon={Building2}>
          <dl className="grid grid-cols-2 gap-3">
            <Field label="Customer">
              {f.customerId ? (
                <Link className="text-blue-700 hover:underline" to={`/account-receivable/customer-ledger/${f.customerId}`}>
                  {f.customerName || "—"}
                </Link>
              ) : (
                f.customerName
              )}
            </Field>
            <Field label="Created by">{f.createdBy}</Field>
            <Field label="Created at">{f.createdAt ? formatDisplayDateTime(f.createdAt) : "—"}</Field>
          </dl>
        </Section>

        <Section title="Linked Records" icon={Link2}>
          <dl className="grid grid-cols-2 gap-3">
            <Field label="Linked invoice">
              {f.invoiceId ? (
                <Link className="font-mono text-blue-700 hover:underline" to={`/account-receivable/invoices/${f.invoiceId}`}>
                  {f.invoiceNumber || shortRef(f.invoiceId)}
                </Link>
              ) : (
                "—"
              )}
            </Field>
            <Field label="Linked payment commitment">
              {f.paymentPromiseId ? (
                <Link className="font-mono text-blue-700 hover:underline" to={PROMISE_PATHS.detail(f.paymentPromiseId)}>
                  {shortRef(f.paymentPromiseId)}
                </Link>
              ) : (
                "—"
              )}
            </Field>
          </dl>
        </Section>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Section title="Schedule" icon={CalendarClock}>
          <dl className="grid grid-cols-2 gap-3">
            <Field label="Scheduled date">{formatDisplayDate(f.scheduledDate)}</Field>
            <Field label="Communication channel">{followUpLabel(f.communicationChannel)}</Field>
            <Field label="Follow-up status">
              <FollowUpPill value={f.status} />
            </Field>
            <Field label="Due classification">{f.due ? <FollowUpPill value={f.due} /> : "— (not open)"}</Field>
            <Field label="Subject" wide>
              {f.subject}
            </Field>
            <Field label="Notes" wide>
              <span className="whitespace-pre-wrap">{f.notes || "—"}</span>
            </Field>
          </dl>
        </Section>

        <Section title="Assigned Finance Executive" icon={UserCheck}>
          <dl className="grid grid-cols-2 gap-3">
            <Field label="Assigned to">{f.assignedToName}</Field>
            <Field label="User ID">{f.assignedToUserId ?? "—"}</Field>
          </dl>
        </Section>
      </div>

      <Section title="Outcome" icon={ClipboardCheck}>
        {f.status === FOLLOW_UP_STATUS.COMPLETED ? (
          <dl className="grid grid-cols-2 gap-3">
            <Field label="Completed by">{f.completedBy}</Field>
            <Field label="Completed at">{f.completedAt ? formatDisplayDateTime(f.completedAt) : "—"}</Field>
            <Field label="Outcome" wide>
              <span className="whitespace-pre-wrap">{f.outcome}</span>
            </Field>
          </dl>
        ) : f.status === FOLLOW_UP_STATUS.CANCELLED ? (
          <dl className="grid grid-cols-2 gap-3">
            <Field label="Cancelled by">{f.cancelledBy}</Field>
            <Field label="Cancelled at">{f.cancelledAt ? formatDisplayDateTime(f.cancelledAt) : "—"}</Field>
            <Field label="Reason" wide>
              <span className="whitespace-pre-wrap">{f.cancelReason}</span>
            </Field>
          </dl>
        ) : (
          <p className="text-sm text-slate-500">Recorded when the follow-up is completed.</p>
        )}
      </Section>

      <FollowUpCommunications followUpId={followUpId} reloadKey={commsKey} />

      <Section title="Audit History" icon={History}>
        <Timeline items={timeline} emptyMessage="No history recorded." />
      </Section>

      <FollowUpEmailComposer
        followUpId={followUpId}
        open={dialog === "email"}
        onClose={() => setDialog(null)}
        onResult={(result) => {
          // The send is recorded whatever its outcome: refresh the history and the audit trail.
          // The follow-up itself is not completed or otherwise changed by sending.
          setCommsKey((k) => k + 1);
          load();
          if (result.sendingStatus === EMAIL_SENDING_STATUS.SENT || result.sendingStatus === EMAIL_SENDING_STATUS.SIMULATED) {
            const msg = sendOutcomeMessage(result.sendingStatus, result.failureReason);
            showStatusToast(msg.text, result.sendingStatus === EMAIL_SENDING_STATUS.SENT ? "success" : "info");
          }
        }}
      />
      <ReasonDialog
        open={dialog === "complete"}
        title="Complete follow-up"
        message="Record what came out of this communication. Completing a follow-up does not record a payment or change any balance."
        fieldLabel="Outcome"
        maxLength={OUTCOME_MAX}
        confirmText="Complete"
        variant="success"
        onClose={() => setDialog(null)}
        onConfirm={async (outcome) => {
          let updated;
          try {
            updated = await completeCustomerFollowUp(followUpId, outcome);
          } catch (err) {
            throw new Error(getErrorMessage(err, "The follow-up could not be completed."));
          }
          showStatusToast("Follow-up completed.", "success");
          setDialog(null);
          setState({ data: updated, loading: false, error: null, notFound: false });
        }}
      />
      <ReasonDialog
        open={dialog === "cancel"}
        title="Cancel follow-up"
        message="The follow-up is kept in the history as Cancelled and can no longer be changed."
        fieldLabel="Cancellation reason"
        maxLength={FOLLOW_UP_REASON_MAX}
        confirmText="Cancel Follow-up"
        onClose={() => setDialog(null)}
        onConfirm={async (reason) => {
          let updated;
          try {
            updated = await cancelCustomerFollowUp(followUpId, reason);
          } catch (err) {
            throw new Error(getErrorMessage(err, "The follow-up could not be cancelled."));
          }
          showStatusToast("Follow-up cancelled.", "success");
          setDialog(null);
          setState({ data: updated, loading: false, error: null, notFound: false });
        }}
      />
    </div>
  );
}

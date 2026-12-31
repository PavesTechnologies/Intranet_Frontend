import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Building2, FileText, Wallet, CalendarClock, UserCheck, MessageSquare, History, Pencil, XCircle, PhoneCall, Info } from "lucide-react";

import Button from "../../../components/Button/Button";
import { showStatusToast } from "../../../components/toastfy/toast";
import BackIconButton from "../components/common/BackIconButton";
import ARTable from "../components/common/ARTable";
import { ConsoleHeader } from "../components/receivables/ConsoleUI";
import { Section, Field, ErrorBanner, SkeletonRows } from "../components/inbox/InboxUI";
import { Money, ReasonDialog, Timeline } from "../components/payments/PaymentUI";
import {
  FollowUpPill,
  PromiseStatusPill,
  FOLLOW_UP_PATHS,
  PROMISE_PATHS,
  shortRef,
  useCollectionsRoles,
} from "../components/collections/PromiseUI";
import { formatDisplayDate, formatDisplayDateTime } from "../utils/format";
import { getErrorMessage } from "../services/incomingEmailService";
import {
  cancelPaymentPromise,
  getPaymentPromise,
  promiseEventLabel,
  promiseLabel,
  EDITABLE_PROMISE_STATUSES,
  REASON_MAX,
} from "../services/paymentPromiseService";
import { listCustomerFollowUps, followUpLabel } from "../services/customerFollowUpService";

const INSTALLMENT_HEADERS = ["#", "Promised Date", "Promised Amount", "Fulfilled Amount", "Remaining Amount", "Installment Status", "Fulfilled On", "Missed"];
const INSTALLMENT_COLUMNS = ["seq", "date", "promised", "fulfilled", "remaining", "status", "fulfilledOn", "missed"];

export default function PaymentPromiseDetail() {
  const { promiseId } = useParams();
  const navigate = useNavigate();
  const roles = useCollectionsRoles();
  const [state, setState] = useState({ data: null, loading: true, error: null, notFound: false });
  const [followUps, setFollowUps] = useState({ rows: [], loading: true, error: null });
  const [cancelOpen, setCancelOpen] = useState(false);

  const load = useCallback(async () => {
    setState((s) => ({ ...s, loading: true, error: null }));
    try {
      const data = await getPaymentPromise(promiseId);
      setState({ data, loading: false, error: null, notFound: false });
    } catch (err) {
      setState({
        data: null,
        loading: false,
        error: getErrorMessage(err, "The commitment could not be loaded."),
        notFound: err?.response?.status === 404,
      });
    }
  }, [promiseId]);

  const loadFollowUps = useCallback(async () => {
    setFollowUps((s) => ({ ...s, loading: true, error: null }));
    try {
      const p = await listCustomerFollowUps({ paymentPromiseId: promiseId, size: 50, sortBy: "scheduledDate", sortDirection: "DESC" });
      setFollowUps({ rows: p.content, loading: false, error: null });
    } catch (err) {
      setFollowUps({ rows: [], loading: false, error: getErrorMessage(err, "Linked follow-ups could not be loaded.") });
    }
  }, [promiseId]);

  useEffect(() => {
    load();
    loadFollowUps();
  }, [load, loadFollowUps]);

  const d = state.data;
  const p = d?.promise;
  const cur = p?.currency;
  const isOpen = p?.state === "OPEN";
  const canEdit = roles.canManage && isOpen && EDITABLE_PROMISE_STATUSES.includes(p?.status);
  const canCancel = roles.canManage && isOpen;

  const header = (
    <ConsoleHeader
      eyebrow="Promise-to-Pay"
      tagline={p ? `Invoice ${p.invoiceNumber || "—"}` : "Commitment"}
      title={p ? `Commitment ${shortRef(p.promiseId)}` : "Payment Commitment"}
      subtitle={p ? p.customerName : undefined}
      actions={
        <>
          <BackIconButton label="Back to Promise-to-Pay" onClick={() => navigate(-1)} />
          {p && roles.canManage && (
            <Button
              variant="outline"
              onClick={() =>
                navigate(`${FOLLOW_UP_PATHS.create}?customerId=${p.customerId}&invoiceId=${p.invoiceId}&paymentPromiseId=${p.promiseId}`)
              }
            >
              <PhoneCall className="h-4 w-4" /> Schedule Follow-up
            </Button>
          )}
          {canEdit && (
            <Button variant="outline" onClick={() => navigate(PROMISE_PATHS.edit(p.promiseId))}>
              <Pencil className="h-4 w-4" /> Edit
            </Button>
          )}
          {canCancel && (
            <Button variant="danger" onClick={() => setCancelOpen(true)}>
              <XCircle className="h-4 w-4" /> Cancel Commitment
            </Button>
          )}
        </>
      }
    />
  );

  if (state.loading && !d) {
    return (
      <div className="space-y-5">
        {header}
        <SkeletonRows rows={8} />
      </div>
    );
  }
  if (state.error) {
    return (
      <div className="space-y-5">
        {header}
        <ErrorBanner message={state.notFound ? "This payment commitment was not found." : state.error} onRetry={state.notFound ? undefined : load} />
      </div>
    );
  }

  const installmentRows = d.installments.map((i) => ({
    rowClass: i.missed ? "bg-red-50/40" : "",
    seq: <span className="font-semibold text-slate-600">{i.sequence ?? "—"}</span>,
    date: <span className="whitespace-nowrap">{formatDisplayDate(i.promisedDate)}</span>,
    promised: <Money amount={i.promisedAmount} currency={cur} />,
    fulfilled: <Money amount={i.fulfilledAmount} currency={cur} />,
    remaining: <Money amount={i.remainingAmount} currency={cur} className="font-semibold" />,
    status: <PromiseStatusPill value={i.status} />,
    fulfilledOn: i.fulfilledOn ? <span className="whitespace-nowrap">{formatDisplayDate(i.fulfilledOn)}</span> : <span className="text-slate-400">—</span>,
    missed: i.missed ? <span className="font-semibold text-red-700">Yes</span> : <span className="text-slate-500">No</span>,
  }));

  const timeline = d.history.map((e) => ({
    title: promiseEventLabel(e.eventType),
    badge: e.eventType ? <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-500">{e.eventType}</span> : null,
    actor: e.actorName,
    at: e.occurredAt,
    note: e.note,
  }));

  return (
    <div className="space-y-5">
      {header}

      <div className="flex flex-wrap items-center gap-2">
        <PromiseStatusPill value={p.status} />
        {p.state && p.state !== "OPEN" && (
          <span className="rounded-full border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-600">Schedule {promiseLabel(p.state)}</span>
        )}
        {p.missedInstallments > 0 && (
          <span className="rounded-full border border-red-200 bg-red-50 px-2 py-0.5 text-[11px] font-semibold text-red-700">
            {p.missedInstallments} missed installment{p.missedInstallments === 1 ? "" : "s"}
          </span>
        )}
        {p.statusSince && <span className="text-xs text-slate-500">since {formatDisplayDate(p.statusSince)}</span>}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Section title="Customer Information" icon={Building2}>
          <dl className="grid grid-cols-2 gap-3">
            <Field label="Customer">
              {p.customerId ? (
                <Link className="text-blue-700 hover:underline" to={`/account-receivable/customer-ledger/${p.customerId}`}>
                  {p.customerName || "—"}
                </Link>
              ) : (
                p.customerName
              )}
            </Field>
            <Field label="Created by">{d.createdBy}</Field>
            <Field label="Created at">{p.createdAt ? formatDisplayDateTime(p.createdAt) : "—"}</Field>
          </dl>
        </Section>

        <Section title="Invoice Information" icon={FileText}>
          <dl className="grid grid-cols-2 gap-3">
            <Field label="Invoice number">
              {p.invoiceId ? (
                <Link className="font-mono text-blue-700 hover:underline" to={`/account-receivable/invoices/${p.invoiceId}`}>
                  {p.invoiceNumber || "—"}
                </Link>
              ) : (
                p.invoiceNumber
              )}
            </Field>
            <Field label="Currency">{cur}</Field>
            <Field label="Captured outstanding">
              <Money amount={d.capturedOutstanding} currency={cur} />
              <span className="block text-[11px] text-slate-400">Balance when the commitment was recorded</span>
            </Field>
            <Field label="Current invoice outstanding">
              <Money amount={d.currentInvoiceOutstanding} currency={cur} className="font-semibold" />
              <span className="block text-[11px] text-slate-400">Maintained by Payment Tracking</span>
            </Field>
          </dl>
        </Section>
      </div>

      <Section title="Commitment Summary" icon={Wallet}>
        <dl className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Field label="Promise reference">
            <span className="font-mono" title={p.promiseId}>
              {shortRef(p.promiseId)}
            </span>
          </Field>
          <Field label="Customer">{p.customerName}</Field>
          <Field label="Invoice number">{p.invoiceNumber}</Field>
          <Field label="Promise status">
            <PromiseStatusPill value={p.status} />
          </Field>
          <Field label="Baseline amount">
            <Money amount={d.baselineAllocated} currency={cur} />
            <span className="block text-[11px] text-slate-400">Posted allocations before the commitment (not counted)</span>
          </Field>
          <Field label="Total promised">
            <Money amount={p.promisedAmount} currency={cur} />
          </Field>
          <Field label="Total fulfilled">
            <Money amount={p.fulfilledAmount} currency={cur} />
          </Field>
          <Field label="Remaining committed">
            <Money amount={p.remainingAmount} currency={cur} className="font-semibold" />
          </Field>
          <Field label="Missed installments">{p.missedInstallments}</Field>
          <Field label="Next promised date">{p.nextPromisedDate ? formatDisplayDate(p.nextPromisedDate) : "—"}</Field>
          <Field label="Status since">{p.statusSince ? formatDisplayDate(p.statusSince) : "—"}</Field>
          <Field label="Status at close">{d.statusAtClose ? <PromiseStatusPill value={d.statusAtClose} /> : "—"}</Field>
        </dl>
        {!isOpen && (
          <div className="mt-3 rounded-md border border-slate-200 bg-slate-50 p-3 text-sm text-slate-700">
            <p className="font-semibold">
              Schedule {promiseLabel(p.state)}
              {d.closedAt ? ` on ${formatDisplayDateTime(d.closedAt)}` : ""}
              {d.closedBy ? ` by ${d.closedBy}` : ""}
            </p>
            {d.closeReason && <p className="mt-1 whitespace-pre-wrap">{d.closeReason}</p>}
            <p className="mt-1 text-xs text-slate-500">Figures are frozen as of closing.</p>
          </div>
        )}
      </Section>

      <Section title="Installment Schedule & Payment Fulfilment" icon={CalendarClock}>
        <p className="mb-3 flex items-start gap-1.5 text-xs text-slate-500">
          <Info className="mt-0.5 h-3 w-3 shrink-0" />
          Fulfilment counts only posted payment allocations made after the commitment was recorded, applied in promised-date order. A missed date stays marked even after a late payment.
        </p>
        <ARTable headers={INSTALLMENT_HEADERS} columns={INSTALLMENT_COLUMNS} rows={installmentRows} bare emptyMessage="No installments." />
      </Section>

      <div className="grid gap-4 lg:grid-cols-2">
        <Section title="Assigned Finance Executive" icon={UserCheck}>
          <dl className="grid grid-cols-2 gap-3">
            <Field label="Assigned to">{p.assignedToName}</Field>
            <Field label="User ID">{p.assignedToUserId ?? "—"}</Field>
          </dl>
        </Section>

        <Section title="Commitment Source and Notes" icon={MessageSquare}>
          <dl className="grid grid-cols-2 gap-3">
            <Field label="Source">{promiseLabel(d.commitmentSource)}</Field>
            <Field label="Communication reference">{d.communicationReference}</Field>
            <Field label="Related email">
              {d.incomingEmailId ? (
                <Link className="text-blue-700 hover:underline" to={`/account-receivable/incoming-emails?id=${d.incomingEmailId}`}>
                  Open email
                </Link>
              ) : (
                "—"
              )}
            </Field>
            <Field label="Notes" wide>
              <span className="whitespace-pre-wrap">{d.notes || "—"}</span>
            </Field>
          </dl>
        </Section>
      </div>

      <Section
        title="Linked Follow-ups"
        icon={PhoneCall}
        right={
          followUps.rows.length > 0 && (
            <Link className="text-xs font-medium text-blue-700 hover:underline" to={`${FOLLOW_UP_PATHS.list}?paymentPromiseId=${p.promiseId}`}>
              View in list
            </Link>
          )
        }
      >
        {followUps.loading ? (
          <SkeletonRows rows={2} />
        ) : followUps.error ? (
          <ErrorBanner message={followUps.error} onRetry={loadFollowUps} />
        ) : followUps.rows.length === 0 ? (
          <p className="text-sm text-slate-500">No follow-ups are linked to this commitment.</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {followUps.rows.map((f) => (
              <li key={f.followUpId} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                <Link to={FOLLOW_UP_PATHS.detail(f.followUpId)} className="font-medium text-blue-700 hover:underline">
                  {f.subject || shortRef(f.followUpId)}
                </Link>
                <span className="flex items-center gap-2 text-xs text-slate-500">
                  {formatDisplayDate(f.scheduledDate)} · {followUpLabel(f.communicationChannel)}
                  <FollowUpPill value={f.status} />
                  {f.due && <FollowUpPill value={f.due} />}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section title="Promise Audit History" icon={History}>
        <Timeline items={timeline} emptyMessage="No history recorded." />
      </Section>

      <ReasonDialog
        open={cancelOpen}
        title="Cancel payment commitment"
        message={`Cancel the commitment for invoice ${p.invoiceNumber || ""}? The schedule is kept on record — fulfilled and missed installments keep their status, installments still open become Cancelled. The invoice balance, ledger and aging are not affected, and the invoice can receive a new commitment.`}
        fieldLabel="Cancellation reason"
        maxLength={REASON_MAX}
        confirmText="Cancel Commitment"
        onClose={() => setCancelOpen(false)}
        onConfirm={async (reason) => {
          let updated;
          try {
            updated = await cancelPaymentPromise(p.promiseId, reason);
          } catch (err) {
            throw new Error(getErrorMessage(err, "The commitment could not be cancelled."));
          }
          showStatusToast("Payment commitment cancelled.", "success");
          setCancelOpen(false);
          setState({ data: updated, loading: false, error: null, notFound: false });
        }}
      />
    </div>
  );
}

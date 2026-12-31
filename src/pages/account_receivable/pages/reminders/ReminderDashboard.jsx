import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { RefreshCw, CalendarClock, Send, XCircle, ShieldAlert, PlayCircle, PauseCircle } from "lucide-react";

import Button from "../../../../components/Button/Button";
import { showStatusToast } from "../../../../components/toastfy/toast";
import ARTable from "../../components/common/ARTable";
import { ConsoleHeader, StatTile, StatTileGrid } from "../../components/receivables/ConsoleUI";
import { Section, ErrorBanner, SkeletonRows } from "../../components/inbox/InboxUI";
import { Dialog } from "../../components/payments/PaymentUI";
import {
  ReminderTabs,
  ReminderTable,
  ReminderActionDialog,
  ReminderPill,
  REMINDER_PATHS,
  moneyText,
  useReminderRoles,
} from "../../components/reminders/ReminderUI";
import { formatDisplayDate } from "../../utils/format";
import { getErrorMessage } from "../../services/incomingEmailService";
import {
  ESCALATION_STATUS,
  REMINDER_STAGE,
  REMINDER_STATUS,
  getReminderSummary,
  ineligibleLabel,
  listEligibleInvoices,
  listEscalations,
  listReminders,
  runReminderJob,
} from "../../services/paymentReminderService";

const LIST_SIZE = 10;

/** One independent list: its failure does not hide the others. */
function useList(fetcher) {
  const [state, setState] = useState({ data: null, loading: true, error: null });
  const load = useCallback(async () => {
    setState((s) => ({ ...s, loading: true, error: null }));
    try {
      setState({ data: await fetcher(), loading: false, error: null });
    } catch (err) {
      setState({ data: null, loading: false, error: getErrorMessage(err, "This list could not be loaded.") });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    load();
  }, [load]);
  return { ...state, load };
}

export default function ReminderDashboard() {
  const roles = useReminderRoles();
  const summary = useList(() => getReminderSummary());
  const upcoming = useList(() => listReminders({ status: REMINDER_STATUS.PENDING, size: LIST_SIZE }));
  const failed = useList(() => listReminders({ status: REMINDER_STATUS.FAILED, size: LIST_SIZE }));
  const overdue = useList(() => listEligibleInvoices({ stage: REMINDER_STAGE.OVERDUE, size: LIST_SIZE }));
  const escalated = useList(() => listEscalations({ status: ESCALATION_STATUS.OPEN, size: LIST_SIZE }));
  const [action, setAction] = useState(null);
  const [running, setRunning] = useState(false);
  const [runResult, setRunResult] = useState(null);

  const refresh = () => [summary, upcoming, failed, overdue, escalated].forEach((l) => l.load());

  const runNow = async () => {
    if (running) return;
    setRunning(true);
    try {
      setRunResult(await runReminderJob());
      refresh();
    } catch (err) {
      showStatusToast(getErrorMessage(err, "The reminder run could not be completed."), "error");
    } finally {
      setRunning(false);
    }
  };

  const s = summary.data;
  const count = (v) => (summary.loading ? "…" : summary.error ? "—" : v);

  const overdueRows = (overdue.data?.content || []).map((i) => ({
    invoice: (
      <Link to={REMINDER_PATHS.invoice(i.invoiceId)} className="font-mono font-semibold text-indigo-700 hover:underline">
        {i.invoiceNumber}
      </Link>
    ),
    customer: i.customerName || "—",
    due: formatDisplayDate(i.dueDate),
    days: i.daysOverdue ?? "—",
    outstanding: moneyText(i.outstandingAmount, i.currency),
    eligibility: i.eligible ? <span className="text-xs font-semibold text-emerald-700">Eligible</span> : <span className="text-xs text-slate-600">{ineligibleLabel(i.ineligibleReason)}</span>,
  }));

  const escalationRows = (escalated.data?.content || []).map((e) => ({
    invoice: (
      <Link to={REMINDER_PATHS.invoice(e.invoiceId)} className="font-mono font-semibold text-indigo-700 hover:underline">
        {e.invoiceNumber}
      </Link>
    ),
    customer: e.customerName || "—",
    days: e.daysOverdue ?? "—",
    outstanding: moneyText(e.outstandingAmount, e.currency),
    assigned: e.assignedToName || "Unassigned",
    status: <ReminderPill value={e.status} />,
  }));

  return (
    <div className="space-y-5">
      <ConsoleHeader
        eyebrow="Accounts Receivable"
        tagline="Payment reminders"
        title="Payment Reminders"
        subtitle="Scheduled, sent and failed reminders, and invoices escalated to a Finance Manager. All figures come from the reminder service."
        actions={
          <>
            <Button variant="outline" size="small" onClick={refresh}>
              <RefreshCw className="h-4 w-4" /> Refresh
            </Button>
            {roles.canManage && (
              <Button variant="primary" size="small" onClick={runNow} loading={running} loadingText="Running...">
                <PlayCircle className="h-4 w-4" /> Run Reminder Job
              </Button>
            )}
          </>
        }
      />
      <ReminderTabs />

      <ErrorBanner message={summary.error} onRetry={summary.load} />
      {s && (
        <p className="flex items-center gap-1.5 text-xs text-slate-500">
          {s.automaticEnabled ? <PlayCircle className="h-3.5 w-3.5 text-emerald-600" /> : <PauseCircle className="h-3.5 w-3.5 text-amber-600" />}
          Automatic reminders are {s.automaticEnabled ? "on" : "off"} · as of {formatDisplayDate(s.asOfDate)} · {s.outstandingInvoices} outstanding invoices, {s.eligibleNow} eligible now, {s.suppressedByCommitment} paused by a payment commitment.
        </p>
      )}
      <StatTileGrid columns={4}>
        <StatTile label="Scheduled" value={count(s ? s.pendingDue + s.pendingUpcoming : 0)} hint={s ? `${s.pendingDue} due · ${s.pendingUpcoming} upcoming` : null} icon={CalendarClock} />
        <StatTile label="Sent (last 30 days)" value={count(s?.sentLast30Days)} hint="Accepted by the mail provider" icon={Send} iconClass="bg-emerald-50 text-emerald-700" />
        <StatTile label="Failed" value={count(s?.failed)} hint={s ? `${s.skipped} skipped · ${s.cancelled} cancelled` : null} icon={XCircle} variant="danger" iconClass="bg-rose-100 text-rose-700" />
        <StatTile label="Escalated" value={count(s ? s.escalationsOpen + s.escalationsAcknowledged : 0)} hint={s ? `${s.escalationsOpen} open · ${s.escalationsAcknowledged} acknowledged` : null} icon={ShieldAlert} variant="warning" iconClass="bg-amber-100 text-amber-700" />
      </StatTileGrid>

      <DashList title="Upcoming reminders" state={upcoming} link={REMINDER_PATHS.invoices}>
        <ReminderTable reminders={upcoming.data?.content} canAct={roles.canRemind} onAction={(r, kind) => setAction({ r, kind })} emptyMessage="No reminders are scheduled." />
      </DashList>
      <DashList title="Failed reminders" state={failed}>
        <ReminderTable reminders={failed.data?.content} canAct={roles.canRemind} onAction={(r, kind) => setAction({ r, kind })} emptyMessage="No failed reminders." />
      </DashList>
      <DashList title="Overdue invoices" state={overdue} link={`${REMINDER_PATHS.invoices}?stage=OVERDUE`}>
        <ARTable
          headers={["Invoice", "Customer", "Due date", "Days overdue", "Outstanding", "Reminder eligibility"]}
          columns={["invoice", "customer", "due", "days", "outstanding", "eligibility"]}
          rows={overdueRows}
          emptyMessage="No overdue invoices."
        />
      </DashList>
      <DashList title="Escalated invoices" state={escalated} link={REMINDER_PATHS.escalations}>
        <ARTable
          headers={["Invoice", "Customer", "Days overdue", "Outstanding", "Assigned to", "Status"]}
          columns={["invoice", "customer", "days", "outstanding", "assigned", "status"]}
          rows={escalationRows}
          emptyMessage="No open escalations."
        />
      </DashList>

      {action && (
        <ReminderActionDialog
          key={`${action.r.reminderId}-${action.kind}`}
          reminder={action.r}
          mode={action.kind}
          overridable
          onClose={() => setAction(null)}
          onDone={refresh}
        />
      )}
      <Dialog open={Boolean(runResult)} title="Reminder run completed" onClose={() => setRunResult(null)}>
        {runResult && (
          <ul className="grid grid-cols-2 gap-2 text-sm" aria-label="Run result">
            {[
              ["Scheduled", runResult.scheduled],
              ["Sent", runResult.sent],
              ["Failed", runResult.failed],
              ["Skipped", runResult.skipped],
              ["Escalated", runResult.escalated],
              ["Escalations resolved", runResult.escalationsResolved],
              ["Not claimed (in progress elsewhere)", runResult.notClaimed],
            ].map(([label, v]) => (
              <li key={label} className="flex justify-between rounded bg-slate-50 px-2 py-1">
                <span>{label}</span>
                <span className="font-semibold tabular-nums">{v}</span>
              </li>
            ))}
          </ul>
        )}
      </Dialog>
    </div>
  );
}

function DashList({ title, state, link, children }) {
  return (
    <Section
      title={title}
      right={
        <span className="flex items-center gap-2 text-xs text-slate-500">
          {state.data && `${state.data.totalElements} total`}
          {link && (
            <Link to={link} className="font-semibold text-blue-700 hover:underline">
              View all
            </Link>
          )}
        </span>
      }
    >
      {state.loading ? <SkeletonRows rows={2} /> : state.error ? <ErrorBanner message={state.error} onRetry={state.load} /> : children}
    </Section>
  );
}

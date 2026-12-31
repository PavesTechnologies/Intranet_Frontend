import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { AlertTriangle, CalendarPlus, RefreshCw, Send } from "lucide-react";

import Button from "../../../../components/Button/Button";
import Pagination from "../../../../components/Pagination/pagination";
import ARTable from "../../components/common/ARTable";
import { ConsoleHeader, RegisterCard } from "../../components/receivables/ConsoleUI";
import { ErrorBanner, StatusPill } from "../../components/inbox/InboxUI";
import { FilterSelect, PromiseStatusPill, useCustomerOptions } from "../../components/collections/PromiseUI";
import {
  ReminderTabs,
  ReminderPill,
  SendReminderDialog,
  ScheduleReminderDialog,
  RaiseEscalationDialog,
  REMINDER_PATHS,
  moneyText,
  useReminderRoles,
} from "../../components/reminders/ReminderUI";
import { formatDisplayDate, formatDisplayDateTime } from "../../utils/format";
import { getErrorMessage } from "../../services/incomingEmailService";
import { listEligibleInvoices, reminderLabel, REMINDER_STAGE, ineligibleLabel, ineligibleShortLabel } from "../../services/paymentReminderService";

const PAGE_SIZE = 20;
const HEADERS = ["Invoice", "Customer", "Invoice Amount", "Accounting Outstanding", "TDS Under Review", "Remindable", "Due Date", "Days Overdue", "Stage", "Commitment", "Eligibility", "Skip Reason", "Last Reminder", "Next Reminder", "Actions"];
const COLUMNS = ["invoice", "customer", "amount", "outstanding", "tdsReview", "remindable", "due", "days", "stage", "commitment", "eligibility", "skip", "last", "next", "actions"];

/** Outstanding sent invoices and their reminder position today (GET /eligible-invoices). */
export default function ReminderInvoices() {
  const roles = useReminderRoles();
  const navigate = useNavigate();
  const customers = useCustomerOptions();
  const [params, setParams] = useSearchParams();
  const customerId = params.get("customerId") || "";
  const stage = params.get("stage") || "";
  const eligibleOnly = params.get("eligibleOnly") === "true";
  const page = Math.max(0, Number(params.get("page")) || 0);
  const [state, setState] = useState({ data: null, loading: true, error: null });
  const [dialog, setDialog] = useState(null); // { kind, invoice }

  const setFilter = (patch) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries({ ...patch, page: patch.page ?? 0 })) {
      if (v === "" || v === false || v === 0 || v == null) next.delete(k);
      else next.set(k, String(v));
    }
    setParams(next, { replace: true });
  };

  const load = useCallback(async () => {
    setState((s) => ({ ...s, loading: true, error: null }));
    try {
      const data = await listEligibleInvoices({ customerId: customerId || null, stage: stage || null, eligibleOnly: eligibleOnly || null, page, size: PAGE_SIZE });
      setState({ data, loading: false, error: null });
    } catch (err) {
      setState({ data: null, loading: false, error: getErrorMessage(err, "The invoices could not be loaded.") });
    }
  }, [customerId, stage, eligibleOnly, page]);

  useEffect(() => {
    load();
  }, [load]);

  const totalPages = Math.max(1, state.data?.totalPages || 1);
  const rows = (state.data?.content || []).map((i) => ({
    invoice: (
      <Link to={REMINDER_PATHS.invoice(i.invoiceId)} onClick={(e) => e.stopPropagation()} className="font-mono font-semibold text-indigo-700 hover:underline">
        {i.invoiceNumber}
      </Link>
    ),
    customer: i.customerName || "—",
    amount: moneyText(i.invoiceAmount, i.currency),
    outstanding: <span className="font-semibold">{moneyText(i.outstandingAmount, i.currency)}</span>,
    tdsReview: i.tdsClaimUnderReview > 0 ? <span className="text-amber-700">{moneyText(i.tdsClaimUnderReview, i.currency)}</span> : <span className="text-slate-400">—</span>,
    remindable: i.remindableAmount != null ? moneyText(i.remindableAmount, i.currency) : <span className="text-slate-400">—</span>,
    due: formatDisplayDate(i.dueDate),
    days: i.daysOverdue ?? "—",
    stage: <ReminderPill value={i.stage} />,
    commitment: i.commitmentStatus ? <PromiseStatusPill value={i.commitmentStatus} /> : <span className="text-slate-400">—</span>,
    // Yes / No only — the reason (and any commitment date) is on the invoice's reminder details page.
    eligibility: <StatusPill value={i.eligible ? "YES" : "NO"} text={i.eligible ? "Yes" : "No"} tone={i.eligible ? "success" : "neutral"} />,
    skip: i.ineligibleReason ? (
      <span title={ineligibleLabel(i.ineligibleReason)} className={`text-xs ${i.ineligibleReason === "TDS_CLAIM_UNDER_REVIEW" ? "font-semibold text-amber-700" : "text-slate-600"}`}>
        {ineligibleShortLabel(i.ineligibleReason)}
      </span>
    ) : (
      <span className="text-slate-400">—</span>
    ),
    last: i.lastReminderAt ? formatDisplayDateTime(i.lastReminderAt) : "—",
    next: i.nextReminderDate ? formatDisplayDate(i.nextReminderDate) : "—",
    // Clicking the row opens the invoice's reminder details (eligibility reason, reminders, history).
    onRowClick: () => navigate(REMINDER_PATHS.invoice(i.invoiceId)),
    actions: (
      // Action icons open their own dialogs, not the details.
      <div className="flex items-center justify-center gap-1" onClick={(e) => e.stopPropagation()}>
        {roles.canRemind && (
          <>
            <Button variant="ghost" size="icon" title="Send reminder now" aria-label="Send Reminder" onClick={() => setDialog({ kind: "send", invoice: i })}>
              <Send className="h-4 w-4" />
            </Button>
            <Button variant="ghost" size="icon" title="Schedule a reminder" aria-label="Schedule" onClick={() => setDialog({ kind: "schedule", invoice: i })}>
              <CalendarPlus className="h-4 w-4" />
            </Button>
            {!i.escalationStatus && (
              <Button variant="ghost" size="icon" className="text-red-700" title="Escalate invoice" aria-label="Escalate" onClick={() => setDialog({ kind: "escalate", invoice: i })}>
                <AlertTriangle className="h-4 w-4" />
              </Button>
            )}
          </>
        )}
      </div>
    ),
  }));

  return (
    <div className="space-y-5">
      <ConsoleHeader
        eyebrow="Accounts Receivable"
        tagline="Payment reminders"
        title="Reminder Invoices"
        subtitle="Outstanding invoices with their reminder eligibility today. Reschedule, cancel or retry a reminder from the invoice's reminder history."
        actions={
          <Button variant="outline" size="small" onClick={load}>
            <RefreshCw className="h-4 w-4" /> Refresh
          </Button>
        }
      />
      <ReminderTabs />

      <RegisterCard
        title="Invoices"
        subtitle={state.data ? `${state.data.totalElements} invoice${state.data.totalElements === 1 ? "" : "s"}` : undefined}
        wideToolbar
        toolbar={
          <>
            <FilterSelect
              id="rem-customer"
              label="Customer"
              value={customerId}
              onChange={(v) => setFilter({ customerId: v })}
              options={[{ value: "", label: "All customers" }, ...customers.options.map((c) => ({ value: String(c.clientId), label: c.clientName }))]}
            />
            <FilterSelect
              id="rem-stage"
              label="Reminder stage"
              value={stage}
              onChange={(v) => setFilter({ stage: v })}
              options={[{ value: "", label: "All stages" }, ...Object.values(REMINDER_STAGE).map((s) => ({ value: s, label: reminderLabel(s) }))]}
            />
            <label className="flex items-center gap-1.5 whitespace-nowrap text-sm text-slate-700">
              <input type="checkbox" checked={eligibleOnly} onChange={(e) => setFilter({ eligibleOnly: e.target.checked })} /> Eligible only
            </label>
          </>
        }
        footer={
          <Pagination
            currentPage={page + 1}
            totalPages={totalPages}
            onPrevious={() => setFilter({ page: Math.max(0, page - 1) })}
            onNext={() => setFilter({ page: Math.min(totalPages - 1, page + 1) })}
          />
        }
      >
        <ErrorBanner message={state.error} onRetry={load} />
        {!state.error && <ARTable headers={HEADERS} columns={COLUMNS} rows={rows} loading={state.loading} emptyMessage="No outstanding invoices match these filters." />}
      </RegisterCard>

      <SendReminderDialog invoice={dialog?.invoice} open={dialog?.kind === "send"} onClose={() => setDialog(null)} onDone={load} />
      <ScheduleReminderDialog invoice={dialog?.invoice} open={dialog?.kind === "schedule"} onClose={() => setDialog(null)} onDone={load} />
      <RaiseEscalationDialog invoice={dialog?.invoice} open={dialog?.kind === "escalate"} onClose={() => setDialog(null)} onDone={load} />
    </div>
  );
}

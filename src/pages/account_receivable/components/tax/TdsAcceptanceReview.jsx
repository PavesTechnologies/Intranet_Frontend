import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { RefreshCw } from "lucide-react";

import Button from "../../../../components/Button/Button";
import ARTable from "../common/ARTable";
import { RegisterCard } from "../receivables/ConsoleUI";
import { ErrorBanner, SidePanel, SkeletonRows, StatusPill } from "../inbox/InboxUI";
import useInboxRoles from "../inbox/useInboxRoles";
import { Timeline } from "../payments/PaymentUI";
import { useReportQuery } from "../reporting/useReporting";
import { DetailList, DocumentList, TaxPill, TAX_PATHS } from "./TaxUI";
import { DeductionActions, TdsDecisionDialogs, TdsDualAmount, frozenRateText } from "./InvoiceTaxPanels";
import { formatCurrencyPrecise, formatExchangeRate, formatDisplayDate, formatDisplayDateTime } from "../../utils/format";
import { todayIso } from "../../services/receivablesReportingService";
import { getCustomerFollowUp, followUpEventLabel } from "../../services/customerFollowUpService";
import {
  listTdsDeductions,
  listTdsFollowUps,
  getInvoiceSettlement,
  hasTdsEvidence,
  tdsForms,
  taxLabel,
  isForeignCurrencyTds,
  tdsReportingCurrency,
  tdsInrAmount,
} from "../../services/taxComplianceService";

// Each currency in its own precision (display only).
const money = (v, c) => (v === null || v === undefined ? "—" : formatCurrencyPrecise(v, c || "INR"));
const OPEN = ["PENDING", "IN_PROGRESS"];
export const REVIEW_CATEGORY = "TDS_ACCEPTANCE_REVIEW";

/** Review status of a TDS claim from its review task (TdsFollowUpView) and the deduction — both backend values. */
export const reviewStatus = (task, deduction, today = todayIso()) => {
  if (task && OPEN.includes(task.status)) {
    if (task.escalatedAt) return { key: "ESCALATED", label: "Escalated", tone: "danger" };
    if (task.scheduledDate && task.scheduledDate < today) return { key: "OVERDUE", label: "Overdue", tone: "danger" };
    return { key: "PENDING_REVIEW", label: "Pending Review", tone: "warning" };
  }
  if (deduction?.status === "PENDING_ACCEPTANCE") {
    return hasTdsEvidence(deduction)
      ? { key: "PENDING_REVIEW", label: "Pending Review", tone: "warning" }
      : { key: "NO_EVIDENCE", label: "Awaiting evidence", tone: "neutral" };
  }
  if (deduction?.status === "ACTIVE" || deduction?.status === "REVERSED") return { key: "ACCEPTED", label: "Accepted", tone: "success" };
  if (deduction?.status === "REJECTED") return { key: "REJECTED", label: "Rejected / withdrawn", tone: "neutral" };
  if (task?.status === "CANCELLED") return { key: "WITHDRAWN", label: "Withdrawn", tone: "neutral" };
  if (task?.status === "COMPLETED") return { key: "CLOSED", label: "Review finished", tone: "neutral" };
  return { key: "UNKNOWN", label: "—", tone: "neutral" };
};

/** Joins review tasks (GET /tds/follow-ups) with deductions (GET /tds/deductions) by tdsDeductionId. */
export const joinReviewRows = (deductions = [], tasks = [], { includeDecided = false } = {}) => {
  const reviewTasks = tasks.filter((t) => t.category === REVIEW_CATEGORY);
  const taskByDeduction = new Map();
  for (const t of reviewTasks) {
    const prev = taskByDeduction.get(t.tdsDeductionId);
    // keep the open task, else the latest one
    if (!prev || (OPEN.includes(t.status) && !OPEN.includes(prev.status)) || (!OPEN.includes(prev.status) && String(t.createdAt) > String(prev.createdAt))) {
      taskByDeduction.set(t.tdsDeductionId, t);
    }
  }
  const rows = [];
  for (const d of deductions) {
    const task = taskByDeduction.get(d.tdsDeductionId) || null;
    if (d.status === "PENDING_ACCEPTANCE" || (includeDecided && task)) rows.push({ deduction: d, task });
  }
  return rows;
};

function ReviewPanel({ row, onClose, onDecide, onChanged, roles }) {
  const d = row?.deduction;
  const task = row?.task;
  const settlement = useReportQuery((opts) => (d?.invoiceId ? getInvoiceSettlement(d.invoiceId, opts) : Promise.resolve(null)), d?.invoiceId || "none");
  const history = useReportQuery((opts) => (task?.followUpId ? getCustomerFollowUp(task.followUpId, opts) : Promise.resolve(null)), task?.followUpId || "none");
  if (!d) return null;
  const status = reviewStatus(task, d);
  const forms = tdsForms(d);
  const s = settlement.data;
  const timeline = (history.data?.history || []).map((e) => ({
    title: followUpEventLabel(e.eventType),
    badge: e.eventType === "ESCALATED" ? <StatusPill value="ESCALATED" text="Escalated" tone="danger" /> : null,
    actor: e.actorName,
    at: e.occurredAt,
    note: e.note,
  }));
  return (
    <SidePanel
      open
      onClose={onClose}
      title={`TDS claim — ${d.invoiceNumber || ""}`}
      subtitle={`${d.clientName || ""} · ${d.sectionCode || ""} · FY ${d.financialYear || "—"} ${d.quarter || ""}`}
      badge={<StatusPill value={status.key} text={status.label} tone={status.tone} />}
      footer={
        <DeductionActions
          deduction={d}
          roles={roles}
          compact={false}
          onAccept={() => onDecide({ kind: "accept", deduction: d })}
          onReject={() => onDecide({ kind: "reject", deduction: d })}
          onReverse={null}
          onUploaded={onChanged}
        />
      }
    >
      <div className="space-y-5">
        {d.status === "PENDING_ACCEPTANCE" && !hasTdsEvidence(d) && (
          <p className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
            No evidence yet: the claim is not under review, the backend refuses acceptance, and payment reminders still include this amount. Upload the customer&apos;s
            evidence to start the Finance review.
          </p>
        )}
        <section>
          <h4 className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-500">Invoice settlement (backend)</h4>
          {settlement.loading && !s ? (
            <SkeletonRows rows={2} />
          ) : settlement.error ? (
            <ErrorBanner message={settlement.error} onRetry={settlement.reload} />
          ) : s ? (
            <DetailList
              items={[
                ["Invoice currency", s.currencyCode],
                ["Invoice total", money(s.invoiceTotal, s.currencyCode)],
                ["Bank amount received", money(s.bankReceived, s.currencyCode)],
                ["Accepted TDS", money(s.tdsSettled, s.currencyCode)],
                ["TDS awaiting acceptance", money(s.tdsPendingAcceptance, s.currencyCode)],
                ["Outstanding", money(s.outstanding, s.currencyCode)],
              ]}
            />
          ) : null}
        </section>
        <DetailList
          items={[
            ["Invoice", d.invoiceId ? <Link key="i" to={`/account-receivable/invoices/${d.invoiceId}`} className="text-blue-700 hover:underline">{d.invoiceNumber}</Link> : d.invoiceNumber],
            ...(isForeignCurrencyTds(d.currencyCode, d.reportingCurrency)
              ? [
                  [`TDS claimed (${tdsReportingCurrency(d)})`, money(tdsInrAmount(d), tdsReportingCurrency(d))],
                  [`TDS claimed (${d.currencyCode})`, money(d.deductedAmount, d.currencyCode)],
                  ["Frozen exchange rate", frozenRateText(d)],
                  ["Rate effective date", d.exchangeRateEffectiveDate ? formatDisplayDate(d.exchangeRateEffectiveDate) : "—"],
                ]
              : [["TDS claimed", money(d.deductedAmount, d.currencyCode)]]),
            ["TDS base", money(d.baseAmount, d.currencyCode)],
            ["Section", d.sectionCode],
            ["Customer TAN", d.customerTan],
            ["Deduction date", formatDisplayDate(d.deductionDate)],
            [`Certificate (${forms.certificate})`, d.certificateNumber || "—"],
            ["Evidence reference", d.supportingDocumentReference || "—"],
            ["Remarks", d.remarks],
            ["Submitted by", d.recordedBy ? `${d.recordedBy} · ${formatDisplayDateTime(d.recordedAt)}` : null],
            ["Review due", task?.scheduledDate ? formatDisplayDate(task.scheduledDate) : "—"],
            ["Assigned reviewer", task?.assignedToName || (task ? "Finance queue" : "—")],
            task?.escalatedAt ? ["Escalated", formatDisplayDateTime(task.escalatedAt)] : null,
            d.acceptedAt ? ["Accepted", `${d.acceptedBy || ""} · ${formatDisplayDateTime(d.acceptedAt)}${d.acceptanceNote ? ` — ${d.acceptanceNote}` : ""}`] : null,
            d.rejectedAt ? ["Rejected", `${d.rejectedBy || ""} · ${formatDisplayDateTime(d.rejectedAt)} — ${d.rejectionReason || ""}`] : null,
          ]}
        />
        <section>
          <h4 className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-500">Evidence document</h4>
          <DocumentList documents={d.supportingDocumentId ? [{ documentId: d.supportingDocumentId, fileName: d.supportingDocumentReference || "TDS evidence" }] : []} emptyMessage="No evidence document uploaded." />
        </section>
        <section>
          <h4 className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-500">Review task history</h4>
          {!task ? (
            <p className="text-sm text-slate-500">No review task: the backend raises one when an evidenced claim is recorded or evidence is uploaded.</p>
          ) : history.error ? (
            <ErrorBanner message={history.error} onRetry={history.reload} />
          ) : (
            <Timeline items={timeline} emptyMessage="No history recorded." />
          )}
        </section>
      </div>
    </SidePanel>
  );
}

/**
 * TDS Acceptance Review — customer TDS claims (PENDING_ACCEPTANCE) and their Finance review tasks. Accept / reject
 * are shown only to a Finance Manager who did not record the claim; the backend enforces both.
 */
export default function TdsAcceptanceReview({ clientId = "", onChanged }) {
  const roles = useInboxRoles();
  const [includeDecided, setIncludeDecided] = useState(false);
  const [selectedId, setSelectedId] = useState(null);
  const [deciding, setDeciding] = useState(null);
  const key = `${clientId}|${includeDecided}`;
  const deductions = useReportQuery((opts) => listTdsDeductions({ clientId, status: includeDecided ? undefined : "PENDING_ACCEPTANCE" }, opts), key);
  const tasks = useReportQuery((opts) => listTdsFollowUps({ clientId, includeClosed: includeDecided }, opts), key);
  const rows = useMemo(() => joinReviewRows(deductions.data || [], tasks.data || [], { includeDecided }), [deductions.data, tasks.data, includeDecided]);
  const selected = rows.find((r) => r.deduction.tdsDeductionId === selectedId) || null;
  const reload = () => {
    deductions.reload();
    tasks.reload();
    onChanged?.();
  };
  const loading = deductions.loading || tasks.loading;
  const error = deductions.error || tasks.error;

  return (
    <RegisterCard
      title="TDS Acceptance Review"
      subtitle="Customer TDS claims awaiting a Finance Manager's decision. A claim settles the invoice only once accepted; with evidence, it holds payment reminders for the claimed amount."
      wideToolbar
      toolbar={
        <>
          <label className="flex items-center gap-1.5 whitespace-nowrap text-sm text-slate-700">
            <input type="checkbox" checked={includeDecided} onChange={(e) => setIncludeDecided(e.target.checked)} /> Include decided claims
          </label>
          <Button variant="outline" size="small" onClick={reload} disabled={loading} aria-label="Refresh acceptance review">
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          </Button>
        </>
      }
    >
      {error ? (
        <ErrorBanner message={error} onRetry={reload} />
      ) : (
        <ARTable
          headers={["Invoice", "Customer", "Invoice Currency", "TDS Amount (INR)", "TDS Amount (Invoice Currency)", "Frozen Exchange Rate", "Rate Effective Date", "Section", "Customer TAN", "Deduction Date", "Evidence", "Submitted By", "Submitted", "Review Due", "Assigned Reviewer", "Review Status", "Actions"]}
          columns={["invoice", "client", "currency", "claimedInr", "claimed", "rate", "rateDate", "section", "tan", "date", "evidence", "by", "at", "due", "reviewer", "status", "actions"]}
          loading={loading}
          bare
          emptyMessage={includeDecided ? "No TDS claims have been reviewed for these filters." : "No customer TDS claim is awaiting acceptance."}
          rows={rows.map(({ deduction: d, task }) => {
            const st = reviewStatus(task, d);
            return {
              onRowClick: () => setSelectedId(d.tdsDeductionId),
              invoice: <span className="font-mono text-xs font-semibold">{d.invoiceNumber || "—"}</span>,
              client: d.clientName || "—",
              currency: d.currencyCode || "—",
              claimedInr: <span className="font-semibold tabular-nums">{money(tdsInrAmount(d), tdsReportingCurrency(d))}</span>,
              // INR invoice: the INR column already is the invoice amount.
              claimed: <span className="tabular-nums">{isForeignCurrencyTds(d.currencyCode, d.reportingCurrency) ? money(d.deductedAmount, d.currencyCode) : "—"}</span>,
              rate: <span className="tabular-nums">{isForeignCurrencyTds(d.currencyCode, d.reportingCurrency) ? formatExchangeRate(d.exchangeRate) : "—"}</span>,
              rateDate: d.exchangeRateEffectiveDate ? formatDisplayDate(d.exchangeRateEffectiveDate) : "—",
              section: <span className="font-mono">{d.sectionCode || "—"}</span>,
              tan: <span className="font-mono text-xs">{d.customerTan || "—"}</span>,
              date: formatDisplayDate(d.deductionDate),
              evidence: hasTdsEvidence(d) ? <StatusPill value="RECEIVED" text={d.supportingDocumentId ? "Document" : "Reference"} tone="success" /> : <StatusPill value="MISSING" text="Missing" tone="warning" />,
              by: d.recordedBy || "—",
              at: d.recordedAt ? formatDisplayDateTime(d.recordedAt) : "—",
              due: task?.scheduledDate ? formatDisplayDate(task.scheduledDate) : "—",
              status: <StatusPill value={st.key} text={st.label} tone={st.tone} />,
              reviewer: task ? task.assignedToName || "Finance queue" : "—",
              actions: (
                <span onClick={(e) => e.stopPropagation()}>
                  <DeductionActions
                    deduction={d}
                    roles={roles}
                    onAccept={() => setDeciding({ kind: "accept", deduction: d })}
                    onReject={() => setDeciding({ kind: "reject", deduction: d })}
                    onReverse={null}
                    onUploaded={reload}
                  />
                </span>
              ),
            };
          })}
        />
      )}
      <p className="mt-2 px-1 text-[11px] text-slate-500">
        Accept or reject: Finance Manager, never the user who recorded the claim. Statuses and the review deadline come from the backend; see also{" "}
        <Link to={TAX_PATHS.tdsReceivable} className="font-semibold text-blue-700 hover:underline">TDS Receivable</Link>.
      </p>
      {selected && <ReviewPanel row={selected} roles={roles} onClose={() => setSelectedId(null)} onDecide={setDeciding} onChanged={reload} />}
      <TdsDecisionDialogs
        deciding={deciding}
        onClose={() => setDeciding(null)}
        onDone={() => {
          setDeciding(null);
          reload();
        }}
      />
    </RegisterCard>
  );
}

/**
 * Finance review tasks (FollowUpCategory TDS_ACCEPTANCE_REVIEW) for the follow-up screen. Internal tasks: no customer
 * email action is offered here (the backend refuses one too). Escalation is the backend's (no frontend scheduler).
 */
export function TdsReviewTasks({ customerId = "" }) {
  const [includeClosed, setIncludeClosed] = useState(false);
  const [selectedId, setSelectedId] = useState(null);
  const key = `${customerId}|${includeClosed}`;
  const tasks = useReportQuery((opts) => listTdsFollowUps({ clientId: customerId, includeClosed }, opts), key);
  const deductions = useReportQuery((opts) => listTdsDeductions({ clientId: customerId }, opts), customerId || "all");
  const byId = useMemo(() => new Map((deductions.data || []).map((d) => [d.tdsDeductionId, d])), [deductions.data]);
  const rows = (tasks.data || []).filter((t) => t.category === REVIEW_CATEGORY);
  const selected = rows.find((t) => t.followUpId === selectedId) || null;
  const history = useReportQuery((opts) => (selectedId ? getCustomerFollowUp(selectedId, opts) : Promise.resolve(null)), selectedId || "none");
  const reload = () => {
    tasks.reload();
    deductions.reload();
  };
  return (
    <RegisterCard
      title="TDS Finance review tasks (internal)"
      subtitle="Raised by the backend for evidenced customer TDS claims; escalated once when overdue. Not customer communications — decide the claim in TDS Acceptance Review."
      wideToolbar
      toolbar={
        <label className="flex items-center gap-1.5 whitespace-nowrap text-sm text-slate-700">
          <input type="checkbox" checked={includeClosed} onChange={(e) => setIncludeClosed(e.target.checked)} /> Include closed tasks
        </label>
      }
    >
      {tasks.error ? (
        <ErrorBanner message={tasks.error} onRetry={reload} />
      ) : (
        <ARTable
          headers={["Invoice", "Customer", "TDS Amount", "Submitted By", "Assigned Reviewer", "Created", "Due Date", "Review Status", "Escalation"]}
          columns={["invoice", "client", "amount", "by", "reviewer", "created", "due", "status", "escalation"]}
          loading={tasks.loading}
          bare
          emptyMessage="No TDS review tasks."
          rows={rows.map((t) => {
            const d = byId.get(t.tdsDeductionId);
            const st = reviewStatus(t, d);
            return {
              onRowClick: () => setSelectedId(t.followUpId),
              invoice: <span className="font-mono text-xs font-semibold">{t.invoiceNumber || "—"}</span>,
              client: t.clientName || "—",
              amount: d ? <span className="tabular-nums"><TdsDualAmount deduction={d} /></span> : "—",
              by: d?.recordedBy || "—",
              reviewer: t.assignedToName || "Finance queue",
              created: t.createdAt ? formatDisplayDateTime(t.createdAt) : "—",
              due: t.scheduledDate ? formatDisplayDate(t.scheduledDate) : "—",
              status: <StatusPill value={st.key} text={st.label} tone={st.tone} />,
              escalation: t.escalatedAt ? <StatusPill value="ESCALATED" text={`Escalated ${formatDisplayDate(t.escalatedAt)}`} tone="danger" /> : <span className="text-slate-400">—</span>,
            };
          })}
        />
      )}
      {selected && (
        <SidePanel
          open
          onClose={() => setSelectedId(null)}
          title={`TDS review — ${selected.invoiceNumber || ""}`}
          subtitle={`${selected.clientName || ""} · ${taxLabel(selected.category)}`}
          badge={<TaxPill value={selected.category} />}
          footer={
            <Link to={`${TAX_PATHS.tdsReceivable}?view=review`} className="text-sm font-semibold text-blue-700 hover:underline">
              Open TDS Acceptance Review
            </Link>
          }
        >
          <div className="space-y-4">
            <p className="rounded-md border border-slate-200 bg-slate-100 px-3 py-2 text-xs text-slate-700" data-testid="internal-task-note">
              Internal Finance task — no customer email is sent from it. Accept or reject the claim instead.
            </p>
            <DetailList
              items={[
                ["Subject", selected.subject],
                ["Due date", formatDisplayDate(selected.scheduledDate)],
                ["Assigned reviewer", selected.assignedToName || "Finance queue"],
                ["Escalated", selected.escalatedAt ? formatDisplayDateTime(selected.escalatedAt) : "No"],
                ["Notes", selected.notes],
                ["Outcome", selected.outcome],
              ]}
            />
            <section>
              <h4 className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-500">History</h4>
              {history.error ? (
                <ErrorBanner message={history.error} onRetry={history.reload} />
              ) : (
                <Timeline
                  items={(history.data?.history || []).map((e) => ({
                    title: followUpEventLabel(e.eventType),
                    badge: e.eventType === "ESCALATED" ? <StatusPill value="ESCALATED" text="Escalated" tone="danger" /> : null,
                    actor: e.actorName,
                    at: e.occurredAt,
                    note: e.note,
                  }))}
                  emptyMessage={history.loading ? "Loading…" : "No history recorded."}
                />
              )}
            </section>
          </div>
        </SidePanel>
      )}
    </RegisterCard>
  );
}

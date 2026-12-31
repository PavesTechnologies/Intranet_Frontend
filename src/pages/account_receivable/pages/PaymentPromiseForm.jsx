import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { Plus, Trash2, Lock, Info } from "lucide-react";

import Button from "../../../components/Button/Button";
import { showStatusToast } from "../../../components/toastfy/toast";
import BackIconButton from "../components/common/BackIconButton";
import SearchableSelect from "../components/common/SearchableSelect";
import { ConsoleHeader, SectionCard } from "../components/receivables/ConsoleUI";
import { ErrorBanner, SkeletonRows } from "../components/inbox/InboxUI";
import { FieldError, Money, inputClass } from "../components/payments/PaymentUI";
import {
  AssigneeFields,
  FormLabel,
  PromiseStatusPill,
  PROMISE_PATHS,
  shortRef,
  useCollectionsRoles,
  useCustomerOptions,
} from "../components/collections/PromiseUI";
import { formatDisplayDate, formatDisplayDateTime } from "../utils/format";
import { getErrorMessage, listIncomingEmails } from "../services/incomingEmailService";
import { getEligibleInvoices, formatMoney, minorToInput, newIdempotencyKey } from "../services/paymentTrackingService";
import { todayIso } from "../services/receivablesReportingService";
import {
  buildAssignee,
  createPaymentPromise,
  getPaymentPromise,
  promiseLabel,
  toInstallmentRequests,
  updatePaymentPromise,
  validateAssignee,
  validateInstallmentRows,
  COMMUNICATION_CHANNELS,
  EDITABLE_PROMISE_STATUSES,
  MAX_INSTALLMENTS,
  NOTES_MAX,
  REFERENCE_MAX,
} from "../services/paymentPromiseService";

let rowSeq = 0;
const newRow = (over = {}) => ({ key: `row-${++rowSeq}`, promisedDate: "", amountText: "", locked: false, ...over });

/**
 * Create (/promise-to-pay/new) or edit (/promise-to-pay/:promiseId/edit) a
 * commitment schedule. Edit replaces the installment list: installments
 * dated before today are history and are carried over unchanged (locked);
 * the backend re-checks this and every other rule.
 */
export default function PaymentPromiseForm() {
  const { promiseId } = useParams();
  const isEdit = Boolean(promiseId);
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const roles = useCollectionsRoles();
  const customers = useCustomerOptions();
  const today = todayIso();
  const idempotencyKey = useRef(newIdempotencyKey());
  const submittingRef = useRef(false);

  const [existing, setExisting] = useState({ data: null, loading: isEdit, error: null });
  // Optional deep-link prefill: /promise-to-pay/new?customerId=…&invoiceId=…
  const [customerId, setCustomerId] = useState(isEdit ? "" : searchParams.get("customerId") || "");
  const [invoices, setInvoices] = useState({ rows: [], loading: false, error: null });
  const [invoiceId, setInvoiceId] = useState(isEdit ? "" : searchParams.get("invoiceId") || "");
  const [emails, setEmails] = useState({ rows: [], loading: false, error: null });
  const [form, setForm] = useState({ commitmentSource: "", incomingEmailId: "", communicationReference: "", notes: "" });
  const [rows, setRows] = useState([newRow()]);
  const [assignee, setAssignee] = useState({ mode: isEdit ? "keep" : "self", userIdText: "", name: "" });
  const [errors, setErrors] = useState({});
  const [submitError, setSubmitError] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [showValidation, setShowValidation] = useState(false);

  /* ---------------------------- edit: load ---------------------------- */
  useEffect(() => {
    if (!isEdit) return;
    let alive = true;
    getPaymentPromise(promiseId)
      .then((d) => {
        if (!alive) return;
        setExisting({ data: d, loading: false, error: null });
        setForm({
          commitmentSource: d.commitmentSource || "",
          incomingEmailId: d.incomingEmailId || "",
          communicationReference: d.communicationReference || "",
          notes: d.notes || "",
        });
        setRows(
          d.installments.map((i) =>
            newRow({
              promisedDate: i.promisedDate || "",
              amountText: i.promisedAmount === null ? "" : minorToInput(Math.round(i.promisedAmount * 100)),
              locked: Boolean(i.promisedDate && i.promisedDate < today),
              status: i.status,
              fulfilledAmount: i.fulfilledAmount,
              missed: i.missed,
            })
          )
        );
      })
      .catch((err) => alive && setExisting({ data: null, loading: false, error: getErrorMessage(err, "The commitment could not be loaded.") }));
    return () => {
      alive = false;
    };
    // today is stable for the life of the form
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isEdit, promiseId]);

  /* ----------------------- create: invoices/emails ----------------------- */
  useEffect(() => {
    if (isEdit || !customerId) {
      setInvoices({ rows: [], loading: false, error: null });
      return undefined;
    }
    let alive = true;
    setInvoices({ rows: [], loading: true, error: null });
    getEligibleInvoices(customerId)
      .then((list) => alive && setInvoices({ rows: list.filter((i) => (i.outstandingBalance ?? 0) > 0), loading: false, error: null }))
      .catch((err) => alive && setInvoices({ rows: [], loading: false, error: getErrorMessage(err, "Outstanding invoices could not be loaded.") }));
    return () => {
      alive = false;
    };
  }, [isEdit, customerId]);

  useEffect(() => {
    if (isEdit || !invoiceId) {
      setEmails({ rows: [], loading: false, error: null });
      return undefined;
    }
    let alive = true;
    setEmails({ rows: [], loading: true, error: null });
    listIncomingEmails({ invoiceId })
      .then((list) => alive && setEmails({ rows: list, loading: false, error: null }))
      .catch(() => alive && setEmails({ rows: [], loading: false, error: "Emails for this invoice could not be loaded." }));
    return () => {
      alive = false;
    };
  }, [isEdit, invoiceId]);

  const invoice = useMemo(() => invoices.rows.find((i) => String(i.invoiceId) === String(invoiceId)) || null, [invoices.rows, invoiceId]);
  const detail = existing.data;
  const currency = isEdit ? detail?.promise.currency : invoice?.currencyCode;
  // Ceiling: create → the invoice's outstanding balance now; edit → the outstanding captured at creation (backend rule).
  const ceiling = isEdit ? detail?.capturedOutstanding : invoice?.outstandingBalance;
  const editableStatus = !isEdit || (detail && detail.promise.state === "OPEN" && EDITABLE_PROMISE_STATUSES.includes(detail.promise.status));

  const check = validateInstallmentRows(rows, { ceiling, today });

  const validate = () => {
    const e = {};
    if (!isEdit) {
      if (!customerId) e.customerId = "Select a customer.";
      if (!invoiceId) e.invoiceId = "Select an outstanding invoice.";
      if (!form.commitmentSource) e.commitmentSource = "Select the commitment source.";
    }
    if (form.communicationReference.length > REFERENCE_MAX) e.communicationReference = `At most ${REFERENCE_MAX} characters.`;
    if (form.notes.length > NOTES_MAX) e.notes = `At most ${NOTES_MAX} characters.`;
    const a = validateAssignee(assignee);
    if (a.userId) e.assigneeUserId = a.userId;
    if (a.name) e.assigneeName = a.name;
    return e;
  };

  const submit = async () => {
    if (submittingRef.current) return;
    setShowValidation(true);
    const e = validate();
    setErrors(e);
    if (Object.keys(e).length || check.error || Object.keys(check.rowErrors).length) return;

    submittingRef.current = true;
    setSubmitting(true);
    setSubmitError(null);
    try {
      let result;
      if (isEdit) {
        const assign =
          assignee.mode === "keep"
            ? { assigneeUserId: null, assigneeName: null }
            : assignee.mode === "self"
              ? { assigneeUserId: roles.userId, assigneeName: roles.displayName }
              : buildAssignee(assignee);
        result = await updatePaymentPromise(promiseId, {
          installments: toInstallmentRequests(rows),
          commitmentSource: form.commitmentSource || null,
          communicationReference: form.communicationReference,
          notes: form.notes,
          ...assign,
        });
        showStatusToast("Payment commitment updated.", "success");
      } else {
        result = await createPaymentPromise({
          customerId,
          invoiceId,
          currency,
          installments: toInstallmentRequests(rows),
          commitmentSource: form.commitmentSource,
          incomingEmailId: form.incomingEmailId || null,
          communicationReference: form.communicationReference.trim() || null,
          notes: form.notes.trim() || null,
          ...buildAssignee(assignee),
          idempotencyKey: idempotencyKey.current,
        });
        showStatusToast("Payment commitment recorded.", "success");
      }
      navigate(PROMISE_PATHS.detail(result.promise.promiseId || promiseId), { replace: true });
    } catch (err) {
      const status = err?.response?.status;
      const msg = getErrorMessage(err, isEdit ? "The commitment could not be updated." : "The commitment could not be recorded.");
      setSubmitError(status === 409 ? `${msg} Open the existing schedule from the Promise-to-Pay list to update or cancel it.` : msg);
      // A rejected create may be corrected and resent: use a fresh key so it is not answered with a cached result.
      if (!isEdit && status && status < 500) idempotencyKey.current = newIdempotencyKey();
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  const setRow = (key, patch) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));

  /* ------------------------------ render ------------------------------ */

  const header = (
    <ConsoleHeader
      eyebrow="Promise-to-Pay"
      tagline={isEdit ? `Commitment ${shortRef(promiseId)}` : "New commitment"}
      title={isEdit ? "Edit Payment Commitment" : "Record Payment Commitment"}
      subtitle="A commitment records what the customer promised. It does not change the invoice balance, the ledger or aging."
      actions={<BackIconButton onClick={() => navigate(isEdit ? PROMISE_PATHS.detail(promiseId) : PROMISE_PATHS.list)} />}
    />
  );

  if (!roles.canManage) {
    return (
      <div className="space-y-5">
        {header}
        <ErrorBanner message="You do not have permission to record or change payment commitments." />
      </div>
    );
  }
  if (isEdit && existing.loading) {
    return (
      <div className="space-y-5">
        {header}
        <SkeletonRows rows={6} />
      </div>
    );
  }
  if (isEdit && existing.error) {
    return (
      <div className="space-y-5">
        {header}
        <ErrorBanner message={existing.error} />
      </div>
    );
  }
  if (isEdit && !editableStatus) {
    return (
      <div className="space-y-5">
        {header}
        <ErrorBanner
          message={`This commitment is ${promiseLabel(detail.promise.status)}${detail.promise.state !== "OPEN" ? ` (${promiseLabel(detail.promise.state)})` : ""} and can no longer be edited. Record a new commitment schedule instead.`}
        />
      </div>
    );
  }

  const fieldErr = (k) => (showValidation ? errors[k] : null);

  return (
    <div className="space-y-5">
      {header}

      <SectionCard title="Customer and Invoice">
        {isEdit ? (
          <dl className="grid gap-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <dt className="text-[11px] uppercase tracking-wide text-slate-400">Customer</dt>
              <dd className="text-slate-800">{detail.promise.customerName || "—"}</dd>
            </div>
            <div>
              <dt className="text-[11px] uppercase tracking-wide text-slate-400">Invoice</dt>
              <dd className="font-mono text-slate-800">{detail.promise.invoiceNumber || "—"}</dd>
            </div>
            <div>
              <dt className="text-[11px] uppercase tracking-wide text-slate-400">Captured outstanding</dt>
              <dd><Money amount={detail.capturedOutstanding} currency={currency} /></dd>
            </div>
            <div>
              <dt className="text-[11px] uppercase tracking-wide text-slate-400">Status</dt>
              <dd><PromiseStatusPill value={detail.promise.status} /></dd>
            </div>
          </dl>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            <div>
              <SearchableSelect
                label="Customer"
                requiredMark
                anchor
                placeholder={customers.loading ? "Loading customers…" : "Search customer"}
                disabled={customers.loading}
                options={customers.options.map((c) => ({ value: String(c.clientId), label: c.clientName }))}
                value={customerId}
                onChange={(e) => {
                  setCustomerId(e.target.value || "");
                  setInvoiceId("");
                  setForm((f) => ({ ...f, incomingEmailId: "" }));
                }}
              />
              {customers.error && <FieldError message={customers.error} />}
              {customers.partial && !customers.error && (
                <p className="mt-1 text-[11px] text-slate-500">Customers with outstanding receivables are listed.</p>
              )}
              <FieldError message={fieldErr("customerId")} />
            </div>
            <div>
              <FormLabel htmlFor="promise-invoice" required>
                Outstanding invoice
              </FormLabel>
              <select
                id="promise-invoice"
                value={invoiceId}
                disabled={!customerId || invoices.loading}
                onChange={(e) => {
                  setInvoiceId(e.target.value);
                  setForm((f) => ({ ...f, incomingEmailId: "" }));
                }}
                className={inputClass(Boolean(fieldErr("invoiceId")))}
              >
                <option value="">
                  {!customerId ? "Select a customer first" : invoices.loading ? "Loading invoices…" : invoices.rows.length ? "Select invoice" : "No outstanding invoices"}
                </option>
                {invoices.rows.map((i) => (
                  <option key={i.invoiceId} value={i.invoiceId}>
                    {i.invoiceNumber} · outstanding {formatMoney(i.outstandingBalance, i.currencyCode)}
                  </option>
                ))}
              </select>
              <FieldError message={invoices.error || fieldErr("invoiceId")} />
            </div>
            {invoice && (
              <dl className="grid gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm sm:grid-cols-2 md:col-span-2 lg:grid-cols-5">
                <div>
                  <dt className="text-[11px] uppercase tracking-wide text-slate-400">Invoice number</dt>
                  <dd className="font-mono text-slate-800">{invoice.invoiceNumber}</dd>
                </div>
                <div>
                  <dt className="text-[11px] uppercase tracking-wide text-slate-400">Invoice amount</dt>
                  <dd><Money amount={invoice.invoiceAmount} currency={invoice.currencyCode} /></dd>
                </div>
                <div>
                  <dt className="text-[11px] uppercase tracking-wide text-slate-400">Outstanding</dt>
                  <dd className="font-semibold"><Money amount={invoice.outstandingBalance} currency={invoice.currencyCode} /></dd>
                </div>
                <div>
                  <dt className="text-[11px] uppercase tracking-wide text-slate-400">Due date</dt>
                  <dd>{invoice.dueDate ? formatDisplayDate(invoice.dueDate) : "—"}</dd>
                </div>
                <div>
                  <dt className="text-[11px] uppercase tracking-wide text-slate-400">Currency</dt>
                  <dd className="font-semibold">{invoice.currencyCode || "—"}</dd>
                </div>
              </dl>
            )}
          </div>
        )}
      </SectionCard>

      <SectionCard title="Commitment Details">
        <div className="grid gap-4 md:grid-cols-2">
          <div>
            <FormLabel htmlFor="promise-source" required={!isEdit}>
              Commitment source
            </FormLabel>
            <select
              id="promise-source"
              value={form.commitmentSource}
              onChange={(e) => setForm((f) => ({ ...f, commitmentSource: e.target.value }))}
              className={inputClass(Boolean(fieldErr("commitmentSource")))}
            >
              <option value="">Select source</option>
              {COMMUNICATION_CHANNELS.map((c) => (
                <option key={c} value={c}>
                  {promiseLabel(c)}
                </option>
              ))}
            </select>
            <FieldError message={fieldErr("commitmentSource")} />
          </div>
          {!isEdit && (
            <div>
              <FormLabel htmlFor="promise-email" optional>
                Related incoming email
              </FormLabel>
              <select
                id="promise-email"
                value={form.incomingEmailId}
                disabled={!invoiceId || emails.loading}
                onChange={(e) => setForm((f) => ({ ...f, incomingEmailId: e.target.value }))}
                className={inputClass(false)}
              >
                <option value="">{!invoiceId ? "Select an invoice first" : emails.loading ? "Loading emails…" : emails.rows.length ? "None" : "No emails matched to this invoice"}</option>
                {emails.rows.map((m) => (
                  <option key={m.incomingEmailId} value={m.incomingEmailId}>
                    {formatDisplayDateTime(m.receivedAt)} · {m.subject || "(no subject)"}
                  </option>
                ))}
              </select>
              {emails.error && <p className="mt-1 text-[11px] text-slate-500">{emails.error}</p>}
            </div>
          )}
          <div className="md:col-span-2">
            <FormLabel htmlFor="promise-reference" optional>
              Communication reference
            </FormLabel>
            <input
              id="promise-reference"
              value={form.communicationReference}
              maxLength={REFERENCE_MAX}
              placeholder="e.g. call with AP team, meeting minutes ref."
              onChange={(e) => setForm((f) => ({ ...f, communicationReference: e.target.value }))}
              className={inputClass(Boolean(fieldErr("communicationReference")))}
            />
            <FieldError message={fieldErr("communicationReference")} />
          </div>
          <div className="md:col-span-2">
            <FormLabel htmlFor="promise-notes" optional>
              Customer commitment notes
            </FormLabel>
            <textarea
              id="promise-notes"
              rows={3}
              value={form.notes}
              maxLength={NOTES_MAX}
              onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
              className={inputClass(Boolean(fieldErr("notes")))}
            />
            <div className="text-right text-[11px] text-slate-400">
              {form.notes.length}/{NOTES_MAX}
            </div>
          </div>
        </div>
      </SectionCard>

      <SectionCard
        title="Installments"
        subtitle={`Promised payment dates and amounts${currency ? ` in ${currency}` : ""}. All installments use the invoice currency.`}
        right={
          <Button
            variant="outline"
            size="small"
            disabled={rows.length >= MAX_INSTALLMENTS}
            onClick={() => setRows((rs) => [...rs, newRow()])}
          >
            <Plus className="h-3.5 w-3.5" /> Add Installment
          </Button>
        }
      >
        {isEdit && rows.some((r) => r.locked) && (
          <p className="mb-3 flex items-start gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">
            <Lock className="mt-0.5 h-3 w-3 shrink-0" />
            Installments dated before today are part of the schedule's history (including missed dates) and cannot be changed or removed.
          </p>
        )}
        <div className="space-y-2">
          {rows.map((row, index) => {
            const rowErr = showValidation ? check.rowErrors[index] || {} : {};
            return (
              <div key={row.key} className={`grid items-start gap-3 rounded-lg border p-3 sm:grid-cols-[40px_1fr_1fr_auto] ${row.locked ? "border-slate-200 bg-slate-50" : "border-slate-200"}`}>
                <div className="pt-6 text-sm font-semibold text-slate-500">#{index + 1}</div>
                <div>
                  <FormLabel htmlFor={`${row.key}-date`} required>
                    Promised payment date
                  </FormLabel>
                  <input
                    id={`${row.key}-date`}
                    type="date"
                    min={row.locked ? undefined : today}
                    value={row.promisedDate}
                    disabled={row.locked}
                    onChange={(e) => setRow(row.key, { promisedDate: e.target.value })}
                    className={inputClass(Boolean(rowErr.date))}
                  />
                  <FieldError message={rowErr.date} />
                </div>
                <div>
                  <FormLabel htmlFor={`${row.key}-amount`} required>
                    Promised amount{currency ? ` (${currency})` : ""}
                  </FormLabel>
                  <input
                    id={`${row.key}-amount`}
                    inputMode="decimal"
                    value={row.amountText}
                    disabled={row.locked}
                    placeholder="0.00"
                    onChange={(e) => setRow(row.key, { amountText: e.target.value })}
                    className={inputClass(Boolean(rowErr.amount))}
                  />
                  <FieldError message={rowErr.amount} />
                  {row.locked && (
                    <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                      <PromiseStatusPill value={row.status} />
                      {row.missed && <span className="font-medium text-red-700">Missed</span>}
                    </div>
                  )}
                </div>
                <div className="pt-6">
                  {row.locked ? (
                    <span className="inline-flex h-8 w-8 items-center justify-center text-slate-400" title="Past installment — kept unchanged">
                      <Lock className="h-4 w-4" />
                    </span>
                  ) : (
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={`Remove installment ${index + 1}`}
                      disabled={rows.length <= 1}
                      onClick={() => setRows((rs) => rs.filter((r) => r.key !== row.key))}
                    >
                      <Trash2 className="h-4 w-4 text-red-600" />
                    </Button>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        <dl className="mt-4 grid gap-3 rounded-lg border border-slate-200 bg-white p-3 text-sm sm:grid-cols-3">
          <div>
            <dt className="text-[11px] uppercase tracking-wide text-slate-400">{isEdit ? "Captured outstanding" : "Invoice outstanding"}</dt>
            <dd className="font-semibold"><Money amount={ceiling} currency={currency} /></dd>
          </div>
          <div>
            <dt className="text-[11px] uppercase tracking-wide text-slate-400">Total scheduled</dt>
            <dd className="font-semibold"><Money amount={check.totalMinor / 100} currency={currency} /></dd>
          </div>
          <div>
            <dt className="text-[11px] uppercase tracking-wide text-slate-400">Unscheduled</dt>
            <dd className={`font-semibold ${check.unscheduledMinor !== null && check.unscheduledMinor < 0 ? "text-red-700" : ""}`}>
              {check.unscheduledMinor === null ? "—" : <Money amount={check.unscheduledMinor / 100} currency={currency} />}
            </dd>
          </div>
        </dl>
        {check.error && (showValidation || (check.unscheduledMinor !== null && check.unscheduledMinor < 0)) && (
          <p className="mt-2 text-xs text-red-600" role="alert">
            {check.error}
          </p>
        )}
      </SectionCard>

      <SectionCard title="Assignment">
        <AssigneeFields
          idPrefix="promise"
          value={assignee}
          onChange={setAssignee}
          errors={showValidation ? { userId: errors.assigneeUserId, name: errors.assigneeName } : {}}
          displayName={roles.displayName}
          allowKeep={isEdit}
          currentName={detail?.promise.assignedToName}
        />
      </SectionCard>

      {submitError && <ErrorBanner message={submitError} />}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="flex items-center gap-1.5 text-xs text-slate-500">
          <Info className="h-3.5 w-3.5" /> The backend validates the schedule again before saving.
        </p>
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => navigate(isEdit ? PROMISE_PATHS.detail(promiseId) : PROMISE_PATHS.list)} disabled={submitting}>
            Cancel
          </Button>
          <Button onClick={submit} loading={submitting} loadingText="Saving...">
            {isEdit ? "Save Changes" : "Record Commitment"}
          </Button>
        </div>
      </div>
    </div>
  );
}

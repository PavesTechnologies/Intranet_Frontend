import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";

import Button from "../../../components/Button/Button";
import { showStatusToast } from "../../../components/toastfy/toast";
import BackIconButton from "../components/common/BackIconButton";
import SearchableSelect from "../components/common/SearchableSelect";
import { ConsoleHeader, SectionCard } from "../components/receivables/ConsoleUI";
import { ErrorBanner, SkeletonRows } from "../components/inbox/InboxUI";
import { FieldError, inputClass } from "../components/payments/PaymentUI";
import {
  AssigneeFields,
  FollowUpPill,
  FormLabel,
  FOLLOW_UP_PATHS,
  shortRef,
  useCollectionsRoles,
  useCustomerOptions,
} from "../components/collections/PromiseUI";
import { formatDisplayDate } from "../utils/format";
import { getErrorMessage } from "../services/incomingEmailService";
import { getEligibleInvoices, formatMoney, newIdempotencyKey } from "../services/paymentTrackingService";
import { buildAssignee, listPaymentPromises, promiseLabel, validateAssignee, COMMUNICATION_CHANNELS } from "../services/paymentPromiseService";
import {
  createCustomerFollowUp,
  getCustomerFollowUp,
  isOpenFollowUp,
  updateCustomerFollowUp,
  followUpLabel,
  FOLLOW_UP_NOTES_MAX,
  SUBJECT_MAX,
} from "../services/customerFollowUpService";

/**
 * Create (/customer-follow-ups/new, optionally prefilled with ?customerId=&invoiceId=&paymentPromiseId=)
 * or edit / reschedule (/customer-follow-ups/:followUpId/edit) a follow-up. The customer and its links
 * are fixed once created (FollowUpUpdateRequest does not carry them).
 */
export default function CustomerFollowUpForm() {
  const { followUpId } = useParams();
  const isEdit = Boolean(followUpId);
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const roles = useCollectionsRoles();
  const customers = useCustomerOptions();
  const idempotencyKey = useRef(newIdempotencyKey());
  const submittingRef = useRef(false);

  const [existing, setExisting] = useState({ data: null, loading: isEdit, error: null });
  const [customerId, setCustomerId] = useState(isEdit ? "" : searchParams.get("customerId") || "");
  const [invoiceId, setInvoiceId] = useState(isEdit ? "" : searchParams.get("invoiceId") || "");
  const [paymentPromiseId, setPaymentPromiseId] = useState(isEdit ? "" : searchParams.get("paymentPromiseId") || "");
  const [links, setLinks] = useState({ invoices: [], promises: [], loading: false, error: null });
  const [form, setForm] = useState({ scheduledDate: "", communicationChannel: "", subject: "", notes: "" });
  const [assignee, setAssignee] = useState({ mode: isEdit ? "keep" : "self", userIdText: "", name: "" });
  const [errors, setErrors] = useState({});
  const [submitError, setSubmitError] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!isEdit) return undefined;
    let alive = true;
    getCustomerFollowUp(followUpId)
      .then((d) => {
        if (!alive) return;
        const f = d.followUp;
        setExisting({ data: d, loading: false, error: null });
        setForm({ scheduledDate: f.scheduledDate || "", communicationChannel: f.communicationChannel || "", subject: f.subject || "", notes: f.notes || "" });
      })
      .catch((err) => alive && setExisting({ data: null, loading: false, error: getErrorMessage(err, "The follow-up could not be loaded.") }));
    return () => {
      alive = false;
    };
  }, [isEdit, followUpId]);

  // Invoices and commitments that may be linked: only those of the selected customer.
  useEffect(() => {
    if (isEdit || !customerId) {
      setLinks({ invoices: [], promises: [], loading: false, error: null });
      return undefined;
    }
    let alive = true;
    setLinks({ invoices: [], promises: [], loading: true, error: null });
    Promise.allSettled([getEligibleInvoices(customerId), listPaymentPromises({ customerId, size: 200, sortBy: "createdAt", sortDirection: "DESC" })]).then(
      ([inv, pro]) => {
        if (!alive) return;
        setLinks({
          invoices: inv.status === "fulfilled" ? inv.value : [],
          promises: pro.status === "fulfilled" ? pro.value.content : [],
          loading: false,
          error: inv.status === "rejected" || pro.status === "rejected" ? "Some invoices or commitments of this customer could not be loaded." : null,
        });
      }
    );
    return () => {
      alive = false;
    };
  }, [isEdit, customerId]);

  // Invoice options: outstanding invoices, plus the invoices of the customer's commitments (which may be paid by now).
  const invoiceOptions = useMemo(() => {
    const map = new Map();
    links.invoices.forEach((i) =>
      map.set(String(i.invoiceId), `${i.invoiceNumber} · outstanding ${formatMoney(i.outstandingBalance, i.currencyCode)}${i.dueDate ? ` · due ${formatDisplayDate(i.dueDate)}` : ""}`)
    );
    links.promises.forEach((p) => {
      if (p.invoiceId && !map.has(String(p.invoiceId))) map.set(String(p.invoiceId), p.invoiceNumber || shortRef(p.invoiceId));
    });
    return [...map.entries()].map(([value, label]) => ({ value, label }));
  }, [links]);

  const promiseOptions = useMemo(
    () =>
      links.promises
        .filter((p) => !invoiceId || String(p.invoiceId) === String(invoiceId))
        .map((p) => ({
          value: String(p.promiseId),
          label: `${shortRef(p.promiseId)} · ${p.invoiceNumber || "—"} · ${formatMoney(p.promisedAmount, p.currency)} · ${promiseLabel(p.status)}`,
          invoiceId: p.invoiceId,
        })),
    [links.promises, invoiceId]
  );

  const validate = () => {
    const e = {};
    if (!isEdit && !customerId) e.customerId = "Select a customer.";
    if (!form.scheduledDate) e.scheduledDate = "The follow-up date is required.";
    if (!form.communicationChannel) e.communicationChannel = "Select a communication channel.";
    if (!form.subject.trim()) e.subject = "The subject is required.";
    else if (form.subject.trim().length > SUBJECT_MAX) e.subject = `At most ${SUBJECT_MAX} characters.`;
    if (form.notes.length > FOLLOW_UP_NOTES_MAX) e.notes = `At most ${FOLLOW_UP_NOTES_MAX} characters.`;
    const a = validateAssignee(assignee);
    if (a.userId) e.assigneeUserId = a.userId;
    if (a.name) e.assigneeName = a.name;
    return e;
  };

  const submit = async () => {
    if (submittingRef.current) return;
    const e = validate();
    setErrors(e);
    if (Object.keys(e).length) return;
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
        result = await updateCustomerFollowUp(followUpId, {
          scheduledDate: form.scheduledDate,
          communicationChannel: form.communicationChannel,
          subject: form.subject.trim(),
          notes: form.notes,
          ...assign,
        });
        showStatusToast("Follow-up updated.", "success");
      } else {
        result = await createCustomerFollowUp({
          customerId,
          invoiceId: invoiceId || null,
          paymentPromiseId: paymentPromiseId || null,
          scheduledDate: form.scheduledDate,
          communicationChannel: form.communicationChannel,
          subject: form.subject.trim(),
          notes: form.notes.trim() || null,
          ...buildAssignee(assignee),
          idempotencyKey: idempotencyKey.current,
        });
        showStatusToast("Follow-up created.", "success");
      }
      navigate(FOLLOW_UP_PATHS.detail(result.followUp.followUpId || followUpId), { replace: true });
    } catch (err) {
      setSubmitError(getErrorMessage(err, isEdit ? "The follow-up could not be updated." : "The follow-up could not be created."));
      const status = err?.response?.status;
      if (!isEdit && status && status < 500) idempotencyKey.current = newIdempotencyKey();
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  const header = (
    <ConsoleHeader
      eyebrow="Customer Follow-ups"
      tagline={isEdit ? `Follow-up ${shortRef(followUpId)}` : "New follow-up"}
      title={isEdit ? "Edit / Reschedule Follow-up" : "Schedule Customer Follow-up"}
      subtitle="A follow-up is a planned customer communication. No email or message is sent automatically."
      actions={<BackIconButton onClick={() => navigate(isEdit ? FOLLOW_UP_PATHS.detail(followUpId) : FOLLOW_UP_PATHS.list)} />}
    />
  );

  if (!roles.canManage) {
    return (
      <div className="space-y-5">
        {header}
        <ErrorBanner message="You do not have permission to schedule or change follow-ups." />
      </div>
    );
  }
  if (isEdit && existing.loading) {
    return (
      <div className="space-y-5">
        {header}
        <SkeletonRows rows={5} />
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
  const current = existing.data?.followUp;
  if (isEdit && !isOpenFollowUp(current?.status)) {
    return (
      <div className="space-y-5">
        {header}
        <ErrorBanner message={`This follow-up is ${followUpLabel(current?.status)} and can no longer be changed.`} />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {header}

      <SectionCard title="Customer and Links">
        {isEdit ? (
          <dl className="grid gap-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <dt className="text-[11px] uppercase tracking-wide text-slate-400">Customer</dt>
              <dd>{current.customerName || "—"}</dd>
            </div>
            <div>
              <dt className="text-[11px] uppercase tracking-wide text-slate-400">Invoice</dt>
              <dd className="font-mono">{current.invoiceNumber || "—"}</dd>
            </div>
            <div>
              <dt className="text-[11px] uppercase tracking-wide text-slate-400">Payment commitment</dt>
              <dd className="font-mono">{current.paymentPromiseId ? shortRef(current.paymentPromiseId) : "—"}</dd>
            </div>
            <div>
              <dt className="text-[11px] uppercase tracking-wide text-slate-400">Status</dt>
              <dd className="flex gap-1">
                <FollowUpPill value={current.status} />
                {current.due && <FollowUpPill value={current.due} />}
              </dd>
            </div>
          </dl>
        ) : (
          <div className="grid gap-4 md:grid-cols-3">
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
                  setPaymentPromiseId("");
                }}
              />
              {customers.error && <FieldError message={customers.error} />}
              <FieldError message={errors.customerId} />
            </div>
            <div>
              <FormLabel htmlFor="fu-invoice" optional>
                Related invoice
              </FormLabel>
              <select
                id="fu-invoice"
                value={invoiceId}
                disabled={!customerId || links.loading}
                onChange={(e) => {
                  setInvoiceId(e.target.value);
                  const p = links.promises.find((x) => String(x.promiseId) === String(paymentPromiseId));
                  if (p && String(p.invoiceId) !== e.target.value) setPaymentPromiseId("");
                }}
                className={inputClass(false)}
              >
                <option value="">{!customerId ? "Select a customer first" : links.loading ? "Loading…" : "None"}</option>
                {invoiceOptions.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
                {invoiceId && !links.loading && !invoiceOptions.some((o) => o.value === String(invoiceId)) && (
                  <option value={invoiceId}>Invoice {shortRef(invoiceId)}</option>
                )}
              </select>
            </div>
            <div>
              <FormLabel htmlFor="fu-promise" optional>
                Related payment commitment
              </FormLabel>
              <select
                id="fu-promise"
                value={paymentPromiseId}
                disabled={!customerId || links.loading}
                onChange={(e) => {
                  const v = e.target.value;
                  setPaymentPromiseId(v);
                  const p = promiseOptions.find((o) => o.value === v);
                  if (p && !invoiceId && p.invoiceId) setInvoiceId(String(p.invoiceId));
                }}
                className={inputClass(false)}
              >
                <option value="">{!customerId ? "Select a customer first" : links.loading ? "Loading…" : "None"}</option>
                {promiseOptions.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
                {paymentPromiseId && !links.loading && !promiseOptions.some((o) => o.value === String(paymentPromiseId)) && (
                  <option value={paymentPromiseId}>Commitment {shortRef(paymentPromiseId)}</option>
                )}
              </select>
            </div>
            {links.error && <p className="text-xs text-amber-700 md:col-span-3">{links.error}</p>}
          </div>
        )}
      </SectionCard>

      <SectionCard title="Follow-up Details">
        <div className="grid gap-4 md:grid-cols-2">
          <div>
            <FormLabel htmlFor="fu-date" required>
              Follow-up date
            </FormLabel>
            <input
              id="fu-date"
              type="date"
              value={form.scheduledDate}
              onChange={(e) => setForm((f) => ({ ...f, scheduledDate: e.target.value }))}
              className={inputClass(Boolean(errors.scheduledDate))}
            />
            {isEdit && current.scheduledDate && form.scheduledDate !== current.scheduledDate && (
              <p className="mt-1 text-[11px] text-slate-500">Rescheduled from {formatDisplayDate(current.scheduledDate)} — the previous date is kept in the history.</p>
            )}
            <FieldError message={errors.scheduledDate} />
          </div>
          <div>
            <FormLabel htmlFor="fu-channel" required>
              Communication channel
            </FormLabel>
            <select
              id="fu-channel"
              value={form.communicationChannel}
              onChange={(e) => setForm((f) => ({ ...f, communicationChannel: e.target.value }))}
              className={inputClass(Boolean(errors.communicationChannel))}
            >
              <option value="">Select channel</option>
              {COMMUNICATION_CHANNELS.map((c) => (
                <option key={c} value={c}>
                  {promiseLabel(c)}
                </option>
              ))}
            </select>
            <FieldError message={errors.communicationChannel} />
          </div>
          <div className="md:col-span-2">
            <FormLabel htmlFor="fu-subject" required>
              Subject
            </FormLabel>
            <input
              id="fu-subject"
              value={form.subject}
              maxLength={SUBJECT_MAX}
              onChange={(e) => setForm((f) => ({ ...f, subject: e.target.value }))}
              className={inputClass(Boolean(errors.subject))}
            />
            <FieldError message={errors.subject} />
          </div>
          <div className="md:col-span-2">
            <FormLabel htmlFor="fu-notes" optional>
              Follow-up notes
            </FormLabel>
            <textarea
              id="fu-notes"
              rows={4}
              value={form.notes}
              maxLength={FOLLOW_UP_NOTES_MAX}
              onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
              className={inputClass(Boolean(errors.notes))}
            />
            <div className="text-right text-[11px] text-slate-400">
              {form.notes.length}/{FOLLOW_UP_NOTES_MAX}
            </div>
          </div>
        </div>
      </SectionCard>

      <SectionCard title="Assignment">
        <AssigneeFields
          idPrefix="fu"
          value={assignee}
          onChange={setAssignee}
          errors={{ userId: errors.assigneeUserId, name: errors.assigneeName }}
          displayName={roles.displayName}
          allowKeep={isEdit}
          currentName={current?.assignedToName}
        />
      </SectionCard>

      {submitError && <ErrorBanner message={submitError} />}

      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={() => navigate(isEdit ? FOLLOW_UP_PATHS.detail(followUpId) : FOLLOW_UP_PATHS.list)} disabled={submitting}>
          Cancel
        </Button>
        <Button onClick={submit} loading={submitting} loadingText="Saving...">
          {isEdit ? "Save Changes" : "Create Follow-up"}
        </Button>
      </div>
    </div>
  );
}

import { useCallback, useEffect, useRef, useState } from "react";
import { Save, Settings2, Mail, ShieldAlert } from "lucide-react";

import Button from "../../../../components/Button/Button";
import { showStatusToast } from "../../../../components/toastfy/toast";
import { ConsoleHeader } from "../../components/receivables/ConsoleUI";
import { Section, ErrorBanner, SkeletonRows } from "../../components/inbox/InboxUI";
import { FieldError, inputClass } from "../../components/payments/PaymentUI";
import { ReminderTabs, useReminderRoles } from "../../components/reminders/ReminderUI";
import { formatDisplayDateTime } from "../../utils/format";
import { getErrorMessage } from "../../services/incomingEmailService";
import {
  POLICY_LIMITS,
  buildPolicyRequest,
  getReminderPolicy,
  policyToForm,
  updateReminderPolicy,
  validatePolicyForm,
} from "../../services/paymentReminderService";

const TEMPLATES = [
  { key: "upcoming", label: "Upcoming payment (before the due date)" },
  { key: "dueToday", label: "Payment due today" },
  { key: "overdue", label: "Overdue payment" },
];

/**
 * Reminder policy and templates (GET / PUT /policy). Everyone in Finance can
 * read it; only a Finance Manager can change it (PUT is @ManagerOnly).
 */
export default function ReminderPolicy() {
  const roles = useReminderRoles();
  const editable = roles.canManage;
  const [state, setState] = useState({ policy: null, loading: true, error: null });
  const [form, setForm] = useState(null);
  const [errors, setErrors] = useState({});
  const [saveError, setSaveError] = useState(null);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);

  const load = useCallback(async () => {
    setState((s) => ({ ...s, loading: true, error: null }));
    try {
      const policy = await getReminderPolicy();
      setState({ policy, loading: false, error: null });
      setForm(policyToForm(policy));
      setErrors({});
    } catch (err) {
      setState({ policy: null, loading: false, error: getErrorMessage(err, "The reminder policy could not be loaded.") });
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const set = (patch) => setForm((f) => ({ ...f, ...patch }));
  const setTpl = (key, patch) => setForm((f) => ({ ...f, [key]: { ...f[key], ...patch } }));

  const save = async () => {
    if (!editable || savingRef.current) return;
    const problems = validatePolicyForm(form, state.policy?.placeholders || []);
    setErrors(problems);
    if (Object.keys(problems).length) return;
    savingRef.current = true;
    setSaving(true);
    setSaveError(null);
    try {
      const policy = await updateReminderPolicy(buildPolicyRequest(form));
      setState({ policy, loading: false, error: null });
      setForm(policyToForm(policy));
      showStatusToast("Reminder policy saved.", "success");
    } catch (err) {
      setSaveError(getErrorMessage(err, "The reminder policy could not be saved."));
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const p = state.policy;
  const num = (key, label, hint) => {
    const [min, max] = POLICY_LIMITS[key];
    return (
      <label className="block">
        <span className="text-xs font-semibold text-slate-600">{label}</span>
        <input aria-label={label} type="number" min={min} max={max} disabled={!editable} className={inputClass(errors[key])} value={form[key]} onChange={(e) => set({ [key]: e.target.value })} />
        {hint && <span className="mt-0.5 block text-[11px] text-slate-500">{hint}</span>}
        <FieldError message={errors[key]} />
      </label>
    );
  };
  const toggle = (key, label) => (
    <label className="flex items-center gap-2 text-sm text-slate-700">
      <input type="checkbox" aria-label={label} disabled={!editable} checked={Boolean(form[key])} onChange={(e) => set({ [key]: e.target.checked })} /> {label}
    </label>
  );

  return (
    <div className="space-y-5">
      <ConsoleHeader
        eyebrow="Accounts Receivable"
        tagline="Payment reminders"
        title="Reminder Policy"
        subtitle={editable ? "Rules, frequency, escalation and email templates for payment reminders." : "Read-only — only a Finance Manager can change the reminder policy."}
        actions={
          editable && form ? (
            <Button variant="primary" onClick={save} loading={saving} loadingText="Saving...">
              <Save className="h-4 w-4" /> Save Policy
            </Button>
          ) : null
        }
      />
      <ReminderTabs />

      {state.loading && <SkeletonRows rows={6} />}
      <ErrorBanner message={state.error} onRetry={load} />

      {form && p && (
        <>
          <p className="text-xs text-slate-500">
            {p.saved ? `Last changed by ${p.updatedBy || "—"} on ${formatDisplayDateTime(p.updatedAt)}.` : "Built-in defaults apply — nothing has been saved yet, and automatic sending is off."}
          </p>
          {saveError && <ErrorBanner message={saveError} />}

          <Section title="Reminder rules" icon={Settings2}>
            <div className="grid gap-4 md:grid-cols-2">
              <div className="space-y-2 md:col-span-2">{toggle("automaticEnabled", "Send reminders automatically")}</div>
              <label className="block md:col-span-2">
                <span className="text-xs font-semibold text-slate-600">Reminder points (days relative to the due date)</span>
                <input aria-label="Reminder points" disabled={!editable} className={inputClass(errors.offsetsText)} value={form.offsetsText} onChange={(e) => set({ offsetsText: e.target.value })} />
                <span className="mt-0.5 block text-[11px] text-slate-500">Comma-separated. Negative = before the due date, 0 = on the due date, positive = days overdue (e.g. -7, 0, 3, 7, 15).</span>
                <FieldError message={errors.offsetsText} />
              </label>
              {num("minIntervalDays", "Minimum days between reminders")}
              {num("maxRemindersPerInvoice", "Maximum reminders per invoice")}
              {num("maxSendAttempts", "Maximum send attempts per reminder")}
              <div className="flex items-end">{toggle("pauseWhileCommitmentActive", "Pause reminders during an active payment commitment")}</div>
            </div>
          </Section>

          <Section title="Escalation" icon={ShieldAlert}>
            <div className="grid gap-4 md:grid-cols-2">
              <div className="md:col-span-2">{toggle("escalationEnabled", "Escalate long-overdue invoices automatically")}</div>
              {num("escalationDaysOverdue", "Escalate when overdue by (days)")}
              <div />
              <label className="block">
                <span className="text-xs font-semibold text-slate-600">Finance Manager user ID (optional)</span>
                <input aria-label="Escalation assignee user ID" inputMode="numeric" disabled={!editable} className={inputClass(errors.escalationAssigneeUserId)} value={form.escalationAssigneeUserId} onChange={(e) => set({ escalationAssigneeUserId: e.target.value })} />
                <FieldError message={errors.escalationAssigneeUserId} />
              </label>
              <label className="block">
                <span className="text-xs font-semibold text-slate-600">Finance Manager name</span>
                <input aria-label="Escalation assignee name" maxLength={POLICY_LIMITS.assigneeNameMax} disabled={!editable} className={inputClass(errors.escalationAssigneeName)} value={form.escalationAssigneeName} onChange={(e) => set({ escalationAssigneeName: e.target.value })} />
                <FieldError message={errors.escalationAssigneeName} />
              </label>
              <p className="text-[11px] text-slate-500 md:col-span-2">The user ID is not checked against the user directory. Leave it empty to leave new escalations unassigned.</p>
            </div>
          </Section>

          <Section title="Email templates" icon={Mail}>
            {p.placeholders.length > 0 && (
              <p className="mb-3 text-xs text-slate-600">
                Placeholders:{" "}
                {p.placeholders.map((ph) => (
                  <code key={ph} className="mr-1.5 rounded bg-slate-100 px-1 py-0.5 text-[11px]">{`{{${ph}}}`}</code>
                ))}
              </p>
            )}
            <div className="space-y-5">
              {TEMPLATES.map((t) => (
                <fieldset key={t.key} className="space-y-2">
                  <legend className="text-sm font-semibold text-slate-800">{t.label}</legend>
                  <input aria-label={`${t.label} subject`} disabled={!editable} maxLength={POLICY_LIMITS.subjectMax} className={inputClass(errors[`${t.key}.subject`])} value={form[t.key].subject} onChange={(e) => setTpl(t.key, { subject: e.target.value })} />
                  <FieldError message={errors[`${t.key}.subject`]} />
                  <textarea aria-label={`${t.label} message`} rows={8} disabled={!editable} maxLength={POLICY_LIMITS.bodyMax} className={inputClass(errors[`${t.key}.body`])} value={form[t.key].body} onChange={(e) => setTpl(t.key, { body: e.target.value })} />
                  <FieldError message={errors[`${t.key}.body`]} />
                </fieldset>
              ))}
            </div>
          </Section>
        </>
      )}
    </div>
  );
}

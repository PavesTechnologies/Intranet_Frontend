import React, { useEffect, useMemo, useState } from "react";
import { CheckCircle2, AlertTriangle } from "lucide-react";
import Button from "@/components/Button/Button";
import { showStatusToast } from "@/components/toastfy/toast";
import { recoveryApi } from "@/pages/expense-management/api/recoveryApi";
import {
  DEFAULT_MAX_INSTALLMENTS,
  INSTALLMENT_STATUS,
  PLAN_STATUS,
  buildSchedule,
  monthLabel,
  scheduleProblems,
  withBalances,
} from "./installmentSchedule";

const money = (v, cur) =>
  `${cur || "INR"} ${Number(v || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const num = (v) => Number(v || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fmtDate = (v) => (v ? new Date(v).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }) : "");

const selectClass =
  "h-10 w-full rounded-lg border border-gray-300 bg-white px-3 text-sm focus:border-[#0A0082] focus:outline-none focus:ring-2 focus:ring-[#0A0082]/15";

/**
 * Finance sets up installments: number of months and the first month. The balance is split evenly (the last month
 * takes the rounding difference) and every month can be edited; the table shows the balance left after each month,
 * and the plan can be confirmed only when the months add up exactly to the balance.
 */
export function InstallmentPlanForm({ advanceId, outstanding, currencyCode, payrollMonths = [], maxInstallments, onCreated }) {
  const max = maxInstallments || DEFAULT_MAX_INSTALLMENTS;
  const [count, setCount] = useState(Math.min(3, max));
  const [start, setStart] = useState(payrollMonths[0]?.value || "");
  const [rows, setRows] = useState([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!start && payrollMonths[0]?.value) setStart(payrollMonths[0].value);
  }, [payrollMonths, start]);

  // A new count or first month (or a new balance) starts again from an even split.
  useEffect(() => {
    setRows(start ? buildSchedule(outstanding, count, start) : []);
  }, [outstanding, count, start]);

  const { rows: shown, sum } = useMemo(() => withBalances(rows, outstanding), [rows, outstanding]);
  const problems = scheduleProblems(rows, outstanding, { max });
  const firstMonth = payrollMonths[0]?.value;

  const setAmount = (i, value) => setRows((prev) => prev.map((r, j) => (j === i ? { ...r, amount: value } : r)));

  const confirm = async () => {
    if (problems.length || saving) return;
    setSaving(true);
    try {
      const plan = await recoveryApi.createPlan(advanceId, rows.map((r) => ({ payrollMonth: r.payrollMonth, amount: Number(r.amount) })));
      showStatusToast(`Installment plan created: ${rows.length} months. The employee has been notified.`, "success");
      onCreated?.(plan);
    } catch (err) {
      showStatusToast(err.response?.data?.message || "Could not create the installment plan", "error");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4" data-installment-form>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label className="block text-sm">
          <span className="mb-1 block font-medium text-gray-700">Number of months</span>
          <select className={selectClass} value={count} onChange={(e) => setCount(Number(e.target.value))} aria-label="Number of months">
            {Array.from({ length: Math.max(1, max - 1) }, (_, i) => i + 2).map((n) => (
              <option key={n} value={n}>{n} months</option>
            ))}
          </select>
        </label>
        <label className="block text-sm">
          <span className="mb-1 block font-medium text-gray-700">Start from</span>
          <select className={selectClass} value={start} onChange={(e) => setStart(e.target.value)} aria-label="Start from">
            {payrollMonths.map((m) => (
              <option key={m.value} value={m.value}>{m.label}</option>
            ))}
          </select>
        </label>
        <p className="text-xs text-gray-500 sm:col-span-2">Up to {max} months. Amounts can be changed below.</p>
      </div>

      <div className="overflow-x-auto rounded-xl border border-gray-200">
        <table className="w-full table-fixed text-sm" data-installment-schedule>
          <colgroup>
            <col className="w-10" />
            <col />
            <col className="w-40" />
            <col className="w-32" />
            <col className="w-48" />
          </colgroup>
          <thead className="bg-gray-50 text-xs font-semibold uppercase tracking-wide text-gray-500">
            <tr>
              <th className="px-3 py-2 text-left">#</th>
              <th className="px-3 py-2 text-left">Payroll month</th>
              <th className="px-3 py-2 text-right">Deduction ({currencyCode || "INR"})</th>
              <th className="px-3 py-2 text-right">Balance after</th>
              <th className="px-3 py-2 text-left">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {shown.map((r, i) => (
              <tr key={r.payrollMonth}>
                <td className="px-3 py-2 text-gray-500">{i + 1}</td>
                <td className="px-3 py-2 font-medium text-gray-800">{monthLabel(r.payrollMonth)}</td>
                <td className="px-3 py-2 text-right">
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    aria-label={`Deduction for ${monthLabel(r.payrollMonth)}`}
                    className="h-9 w-full max-w-[9rem] rounded-md border border-gray-300 px-2 text-right text-sm tabular-nums focus:border-[#0A0082] focus:outline-none"
                    value={r.amount}
                    onChange={(e) => setAmount(i, e.target.value)}
                    onWheel={(e) => e.currentTarget.blur()}
                  />
                </td>
                <td className={`px-3 py-2 text-right tabular-nums ${Number(r.balanceAfter) < 0 ? "text-rose-600" : "text-gray-700"}`}>
                  {num(r.balanceAfter)}
                </td>
                <td className="px-3 py-2 text-xs text-gray-600">
                  {i === 0 && r.payrollMonth === firstMonth ? "Sent to Payroll on confirm" : "Scheduled"}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t border-gray-200 bg-gray-50 font-semibold">
              <td className="px-3 py-2" colSpan={2}>Total</td>
              <td className="px-3 py-2 text-right tabular-nums">{num(sum)}</td>
              <td className="px-3 py-2" />
              <td className="px-3 py-2 text-xs">
                {problems.length === 0 ? (
                  <span className="inline-flex items-center gap-1 text-emerald-700"><CheckCircle2 size={14} /> Matches the balance</span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-amber-700"><AlertTriangle size={14} /> Doesn't match yet</span>
                )}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>

      {problems.length > 0 && (
        <ul className="space-y-0.5 text-xs text-amber-800" role="alert">
          {problems.map((p) => <li key={p}>{p}</li>)}
        </ul>
      )}
      <p className="text-xs text-gray-500">
        Each month is sent to Payroll automatically when its payroll month opens. Finance records what Payroll actually
        deducted; a shortfall moves to the next month, and months not needed once the balance is cleared are cancelled.
      </p>
      <div className="flex justify-end">
        <Button type="button" variant="success" onClick={confirm} disabled={problems.length > 0 || saving} loading={saving}>
          Confirm plan &amp; notify employee
        </Button>
      </div>
    </div>
  );
}

/**
 * The plan as it runs: every month with its status, what was sent and what Payroll deducted. Finance can cancel an
 * active plan; the employee sees the same table read-only.
 */
export function InstallmentSchedule({ plan, onCancelled, canCancel = false }) {
  const [cancelling, setCancelling] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  if (!plan) return null;
  const cur = plan.currencyCode;
  const planStatus = PLAN_STATUS[plan.status] || { label: plan.status, tone: "bg-slate-100 text-slate-700" };
  const rows = plan.installments || [];

  const cancel = async () => {
    if (reason.trim().length < 5) {
      showStatusToast("Enter the reason for cancelling the plan (at least 5 characters).", "error");
      return;
    }
    setBusy(true);
    try {
      const updated = await recoveryApi.cancelPlan(plan.planId, reason.trim());
      showStatusToast("Installment plan cancelled. Months not yet sent to Payroll are cancelled.", "success");
      setCancelling(false);
      onCancelled?.(updated);
    } catch (err) {
      showStatusToast(err.response?.data?.message || "Could not cancel the plan", "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-3" data-installment-plan>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="font-semibold text-[#0a174e]">Salary deduction in {rows.length} month{rows.length === 1 ? "" : "s"}</span>
          <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${planStatus.tone}`}>{planStatus.label}</span>
        </div>
        <div className="flex flex-wrap gap-4 text-xs text-gray-600">
          <span>Plan total <strong className="text-gray-900">{money(plan.totalAmount, cur)}</strong></span>
          <span>Deducted <strong className="text-emerald-700">{money(plan.recoveredAmount, cur)}</strong></span>
          {plan.status === "ACTIVE" && <span>Still scheduled <strong className="text-gray-900">{money(plan.scheduledAmount, cur)}</strong></span>}
        </div>
      </div>

      <div className="overflow-x-auto rounded-xl border border-gray-200">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 text-xs font-semibold uppercase tracking-wide text-gray-500">
            <tr>
              <th className="px-3 py-2 text-left">#</th>
              <th className="px-3 py-2 text-left">Payroll month</th>
              <th className="px-3 py-2 text-right">Planned</th>
              <th className="px-3 py-2 text-right">Deducted</th>
              <th className="px-3 py-2 text-left">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {rows.map((r) => {
              const st = INSTALLMENT_STATUS[r.status] || { label: r.status, tone: "bg-slate-100 text-slate-700" };
              return (
                <tr key={r.installmentId || r.sequence} className="align-top">
                  <td className="px-3 py-2 text-gray-500">{r.sequence}</td>
                  <td className="px-3 py-2">
                    <p className="font-medium text-gray-800">{monthLabel(r.payrollMonth)}</p>
                    {r.payrollRequestId && <p className="font-mono text-[11px] text-gray-400">{r.payrollRequestId}</p>}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">
                    {num(r.plannedAmount)}
                    {Number(r.carriedInAmount) > 0 && (
                      <p className="text-[11px] text-amber-700">incl. {num(r.carriedInAmount)} carried in</p>
                    )}
                    {r.requestedAmount != null && Number(r.requestedAmount) !== Number(r.plannedAmount) && (
                      <p className="text-[11px] text-gray-500">sent {num(r.requestedAmount)}</p>
                    )}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">{r.actualAmount != null ? num(r.actualAmount) : "—"}</td>
                  <td className="px-3 py-2">
                    <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${st.tone}`}>{st.label}</span>
                    {r.settledAt && <p className="mt-0.5 text-[11px] text-gray-500">{fmtDate(r.settledAt)}</p>}
                    {r.note && <p className="mt-0.5 max-w-[16rem] text-[11px] text-gray-500">{r.note}</p>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {plan.status !== "ACTIVE" && plan.closeReason && (
        <p className="text-xs text-gray-500">{planStatus.label} {fmtDate(plan.closedAt)}: {plan.closeReason}</p>
      )}

      {canCancel && plan.status === "ACTIVE" && (
        cancelling ? (
          <div className="space-y-2 rounded-lg border border-rose-200 bg-rose-50/50 p-3">
            <textarea
              rows={2}
              maxLength={500}
              aria-label="Reason for cancelling the plan"
              placeholder="Reason for cancelling the plan"
              className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
            <p className="text-xs text-rose-800">
              Months not yet sent to Payroll are cancelled. A month already with Payroll stays open until its result is recorded.
            </p>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" size="small" onClick={() => setCancelling(false)} disabled={busy}>Back</Button>
              <Button type="button" variant="danger" size="small" onClick={cancel} loading={busy}>Cancel plan</Button>
            </div>
          </div>
        ) : (
          <div className="flex justify-end">
            <Button type="button" variant="outline" size="small" onClick={() => setCancelling(true)}>Cancel plan</Button>
          </div>
        )
      )}
    </div>
  );
}

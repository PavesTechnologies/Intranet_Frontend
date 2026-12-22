import React, { useCallback, useEffect, useMemo, useState } from "react";
import { CreditCard, Pencil, PieChart } from "lucide-react";
import Breadcrumb from "@/components/Breadcrumb/Breadcrumb";
import Button from "@/components/Button/Button";
import Modal from "@/components/Modal/modal";
import LoadingSpinner from "@/components/LoadingSpinner";
import FormInput from "@/components/forms/FormInput";
import { useAuth } from "@/contexts/AuthContext";
import { showStatusToast } from "@/components/toastfy/toast";
import { budgetAllocationApi, PART_COLORS, totalsByPart } from "@/pages/expense-management/api/budgetAllocationApi";
import { PartUsage, SplitBar, StatusPill } from "@/pages/expense-management/components/dashboard/BudgetAllocationCard";
import { networkLabel, useCardNetworks } from "@/pages/expense-management/api/corporateCardApi";
import { formatMoney } from "@/pages/expense-management/components/dashboard/dashboardTheme";

const errorMessage = (err, fallback) => err?.response?.data?.message || err?.response?.data?.detail || fallback;
const money = (v) => formatMoney(v, "INR");
const PART_FIELDS = [
  { key: "cardsPercent", bucket: "CARDS", label: "Company cards", hint: "Given out as the limits of the cost center's active cards." },
  { key: "liquidCashPercent", bucket: "LIQUID_CASH", label: "Liquid cash", hint: "Cash advances and employee-paid (reimbursed) expenses." },
  { key: "reservePercent", bucket: "RESERVE", label: "Reserve", hint: "Kept aside; nothing is charged to it." },
];

/**
 * Masters > Budget Allocation: divide each cost center budget into company cards, liquid cash and reserve, and hand
 * the cards share out as the credit limits of the cost center's active cards. Tracking only - spend is never blocked.
 */
export default function BudgetAllocationPage() {
  const { hasRole } = useAuth();
  const canManage = hasRole(["Admin", "Super_Admin", "Finance"]);
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [fiscalYear, setFiscalYear] = useState("");
  const [splitFor, setSplitFor] = useState(null);
  const [cardsFor, setCardsFor] = useState(null);
  useCardNetworks(); // network names for the card table

  const load = useCallback(async () => {
    try {
      setLoading(true);
      const data = await budgetAllocationApi.list();
      setRows(Array.isArray(data) ? data : []);
    } catch (err) {
      showStatusToast(errorMessage(err, "Could not load budget allocation."), "error");
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const years = useMemo(() => [...new Set(rows.map((r) => r.fiscalYear).filter(Boolean))], [rows]);
  const shown = useMemo(() => rows.filter((r) => !fiscalYear || r.fiscalYear === fiscalYear), [rows, fiscalYear]);
  const totals = useMemo(() => totalsByPart(shown), [shown]);
  const pool = shown.reduce((s, r) => s + (Number(r.pool) || 0), 0);

  const saved = (updated) => {
    setRows((prev) => prev.map((r) => (r.budgetId === updated.budgetId ? updated : r)));
    setSplitFor(null);
    setCardsFor(null);
  };

  return (
    <div className="space-y-4 p-4 sm:p-6">
      <Breadcrumb items={[{ label: "Expense Management", to: "/expense-management/dashboard" }, { label: "Masters" }, { label: "Budget Allocation" }]} />
      <div>
        <h1 className="flex items-center gap-2 text-xl font-semibold text-gray-900">
          <PieChart size={20} className="text-[#0A0082]" aria-hidden="true" /> Budget Allocation
        </h1>
        <p className="text-sm text-gray-500">
          Divide each cost center budget into company cards, liquid cash and reserve. The cards share is given out as the limits of
          the cost center's active cards. Nothing is blocked: a share turns amber at 80% used and red when it's over.
        </p>
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <label className="text-sm">
          <span className="mb-1 block text-xs font-medium text-gray-600">Fiscal year</span>
          <select value={fiscalYear} onChange={(e) => setFiscalYear(e.target.value)}
            className="rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-[#0A0082] focus:outline-none">
            <option value="">All fiscal years</option>
            {years.map((y) => <option key={y} value={y}>{y}</option>)}
          </select>
        </label>
      </div>

      {loading ? (
        <div className="flex justify-center py-12"><LoadingSpinner /></div>
      ) : shown.length === 0 ? (
        <p className="rounded-lg border border-dashed border-gray-300 p-8 text-center text-sm text-gray-500">
          No cost center budgets yet. Add one in Cost Center &amp; Budget Management.
        </p>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-4" data-totals>
            <div className="rounded-xl border border-gray-200 bg-white p-4">
              <p className="text-xs font-medium text-gray-500">Total budget</p>
              <p className="text-xl font-semibold tabular-nums">{money(pool)}</p>
            </div>
            {totals.map((t) => (
              <div key={t.key} className="rounded-xl border border-gray-200 bg-white p-4">
                <p className="flex items-center gap-1.5 text-xs font-medium text-gray-500">
                  <span className="h-2 w-2 rounded-full" style={{ background: PART_COLORS[t.key] }} aria-hidden="true" />
                  {t.label} · {pool > 0 ? Math.round((t.allocated / pool) * 100) : 0}%
                </p>
                <p className="text-xl font-semibold tabular-nums">{money(t.allocated)}</p>
                <p className="text-xs tabular-nums text-gray-500">{t.key === "RESERVE" ? "kept aside" : `${money(t.used)} used`}</p>
              </div>
            ))}
          </div>

          <div className="space-y-3">
            {shown.map((r) => (
              <section key={r.budgetId} className="rounded-xl border border-gray-200 bg-white p-4" data-budget={r.costCenterCode}>
                <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h2 className="text-base font-semibold text-gray-900">
                      {r.costCenterCode}{r.costCenterName ? ` · ${r.costCenterName}` : ""}
                    </h2>
                    <p className="text-xs text-gray-500">
                      {r.fiscalYear} · budget {money(r.pool)}
                      {r.defaultSplit ? " · company default split" : r.updatedBy ? ` · split set by ${r.updatedBy}` : ""}
                    </p>
                  </div>
                  {canManage && (
                    <div className="flex gap-2">
                      <Button variant="outline" size="sm" onClick={() => setSplitFor(r)}>
                        <Pencil size={14} className="mr-1" aria-hidden="true" /> Edit split
                      </Button>
                      <Button variant="primary" size="sm" onClick={() => setCardsFor(r)} disabled={(r.cards || []).length === 0}
                        title={(r.cards || []).length === 0 ? "This cost center has no active cards" : undefined}>
                        <CreditCard size={14} className="mr-1" aria-hidden="true" /> Allocate to cards
                      </Button>
                    </div>
                  )}
                </div>
                <SplitBar buckets={r.buckets} />
                <div className="mt-3 grid grid-cols-1 gap-4 md:grid-cols-3">
                  {r.buckets.map((b) => <PartUsage key={b.key} bucket={b} currency="INR" />)}
                </div>
                <CardTable row={r} />
              </section>
            ))}
          </div>
        </>
      )}

      {splitFor && <SplitModal row={splitFor} onClose={() => setSplitFor(null)} onSaved={saved} />}
      {cardsFor && <CardLimitsModal row={cardsFor} onClose={() => setCardsFor(null)} onSaved={saved} />}
    </div>
  );
}

/** The cost center's active cards: how its cards share is given out as limits, and how much of each is spent. */
function CardTable({ row }) {
  const cards = row.cards || [];
  const share = Number(row.buckets.find((b) => b.key === "CARDS")?.allocated) || 0;
  const given = cards.reduce((s, c) => s + (Number(c.creditLimit) || 0), 0);
  const spent = cards.reduce((s, c) => s + (Number(c.spent) || 0), 0);
  const notGiven = share - given;

  return (
    <div className="mt-4 border-t border-gray-100 pt-3" data-card-table>
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-sm font-semibold text-gray-800">Active cards of this cost center</p>
        <p className="text-xs tabular-nums text-gray-500">
          {money(given)} of the {money(share)} cards share given as limits ·{" "}
          <span className={notGiven < 0 ? "font-semibold text-red-600" : ""}>
            {notGiven >= 0 ? `${money(notGiven)} not yet given` : `${money(-notGiven)} over the share`}
          </span>
        </p>
      </div>
      {cards.length === 0 ? (
        <p className="rounded-lg bg-gray-50 px-3 py-2 text-xs text-gray-500">No active cards are charged to this cost center.</p>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-gray-200">
          <table className="min-w-full text-sm">
            <thead className="bg-gray-50 text-left text-xs font-semibold uppercase tracking-wide text-gray-500">
              <tr>
                <th className="px-3 py-2">Card</th>
                <th className="px-3 py-2">With</th>
                <th className="px-3 py-2 text-right">Limit</th>
                <th className="px-3 py-2 text-right">Spent</th>
                <th className="px-3 py-2 text-right">Remaining</th>
                <th className="px-3 py-2">Used</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {cards.map((c) => {
                const pct = Math.min(Number(c.usedPercent) || 0, 100);
                const bar = c.status === "OVER" ? "#d03b3b" : c.status === "WARN" ? "#fab219" : PART_COLORS.CARDS;
                return (
                  <tr key={c.cardId} data-card={c.nickname}>
                    <td className="px-3 py-2">
                      <p className="font-medium text-gray-800">{c.nickname || c.label}</p>
                      <p className="text-xs text-gray-500">
                        {[c.issuingBank, networkLabel(c.network), c.lastFour ? `•••• ${c.lastFour}` : null].filter(Boolean).join(" · ")}
                        {" · "}{c.cardType === "INDIVIDUAL" ? "Named" : "Pooled"}
                      </p>
                    </td>
                    <td className="px-3 py-2 text-xs text-gray-700">
                      {c.holderEmployeeId ? `${c.holderName || "Employee"} (${c.holderEmployeeId})` : "With Finance"}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">{c.creditLimit != null ? money(c.creditLimit) : "No limit"}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{money(c.spent)}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{c.remaining != null ? money(c.remaining) : "—"}</td>
                    <td className="px-3 py-2">
                      <div className="flex items-center gap-2">
                        <div className="h-1.5 w-20 overflow-hidden rounded-full bg-gray-100">
                          <div className="h-full rounded-full" style={{ width: `${pct}%`, background: bar }} />
                        </div>
                        <span className="w-12 text-right text-xs tabular-nums text-gray-600">
                          {c.usedPercent != null ? `${Number(c.usedPercent)}%` : "—"}
                        </span>
                        <StatusPill status={c.status} />
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot className="bg-gray-50 text-sm font-semibold">
              <tr>
                <td className="px-3 py-2" colSpan={2}>Total ({cards.length} card{cards.length === 1 ? "" : "s"})</td>
                <td className="px-3 py-2 text-right tabular-nums">{money(given)}</td>
                <td className="px-3 py-2 text-right tabular-nums">{money(spent)}</td>
                <td className="px-3 py-2 text-right tabular-nums">{money(Math.max(given - spent, 0))}</td>
                <td className="px-3 py-2 text-xs tabular-nums text-gray-600">{given > 0 ? `${Math.round((spent / given) * 1000) / 10}%` : "—"}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </div>
  );
}

function SplitModal({ row, onClose, onSaved }) {
  const pct = (key) => String(Number(row.buckets.find((b) => b.key === key)?.percent ?? 0));
  const [form, setForm] = useState({ cardsPercent: pct("CARDS"), liquidCashPercent: pct("LIQUID_CASH"), reservePercent: pct("RESERVE") });
  const [submitting, setSubmitting] = useState(false);
  const total = PART_FIELDS.reduce((s, f) => s + (Number(form[f.key]) || 0), 0);
  const valid = Math.abs(total - 100) < 0.001 && PART_FIELDS.every((f) => Number(form[f.key]) >= 0 && Number(form[f.key]) <= 100);

  const submit = async (ev) => {
    ev.preventDefault();
    if (!valid) return;
    try {
      setSubmitting(true);
      const updated = await budgetAllocationApi.update(row.budgetId, {
        cardsPercent: Number(form.cardsPercent), liquidCashPercent: Number(form.liquidCashPercent), reservePercent: Number(form.reservePercent),
      });
      showStatusToast("Budget split saved.", "success");
      onSaved(updated);
    } catch (err) {
      showStatusToast(errorMessage(err, "Could not save the split."), "error", 8000);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal isOpen onClose={onClose} title="Edit budget split" closeOnBackdrop={false} size="lg"
      subtitle={`${row.costCenterCode} · ${row.fiscalYear} · budget ${money(row.pool)}`}
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose} disabled={submitting}>Cancel</Button>
          <Button type="submit" form="budget-split-form" variant="primary" loading={submitting} disabled={!valid || submitting}>Save split</Button>
        </div>
      }>
      <form id="budget-split-form" onSubmit={submit} className="space-y-4 py-2">
        {PART_FIELDS.map((f) => (
          <div key={f.key} className="grid grid-cols-1 items-start gap-3 sm:grid-cols-[1fr_9rem_9rem]">
            <div>
              <p className="flex items-center gap-1.5 text-sm font-medium text-gray-800">
                <span className="h-2 w-2 rounded-full" style={{ background: PART_COLORS[f.bucket] }} aria-hidden="true" /> {f.label}
              </p>
              <p className="text-xs text-gray-500">{f.hint}</p>
            </div>
            <FormInput label={`${f.label} %`} labelClassName="sr-only" name={f.key} type="number" min="0" max="100" step="0.01"
              value={form[f.key]} onChange={(e) => setForm((p) => ({ ...p, [f.key]: e.target.value }))} disabled={submitting}
              onWheel={(e) => e.currentTarget.blur()} />
            <p className="pt-2 text-sm tabular-nums text-gray-700">{money(((Number(row.pool) || 0) * (Number(form[f.key]) || 0)) / 100)}</p>
          </div>
        ))}
        <p className={`text-sm font-medium ${valid ? "text-green-700" : "text-red-600"}`} data-total>
          Total {Number(total.toFixed(2))}% {valid ? "✓" : "— the split must add up to 100%"}
        </p>
      </form>
    </Modal>
  );
}

function CardLimitsModal({ row, onClose, onSaved }) {
  const share = Number(row.buckets.find((b) => b.key === "CARDS")?.allocated) || 0;
  const [limits, setLimits] = useState(() => Object.fromEntries(row.cards.map((c) => [c.cardId, c.creditLimit != null ? String(Number(c.creditLimit)) : ""])));
  const [submitting, setSubmitting] = useState(false);
  const total = Object.values(limits).reduce((s, v) => s + (Number(v) || 0), 0);
  const remaining = share - total;
  const valid = remaining >= 0 && Object.values(limits).every((v) => v === "" || Number(v) >= 0);
  const splitEvenly = () => {
    const each = Math.floor(share / row.cards.length);
    setLimits(Object.fromEntries(row.cards.map((c) => [c.cardId, String(each)])));
  };

  const submit = async (ev) => {
    ev.preventDefault();
    if (!valid) return;
    try {
      setSubmitting(true);
      const payload = row.cards.filter((c) => limits[c.cardId] !== "").map((c) => ({ cardId: c.cardId, creditLimit: Number(limits[c.cardId]) }));
      const updated = await budgetAllocationApi.allocateCardLimits(row.budgetId, payload);
      showStatusToast("Card limits saved.", "success");
      onSaved(updated);
    } catch (err) {
      showStatusToast(errorMessage(err, "Could not save the card limits."), "error", 8000);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal isOpen onClose={onClose} title="Allocate the cards share" closeOnBackdrop={false} size="lg"
      subtitle={`${row.costCenterCode} · cards share ${money(share)} — given out as the limits of its active cards`}
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose} disabled={submitting}>Cancel</Button>
          <Button type="submit" form="card-limits-form" variant="primary" loading={submitting} disabled={!valid || submitting}>Save limits</Button>
        </div>
      }>
      <form id="card-limits-form" onSubmit={submit} className="space-y-3 py-2">
        <div className="flex justify-end">
          <button type="button" onClick={splitEvenly} className="text-xs font-semibold text-[#0A0082] hover:underline">Split evenly</button>
        </div>
        {row.cards.map((c) => (
          <div key={c.cardId} className="grid grid-cols-1 items-center gap-3 sm:grid-cols-[1fr_11rem]">
            <div className="min-w-0">
              <p className="truncate text-sm font-medium text-gray-800">{c.nickname || c.label}</p>
              <p className="text-xs text-gray-500">{c.cardType === "INDIVIDUAL" ? "Named card" : "Pooled card"} · {money(c.spent)} spent</p>
            </div>
            <FormInput label={`Limit for ${c.nickname || c.label}`} labelClassName="sr-only" name={`limit-${c.cardId}`} type="number" min="0" step="1"
              value={limits[c.cardId]} onChange={(e) => setLimits((p) => ({ ...p, [c.cardId]: e.target.value }))} disabled={submitting}
              placeholder="Limit" onWheel={(e) => e.currentTarget.blur()} />
          </div>
        ))}
        <div className={`rounded-lg px-3 py-2 text-sm tabular-nums ${remaining >= 0 ? "bg-gray-50 text-gray-700" : "bg-red-50 text-red-700"}`} data-remaining>
          Given to cards {money(total)} of {money(share)} ·{" "}
          {remaining >= 0 ? `${money(remaining)} left` : `${money(-remaining)} over the cards share`}
        </div>
      </form>
    </Modal>
  );
}

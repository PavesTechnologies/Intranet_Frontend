import React, { useCallback, useEffect, useMemo, useState } from "react";
import { CreditCard, Pencil, PieChart, Plus, Trash2, Wallet } from "lucide-react";
import Breadcrumb from "@/components/Breadcrumb/Breadcrumb";
import Button from "@/components/Button/Button";
import Modal from "@/components/Modal/modal";
import LoadingSpinner from "@/components/LoadingSpinner";
import FormInput from "@/components/forms/FormInput";
import { useAuth } from "@/contexts/AuthContext";
import { showStatusToast } from "@/components/toastfy/toast";
import {
  budgetAllocationApi, cardBudgetApi, CARD_BUDGET_STATUS, fiscalYearOf, PART_COLORS, totalsByPart,
} from "@/pages/expense-management/api/budgetAllocationApi";
import { lookupService } from "@/pages/expense-management/api/expenseReportsApi";
import { PartUsage, SplitBar } from "@/pages/expense-management/components/dashboard/BudgetAllocationCard";
import { formatMoney } from "@/pages/expense-management/components/dashboard/dashboardTheme";

const errorMessage = (err, fallback) => err?.response?.data?.message || err?.response?.data?.detail || fallback;
const money = (v) => formatMoney(v, "INR");
const PART_FIELDS = [
  { key: "liquidCashPercent", bucket: "LIQUID_CASH", label: "Liquid cash", hint: "Cash advances and direct (employee-paid) expenses." },
  { key: "reservePercent", bucket: "RESERVE", label: "Reserve", hint: "Kept aside; nothing is charged to it." },
];
const TABS = [
  { key: "cash", label: "Cash advances & expenses", icon: Wallet },
  { key: "cards", label: "Corporate cards", icon: CreditCard },
];

/**
 * Masters > Budget Allocation, two separate budgets:
 *  - Cash advances & expenses: each cost center budget split into liquid cash (advances + direct expenses) and reserve.
 *  - Corporate cards: a separate card budget per cost center and year; card limits and card spend are tracked only here.
 * Tracking only - nothing is blocked.
 */
export default function BudgetAllocationPage() {
  const [tab, setTab] = useState("cash");
  return (
    <div className="space-y-4 p-4 sm:p-6">
      <Breadcrumb items={[{ label: "Expense Management", to: "/expense-management/dashboard" }, { label: "Masters" }, { label: "Budget Allocation" }]} />
      <div>
        <h1 className="flex items-center gap-2 text-xl font-semibold text-gray-900">
          <PieChart size={20} className="text-[#0A0082]" aria-hidden="true" /> Budget Allocation
        </h1>
        <p className="text-sm text-gray-500">
          Two separate budgets: the cost center budget covers cash advances and direct expenses; corporate cards have their own card budget.
        </p>
      </div>

      <div role="tablist" aria-label="Budget" className="inline-flex rounded-lg border border-gray-200 bg-gray-50 p-1">
        {TABS.map(({ key, label, icon: Icon }) => (
          <button key={key} type="button" role="tab" aria-selected={tab === key} onClick={() => setTab(key)}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
              tab === key ? "bg-white text-[#0A0082] shadow-sm" : "text-gray-600 hover:text-gray-900"}`}>
            <Icon size={15} aria-hidden="true" /> {label}
          </button>
        ))}
      </div>

      {tab === "cash" ? <CashBudgets /> : <CardBudgets />}
    </div>
  );
}

// ------------------------------------------------------------------ cash advances & direct expenses

function CashBudgets() {
  const { hasRole } = useAuth();
  const canManage = hasRole(["Admin", "Super_Admin", "Finance"]);
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [fiscalYear, setFiscalYear] = useState("");
  const [splitFor, setSplitFor] = useState(null);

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
  const buckets = (r) => (r.buckets || []).filter((b) => b.key !== "CARDS");

  const saved = (updated) => {
    setRows((prev) => prev.map((r) => (r.budgetId === updated.budgetId ? updated : r)));
    setSplitFor(null);
  };

  return (
    <section className="space-y-4" aria-label="Cash advances and expenses budget">
      <p className="text-sm text-gray-500">
        Each cost center budget is split into liquid cash (cash advances and direct expenses) and reserve. Card spend is not
        charged here. A share turns amber at 80% used and red when it's over.
      </p>
      <YearSelect value={fiscalYear} onChange={setFiscalYear} years={years} allLabel="All fiscal years" />

      {loading ? (
        <div className="flex justify-center py-12"><LoadingSpinner /></div>
      ) : shown.length === 0 ? (
        <p className="rounded-lg border border-dashed border-gray-300 p-8 text-center text-sm text-gray-500">
          No cost center budgets yet. Add one in Cost Center &amp; Budget Management.
        </p>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3" data-totals>
            <Tile label="Total budget" value={money(pool)} />
            {totals.map((t) => (
              <Tile key={t.key} dot={PART_COLORS[t.key]} value={money(t.allocated)}
                label={`${t.label} · ${pool > 0 ? Math.round((t.allocated / pool) * 100) : 0}%`}
                sub={t.key === "RESERVE" ? "kept aside" : `${money(t.used)} used`} />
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
                    <Button variant="outline" size="sm" onClick={() => setSplitFor(r)}>
                      <Pencil size={14} className="mr-1" aria-hidden="true" /> Edit split
                    </Button>
                  )}
                </div>
                <SplitBar buckets={buckets(r)} />
                <div className="mt-3 grid grid-cols-1 gap-4 md:grid-cols-2">
                  {buckets(r).map((b) => <PartUsage key={b.key} bucket={b} currency="INR" />)}
                </div>
              </section>
            ))}
          </div>
        </>
      )}

      {splitFor && <SplitModal row={splitFor} onClose={() => setSplitFor(null)} onSaved={saved} />}
    </section>
  );
}

function SplitModal({ row, onClose, onSaved }) {
  const pct = (key) => Number(row.buckets.find((b) => b.key === key)?.percent ?? 0);
  // A legacy cards share now counts as liquid cash.
  const [form, setForm] = useState({ liquidCashPercent: String(pct("LIQUID_CASH") + pct("CARDS")), reservePercent: String(pct("RESERVE")) });
  const [submitting, setSubmitting] = useState(false);
  const total = PART_FIELDS.reduce((s, f) => s + (Number(form[f.key]) || 0), 0);
  const valid = Math.abs(total - 100) < 0.001 && PART_FIELDS.every((f) => Number(form[f.key]) >= 0 && Number(form[f.key]) <= 100);

  const submit = async (ev) => {
    ev.preventDefault();
    if (!valid) return;
    try {
      setSubmitting(true);
      const updated = await budgetAllocationApi.update(row.budgetId, {
        liquidCashPercent: Number(form.liquidCashPercent), reservePercent: Number(form.reservePercent),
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
        <p className="text-xs text-gray-500">Company cards are budgeted separately, on the Corporate cards tab.</p>
      </form>
    </Modal>
  );
}

// ------------------------------------------------------------------ corporate cards (separate budget)

function CardBudgets() {
  const { hasRole } = useAuth();
  const canManage = hasRole(["Admin", "Super_Admin"]);
  const current = fiscalYearOf();
  const [fiscalYear, setFiscalYear] = useState(current);
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(null); // {} for new, a row to edit or to set a budget on
  const [deleting, setDeleting] = useState(null);

  const load = useCallback(async () => {
    try {
      setLoading(true);
      const data = await cardBudgetApi.list(fiscalYear);
      setRows(Array.isArray(data) ? data : []);
    } catch (err) {
      showStatusToast(errorMessage(err, "Could not load card budgets."), "error");
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, [fiscalYear]);
  useEffect(() => {
    load();
  }, [load]);

  const start = Number(current.slice(0, 4));
  const years = [start - 1, start, start + 1].filter((y) => y >= 2026).map((y) => `${y}-${y + 1}`);
  const sum = (k) => rows.reduce((s, r) => s + (Number(r[k]) || 0), 0);
  const budgeted = rows.filter((r) => r.budgetId);
  const total = budgeted.reduce((s, r) => s + (Number(r.amount) || 0), 0);

  return (
    <section className="space-y-4" aria-label="Corporate card budget">
      <p className="text-sm text-gray-500">
        A separate budget for company cards, per cost center. <b>Spent</b> is what was charged on the cards;{" "}
        <b>Limits still open</b> is the unspent part of the limits on cards that are out. Assigning a card over the budget is
        allowed but flagged.
      </p>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <YearSelect value={fiscalYear} onChange={setFiscalYear} years={years} />
        {canManage && (
          <Button variant="primary" size="sm" onClick={() => setEditing({})}>
            <Plus size={14} className="mr-1" aria-hidden="true" /> Add card budget
          </Button>
        )}
      </div>

      {loading ? (
        <div className="flex justify-center py-12"><LoadingSpinner /></div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-5" data-card-totals>
            <Tile label="Card budget" value={money(total)} sub={`${budgeted.length} cost center${budgeted.length === 1 ? "" : "s"}`} />
            <Tile label="Spent on cards" value={money(sum("spent"))} />
            <Tile label="Limits still open" value={money(sum("committedUnspent"))} sub={`${sum("activeCards")} card${sum("activeCards") === 1 ? "" : "s"} out`} />
            <Tile label="Available" value={money(total - budgeted.reduce((s, r) => s + (Number(r.spent) || 0) + (Number(r.committedUnspent) || 0), 0))} />
            <Tile label="Without a card budget" value={String(rows.length - budgeted.length)} sub="cost centers with card activity" />
          </div>

          {rows.length === 0 ? (
            <p className="rounded-lg border border-dashed border-gray-300 p-8 text-center text-sm text-gray-500">
              No card budgets for {fiscalYear} and no card activity yet.{canManage ? " Use Add card budget to set one." : ""}
            </p>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-gray-200 bg-white">
              <table className="min-w-full text-sm">
                <thead className="bg-gray-50 text-left text-xs font-semibold uppercase tracking-wide text-gray-500">
                  <tr>
                    <th className="px-3 py-2">Cost center</th>
                    <th className="px-3 py-2 text-right">Card budget</th>
                    <th className="px-3 py-2 text-right">Spent</th>
                    <th className="px-3 py-2 text-right">Limits still open</th>
                    <th className="px-3 py-2 text-right">Available</th>
                    <th className="px-3 py-2">Used</th>
                    <th className="px-3 py-2 text-right">Cards out</th>
                    {canManage && <th className="px-3 py-2"><span className="sr-only">Actions</span></th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {rows.map((r) => <CardBudgetRow key={r.budgetId || r.costCenterId} row={r} canManage={canManage}
                    onEdit={() => setEditing(r)} onDelete={() => setDeleting(r)} />)}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}

      {editing && <CardBudgetModal row={editing} fiscalYear={fiscalYear} onClose={() => setEditing(null)}
        onSaved={() => { setEditing(null); load(); }} />}
      {deleting && <DeleteCardBudgetModal row={deleting} onClose={() => setDeleting(null)}
        onDeleted={() => { setDeleting(null); load(); }} />}
    </section>
  );
}

function CardBudgetRow({ row: r, canManage, onEdit, onDelete }) {
  const meta = CARD_BUDGET_STATUS[r.status] || CARD_BUDGET_STATUS.OK;
  const pct = Math.min(Number(r.usedPercent) || 0, 100);
  const bar = r.status === "OVER" ? "#d03b3b" : r.status === "WARN" ? "#fab219" : PART_COLORS.CARDS;
  return (
    <tr data-card-budget={r.costCenterCode}>
      <td className="px-3 py-2">
        <p className="font-medium text-gray-800">{r.costCenterCode}</p>
        <p className="text-xs text-gray-500">{r.costCenterName}</p>
      </td>
      <td className="px-3 py-2 text-right tabular-nums">{r.budgetId ? money(r.amount) : "—"}</td>
      <td className="px-3 py-2 text-right tabular-nums">{money(r.spent)}</td>
      <td className="px-3 py-2 text-right tabular-nums">{money(r.committedUnspent)}</td>
      <td className={`px-3 py-2 text-right tabular-nums ${Number(r.available) < 0 ? "font-semibold text-red-600" : ""}`}>
        {r.available != null ? money(r.available) : "—"}
      </td>
      <td className="px-3 py-2">
        <div className="flex items-center gap-2">
          {r.budgetId && (
            <div className="h-1.5 w-20 overflow-hidden rounded-full bg-gray-100">
              <div className="h-full rounded-full" style={{ width: `${pct}%`, background: bar }} />
            </div>
          )}
          {r.usedPercent != null && <span className="w-12 text-right text-xs tabular-nums text-gray-600">{Number(r.usedPercent)}%</span>}
          <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${meta.className}`}>{meta.label}</span>
        </div>
      </td>
      <td className="px-3 py-2 text-right tabular-nums">{r.activeCards ?? 0}</td>
      {canManage && (
        <td className="px-3 py-2 text-right">
          {r.budgetId ? (
            <div className="flex justify-end gap-1">
              <button type="button" onClick={onEdit} aria-label={`Edit card budget of ${r.costCenterCode}`}
                className="rounded p-1.5 text-gray-500 hover:bg-gray-100 hover:text-[#0A0082]"><Pencil size={14} /></button>
              <button type="button" onClick={onDelete} aria-label={`Delete card budget of ${r.costCenterCode}`}
                className="rounded p-1.5 text-gray-500 hover:bg-red-50 hover:text-red-600"><Trash2 size={14} /></button>
            </div>
          ) : (
            <button type="button" onClick={onEdit} className="text-xs font-semibold text-[#0A0082] hover:underline">Set budget</button>
          )}
        </td>
      )}
    </tr>
  );
}

function CardBudgetModal({ row, fiscalYear, onClose, onSaved }) {
  const isEdit = Boolean(row.budgetId);
  const [costCenters, setCostCenters] = useState([]);
  const [form, setForm] = useState({
    costCenterId: row.costCenterId || "",
    amount: row.amount != null ? String(Number(row.amount)) : "",
    warningPercent: row.warningPercent != null ? String(Number(row.warningPercent)) : "90",
    notes: row.notes || "",
  });
  const [submitting, setSubmitting] = useState(false);
  useEffect(() => {
    if (row.costCenterId) return;
    lookupService.getActiveCostCenters().then(setCostCenters).catch(() => setCostCenters([]));
  }, [row.costCenterId]);

  const amount = Number(form.amount);
  const warn = Number(form.warningPercent);
  const valid = form.costCenterId && form.amount !== "" && amount >= 0 && warn >= 1 && warn <= 100 && form.notes.length <= 500;

  const submit = async (ev) => {
    ev.preventDefault();
    if (!valid) return;
    const payload = { costCenterId: form.costCenterId, fiscalYear: row.fiscalYear || fiscalYear, amount,
      warningPercent: warn, notes: form.notes.trim() || null };
    try {
      setSubmitting(true);
      if (isEdit) await cardBudgetApi.update(row.budgetId, payload);
      else await cardBudgetApi.create(payload);
      showStatusToast("Card budget saved.", "success");
      onSaved();
    } catch (err) {
      showStatusToast(errorMessage(err, "Could not save the card budget."), "error", 8000);
    } finally {
      setSubmitting(false);
    }
  };

  const ccLabel = row.costCenterCode ? `${row.costCenterCode}${row.costCenterName ? ` · ${row.costCenterName}` : ""}` : null;
  return (
    <Modal isOpen onClose={onClose} title={isEdit ? "Edit card budget" : "Set card budget"} closeOnBackdrop={false} size="md"
      subtitle={`${ccLabel ? `${ccLabel} · ` : ""}${row.fiscalYear || fiscalYear} · company cards only`}
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose} disabled={submitting}>Cancel</Button>
          <Button type="submit" form="card-budget-form" variant="primary" loading={submitting} disabled={!valid || submitting}>Save</Button>
        </div>
      }>
      <form id="card-budget-form" onSubmit={submit} className="space-y-4 py-2">
        {!row.costCenterId && (
          <label className="block text-sm">
            <span className="mb-1 block text-sm font-medium text-gray-700">Cost center</span>
            <select name="costCenterId" value={form.costCenterId} disabled={submitting}
              onChange={(e) => setForm((p) => ({ ...p, costCenterId: e.target.value }))}
              className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-[#0A0082] focus:outline-none">
              <option value="">Choose a cost center</option>
              {costCenters.map((c) => (
                <option key={c.costCenterId || c.id || c.uuid} value={c.costCenterId || c.id || c.uuid}>
                  {c.costCenterCode}{c.costCenterName ? ` · ${c.costCenterName}` : ""}
                </option>
              ))}
            </select>
          </label>
        )}
        <FormInput label="Card budget (INR)" name="amount" type="number" min="0" step="1" value={form.amount} disabled={submitting}
          onChange={(e) => setForm((p) => ({ ...p, amount: e.target.value }))} onWheel={(e) => e.currentTarget.blur()} />
        <FormInput label="Warn at (% used)" name="warningPercent" type="number" min="1" max="100" step="1" value={form.warningPercent}
          disabled={submitting} onChange={(e) => setForm((p) => ({ ...p, warningPercent: e.target.value }))} onWheel={(e) => e.currentTarget.blur()} />
        <label className="block text-sm">
          <span className="mb-1 block text-sm font-medium text-gray-700">Notes (optional)</span>
          <textarea name="notes" rows={2} maxLength={500} value={form.notes} disabled={submitting}
            onChange={(e) => setForm((p) => ({ ...p, notes: e.target.value }))}
            className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-[#0A0082] focus:outline-none" />
        </label>
        {row.status && row.budgetId == null && (
          <p className="rounded-lg bg-gray-50 px-3 py-2 text-xs text-gray-600">
            Already on cards this year: {money(row.spent)} spent, {money(row.committedUnspent)} of limits still open.
          </p>
        )}
      </form>
    </Modal>
  );
}

function DeleteCardBudgetModal({ row, onClose, onDeleted }) {
  const [submitting, setSubmitting] = useState(false);
  const confirm = async () => {
    try {
      setSubmitting(true);
      await cardBudgetApi.remove(row.budgetId);
      showStatusToast("Card budget deleted.", "success");
      onDeleted();
    } catch (err) {
      showStatusToast(errorMessage(err, "Could not delete the card budget."), "error", 8000);
    } finally {
      setSubmitting(false);
    }
  };
  return (
    <Modal isOpen onClose={onClose} title="Delete card budget?" closeOnBackdrop={false} size="sm"
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose} disabled={submitting}>Cancel</Button>
          <Button variant="danger" onClick={confirm} loading={submitting} disabled={submitting}>Delete</Button>
        </div>
      }>
      <p className="py-2 text-sm text-gray-700">
        The {row.fiscalYear} card budget of {row.costCenterCode} ({money(row.amount)}) will be removed. Card spend and limits are
        kept; they will show as "No card budget".
      </p>
    </Modal>
  );
}

// ------------------------------------------------------------------ shared bits

function YearSelect({ value, onChange, years, allLabel }) {
  return (
    <label className="text-sm">
      <span className="mb-1 block text-xs font-medium text-gray-600">Fiscal year</span>
      <select value={value} onChange={(e) => onChange(e.target.value)}
        className="rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-[#0A0082] focus:outline-none">
        {allLabel && <option value="">{allLabel}</option>}
        {years.map((y) => <option key={y} value={y}>{y}</option>)}
      </select>
    </label>
  );
}

function Tile({ label, value, sub, dot }) {
  return (
    <div className="rounded-xl border border-gray-200 bg-white p-4">
      <p className="flex items-center gap-1.5 text-xs font-medium text-gray-500">
        {dot && <span className="h-2 w-2 rounded-full" style={{ background: dot }} aria-hidden="true" />}
        {label}
      </p>
      <p className="text-xl font-semibold tabular-nums">{value}</p>
      {sub && <p className="text-xs tabular-nums text-gray-500">{sub}</p>}
    </div>
  );
}

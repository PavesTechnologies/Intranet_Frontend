import React, { useMemo } from "react";
import { Bar, BarChart, CartesianGrid, Cell, LabelList, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis } from "recharts";
import {
  AlarmClock,
  ArrowRight,
  BellRing,
  CalendarClock,
  CheckCircle2,
  Clock,
  FilePlus2,
  FileText,
  Send,
  Users,
  Wallet,
  XCircle,
} from "lucide-react";
import { cn } from "@/lib/utils";
import DashboardCard from "../../dashboard/components/DashboardCard";
import { usePrefersReducedMotion } from "../../dashboard/hooks/usePrefersReducedMotion";
import { formatCurrency } from "../../utils/format";
import { toDateKey } from "../../utils/taxPipeline";

/**
 * Visual meta for every workspace stage. The main flow is the happy path;
 * Rejected is a side branch shown separately.
 */
export const STAGE_META = {
  READY_FOR_INVOICE: {
    label: "Ready for Invoice",
    hint: "Billing approved, invoice not created",
    icon: FilePlus2,
    color: "#c7d2fe",
    dot: "bg-indigo-200",
    iconBox: "bg-slate-100 text-slate-600",
  },
  GENERATED: {
    label: "Generated",
    hint: "Draft created, not yet submitted",
    icon: FileText,
    color: "#a5b4fc",
    dot: "bg-indigo-300",
    iconBox: "bg-slate-100 text-slate-600",
  },
  PENDING_APPROVAL: {
    label: "Pending Approval",
    hint: "Waiting on approver decision",
    icon: Clock,
    color: "#818cf8",
    dot: "bg-indigo-400",
    iconBox: "bg-amber-50 text-amber-700",
  },
  APPROVED: {
    label: "Approved",
    hint: "Ready to send to client",
    icon: CheckCircle2,
    color: "#6366f1",
    dot: "bg-indigo-500",
    iconBox: "bg-emerald-50 text-emerald-700",
  },
  INVOICED: {
    label: "Invoiced",
    hint: "Delivered to the client",
    icon: Send,
    color: "#3730a3",
    dot: "bg-indigo-800",
    iconBox: "bg-indigo-50 text-indigo-700",
  },
  REJECTED: {
    label: "Rejected",
    hint: "Needs correction and resubmission",
    icon: XCircle,
    color: "#e11d48",
    dot: "bg-rose-500",
    iconBox: "bg-rose-50 text-rose-700",
  },
};

export const FLOW_STAGES = ["READY_FOR_INVOICE", "GENERATED", "PENDING_APPROVAL", "APPROVED", "INVOICED"];

const money = (amount, currency) => formatCurrency(amount || 0, currency);
const pct = (n) => `${Math.round(n)}%`;
const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

const stageOf = (item) => {
  const raw = String(item.workspaceStatus || item.invoiceStatus || "").toUpperCase();
  return raw === "SENT" ? "INVOICED" : raw;
};
const amountOf = (item) => Number(item.grandTotal || item.amount) || 0;

// "YYYY-MM-DD" for today + `days` (local time).
const dayKey = (days = 0) => {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

const DUE_BUCKETS = [
  { key: "overdue", label: "Overdue", color: "#e11d48" },
  { key: "week", label: "Due in 7 days", color: "#f59e0b" },
  { key: "month", label: "Due in 8–30 days", color: "#6366f1" },
  { key: "later", label: "Later / no due date", color: "#cbd5e1" },
];

function compactMoney(amount, currency) {
  try {
    return new Intl.NumberFormat("en-US", { style: "currency", currency, notation: "compact", maximumFractionDigits: 1 }).format(amount || 0);
  } catch {
    return formatCurrency(amount, currency);
  }
}

function TrendTooltip({ active, payload, currency }) {
  if (!active || !payload?.length) return null;
  const m = payload[0].payload;
  return (
    <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 shadow-lg">
      <p className="text-[11px] font-medium text-slate-500">{m.fullMonth}</p>
      <p className="text-sm font-bold tabular-nums text-slate-900">{money(m.amount, currency)}</p>
      <p className="text-[11px] text-slate-500">{plural(m.count, "invoice")}</p>
    </div>
  );
}

function DueTooltip({ active, payload, currency }) {
  if (!active || !payload?.length) return null;
  const b = payload[0].payload;
  return (
    <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 shadow-lg">
      <p className="text-[11px] font-medium text-slate-500">{b.label}</p>
      <p className="text-sm font-bold tabular-nums text-slate-900">{plural(b.count, "item")}</p>
      <p className="text-[11px] tabular-nums text-slate-500">{money(b.amount, currency)}</p>
    </div>
  );
}

const EmptyState = ({ icon: Icon = CheckCircle2, title, text }) => (
  <div className="flex flex-1 flex-col items-center justify-center gap-1 py-8 text-center">
    <Icon className="h-7 w-7 text-emerald-500" aria-hidden="true" />
    <p className="text-sm font-medium text-slate-700">{title}</p>
    {text ? <p className="text-xs text-slate-500">{text}</p> : null}
  </div>
);

/**
 * Overview tab of Invoice Generation, built from the same pieces as the AR
 * dashboard and the Tax Calculation console: a pipeline card (totals + the
 * five lifecycle steps, each opening the list filtered to it) and panels for
 * what needs action, due dates and top clients.
 *
 * stats: { [stageKey]: { count, amount } }, plus total / currency / mixedCurrency.
 * items: the workspace rows the list renders.
 */
export default function InvoicePipelineOverview({ stats, items = [], activeFilter, onSelectStage, loading }) {
  const reducedMotion = usePrefersReducedMotion();
  const { currency, total, mixedCurrency } = stats;
  const s = (key) => stats[key] || { count: 0, amount: 0 };
  const show = (v) => (loading ? "…" : v);

  const inProgressValue = s("GENERATED").amount + s("PENDING_APPROVAL").amount + s("APPROVED").amount;
  const completion = total > 0 ? (s("INVOICED").count / total) * 100 : 0;

  const insights = useMemo(() => {
    const today = dayKey(0);
    const in7 = dayKey(7);
    const in30 = dayKey(30);
    const same = (r) => String(r.currency || "USD").toUpperCase() === currency;

    const due = Object.fromEntries(DUE_BUCKETS.map((b) => [b.key, { ...b, count: 0, amount: 0 }]));
    const clients = new Map();

    items.forEach((r) => {
      const amt = same(r) ? amountOf(r) : 0;
      const st = stageOf(r);
      const name = r.clientName || "Unassigned client";
      const c = clients.get(name) || { name, count: 0, amount: 0, invoiced: 0 };
      c.count += 1;
      c.amount += amt;
      if (st === "INVOICED") c.invoiced += 1;
      clients.set(name, c);

      // Due-date watch: open items only (same rule as the list's Overdue tag).
      if (st === "INVOICED") return;
      const key = toDateKey(r.dueDate);
      const bucket = !key ? "later" : key < today ? "overdue" : key <= in7 ? "week" : key <= in30 ? "month" : "later";
      due[bucket].count += 1;
      due[bucket].amount += amt;
    });

    const dueList = DUE_BUCKETS.map((b) => due[b.key]);
    return {
      due: dueList,
      openCount: dueList.reduce((n, b) => n + b.count, 0),
      clients: Array.from(clients.values()).sort((a, b) => b.amount - a.amount).slice(0, 5),
    };
  }, [items, currency]);

  const overdue = insights.due[0];

  // Invoices issued per month (by invoice date), last 6 months incl. current.
  const trend = useMemo(() => {
    const now = new Date();
    const months = Array.from({ length: 6 }, (_, i) => {
      const d = new Date(now.getFullYear(), now.getMonth() - 5 + i, 1);
      return {
        key: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`,
        month: d.toLocaleString("en-US", { month: "short" }),
        fullMonth: d.toLocaleString("en-US", { month: "long", year: "numeric" }),
        isCurrent: i === 5,
        amount: 0,
        count: 0,
      };
    });
    const index = Object.fromEntries(months.map((m, i) => [m.key, i]));
    items.forEach((r) => {
      if (!r.invoiceNumber) return;
      const i = index[toDateKey(r.invoiceDate).slice(0, 7)];
      if (i === undefined) return;
      months[i].count += 1;
      if (String(r.currency || "USD").toUpperCase() === currency) months[i].amount += amountOf(r);
    });
    const best = months.reduce((top, m) => (m.amount > (top?.amount ?? 0) ? m : top), null);
    return {
      months,
      best,
      total: months.reduce((n, m) => n + m.amount, 0),
      count: months.reduce((n, m) => n + m.count, 0),
    };
  }, [items, currency]);

  const actions = [
    { key: "REJECTED", verb: "to correct & resubmit" },
    { key: "READY_FOR_INVOICE", verb: "to generate" },
    { key: "GENERATED", verb: "to submit for approval" },
    { key: "PENDING_APPROVAL", verb: "awaiting approval" },
    { key: "APPROVED", verb: "to send to client" },
  ].filter((a) => s(a.key).count > 0);
  const openActions = actions.reduce((n, a) => n + s(a.key).count, 0);
  const maxClient = Math.max(1, ...insights.clients.map((c) => c.amount));
  const dueSlices = insights.due.filter((b) => b.count > 0);

  return (
    <div className="space-y-5">
      {/* Pipeline card: totals + lifecycle steps */}
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="grid grid-cols-1 lg:grid-cols-12">
          {/* Totals */}
          <div className="flex flex-col gap-4 border-b border-slate-200 p-5 lg:col-span-4 lg:border-b-0 lg:border-r">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-medium text-slate-600">Total invoiced value</p>
                <p className="mt-1 truncate text-3xl font-bold leading-none tabular-nums text-slate-900">
                  {show(money(stats.invoicedValue, currency))}
                </p>
                <p className="mt-1.5 text-xs text-slate-500">
                  {show(s("INVOICED").count)} of {show(total)} records delivered
                  {mixedCurrency ? ` · ${currency} only` : ""}
                </p>
              </div>
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-indigo-50 text-indigo-700" aria-hidden="true">
                <Wallet className="h-4 w-4" />
              </span>
            </div>

            <div>
              <div className="flex items-center justify-between text-[11px] text-slate-500">
                <span>Workspace invoiced</span>
                <span className="font-semibold tabular-nums text-slate-700">{show(pct(completion))}</span>
              </div>
              <span className="mt-1.5 block h-1.5 w-full overflow-hidden rounded-full bg-slate-100" aria-hidden="true">
                <span className="block h-full rounded-full bg-indigo-600 transition-all" style={{ width: `${loading ? 0 : completion}%` }} />
              </span>
            </div>

            <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-slate-200 bg-slate-200">
              {[
                { label: "Ready to invoice", value: money(s("READY_FOR_INVOICE").amount, currency), stage: "READY_FOR_INVOICE" },
                { label: "In progress", value: money(inProgressValue, currency) },
                { label: "Rejected", value: plural(s("REJECTED").count, "invoice"), stage: "REJECTED", alert: s("REJECTED").count > 0 },
                { label: "Overdue open", value: money(overdue.amount, currency), alert: overdue.count > 0 },
              ].map((m) => {
                const Tag = m.stage ? "button" : "div";
                return (
                  <Tag
                    key={m.label}
                    type={m.stage ? "button" : undefined}
                    onClick={m.stage ? () => onSelectStage(m.stage) : undefined}
                    className={cn(
                      "min-w-0 bg-slate-50/80 px-3 py-2.5 text-left",
                      m.stage && "transition-colors hover:bg-white focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-indigo-500"
                    )}
                  >
                    <dt className="truncate text-[10px] font-semibold uppercase tracking-wide text-slate-500">{m.label}</dt>
                    <dd className={cn("mt-1 truncate text-sm font-bold tabular-nums", m.alert ? "text-rose-700" : "text-slate-900")}>
                      {show(m.value)}
                    </dd>
                  </Tag>
                );
              })}
            </dl>
          </div>

          {/* Right: lifecycle strip + monthly issued trend */}
          <div className="flex min-w-0 flex-col gap-4 p-5 lg:col-span-8">
            {/* Lifecycle strip — each step opens the list filtered to it */}
            <div>
              <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-slate-500">Invoice lifecycle</p>
              <ol className="flex flex-col gap-1.5 sm:flex-row sm:gap-0">
                {FLOW_STAGES.map((key, index) => {
                  const meta = STAGE_META[key];
                  const count = s(key).count;
                  const first = index === 0;
                  const last = index === FLOW_STAGES.length - 1;
                  return (
                    <li key={key} className={cn("min-w-0 flex-1", !last && "sm:-mr-2.5")}>
                      <button
                        type="button"
                        onClick={() => onSelectStage(key)}
                        title={meta.hint}
                        style={{
                          clipPath: `polygon(0 0, calc(100% - ${last ? "0px" : "12px"}) 0, 100% 50%, calc(100% - ${last ? "0px" : "12px"}) 100%, 0 100%${first ? "" : ", 12px 50%"})`,
                        }}
                        className={cn(
                          "group flex h-full w-full flex-col justify-center py-2.5 text-left transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-indigo-500",
                          first ? "rounded-l-lg pl-3.5" : "pl-6",
                          last ? "rounded-r-lg pr-3.5" : "pr-5",
                          count > 0 ? "bg-indigo-50 hover:bg-indigo-100" : "bg-slate-50 hover:bg-slate-100"
                        )}
                      >
                        <span className="flex items-center gap-1.5">
                          <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: meta.color }} aria-hidden="true" />
                          <span className="truncate text-[11px] font-medium text-slate-600 group-hover:text-indigo-700">{meta.label}</span>
                        </span>
                        <span className="mt-0.5 flex items-baseline gap-1.5">
                          <span className={cn("text-lg font-bold leading-tight tabular-nums", count > 0 ? "text-slate-900" : "text-slate-400")}>
                            {show(count)}
                          </span>
                          <span className="truncate text-[11px] tabular-nums text-slate-500">{show(money(s(key).amount, currency))}</span>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ol>
            </div>

            {/* Monthly issued trend */}
            <div className="flex min-h-0 flex-1 flex-col border-t border-slate-100 pt-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Invoices issued · last 6 months</p>
                {!loading && (
                  <p className="text-[11px] text-slate-500">
                    <span className="font-semibold tabular-nums text-slate-800">{money(trend.total, currency)}</span> across{" "}
                    {plural(trend.count, "invoice")}
                    {trend.best ? (
                      <>
                        {" "}· best <span className="font-semibold text-slate-700">{trend.best.fullMonth}</span>
                      </>
                    ) : null}
                  </p>
                )}
              </div>
              {loading ? (
                <div className="mt-3 h-36 animate-pulse rounded-lg bg-slate-50" />
              ) : trend.count === 0 ? (
                <p className="flex h-36 items-center justify-center text-xs text-slate-400">No invoices issued in the last 6 months.</p>
              ) : (
                <div className="mt-2 h-36 w-full flex-1" aria-hidden="true">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={trend.months} margin={{ top: 18, right: 4, left: 4, bottom: 0 }} barCategoryGap="30%">
                      <CartesianGrid strokeDasharray="4 4" vertical={false} stroke="#e2e8f0" />
                      <XAxis dataKey="month" tickLine={false} axisLine={false} tickMargin={6} tick={{ fontSize: 11, fill: "#64748b" }} />
                      <Tooltip cursor={{ fill: "rgba(99,102,241,0.06)", radius: 6 }} content={<TrendTooltip currency={currency} />} />
                      <Bar
                        dataKey="amount"
                        radius={[6, 6, 0, 0]}
                        maxBarSize={40}
                        background={{ fill: "#f1f5f9", radius: 6 }}
                        isAnimationActive={!reducedMotion}
                      >
                        {trend.months.map((m) => (
                          <Cell key={m.key} fill={m.isCurrent ? "#a5b4fc" : "#4f46e5"} />
                        ))}
                        <LabelList
                          dataKey="amount"
                          position="top"
                          offset={4}
                          formatter={(v) => (v ? compactMoney(v, currency) : "")}
                          style={{ fontSize: 10, fill: "#475569", fontWeight: 600 }}
                        />
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Panels */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        {/* Needs your attention */}
        <DashboardCard
          title="Needs Your Attention"
          description="Open items waiting on a finance action."
          icon={BellRing}
          bodyClassName="flex flex-1 flex-col p-4 sm:p-5"
          actions={
            !loading && openActions > 0 ? (
              <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-indigo-700">
                {openActions} open
              </span>
            ) : null
          }
        >
          {loading ? (
            <div className="h-40 animate-pulse rounded-lg bg-slate-50" />
          ) : actions.length === 0 && overdue.count === 0 ? (
            <EmptyState title="All caught up" text="Nothing is waiting on you right now." />
          ) : (
            <ul className="space-y-2">
              {overdue.count > 0 && (
                <li className="flex items-center gap-3 rounded-lg border border-rose-200 bg-rose-50 p-2.5">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white text-rose-600 ring-1 ring-rose-200">
                    <AlarmClock className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-xs font-semibold text-rose-800">{plural(overdue.count, "item")} past due date</span>
                    <span className="block truncate text-[11px] tabular-nums text-rose-700/80">{money(overdue.amount, currency)} still open</span>
                  </span>
                </li>
              )}
              {actions.map((a) => {
                const meta = STAGE_META[a.key];
                const Icon = meta.icon;
                return (
                  <li key={a.key}>
                    <button
                      type="button"
                      onClick={() => onSelectStage(a.key)}
                      className="group flex w-full items-center gap-3 rounded-lg border border-slate-200 p-2.5 text-left transition-[border-color,background-color] hover:border-indigo-300 hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                    >
                      <span className={cn("flex h-8 w-8 shrink-0 items-center justify-center rounded-lg", meta.iconBox)}>
                        <Icon className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-xs font-semibold text-slate-800 group-hover:text-indigo-700">
                          <span className={cn("tabular-nums", a.key === "REJECTED" ? "text-rose-700" : "text-indigo-700")}>
                            {s(a.key).count}
                          </span>{" "}
                          {a.verb}
                        </span>
                        <span className="block truncate text-[11px] tabular-nums text-slate-500">{money(s(a.key).amount, currency)}</span>
                      </span>
                      <ArrowRight
                        className="h-4 w-4 shrink-0 text-slate-300 transition-transform group-hover:translate-x-0.5 group-hover:text-indigo-600"
                        aria-hidden="true"
                      />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </DashboardCard>

        {/* Due date watch */}
        <DashboardCard
          title="Due Date Watch"
          description="Open items, grouped by due date."
          icon={CalendarClock}
          bodyClassName="flex flex-1 flex-col p-4 sm:p-5"
        >
          {loading ? (
            <div className="h-40 animate-pulse rounded-lg bg-slate-50" />
          ) : insights.openCount === 0 ? (
            <EmptyState title="Everything delivered" text="No open items to track." />
          ) : (
            <div className="flex flex-1 items-center gap-4">
              <div className="relative h-36 w-36 shrink-0" aria-hidden="true">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={dueSlices}
                      dataKey="count"
                      nameKey="label"
                      cx="50%"
                      cy="50%"
                      innerRadius={44}
                      outerRadius={66}
                      paddingAngle={dueSlices.length > 1 ? 2 : 0}
                      stroke="#fff"
                      strokeWidth={2}
                      isAnimationActive={!reducedMotion}
                    >
                      {dueSlices.map((b) => (
                        <Cell key={b.key} fill={b.color} />
                      ))}
                    </Pie>
                    <Tooltip content={<DueTooltip currency={currency} />} />
                  </PieChart>
                </ResponsiveContainer>
                <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                  <span className="text-lg font-bold tabular-nums text-slate-900">{insights.openCount}</span>
                  <span className="text-[10px] text-slate-500">open</span>
                </div>
              </div>
              <ul className="min-w-0 flex-1 space-y-2.5 text-xs">
                {insights.due.map((b) => (
                  <li key={b.key}>
                    <div className="flex items-center gap-2">
                      <span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ backgroundColor: b.color }} aria-hidden="true" />
                      <span
                        className={cn(
                          "min-w-0 flex-1 truncate",
                          b.key === "overdue" && b.count > 0 ? "font-semibold text-rose-700" : "text-slate-700"
                        )}
                      >
                        {b.label}
                      </span>
                      <span className="shrink-0 font-semibold tabular-nums text-slate-900">{b.count}</span>
                    </div>
                    <p className="pl-[18px] text-[11px] tabular-nums text-slate-500">{money(b.amount, currency)}</p>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </DashboardCard>

        {/* Top clients */}
        <DashboardCard
          title="Top Clients"
          description="Highest billed value in the workspace."
          icon={Users}
          footer={<span>Values in {currency}</span>}
        >
          {loading ? (
            <div className="h-40 animate-pulse rounded-lg bg-slate-50" />
          ) : insights.clients.length === 0 ? (
            <EmptyState icon={Users} title="No clients yet" />
          ) : (
            <ul className="space-y-3">
              {insights.clients.map((c, i) => (
                <li key={c.name}>
                  <div className="flex items-baseline justify-between gap-2 text-xs">
                    <span className="flex min-w-0 items-center gap-2">
                      <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-slate-100 text-[10px] font-bold tabular-nums text-slate-600">
                        {i + 1}
                      </span>
                      <span className="truncate font-medium text-slate-700" title={c.name}>
                        {c.name}
                      </span>
                    </span>
                    <span className="shrink-0 font-semibold tabular-nums text-slate-900">{money(c.amount, currency)}</span>
                  </div>
                  <div className="mt-1.5 flex items-center gap-2 pl-7">
                    <span className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100" aria-hidden="true">
                      <span className="block h-full rounded-full bg-indigo-500" style={{ width: `${(c.amount / maxClient) * 100}%` }} />
                    </span>
                    <span className="shrink-0 text-[10px] tabular-nums text-slate-500">
                      {c.invoiced}/{c.count} invoiced
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </DashboardCard>
      </div>
    </div>
  );
}

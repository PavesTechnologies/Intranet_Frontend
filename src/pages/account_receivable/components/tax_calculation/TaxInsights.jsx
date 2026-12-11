import { useMemo } from "react";
import { Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { AlertTriangle, BarChart3, CheckCircle2, Hourglass } from "lucide-react";

import DashboardCard from "../../dashboard/components/DashboardCard";
import { usePrefersReducedMotion } from "../../dashboard/hooks/usePrefersReducedMotion";
import { CHART_COLORS } from "../../dashboard/utils/chartTheme";
import { formatCurrency } from "../../utils/format";
import { PIPELINE_STAGES, PIPELINE_STAGE_ORDER, PIPELINE_STAGE_LABELS } from "../../utils/taxPipeline";

// Same stage ramp as the stage card: slate, then deepening indigo.
const STAGE_COLORS = {
  [PIPELINE_STAGES.UPCOMING]: "#cbd5e1",
  [PIPELINE_STAGES.TAXABLE]: "#a5b4fc",
  [PIPELINE_STAGES.TAX_CALCULATED]: "#6366f1",
  [PIPELINE_STAGES.INVOICED]: "#3730a3",
};

// Waiting buckets, low -> high risk (same ramp idea as AR Aging).
const WAIT_BUCKETS = [
  { key: "w7", label: "Up to 7 days", max: 7, color: "#a5b4fc" },
  { key: "w30", label: "8–30 days", max: 30, color: "#6366f1" },
  { key: "w60", label: "31–60 days", max: 60, color: "#f59e0b" },
  { key: "w60p", label: "Over 60 days", max: Infinity, color: "#e11d48" },
];
const WAITING_STAGES = [PIPELINE_STAGES.TAXABLE, PIPELINE_STAGES.TAX_CALCULATED];
const DAY_MS = 24 * 60 * 60 * 1000;

const keyToDate = (key) => {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d);
};
const monthKey = (date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

function compactMoney(amount, currency) {
  try {
    return new Intl.NumberFormat("en-US", { style: "currency", currency, notation: "compact", maximumFractionDigits: 1 }).format(amount || 0);
  } catch {
    return formatCurrency(amount, currency);
  }
}

function primaryCurrency(records) {
  const counts = {};
  records.forEach((r) => {
    const c = r.currency || "USD";
    counts[c] = (counts[c] || 0) + 1;
  });
  return Object.keys(counts).sort((a, b) => counts[b] - counts[a])[0] || "USD";
}

function Stat({ label, value, hint }) {
  return (
    <div className="min-w-0">
      <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500">{label}</p>
      <p className="truncate text-base font-bold tabular-nums text-slate-900" title={String(value)}>
        {value}
      </p>
      {hint ? <p className="truncate text-[11px] text-slate-500">{hint}</p> : null}
    </div>
  );
}

function ScheduleTooltip({ active, payload, currency }) {
  if (!active || !payload?.length) return null;
  const row = payload[0].payload;
  return (
    <div className="min-w-[180px] rounded-lg border border-slate-200 bg-white px-3 py-2 shadow-lg">
      <p className="text-[11px] font-medium text-slate-500">{row.fullMonth}</p>
      <p className="mt-0.5 text-sm font-bold tabular-nums text-slate-900">{formatCurrency(row.total, currency)}</p>
      <p className="mb-1.5 text-[11px] text-slate-500">{plural(row.count, "record")}</p>
      {PIPELINE_STAGE_ORDER.filter((s) => row[s]).map((s) => (
        <p key={s} className="flex items-center justify-between gap-3 text-[11px]">
          <span className="flex items-center gap-1.5 text-slate-600">
            <span className="h-2 w-2 rounded-sm" style={{ backgroundColor: STAGE_COLORS[s] }} />
            {PIPELINE_STAGE_LABELS[s]}
          </span>
          <span className="font-semibold tabular-nums text-slate-800">{formatCurrency(row[s], currency)}</span>
        </p>
      ))}
    </div>
  );
}

function WaitTooltip({ active, payload }) {
  if (!active || !payload?.length) return null;
  const b = payload[0].payload;
  return (
    <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 shadow-lg">
      <p className="text-[11px] font-medium text-slate-500">{b.label}</p>
      <p className="text-sm font-bold tabular-nums text-slate-900">{plural(b.count, "record")}</p>
      <p className="text-[11px] text-slate-500">
        {b.taxable} taxable · {b.calculated} tax calculated
      </p>
    </div>
  );
}

/**
 * Insights tab of the Tax Calculation console: the billing schedule (value
 * per billing month by stage) and how long records have waited on finance.
 * Built with the AR dashboard's chart pieces so the two read as one system.
 */
export default function TaxInsights({ records = [], loading = false }) {
  const reducedMotion = usePrefersReducedMotion();
  const currency = useMemo(() => primaryCurrency(records), [records]);

  // Two months back to three months ahead.
  const schedule = useMemo(() => {
    const now = new Date();
    const months = Array.from({ length: 6 }, (_, i) => {
      const d = new Date(now.getFullYear(), now.getMonth() - 2 + i, 1);
      return {
        key: monthKey(d),
        month: d.toLocaleString("en-US", { month: "short" }),
        fullMonth: d.toLocaleString("en-US", { month: "long", year: "numeric" }),
        isCurrent: i === 2,
        total: 0,
        count: 0,
        ...Object.fromEntries(PIPELINE_STAGE_ORDER.map((s) => [s, 0])),
      };
    });
    const index = Object.fromEntries(months.map((m, i) => [m.key, i]));
    let outside = 0;
    records.forEach((r) => {
      if (!r.billingDateKey) return;
      const i = index[r.billingDateKey.slice(0, 7)];
      if (i === undefined) {
        outside += 1;
        return;
      }
      const m = months[i];
      m.count += 1;
      if ((r.currency || "USD") !== currency) return;
      const amt = Number(r.amount) || 0;
      m.total += amt;
      m[r.stage] += amt;
    });
    return {
      months,
      outside,
      windowTotal: months.reduce((n, m) => n + m.total, 0),
      windowCount: months.reduce((n, m) => n + m.count, 0),
    };
  }, [records, currency]);

  const waiting = useMemo(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const buckets = WAIT_BUCKETS.map((b) => ({ ...b, count: 0, amount: 0, taxable: 0, calculated: 0 }));
    let oldest = null;
    let totalDays = 0;
    let n = 0;
    records.forEach((r) => {
      if (!WAITING_STAGES.includes(r.stage) || !r.billingDateKey) return;
      const days = Math.max(0, Math.round((today - keyToDate(r.billingDateKey)) / DAY_MS));
      const b = buckets.find((x) => days <= x.max);
      b.count += 1;
      if (r.stage === PIPELINE_STAGES.TAXABLE) b.taxable += 1;
      else b.calculated += 1;
      if ((r.currency || "USD") === currency) b.amount += Number(r.amount) || 0;
      totalDays += days;
      n += 1;
      if (!oldest || days > oldest.days) oldest = { days, record: r };
    });
    return {
      buckets,
      count: n,
      avgDays: n ? Math.round(totalDays / n) : 0,
      oldest,
      stale: buckets[2].count + buckets[3].count,
    };
  }, [records, currency]);

  const thisMonth = schedule.months[2];
  const nextMonth = schedule.months[3];

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
      {/* Billing schedule */}
      <DashboardCard
        title="Billing Schedule"
        description="Taxable value by billing month, split by stage — two months back to three ahead."
        icon={BarChart3}
        className="lg:col-span-7 xl:col-span-8"
        footer={
          <>
            <span className="flex flex-wrap gap-x-3 gap-y-1">
              {PIPELINE_STAGE_ORDER.map((s) => (
                <span key={s} className="flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: STAGE_COLORS[s] }} aria-hidden="true" />
                  {PIPELINE_STAGE_LABELS[s]}
                </span>
              ))}
            </span>
            <span>
              Values in {currency}
              {schedule.outside > 0 ? ` · ${plural(schedule.outside, "record")} outside this window` : ""}
            </span>
          </>
        }
      >
        {loading ? (
          <div className="h-80 animate-pulse rounded-lg bg-slate-50" />
        ) : (
          <>
            <div className="mb-4 grid grid-cols-3 gap-4 rounded-lg border border-slate-100 bg-slate-50/70 px-4 py-3">
              <Stat label="This month" value={formatCurrency(thisMonth.total, currency)} hint={plural(thisMonth.count, "record")} />
              <Stat label="Next month" value={formatCurrency(nextMonth.total, currency)} hint={plural(nextMonth.count, "record")} />
              <Stat label="6-month window" value={formatCurrency(schedule.windowTotal, currency)} hint={plural(schedule.windowCount, "record")} />
            </div>

            {schedule.windowCount === 0 ? (
              <div className="flex h-60 flex-col items-center justify-center gap-1 text-center">
                <p className="text-sm font-medium text-slate-700">No billing dates in this window</p>
                <p className="text-xs text-slate-500">Scheduled billing will be charted here.</p>
              </div>
            ) : (
              <div className="h-60 w-full" aria-hidden="true">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={schedule.months} margin={{ top: 8, right: 8, left: 0, bottom: 0 }} barCategoryGap="30%">
                    <CartesianGrid strokeDasharray="4 4" vertical={false} stroke={CHART_COLORS.grid} />
                    <XAxis
                      dataKey="month"
                      tickLine={false}
                      axisLine={false}
                      tickMargin={8}
                      tick={({ x, y, payload, index }) => (
                        <text
                          x={x}
                          y={y + 12}
                          textAnchor="middle"
                          fontSize={12}
                          fontWeight={schedule.months[index]?.isCurrent ? 700 : 500}
                          fill={schedule.months[index]?.isCurrent ? "#4338ca" : "#64748b"}
                        >
                          {payload.value}
                        </text>
                      )}
                    />
                    <YAxis
                      width={56}
                      tickCount={4}
                      tickLine={false}
                      axisLine={false}
                      tickFormatter={(v) => compactMoney(v, currency)}
                      tick={{ fontSize: 11, fill: "#94a3b8" }}
                    />
                    <Tooltip cursor={{ fill: "rgba(99,102,241,0.06)", radius: 6 }} content={<ScheduleTooltip currency={currency} />} />
                    {PIPELINE_STAGE_ORDER.map((s, i) => (
                      <Bar
                        key={s}
                        dataKey={s}
                        stackId="stage"
                        fill={STAGE_COLORS[s]}
                        maxBarSize={44}
                        radius={i === PIPELINE_STAGE_ORDER.length - 1 ? [6, 6, 0, 0] : 0}
                        isAnimationActive={!reducedMotion}
                      />
                    ))}
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </>
        )}
      </DashboardCard>

      {/* Waiting time */}
      <DashboardCard
        title="Waiting Time"
        description="Taxable and tax-calculated records, by days since billing date."
        icon={Hourglass}
        className="lg:col-span-5 xl:col-span-4"
        bodyClassName="flex flex-1 flex-col p-4 sm:p-5"
      >
        {loading ? (
          <div className="h-80 animate-pulse rounded-lg bg-slate-50" />
        ) : waiting.count === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-1 py-10 text-center">
            <CheckCircle2 className="h-7 w-7 text-emerald-500" aria-hidden="true" />
            <p className="text-sm font-medium text-slate-700">Nothing waiting</p>
            <p className="text-xs text-slate-500">No billed records are waiting on tax or invoicing.</p>
          </div>
        ) : (
          <>
            <div className="relative mx-auto h-44 w-full max-w-[220px]" aria-hidden="true">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={waiting.buckets.filter((b) => b.count > 0)}
                    dataKey="count"
                    nameKey="label"
                    cx="50%"
                    cy="50%"
                    innerRadius={54}
                    outerRadius={78}
                    paddingAngle={waiting.buckets.filter((b) => b.count > 0).length > 1 ? 2 : 0}
                    stroke="#fff"
                    strokeWidth={2}
                    isAnimationActive={!reducedMotion}
                  >
                    {waiting.buckets
                      .filter((b) => b.count > 0)
                      .map((b) => (
                        <Cell key={b.key} fill={b.color} />
                      ))}
                  </Pie>
                  <Tooltip content={<WaitTooltip />} />
                </PieChart>
              </ResponsiveContainer>
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                <span className="text-xl font-bold tabular-nums text-slate-900">{waiting.count}</span>
                <span className="text-[11px] text-slate-500">waiting</span>
                <span className="mt-0.5 text-[10px] tabular-nums text-slate-400">avg {plural(waiting.avgDays, "day")}</span>
              </div>
            </div>

            <ul className="mt-4 space-y-2 text-xs">
              {waiting.buckets.map((b) => (
                <li key={b.key} className="flex items-center gap-2">
                  <span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ backgroundColor: b.color }} aria-hidden="true" />
                  <span className="min-w-0 flex-1 truncate text-slate-700">{b.label}</span>
                  <span className="shrink-0 text-[11px] tabular-nums text-slate-400">
                    {b.count ? `${b.taxable} taxable · ${b.calculated} calculated` : ""}
                  </span>
                  <span className="w-6 shrink-0 text-right font-semibold tabular-nums text-slate-900">{b.count}</span>
                </li>
              ))}
            </ul>

            {waiting.oldest && waiting.oldest.days > 30 && (
              <p className="mt-4 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-[11px] leading-relaxed text-amber-900">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700" aria-hidden="true" />
                <span>
                  <span className="font-semibold">
                    Oldest: {waiting.oldest.days} days — {waiting.oldest.record.client}
                  </span>{" "}
                  ({waiting.oldest.record.project}, {PIPELINE_STAGE_LABELS[waiting.oldest.record.stage].toLowerCase()}).
                  {waiting.stale > 1 ? ` ${waiting.stale} records have waited over 30 days.` : ""}
                </span>
              </p>
            )}
          </>
        )}
      </DashboardCard>
    </div>
  );
}

import React, { useMemo, useState } from "react";
import {
  AlertTriangle,
  BadgeCheck,
  Calculator,
  Download,
  FileText,
  HandCoins,
  Hourglass,
  Inbox,
  TrendingUp,
  Users,
  Wallet,
} from "lucide-react";
import Breadcrumb from "@/components/Breadcrumb/Breadcrumb";
import PageHeader from "@/components/ui/PageHeader";
import StatCard from "@/components/Cards/StatCard";
import Button from "@/components/Button/Button";
import { ChartCard, TrendChart } from "@/pages/expense-management/components/dashboard/DashboardWidgets";
import { formatMoney } from "@/pages/expense-management/components/dashboard/dashboardTheme";
import { useDepartmentNames, useExpenseSummaryReport } from "./useExpenseSummaryReport";
import { BreakdownTabs, RankedList, ReportSkeleton } from "./ReportWidgets";
import { BarChart3, CalendarDays } from "lucide-react";
import {
  DATE_PRESETS,
  SCOPE_LABELS,
  buildSummaryCsv,
  downloadCsv,
  formatDisplayDate,
  humanizeEnum,
  presetRange,
  validateRange,
} from "./reportUtils";

const DEFAULT_PRESET = "last12";
const num = (v) => Number(v) || 0;
const fmtCount = (v) => num(v).toLocaleString("en-IN");
const plural = (n, one, many = `${one}s`) => `${fmtCount(n)} ${num(n) === 1 ? one : many}`;

export default function ReportsPage() {
  const [range, setRange] = useState(() => presetRange(DEFAULT_PRESET));
  const rangeError = validateRange(range.from, range.to);

  const { data, isLoading, isError, error, refetch, isPlaceholderData } = useExpenseSummaryReport(range.from, range.to, {
    enabled: !rangeError,
  });
  const { data: departmentNames } = useDepartmentNames();

  const currency = data?.baseCurrencyCode || "INR";
  const activePreset = DATE_PRESETS.find((p) => {
    const r = presetRange(p.key);
    return r.from === range.from && r.to === range.to;
  })?.key;

  const sections = useMemo(() => (data ? buildSections(data, departmentNames) : null), [data, departmentNames]);

  const handleExport = () => {
    if (!data || !sections) return;
    const csv = buildSummaryCsv(data, [
      { name: "Month", rows: sections.byMonth },
      { name: "Category", rows: sections.byCategory },
      { name: "Cost center", rows: sections.byCostCenter },
      { name: "Department", rows: sections.byDepartment },
      { name: "Employee", rows: sections.byEmployee },
      { name: "Report status", rows: sections.byStatus },
      { name: "Cash advance status", rows: sections.advancesByStatus },
    ]);
    downloadCsv(`expense-summary_${data.from}_${data.to}.csv`, csv);
  };

  const subtitle = data
    ? `${SCOPE_LABELS[data.scope] || humanizeEnum(data.scope)} · ${formatDisplayDate(data.from)} – ${formatDisplayDate(data.to)} · Amounts in ${currency}`
    : "Spend, reimbursements and cash advances for a date range.";

  return (
    <div className="space-y-4 p-4 sm:p-6">
      <Breadcrumb items={[{ label: "Expense Management", to: "/expense-management/dashboard" }, { label: "Reports" }]} />

      <PageHeader
        icon={BarChart3}
        title="Reports"
        subtitle={subtitle}
        actions={
          <>
            <Button variant="primary" size="small" onClick={handleExport} disabled={!data || isPlaceholderData || isError}>
              <Download size={14} /> Export CSV
            </Button>
          </>
        }
      />

      <DateRangeBar range={range} onChange={setRange} activePreset={activePreset} error={rangeError} />

      {rangeError ? null : isLoading ? (
        <ReportSkeleton />
      ) : isError ? (
        <div className="flex flex-col items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-12 text-center">
          <AlertTriangle className="h-6 w-6 text-rose-500" />
          <p className="text-sm font-semibold text-rose-700">Couldn't load this report.</p>
          <p className="max-w-md text-xs text-rose-500">{error?.response?.data?.message || error?.message}</p>
          <Button size="small" variant="outline" className="mt-2" onClick={() => refetch()}>
            Retry
          </Button>
        </div>
      ) : data && sections ? (
        <div className={`space-y-4 transition-opacity ${isPlaceholderData ? "opacity-60" : ""}`}>
          <ReportBody data={data} sections={sections} currency={currency} />
        </div>
      ) : null}
    </div>
  );
}

function DateRangeBar({ range, onChange, activePreset, error }) {
  const dateInput =
    "h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-sm text-slate-800 focus:border-[#0A0082] focus:outline-none focus:ring-2 focus:ring-[#0A0082]/20";
  return (
    <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div role="group" aria-label="Quick ranges" className="flex flex-wrap gap-1 rounded-lg bg-slate-100 p-1">
          {DATE_PRESETS.map((p) => (
            <button
              key={p.key}
              type="button"
              onClick={() => onChange(presetRange(p.key))}
              aria-pressed={activePreset === p.key}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0A0082]/30 ${
                activePreset === p.key ? "bg-white text-[#0A0082] shadow-sm ring-1 ring-slate-200" : "text-slate-600 hover:text-slate-900"
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2 text-sm text-slate-600">
          <CalendarDays className="h-4 w-4 text-slate-400" aria-hidden="true" />
          <label htmlFor="reportFrom" className="font-medium">
            From
          </label>
          <input
            id="reportFrom"
            name="reportFrom"
            type="date"
            className={dateInput}
            value={range.from}
            max={range.to || undefined}
            onChange={(e) => onChange((r) => ({ ...r, from: e.target.value }))}
          />
          <label htmlFor="reportTo" className="font-medium">
            To
          </label>
          <input
            id="reportTo"
            name="reportTo"
            type="date"
            className={dateInput}
            value={range.to}
            min={range.from || undefined}
            onChange={(e) => onChange((r) => ({ ...r, to: e.target.value }))}
          />
        </div>
      </div>
      {error && (
        <p role="alert" className="mt-2 flex items-center gap-1.5 text-xs text-rose-600">
          <AlertTriangle className="h-3.5 w-3.5" /> {error}
        </p>
      )}
    </div>
  );
}

function buildSections(data, departmentNames = {}) {
  const months = data.byMonth || [];
  const multiYear = months.length > 12;
  return {
    byMonth: months,
    trend: months.map((m) => {
      const [mon, year] = String(m.label || "").split(" ");
      return {
        period: m.key,
        label: multiYear && year ? `${mon} '${year.slice(2)}` : mon || m.key,
        primary: num(m.amount),
        count: num(m.count),
      };
    }),
    byCategory: data.byCategory || [],
    byCostCenter: (data.byCostCenter || []).map((r) => (r.key === "unassigned" ? { ...r, label: "Unassigned" } : r)),
    byDepartment: (data.byDepartment || []).map((r) => ({
      ...r,
      label:
        r.key === "unassigned"
          ? "Unassigned"
          : departmentNames[String(r.key)] || `Unknown department (${String(r.key).slice(0, 8)}…)`,
    })),
    byEmployee: (data.byEmployee || []).map((r) => ({ ...r, label: r.label || r.key })),
    byStatus: (data.byStatus || []).map((r) => ({ ...r, label: humanizeEnum(r.key) })),
    advancesByStatus: (data.cashAdvances?.byStatus || []).map((r) => ({ ...r, label: humanizeEnum(r.key) })),
  };
}

function ReportBody({ data, sections, currency }) {
  const totals = data.totals || {};
  const reimb = data.reimbursements || {};
  const advances = data.cashAdvances || {};
  const spend = num(totals.spend);

  const moneyKpis = [
    {
      key: "reimbursed",
      title: "Reimbursed",
      value: formatMoney(reimb.paidAmount, currency),
      subtitle: `${plural(reimb.paidCount, "report")} paid in range`,
      icon: BadgeCheck,
      accent: "#059669",
    },
    {
      key: "awaiting",
      title: "Awaiting payment",
      value: formatMoney(reimb.awaitingPaymentAmount, currency),
      subtitle: `${plural(reimb.awaitingPaymentCount, "report")} approved, as of now`,
      icon: Hourglass,
      accent: "#d97706",
    },
    {
      key: "advRequested",
      title: "Cash advances requested",
      value: formatMoney(advances.requestedAmount, currency),
      subtitle: plural(advances.count, "advance"),
      icon: HandCoins,
      accent: "#7c3aed",
    },
    {
      key: "advOutstanding",
      title: "Advances outstanding",
      value: formatMoney(advances.outstandingAmount, currency),
      subtitle: "Not yet settled",
      icon: Wallet,
      accent: num(advances.outstandingAmount) > 0 ? "#e11d48" : "#64748b",
    },
  ];
  const spendKpis = [
    { key: "spend", title: "Total spend", value: formatMoney(spend, currency), subtitle: plural(totals.lineItemCount, "line item"), icon: TrendingUp, accent: "#4f46e5" },
    { key: "reports", title: "Reports", value: fmtCount(totals.reportCount), subtitle: "With spend in range", icon: FileText, accent: "#2a78d6" },
    { key: "employees", title: "Employees", value: fmtCount(totals.employeeCount), subtitle: "Who claimed expenses", icon: Users, accent: "#0d9488" },
    { key: "avg", title: "Avg per report", value: formatMoney(totals.averagePerReport, currency), icon: Calculator, accent: "#64748b", subtitle: "Spend ÷ reports" },
  ];

  const hasSpend = num(totals.lineItemCount) > 0;
  const hasOtherFigures =
    num(reimb.paidAmount) > 0 || num(reimb.awaitingPaymentAmount) > 0 || num(advances.requestedAmount) > 0 || num(advances.outstandingAmount) > 0 || num(advances.count) > 0;

  const advancesCard = (
    <ChartCard title="Cash advances by status" subtitle="Advances requested in range · share by count">
      <RankedList rows={sections.advancesByStatus} currency={currency} shareBy="count" countNoun="advances" empty="No cash advances requested in this period." />
    </ChartCard>
  );

  if (!hasSpend) {
    return (
      <>
        <div className="flex flex-col items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-12 text-center shadow-sm">
          <Inbox className="h-7 w-7 text-slate-300" />
          <p className="text-sm font-semibold text-slate-700">No expenses in this period</p>
          <p className="max-w-md text-xs text-slate-500">
            No submitted expense line items fall between {formatDisplayDate(data.from)} and {formatDisplayDate(data.to)}. Try a wider date range.
          </p>
        </div>
        {hasOtherFigures && (
          <>
            <KpiGrid title="Payments & advances" kpis={moneyKpis} />
            {sections.advancesByStatus.length > 0 && advancesCard}
          </>
        )}
      </>
    );
  }

  const peak = sections.trend.reduce((best, p) => (p.primary > (best?.primary || 0) ? p : best), null);
  const activeMonths = sections.trend.filter((p) => p.primary > 0).length;
  const breakdownTabs = [
    { key: "category", label: "Category", rows: sections.byCategory },
    { key: "costCenter", label: "Cost center", rows: sections.byCostCenter, note: "Split allocations are counted under each cost center." },
    { key: "department", label: "Department", rows: sections.byDepartment },
    { key: "employee", label: "Employee", rows: sections.byEmployee, note: `Top ${sections.byEmployee.length} employees by spend.` },
  ];

  return (
    <>
      <KpiGrid title="Spend" kpis={spendKpis} />
      <KpiGrid title="Payments & advances" kpis={moneyKpis} />

      <ChartCard
        title="Monthly spend"
        subtitle={`Line items by expense date · amounts in ${currency}`}
        action={
          peak && (
            <dl className="flex shrink-0 gap-5 text-right">
              <div>
                <dt className="text-[11px] font-medium uppercase tracking-wide text-slate-500">Highest month</dt>
                <dd className="text-sm font-semibold tabular-nums text-slate-900">
                  {peak.label} · {formatMoney(peak.primary, currency)}
                </dd>
              </div>
              <div className="hidden sm:block">
                <dt className="text-[11px] font-medium uppercase tracking-wide text-slate-500">Months with spend</dt>
                <dd className="text-sm font-semibold tabular-nums text-slate-900">
                  {activeMonths} of {sections.trend.length}
                </dd>
              </div>
            </dl>
          )
        }
      >
        <TrendChart points={sections.trend} currency={currency} mode="moneyBars" primaryLabel="Spend" countLabel="Line items" />
      </ChartCard>

      <BreakdownTabs title="Spend breakdown" subtitle="Where the money went · share of total spend" tabs={breakdownTabs} currency={currency} total={spend} />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <ChartCard title="Reports by status" subtitle="Share of reports, by count">
          <RankedList rows={sections.byStatus} currency={currency} shareBy="count" countNoun="reports" />
        </ChartCard>
        {advancesCard}
      </div>
    </>
  );
}

function KpiGrid({ title, kpis }) {
  return (
    <section aria-label={title}>
      <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">{title}</h2>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {kpis.map((k) => (
          <StatCard key={k.key} variant="detailed" title={k.title} value={k.value} subtitle={k.subtitle} icon={k.icon} accent={k.accent} />
        ))}
      </div>
    </section>
  );
}

import { useState } from "react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Cell,
  LabelList,
  ReferenceLine,
} from "recharts";
import { Landmark } from "lucide-react";
import SegmentedControl from "../../../../components/ui/SegmentedControl";
import FinanceSectionCard from "../components/SectionCard";
import { ChartLegend, TooltipRow, TooltipShell } from "../components/charts";
import QuickActions from "../components/QuickActions";
import SpendingByCategory from "../components/SpendingByCategory";
import { formatUsdCompact } from "../utils/currency";
import { CASH_FORECAST } from "../data/healthMockData";

const AXIS_TICK = { fontSize: 11, fill: "#64748b" };
const GRID = "#eef2f7";
const UP = "#059669";
const DOWN = "#dc2626";
const TOTAL = "#0A0082";

// ---------------------------------------------------------------------------
// Cash forecast — expected money in and out, and the net expected flow.
// Each bar is a [from, to] range so the steps work above and below zero.
// ---------------------------------------------------------------------------
function waterfallRows(f) {
  const afterVendors = f.collections - f.vendorBills;
  const net = afterVendors - f.reimbursements;
  const step = (from, to) => [Math.min(from, to), Math.max(from, to)];
  return [
    { label: "Customer receipts", range: step(0, f.collections), amount: f.collections, color: UP, note: "Invoices due from customers (AR)" },
    { label: "Vendor bills", range: step(f.collections, afterVendors), amount: -f.vendorBills, color: DOWN, note: "Bills due to vendors (AP)" },
    { label: "Reimbursements", range: step(afterVendors, net), amount: -f.reimbursements, color: DOWN, note: "Approved expense claims to pay" },
    { label: "Net expected flow", range: step(0, net), amount: net, color: net >= 0 ? TOTAL : DOWN, note: net >= 0 ? "More money in than out" : "More money out than in", total: true },
  ];
}

function WaterfallTooltip({ active, payload }) {
  if (!active || !payload?.length) return null;
  const row = payload[0].payload;
  return (
    <TooltipShell title={row.label}>
      <TooltipRow color={row.color} label={row.note} value={formatUsdCompact(row.amount)} bold={row.total} />
    </TooltipShell>
  );
}

function CashForecastCard() {
  const [horizon, setHorizon] = useState(CASH_FORECAST[0].key);
  const forecast = CASH_FORECAST.find((f) => f.key === horizon) ?? CASH_FORECAST[0];
  const rows = waterfallRows(forecast);
  const net = rows[rows.length - 1].amount;
  return (
    <FinanceSectionCard
      title="Cash forecast"
      subtitle={`Net expected flow in ${forecast.period}: ${formatUsdCompact(net, { signed: true })}`}
      icon={Landmark}
      action={
        <SegmentedControl
          label="Forecast horizon"
          value={horizon}
          onChange={setHorizon}
          options={CASH_FORECAST.map((f) => ({ key: f.key, label: f.label }))}
        />
      }
    >
      <div className="mb-2">
        <ChartLegend items={[{ label: "Money in", color: UP }, { label: "Money out", color: DOWN }, { label: "Net expected flow", color: TOTAL }]} />
      </div>
      <div className="min-h-[240px] flex-1" role="img" aria-label={`Cash forecast for ${forecast.period}: ${rows.map((r) => `${r.label} ${formatUsdCompact(r.amount)}`).join(", ")}`}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={rows} margin={{ top: 20, right: 4, left: 0, bottom: 0 }} barCategoryGap="28%">
            <CartesianGrid vertical={false} stroke={GRID} />
            <XAxis dataKey="label" tick={AXIS_TICK} tickLine={false} axisLine={false} dy={6} interval={0} />
            <YAxis tick={AXIS_TICK} tickLine={false} axisLine={false} width={56} tickFormatter={(v) => formatUsdCompact(v)} />
            <Tooltip cursor={{ fill: "rgba(10,0,130,0.04)" }} content={<WaterfallTooltip />} />
            <ReferenceLine y={0} stroke="#cbd5e1" />
            <Bar dataKey="range" radius={[4, 4, 4, 4]} maxBarSize={56} isAnimationActive={false}>
              {rows.map((r) => (
                <Cell key={r.label} fill={r.color} />
              ))}
              <LabelList dataKey="amount" position="top" formatter={(v) => formatUsdCompact(v, { signed: true })} style={{ fontSize: 11, fontWeight: 600, fill: "#334155" }} />
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </FinanceSectionCard>
  );
}

// ---------------------------------------------------------------------------
// Section body
// ---------------------------------------------------------------------------
export default function FinancialHealth({ quickActions = [], spending }) {
  return (
    <div>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <CashForecastCard />
        <div className="flex min-w-0 flex-col gap-4">
          <QuickActions actions={quickActions} />
          {spending && <SpendingByCategory spending={spending} className="flex-1" />}
        </div>
      </div>
    </div>
  );
}

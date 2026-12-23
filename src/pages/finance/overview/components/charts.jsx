import { useState } from "react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  LineChart,
  Line,
  PieChart,
  Pie,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Cell,
  LabelList,
  ReferenceLine,
} from "recharts";

/** Intranet brand colour — the default accent used across the app. */
export const BRAND = "#0A0082";
import { formatUsdCompact } from "../utils/currency";

const AXIS_TICK = { fontSize: 11, fill: "#64748b" };
const GRID = "#eef2f7";
const CURSOR = { fill: "rgba(10,0,130,0.04)" };
const DIM_OPACITY = 0.35;
const LINE_CURSOR = { stroke: "#cbd5e1", strokeDasharray: "3 3" };

// ---------------------------------------------------------------------------
// Legend & tooltip
// ---------------------------------------------------------------------------
export function ChartLegend({ items }) {
  return (
    <ul className="flex flex-wrap items-center gap-x-4 gap-y-1" aria-label="Legend">
      {items.map((it) => (
        <li key={it.label} className="flex items-center gap-1.5 text-xs text-slate-600">
          {it.type === "line" ? (
            <span className="h-0.5 w-3.5 rounded-full" style={{ backgroundColor: it.color }} aria-hidden="true" />
          ) : (
            <span className="h-2.5 w-2.5 rounded-[3px]" style={{ backgroundColor: it.color }} aria-hidden="true" />
          )}
          {it.label}
        </li>
      ))}
    </ul>
  );
}

export function TooltipShell({ title, children, footer }) {
  return (
    <div className="min-w-[190px] rounded-xl border border-slate-200 bg-white p-3 text-xs shadow-lg">
      <p className="mb-1.5 font-semibold text-slate-900">{title}</p>
      {children}
      {footer && <div className="mt-2 border-t border-slate-100 pt-2">{footer}</div>}
    </div>
  );
}

export function TooltipRow({ color, label, value, bold }) {
  return (
    <p className={`flex items-center justify-between gap-4 py-0.5 ${bold ? "font-semibold text-slate-900" : "text-slate-600"}`}>
      <span className="flex items-center gap-1.5">
        {color && <span className="h-2 w-2 rounded-[2px]" style={{ backgroundColor: color }} aria-hidden="true" />}
        {label}
      </span>
      <span className="font-medium tabular-nums text-slate-900">{value}</span>
    </p>
  );
}

const monthTitle = (row) => `${row.label.replace("*", "")}${row.partial ? " · month to date" : ""}`;

// ---------------------------------------------------------------------------
// Monthly bar chart (grouped or stacked). Months outside the selected period
// are drawn faded; the chart always shows ≥ 6 months of context.
// ---------------------------------------------------------------------------
function MonthlyTooltip({ active, payload, series, stacked, footer }) {
  if (!active || !payload?.length) return null;
  const row = payload[0].payload;
  const total = series.reduce((s, x) => s + (row[x.key] ?? 0), 0);
  return (
    <TooltipShell
      title={monthTitle(row)}
      footer={footer ? footer(row) : stacked ? <TooltipRow label="Total" value={formatUsdCompact(total)} bold /> : null}
    >
      {series.map((s) => (
        <TooltipRow key={s.key} color={s.color} label={s.name} value={formatUsdCompact(row[s.key] ?? 0)} />
      ))}
      {!row.selected && <p className="mt-1.5 text-[11px] text-slate-400">Outside the selected period</p>}
    </TooltipShell>
  );
}

export function MonthlyBarChart({ data, series, stacked = false, height = 240, ariaLabel, footer }) {
  // Month under the mouse is drawn at full strength, like the selected months.
  const [hovered, setHovered] = useState(null);
  const onMove = (state) => {
    const i = state?.isTooltipActive ? Number(state.activeTooltipIndex) : NaN;
    setHovered(Number.isInteger(i) ? i : null);
  };
  return (
    <div style={{ height }} role="img" aria-label={ariaLabel}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 4, left: 0, bottom: 0 }} barGap={2} barCategoryGap="28%" onMouseMove={onMove} onMouseLeave={() => setHovered(null)}>
          <CartesianGrid vertical={false} stroke={GRID} />
          <XAxis dataKey="label" tick={AXIS_TICK} tickLine={false} axisLine={false} dy={6} interval="preserveStartEnd" minTickGap={8} />
          <YAxis tick={AXIS_TICK} tickLine={false} axisLine={false} width={56} tickFormatter={(v) => formatUsdCompact(v)} />
          <Tooltip cursor={CURSOR} content={<MonthlyTooltip series={series} stacked={stacked} footer={footer} />} />
          {series.map((s, i) => (
            <Bar isAnimationActive={false}
              key={s.key}
              dataKey={s.key}
              name={s.name}
              fill={s.color}
              stackId={stacked ? "stack" : undefined}
              radius={stacked ? (i === series.length - 1 ? [4, 4, 0, 0] : [0, 0, 0, 0]) : [4, 4, 0, 0]}
              maxBarSize={stacked ? 28 : 18}
              stroke={stacked ? "#fff" : undefined}
              strokeWidth={stacked ? 1 : 0}
            >
              {data.map((row, idx) => (
                <Cell key={row.key} fillOpacity={row.selected || idx === hovered ? 1 : DIM_OPACITY} />
              ))}
            </Bar>
          ))}
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Cash flow: inflow & outflow bars with net cash flow line (one shared axis).
// ---------------------------------------------------------------------------
function CashFlowTooltip({ active, payload, colors }) {
  if (!active || !payload?.length) return null;
  const row = payload[0].payload;
  const netText = formatUsdCompact(row.net, { signed: true });
  return (
    <TooltipShell
      title={monthTitle(row)}
      footer={!row.selected ? <p className="text-[11px] text-slate-400">Outside the selected period</p> : null}
    >
      <TooltipRow color={colors.inflow} label="Collections (in)" value={formatUsdCompact(row.inflow)} />
      <TooltipRow color={colors.outflow} label="Payments (out)" value={formatUsdCompact(row.outflow)} />
      <p className="pl-3.5 text-[11px] text-slate-400">
        Vendors {formatUsdCompact(row.vendorPayments)} · Reimbursements {formatUsdCompact(row.reimbursements)}
      </p>
      {/* Net cash flow, shown like the rows above, with the calculation underneath. */}
      <p className="mt-1.5 flex items-center justify-between gap-4 border-t border-slate-100 pt-1.5 font-semibold">
        <span className="flex items-center gap-1.5 text-slate-900">
          <span className="h-0.5 w-2.5 rounded-full" style={{ backgroundColor: colors.net }} aria-hidden="true" />
          Net cash flow (in − out)
        </span>
        <span className={`tabular-nums ${row.net >= 0 ? "text-emerald-700" : "text-red-600"}`}>{netText}</span>
      </p>
      <p className="pl-4 text-[11px] text-slate-400">
        {formatUsdCompact(row.inflow)} − {formatUsdCompact(row.outflow)}
      </p>
    </TooltipShell>
  );
}

/** Point marker that fades for months outside the selected period. */
function MonthDot({ cx, cy, payload, stroke }) {
  if (cx == null || cy == null) return null;
  return <circle cx={cx} cy={cy} r={3} fill="#fff" stroke={stroke} strokeWidth={2} opacity={payload?.selected === false ? DIM_OPACITY : 1} />;
}

export function CashFlowChart({ data, colors, height = 240 }) {
  const line = (key, name, color, extra = {}) => (
    <Line
      key={key}
      isAnimationActive={false}
      dataKey={key}
      name={name}
      type="monotone"
      stroke={color}
      strokeWidth={2}
      dot={<MonthDot stroke={color} />}
      activeDot={{ r: 5, strokeWidth: 2, stroke: "#fff", fill: color }}
      {...extra}
    />
  );
  return (
    <div style={{ height }} role="img" aria-label="Monthly cash inflow, outflow and net cash flow">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke={GRID} />
          <XAxis dataKey="label" tick={AXIS_TICK} tickLine={false} axisLine={false} dy={6} interval="preserveStartEnd" minTickGap={8} />
          <YAxis tick={AXIS_TICK} tickLine={false} axisLine={false} width={56} tickFormatter={(v) => formatUsdCompact(v)} />
          <ReferenceLine y={0} stroke="#cbd5e1" />
          <Tooltip cursor={LINE_CURSOR} content={<CashFlowTooltip colors={colors} />} />
          {line("inflow", "Collections", colors.inflow)}
          {line("outflow", "Payments", colors.outflow)}
          {line("net", "Net cash flow", colors.net, { strokeDasharray: "5 4" })}
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Donut: share of a whole with the total in the centre.
// ---------------------------------------------------------------------------
function DonutTooltip({ active, payload, total }) {
  if (!active || !payload?.length) return null;
  const d = payload[0].payload;
  if (d.empty) return null;
  return (
    <TooltipShell title={d.label}>
      <TooltipRow color={d.color} label="Amount" value={formatUsdCompact(d.value)} />
      <TooltipRow label="Share of chart" value={`${total ? ((d.value / total) * 100).toFixed(1) : 0}%`} />
    </TooltipShell>
  );
}

/** Donut with one slice per segment and their total in the centre; hover a slice to see its figures. */
export function DonutChart({ segments, size = 128, ariaLabel, centerLabel = "Total", centerValue }) {
  const data = segments.filter((s) => s.value > 0);
  const empty = data.length === 0;
  const slices = empty ? [{ label: "None", value: 1, color: "#e2e8f0", empty: true }] : data;
  const total = data.reduce((sum, x) => sum + x.value, 0);
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }} role="img" aria-label={ariaLabel}>
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <Tooltip
            content={<DonutTooltip total={total} />}
            allowEscapeViewBox={{ x: true, y: true }}
            wrapperStyle={{ zIndex: 30, pointerEvents: "none" }}
          />
          <Pie
            isAnimationActive={false}
            data={slices}
            dataKey="value"
            nameKey="label"
            innerRadius="62%"
            outerRadius="100%"
            paddingAngle={slices.length > 1 ? 2 : 0}
            stroke="none"
            startAngle={90}
            endAngle={-270}
          >
            {slices.map((s) => (
              <Cell key={s.label} fill={s.color} className="cursor-pointer outline-none transition-opacity hover:opacity-80" />
            ))}
          </Pie>
        </PieChart>
      </ResponsiveContainer>
      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center" aria-hidden="true">
        <span className={`${size < 110 ? "text-[9px]" : "text-[10px]"} font-medium uppercase tracking-wider text-slate-400`}>{centerLabel}</span>
        <span className={`font-heading ${centerValue ? "text-[10px]" : size < 110 ? "text-[11px]" : "text-sm"} font-semibold tabular-nums text-slate-900`}>{centerValue ?? formatUsdCompact(total)}</span>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Horizontal charts for ranked rows (top customers / vendors) and budget use.
// One row per item with the name on the left axis, a hover tooltip, and a
// click on the bar or the name to act on the row. A visually hidden list of
// buttons keeps the same actions reachable by keyboard and screen readers.
// ---------------------------------------------------------------------------
const ROW_HEIGHT = 38;
const NAME_AXIS_WIDTH = 150;
/** Wider name column for customer / vendor names, so full names fit (e.g. "Meridian Hospitality Group"). */
const PARTY_AXIS_WIDTH = 200;

/** Left-axis name label; clickable when the chart has a row action. */
function NameTick({ x, y, payload, onSelect, maxChars = 22 }) {
  const name = String(payload?.value ?? "");
  const text = name.length > maxChars ? `${name.slice(0, maxChars - 1)}…` : name;
  return (
    <g
      transform={`translate(${x},${y})`}
      onClick={onSelect ? () => onSelect(payload.index) : undefined}
      style={onSelect ? { cursor: "pointer" } : undefined}
    >
      <title>{name}</title>
      <text x={-10} y={0} dy={4} textAnchor="end" fontSize={12.5} fill="#334155">
        {text}
      </text>
    </g>
  );
}

function RowActions({ rows, keyOf, describe, onRowClick }) {
  if (!onRowClick) return null;
  return (
    <ul className="sr-only">
      {rows.map((r) => (
        <li key={keyOf(r)}>
          <button type="button" onClick={() => onRowClick(r)}>
            {describe(r)}
          </button>
        </li>
      ))}
    </ul>
  );
}

function RankedTooltip({ active, payload, segments, formatValue }) {
  if (!active || !payload?.length) return null;
  const row = payload[0].payload;
  return (
    <TooltipShell title={row.label} footer={<TooltipRow label="Total outstanding" value={formatValue(row.total)} bold />}>
      {segments.map((s) => (
        <TooltipRow key={s.key} color={s.color} label={s.label} value={formatValue(row[s.key] ?? 0)} />
      ))}
    </TooltipShell>
  );
}

/**
 * Horizontal stacked bar chart, largest first: one bar per row split into
 * `segments` (e.g. not yet due + overdue), with the total written at the bar end.
 */
export function RankedBarChart({ rows, segments, valueOf, formatValue = formatUsdCompact, onRowClick, rowActionLabel = "View", max = 8, ariaLabel }) {
  const shown = rows.slice(0, max).map((r) => ({ ...r, total: valueOf(r) }));
  const select = onRowClick ? (i) => shown[i] && onRowClick(shown[i]) : undefined;
  const lastKey = segments[segments.length - 1].key;
  return (
    <div>
      <div style={{ height: shown.length * ROW_HEIGHT + 12 }} role="img" aria-label={ariaLabel}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={shown} layout="vertical" margin={{ top: 4, right: 60, bottom: 4, left: 0 }} barCategoryGap="34%" barSize={8}>
            <CartesianGrid horizontal={false} stroke={GRID} />
            <XAxis type="number" hide domain={[0, "dataMax"]} />
            <YAxis
              type="category"
              dataKey="label"
              width={PARTY_AXIS_WIDTH}
              axisLine={false}
              tickLine={false}
              interval={0}
              tick={<NameTick onSelect={select} maxChars={30} />}
            />
            <Tooltip cursor={CURSOR} content={<RankedTooltip segments={segments} formatValue={formatValue} />} />
            {segments.map((s) => (
              <Bar
                key={s.key}
                dataKey={s.key}
                name={s.label}
                stackId="total"
                fill={s.color}
                stroke="#fff"
                strokeWidth={1}
                radius={s.key === lastKey ? [0, 4, 4, 0] : 0}
                cursor={select ? "pointer" : undefined}
                onClick={select ? (_, i) => select(i) : undefined}
                isAnimationActive={false}
              >
                {s.key === lastKey && (
                  <LabelList
                    dataKey="total"
                    position="right"
                    offset={8}
                    formatter={(v) => formatValue(v)}
                    style={{ fontSize: 12, fontWeight: 600, fill: "#0f172a" }}
                  />
                )}
              </Bar>
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>
      <RowActions
        rows={shown}
        keyOf={(r) => r.id ?? r.label}
        onRowClick={onRowClick}
        describe={(r) => `${r.label}: ${formatValue(r.total)}. ${rowActionLabel}`}
      />
    </div>
  );
}

/** Budget-use status: bar colour and label (shown with the % and in the tooltip, never colour alone). */
export const BUDGET_STATUS = {
  ok: { color: BRAND, label: "Within budget" },
  near: { color: "#f59e0b", label: "Near limit (90%+)" },
  over: { color: "#dc2626", label: "Over budget" },
};
export const BUDGET_TRACK = "#e2e8f0";
export const BUDGET_MARK = "#334155";
const budgetStatus = (pct) => (pct > 100 ? "over" : pct >= 90 ? "near" : "ok");

/**
 * One bullet. The bar's value is `extent` = max(spent, budget), so `width / extent`
 * is pixels per rupee: budget track, thinner spent bar, and a tick at the budget line.
 */
function BulletShape({ x, y, width, height, payload }) {
  if (!payload || !payload.extent) return null;
  const k = width / payload.extent;
  const budgetW = payload.budget * k;
  const spentW = payload.actual * k;
  const trackH = Math.min(height, 9);
  const barH = Math.max(4, Math.round(trackH * 0.5));
  const cy = y + height / 2;
  const color = BUDGET_STATUS[budgetStatus(payload.usedPct)].color;
  return (
    <g>
      <rect x={x} y={cy - trackH / 2} width={Math.max(0, budgetW)} height={trackH} rx={3} fill={BUDGET_TRACK} />
      <rect x={x} y={cy - barH / 2} width={Math.max(0, spentW)} height={barH} rx={2} fill={color} />
      {payload.budget > 0 && <rect x={x + budgetW - 1} y={cy - trackH / 2 - 3} width={2} height={trackH + 6} rx={1} fill={BUDGET_MARK} />}
    </g>
  );
}

function BudgetTooltip({ active, payload }) {
  if (!active || !payload?.length) return null;
  const r = payload[0].payload;
  const st = BUDGET_STATUS[budgetStatus(r.usedPct)];
  const diff = r.actual - r.budget;
  return (
    <TooltipShell
      title={r.department}
      footer={
        <p className="flex items-center gap-1.5 font-medium text-slate-700">
          <span className="h-2 w-2 rounded-full" style={{ backgroundColor: st.color }} aria-hidden="true" />
          {st.label} · {Math.round(r.usedPct)}% used
        </p>
      }
    >
      <TooltipRow color={st.color} label="Spent" value={formatUsdCompact(r.actual)} />
      <TooltipRow color={BUDGET_TRACK} label="Budget" value={formatUsdCompact(r.budget)} />
      <TooltipRow label={diff > 0 ? "Over by" : "Remaining"} value={formatUsdCompact(Math.abs(diff))} />
      {r.claims !== undefined && <TooltipRow label="Claims" value={r.claims.toLocaleString("en-US")} />}
    </TooltipShell>
  );
}

/** % used after each bullet; red / amber text only when over or near the limit. */
function BudgetPctLabel({ x, y, width, height, value }) {
  if (value === undefined || value === null) return null;
  const status = budgetStatus(value);
  const fill = status === "over" ? "#b91c1c" : status === "near" ? "#b45309" : "#475569";
  return (
    <text x={x + width + 8} y={y + height / 2} dy={4} fontSize={12} fontWeight={600} fill={fill}>
      {Math.round(value)}%
    </text>
  );
}

/**
 * Bullet chart: spent vs budget per department. The grey track is the budget,
 * the coloured bar is what was spent (it runs past the tick when over budget).
 */
export function BudgetBulletChart({ rows, onRowClick, ariaLabel = "Department spending against budget" }) {
  const data = rows.map((r) => ({ ...r, extent: Math.max(r.actual, r.budget) }));
  const top = Math.max(1, ...data.map((r) => r.extent));
  const select = onRowClick ? (i) => rows[i] && onRowClick(rows[i]) : undefined;
  return (
    <div>
      <div style={{ height: data.length * ROW_HEIGHT + 12 }} role="img" aria-label={ariaLabel}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} layout="vertical" margin={{ top: 4, right: 52, bottom: 4, left: 0 }} barCategoryGap="22%">
            <CartesianGrid horizontal={false} stroke={GRID} />
            <XAxis type="number" hide domain={[0, top]} />
            <YAxis
              type="category"
              dataKey="department"
              width={NAME_AXIS_WIDTH}
              axisLine={false}
              tickLine={false}
              interval={0}
              tick={<NameTick onSelect={select} />}
            />
            <Tooltip cursor={CURSOR} content={<BudgetTooltip />} />
            <Bar
              dataKey="extent"
              shape={BulletShape}
              cursor={select ? "pointer" : undefined}
              onClick={select ? (_, i) => select(i) : undefined}
              isAnimationActive={false}
            >
              <LabelList dataKey="usedPct" content={BudgetPctLabel} />
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
      <RowActions
        rows={rows}
        keyOf={(r) => r.department}
        onRowClick={onRowClick}
        describe={(r) => `${r.department}: ${Math.round(r.usedPct)}% of budget used. Filter by department`}
      />
    </div>
  );
}

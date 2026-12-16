import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceDot,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { useTheme } from "styled-components";

import {
  compactNumber,
  formatDate,
  formatMoney,
  formatShortDate,
  shortMonth,
  toPlotNumber,
} from "../lib/format";
import { t } from "../i18n";
import type { Theme } from "../theme";
import type {
  CashflowMonth,
  MonthPace,
  Projection,
  Transfer,
} from "../lib/types";

export const NATURE_ORDER = [
  "essential",
  "discretionary",
  "setup",
  "fixed",
  "fee",
] as const;

// Recharts is styled through props, not CSS — these read from the theme.
// contentStyle is the wrapper; itemStyle / labelStyle carry the text colour
// (Recharts defaults them to black otherwise).
const tooltip = (theme: Theme) => ({
  contentStyle: {
    background: theme.color.surfaceRaised,
    border: `1px solid ${theme.color.border}`,
    borderRadius: 6,
    color: theme.color.text,
    fontSize: 12,
    fontFamily: theme.font.mono,
    padding: "6px 10px",
  },
  itemStyle: { color: theme.color.text, padding: 0 },
  labelStyle: { color: theme.color.textMuted, marginBottom: 2 },
  cursor: { stroke: theme.color.border, fill: theme.color.surfaceRaised },
});

// Quiet axes: no axis line, no tick marks, faint labels.
const axis = (theme: Theme) => ({
  stroke: theme.color.textFaint,
  fontSize: theme.chart.axisFont,
  fontFamily: theme.font.mono,
  tickLine: false,
  axisLine: false,
});

const grid = (theme: Theme) => ({
  stroke: theme.color.borderSoft,
  vertical: false,
});

const usd = (v: number | string) => formatMoney(String(v));

// --------------------------------------------------------------- month pace

/** This month's cumulative pace spend against the plan's straight line to
 *  the monthly ceiling. Where the solid line sits above the dashed one you
 *  are ahead of plan. */
export function MonthPaceChart({
  data,
  height,
}: {
  data: MonthPace;
  height?: number;
}) {
  const theme = useTheme();
  const points = data.days.map((d) => ({
    date: d.date,
    spent:
      d.cumulative_usd === null ? null : toPlotNumber(d.cumulative_usd),
    plan: toPlotNumber(d.pace_usd),
  }));
  const last = [...points].reverse().find((p) => p.spent !== null);
  const over = last != null && last.spent! > last.plan;
  const line = over ? theme.color.danger : theme.color.success;

  return (
    <ResponsiveContainer width="100%" height={height ?? theme.chart.heightSm}>
      <ComposedChart
        data={points}
        margin={{ top: 8, right: 8, bottom: 0, left: 0 }}
      >
        <defs>
          <linearGradient id="pace" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={line} stopOpacity={0.28} />
            <stop offset="100%" stopColor={line} stopOpacity={0} />
          </linearGradient>
        </defs>
        <CartesianGrid {...grid(theme)} />
        <XAxis
          dataKey="date"
          {...axis(theme)}
          tickFormatter={(d: string) => String(Number(d.slice(8, 10)))}
          interval="preserveStartEnd"
          minTickGap={24}
        />
        <YAxis
          {...axis(theme)}
          width={theme.chart.axisWidth}
          tickFormatter={compactNumber}
        />
        <Tooltip
          {...tooltip(theme)}
          formatter={(v, name) => [usd(v as number), name]}
          labelFormatter={(l) => formatDate(String(l))}
        />
        <ReferenceLine
          y={toPlotNumber(data.monthly_ceiling_usd)}
          stroke={theme.color.textFaint}
          strokeDasharray="2 4"
          label={{
            value: t("charts.ceiling"),
            position: "insideTopLeft",
            fill: theme.color.textFaint,
            fontSize: 10,
          }}
        />
        <Line
          type="linear"
          dataKey="plan"
          name={t("charts.plan")}
          stroke={theme.color.textFaint}
          strokeDasharray="4 4"
          strokeWidth={1.5}
          dot={false}
          activeDot={false}
        />
        <Area
          type="stepAfter"
          dataKey="spent"
          name={t("charts.spent")}
          stroke={line}
          strokeWidth={2}
          fill="url(#pace)"
          connectNulls={false}
          dot={false}
        />
      </ComposedChart>
    </ResponsiveContainer>
  );
}

// ---------------------------------------------------------------- projection

export function ProjectionChart({
  data,
  height,
}: {
  data: Projection;
  height?: number;
}) {
  const theme = useTheme();
  const points = data.points.map((p) => ({
    date: p.date,
    balance: toPlotNumber(p.balance_usd),
  }));
  const zero = data.zero_crossing_date;
  const zeroPoint = zero
    ? points.find((p) => p.date >= zero) ?? points[points.length - 1]
    : null;

  return (
    <ResponsiveContainer width="100%" height={height ?? theme.chart.height}>
      <AreaChart data={points} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
        <defs>
          <linearGradient id="proj" x1="0" y1="0" x2="0" y2="1">
            <stop
              offset="0%"
              stopColor={theme.color.primary}
              stopOpacity={0.3}
            />
            <stop
              offset="100%"
              stopColor={theme.color.primary}
              stopOpacity={0}
            />
          </linearGradient>
        </defs>
        <CartesianGrid {...grid(theme)} />
        <XAxis
          dataKey="date"
          {...axis(theme)}
          tickFormatter={shortMonth}
          minTickGap={40}
        />
        <YAxis
          {...axis(theme)}
          width={theme.chart.axisWidth}
          tickFormatter={compactNumber}
        />
        <Tooltip
          {...tooltip(theme)}
          formatter={(v) => [usd(v as number), t("charts.balance")]}
          labelFormatter={(l) => formatDate(String(l))}
        />
        <ReferenceLine y={0} stroke={theme.color.border} />
        {data.committed_costs.map((c) => (
          <ReferenceLine
            key={`${c.due_date}-${c.label}`}
            x={
              points.find((p) => p.date >= c.due_date)?.date ?? c.due_date
            }
            stroke={theme.color.warning}
            strokeOpacity={0.6}
            strokeDasharray="3 3"
          />
        ))}
        <Area
          type="monotone"
          dataKey="balance"
          stroke={theme.color.primary}
          strokeWidth={2}
          fill="url(#proj)"
        />
        {zeroPoint && (
          <ReferenceDot
            x={zeroPoint.date}
            y={0}
            r={5}
            fill={theme.color.danger}
            stroke="none"
          />
        )}
      </AreaChart>
    </ResponsiveContainer>
  );
}

// ------------------------------------------------------------------ cashflow

export function CashflowChart({
  months,
  height,
}: {
  months: CashflowMonth[];
  height?: number;
}) {
  const theme = useTheme();
  const data = months.map((m) => ({
    month: m.month,
    essential: toPlotNumber(m.essential),
    discretionary: toPlotNumber(m.discretionary),
    setup: toPlotNumber(m.setup),
    fixed: toPlotNumber(m.fixed),
    uncategorized: toPlotNumber(m.uncategorized ?? "0"),
    fee: toPlotNumber(m.fee),
  }));

  return (
    <ResponsiveContainer width="100%" height={height ?? theme.chart.height}>
      <BarChart
        data={data}
        margin={{ top: 8, right: 8, bottom: 0, left: 0 }}
        barCategoryGap="28%"
      >
        <CartesianGrid {...grid(theme)} />
        <XAxis dataKey="month" {...axis(theme)} tickFormatter={shortMonth} />
        <YAxis
          {...axis(theme)}
          width={theme.chart.axisWidth}
          tickFormatter={compactNumber}
        />
        <Tooltip
          {...tooltip(theme)}
          formatter={(v, name) => [usd(v as number), name]}
          labelFormatter={(l) => shortMonth(String(l))}
        />
        {NATURE_ORDER.map((nature) => (
          <Bar
            key={nature}
            dataKey={nature}
            name={t(`common.nature.${nature}`)}
            stackId="spend"
            fill={theme.nature[nature]}
            radius={0}
          />
        ))}
        <Bar
          dataKey="uncategorized"
          name={t("common.nature.uncategorized")}
          stackId="spend"
          fill={theme.color.textFaint}
          radius={[2, 2, 0, 0]}
        />
      </BarChart>
    </ResponsiveContainer>
  );
}

// ------------------------------------------------------------------ transfers

export function TransferCostChart({ transfers }: { transfers: Transfer[] }) {
  const theme = useTheme();
  const ordered = [...transfers].sort((a, b) => a.date.localeCompare(b.date));
  let running = 0;
  const data = ordered.map((t) => {
    running += toPlotNumber(t.fx_cost_usd);
    return { date: t.date, cumulative: Number(running.toFixed(2)) };
  });

  if (data.length === 0) return null;

  return (
    <ResponsiveContainer width="100%" height={theme.chart.heightSm}>
      <AreaChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
        <defs>
          <linearGradient id="fxcost" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={theme.color.warning} stopOpacity={0.3} />
            <stop offset="100%" stopColor={theme.color.warning} stopOpacity={0} />
          </linearGradient>
        </defs>
        <CartesianGrid {...grid(theme)} />
        <XAxis
          dataKey="date"
          {...axis(theme)}
          tickFormatter={formatShortDate}
          minTickGap={40}
        />
        <YAxis
          {...axis(theme)}
          width={theme.chart.axisWidth}
          tickFormatter={compactNumber}
        />
        <Tooltip
          {...tooltip(theme)}
          formatter={(v) => [usd(v as number), t("charts.cumulativeFx")]}
          labelFormatter={(l) => formatDate(String(l))}
        />
        <Area
          type="stepAfter"
          dataKey="cumulative"
          stroke={theme.color.warning}
          strokeWidth={2}
          fill="url(#fxcost)"
        />
      </AreaChart>
    </ResponsiveContainer>
  );
}

/** FX cost of each currency conversion (same-currency moves like ATM
 *  withdrawals have no FX cost and are left out). */
export function ConversionCostChart({ transfers }: { transfers: Transfer[] }) {
  const theme = useTheme();
  const data = [...transfers]
    .filter((t) => t.currency_out !== t.currency_in)
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((t) => ({
      label: `${formatShortDate(t.date)}${t.provider ? ` · ${t.provider}` : ""}`,
      cost: toPlotNumber(t.fx_cost_usd),
    }));

  if (data.length === 0) return null;

  return (
    <ResponsiveContainer width="100%" height={theme.chart.heightSm}>
      <BarChart
        data={data}
        margin={{ top: 8, right: 8, bottom: 0, left: 0 }}
        barCategoryGap="30%"
      >
        <CartesianGrid {...grid(theme)} />
        <XAxis dataKey="label" {...axis(theme)} minTickGap={16} />
        <YAxis
          {...axis(theme)}
          width={theme.chart.axisWidth}
          tickFormatter={compactNumber}
        />
        <Tooltip
          {...tooltip(theme)}
          formatter={(v) => [usd(v as number), t("charts.fxCost")]}
        />
        <Bar dataKey="cost" fill={theme.color.warningFill} radius={[2, 2, 0, 0]} />
      </BarChart>
    </ResponsiveContainer>
  );
}

// Small, chart-like dashboard widgets drawn with plain styled divs. Bar
// widths come from toPlotNumber — display geometry only; every figure shown
// as text is the server's own string.

import { useState } from "react";
import styled, { useTheme } from "styled-components";

import { t, useT } from "../i18n";
import { formatMoney, toPlotNumber } from "../lib/format";
import type { BudgetLine, CategorySpend, DashboardOverview } from "../lib/types";
import type { Theme } from "../theme";

const pct = (part: number, whole: number) =>
  whole > 0 ? Math.max(0, Math.min(100, (part / whole) * 100)) : 0;

// ---------------------------------------------------------------- primitives

const Track = styled.div<{ $h?: string }>`
  position: relative;
  height: ${({ $h }) => $h ?? "0.375rem"};
  border-radius: 2px;
  background: ${({ theme }) => theme.color.dayFuture};
  overflow: hidden;
`;

const Fill = styled.div<{ $pct: number; $color: string }>`
  height: 100%;
  width: ${({ $pct }) => $pct}%;
  background: ${({ $color }) => $color};
  border-radius: inherit;
  transition: width ${({ theme }) => theme.transition.base};
`;

const Dot = styled.span<{ $color: string }>`
  flex: none;
  width: 0.5rem;
  height: 0.5rem;
  border-radius: ${({ theme }) => theme.radius.pill};
  background: ${({ $color }) => $color};
`;

const Num = styled.span`
  font-family: ${({ theme }) => theme.font.mono};
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
`;

const Faint = styled.span`
  font-family: ${({ theme }) => theme.font.mono};
  color: ${({ theme }) => theme.color.textFaint};
  font-size: ${({ theme }) => theme.fontSize.xs};
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
`;

const MoreButton = styled.button`
  align-self: flex-start;
  border: none;
  background: none;
  padding: 0;
  color: ${({ theme }) => theme.color.textMuted};
  font-size: ${({ theme }) => theme.fontSize.xs};
  cursor: pointer;

  &:hover {
    color: ${({ theme }) => theme.color.text};
  }
`;

// -------------------------------------------------------------- categories

const CatList = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.space.md};
`;

const CatRow = styled.div`
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: ${({ theme }) => `${theme.space.xs} ${theme.space.md}`};
  font-size: ${({ theme }) => theme.fontSize.sm};
`;

const CatName = styled.span`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.space.sm};
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
`;

const CatBar = styled.div`
  grid-column: 1 / -1;
`;

function categoryColor(row: CategorySpend, index: number, theme: Theme) {
  return row.color || theme.chartPalette[index % theme.chartPalette.length];
}

/** Ranked horizontal bars: where this month's money went. Bars are scaled
 *  to the largest category; the faint figure is its share of the total. */
export function CategoryBars({
  rows,
  limit = 7,
}: {
  rows: CategorySpend[];
  limit?: number;
}) {
  const theme = useTheme();
  useT();
  const [expanded, setExpanded] = useState(false);
  const positive = rows.filter((r) => toPlotNumber(r.amount_usd) > 0);
  const values = positive.map((r) => toPlotNumber(r.amount_usd));
  const max = Math.max(0, ...values);
  const total = values.reduce((s, v) => s + v, 0);
  const shown = expanded ? positive : positive.slice(0, limit);

  return (
    <CatList>
      {shown.map((r, i) => {
        const v = toPlotNumber(r.amount_usd);
        const color = categoryColor(r, i, theme);
        return (
          <CatRow key={r.category_id ?? "none"}>
            <CatName>
              <Dot $color={color} />
              {r.category_id === null ? t("common.uncategorized") : r.name}
            </CatName>
            <span>
              <Num>{formatMoney(r.amount_usd)}</Num>{" "}
              <Faint>{pct(v, total).toFixed(0)}%</Faint>
            </span>
            <CatBar>
              <Track $h="0.25rem">
                <Fill $pct={pct(v, max)} $color={color} />
              </Track>
            </CatBar>
          </CatRow>
        );
      })}
      {positive.length > limit && (
        <MoreButton type="button" onClick={() => setExpanded((e) => !e)}>
          {expanded
            ? t("dashboard.showLess")
            : t("dashboard.showMore", { count: positive.length - limit })}
        </MoreButton>
      )}
    </CatList>
  );
}

// -------------------------------------------------------------- allocation

const StackedTrack = styled.div`
  display: flex;
  gap: 2px;
  height: 0.75rem;
  border-radius: ${({ theme }) => theme.radius.pill};
  overflow: hidden;
  background: ${({ theme }) => theme.color.surfaceRaised};
`;

const Segment = styled.div<{ $pct: number; $color: string }>`
  flex: 0 0 ${({ $pct }) => $pct}%;
  background: ${({ $color }) => $color};
`;

const Legend = styled.div`
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 9.5rem), 1fr));
  gap: ${({ theme }) => theme.space.md};
  margin-top: ${({ theme }) => theme.space.lg};
`;

const LegendItem = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.space.xxs};
  font-size: ${({ theme }) => theme.fontSize.xs};
  color: ${({ theme }) => theme.color.textMuted};
`;

const LegendLabel = styled.span`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.space.sm};
`;

const LegendValue = styled(Num)<{ $negative?: boolean }>`
  font-size: ${({ theme }) => theme.fontSize.md};
  font-weight: ${({ theme }) => theme.fontWeight.semibold};
  color: ${({ theme, $negative }) =>
    $negative ? theme.color.danger : theme.color.text};
`;

export interface SplitPart {
  key: string;
  label: string;
  /** API money string, shown as text. */
  value: string;
  currency?: string;
  color: string;
}

/** A single stacked bar with a legend. Segments are sized against the sum of
 *  the parts, or against ``total`` when given (the unfilled rest of the
 *  track is then "everything else"). */
export function SplitBar({
  parts,
  total,
}: {
  parts: SplitPart[];
  total?: string;
}) {
  const plotted = parts.map((p) => Math.max(0, toPlotNumber(p.value)));
  const whole =
    total !== undefined
      ? toPlotNumber(total)
      : plotted.reduce((s, v) => s + v, 0);

  return (
    <div>
      <StackedTrack>
        {parts.map((p, i) =>
          plotted[i] > 0 ? (
            <Segment
              key={p.key}
              $pct={pct(plotted[i], whole)}
              $color={p.color}
              title={`${p.label}: ${formatMoney(p.value, p.currency)}`}
            />
          ) : null,
        )}
      </StackedTrack>
      <Legend>
        {parts.map((p) => (
          <LegendItem key={p.key}>
            <LegendLabel>
              <Dot $color={p.color} />
              {p.label}
            </LegendLabel>
            <LegendValue $negative={p.value.startsWith("-")}>
              {formatMoney(p.value, p.currency)}
            </LegendValue>
          </LegendItem>
        ))}
      </Legend>
    </div>
  );
}

/** Net worth split into what is spoken for (reserve, committed costs,
 *  recurring bills) and what is actually free to spend until year end. */
export function AllocationBar({ o }: { o: DashboardOverview }) {
  const theme = useTheme();
  return (
    <SplitBar
      parts={[
        {
          key: "reserve",
          label: t("dashboard.reserve"),
          value: o.emergency_reserve_usd,
          color: theme.allocation.reserve,
        },
        {
          key: "committed",
          label: t("dashboard.committed"),
          value: o.future_committed_costs_usd,
          color: theme.allocation.committed,
        },
        {
          key: "recurring",
          label: t("dashboard.recurring"),
          value: o.future_recurring_costs_usd,
          color: theme.allocation.recurring,
        },
        {
          key: "free",
          label: t("dashboard.free"),
          value: o.available_usd,
          color: theme.allocation.free,
        },
      ]}
    />
  );
}

// ------------------------------------------------------------------ budget

const BudgetList = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.space.md};
`;

const BudgetRow = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.space.xs};
  font-size: ${({ theme }) => theme.fontSize.sm};
`;

const BudgetTop = styled.div`
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  gap: ${({ theme }) => theme.space.sm};
`;

type Tone = "success" | "warning" | "danger";

function tone(line: BudgetLine): Tone {
  if (line.remaining_usd.startsWith("-")) return "danger";
  const cap =
    toPlotNumber(line.amount_usd) + toPlotNumber(line.rollover_in_usd);
  return pct(toPlotNumber(line.spent_usd), cap) >= 85 ? "warning" : "success";
}

function BudgetMeter({ line }: { line: BudgetLine }) {
  const theme = useTheme();
  const cap =
    toPlotNumber(line.amount_usd) + toPlotNumber(line.rollover_in_usd);
  return (
    <BudgetRow>
      <BudgetTop>
        <span>{line.name}</span>
        <span>
          <Num>{formatMoney(line.spent_usd)}</Num>{" "}
          <Faint>/ {formatMoney(line.amount_usd)}</Faint>
        </span>
      </BudgetTop>
      <Track>
        <Fill
          $pct={pct(toPlotNumber(line.spent_usd), cap)}
          $color={theme.color[`${tone(line)}Fill`]}
        />
      </Track>
    </BudgetRow>
  );
}

/** Budgeted categories, the ones closest to (or over) their limit first. */
export function BudgetStatus({
  lines,
  limit = 6,
}: {
  lines: BudgetLine[];
  limit?: number;
}) {
  const [expanded, setExpanded] = useState(false);
  const ratio = (l: BudgetLine) =>
    pct(
      toPlotNumber(l.spent_usd),
      toPlotNumber(l.amount_usd) + toPlotNumber(l.rollover_in_usd),
    ) + (l.remaining_usd.startsWith("-") ? 1000 : 0);
  const budgeted = lines
    .filter(
      (l) => l.category_id !== null && toPlotNumber(l.amount_usd) > 0,
    )
    .sort((a, b) => ratio(b) - ratio(a));
  const shown = expanded ? budgeted : budgeted.slice(0, limit);

  return (
    <BudgetList>
      {shown.map((l) => (
        <BudgetMeter key={l.category_id} line={l} />
      ))}
      {budgeted.length > limit && (
        <MoreButton type="button" onClick={() => setExpanded((e) => !e)}>
          {expanded
            ? t("dashboard.showLess")
            : t("dashboard.showMore", { count: budgeted.length - limit })}
        </MoreButton>
      )}
    </BudgetList>
  );
}

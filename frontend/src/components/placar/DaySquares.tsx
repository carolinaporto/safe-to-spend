import type { ReactNode } from "react";
import styled from "styled-components";

/** done = past day within plan · over = past day above the daily target ·
 *  warn = past day needing attention · today · future. */
export type DayStatus = "done" | "over" | "warn" | "today" | "future";

export interface DaySquare {
  status: DayStatus;
  /** Tooltip / accessible text, e.g. "Dec 5 · $310.20". */
  label?: string;
}

const Grid = styled.div<{ $cols: number; $square: boolean }>`
  display: grid;
  grid-template-columns: repeat(${({ $cols }) => $cols}, minmax(0, 1fr));
  gap: ${({ $square }) => ($square ? "3px" : "2px")};
`;

const Cell = styled.span<{ $status: DayStatus; $square: boolean }>`
  display: block;
  border-radius: 2px;
  ${({ $square }) => ($square ? "aspect-ratio: 1;" : "height: 0.875rem;")}
  background: ${({ theme, $status }) =>
    ({
      done: theme.color.dayDone,
      over: theme.color.dangerFill,
      warn: theme.color.warningFill,
      today: theme.color.successFill,
      future: theme.color.dayFuture,
    })[$status]};
  ${({ theme, $status }) =>
    $status === "today" &&
    `box-shadow: 0 0 0 2px ${theme.color.bg}, 0 0 0 3px ${theme.color.successFill};`}
`;

const Legend = styled.div`
  display: flex;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: ${({ theme }) => theme.space.sm};
  margin-top: ${({ theme }) => theme.space.sm};
  font-family: ${({ theme }) => theme.font.mono};
  font-size: ${({ theme }) => theme.fontSize.xs};
  color: ${({ theme }) => theme.color.textMuted};
  text-transform: uppercase;
  letter-spacing: 0.04em;
`;

export const LegendSwatch = styled.span<{ $status: DayStatus }>`
  display: inline-block;
  width: 0.6rem;
  height: 0.6rem;
  margin-right: 0.3rem;
  border-radius: 2px;
  vertical-align: -0.05em;
  background: ${({ theme, $status }) =>
    ({
      done: theme.color.dayDone,
      over: theme.color.dangerFill,
      warn: theme.color.warningFill,
      today: theme.color.successFill,
      future: theme.color.dayFuture,
    })[$status]};
`;

export interface DaySquaresProps {
  days: DaySquare[];
  /** Columns; default = one row with every day (a month strip). Use 15 for a
   *  90-day grid of squares. */
  columns?: number;
  /** One-sentence summary for screen readers. */
  summary: string;
  /** Left / centre / right legend items under the grid. */
  legend?: ReactNode[];
}

/** One square per day of the period. Colour carries the meaning. */
export function DaySquares({ days, columns, summary, legend }: DaySquaresProps) {
  const cols = columns ?? days.length;
  const square = columns != null && columns < days.length;
  return (
    <div>
      <Grid $cols={cols} $square={square} role="img" aria-label={summary}>
        {days.map((d, i) => (
          <Cell key={i} $status={d.status} $square={square} title={d.label} />
        ))}
      </Grid>
      {legend && (
        <Legend aria-hidden>
          {legend.map((l, i) => (
            <span key={i}>{l}</span>
          ))}
        </Legend>
      )}
    </div>
  );
}

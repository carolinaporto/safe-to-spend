import styled from "styled-components";

import { toneFill, toneText, type Tone } from "./tone";

export interface RaceRow {
  label: string;
  /** 0–100. */
  pct: number;
  tone: Tone;
}

const Grid = styled.div`
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) 3rem;
  align-items: center;
  gap: ${({ theme }) => `${theme.space.md} ${theme.space.md}`};
`;

const Label = styled.span`
  font-family: ${({ theme }) => theme.font.mono};
  font-size: ${({ theme }) => theme.fontSize.xs};
  font-weight: ${({ theme }) => theme.fontWeight.semibold};
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: ${({ theme }) => theme.color.textMuted};
  min-width: 4.5rem;
`;

const Track = styled.div`
  position: relative;
  height: 0.5rem;
  border-radius: 2px;
  background: ${({ theme }) => theme.color.dayFuture};
  overflow: hidden;
`;

const Fill = styled.div<{ $pct: number; $tone: Tone }>`
  position: absolute;
  inset: 0 auto 0 0;
  width: ${({ $pct }) => Math.max(0, Math.min(100, $pct))}%;
  border-radius: 2px;
  background: ${({ theme, $tone }) =>
    $tone === "neutral" ? theme.color.bar : toneFill(theme, $tone).bg};
  transition: width ${({ theme }) => theme.transition.base};
`;

const Pct = styled.span<{ $tone: Tone }>`
  font-family: ${({ theme }) => theme.font.mono};
  font-size: ${({ theme }) => theme.fontSize.sm};
  text-align: right;
  color: ${({ theme, $tone }) => toneText(theme, $tone)};
`;

/** Rows of horizontal meters compared against each other — the Pote "race":
 *  time elapsed vs money spent. */
export function RaceBar({ rows }: { rows: RaceRow[] }) {
  return (
    <Grid>
      {rows.map((r) => (
        <Row key={r.label} {...r} />
      ))}
    </Grid>
  );
}

function Row({ label, pct, tone }: RaceRow) {
  const rounded = Math.round(pct);
  return (
    <>
      <Label>{label}</Label>
      <Track
        role="meter"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={rounded}
      >
        <Fill $pct={pct} $tone={tone} />
      </Track>
      <Pct $tone={tone}>{rounded}%</Pct>
    </>
  );
}

/** Convenience: the standard time-vs-spent pair. Spent running more than
 *  `tolerance` points ahead of time turns amber. */
export function timeVsSpent(
  timePct: number,
  spentPct: number,
  tolerance = 2,
): RaceRow[] {
  const tone: Tone =
    spentPct > 100
      ? "danger"
      : spentPct > timePct + tolerance
        ? "warning"
        : "success";
  return [
    { label: "Time", pct: timePct, tone: "neutral" },
    { label: "Spent", pct: spentPct, tone },
  ];
}

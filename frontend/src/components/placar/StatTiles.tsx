import type { ReactNode } from "react";
import styled from "styled-components";

import { toneText, type Tone } from "./tone";

export interface StatTile {
  label: ReactNode;
  value: ReactNode;
  note?: ReactNode;
  /** Colours the value (or the note when `toneOn` is "note"). */
  tone?: Tone;
  toneOn?: "value" | "note";
}

const Grid = styled.div<{ $min: string }>`
  display: grid;
  grid-template-columns: repeat(
    auto-fit,
    minmax(min(100%, ${({ $min }) => $min}), 1fr)
  );
  gap: 1px;
  background: ${({ theme }) => theme.color.borderSoft};
  border: 1px solid ${({ theme }) => theme.color.borderSoft};
  border-radius: ${({ theme }) => theme.radius.lg};
  overflow: hidden;
`;

const Tile = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.space.xs};
  padding: ${({ theme }) => `${theme.space.md} ${theme.space.lg}`};
  background: ${({ theme }) => theme.color.surface};
  min-width: 0;
  container-type: inline-size;

  @media (max-width: ${({ theme }) => theme.bp.sm}) {
    padding: ${({ theme }) => theme.space.md};
  }
`;

const Label = styled.span`
  font-family: ${({ theme }) => theme.font.mono};
  font-size: ${({ theme }) => theme.fontSize.xs};
  font-weight: ${({ theme }) => theme.fontWeight.semibold};
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: ${({ theme }) => theme.color.textMuted};
`;

const Value = styled.span<{ $tone?: Tone }>`
  font-family: ${({ theme }) => theme.font.mono};
  /* Shrinks with the tile so a long figure never gets cut off. */
  font-size: ${({ theme }) => theme.fontSize.xl};
  font-size: clamp(0.875rem, 12cqi, ${({ theme }) => theme.fontSize.xl});
  font-weight: ${({ theme }) => theme.fontWeight.bold};
  letter-spacing: -0.03em;
  line-height: 1.15;
  color: ${({ theme, $tone }) => ($tone ? toneText(theme, $tone) : theme.color.text)};
  white-space: nowrap;
`;

const Note = styled.span<{ $tone?: Tone }>`
  font-family: ${({ theme }) => theme.font.mono};
  font-size: ${({ theme }) => theme.fontSize.xs};
  color: ${({ theme, $tone }) =>
    $tone ? toneText(theme, $tone) : theme.color.textMuted};
`;

/** KPI strip: tiles separated by a 1px grid, like a scoreboard panel. */
export function StatTiles({
  tiles,
  min = "10rem",
}: {
  tiles: StatTile[];
  /** Minimum tile width before wrapping. */
  min?: string;
}) {
  return (
    <Grid $min={min}>
      {tiles.map((t, i) => {
        const onNote = t.toneOn === "note";
        return (
          <Tile key={i}>
            <Label>{t.label}</Label>
            <Value $tone={onNote ? undefined : t.tone}>{t.value}</Value>
            {t.note && <Note $tone={onNote ? t.tone : undefined}>{t.note}</Note>}
          </Tile>
        );
      })}
    </Grid>
  );
}

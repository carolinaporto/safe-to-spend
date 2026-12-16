import type { ReactNode } from "react";
import styled from "styled-components";

import { MoneyParts } from "./Money";
import { StatusTag } from "./StatusTag";
import { toneText, type Tone } from "./tone";

const Root = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.space.md};
  min-width: 0;
  /* The figure scales with the space it gets, never past its column. */
  container-type: inline-size;
`;

export const Kicker = styled.span`
  font-family: ${({ theme }) => theme.font.mono};
  font-size: ${({ theme }) => theme.fontSize.xs};
  font-weight: ${({ theme }) => theme.fontWeight.semibold};
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: ${({ theme }) => theme.color.textMuted};
`;

const Figure = styled.div<{ $size: "md" | "lg"; $tone: Tone }>`
  font-family: ${({ theme }) => theme.font.mono};
  font-weight: ${({ theme }) => theme.fontWeight.bold};
  font-size: ${({ theme, $size }) =>
    $size === "lg"
      ? `min(${theme.fontSize.score}, 15cqi)`
      : "min(clamp(3rem, 11vw, 4.5rem), 12cqi)"};
  white-space: nowrap;
  line-height: 0.95;
  letter-spacing: -0.06em;
  color: ${({ theme, $tone }) =>
    $tone === "danger" ? theme.color.danger : theme.color.text};
  min-width: 0;
`;

const StatusLine = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: ${({ theme }) => `${theme.space.xs} ${theme.space.sm}`};
`;

const Delta = styled.span<{ $tone: Tone }>`
  font-family: ${({ theme }) => theme.font.mono};
  font-size: ${({ theme }) => theme.fontSize.sm};
  color: ${({ theme, $tone }) => toneText(theme, $tone)};
`;

export interface HeroFigureProps {
  /** Small caps label above the figure, e.g. "Free today". */
  label: ReactNode;
  /** API money string, e.g. "175.60". */
  value: string;
  currency?: string;
  /** Status of the period; colours the tag and the delta. */
  tone: Tone;
  /** Tag text, e.g. "On track". Omit to hide the tag. */
  status?: ReactNode;
  /** Short mono line next to the tag, e.g. "−115.41 vs plan". */
  delta?: ReactNode;
  size?: "md" | "lg";
  /** Extra lines under the status (e.g. "= $673.87 per week"). */
  children?: ReactNode;
}

/** The scoreboard figure: the one number that matters on a screen. */
export function HeroFigure({
  label,
  value,
  currency,
  tone,
  status,
  delta,
  size = "lg",
  children,
}: HeroFigureProps) {
  return (
    <Root>
      <Kicker>{label}</Kicker>
      <Figure $size={size} $tone={tone}>
        <MoneyParts value={value} currency={currency} />
      </Figure>
      {(status || delta) && (
        <StatusLine>
          {status && <StatusTag tone={tone}>{status}</StatusTag>}
          {delta && <Delta $tone={tone}>{delta}</Delta>}
        </StatusLine>
      )}
      {children}
    </Root>
  );
}

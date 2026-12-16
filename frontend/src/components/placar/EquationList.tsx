import type { ReactNode } from "react";
import styled from "styled-components";

import { formatMoney } from "../../lib/format";
import { toneText, type Tone } from "./tone";

export interface EquationLine {
  /** "", "+", "−" or "=". A "=" line is drawn as a total. */
  op: "" | "+" | "−" | "=";
  label: ReactNode;
  /** API money string. */
  value: string;
  currency?: string;
  /** Colour of a total line (default success for the first "=" line). */
  tone?: Tone;
}

const List = styled.dl`
  font-family: ${({ theme }) => theme.font.mono};
  font-variant-numeric: tabular-nums;
  font-size: ${({ theme }) => theme.fontSize.sm};
`;

const Line = styled.div<{ $total: boolean; $tone: Tone }>`
  display: grid;
  grid-template-columns: 1.1rem minmax(0, 1fr) auto;
  gap: ${({ theme }) => theme.space.xs};
  align-items: baseline;
  padding: ${({ theme }) => theme.space.sm} 0;
  border-bottom: 1px dashed ${({ theme }) => theme.color.borderSoft};

  ${({ theme, $total, $tone }) =>
    $total &&
    `
    border-bottom: 0;
    border-top: 1px solid ${theme.color.text};
    font-weight: ${theme.fontWeight.bold};
    color: ${toneText(theme, $tone)};
  `}
`;

const Op = styled.span`
  color: ${({ theme }) => theme.color.textMuted};
`;

const Label = styled.dt`
  font-family: ${({ theme }) => theme.font.body};
  min-width: 0;
`;

const Value = styled.dd`
  text-align: right;
  white-space: nowrap;
`;

/** A sum written out like a receipt: income − fixed − savings = free. */
export function EquationList({ lines }: { lines: EquationLine[] }) {
  return (
    <List>
      {lines.map((l, i) => {
        const total = l.op === "=";
        return (
          <Line
            key={i}
            $total={total}
            $tone={l.tone ?? "success"}
          >
            <Op aria-hidden>{l.op}</Op>
            <Label>{l.label}</Label>
            <Value>{formatMoney(l.value, l.currency ?? "USD")}</Value>
          </Line>
        );
      })}
    </List>
  );
}

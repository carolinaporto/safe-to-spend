import type { ReactNode } from "react";
import styled from "styled-components";

import { toneFill, type Tone } from "./tone";

const Tag = styled.span<{ $tone: Tone }>`
  display: inline-flex;
  align-items: center;
  gap: ${({ theme }) => theme.space.xs};
  padding: 0.3rem 0.55rem;
  border-radius: ${({ theme }) => theme.radius.sm};
  font-family: ${({ theme }) => theme.font.mono};
  font-size: ${({ theme }) => theme.fontSize.xs};
  font-weight: ${({ theme }) => theme.fontWeight.bold};
  letter-spacing: 0.04em;
  text-transform: uppercase;
  line-height: 1;
  white-space: nowrap;
  background: ${({ theme, $tone }) => toneFill(theme, $tone).bg};
  color: ${({ theme, $tone }) => toneFill(theme, $tone).fg};
`;

/** A solid scoreboard tag: "ON TRACK", "OVER PACE". */
export function StatusTag({
  tone,
  children,
}: {
  tone: Tone;
  children: ReactNode;
}) {
  return <Tag $tone={tone}>{children}</Tag>;
}

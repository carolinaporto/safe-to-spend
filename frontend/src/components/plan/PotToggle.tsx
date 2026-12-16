import { Coins } from "@phosphor-icons/react";
import styled from "styled-components";

import { useT } from "../../i18n";

const Toggle = styled.button<{ $on: boolean }>`
  display: inline-flex;
  align-items: center;
  gap: ${({ theme }) => theme.space.xs};
  padding: 0.25rem 0.5rem;
  border-radius: ${({ theme }) => theme.radius.sm};
  border: 1px solid
    ${({ theme, $on }) => ($on ? theme.color.success : theme.color.borderSoft)};
  background: ${({ theme, $on }) => ($on ? theme.color.surfaceRaised : "transparent")};
  color: ${({ theme, $on }) => ($on ? theme.color.success : theme.color.textMuted)};
  font-family: ${({ theme }) => theme.font.mono};
  font-size: ${({ theme }) => theme.fontSize.xs};
  font-weight: ${({ theme }) => theme.fontWeight.bold};
  letter-spacing: 0.04em;
  text-transform: uppercase;
  white-space: nowrap;
  cursor: pointer;

  &:hover:not(:disabled) {
    color: ${({ theme, $on }) => ($on ? theme.color.success : theme.color.text)};
    border-color: ${({ theme, $on }) => ($on ? theme.color.success : theme.color.border)};
  }

  &:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }
`;

/** Marks an income as added to (or taken out of) a stated-amount pot.
 *  Presentational: the caller decides when to show it and what to do. */
export function PotToggle({
  inPot,
  onToggle,
  disabled,
}: {
  inPot: boolean;
  onToggle: () => void;
  disabled?: boolean;
}) {
  const t = useT();
  return (
    <Toggle
      type="button"
      $on={inPot}
      disabled={disabled}
      aria-pressed={inPot}
      title={inPot ? t("plan.potToggle.inTitle") : t("plan.potToggle.addTitle")}
      onClick={onToggle}
    >
      <Coins size={14} aria-hidden />
      {inPot ? t("plan.potToggle.in") : t("plan.potToggle.add")}
    </Toggle>
  );
}

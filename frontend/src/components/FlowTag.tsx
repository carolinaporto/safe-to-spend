import { ArrowDownLeft, ArrowUpRight } from "@phosphor-icons/react";
import styled from "styled-components";

import { useT } from "../i18n";

const Tag = styled.span<{ $in: boolean }>`
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 1px ${({ theme }) => theme.space.xs};
  border-radius: ${({ theme }) => theme.radius.pill};
  font-size: ${({ theme }) => theme.fontSize.xs};
  font-weight: ${({ theme }) => theme.fontWeight.semibold};
  white-space: nowrap;
  vertical-align: middle;
  color: ${({ theme, $in }) => ($in ? theme.color.inflow : theme.color.textMuted)};
  border: 1px solid
    ${({ theme, $in }) => ($in ? theme.color.inflow : theme.color.border)};
`;

/** "Entrada" / "Saída" next to an amount, so money in can't be mistaken
 *  for money out at a glance (the sign alone is easy to miss). */
export function FlowTag({ direction }: { direction: "in" | "out" }) {
  const t = useT();
  const isIn = direction === "in";
  return (
    <Tag $in={isIn}>
      {isIn ? (
        <ArrowDownLeft size={11} weight="bold" aria-hidden />
      ) : (
        <ArrowUpRight size={11} weight="bold" aria-hidden />
      )}
      {isIn ? t("common.moneyIn") : t("common.moneyOut")}
    </Tag>
  );
}

// Pieces shared by Início and Análises.
import { Link } from "react-router-dom";
import styled from "styled-components";

import { GhostButton } from "../../components/ui";
import { t as translate, type TKey } from "../../i18n";
import { formatMonth, localISOMonth } from "../../lib/format";

export type Tone = "success" | "warning" | "danger";

/** Sign of an API money string, read off the text (no float). */
export const neg = (v: string) => v.trim().startsWith("-");
export const abs = (v: string) => v.replace("-", "");

export const currentMonth = () => localISOMonth();

export function shiftMonth(month: string, delta: number): string {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

export function monthLabel(month: string, style: "long" | "short" = "long"): string {
  return formatMonth(month, style);
}

const ACCOUNT_KIND: Record<string, TKey> = {
  checking: "settings.accounts.kinds.checking",
  savings: "settings.accounts.kinds.savings",
  investment: "settings.accounts.kinds.investment",
  credit_card: "settings.accounts.kinds.credit_card",
  cash: "settings.accounts.kinds.cash",
  external: "settings.accounts.kinds.external",
};
export const accountKindLabel = (kind: string) =>
  kind in ACCOUNT_KIND ? translate(ACCOUNT_KIND[kind]) : kind.replace("_", " ");

export const HeadRight = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.space.sm};
  font-size: ${({ theme }) => theme.fontSize.xs};
  color: ${({ theme }) => theme.color.textMuted};
  font-variant-numeric: tabular-nums;
`;

export const Chip = styled.span<{ $tone?: Tone }>`
  padding: ${({ theme }) => `${theme.space.xxs} ${theme.space.sm}`};
  border-radius: ${({ theme }) => theme.radius.pill};
  background: ${({ theme }) => theme.color.surfaceRaised};
  color: ${({ theme, $tone }) =>
    $tone ? theme.color[$tone] : theme.color.textMuted};
  font-size: ${({ theme }) => theme.fontSize.xs};
  font-weight: ${({ theme }) => theme.fontWeight.medium};
  white-space: nowrap;
`;

export const MoreLink = styled(Link)`
  display: inline-flex;
  align-items: center;
  gap: ${({ theme }) => theme.space.xs};
  font-size: ${({ theme }) => theme.fontSize.xs};
  color: ${({ theme }) => theme.color.textMuted};

  &:hover {
    color: ${({ theme }) => theme.color.text};
  }
`;

export const StepBtn = styled(GhostButton)`
  min-height: 1.75rem;
  padding: ${({ theme }) => `0 ${theme.space.sm}`};
  font-size: ${({ theme }) => theme.fontSize.xs};
  border-color: ${({ theme }) => theme.color.borderSoft};
`;

export const BigLine = styled.div`
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: ${({ theme }) => `${theme.space.xs} ${theme.space.md}`};
  margin-bottom: ${({ theme }) => theme.space.lg};
  font-variant-numeric: tabular-nums;
`;

export const BigNum = styled.span`
  font-size: ${({ theme }) => theme.fontSize.xl};
  font-weight: ${({ theme }) => theme.fontWeight.semibold};
  letter-spacing: -0.01em;
`;

export const NatureKey = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: ${({ theme }) => theme.space.md};
  margin-top: ${({ theme }) => theme.space.sm};
  font-size: ${({ theme }) => theme.fontSize.xs};
  color: ${({ theme }) => theme.color.textMuted};
`;

export const NatureDot = styled.span<{ $color: string }>`
  display: inline-block;
  width: 0.5rem;
  height: 0.5rem;
  margin-right: ${({ theme }) => theme.space.xs};
  border-radius: ${({ theme }) => theme.radius.sm};
  background: ${({ $color }) => $color};
`;

export const ItemText = styled.div`
  display: flex;
  flex-direction: column;
  min-width: 0;
`;

export const ItemSub = styled.span`
  color: ${({ theme }) => theme.color.textFaint};
  font-size: ${({ theme }) => theme.fontSize.xs};
`;

export const MoneyRows = styled.ul`
  display: flex;
  flex-direction: column;
  margin: 0;
  padding: 0;
  list-style: none;
`;

export const MoneyRow = styled.li`
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: baseline;
  gap: ${({ theme }) => theme.space.xs} ${({ theme }) => theme.space.md};
  padding: ${({ theme }) => theme.space.sm} 0;
  border-bottom: 1px solid ${({ theme }) => theme.color.borderSoft};

  &:last-child {
    border-bottom: 0;
  }
`;

export const MoneyAmount = styled.span<{ $negative?: boolean; $tone?: Tone }>`
  font-family: ${({ theme }) => theme.font.mono};
  font-variant-numeric: tabular-nums;
  font-weight: ${({ theme }) => theme.fontWeight.semibold};
  text-align: right;
  white-space: nowrap;
  color: ${({ theme, $negative, $tone }) =>
    $negative ? theme.color.danger : $tone ? theme.color[$tone] : theme.color.text};
`;

export const Approx = styled.span`
  display: block;
  font-family: ${({ theme }) => theme.font.body};
  font-size: ${({ theme }) => theme.fontSize.xs};
  font-weight: ${({ theme }) => theme.fontWeight.regular};
  color: ${({ theme }) => theme.color.textMuted};
`;

export const SubHead = styled.h3`
  margin: ${({ theme }) => theme.space.md} 0 0;
  font-family: ${({ theme }) => theme.font.mono};
  font-size: ${({ theme }) => theme.fontSize.xs};
  font-weight: ${({ theme }) => theme.fontWeight.semibold};
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: ${({ theme }) => theme.color.textMuted};
`;

export const MoneyLinks = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: ${({ theme }) => theme.space.md};
  margin-top: ${({ theme }) => theme.space.md};
`;

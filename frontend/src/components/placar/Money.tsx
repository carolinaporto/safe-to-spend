import styled from "styled-components";

import { formatMoney, moneyParts } from "../../lib/format";

const Wrap = styled.span`
  font-family: ${({ theme }) => theme.font.mono};
  font-variant-numeric: tabular-nums slashed-zero;
  white-space: nowrap;
`;

const Sym = styled.span`
  font-size: 0.5em;
  font-weight: ${({ theme }) => theme.fontWeight.semibold};
  color: ${({ theme }) => theme.color.textMuted};
  margin-right: 0.15em;
  letter-spacing: 0;
`;

const Cents = styled.span`
  font-size: 0.55em;
  color: ${({ theme }) => theme.color.textMuted};
  letter-spacing: -0.02em;
`;

export function MoneyParts({
  value,
  currency = "USD",
  hideCents = false,
  className,
}: {
  value: string;
  currency?: string;
  hideCents?: boolean;
  className?: string;
}) {
  const { sign, prefix, suffix, whole, cents } = moneyParts(value, currency);
  return (
    <Wrap className={className} aria-label={formatMoney(value, currency)}>
      <span aria-hidden>
        {sign}
        {prefix && <Sym>{prefix}</Sym>}
        {whole}
        {!hideCents && <Cents>{cents}</Cents>}
        {suffix && <Sym> {suffix}</Sym>}
      </span>
    </Wrap>
  );
}

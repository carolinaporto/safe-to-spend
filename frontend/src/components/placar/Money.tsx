import styled from "styled-components";

import { formatMoney } from "../../lib/format";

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

/** Splits a formatted amount into sign+symbol, whole part and cents so the
 *  eye reads the whole units first ("$ 175.60" with small symbol/cents).
 *  Takes the API string — no float ever touches the value. */
export function splitMoney(value: string, currency = "USD") {
  const text = formatMoney(value, currency);
  const m = /^(−?)(\D*?)([\d,]+)(\.\d{2})$/.exec(text);
  if (!m) return { sign: "", symbol: "", whole: text, cents: "" };
  return { sign: m[1], symbol: m[2], whole: m[3], cents: m[4] };
}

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
  const { sign, symbol, whole, cents } = splitMoney(value, currency);
  return (
    <Wrap className={className} aria-label={formatMoney(value, currency)}>
      <span aria-hidden>
        {symbol && <Sym>{symbol}</Sym>}
        {sign}
        {whole}
        {!hideCents && <Cents>{cents}</Cents>}
      </span>
    </Wrap>
  );
}

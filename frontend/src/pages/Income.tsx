import styled, { useTheme } from "styled-components";

import { TransferCostChart } from "../components/charts";
import { SplitBar } from "../components/dashboard";

import {
  Card,
  CardTitle,
  Muted,
  PageTitle,
  Stack,
  Table,
  TableScroll,
  Td,
  Th,
} from "../components/ui";
import { formatDate, formatMoney } from "../lib/format";
import { PotToggle } from "../components/plan/PotToggle";
import {
  useAccounts,
  useCanAddToPot,
  useIncomeSummary,
  useTransfers,
  useUpdateTransaction,
} from "../lib/queries";

const StatGrid = styled.div`
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 12rem), 1fr));
  gap: ${({ theme }) => theme.space.lg};
`;

const Stat = styled(Card)`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.space.xs};
`;

const StatLabel = styled(CardTitle).attrs({ as: "span" })``;

const StatValue = styled.span<{ $tone?: "warning" }>`
  font-size: ${({ theme }) => theme.fontSize.xl};
  font-weight: ${({ theme }) => theme.fontWeight.semibold};
  font-variant-numeric: tabular-nums;
  color: ${({ theme, $tone }) =>
    $tone === "warning" ? theme.color.warning : theme.color.text};
`;

const Halves = styled.div`
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 24rem), 1fr));
  gap: ${({ theme }) => theme.space.lg};
`;

const SectionTitle = styled(CardTitle)`
  margin-bottom: ${({ theme }) => theme.space.md};
`;

export function Income() {
  const theme = useTheme();
  const summary = useIncomeSummary();
  const accounts = useAccounts();
  const transfers = useTransfers();
  const canAddToPot = useCanAddToPot();
  const update = useUpdateTransaction();

  if (summary.isLoading) return <Muted>Loading…</Muted>;
  if (summary.isError || !summary.data)
    return <Muted>Could not load the income summary.</Muted>;

  const s = summary.data;
  const base = s.base_currency;
  const accountName = new Map(
    (accounts.data ?? []).map((a) => [a.id, a.name] as const),
  );
  const foreignIncome = s.income_by_currency.filter((c) => c.currency !== base);
  const converted = s.conversions.filter((c) => c.to_currency === base);
  const palette = theme.chartPalette;

  return (
    <Stack $gap="xl">
      <PageTitle>Income</PageTitle>

      <StatGrid>
        <Stat>
          <StatLabel>Income received</StatLabel>
          <StatValue>{formatMoney(s.total_income)}</StatValue>
          <Muted>
            {foreignIncome.length > 0
              ? foreignIncome
                  .map((c) => `${formatMoney(c.amount, c.currency)} arrived in ${c.currency}`)
                  .join(" · ")
              : `all in ${base}`}
          </Muted>
        </Stat>
        {s.held.map((h) => (
          <Stat key={h.currency}>
            <StatLabel>Held in {h.currency}</StatLabel>
            <StatValue>{formatMoney(h.amount, h.currency)}</StatValue>
            <Muted>≈ {formatMoney(h.amount_base)} today</Muted>
          </Stat>
        ))}
        {converted.map((c) => (
          <Stat key={`${c.from_currency}-${c.to_currency}`}>
            <StatLabel>Converted to {base}</StatLabel>
            <StatValue>{formatMoney(c.amount_in, c.to_currency)}</StatValue>
            <Muted>from {formatMoney(c.amount_out, c.from_currency)}</Muted>
          </Stat>
        ))}
        <Stat>
          <StatLabel>Cumulative FX cost</StatLabel>
          <StatValue $tone="warning">{formatMoney(s.cumulative_fx_cost)}</StatValue>
          <Muted>lost to spread &amp; fees on currency conversions</Muted>
        </Stat>
      </StatGrid>

      {(s.held.length > 0 || s.conversions.length > 0) && (
        <Halves>
          {s.held.length > 0 && (
            <Card>
              <SectionTitle>Your money by currency (in {base})</SectionTitle>
              <SplitBar
                parts={s.held.map((h, i) => ({
                  key: h.currency,
                  label: `Held in ${h.currency}`,
                  value: h.amount_base,
                  color: palette[i % palette.length],
                }))}
              />
            </Card>
          )}
          <Card>
            <SectionTitle>FX cost over time</SectionTitle>
            {transfers.data && transfers.data.length > 0 ? (
              <TransferCostChart transfers={transfers.data} />
            ) : (
              <Muted>No conversions yet.</Muted>
            )}
          </Card>
        </Halves>
      )}

      <Card>
        <SectionTitle>Income entries</SectionTitle>
        {canAddToPot && (
          <Muted>
            Money you receive only counts in your pot once you add it.
          </Muted>
        )}
        {s.entries.length === 0 ? (
          <Muted>No income recorded yet.</Muted>
        ) : (
          <TableScroll>
            <Table>
              <thead>
                <tr>
                  <Th>Date</Th>
                  <Th>What</Th>
                  <Th>Account</Th>
                  <Th $align="right">Amount</Th>
                  <Th $align="right">{base}</Th>
                  {canAddToPot && <Th>Pot</Th>}
                </tr>
              </thead>
              <tbody>
                {s.entries.map((e) => (
                  <tr key={e.id}>
                    <Td>{formatDate(e.date)}</Td>
                    <Td>{e.description || e.category || "—"}</Td>
                    <Td>{accountName.get(e.account_id) ?? "—"}</Td>
                    <Td $align="right">{formatMoney(e.amount, e.currency)}</Td>
                    <Td $align="right">{formatMoney(e.amount_base)}</Td>
                    {canAddToPot && (
                      <Td>
                        <PotToggle
                          inPot={e.adds_to_pot}
                          disabled={update.isPending}
                          onToggle={() =>
                            update.mutate({ id: e.id, adds_to_pot: !e.adds_to_pot })
                          }
                        />
                      </Td>
                    )}
                  </tr>
                ))}
              </tbody>
            </Table>
          </TableScroll>
        )}
      </Card>
    </Stack>
  );
}

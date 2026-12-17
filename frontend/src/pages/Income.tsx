import styled, { useTheme } from "styled-components";

import { TransferCostChart } from "../components/charts";
import { SplitBar } from "../components/dashboard";
import { Primary, Secondary } from "../components/listing";
import { StatTiles } from "../components/placar";
import {
  Card,
  CardTitle,
  Muted,
  Num,
  PageTitle,
  Stack,
  Table,
  TableScroll,
  Td,
  Th,
} from "../components/ui";
import { useT } from "../i18n";
import { formatDate, formatMoney } from "../lib/format";
import { PotToggle } from "../components/plan/PotToggle";
import {
  useAccounts,
  useCanAddToPot,
  useIncomeSummary,
  useTransfers,
  useUpdateTransaction,
} from "../lib/queries";

const Halves = styled.div`
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 24rem), 1fr));
  gap: ${({ theme }) => theme.space.lg};
`;

// Phone: entries as a card list; tablet and up: the table.
const WideOnly = styled.div`
  @media (max-width: ${({ theme }) => theme.bp.md}) {
    display: none;
  }
`;

const EntryList = styled.ul`
  display: none;
  margin: 0;
  padding: 0;
  list-style: none;

  @media (max-width: ${({ theme }) => theme.bp.md}) {
    display: flex;
    flex-direction: column;
  }
`;

const EntryCard = styled.li`
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: ${({ theme }) => theme.space.xs} ${({ theme }) => theme.space.md};
  align-items: center;
  padding: ${({ theme }) => theme.space.md} 0;
  border-bottom: 1px solid ${({ theme }) => theme.color.borderSoft};

  &:last-child {
    border-bottom: 0;
  }
`;

const EntrySub = styled.span`
  display: block;
  font-size: ${({ theme }) => theme.fontSize.xs};
  color: ${({ theme }) => theme.color.textMuted};
`;

const EntryAmount = styled.span`
  text-align: right;
`;

const SectionTitle = styled(CardTitle)`
  margin-bottom: ${({ theme }) => theme.space.md};
`;

/** Income content without a page title — used by the Lançamentos "Entradas" tab. */
export function IncomeView() {
  const theme = useTheme();
  const t = useT();
  const summary = useIncomeSummary();
  const accounts = useAccounts();
  const transfers = useTransfers();
  const canAddToPot = useCanAddToPot();
  const update = useUpdateTransaction();

  if (summary.isLoading) return <Muted>{t("common.loading")}</Muted>;
  if (summary.isError || !summary.data)
    return <Muted>{t("income.couldNotLoad")}</Muted>;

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

      <StatTiles
        min="12rem"
        tiles={[
          {
            label: t("income.received"),
            value: formatMoney(s.total_income),
            note:
              foreignIncome.length > 0
                ? foreignIncome
                    .map((c) =>
                      t("income.arrivedIn", {
                        amount: formatMoney(c.amount, c.currency),
                        currency: c.currency,
                      }),
                    )
                    .join(" · ")
                : t("income.allIn", { currency: base }),
          },
          ...s.held.map((h) => ({
            label: t("income.heldIn", { currency: h.currency }),
            value: formatMoney(h.amount, h.currency),
            note: t("income.approxToday", { amount: formatMoney(h.amount_base) }),
          })),
          ...converted.map((c) => ({
            label: t("income.convertedTo", { currency: base }),
            value: formatMoney(c.amount_in, c.to_currency),
            note: t("income.fromAmount", {
              amount: formatMoney(c.amount_out, c.from_currency),
            }),
          })),
          {
            label: t("income.fxCost"),
            value: formatMoney(s.cumulative_fx_cost),
            note: t("income.fxCostNote"),
            tone: "warning" as const,
          },
        ]}
      />

      {(s.held.length > 1 || s.conversions.length > 0) && (
        <Halves>
          {/* One currency is a 100% bar: only worth a card with two or more. */}
          {s.held.length > 1 && (
            <Card>
              <SectionTitle>{t("income.byCurrency", { currency: base })}</SectionTitle>
              <SplitBar
                parts={s.held.map((h, i) => ({
                  key: h.currency,
                  label: t("income.heldIn", { currency: h.currency }),
                  value: h.amount_base,
                  color: palette[i % palette.length],
                }))}
              />
            </Card>
          )}
          <Card>
            <SectionTitle>{t("income.fxOverTime")}</SectionTitle>
            {transfers.data && transfers.data.length > 0 ? (
              <TransferCostChart transfers={transfers.data} />
            ) : (
              <Muted>{t("income.noConversions")}</Muted>
            )}
          </Card>
        </Halves>
      )}

      <Card>
        <SectionTitle>{t("income.entries")}</SectionTitle>
        {canAddToPot && (
          <Muted>{t("income.potNote")}</Muted>
        )}
        {s.entries.length === 0 ? (
          <Muted>{t("income.noEntries")}</Muted>
        ) : (
          <>
          <EntryList>
            {s.entries.map((e) => (
              <EntryCard key={e.id}>
                <span>
                  {e.description || e.category || "—"}
                  <EntrySub>
                    {formatDate(e.date)} · {accountName.get(e.account_id) ?? "—"}
                  </EntrySub>
                </span>
                <EntryAmount>
                  <Num>{formatMoney(e.amount, e.currency)}</Num>
                  {e.currency !== base && (
                    <EntrySub>≈ {formatMoney(e.amount_base)}</EntrySub>
                  )}
                </EntryAmount>
                {canAddToPot && (
                  <span>
                    <PotToggle
                      inPot={e.adds_to_pot}
                      disabled={update.isPending}
                      onToggle={() =>
                        update.mutate({ id: e.id, adds_to_pot: !e.adds_to_pot })
                      }
                    />
                  </span>
                )}
              </EntryCard>
            ))}
          </EntryList>
          <WideOnly>
          <TableScroll>
            <Table>
              <thead>
                <tr>
                  <Th>{t("income.what")}</Th>
                  <Th $align="right">{t("income.amount")}</Th>
                  {canAddToPot && <Th $align="right">{t("income.pot")}</Th>}
                </tr>
              </thead>
              <tbody>
                {s.entries.map((e) => (
                  <tr key={e.id}>
                    <Td>
                      <Primary>{e.description || e.category || "—"}</Primary>
                      <Secondary>
                        {formatDate(e.date)} · {accountName.get(e.account_id) ?? "—"}
                      </Secondary>
                    </Td>
                    <Td $align="right">
                      <Num $tone="success">{formatMoney(e.amount, e.currency)}</Num>
                      {e.currency !== base && (
                        <Secondary
                          title={t("transactions.col.inBase", { currency: base })}
                        >
                          ≈ {formatMoney(e.amount_base)}
                        </Secondary>
                      )}
                    </Td>
                    {canAddToPot && (
                      <Td $align="right">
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
          </WideOnly>
          </>
        )}
      </Card>
    </Stack>
  );
}

export function Income() {
  const t = useT();
  return (
    <Stack $gap="xl">
      <PageTitle>{t("income.title")}</PageTitle>
      <IncomeView />
    </Stack>
  );
}

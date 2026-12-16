import styled, { useTheme } from "styled-components";

import { TransferCostChart } from "../components/charts";
import { SplitBar } from "../components/dashboard";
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
import {
  useAccounts,
  useIncomeSummary,
  useTransfers,
} from "../lib/queries";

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
  const t = useT();
  const summary = useIncomeSummary();
  const accounts = useAccounts();
  const transfers = useTransfers();

  if (summary.isLoading) return <Muted>{t("common.loading")}</Muted>;
  if (summary.isError || !summary.data)
    return <Muted>{t("income.couldNotLoad")}</Muted>;

  const s = summary.data;
  const accountName = new Map(
    (accounts.data ?? []).map((a) => [a.id, a.name] as const),
  );

  return (
    <Stack $gap="xl">
      <PageTitle>{t("income.title")}</PageTitle>

      <StatTiles
        min="12rem"
        tiles={[
          {
            label: t("income.fundingReceived"),
            value: formatMoney(s.total_funding_usd, "USD"),
            note: t("income.inBrlTerms", {
              amount: formatMoney(s.total_funding_brl, "BRL"),
            }),
          },
          {
            label: t("income.convertedToUsd"),
            value: formatMoney(s.converted_usd, "USD"),
            note: t("income.fromAmount", {
              amount: formatMoney(s.converted_brl, "BRL"),
            }),
          },
          {
            label: t("income.stillInBrl"),
            value: formatMoney(s.still_in_brl, "BRL"),
            note: t("income.approx", {
              amount: formatMoney(s.still_in_brl_usd, "USD"),
            }),
          },
          {
            label: t("income.fxCost"),
            value: formatMoney(s.cumulative_fx_cost_usd, "USD"),
            note: t("income.fxCostNote"),
            tone: "warning",
          },
        ]}
      />

      <Halves>
        <Card>
          <SectionTitle>{t("income.convertedVsStill")}</SectionTitle>
          <SplitBar
            parts={[
              {
                key: "converted",
                label: t("income.convertedToUsd"),
                value: s.converted_brl,
                currency: "BRL",
                color: theme.color.primary,
              },
              {
                key: "still",
                label: t("income.stillInBrl"),
                value: s.still_in_brl,
                currency: "BRL",
                color: theme.allocation.reserve,
              },
            ]}
          />
        </Card>
        <Card>
          <SectionTitle>{t("income.fxOverTime")}</SectionTitle>
          {transfers.data && transfers.data.length > 0 ? (
            <TransferCostChart transfers={transfers.data} />
          ) : (
            <Muted>{t("income.noConversions")}</Muted>
          )}
        </Card>
      </Halves>

      <Card>
        <SectionTitle>{t("income.entries")}</SectionTitle>
        {s.entries.length === 0 ? (
          <Muted>{t("income.noEntries")}</Muted>
        ) : (
          <TableScroll>
            <Table>
              <thead>
                <tr>
                  <Th>{t("income.date")}</Th>
                  <Th>{t("income.account")}</Th>
                  <Th $align="right">{t("income.amount")}</Th>
                  <Th $align="right">{t("income.usd")}</Th>
                </tr>
              </thead>
              <tbody>
                {s.entries.map((e) => (
                  <tr key={e.id}>
                    <Td>
                      <Num>{formatDate(e.date)}</Num>
                    </Td>
                    <Td>{accountName.get(e.account_id) ?? "—"}</Td>
                    <Td $align="right">
                      <Num>{formatMoney(e.amount, e.currency)}</Num>
                    </Td>
                    <Td $align="right">
                      <Num>{formatMoney(e.amount_usd, "USD")}</Num>
                    </Td>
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

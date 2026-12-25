import { ArrowsLeftRight, Warning } from "@phosphor-icons/react";

import { FlowTag } from "../../components/FlowTag";
import styled from "styled-components";

import { PotToggle } from "../../components/plan/PotToggle";
import { Muted } from "../../components/ui";
import { useT } from "../../i18n";
import { formatDate, formatMoney } from "../../lib/format";
import type { Category, Transaction } from "../../lib/types";
import type { Theme } from "../../theme";

const List = styled.ul`
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  border-top: 1px solid ${({ theme }) => theme.color.borderSoft};
`;

const Item = styled.li`
  border-bottom: 1px solid ${({ theme }) => theme.color.borderSoft};
`;

/** The whole card is the tap target (opens the edit form). */
const Main = styled.button`
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: ${({ theme }) => `${theme.space.xxs} ${theme.space.md}`};
  width: 100%;
  min-height: 3.5rem;
  padding: ${({ theme }) => `${theme.space.sm} ${theme.space.xs}`};
  border: 0;
  background: none;
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;

  &:disabled {
    cursor: default;
  }

  &:hover:not(:disabled) {
    background: ${({ theme }) => theme.color.surfaceRaised};
  }
`;

const Merchant = styled.span`
  font-weight: ${({ theme }) => theme.fontWeight.semibold};
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
`;

const Amount = styled.span<{ $in: boolean }>`
  grid-row: span 2;
  align-self: center;
  font-family: ${({ theme }) => theme.font.mono};
  font-variant-numeric: tabular-nums;
  font-weight: ${({ theme }) => theme.fontWeight.semibold};
  white-space: nowrap;
  text-align: right;
  color: ${({ theme, $in }) => ($in ? theme.color.inflow : theme.color.text)};
`;

const Sub = styled.span`
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: ${({ theme }) => theme.space.xs};
  min-width: 0;
  font-size: ${({ theme }) => theme.fontSize.xs};
  color: ${({ theme }) => theme.color.textMuted};
`;

const Chip = styled.span<{ $nature?: keyof Theme["nature"] }>`
  display: inline-flex;
  align-items: center;
  gap: ${({ theme }) => theme.space.xxs};
  padding: 0 ${({ theme }) => theme.space.xs};
  border-radius: ${({ theme }) => theme.radius.sm};
  background: ${({ theme }) => theme.color.surfaceRaised};
  color: ${({ theme, $nature }) =>
    $nature ? theme.nature[$nature] : theme.color.textMuted};
  font-weight: ${({ theme }) => theme.fontWeight.semibold};
`;

const ReviewChip = styled(Chip)`
  color: ${({ theme }) => theme.color.warning};
`;

const PotRow = styled.div`
  padding: ${({ theme }) => `0 ${theme.space.xs} ${theme.space.sm}`};
`;

/** Phone layout of the "Todos" list: one tappable card per transaction. */
export function TxCards({
  rows,
  accountName,
  categoriesById,
  canAddToPot,
  readOnly,
  potPending,
  onOpen,
  onTogglePot,
}: {
  rows: Transaction[];
  accountName: Map<number, string>;
  categoriesById: Map<number, Category>;
  canAddToPot: boolean;
  readOnly: boolean;
  potPending: boolean;
  onOpen: (tx: Transaction) => void;
  onTogglePot: (tx: Transaction) => void;
}) {
  const t = useT();

  if (rows.length === 0) return <Muted>{t("transactions.empty")}</Muted>;

  return (
    <List>
      {rows.map((tx) => {
        const name =
          tx.merchant_clean || tx.merchant_raw || tx.description || "—";
        const category = tx.category_id
          ? categoriesById.get(tx.category_id)
          : undefined;
        const isTransfer = tx.kind === "transfer" && !!tx.transfer_group_id;
        const editable = !readOnly && !isTransfer;
        return (
          <Item key={tx.id}>
            <Main
              type="button"
              disabled={!editable}
              title={isTransfer ? t("transactions.transferHint") : undefined}
              onClick={() => onOpen(tx)}
            >
              <Merchant>{name}</Merchant>
              <Amount $in={tx.direction === "in"}>
                {tx.direction === "in" ? "+" : "−"}
                {formatMoney(tx.amount, tx.currency)}
              </Amount>
              <Sub>
                <span>{formatDate(tx.date)}</span>
                <span aria-hidden>·</span>
                <span>{accountName.get(tx.account_id) ?? "—"}</span>
                {!isTransfer && <FlowTag direction={tx.direction} />}
                {isTransfer ? (
                  <Chip>
                    <ArrowsLeftRight size={12} aria-hidden />
                    {t("transactions.transfer")}
                  </Chip>
                ) : (
                  <Chip $nature={category?.nature}>
                    {category?.name ?? t("common.uncategorized")}
                  </Chip>
                )}
                {tx.needs_review && (
                  <ReviewChip>
                    <Warning size={12} weight="fill" aria-hidden />
                    {t("transactions.review")}
                  </ReviewChip>
                )}
              </Sub>
            </Main>
            {!readOnly && tx.kind === "income" && canAddToPot && (
              <PotRow>
                <PotToggle
                  inPot={tx.adds_to_pot}
                  disabled={potPending}
                  onToggle={() => onTogglePot(tx)}
                />
              </PotRow>
            )}
          </Item>
        );
      })}
    </List>
  );
}

import { CheckCircle } from "@phosphor-icons/react";
import { useMemo } from "react";
import styled from "styled-components";

import { useT, type TKey } from "../i18n";
import { FlowTag } from "./FlowTag";
import { formatDate, formatMoney, getBaseCurrency } from "../lib/format";
import {
  useAccounts,
  useAdoptOwnTransfers,
  useCategories,
  useOwnTransferCandidates,
  useReviewQueue,
  useUpdateTransaction,
} from "../lib/queries";
import { Badge, Card, GhostButton, Muted, Num, Row, Select, Stack } from "./ui";

const SOURCE: Record<string, TKey> = {
  manual: "review.source.manual",
  csv: "review.source.csv",
  api: "review.source.api",
};

const Item = styled(Card)`
  display: grid;
  grid-template-columns: 1fr auto;
  gap: ${({ theme }) => theme.space.md};
  align-items: center;

  @media (max-width: ${({ theme }) => theme.bp.sm}) {
    grid-template-columns: 1fr;
  }
`;

const Meta = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.space.xxs};
`;

const Amount = styled(Num)<{ $in: boolean }>`
  font-weight: ${({ theme }) => theme.fontWeight.semibold};
  color: ${({ theme, $in }) => ($in ? theme.color.inflow : theme.color.text)};
`;

const Empty = styled(Card)`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.space.sm};
  color: ${({ theme }) => theme.color.success};
`;

const Notice = styled(Card)`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: ${({ theme }) => theme.space.md};
`;

const Heading = styled.h2`
  font-size: ${({ theme }) => theme.fontSize.md};
  font-weight: ${({ theme }) => theme.fontWeight.black};
  text-transform: uppercase;
`;

export function ReviewQueue() {
  const queue = useReviewQueue();
  const accounts = useAccounts();
  const categories = useCategories();
  const update = useUpdateTransaction();
  const ownTransfers = useOwnTransferCandidates();
  const adopt = useAdoptOwnTransfers();
  const t = useT();

  const accountName = useMemo(() => {
    const m = new Map<number, string>();
    (accounts.data ?? []).forEach((a) => m.set(a.id, a.name));
    return m;
  }, [accounts.data]);

  const active = (categories.data ?? []).filter((c) => !c.is_archived);
  const items = queue.data?.items ?? [];

  function resolve(id: number, categoryId: number | null) {
    update.mutate({ id, category_id: categoryId, needs_review: false });
  }

  if (queue.isLoading) return null;

  return (
    <Stack $gap="md">
      <Heading>{t("review.heading")}</Heading>
      {items.length === 0 ? (
        <Empty>
          <CheckCircle size={18} weight="fill" />
          {t("review.empty")}
        </Empty>
      ) : (
        <>
          <Muted>
            {t("review.summary", { count: queue.data?.total ?? 0 })}
          </Muted>
          {(ownTransfers.data?.count ?? 0) > 0 && (
            <Notice>
              <span>
                {t("review.ownTransfers", {
                  count: ownTransfers.data?.count ?? 0,
                })}
              </span>
              <GhostButton
                type="button"
                disabled={adopt.isPending}
                onClick={() => adopt.mutate()}
              >
                {t("review.markTransfers")}
              </GhostButton>
            </Notice>
          )}
          {items.map((tx) => (
            <Item key={tx.id}>
              <Meta>
                <Row $gap="sm">
                  <strong>
                    {tx.merchant_clean || tx.merchant_raw || tx.description || "—"}
                  </strong>
                  <Badge>
                    {tx.source in SOURCE ? t(SOURCE[tx.source]) : tx.source}
                  </Badge>
                </Row>
                <Muted as="span">
                  {formatDate(tx.date)} · {accountName.get(tx.account_id) ?? "—"} ·{" "}
                  <Amount $in={tx.direction === "in"}>
                    {tx.direction === "in" ? "+" : "−"}
                    {formatMoney(tx.amount, tx.currency)}
                  </Amount>{" "}
                  <FlowTag direction={tx.direction} />
                  {tx.currency !== getBaseCurrency() && (
                    <> (≈ {formatMoney(tx.amount_usd)})</>
                  )}
                </Muted>
              </Meta>
              <Row $gap="sm">
                <Select
                  aria-label={t("review.categoryFor", { name: tx.merchant_raw ?? tx.id })}
                  defaultValue={tx.category_id ?? ""}
                  onChange={(e) =>
                    resolve(tx.id, e.target.value ? Number(e.target.value) : null)
                  }
                >
                  <option value="">{t("review.pickCategory")}</option>
                  {active.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </Select>
                <GhostButton
                  type="button"
                  onClick={() => resolve(tx.id, tx.category_id)}
                >
                  {t("review.looksFine")}
                </GhostButton>
              </Row>
            </Item>
          ))}
        </>
      )}
    </Stack>
  );
}

import { CaretLeft, CaretRight, Copy } from "@phosphor-icons/react";
import { useEffect, useMemo, useState } from "react";
import styled from "styled-components";

import { DecimalInput } from "../components/DecimalInput";
import {
  Button,
  Card,
  ErrorText,
  GhostButton,
  Muted,
  Num,
  PageTitle,
  Stack,
} from "../components/ui";
import { useT } from "../i18n";
import { errorMessage } from "../i18n/errors";
import { formatMonth, formatMoney, toPlotNumber } from "../lib/format";
import { useMeta } from "../lib/meta";
import { useBudget, useCopyBudget, useSaveBudget } from "../lib/queries";
import type { BudgetLine } from "../lib/types";

function shiftMonth(month: string, delta: number): string {
  const [y, m] = month.split("-").map(Number);
  const idx = y * 12 + (m - 1) + delta;
  return `${Math.floor(idx / 12)}-${String((idx % 12) + 1).padStart(2, "0")}`;
}

const Line = styled.div`
  display: grid;
  grid-template-columns: minmax(10rem, 18rem) 7rem 4.5rem minmax(0, 1fr) 12rem;
  gap: ${({ theme }) => theme.space.md};
  align-items: center;
  padding: ${({ theme }) => `${theme.space.sm} 0`};

  & + & {
    border-top: 1px solid ${({ theme }) => theme.color.borderSoft};
  }

  @media (max-width: ${({ theme }) => theme.bp.sm}) {
    grid-template-columns: 1fr auto auto;
    grid-template-areas:
      "name name name"
      "bar bar bar"
      "amount roll remaining";
    gap: ${({ theme }) => theme.space.sm};
    column-gap: ${({ theme }) => theme.space.md};

    & > *:nth-child(1) {
      grid-area: name;
    }
    & > *:nth-child(2) {
      grid-area: amount;
    }
    & > *:nth-child(3) {
      grid-area: roll;
    }
    & > *:nth-child(4) {
      grid-area: bar;
    }
    & > *:nth-child(5) {
      grid-area: remaining;
      text-align: right;
    }
  }
`;

const Name = styled.span<{ $strong?: boolean }>`
  font-weight: ${({ theme, $strong }) =>
    $strong ? theme.fontWeight.semibold : theme.fontWeight.regular};
`;

const Bar = styled.div`
  height: 0.5rem;
  border-radius: 2px;
  background: ${({ theme }) => theme.color.dayFuture};
  overflow: hidden;
`;

const BarFill = styled.div<{ $pct: number; $over: boolean }>`
  height: 100%;
  width: ${({ $pct }) => Math.min(100, Math.max(0, $pct))}%;
  border-radius: inherit;
  background: ${({ theme, $over, $pct }) =>
    $over
      ? theme.color.dangerFill
      : $pct >= 85
        ? theme.color.warningFill
        : theme.color.successFill};
`;

const Remaining = styled.span<{ $negative: boolean }>`
  text-align: right;
  white-space: nowrap;
  font-family: ${({ theme }) => theme.font.mono};
  font-size: ${({ theme }) => theme.fontSize.sm};
  font-variant-numeric: tabular-nums;
  color: ${({ theme, $negative }) =>
    $negative ? theme.color.danger : theme.color.textMuted};
`;

const Toolbar = styled.div`
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: ${({ theme }) => theme.space.sm};
`;

const Grow = styled.div`
  flex: 1;
`;

const MonthName = styled.strong`
  min-width: 8rem;
  text-align: center;
  font-family: ${({ theme }) => theme.font.mono};
  font-size: ${({ theme }) => theme.fontSize.sm};
  text-transform: uppercase;
  letter-spacing: 0.04em;
`;

const Roll = styled.label`
  display: inline-flex;
  align-items: center;
  gap: ${({ theme }) => theme.space.xs};
  font-size: ${({ theme }) => theme.fontSize.sm};
  white-space: nowrap;
`;

const ToggleUnused = styled.button`
  margin-top: ${({ theme }) => theme.space.md};
  border: none;
  background: none;
  padding: 0;
  color: ${({ theme }) => theme.color.textMuted};
  font-size: ${({ theme }) => theme.fontSize.sm};
  cursor: pointer;

  &:hover {
    color: ${({ theme }) => theme.color.text};
  }
`;

const SmallInput = styled(DecimalInput)`
  padding: ${({ theme }) => `${theme.space.xs} ${theme.space.sm}`};
  font-family: ${({ theme }) => theme.font.mono};
  text-align: right;
`;

interface Draft {
  amount: string;
  rollover: boolean;
}

export function Budget() {
  const t = useT();
  const [month, setMonth] = useState(() =>
    new Date().toISOString().slice(0, 7),
  );
  const { data, isLoading } = useBudget(month);
  const save = useSaveBudget(month);
  const copy = useCopyBudget(month);
  const meta = useMeta();
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [error, setError] = useState<string | null>(null);
  const [showUnused, setShowUnused] = useState(false);

  useEffect(() => {
    if (!data) return;
    const next: Record<string, Draft> = {};
    for (const line of data.lines) {
      next[String(line.category_id)] = {
        amount: line.amount_usd,
        rollover: line.rollover,
      };
    }
    setDrafts(next);
  }, [data]);

  const dirty = useMemo(() => {
    if (!data) return false;
    return data.lines.some((l) => {
      const d = drafts[String(l.category_id)];
      return d && (d.amount !== l.amount_usd || d.rollover !== l.rollover);
    });
  }, [data, drafts]);

  if (isLoading || !data) return <Muted>{t("budget.loading")}</Muted>;

  const key = (l: BudgetLine) => String(l.category_id);
  const rank = (l: BudgetLine) => {
    if (l.category_id === null) return 0;
    const d = drafts[key(l)];
    const budgeted = Number.parseFloat(d?.amount ?? l.amount_usd);
    const spent = Number.parseFloat(l.spent_usd);
    return budgeted > 0 ? 1 : spent > 0 ? 2 : 3;
  };
  const rows = [...data.lines].sort(
    (a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name),
  );
  // Categories with no budget and no spend this month are folded away.
  const unusedCount = rows.filter((l) => rank(l) === 3).length;
  const visible = showUnused ? rows : rows.filter((l) => rank(l) < 3);

  async function persist() {
    setError(null);
    try {
      await save.mutateAsync(
        rows.map((l) => ({
          category_id: l.category_id,
          amount_usd: drafts[key(l)]?.amount ?? "0",
          rollover: drafts[key(l)]?.rollover ?? false,
        })),
      );
    } catch (err) {
      setError(err ? errorMessage(err) : t("budget.couldNotSave"));
    }
  }

  async function copyPrevious() {
    setError(null);
    try {
      await copy.mutateAsync();
    } catch (err) {
      setError(err ? errorMessage(err) : t("budget.nothingToCopy"));
    }
  }


  return (
    <Stack $gap="lg">
      <PageTitle>{t("budget.title")}</PageTitle>

      <Toolbar>
        <GhostButton
          type="button"
          onClick={() => setMonth(shiftMonth(month, -1))}
          aria-label={t("common.previousMonth")}
        >
          <CaretLeft size={16} />
        </GhostButton>
        <MonthName>{formatMonth(month)}</MonthName>
        <GhostButton
          type="button"
          onClick={() => setMonth(shiftMonth(month, 1))}
          aria-label={t("common.nextMonth")}
        >
          <CaretRight size={16} />
        </GhostButton>
        <Grow />
        {!meta.demo_mode && (
          <>
            <GhostButton type="button" onClick={copyPrevious}>
              <Copy size={16} /> {t("budget.copyLastMonth")}
            </GhostButton>
            <Button
              type="button"
              disabled={!dirty || save.isPending}
              onClick={persist}
            >
              {save.isPending ? t("common.saving") : t("budget.save")}
            </Button>
          </>
        )}
      </Toolbar>

      <Card>
        {visible.map((line) => {
          const d = drafts[key(line)] ?? {
            amount: line.amount_usd,
            rollover: line.rollover,
          };
          const budgeted =
            toPlotNumber(d.amount) + toPlotNumber(line.rollover_in_usd);
          const spent = toPlotNumber(line.spent_usd);
          const hasBudget = budgeted > 0;
          const over = spent > budgeted;
          const pct = hasBudget ? (spent / budgeted) * 100 : spent > 0 ? 100 : 0;
          return (
            <Line key={key(line)}>
              <Name $strong={line.category_id === null}>
                {line.name}
                {toPlotNumber(line.rollover_in_usd) > 0 && (
                  <Muted as="span">
                    {" "}
                    {t("budget.rolledOver", {
                      amount: formatMoney(line.rollover_in_usd, "USD"),
                    })}
                  </Muted>
                )}
              </Name>
              <SmallInput
                aria-label={t("budget.budgetFor", { name: line.name })}
                disabled={meta.demo_mode}
                value={d.amount}
                onChange={(e) =>
                  setDrafts((s) => ({
                    ...s,
                    [key(line)]: { ...d, amount: e.target.value },
                  }))
                }
              />
              <Roll title={t("budget.rollHint")}>
                <input
                  type="checkbox"
                  aria-label={t("budget.rolloverFor", { name: line.name })}
                  disabled={meta.demo_mode}
                  checked={d.rollover}
                  onChange={(e) =>
                    setDrafts((s) => ({
                      ...s,
                      [key(line)]: { ...d, rollover: e.target.checked },
                    }))
                  }
                />
                <Muted as="span">{t("budget.roll")}</Muted>
              </Roll>
              <Bar>
                <BarFill $pct={pct} $over={over && (hasBudget || spent > 0)} />
              </Bar>
              <Remaining $negative={over && spent > 0}>
                <Num>
                  {hasBudget
                    ? t("budget.spentOf", {
                        spent: formatMoney(line.spent_usd, "USD"),
                        budget: formatMoney(d.amount, "USD"),
                      })
                    : formatMoney(line.spent_usd, "USD")}
                </Num>
              </Remaining>
            </Line>
          );
        })}
        {unusedCount > 0 && (
          <ToggleUnused type="button" onClick={() => setShowUnused((v) => !v)}>
            {showUnused
              ? t("budget.hideUnused")
              : t("budget.showUnused", { count: unusedCount })}
          </ToggleUnused>
        )}
      </Card>

      {error && <ErrorText>{error}</ErrorText>}
    </Stack>
  );
}

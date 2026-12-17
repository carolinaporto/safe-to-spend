import { CaretLeft, CaretRight, Copy } from "@phosphor-icons/react";
import { useEffect, useMemo, useState } from "react";
import styled from "styled-components";

import { Link } from "react-router-dom";

import { DecimalInput } from "../components/DecimalInput";
import {
  EquationList,
  type EquationLine,
} from "../components/placar/EquationList";
import { StatTiles, type StatTile } from "../components/placar/StatTiles";
import {
  Button,
  Card,
  CardTitle,
  ErrorText,
  GhostButton,
  Muted,
  PageTitle,
  Stack,
} from "../components/ui";
import { useT } from "../i18n";
import { errorText, type UiError } from "../i18n/errors";
import {
  formatMoney,
  formatMonth,
  localISOMonth,
  toPlotNumber,
} from "../lib/format";
import { useMeta } from "../lib/meta";
import {
  useBudget,
  useCopyBudget,
  useMonthlySummary,
  useOverview,
  useSaveBudget,
} from "../lib/queries";
import { settingsPath } from "../lib/routes";
import type { BudgetLine, BudgetMonth, DashboardOverview } from "../lib/types";

function shiftMonth(month: string, delta: number): string {
  const [y, m] = month.split("-").map(Number);
  const idx = y * 12 + (m - 1) + delta;
  return `${Math.floor(idx / 12)}-${String((idx % 12) + 1).padStart(2, "0")}`;
}

// One limit: name with "spent of limit" under it, the limit field and the
// rollover toggle on the right, a thin bar below the name.
const Line = styled.div`
  display: grid;
  grid-template-columns: minmax(0, 1fr) 7rem auto;
  grid-template-areas:
    "name amount roll"
    "bar . .";
  column-gap: ${({ theme }) => theme.space.md};
  row-gap: ${({ theme }) => theme.space.xs};
  align-items: center;
  padding: ${({ theme }) => `${theme.space.sm} 0`};

  & + & {
    border-top: 1px solid ${({ theme }) => theme.color.borderSoft};
  }

  & > *:nth-child(1) {
    grid-area: name;
    min-width: 0;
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

  @media (max-width: ${({ theme }) => theme.bp.sm}) {
    grid-template-columns: minmax(0, 1fr) 6rem auto;
    column-gap: ${({ theme }) => theme.space.sm};
  }
`;

const Name = styled.div<{ $strong?: boolean }>`
  > span:first-child {
    font-weight: ${({ theme, $strong }) =>
      $strong ? theme.fontWeight.semibold : theme.fontWeight.medium};
  }
`;

const Spent = styled.span<{ $negative: boolean }>`
  display: block;
  font-family: ${({ theme }) => theme.font.mono};
  font-size: ${({ theme }) => theme.fontSize.xs};
  font-variant-numeric: tabular-nums;
  color: ${({ theme, $negative }) =>
    $negative ? theme.color.danger : theme.color.textMuted};
`;

const Carry = styled.span`
  display: block;
  font-size: ${({ theme }) => theme.fontSize.xs};
  color: ${({ theme }) => theme.color.success};
`;

const Bar = styled.div`
  height: 0.25rem;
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
  min-width: 9rem;
  text-align: center;
  font-size: ${({ theme }) => theme.fontSize.md};
  font-weight: ${({ theme }) => theme.fontWeight.semibold};

  &::first-letter {
    text-transform: uppercase;
  }
`;

// Shows only with unsaved edits, pinned above the phone's bottom nav.
const SaveBar = styled.div`
  position: sticky;
  bottom: ${({ theme }) => theme.space.md};
  z-index: 5;
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: ${({ theme }) => theme.space.md};
  padding: ${({ theme }) => `${theme.space.sm} ${theme.space.md}`};
  background: ${({ theme }) => theme.color.surfaceRaised};
  border: 1px solid ${({ theme }) => theme.color.border};
  border-radius: ${({ theme }) => theme.radius.lg};
  box-shadow: ${({ theme }) => theme.shadow.md};

  span {
    font-size: ${({ theme }) => theme.fontSize.sm};
    color: ${({ theme }) => theme.color.textMuted};
  }

  @media (max-width: ${({ theme }) => theme.bp.md}) {
    bottom: calc(
      ${({ theme }) => theme.layout.bottomNavHeight} +
        ${({ theme }) => theme.space.sm}
    );
  }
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

/* ------------------------------------------------------------ plan header */

const neg = (v: string) => v.trim().startsWith("-");
const abs = (v: string) => v.replace("-", "");

/** The month's plan, as Home shows it — only values the API already gives. */
function monthLines(
  t: ReturnType<typeof useT>,
  m: BudgetMonth,
): EquationLine[] {
  const carried = m.carry_in !== "0.00";
  return [
    { op: "", label: t("planCards.month.income"), value: m.income },
    { op: "−", label: t("planCards.month.fixed"), value: m.fixed_costs },
    { op: "−", label: t("planCards.month.savings"), value: m.savings },
    ...(carried
      ? [
          {
            op: neg(m.carry_in) ? ("−" as const) : ("+" as const),
            label: neg(m.carry_in)
              ? t("planCards.month.overspentLast")
              : t("planCards.month.leftFromLast"),
            value: abs(m.carry_in),
          },
        ]
      : []),
    {
      op: "=",
      label: t("planCards.month.toSpend"),
      value: m.spendable,
      tone: neg(m.spendable) ? "danger" : "neutral",
    },
  ];
}

function potLines(
  t: ReturnType<typeof useT>,
  o: DashboardOverview,
): EquationLine[] | null {
  if (
    o.pot_source === "amount" &&
    o.pot_usd != null &&
    o.pot_amount_usd != null &&
    o.pot_added_usd != null &&
    o.pot_spent_usd != null
  ) {
    return [
      {
        op: "",
        label: t("planCards.pot.startedWith"),
        value: o.pot_amount_usd,
      },
      { op: "+", label: t("planCards.pot.added"), value: o.pot_added_usd },
      { op: "−", label: t("planCards.pot.spent"), value: o.pot_spent_usd },
      {
        op: "=",
        label: t("planCards.pot.now"),
        value: o.pot_usd,
        tone: neg(o.pot_usd) ? "danger" : "neutral",
      },
    ];
  }
  return null;
}

function usePlanView(month: string) {
  const t = useT();
  const overview = useOverview();
  const o = overview.data;
  const monthly = o?.mode === "monthly";
  const summary = useMonthlySummary(monthly);
  if (!o) return null;

  if (monthly) {
    const s = summary.data;
    // The API names a month by its first day ("2026-12-01"); this page by
    // "2026-12".
    const m =
      s?.months.find((x) => x.month.slice(0, 7) === month) ??
      (s?.current.month.slice(0, 7) === month ? s.current : undefined);
    if (!m) return { title: t("budget.plan.title"), lines: null, tiles: [] };
    const tiles: StatTile[] = [
      { label: t("planCards.month.toSpend"), value: formatMoney(m.spendable) },
      { label: t("planCards.month.spent"), value: formatMoney(m.spent) },
      {
        label: t("planCards.month.left"),
        value: formatMoney(m.leftover),
        tone: neg(m.leftover) ? "danger" : "success",
      },
    ];
    return { title: t("budget.plan.title"), lines: monthLines(t, m), tiles };
  }

  // Pot mode: the pot equation when the pot is a stated amount; otherwise the
  // monthly ceiling the overview already works out.
  const lines = potLines(t, o) ?? [
    { op: "", label: t("budget.plan.ceiling"), value: o.monthly_ceiling_usd },
    { op: "−", label: t("planCards.month.spent"), value: o.mtd_spend_usd },
    {
      op: "=",
      label: t("budget.plan.monthLeft"),
      value: o.remaining_month_usd,
      tone: neg(o.remaining_month_usd) ? "danger" : "success",
    },
  ];
  const tiles: StatTile[] = [
    {
      label: t("budget.plan.ceiling"),
      value: formatMoney(o.monthly_ceiling_usd),
    },
    { label: t("planCards.month.spent"), value: formatMoney(o.mtd_spend_usd) },
    {
      label: t("budget.plan.monthLeft"),
      value: formatMoney(o.remaining_month_usd),
      tone: neg(o.remaining_month_usd) ? "danger" : "success",
    },
  ];
  return { title: t("budget.plan.potTitle"), lines, tiles };
}

const PlanHead = styled.div`
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: ${({ theme }) => theme.space.sm};
  margin-bottom: ${({ theme }) => theme.space.md};
`;

const EditLink = styled(Link)`
  font-size: ${({ theme }) => theme.fontSize.sm};
  color: ${({ theme }) => theme.color.textMuted};
  text-decoration: underline;
  text-underline-offset: 3px;

  &:hover {
    color: ${({ theme }) => theme.color.text};
  }
`;

/* Phone: stacked. ≥1440: plan | limits. ≥1920: plan | limits (2 cols) | summary. */
const Columns = styled.div`
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: ${({ theme }) => theme.space.lg};
  align-items: start;

  @media (min-width: ${({ theme }) => theme.bp.xl}) {
    grid-template-columns: 21rem minmax(0, 1fr);
  }

  @media (min-width: ${({ theme }) => theme.bp.xxl}) {
    grid-template-columns: 21rem minmax(0, 1fr) 18rem;
  }
`;

const Side = styled.div`
  @media (min-width: ${({ theme }) => theme.bp.xl}) {
    position: sticky;
    top: calc(
      ${({ theme }) => theme.layout.topNavHeight} +
        ${({ theme }) => theme.space.lg}
    );
  }
`;

const Summary = styled(Side)`
  display: none;

  @media (min-width: ${({ theme }) => theme.bp.xxl}) {
    display: block;
  }
`;

/* At ≥1920 the limits flow into two columns. */
const LimitList = styled.div`
  @media (min-width: ${({ theme }) => theme.bp.xxl}) {
    column-count: 2;
    column-gap: ${({ theme }) => theme.space.xl};

    & > * {
      break-inside: avoid;
    }
    & > * + * {
      border-top: 1px solid ${({ theme }) => theme.color.borderSoft};
    }
  }
`;

interface Draft {
  amount: string;
  rollover: boolean;
}

export function Budget() {
  const t = useT();
  const [month, setMonth] = useState(() => localISOMonth());
  const { data, isLoading } = useBudget(month);
  const save = useSaveBudget(month);
  const copy = useCopyBudget(month);
  const meta = useMeta();
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [error, setError] = useState<UiError>(null);
  const [showUnused, setShowUnused] = useState(false);
  const planView = usePlanView(month);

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
      setError(err ?? "budget.couldNotSave");
    }
  }

  async function copyPrevious() {
    setError(null);
    try {
      await copy.mutateAsync();
    } catch (err) {
      setError(err ?? "budget.nothingToCopy");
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
          </>
        )}
      </Toolbar>

      <Columns>
        <Side>
          <Card>
            <PlanHead>
              <CardTitle>{planView?.title ?? t("budget.plan.title")}</CardTitle>
              <EditLink to={settingsPath("plan")}>
                {t("budget.plan.edit")}
              </EditLink>
            </PlanHead>
            {planView?.lines ? (
              <EquationList lines={planView.lines} />
            ) : planView ? (
              <Muted>{t("budget.plan.noMonth")}</Muted>
            ) : null}
          </Card>
        </Side>

        <Card>
          <PlanHead>
            <CardTitle>{t("budget.plan.limits")}</CardTitle>
          </PlanHead>
          <LimitList>
            {visible.map((line) => {
              const d = drafts[key(line)] ?? {
                amount: line.amount_usd,
                rollover: line.rollover,
              };
              const budgeted =
                toPlotNumber(d.amount) + toPlotNumber(line.rollover_in_usd);
              const spent = toPlotNumber(line.spent_usd);
              const hasBudget = budgeted > 0;
              // No limit set is not "over": the bar stays empty and the
              // amount neutral until a limit is typed.
              const over = hasBudget && spent > budgeted;
              const pct = hasBudget ? (spent / budgeted) * 100 : 0;
              const label =
                line.category_id === null ? t("budget.overall") : line.name;
              return (
                <Line key={key(line)}>
                  <Name $strong={line.category_id === null}>
                    <span>{label}</span>
                    <Spent $negative={over}>
                      {hasBudget
                        ? t("budget.spentOf", {
                            spent: formatMoney(line.spent_usd),
                            budget: formatMoney(d.amount),
                          })
                        : t("budget.noLimit", {
                            spent: formatMoney(line.spent_usd),
                          })}
                    </Spent>
                    {toPlotNumber(line.rollover_in_usd) > 0 && (
                      <Carry>
                        {t("budget.rolledOver", {
                          amount: formatMoney(line.rollover_in_usd),
                        })}
                      </Carry>
                    )}
                  </Name>
                  <SmallInput
                    aria-label={t("budget.budgetFor", { name: label })}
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
                      aria-label={t("budget.rolloverFor", { name: label })}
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
                    <BarFill $pct={pct} $over={over} />
                  </Bar>
                </Line>
              );
            })}
          </LimitList>
          {unusedCount > 0 && (
            <ToggleUnused
              type="button"
              onClick={() => setShowUnused((v) => !v)}
            >
              {showUnused
                ? t("budget.hideUnused")
                : t("budget.showUnused", { count: unusedCount })}
            </ToggleUnused>
          )}
        </Card>

        {planView && planView.tiles.length > 0 && (
          <Summary>
            <Card>
              <PlanHead>
                <CardTitle>{t("budget.plan.summary")}</CardTitle>
              </PlanHead>
              <StatTiles tiles={planView.tiles} min="100%" />
            </Card>
          </Summary>
        )}
      </Columns>

      {error != null && <ErrorText>{errorText(error)}</ErrorText>}

      {dirty && !meta.demo_mode && (
        <SaveBar role="status">
          <span>{t("budget.unsaved")}</span>
          <Button type="button" disabled={save.isPending} onClick={persist}>
            {save.isPending ? t("common.saving") : t("budget.save")}
          </Button>
        </SaveBar>
      )}
    </Stack>
  );
}

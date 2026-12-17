import {
  ArrowRight,
  CalendarBlank,
  CaretLeft,
  CaretRight,
  CreditCard,
  HandCoins,
  Tray,
  Warning,
  type Icon,
} from "@phosphor-icons/react";
import { useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import styled, { useTheme } from "styled-components";

import { AddTransactionForm } from "../components/AddTransactionForm";
import {
  CashflowChart,
  MonthPaceChart,
  NATURE_ORDER,
  ProjectionChart,
} from "../components/charts";
import {
  AllocationBar,
  BudgetStatus,
  CategoryBars,
} from "../components/dashboard";
import {
  Card,
  CardHead,
  CardTitle,
  GhostButton,
  Muted,
} from "../components/ui";
import {
  DaySquares,
  HeroFigure,
  Kicker,
  LegendSwatch,
  StatTiles,
  type DaySquare,
} from "../components/placar";
import { t as translate, useT, type TKey } from "../i18n";
import {
  formatDate,
  formatDecimal,
  formatLongDay,
  formatMoney,
  formatMonth,
  formatShortDate,
  toPlotNumber,
  getBaseCurrency,
} from "../lib/format";
import { ledgerPath, settingsPath } from "../lib/routes";
import {
  useBudget,
  useCards,
  useCategories,
  useIncomeSummary,
  useCashflow,
  useDashboardBalances,
  useMonthPace,
  useMonthSummary,
  useOverview,
  usePeopleBalances,
  useProjection,
  useTransactions,
} from "../lib/queries";
import type { MonthPace, TrafficLight } from "../lib/types";
import { MonthlyCards, PotCard } from "./home/PlanCards";

const currentMonth = () => new Date().toISOString().slice(0, 7);

function shiftMonth(month: string, delta: number): string {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

function monthLabel(month: string, style: "long" | "short" = "long"): string {
  return formatMonth(month, style);
}

const todayLabel = () => formatLongDay();

type Tone = "success" | "warning" | "danger";

const LIGHT_TOKEN: Record<TrafficLight, Tone> = {
  green: "success",
  warning: "warning",
  danger: "danger",
};

const neg = (v: string) => v.trim().startsWith("-");
const abs = (v: string) => v.replace("-", "");

/** One square per day of the month from the pace series: past days over the
 *  even daily share of the ceiling turn coral. Display only. */
function monthSquares(pace: MonthPace, today: string) {
  const target = toPlotNumber(pace.monthly_ceiling_usd) / Math.max(1, pace.days.length);
  let over = 0;
  let past = 0;
  const days: DaySquare[] = pace.days.map((d) => {
    const label = d.spent_usd != null ? `${formatShortDate(d.date)} · ${formatMoney(d.spent_usd)}` : formatShortDate(d.date);
    if (d.date === today) return { status: "today", label };
    if (d.spent_usd == null || d.date > today) return { status: "future", label };
    past += 1;
    const isOver = target > 0 && toPlotNumber(d.spent_usd) > target;
    if (isOver) over += 1;
    return { status: isOver ? "over" : "done", label };
  });
  return { days, over, past, target: target.toFixed(2) };
}

const ACCOUNT_KIND: Record<string, TKey> = {
  checking: "settings.accounts.kinds.checking",
  savings: "settings.accounts.kinds.savings",
  investment: "settings.accounts.kinds.investment",
  credit_card: "settings.accounts.kinds.credit_card",
  cash: "settings.accounts.kinds.cash",
  external: "settings.accounts.kinds.external",
};
const accountKindLabel = (kind: string) =>
  kind in ACCOUNT_KIND ? translate(ACCOUNT_KIND[kind]) : kind.replace("_", " ");

/* ------------------------------------------------------------------ layout */


const Page = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.space.lg};
  min-width: 0;
`;

// Dashboard on the left; entry form, Atenção, Dinheiro and the latest
// transactions on the right. From 1920px the right side splits in two fixed
// columns (Atenção + Dinheiro | form + latest). Below the large breakpoint it
// is one column: form (tablet only), Atenção, dashboard, Dinheiro, latest.
const Split = styled.div`
  display: grid;
  grid-template-columns: minmax(0, 1fr) ${({ theme }) => theme.layout.asideWidth};
  gap: ${({ theme }) => theme.space.lg};
  align-items: start;

  @media (max-width: ${({ theme }) => theme.bp.lg}) {
    grid-template-columns: minmax(0, 1fr);
  }

  @media (min-width: ${({ theme }) => theme.bp.xxl}) {
    grid-template-columns:
      minmax(0, 1fr)
      calc(2 * ${({ theme }) => theme.layout.asideWidth} + ${({ theme }) => theme.space.lg});
  }
`;

const AsideWrap = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.space.lg};
  min-width: 0;

  @media (max-width: ${({ theme }) => theme.bp.lg}) {
    display: contents;
  }

  @media (min-width: ${({ theme }) => theme.bp.xxl}) {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    align-items: start;
  }
`;

const AsideCol = styled.div`
  display: contents;

  @media (min-width: ${({ theme }) => theme.bp.xxl}) {
    display: flex;
    flex-direction: column;
    gap: ${({ theme }) => theme.space.lg};
    min-width: 0;
  }
`;

const Slot = styled.div<{ $order: number }>`
  order: ${({ $order }) => $order};
  min-width: 0;

  @media (max-width: ${({ theme }) => theme.bp.md}) {
    &[data-desktop] {
      display: none;
    }
  }
`;

const Column = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.space.lg};
  min-width: 0;
`;


const TwoOne = styled.div`
  display: grid;
  grid-template-columns: minmax(0, 2fr) minmax(0, 1fr);
  gap: ${({ theme }) => theme.space.lg};

  @media (max-width: 89.99em) {
    grid-template-columns: minmax(0, 1fr);
  }
`;

const Halves = styled.div`
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: ${({ theme }) => theme.space.lg};

  @media (max-width: 89.99em) {
    grid-template-columns: minmax(0, 1fr);
  }
`;

/* -------------------------------------------------------------------- hero */

const Hero = styled(Card)`
  display: grid;
  grid-template-columns: minmax(16rem, 26rem) minmax(0, 1fr);
  gap: ${({ theme }) => theme.space.xxl};
  align-items: stretch;

  @media (max-width: ${({ theme }) => theme.bp.md}) {
    grid-template-columns: minmax(0, 1fr);
    gap: ${({ theme }) => theme.space.xl};
  }
`;

const HeroMain = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.space.sm};
  min-width: 0;
`;

const Eyebrow = styled.span`
  color: ${({ theme }) => theme.color.textMuted};
  font-size: ${({ theme }) => theme.fontSize.sm};
`;



const Facts = styled.dl`
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 6.5rem), 1fr));
  gap: ${({ theme }) => theme.space.md};
  margin-top: auto;
  padding-top: ${({ theme }) => theme.space.lg};
`;

const Fact = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.space.xxs};
  min-width: 0;

  dt {
    color: ${({ theme }) => theme.color.textFaint};
    font-size: ${({ theme }) => theme.fontSize.xs};
  }

  dd {
    font-variant-numeric: tabular-nums;
    font-weight: ${({ theme }) => theme.fontWeight.medium};
  }
`;

const FactValue = styled.dd<{ $negative?: boolean }>`
  color: ${({ theme, $negative }) =>
    $negative ? theme.color.danger : theme.color.text};
`;

const MonthBar = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.space.xs};
  margin-top: ${({ theme }) => theme.space.md};
  font-size: ${({ theme }) => theme.fontSize.xs};
  color: ${({ theme }) => theme.color.textFaint};
`;



const HeroChart = styled.div`
  display: flex;
  flex-direction: column;
  min-width: 0;
`;

const Key = styled.span`
  display: inline-flex;
  align-items: center;
  gap: ${({ theme }) => theme.space.md};
  font-size: ${({ theme }) => theme.fontSize.xs};
  color: ${({ theme }) => theme.color.textFaint};
`;

const Swatch = styled.span<{ $color: string; $dashed?: boolean }>`
  display: inline-block;
  width: 0.875rem;
  margin-right: ${({ theme }) => theme.space.xs};
  vertical-align: middle;
  border-top: 2px ${({ $dashed }) => ($dashed ? "dashed" : "solid")}
    ${({ $color }) => $color};
`;

/* ------------------------------------------------------------------- stats */





/* ------------------------------------------------------------------- cards */

const HeadRight = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.space.sm};
  font-size: ${({ theme }) => theme.fontSize.xs};
  color: ${({ theme }) => theme.color.textMuted};
  font-variant-numeric: tabular-nums;
`;

const Chip = styled.span<{ $tone?: Tone }>`
  padding: ${({ theme }) => `${theme.space.xxs} ${theme.space.sm}`};
  border-radius: ${({ theme }) => theme.radius.pill};
  background: ${({ theme }) => theme.color.surfaceRaised};
  color: ${({ theme, $tone }) =>
    $tone ? theme.color[$tone] : theme.color.textMuted};
  font-size: ${({ theme }) => theme.fontSize.xs};
  font-weight: ${({ theme }) => theme.fontWeight.medium};
  white-space: nowrap;
`;

const MoreLink = styled(Link)`
  display: inline-flex;
  align-items: center;
  gap: ${({ theme }) => theme.space.xs};
  font-size: ${({ theme }) => theme.fontSize.xs};
  color: ${({ theme }) => theme.color.textMuted};

  &:hover {
    color: ${({ theme }) => theme.color.text};
  }
`;

const StepBtn = styled(GhostButton)`
  min-height: 1.75rem;
  padding: ${({ theme }) => `0 ${theme.space.sm}`};
  font-size: ${({ theme }) => theme.fontSize.xs};
  border-color: ${({ theme }) => theme.color.borderSoft};
`;

const BigLine = styled.div`
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: ${({ theme }) => `${theme.space.xs} ${theme.space.md}`};
  margin-bottom: ${({ theme }) => theme.space.lg};
  font-variant-numeric: tabular-nums;
`;

const BigNum = styled.span`
  font-size: ${({ theme }) => theme.fontSize.xl};
  font-weight: ${({ theme }) => theme.fontWeight.semibold};
  letter-spacing: -0.01em;
`;

const NatureKey = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: ${({ theme }) => theme.space.md};
  margin-top: ${({ theme }) => theme.space.sm};
  font-size: ${({ theme }) => theme.fontSize.xs};
  color: ${({ theme }) => theme.color.textMuted};
`;

const NatureDot = styled.span<{ $color: string }>`
  display: inline-block;
  width: 0.5rem;
  height: 0.5rem;
  margin-right: ${({ theme }) => theme.space.xs};
  border-radius: ${({ theme }) => theme.radius.sm};
  background: ${({ $color }) => $color};
`;

/* ---------------------------------------------------------------- heads-up */

const List = styled.ul`
  list-style: none;
  display: flex;
  flex-direction: column;
`;

const Item = styled.li<{ $tone?: Tone }>`
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: center;
  gap: ${({ theme }) => theme.space.md};
  padding: ${({ theme }) => `${theme.space.sm} 0`};
  font-size: ${({ theme }) => theme.fontSize.sm};

  & + & {
    border-top: 1px solid ${({ theme }) => theme.color.borderSoft};
  }

  > svg {
    color: ${({ theme, $tone }) =>
      $tone ? theme.color[$tone] : theme.color.textFaint};
  }
`;

const ItemText = styled.div`
  display: flex;
  flex-direction: column;
  min-width: 0;
`;

const ItemSub = styled.span`
  color: ${({ theme }) => theme.color.textFaint};
  font-size: ${({ theme }) => theme.fontSize.xs};
`;

const ItemAmount = styled.span<{ $tone?: Tone }>`
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
  color: ${({ theme, $tone }) =>
    $tone ? theme.color[$tone] : theme.color.text};
`;

function HeadsUpItem({
  icon: IconCmp,
  tone,
  title,
  sub,
  amount,
  to,
}: {
  icon: Icon;
  tone?: Tone;
  title: ReactNode;
  sub?: ReactNode;
  amount?: ReactNode;
  to?: string;
}) {
  const text = (
    <ItemText>
      <span>{title}</span>
      {sub && <ItemSub>{sub}</ItemSub>}
    </ItemText>
  );
  return (
    <Item $tone={tone}>
      <IconCmp size={18} />
      {to ? <Link to={to}>{text}</Link> : text}
      <ItemAmount $tone={tone}>{amount}</ItemAmount>
    </Item>
  );
}

/* ---------------------------------------------------------------- accounts */

/* -------------------------------------------------------------------- page */

const MoneyRows = styled.ul`
  display: flex;
  flex-direction: column;
  margin: 0;
  padding: 0;
  list-style: none;
`;

const MoneyRow = styled.li`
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

const MoneyAmount = styled.span<{ $negative?: boolean; $tone?: Tone }>`
  font-family: ${({ theme }) => theme.font.mono};
  font-variant-numeric: tabular-nums;
  font-weight: ${({ theme }) => theme.fontWeight.semibold};
  text-align: right;
  white-space: nowrap;
  color: ${({ theme, $negative, $tone }) =>
    $negative ? theme.color.danger : $tone ? theme.color[$tone] : theme.color.text};
`;

const Approx = styled.span`
  display: block;
  font-family: ${({ theme }) => theme.font.body};
  font-size: ${({ theme }) => theme.fontSize.xs};
  font-weight: ${({ theme }) => theme.fontWeight.regular};
  color: ${({ theme }) => theme.color.textMuted};
`;

const SubHead = styled.h3`
  margin: ${({ theme }) => theme.space.md} 0 0;
  font-family: ${({ theme }) => theme.font.mono};
  font-size: ${({ theme }) => theme.fontSize.xs};
  font-weight: ${({ theme }) => theme.fontWeight.semibold};
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: ${({ theme }) => theme.color.textMuted};
`;

const MoneyLinks = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: ${({ theme }) => theme.space.md};
  margin-top: ${({ theme }) => theme.space.md};
`;

/** Accounts, money per currency, income received and FX cost (was Renda). */
function MoneyCard({
  cardByAccount,
}: {
  cardByAccount: Map<number, { due_date: string | null; statement_balance_usd: string }>;
}) {
  const t = useT();
  const balances = useDashboardBalances();
  const income = useIncomeSummary();
  const base = getBaseCurrency();
  const accounts = (balances.data?.accounts ?? []).filter((a) => a.is_active);
  const s = income.data;
  const held = s?.held ?? [];
  const multiCurrency = held.some((h) => h.currency !== base);
  const fxCost = s && s.cumulative_fx_cost !== "0.00" ? s.cumulative_fx_cost : null;

  return (
    <Card data-tour="money">
      <CardHead>
        <CardTitle>{t("home.money")}</CardTitle>
        <MoreLink to={settingsPath("accounts")}>
          {t("home.accountsLink")} <ArrowRight size={12} />
        </MoreLink>
      </CardHead>
      <MoneyRows aria-label={t("home.accounts")}>
        {accounts.map((a) => {
          const card = cardByAccount.get(a.id);
          return (
            <MoneyRow key={a.id}>
              <ItemText>
                <span>{a.name}</span>
                <ItemSub>
                  {a.is_owned
                    ? a.institution || accountKindLabel(a.kind)
                    : t("home.someoneElses")}
                  {card?.due_date &&
                    ` · ${t("home.statement", {
                      amount: formatMoney(card.statement_balance_usd),
                      date: formatShortDate(card.due_date),
                    })}`}
                </ItemSub>
              </ItemText>
              <MoneyAmount $negative={neg(a.balance)}>
                {formatMoney(a.balance, a.currency)}
                {a.currency !== base && (
                  <Approx>
                    ≈ {formatMoney(a.balance_usd)}
                  </Approx>
                )}
              </MoneyAmount>
            </MoneyRow>
          );
        })}
      </MoneyRows>

      {s && (
        <>
          <SubHead>{t("home.byCurrency")}</SubHead>
          <MoneyRows>
            {multiCurrency ? (
              held.map((h) => (
                <MoneyRow key={h.currency}>
                  <span>{h.currency}</span>
                  <MoneyAmount $negative={neg(h.amount)}>
                    {formatMoney(h.amount, h.currency)}
                    {h.currency !== base && (
                      <Approx>
                        ≈ {formatMoney(h.amount_base)}
                      </Approx>
                    )}
                  </MoneyAmount>
                </MoneyRow>
              ))
            ) : (
              <MoneyRow>
                <Muted as="span">{t("home.allIn", { currency: base })}</Muted>
              </MoneyRow>
            )}
            {s.total_income !== "0.00" && (
              <MoneyRow>
                <span>{t("home.received")}</span>
                <MoneyAmount $tone="success">{formatMoney(s.total_income)}</MoneyAmount>
              </MoneyRow>
            )}
            {fxCost && (
              <MoneyRow>
                <span>{t("home.fxCost")}</span>
                <MoneyAmount $tone="warning">{formatMoney(fxCost)}</MoneyAmount>
              </MoneyRow>
            )}
          </MoneyRows>
          <MoneyLinks>
            <MoreLink to={ledgerPath("income")}>
              {t("home.incomeLink")} <ArrowRight size={12} />
            </MoreLink>
            {(multiCurrency || fxCost) && (
              <MoreLink to={ledgerPath("transfers")}>
                {t("home.transfersLink")} <ArrowRight size={12} />
              </MoreLink>
            )}
          </MoneyLinks>
        </>
      )}
    </Card>
  );
}

/** The last few transactions, newest first; each opens Lançamentos. */
function RecentCard() {
  const t = useT();
  const recent = useTransactions({ page_size: 6 });
  const categories = useCategories();
  const catName = new Map((categories.data ?? []).map((c) => [c.id, c.name] as const));
  const items = recent.data?.items ?? [];
  return (
    <Card>
      <CardHead>
        <CardTitle>{t("home.recent")}</CardTitle>
        <MoreLink to={ledgerPath("all")}>
          {t("home.seeAll")} <ArrowRight size={12} />
        </MoreLink>
      </CardHead>
      {items.length === 0 ? (
        <Muted>{recent.isLoading ? t("common.loading") : t("home.noRecent")}</Muted>
      ) : (
        <MoneyRows>
          {items.map((tx) => (
            <MoneyRow key={tx.id}>
              <ItemText>
                <span>{tx.merchant_clean || tx.merchant_raw || tx.description}</span>
                <ItemSub>
                  {formatShortDate(tx.date)} ·{" "}
                  {tx.category_id != null
                    ? catName.get(tx.category_id) ?? ""
                    : t("common.uncategorized")}
                </ItemSub>
              </ItemText>
              <MoneyAmount $tone={tx.direction === "in" ? "success" : undefined}>
                {tx.direction === "in" ? "+" : "−"}
                {formatMoney(tx.amount, tx.currency)}
              </MoneyAmount>
            </MoneyRow>
          ))}
        </MoneyRows>
      )}
    </Card>
  );
}

export function Home() {
  const theme = useTheme();
  const t = useT();
  const [month, setMonth] = useState(currentMonth());
  const overview = useOverview();
  const pace = useMonthPace();
  const projection = useProjection();
  const monthView = useMonthSummary(month);
  const cashflow = useCashflow(6);
  const review = useTransactions({ needs_review: true, page_size: 1 });
  const budget = useBudget(currentMonth());
  const cards = useCards();
  const peopleBalances = usePeopleBalances();

  if (overview.isLoading) return <Muted>{t("home.loading")}</Muted>;
  if (overview.isError || !overview.data)
    return <Muted>{t("home.error")}</Muted>;

  const o = overview.data;
  const monthly = o.mode === "monthly";
  const overPace = neg(o.daily_allowance_usd);
  const tone: Tone = overPace ? "danger" : LIGHT_TOKEN[o.traffic_light];
  const squares = pace.data ? monthSquares(pace.data, o.as_of.slice(0, 10)) : null;

  const budgetLines = budget.data?.lines ?? [];
  const ceilingLine = budgetLines.find((l) => l.category_id === null);
  const exceeded = budgetLines.filter(
    (l) =>
      l.category_id !== null &&
      l.amount_usd !== "0.00" &&
      neg(l.remaining_usd),
  );
  const unreviewed = review.data?.total ?? 0;
  const cardPanels = cards.data ?? [];
  const cardByAccount = new Map(cardPanels.map((c) => [c.account_id, c]));
  const upcomingCards = cardPanels.filter(
    (c) =>
      c.due_date &&
      c.days_until_due !== null &&
      c.days_until_due >= 0 &&
      c.statement_balance_usd !== "0.00" &&
      !neg(c.statement_balance_usd),
  );
  const upcomingCosts = (projection.data?.committed_costs ?? []).slice(0, 3);
  const owedToMe = (peopleBalances.data ?? []).filter(
    (b) => !neg(b.net_usd) && b.net_usd !== "0.00",
  );
  const iOwe = (peopleBalances.data ?? []).filter((b) => neg(b.net_usd));
  const hasHeadsUp =
    unreviewed > 0 ||
    exceeded.length > 0 ||
    upcomingCards.length > 0 ||
    upcomingCosts.length > 0 ||
    owedToMe.length > 0 ||
    iOwe.length > 0;

  const zero = projection.data?.zero_crossing_date;

  return (
    <Page>
      <Hero data-tour="hero">
        <HeroMain>
          <Eyebrow>{todayLabel()}</Eyebrow>
          <HeroFigure
            label={t("home.freeToday")}
            value={o.daily_allowance_usd}
            tone={tone}
            status={
              overPace
                ? t("home.overPace")
                : tone === "success"
                  ? t("common.status.onTrack")
                  : t("common.status.close")
            }
          />
          {squares && (
            <MonthBar>
              <Kicker>
                {t("home.dayOf", {
                  day: o.month_progress.elapsed_days,
                  total: o.month_progress.total_days,
                })}{" "}
                · {t("home.toGo", { count: o.days_remaining_in_month })}
              </Kicker>
              <DaySquares
                days={squares.days}
                summary={t("home.squaresSummary", {
                  over: squares.over,
                  past: squares.past,
                  target: formatMoney(squares.target),
                })}
                legend={[
                  <span key="d">
                    <LegendSwatch $status="done" />
                    {t("home.withinPlan")}
                  </span>,
                  <span key="o">
                    <LegendSwatch $status="over" />
                    {t("home.overTarget", { target: formatMoney(squares.target) })}
                  </span>,
                ]}
              />
            </MonthBar>
          )}
          <Facts>
            <Fact>
              <dt>{t("home.dailyPace")}</dt>
              <dd>{formatMoney(o.daily_rate_usd)}</dd>
            </Fact>
            <Fact>
              <dt>{t("home.perWeek")}</dt>
              <dd>{formatMoney(o.weekly_rate_usd)}</dd>
            </Fact>
            <Fact>
              <dt>{t("home.leftThisMonth")}</dt>
              <FactValue $negative={neg(o.remaining_month_usd)}>
                {formatMoney(o.remaining_month_usd)}
              </FactValue>
            </Fact>
            <Fact>
              <dt>{t("home.projection")}</dt>
              <FactValue $negative={tone !== "success"}>
                {formatMoney(o.projected_month_end_spend_usd)}
              </FactValue>
            </Fact>
          </Facts>
        </HeroMain>

        <HeroChart>
          <CardHead>
            <CardTitle>{t("home.thisMonthVsPlan")}</CardTitle>
            <Key>
              <span>
                <Swatch
                  $color={
                    theme.color[tone === "success" ? "success" : "danger"]
                  }
                />
                {t("home.spent")}
              </span>
              <span>
                <Swatch $color={theme.color.textFaint} $dashed />
                {t("home.plan")}
              </span>
            </Key>
          </CardHead>
          {pace.data ? (
            <MonthPaceChart data={pace.data} height={240} />
          ) : (
            <Muted>{t("common.loading")}</Muted>
          )}
        </HeroChart>
      </Hero>

      <Split>
        <Column>
          <StatTiles
            tiles={
              monthly
                ? [
                    {
                      label: t("home.toSpendThisMonth"),
                      value: formatMoney(o.monthly_ceiling_usd),
                      note: t("home.afterFixed"),
                      tone: neg(o.monthly_ceiling_usd) ? "danger" : undefined,
                    },
                    {
                      label: t("home.spentThisMonth"),
                      value: formatMoney(o.mtd_spend_usd),
                      note: t("home.exclFixed"),
                    },
                    {
                      label: t("home.leftThisMonth"),
                      value: formatMoney(o.remaining_month_usd),
                      note: t("home.toGo", { count: o.days_remaining_in_month }),
                      tone: neg(o.remaining_month_usd) ? "danger" : undefined,
                    },
                    {
                      label: t("home.netWorth"),
                      value: formatMoney(o.net_worth_usd),
                      note: t("home.allAccounts", { currency: getBaseCurrency() }),
                      tone: neg(o.net_worth_usd) ? "danger" : undefined,
                    },
                  ]
                : [
                    ...(o.pot_source === "amount" && o.pot_usd
                      ? [
                          {
                            label: t("home.inThePot"),
                            value: formatMoney(o.pot_usd),
                            note: t("home.startedWith", {
                              amount: formatMoney(o.pot_amount_usd ?? "0.00"),
                            }),
                            tone: neg(o.pot_usd) ? ("danger" as const) : undefined,
                          },
                        ]
                      : []),
                    {
                      label: t("home.netWorth"),
                      value: formatMoney(o.net_worth_usd),
                      note: t("home.allAccounts", { currency: getBaseCurrency() }),
                      tone: neg(o.net_worth_usd) ? "danger" : undefined,
                    },
                    {
                      label: t("home.freeToSpend"),
                      value: formatMoney(o.available_usd),
                      note: t("home.until", { date: formatDate(o.academic_year_end) }),
                      tone: neg(o.available_usd) ? "danger" : undefined,
                    },
                    {
                      label: t("home.monthlyCeiling"),
                      value: formatMoney(o.monthly_ceiling_usd),
                      note: t("home.monthsLeft", {
                        months: formatDecimal(o.months_remaining),
                      }),
                      tone: neg(o.monthly_ceiling_usd) ? "danger" : undefined,
                    },
                    {
                      label: t("home.spentThisMonth"),
                      value: formatMoney(o.mtd_spend_usd),
                      note: t("home.exclSetup"),
                    },
                  ]
            }
          />

          {monthly ? (
            <>
              <Halves>
                <MonthlyCards />
              </Halves>
            <Card>
              <CardHead>
                <CardTitle>{t("home.budgetMonth", { month: monthLabel(currentMonth(), "short") })}</CardTitle>
                <MoreLink to="/budget">
                  {t("home.editLink")} <ArrowRight size={12} />
                </MoreLink>
              </CardHead>
              {ceilingLine && ceilingLine.amount_usd !== "0.00" && (
                <BigLine>
                  <BigNum>{formatMoney(ceilingLine.spent_usd)}</BigNum>
                  <Muted as="span">
                    {t("home.of", { amount: formatMoney(ceilingLine.amount_usd) })}
                  </Muted>
                </BigLine>
              )}
              {budgetLines.some(
                (l) => l.category_id !== null && l.amount_usd !== "0.00",
              ) ? (
                <BudgetStatus lines={budgetLines} />
              ) : (
                <Muted>{t("home.noCategoryBudgets")}</Muted>
              )}
            </Card>
            </>
          ) : (
            <>
              <PotCard o={o} />
              <Card>
                <CardHead>
                  <CardTitle>{t("home.whereNetWorth")}</CardTitle>
                  <HeadRight>{formatMoney(o.net_worth_usd)}</HeadRight>
                </CardHead>
                <AllocationBar o={o} />
              </Card>
              <TwoOne>
            <Card>
              <CardHead>
                <CardTitle>{t("home.balanceToYearEnd")}</CardTitle>
                <HeadRight>
                  {zero ? (
                    <Chip $tone="danger">
                      {t("home.runsOut", { date: formatShortDate(zero) })}
                    </Chip>
                  ) : (
                    <Chip $tone="success">
                      {t("home.lastsTo", { date: formatShortDate(o.academic_year_end) })}
                    </Chip>
                  )}
                  {projection.data && (
                    <span>
                      {t("home.burn", { amount: formatMoney(projection.data.daily_burn_usd) })}
                    </span>
                  )}
                </HeadRight>
              </CardHead>
              {projection.data && <ProjectionChart data={projection.data} />}
            </Card>
            <Card>
              <CardHead>
                <CardTitle>{t("home.budgetMonth", { month: monthLabel(currentMonth(), "short") })}</CardTitle>
                <MoreLink to="/budget">
                  {t("home.editLink")} <ArrowRight size={12} />
                </MoreLink>
              </CardHead>
              {ceilingLine && ceilingLine.amount_usd !== "0.00" && (
                <BigLine>
                  <BigNum>{formatMoney(ceilingLine.spent_usd)}</BigNum>
                  <Muted as="span">
                    {t("home.of", { amount: formatMoney(ceilingLine.amount_usd) })}
                  </Muted>
                </BigLine>
              )}
              {budgetLines.some(
                (l) => l.category_id !== null && l.amount_usd !== "0.00",
              ) ? (
                <BudgetStatus lines={budgetLines} />
              ) : (
                <Muted>{t("home.noCategoryBudgets")}</Muted>
              )}
            </Card>
              </TwoOne>
            </>
          )}

          <Halves>
            <Card>
              <CardHead>
                <CardTitle>{monthLabel(month)}</CardTitle>
                <HeadRight>
                  <StepBtn
                    type="button"
                    aria-label={t("common.previousMonth")}
                    onClick={() => setMonth((m) => shiftMonth(m, -1))}
                  >
                    <CaretLeft size={12} />
                  </StepBtn>
                  {month !== currentMonth() && (
                    <StepBtn
                      type="button"
                      onClick={() => setMonth(currentMonth())}
                    >
                      {t("common.today")}
                    </StepBtn>
                  )}
                  <StepBtn
                    type="button"
                    aria-label={t("common.nextMonth")}
                    onClick={() => setMonth((m) => shiftMonth(m, 1))}
                  >
                    <CaretRight size={12} />
                  </StepBtn>
                </HeadRight>
              </CardHead>
              <BigLine>
                <BigNum>
                  {formatMoney(monthView.data?.spent_usd ?? "0.00")}
                </BigNum>
                <Muted as="span">{t("home.spent")}</Muted>
                {monthView.data && monthView.data.scheduled_usd !== "0.00" && (
                  <Muted as="span">
                    {t("home.scheduled", { amount: formatMoney(monthView.data.scheduled_usd) })}
                  </Muted>
                )}
              </BigLine>
              {monthView.data && monthView.data.categories.length > 0 ? (
                <CategoryBars rows={monthView.data.categories} />
              ) : (
                <Muted>{t("home.nothingLogged", { month: monthLabel(month) })}</Muted>
              )}
            </Card>

            <Card>
              <CardHead>
                <CardTitle>{t("home.spendByMonth")}</CardTitle>
                <MoreLink to="/transactions">
                  {t("home.transactionsLink")} <ArrowRight size={12} />
                </MoreLink>
              </CardHead>
              {cashflow.data && <CashflowChart months={cashflow.data.months} />}
              <NatureKey>
                {NATURE_ORDER.map((n) => (
                  <span key={n}>
                    <NatureDot $color={theme.nature[n]} />
                    {t(`common.nature.${n}`)}
                  </span>
                ))}
                <span>
                  <NatureDot $color={theme.color.textFaint} />
                  {t("common.nature.uncategorized")}
                </span>
              </NatureKey>
            </Card>
          </Halves>

        </Column>

        <AsideWrap>
          <AsideCol>
          <Slot $order={-1}>
          <Card>
            <CardHead>
              <CardTitle>{t("home.headsUp")}</CardTitle>
            </CardHead>
            {hasHeadsUp ? (
              <List>
                {unreviewed > 0 && (
                  <HeadsUpItem
                    icon={Tray}
                    tone="warning"
                    title={t("home.toReview", { count: unreviewed })}
                    sub={t("home.reviewQueue")}
                    to={ledgerPath("review")}
                  />
                )}
                {exceeded.map((l) => (
                  <HeadsUpItem
                    key={`b-${l.category_id}`}
                    icon={Warning}
                    tone="danger"
                    title={t("home.overBudget", { name: l.name })}
                    sub={t("home.spentOf", {
                      spent: formatMoney(l.spent_usd),
                      amount: formatMoney(l.amount_usd),
                    })}
                    amount={`+${formatMoney(abs(l.remaining_usd))}`}
                    to="/budget"
                  />
                ))}
                {upcomingCards.map((c) => (
                  <HeadsUpItem
                    key={`c-${c.account_id}`}
                    icon={CreditCard}
                    tone={c.alert ? "warning" : undefined}
                    title={t("home.cardStatement", { name: c.name })}
                    sub={t("home.dueIn", {
                      date: formatShortDate(c.due_date!),
                      count: c.days_until_due ?? 0,
                    })}
                    amount={formatMoney(c.statement_balance_usd)}
                  />
                ))}
                {upcomingCosts.map((c) => (
                  <HeadsUpItem
                    key={`k-${c.due_date}-${c.label}`}
                    icon={CalendarBlank}
                    title={c.label || t("home.committedCost")}
                    sub={t("home.due", { date: formatDate(c.due_date) })}
                    amount={formatMoney(c.amount_usd)}
                  />
                ))}
                {owedToMe.map((b) => (
                  <HeadsUpItem
                    key={`o-${b.person_id}`}
                    icon={HandCoins}
                    tone="success"
                    title={t("home.owesYou", { name: b.name })}
                    sub={t("home.settleInPeople")}
                    amount={formatMoney(b.net_usd)}
                    to={ledgerPath("people")}
                  />
                ))}
                {iOwe.map((b) => (
                  <HeadsUpItem
                    key={`i-${b.person_id}`}
                    icon={HandCoins}
                    tone="warning"
                    title={t("home.youOwe", { name: b.name })}
                    sub={t("home.settleInPeople")}
                    amount={formatMoney(abs(b.net_usd))}
                    to={ledgerPath("people")}
                  />
                ))}
              </List>
            ) : (
              <Muted>{t("home.allClear")}</Muted>
            )}
          </Card>
          </Slot>
          <Slot $order={1}>
            <MoneyCard cardByAccount={cardByAccount} />
          </Slot>
          </AsideCol>
          <AsideCol>
          {/* On a phone the bottom bar's "+ Gasto" opens the add sheet. */}
          <Slot $order={-2} data-desktop>
            <AddTransactionForm />
          </Slot>
          <Slot $order={2}>
            <RecentCard />
          </Slot>
          </AsideCol>
        </AsideWrap>
      </Split>
    </Page>
  );
}


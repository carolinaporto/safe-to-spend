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
  formatDate,
  formatMoney,
  formatShortDate,
  getBaseCurrency,
} from "../lib/format";
import {
  useBudget,
  useCards,
  useCashflow,
  useDashboardBalances,
  useMonthPace,
  useMonthSummary,
  useOverview,
  usePeopleBalances,
  useProjection,
  useTransactions,
} from "../lib/queries";
import type { TrafficLight } from "../lib/types";
import { MonthlyCards, PotCard } from "./home/PlanCards";

const currentMonth = () => new Date().toISOString().slice(0, 7);

function shiftMonth(month: string, delta: number): string {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

function monthLabel(month: string, style: "long" | "short" = "long"): string {
  const [y, m] = month.split("-").map(Number);
  return new Date(y, m - 1).toLocaleDateString("en-US", {
    month: style,
    year: "numeric",
  });
}

const todayLabel = () =>
  new Date().toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
  });

type Tone = "success" | "warning" | "danger";

const LIGHT_TOKEN: Record<TrafficLight, Tone> = {
  green: "success",
  warning: "warning",
  danger: "danger",
};

const neg = (v: string) => v.trim().startsWith("-");
const abs = (v: string) => v.replace("-", "");

/* ------------------------------------------------------------------ layout */

const Page = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.space.lg};
  min-width: 0;
`;

// Dashboard on the left; entry form, heads-up and accounts on the right.
// Below the large breakpoint it becomes one column with the form first.
const Split = styled.div`
  display: grid;
  grid-template-columns: minmax(0, 1fr) ${({ theme }) => theme.layout.asideWidth};
  gap: ${({ theme }) => theme.space.lg};
  align-items: start;

  @media (max-width: ${({ theme }) => theme.bp.lg}) {
    grid-template-columns: minmax(0, 1fr);
  }
`;

const Column = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.space.lg};
  min-width: 0;
`;

const Aside = styled(Column)`
  @media (max-width: ${({ theme }) => theme.bp.lg}) {
    order: -1;
  }
`;

const TwoOne = styled.div`
  display: grid;
  grid-template-columns: minmax(0, 2fr) minmax(0, 1fr);
  gap: ${({ theme }) => theme.space.lg};

  @media (max-width: 90em) {
    grid-template-columns: minmax(0, 1fr);
  }
`;

const Halves = styled.div`
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: ${({ theme }) => theme.space.lg};

  @media (max-width: 90em) {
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

const StatusPill = styled.span<{ $tone: Tone }>`
  align-self: flex-start;
  display: inline-flex;
  align-items: center;
  gap: ${({ theme }) => theme.space.xs};
  padding: ${({ theme }) => `${theme.space.xxs} ${theme.space.sm}`};
  border-radius: ${({ theme }) => theme.radius.pill};
  font-size: ${({ theme }) => theme.fontSize.xs};
  font-weight: ${({ theme }) => theme.fontWeight.semibold};
  color: ${({ theme, $tone }) => theme.color[$tone]};
  border: 1px solid currentColor;
`;

const HeroValue = styled.span<{ $tone: Tone }>`
  font-size: ${({ theme }) => theme.fontSize.display};
  font-weight: ${({ theme }) => theme.fontWeight.bold};
  letter-spacing: -0.02em;
  line-height: ${({ theme }) => theme.lineHeight.tight};
  font-variant-numeric: tabular-nums;
  color: ${({ theme, $tone }) =>
    $tone === "success" ? theme.color.text : theme.color[$tone]};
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

const Progress = styled.div`
  height: 0.25rem;
  border-radius: ${({ theme }) => theme.radius.pill};
  background: ${({ theme }) => theme.color.surfaceRaised};
  overflow: hidden;
`;

const ProgressFill = styled.div<{ $pct: number }>`
  height: 100%;
  width: ${({ $pct }) => Math.min(100, Math.max(0, $pct))}%;
  background: ${({ theme }) => theme.color.textMuted};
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

const Stats = styled.div`
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 11rem), 1fr));
  gap: ${({ theme }) => theme.space.lg};
`;

const Stat = styled(Card)`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.space.xs};
  padding: ${({ theme }) => theme.space.lg};
`;

const StatValue = styled.span<{ $negative?: boolean }>`
  font-size: ${({ theme }) => theme.fontSize.xl};
  font-weight: ${({ theme }) => theme.fontWeight.semibold};
  letter-spacing: -0.01em;
  font-variant-numeric: tabular-nums;
  color: ${({ theme, $negative }) =>
    $negative ? theme.color.danger : theme.color.text};
`;

const StatNote = styled.span`
  color: ${({ theme }) => theme.color.textFaint};
  font-size: ${({ theme }) => theme.fontSize.xs};
  font-variant-numeric: tabular-nums;
`;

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

const AcctGrid = styled.div`
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 11.5rem), 1fr));
  gap: ${({ theme }) => theme.space.md};
`;

const AcctTile = styled.div<{ $alert?: boolean }>`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.space.xxs};
  padding: ${({ theme }) => theme.space.md};
  border-radius: ${({ theme }) => theme.radius.md};
  background: ${({ theme }) => theme.color.bg};
  border: 1px solid
    ${({ theme, $alert }) =>
      $alert ? theme.color.warning : theme.color.borderSoft};
  font-size: ${({ theme }) => theme.fontSize.sm};
  min-width: 0;
`;

const AcctBalance = styled.span<{ $negative?: boolean }>`
  margin-top: ${({ theme }) => theme.space.xs};
  font-size: ${({ theme }) => theme.fontSize.lg};
  font-weight: ${({ theme }) => theme.fontWeight.semibold};
  font-variant-numeric: tabular-nums;
  color: ${({ theme, $negative }) =>
    $negative ? theme.color.textMuted : theme.color.text};
`;

/* -------------------------------------------------------------------- page */

export function Home() {
  const theme = useTheme();
  const [month, setMonth] = useState(currentMonth());
  const overview = useOverview();
  const pace = useMonthPace();
  const balances = useDashboardBalances();
  const projection = useProjection();
  const monthView = useMonthSummary(month);
  const cashflow = useCashflow(6);
  const review = useTransactions({ needs_review: true, page_size: 1 });
  const budget = useBudget(currentMonth());
  const cards = useCards();
  const peopleBalances = usePeopleBalances();

  if (overview.isLoading) return <Muted>Loading dashboard…</Muted>;
  if (overview.isError || !overview.data)
    return <Muted>Could not load the dashboard.</Muted>;

  const o = overview.data;
  const monthly = o.mode === "monthly";
  const overPace = neg(o.daily_allowance_usd);
  const tone: Tone = overPace ? "danger" : LIGHT_TOKEN[o.traffic_light];
  const progressPct =
    (o.month_progress.elapsed_days / o.month_progress.total_days) * 100;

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
      <Hero>
        <HeroMain>
          <Eyebrow>{todayLabel()}</Eyebrow>
          <StatusPill $tone={tone}>
            {overPace
              ? "Over pace — ease off"
              : tone === "success"
                ? "On track"
                : "Close to the limit"}
          </StatusPill>
          <Eyebrow>Safe to spend today</Eyebrow>
          <HeroValue $tone={tone}>
            {formatMoney(o.daily_allowance_usd)}
          </HeroValue>
          <Facts>
            <Fact>
              <dt>Daily pace</dt>
              <dd>{formatMoney(o.daily_rate_usd)}</dd>
            </Fact>
            <Fact>
              <dt>Per week</dt>
              <dd>{formatMoney(o.weekly_rate_usd)}</dd>
            </Fact>
            <Fact>
              <dt>Left this month</dt>
              <FactValue $negative={neg(o.remaining_month_usd)}>
                {formatMoney(o.remaining_month_usd)}
              </FactValue>
            </Fact>
            <Fact>
              <dt>Month-end projection</dt>
              <FactValue
                $negative={tone !== "success"}
              >
                {formatMoney(o.projected_month_end_spend_usd)}
              </FactValue>
            </Fact>
          </Facts>
          <MonthBar>
            <span>
              Day {o.month_progress.elapsed_days} of{" "}
              {o.month_progress.total_days} · {o.days_remaining_in_month} day
              {o.days_remaining_in_month === 1 ? "" : "s"} to go
            </span>
            <Progress>
              <ProgressFill $pct={progressPct} />
            </Progress>
          </MonthBar>
        </HeroMain>

        <HeroChart>
          <CardHead>
            <CardTitle>This month vs plan</CardTitle>
            <Key>
              <span>
                <Swatch
                  $color={
                    theme.color[tone === "success" ? "success" : "danger"]
                  }
                />
                spent
              </span>
              <span>
                <Swatch $color={theme.color.textFaint} $dashed />
                plan
              </span>
            </Key>
          </CardHead>
          {pace.data ? (
            <MonthPaceChart data={pace.data} />
          ) : (
            <Muted>Loading…</Muted>
          )}
        </HeroChart>
      </Hero>

      <Split>
        <Column>
          {monthly ? (
            <Stats>
              <Stat>
                <CardTitle>To spend this month</CardTitle>
                <StatValue $negative={neg(o.monthly_ceiling_usd)}>
                  {formatMoney(o.monthly_ceiling_usd)}
                </StatValue>
                <StatNote>after fixed costs and savings</StatNote>
              </Stat>
              <Stat>
                <CardTitle>Spent this month</CardTitle>
                <StatValue>{formatMoney(o.mtd_spend_usd)}</StatValue>
                <StatNote>excl. fixed & recurring bills</StatNote>
              </Stat>
              <Stat>
                <CardTitle>Left this month</CardTitle>
                <StatValue $negative={neg(o.remaining_month_usd)}>
                  {formatMoney(o.remaining_month_usd)}
                </StatValue>
                <StatNote>{o.days_remaining_in_month} days to go</StatNote>
              </Stat>
              <Stat>
                <CardTitle>Net worth</CardTitle>
                <StatValue $negative={neg(o.net_worth_usd)}>
                  {formatMoney(o.net_worth_usd)}
                </StatValue>
                <StatNote>all accounts, in {getBaseCurrency()}</StatNote>
              </Stat>
            </Stats>
          ) : (
            <Stats>
              {o.pot_source === "amount" && o.pot_usd && (
                <Stat>
                  <CardTitle>In the pot</CardTitle>
                  <StatValue $negative={neg(o.pot_usd)}>
                    {formatMoney(o.pot_usd)}
                  </StatValue>
                  <StatNote>started with {formatMoney(o.pot_amount_usd ?? "0.00")}</StatNote>
                </Stat>
              )}
              <Stat>
                <CardTitle>Net worth</CardTitle>
                <StatValue $negative={neg(o.net_worth_usd)}>
                  {formatMoney(o.net_worth_usd)}
                </StatValue>
                <StatNote>all accounts, in {getBaseCurrency()}</StatNote>
              </Stat>
              <Stat>
                <CardTitle>Free to spend</CardTitle>
                <StatValue $negative={neg(o.available_usd)}>
                  {formatMoney(o.available_usd)}
                </StatValue>
                <StatNote>until {formatDate(o.academic_year_end)}</StatNote>
              </Stat>
              <Stat>
                <CardTitle>Monthly ceiling</CardTitle>
                <StatValue $negative={neg(o.monthly_ceiling_usd)}>
                  {formatMoney(o.monthly_ceiling_usd)}
                </StatValue>
                <StatNote>{o.months_remaining} months left</StatNote>
              </Stat>
              <Stat>
                <CardTitle>Spent this month</CardTitle>
                <StatValue>{formatMoney(o.mtd_spend_usd)}</StatValue>
                <StatNote>excl. setup & recurring bills</StatNote>
              </Stat>
            </Stats>
          )}

          {monthly ? (
            <>
              <Halves>
                <MonthlyCards />
              </Halves>
            <Card>
              <CardHead>
                <CardTitle>Budget · {monthLabel(currentMonth(), "short")}</CardTitle>
                <MoreLink to="/budget">
                  Edit <ArrowRight size={12} />
                </MoreLink>
              </CardHead>
              {ceilingLine && ceilingLine.amount_usd !== "0.00" && (
                <BigLine>
                  <BigNum>{formatMoney(ceilingLine.spent_usd)}</BigNum>
                  <Muted as="span">
                    of {formatMoney(ceilingLine.amount_usd)}
                  </Muted>
                </BigLine>
              )}
              {budgetLines.some(
                (l) => l.category_id !== null && l.amount_usd !== "0.00",
              ) ? (
                <BudgetStatus lines={budgetLines} />
              ) : (
                <Muted>No category budgets set for this month.</Muted>
              )}
            </Card>
            </>
          ) : (
            <>
              <PotCard o={o} />
              <Card>
                <CardHead>
                  <CardTitle>Where your net worth goes</CardTitle>
                  <HeadRight>{formatMoney(o.net_worth_usd)}</HeadRight>
                </CardHead>
                <AllocationBar o={o} />
              </Card>
              <TwoOne>
            <Card>
              <CardHead>
                <CardTitle>Balance to year end</CardTitle>
                <HeadRight>
                  {zero ? (
                    <Chip $tone="danger">
                      Runs out {formatShortDate(zero)}
                    </Chip>
                  ) : (
                    <Chip $tone="success">
                      Lasts to {formatShortDate(o.academic_year_end)}
                    </Chip>
                  )}
                  {projection.data && (
                    <span>
                      burn {formatMoney(projection.data.daily_burn_usd)}
                      /day
                    </span>
                  )}
                </HeadRight>
              </CardHead>
              {projection.data && <ProjectionChart data={projection.data} />}
            </Card>
            <Card>
              <CardHead>
                <CardTitle>Budget · {monthLabel(currentMonth(), "short")}</CardTitle>
                <MoreLink to="/budget">
                  Edit <ArrowRight size={12} />
                </MoreLink>
              </CardHead>
              {ceilingLine && ceilingLine.amount_usd !== "0.00" && (
                <BigLine>
                  <BigNum>{formatMoney(ceilingLine.spent_usd)}</BigNum>
                  <Muted as="span">
                    of {formatMoney(ceilingLine.amount_usd)}
                  </Muted>
                </BigLine>
              )}
              {budgetLines.some(
                (l) => l.category_id !== null && l.amount_usd !== "0.00",
              ) ? (
                <BudgetStatus lines={budgetLines} />
              ) : (
                <Muted>No category budgets set for this month.</Muted>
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
                    aria-label="Previous month"
                    onClick={() => setMonth((m) => shiftMonth(m, -1))}
                  >
                    <CaretLeft size={12} />
                  </StepBtn>
                  {month !== currentMonth() && (
                    <StepBtn
                      type="button"
                      onClick={() => setMonth(currentMonth())}
                    >
                      Today
                    </StepBtn>
                  )}
                  <StepBtn
                    type="button"
                    aria-label="Next month"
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
                <Muted as="span">spent</Muted>
                {monthView.data && monthView.data.scheduled_usd !== "0.00" && (
                  <Muted as="span">
                    + {formatMoney(monthView.data.scheduled_usd)}{" "}
                    scheduled
                  </Muted>
                )}
              </BigLine>
              {monthView.data && monthView.data.categories.length > 0 ? (
                <CategoryBars rows={monthView.data.categories} />
              ) : (
                <Muted>Nothing logged for {monthLabel(month)} yet.</Muted>
              )}
            </Card>

            <Card>
              <CardHead>
                <CardTitle>Spend by month</CardTitle>
                <MoreLink to="/transactions">
                  Transactions <ArrowRight size={12} />
                </MoreLink>
              </CardHead>
              {cashflow.data && <CashflowChart months={cashflow.data.months} />}
              <NatureKey>
                {NATURE_ORDER.map((n) => (
                  <span key={n}>
                    <NatureDot $color={theme.nature[n]} />
                    {n}
                  </span>
                ))}
              </NatureKey>
            </Card>
          </Halves>

          <Card>
            <CardHead>
              <CardTitle>Accounts</CardTitle>
              <MoreLink to="/settings">
                Manage <ArrowRight size={12} />
              </MoreLink>
            </CardHead>
            <AcctGrid>
              {(balances.data?.accounts ?? [])
                .filter((a) => a.is_active)
                .map((a) => {
                  const card = cardByAccount.get(a.id);
                  return (
                    <AcctTile key={a.id} $alert={card?.alert}>
                      <ItemSub>
                        {a.is_owned
                          ? a.institution || a.kind.replace("_", " ")
                          : "someone else's · not in net worth"}
                      </ItemSub>
                      <span>{a.name}</span>
                      <AcctBalance $negative={neg(a.balance)}>
                        {formatMoney(a.balance, a.currency)}
                      </AcctBalance>
                      {a.currency !== getBaseCurrency() && (
                        <ItemSub>≈ {formatMoney(a.balance_usd)}</ItemSub>
                      )}
                      {card?.due_date && (
                        <ItemSub>
                          stmt {formatMoney(card.statement_balance_usd)}{" "}
                          · due {formatShortDate(card.due_date)}
                        </ItemSub>
                      )}
                    </AcctTile>
                  );
                })}
            </AcctGrid>
          </Card>
        </Column>

        <Aside>
          <AddTransactionForm />

          <Card>
            <CardHead>
              <CardTitle>Heads up</CardTitle>
            </CardHead>
            {hasHeadsUp ? (
              <List>
                {unreviewed > 0 && (
                  <HeadsUpItem
                    icon={Tray}
                    tone="warning"
                    title={`${unreviewed} transaction${unreviewed === 1 ? "" : "s"} to review`}
                    sub="Import → review queue"
                    to="/import"
                  />
                )}
                {exceeded.map((l) => (
                  <HeadsUpItem
                    key={`b-${l.category_id}`}
                    icon={Warning}
                    tone="danger"
                    title={`${l.name} over budget`}
                    sub={`${formatMoney(l.spent_usd)} of ${formatMoney(l.amount_usd)}`}
                    amount={`+${formatMoney(abs(l.remaining_usd))}`}
                    to="/budget"
                  />
                ))}
                {upcomingCards.map((c) => (
                  <HeadsUpItem
                    key={`c-${c.account_id}`}
                    icon={CreditCard}
                    tone={c.alert ? "warning" : undefined}
                    title={`${c.name} statement`}
                    sub={`due ${formatShortDate(c.due_date!)} · in ${c.days_until_due} day${c.days_until_due === 1 ? "" : "s"}`}
                    amount={formatMoney(c.statement_balance_usd)}
                  />
                ))}
                {upcomingCosts.map((c) => (
                  <HeadsUpItem
                    key={`k-${c.due_date}-${c.label}`}
                    icon={CalendarBlank}
                    title={c.label || "Committed cost"}
                    sub={`due ${formatDate(c.due_date)}`}
                    amount={formatMoney(c.amount_usd)}
                  />
                ))}
                {owedToMe.map((b) => (
                  <HeadsUpItem
                    key={`o-${b.person_id}`}
                    icon={HandCoins}
                    tone="success"
                    title={`${b.name} owes you`}
                    sub="settle in People"
                    amount={formatMoney(b.net_usd)}
                    to="/people"
                  />
                ))}
                {iOwe.map((b) => (
                  <HeadsUpItem
                    key={`i-${b.person_id}`}
                    icon={HandCoins}
                    tone="warning"
                    title={`You owe ${b.name}`}
                    sub="settle in People"
                    amount={formatMoney(abs(b.net_usd))}
                    to="/people"
                  />
                ))}
              </List>
            ) : (
              <Muted>Nothing needs your attention.</Muted>
            )}
          </Card>

        </Aside>
      </Split>
    </Page>
  );
}


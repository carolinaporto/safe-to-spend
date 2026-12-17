import { ArrowRight, CaretLeft, CaretRight } from "@phosphor-icons/react";
import { useState } from "react";
import styled, { useTheme } from "styled-components";

import { CashflowChart, NATURE_ORDER, ProjectionChart } from "../components/charts";
import { AllocationBar, CategoryBars } from "../components/dashboard";
import { Card, CardHead, CardTitle, Muted, PageTitle } from "../components/ui";
import { useT } from "../i18n";
import { formatMoney, formatShortDate, getBaseCurrency } from "../lib/format";
import { ledgerPath, settingsPath } from "../lib/routes";
import {
  useCards,
  useCashflow,
  useDashboardBalances,
  useIncomeSummary,
  useMonthSummary,
  useOverview,
  useProjection,
} from "../lib/queries";
import {
  accountKindLabel,
  Approx,
  BigLine,
  BigNum,
  Chip,
  currentMonth,
  HeadRight,
  ItemSub,
  ItemText,
  MoneyAmount,
  MoneyLinks,
  MoneyRow,
  MoneyRows,
  monthLabel,
  MoreLink,
  NatureDot,
  NatureKey,
  neg,
  shiftMonth,
  StepBtn,
  SubHead,
} from "./home/parts";

// Charts and figures for looking back and ahead; Início keeps "how am I
// doing now". Left: the analyses; right: where the money is.
const Layout = styled.div`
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

const Halves = styled.div`
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: ${({ theme }) => theme.space.lg};

  @media (max-width: 89.99em) {
    grid-template-columns: minmax(0, 1fr);
  }
`;

const Page = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.space.lg};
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

export function Insights() {
  const theme = useTheme();
  const t = useT();
  const [month, setMonth] = useState(currentMonth());
  const overview = useOverview();
  const projection = useProjection();
  const monthView = useMonthSummary(month);
  const cashflow = useCashflow(6);
  const cards = useCards();

  const o = overview.data;
  const pot = o?.mode !== "monthly";
  const cardByAccount = new Map((cards.data ?? []).map((c) => [c.account_id, c]));
  const zero = projection.data?.zero_crossing_date;

  return (
    <Page>
      <PageTitle>{t("nav.insights")}</PageTitle>
      <Layout>
        <Column>
          {o && pot && (
            <Card>
              <CardHead>
                <CardTitle>{t("home.whereNetWorth")}</CardTitle>
                <HeadRight>{formatMoney(o.net_worth_usd)}</HeadRight>
              </CardHead>
              <AllocationBar o={o} />
            </Card>
          )}
          {o && pot && (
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
                    <StepBtn type="button" onClick={() => setMonth(currentMonth())}>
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
                <BigNum>{formatMoney(monthView.data?.spent_usd ?? "0.00")}</BigNum>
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
        <MoneyCard cardByAccount={cardByAccount} />
      </Layout>
    </Page>
  );
}

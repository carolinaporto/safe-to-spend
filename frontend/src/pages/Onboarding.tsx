// First-run wizard: base currency → budget mode → that mode's numbers →
// accounts and cards → Home. Logic lives in onboarding/useOnboarding.

import { useNavigate } from "react-router-dom";
import styled from "styled-components";

import { useAuth } from "../auth/AuthContext";
import {
  CurrencyPicker,
  ModePicker,
  MonthlyEquation,
  MonthlyFields,
  PotFields,
} from "../components/plan/PlanFields";
import {
  Button,
  Card,
  ErrorText,
  GhostButton,
  Muted,
  Stack,
} from "../components/ui";
import { queueTour } from "../components/Tour";
import { useT } from "../i18n";
import { AccountsSection } from "./Settings";
import { errorText } from "../i18n/errors";
import { STEPS, useOnboarding } from "./onboarding/useOnboarding";

const Screen = styled.div`
  min-height: 100vh;
  min-height: 100dvh;
  display: flex;
  justify-content: center;
  background: ${({ theme }) => theme.color.bg};
  padding: ${({ theme }) => `${theme.space.xxl} ${theme.space.xl}`};

  @media (max-width: ${({ theme }) => theme.bp.sm}) {
    padding: ${({ theme }) => `${theme.space.lg} ${theme.space.md} 0`};
  }
`;

const Column = styled.div`
  width: 100%;
  max-width: 44rem;
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.space.lg};
`;

const Top = styled.div`
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: ${({ theme }) => theme.space.md};
`;

const Kicker = styled.div`
  font-family: ${({ theme }) => theme.font.mono};
  font-size: ${({ theme }) => theme.fontSize.xs};
  font-weight: ${({ theme }) => theme.fontWeight.bold};
  letter-spacing: 0.1em;
  text-transform: uppercase;
  color: ${({ theme }) => theme.color.primary};
`;

const Title = styled.h1`
  font-size: clamp(2rem, 9vw, 3rem);
  font-weight: ${({ theme }) => theme.fontWeight.black};
  line-height: 0.95;
  letter-spacing: -0.04em;
  text-transform: uppercase;
`;

const Progress = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.space.sm};
`;

const Bar = styled.div`
  display: grid;
  grid-template-columns: repeat(${STEPS.length}, minmax(0, 1fr));
  gap: 3px;
`;

const Square = styled.i<{ $state: "done" | "current" | "todo" }>`
  display: block;
  height: 0.5rem;
  border-radius: 2px;
  background: ${({ theme, $state }) =>
    $state === "done"
      ? theme.color.dayDone
      : $state === "current"
        ? theme.color.primary
        : theme.color.dayFuture};
`;

const Steps = styled.ol`
  display: flex;
  flex-wrap: wrap;
  gap: ${({ theme }) => `${theme.space.xs} ${theme.space.md}`};
  list-style: none;
  font-family: ${({ theme }) => theme.font.mono};
  font-size: ${({ theme }) => theme.fontSize.xs};
  letter-spacing: 0.06em;
  text-transform: uppercase;

  @media (max-width: ${({ theme }) => theme.bp.sm}) {
    /* On a phone only the current step's name is shown; the squares carry
       the rest. */
    li:not([aria-current]) {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip: rect(0 0 0 0);
      white-space: nowrap;
    }
  }
`;

const StepItem = styled.li<{ $state: "done" | "current" | "todo" }>`
  color: ${({ theme, $state }) =>
    $state === "current"
      ? theme.color.text
      : $state === "done"
        ? theme.color.textMuted
        : theme.color.textFaint};
  font-weight: ${({ theme, $state }) =>
    $state === "current" ? theme.fontWeight.bold : theme.fontWeight.medium};
`;

const Banks = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.space.xs};
  padding: ${({ theme }) => theme.space.md};
  border: 1px solid ${({ theme }) => theme.color.borderSoft};
  border-radius: ${({ theme }) => theme.radius.md};
  font-size: ${({ theme }) => theme.fontSize.sm};
  color: ${({ theme }) => theme.color.textMuted};

  b {
    color: ${({ theme }) => theme.color.text};
  }
`;

const Heading = styled.h2`
  font-size: ${({ theme }) => theme.fontSize.xl};
  font-weight: ${({ theme }) => theme.fontWeight.black};
  line-height: 1.05;
  letter-spacing: -0.02em;
  text-transform: uppercase;
  margin-bottom: ${({ theme }) => theme.space.xs};
`;

const Nav = styled.div`
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: ${({ theme }) => theme.space.md};
  padding: ${({ theme }) => `${theme.space.md} 0 ${theme.space.xl}`};

  @media (max-width: ${({ theme }) => theme.bp.sm}) {
    /* Keep the main action within thumb reach while the step scrolls. */
    position: sticky;
    bottom: 0;
    margin: 0 ${({ theme }) => `-${theme.space.md}`};
    padding: ${({ theme }) =>
      `${theme.space.md} ${theme.space.md} calc(${theme.space.md} + env(safe-area-inset-bottom))`};
    background: ${({ theme }) => theme.color.bg};
    border-top: 1px solid ${({ theme }) => theme.color.borderSoft};
    flex-direction: column-reverse;
    align-items: stretch;

    button {
      width: 100%;
    }
  }
`;

const Primary = styled(Button)`
  min-width: 12rem;
`;

export function Onboarding() {
  const t = useT();
  const { logout } = useAuth();
  const navigate = useNavigate();
  const w = useOnboarding();

  if (w.failed) return <Muted>{t("onboarding.couldNotLoad")}</Muted>;
  if (w.loading || !w.draft) return <Muted>{t("common.loading")}</Muted>;
  const draft = w.draft;
  const state = (i: number) =>
    i < w.step ? "done" : i === w.step ? "current" : "todo";

  return (
    <Screen>
      <Column>
        <Top>
          <Kicker>{t("common.appName")}</Kicker>
          <GhostButton type="button" onClick={logout}>
            {t("nav.signOut")}
          </GhostButton>
        </Top>
        <Title>{t("onboarding.title")}</Title>

        <Progress>
          <Bar aria-hidden>
            {STEPS.map((key, i) => (
              <Square key={key} $state={state(i)} />
            ))}
          </Bar>
          <Steps aria-label={t("onboarding.steps")}>
            {STEPS.map((key, i) => (
              <StepItem
                key={key}
                $state={state(i)}
                aria-current={i === w.step ? "step" : undefined}
              >
                {i + 1}. {t(key)}
              </StepItem>
            ))}
          </Steps>
        </Progress>

        {w.step === 0 && (
          <Stack>
            <div>
              <Heading>{t("onboarding.currencyHeading")}</Heading>
              <Muted>{t("onboarding.currencySub")}</Muted>
            </div>
            <CurrencyPicker
              draft={draft}
              onChange={w.setDraft}
              lockedReason={w.plan?.base_currency_lock_reason}
            />
          </Stack>
        )}

        {w.step === 1 && (
          <Stack>
            <div>
              <Heading>{t("onboarding.modeHeading")}</Heading>
              <Muted>{t("onboarding.modeSub")}</Muted>
            </div>
            <ModePicker draft={draft} onChange={w.setDraft} />
          </Stack>
        )}

        {w.step === 2 && (
          <Stack>
            <Heading>
              {draft.mode === "pot"
                ? t("onboarding.yourPot")
                : t("onboarding.yourMonth")}
            </Heading>
            <Card>
              {draft.mode === "pot" ? (
                <PotFields draft={draft} onChange={w.setDraft} />
              ) : (
                <>
                  <MonthlyFields
                    draft={draft}
                    onChange={w.setDraft}
                    accounts={w.accounts}
                  />
                  <MonthlyEquation draft={draft} />
                </>
              )}
            </Card>
          </Stack>
        )}

        {w.step === 3 && (
          <Stack>
            <div>
              <Heading>{t("onboarding.accountsHeading")}</Heading>
              <Muted>{t("onboarding.accountsSub")}</Muted>
            </div>
            <AccountsSection />
          </Stack>
        )}

        {w.step === 4 && (
          <Stack>
            <Heading>{t("onboarding.doneHeading")}</Heading>
            <Muted>
              {draft.mode === "pot"
                ? t("onboarding.donePot")
                : t("onboarding.doneMonthly")}
            </Muted>
            <Banks>
              <b>{t("onboarding.banksHeading")}</b>
              <span>{t("importer.banks")}</span>
              <span>{t("importer.otherBank")}</span>
            </Banks>
            <Muted>{t("onboarding.tourOffer")}</Muted>
            <Nav>
              <GhostButton type="button" onClick={() => navigate("/")}>
                {t("onboarding.skipTour")}
              </GhostButton>
              <Primary
                type="button"
                onClick={() => {
                  queueTour();
                  navigate("/");
                }}
              >
                {t("onboarding.startTour")}
              </Primary>
            </Nav>
          </Stack>
        )}

        {w.error != null && <ErrorText role="alert">{errorText(w.error)}</ErrorText>}

        {w.step < 4 && (
          <Nav>
            <GhostButton type="button" onClick={w.back} disabled={w.step === 0}>
              {t("onboarding.back")}
            </GhostButton>
            <Primary type="button" onClick={w.next} disabled={w.saving}>
              {w.saving
                ? t("common.saving")
                : w.step === 2
                  ? t("onboarding.saveContinue")
                  : t("onboarding.continue")}
            </Primary>
          </Nav>
        )}
      </Column>
    </Screen>
  );
}

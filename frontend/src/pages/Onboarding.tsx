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
  PageTitle,
  Row,
  Stack,
} from "../components/ui";
import { AccountsSection } from "./Settings";
import { STEPS, useOnboarding } from "./onboarding/useOnboarding";

const Screen = styled.div`
  min-height: 100%;
  display: flex;
  justify-content: center;
  padding: ${({ theme }) => theme.space.xl};

  @media (max-width: ${({ theme }) => theme.bp.sm}) {
    padding: ${({ theme }) => theme.space.md};
  }
`;

const Column = styled.div`
  width: 100%;
  max-width: 56rem;
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.space.lg};
`;

const Steps = styled.ol`
  display: flex;
  flex-wrap: wrap;
  gap: ${({ theme }) => `${theme.space.xs} ${theme.space.md}`};
  list-style: none;
  font-size: ${({ theme }) => theme.fontSize.xs};
`;

const StepItem = styled.li<{ $state: "done" | "current" | "todo" }>`
  color: ${({ theme, $state }) =>
    $state === "current"
      ? theme.color.text
      : $state === "done"
        ? theme.color.textMuted
        : theme.color.textFaint};
  font-weight: ${({ theme, $state }) =>
    $state === "current" ? theme.fontWeight.semibold : theme.fontWeight.medium};
`;

const Heading = styled.h2`
  font-size: ${({ theme }) => theme.fontSize.lg};
  margin-bottom: ${({ theme }) => theme.space.xs};
`;

const Spread = styled(Row)`
  justify-content: space-between;
`;

export function Onboarding() {
  const { logout } = useAuth();
  const navigate = useNavigate();
  const w = useOnboarding();

  if (w.failed) return <Muted>Could not load your plan.</Muted>;
  if (w.loading || !w.draft) return <Muted>Loading…</Muted>;
  const draft = w.draft;

  return (
    <Screen>
      <Column>
        <Spread>
          <PageTitle as="h1">Set up your budget</PageTitle>
          <GhostButton type="button" onClick={logout}>
            Sign out
          </GhostButton>
        </Spread>
        <Steps aria-label="Steps">
          {STEPS.map((label, i) => (
            <StepItem
              key={label}
              $state={i < w.step ? "done" : i === w.step ? "current" : "todo"}
              aria-current={i === w.step ? "step" : undefined}
            >
              {i + 1}. {label}
            </StepItem>
          ))}
        </Steps>

        {w.step === 0 && (
          <Card>
            <Stack>
              <div>
                <Heading>Which currency do you think in?</Heading>
                <Muted>Your budget, totals and charts will be in this currency.</Muted>
              </div>
              <CurrencyPicker
                draft={draft}
                onChange={w.setDraft}
                lockedReason={w.plan?.base_currency_lock_reason}
              />
            </Stack>
          </Card>
        )}

        {w.step === 1 && (
          <Card>
            <Stack>
              <div>
                <Heading>How do you think about your money?</Heading>
                <Muted>Pick the one that sounds like you. You can switch later in Settings.</Muted>
              </div>
              <ModePicker draft={draft} onChange={w.setDraft} />
            </Stack>
          </Card>
        )}

        {w.step === 2 && (
          <Card>
            <Stack>
              <Heading>
                {draft.mode === "pot" ? "Your pot" : "Your month"}
              </Heading>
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
            </Stack>
          </Card>
        )}

        {w.step === 3 && (
          <Stack>
            <div>
              <Heading>Your accounts and cards</Heading>
              <Muted>
                Add the bank accounts, cash and credit cards you spend from, with
                today's balance. You can add more any time in Settings.
              </Muted>
            </div>
            <AccountsSection />
          </Stack>
        )}

        {w.step === 4 && (
          <Card>
            <Stack>
              <Heading>You're all set</Heading>
              <Muted>
                {draft.mode === "pot"
                  ? "Home shows what you can spend per day and per week until your end date, and whether you're on track."
                  : "Home shows what's left to spend this month, what you've spent so far and your daily pace. Record your savings there each month."}
              </Muted>
              <Row>
                <Button type="button" onClick={() => navigate("/")}>
                  Go to Home
                </Button>
              </Row>
            </Stack>
          </Card>
        )}

        {w.error && <ErrorText role="alert">{w.error}</ErrorText>}

        {w.step < 4 && (
          <Spread>
            <GhostButton type="button" onClick={w.back} disabled={w.step === 0}>
              Back
            </GhostButton>
            <Button type="button" onClick={w.next} disabled={w.saving}>
              {w.step === 2 ? "Save and continue" : "Continue"}
            </Button>
          </Spread>
        )}
      </Column>
    </Screen>
  );
}

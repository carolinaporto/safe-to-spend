// Settings → Plan: base currency, budget mode and that mode's numbers. The
// same fields as the onboarding wizard; switching mode keeps the other
// mode's numbers for when you come back.

import { useEffect, useState } from "react";
import styled from "styled-components";

import {
  CurrencyPicker,
  ModePicker,
  MonthlyEquation,
  MonthlyFields,
  PotFields,
} from "../../components/plan/PlanFields";
import {
  Button,
  Card,
  CardTitle,
  ErrorText,
  Muted,
  Row,
} from "../../components/ui";
import { ApiError } from "../../lib/api";
import { useMeta } from "../../lib/meta";
import {
  draftFromPlan,
  draftProblem,
  draftToUpdate,
  type PlanDraft,
} from "../../lib/planDraft";
import { useAccounts, usePlan, useSavePlan } from "../../lib/queries";

const Section = styled(Card)`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.space.lg};
`;

const Sub = styled.h3`
  font-size: ${({ theme }) => theme.fontSize.sm};
  font-weight: ${({ theme }) => theme.fontWeight.semibold};
  margin-bottom: ${({ theme }) => theme.space.sm};
`;

export function PlanSection() {
  const plan = usePlan();
  const accounts = useAccounts();
  const save = useSavePlan();
  const meta = useMeta();
  const [draft, setDraft] = useState<PlanDraft | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (plan.data) setDraft(draftFromPlan(plan.data));
  }, [plan.data]);

  if (!plan.data || !draft) return null;
  const disabled = meta.demo_mode;
  const edit = (d: PlanDraft) => {
    setSaved(false);
    setDraft(d);
  };

  async function persist(e: React.FormEvent) {
    e.preventDefault();
    if (!draft) return;
    setError(null);
    const problem = draftProblem(draft);
    if (problem) {
      setError(problem);
      return;
    }
    try {
      await save.mutateAsync(draftToUpdate(draft));
      setSaved(true);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not save");
    }
  }

  return (
    <Section as="form" onSubmit={persist}>
      <CardTitle>Plan</CardTitle>
      <div>
        <Sub>Base currency</Sub>
        <CurrencyPicker
          draft={draft}
          onChange={edit}
          disabled={disabled}
          lockedReason={plan.data.base_currency_lock_reason}
        />
      </div>
      <div>
        <Sub>How you budget</Sub>
        <ModePicker draft={draft} onChange={edit} disabled={disabled} />
      </div>
      {draft.mode === "pot" && (
        <div>
          <Sub>Your pot</Sub>
          <PotFields draft={draft} onChange={edit} disabled={disabled} />
        </div>
      )}
      {draft.mode === "monthly" && (
        <div>
          <Sub>Your month</Sub>
          <MonthlyFields
            draft={draft}
            onChange={edit}
            disabled={disabled}
            accounts={accounts.data ?? []}
          />
          <MonthlyEquation draft={draft} />
        </div>
      )}
      {error && <ErrorText role="alert">{error}</ErrorText>}
      {!disabled && (
        <Row>
          <Button type="submit" disabled={save.isPending}>
            Save plan
          </Button>
          {saved && <Muted as="span">Saved.</Muted>}
        </Row>
      )}
    </Section>
  );
}

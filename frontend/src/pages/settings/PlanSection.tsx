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
  planProblemKey,
} from "../../components/plan/PlanFields";
import {
  Button,
  Card,
  CardTitle,
  ErrorText,
  Muted,
  Row,
} from "../../components/ui";
import { useT } from "../../i18n";
import { getLocale } from "../../i18n";
import { errorText, type UiError } from "../../i18n/errors";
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
  font-family: ${({ theme }) => theme.font.mono};
  font-size: ${({ theme }) => theme.fontSize.xs};
  font-weight: ${({ theme }) => theme.fontWeight.bold};
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: ${({ theme }) => theme.color.textMuted};
  margin-bottom: ${({ theme }) => theme.space.sm};
`;

const Actions = styled(Row)`
  @media (max-width: ${({ theme }) => theme.bp.sm}) {
    flex-direction: column;
    align-items: stretch;
  }
`;

export function PlanSection() {
  const t = useT();
  const plan = usePlan();
  const accounts = useAccounts();
  const save = useSavePlan();
  const meta = useMeta();
  const [draft, setDraft] = useState<PlanDraft | null>(null);
  const [error, setError] = useState<UiError>(null);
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
      setError(planProblemKey(problem));
      return;
    }
    try {
      await save.mutateAsync({ ...draftToUpdate(draft), locale: getLocale() });
      setSaved(true);
    } catch (err) {
      setError(err ?? "settings.couldNotSave");
    }
  }

  return (
    <Section as="form" onSubmit={persist}>
      <CardTitle>{t("plan.title")}</CardTitle>
      <div>
        <Sub>{t("plan.baseCurrency")}</Sub>
        <CurrencyPicker
          draft={draft}
          onChange={edit}
          disabled={disabled}
          lockedReason={plan.data.base_currency_lock_reason}
        />
      </div>
      <div>
        <Sub>{t("plan.howYouBudget")}</Sub>
        <ModePicker draft={draft} onChange={edit} disabled={disabled} />
      </div>
      {draft.mode === "pot" && (
        <div>
          <Sub>{t("plan.yourPot")}</Sub>
          <PotFields draft={draft} onChange={edit} disabled={disabled} />
        </div>
      )}
      {draft.mode === "monthly" && (
        <div>
          <Sub>{t("plan.yourMonth")}</Sub>
          <MonthlyFields
            draft={draft}
            onChange={edit}
            disabled={disabled}
            accounts={accounts.data ?? []}
          />
          <MonthlyEquation draft={draft} />
        </div>
      )}
      {error != null && <ErrorText role="alert">{errorText(error)}</ErrorText>}
      {!disabled && (
        <Actions>
          <Button type="submit" disabled={save.isPending}>
            {save.isPending ? t("common.saving") : t("plan.save")}
          </Button>
          {saved && (
            <Muted as="span" role="status">
              {t("plan.saved")}
            </Muted>
          )}
        </Actions>
      )}
    </Section>
  );
}

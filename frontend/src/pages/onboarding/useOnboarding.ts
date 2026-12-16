// State and actions of the first-run wizard, kept apart from its markup.

import { useEffect, useState } from "react";

import { planProblemKey } from "../../components/plan/PlanFields";
import type { TKey } from "../../i18n";
import { getLocale } from "../../i18n";
import type { UiError } from "../../i18n/errors";
import {
  draftFromPlan,
  draftProblem,
  draftToUpdate,
  type PlanDraft,
} from "../../lib/planDraft";
import { useAccounts, usePlan, useSavePlan } from "../../lib/queries";

export const STEPS: readonly TKey[] = [
  "onboarding.step.currency",
  "onboarding.step.mode",
  "onboarding.step.numbers",
  "onboarding.step.accounts",
  "onboarding.step.done",
];

export function useOnboarding() {
  const plan = usePlan();
  const accounts = useAccounts();
  const save = useSavePlan();
  const [step, setStep] = useState(0);
  const [draft, setDraft] = useState<PlanDraft | null>(null);
  // A translation key (rendered with tMaybe) or an already-translated API
  // error (translated when shown).
  const [error, setError] = useState<UiError>(null);

  // Seed the draft once from the server's (blank) plan.
  useEffect(() => {
    if (plan.data && draft === null) setDraft(draftFromPlan(plan.data));
  }, [plan.data, draft]);

  const back = () => {
    setError(null);
    setStep((s) => Math.max(0, s - 1));
  };

  async function next() {
    if (!draft) return;
    setError(null);
    if (step === 1 && !draft.mode) {
      setError("plan.problem.chooseMode");
      return;
    }
    if (step === 2) {
      // The plan is saved here: from now on the app has what it needs.
      const problem = draftProblem(draft);
      if (problem) {
        setError(planProblemKey(problem));
        return;
      }
      try {
        const saved = await save.mutateAsync({ ...draftToUpdate(draft), locale: getLocale() });
        setDraft(draftFromPlan(saved));
      } catch (err) {
        setError(err ?? "onboarding.couldNotSave");
        return;
      }
    }
    setStep((s) => Math.min(STEPS.length - 1, s + 1));
  }

  return {
    loading: plan.isLoading || draft === null,
    failed: plan.isError,
    plan: plan.data,
    accounts: accounts.data ?? [],
    step,
    draft,
    setDraft,
    error,
    saving: save.isPending,
    next,
    back,
  };
}

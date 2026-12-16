// State and actions of the first-run wizard, kept apart from its markup.

import { useEffect, useState } from "react";

import { ApiError } from "../../lib/api";
import {
  draftFromPlan,
  draftProblem,
  draftToUpdate,
  type PlanDraft,
} from "../../lib/planDraft";
import { useAccounts, usePlan, useSavePlan } from "../../lib/queries";

export const STEPS = [
  "Currency",
  "How you budget",
  "Your numbers",
  "Accounts & cards",
  "Done",
] as const;

export function useOnboarding() {
  const plan = usePlan();
  const accounts = useAccounts();
  const save = useSavePlan();
  const [step, setStep] = useState(0);
  const [draft, setDraft] = useState<PlanDraft | null>(null);
  const [error, setError] = useState<string | null>(null);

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
      setError("Choose how you want to budget.");
      return;
    }
    if (step === 2) {
      // The plan is saved here: from now on the app has what it needs.
      const problem = draftProblem(draft);
      if (problem) {
        setError(problem);
        return;
      }
      try {
        const saved = await save.mutateAsync(draftToUpdate(draft));
        setDraft(draftFromPlan(saved));
      } catch (err) {
        setError(err instanceof ApiError ? err.message : "Could not save your plan");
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

import type { ReactNode } from "react";
import { Navigate, useLocation } from "react-router-dom";

import { Muted } from "../components/ui";
import { setBaseCurrency } from "../lib/format";
import { usePlan } from "../lib/queries";

export const ONBOARDING_PATH = "/welcome";

/** Loads the signed-in user's plan before anything else renders: sets the
 *  currency every amount is shown in, and sends a user with no plan yet to
 *  the first-run wizard. */
export function PlanGate({ children }: { children: ReactNode }) {
  const plan = usePlan();
  const location = useLocation();

  if (plan.isLoading) return <Muted>Loading…</Muted>;
  if (plan.data) {
    setBaseCurrency(plan.data.base_currency);
    if (!plan.data.configured && location.pathname !== ONBOARDING_PATH) {
      return <Navigate to={ONBOARDING_PATH} replace />;
    }
  }
  // If the plan can't be loaded, the pages show their own errors.
  return <>{children}</>;
}

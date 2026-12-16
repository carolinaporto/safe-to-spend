import type { ReactNode } from "react";
import { Navigate, useLocation } from "react-router-dom";

import { Muted } from "../components/ui";
import { useT } from "../i18n";
import { setBaseCurrency } from "../lib/format";
import { usePlan } from "../lib/queries";

export const ONBOARDING_PATH = "/welcome";

// Reachable without a plan: the wizard itself, and the account pages (an
// invite or reset link opened while signed in, password changes, which now
// live in Ajustes → Meu acesso).
const UNGATED = [ONBOARDING_PATH, "/invite/", "/reset/", "/account", "/settings"];

const ungated = (path: string) =>
  UNGATED.some((p) => path === p || path.startsWith(p.endsWith("/") ? p : `${p}/`));

/** Loads the signed-in user's plan before anything else renders: sets the
 *  currency every amount is shown in, and sends a user with no plan yet to
 *  the first-run wizard. */
export function PlanGate({ children }: { children: ReactNode }) {
  const plan = usePlan();
  const location = useLocation();
  const t = useT();

  if (plan.isLoading && !ungated(location.pathname)) return <Muted>{t("common.loading")}</Muted>;
  if (plan.data) {
    setBaseCurrency(plan.data.base_currency);
    if (!plan.data.configured && !ungated(location.pathname)) {
      return <Navigate to={ONBOARDING_PATH} replace />;
    }
  }
  // If the plan can't be loaded, the pages show their own errors.
  return <>{children}</>;
}
